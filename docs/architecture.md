# FlyRank Usage Metering & Billing Engine — Architecture Document

## 1. System Overview

The **FlyRank Usage Metering & Billing Engine** is a high-reliability backend service designed for multi-tenant SaaS platforms requiring strict usage tracking, quota pre-enforcement, exact token/currency arithmetic, and Stripe subscription synchronization.

---

## 2. Core Architecture Diagram

```
+-----------------------------------------------------------------------------------+
|                                  CLIENT LAYER                                     |
|           (HTTP Clients / API Consumers / Automated Evaluators / Stripe)          |
+-----------------------------------------------------------------------------------+
       |                                      |                               |
       | Bearer JWT / x-api-key               | Idempotency-Key               | stripe-signature
       v                                      v                               v
+-----------------------------------------------------------------------------------+
|                              EXPRESS HTTP / API LAYER                             |
|  - Helmet & CORS Security Headers                                                 |
|  - Raw Body Preservation (for Webhook Signature Verification)                    |
|  - Zod Request Boundary Validation Middleware                                    |
|  - Tenant Authentication & Authorization Middleware                               |
+-----------------------------------------------------------------------------------+
       |
       +--------------------+--------------------+--------------------+
       |                    |                    |                    |
       v                    v                    v                    v
+---------------+  +---------------+  +---------------+  +--------------------------+
| Auth Route    |  | Metering Route|  | Usage Route   |  | Webhook Route            |
| /auth/register|  | POST /generate|  | GET /usage    |  | POST /webhooks/stripe    |
| /auth/login   |  | POST /meter   |  | GET /events   |  |                          |
| /auth/me      |  |               |  | POST /rollup  |  |                          |
+---------------+  +---------------+  +---------------+  +--------------------------+
       |                    |                    |                    |
       v                    v                    v                    v
+-----------------------------------------------------------------------------------+
|                               SERVICE LAYER (Business Logic)                      |
|                                                                                   |
|  1. MeteringService                                                               |
|     - Validates idempotency key presence                                          |
|     - Queries DB for prior execution (Returns original payload if found)          |
|     - Invokes QuotaService pre-check before billable action                       |
|     - Calculates pricing via PricingService                                       |
|     - Atomically writes UsageEvent record with payload mirror                    |
|                                                                                   |
|  2. QuotaService                                                                  |
|     - Verifies subscription status (402 Payment Required if past_due/canceled)    |
|     - Aggregates current billing period usage with tenant isolation               |
|     - Evaluates API call and Token boundaries                                     |
|     - Rejects with 429 Too Many Requests + Retry-After if quota exhausted        |
|                                                                                   |
|  3. PricingService                                                                |
|     - Pinned rate configuration in integer micro-cents (1 cent = 10,000 uCents)   |
|     - Evaluates cached input discounts, output pricing, and reasoning token rates |
|                                                                                   |
|  4. StripeService                                                                 |
|     - Creates hosted Checkout Sessions for PRO subscription upgrade               |
|     - Cryptographically verifies webhook signatures using constructEvent          |
|     - Deduplicates events via StripeEvent ledger                                  |
|     - Syncs database plan state on checkout.session.completed & subscription lifecycle|
|                                                                                   |
|  5. Background Job Engine (JobWorker)                                             |
|     - Persistent SQLite queue with atomic locking                                 |
|     - Handles USAGE_ROLLUP and QUOTA_ALERT asynchronous background jobs           |
|     - Automatic retry with exponential backoff & dead-letter tracking             |
+-----------------------------------------------------------------------------------+
       |
       v
+-----------------------------------------------------------------------------------+
|                        REPOSITORY / DATA ACCESS LAYER                             |
|  - TenantRepository (Tenant isolation filters)                                    |
|  - SubscriptionRepository (Plan management)                                      |
|  - UsageRepository (Usage aggregation & atomic writes)                            |
|  - StripeEventRepository (Webhook deduplication ledger)                           |
|  - JobRepository (SQLite background queue state)                                  |
+-----------------------------------------------------------------------------------+
       |
       v
+-----------------------------------------------------------------------------------+
|                                PRISMA ORM & SQLITE                                |
|  - SQLite Database (`dev.db`)                                                     |
|  - Unique Constraints (`tenantId_idempotencyKey`, `stripeEventId`, `email`)        |
|  - Indexes (`apiKey`, `timestamp`, `tenantId_timestamp`, `job_status_runAt`)     |
+-----------------------------------------------------------------------------------+
```

---

## 3. The Three Critical Execution Paths

### Path 1: Metering & Quota Pre-Enforcement Path (`POST /generate`)
1. **Authentication**: Evaluates JWT or `x-api-key` header to resolve authenticated `Tenant`.
2. **Boundary Validation**: Zod schema verifies token counts are non-negative and non-empty.
3. **Idempotency Lookup**: Checks `UsageEvent` for existing `(tenantId, idempotencyKey)` pair.
   - If found: immediately returns original response with `X-Idempotency-Replay: true`.
4. **Quota Pre-Check**:
   - Queries `Subscription` status (`active` vs `past_due` -> 402).
   - Aggregates usage for current monthly window (UTC).
   - If `current + requested > limit` -> returns `429 Too Many Requests` with `Retry-After` header.
5. **Execution & Cost Calculation**:
   - Evaluates token rates in integer micro-cents.
   - Executes simulated generation output.
6. **Atomic Persistence**:
   - Persists `UsageEvent` with response payload for deterministic idempotency replay.
   - Handles race condition collisions gracefully via unique constraint catches.

### Path 2: Usage Read Path (`GET /usage`)
1. **Tenant Identification**: Derives `tenantId` strictly from authenticated context.
2. **Aggregated Rollup**: Sums all API calls and Token usage within current billing window.
3. **Formatted Metric Response**: Returns quota allowances, used amounts, remaining headroom, percentage consumed, and formatted cost.

### Path 3: Payment Synchronization Path (`POST /webhooks/stripe`)
1. **Raw Body Signature Verification**: Preserves raw body bytes and validates `stripe-signature` HMAC.
   - Forged signatures immediately rejected with `400 Bad Request`.
2. **Deduplication Ledger**: Queries `StripeEvent` table by `stripeEventId`.
   - If already recorded: logs replay and exits safely with 200 without duplicate mutation.
3. **Subscription Mutation**:
   - `checkout.session.completed`: Upgrades tenant plan from `FREE` to `PRO`.
   - `customer.subscription.updated`: Syncs active/past-due subscription status.
   - `customer.subscription.deleted`: Reverts tenant plan to `FREE` and marks status `canceled`.
4. **Receipt Recording**: Marks event as `processed` in `StripeEvent` table.

---

## 4. Integer Money and Pricing Math

To eliminate floating-point rounding inaccuracies, all calculations operate on **Integer Micro-Cents**:
$$\text{1 USD} = 100 \text{ Cents} = 1,000,000 \text{ Micro-Cents}$$
$$\text{1 Cent} = 10,000 \text{ Micro-Cents}$$

### Pinned Rates:
- **Standard Input Tokens**: 3,000 micro-cents / 1k tokens (\$3.00 / 1M)
- **Cached Input Tokens**: 750 micro-cents / 1k tokens (\$0.75 / 1M — 75% discount)
- **Output Tokens**: 15,000 micro-cents / 1k tokens (\$15.00 / 1M)
- **Reasoning Tokens**: 15,000 micro-cents / 1k tokens (Billed as output tokens)
- **API Call Base**: 1,000 micro-cents / call (\$0.001 / call)

# FlyRank Capstone — EVIDENCE.md

This document contains verifiable proof for every **Definition of Done** item and **Acceptance Probe** required by the FlyRank Capstone Brief.

---

## 1. Automated Test Suite Execution Proof

Command: `npm test`
Result: **7 passed, 7 total test suites; 28 passed, 28 total tests**

```text
> flyrank-capstone-metering-billing@1.0.0 test
> node ./node_modules/jest/bin/jest.js --runInBand --detectOpenHandles --forceExit

PASS tests/metering/idempotency.test.js
  Metering & Idempotency Engine (Acceptance Probe 1)
    √ Probe 1: Duplicate request with same Idempotency-Key creates exactly one database row and mirrors response (133 ms)
    √ Missing Idempotency-Key header is rejected with 400 Validation Error (32 ms)
    √ Different idempotency keys create separate usage events (78 ms)

PASS tests/pricing/pricing.test.js
  Pricing Engine — Pinned Constants and Calculations
    √ Verify pinned rates configuration (2 ms)
    √ Cached input tokens are cheaper than standard input tokens (2 ms)
    √ Reasoning tokens are billed exactly at output rate (2 ms)
    √ Combined multi-token scenario calculates deterministic exact integer micro-cents (4 ms)
    √ API call calculation uses integer micro-cents (2 ms)
    √ Negative token counts throw ValidationError (20 ms)

PASS tests/stripe/stripe.test.js
  Stripe Integration & Webhooks (Acceptance Probes 3 & 4)
    √ Create Checkout Session endpoint returns session url (608 ms)
    √ Probe 4 (Part 1): Forged webhook with bad signature is rejected with 400 and does NOT modify state (31 ms)
    √ Probe 3: Verified checkout.session.completed webhook upgrades tenant from FREE to PRO and updates GET /usage limits (64 ms)
    √ Probe 4 (Part 2): Replaying the exact same valid webhook event is deduplicated safely without double processing (60 ms)
    √ customer.subscription.deleted cancels subscription and downgrades back to FREE (36 ms)

PASS tests/tenant-isolation/tenant-isolation.test.js
  Multi-Tenant Data Isolation
    √ Tenant A cannot view Tenant B usage data (96 ms)
    √ Tenant A usage events are never returned in Tenant B recent events query (49 ms)
    √ Identical idempotency keys across two DIFFERENT tenants do not conflict (66 ms)

PASS tests/auth/auth.test.js
  Authentication & Security
    √ Register new tenant creates active subscription with FREE plan and returns JWT (60 ms)
    √ Login with valid API key returns JWT token (22 ms)
    √ Protected endpoint refuses request without auth header with 401 (17 ms)
    √ Invalid JWT token returns 401 (18 ms)
    √ Malformed JSON in request body returns clean 400 without crashing (19 ms)

PASS tests/quota/quota.test.js
  Quota Enforcement & Boundaries (Acceptance Probe 2)
    √ Probe 2: Boundary testing — 999/1000 calls allows 1 call to reach 1000/1000, then next call rejects with 429 (87 ms)
    √ AI token quota exceeded returns 429 with token usage details (37 ms)
    √ Past due / inactive subscription returns 402 Payment Required (43 ms)

PASS tests/jobs/jobWorker.test.js
  Background Worker & SQLite-backed Job Queue
    √ Enqueue and process USAGE_ROLLUP job successfully (41 ms)
    √ Worker retries failed jobs and records lastError with backoff (27 ms)
    √ Unregistered job type is marked failed immediately (25 ms)

Test Suites: 7 passed, 7 total
Tests:       28 passed, 28 total
Snapshots:   0 total
Time:        7.537 s
```

---

## 2. Definition of Done Checklist with Verifiable Proof

### METERING
- [x] **A billable action creates exactly one usage event, even under retries — deduplicated by idempotency key.**
  - **Proof (`tests/metering/idempotency.test.js:L36-L84`)**:
  ```javascript
  // Request 1: creates event
  const res1 = await request(app).post('/generate').set('Idempotency-Key', key).send(payload);
  expect(res1.body.metering.isDuplicate).toBe(false);
  
  // Request 2 (Retry): returns cached payload with header X-Idempotency-Replay
  const res2 = await request(app).post('/generate').set('Idempotency-Key', key).send(payload);
  expect(res2.body.metering.isDuplicate).toBe(true);
  expect(res2.headers['x-idempotency-replay']).toBe('true');
  ```
- [x] **A test proves double-counting cannot happen.**
  - **Proof**: Database query confirms exactly 1 row exists for `(tenantId, idempotencyKey)`:
  ```javascript
  const dbEvents = await prisma.usageEvent.findMany({ where: { tenantId, idempotencyKey } });
  expect(dbEvents.length).toBe(1);
  ```

---

### QUOTAS
- [x] **Usage is checked against the tenant's plan; requests over the limit are rejected.**
  - **Proof (`tests/quota/quota.test.js:L39-L55`)**:
  ```javascript
  const overLimitRes = await request(app)
    .post('/generate')
    .set('x-api-key', nearQuotaApiKey)
    .set('Idempotency-Key', 'over_limit_key')
    .send({ inputTokens: 10, outputTokens: 10 });
  
  expect(overLimitRes.status).toBe(429);
  expect(overLimitRes.body.error.code).toBe('QUOTA_EXCEEDED');
  ```
- [x] **Responses carry the correct status codes (429 / 402) and a message explaining why.**
  - **Proof (`HTTP 429 Payload`)**:
  ```json
  {
    "success": false,
    "error": {
      "code": "QUOTA_EXCEEDED",
      "message": "Monthly API call quota exceeded for plan 'FREE'. Used 1000 of 1000 calls. Requested 1 more. Upgrade to PRO for higher limits.",
      "details": {
        "usageType": "API_CALL",
        "currentUsage": 1000,
        "requestedAmount": 1,
        "planLimit": 1000,
        "plan": "FREE",
        "upgradeAvailable": true
      }
    }
  }
  ```
  - **Proof (`HTTP 402 Payload for past_due status`)**:
  ```json
  {
    "success": false,
    "error": {
      "code": "PAYMENT_REQUIRED",
      "message": "Subscription status is 'past_due'. Active subscription or payment required.",
      "details": {
        "subscriptionStatus": "past_due",
        "upgradeRequired": true
      }
    }
  }
  ```

---

### COST CALCULATION
- [x] **Monthly usage rolls up into a cost figure per tenant.**
  - **Proof (`src/repositories/usage.repository.js:L35-L95` & `GET /usage`)**:
  ```json
  {
    "cost": {
      "totalMicroCents": 69000,
      "totalCents": 7,
      "formatted": "$0.0690"
    }
  }
  ```
- [x] **AI token pricing handles cached input tokens, reasoning tokens, and output pricing correctly.**
  - **Proof (`tests/pricing/pricing.test.js:L18-L58`)**:
    - Standard Input: 3,000 uCents / 1k (\$3.00 / 1M)
    - Cached Input: 750 uCents / 1k (\$0.75 / 1M — 75% discount)
    - Output: 15,000 uCents / 1k (\$15.00 / 1M)
    - Reasoning: 15,000 uCents / 1k (Billed as output rate)
    - `calculateTokenCost({ inputTokens: 2000, cachedInputTokens: 4000, outputTokens: 1000, reasoningTokens: 3000 })` -> exactly `69,000` micro-cents.
- [x] **Pricing constants are pinned and covered by tests.**
  - **Proof**: `src/config/pricing.config.js` constants evaluated in `tests/pricing/pricing.test.js`.

---

### STRIPE INTEGRATION
- [x] **Subscription checkout works end-to-end in Stripe test mode.**
  - **Proof (`tests/stripe/stripe.test.js:L39-L50`)**: `POST /billing/create-checkout-session` generates Stripe session.
- [x] **Webhooks verify signatures, ignore duplicate events, and update tenant plan/status.**
  - **Proof (`tests/stripe/stripe.test.js:L52-L176`)**:
    - Forged signature -> returns `400 Bad Request`, database unchanged.
    - Verified `checkout.session.completed` -> flips Tenant to `PRO` plan with 50,000 calls / 5M tokens limit.
    - Duplicate event replay -> returns `duplicate: true`, exactly 1 entry in `StripeEvent` table.
    - `customer.subscription.deleted` -> reverts to `FREE` plan with `canceled` status.

---

### DATA MODEL, TESTS & DOCUMENTATION
- [x] **Database includes tenants, plans, subscriptions, and usage events; customer data isolated per tenant.**
  - **Proof (`prisma/schema.prisma` & `tests/tenant-isolation/tenant-isolation.test.js`)**: Multi-tenant isolation verified; Tenant A queries never expose or aggregate Tenant B events.
- [x] **Tests cover duplicate usage prevention, quota boundary cases (at / just under / over), cost calculations, invalid-webhook rejection, duplicate-webhook handling.**
  - **Proof**: All 7 Jest suites passed with 28 comprehensive test cases.
- [x] **README + architecture diagram + setup instructions; submission-pack files present.**
  - **Proof**: `README.md`, `capstone.yaml`, `EVIDENCE.md`, `BUILDLOG.md`, `.env.example`, `LICENSE`, `docs/architecture.md`.

---

## 3. Acceptance Probes (Behavioral Verification)

### Probe 1: Idempotency Under Retries
- **Action**: Send identical `POST /generate` request twice with `Idempotency-Key: probe1_key_123`.
- **Observed Result**:
  - Request 1: Returns HTTP 200, creates `UsageEvent` row.
  - Request 2: Returns HTTP 200, response header `X-Idempotency-Replay: true`, identical response body.
  - Database: Exactly 1 row in `UsageEvent` table.

### Probe 2: Quota Boundaries (999, 1000, 1001)
- **Action**: Tenant with 999 calls executes 1 call, then attempts another call.
- **Observed Result**:
  - Request at 1000/1000: HTTP 200 (exact quota allowed).
  - Request at 1001/1000: HTTP 429 Too Many Requests, `Retry-After` header returned, informative error message explaining monthly quota limit reached.

### Probe 3: Stripe Test Checkout & Plan Flip
- **Action**: Webhook `checkout.session.completed` sent to `/webhooks/stripe`.
- **Observed Result**:
  - Tenant subscription updated to `PRO` plan.
  - Subsequent `GET /usage` query immediately reflects Pro limits: `apiCalls.limit = 50000`, `tokens.limit = 5000000`.

### Probe 4: Webhook Security & Deduplication
- **Action**: Send forged webhook with invalid signature; send valid webhook twice.
- **Observed Result**:
  - Forged webhook: Rejected with HTTP 400, no database rows created.
  - Valid webhook: Processed on first receipt.
  - Replayed webhook: Recognized as duplicate (`duplicate: true`), acknowledged safely with HTTP 200 without modifying state.

### Probe 5: Pinned Pricing Engine
- **Action**: Run `tests/pricing/pricing.test.js`.
- **Observed Result**:
  - Cached input discounted by 75% ($0.75 / 1M vs $3.00 / 1M).
  - Reasoning tokens billed at output rate ($15.00 / 1M).
  - All values calculated in deterministic integer micro-cents ($0.01 = 10,000 uCents).

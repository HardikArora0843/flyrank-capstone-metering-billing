# FlyRank Capstone — BUILDLOG.md

An honest, transparent log of the AI-assisted engineering and development process for the **FlyRank Usage Metering & Billing Engine**.

---

## 1. Project Initialization & Architecture Design
- **AI Suggestion**: Suggested a standard layered MVC pattern with Express, SQLite, Prisma, and Zod.
- **Engineering Decision**: Followed the FlyRank Capstone guidelines:
  1. Strict layered architecture separating HTTP Controllers, Services, Repositories, and Prisma ORM.
  2. Zero external heavy dependencies (no Redis, no Docker requirement, no live AI model calls).
  3. Pinned pricing engine with integer micro-cents to prevent floating-point inaccuracies.
- **Where AI Was Incomplete**: The initial schema idea stored token counts as generic integers without segregating cached inputs and reasoning tokens. Corrected by explicitly adding `inputTokens`, `cachedInputTokens`, `outputTokens`, `reasoningTokens`, and `costMicroCents` to `UsageEvent`.

---

## 2. Core Billing Logic & Metering Idempotency
- **AI Suggestion**: Store idempotency keys in an in-memory Map or Redis cache.
- **Where AI Was Wrong / Corrected**: In-memory Maps fail across process restarts, clustering, and crashes. The capstone requires database-level persistence and survivability.
  - **Correction**: Implemented database-level composite unique constraint on `UsageEvent(tenantId, idempotencyKey)` and stored `responsePayload` directly in the database.
  - **Result**: Under network retries, the server looks up the existing database event and returns the identical response payload with `X-Idempotency-Replay: true` without double-counting.

---

## 3. Quota Pre-Enforcement & Boundaries
- **AI Suggestion**: Check quota after executing the AI call.
- **Where AI Was Wrong / Corrected**: Checking quota after generation causes leaky quotas and unbilled usage overruns.
  - **Correction**: Moved `QuotaService.checkQuota` to execute strictly **BEFORE** any billable action or persistence.
  - Handled boundary cases: 999/1000 allowed, 1000/1000 allowed (exact limit reached), 1001/1000 rejected with `HTTP 429 Too Many Requests` and `Retry-After` header.
  - Enforced `HTTP 402 Payment Required` when subscription status is `past_due` or `canceled`.

---

## 4. Integer Money & Token Pricing
- **Engineering Decision**: Standardized on **Integer Micro-Cents**:
  - $1 = 1,000,000 micro-cents
  - 1 cent = 10,000 micro-cents
- **Rules Implemented**:
  - Fresh Input Tokens: 3,000 micro-cents / 1k ($3.00 / 1M)
  - Cached Input Tokens: 750 micro-cents / 1k ($0.75 / 1M — 75% discount)
  - Output Tokens: 15,000 micro-cents / 1k ($15.00 / 1M)
  - Reasoning Tokens: 15,000 micro-cents / 1k (Billed as output rate)
  - API Call Base: 1,000 micro-cents / call ($0.001 / call)

---

## 5. Stripe Webhook Verification & Deduplication
- **AI Suggestion**: Standard JSON body parsing for Stripe webhooks.
- **Where AI Was Wrong / Corrected**: Standard `express.json()` alters request bodies and breaks cryptographic signature verification with `stripe.webhooks.constructEvent`.
  - **Correction**: Configured `express.json({ verify: (req, res, buf) => { req.rawBody = buf; } })` to preserve the unaltered raw binary buffer.
  - Implemented persistent deduplication table `StripeEvent` to safely ignore duplicate replayed webhooks.

---

## 6. Background Worker Engine
- **Engineering Decision**: Implemented a native SQLite-backed queue (`Job` table) with atomic locking (`lockedAt`), exponential backoff retry logic, and max attempts thresholding.
- **Jobs Implemented**:
  - `USAGE_ROLLUP`: Asynchronously calculates tenant usage aggregates and billing summaries.
  - `QUOTA_ALERT`: Asynchronously evaluates 80% warning and 100% exhaustion alerts.

---

## 7. Windows Path Resolution Bug & Fix
- **Issue Encountered**: On Windows PowerShell, executing npm scripts containing paths with ampersands (`&`) caused cmd parsing failures (`'Billing' is not recognized`).
- **Fix Applied**: Updated `package.json` scripts to invoke Node.js directly (`node ./node_modules/prisma/build/index.js` and `node ./node_modules/jest/bin/jest.js`) ensuring seamless cross-platform execution.

---

## 8. Test Suite & Verification Milestones
- Built 7 comprehensive test suites with Jest and Supertest.
- Achieved **28/28 tests passing (100% green)** covering all 5 Acceptance Probes.
- Seeded 5 distinct demo tenants to allow instant manual and automated verification of all edge cases.

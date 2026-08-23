# FlyRank AI Capstone — Usage Metering & Billing Engine

> **A production-grade, multi-tenant Usage Metering & Billing service built for the FlyRank AI Backend Track Capstone.**
> 
> *Guarantees: Idempotent metering with zero double-counts under network retries, quota pre-enforcement at exact monthly boundaries, integer currency arithmetic with AI token rules, Stripe Test Mode subscription management, and signature-verified, deduplicated webhooks.*

---

## Important System Notice

> **THIS IS A BACKEND-ONLY REST API SERVICE.**
> 
> There is **no frontend UI**, HTML dashboard, React/Vue app, or admin panel. 
> Evaluators, developers, and clients interact with the service exclusively through **HTTP REST APIs** using **Windows Terminal (PowerShell / curl)**, **Postman**, or the automated **Jest test suite**.

---

## Table of Contents
1. [Project Overview & Problem Statement](#1-project-overview--problem-statement)
2. [Feature Overview](#2-feature-overview)
3. [Technology Stack ($0 Free Stack)](#3-technology-stack-0-free-stack)
4. [System Architecture](#4-system-architecture)
5. [Project Directory Structure](#5-project-directory-structure)
6. [Windows Setup Prerequisites](#6-windows-setup-prerequisites)
7. [Complete Windows Local Setup](#7-complete-windows-local-setup)
8. [Quick Start (For Experienced Developers)](#8-quick-start-for-experienced-developers)
9. [Authentication & Authorization Guide](#9-authentication--authorization-guide)
10. [Complete API Reference](#10-complete-api-reference)
11. [Testing APIs from Windows Terminal](#11-testing-apis-from-windows-terminal)
12. [Testing with Postman (Step-by-Step)](#12-testing-with-postman-step-by-step)
13. [Postman Collection Import](#13-postman-collection-import)
14. [Feature-by-Feature Exploration Guide](#14-feature-by-feature-exploration-guide)
15. [Idempotency & Duplicate Prevention Deep-Dive](#15-idempotency--duplicate-prevention-deep-dive)
16. [Quota Enforcement & Boundary Semantics](#16-quota-enforcement--boundary-semantics)
17. [Token Pricing & Integer Money Engine](#17-token-pricing--integer-money-engine)
18. [Stripe Test Mode Integration Guide](#18-stripe-test-mode-integration-guide)
19. [Stripe CLI Windows Setup & Webhook Forwarding](#19-stripe-cli-windows-setup--webhook-forwarding)
20. [Webhook Cryptographic Security & Deduplication](#20-webhook-cryptographic-security--deduplication)
21. [Automated Test Suite](#21-automated-test-suite)
22. [Database & Prisma Operations](#22-database--prisma-operations)
23. [Windows Troubleshooting Guide](#23-windows-troubleshooting-guide)
24. [Reset / Clean Restart Instructions](#24-reset--clean-restart-instructions)
25. [Environment Variables Reference](#25-environment-variables-reference)
26. [HTTP Status Codes Reference](#26-http-status-codes-reference)
27. [Security & Repository Hygiene](#27-security--repository-hygiene)
28. [Explicit Limitations & Non-Goals](#28-explicit-limitations--non-goals)
29. [FlyRank Capstone Compliance Checklist](#29-flyrank-capstone-compliance-checklist)
30. [Recommended 6-Minute Evaluator Demo Script](#30-recommended-6-minute-evaluator-demo-script)
31. [Common Mistakes to Avoid](#31-common-mistakes-to-avoid)
32. [License](#32-license)

---

## 1. Project Overview & Problem Statement

Every SaaS product in existence must accurately and reliably answer three fundamental business questions:
1. **How much has this customer used?**
2. **What does that usage cost?**
3. **Has the customer reached their plan limits?**

While billing systems seem straightforward in theory, real-world systems must handle:
- **Network Retries**: A client retrying a timed-out request must never be double-charged.
- **Quota Boundaries**: What happens at 999 of 1,000 calls? At exactly 1,000? At 1,001?
- **AI Token Rules**: Discounted cached inputs, output pricing, and reasoning tokens must be calculated accurately.
- **Floating-Point Drift**: Storing monetary amounts as floating-point numbers causes accumulated rounding errors.
- **Webhook Retransmissions**: Stripe frequently sends identical webhook events multiple times; the local state must never be corrupted.

This project implements a multi-tenant SaaS metering and billing engine built with **Node.js, Express, SQLite, and Prisma**, engineered to guarantee **zero double-counts**, **strict quota pre-enforcement**, **exact integer money math**, and **signature-verified Stripe synchronization**.

---

## 2. Feature Overview

- **Multi-Tenant Architecture**: Complete data isolation. Tenant A can never read, modify, or infer usage data belonging to Tenant B.
- **Dual Authentication**: Authenticate seamlessly via `Authorization: Bearer <JWT>` or `x-api-key: <API_KEY>`.
- **Two Tiered Plans**:
  - **FREE**: 1,000 API calls/month, 100,000 AI tokens/month ($0.00/mo).
  - **PRO**: 50,000 API calls/month, 5,000,000 AI tokens/month ($49.00/mo).
- **Idempotent Usage Metering**: Database-level unique constraint on `(tenantId, idempotencyKey)` with response payload caching. Retried requests return the identical response payload with `X-Idempotency-Replay: true`.
- **Pre-Execution Quota Checking**: Quotas are validated **before** any billable action is performed:
  - `HTTP 429 Too Many Requests` (with `Retry-After` header) when monthly quota is exhausted.
  - `HTTP 402 Payment Required` when a tenant's subscription status is `past_due`, `canceled`, or inactive.
- **AI Token Pricing Engine**:
  - Pinned rates for **Standard Input**, **Cached Input** (75% discount), **Standard Output**, and **Reasoning Tokens** (billed at output rate).
  - All financial math is computed and persisted in **Integer Micro-Cents** ($1 = 1,000,000 micro-cents, 1 cent = 10,000 micro-cents).
- **Usage Read API (`GET /usage`)**: Aggregates usage events across the current monthly UTC window, returning total calls, token breakdown, remaining allowances, percent consumed, and exact costs.
- **Stripe Test Mode Integration**:
  - `POST /billing/create-checkout-session` generates Stripe hosted checkout URLs for upgrading to PRO.
  - `POST /webhooks/stripe` verifies cryptographic HMAC signatures using raw request buffers.
  - Forged/tampered webhook signatures are rejected with `HTTP 400 Bad Request`.
  - Replayed webhooks are acknowledged safely (`duplicate: true`) via a persistent `StripeEvent` deduplication ledger.
- **SQLite-Backed Background Worker**:
  - Asynchronous background queue supporting `USAGE_ROLLUP` and `QUOTA_ALERT` jobs.
  - Features atomic locking (`lockedAt`), exponential backoff retries, failure logging, and dead-letter tracking.
- **Deterministic Seed Data**: Seeds 5 distinct demo tenant personas covering fresh free, near-quota (999/1000), exhausted quota (1000/1000), pro tier, and past-due states.
- **Automated Test Suite**: 28 automated integration and unit tests passing 100% green with Jest + Supertest.

---

## 3. Technology Stack ($0 Free Stack)

| Category | Technology | Purpose in This Project |
|---|---|---|
| **Runtime** | Node.js (v18.x or v20.x+) | Asynchronous server execution environment |
| **Framework** | Express.js (v4.21+) | HTTP REST API routing, middleware, and request handling |
| **Database** | SQLite (`prisma/dev.db`) | Local ACID-compliant relational persistence |
| **ORM** | Prisma (v5.22+) | Type-safe schema definition, migrations, and repository queries |
| **Payments** | Stripe SDK (Test Mode) | Hosted subscription checkout and customer management |
| **Webhooks** | Stripe CLI | Local webhook listening and event triggering/replaying |
| **Validation** | Zod (v3.23+) | Request body/header schema validation and clean 4xx error formatting |
| **Authentication** | JWT (`jsonwebtoken`) + API Keys | Stateless token issuance and tenant context resolution |
| **Security** | Helmet + CORS + Custom Redaction | Secure HTTP headers and credential sanitization in logs |
| **Testing** | Jest + Supertest | 28 automated unit and integration tests |

---

## 4. System Architecture

### 4.1 Layered Architecture Pattern

```
+-----------------------------------------------------------------------------------+
|                                  CLIENT LAYER                                     |
|         (PowerShell / Windows Terminal / Postman / Automated Evaluator)          |
+-----------------------------------------------------------------------------------+
       |                                      |                               |
       | Bearer JWT / x-api-key               | Idempotency-Key               | stripe-signature
       v                                      v                               v
+-----------------------------------------------------------------------------------+
|                              EXPRESS HTTP / API LAYER                             |
|  - Helmet Security Headers & CORS                                                 |
|  - Raw Body Buffer Preservation (for Stripe signature verification)              |
|  - Zod Request Schema Validation Middleware                                       |
|  - Tenant Authentication & Authorization Middleware                               |
+-----------------------------------------------------------------------------------+
       |
       +--------------------+--------------------+--------------------+
       |                    |                    |                    |
       v                    v                    v                    v
+---------------+  +---------------+  +---------------+  +--------------------------+
| Auth Routes   |  | Metering Route|  | Usage Routes  |  | Webhook Route            |
| /auth/register|  | POST /generate|  | GET /usage    |  | POST /webhooks/stripe    |
| /auth/login   |  | POST /meter   |  | GET /events   |  |                          |
| /auth/me      |  |               |  | POST /rollup  |  |                          |
+---------------+  +---------------+  +---------------+  +--------------------------+
       |                    |                    |                    |
       v                    v                    v                    v
+-----------------------------------------------------------------------------------+
|                               SERVICE LAYER (Business Logic)                      |
|                                                                                   |
|  1. MeteringService: Idempotency check -> Quota check -> Cost Math -> Atomic Write|
|  2. QuotaService: Evaluates monthly limits -> 429/402 responses                   |
|  3. PricingService: Integer micro-cents math (Cached input & reasoning tokens)    |
|  4. StripeService: Checkout session generation + Webhook signature & deduplication|
|  5. JobWorker: SQLite background queue with atomic locking & exponential backoff  |
+-----------------------------------------------------------------------------------+
       |
       v
+-----------------------------------------------------------------------------------+
|                        REPOSITORY / DATA ACCESS LAYER                             |
|  - TenantRepository, SubscriptionRepository, UsageRepository, StripeEventRepo     |
+-----------------------------------------------------------------------------------+
       |
       v
+-----------------------------------------------------------------------------------+
|                          PRISMA ORM & SQLITE PERSISTENCE                          |
|  - Database: `prisma/dev.db`                                                      |
|  - Unique Constraints: `(tenantId, idempotencyKey)`, `stripeEventId`, `email`     |
|  - Multi-Tenant Isolated Queries                                                  |
+-----------------------------------------------------------------------------------+
```

### 4.2 Stripe Subscription & Webhook Synchronization Path

```
Tenant (Free) ──► POST /billing/create-checkout-session ──► Stripe Hosted Checkout Page
                                                                   │
                                                                   │ (Test Card Payment)
                                                                   ▼
Stripe CLI ◄────────────────── Stripe Servers (Test Mode) ◄────────┘
     │
     │ POST /webhooks/stripe (with stripe-signature)
     ▼
Webhook Controller
     │
     ├──► 1. Verify Cryptographic Signature (Tampered / Bad Secret ──► 400 Bad Request)
     │
     ├──► 2. Query StripeEvent Deduplication Table (Duplicate Event ──► 200 Ignored Safely)
     │
     ├──► 3. Process checkout.session.completed ──► Update Tenant Plan to PRO (50k calls / 5M tokens)
     │
     └──► 4. Record Event ID in StripeEvent Ledger ──► Database Synchronized
```

---

## 5. Project Directory Structure

```text
flyrank-capstone-metering-billing/
│
├── .env.example                     # Environment variable template with safe placeholders
├── .gitignore                       # Git exclusion rules (node_modules, .env, *.db)
├── BUILDLOG.md                      # Transparent AI development log & engineering decisions
├── EVIDENCE.md                      # Verifiable test proofs for every Definition of Done item
├── LICENSE                          # MIT open-source license
├── README.md                        # Master documentation & complete user manual
├── capstone.yaml                    # Machine-readable submission manifest (run, seed, test)
├── package.json                     # Node.js project manifest & npm scripts
├── postman_collection.json          # Pre-built Postman collection for all API operations
│
├── docs/
│   └── architecture.md              # Deep architectural design specification
│
├── prisma/
│   ├── dev.db                       # Local SQLite database (generated upon setup)
│   ├── schema.prisma                # Prisma data models, relations, constraints & indexes
│   └── seed.js                      # Deterministic seed script (5 demo tenant personas)
│
├── src/
│   ├── app.js                       # Express application assembly, middleware, and routes
│   ├── server.js                    # HTTP server entrypoint & graceful shutdown
│   │
│   ├── config/
│   │   ├── env.js                   # Zod-validated environment variables
│   │   ├── plans.config.js          # Free and Pro plan definitions and quotas
│   │   └── pricing.config.js        # Pinned token pricing constants in integer micro-cents
│   │
│   ├── controllers/
│   │   ├── auth.controller.js       # Register, login, and tenant context endpoints
│   │   ├── billing.controller.js    # Plans and Stripe Checkout session endpoints
│   │   ├── metering.controller.js   # POST /generate and POST /meter endpoints
│   │   ├── usage.controller.js      # GET /usage and recent events endpoints
│   │   └── webhook.controller.js    # POST /webhooks/stripe signature-verified endpoint
│   │
│   ├── db/
│   │   └── prisma.js                # Prisma Client singleton
│   │
│   ├── jobs/
│   │   ├── quotaAlert.job.js        # Background job: Quota 80%/100% warning check
│   │   └── usageRollup.job.js       # Background job: Usage aggregation & summary
│   │
│   ├── middleware/
│   │   ├── auth.js                  # Bearer JWT & x-api-key authentication middleware
│   │   ├── errorHandler.js          # Centralized error handler (400, 401, 402, 429, 500)
│   │   └── validate.js              # Zod request validation middleware
│   │
│   ├── repositories/
│   │   ├── job.repository.js        # SQLite job queue data access
│   │   ├── stripeEvent.repository.js# Webhook deduplication ledger data access
│   │   ├── subscription.repository.js# Plan and subscription state data access
│   │   ├── tenant.repository.js     # Tenant data access
│   │   └── usage.repository.js      # UsageEvent persistence & monthly rollup aggregation
│   │
│   ├── services/
│   │   ├── auth/auth.service.js     # JWT issuance, verification, and API key generation
│   │   ├── metering/metering.service.js # Idempotent generation & response replay
│   │   ├── pricing/pricing.service.js   # Integer micro-cents token & call pricing math
│   │   ├── quota/quota.service.js       # Boundary pre-checks & 429/402 resolution
│   │   └── stripe/stripe.service.js     # Stripe SDK wrapper, Checkout, & webhook handler
│   │
│   ├── utils/
│   │   ├── errors.js                # Custom AppError hierarchy
│   │   └── logger.js                # Sanitized logger (redacts secrets, tokens, passwords)
│   │
│   └── workers/
│       ├── index.js                 # Standalone background worker process runner
│       └── jobWorker.js             # SQLite polling worker loop with exponential backoff
│
└── tests/
    ├── auth/auth.test.js            # Auth, JWT, and input validation tests
    ├── jobs/jobWorker.test.js       # Background job execution, retries, and failure tests
    ├── metering/idempotency.test.js # Acceptance Probe 1: Idempotency & duplicate prevention
    ├── pricing/pricing.test.js      # Acceptance Probe 5: Pinned pricing & integer math
    ├── quota/quota.test.js          # Acceptance Probe 2: Quota boundary tests (999, 1000, 1001)
    ├── stripe/stripe.test.js        # Acceptance Probes 3 & 4: Checkout, webhooks, deduplication
    └── tenant-isolation/tenant-isolation.test.js # Multi-tenant data isolation tests
```

---

## 6. Windows Setup Prerequisites

Before running the application on a Windows machine, ensure the following free software tools are installed.

### 1. Node.js (v18.x or v20.x+)
- **Why it is required**: Executes the JavaScript backend server, background worker, and Prisma client.
- **Verify installation in PowerShell**:
  ```powershell
  node --version
  npm --version
  ```
  *(Expected: `v18.x.x` or `v20.x.x` / npm `9.x.x` or higher)*

### 2. Git
- **Why it is required**: Clones the repository and manages version control.
- **Verify installation in PowerShell**:
  ```powershell
  git --version
  ```

### 3. Stripe CLI (Optional for live webhook testing; automated tests mock webhooks locally)
- **Why it is required**: Forwards test-mode webhook events from Stripe to `http://localhost:3000/webhooks/stripe`.
- **Install on Windows**: Download the Windows executable from [Stripe CLI Releases](https://github.com/stripe/stripe-cli/releases) or via Scoop/Chocolatey (`scoop install stripe` or `choco install stripe-cli`).
- **Verify installation in PowerShell**:
  ```powershell
  stripe --version
  ```

> [!NOTE]
> **No Docker is required.** This project uses native SQLite and Node.js.

---

## 7. Complete Windows Local Setup

Follow these exact steps from a fresh Windows Terminal (PowerShell) window:

### Step 1 — Clone the Repository
```powershell
git clone https://github.com/flyrank-intern/flyrank-capstone-metering-billing.git
cd flyrank-capstone-metering-billing
```

### Step 2 — Install Dependencies
```powershell
npm install
```

### Step 3 — Create Local Environment Configuration
Copy the template configuration file:
```powershell
Copy-Item .env.example .env
```

The default `.env` is pre-configured for local testing:
```ini
PORT=3000
NODE_ENV=development
DATABASE_URL="file:./dev.db"
JWT_SECRET=demo_jwt_secret_key_flyrank_capstone_2026_super_secure_replace_in_production
STRIPE_SECRET_KEY=sk_test_placeholder_key
STRIPE_WEBHOOK_SECRET=whsec_placeholder_secret
STRIPE_PRO_PRICE_ID=price_placeholder_pro_monthly
WORKER_POLL_INTERVAL_MS=3000
```

### Step 4 — Initialize SQLite Database Schema
Synchronize the Prisma schema to create the local SQLite database (`dev.db`):
```powershell
npm run prisma:push
```

### Step 5 — Seed Demo Tenants & Plans
Seed the database with the 5 demo tenant personas:
```powershell
npm run seed
```

Output:
```text
Seeding FlyRank Metering & Billing database...
Seeded Plans: FREE ($0) and PRO ($49/mo)
Seeded 5 Demo Tenants:
- Fresh Free Tenant: apiKey = fr_test_fresh_free_key_11111
- Near Quota Tenant (999/1000 used): apiKey = fr_test_near_quota_key_22222
- Exhausted Quota Tenant (1000/1000 used): apiKey = fr_test_exhausted_key_33333
- Pro Tier Tenant (50k/5M limit): apiKey = fr_test_pro_tier_key_44444
- Past Due Tenant (status=past_due): apiKey = fr_test_lapsed_sub_key_55555
Database seeding completed successfully.
```

### Step 6 — Start the Backend Server
```powershell
npm start
```

Output:
```text
[INFO] 2026-08-23T... - FlyRank Usage Metering & Billing Engine running on http://localhost:3000
[INFO] 2026-08-23T... - Environment: development
[INFO] 2026-08-23T... - Background Job Worker started polling...
```

### Step 7 — Verify Server Health
Open a second PowerShell window and test the health endpoint:
```powershell
Invoke-RestMethod -Uri "http://localhost:3000/health" -Method Get
```

Expected response:
```json
{
  "status": "healthy",
  "timestamp": "2026-08-23T...",
  "service": "flyrank-metering-billing-engine"
}
```

---

## 8. Quick Start (For Experienced Developers)

```powershell
git clone https://github.com/flyrank-intern/flyrank-capstone-metering-billing.git
cd flyrank-capstone-metering-billing
npm install
Copy-Item .env.example .env
npm run prisma:push
npm run seed
npm test
npm start
```

---

## 9. Authentication & Authorization Guide

The engine supports two interchangeable authentication methods for all protected endpoints:

### Method A: API Key Authentication (Recommended for API clients / curl / Postman)
Pass the tenant's API key in the `x-api-key` header:
```text
x-api-key: fr_test_fresh_free_key_11111
```

### Method B: Bearer JWT Authentication
1. Login with an API key via `POST /auth/login` or register a new tenant via `POST /auth/register`.
2. Extract the returned `token`.
3. Pass the token in the `Authorization` header:
```text
Authorization: Bearer <YOUR_JWT_TOKEN>
```

---

## 10. Complete API Reference

### 1. Health Check
- **URL**: `GET /health`
- **Auth Required**: No
- **Description**: Verifies backend server health.
- **Success Response (200 OK)**:
  ```json
  {
    "status": "healthy",
    "timestamp": "2026-08-23T17:00:00.000Z",
    "service": "flyrank-metering-billing-engine"
  }
  ```

---

### 2. Register Tenant
- **URL**: `POST /auth/register`
- **Auth Required**: No
- **Headers**: `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "name": "New Organization",
    "email": "org@example.com"
  }
  ```
- **Success Response (201 Created)**:
  ```json
  {
    "success": true,
    "data": {
      "tenant": {
        "id": "uuid-v4-string",
        "name": "New Organization",
        "email": "org@example.com",
        "apiKey": "fr_82f1b402...",
        "subscription": {
          "plan": {
            "name": "FREE",
            "monthlyApiQuota": 1000,
            "monthlyTokenQuota": 100000
          }
        }
      },
      "token": "eyJhbGciOi..."
    }
  }
  ```

---

### 3. Login with API Key
- **URL**: `POST /auth/login`
- **Auth Required**: No
- **Headers**: `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "apiKey": "fr_test_fresh_free_key_11111"
  }
  ```
- **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "tenant": {
        "id": "tenant-uuid",
        "name": "Acme Corp (Fresh Free)",
        "email": "acme@example.com"
      },
      "token": "eyJhbGciOi..."
    }
  }
  ```

---

### 4. Get Current Tenant Context
- **URL**: `GET /auth/me`
- **Auth Required**: Yes (`x-api-key` or `Authorization: Bearer <token>`)
- **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "tenant": {
        "id": "tenant-uuid",
        "name": "Acme Corp (Fresh Free)",
        "email": "acme@example.com",
        "apiKey": "fr_test_fresh_free_key_11111",
        "subscription": {
          "status": "active",
          "plan": { "name": "FREE" }
        }
      }
    }
  }
  ```

---

### 5. Billable AI Generation (`POST /generate`)
- **URL**: `POST /generate`
- **Auth Required**: Yes (`x-api-key` or `Authorization: Bearer <token>`)
- **Mandatory Header**: `Idempotency-Key: <UNIQUE_STRING>`
- **Request Body**:
  ```json
  {
    "prompt": "Summarize quarterly financial statements",
    "model": "flyrank-simulated-llm-v1",
    "inputTokens": 1000,
    "cachedInputTokens": 500,
    "outputTokens": 200,
    "reasoningTokens": 100
  }
  ```
- **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "model": "flyrank-simulated-llm-v1",
      "output": "[SIMULATED GENERATION] Successfully processed 1800 tokens for prompt.",
      "usage": {
        "inputTokens": 1000,
        "cachedInputTokens": 500,
        "outputTokens": 200,
        "reasoningTokens": 100,
        "totalTokens": 1800
      },
      "pricing": {
        "tokenCostMicroCents": 7875,
        "apiCallCostMicroCents": 1000,
        "totalCostMicroCents": 8875,
        "totalCostCents": 1,
        "totalCostFormatted": "$0.0089",
        "breakdown": {
          "input": { "tokens": 1000, "ratePer1kMicroCents": 3000, "costMicroCents": 3000 },
          "cachedInput": { "tokens": 500, "ratePer1kMicroCents": 750, "costMicroCents": 375 },
          "output": { "tokens": 200, "ratePer1kMicroCents": 15000, "costMicroCents": 3000 },
          "reasoning": { "tokens": 100, "ratePer1kMicroCents": 15000, "costMicroCents": 1500 }
        }
      }
    },
    "metering": {
      "isDuplicate": false,
      "usageEventId": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "costMicroCents": 8875
    }
  }
  ```
- **Idempotent Replay**: If the same request is sent with the same `Idempotency-Key`, response header `X-Idempotency-Replay: true` is attached and `metering.isDuplicate: true`.
- **Error Responses**:
  - `400 Bad Request`: Missing `Idempotency-Key` or negative token counts.
  - `429 Too Many Requests`: Usage quota exceeded (includes `Retry-After`).
  - `402 Payment Required`: Subscription status is `past_due` or `canceled`.

---

### 6. Read Tenant Monthly Usage Summary (`GET /usage`)
- **URL**: `GET /usage`
- **Auth Required**: Yes (`x-api-key` or `Authorization: Bearer <token>`)
- **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "tenant": {
        "id": "tenant-uuid",
        "name": "Acme Corp (Fresh Free)",
        "email": "acme@example.com"
      },
      "plan": {
        "name": "FREE",
        "priceCents": 0,
        "currency": "USD"
      },
      "subscription": {
        "status": "active",
        "currentPeriodStart": "2026-08-01T00:00:00.000Z",
        "currentPeriodEnd": "2026-08-31T23:59:59.999Z"
      },
      "usage": {
        "apiCalls": {
          "used": 1,
          "limit": 1000,
          "remaining": 999,
          "percentUsed": 0.1
        },
        "tokens": {
          "used": 1800,
          "limit": 100000,
          "remaining": 98200,
          "percentUsed": 1.8,
          "breakdown": {
            "inputTokens": 1000,
            "cachedInputTokens": 500,
            "outputTokens": 200,
            "reasoningTokens": 100
          }
        }
      },
      "cost": {
        "totalMicroCents": 8875,
        "totalCents": 1,
        "formatted": "$0.0089"
      }
    }
  }
  ```

---

### 7. List Recent Usage Events (`GET /usage/events`)
- **URL**: `GET /usage/events`
- **Auth Required**: Yes
- **Success Response (200 OK)**: Returns the latest 50 usage events for the authenticated tenant.

---

### 8. Trigger Background Usage Rollup Job (`POST /usage/rollup-job`)
- **URL**: `POST /usage/rollup-job`
- **Auth Required**: Yes
- **Success Response (202 Accepted)**:
  ```json
  {
    "success": true,
    "message": "Background usage rollup job enqueued",
    "data": {
      "jobId": "job-uuid",
      "status": "PENDING"
    }
  }
  ```

---

### 9. List Subscription Plans (`GET /billing/plans`)
- **URL**: `GET /billing/plans`
- **Auth Required**: No
- **Success Response (200 OK)**: Lists all available plans (FREE, PRO) with quota limits and prices.

---

### 10. Create Stripe Checkout Session (`POST /billing/create-checkout-session`)
- **URL**: `POST /billing/create-checkout-session`
- **Auth Required**: Yes
- **Request Body**:
  ```json
  {
    "successUrl": "https://example.com/billing/success?session_id={CHECKOUT_SESSION_ID}",
    "cancelUrl": "https://example.com/billing/cancel"
  }
  ```
- **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "sessionId": "cs_test_...",
      "url": "https://checkout.stripe.com/c/pay/cs_test_...",
      "plan": "PRO",
      "priceCents": 4900
    }
  }
  ```

---

### 11. Stripe Webhook Receiver (`POST /webhooks/stripe`)
- **URL**: `POST /webhooks/stripe`
- **Auth Required**: Cryptographic Stripe HMAC signature (`stripe-signature` header)
- **Handles**: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
- **Success Response (200 OK)**:
  ```json
  {
    "received": true,
    "data": {
      "received": true,
      "duplicate": false,
      "eventId": "evt_12345",
      "eventType": "checkout.session.completed"
    }
  }
  ```
- **Signature Failure (400 Bad Request)**:
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Webhook signature verification failed: ..."
    }
  }
  ```

---

## 11. Testing APIs from Windows Terminal

Run these PowerShell commands in Windows Terminal to test every feature.

### 1. Register a New Tenant
```powershell
$headers = @{ "Content-Type" = "application/json" }
$body = @{ name = "Alpha Corp"; email = "alpha@example.com" } | ConvertTo-Json
$res = Invoke-RestMethod -Uri "http://localhost:3000/auth/register" -Method Post -Headers $headers -Body $body
$res | ConvertTo-Json -Depth 5
```

### 2. Make a Billable Request (`POST /generate`)
```powershell
$headers = @{
    "Content-Type" = "application/json"
    "x-api-key" = "fr_test_fresh_free_key_11111"
    "Idempotency-Key" = "win-term-key-001"
}
$body = @{
    prompt = "Summarize technical documentation"
    inputTokens = 1200
    cachedInputTokens = 600
    outputTokens = 300
    reasoningTokens = 150
} | ConvertTo-Json

$res = Invoke-RestMethod -Uri "http://localhost:3000/generate" -Method Post -Headers $headers -Body $body
$res | ConvertTo-Json -Depth 5
```

### 3. Test Idempotency Retry (Run the Exact Same Command Again)
```powershell
# Re-run the exact command above with the SAME Idempotency-Key: "win-term-key-001"
$res = Invoke-RestMethod -Uri "http://localhost:3000/generate" -Method Post -Headers $headers -Body $body
$res | ConvertTo-Json -Depth 5
# Notice that isDuplicate is true and no second usage row is added!
```

### 4. Check Monthly Usage (`GET /usage`)
```powershell
$headers = @{ "x-api-key" = "fr_test_fresh_free_key_11111" }
$res = Invoke-RestMethod -Uri "http://localhost:3000/usage" -Method Get -Headers $headers
$res | ConvertTo-Json -Depth 5
```

### 5. Test Quota Exhaustion (Probe 2 with Near-Quota Tenant)
```powershell
# Tenant 2 has 999 calls seeded. Call 1 reaches 1000/1000 (Allowed):
$headers1 = @{
    "Content-Type" = "application/json"
    "x-api-key" = "fr_test_near_quota_key_22222"
    "Idempotency-Key" = "boundary-call-1000"
}
$body1 = @{ inputTokens = 10; outputTokens = 10 } | ConvertTo-Json
$res1 = Invoke-RestMethod -Uri "http://localhost:3000/generate" -Method Post -Headers $headers1 -Body $body1
Write-Host "Call at 1000/1000 succeeded!" -ForegroundColor Green

# Call 2 attempts 1001/1000 -> Blocked with 429:
$headers2 = @{
    "Content-Type" = "application/json"
    "x-api-key" = "fr_test_near_quota_key_22222"
    "Idempotency-Key" = "boundary-call-1001"
}
try {
    $res2 = Invoke-RestMethod -Uri "http://localhost:3000/generate" -Method Post -Headers $headers2 -Body $body1
} catch {
    Write-Host "Expected 429 Quota Exceeded Caught!" -ForegroundColor Yellow
    $_.ErrorDetails.Message
}
```

### 6. Test Past-Due Subscription (HTTP 402 Payment Required)
```powershell
$headers = @{
    "Content-Type" = "application/json"
    "x-api-key" = "fr_test_lapsed_sub_key_55555"
    "Idempotency-Key" = "past-due-key-001"
}
$body = @{ inputTokens = 10; outputTokens = 10 } | ConvertTo-Json
try {
    $res = Invoke-RestMethod -Uri "http://localhost:3000/generate" -Method Post -Headers $headers -Body $body
} catch {
    Write-Host "Expected 402 Payment Required Caught!" -ForegroundColor Yellow
    $_.ErrorDetails.Message
}
```

---

## 12. Testing with Postman (Step-by-Step)

### Setup Instructions in Postman:
1. Open Postman.
2. Set up a Collection Variable:
   - `baseUrl` = `http://localhost:3000`
   - `apiKey` = `fr_test_fresh_free_key_11111`
3. In each request, add the header:
   - `x-api-key`: `{{apiKey}}`
4. For `POST /generate`, add the header:
   - `Idempotency-Key`: `pm-test-key-101`

---

## 13. Postman Collection Import

The repository includes a ready-to-use Postman collection: [`postman_collection.json`](file:///d:/HARDIK/AFTER%20COLLEGE/FLYRANK%20AI/CAPSTONES/LLM%20Usage%20Metering%20&%20Billing%20Service/flyrank-capstone-metering-billing/postman_collection.json).

### How to Import:
1. In Postman, click **Import** (top left).
2. Select or drag-and-drop `postman_collection.json` from the root directory.
3. The imported collection **"FlyRank Usage Metering & Billing Engine API"** includes 6 organized folders:
   - `1. System Health`
   - `2. Authentication`
   - `3. Usage Metering & Generation`
   - `4. Quota Boundary Scenarios`
   - `5. Usage Read & Reporting`
   - `6. Billing & Stripe Test Mode`

---

## 14. Feature-by-Feature Exploration Guide

Follow this recommended testing flow:

```text
Step 1: Start backend (`npm start`)
Step 2: Check health (`GET /health`)
Step 3: Authenticate tenant (`POST /auth/login` or `GET /auth/me`)
Step 4: Check initial zero usage (`GET /usage`)
Step 5: Send first billable generation (`POST /generate`)
Step 6: Verify usage incremented (`GET /usage`)
Step 7: Retry generation with SAME idempotency key -> Observe duplicate detection (`isDuplicate: true`)
Step 8: Switch to near-quota tenant (`x-api-key: fr_test_near_quota_key_22222`)
Step 9: Hit 1000/1000 boundary (200 OK) -> Send next request -> Observe 429 Too Many Requests
Step 10: Create Stripe Checkout Session (`POST /billing/create-checkout-session`)
Step 11: Trigger Stripe webhook upgrade -> Verify tenant flips to PRO
Step 12: Check usage on upgraded tenant -> Verify limits increased to 50k calls / 5M tokens
Step 13: Run automated test suite (`npm test`) -> All 28 tests green
```

---

## 15. Idempotency & Duplicate Prevention Deep-Dive

### The Core Problem:
A client sends a billable AI generation request. The server processes the generation and records usage. Before the response reaches the client, a transient network disconnect occurs. The client retries the request. In a naive system, the tenant is billed twice.

### How Our Engine Solves This:
```text
Client Request #1 (Idempotency-Key: abc-123)
  ├── 1. Query UsageEvent table for (tenantId, "abc-123") -> NOT FOUND
  ├── 2. Pre-check Quota -> OK
  ├── 3. Execute generation & calculate integer cost
  ├── 4. Atomically insert UsageEvent with serialized response payload
  └── 5. Return HTTP 200 (isDuplicate: false)

Client Request #2 (Idempotency-Key: abc-123)
  ├── 1. Query UsageEvent table for (tenantId, "abc-123") -> FOUND!
  ├── 2. Deserialize stored response payload
  └── 3. Immediately return HTTP 200 (Header: X-Idempotency-Replay: true, isDuplicate: true)
         * ZERO duplicate usage events inserted *
         * ZERO quota double-decrement *
```

---

## 16. Quota Enforcement & Boundary Semantics

| Scenario | Tenant Plan | Current Usage | Requested Amount | Result | Status Code |
|---|---|---|---|---|---|
| **Under Limit** | FREE (1,000 limit) | 500 calls | 1 call | Allowed (501/1000) | `200 OK` |
| **Exact Boundary** | FREE (1,000 limit) | 999 calls | 1 call | Allowed (1000/1000) | `200 OK` |
| **Exceeded Limit** | FREE (1,000 limit) | 1,000 calls | 1 call | Rejected (1001 > 1000) | `429 Too Many Requests` |
| **Token Overflow**| FREE (100k limit) | 50,000 tokens | 60,000 tokens | Rejected (110k > 100k) | `429 Too Many Requests` |
| **Unpaid Plan** | FREE (Status: `past_due`)| Any | Any | Blocked (Requires payment) | `402 Payment Required` |

---

## 17. Token Pricing & Integer Money Engine

### Why Integer Micro-Cents?
In standard floating-point arithmetic:
```javascript
0.1 + 0.2 === 0.30000000000000004 // Floating point drift
```
To eliminate rounding drift, all prices in this project are represented as **Integer Micro-Cents**:
- **1 USD** = 100 Cents = **1,000,000 Micro-Cents**
- **1 Cent** = **10,000 Micro-Cents**

### Pricing Formula:
$$\text{Cost}_{\text{Total}} = \frac{\text{Input} \times 3000}{1000} + \frac{\text{CachedInput} \times 750}{1000} + \frac{\text{Output} \times 15000}{1000} + \frac{\text{Reasoning} \times 15000}{1000} + (\text{Calls} \times 1000)$$

---

## 18. Stripe Test Mode Integration Guide

1. Log into your [Stripe Dashboard](https://dashboard.stripe.com) and toggle **Test Mode** on (orange banner).
2. Retrieve your **Secret Key** (`sk_test_...`) from **Developers $\rightarrow$ API keys**.
3. Place `sk_test_...` in your `.env` file as `STRIPE_SECRET_KEY`.
4. When testing checkout, use Stripe's official test cards:
   - **Card Number**: `4242 4242 4242 4242`
   - **Expiration**: Any future date (e.g., `12/34`)
   - **CVC**: Any 3 digits (e.g., `123`)
   - **ZIP**: Any valid format (e.g., `90210`)

---

## 19. Stripe CLI Windows Setup & Webhook Forwarding

To test real Stripe webhooks locally on Windows:

1. **Log in to Stripe CLI**:
   ```powershell
   stripe login
   ```
2. **Start Webhook Forwarding**:
   ```powershell
   stripe listen --forward-to localhost:3000/webhooks/stripe
   ```
   *The CLI will display a signing secret: `whsec_...`.*
3. **Set Webhook Secret**:
   Copy the `whsec_...` string and set it in your `.env` file as `STRIPE_WEBHOOK_SECRET`.
4. **Trigger Test Events via Stripe CLI**:
   ```powershell
   # Trigger checkout completion
   stripe trigger checkout.session.completed

   # Trigger subscription cancellation
   stripe trigger customer.subscription.deleted
   ```

---

## 20. Webhook Cryptographic Security & Deduplication

### Security Guarantees:
1. **Raw Body Preserved**: `express.json({ verify: (req, res, buf) => { req.rawBody = buf; } })` preserves the exact raw payload buffer.
2. **HMAC Verification**: `stripe.webhooks.constructEvent(rawBody, signature, secret)` validates the cryptographic signature.
3. **Forgery Refusal**: Forged signatures or tampered payloads immediately return `HTTP 400 Bad Request` without modifying the database.
4. **Deduplication Ledger**: When an event arrives, `StripeEvent` table is checked. If the event was already processed, it returns `HTTP 200` with `{ duplicate: true }` without repeating actions.

---

## 21. Automated Test Suite

Run the full automated test suite:
```powershell
npm test
```

### Coverage Breakdown (28 Tests Across 7 Suites):
- `tests/pricing/pricing.test.js`: Pinned rates, 75% cached discount, reasoning tokens as output, integer micro-cents.
- `tests/metering/idempotency.test.js` (**Probe 1**): Idempotent generation, single database row guarantee, exact replay.
- `tests/quota/quota.test.js` (**Probe 2**): 999 boundary allowed, 1000 limit allowed, 1001 rejected with 429 & `Retry-After`, 402 on unpaid.
- `tests/stripe/stripe.test.js` (**Probes 3 & 4**): Checkout creation, valid webhook Free -> Pro flip, forged webhook 400 rejection, duplicate webhook deduplication.
- `tests/tenant-isolation/tenant-isolation.test.js`: Multi-tenant data isolation and non-conflicting idempotency keys.
- `tests/jobs/jobWorker.test.js`: Asynchronous job execution, retry backoff, and dead-letter handling.
- `tests/auth/auth.test.js`: JWT issuance, API key auth, 401 on unauthorized, and clean 400 on malformed input.

---

## 22. Database & Prisma Operations

- **Database File**: Stored locally in `prisma/dev.db` (SQLite).
- **Push Schema**: `npm run prisma:push`
- **Seed Database**: `npm run seed`
- **Inspect Database Visually (Prisma Studio)**:
  ```powershell
  npx prisma studio
  ```
  *(Opens interactive database viewer at `http://localhost:5555`)*

---

## 23. Windows Troubleshooting Guide

| Issue | Root Cause | Solution |
|---|---|---|
| **Port 3000 Already in Use** | Another process is using port 3000 | In PowerShell, find and terminate the process: `Get-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess \| Stop-Process -Force` or change `PORT=3001` in `.env`. |
| **`'Billing' is not recognized`** | Path containing `&` broke cmd.exe script | All `package.json` scripts are updated to invoke Node.js directly. Run `npm test` or `node ./node_modules/jest/bin/jest.js`. |
| **`Webhook signature verification failed`** | `STRIPE_WEBHOOK_SECRET` in `.env` doesn't match `stripe listen` | Copy the `whsec_...` secret displayed in the Stripe CLI terminal into `.env` and restart the server. |
| **`HTTP 401 Authentication Required`** | Missing or invalid API key | Add `x-api-key: fr_test_fresh_free_key_11111` to your request headers. |
| **`HTTP 429 Quota Exceeded`** | The tenant has exhausted its monthly allowance | Upgrade the tenant to PRO via Stripe or use a fresh tenant. |

---

## 24. Reset / Clean Restart Instructions

To reset the database to a completely clean state:
```powershell
# 1. Stop the running server (Ctrl + C)
# 2. Push schema freshly to SQLite
npm run prisma:push

# 3. Seed demo data
npm run seed

# 4. Restart server
npm start
```

---

## 25. Environment Variables Reference

| Variable | Required | Default Value | Purpose |
|---|---|---|---|
| `PORT` | No | `3000` | HTTP server listening port |
| `NODE_ENV` | No | `development` | Environment mode (`development`, `test`, `production`) |
| `DATABASE_URL` | Yes | `"file:./dev.db"` | SQLite database connection string |
| `JWT_SECRET` | Yes | `demo_jwt_secret_key...` | Cryptographic secret for signing JWT tokens |
| `STRIPE_SECRET_KEY` | No (for tests) | `sk_test_placeholder` | Stripe Test Mode Secret Key |
| `STRIPE_WEBHOOK_SECRET` | No (for tests) | `whsec_placeholder` | Stripe Webhook Signing Secret |
| `STRIPE_PRO_PRICE_ID` | No | `price_placeholder_pro`| Stripe Price ID for PRO plan |
| `WORKER_POLL_INTERVAL_MS` | No | `3000` | Polling frequency for background job worker |

---

## 26. HTTP Status Codes Reference

| Status Code | Meaning in This System |
|---|---|
| **`200 OK`** | Request succeeded (or idempotent duplicate safely replayed). |
| **`201 Created`** | New tenant organization registered. |
| **`202 Accepted`** | Asynchronous background job enqueued. |
| **`400 Bad Request`** | Validation failure, missing required fields, or invalid webhook signature. |
| **`401 Unauthorized`** | Missing or invalid JWT token / API key. |
| **`402 Payment Required`** | Subscription is `past_due`, `canceled`, or requires an upgrade. |
| **`404 Not Found`** | Resource or route not found. |
| **`409 Conflict`** | Email already registered. |
| **`429 Too Many Requests`** | Monthly API call or AI token quota exceeded (includes `Retry-After`). |
| **`500 Internal Server Error`** | Unhandled internal server error. |

---

## 27. Security & Repository Hygiene

- **Zero Committed Secrets**: `.env` is git-ignored. `.env.example` uses safe placeholders.
- **Credential Sanitization**: The structured logger automatically scrubs API keys, Bearer tokens, passwords, and Stripe secrets from console logs.
- **Safe Error Suppression**: Database internals and stack traces are hidden from API error responses.

---

## 28. Explicit Limitations & Non-Goals

- **Backend-Only**: No frontend HTML/CSS/React UI is included.
- **Simulated AI Tokens**: Token quantities are submitted in request bodies; no external OpenAI/Gemini/Anthropic API keys are required.
- **Stripe Test Mode Only**: Real credit cards and real money movements are strictly excluded.

---

## 29. FlyRank Capstone Compliance Checklist

- [x] **Layered Architecture**: Data / Logic / HTTP strictly separated.
- [x] **Boundary Validation**: Zod middleware produces clean 4xx responses, never unhandled 500s.
- [x] **Persistent Idempotency**: Zero double-counts under retries (Acceptance Probe 1).
- [x] **Quota Boundaries**: Honest 429 and 402 responses with `Retry-After` (Acceptance Probe 2).
- [x] **Integer Pricing**: Pinned constants, cached input discount, reasoning tokens as output (Acceptance Probe 5).
- [x] **Stripe Synchronization**: Verified webhooks flip Free $\rightarrow$ Pro live (Acceptance Probe 3).
- [x] **Webhook Security**: Forged signatures return 400; duplicate webhooks deduplicated (Acceptance Probe 4).
- [x] **Background Worker**: SQLite-backed persistent queue with retries and exponential backoff.
- [x] **Automated Tests**: 28 tests passing with Jest + Supertest.
- [x] **Complete Documentation**: README, EVIDENCE.md, BUILDLOG.md, capstone.yaml, and architecture.md.

---

## 30. Recommended 6-Minute Evaluator Demo Script

| Time | Action | What to Demonstrate |
|---|---|---|
| **0:00 - 1:00** | Run `npm run seed` and `npm start` | Show server running and seed data loaded. |
| **1:00 - 2:00** | Send `/generate` with key `idem-01` | Show successful generation, token breakdown, and integer pricing. |
| **2:00 - 3:00** | Resend `/generate` with key `idem-01` | Show `X-Idempotency-Replay: true`, `isDuplicate: true`, and zero new database rows. |
| **3:00 - 4:00** | Call `/generate` with Near-Quota Tenant | 1st call reaches 1000/1000 (200 OK). 2nd call triggers 429 Too Many Requests. |
| **4:00 - 5:00** | Call `GET /usage` | Show accurate monthly usage summary and cost calculation. |
| **5:00 - 6:00** | Run `npm test` | Show all 28 automated test cases passing green on screen. |

---

## 31. Common Mistakes to Avoid

1. **Forgetting the `Idempotency-Key` Header**: Billable endpoints require `Idempotency-Key`.
2. **Forgetting Authentication**: Include `x-api-key: <API_KEY>` or `Authorization: Bearer <TOKEN>`.
3. **Looking for a Web UI**: This is a backend-only REST API. Use Terminal, Postman, or tests.
4. **Modifying SQLite Directly During Execution**: Use Prisma or REST APIs to ensure ACID consistency.

---

## 32. License

[MIT License](LICENSE) — Copyright (c) 2026 FlyRank AI Intern.

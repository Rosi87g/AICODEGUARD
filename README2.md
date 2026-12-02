# AI CodeGuard

> **AI-powered software incident investigation, root-cause analysis, code-fix generation, human approval, patch application, and validation platform.**

AI CodeGuard is designed as an engineering workflow rather than a generic IT helpdesk. A software issue is reported, triaged, assigned to the responsible engineering team/developer, investigated by AI agents, converted into a proposed code fix, reviewed by a human, patched, and validated.

---

## 1. Core Workflow

```text
Software Issue Reporter
        │
        ▼
Engineering Triage
        │
        ├── Project / Application
        ├── Severity
        ├── Priority
        ├── Team
        └── Developer
        │
        ▼
AI CodeGuard Developer Workspace
        │
        ▼
      Incident
        │
        ▼
┌──────────────────────────┐
│ Incident Agent           │
│ Code Agent               │
│ Log Agent                │
│ Root Cause Agent         │
│ Fix Agent                │
│ Validation Agent         │
└────────────┬─────────────┘
             │
             ▼
      Root Cause Found
             │
             ▼
       Patch Generated
             │
             ▼
      Human Approval
        │         │
     Reject      Approve
        │         │
        ▼         ▼
   Rework      Patch Apply
                  │
                  ▼
             Validation
             │        │
          Pass       Fail
             │        │
             ▼        ▼
          Resolved  Validation Failed
```

### Portal structure

| Portal | Port | Purpose |
|---|---:|---|
| Software Issue Reporter | `5173` | Submit software issues |
| Engineering Triage | `5174` | Severity, priority, project, team and developer assignment |
| AI CodeGuard Developer Workspace | `5175` | Investigation, AI analysis, patch approval and validation |
| Spring Boot API | `8081` | Main backend |
| FastAPI Agent Service | `9000` | AI investigation/orchestration |

---

# 2. AI Agent Pipeline

```text
Ticket
  ↓
Incident
  ↓
Incident Agent
  ↓
Code Agent + Log Agent
  ↓
Root Cause Agent
  ↓
Fix Agent
  ↓
Human Approval
  ↓
Patch Application
  ↓
Validation Agent
  ↓
Resolved
```

The important design principle is **human-in-the-loop**: CodeGuard can investigate and generate a fix, but the developer approves the proposed patch before the workflow proceeds.

---

# 3. Incident Lifecycle

Current incident states include:

```text
CREATED
   ↓
ASSIGNED
   ↓
INVESTIGATING
   ↓
ROOT_CAUSE_IDENTIFIED
   ↓
PATCH_GENERATED
   ↓
AWAITING_APPROVAL
   ↓
PATCH_APPLIED
   ↓
VALIDATING
   ↓
RESOLVED
```

Failure / alternate states include:

```text
INVESTIGATION_FAILED
PATCH_FAILED
VALIDATION_FAILED
ALREADY_RESOLVED
PR_OPENED
```

---

# 4. Seven-Day Engineering Results

The following numbers are based on the **six ShopFlow incidents explicitly reviewed during the project work**.

> **Important:** these are outcome metrics, not fabricated production telemetry. The available project evidence does not contain a complete per-day incident-count history for all seven days, so the README does not invent daily error percentages.

## KPI Snapshot

| KPI | Result |
|---|---:|
| Incidents reviewed | **6** |
| Fully fixed | **4** |
| Partially fixed | **1** |
| Not fixed | **1** |
| Full-fix rate | **66.7%** |
| Outcome success including partial fix | **83.3%** |
| Unresolved rate | **16.7%** |

---

# 5. Incident Fix Graph

```mermaid
xychart-beta
    title "AI CodeGuard — Incident Fix Outcomes"
    x-axis ["Fully Fixed", "Partially Fixed", "Not Fixed"]
    y-axis "Incidents" 0 --> 4
    bar [4, 1, 1]
```

### Outcome interpretation

```text
Fully Fixed       ████████████████████  4
Partially Fixed   █████                 1
Not Fixed         █████                 1
```

The six reviewed incidents therefore produced:

**4 / 6 = 66.7% fully fixed**

and

**(4 + 1) / 6 = 83.3% fixed or partially mitigated**

---

# 6. Severity Distribution

```mermaid
xychart-beta
    title "Incident Severity Distribution"
    x-axis ["Critical", "High", "Medium", "Low"]
    y-axis "Incidents" 0 --> 3
    bar [1, 3, 2, 0]
```

```text
Critical   █████  1
High       ███████████████  3
Medium     ██████████       2
Low                         0
```

This demonstrates that the demo workload included both high-impact and medium-impact engineering defects rather than only trivial bugs.

---

# 7. Seven-Day Evidence Timeline

The project evidence contains confirmed engineering activity on these dates:

```mermaid
xychart-beta
    title "Evidence-Backed Engineering Activity"
    x-axis ["Nov 27", "Nov 29", "Nov 30", "Dec 1"]
    y-axis "Observed event groups" 0 --> 1
    line [1, 1, 1, 1]
```

### Confirmed activity

| Date | Evidence |
|---|---|
| **2026-11-27** | Incident 11 investigation, root-cause analysis, patch generation, human approval and validation workflow |
| **2026-11-29** | AI CodeGuard Spring Boot backend startup / PostgreSQL activity |
| **2026-11-30** | Backend/authentication/database-schema troubleshooting |
| **2026-12-01** | Incident 19 investigation completed, root cause identified, patch generated and sent for human approval |

> The graph above is an **activity/evidence graph**, not a claim that exactly one incident occurred on each date.

---

# 8. The Six Reviewed ShopFlow Incidents

| # | Incident | Severity | Current outcome |
|---:|---|---|---|
| 01 | Promo discount unexpectedly removes free shipping | Medium | ✅ Fully fixed |
| 02 | Partial inventory reservation after mixed-stock checkout | High | ✅ Fully fixed |
| 03 | Repeated cancellation releases inventory twice | High | ✅ Fully fixed |
| 04 | Refunded revenue remains in operations revenue | Medium | ✅ Fully fixed |
| 05 | Order and shipment state can diverge | High | ⚠️ Partially fixed |
| 06 | Duplicate checkout creates duplicate orders | Critical | ❌ Not actually fixed |

---

## Incident 01 — Free Shipping

**Problem:** A discount reduced the value used for the free-shipping threshold.

**Root cause:**

```text
taxable >= freeShippingThreshold
```

was used instead of:

```text
subtotal >= freeShippingThreshold
```

**Fix:** Shipping eligibility was changed to use the merchandise subtotal, and a regression test was added.

**Result:** ✅ Fixed

---

## Incident 02 — Partial Inventory Reservation

**Problem:** During a mixed-stock checkout, earlier items could be deducted before a later item failed.

**Fix:** Validate all requested inventory first, then perform deductions.

```text
Validate ALL items
       ↓
All available?
   /         \
 YES         NO
  ↓           ↓
Deduct      Reject
stock       checkout
```

**Result:** ✅ Fixed

---

## Incident 03 — Duplicate Cancellation Inventory Release

**Problem:** Repeating cancellation could release inventory twice.

**Fix:** Inventory is released only when the previous order state was not already `CANCELLED`.

**Result:** ✅ Fixed

---

## Incident 04 — Refunded Revenue

**Problem:** Dashboard revenue excluded cancelled orders but continued to include refunded orders.

**Fix:** Revenue calculation now excludes both:

```text
CANCELLED
REFUNDED
```

**Result:** ✅ Fixed

---

## Incident 05 — Order / Shipment State Divergence

**Problem:** Order and shipment persistence were separate, so state consistency could still break under interruption/retry scenarios.

**Current mitigation:** Cancellation updates the shipment state.

**Remaining limitation:** Full transactional atomicity and reconciliation are not completely solved.

**Result:** ⚠️ Partially fixed

---

## Incident 06 — Duplicate Checkout

**Problem:** Replaying the checkout POST can create duplicate orders and inventory reservations.

**Current mitigation:** The frontend prevents repeated clicks.

**Remaining backend defect:** There is no complete server-side idempotency key / duplicate-request persistence mechanism.

**Result:** ❌ Not fixed

---

# 9. What the Metrics Mean

## Full-Fix Rate

```text
Fully Fixed / Total Reviewed × 100

4 / 6 × 100

= 66.7%
```

## Outcome Success Rate

This includes incidents that are fully fixed **or partially mitigated**:

```text
(Fully Fixed + Partially Fixed) / Total Reviewed × 100

(4 + 1) / 6 × 100

= 83.3%
```

## Unresolved Rate

```text
Not Fixed / Total Reviewed × 100

1 / 6 × 100

= 16.7%
```

---

# 10. Recommended Production Analytics

Once CodeGuard has a sufficiently complete timestamped incident-history dataset, the dashboard can calculate real historical engineering metrics such as:

### Incident Rate

```text
Incidents in period / Total engineering activity or requests
```

### Investigation Failure Rate

```text
INVESTIGATION_FAILED
────────────────────── × 100
Total investigations
```

### Patch Failure Rate

```text
PATCH_FAILED
────────────── × 100
Patch attempts
```

### Validation Failure Rate

```text
VALIDATION_FAILED
────────────────── × 100
Validation attempts
```

### Patch Acceptance Rate

```text
Approved patches
───────────────── × 100
Generated patches
```

### Validation Pass Rate

```text
Passed validations
─────────────────── × 100
Validation attempts
```

### Resolution Rate

```text
RESOLVED
────────── × 100
Total incidents
```

### Reopen Rate

```text
Reopened incidents
─────────────────── × 100
Resolved incidents
```

These should be calculated directly from CodeGuard's persisted incident/history data rather than manually entered presentation numbers.

---

# 11. Engineering Dashboard Concept

```text
┌─────────────────────────────────────────────────────────────┐
│                    AI CODEGUARD ANALYTICS                    │
├──────────────┬──────────────┬──────────────┬────────────────┤
│ INCIDENTS    │ FULL-FIX     │ OUTCOME      │ UNRESOLVED     │
│      6       │    66.7%     │    83.3%     │     16.7%      │
└──────────────┴──────────────┴──────────────┴────────────────┘

              INCIDENT FIX OUTCOMES

 Fully Fixed       ████████████████████ 4
 Partially Fixed   █████                 1
 Not Fixed         █████                 1


              SEVERITY DISTRIBUTION

 Critical          █████                 1
 High              ███████████████       3
 Medium            ██████████            2
 Low                                      0


              AI RESOLUTION PIPELINE

 Investigation
      ↓
 Root Cause
      ↓
 Patch Generated
      ↓
 Human Approval
      ↓
 Patch Applied
      ↓
 Validation
      ↓
 Resolved
```

---

# 12. Technology Stack

### Backend

- Java 27
- Spring Boot 3.5.7
- Spring Data JPA
- PostgreSQL / Neon
- Maven
- Tomcat

### AI Agent Service

- Python
- FastAPI
- Uvicorn
- Agent orchestration
- Code / log / root-cause / fix / validation agents

### Frontend

- React
- Vite
- JavaScript
- Separate reporter, triage and developer portals

### AI Agents

```text
Incident Agent
Code Agent
Log Agent
Root Cause Agent
Fix Agent
Validation Agent
```

---

# 13. Main Project Structure

```text
AICodeGuard/
│
├── agent-service/
│   ├── agents/
│   ├── ai/
│   ├── tools/
│   ├── git_service.py
│   ├── patch_service.py
│   └── main.py
│
├── backend/
│   └── codeguard-api/
│       └── src/main/java/com/codeguard/
│
├── frontend/
│   └── Developer / AI CodeGuard Portal
│
├── hr-portal/
│   └── Engineering Triage Portal
│
├── ticket-portal/
│   └── Software Issue Reporter Portal
│
└── test-projects/
    └── book review/
```

---

# 14. Key Product Value

AI CodeGuard is intended to reduce the time between:

```text
Bug Report
    ↓
Understanding the Problem
    ↓
Finding the Root Cause
    ↓
Writing the Fix
    ↓
Testing the Fix
    ↓
Resolving the Incident
```

The central value proposition is:

> **Turn a software incident into an evidence-backed, reviewable code fix through an AI-assisted engineering workflow.**

---

# 15. Presentation Takeaway

### What was demonstrated

- Software issue intake
- Engineering triage
- Project/team/developer assignment
- AI investigation
- Repository/code analysis
- Root-cause identification
- Patch generation
- Human approval
- Patch application
- Validation workflow
- Incident lifecycle tracking
- Engineering outcome analytics

### Current six-incident result

```text
6 incidents reviewed
       │
       ├── 4 fully fixed
       ├── 1 partially fixed
       └── 1 not fixed

Full-fix rate:       66.7%
Outcome success:     83.3%
Unresolved rate:     16.7%
```

> **For a production deployment, connect these calculations to the complete timestamped `IncidentHistory` dataset so CodeGuard can render true daily/weekly error-rate, fix-rate, validation-rate and resolution-rate trends automatically.**

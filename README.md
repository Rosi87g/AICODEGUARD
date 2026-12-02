# AI CodeGuard — Autonomous Multi-Agent Incident Resolution Platform

**AI CodeGuard** is an end-to-end, human-in-the-loop incident management and autonomous software resolution platform. It connects **client bug reporting**, **HR/Operations triage & workforce analytics**, **developer incident workspaces**, and an **evidence-gated multi-agent AI engine** that investigates real codebases, proposes minimal verified patches, writes regression tests, validates them inside isolated Git worktrees, and commits or opens Pull Requests only after developer approval.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Portals["Frontend Portals (React 19 + Vite)"]
        TP["Ticket Portal<br/>(Client / QA Bug Intake & Live Status)"]
        HR["HR & Triage Portal<br/>(Queue, Priority, Team & Dev Assignment, Metrics)"]
        DEV["Developer Workspace<br/>(Dashboard, Incidents, Diff & Validation, Runtime)"]
    end

    subgraph Core["Core Backend API (Spring Boot 3.5.7 — Port 8081)"]
        API["REST Controllers & Auth/OTP"]
        QUEUE["Async InvestigationJobQueue"]
        EXP["ProjectExplorerService"]
        DB[("PostgreSQL<br/>Tickets, Incidents, Projects,<br/>Employees, Audit History")]
    end

    subgraph Engine["Multi-Agent AI Engine (Python 3.12 + FastAPI — Port 9000)"]
        ORCH["Orchestrator & AgentRuntime<br/>(search, list_files, chunked read_file)"]
        POOL["GeminiClientPool<br/>(Multi-Key & Multi-Model Failover)"]
        INV["InvestigatorAgent<br/>(Evidence-Gated RCA)"]
        FIX["FixAgent + PatchService<br/>(Disk Verification & Atomic Rollback)"]
        TEST["TestGenerationAgent<br/>(Regression Test Patch)"]
        VAL["ValidationAgent<br/>(Node, Maven, Gradle, Python, .NET, Go)"]
        GIT["GitService<br/>(Isolated Worktree -> Local Commit / Remote PR)"]
    end

    TP -->|"Submit & Track Ticket"| API
    HR -->|"Triage, Assign, Org Metrics"| API
    DEV -->|"Investigate, Review Diff, Approve/Reject"| API

    API <--> DB
    API --> EXP
    API -->|"Enqueue & Dispatch"| QUEUE
    QUEUE -->|"POST /api/agents/investigate"| ORCH

    ORCH <--> POOL
    ORCH --> INV --> FIX --> TEST
    DEV -->|"Approve & Apply Patch"| GIT
    GIT -->|"1. Create Temp Worktree"| FIX
    FIX -->|"2. Apply Bundle"| VAL
    VAL -->|"3. Pass -> Commit / Open PR"| GIT
```

### Repository Modules

| Module | Path | Tech Stack | Role |
| :--- | :--- | :--- | :--- |
| **Developer Frontend** | [`frontend/`](frontend/) | React 19, Vite | Dashboard, My Tickets, AI Incidents, Diff & Validation Viewer, Code Explorer, Agent Runtime |
| **HR & Triage Portal** | [`hr-portal/`](hr-portal/) | React 19, Vite | Ticket Queue, Triage & Assignment, Organization Directory & Bug Resolution Metrics |
| **Client Ticket Portal** | [`ticket-portal/`](ticket-portal/) | React 19, Vite | Public bug/feedback submission, ticket tracking, and local submission history |
| **Core Backend API** | [`backend/codeguard-api/`](backend/codeguard-api/) | Java, Spring Boot 3.5.7, JPA, PostgreSQL | Auth/OTP, Projects, Tickets, Incidents, Async Investigation Queue, File Explorer |
| **AI Agent Service** | [`agent-service/`](agent-service/) | Python 3.12, FastAPI, `google-genai` | Multi-agent investigation, multi-key/model Gemini pool, patch/test generation, Git & validation |
| **Demo Target Project** | [`test-projects/book review/`](test-projects/book%20review/) | Node.js, Express, MongoDB, React | Sample multi-app codebase with real bugs + [`test-projects/incidents.json`](test-projects/incidents.json) |

---

## How to See & Run the End-to-End Workflow

### 1. Start the Platform Services
1. **Configure `agent-service/.env`**:
   ```env
   GEMINI_API_KEYS=your_key_1,your_key_2,your_key_3
   GEMINI_MODEL=gemini-3.5-flash-lite
   GEMINI_MODELS=gemini-3.5-flash-lite,gemini-2.5-flash-lite,gemini-2.5-flash,gemini-2.5-pro,gemini-2.0-flash
   ```
   *(Single-key `GEMINI_API_KEY=...` or numbered `GEMINI_API_KEY_1=...`, `GEMINI_API_KEY_2=...` are also supported.)*
2. **Start Core Backend & AI Engine**:
   ```bash
   # Terminal 1 — Spring Boot API (http://localhost:8081)
   cd backend/codeguard-api
   mvn spring-boot:run

   # Terminal 2 — Python FastAPI Agent Engine (http://localhost:9000)
   cd agent-service
   python -m uvicorn main:app --host 0.0.0.0 --port 9000 --reload
   ```
3. **Start the 3 Frontend Portals**:
   ```bash
   cd frontend && npm install && npm run dev       # Developer Engineering Portal
   cd hr-portal && npm install && npm run dev      # HR & Operations Portal
   cd ticket-portal && npm install && npm run dev  # Client Ticket Portal
   ```

### 2. Walk Through the Live Workflow
1. **Register a Target Project** (`frontend` → **Projects**):
   - Point a project's `repository_path` to a local Git repo (for example, `d:\AICodeGuard\test-projects\book review`) or a remote Git URL.
2. **Submit a Bug Ticket** (`ticket-portal`):
   - Clients or QA engineers submit a ticket (using any item from [`test-projects/incidents.json`](test-projects/incidents.json)) with expected/actual behavior, steps to reproduce, and logs—no login required.
3. **Triage & Assign** (`hr-portal`):
   - HR/Operations reviews the incoming queue, links the target project, sets priority/severity, and assigns a team and developer.
   - The **Organization Directory** tracks per-team and per-developer resolved bug counts, total resolution time, and average resolution time.
4. **AI Investigation** (`frontend` → **My Tickets** / **AI Incidents**):
   - The assigned developer opens the incident and triggers investigation (or clicks **Re-investigate** if an existing patch needs improvement).
   - `AgentRuntime` inspects the real repository using `search`, `list_files`, and line-ranged `read_file`, streaming live steps to **Agent Runtime** and **Backend & Worker Execution Flow**.
   - `FixAgent` verifies the source patch against disk evidence, and `TestGenerationAgent` inspects the patched file + imported modules to generate a matching regression test.
5. **Human Review, Worktree Validation & Apply** (`frontend` → **Incident Details**):
   - **Approve & Apply Patch**: CodeGuard creates a temporary Git worktree, applies the fix + regression test there, links `node_modules` (or prompts for `npm install` if missing), and runs `ValidationAgent`.
   - **Only if validation passes**:
     - *Local repo*: Applies the validated changes to the target project's `repository_path` and commits them.
     - *Remote repo*: Pushes the `codeguard/...` branch to `origin` and opens a Pull Request.
   - **Reject & Ask AI to Retry**: The developer provides a guiding prompt (`review_feedback`), and CodeGuard re-investigates with that guidance.

---

## Demo Test Project & Pre-Seeded Bugs (`test-projects/`)

The [`test-projects/book review/`](test-projects/book%20review/) repository contains real, reproducible defects you can use immediately to demonstrate CodeGuard's investigation, patching, and validation pipeline:

| # | Bug Summary | Location | Root Cause |
| :--- | :--- | :--- | :--- |
| **1** | **Broken Publisher Ownership & Spoofable `addedBy`** | `test-projects/book review/backend/controllers/publishercontroller.js` (`editBook`, `deleteBook`) | `editBook` accepts `addedBy` from `req.body` and neither `editBook` nor `deleteBook` checks `book.addedBy` against `req.publisher._id`; `deleteBook` also leaves orphaned reviews. |
| **2** | **Inconsistent Rating Type & 500 `CastError`** | `test-projects/book review/backend/controllers/reviewController.js` (`getBookReviews`, `getAverageRating`) | `getAverageRating` returns number `0` when empty vs. string `average.toFixed(1)` when reviews exist, and neither endpoint validates `mongoose.Types.ObjectId.isValid(bookId)`. |
| **3** | **Falsy `\|\|` Fallback Ignores Empty `reviewText` / `0` Rating** | `test-projects/book review/backend/controllers/reviewController.js` (`editReview`) | Uses `rating \|\| review.rating` and `reviewText \|\| review.reviewText`, silently discarding `""` or `0` updates. |
| **4** | **Unnormalized Email & Unchecked Verification Expiry** | `test-projects/book review/backend/controllers/usercontroller.js` (`registerUser`, `verifyEmail`) | `registerUser` does not normalize `email` with `toLowerCase().trim()` (unlike `loginUser`), and promises a 15-minute expiry without storing or checking a token expiration timestamp. |

### `incidents.json` (Ready-to-Use Demo Payloads)

Saved at [`test-projects/incidents.json`](test-projects/incidents.json) — ready to submit via `ticket-portal` or `POST /api/tickets`:

```json
[
  {
    "title": "Publisher can edit or delete another publisher's book and spoof addedBy ownership",
    "description": "In Book Review backend, editBook accepts addedBy from req.body and neither editBook nor deleteBook verifies that the authenticated req.publisher._id owns the target book. Deleting a book also leaves orphaned reviews.",
    "projectName": "book review",
    "category": "SECURITY_ACCESS_CONTROL",
    "expectedBehavior": "Only the publisher who created the book (book.addedBy === req.publisher._id) should be allowed to edit or delete it, addedBy should never be overwritten from request body, and deleting a book should clean up its reviews.",
    "actualBehavior": "Any authenticated publisher can pass another book's ID to editBook or deleteBook and modify/delete it, or overwrite addedBy via req.body.",
    "stepsToReproduce": "1. Sign in as Publisher A and create a book.\n2. Sign in as Publisher B.\n3. Call editBook or deleteBook with Publisher A's bookId.",
    "environment": "Node.js / Express + MongoDB (test-projects/book review/backend)",
    "logs": "test-projects/book review/backend/controllers/publishercontroller.js:14-59 (editBook, deleteBook missing req.publisher._id ownership check)",
    "reporterName": "QA Security Desk",
    "reporterEmail": "qa-security@bookreview.local"
  },
  {
    "title": "Average rating returns string instead of number and invalid bookId causes 500 CastError",
    "description": "getAverageRating returns numeric 0 when there are no reviews, but returns a string (average.toFixed(1)) when reviews exist. Additionally, getBookReviews and getAverageRating do not validate mongoose.Types.ObjectId.isValid(bookId), causing 500 errors on malformed IDs.",
    "projectName": "book review",
    "category": "SOFTWARE_BUG",
    "expectedBehavior": "getAverageRating should consistently return a numeric average (e.g., Number(average.toFixed(1))), and both getBookReviews and getAverageRating should return HTTP 400 on an invalid bookId.",
    "actualBehavior": "getAverageRating returns string values like \"4.3\" when reviews exist and 0 when empty; malformed bookId triggers Mongoose CastError and HTTP 500.",
    "stepsToReproduce": "1. GET /api/reviews/average/not-an-object-id -> returns 500.\n2. Add a review and GET /api/reviews/average/<validBookId> -> average is a string.",
    "environment": "Node.js / Express + MongoDB (test-projects/book review/backend)",
    "logs": "test-projects/book review/backend/controllers/reviewController.js:88-120",
    "reporterName": "Frontend Integration QA",
    "reporterEmail": "qa-api@bookreview.local"
  },
  {
    "title": "editReview ignores empty reviewText and zero rating due to truthy || fallback",
    "description": "In reviewController.editReview, updating a review uses `rating || review.rating` and `reviewText || review.reviewText`, so clearing reviewText to an empty string or passing 0 silently preserves the old value.",
    "projectName": "book review",
    "category": "SOFTWARE_BUG",
    "expectedBehavior": "editReview should check `rating !== undefined` (and validate 1..5) and `reviewText !== undefined` so intentional text updates or clearing comments work properly.",
    "actualBehavior": "Sending `{ \"reviewText\": \"\" }` returns 200 OK while keeping the previous reviewText unchanged.",
    "stepsToReproduce": "1. Create a review with reviewText \"Initial comment\".\n2. Call editReview with `{ \"reviewText\": \"\" }`.\n3. Observe the saved review still has \"Initial comment\".",
    "environment": "Node.js / Express + MongoDB (test-projects/book review/backend)",
    "logs": "test-projects/book review/backend/controllers/reviewController.js:49-50",
    "reporterName": "Book Review Web Client",
    "reporterEmail": "client-qa@bookreview.local"
  },
  {
    "title": "User registration does not normalize email case and verification token never expires",
    "description": "registerUser checks existingUser and saves email without toLowerCase().trim(), whereas loginUser normalizes email. Also, the registration email states the verification link expires in 15 minutes, but no expiry timestamp is saved or checked in verifyEmail.",
    "projectName": "book review",
    "category": "SOFTWARE_BUG",
    "expectedBehavior": "registerUser should normalize email with toLowerCase().trim(), store verifyTokenExpiry (15 minutes), and verifyEmail should reject expired tokens.",
    "actualBehavior": "Mixed-case emails can bypass duplicate checks or fail login consistency, and verification tokens remain valid indefinitely.",
    "stepsToReproduce": "1. Register with \"User@Example.com\".\n2. Wait >15 minutes and call verifyEmail with the token -> still succeeds.",
    "environment": "Node.js / Express + MongoDB (test-projects/book review/backend)",
    "logs": "test-projects/book review/backend/controllers/usercontroller.js:10-61, 185-203",
    "reporterName": "Auth QA",
    "reporterEmail": "auth-qa@bookreview.local"
  }
]
```

---

## Why AI CodeGuard Is Different From Other AI Coding Agents

| Capability | Typical AI Coding Agents | AI CodeGuard |
| :--- | :--- | :--- |
| **Root Cause Verification** | Single-shot guess; often edits symptoms or unrelated files | **Evidence-gated investigation**: every claim must cite inspected files & exact code snippets before a patch is accepted |
| **Repository Safety** | Edits your working tree directly | **Isolated Git Worktree Validation**: patches are applied and tested in a temporary Git worktree first—your repo is untouched if tests fail |
| **Regression Protection** | Rarely writes tests matching project style | **Automated Regression Test Agent**: inspects full patched files, imported dependencies, and existing test suites to bundle a matching test |
| **Human-in-the-Loop Control** | Blind auto-apply or plain chat | **Exact Multi-File Diff Review + Guided Rejection**: developers approve patches, or reject with a prompt to steer the next AI investigation |
| **Language & Repo Agnostic** | Often tuned to one framework | Searches and inspects across JS/TS, Java, Python, C#/.NET, Go, Rust, PHP, Ruby, and more |
| **Quota & Model Resilience** | Fails immediately on a 429 rate limit | **Multi-Key & Multi-Model Pool**: rotates across multiple Gemini API keys and fallback models automatically |
| **Full Operational Loop** | Isolated CLI or IDE plugin | Connects **Client Ticket Portal → HR Triage & Staff Metrics → Developer Resolution → Git Commit / PR** with a full audit trail |

---

## Error Handling, Recovery Gates & Pipeline Reliability Graph

AI CodeGuard is built on **fail-safe deterministic gates**: when an LLM call, JSON payload, patch match, dependency install, or test run encounters an error, the system **recovers automatically or rolls back cleanly** without ever corrupting the registered repository.

### End-to-End Error & Recovery Flow

```mermaid
flowchart TD
    A["Ticket / Incident Triggered"] --> B["Async Worker (InvestigationJobQueue)"]
    B --> C{"Gemini API Call<br/>(GeminiClientPool)"}
    C -- "429 / Quota / 404" --> D["Rotate Key &amp; Fallback Model<br/>(gemini-3.5-flash-lite → 2.5-flash-lite → 2.5-flash → 2.5-pro)"]
    D --> C
    C -- "Response" --> E{"JSON &amp; Escape Repair<br/>(_parse_final_json)"}
    E -- "Unparseable" --> F["Auto-retry JSON format<br/>(up to MAX_GATE_REJECTIONS)"]
    F --> C
    E -- "Valid JSON" --> G{"Evidence &amp; Consistency Gate<br/>(_check_final_answer + FixAgent)"}
    G -- "Missing / Speculative" --> F
    G -- "Verified" --> H["TestGenerationAgent<br/>(Full Source + Imports + Flow Trace)"]
    H --> I["Human Review in UI"]
    I -- "Reject + Prompt" --> B
    I -- "Approve &amp; Apply" --> J["Isolated Git Worktree"]
    J --> K{"PatchService<br/>(Exact → CRLF → Whitespace → Comment-Safe)"}
    K -- "Mismatch" --> L["Atomic Rollback (.codeguard-backup)<br/>Status: PATCH_FAILED (Retryable)"]
    K -- "Applied" --> M{"ValidationAgent<br/>(Node / Maven / Gradle / Python / .NET / Go)"}
    M -- "Missing node_modules" --> N["ENVIRONMENT_SETUP_REQUIRED<br/>User Approves npm install/ci"]
    M -- "Tests Failed" --> O["Worktree Discarded (Repo Untouched)<br/>Status: VALIDATION_FAILED (Retryable)"]
    M -- "All Checks Passed" --> P["Apply to Target Repo &amp; Commit / Open PR<br/>Status: RESOLVED / PR_OPENED"]
```

| Failure Scenario | How CodeGuard Detects It | Automated Recovery / Safety Action | Final State |
| :--- | :--- | :--- | :--- |
| **API Rate Limit / Daily Quota (`429`)** | `GeminiClientPool._is_quota_error` | Marks `(key, model)` in cooldown and rotates to the next API key or fallback model mid-investigation | Continues seamlessly |
| **Invalid Escapes / Unescaped HTML Quotes in JSON** | `AgentRuntime._parse_final_json` | Repairs Windows backslashes (`\s` → `\\s`), raw newlines, and inner HTML quotes, or requests re-formatting | Continues seamlessly |
| **Speculative Root Cause / Unread File** | `AgentRuntime._check_final_answer` | Auto-hydrates referenced files, rejects speculative wording (`might`, `probably`), and requires exact code evidence | Self-corrects on next turn |
| **Multi-Snippet or Whitespace Patch Mismatch** | `FixAgent` + `PatchService` | Aggregates all evidence snippets per file, checks disk source, and matches via Exact → CRLF/LF → Line-Span → Comment-Safe passes | Atomic rollback if stale (`PATCH_FAILED`) |
| **Missing `node_modules` or Missing Host SDK** | `ValidationAgent` | Prompts for `npm install`/`npm ci` (linking into worktree), skips `node_modules` check for zero-dep Node apps, or runs static syntax checks when `.NET`/Go/Gradle SDK is absent | Clean retryable state |
| **Failing Unit or Regression Test** | `ValidationAgent._extract_test_counts` | Parses exact `tests_run` / `tests_passed` / `tests_failed` across Node, Jest, Vitest, Mocha, Maven, `.NET`, Pytest, Go; discards temp worktree | Repo untouched (`VALIDATION_FAILED`) |
| **Frontend Render Exception** | `PageErrorBoundary` in `App.jsx` | Catches component errors with a reset key instead of rendering a blank screen | Safe error banner + recovery button |

### Real Error-Handling Code Highlights

1. **Zero-Loss Key & Model Failover ([`agent-service/ai/gemini_pool.py`](agent-service/ai/gemini_pool.py))**:
```python
if self._is_auth_error(message):
    self._mark_key_invalid(k_idx)
    continue

if self._is_model_error(message):
    self._mark_model_unavailable(active_model)
    continue

if self._is_quota_error(message):
    self._mark_pair_rate_limited(k_idx, active_model, message)
    if attempt < max_attempts - 1:
        continue
```

2. **Atomic Multi-File Patching & Rollback ([`agent-service/patch_service.py`](agent-service/patch_service.py))**:
```python
if result.get("status") != "PATCH_APPLIED":
    for previous in reversed(applied):
        self._restore_backup(previous)

    return {
        "status": "PATCH_FAILED",
        "message": "Multi-file patch application failed. Previously applied files were rolled back.",
        "failed_patch": result,
        "results": results,
        "rolled_back": True,
    }
```

3. **Worktree-First Validation Before Touching the Real Repo ([`agent-service/main.py`](agent-service/main.py))**:
```python
if validation_result.get("status") != "VALIDATION_PASSED":
    final_status = "VALIDATION_FAILED"
else:
    pr_result = git_service.commit_and_open_pr(
        project_path, branch_context, patches, incident_id, ...
    )
    final_status = pr_result.get("status") or ("PR_CREATED" if pr_result.get("pr") else "BRANCH_PUSHED")
```

---

## Planned Upgrades & Cross-Sector Roadmap

- **Containerized / Sandboxed Validation Runners**: Run untrusted project builds and tests inside ephemeral Docker containers with pre-cached SDKs (`.NET`, `Go`, `Rust`, `Java`, `Node`, `Python`).
- **Semantic Code Indexing & Multi-Repo Dependency Graphs**: Instant symbol indexing and AST-level impact analysis for large monorepos.
- **Streaming Token & Diff Previews**: Real-time SSE/WebSocket streaming of agent reasoning and live patch previews.
- **Automated PR Review & CI Webhook Integration**: Trigger investigations automatically from GitHub/GitLab CI failures or Sentry/Datadog alerts.
- **Cross-Sector Ticket Resolution**: Because CodeGuard's core loop—**Intake → Triage → Evidence-Backed RCA → Verified Action → Human Approval → Audited Execution**—is domain-agnostic, it is designed to expand into **IT/Cloud Ops (Terraform/K8s)**, **FinOps & Billing Reconciliation**, **Enterprise ERP/Supply Chain**, and **Regulated Healthcare Compliance Workflows**.

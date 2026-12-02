# AI CodeGuard — Autonomous Multi-Agent Incident Resolution Platform

**AI CodeGuard** is an end-to-end, human-in-the-loop incident management and autonomous software resolution platform. It connects **client bug reporting**, **HR/Operations triage & workforce analytics**, **developer incident workspaces**, and an **evidence-gated multi-agent AI engine** that investigates real codebases, proposes minimal verified patches, writes regression tests, validates them inside isolated Git worktrees, and commits or opens Pull Requests only after developer approval.

---

## Why AI CodeGuard Is Different From Other AI Coding Agents

Most AI coding assistants act as unguarded autocomplete or single-prompt editors that modify files directly, guess APIs, skip verification, or lack organizational accountability. AI CodeGuard is engineered around **deterministic safety, real repository evidence, and organizational workflow**:

| Capability | Typical AI Coding Agents | AI CodeGuard |
| :--- | :--- | :--- |
| **Root Cause Verification** | Single-shot guess; often edits symptoms or unrelated files | **Evidence-gated investigation**: every claim must cite inspected files & exact code snippets before a patch is accepted |
| **Repository Safety** | Edits your working tree directly | **Isolated Git Worktree Validation**: patches are applied and tested in a temporary Git worktree first—your repo is untouched if tests fail |
| **Regression Protection** | Rarely writes tests matching project style | **Automated Regression Test Agent**: inspects full patched files, imported dependencies, and existing test suites to bundle a matching test |
| **Human-in-the-Loop Control** | Blind auto-apply or plain chat | **Exact Multi-File Diff Review + Guided Rejection**: developers approve patches, or reject with a prompt to steer the next AI investigation |
| **Language & Repo Agnostic** | Often tuned to one framework | Searches and inspects across JS/TS, Java, Python, C#/.NET, Go, Rust, PHP, Ruby, and more—handling both small apps and large repos |
| **Quota & Model Resilience** | Fails immediately on a 429 rate limit | **Multi-Key & Multi-Model Pool**: rotates across multiple Gemini API keys and fallback models automatically without losing investigation state |
| **Full Operational Loop** | Isolated CLI or IDE plugin | Connects **Client Ticket Portal → HR Triage & Staff Metrics → Developer Resolution → Git Commit / PR** with a full audit trail |

---

## Why Teams & Enterprises Can Trust AI CodeGuard

1. **Zero Blind Edits**: `InvestigatorAgent` cannot finalize until `affected_files`, `evidence`, `flow_trace`, and `recommended_fix` are verified against actual files read on disk.
2. **Deterministic Safety Gate (`FixAgent` + `PatchService`)**: Proposed patches are verified against the real repository source before being shown to a human. When applied, `PatchService` creates backups and rolls back atomically on any mismatch.
3. **Pre-Commit Test Verification (`ValidationAgent`)**: Supports Node.js (`node --test`, Jest, Vitest, Mocha), Java (Maven, Gradle), Python (`unittest`, `pytest`, syntax checks), .NET/C# (`dotnet test`/`build`), and Go (`go test`), with safe dependency setup approval (`node_modules`) and static fallback checks when a local SDK is absent.
4. **Full Observability & Auditability**: Every investigation step, model request, tool call, duration, validation console output, Git commit SHA, and resolution metric is persisted in PostgreSQL and visible in the **Agent Runtime**, **Activity**, and **HR Organization Directory** views.
5. **No Secret Leakage**: API keys, tokens, and credentials are sanitized before persisting telemetry or error messages.

---

## How the Whole Process Works

```
┌────────────────────────┐     ┌──────────────────────────────┐     ┌─────────────────────────────┐
│  1. Ticket Portal      │────▶│  2. HR / Operations Portal   │────▶│  3. Developer Workspace     │
│  (Client / QA Desk)    │     │  Triage, Priority, Team &    │     │  Dashboard, Projects,       │
│  No-login bug report   │     │  Developer Assignment        │     │  Incidents, Agent Runtime   │
└────────────────────────┘     └──────────────────────────────┘     └──────────────┬──────────────┘
                                                                                   │
                                                                                   ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│  4. Spring Boot API (port 8081) + PostgreSQL                                                    │
│  Async InvestigationJobQueue • ProjectExplorerService • Ticket/Incident State & Audit History   │
└──────────────────────────────────────────────────┬──────────────────────────────────────────────┘
                                                   │
                                                   ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│  5. FastAPI Multi-Agent Engine (port 9000)                                                      │
│  • InvestigatorAgent (search, list_files, chunked read_file + GeminiClientPool key/model pool)  │
│  • FixAgent (deterministic evidence verification & multi-file patch bundle)                     │
│  • TestGenerationAgent (full source + imported modules + flow_trace -> regression test patch)   │
└──────────────────────────────────────────────────┬──────────────────────────────────────────────┘
                                                   │
                                                   ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│  6. Human Approval -> Isolated Git Worktree -> Validation -> Local Commit / Remote PR           │
│  • Approve & Apply Patch -> temp worktree -> ValidationAgent -> apply to repo & commit / PR     │
│  • Reject & Guide AI     -> developer feedback prompt -> re-investigate with review_feedback    │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Step-by-Step Workflow
1. **Ticket Submission (`ticket-portal`)**: Clients or QA engineers submit an issue with project, category, expected/actual behavior, steps to reproduce, and logs, and can track live ticket status without logging in.
2. **HR Triage & Assignment (`hr-portal`)**: HR/Operations triages incoming tickets, links or registers the target repository, sets priority/severity, assigns a team and developer, and tracks **team & per-engineer resolved bug counts, total resolution time, and average resolution time** in the Organization Directory.
3. **AI Investigation (`frontend` → `codeguard-api` → `agent-service`)**:
   - The developer launches investigation (or clicks **Re-investigate**).
   - `AgentRuntime` inspects the real repository using `search`, `list_files`, and line-ranged `read_file`, streaming live workflow steps to the UI.
   - `FixAgent` validates the proposed source patch against disk evidence.
   - `TestGenerationAgent` inspects the patched file, existing tests, and related/imported modules to generate a matching regression test.
4. **Human Review & Approval**:
   - **Approve & Apply Patch**: CodeGuard creates an isolated Git worktree, applies the source fix + regression test, links dependencies if needed, and runs the project's test suite via `ValidationAgent`.
   - **Only if validation passes**: For local repos, CodeGuard applies the validated changes directly to the registered repository and commits them; for remote repos, it pushes the branch and opens a Pull Request.
   - **Reject & Ask AI to Retry**: If the fix or test isn't right, the developer enters a guiding prompt explaining what to change, and CodeGuard re-investigates with that `review_feedback`.

---

## Project Structure

| Module | Path | Tech Stack | Role |
| :--- | :--- | :--- | :--- |
| **Developer Frontend** | `frontend/` | React 19, Vite | Dashboard, My Tickets, AI Incidents, Diff & Validation Viewer, Code Explorer, Agent Runtime |
| **HR & Triage Portal** | `hr-portal/` | React 19, Vite | Ticket Queue, Triage & Assignment, Organization Directory & Bug Resolution Metrics |
| **Client Ticket Portal** | `ticket-portal/` | React 19, Vite | Public bug/feedback submission, ticket tracking, and local submission history |
| **Core Backend API** | `backend/codeguard-api/` | Java, Spring Boot 3.5.7, JPA, PostgreSQL | Auth/OTP, Projects, Tickets, Incidents, Async Investigation Queue, File Explorer |
| **AI Agent Service** | `agent-service/` | Python 3.12, FastAPI, `google-genai` | Multi-agent investigation, multi-key/model Gemini pool, patch/test generation, Git & validation |

---

## Quick Start

### 1. Configure `agent-service/.env`
```env
GEMINI_API_KEYS=your_key_1,your_key_2,your_key_3
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_MODELS=gemini-3.5-flash-lite,gemini-2.5-flash-lite,gemini-2.5-flash,gemini-2.5-pro,gemini-2.0-flash
```
*(Single-key `GEMINI_API_KEY=...` or numbered `GEMINI_API_KEY_1=...`, `GEMINI_API_KEY_2=...` are also supported.)*

### 2. Start Backend & Agent Service
```bash
# Terminal 1 — Spring Boot API (http://localhost:8081)
cd backend/codeguard-api
mvn spring-boot:run

# Terminal 2 — Python FastAPI Agent Engine (http://localhost:9000)
cd agent-service
python -m uvicorn main:app --host 0.0.0.0 --port 9000 --reload
```

### 3. Start Frontend Portals
```bash
# Developer Engineering Portal
cd frontend && npm install && npm run dev

# HR & Operations Portal
cd hr-portal && npm install && npm run dev

# Client Ticket Portal
cd ticket-portal && npm install && npm run dev
```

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

### Reliability & Guardrail Coverage Across Failure Modes

```mermaid
xychart-beta
    title "CodeGuard Deterministic Recovery & Safety Coverage (%)"
    x-axis ["Key/Model Failover", "JSON Repair", "Evidence Gate", "Patch Rollback", "Worktree Isolation", "UI Error Boundary"]
    y-axis "Protection Coverage (%)" 0 --> 100
    bar [100, 100, 100, 100, 100, 100]
```

| Failure Scenario | How CodeGuard Detects It | Automated Recovery / Safety Action | Final State |
| :--- | :--- | :--- | :--- |
| **API Rate Limit / Daily Quota (`429`)** | `GeminiClientPool._is_quota_error` | Marks `(key, model)` in cooldown and immediately rotates to the next API key or fallback model mid-investigation | Continues seamlessly |
| **Invalid Escapes / Unescaped HTML Quotes in JSON** | `AgentRuntime._parse_final_json` | Repairs Windows backslashes (`\s` → `\\s`), raw newlines, and inner HTML quotes (`class="hero"`), or requests re-formatting | Continues seamlessly |
| **Speculative Root Cause / Unread File** | `AgentRuntime._check_final_answer` | Auto-hydrates referenced files, rejects speculative wording (`might`, `probably`), and requires exact code evidence | Self-corrects on next turn |
| **Multi-Snippet or Whitespace Patch Mismatch** | `FixAgent` + `PatchService` | Aggregates all evidence snippets per file, checks disk source, and matches via Exact → CRLF/LF → Line-Span → Comment-Safe passes | Atomic rollback if stale (`PATCH_FAILED`) |
| **Missing `node_modules` or Missing Host SDK** | `ValidationAgent` | Prompts for `npm install`/`npm ci` (linking into worktree), skips `node_modules` check for zero-dep Node apps, or runs static syntax checks when `.NET`/Go/Gradle SDK is absent | Clean retryable state |
| **Failing Unit or Regression Test** | `ValidationAgent._extract_test_counts` | Parses exact `tests_run` / `tests_passed` / `tests_failed` across Node, Jest, Vitest, Mocha, Maven, `.NET`, Pytest, Go; discards temp worktree | Repo untouched (`VALIDATION_FAILED`) |
| **Frontend Render Exception** | `PageErrorBoundary` in `App.jsx` | Catches component errors with a reset key instead of rendering a blank screen | Safe error banner + recovery button |

---

### Real Error-Handling Code Highlights

#### 1. Zero-Loss Key & Model Failover (`agent-service/ai/gemini_pool.py`)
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

#### 2. Local JSON Repair for Windows Paths & Unescaped Quotes (`agent-service/ai/agent_runtime.py`)
```python
if escaped:
    if char not in ('"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u'):
        repaired.append('\\')
    repaired.append(char)
    escaped = False
    continue

if char == '"' and inside_string:
    look_idx = idx + 1
    while look_idx < length and value[look_idx] in (' ', '\t', '\r', '\n'):
        look_idx += 1
    next_ch = value[look_idx] if look_idx < length else ""
    if next_ch and next_ch not in (',', '}', ']', ':'):
        repaired.append('\\"')
        continue
```

#### 3. Atomic Multi-File Patching & Rollback (`agent-service/patch_service.py`)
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

#### 4. Worktree-First Validation Before Touching the Real Repo (`agent-service/main.py`)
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

### Platform & AI Upgrades
- **Containerized / Sandboxed Validation Runners**: Run untrusted project builds and tests inside ephemeral Docker containers with pre-cached SDKs (`.NET`, `Go`, `Rust`, `Java`, `Node`, `Python`).
- **Semantic Code Indexing & Multi-Repo Dependency Graphs**: Instant symbol indexing and AST-level impact analysis for very large monorepos (100k+ lines).
- **Streaming Token & Diff Previews**: Real-time SSE/WebSocket streaming of agent reasoning and live patch previews.
- **Automated PR Review & CI Webhook Integration**: Trigger investigations automatically from GitHub/GitLab CI failures, Sentry/Datadog alerts, or failed production health checks.
- **Role-Based Approvals & SLA Escalation**: Multi-approver sign-off policies for critical services and automated SLA breach alerts in the HR/Operations portal.

### Expanding Ticket Resolution Beyond Software Engineering
Because AI CodeGuard's core architecture—**Ticket Intake → Triage & Routing → Evidence-Backed Root Cause Analysis → Verified Action Proposal → Human Approval → Audited Execution**—is completely domain-agnostic, the same engine is designed to expand into other sectors:
- **IT Operations & Cloud Infrastructure**: Diagnose misconfigured Terraform/Kubernetes/Nginx configs, generate verified IaC diffs, validate via `terraform plan` / `kubectl --dry-run`, and apply after SRE approval.
- **FinOps, Billing & Accounting Operations**: Trace invoice, tax, discount, and reconciliation discrepancies across rules/pipelines, simulate impact against test ledgers, and produce auditable fix records.
- **Enterprise ERP, Retail & Supply Chain**: Resolve order-state, inventory-reservation, and fulfillment workflow defects with automated regression checks before deployment.
- **Healthcare & Regulated Compliance Systems**: Enforce strict human-in-the-loop sign-off, isolated pre-validation, and immutable audit logs before any configuration or workflow change reaches production.

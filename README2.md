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

# 4. Technology Stack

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

# 5. Main Project Structure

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

# 6. Key Product Value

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

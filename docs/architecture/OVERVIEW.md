# PeopleCore Architecture & Workflows

## Payroll Workflow
```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> VALIDATING
  VALIDATING --> CALCULATING
  CALCULATING --> CALCULATED
  CALCULATING --> FAILED
  CALCULATED --> UNDER_REVIEW
  UNDER_REVIEW --> APPROVED: Separate Admin Approver
  APPROVED --> PUBLISHED: Generate Payslips & Lock Attendance
  PUBLISHED --> CLOSED
```

## Leave Assistance Agent Sequence
```mermaid
sequenceDiagram
  participant E as Employee
  participant API as Express API
  participant PY as FastAPI Leave Agent
  participant DB as PostgreSQL
  E->>API: POST /ai/agent/leave/propose
  API->>DB: Fetch Balances & Holidays
  API->>PY: Run Typed State Machine
  PY-->>API: WAITING_CONFIRMATION + Proposed Payload
  API->>DB: Save AgentExecution + HumanApproval (expires 15m)
  API-->>E: Present Proposal for Confirmation
  E->>API: POST /ai/agent/leave/confirm (approvalId, confirm=true)
  API->>DB: Revalidate Balance/Overlap + Create LeaveRequest (idempotent)
  API-->>E: Leave Submitted for Manager/HR Approval
```

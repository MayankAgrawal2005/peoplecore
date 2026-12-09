from __future__ import annotations

import re
from datetime import date, timedelta
from pydantic import BaseModel, Field

MCP_TOOLS = [
    {
        "name": "get_my_leave_balance",
        "description": "Read the authenticated employee's leave balances for the current year.",
        "classification": "READ",
        "input_schema": {
            "type": "object",
            "properties": {"year": {"type": "integer"}},
        },
    },
    {
        "name": "get_leave_policy",
        "description": "Retrieve authorized leave policy summary for a leave type.",
        "classification": "READ",
        "input_schema": {
            "type": "object",
            "properties": {"leave_code": {"type": "string"}},
        },
    },
    {
        "name": "get_my_attendance_summary",
        "description": "Read the authenticated employee's recent attendance summary.",
        "classification": "READ",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "get_company_holidays",
        "description": "List company holidays for the organization.",
        "classification": "READ",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "validate_leave_request",
        "description": "Validate proposed leave dates, holidays, overlaps, and balance.",
        "classification": "READ",
        "input_schema": {
            "type": "object",
            "properties": {
                "leave_code": {"type": "string"},
                "start_date": {"type": "string"},
                "end_date": {"type": "string"},
                "is_half_day": {"type": "boolean"},
            },
            "required": ["leave_code", "start_date", "end_date"],
        },
    },
    {
        "name": "submit_confirmed_leave_request",
        "description": "Submit a confirmed leave application through the leave service with an idempotency key.",
        "classification": "WRITE_REQUIRES_CONFIRMATION",
        "input_schema": {
            "type": "object",
            "properties": {
                "approval_id": {"type": "string"},
                "idempotency_key": {"type": "string"},
            },
            "required": ["approval_id", "idempotency_key"],
        },
    },
]


class LeaveProposalRequest(BaseModel):
    message: str
    reference_date: date = Field(default_factory=date.today)
    available_balances: dict[str, float] = Field(default_factory=dict)
    holiday_dates: list[str] = Field(default_factory=list)


class LeaveProposalResponse(BaseModel):
    state: str
    checkpoints: list[dict]
    tool_calls: list[dict]
    proposed_action: dict | None = None
    requires_confirmation: bool = False
    message: str


def _next_weekday(start: date, target_weekday: int) -> date:
    days_ahead = (target_weekday - start.weekday()) % 7
    if days_ahead == 0:
        days_ahead = 7
    return start + timedelta(days=days_ahead)


def run_leave_proposal_state_machine(req: LeaveProposalRequest) -> LeaveProposalResponse:
    checkpoints: list[dict] = []
    tool_calls: list[dict] = []
    lower = req.message.lower()

    # Step 1: Interpret intent
    leave_code = "CL"
    if "sick" in lower or "medical" in lower:
        leave_code = "SL"
    elif "earned" in lower or "annual" in lower or "privilege" in lower:
        leave_code = "EL"
    elif "unpaid" in lower:
        leave_code = "LWP"

    checkpoints.append({"step": 1, "state": "INTERPRET_INTENT", "leave_code": leave_code})

    # Parse explicit ISO dates or relative weekday phrases (e.g., "next Monday and Tuesday")
    iso_dates = re.findall(r"\d{4}-\d{2}-\d{2}", req.message)
    if len(iso_dates) >= 2:
        start_dt = date.fromisoformat(iso_dates[0])
        end_dt = date.fromisoformat(iso_dates[1])
    elif len(iso_dates) == 1:
        start_dt = date.fromisoformat(iso_dates[0])
        end_dt = start_dt
    elif "monday" in lower and "tuesday" in lower:
        start_dt = _next_weekday(req.reference_date, 0)
        end_dt = start_dt + timedelta(days=1)
    elif "tomorrow" in lower:
        start_dt = req.reference_date + timedelta(days=1)
        end_dt = start_dt
    else:
        start_dt = _next_weekday(req.reference_date, 0)
        end_dt = start_dt

    is_half_day = "half day" in lower or "half-day" in lower
    if is_half_day:
        end_dt = start_dt

    checkpoints.append(
        {
            "step": 2,
            "state": "RESOLVE_DATES",
            "start_date": start_dt.isoformat(),
            "end_date": end_dt.isoformat(),
            "is_half_day": is_half_day,
        }
    )

    # Step 3: Tool simulation - balance & holiday check
    avail = req.available_balances.get(leave_code, 0.0)
    tool_calls.append({"tool": "get_my_leave_balance", "args": {}, "result": {"leave_code": leave_code, "available": avail}})
    tool_calls.append({"tool": "get_company_holidays", "args": {}, "result": {"holidays": req.holiday_dates}})

    days_needed = 0.5 if is_half_day else float((end_dt - start_dt).days + 1)
    if leave_code != "LWP" and avail < days_needed:
        checkpoints.append({"step": 3, "state": "FAILED_INSUFFICIENT_BALANCE", "available": avail, "needed": days_needed})
        return LeaveProposalResponse(
            state="FAILED",
            checkpoints=checkpoints,
            tool_calls=tool_calls,
            requires_confirmation=False,
            message=f"Insufficient {leave_code} balance: you have {avail} day(s) available, but requested {days_needed} day(s).",
        )

    checkpoints.append({"step": 3, "state": "AWAITING_CONFIRMATION", "days_needed": days_needed})
    return LeaveProposalResponse(
        state="WAITING_CONFIRMATION",
        checkpoints=checkpoints,
        tool_calls=tool_calls,
        requires_confirmation=True,
        proposed_action={
            "leave_code": leave_code,
            "start_date": start_dt.isoformat(),
            "end_date": end_dt.isoformat(),
            "is_half_day": is_half_day,
            "days_count": days_needed,
            "reason": req.message.strip()[:240],
        },
        message=(
            f"Prepared {leave_code} request from {start_dt.isoformat()} to {end_dt.isoformat()} "
            f"({days_needed} day(s)). Please confirm to submit for Manager/HR approval."
        ),
    )

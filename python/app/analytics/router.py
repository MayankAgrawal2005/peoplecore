from __future__ import annotations

from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter(prefix="/analytics", tags=["analytics"])


class EmployeeRecord(BaseModel):
    id: str
    department: str = "Unassigned"
    status: str
    joining_month: str | None = None
    offboarding_month: str | None = None


class AttendanceSummaryRecord(BaseModel):
    status: str
    worked_minutes: int = 0
    overtime_minutes: int = 0
    late_minutes: int = 0


class LeaveSummaryRecord(BaseModel):
    leave_type: str
    days_count: float
    status: str


class PayrollSummaryRecord(BaseModel):
    month_label: str
    total_gross: float
    total_deductions: float
    total_net: float
    employee_count: int


class AnalyticsRequest(BaseModel):
    organization_id: str
    employees: list[EmployeeRecord] = Field(default_factory=list)
    attendance: list[AttendanceSummaryRecord] = Field(default_factory=list)
    leaves: list[LeaveSummaryRecord] = Field(default_factory=list)
    payroll_runs: list[PayrollSummaryRecord] = Field(default_factory=list)


def safe_pct(numerator: int | float, denominator: int | float) -> float:
    if denominator <= 0:
        return 0.0
    val = (Decimal(str(numerator)) / Decimal(str(denominator))) * Decimal("100")
    return float(val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


@router.post("/workforce")
def compute_workforce_analytics(payload: AnalyticsRequest) -> dict:
    total_headcount = len(payload.employees)
    active_count = sum(1 for e in payload.employees if e.status in ("ACTIVE", "ON_NOTICE", "ONBOARDING"))
    inactive_count = total_headcount - active_count
    offboarded_count = sum(1 for e in payload.employees if e.status == "OFFBOARDED")

    dept_counts = Counter(e.department for e in payload.employees)
    department_distribution = [{"department": k, "count": v} for k, v in sorted(dept_counts.items())]

    hiring_counts = Counter(e.joining_month for e in payload.employees if e.joining_month)
    hiring_trends = [{"month": k, "hires": v} for k, v in sorted(hiring_counts.items())]

    attrition_counts = Counter(e.offboarding_month for e in payload.employees if e.offboarding_month)
    attrition_trends = [{"month": k, "exits": v} for k, v in sorted(attrition_counts.items())]
    attrition_rate_pct = safe_pct(offboarded_count, total_headcount)

    # Attendance metrics
    att_total = len(payload.attendance)
    present_or_late = sum(1 for a in payload.attendance if a.status in ("PRESENT", "LATE", "HALF_DAY"))
    absent_count = sum(1 for a in payload.attendance if a.status == "ABSENT")
    late_count = sum(1 for a in payload.attendance if a.late_minutes > 0 or a.status == "LATE")
    total_overtime_hours = round(sum(a.overtime_minutes for a in payload.attendance) / 60.0, 2)

    attendance_rate_pct = safe_pct(present_or_late, att_total)
    absenteeism_rate_pct = safe_pct(absent_count, att_total)
    late_arrival_rate_pct = safe_pct(late_count, att_total)

    # Leave metrics
    approved_leaves = [l for l in payload.leaves if l.status == "APPROVED"]
    total_leave_days = round(sum(l.days_count for l in approved_leaves), 2)
    leave_by_type = Counter()
    for l in approved_leaves:
        leave_by_type[l.leave_type] += l.days_count
    leave_utilization = [{"leaveType": k, "days": round(v, 2)} for k, v in sorted(leave_by_type.items())]

    return {
        "summary": {
            "totalHeadcount": total_headcount,
            "activeEmployees": active_count,
            "inactiveEmployees": inactive_count,
            "attritionRatePct": attrition_rate_pct,
            "attendanceRatePct": attendance_rate_pct,
            "absenteeismRatePct": absenteeism_rate_pct,
            "lateArrivalRatePct": late_arrival_rate_pct,
            "totalOvertimeHours": total_overtime_hours,
            "totalApprovedLeaveDays": total_leave_days,
        },
        "departmentDistribution": department_distribution,
        "hiringTrends": hiring_trends,
        "attritionTrends": attrition_trends,
        "leaveUtilization": leave_utilization,
        "payrollSummaries": [p.model_dump() for p in payload.payroll_runs],
        "formulas": {
            "attritionRatePct": "(offboarded_employees / total_headcount) * 100",
            "attendanceRatePct": "(present_late_halfday_records / total_attendance_records) * 100",
            "absenteeismRatePct": "(absent_records / total_attendance_records) * 100",
            "lateArrivalRatePct": "(late_records / total_attendance_records) * 100",
        },
    }

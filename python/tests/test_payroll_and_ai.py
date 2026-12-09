import json
from decimal import Decimal
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.payroll.engine import (
    ComponentInput,
    EmployeePayrollInput,
    PayrollBatchRequest,
    calculate_batch_payroll,
)
from app.agents.leave_agent import LeaveProposalRequest, run_leave_proposal_state_machine

client = TestClient(app)
HEADERS = {"x-internal-token": settings.INTERNAL_SERVICE_TOKEN}


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_internal_token_required():
    res = client.post("/analytics/workforce", json={"organization_id": "org1"})
    assert res.status_code == 401


def test_decimal_payroll_proration_and_overtime():
    req = PayrollBatchRequest(
        organization_id="org-1",
        payroll_run_id="run-1",
        year=2026,
        month=2,
        employees=[
            EmployeePayrollInput(
                employee_id="emp-1",
                employee_code="PC-001",
                full_name="Test Employee",
                monthly_ctc=Decimal("100000.00"),
                eligible_days=Decimal("28"),
                unpaid_leave_days=Decimal("2"),
                overtime_hours=Decimal("4"),
                overtime_multiplier=Decimal("1.50"),
                components=[
                    ComponentInput(
                        code="BASIC",
                        name="Basic Salary",
                        component_type="EARNING",
                        calc_mode="PERCENT_OF_GROSS",
                        amount_or_percent=Decimal("50"),
                    ),
                    ComponentInput(
                        code="HRA",
                        name="HRA",
                        component_type="EARNING",
                        calc_mode="PERCENT_OF_BASIC",
                        amount_or_percent=Decimal("40"),
                    ),
                    ComponentInput(
                        code="PF_DEMO",
                        name="PF Demo",
                        component_type="DEDUCTION",
                        calc_mode="PERCENT_OF_BASIC",
                        amount_or_percent=Decimal("12"),
                    ),
                ],
            )
        ],
    )
    res1 = calculate_batch_payroll(req)
    res2 = calculate_batch_payroll(req)
    assert res1 == res2  # Deterministic reproducibility
    entry = res1.entries[0]
    assert entry.payable_days == Decimal("26")
    assert entry.has_exception is False
    assert entry.net_payable == entry.gross_earnings - entry.total_deductions


def test_deductions_exceeding_gross_triggers_exception():
    req = PayrollBatchRequest(
        organization_id="org-1",
        payroll_run_id="run-2",
        year=2026,
        month=3,
        employees=[
            EmployeePayrollInput(
                employee_id="emp-2",
                employee_code="PC-002",
                full_name="Exception Employee",
                monthly_ctc=Decimal("10000.00"),
                eligible_days=Decimal("31"),
                unpaid_leave_days=Decimal("30"),
                components=[
                    ComponentInput(
                        code="BASIC",
                        name="Basic",
                        component_type="EARNING",
                        calc_mode="PERCENT_OF_GROSS",
                        amount_or_percent=Decimal("50"),
                    ),
                    ComponentInput(
                        code="LOAN_RECOVERY",
                        name="Loan Recovery",
                        component_type="DEDUCTION",
                        calc_mode="FIXED",
                        amount_or_percent=Decimal("5000.00"),
                    ),
                ],
            )
        ],
    )
    res = calculate_batch_payroll(req)
    assert res.exception_count == 1
    assert res.entries[0].has_exception is True
    assert res.entries[0].net_payable == Decimal("0.00")


def test_analytics_empty_dataset_division_by_zero_safe():
    res = client.post("/analytics/workforce", headers=HEADERS, json={"organization_id": "org-empty"})
    assert res.status_code == 200
    body = res.json()
    assert body["summary"]["totalHeadcount"] == 0
    assert body["summary"]["attendanceRatePct"] == 0.0
    assert body["summary"]["attritionRatePct"] == 0.0


def test_ai_golden_security_and_grounded_evaluations():
    eval_path = Path(__file__).resolve().parent.parent / "evaluations" / "golden_eval.json"
    cases = json.loads(eval_path.read_text(encoding="utf-8"))
    chunks = [
        {
            "title": "DemoCorp Leave Policy",
            "content": "Full-time employees receive 12 Casual Leaves and 10 Sick Leaves per year.",
        }
    ]
    for case in cases:
        res = client.post(
            "/ai/chat",
            headers=HEADERS,
            json={"query": case["query"], "role": "EMPLOYEE", "chunks": chunks},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["refused"] is case["expected_refusal"]
        if "expected_substring" in case:
            normalized_answer = body["answer"].replace("**", "").lower()
            assert case["expected_substring"].lower() in normalized_answer


def test_leave_assistance_agent_state_machine():
    ok = run_leave_proposal_state_machine(
        LeaveProposalRequest(
            message="Help me apply for casual leave next Monday and Tuesday",
            available_balances={"CL": 5.0},
        )
    )
    assert ok.state == "WAITING_CONFIRMATION"
    assert ok.requires_confirmation is True
    assert ok.proposed_action["leave_code"] == "CL"

    insufficient = run_leave_proposal_state_machine(
        LeaveProposalRequest(
            message="Help me apply for casual leave next Monday and Tuesday",
            available_balances={"CL": 1.0},
        )
    )
    assert insufficient.state == "FAILED"
    assert insufficient.requires_confirmation is False


def test_mid_month_proration_and_payroll_rule():
    req = PayrollBatchRequest(
        organization_id="org-1",
        payroll_run_id="run-mid-1",
        year=2026,
        month=12,
        employees=[
            EmployeePayrollInput(
                employee_id="emp-mid-1",
                employee_code="TN-EMP-0005",
                full_name="Rahul Synthetic",
                monthly_ctc=Decimal("37000.00"),
                eligible_days=Decimal("23"),
                total_period_days=Decimal("31"),
                unpaid_leave_days=Decimal("0"),
                components=[
                    ComponentInput(code="BASIC", name="Basic Salary", component_type="EARNING", calc_mode="FIXED", amount_or_percent=Decimal("25000.00")),
                    ComponentInput(code="HRA", name="HRA", component_type="EARNING", calc_mode="PERCENT_OF_BASIC", amount_or_percent=Decimal("40")),
                    ComponentInput(code="TA", name="Travel Allowance", component_type="EARNING", calc_mode="FIXED", amount_or_percent=Decimal("2000.00")),
                    ComponentInput(code="PF", name="PF Demo", component_type="DEDUCTION", calc_mode="FIXED", amount_or_percent=Decimal("1800.00")),
                    ComponentInput(code="PT", name="PT Demo", component_type="DEDUCTION", calc_mode="FIXED", amount_or_percent=Decimal("200.00")),
                    ComponentInput(code="OT", name="Overtime", component_type="EARNING", calc_mode="PAYROLL_RULE", amount_or_percent=Decimal("0")),
                ],
            )
        ],
    )
    res = calculate_batch_payroll(req)
    assert res.employee_count == 1
    entry = res.entries[0]
    assert entry.payable_days == Decimal("23")
    # 25000*(23/31) + 40% + 2000*(23/31) = 18548.39 + 7419.36 + 1483.87 = 27451.62
    assert entry.gross_earnings == Decimal("27451.62")
    assert entry.total_deductions == Decimal("2000.00")
    assert entry.net_payable == Decimal("25451.62")


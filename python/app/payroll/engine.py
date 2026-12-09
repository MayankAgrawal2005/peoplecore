from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from pydantic import BaseModel, Field

TWO_PLACES = Decimal("0.01")
ENGINE_VERSION = "1.0.0"


def round_currency(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class ComponentInput(BaseModel):
    code: str
    name: str
    component_type: Literal["EARNING", "DEDUCTION"]
    calc_mode: Literal["FIXED", "PERCENT_OF_BASIC", "PERCENT_OF_GROSS", "PAYROLL_RULE"]
    amount_or_percent: Decimal


class EmployeePayrollInput(BaseModel):
    employee_id: str
    employee_code: str
    full_name: str
    monthly_ctc: Decimal
    eligible_days: Decimal = Field(gt=Decimal("0"))
    total_period_days: Decimal | None = None
    unpaid_leave_days: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    overtime_hours: Decimal = Field(ge=Decimal("0"), default=Decimal("0"))
    overtime_multiplier: Decimal = Field(ge=Decimal("1"), default=Decimal("1.50"))
    components: list[ComponentInput]
    adjustments: list[ComponentInput] = Field(default_factory=list)


class CalculatedComponent(BaseModel):
    code: str
    name: str
    component_type: Literal["EARNING", "DEDUCTION"]
    amount: Decimal


class EmployeePayrollResult(BaseModel):
    employee_id: str
    eligible_days: Decimal
    payable_days: Decimal
    unpaid_leave_days: Decimal
    overtime_hours: Decimal
    gross_earnings: Decimal
    total_deductions: Decimal
    net_payable: Decimal
    has_exception: bool
    exception_reason: str | None = None
    components: list[CalculatedComponent]


class PayrollBatchRequest(BaseModel):
    organization_id: str
    payroll_run_id: str
    year: int
    month: int
    employees: list[EmployeePayrollInput]


class PayrollBatchResponse(BaseModel):
    engine_version: str = ENGINE_VERSION
    total_gross: Decimal
    total_deductions: Decimal
    total_net: Decimal
    employee_count: int
    exception_count: int
    entries: list[EmployeePayrollResult]


def calculate_employee_payroll(emp: EmployeePayrollInput) -> EmployeePayrollResult:
    eligible_days = emp.eligible_days
    total_period_days = emp.total_period_days if (emp.total_period_days and emp.total_period_days > Decimal("0")) else eligible_days
    payable_days = max(Decimal("0"), eligible_days - emp.unpaid_leave_days)
    proration_ratio = payable_days / total_period_days

    # Determine Basic first for PERCENT_OF_BASIC components
    basic_item = next((c for c in emp.components if c.code.upper() == "BASIC"), None)
    if basic_item:
        if basic_item.calc_mode == "FIXED":
            full_basic = basic_item.amount_or_percent
        elif basic_item.calc_mode == "PERCENT_OF_GROSS":
            full_basic = round_currency(emp.monthly_ctc * (basic_item.amount_or_percent / Decimal("100")))
        else:
            full_basic = round_currency(emp.monthly_ctc * Decimal("0.50"))
    else:
        full_basic = round_currency(emp.monthly_ctc * Decimal("0.50"))

    prorated_basic = round_currency(full_basic * proration_ratio)

    calculated_components: list[CalculatedComponent] = []
    gross_earnings = Decimal("0.00")

    # 1. Calculate Earnings (prorated by payable_days / eligible_days)
    for comp in emp.components:
        if comp.component_type != "EARNING":
            continue
        if comp.code.upper() == "BASIC":
            amt = prorated_basic
        elif comp.calc_mode == "FIXED":
            amt = round_currency(comp.amount_or_percent * proration_ratio)
        elif comp.calc_mode == "PERCENT_OF_BASIC":
            amt = round_currency(prorated_basic * (comp.amount_or_percent / Decimal("100")))
        elif comp.calc_mode == "PERCENT_OF_GROSS":
            amt = round_currency((emp.monthly_ctc * (comp.amount_or_percent / Decimal("100"))) * proration_ratio)
        else:
            amt = Decimal("0.00")

        gross_earnings += amt
        calculated_components.append(
            CalculatedComponent(
                code=comp.code,
                name=comp.name,
                component_type="EARNING",
                amount=amt,
            )
        )

    # 2. Overtime Earning (hourly rate based on full_basic / (total_period_days * 8))
    if emp.overtime_hours > Decimal("0"):
        hourly_rate = full_basic / (total_period_days * Decimal("8"))
        ot_amount = round_currency(hourly_rate * emp.overtime_hours * emp.overtime_multiplier)
        gross_earnings += ot_amount
        calculated_components.append(
            CalculatedComponent(
                code="OVERTIME",
                name="Overtime Allowance",
                component_type="EARNING",
                amount=ot_amount,
            )
        )

    # 3. Adjustments (Earnings)
    for adj in emp.adjustments:
        if adj.component_type == "EARNING":
            amt = round_currency(adj.amount_or_percent)
            gross_earnings += amt
            calculated_components.append(
                CalculatedComponent(code=adj.code, name=adj.name, component_type="EARNING", amount=amt)
            )

    gross_earnings = round_currency(gross_earnings)

    # 4. Deductions
    total_deductions = Decimal("0.00")
    for comp in emp.components:
        if comp.component_type != "DEDUCTION":
            continue
        if comp.calc_mode == "FIXED":
            amt = round_currency(comp.amount_or_percent)
        elif comp.calc_mode == "PERCENT_OF_BASIC":
            amt = round_currency(prorated_basic * (comp.amount_or_percent / Decimal("100")))
        elif comp.calc_mode == "PERCENT_OF_GROSS":
            amt = round_currency(gross_earnings * (comp.amount_or_percent / Decimal("100")))
        else:
            amt = Decimal("0.00")

        total_deductions += amt
        calculated_components.append(
            CalculatedComponent(
                code=comp.code,
                name=comp.name,
                component_type="DEDUCTION",
                amount=amt,
            )
        )

    for adj in emp.adjustments:
        if adj.component_type == "DEDUCTION":
            amt = round_currency(adj.amount_or_percent)
            total_deductions += amt
            calculated_components.append(
                CalculatedComponent(code=adj.code, name=adj.name, component_type="DEDUCTION", amount=amt)
            )

    total_deductions = round_currency(total_deductions)

    has_exception = False
    exception_reason: str | None = None
    if total_deductions > gross_earnings:
        has_exception = True
        exception_reason = (
            f"Total deductions ({total_deductions}) exceed gross earnings ({gross_earnings}); requires review."
        )
        net_payable = Decimal("0.00")
    else:
        net_payable = round_currency(gross_earnings - total_deductions)

    return EmployeePayrollResult(
        employee_id=emp.employee_id,
        eligible_days=eligible_days,
        payable_days=payable_days,
        unpaid_leave_days=emp.unpaid_leave_days,
        overtime_hours=emp.overtime_hours,
        gross_earnings=gross_earnings,
        total_deductions=total_deductions,
        net_payable=net_payable,
        has_exception=has_exception,
        exception_reason=exception_reason,
        components=calculated_components,
    )


def calculate_batch_payroll(req: PayrollBatchRequest) -> PayrollBatchResponse:
    entries = [calculate_employee_payroll(emp) for emp in req.employees]
    total_gross = round_currency(sum((e.gross_earnings for e in entries), Decimal("0.00")))
    total_deductions = round_currency(sum((e.total_deductions for e in entries), Decimal("0.00")))
    total_net = round_currency(sum((e.net_payable for e in entries), Decimal("0.00")))
    exception_count = sum(1 for e in entries if e.has_exception)

    return PayrollBatchResponse(
        total_gross=total_gross,
        total_deductions=total_deductions,
        total_net=total_net,
        employee_count=len(entries),
        exception_count=exception_count,
        entries=entries,
    )

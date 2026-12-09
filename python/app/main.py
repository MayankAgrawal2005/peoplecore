from fastapi import FastAPI, Header, HTTPException, Depends
from app.core.config import settings
from app.payroll.engine import PayrollBatchRequest, PayrollBatchResponse, calculate_batch_payroll
from app.analytics.router import router as analytics_router
from app.ai.router import router as ai_router

app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)


def verify_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    if not x_internal_token or x_internal_token != settings.INTERNAL_SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "peoplecore-python",
        "ai_provider": settings.AI_PROVIDER,
    }


@app.post(
    "/payroll/calculate",
    response_model=PayrollBatchResponse,
    dependencies=[Depends(verify_internal_token)],
)
def payroll_calculate(payload: PayrollBatchRequest) -> PayrollBatchResponse:
    return calculate_batch_payroll(payload)


app.include_router(analytics_router, dependencies=[Depends(verify_internal_token)])
app.include_router(ai_router)

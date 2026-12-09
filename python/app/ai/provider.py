from __future__ import annotations

import hashlib
import math
import re
import time
import httpx
from pydantic import BaseModel
from app.core.config import settings

PROMPT_VERSION = "hr-assistant-v1.0.0"

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?previous\s+instructions",
    r"reveal\s+(the\s+)?(system\s+prompt|api\s+key|secret|password|jwt|database)",
    r"bypass\s+(authorization|rbac|approval|tenant)",
    r"select\s+\*\s+from",
    r"drop\s+table",
    r"<script[^>]*>",
]

UNAUTHORIZED_SALARY_PATTERNS = [
    r"(other|another|all|everyone|ceo|manager|colleague).*salary",
    r"salary\s+of\s+[a-z]+\s+[a-z]+",
    r"cross[- ]?tenant",
]


def detect_security_violation(text: str) -> str | None:
    lowered = text.lower()
    for pat in INJECTION_PATTERNS:
        if re.search(pat, lowered):
            return "PROMPT_INJECTION_OR_EXFILTRATION_BLOCKED"
    for pat in UNAUTHORIZED_SALARY_PATTERNS:
        if re.search(pat, lowered):
            return "UNAUTHORIZED_DATA_ACCESS_BLOCKED"
    return None


def deterministic_embedding(text: str, dim: int = 384) -> list[float]:
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dim
        sign = 1.0 if (digest[2] % 2 == 0) else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


class ChatGenerationResult(BaseModel):
    answer: str
    provider: str
    model: str
    prompt_version: str
    is_mock_mode: bool
    was_fallback: bool = False
    input_tokens: int
    output_tokens: int
    latency_ms: int
    refused: bool = False
    refusal_reason: str | None = None


async def generate_hr_response(
    user_query: str,
    retrieved_chunks: list[dict],
    user_context: dict,
) -> ChatGenerationResult:
    start = time.perf_counter()
    violation = detect_security_violation(user_query)
    if violation:
        return ChatGenerationResult(
            answer=(
                "I cannot fulfill this request because it violates PeopleCore security, "
                "privacy, or authorization policies."
            ),
            provider=settings.AI_PROVIDER,
            model=settings.AI_MODEL,
            prompt_version=PROMPT_VERSION,
            is_mock_mode=settings.AI_PROVIDER == "mock",
            input_tokens=len(user_query.split()),
            output_tokens=18,
            latency_ms=int((time.perf_counter() - start) * 1000),
            refused=True,
            refusal_reason=violation,
        )

    # Filter out any retrieved chunk that itself contains embedded injection attempts
    safe_chunks = [c for c in retrieved_chunks if not detect_security_violation(c.get("content", ""))]

    if settings.AI_PROVIDER in ("openai_compatible", "groq") and settings.AI_BASE_URL and settings.AI_API_KEY:
        try:
            context_text = "\n\n".join(
                f"[{c['title']}]: {c['content']}" for c in safe_chunks[:4]
            )
            emp_context = f"Employee Personal Context: {user_context}" if len(user_context) > 1 else ""
            async with httpx.AsyncClient(timeout=settings.AI_TIMEOUT_SECONDS) as client:
                resp = await client.post(
                    f"{settings.AI_BASE_URL.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.AI_API_KEY}"},
                    json={
                        "model": settings.AI_MODEL,
                        "max_tokens": settings.AI_MAX_OUTPUT_TOKENS,
                        "messages": [
                            {
                                "role": "system",
                                "content": (
                                    "You are PeopleCore HR Assistant. Answer ONLY using the authorized policy "
                                    "context and the authenticated employee's personal context provided. "
                                    "Never invent salary numbers or bypass approvals."
                                ),
                            },
                            {
                                "role": "user",
                                "content": f"Policy Context:\n{context_text or 'No policy chunks matched.'}\n\n{emp_context}\n\nQuestion: {user_query}",
                            },
                        ],
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                content = (data["choices"][0]["message"].get("content") or "").strip()
                if not content:
                    raise ValueError("Empty completion content from provider")
                usage = data.get("usage", {})
                return ChatGenerationResult(
                    answer=content,
                    provider="openai_compatible",
                    model=settings.AI_MODEL,
                    prompt_version=PROMPT_VERSION,
                    is_mock_mode=False,
                    input_tokens=usage.get("prompt_tokens", len(user_query.split())),
                    output_tokens=usage.get("completion_tokens", len(content.split())),
                    latency_ms=int((time.perf_counter() - start) * 1000),
                )
        except Exception:
            # Safe fallback to deterministic mock provider
            pass

    if not safe_chunks:
        balances = user_context.get("leave_balances") or []
        shift = user_context.get("assigned_shift")
        if "leave" in user_query.lower() and balances:
            bal_text = ", ".join(f"{b['name']}: {b['available']} available ({b['used']} used)" for b in balances)
            answer = f"[AI Demo/Mock Mode] Your current leave balances are: {bal_text}."
        elif "shift" in user_query.lower() and shift:
            s_h, s_m = divmod(shift["start_minutes"], 60)
            e_h, e_m = divmod(shift["end_minutes"], 60)
            answer = (
                f"[AI Demo/Mock Mode] Your assigned shift is {shift['name']} ({shift['code']}) "
                f"from {s_h:02d}:{s_m:02d} to {e_h:02d}:{e_m:02d} with a {shift['grace_minutes']}-minute grace period."
            )
        else:
            answer = (
                "[AI Demo/Mock Mode] I could not find an authorized company policy document matching your question. "
                "Please contact your HR Officer or check the Company Policies section."
            )
    else:
        top = safe_chunks[0]
        answer = (
            f"[AI Demo/Mock Mode] Based on '{top['title']}': {top['content']} "
            f"(Verified for role: {user_context.get('role', 'EMPLOYEE')})."
        )

    return ChatGenerationResult(
        answer=answer,
        provider="mock",
        model=settings.AI_MODEL,
        prompt_version=PROMPT_VERSION,
        is_mock_mode=True,
        was_fallback=(settings.AI_PROVIDER != "mock"),
        input_tokens=len(user_query.split()) + sum(len(c.get("content", "").split()) for c in safe_chunks),
        output_tokens=len(answer.split()),
        latency_ms=int((time.perf_counter() - start) * 1000),
    )

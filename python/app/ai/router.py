from __future__ import annotations

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from app.core.config import settings
from app.ai.provider import deterministic_embedding, generate_hr_response
from app.retrieval.service import chunk_document, content_sha256, cosine_similarity
from app.agents.leave_agent import MCP_TOOLS, LeaveProposalRequest, run_leave_proposal_state_machine

router = APIRouter(prefix="/ai", tags=["ai"])


def verify_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    if not x_internal_token or x_internal_token != settings.INTERNAL_SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


class ChunkRequest(BaseModel):
    text: str
    chunk_size: int = 500
    overlap: int = 80


class ChatRequest(BaseModel):
    query: str
    role: str = "EMPLOYEE"
    user_context: dict = Field(default_factory=dict)
    chunks: list[dict] = Field(default_factory=list)


@router.post("/chunk", dependencies=[Depends(verify_internal_token)])
def chunk_and_embed(req: ChunkRequest) -> dict:
    return {
        "content_hash": content_sha256(req.text),
        "embedding_model": settings.AI_EMBEDDING_MODEL,
        "chunks": chunk_document(req.text, req.chunk_size, req.overlap),
    }


@router.post("/chat", dependencies=[Depends(verify_internal_token)])
async def ai_chat(req: ChatRequest) -> dict:
    q_vec = deterministic_embedding(req.query)
    scored = []
    for c in req.chunks:
        c_vec = c.get("embedding") or deterministic_embedding(c.get("content", ""))
        score = cosine_similarity(q_vec, c_vec)
        scored.append({**c, "score": score})
    scored.sort(key=lambda x: x["score"], reverse=True)
    top_chunks = [c for c in scored[:3] if c["score"] > 0.05]

    result = await generate_hr_response(req.query, top_chunks, {"role": req.role, **req.user_context})
    return {
        **result.model_dump(),
        "citations": [{"title": c.get("title"), "score": round(c["score"], 3)} for c in top_chunks],
    }


@router.post("/agent/leave/propose", dependencies=[Depends(verify_internal_token)])
def agent_leave_propose(req: LeaveProposalRequest) -> dict:
    return run_leave_proposal_state_machine(req).model_dump()


@router.get("/mcp/tools", dependencies=[Depends(verify_internal_token)])
def list_mcp_tools() -> dict:
    return {"protocol": "mcp-compatible-v1", "tools": MCP_TOOLS}

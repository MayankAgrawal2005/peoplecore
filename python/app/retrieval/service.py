from __future__ import annotations

import hashlib
import math
from app.ai.provider import deterministic_embedding


def chunk_document(text: str, chunk_size: int = 500, overlap: int = 80) -> list[dict]:
    cleaned = " ".join(text.split())
    if not cleaned:
        return []
    chunks = []
    start = 0
    idx = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        segment = cleaned[start:end]
        chunks.append(
            {
                "chunk_index": idx,
                "content": segment,
                "embedding": deterministic_embedding(segment),
            }
        )
        if end == len(cleaned):
            break
        start = max(0, end - overlap)
        idx += 1
    return chunks


def content_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)

"""Local, extractive knowledge retrieval for StockPulse Lite."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
from typing import List

from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from sklearn.feature_extraction.text import HashingVectorizer

try:
    from langchain_community.vectorstores import FAISS
except ImportError as exc:
    raise RuntimeError(
        "RAG dependencies are unavailable. Install backend/requirements.txt "
        "to enable the local FAISS knowledge assistant."
    ) from exc


class LocalTextEmbeddings(Embeddings):
    """Deterministic local word n-gram embeddings; no hosted model or API key."""

    def __init__(self) -> None:
        self.vectorizer = HashingVectorizer(
            n_features=4096,
            alternate_sign=False,
            norm="l2",
            ngram_range=(1, 2),
            stop_words="english",
        )

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        return self.vectorizer.transform(texts).toarray().astype("float32").tolist()

    def embed_query(self, text: str) -> List[float]:
        return self.vectorizer.transform([text]).toarray()[0].astype("float32").tolist()


def _chunk(text: str, size: int = 1000, overlap: int = 150) -> List[str]:
    paragraphs = [part.strip() for part in text.split("\n\n") if part.strip()]
    chunks: List[str] = []
    current = ""
    for paragraph in paragraphs:
        while len(paragraph) > size:
            if current:
                chunks.append(current)
                current = ""
            chunks.append(paragraph[:size])
            paragraph = paragraph[size - overlap :]
        if current and len(current) + len(paragraph) + 2 > size:
            chunks.append(current)
            current = ""
        current = f"{current}\n\n{paragraph}" if current else paragraph
    if current:
        chunks.append(current)
    return chunks


def load_or_build_index(
    knowledge_dir: Path,
    index_dir: Path,
):
    """Load the local FAISS index or build it from the Markdown knowledge base."""
    embeddings = LocalTextEmbeddings()
    files = sorted(knowledge_dir.glob("*.md"))
    if not files:
        raise FileNotFoundError(f"No Markdown knowledge files found in {knowledge_dir}")
    signature = hashlib.sha256(
        b"".join(path.name.encode("utf-8") + path.read_bytes() for path in files)
    ).hexdigest()
    manifest_path = index_dir / "manifest.json"
    if (
        (index_dir / "index.faiss").exists()
        and (index_dir / "index.pkl").exists()
        and manifest_path.exists()
        and json.loads(manifest_path.read_text(encoding="utf-8")).get("sources_sha256") == signature
    ):
        return FAISS.load_local(
            str(index_dir),
            embeddings,
            allow_dangerous_deserialization=True,
        )

    documents = []
    for path in files:
        text = path.read_text(encoding="utf-8")
        for chunk in _chunk(text):
            documents.append(
                Document(
                    page_content=chunk,
                    metadata={"source": path.stem.replace("_", " ").title(), "file": path.name},
                )
            )
    index_dir.mkdir(parents=True, exist_ok=True)
    store = FAISS.from_documents(documents, embeddings)
    store.save_local(str(index_dir))
    manifest_path.write_text(
        json.dumps({"sources_sha256": signature}, indent=2),
        encoding="utf-8",
    )
    return store


def retrieve_answer(store, question: str, limit: int = 3) -> dict:
    """Return an answer assembled only from retrieved source excerpts."""
    results = store.similarity_search(question, k=max(limit * 4, limit))
    if not results:
        return {
            "answer": "I couldn't find supporting material in the local knowledge base.",
            "sources": [],
        }

    question_lower = question.casefold()
    preferred_source = None
    if any(term in question_lower for term in ("aov", "average order value", "repeat purchase rate", "revenue concentration")):
        preferred_source = "Retail Kpis"
    elif any(term in question_lower for term in ("slow-moving", "slow moving", "inventory", "stock")):
        preferred_source = (
            "Inventory Management"
            if any(term in question_lower for term in ("how to", "manage", "handle", "season"))
            else "Retail Kpis"
        )
    elif any(term in question_lower for term in ("column", "field", "dataset", "cleaning")):
        preferred_source = "Data Dictionary"
    elif any(term in question_lower for term in ("pricing", "price", "margin")):
        preferred_source = "Pricing Guide"
    if preferred_source:
        preferred_documents = [
            document for document in results
            if document.metadata.get("source") == preferred_source
        ]
        if preferred_documents:
            results = preferred_documents[:1]

    terms = {
        term
        for term in re.findall(r"[a-z0-9]+", question.casefold())
        if len(term) > 2 and term not in {"what", "how", "why", "the", "and", "for", "are", "can", "you"}
    }
    if terms:
        content_terms = [
            set(re.findall(r"[a-z0-9]+", document.page_content.casefold()))
            for document in results
        ]
        ranked = sorted(
            enumerate(results),
            key=lambda item: (
                -len(terms.intersection(content_terms[item[0]])),
                item[0],
            ),
        )
        best_score = len(terms.intersection(content_terms[ranked[0][0]]))
        matched = [
            (document, len(terms.intersection(content_terms[index])))
            for index, document in ranked
            if len(terms.intersection(content_terms[index])) > 0
        ]
        if matched:
            results = [
                document
                for document, score in matched
                if score >= max(1, best_score - 1)
            ][:limit]
        else:
            results = results[:1]

    sources = []
    excerpts = []
    seen = set()
    for document in results:
        snippet = " ".join(document.page_content.split())
        title = document.metadata.get("source", "Knowledge base")
        if title in seen:
            continue
        seen.add(title)
        sources.append({"title": title, "snippet": snippet[:360]})
        excerpts.append(f"{title}: {snippet[:600]}")
    return {
        "answer": "\n\n".join(excerpts),
        "sources": sources,
    }

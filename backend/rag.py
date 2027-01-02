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


_QUERY_EXPANSIONS = (
    (("aov", "average order value"), "average order value distinct invoice"),
    (("repeat customer", "returning customer", "repeat purchase"), "identified customers multiple invoices"),
    (("slow-moving", "slow moving", "slow mover"), "low-performing historical revenue inventory turnover"),
    (("profit", "profitable", "margin"), "cost contribution margin no cost data"),
    (("units sold", "unit sales", "quantity sold"), "positive quantity retained sales lines"),
    (("busy season", "peak season", "seasonality"), "seasonal demand holidays"),
)
_STOP_WORDS = {
    "what", "how", "why", "the", "and", "for", "are", "can", "you",
    "does", "with", "from", "this", "that", "into", "about", "tell",
}


def _clean_excerpt(text: str) -> str:
    text = re.sub(r"^#{1,6}\s*", "", text.strip())
    text = text.replace("`", "").replace("**", "").replace("__", "")
    return " ".join(text.split())


def _relevant_excerpt(content: str, terms: set[str]) -> str:
    heading = ""
    paragraphs = []
    sections = []
    for paragraph in (part.strip() for part in content.split("\n\n") if part.strip()):
        if re.match(r"^#{1,6}\s+", paragraph):
            if heading or paragraphs:
                sections.append((heading, paragraphs))
            heading = _clean_excerpt(paragraph)
            paragraphs = []
        else:
            cleaned = _clean_excerpt(paragraph)
            if cleaned:
                paragraphs.append(cleaned)
    if heading or paragraphs:
        sections.append((heading, paragraphs))

    candidates = []
    for section_heading, section_paragraphs in sections:
        section_text = " ".join((section_heading, *section_paragraphs))
        section_terms = set(re.findall(r"[a-z0-9]+", section_text.casefold()))
        score = len(terms.intersection(section_terms))
        if score and section_paragraphs:
            candidates.append((score, section_heading, section_paragraphs))
    if not candidates:
        return ""
    _, heading, paragraphs = max(candidates, key=lambda candidate: candidate[0])
    excerpt = " ".join(paragraphs)
    if heading and not excerpt.casefold().startswith(heading.casefold()):
        return f"{heading}: {excerpt}"
    return excerpt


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
    ):
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            if manifest.get("sources_sha256") == signature:
                return FAISS.load_local(
                    str(index_dir),
                    embeddings,
                    allow_dangerous_deserialization=True,
                )
        except (json.JSONDecodeError, OSError):
            pass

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
    question = question.strip()
    if not question or limit < 1:
        return {
            "answer": "I couldn't find supporting material in the local knowledge base.",
            "sources": [],
        }
    question_lower = question.casefold()
    expansions = [
        expansion
        for phrases, expansion in _QUERY_EXPANSIONS
        if any(phrase in question_lower for phrase in phrases)
    ]
    retrieval_query = " ".join((question, *expansions))
    results = store.similarity_search(retrieval_query, k=max(limit * 4, limit))
    if not results:
        return {
            "answer": "I couldn't find supporting material in the local knowledge base.",
            "sources": [],
        }

    preferred_source = None
    if any(term in question_lower for term in ("aov", "average order value", "repeat purchase rate", "revenue concentration")):
        preferred_source = "Retail Kpis"
    elif any(term in question_lower for term in ("slow-moving", "slow moving", "inventory", "stock")):
        preferred_source = (
            "Inventory Management"
            if any(
                term in question_lower
                for term in (
                    "how to", "manage", "handle", "season", "recommend",
                    "what should", "what do", "steps", "process",
                )
            )
            else "Retail Kpis"
        )
    elif any(term in question_lower for term in ("column", "field", "dataset", "cleaning")):
        preferred_source = "Data Dictionary"
    elif any(term in question_lower for term in ("pricing", "price", "margin", "profit")):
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
        for term in re.findall(r"[a-z0-9]+", retrieval_query.casefold())
        if len(term) > 2 and term not in _STOP_WORDS
    }
    if not terms:
        return {
            "answer": "I couldn't find supporting material in the local knowledge base.",
            "sources": [],
        }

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
    if not matched:
        return {
            "answer": "I couldn't find supporting material in the local knowledge base.",
            "sources": [],
        }
    results = [
        document
        for document, score in matched
        if score >= max(1, best_score - 1)
    ][:limit]

    sources = []
    excerpts = []
    seen = set()
    for document in results:
        snippet = _relevant_excerpt(document.page_content, terms)
        if not snippet:
            continue
        title = document.metadata.get("source", "Knowledge base")
        if title in seen:
            continue
        seen.add(title)
        sources.append({"title": title, "snippet": snippet})
        excerpts.append(snippet)
    return {
        "answer": "\n\n".join(excerpts),
        "sources": sources,
    }

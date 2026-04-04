"""
Init file for ingestion module
"""

from ingestion.loader import LegalDataLoader, load_legal_documents
from ingestion.chunking import DocumentChunker, chunk_documents
from ingestion.embedding import EmbeddingGenerator, embed_documents, embed_query

__all__ = [
    "LegalDataLoader",
    "load_legal_documents",
    "DocumentChunker",
    "chunk_documents",
    "EmbeddingGenerator",
    "embed_documents",
    "embed_query",
]

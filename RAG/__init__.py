"""
Legal AI RAG System Package

A complete Retrieval-Augmented Generation (RAG) system for legal AI assistance.

Usage:
    from main import LegalAIRAGSystem
    
    rag = LegalAIRAGSystem()
    rag.initialize_pipeline()
    analysis = rag.analyze_dispute("Your legal issue")
    rag.print_analysis(analysis)

Or via API:
    python main.py api
    # API available at http://localhost:8000
"""

__version__ = "1.0.0"
__author__ = "Legal AI Engineer"
__description__ = "Production-level Retrieval-Augmented Generation system for legal AI"

from main import LegalAIRAGSystem

__all__ = ["LegalAIRAGSystem"]

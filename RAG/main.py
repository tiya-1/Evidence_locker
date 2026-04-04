"""
Main Application Entry Point for Legal AI RAG System
Initialize and run the RAG pipeline
"""

import json
from pathlib import Path
from typing import Dict, Any, List
from utils.logger import get_logger
from ingestion.loader import load_legal_documents
from ingestion.chunking import chunk_documents
from ingestion.embedding import embed_documents
from vector_store.index import IndexBuilder, VectorIndexManager
from retrieval.retriever import SemanticRetriever
from generation.generator import LegalResponseGenerator, StructuredResponseBuilder
from utils.country_detector import get_country_detector
import config

logger = get_logger(__name__)


class LegalAIRAGSystem:
    """Main Legal AI RAG System."""
    
    def __init__(self):
        """Initialize RAG system."""
        self.index_manager = None
        self.retriever = None
        self.generator = None
        self.country_detector = get_country_detector()
        logger.info("Legal AI RAG System initialized")
    
    def initialize_pipeline(self) -> None:
        """Initialize the complete RAG pipeline."""
        logger.info("=" * 60)
        logger.info("INITIALIZING LEGAL AI RAG PIPELINE")
        logger.info("=" * 60)
        
        # Step 1: Load documents
        logger.info("\n[STEP 1] Loading legal documents...")
        documents = load_legal_documents()
        logger.info(f"[OK] Loaded {len(documents)} documents")
        
        # Step 2: Chunk documents
        logger.info("\n[STEP 2] Chunking documents...")
        chunked_docs = chunk_documents(documents)
        logger.info(f"[OK] Created {len(chunked_docs)} chunks")
        
        # Step 3: Generate embeddings
        logger.info("\n[STEP 3] Generating embeddings...")
        embedded_docs = embed_documents(chunked_docs)
        logger.info(f"[OK] Generated embeddings for {len(embedded_docs)} chunks")
        
        # Step 4: Build vector index
        logger.info("\n[STEP 4] Building vector index...")
        builder = IndexBuilder()
        builder.create_index_from_documents(documents)
        self.index_manager = builder.manager
        logger.info("[OK] Vector index created")
        
        # Initialize components
        self.retriever = SemanticRetriever(self.index_manager)
        self.generator = LegalResponseGenerator()
        
        logger.info("\n" + "=" * 60)
        logger.info("[OK] PIPELINE INITIALIZED SUCCESSFULLY")
        logger.info("=" * 60 + "\n")
    
    def load_existing_index(self) -> None:
        """Load existing vector index."""
        logger.info("Loading existing vector index...")
        try:
            self.index_manager = VectorIndexManager()
            self.index_manager.load_index()
            self.retriever = SemanticRetriever(self.index_manager)
            self.generator = LegalResponseGenerator()
            logger.info("[OK] Index loaded successfully")
        except Exception as e:
            logger.error(f"Error loading index: {str(e)}")
            raise
    
    def analyze_dispute(self, dispute_description: str,
                       country: str = None,
                       law_type: str = None) -> Dict[str, Any]:
        """
        Analyze a legal dispute.
        
        Args:
            dispute_description: Description of legal issue
            country: Country/jurisdiction
            law_type: Type of law
            
        Returns:
            Analysis response
        """
        if not self.retriever:
            raise RuntimeError("RAG system not initialized. Call initialize_pipeline() first.")
        
        logger.info(f"\n{'='*60}")
        logger.info("ANALYZING LEGAL DISPUTE")
        logger.info(f"{'='*60}")
        logger.info(f"Description: {dispute_description[:100]}...")
        
        # Auto-detect country
        if not country:
            country, confidence = self.country_detector.detect_from_text(dispute_description)
            logger.info(f"Auto-detected country: {country} (confidence: {confidence:.2%})")
        
        # Retrieve relevant documents
        logger.info("\nRetrieving relevant legal documents...")
        legal_context = self.retriever.retrieve(
            dispute_description,
            country=country,
            law_type=law_type,
            top_k=config.TOP_K_RESULTS
        )
        logger.info(f"Retrieved {len(legal_context)} relevant documents")
        
        # Build response
        builder = StructuredResponseBuilder(self.generator)
        dispute = {
            'description': dispute_description,
            'country': country,
            'law_type': law_type or 'Criminal',
        }
        
        response = builder.build_dispute_analysis(dispute, legal_context)
        
        logger.info(f"{'='*60}\n")
        
        return response
    
    def print_analysis(self, analysis: Dict[str, Any]) -> None:
        """Print formatted analysis."""
        print("\n" + "="*70)
        print("LEGAL AI ANALYSIS REPORT")
        print("="*70)
        
        print(f"\n📋 CASE UNDERSTANDING:")
        print(analysis.get('case_understanding', 'N/A'))
        
        print(f"\n⚖️ APPLICABLE LAW:")
        print(analysis.get('applicable_law', 'N/A'))
        
        print(f"\n📄 RELEVANT SECTIONS:")
        print(analysis.get('relevant_sections', 'N/A'))
        
        print(f"\n📚 CASE REFERENCE:")
        print(analysis.get('case_reference', 'N/A'))
        
        print(f"\n✅ SUGGESTED LEGAL ACTIONS:")
        print(analysis.get('legal_actions', 'N/A'))
        
        print(f"\n⚠️ RISKS & LIMITATIONS:")
        print(analysis.get('risks', 'N/A'))
        
        print(f"\n🔒 DISCLAIMER:")
        print(analysis.get('disclaimer', 'N/A'))
        
        print(f"\n📊 METADATA:")
        metadata = analysis.get('metadata', {})
        print(f"  Country: {metadata.get('country')}")
        print(f"  Law Type: {metadata.get('law_type')}")
        print(f"  Sources: {metadata.get('sources')}")
        print(f"  Confidence: {metadata.get('confidence', 0):.2%}")
        
        print("\n" + "="*70 + "\n")


def run_example():
    """Run example analysis."""
    logger.info("Starting Legal AI RAG System Example")
    
    # Initialize system
    rag_system = LegalAIRAGSystem()
    
    # Check if index exists
    index_path = Path(config.VECTOR_DB_PATH + '.index')
    if index_path.exists():
        logger.info("Using existing index")
        rag_system.load_existing_index()
    else:
        logger.info("Creating new index from data")
        rag_system.initialize_pipeline()
    
    # Example dispute
    example_dispute = """
    My employer terminated my employment without notice or severance pay. 
    I worked there for 5 years and have not received any formal written reason for dismissal.
    I believe this is unfair termination under employment law.
    What are my legal rights and what actions can I take?
    """
    
    # Analyze dispute
    analysis = rag_system.analyze_dispute(
        example_dispute,
        country="India",
        law_type="Employment"
    )
    
    # Print results
    rag_system.print_analysis(analysis)


def run_api_server():
    """Run FastAPI server."""
    try:
        import uvicorn
        from api.routes import app
        
        logger.info(f"Starting API server on {config.API_HOST}:{config.API_PORT}")

        # Uvicorn requires import-string mode when using multiple workers.
        if config.API_WORKERS and config.API_WORKERS > 1:
            uvicorn.run(
                "api.routes:app",
                host=config.API_HOST,
                port=config.API_PORT,
                workers=config.API_WORKERS,
                log_level=config.LOG_LEVEL.lower()
            )
        else:
            uvicorn.run(
                app,
                host=config.API_HOST,
                port=config.API_PORT,
                log_level=config.LOG_LEVEL.lower()
            )
    except ImportError:
        logger.error("FastAPI/Uvicorn not installed")
        raise


if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1 and sys.argv[1] == 'api':
        # Run API server
        run_api_server()
    else:
        # Run example
        run_example()

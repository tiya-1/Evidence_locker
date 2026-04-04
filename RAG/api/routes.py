"""
API Routes for Legal AI RAG System
FastAPI endpoints for the legal assistant
"""

from typing import List, Dict, Any, Optional
from pathlib import Path
from utils.logger import get_logger
from utils.country_detector import get_country_detector
from retrieval.retriever import SemanticRetriever, HybridRetriever
from generation.generator import LegalResponseGenerator, StructuredResponseBuilder
from ingestion.loader import load_legal_documents
from vector_store.index import IndexBuilder, VectorIndexManager
import config

logger = get_logger(__name__)


class LegalRAGAPI:
    """API for Legal RAG system."""
    
    def __init__(self):
        """Initialize API components."""
        self.country_detector = get_country_detector()
        self.index_manager = self._initialize_index_manager()
        self.retriever = SemanticRetriever(self.index_manager)
        self.generator = LegalResponseGenerator()
        self.builder = StructuredResponseBuilder(self.generator)
        self.chat_history = []

    def _initialize_index_manager(self) -> VectorIndexManager:
        """Load existing index; if missing, build from raw legal documents."""
        index_file = Path(config.VECTOR_DB_PATH + '.index')
        metadata_file = Path(config.VECTOR_DB_PATH + '.metadata.json')

        if index_file.exists() and metadata_file.exists():
            logger.info("Loading existing vector index for API mode")
            manager = VectorIndexManager()
            manager.load_index()
            return manager

        logger.info("No vector index found, building index for API mode")
        documents = load_legal_documents()
        builder = IndexBuilder()
        builder.create_index_from_documents(documents)
        return builder.manager
    
    # ============================================
    # DISPUTE ANALYSIS ENDPOINTS
    # ============================================
    
    def analyze_dispute(self, 
                       dispute_description: str,
                       country: Optional[str] = None,
                       law_type: Optional[str] = None) -> Dict[str, Any]:
        """
        Analyze a legal dispute.
        
        Args:
            dispute_description: Description of the legal issue
            country: Country/jurisdiction (auto-detected if not provided)
            law_type: Type of law (optional)
            
        Returns:
            Analysis response
        """
        logger.info(f"Analyzing dispute: {dispute_description[:50]}...")
        
        # Auto-detect country if not provided
        if not country:
            country, confidence = self.country_detector.detect_from_text(dispute_description)
            logger.info(f"Auto-detected country: {country} (confidence: {confidence:.2f})")
        
        # Retrieve relevant documents
        legal_context = self.retriever.retrieve(
            dispute_description,
            country=country,
            law_type=law_type,
            top_k=config.TOP_K_RESULTS
        )
        
        # Build dispute object
        dispute = {
            'description': dispute_description,
            'country': country,
            'law_type': law_type or 'Criminal',
        }
        
        # Generate response
        response = self.builder.build_dispute_analysis(dispute, legal_context)
        
        return {
            'success': True,
            'analysis': response,
            'metadata': {
                'country': country,
                'law_type': law_type,
                'sources_retrieved': len(legal_context),
            }
        }
    
    def get_quick_answer(self, query: str,
                        country: Optional[str] = None) -> Dict[str, Any]:
        """
        Get quick answer to legal question.
        
        Args:
            query: Legal question
            country: Country/jurisdiction
            
        Returns:
            Quick answer
        """
        logger.info(f"Quick answer for: {query[:50]}...")
        
        if not country:
            country, _ = self.country_detector.detect_from_text(query)
        
        # Retrieve documents
        legal_context = self.retriever.retrieve(query, country=country, top_k=3)
        
        # Format response
        response = f"""⚖️ LEGAL RESPONSE - {country}

QUESTION: {query}

APPLICALE LAWS:
{self._format_context(legal_context)}

ANSWER:
Based on the retrieved legal context, your question relates to:
{legal_context[0].get('description', 'N/A') if legal_context else 'No relevant law found'}

DISCLAIMER:
{config.DISCLAIMER}"""
        
        return {
            'success': True,
            'query': query,
            'country': country,
            'answer': response,
            'sources': len(legal_context),
        }
    
    # ============================================
    # CHAT ENDPOINTS
    # ============================================
    
    def chat(self, message: str, country: Optional[str] = None) -> Dict[str, Any]:
        """
        Chat with legal AI assistant.
        
        Args:
            message: User message
            country: Country/jurisdiction
            
        Returns:
            Chat response
        """
        logger.info(f"Chat message: {message[:50]}...")
        
        # Add to history
        self.chat_history.append({'role': 'user', 'content': message})
        
        if not country:
            country, _ = self.country_detector.detect_from_text(message)
        
        # Retrieve context
        legal_context = self.retriever.retrieve(message, country=country)
        
        # Build response for lawyer case-study workflow.
        response = f"""Case Study Assistant Output

    Query: {message}
    Jurisdiction: {country}

    Applicable sections and legal references:
    {self._format_context(legal_context)}

    Use the scenario references above to compare fact patterns, then map your pleadings and evidence strategy accordingly."""
        
        # Add to history
        self.chat_history.append({'role': 'assistant', 'content': response})
        
        return {
            'success': True,
            'message': response,
            'country': country,
            'history_length': len(self.chat_history),
        }
    
    def reset_chat(self) -> Dict[str, Any]:
        """Reset chat history."""
        self.chat_history = []
        logger.info("Chat history reset")
        return {'success': True, 'message': 'Chat history reset'}
    
    # ============================================
    # RETRIEVAL ENDPOINTS
    # ============================================
    
    def search(self, query: str,
              country: Optional[str] = None,
              law_type: Optional[str] = None,
              top_k: Optional[int] = None) -> Dict[str, Any]:
        """
        Search for relevant legal documents.
        
        Args:
            query: Search query
            country: Filter by country
            law_type: Filter by law type
            top_k: Number of results
            
        Returns:
            Search results
        """
        logger.info(f"Search: {query[:50]}...")
        
        results = self.retriever.retrieve(
            query,
            country=country,
            law_type=law_type,
            top_k=top_k or config.TOP_K_RESULTS
        )
        
        return {
            'success': True,
            'query': query,
            'results': results,
            'total': len(results),
            'country': country,
        }
    
    def hybrid_search(self, query: str,
                     country: Optional[str] = None) -> Dict[str, Any]:
        """
        Perform hybrid search (keyword + semantic).
        
        Args:
            query: Search query
            country: Filter by country
            
        Returns:
            Search results
        """
        logger.info(f"Hybrid search: {query[:50]}...")
        
        hybrid_retriever = HybridRetriever(self.retriever)
        results = hybrid_retriever.search(query, country=country)
        
        return {
            'success': True,
            'query': query,
            'results': results,
            'total': len(results),
            'method': 'hybrid',
        }
    
    # ============================================
    # UTILITY ENDPOINTS
    # ============================================
    
    def get_countries(self) -> Dict[str, Any]:
        """Get list of supported countries."""
        return {
            'success': True,
            'countries': config.SUPPORTED_COUNTRIES,
        }
    
    def get_law_types(self) -> Dict[str, Any]:
        """Get list of supported law types."""
        return {
            'success': True,
            'law_types': config.SUPPORTED_LAW_TYPES,
        }
    
    def get_dispute_types(self) -> Dict[str, Any]:
        """Get list of pre-defined dispute types."""
        return {
            'success': True,
            'dispute_types': config.DISPUTE_TYPES,
        }
    
    def health_check(self) -> Dict[str, Any]:
        """Health check endpoint."""
        return {
            'success': True,
            'status': 'healthy',
            'version': '1.0.0',
        }
    
    # ============================================
    # HELPER METHODS
    # ============================================
    
    def _format_context(self, legal_context: List[Dict[str, Any]]) -> str:
        """Format retrieved legal context for display."""
        if not legal_context:
            return "No relevant legal information found."
        
        formatted = []
        for i, doc in enumerate(legal_context[:3], 1):
            formatted.append(f"""
{i}. {doc.get('title', 'Untitled')}
   Country: {doc.get('country', 'N/A')}
   Section: {doc.get('section', 'N/A')}
    Law Type: {doc.get('law_type', 'N/A')}
   Relevance: {doc.get('similarity', 0):.2%}
    Law Summary: {doc.get('description', '')[:220]}...
    Past Scenario: {doc.get('case_example', 'No scenario available.')}""")
        
        return "\n".join(formatted)


# FastAPI Route Definitions (if using FastAPI)
try:
    from fastapi import FastAPI, HTTPException
    from pydantic import BaseModel
    
    app = FastAPI(title="Legal AI RAG", version="1.0.0")
    api = LegalRAGAPI()
    
    class DisputeRequest(BaseModel):
        description: str
        country: Optional[str] = None
        law_type: Optional[str] = None
    
    class QueryRequest(BaseModel):
        query: str
        country: Optional[str] = None
        law_type: Optional[str] = None
    
    class ChatRequest(BaseModel):
        message: str
        country: Optional[str] = None

    @app.get("/")
    async def root():
        """Root status endpoint for browser checks."""
        return {
            'success': True,
            'service': 'Legal AI RAG API',
            'status': 'running',
            'health': '/api/health',
            'docs': '/docs',
        }
    
    @app.post("/api/analyze-dispute")
    async def analyze_dispute(request: DisputeRequest):
        """Analyze legal dispute."""
        try:
            return api.analyze_dispute(
                request.description,
                request.country,
                request.law_type
            )
        except Exception as e:
            logger.error(f"Error analyzing dispute: {str(e)}")
            raise HTTPException(status_code=500, detail=str(e))
    
    @app.post("/api/quick-answer")
    async def quick_answer(request: QueryRequest):
        """Get quick legal answer."""
        try:
            return api.get_quick_answer(request.query, request.country)
        except Exception as e:
            logger.error(f"Error getting quick answer: {str(e)}")
            raise HTTPException(status_code=500, detail=str(e))
    
    @app.post("/api/chat")
    async def chat(request: ChatRequest):
        """Chat with legal AI."""
        try:
            return api.chat(request.message, request.country)
        except Exception as e:
            logger.error(f"Error in chat: {str(e)}")
            raise HTTPException(status_code=500, detail=str(e))
    
    @app.post("/api/search")
    async def search(request: QueryRequest):
        """Search legal database."""
        try:
            return api.search(request.query, request.country)
        except Exception as e:
            logger.error(f"Error searching: {str(e)}")
            raise HTTPException(status_code=500, detail=str(e))
    
    @app.get("/api/countries")
    async def get_countries():
        """Get supported countries."""
        return api.get_countries()
    
    @app.get("/api/health")
    async def health():
        """Health check."""
        return api.health_check()

except ImportError:
    logger.debug("FastAPI not installed, routes not loaded")

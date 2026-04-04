"""
Semantic Retrieval for Legal AI RAG System
Search and retrieve relevant legal documents
"""

import numpy as np
from typing import List, Dict, Any
from utils.logger import get_logger
from vector_store.index import VectorIndexManager
from ingestion.embedding import embed_query
import config

logger = get_logger(__name__)


class SemanticRetriever:
    """Retrieve semantically relevant legal documents."""
    
    def __init__(self, index_manager: VectorIndexManager = None):
        """
        Initialize retriever.
        
        Args:
            index_manager: Vector index manager instance
        """
        self.index_manager = index_manager or VectorIndexManager()
        self.top_k = config.TOP_K_RESULTS
        self.similarity_threshold = config.SIMILARITY_THRESHOLD
        self.law_type_aliases = {
            'employment': 'labor',
            'labour': 'labor',
            'work': 'labor',
            'job': 'labor',
            'criminal case': 'criminal',
            'family law': 'family',
            'contract': 'civil',
        }

    def _normalize_law_type(self, value: str) -> str:
        """Normalize law type values for robust matching."""
        if not value:
            return ""
        key = value.strip().lower()
        return self.law_type_aliases.get(key, key)
    
    def retrieve(self, query: str, top_k: int = None, 
                 country: str = None, law_type: str = None) -> List[Dict[str, Any]]:
        """
        Retrieve relevant documents for a query.
        
        Args:
            query: Legal question or dispute description
            top_k: Number of results to return
            country: Filter by country (optional)
            law_type: Filter by law type (optional)
            
        Returns:
            List of relevant documents
        """
        if not query:
            logger.warning("Empty query provided")
            return []
        
        top_k = top_k or self.top_k
        
        logger.info(f"Retrieving documents for query: '{query[:50]}...'")
        
        # Generate query embedding
        query_embedding = embed_query(query)
        
        # Search vector index
        results = self.index_manager.search(query_embedding, k=top_k * 2)
        
        # Apply filters
        filtered_results = self._apply_filters(results, country, law_type)
        
        # Limit to top_k
        final_results = filtered_results[:top_k]
        
        logger.info(f"Retrieved {len(final_results)} relevant documents")
        return final_results
    
    def retrieve_by_country(self, query: str, country: str, 
                           top_k: int = None) -> List[Dict[str, Any]]:
        """
        Retrieve documents specific to a country.
        
        Args:
            query: Query text
            country: Country code
            top_k: Number of results
            
        Returns:
            Country-specific documents
        """
        logger.info(f"Retrieving documents for country: {country}")
        return self.retrieve(query, top_k=top_k, country=country)
    
    def retrieve_by_law_type(self, query: str, law_type: str,
                            top_k: int = None) -> List[Dict[str, Any]]:
        """
        Retrieve documents of specific law type.
        
        Args:
            query: Query text
            law_type: Type of law
            top_k: Number of results
            
        Returns:
            Law type specific documents
        """
        logger.info(f"Retrieving documents for law type: {law_type}")
        return self.retrieve(query, top_k=top_k, law_type=law_type)
    
    def _apply_filters(self, results: List[Dict[str, Any]], 
                      country: str = None, law_type: str = None) -> List[Dict[str, Any]]:
        """
        Apply country and law type filters to results.
        
        Args:
            results: Initial search results
            country: Filter by country
            law_type: Filter by law type
            
        Returns:
            Filtered results
        """
        filtered = results
        
        if country:
            country_normalized = country.strip().lower()
            filtered = [
                r for r in filtered
                if str(r.get('country', '')).strip().lower() == country_normalized
            ]
            logger.debug(f"Applied country filter: {country} -> {len(filtered)} results")
        
        if law_type:
            requested_law_type = self._normalize_law_type(law_type)
            filtered = [
                r for r in filtered
                if self._normalize_law_type(str(r.get('law_type', ''))) == requested_law_type
            ]
            logger.debug(f"Applied law_type filter: {law_type} -> {len(filtered)} results")
        
        # Apply similarity threshold
        filtered = [r for r in filtered if r.get('similarity', 0) >= self.similarity_threshold]
        logger.debug(f"Applied similarity threshold: {self.similarity_threshold} -> {len(filtered)} results")
        
        return filtered


class HybridRetriever:
    """Hybrid search combining semantic and keyword search."""
    
    def __init__(self, semantic_retriever: SemanticRetriever = None):
        """
        Initialize hybrid retriever.
        
        Args:
            semantic_retriever: Semantic retriever instance
        """
        self.semantic_retriever = semantic_retriever or SemanticRetriever()
        self.keyword_weight = config.KEYWORD_WEIGHT
        self.semantic_weight = config.SEMANTIC_WEIGHT
    
    def search(self, query: str, top_k: int = None,
              country: str = None, law_type: str = None) -> List[Dict[str, Any]]:
        """
        Perform hybrid search combining keyword and semantic search.
        
        Args:
            query: Query text
            top_k: Number of results
            country: Filter by country
            law_type: Filter by law type
            
        Returns:
            Combined search results
        """
        logger.info(f"Performing hybrid search for: '{query[:50]}...'")
        
        # Semantic search
        semantic_results = self.semantic_retriever.retrieve(
            query, top_k=top_k, country=country, law_type=law_type
        )
        
        # Keyword search (simple implementation)
        keyword_results = self._keyword_search(query, country, law_type, top_k)
        
        # Combine and rank results
        combined = self._combine_results(semantic_results, keyword_results)
        
        logger.info(f"Hybrid search returned {len(combined)} results")
        return combined[:top_k or config.TOP_K_RESULTS]
    
    def _keyword_search(self, query: str, country: str = None, 
                       law_type: str = None, top_k: int = None) -> List[Dict[str, Any]]:
        """
        Simple keyword-based search.
        
        Args:
            query: Query text
            country: Filter by country
            law_type: Filter by law type
            top_k: Number of results
            
        Returns:
            Keyword search results
        """
        # This would typically use a search library like Elasticsearch
        # For now, simple string matching implementation
        logger.debug("Performing keyword search...")
        
        # Extract keywords from query
        keywords = self._extract_keywords(query)
        
        # Would search against stored documents here
        # Simplified: returning empty for now
        return []
    
    def _extract_keywords(self, query: str) -> List[str]:
        """Extract keywords from query."""
        # Simple keyword extraction (would use NLP library in production)
        import re
        keywords = re.findall(r'\b\w+\b', query.lower())
        # Filter out stop words
        stop_words = {'the', 'a', 'an', 'and', 'or', 'is', 'are', 'what', 'how'}
        keywords = [k for k in keywords if k not in stop_words]
        return keywords
    
    def _combine_results(self, semantic_results: List[Dict[str, Any]],
                        keyword_results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Combine semantic and keyword search results.
        
        Args:
            semantic_results: Results from semantic search
            keyword_results: Results from keyword search
            
        Returns:
            Combined results ranked by score
        """
        # Score combination
        combined = {}
        
        for i, result in enumerate(semantic_results):
            doc_id = result.get('title', str(i))
            combined[doc_id] = result.copy()
            combined[doc_id]['score'] = result.get('similarity', 0) * self.semantic_weight
        
        for i, result in enumerate(keyword_results):
            doc_id = result.get('title', str(i))
            if doc_id in combined:
                combined[doc_id]['score'] += 1.0 * self.keyword_weight
            else:
                combined[doc_id] = result.copy()
                combined[doc_id]['score'] = 1.0 * self.keyword_weight
        
        # Sort by score
        sorted_results = sorted(combined.values(), key=lambda x: x.get('score', 0), reverse=True)
        return sorted_results


def retrieve_documents(query: str, country: str = None, 
                      law_type: str = None, top_k: int = None) -> List[Dict[str, Any]]:
    """
    Convenience function to retrieve documents.
    
    Args:
        query: Query text
        country: Filter by country
        law_type: Filter by law type
        top_k: Number of results
        
    Returns:
        List of relevant documents
    """
    retriever = SemanticRetriever()
    return retriever.retrieve(query, top_k=top_k, country=country, law_type=law_type)


def hybrid_search(query: str, country: str = None,
                 law_type: str = None, top_k: int = None) -> List[Dict[str, Any]]:
    """
    Convenience function for hybrid search.
    
    Args:
        query: Query text
        country: Filter by country
        law_type: Filter by law type
        top_k: Number of results
        
    Returns:
        List of relevant documents
    """
    retriever = HybridRetriever()
    return retriever.search(query, top_k=top_k, country=country, law_type=law_type)

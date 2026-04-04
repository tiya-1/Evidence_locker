"""
Filtering for Legal AI RAG System
Filter retrieved documents by various criteria
"""

from typing import List, Dict, Any, Callable
from utils.logger import get_logger
import config

logger = get_logger(__name__)


class DocumentFilter:
    """Filter documents based on various criteria."""
    
    @staticmethod
    def by_country(documents: List[Dict[str, Any]], country: str) -> List[Dict[str, Any]]:
        """
        Filter documents by country.
        
        Args:
            documents: List of documents
            country: Country code
            
        Returns:
            Filtered documents
        """
        filtered = [d for d in documents if d.get('country') == country]
        logger.debug(f"Filtered by country '{country}': {len(filtered)} documents")
        return filtered
    
    @staticmethod
    def by_law_type(documents: List[Dict[str, Any]], law_type: str) -> List[Dict[str, Any]]:
        """
        Filter documents by law type.
        
        Args:
            documents: List of documents
            law_type: Type of law
            
        Returns:
            Filtered documents
        """
        filtered = [d for d in documents if d.get('law_type') == law_type]
        logger.debug(f"Filtered by law_type '{law_type}': {len(filtered)} documents")
        return filtered
    
    @staticmethod
    def by_similarity(documents: List[Dict[str, Any]], threshold: float) -> List[Dict[str, Any]]:
        """
        Filter documents by similarity threshold.
        
        Args:
            documents: List of documents
            threshold: Minimum similarity score (0-1)
            
        Returns:
            Filtered documents
        """
        filtered = [d for d in documents if d.get('similarity', 0) >= threshold]
        logger.debug(f"Filtered by similarity >{threshold}: {len(filtered)} documents")
        return filtered
    
    @staticmethod
    def by_relevance_score(documents: List[Dict[str, Any]], 
                          min_score: float = 0.5) -> List[Dict[str, Any]]:
        """
        Filter documents by relevance score.
        
        Args:
            documents: List of documents
            min_score: Minimum relevance score
            
        Returns:
            Filtered documents
        """
        filtered = [d for d in documents if d.get('score', 0) >= min_score]
        logger.debug(f"Filtered by min_score {min_score}: {len(filtered)} documents")
        return filtered
    
    @staticmethod
    def by_source(documents: List[Dict[str, Any]], source: str) -> List[Dict[str, Any]]:
        """
        Filter documents by source.
        
        Args:
            documents: List of documents
            source: Document source
            
        Returns:
            Filtered documents
        """
        filtered = [d for d in documents if d.get('source') == source]
        logger.debug(f"Filtered by source '{source}': {len(filtered)} documents")
        return filtered
    
    @staticmethod
    def by_date_range(documents: List[Dict[str, Any]], 
                     start_year: int = None, end_year: int = None) -> List[Dict[str, Any]]:
        """
        Filter documents by date range (if available).
        
        Args:
            documents: List of documents
            start_year: Start year
            end_year: End year
            
        Returns:
            Filtered documents
        """
        filtered = documents
        
        if start_year:
            filtered = [d for d in filtered if d.get('year', 0) >= start_year]
        
        if end_year:
            filtered = [d for d in filtered if d.get('year', 9999) <= end_year]
        
        logger.debug(f"Filtered by date range {start_year}-{end_year}: {len(filtered)} documents")
        return filtered
    
    @staticmethod
    def custom_filter(documents: List[Dict[str, Any]], 
                     filter_fn: Callable) -> List[Dict[str, Any]]:
        """
        Apply custom filter function.
        
        Args:
            documents: List of documents
            filter_fn: Custom filter function
            
        Returns:
            Filtered documents
        """
        filtered = [d for d in documents if filter_fn(d)]
        logger.debug(f"Applied custom filter: {len(filtered)} documents")
        return filtered


class AdvancedFilter:
    """Advanced filtering combining multiple criteria."""
    
    def __init__(self):
        """Initialize advanced filter."""
        self.filters = {}
    
    def add_country_filter(self, country: str) -> 'AdvancedFilter':
        """Add country filter."""
        self.filters['country'] = country
        return self
    
    def add_law_type_filter(self, law_type: str) -> 'AdvancedFilter':
        """Add law type filter."""
        self.filters['law_type'] = law_type
        return self
    
    def add_similarity_threshold(self, threshold: float) -> 'AdvancedFilter':
        """Add similarity threshold."""
        self.filters['similarity_threshold'] = threshold
        return self
    
    def add_source_filter(self, source: str) -> 'AdvancedFilter':
        """Add source filter."""
        self.filters['source'] = source
        return self
    
    def apply(self, documents: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Apply all filters.
        
        Args:
            documents: List of documents
            
        Returns:
            Filtered documents
        """
        filtered = documents
        
        if 'country' in self.filters:
            filtered = DocumentFilter.by_country(filtered, self.filters['country'])
        
        if 'law_type' in self.filters:
            filtered = DocumentFilter.by_law_type(filtered, self.filters['law_type'])
        
        if 'similarity_threshold' in self.filters:
            filtered = DocumentFilter.by_similarity(filtered, self.filters['similarity_threshold'])
        
        if 'source' in self.filters:
            filtered = DocumentFilter.by_source(filtered, self.filters['source'])
        
        logger.info(f"Applied {len(self.filters)} filters: {len(filtered)} documents remain")
        return filtered
    
    def reset(self) -> 'AdvancedFilter':
        """Reset all filters."""
        self.filters = {}
        return self


class JurisdictionFilter:
    """Specialized filter for legal jurisdictions."""
    
    JURISDICTION_KEYWORDS = {
        'India': {
            'keywords': ['IPC', 'CrPC', 'India', 'Indian', 'Constitution of India'],
            'countries': ['India'],
            'law_types': ['Criminal', 'Constitutional', 'Civil'],
        },
        'USA': {
            'keywords': ['US Code', 'Federal', 'USA', 'American'],
            'countries': ['USA'],
            'law_types': ['Criminal', 'Federal'],
        },
        'UK': {
            'keywords': ['UK', 'Britain', 'English law', 'Common law'],
            'countries': ['UK'],
            'law_types': ['Criminal', 'Civil'],
        },
        'EU': {
            'keywords': ['EU', 'GDPR', 'European', 'EUR-Lex'],
            'countries': ['EU'],
            'law_types': ['Corporate', 'Data Privacy'],
        },
    }
    
    @staticmethod
    def filter_by_jurisdiction(documents: List[Dict[str, Any]], 
                              jurisdiction: str) -> List[Dict[str, Any]]:
        """
        Filter documents relevant to a specific jurisdiction.
        
        Args:
            documents: List of documents
            jurisdiction: Jurisdiction code
            
        Returns:
            Relevant documents
        """
        if jurisdiction not in JurisdictionFilter.JURISDICTION_KEYWORDS:
            logger.warning(f"Unknown jurisdiction: {jurisdiction}")
            return documents
        
        criteria = JurisdictionFilter.JURISDICTION_KEYWORDS[jurisdiction]
        
        filtered = [
            d for d in documents 
            if d.get('country') in criteria['countries'] or 
               d.get('law_type') in criteria['law_types']
        ]
        
        logger.info(f"Filtered by jurisdiction '{jurisdiction}': {len(filtered)} documents")
        return filtered


def apply_filters(documents: List[Dict[str, Any]], 
                 country: str = None, law_type: str = None,
                 similarity_threshold: float = None) -> List[Dict[str, Any]]:
    """
    Convenience function to apply multiple filters.
    
    Args:
        documents: Documents to filter
        country: Country filter
        law_type: Law type filter
        similarity_threshold: Similarity threshold
        
    Returns:
        Filtered documents
    """
    filtered = documents
    
    if country:
        filtered = DocumentFilter.by_country(filtered, country)
    
    if law_type:
        filtered = DocumentFilter.by_law_type(filtered, law_type)
    
    if similarity_threshold is not None:
        filtered = DocumentFilter.by_similarity(filtered, similarity_threshold)
    
    return filtered

"""
Country Detection Utility for Legal AI RAG System
Detects user country from dispute text or explicit input
"""

import re
from typing import Tuple, Optional
from config import COUNTRY_KEYWORDS, SUPPORTED_COUNTRIES
from utils.logger import get_logger

logger = get_logger(__name__)


class CountryDetector:
    """Detect country context from legal dispute text."""
    
    def __init__(self):
        self.country_keywords = COUNTRY_KEYWORDS
        self.supported_countries = SUPPORTED_COUNTRIES
    
    def detect_from_text(self, text: str) -> Tuple[str, float]:
        """
        Detect country from dispute text using keyword matching.
        
        Args:
            text: User's legal dispute text
            
        Returns:
            Tuple of (country, confidence_score)
        """
        if not text:
            return "India", 0.0
        
        text_lower = text.lower()
        country_scores = {}
        
        # Keyword-based detection
        for country, keywords in self.country_keywords.items():
            score = 0.0
            for keyword in keywords:
                if keyword.lower() in text_lower:
                    score += 1.0
            country_scores[country] = score
        
        # Pattern-based detection
        patterns = {
            "India": r"(india|indian|ipc|crpc|kanoon)",
            "USA": r"(usa|us code|federal|america)",
            "UK": r"(uk|britain|english law)",
            "EU": r"(eu|gdpr|european)",
        }
        
        for country, pattern in patterns.items():
            if re.search(pattern, text_lower):
                country_scores[country] = country_scores.get(country, 0.0) + 2.0
        
        if not country_scores or max(country_scores.values()) == 0:
            logger.warning("No country keywords found, defaulting to India")
            return "India", 0.0
        
        best_country = max(country_scores, key=country_scores.get)
        confidence = country_scores[best_country] / 10.0
        confidence = min(confidence, 1.0)
        
        logger.info(f"Detected country: {best_country} (confidence: {confidence:.2f})")
        return best_country, confidence
    
    def detect_from_ipaddress(self, ip: str) -> Optional[str]:
        """
        Detect country from IP address (requires geoip library).
        Not implemented in this example.
        
        Args:
            ip: IP address
            
        Returns:
            Country code or None
        """
        # This would require geoip2 or similar library
        logger.info(f"IP-based detection not implemented for: {ip}")
        return None
    
    def detect_explicit(self, country_input: str) -> Optional[str]:
        """
        Validate and detect from explicit country input.
        
        Args:
            country_input: User-provided country name
            
        Returns:
            Valid country name or None
        """
        if not country_input:
            return None
        
        country_lower = country_input.lower()
        
        for country in self.supported_countries:
            if country.lower() == country_lower:
                logger.info(f"Country explicitly set to: {country}")
                return country
        
        logger.warning(f"Country '{country_input}' not in supported countries: {self.supported_countries}")
        return None
    
    def get_all_supported_countries(self) -> list:
        """Get list of all supported countries."""
        return self.supported_countries


# Singleton instance
_detector = None

def get_country_detector() -> CountryDetector:
    """Get singleton instance of country detector."""
    global _detector
    if _detector is None:
        _detector = CountryDetector()
    return _detector

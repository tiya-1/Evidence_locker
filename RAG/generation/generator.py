"""
Response Generation for Legal AI RAG System
Generate legal responses using LLM with retrieved context
"""

import json
from typing import List, Dict, Any, Optional
from utils.logger import get_logger
from generation.prompt import (
    LegalPromptTemplates, DisputeTypePrompts,
    get_system_prompt, get_disclaimer, format_dispute_analysis
)
import config

logger = get_logger(__name__)


class LegalResponseGenerator:
    """Generate legal responses using LLM."""
    
    def __init__(self, use_local_llm: bool = config.USE_LOCAL_LLM):
        """
        Initialize response generator.
        
        Args:
            use_local_llm: Whether to use local LLM (Ollama) or OpenAI
        """
        self.use_local_llm = use_local_llm
        self.openai_client = None
        self.openai_legacy = None
        
        if use_local_llm:
            self._init_local_llm()
        else:
            self._init_openai_llm()
    
    def _init_local_llm(self) -> None:
        """Initialize local LLM via Ollama."""
        logger.info(f"Initializing local LLM: {config.LOCAL_LLM_MODEL}")
        try:
            import requests
            # Test connection
            response = requests.get(f"{config.LOCAL_LLM_ENDPOINT}/api/tags")
            if response.status_code == 200:
                logger.info("Connected to Ollama successfully")
            else:
                logger.warning("Could not connect to Ollama")
        except Exception as e:
            logger.error(f"Error connecting to Ollama: {str(e)}")
    
    def _init_openai_llm(self) -> None:
        """Initialize OpenAI LLM."""
        if not config.LLM_API_KEY:
            logger.warning("OPENAI_API_KEY is not set. Falling back to template response mode.")
            return

        try:
            from openai import OpenAI
            self.openai_client = OpenAI(api_key=config.LLM_API_KEY)
            logger.info(f"Initialized OpenAI v1 client: {config.LLM_MODEL}")
        except ImportError:
            logger.error("OpenAI not installed. Install with: pip install openai")
        except Exception as e:
            # Fallback for older OpenAI SDK versions that do not expose OpenAI client.
            try:
                import openai
                openai.api_key = config.LLM_API_KEY
                self.openai_legacy = openai
                logger.info(f"Initialized OpenAI legacy client: {config.LLM_MODEL}")
            except Exception:
                logger.error(f"Error initializing OpenAI client: {str(e)}")
    
    def generate_response(self, dispute: Dict[str, Any], 
                         legal_context: List[Dict[str, Any]],
                         chat_history: List[Dict[str, str]] = None) -> Dict[str, Any]:
        """
        Generate legal response for dispute.
        
        Args:
            dispute: Dispute information
            legal_context: Retrieved legal documents
            chat_history: Previous chat messages
            
        Returns:
            Generated response with metadata
        """
        logger.info(f"Generating response for dispute: {dispute.get('description', '')[:50]}...")
        
        # Format prompt
        prompt = format_dispute_analysis(dispute, legal_context)
        system_prompt = get_system_prompt()
        
        # Generate response
        if self.use_local_llm:
            response_text = self._generate_with_local_llm(system_prompt, prompt)
        else:
            response_text = self._generate_with_openai(system_prompt, prompt)
        
        # Structure response
        structured_response = {
            'response': response_text,
            'country': dispute.get('country', 'India'),
            'law_type': dispute.get('law_type', 'Criminal'),
            'sources_cited': len(legal_context),
            'disclaimer': get_disclaimer(),
            'confidence': self._calculate_confidence(legal_context),
        }
        
        logger.info("Response generated successfully")
        return structured_response
    
    def _generate_with_local_llm(self, system_prompt: str, user_prompt: str) -> str:
        """Generate response using local LLM."""
        try:
            import requests
            
            payload = {
                "model": config.LOCAL_LLM_MODEL,
                "prompt": f"{system_prompt}\n\n{user_prompt}",
                "temperature": config.LLM_TEMPERATURE,
                "stream": False,
            }
            
            response = requests.post(
                f"{config.LOCAL_LLM_ENDPOINT}/api/generate",
                json=payload,
                timeout=config.LLM_TIMEOUT
            )
            
            if response.status_code == 200:
                result = response.json()
                return result.get('response', '')
            else:
                logger.error(f"LLM returned status {response.status_code}")
                return ""
        except Exception as e:
            logger.error(f"Error generating with local LLM: {str(e)}")
            return ""
    
    def _generate_with_openai(self, system_prompt: str, user_prompt: str) -> str:
        """Generate response using OpenAI API."""
        try:
            if self.openai_client:
                response = self.openai_client.chat.completions.create(
                    model=config.LLM_MODEL,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt}
                    ],
                    temperature=config.LLM_TEMPERATURE,
                    max_tokens=config.LLM_MAX_TOKENS,
                    timeout=config.LLM_TIMEOUT,
                )
                return response.choices[0].message.content or ""

            if self.openai_legacy:
                response = self.openai_legacy.ChatCompletion.create(
                    model=config.LLM_MODEL,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt}
                    ],
                    temperature=config.LLM_TEMPERATURE,
                    max_tokens=config.LLM_MAX_TOKENS,
                    request_timeout=config.LLM_TIMEOUT,
                )
                return response.choices[0].message.content

            logger.warning("OpenAI client unavailable, using fallback response")
            return self._fallback_response(user_prompt)
        except ImportError:
            logger.warning("OpenAI not available, using fallback")
            return self._fallback_response(user_prompt)
        except Exception as e:
            logger.error(f"Error generating with OpenAI: {str(e)}")
            return self._fallback_response(user_prompt)
    
    def _fallback_response(self, prompt: str) -> str:
        """Provide fallback response when LLM is unavailable."""
        return """⚖️ LEGAL AI RESPONSE [FALLBACK MODE]

I'm unable to connect to the AI model at this moment. However, based on the prompt provided:

The system would analyze your legal situation using the retrieved legal documents and provide:

1. Case Understanding - Summary of your legal issue
2. Applicable Law - Relevant statutes and regulations
3. Relevant Sections - Specific law sections cited
4. Real-Life Case Reference - Similar precedents
5. Suggested Legal Actions - Practical next steps
6. Risk & Limitations - Important considerations

⚠️ DISCLAIMER:
This is not legal advice. Please consult a licensed lawyer in your jurisdiction.
The information provided is based on general legal principles and may not reflect current amendments."""
    
    def _calculate_confidence(self, legal_context: List[Dict[str, Any]]) -> float:
        """
        Calculate confidence score based on retrieved context.
        
        Args:
            legal_context: Retrieved documents
            
        Returns:
            Confidence score 0-1
        """
        if not legal_context:
            return 0.0
        
        # Calculate based on average similarity
        total_similarity = sum(doc.get('similarity', 0) for doc in legal_context)
        avg_similarity = total_similarity / len(legal_context)
        
        # Confidence increases with more high-quality sources
        source_factor = min(len(legal_context) / 5.0, 1.0)
        
        confidence = (avg_similarity * 0.7) + (source_factor * 0.3)
        return min(confidence, 1.0)


class StructuredResponseBuilder:
    """Build structured legal responses."""
    
    def __init__(self, generator: LegalResponseGenerator = None):
        """
        Initialize builder.
        
        Args:
            generator: Response generator instance
        """
        self.generator = generator or LegalResponseGenerator()
    
    def build_dispute_analysis(self, dispute: Dict[str, Any],
                              legal_context: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Build complete dispute analysis.
        
        Args:
            dispute: Dispute information
            legal_context: Retrieved legal documents
            
        Returns:
            Structured analysis response
        """
        # Generate response
        response = self.generator.generate_response(dispute, legal_context)
        
        # Parse and structure
        structured = {
            'case_understanding': self._extract_section(response['response'], 'Case Understanding'),
            'applicable_law': self._extract_section(response['response'], 'Applicable Law'),
            'relevant_sections': self._extract_section(response['response'], 'Relevant Sections'),
            'case_reference': self._extract_section(response['response'], 'Real-Life Case Reference'),
            'legal_actions': self._extract_section(response['response'], 'Suggested Legal Actions'),
            'risks': self._extract_section(response['response'], 'Risk & Limitations'),
            'disclaimer': response['disclaimer'],
            'metadata': {
                'country': response['country'],
                'law_type': response['law_type'],
                'sources': response['sources_cited'],
                'confidence': response['confidence'],
            }
        }
        
        return structured
    
    def _extract_section(self, text: str, section_name: str) -> str:
        """Extract specific section from response."""
        import re
        pattern = f"{section_name}[^0-9]*(.+?)(?=\\d\\.|$)"
        match = re.search(pattern, text, re.IGNORECASE | re.DOTALL)
        return match.group(1).strip() if match else ""


def generate_legal_response(dispute: Dict[str, Any],
                           legal_context: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Convenience function to generate legal response.
    
    Args:
        dispute: Dispute information
        legal_context: Retrieved legal documents
        
    Returns:
        Generated response
    """
    generator = LegalResponseGenerator()
    return generator.generate_response(dispute, legal_context)


def build_structured_response(dispute: Dict[str, Any],
                             legal_context: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Convenience function to build structured response.
    
    Args:
        dispute: Dispute information
        legal_context: Retrieved legal documents
        
    Returns:
        Structured response
    """
    builder = StructuredResponseBuilder()
    return builder.build_dispute_analysis(dispute, legal_context)

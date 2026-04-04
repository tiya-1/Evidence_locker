"""
Init file for generation module
"""

from generation.prompt import (
    PromptTemplate, LegalPromptTemplates, DisputeTypePrompts,
    get_system_prompt, get_disclaimer, format_dispute_analysis
)
from generation.generator import (
    LegalResponseGenerator, StructuredResponseBuilder,
    generate_legal_response, build_structured_response
)

__all__ = [
    "PromptTemplate",
    "LegalPromptTemplates",
    "DisputeTypePrompts",
    "get_system_prompt",
    "get_disclaimer",
    "format_dispute_analysis",
    "LegalResponseGenerator",
    "StructuredResponseBuilder",
    "generate_legal_response",
    "build_structured_response",
]

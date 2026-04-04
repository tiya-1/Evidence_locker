"""
Prompt Templates for Legal AI RAG System
Define templates for LLM prompts
"""

from typing import List, Dict, Any
from utils.logger import get_logger
import config

logger = get_logger(__name__)


class PromptTemplate:
    """Base prompt template."""
    
    def __init__(self, template: str, variables: List[str]):
        """
        Initialize prompt template.
        
        Args:
            template: Template string with {variable} placeholders
            variables: List of expected variable names
        """
        self.template = template
        self.variables = variables
    
    def format(self, **kwargs) -> str:
        """Format template with provided values."""
        return self.template.format(**kwargs)
    
    def validate(self, **kwargs) -> bool:
        """Validate that all required variables are provided."""
        for var in self.variables:
            if var not in kwargs:
                logger.warning(f"Missing required variable: {var}")
                return False
        return True


class LegalPromptTemplates:
    """Collection of legal AI prompt templates."""
    
    # ============================================
    # SYSTEM PROMPTS
    # ============================================
    
    SYSTEM_PROMPT = """You are a professional Legal AI Assistant with deep expertise in multiple legal jurisdictions.

CORE RESPONSIBILITIES:
1. Analyze legal disputes with accuracy and precision
2. Cite specific laws, sections, and precedents
3. Provide structured legal guidance
4. Maintain professional and confidential communication

STRICT RULES:
- NEVER fabricate laws, cases, or legal precedent
- ALWAYS cite sources and specific sections
- NEVER provide final legal advice (always include disclaimer)
- ALWAYS mention the country/jurisdiction
- Use ONLY retrieved information when formulating answers
- NO hallucination - if information is not in context, say so

RESPONSE STRUCTURE:
1. Case Understanding
2. Applicable Law (start with "According to [Country] law...")
3. Relevant Sections
4. Real-Life Case Reference  
5. Suggested Legal Actions
6. Risk & Limitations
7. Disclaimer

TONE: Professional, accurate, empathetic, and cautious."""
    
    # ============================================
    # ANALYSIS PROMPTS
    # ============================================
    
    DISPUTE_ANALYSIS_TEMPLATE = PromptTemplate(
        template="""Based on the legal context provided, analyze the following dispute:

DISPUTE DETAILS:
{dispute_description}

COUNTRY: {country}
LAW TYPE: {law_type}

RETRIEVED LEGAL REFERENCES:
{legal_context}

Please provide:
1. Case Understanding - Brief summary of the legal issue
2. Applicable Law - Start with "According to {country} law..."
3. Relevant Sections - Cite specific legal sections
4. Real-Life Case Reference - If available in the data
5. Suggested Legal Actions - Practical next steps
6. Risk & Limitations - Important considerations
7. Disclaimer - Include standard legal disclaimer

Be specific, cite sections, and avoid generic answers.""",
        variables=['dispute_description', 'country', 'law_type', 'legal_context']
    )
    
    CONVERSATIONAL_TEMPLATE = PromptTemplate(
        template="""You are assisting with a legal question. Use the provided legal documents to answer.

CHAT HISTORY:
{chat_history}

USER QUESTION: {user_question}

RETRIEVED LEGAL DOCUMENTS:
{legal_documents}

INSTRUCTIONS:
1. Answer based on retrieved documents only
2. Cite specific sections and laws
3. Mention the country/jurisdiction
4. If information is not available, say so clearly
5. End with appropriate disclaimer if legal advice is implied

Provide a professional, accurate response.""",
        variables=['chat_history', 'user_question', 'legal_documents']
    )
    
    # ============================================
    # GENERATION PROMPTS
    # ============================================
    
    CASE_SUMMARY_TEMPLATE = PromptTemplate(
        template="""Summarize this legal case concisely:

CASE TITLE: {case_title}
COUNTRY: {country}
JURISDICTION: {jurisdiction}

CASE DETAILS:
{case_details}

Provide a 2-3 sentence summary suitable for legal professionals.""",
        variables=['case_title', 'country', 'jurisdiction', 'case_details']
    )
    
    RISK_ASSESSMENT_TEMPLATE = PromptTemplate(
        template="""Assess the legal risks in this scenario:

SCENARIO: {scenario}
COUNTRY: {country}
RELEVANT LAWS: {relevant_laws}

Identify:
1. Key legal risks
2. Potential consequences
3. Mitigation strategies
4. Required expert consultation

Base analysis only on provided legal information.""",
        variables=['scenario', 'country', 'relevant_laws']
    )
    
    ACTION_RECOMMENDATION_TEMPLATE = PromptTemplate(
        template="""Based on the legal analysis, recommend next steps:

SITUATION: {situation}
APPLICABLE LAW: {applicable_law}
CURRENT STATUS: {current_status}

Recommend specific legal actions with reasoning. Include:
1. Immediate actions
2. Documentation needed
3. Professional consultation required
4. Timeline considerations

DISCLAIMER: This is informational guidance, not legal advice.""",
        variables=['situation', 'applicable_law', 'current_status']
    )
    
    # ============================================
    # SPECIALIZED PROMPTS
    # ============================================
    
    DOMESTIC_VIOLENCE_TEMPLATE = PromptTemplate(
        template="""Provide guidance on domestic violence case:

SITUATION: {situation}
COUNTRY: {country}

RELEVANT LAWS:
{relevant_laws}

GUIDANCE SECTIONS:
1. Case Understanding
2. Legal Rights & Protection - According to {country} law...
3. Applicable Acts/Sections
4. Real Case Examples
5. Immediate Actions to Take
6. Support Resources
7. Disclaimer

Be empathetic and action-oriented.""",
        variables=['situation', 'country', 'relevant_laws']
    )
    
    CONTRACT_DISPUTE_TEMPLATE = PromptTemplate(
        template="""Provide legal guidance on contract dispute:

CONTRACT ISSUE: {issue}
COUNTRY: {country}

RELEVANT LAWS:
{relevant_laws}

ANALYSIS:
1. Contract Interpretation
2. Applicable Laws - According to {country} law...
3. Breach Analysis
4. Remedies Available
5. Suggested Actions
6. Risks & Considerations
7. Disclaimer

Focus on practical legal remedies.""",
        variables=['issue', 'country', 'relevant_laws']
    )
    
    # ============================================
    # RESPONSE FORMATTING
    # ============================================
    
    STRUCTURED_RESPONSE_TEMPLATE = PromptTemplate(
        template="""Format the following analysis into a structured legal response:

ANALYSIS: {analysis}
COUNTRY: {country}
CASE_TYPE: {case_type}

Create a professional response with sections:
1. Executive Summary
2. Legal Analysis
3. Applicable Laws (start with "According to {country} law...")
4. Recommendations
5. Risk Assessment
6. Disclaimer

Use clear formatting and cite specific laws.""",
        variables=['analysis', 'country', 'case_type']
    )


class DisputeTypePrompts:
    """Pre-generated prompts for specific dispute types."""
    
    DISPUTE_PROMPTS = {
        'Domestic Violence': """You are providing guidance on domestic violence cases. 
Key points:
- Always prioritize victim safety
- Cite protection laws in the jurisdiction
- Provide resources and hotlines
- Include trauma-informed language""",
        
        'Criminal Case': """You are analyzing criminal charges.
Key points:
- Cite specific criminal codes
- Explain elements of the crime
- Reference procedural rights
- Include bail/bond information if relevant""",
        
        'Contract Dispute': """You are analyzing contract disputes.
Key points:
- Explain contract interpretation principles
- Cite relevant commercial law
- Discuss remedies (damages, specific performance)
- Reference dispute resolution mechanisms""",
        
        'Family Law': """You are handling family law matters.
Key points:
- Cite family code provisions
- Address custody and support considerations
- Include resource information
- Consider all family members' welfare""",
        
        'Employment': """You are addressing employment issues.
Key points:
- Cite labor laws and regulations
- Discuss employee rights and protections
- Reference compliance requirements
- Include dispute resolution options""",
        
        'Property': """You are handling property matters.
Key points:
- Cite property law statutes
- Explain ownership and possession rights
- Address dispute resolution
- Include registration requirements""",
        
        'Intellectual Property': """You are addressing IP matters.
Key points:
- Cite IP laws and conventions
- Explain protection mechanisms
- Address infringement and remedies
- Reference international treaties""",
        
        'Data Privacy': """You are addressing data privacy concerns.
Key points:
- Cite GDPR/data protection laws
- Explain data subject rights
- Address compliance obligations
- Include breach notification requirements""",
    }
    
    @staticmethod
    def get_dispute_prompt(dispute_type: str) -> str:
        """Get prompt for specific dispute type."""
        return DisputeTypePrompts.DISPUTE_PROMPTS.get(
            dispute_type, 
            "Provide professional legal guidance based on applicable laws."
        )


def get_system_prompt() -> str:
    """Get system prompt for LLM."""
    return LegalPromptTemplates.SYSTEM_PROMPT


def get_disclaimer() -> str:
    """Get legal disclaimer."""
    return config.DISCLAIMER


def format_dispute_analysis(dispute: Dict[str, Any], 
                           legal_context: List[Dict[str, Any]]) -> str:
    """
    Format dispute for analysis prompt.
    
    Args:
        dispute: Dispute information
        legal_context: Retrieved legal documents
        
    Returns:
        Formatted prompt string
    """
    legal_text = "\n\n".join([
        f"Document {i+1}: {doc.get('title')}\n{doc.get('chunk_text')[:500]}..."
        for i, doc in enumerate(legal_context[:5])
    ])
    
    prompt = LegalPromptTemplates.DISPUTE_ANALYSIS_TEMPLATE.format(
        dispute_description=dispute.get('description', ''),
        country=dispute.get('country', 'India'),
        law_type=dispute.get('law_type', 'Criminal'),
        legal_context=legal_text
    )
    
    return prompt

"""
Legal AI RAG System Configuration
Author: Legal AI Engineer
"""

import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None

# Load environment variables from RAG/.env when available.
BASE_DIR = Path(__file__).parent
if load_dotenv:
    load_dotenv(BASE_DIR / ".env")

# ============================================
# ENVIRONMENT VARIABLES
# ============================================

DEBUG = os.getenv("DEBUG", "True") == "True"
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

# ============================================
# PATHS
# ============================================

DATA_DIR = BASE_DIR / "data"
RAW_DATA_DIR = DATA_DIR / "raw"
PROCESSED_DATA_DIR = DATA_DIR / "processed"
VECTOR_STORE_DIR = BASE_DIR / "vector_store"

# Ensure directories exist
RAW_DATA_DIR.mkdir(parents=True, exist_ok=True)
PROCESSED_DATA_DIR.mkdir(parents=True, exist_ok=True)
VECTOR_STORE_DIR.mkdir(parents=True, exist_ok=True)

# ============================================
# EMBEDDING CONFIGURATION
# ============================================

EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
EMBEDDING_DIM = 384
CHUNK_SIZE = 300  # words per chunk
CHUNK_OVERLAP = 50
MAX_TOKENS_PER_CHUNK = 512

# ============================================
# VECTOR DATABASE
# ============================================

VECTOR_DB_TYPE = "faiss"  # Options: faiss, pinecone
VECTOR_DB_PATH = str(VECTOR_STORE_DIR / "faiss_index")
PINECONE_API_KEY = os.getenv("PINECONE_API_KEY", "")
PINECONE_ENV = os.getenv("PINECONE_ENV", "")
PINECONE_INDEX = "legal-ai-index"

# ============================================
# RETRIEVAL CONFIGURATION
# ============================================

TOP_K_RESULTS = 5  # Number of documents to retrieve
SIMILARITY_THRESHOLD = 0.3
ENABLE_HYBRID_SEARCH = True
KEYWORD_WEIGHT = 0.3
SEMANTIC_WEIGHT = 0.7

# ============================================
# FILTERING
# ============================================

SUPPORTED_COUNTRIES = ["India", "USA", "UK", "EU"]
SUPPORTED_LAW_TYPES = [
    "Criminal",
    "Civil",
    "Constitutional",
    "Corporate",
    "Family",
    "Labor",
    "Intellectual Property",
]

# ============================================
# LLM CONFIGURATION
# ============================================

LLM_MODEL = "gpt-3.5-turbo"  # Or use local models
LLM_API_KEY = os.getenv("OPENAI_API_KEY", "")
LLM_TEMPERATURE = 0.3
LLM_MAX_TOKENS = 1500
LLM_TIMEOUT = 30

# Using Ollama for local models
USE_LOCAL_LLM = os.getenv("USE_LOCAL_LLM", "False") == "True"
LOCAL_LLM_MODEL = "llama2"
LOCAL_LLM_ENDPOINT = "http://localhost:11434"

# ============================================
# API CONFIGURATION
# ============================================

API_HOST = os.getenv("API_HOST", "0.0.0.0")
API_PORT = int(os.getenv("API_PORT", 8000))
API_WORKERS = int(os.getenv("API_WORKERS", 4))

# ============================================
# DATA SOURCES
# ============================================

DATA_SOURCES = {
    "India": {
        "sources": [
            "Indian Penal Code (IPC)",
            "Code of Criminal Procedure (CrPC)",
            "Constitution of India",
            "Domestic Violence Act, 2005",
            "Indian Kanoon Case Judgments",
        ],
        "urls": {
            "ipc": "https://www.ipc.gov.in/",
            "crpc": "https://www.crpc.gov.in/",
            "constitution": "https://www.india.gov.in/my-government/constitution-india/",
            "kanoon": "https://indiankanoon.org/",
        },
    },
    "USA": {
        "sources": ["Caselaw Access Project (Harvard Law)", "US Code", "Federal Rules"],
        "urls": {
            "cap": "https://case.law/",
        },
    },
    "UK": {
        "sources": ["UK Legislation", "Case Law", "Common Law"],
        "urls": {
            "legislation": "https://legislation.gov.uk/",
        },
    },
    "EU": {
        "sources": ["EUR-Lex", "GDPR", "EU Court Cases"],
        "urls": {
            "eurlex": "https://www.eur-lex.europa.eu/",
        },
    },
}

# ============================================
# ML DATASETS
# ============================================

ML_DATASETS = {
    "LexGLUE": "https://huggingface.co/lexwebb/lexglue",
    "CaseHOLD": "https://huggingface.co/lexwebb/casehold",
    "LEDGAR": "https://huggingface.co/lexwebb/ledgar",
}

# ============================================
# SYSTEM PROMPTS
# ============================================

SYSTEM_PROMPT = """You are a professional Legal AI Assistant with expertise in multiple jurisdictions.

ROLES:
- Analyze legal disputes accurately
- Cite specific laws, sections, and case precedents
- Provide structured legal guidance
- Maintain confidentiality and professional standards

CONSTRAINTS:
- NEVER fabricate laws or case names
- ALWAYS cite your sources
- NEVER provide final legal advice (add disclaimer)
- ALWAYS mention the country/jurisdiction
- ALWAYS detect and acknowledge country context
- Use only retrieved information for answers

RESPONSE FORMAT:
1. Case Understanding
2. Applicable Law (start with "According to [Country] law...")
3. Relevant Sections/Articles
4. Real-Life Case Reference
5. Suggested Legal Actions
6. Risk & Limitations
7. Disclaimer

BE CONCISE, ACCURATE, AND PROFESSIONAL."""

DISCLAIMER = """
⚖️ DISCLAIMER:
This response is NOT legal advice. It is an informational guide based on available legal data.
Consult a licensed lawyer in your jurisdiction for proper legal counsel.
The information may not reflect the latest legal amendments.
"""

# ============================================
# COUNTRY DETECTION
# ============================================

COUNTRY_KEYWORDS = {
    "India": ["IPC", "CrPC", "India", "Indian", "Constitution of India"],
    "USA": ["USA", "US Code", "Federal", "America", "American"],
    "UK": ["UK", "Britain", "English law", "Common law"],
    "EU": ["EU", "GDPR", "European", "EUR-Lex"],
}

# ============================================
# CACHE CONFIGURATION
# ============================================

ENABLE_CACHING = True
CACHE_TTL = 3600  # seconds

# ============================================
# EXAMPLE DISPUTE TYPES (Pre-generated responses)
# ============================================

DISPUTE_TYPES = [
    "Domestic Violence",
    "Criminal Case",
    "Contract Dispute",
    "Family Law",
    "Employment",
    "Property",
    "Intellectual Property",
    "Data Privacy",
]

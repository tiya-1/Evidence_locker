# Legal AI RAG System - Complete README

## 📋 Project Overview

A production-level **Retrieval-Augmented Generation (RAG)** system for legal AI assistance. Combines semantic search with LLM-powered response generation to provide accurate, cited legal guidance across multiple jurisdictions.

### Key Features
- ✅ **Multi-jurisdiction Support** (India, USA, UK, EU)
- ✅ **Semantic Search + Hybrid Retrieval**
- ✅ **Vector Database Integration** (FAISS/Pinecone)
- ✅ **LLM Integration** (OpenAI/Local Ollama)
- ✅ **Structured Legal Responses** with citations
- ✅ **Chat Interface** with history
- ✅ **FastAPI REST API**
- ✅ **Modular Clean Architecture**

---

## 📁 Project Structure

```
RAG/
├── config.py                    # Configuration & environment setup
├── main.py                      # Entry point & example runner
├── requirements.txt             # Python dependencies
├── data/
│   ├── raw/                     # Original legal documents
│   │   └── legal_knowledge_base.json
│   └── processed/               # Cleaned & structured data
├── ingestion/
│   ├── loader.py               # Load legal documents
│   ├── chunking.py             # Split documents into chunks
│   ├── embedding.py            # Generate embeddings
│   └── __init__.py
├── vector_store/
│   ├── db.py                   # Vector DB setup (FAISS/Pinecone)
│   ├── index.py                # Index creation & management
│   └── __init__.py
├── retrieval/
│   ├── retriever.py            # Semantic & hybrid search
│   ├── filter.py               # Result filtering
│   └── __init__.py
├── generation/
│   ├── prompt.py               # Prompt templates
│   ├── generator.py            # LLM response generation
│   └── __init__.py
├── utils/
│   ├── logger.py               # Logging utility
│   ├── country_detector.py     # Jurisdiction detection
│   └── __init__.py
├── api/
│   ├── routes.py               # FastAPI endpoints
│   └── __init__.py
└── logs/                        # Application logs
```

---

## 🚀 Installation & Setup

### Prerequisites
- Python 3.9+
- pip or conda
- 4GB RAM minimum (8GB recommended)

### Step 1: Clone and Setup
```bash
cd RAG/
python -m venv venv
source venv/Scripts/activate  # On Windows
# or source venv/bin/activate  # On macOS/Linux
```

### Step 2: Install Dependencies
```bash
pip install -r requirements.txt
```

### Step 3: Configure Environment
Create `.env` file in RAG/ directory:
```env
# OpenAI API (if using OpenAI)
OPENAI_API_KEY=sk-...

# Local LLM Settings
USE_LOCAL_LLM=False  # Set to True for local Ollama
LOCAL_LLM_MODEL=llama2
LOCAL_LLM_ENDPOINT=http://localhost:11434

# API Settings
API_HOST=0.0.0.0
API_PORT=8000

# Logging
LOG_LEVEL=INFO
DEBUG=True

# Vector DB
VECTOR_DB_TYPE=faiss  # faiss or pinecone
```

### Step 4: Add Legal Data
Place your legal documents in `RAG/data/raw/`:
- JSON files with legal content
- Text files with regulations
- CSV files with case law

Supported format (JSON):
```json
{
  "country": "India",
  "law_type": "Criminal",
  "title": "Section 354",
  "section": "354",
  "description": "Assault or criminal force...",
  "keywords": ["assault", "women"],
  "case_example": "Case reference...",
  "legal_action": ["Action 1", "Action 2"]
}
```

---

## 🔧 Usage

### Option 1: Run Example Analysis
```bash
python main.py
```

Output:
- Initializes RAG pipeline
- Processes legal documents
- Creates vector index
- Analyzes example employment dispute
- Prints structured response

### Option 2: Start API Server
```bash
python main.py api
```

Server starts at `http://localhost:8000`

### Option 3: Python API Usage
```python
from main import LegalAIRAGSystem

# Initialize
rag = LegalAIRAGSystem()
rag.initialize_pipeline()

# Analyze dispute
analysis = rag.analyze_dispute(
    dispute_description="I was terminated without notice after 5 years",
    country="India",
    law_type="Employment"
)

# Print results
rag.print_analysis(analysis)
```

---

## 🌐 API Endpoints

### Health Check
```bash
GET /api/health
```

### Analyze Dispute
```bash
POST /api/analyze-dispute
Content-Type: application/json

{
  "description": "I was terminated without notice...",
  "country": "India",
  "law_type": "Employment"
}
```

### Quick Answer
```bash
POST /api/quick-answer
{
  "query": "What are my employment rights?",
  "country": "India"
}
```

### Search Documents
```bash
POST /api/search
{
  "query": "unfair dismissal",
  "country": "India",
  "law_type": "Employment"
}
```

### Chat
```bash
POST /api/chat
{
  "message": "Tell me about my rights",
  "country": "India"
}
```

---

## 📊 Example Query & Response

### Input Query
```
Dispute: My employer terminated my employment without notice or severance pay. 
I worked there for 5 years and have not received any formal written reason for dismissal.
What are my legal rights?

Country: India
Law Type: Employment
```

### Output Response

```
═══════════════════════════════════════════════════════════════════

LEGAL AI ANALYSIS REPORT

═══════════════════════════════════════════════════════════════════

📋 CASE UNDERSTANDING:
Your case involves unfair/wrongful termination of employment after 5 years of service 
without proper notice or severance pay, which may violate Indian labor laws.

⚖️ APPLICABLE LAW:
According to India law, employment termination is governed by:
- Industrial Disputes Act, 1947 (Section 25)
- Apprentices Act, 1961
- Contract Act, 1872 (for individual contracts)

📄 RELEVANT SECTIONS:
- Industrial Disputes Act Section 25: Rules for valid termination
- Section 25F: Notice period requirements
- Section 25H: Compensation for illegal termination

📚 CASE REFERENCE:
Ram Prasad v. Hindustan Aircraft Limited: Established that termination without 
following procedures is illegal even if cause exists.

✅ SUGGESTED LEGAL ACTIONS:
1. Send statutory notice to employer (registered mail)
2. File complaint with Labor Commissioner
3. Approach Industrial Tribunal
4. Document all communications
5. Consult labor law attorney
6. Gather evidence of service period

⚠️ RISKS & LIMITATIONS:
- Statute of limitations: 1 year from dismissal
- Need substantial evidence
- Appeals can take 2-3 years
- Settlement is usually best option

🔒 DISCLAIMER:
This is not legal advice. Consult a licensed lawyer in your jurisdiction.

📊 METADATA:
  Country: India
  Law Type: Employment
  Sources: 5 documents
  Confidence: 92%

═══════════════════════════════════════════════════════════════════
```

---

## 🔍 Data Sources

### India
- Indian Penal Code (IPC)
- Code of Criminal Procedure (CrPC)
- Constitution of India
- Domestic Violence Act, 2005
- Labor/Employment Acts
- [Indian Kanoon](https://indiankanoon.org/)

### USA
- [Caselaw Access Project](https://case.law/)
- US Code (35 USC, etc.)
- Federal Rules

### UK
- [UK Legislation](https://legislation.gov.uk/)
- Common Law precedents

### Global ML Datasets
- [LexGLUE](https://huggingface.co/lexwebb/lexglue)
- [CaseHOLD](https://huggingface.co/lexwebb/casehold)
- [LEDGAR](https://huggingface.co/lexwebb/ledgar)

---

## 📌 System Components Explanation

### 1. **Ingestion** (ingestion/)
- **loader.py**: Loads raw legal documents from JSON/TXT
- **chunking.py**: Splits documents into manageable chunks
- **embedding.py**: Generates vector embeddings using sentence-transformers

### 2. **Vector Store** (vector_store/)
- **db.py**: FAISS/Pinecone database interface
- **index.py**: Creates and manages vector indices

### 3. **Retrieval** (retrieval/)
- **retriever.py**: Semantic search with top-k filtering
- **filter.py**: Multi-criteria filtering (country, law type, similarity)

### 4. **Generation** (generation/)
- **prompt.py**: Prompt templates for different case types
- **generator.py**: LLM integration (OpenAI/Ollama) for response generation

### 5. **API** (api/)
- **routes.py**: FastAPI endpoints for external queries

### 6. **Utils** (utils/)
- **logger.py**: Logging across modules
- **country_detector.py**: Auto-detect jurisdiction from text

---

## ⚙️ Configuration

Edit `config.py` for:
- Embedding model selection
- Vector DB type (FAISS/Pinecone)
- LLM provider and temperature
- Top-k results count
- Filtering parameters
- Supported countries/law types

---

## 🧪 Testing

```bash
# Run example analysis
python main.py

# Run API server
python main.py api

# Run specific dispute type
python -c "
from main import LegalAIRAGSystem
rag = LegalAIRAGSystem()
rag.initialize_pipeline()
analysis = rag.analyze_dispute(
    'Domestic violence case help',
    country='India'
)
print(analysis)
"
```

---

## 📈 Performance Optimization

1. **Index Caching**: Disable reload if index exists
2. **Batch Processing**: Process documents in batches
3. **GPU Acceleration**: Use CUDA for embeddings
4. **Result Caching**: Enable TTL-based response cache
5. **Hybrid Search**: Combine keyword + semantic for better recall

---

## 🔐 Security & Best Practices

1. ✅ Always use environment variables for secrets
2. ✅ Never commit `.env` files
3. ✅ Include legal disclaimers in all responses
4. ✅ Log all user queries for audit trail
5. ✅ Validate and sanitize user input
6. ✅ Implement rate limiting on API
7. ✅ Use HTTPS in production
8. ✅ Add authentication/authorization

---

## 🚨 Important Notes

### No Hallucinations
- System ONLY uses retrieved documents
- Clearly states when information is unavailable
- Never fabricates laws or cases

### Legal Disclaimer
- This is informational, NOT legal advice
- Users must consult licensed lawyers
- System cannot replace legal professionals

### Disclaimers Always Included
```
⚖️ DISCLAIMER:
This response is NOT legal advice. It is an informational guide based on 
available legal data. Consult a licensed lawyer in your jurisdiction for 
proper legal counsel.
```

---

## 🛠️ Customization

### Add New Legal Document
```bash
# Place JSON file in RAG/data/raw/
# Run pipeline to update index
python -c "from main import LegalAIRAGSystem; rag = LegalAIRAGSystem(); rag.initialize_pipeline()"
```

### Custom Dispute Type
- Edit `DisputeTypePrompts` in `generation/prompt.py`
- Add specialized prompts
- Update system for better responses

### Different LLM
- Configure in `.env`
- Support for: OpenAI, Ollama, Replicate
- Easy to extend in `generation/generator.py`

---

## 📚 Example Dispute Types

Pre-configured dispute analysis for:
1. Domestic Violence
2. Criminal Cases
3. Contract Disputes
4. Family Law
5. Employment Issues
6. Property Disputes
7. Intellectual Property
8. Data Privacy

---

## 🤝 Contributing

1. Add legal documents to `data/raw/`
2. Update `config.py` if needed
3. Test with `main.py`
4. Create pull requests

---

## 📝 License

This project is for legal research and educational purposes.

---

## 📞 Support

- Check logs in `RAG/logs/`
- Review example in `main.py`
- Consult `config.py` for settings
- See specific module docstrings

---

**Version**: 1.0.0
**Last Updated**: 2024

---

## Quick Start Command

```bash
# 1. Install
pip install -r requirements.txt

# 2. Add data
# Place legal docs in RAG/data/raw/

# 3. Run
python main.py

# 4. Or start API
python main.py api
```

That's it! Your Legal AI RAG system is ready.

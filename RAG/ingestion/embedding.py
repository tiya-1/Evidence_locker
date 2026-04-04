"""
Embedding Generation for Legal AI RAG System
Converts text to vector embeddings
"""

import numpy as np
from typing import List, Dict, Any
from utils.logger import get_logger
import config

logger = get_logger(__name__)

# Lazy import for sentence-transformers
_embedding_model = None


def get_embedding_model():
    """Get or initialize embedding model (lazy loading)."""
    global _embedding_model
    if _embedding_model is None:
        try:
            from sentence_transformers import SentenceTransformer
            logger.info(f"Loading embedding model: {config.EMBEDDING_MODEL}")
            _embedding_model = SentenceTransformer(config.EMBEDDING_MODEL)
            logger.info(f"Embedding model loaded successfully (dim={config.EMBEDDING_DIM})")
        except ImportError:
            logger.error("sentence-transformers not installed. Install with: pip install sentence-transformers")
            raise
    return _embedding_model


class EmbeddingGenerator:
    """Generate embeddings for legal documents."""
    
    def __init__(self, model_name: str = config.EMBEDDING_MODEL):
        """
        Initialize embedding generator.
        
        Args:
            model_name: HuggingFace model identifier
        """
        self.model_name = model_name
        self.model = get_embedding_model()
        self.embedding_dim = config.EMBEDDING_DIM
    
    def embed_text(self, text: str) -> np.ndarray:
        """
        Generate embedding for a single text.
        
        Args:
            text: Text to embed
            
        Returns:
            Embedding vector (numpy array)
        """
        if not text or not isinstance(text, str):
            logger.warning("Empty or invalid text provided for embedding")
            return np.zeros(self.embedding_dim)
        
        # Truncate if too long
        text = text[:config.MAX_TOKENS_PER_CHUNK * 4]  # Rough truncation
        
        embedding = self.model.encode(text, convert_to_numpy=True)
        return embedding
    
    def embed_batch(self, texts: List[str], batch_size: int = 32) -> np.ndarray:
        """
        Generate embeddings for multiple texts (optimized).
        
        Args:
            texts: List of texts to embed
            batch_size: Batch size for processing
            
        Returns:
            Matrix of embeddings (n_texts, embedding_dim)
        """
        # Filter out empty texts
        texts = [t for t in texts if t and isinstance(t, str)]
        
        if not texts:
            logger.warning("No valid texts to embed")
            return np.zeros((0, self.embedding_dim))
        
        logger.debug(f"Embedding {len(texts)} texts in batches of {batch_size}")
        embeddings = self.model.encode(texts, batch_size=batch_size, 
                                      show_progress_bar=True, 
                                      convert_to_numpy=True)
        
        return embeddings
    
    def embed_documents(self, documents: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Generate embeddings for document chunks.
        
        Args:
            documents: List of document chunks
            
        Returns:
            Documents with embedded vectors
        """
        # Extract text to embed
        texts = [doc.get('chunk_text', doc.get('description', '')) for doc in documents]
        
        # Generate embeddings
        embeddings = self.embed_batch(texts)
        
        # Attach embeddings to documents
        for i, doc in enumerate(documents):
            if i < len(embeddings):
                doc['embedding'] = embeddings[i].tolist()  # Convert to list for JSON serialization
                doc['embedding_model'] = self.model_name
        
        logger.info(f"Generated embeddings for {len(documents)} documents")
        return documents


class MultilingualEmbedding:
    """Support for multilingual embeddings (e.g., for Indian languages)."""
    
    MULTILINGUAL_MODELS = {
        'en': 'sentence-transformers/all-MiniLM-L6-v2',
        'hi': 'sentence-transformers/all-MiniLM-L6-v2',  # Multilingual
        'multi': 'sentence-transformers/multilingual-MiniLM-L12-v2',
    }
    
    def __init__(self, language: str = 'multi'):
        """
        Initialize multilingual embedding generator.
        
        Args:
            language: Language code ('en', 'hi', 'multi')
        """
        model_name = self.MULTILINGUAL_MODELS.get(language, self.MULTILINGUAL_MODELS['multi'])
        self.generator = EmbeddingGenerator(model_name)
        self.language = language
        logger.info(f"Initialized multilingual embedding for language: {language}")


def embed_documents(documents: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Convenience function to generate embeddings for documents.
    
    Args:
        documents: List of document chunks
        
    Returns:
        Documents with embeddings
    """
    generator = EmbeddingGenerator()
    return generator.embed_documents(documents)


def embed_query(query: str) -> np.ndarray:
    """
    Convenience function to embed a query.
    
    Args:
        query: Query text
        
    Returns:
        Query embedding
    """
    generator = EmbeddingGenerator()
    return generator.embed_text(query)

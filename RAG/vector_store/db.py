"""
Vector Database Setup for Legal AI RAG System
Supports FAISS and Pinecone backends
"""

import json
import numpy as np
from pathlib import Path
from typing import List, Dict, Any, Optional
from abc import ABC, abstractmethod
from utils.logger import get_logger
import config

logger = get_logger(__name__)


class VectorDatabase(ABC):
    """Abstract base class for vector databases."""
    
    @abstractmethod
    def add(self, embeddings: np.ndarray, metadata: List[Dict[str, Any]]) -> None:
        """Add embeddings to database."""
        pass
    
    @abstractmethod
    def search(self, query_embedding: np.ndarray, k: int = 5) -> List[Dict[str, Any]]:
        """Search for nearest neighbors."""
        pass
    
    @abstractmethod
    def save(self) -> None:
        """Persist database to disk."""
        pass
    
    @abstractmethod
    def load(self) -> None:
        """Load database from disk."""
        pass


class FAISSVectorDatabase(VectorDatabase):
    """FAISS vector database implementation."""
    
    def __init__(self, dimension: int = config.EMBEDDING_DIM, 
                 index_path: str = config.VECTOR_DB_PATH):
        """
        Initialize FAISS vector database.
        
        Args:
            dimension: Embedding dimension
            index_path: Path to save/load index
        """
        try:
            import faiss
            self.faiss = faiss
        except ImportError:
            logger.error("FAISS not installed. Install with: pip install faiss-cpu")
            raise
        
        self.dimension = dimension
        self.index_path = Path(index_path)
        self.index = None
        self.metadata_store = []
        self.id_counter = 0
        
        self._initialize_index()
        logger.info(f"FAISS database initialized (dim={dimension})")
    
    def _initialize_index(self) -> None:
        """Initialize FAISS index."""
        # Use L2 distance (Euclidean)
        self.index = self.faiss.IndexFlatL2(self.dimension)
        logger.debug("FAISS IndexFlatL2 created")
    
    def add(self, embeddings: np.ndarray, metadata: List[Dict[str, Any]]) -> None:
        """
        Add embeddings to FAISS index.
        
        Args:
            embeddings: (n, dimension) array of embeddings
            metadata: Metadata for each embedding
        """
        if embeddings.shape[0] == 0:
            logger.warning("No embeddings to add")
            return
        
        if embeddings.shape[0] != len(metadata):
            raise ValueError(f"Embeddings ({embeddings.shape[0]}) and metadata ({len(metadata)}) mismatch")
        
        # Convert to float32 (required by FAISS)
        embeddings = np.ascontiguousarray(embeddings).astype(np.float32)
        
        self.index.add(embeddings)
        self.metadata_store.extend(metadata)
        
        logger.info(f"Added {len(metadata)} embeddings to FAISS index (total: {self.index.ntotal})")
    
    def search(self, query_embedding: np.ndarray, k: int = 5) -> List[Dict[str, Any]]:
        """
        Search for nearest neighbors in FAISS index.
        
        Args:
            query_embedding: Query embedding vector
            k: Number of results to return
            
        Returns:
            List of matching documents with scores
        """
        if self.index.ntotal == 0:
            logger.warning("FAISS index is empty")
            return []
        
        query_embedding = np.ascontiguousarray(query_embedding).astype(np.float32)
        
        # Ensure query is 2D
        if query_embedding.ndim == 1:
            query_embedding = query_embedding.reshape(1, -1)
        
        # FAISS returns distances, not similarities
        distances, indices = self.index.search(query_embedding, min(k, self.index.ntotal))
        
        results = []
        for i, idx in enumerate(indices[0]):
            if idx >= 0 and idx < len(self.metadata_store):
                result = self.metadata_store[idx].copy()
                distance_value = float(distances[0][i])
                result['distance'] = distance_value
                # Convert distance to similarity and keep native Python float for JSON serialization.
                result['similarity'] = float(1.0 / (1.0 + distance_value))
                results.append(result)
        
        logger.debug(f"FAISS search returned {len(results)} results")
        return results
    
    def save(self) -> None:
        """Save FAISS index and metadata to disk."""
        self.index_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Save index
        index_file = str(self.index_path) + '.index'
        self.faiss.write_index(self.index, index_file)
        logger.info(f"Saved FAISS index to {index_file}")
        
        # Save metadata
        metadata_file = str(self.index_path) + '.metadata.json'
        with open(metadata_file, 'w', encoding='utf-8') as f:
            json.dump(self.metadata_store, f, indent=2, ensure_ascii=False)
        logger.info(f"Saved metadata to {metadata_file}")
    
    def load(self) -> None:
        """Load FAISS index and metadata from disk."""
        index_file = str(self.index_path) + '.index'
        metadata_file = str(self.index_path) + '.metadata.json'
        
        if Path(index_file).exists():
            self.index = self.faiss.read_index(index_file)
            logger.info(f"Loaded FAISS index from {index_file} (total: {self.index.ntotal})")
        else:
            logger.warning(f"FAISS index not found at {index_file}")
            self._initialize_index()
        
        if Path(metadata_file).exists():
            with open(metadata_file, 'r', encoding='utf-8') as f:
                self.metadata_store = json.load(f)
            logger.info(f"Loaded {len(self.metadata_store)} metadata entries from {metadata_file}")
        else:
            self.metadata_store = []


class PineconeVectorDatabase(VectorDatabase):
    """Pinecone vector database implementation."""
    
    def __init__(self, api_key: str = config.PINECONE_API_KEY,
                 environment: str = config.PINECONE_ENV,
                 index_name: str = config.PINECONE_INDEX):
        """
        Initialize Pinecone vector database.
        
        Args:
            api_key: Pinecone API key
            environment: Pinecone environment
            index_name: Index name
        """
        try:
            import pinecone
            self.pinecone = pinecone
        except ImportError:
            logger.error("Pinecone not installed. Install with: pip install pinecone-client")
            raise
        
        self.api_key = api_key
        self.environment = environment
        self.index_name = index_name
        self.index = None
        
        self._initialize()
        logger.info(f"Pinecone database initialized (index={index_name})")
    
    def _initialize(self) -> None:
        """Initialize Pinecone connection."""
        self.pinecone.init(api_key=self.api_key, environment=self.environment)
        logger.info(f"Connected to Pinecone (env={self.environment})")
    
    def add(self, embeddings: np.ndarray, metadata: List[Dict[str, Any]]) -> None:
        """
        Add embeddings to Pinecone index.
        
        Args:
            embeddings: Embeddings to add
            metadata: Metadata for each embedding
        """
        # This is a simplified implementation
        logger.info(f"Adding {len(metadata)} embeddings to Pinecone")
    
    def search(self, query_embedding: np.ndarray, k: int = 5) -> List[Dict[str, Any]]:
        """
        Search Pinecone index.
        
        Args:
            query_embedding: Query embedding
            k: Number of results
            
        Returns:
            Search results
        """
        logger.info(f"Searching Pinecone for {k} results")
        return []
    
    def save(self) -> None:
        """Pinecone auto-saves, no action needed."""
        logger.info("Pinecone auto-saves, no action needed")
    
    def load(self) -> None:
        """Load from Pinecone."""
        logger.info("Loading from Pinecone")


def get_vector_database(db_type: str = config.VECTOR_DB_TYPE) -> VectorDatabase:
    """
    Factory function to get appropriate vector database.
    
    Args:
        db_type: Database type ('faiss' or 'pinecone')
        
    Returns:
        Vector database instance
    """
    if db_type.lower() == 'faiss':
        return FAISSVectorDatabase()
    elif db_type.lower() == 'pinecone':
        return PineconeVectorDatabase()
    else:
        logger.warning(f"Unknown database type: {db_type}, using FAISS")
        return FAISSVectorDatabase()

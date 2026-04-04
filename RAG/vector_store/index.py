"""
Vector Index Management for Legal AI RAG System
Create, populate, and manage vector indices
"""

import json
import numpy as np
from pathlib import Path
from typing import List, Dict, Any
from utils.logger import get_logger
from vector_store.db import get_vector_database
import config

logger = get_logger(__name__)


class VectorIndexManager:
    """Manage vector indexing and population."""
    
    def __init__(self, db_type: str = config.VECTOR_DB_TYPE):
        """
        Initialize index manager.
        
        Args:
            db_type: Vector database type
        """
        self.db = get_vector_database(db_type)
        self.index_metadata_path = config.VECTOR_STORE_DIR / "index_metadata.json"
    
    def build_index(self, documents: List[Dict[str, Any]]) -> None:
        """
        Build vector index from documents.
        
        Args:
            documents: List of documents with embeddings
        """
        logger.info(f"Building vector index from {len(documents)} documents")
        
        # Extract embeddings and metadata
        embeddings_list = []
        metadata_list = []
        
        for doc in documents:
            if 'embedding' in doc:
                try:
                    embedding = np.array(doc['embedding'])
                    embeddings_list.append(embedding)
                    
                    # Prepare metadata (without embedding)
                    metadata = doc.copy()
                    metadata.pop('embedding', None)
                    metadata_list.append(metadata)
                except Exception as e:
                    logger.warning(f"Could not process document: {str(e)}")
        
        if embeddings_list:
            # Convert to numpy array
            embeddings = np.array(embeddings_list)
            
            # Add to vector database
            self.db.add(embeddings, metadata_list)
            
            # Save index
            self.db.save()
            
            # Save metadata
            self._save_index_metadata(metadata_list)
            
            logger.info(f"Vector index built and saved with {len(metadata_list)} documents")
        else:
            logger.warning("No embeddings found in documents")
    
    def rebuild_index(self, documents: List[Dict[str, Any]]) -> None:
        """
        Rebuild entire index (clear and rebuild).
        
        Args:
            documents: List of documents with embeddings
        """
        logger.info("Rebuilding vector index...")
        
        # Reinitialize database
        from vector_store.db import FAISSVectorDatabase
        self.db = FAISSVectorDatabase()
        
        # Build index
        self.build_index(documents)
        
        logger.info("Vector index rebuilt")
    
    def add_documents(self, documents: List[Dict[str, Any]]) -> None:
        """
        Add new documents to existing index.
        
        Args:
            documents: List of documents with embeddings
        """
        logger.info(f"Adding {len(documents)} documents to index")
        
        # Extract embeddings
        embeddings_list = []
        metadata_list = []
        
        for doc in documents:
            if 'embedding' in doc:
                embedding = np.array(doc['embedding'])
                embeddings_list.append(embedding)
                
                metadata = doc.copy()
                metadata.pop('embedding', None)
                metadata_list.append(metadata)
        
        if embeddings_list:
            embeddings = np.array(embeddings_list)
            self.db.add(embeddings, metadata_list)
            self.db.save()
            logger.info(f"Added {len(metadata_list)} documents to index")
    
    def search(self, query_embedding: np.ndarray, k: int = config.TOP_K_RESULTS) -> List[Dict[str, Any]]:
        """
        Search the index.
        
        Args:
            query_embedding: Query embedding vector
            k: Number of results
            
        Returns:
            List of matching documents
        """
        results = self.db.search(query_embedding, k=k)
        logger.debug(f"Found {len(results)} results for query")
        return results
    
    def load_index(self) -> None:
        """Load existing index from disk."""
        logger.info("Loading index from disk...")
        self.db.load()
        logger.info("Index loaded successfully")
    
    def _save_index_metadata(self, metadata: List[Dict[str, Any]]) -> None:
        """Save index metadata to JSON."""
        try:
            with open(self.index_metadata_path, 'w', encoding='utf-8') as f:
                json.dump(metadata, f, indent=2, ensure_ascii=False)
            logger.info(f"Saved index metadata to {self.index_metadata_path}")
        except Exception as e:
            logger.error(f"Error saving index metadata: {str(e)}")
    
    def get_index_stats(self) -> Dict[str, Any]:
        """Get statistics about the index."""
        if hasattr(self.db.index, 'ntotal'):
            total_docs = self.db.index.ntotal
        else:
            total_docs = len(self.db.metadata_store)
        
        stats = {
            'total_documents': total_docs,
            'embedding_dimension': config.EMBEDDING_DIM,
            'vector_db_type': config.VECTOR_DB_TYPE,
        }
        
        return stats


class IndexBuilder:
    """Build index from raw documents through the entire pipeline."""
    
    def __init__(self):
        """Initialize index builder."""
        self.manager = VectorIndexManager()
    
    def create_index_from_documents(self, documents: List[Dict[str, Any]]) -> None:
        """
        Create complete index from raw documents.
        
        Args:
            documents: List of raw legal documents
        """
        from ingestion.chunking import chunk_documents
        from ingestion.embedding import embed_documents
        
        # Step 1: Chunk documents
        logger.info("Step 1: Chunking documents...")
        chunked_docs = chunk_documents(documents)
        
        # Step 2: Generate embeddings
        logger.info("Step 2: Generating embeddings...")
        embedded_docs = embed_documents(chunked_docs)
        
        # Step 3: Build index
        logger.info("Step 3: Building vector index...")
        self.manager.build_index(embedded_docs)
        
        logger.info("Index creation completed successfully")
    
    def get_builder_status(self) -> Dict[str, Any]:
        """Get current builder status."""
        stats = self.manager.get_index_stats()
        stats['status'] = 'ready'
        return stats


def create_index(documents: List[Dict[str, Any]]) -> VectorIndexManager:
    """
    Convenience function to create index from documents.
    
    Args:
        documents: List of documents
        
    Returns:
        Index manager instance
    """
    builder = IndexBuilder()
    builder.create_index_from_documents(documents)
    return builder.manager

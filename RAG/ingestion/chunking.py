"""
Document Chunking for Legal AI RAG System
Splits long legal documents into smaller, manageable chunks
"""

import re
from typing import List, Dict, Any
from utils.logger import get_logger
import config

logger = get_logger(__name__)


class DocumentChunker:
    """Chunk legal documents into smaller passages."""
    
    def __init__(self, chunk_size: int = config.CHUNK_SIZE, 
                 overlap: int = config.CHUNK_OVERLAP):
        """
        Initialize chunker.
        
        Args:
            chunk_size: Number of words per chunk
            overlap: Number of words to overlap between chunks
        """
        self.chunk_size = chunk_size
        self.overlap = overlap
        self.chunks = []
    
    def chunk_document(self, document: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Split a single document into chunks.
        
        Args:
            document: Legal document to chunk
            
        Returns:
            List of chunks with metadata
        """
        text = document.get('description', '')
        if not text:
            return []
        
        # Split into sentences
        sentences = self._split_sentences(text)
        
        # Combine sentences into chunks
        chunks = []
        current_chunk = []
        current_size = 0
        
        for sentence in sentences:
            words = len(sentence.split())
            
            if current_size + words <= self.chunk_size:
                current_chunk.append(sentence)
                current_size += words
            else:
                if current_chunk:
                    chunk_text = ' '.join(current_chunk)
                    chunks.append(chunk_text)
                
                # Create overlap
                if self.overlap > 0:
                    overlap_words = self._get_last_n_words(chunk_text, self.overlap)
                    current_chunk = [overlap_words] if overlap_words else []
                    current_size = len(overlap_words.split())
                else:
                    current_chunk = []
                    current_size = 0
                
                current_chunk.append(sentence)
                current_size += words
        
        if current_chunk:
            chunks.append(' '.join(current_chunk))
        
        # Add metadata to each chunk
        chunked_docs = []
        for i, chunk_text in enumerate(chunks):
            chunked_doc = document.copy()
            chunked_doc['chunk_id'] = i
            chunked_doc['chunk_text'] = chunk_text
            chunked_doc['chunk_size'] = len(chunk_text.split())
            chunked_doc['total_chunks'] = len(chunks)
            chunked_docs.append(chunked_doc)
        
        logger.debug(f"Document '{document.get('title')}' split into {len(chunks)} chunks")
        return chunked_docs
    
    def chunk_documents(self, documents: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Chunk multiple documents.
        
        Args:
            documents: List of documents
            
        Returns:
            List of all chunks
        """
        all_chunks = []
        for doc in documents:
            chunks = self.chunk_document(doc)
            all_chunks.extend(chunks)
        
        logger.info(f"Total chunks created: {len(all_chunks)} from {len(documents)} documents")
        self.chunks = all_chunks
        return all_chunks
    
    def _split_sentences(self, text: str) -> List[str]:
        """Split text into sentences."""
        # Regex pattern for sentence split
        sentence_pattern = r'(?<=[.!?])\s+(?=[A-Z])|(?<=[।।])\s+(?=[A-Z])'
        sentences = re.split(sentence_pattern, text)
        sentences = [s.strip() for s in sentences if s.strip()]
        return sentences if sentences else [text]
    
    def _get_last_n_words(self, text: str, n: int) -> str:
        """Get last n words from text."""
        words = text.split()
        return ' '.join(words[-n:]) if len(words) >= n else text


class LegalChunkingStrategy:
    """Different chunking strategies for legal documents."""
    
    @staticmethod
    def section_based_chunking(document: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Split by legal sections (e.g., Section 1, Section 2).
        
        Args:
            document: Legal document
            
        Returns:
            List of chunks split by sections
        """
        text = document.get('description', '')
        
        # Split by section patterns
        section_pattern = r'(?:Section|§|Article|Clause)\s+\d+'
        sections = re.split(section_pattern, text)
        
        chunks = []
        for i, section in enumerate(sections):
            if section.strip():
                chunk = document.copy()
                chunk['chunk_id'] = i
                chunk['chunk_text'] = section.strip()
                chunks.append(chunk)
        
        return chunks
    
    @staticmethod
    def regulation_aware_chunking(document: Dict[str, Any], 
                                  chunk_size: int = 500) -> List[Dict[str, Any]]:
        """
        Smart chunking aware of legal regulation boundaries.
        
        Args:
            document: Legal document
            chunk_size: Max characters per chunk
            
        Returns:
            List of intelligently chunked documents
        """
        text = document.get('description', '')
        
        # Split by paragraph (double newline)
        paragraphs = text.split('\n\n')
        
        chunks = []
        current_chunk = []
        current_size = 0
        
        for para in paragraphs:
            if current_size + len(para) <= chunk_size:
                current_chunk.append(para)
                current_size += len(para)
            else:
                if current_chunk:
                    chunk = document.copy()
                    chunk['chunk_text'] = '\n\n'.join(current_chunk)
                    chunks.append(chunk)
                
                current_chunk = [para]
                current_size = len(para)
        
        if current_chunk:
            chunk = document.copy()
            chunk['chunk_text'] = '\n\n'.join(current_chunk)
            chunks.append(chunk)
        
        return chunks


def chunk_documents(documents: List[Dict[str, Any]], 
                   strategy: str = 'default') -> List[Dict[str, Any]]:
    """
    Convenience function to chunk documents.
    
    Args:
        documents: List of documents to chunk
        strategy: Chunking strategy ('default', 'section', 'regulation')
        
    Returns:
        List of chunked documents
    """
    if strategy == 'section':
        chunks = []
        for doc in documents:
            chunks.extend(LegalChunkingStrategy.section_based_chunking(doc))
    elif strategy == 'regulation':
        chunks = []
        for doc in documents:
            chunks.extend(LegalChunkingStrategy.regulation_aware_chunking(doc))
    else:
        chunker = DocumentChunker()
        chunks = chunker.chunk_documents(documents)
    
    logger.info(f"Chunked {len(documents)} documents into {len(chunks)} chunks using '{strategy}' strategy")
    return chunks

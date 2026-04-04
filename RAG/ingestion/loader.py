"""
Data Loader for Legal AI RAG System
Loads and processes legal datasets from various sources
"""

import json
from pathlib import Path
from typing import List, Dict, Any
from utils.logger import get_logger
import config

logger = get_logger(__name__)


class LegalDataLoader:
    """Load legal datasets from raw format."""
    
    def __init__(self):
        self.raw_data_dir = config.RAW_DATA_DIR
        self.processed_data_dir = config.PROCESSED_DATA_DIR
    
    def load_json_file(self, filepath: Path) -> List[Dict[str, Any]]:
        """
        Load JSON file containing legal documents.
        
        Args:
            filepath: Path to JSON file
            
        Returns:
            List of legal documents
        """
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                data = json.load(f)
            logger.info(f"Loaded {len(data)} documents from {filepath}")
            return data if isinstance(data, list) else [data]
        except Exception as e:
            logger.error(f"Error loading {filepath}: {str(e)}")
            return []
    
    def load_txt_file(self, filepath: Path) -> List[Dict[str, str]]:
        """
        Load text file and convert to document format.
        
        Args:
            filepath: Path to text file
            
        Returns:
            List of documents
        """
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
            
            # Split by double newlines (paragraphs)
            documents = []
            for para in content.split('\n\n'):
                if para.strip():
                    documents.append({
                        'title': filepath.stem,
                        'content': para.strip(),
                        'source': filepath.name,
                        'country': self._infer_country_from_filename(filepath.name),
                        'law_type': self._infer_law_type_from_filename(filepath.name),
                    })
            
            logger.info(f"Loaded {len(documents)} paragraphs from {filepath}")
            return documents
        except Exception as e:
            logger.error(f"Error loading {filepath}: {str(e)}")
            return []
    
    def load_all_raw_data(self) -> List[Dict[str, Any]]:
        """
        Load all raw data files from raw data directory.
        
        Returns:
            Combined list of all legal documents
        """
        all_documents = []
        
        if not self.raw_data_dir.exists():
            logger.warning(f"Raw data directory not found: {self.raw_data_dir}")
            return all_documents
        
        for filepath in self.raw_data_dir.glob('**/*'):
            if filepath.is_file():
                if filepath.suffix == '.json':
                    docs = self.load_json_file(filepath)
                    all_documents.extend(docs)
                elif filepath.suffix == '.txt':
                    docs = self.load_txt_file(filepath)
                    all_documents.extend(docs)
        
        logger.info(f"Total documents loaded: {len(all_documents)}")
        return all_documents
    
    def normalize_document(self, doc: Dict[str, Any]) -> Dict[str, Any]:
        """
        Normalize document to standard format.
        
        Args:
            doc: Raw document
            
        Returns:
            Normalized document
        """
        normalized = {
            'country': doc.get('country', 'India'),
            'law_type': doc.get('law_type', 'Criminal'),
            'title': doc.get('title', ''),
            'section': doc.get('section', ''),
            'description': doc.get('description', doc.get('content', '')),
            'keywords': doc.get('keywords', []),
            'case_example': doc.get('case_example', ''),
            'legal_action': doc.get('legal_action', []),
            'court': doc.get('court', ''),
            'judgment_date': doc.get('judgment_date', ''),
            'verdict': doc.get('verdict', ''),
            'source': doc.get('source', ''),
            'url': doc.get('url', ''),
        }
        return normalized
    
    def _infer_country_from_filename(self, filename: str) -> str:
        """Infer country from filename."""
        filename_lower = filename.lower()
        for country in config.SUPPORTED_COUNTRIES:
            if country.lower() in filename_lower:
                return country
        return 'India'  # Default
    
    def _infer_law_type_from_filename(self, filename: str) -> str:
        """Infer law type from filename."""
        filename_lower = filename.lower()
        for law_type in config.SUPPORTED_LAW_TYPES:
            if law_type.lower() in filename_lower:
                return law_type
        return 'Criminal'  # Default
    
    def process_and_save(self, documents: List[Dict[str, Any]]) -> None:
        """
        Process and save documents to processed data directory.
        
        Args:
            documents: List of documents to process
        """
        normalized_docs = [self.normalize_document(doc) for doc in documents]
        
        # Save to JSON
        output_path = self.processed_data_dir / 'processed_documents.json'
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(normalized_docs, f, indent=2, ensure_ascii=False)
        
        logger.info(f"Saved {len(normalized_docs)} processed documents to {output_path}")


def load_legal_documents() -> List[Dict[str, Any]]:
    """
    Convenience function to load all legal documents.
    
    Returns:
        List of all legal documents
    """
    loader = LegalDataLoader()
    documents = loader.load_all_raw_data()
    loader.process_and_save(documents)
    return documents

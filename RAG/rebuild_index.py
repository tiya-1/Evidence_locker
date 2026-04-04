from ingestion.loader import load_legal_documents
from vector_store.index import IndexBuilder


def main() -> None:
    documents = load_legal_documents()
    builder = IndexBuilder()
    builder.create_index_from_documents(documents)
    print(f"REINDEX_OK {len(documents)}")


if __name__ == "__main__":
    main()

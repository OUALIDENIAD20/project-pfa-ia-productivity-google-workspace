from langchain_text_splitters import RecursiveCharacterTextSplitter
from loguru import logger


def create_chunks(markdown_text: str, metadata: dict):
    logger.warning("===== DEBUG CHUNKER START =====")
    logger.warning(f"Longueur markdown : {len(markdown_text)} caractères")
    logger.warning(f"Metadata reçue : {metadata}")

    keywords = [
        "EXPÉRIENCE",
        "EXPERIENCE",
        "Episteme",
        "CHU",
        "Préfecture",
        "Prefecture",
        "COMPÉTENCES",
        "FORMATION",
    ]

    for kw in keywords:
        if kw.lower() in markdown_text.lower():
            logger.success(f"Mot trouvé avant découpage : {kw}")
        else:
            logger.warning(f"Mot absent avant découpage : {kw}")

    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=800,
        chunk_overlap=100,
        separators=["\n## ", "\n### ", "\n\n", ". ", "\n", " "]
    )

    chunks = text_splitter.create_documents([markdown_text], metadatas=[metadata])

    logger.info(f"Découpage terminé : {len(chunks)} morceaux créés.")

    for i, chunk in enumerate(chunks, start=1):
        content = chunk.page_content

        logger.warning("=" * 80)
        logger.warning(f"CHUNK {i}/{len(chunks)}")
        logger.warning(f"Taille chunk : {len(content)} caractères")
        logger.warning(f"Metadata chunk : {chunk.metadata}")
        logger.warning(content[:1200])

        for kw in keywords:
            if kw.lower() in content.lower():
                logger.success(f"CHUNK {i} contient : {kw}")

    logger.warning("===== DEBUG CHUNKER END =====")

    return chunks
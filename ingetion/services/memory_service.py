import base64
import os
import tempfile
from pathlib import Path

from loguru import logger

from services.google_auth_service import get_gmail_service, get_drive_service
from extraction.gmailextrator import extract_gmail_message
from extraction.driveextrator import extract_drive_file

from phas1.peipline import clean_markdown, process_file
from phas1.chunker import create_chunks
from phas1.indexer import get_indexer


indexer = get_indexer()

SUPPORTED_ATTACHMENT_EXTENSIONS = {
    ".pdf", ".docx", ".txt", ".xlsx", ".xls", ".csv",
    ".jpg", ".jpeg", ".png", ".webp",
}


def _index_markdown_to_chroma(markdown: str, metadata: dict):
    markdown = clean_markdown(markdown)

    if not markdown or len(markdown.strip()) < 5:
        raise ValueError("Contenu trop court pour être indexé.")

    chunks = create_chunks(markdown, metadata)

    if not chunks:
        raise ValueError("Aucun chunk généré.")

    chunks_to_send = [
        {
            "text": chunk.page_content,
            "metadata": chunk.metadata,
        }
        for chunk in chunks
    ]

    indexed_count = indexer.index_chunks(chunks_to_send)

    return {
        "indexed": indexed_count,
        "metadata": metadata,
    }


def _decode_gmail_attachment_data(data: str) -> bytes:
    if not data:
        return b""

    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("utf-8"))


def _download_gmail_attachment(gmail, message_id: str, attachment: dict) -> str | None:
    filename = attachment.get("filename", "")
    attachment_id = (
        attachment.get("attachmentId")
        or attachment.get("attachment_id")
        or attachment.get("id")
    )

    if not filename or not attachment_id:
        return None

    ext = Path(filename).suffix.lower()

    if ext not in SUPPORTED_ATTACHMENT_EXTENSIONS:
        logger.warning(f"Pièce jointe ignorée, format non supporté : {filename}")
        return None

    data = gmail.users().messages().attachments().get(
        userId="me",
        messageId=message_id,
        id=attachment_id,
    ).execute()

    file_data = data.get("data")

    if not file_data:
        logger.warning(f"Pièce jointe vide : {filename}")
        return None

    decoded = _decode_gmail_attachment_data(file_data)

    if not decoded:
        logger.warning(f"Décodage vide pour la pièce jointe : {filename}")
        return None

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=ext)
    tmp.write(decoded)
    tmp.close()

    return tmp.name


def _index_gmail_attachments(gmail, message_id: str, attachments: list, base_metadata: dict, user_id: str):
    indexed_attachments = []
    failed_attachments = []

    for attachment in attachments:
        filename = attachment.get("filename", "attachment")
        tmp_path = None

        try:
            tmp_path = _download_gmail_attachment(gmail, message_id, attachment)

            if not tmp_path:
                failed_attachments.append({
                    "filename": filename,
                    "reason": "download_failed_or_unsupported",
                })
                continue

            attachment_metadata = {
                "user_id": user_id,

                "source": "gmail_attachment",
                "source_type": "gmail_attachment",
                "document_origin": "gmail_attachment",

                "gmail_id": message_id,
                "message_id": message_id,
                "email_id": message_id,
                "parent_email_id": message_id,
                "parent_gmail_id": message_id,

                "parent_email_subject": base_metadata.get("subject", ""),
                "parent_email_sender": base_metadata.get("sender", ""),
                "parent_email_date": base_metadata.get("date", ""),

                "filename": filename,
                "attachment_filename": filename,

                "content_type": "attachment",
                "document_type": Path(filename).suffix.lower().replace(".", ""),
                "mime_type": attachment.get("mimeType", attachment.get("mime_type", "")),
                "memory_status": "user_confirmed",
            }

            result = process_file(tmp_path, attachment_metadata)

            if result:
                indexed_attachments.append({
                    "filename": filename,
                    "indexed": result.get("chunks_indexed", 0),
                    "status": "success",
                })
            else:
                failed_attachments.append({
                    "filename": filename,
                    "reason": "processing_failed",
                })

        except Exception as e:
            logger.error(f"Erreur indexation pièce jointe {filename}: {e}")
            failed_attachments.append({
                "filename": filename,
                "reason": str(e),
            })

        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except Exception:
                    pass

    return indexed_attachments, failed_attachments


def add_gmail_to_memory(message_id: str, user_id: str = "test_user"):
    logger.info(f"Ajout Gmail à la mémoire IA : {message_id}")

    gmail = get_gmail_service()

    result = extract_gmail_message(gmail, message_id)
    if not result:
        raise ValueError("Impossible d'extraire cet email Gmail.")

    markdown = result["markdown"]
    metadata = result["metadata"]
    attachments = result.get("attachments", [])

    metadata["user_id"] = user_id
    metadata["source"] = "gmail_email"
    metadata["source_type"] = "gmail_email"
    metadata["document_origin"] = "gmail"
    metadata["gmail_id"] = message_id
    metadata["message_id"] = message_id
    metadata["email_id"] = message_id
    metadata["memory_status"] = "user_confirmed"
    metadata["content_type"] = "email"
    metadata["document_type"] = "email"
    metadata["attachments_count"] = len(attachments)

    indexed_email = _index_markdown_to_chroma(markdown, metadata)

    indexed_attachments, failed_attachments = _index_gmail_attachments(
        gmail=gmail,
        message_id=message_id,
        attachments=attachments,
        base_metadata=metadata,
        user_id=user_id,
    )

    return {
        "status": "success",
        "source": "gmail",
        "message_id": message_id,
        "indexed": indexed_email["indexed"],
        "attachments_total": len(attachments),
        "attachments_indexed": indexed_attachments,
        "attachments_failed": failed_attachments,
        "metadata": metadata,
    }


def add_drive_to_memory(file_id: str, user_id: str = "test_user"):
    logger.info(f"Ajout Drive à la mémoire IA : {file_id}")

    drive = get_drive_service()

    result = extract_drive_file(drive, file_id)
    if not result:
        raise ValueError("Impossible d'extraire ce fichier Drive.")

    markdown = result["markdown"]
    metadata = result["metadata"]

    metadata["user_id"] = user_id
    metadata["source"] = "drive"
    metadata["source_type"] = "drive"
    metadata["document_origin"] = "google_drive"
    metadata["drive_id"] = file_id
    metadata["memory_status"] = "user_confirmed"
    metadata["content_type"] = metadata.get("content_type", "document")
    metadata["document_type"] = metadata.get("document_type", "drive_file")

    indexed = _index_markdown_to_chroma(markdown, metadata)

    return {
        "status": "success",
        "source": "drive",
        "file_id": file_id,
        "indexed": indexed["indexed"],
        "metadata": metadata,
    }
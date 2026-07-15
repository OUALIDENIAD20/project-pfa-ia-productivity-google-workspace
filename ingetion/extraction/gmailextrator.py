import base64
import logging
import time


def _decode_base64(data: str) -> str:
    try:
        if not data:
            return ""

        padding = "=" * (-len(data) % 4)
        return base64.urlsafe_b64decode((data + padding).encode("utf-8")).decode(
            "utf-8",
            errors="ignore",
        )
    except Exception:
        return ""


def _get_header(headers, name, default=""):
    return next(
        (h.get("value", "") for h in headers if h.get("name", "").lower() == name.lower()),
        default,
    )


def _strip_html(html: str) -> str:
    if not html:
        return ""

    import re

    text = re.sub(r"<br\s*/?>", "\n", html, flags=re.I)
    text = re.sub(r"</p>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("&nbsp;", " ")
    text = text.replace("&amp;", "&")
    text = text.replace("&lt;", "<")
    text = text.replace("&gt;", ">")
    return text.strip()


def _clean_duplicate_body(text: str) -> str:
    if not text:
        return ""

    import re

    text = re.sub(r"\n{3,}", "\n\n", text).strip()

    half = len(text) // 2
    first = text[:half].strip()
    second = text[half:].strip()

    if first and second and first[:120] == second[:120]:
        return first

    return text


def _walk_payload_parts(payload):
    parts = payload.get("parts", [])
    if not parts:
        return [payload]

    all_parts = []

    def walk(part):
        all_parts.append(part)
        for child in part.get("parts", []) or []:
            walk(child)

    for p in parts:
        walk(p)

    return all_parts


def _execute_with_retry(request, label: str = "gmail_request", retries: int = 3, delay: float = 1.0):
    last_error = None

    for attempt in range(1, retries + 1):
        try:
            return request.execute()
        except Exception as e:
            last_error = e
            logging.warning(f"{label} tentative {attempt}/{retries} échouée : {e}")
            time.sleep(delay * attempt)

    raise last_error


def extract_gmail_message(gmail_service, msg_id):
    try:
        m = _execute_with_retry(
            gmail_service.users().messages().get(
                userId="me",
                id=msg_id,
                format="full",
            ),
            label=f"extract_gmail_message {msg_id}",
            retries=3,
            delay=1.5,
        )

        payload = m.get("payload", {})
        headers = payload.get("headers", [])

        subject = _get_header(headers, "Subject", "Sans Sujet")
        sender = _get_header(headers, "From", "N/A")
        date = _get_header(headers, "Date", "N/A")

        plain_parts = []
        html_parts = []
        attachments = []

        for part in _walk_payload_parts(payload):
            mime_type = part.get("mimeType", "")
            filename = part.get("filename", "")
            body_info = part.get("body", {}) or {}

            data = body_info.get("data")
            attachment_id = body_info.get("attachmentId")

            if filename and attachment_id:
                attachments.append({
                    "filename": filename,
                    "mimeType": mime_type,
                    "mime_type": mime_type,
                    "attachmentId": attachment_id,
                    "attachment_id": attachment_id,
                    "size": body_info.get("size", 0),
                })

            if data and mime_type == "text/plain":
                plain_parts.append(_decode_base64(data))

            elif data and mime_type == "text/html":
                html_parts.append(_strip_html(_decode_base64(data)))

        body = "\n".join([p for p in plain_parts if p.strip()]).strip()

        if not body:
            body = "\n".join([h for h in html_parts if h.strip()]).strip()

        body = _clean_duplicate_body(body)

        if not body:
            body = m.get("snippet", "")

        attachments_lines = ""
        if attachments:
            attachments_lines = "\n\n## Pièces jointes\n" + "\n".join(
                f"- {a.get('filename')} ({a.get('mimeType', '')})"
                for a in attachments
            )

        markdown = f"""# EMAIL : {subject}
**De :** {sender}
**Date :** {date}
**ID :** {msg_id}

---

{body}
{attachments_lines}
"""

        metadata = {
            "source": "gmail_email",
            "source_type": "gmail_email",
            "document_origin": "gmail",
            "type": "email",
            "content_type": "email",
            "document_type": "email",
            "subject": str(subject or ""),
            "sender": str(sender or ""),
            "message_id": str(msg_id or ""),
            "gmail_id": str(msg_id or ""),
            "email_id": str(msg_id or ""),
            "date": str(date or ""),
            "filename": f"email_{msg_id}.txt",
            "attachments_count": len(attachments),
        }

        return {
            "markdown": markdown,
            "metadata": metadata,
            "attachments": attachments,
        }

    except Exception as e:
        logging.error(f"Erreur extraction Gmail {msg_id}: {e}")
        return None
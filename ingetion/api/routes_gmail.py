from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
import base64
import re
from datetime import datetime, timedelta
from email.message import EmailMessage
from fastapi.responses import Response

from services.google_auth_service import (
    get_gmail_service,
    get_tasks_service,
    get_calendar_service,
)
from extraction.gmailextrator import extract_gmail_message
from services.memory_service import add_gmail_to_memory
from services.email_ai_service import (
    summarize_email,
    detect_email_importance,
    suggest_email_reply,
    extract_tasks_from_email,
    extract_events_from_email,
)

router = APIRouter(prefix="/gmail", tags=["Gmail"])


class AddToMemoryRequest(BaseModel):
    user_id: str = "test_user"


class ConfirmTasksRequest(BaseModel):
    tasks: list


class ConfirmEventsRequest(BaseModel):
    events: list


def _get_header(headers, name, default=""):
    return next(
        (h.get("value", "") for h in headers if h.get("name", "").lower() == name.lower()),
        default,
    )


def _decode_body(data: str):
    try:
        return base64.urlsafe_b64decode(data).decode("utf-8", errors="ignore")
    except Exception:
        return ""


def _strip_html(html: str):
    text = re.sub(r"<br\s*/?>", "\n", html, flags=re.I)
    text = re.sub(r"</p>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    return text.strip()


def _clean_duplicate_body(text: str):
    text = re.sub(r"\n{3,}", "\n\n", text).strip()

    half = len(text) // 2
    first = text[:half].strip()
    second = text[half:].strip()

    if first and second and first[:120] == second[:120]:
        return first

    return text


def _walk_parts(payload):
    parts = payload.get("parts", [])
    if not parts:
        return [payload]

    result = []

    def walk(part):
        result.append(part)
        for child in part.get("parts", []) or []:
            walk(child)

    for p in parts:
        walk(p)

    return result


def _extract_body_and_attachments(payload):
    plain_parts = []
    html_parts = []
    attachments = []

    for part in _walk_parts(payload):
        mime_type = part.get("mimeType", "")
        filename = part.get("filename", "")
        body_info = part.get("body", {}) or {}
        data = body_info.get("data")
        attachment_id = body_info.get("attachmentId")

        if filename and attachment_id:
            attachments.append({
                "filename": filename,
                "mime_type": mime_type,
                "attachment_id": attachment_id,
                "size": body_info.get("size", 0),
            })

        if data and mime_type == "text/plain":
            plain_parts.append(_decode_body(data))

        elif data and mime_type == "text/html":
            html_parts.append(_strip_html(_decode_body(data)))

    body = "\n".join([p for p in plain_parts if p.strip()]).strip()

    if not body:
        body = "\n".join([h for h in html_parts if h.strip()]).strip()

    return _clean_duplicate_body(body), attachments


def _normalize_datetime(value, default_hour=9):
    if not value:
        return None

    if isinstance(value, str):
        value = value.strip()

    if value in ["null", "None", ""]:
        return None

    try:
        if "T" in value:
            return value

        dt = datetime.fromisoformat(value)
        return dt.replace(hour=default_hour, minute=0, second=0).isoformat()
    except Exception:
        return None


def _normalize_event(event):
    start = _normalize_datetime(event.get("start"), 9)
    end = _normalize_datetime(event.get("end"), 10)

    if start and not end:
        try:
            end = (datetime.fromisoformat(start) + timedelta(hours=1)).isoformat()
        except Exception:
            end = None

    if not start or not end:
        return None

    return {
        "summary": event.get("summary") or "Nouvel événement",
        "description": event.get("description", ""),
        "start": start,
        "end": end,
    }


@router.get("/emails")
def list_emails(max_results: int = 20, query: Optional[str] = None):
    try:
        gmail = get_gmail_service()

        params = {"userId": "me", "maxResults": max_results}

        if query:
            params["q"] = query

        result = gmail.users().messages().list(**params).execute()
        messages = result.get("messages", [])

        emails = []

        for msg in messages:
            detail = gmail.users().messages().get(
                userId="me",
                id=msg["id"],
                format="metadata",
                metadataHeaders=["Subject", "From", "Date"],
            ).execute()

            headers = detail.get("payload", {}).get("headers", [])

            emails.append({
                "id": msg["id"],
                "thread_id": detail.get("threadId"),
                "subject": _get_header(headers, "Subject", "Sans sujet"),
                "sender": _get_header(headers, "From", "N/A"),
                "date": _get_header(headers, "Date", "N/A"),
                "snippet": detail.get("snippet", ""),
            })

        return {"status": "success", "count": len(emails), "emails": emails}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/emails/{message_id}")
def get_email_detail(message_id: str):
    try:
        gmail = get_gmail_service()

        msg = gmail.users().messages().get(
            userId="me",
            id=message_id,
            format="full",
        ).execute()

        headers = msg.get("payload", {}).get("headers", [])
        payload = msg.get("payload", {})

        subject = _get_header(headers, "Subject", "Sans sujet")
        sender = _get_header(headers, "From", "N/A")
        date = _get_header(headers, "Date", "N/A")

        body, attachments = _extract_body_and_attachments(payload)

        if not body:
            body = msg.get("snippet", "")

        return {
            "status": "success",
            "email": {
                "id": message_id,
                "thread_id": msg.get("threadId"),
                "subject": subject,
                "sender": sender,
                "date": date,
                "snippet": msg.get("snippet", ""),
                "body": body,
                "attachments": attachments,
            },
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/summarize")
def summarize_gmail_email(message_id: str):
    try:
        gmail = get_gmail_service()
        result = extract_gmail_message(gmail, message_id)

        if not result:
            raise ValueError("Email introuvable ou impossible à extraire.")

        summary = summarize_email(result["markdown"])
        return {"status": "success", "message_id": message_id, **summary}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/importance")
def gmail_email_importance(message_id: str):
    try:
        gmail = get_gmail_service()
        result = extract_gmail_message(gmail, message_id)

        if not result:
            raise ValueError("Email introuvable ou impossible à extraire.")

        importance = detect_email_importance(result["markdown"])
        return {"status": "success", "message_id": message_id, **importance}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/suggest-reply")
def gmail_suggest_reply(message_id: str):
    try:
        gmail = get_gmail_service()
        result = extract_gmail_message(gmail, message_id)

        if not result:
            raise ValueError("Email introuvable ou impossible à extraire.")

        reply = suggest_email_reply(result["markdown"])
        return {"status": "success", "message_id": message_id, **reply}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/extract-tasks")
def gmail_extract_tasks(message_id: str):
    try:
        gmail = get_gmail_service()
        result = extract_gmail_message(gmail, message_id)

        if not result:
            raise ValueError("Email introuvable ou impossible à extraire.")

        tasks = extract_tasks_from_email(result["markdown"])
        return {"status": "success", "message_id": message_id, **tasks}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/tasks/confirm")
def gmail_confirm_tasks(body: ConfirmTasksRequest):
    try:
        service = get_tasks_service()
        created_tasks = []

        for task in body.tasks:
            google_task = {
                "title": task.get("title") or "Nouvelle tâche",
                "notes": task.get("notes", ""),
            }

            due = task.get("due")
            if due:
                google_task["due"] = due + "T00:00:00.000Z"

            created = service.tasks().insert(
                tasklist="@default",
                body=google_task,
            ).execute()

            created_tasks.append(created)

        return {"status": "success", "created": len(created_tasks), "tasks": created_tasks}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/extract-events")
def gmail_extract_events(message_id: str):
    try:
        gmail = get_gmail_service()
        result = extract_gmail_message(gmail, message_id)

        if not result:
            raise ValueError("Email introuvable ou impossible à extraire.")

        events = extract_events_from_email(result["markdown"])
        normalized_events = []

        for event in events.get("events", []):
            normalized = _normalize_event(event)
            if normalized:
                normalized_events.append(normalized)

        return {
            "status": "success",
            "message_id": message_id,
            "events": normalized_events,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/events/confirm")
def gmail_confirm_events(body: ConfirmEventsRequest):
    try:
        service = get_calendar_service()
        created_events = []

        for event in body.events:
            normalized = _normalize_event(event)

            if not normalized:
                continue

            google_event = {
                "summary": normalized["summary"],
                "description": normalized["description"],
                "start": {
                    "dateTime": normalized["start"],
                    "timeZone": "Africa/Casablanca",
                },
                "end": {
                    "dateTime": normalized["end"],
                    "timeZone": "Africa/Casablanca",
                },
            }

            created = service.events().insert(
                calendarId="primary",
                body=google_event,
            ).execute()

            created_events.append(created)

        return {
            "status": "success",
            "created": len(created_events),
            "events": created_events,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/add-to-memory")
def gmail_add_to_memory(message_id: str, body: AddToMemoryRequest):
    try:
        result = add_gmail_to_memory(
            message_id=message_id,
            user_id=body.user_id,
        )
        return result

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    

@router.get("/emails/{message_id}/attachments/{attachment_id}")
def download_gmail_attachment(message_id: str, attachment_id: str, filename: str = "attachment"):
    try:
        gmail = get_gmail_service()

        attachment = gmail.users().messages().attachments().get(
            userId="me",
            messageId=message_id,
            id=attachment_id,
        ).execute()

        data = attachment.get("data")
        if not data:
            raise ValueError("Pièce jointe vide.")

        file_bytes = base64.urlsafe_b64decode(data.encode("UTF-8"))

        return Response(
            content=file_bytes,
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": f'inline; filename="{filename}"'
            },
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class SendEmailRequest(BaseModel):
    to: str
    subject: str
    body: str


@router.post("/send")
def send_gmail_email(request: SendEmailRequest):
    try:
        gmail = get_gmail_service()
        
        message = EmailMessage()
        message.set_content(request.body)
        message["To"] = request.to
        message["Subject"] = request.subject
        
        encoded_message = base64.urlsafe_b64encode(message.as_bytes()).decode("utf-8")
        
        send_message = (
            gmail.users()
            .messages()
            .send(userId="me", body={"raw": encoded_message})
            .execute()
        )
        return {"status": "success", "message_id": send_message["id"]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/emails/{message_id}/read")
def mark_email_as_read(message_id: str):
    try:
        gmail = get_gmail_service()
        
        gmail.users().messages().modify(
            userId="me",
            id=message_id,
            body={"removeLabelIds": ["UNREAD"]}
        ).execute()
        
        return {"status": "success", "message_id": message_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
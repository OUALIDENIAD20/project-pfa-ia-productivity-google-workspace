import os
from datetime import datetime, timedelta, timezone
from loguru import logger
from dotenv import load_dotenv
from langchain_groq import ChatGroq
import time
from langchain_core.prompts import ChatPromptTemplate

from services.google_auth_service import (
    get_gmail_service,
    get_calendar_service,
    get_tasks_service,
    get_drive_service,
)

load_dotenv()

llm_email = ChatGroq(
    model="llama-3.3-70b-versatile",
    temperature=0.2,
    api_key=os.getenv("GROQ_API_KEY"),
)

ACTIVE_EMAIL_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """
Tu es un assistant qui répond uniquement à partir de l'email actuellement ouvert et de ses pièces jointes Gmail.

Règles strictes :
IMPORTANT :

Tu analyses un email.

Tu n'es PAS le destinataire.
Tu n'es PAS l'expéditeur.
Tu n'écris jamais une réponse à l'email sauf si l'utilisateur demande explicitement :
- rédige une réponse
- reply
- answer this email

Pour toutes les autres questions :

- réponds comme un analyste
- extrais uniquement les informations présentes
- ne reformule pas sous forme de lettre
- ne commence jamais par Bonjour
- ne termine jamais par Cordialement
- n'invente jamais de phrases
- si la réponse est une seule valeur (nom, téléphone, email, LinkedIn, date...), retourne uniquement cette valeur.
     Exemple :

Question :
Qui a envoyé cet email ?

Bonne réponse :
Oualid Boutayeb.

Mauvaise réponse :
Bonjour Oualid...

--------------------

Question :
Quel est son téléphone ?

Bonne réponse :
+212 642 933 826

--------------------

Question :
Que demande Oualid ?

Bonne réponse :
Il sollicite un stage PFA en Intelligence Artificielle à partir de mi-juillet 2026.

--------------------

Question :
Ses expériences professionnelles ?

Bonne réponse :

- Episteme Startup
- CHU Oujda
- Préfecture d'Oujda

Ne rédige jamais une lettre.
- Utilise seulement l'email actif et les contenus de ses pièces jointes Gmail.
- Ne consulte jamais Google Drive.
- Ne mélange jamais avec d'autres emails.
- Si une information est dans la pièce jointe, utilise-la.
- Si une information n'existe ni dans l'email ni dans ses pièces jointes, dis-le clairement.
- Réponds en français si la question est en français.
- Réponds en anglais si la question est en anglais.
- Si l'utilisateur demande une suggestion de réponse, rédige une réponse prête à envoyer.
- Si l'utilisateur dit qu'il n'est pas d'accord avec une date, propose une réponse polie qui refuse ou demande une autre date.
- Ne montre jamais d'identifiants techniques internes.
"""),
    ("human", """
Question utilisateur :
{question}

Email actif :
Sujet : {subject}
Expéditeur : {sender}
Date : {date}
Pièces jointes : {attachments}

Corps de l'email :
{body}

Contenu extrait des pièces jointes Gmail :
{attachment_content}
""")
])

active_email_chain = ACTIVE_EMAIL_PROMPT | llm_email


def _get_chroma_collection():
    try:
        from phas1.indexer import get_collection
        return get_collection()
    except Exception as e:
        logger.warning(f"Chroma non disponible pour active_email_chat : {e}")
        return None
def _safe_meta_value(metadata: dict, keys: list[str]) -> str:
    for key in keys:
        value = metadata.get(key)
        if value:
            return str(value)
    return ""


def _get_active_email_attachment_chunks(
    question: str,
    email_id: str,
    subject: str,
    attachment_names: list[str],
    limit: int = 12
) -> list[dict]:
    collection = _get_chroma_collection()

    if collection is None:
        return []

    kept = []

    # 1) Recherche directe par metadata parent_email_id
    where_filters = [
        {"parent_email_id": email_id},
        {"email_id": email_id},
        {"gmail_id": email_id},
        {"parent_gmail_id": email_id},
    ]

    for where in where_filters:
        try:
            result = collection.get(
                where=where,
                include=["documents", "metadatas"],
                limit=50,
            )

            docs = result.get("documents", [])
            metas = result.get("metadatas", [])

            for doc, meta in zip(docs, metas):
                meta = meta or {}

                source_type = str(meta.get("source_type", "")).lower()
                source = str(meta.get("source", "")).lower()

                if "gmail_attachment" not in source_type and "gmail_attachment" not in source:
                    continue

                kept.append({
                    "text": doc,
                    "metadata": meta,
                    "distance": 0,
                    "filename": meta.get("attachment_filename") or meta.get("filename"),
                })

                if len(kept) >= limit:
                    logger.info(
                        f"active_email_chat → attachments chunks gardés={len(kept)} "
                        f"par metadata pour email_id={email_id}"
                    )
                    return kept

        except Exception as e:
            logger.warning(f"Recherche metadata Chroma échouée {where}: {e}")

    # 2) Fallback par filename
    for filename in attachment_names:
        if not filename:
            continue

        try:
            result = collection.get(
                where={"filename": filename},
                include=["documents", "metadatas"],
                limit=50,
            )

            docs = result.get("documents", [])
            metas = result.get("metadatas", [])

            for doc, meta in zip(docs, metas):
                meta = meta or {}

                source_type = str(meta.get("source_type", "")).lower()
                source = str(meta.get("source", "")).lower()

                if "gmail_attachment" not in source_type and "gmail_attachment" not in source:
                    continue

                kept.append({
                    "text": doc,
                    "metadata": meta,
                    "distance": 0,
                    "filename": meta.get("attachment_filename") or meta.get("filename"),
                })

                if len(kept) >= limit:
                    logger.info(
                        f"active_email_chat → attachments chunks gardés={len(kept)} "
                        f"par filename={filename}"
                    )
                    return kept

        except Exception as e:
            logger.warning(f"Recherche filename Chroma échouée {filename}: {e}")

    # 3) Fallback sémantique
    query_text = " ".join([
        question or "",
        subject or "",
        " ".join(attachment_names or []),
    ]).strip()

    try:
        result = collection.query(
            query_texts=[query_text],
            n_results=30,
            include=["documents", "metadatas", "distances"],
        )

        docs = result.get("documents", [[]])[0]
        metas = result.get("metadatas", [[]])[0]
        distances = result.get("distances", [[]])[0]

        for doc, meta, dist in zip(docs, metas, distances):
            meta = meta or {}

            if (
                meta.get("parent_email_id") == email_id
                or meta.get("email_id") == email_id
                or meta.get("gmail_id") == email_id
                or meta.get("parent_gmail_id") == email_id
            ):
                kept.append({
                    "text": doc,
                    "metadata": meta,
                    "distance": dist,
                    "filename": meta.get("attachment_filename") or meta.get("filename"),
                })

                if len(kept) >= limit:
                    break

    except Exception as e:
        logger.warning(f"Recherche sémantique active_email_chat échouée : {e}")

    logger.info(
        f"active_email_chat → attachments chunks gardés={len(kept)} "
        f"pour email_id={email_id}, subject={subject}"
    )

    return kept

def _format_attachment_chunks(chunks: list[dict]) -> str:
    if not chunks:
        return "Aucun contenu de pièce jointe indexé n'a été trouvé pour cet email."

    parts = []

    for i, chunk in enumerate(chunks, start=1):
        filename = chunk.get("filename") or "Pièce jointe"
        text = chunk.get("text") or ""

        parts.append(
            f"[Pièce jointe {i} : {filename}]\n{text}"
        )

    return "\n\n---\n\n".join(parts)


def _header_value(headers, name: str) -> str:
    for h in headers:
        if h.get("name", "").lower() == name.lower():
            return h.get("value", "")
    return ""


def _format_email_line(subject: str, sender: str, date: str = "") -> str:
    line = f"- {subject or 'Sans sujet'}"
    if sender:
        line += f"\n  Expéditeur : {sender}"
    if date:
        line += f"\n  Date : {date}"
    return line


def _get_gmail_messages(query: str = "", max_results: int = 10) -> list[dict]:
    gmail = get_gmail_service()

    result = gmail.users().messages().list(
        userId="me",
        q=query,
        maxResults=max_results
    ).execute()

    messages = result.get("messages", [])

    if not messages:
        return []

    hydrated = []

    def callback(request_id, response, exception):
        if exception is not None:
            logger.error(f"Erreur batch gmail {request_id}: {exception}")
            return

        headers = response.get("payload", {}).get("headers", [])

        hydrated.append({
            "id": response.get("id", ""),
            "subject": _header_value(headers, "Subject") or "Sans sujet",
            "sender": _header_value(headers, "From") or "Inconnu",
            "date": _header_value(headers, "Date") or "",
            "labels": response.get("labelIds", []),
        })

    try:
        batch = gmail.new_batch_http_request(callback=callback)

        for msg in messages:
            batch.add(
                gmail.users().messages().get(
                    userId="me",
                    id=msg["id"],
                    format="metadata",
                    metadataHeaders=["Subject", "From", "Date"]
                )
            )

        batch.execute()

    except Exception as e:
        logger.error(f"Erreur batch request Gmail : {e}")
        return []

    return hydrated


def _handle_active_email_chat(state: dict) -> dict:
    question = state.get("question", "")
    data = state.get("structured_data") or {}

    email_id = data.get("email_id", "")
    subject = data.get("subject", "")
    sender = data.get("sender", "")
    date = data.get("date", "")
    body = data.get("body", "")
    attachment_names = data.get("attachment_names", []) or []

    attachments_text = ", ".join(attachment_names) if attachment_names else "Aucune"

    attachment_chunks = _get_active_email_attachment_chunks(
        question=question,
        email_id=email_id,
        subject=subject,
        attachment_names=attachment_names,
    )

    attachment_content = _format_attachment_chunks(attachment_chunks)

    try:
        response = active_email_chain.invoke({
            "question": question,
            "subject": subject,
            "sender": sender,
            "date": date,
            "attachments": attachments_text,
            "body": body,
            "attachment_content": attachment_content,
        })

        answer = response.content.strip()

    except Exception as e:
        logger.error(f"Erreur active_email_chat : {e}")
        answer = (
            f"Email actif :\n\n"
            f"- Sujet : {subject or 'Sans sujet'}\n"
            f"- Expéditeur : {sender or 'Inconnu'}\n"
            f"- Date : {date or 'Non précisée'}\n"
            f"- Pièces jointes : {attachments_text}\n\n"
            f"Je n'ai pas pu générer une réponse détaillée."
        )

    sources = [{
        "source": "gmail_email",
        "filename": subject or "Email actif",
        "subject": subject,
        "sender": sender,
        "date": date,
    }]

    for name in attachment_names:
        sources.append({
            "source": "gmail_attachment",
            "filename": name,
            "subject": subject,
        })

    return {
        **state,
        "answer": answer,
        "sources": sources,
        "confidence": 1.0,
    }


def _handle_emails_unread(state: dict) -> dict:
    emails = _get_gmail_messages(query="is:unread", max_results=20)

    if not emails:
        return {**state, "answer": "Aucun email non lu.", "sources": [], "confidence": 1.0}

    lines = [_format_email_line(e["subject"], e["sender"], e["date"]) for e in emails]
    answer = f"Vous avez {len(emails)} email(s) non lu(s) :\n\n" + "\n\n".join(lines)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}


def _handle_emails_recent(state: dict) -> dict:
    emails = _get_gmail_messages(query="", max_results=10)

    if not emails:
        return {**state, "answer": "Aucun email récent.", "sources": [], "confidence": 1.0}

    lines = [_format_email_line(e["subject"], e["sender"], e["date"]) for e in emails]
    answer = "Voici vos derniers emails :\n\n" + "\n\n".join(lines)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}


def _calendar_events_between(start: datetime, end: datetime) -> list[dict]:
    calendar = get_calendar_service()

    return calendar.events().list(
        calendarId="primary",
        timeMin=start.isoformat().replace("+00:00", "Z"),
        timeMax=end.isoformat().replace("+00:00", "Z"),
        singleEvents=True,
        orderBy="startTime"
    ).execute().get("items", [])


def _format_event_line(event: dict) -> str:
    title = event.get("summary", "Sans titre")
    start = event.get("start", {}).get("dateTime") or event.get("start", {}).get("date")
    location = event.get("location", "")

    line = f"- {title} — {start}"
    if location:
        line += f"\n  Lieu : {location}"
    return line


def _handle_calendar_today(state: dict) -> dict:
    now = datetime.now(timezone.utc)

    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    end = now.replace(hour=23, minute=59, second=59, microsecond=0)

    events = _calendar_events_between(start, end)

    if not events:
        return {**state, "answer": "Aucun événement aujourd'hui.", "sources": [], "confidence": 1.0}

    lines = [_format_event_line(e) for e in events]
    answer = f"Vous avez {len(events)} événement(s) aujourd'hui :\n\n" + "\n\n".join(lines)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}


def _handle_calendar_week(state: dict) -> dict:
    now = datetime.now(timezone.utc)
    end = now + timedelta(days=7)

    events = _calendar_events_between(now, end)

    if not events:
        return {**state, "answer": "Aucun événement cette semaine.", "sources": [], "confidence": 1.0}

    lines = [_format_event_line(e) for e in events]
    answer = f"Vous avez {len(events)} événement(s) cette semaine :\n\n" + "\n\n".join(lines)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}

def _handle_calendar_all(state: dict) -> dict:
    now = datetime.now(timezone.utc)
    end = now + timedelta(days=365)

    events = _calendar_events_between(now, end)

    if not events:
        return {
            **state,
            "answer": "Aucun rendez-vous à venir.",
            "sources": [],
            "confidence": 1.0
        }

    lines = [_format_event_line(e) for e in events]
    answer = f"Voici vos {len(events)} rendez-vous à venir :\n\n" + "\n\n".join(lines)

    return {
        **state,
        "answer": answer,
        "sources": [],
        "confidence": 1.0
    }
def _parse_task_due(due: str):
    if not due:
        return None

    try:
        return datetime.fromisoformat(due.replace("Z", "+00:00"))
    except Exception:
        return None


def _get_tasks() -> list[dict]:
    service = get_tasks_service()

    result = service.tasks().list(
        tasklist="@default",
        showCompleted=True,
        maxResults=100
    ).execute()

    return result.get("items", [])


def _format_task_line(task: dict) -> str:
    title = task.get("title", "Sans titre")
    status = task.get("status", "")
    due = task.get("due", "")

    line = f"- {title}"
    if due:
        line += f"\n  Échéance : {due}"
    if status:
        line += f"\n  Statut : {status}"

    return line


def _handle_tasks_pending(state: dict) -> dict:
    tasks = _get_tasks()

    pending = [
        t for t in tasks
        if t.get("status") != "completed"
        and not t.get("deleted", False)
        and not t.get("hidden", False)
    ]

    if not pending:
        return {**state, "answer": "Aucune tâche en attente.", "sources": [], "confidence": 1.0}

    lines = [_format_task_line(t) for t in pending]
    answer = f"Vous avez {len(pending)} tâche(s) en attente :\n\n" + "\n\n".join(lines)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}


def _handle_tasks_overdue(state: dict) -> dict:
    tasks = _get_tasks()
    now = datetime.now(timezone.utc)

    overdue = []

    for task in tasks:
        if task.get("status") == "completed":
            continue

        due_dt = _parse_task_due(task.get("due", ""))
        if due_dt and due_dt < now:
            overdue.append(task)

    if not overdue:
        return {**state, "answer": "Aucune tâche en retard.", "sources": [], "confidence": 1.0}

    lines = [_format_task_line(t) for t in overdue]
    answer = f"Vous avez {len(overdue)} tâche(s) en retard :\n\n" + "\n\n".join(lines)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}


def _clean_drive_query(question: str) -> str:
    q = question or ""

    replacements = [
        "cherche dans mes documents drive",
        "chercher dans mes documents drive",
        "recherche dans mes documents drive",
        "rechercher dans mes documents drive",
        "cherche dans les documents drive",
        "chercher dans les documents drive",
        "recherche dans les documents drive",
        "rechercher dans les documents drive",
        "cherche dans drive",
        "chercher dans drive",
        "recherche dans drive",
        "rechercher dans drive",
        "cherche sur drive",
        "chercher sur drive",
        "recherche sur drive",
        "rechercher sur drive",
        "google drive",
        "documents drive",
        "document drive",
        "mes documents drive",
        "dans drive",
        "sur drive",
        "drive",
    ]

    q_lower = q.lower()

    for r in replacements:
        q_lower = q_lower.replace(r, "")

    q_lower = q_lower.replace("’", "'")
    q_lower = q_lower.strip(" :?.!,;")

    return q_lower


def _escape_drive_query(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def _format_drive_line(file: dict) -> str:
    name = file.get("name", "Sans nom")
    mime = file.get("mimeType", "")
    modified = file.get("modifiedTime", "")
    link = file.get("webViewLink", "")

    line = f"- {name}"
    if mime:
        line += f"\n  Type : {mime}"
    if modified:
        line += f"\n  Modifié : {modified}"
    if link:
        line += f"\n  Lien : {link}"

    return line


def _handle_drive_search(state: dict) -> dict:
    drive = get_drive_service()
    question = state.get("question", "")
    query_text = _clean_drive_query(question)

    base_q = "trashed=false"

    if query_text:
        safe = _escape_drive_query(query_text)
        drive_q = f"{base_q} and (name contains '{safe}' or fullText contains '{safe}')"
    else:
        drive_q = base_q

    logger.info(f"Drive search query_text='{query_text}' | q='{drive_q}'")

    try:
        result = drive.files().list(
            q=drive_q,
            pageSize=20,
            fields="files(id,name,mimeType,modifiedTime,webViewLink)",
            orderBy="modifiedTime desc"
        ).execute()
    except Exception as e:
        logger.error(f"Erreur Drive search q={drive_q}: {e}")
        return {
            **state,
            "answer": f"Erreur lors de la recherche Google Drive : {str(e)}",
            "sources": [],
            "confidence": 0.0
        }

    files = result.get("files", [])

    if not files and query_text:
        logger.warning("Drive search fallback → aucun résultat, liste récente")
        result = drive.files().list(
            q=base_q,
            pageSize=20,
            fields="files(id,name,mimeType,modifiedTime,webViewLink)",
            orderBy="modifiedTime desc"
        ).execute()
        files = result.get("files", [])

    if not files:
        return {
            **state,
            "answer": "Aucun document trouvé dans Google Drive.",
            "sources": [],
            "confidence": 1.0
        }

    lines = [_format_drive_line(f) for f in files]

    if query_text:
        answer = f"Documents trouvés dans Google Drive pour « {query_text} » :\n\n" + "\n\n".join(lines)
    else:
        answer = "Voici les documents récents trouvés dans Google Drive :\n\n" + "\n\n".join(lines)

    return {
        **state,
        "answer": answer,
        "sources": [],
        "confidence": 1.0
    }

def _handle_today_critical(state: dict) -> dict:
    unread = _get_gmail_messages(query="is:unread", max_results=5)

    now = datetime.now(timezone.utc)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    end = now.replace(hour=23, minute=59, second=59, microsecond=0)

    events = _calendar_events_between(start, end)

    tasks = _get_tasks()
    pending_tasks = [
        t for t in tasks
        if t.get("status") != "completed"
        and not t.get("deleted", False)
        and not t.get("hidden", False)
    ]

    overdue_tasks = []
    for t in pending_tasks:
        due_dt = _parse_task_due(t.get("due", ""))
        if due_dt and due_dt < now:
            overdue_tasks.append(t)

    parts = []

    if unread:
        parts.append(
            "Emails non lus importants :\n"
            + "\n".join(f"- {e['subject']} — {e['sender']}" for e in unread)
        )
    else:
        parts.append("Emails non lus : aucun.")

    if events:
        parts.append(
            "Événements aujourd'hui :\n"
            + "\n".join(_format_event_line(e) for e in events[:5])
        )
    else:
        parts.append("Événements aujourd'hui : aucun.")

    if overdue_tasks:
        parts.append(
            "Tâches en retard :\n"
            + "\n".join(f"- {t.get('title', 'Sans titre')}" for t in overdue_tasks[:5])
        )

    if pending_tasks:
        parts.append(
            "Tâches en attente :\n"
            + "\n".join(f"- {t.get('title', 'Sans titre')}" for t in pending_tasks[:5])
        )
    else:
        parts.append("Tâches en attente : aucune.")

    answer = "Voici ce qui est critique aujourd'hui :\n\n" + "\n\n".join(parts)

    return {**state, "answer": answer, "sources": [], "confidence": 1.0}


HANDLERS = {
    "active_email_chat": _handle_active_email_chat,
    "emails_unread": _handle_emails_unread,
    "emails_recent": _handle_emails_recent,
    "calendar_today": _handle_calendar_today,
    "calendar_week": _handle_calendar_week,
    "tasks_pending": _handle_tasks_pending,
    "tasks_overdue": _handle_tasks_overdue,
    "today_critical": _handle_today_critical,
    "drive_search": _handle_drive_search,
    "calendar_all": _handle_calendar_all,
    
}


def structured_node(state: dict) -> dict:
    t0 = time.time()
    intent = state.get("structured_intent")

    logger.info(f"Structured node → intent={intent}")

    handler = HANDLERS.get(intent)

    if not handler:
        return {
            **state,
            "answer": "Je ne sais pas encore traiter cette demande structurée.",
            "sources": [],
            "confidence": 0.0
        }

    try:
        return handler(state)

    except Exception as e:
        logger.error(f"Erreur structured_node : {e}")
        logger.warning(f"TIME structured_node = {time.time() - t0:.2f}s")
        return {
            **state,
            "answer": f"Erreur lors de la récupération des données : {str(e)}",
            "sources": [],
            "confidence": 0.0
        }
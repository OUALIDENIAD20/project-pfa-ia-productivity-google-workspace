from flask import Flask, request, jsonify
from flask_cors import CORS

import os
import json
import base64
import logging
from pathlib import Path
from dotenv import load_dotenv
from datetime import timedelta, date

from googleapiclient.discovery import build
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request

from langchain_groq import ChatGroq
from pydantic import BaseModel, Field
from typing import List, Optional

from email.mime.text import MIMEText

# ─────────────────────────────────────────────
# LOAD ENV
# ─────────────────────────────────────────────
load_dotenv()

# ─────────────────────────────────────────────
# FLASK APP
# ─────────────────────────────────────────────
app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})

# ─────────────────────────────────────────────
# LOGGING
# ─────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s"
)

# ─────────────────────────────────────────────
# GOOGLE CONFIG
# ─────────────────────────────────────────────
SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/tasks",
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/drive.readonly",
]
BASE_DIR         = Path(__file__).parent
TOKEN_FILE       = BASE_DIR / "token.json"
CREDENTIALS_FILE = BASE_DIR / "credentials.json"
SERVER_URL       = os.getenv("SERVER_URL", "http://127.0.0.1:5000")

# ─────────────────────────────────────────────
# TEMP TASK STORAGE
# ─────────────────────────────────────────────
PENDING_TASKS = {}

# ─────────────────────────────────────────────
# PYDANTIC MODELS
# ─────────────────────────────────────────────
class TaskStructure(BaseModel):
    title: str            = Field(description="Titre de la tâche")
    notes: Optional[str]  = Field(None, description="Notes ou détails")

class TaskList(BaseModel):
    tasks: List[TaskStructure]

class EventStructure(BaseModel):
    title: str               = Field(description="Titre de l'événement")
    start: str               = Field(description="Date/heure de début au format ISO YYYY-MM-DDTHH:MM ou YYYY-MM-DD")
    end: Optional[str]       = Field(None, description="Date/heure de fin au format ISO")
    location: Optional[str]  = Field(None, description="Lieu de l'événement")
    description: Optional[str] = Field(None, description="Description ou notes")

class EventList(BaseModel):
    events: List[EventStructure]

# ─────────────────────────────────────────────
# GOOGLE AUTH
# ─────────────────────────────────────────────
def get_service(name, version):
    creds = None

    if os.path.exists(TOKEN_FILE):
        try:
            creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
        except Exception as e:
            logging.warning(f"token.json invalide, suppression et re-auth : {e}")
            os.remove(TOKEN_FILE)
            creds = None

    if creds and not creds.refresh_token:
        logging.warning("refresh_token manquant dans token.json → re-auth forcée")
        os.remove(TOKEN_FILE)
        creds = None

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(
                CREDENTIALS_FILE, SCOPES
            )
            creds = flow.run_local_server(
                port=8080,
                prompt="consent",
                access_type="offline",
            )

        with open(TOKEN_FILE, "w") as token:
            token.write(creds.to_json())
        logging.info("✅ token.json sauvegardé avec refresh_token")

    return build(name, version, credentials=creds, static_discovery=False)

# ─────────────────────────────────────────────
# HELPER : EXTRACTION DU CORPS D'EMAIL
# ─────────────────────────────────────────────
def _extract_body(payload):
    """Parcourt récursivement les parts MIME pour extraire text/plain."""
    mime      = payload.get("mimeType", "")
    body_data = payload.get("body", {}).get("data")

    if mime == "text/plain" and body_data:
        return base64.urlsafe_b64decode(body_data).decode("utf-8", errors="ignore")

    for part in payload.get("parts", []):
        result = _extract_body(part)
        if result:
            return result

    if mime == "text/html" and body_data:
        import re
        html = base64.urlsafe_b64decode(body_data).decode("utf-8", errors="ignore")
        return re.sub(r"<[^>]+>", " ", html).strip()

    return ""

# ─────────────────────────────────────────────
# HELPER : LLM
# ─────────────────────────────────────────────
def _get_llm():
    return ChatGroq(model="llama-3.3-70b-versatile", temperature=0)

# ─────────────────────────────────────────────
# HELPER : DATE DU JOUR EN FRANÇAIS
# ─────────────────────────────────────────────
def _today_label() -> str:
    """Retourne la date du jour en français : 'lundi 26 mai 2025'"""
    today = date.today()
    day_names = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
    month_names = [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre"
    ]
    return f"{day_names[today.weekday()]} {today.day} {month_names[today.month - 1]} {today.year}"

# ─────────────────────────────────────────────
# ROOT & HEALTH
# ─────────────────────────────────────────────
@app.route("/")
def home():
    return jsonify({"message": "IntelliSuite API running ✅"})

@app.route("/health")
def health():
    return jsonify({"status": "ok"})

# ═════════════════════════════════════════════
# ROUTE : POST /ask  ← NOUVEAU
# Point d'entrée RAG principal appelé par le frontend
# ═════════════════════════════════════════════
@app.route("/ask", methods=["POST"])
def ask_rag():
    """
    Appelle le graphe LangGraph RAG (phas2) et retourne la réponse.
    Body JSON : { "question": "...", "user_id": "...", "filters": {} }
    """
    data     = request.get_json(silent=True) or {}
    question = data.get("question", "").strip()

    if not question:
        return jsonify({"error": "Le champ 'question' est obligatoire."}), 400

    try:
        # Import ici pour éviter les erreurs au démarrage si phas2 n'est pas dispo
        from phas2.graph import ask as rag_ask
        result = rag_ask(question)
        return jsonify(result)
    except ImportError:
        logging.warning("phas2 non disponible — réponse de fallback")
        return jsonify({
            "answer":       "Le système RAG n'est pas encore initialisé. Veuillez indexer des documents d'abord.",
            "sources":      [],
            "confidence":   0.0,
            "type_detected": "text",
        })
    except Exception as e:
        logging.error(f"Erreur /ask : {e}", exc_info=True)
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /ingest  ← NOUVEAU
# Upload et indexation d'un fichier local
# ═════════════════════════════════════════════
@app.route("/ingest", methods=["POST"])
def ingest_file():
    """
    Reçoit un fichier multipart et l'indexe via phas1.peipline.
    Form fields : file (required), user_id, source
    """
    if "file" not in request.files:
        return jsonify({"error": "Aucun fichier fourni."}), 400

    uploaded = request.files["file"]
    if uploaded.filename == "":
        return jsonify({"error": "Nom de fichier vide."}), 400

    import tempfile
    suffix = Path(uploaded.filename).suffix
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        uploaded.save(tmp.name)
        tmp_path = tmp.name

    try:
        from phas1.peipline import process_file_with_understanding
        result = process_file_with_understanding(tmp_path)
        return jsonify({
            "status":  result.get("status", "success"),
            "file":    uploaded.filename,
            "chunks":  len(result.get("chunks", [])),
            "indexing": result.get("indexing", {}),
        })
    except ImportError:
        logging.warning("phas1 non disponible")
        return jsonify({"error": "Pipeline phas1 non disponible."}), 503
    except Exception as e:
        logging.error(f"Erreur /ingest : {e}", exc_info=True)
        return jsonify({"error": str(e)}), 500
    finally:
        try:
            os.remove(tmp_path)
        except Exception:
            pass

# ═════════════════════════════════════════════
# ROUTE : GET /gmail/emails
# ═════════════════════════════════════════════
@app.route("/gmail/emails", methods=["GET"])
def get_gmail_emails():
    try:
        gmail       = get_service("gmail", "v1")
        max_results = request.args.get("max_results", default=20, type=int)
        query       = request.args.get("query", default="", type=str)

        params = {"userId": "me", "maxResults": max_results}
        if query:
            params["q"] = query

        results  = gmail.users().messages().list(**params).execute()
        messages = results.get("messages", [])

        emails = []
        for msg in messages:
            msg_data = gmail.users().messages().get(
                userId="me",
                id=msg["id"],
                format="metadata",
                metadataHeaders=["Subject", "From", "Date"]
            ).execute()

            headers = {
                h["name"]: h["value"]
                for h in msg_data.get("payload", {}).get("headers", [])
            }

            emails.append({
                "id":      msg["id"],
                "subject": headers.get("Subject", "(Sans sujet)"),
                "sender":  headers.get("From",    "Inconnu"),
                "from":    headers.get("From",    "Inconnu"),
                "date":    headers.get("Date",    ""),
                "snippet": msg_data.get("snippet", ""),
            })

        return jsonify({"emails": emails})

    except Exception as e:
        logging.error(f"Erreur Gmail API: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : GET /gmail/emails/<message_id>
# ═════════════════════════════════════════════
@app.route("/gmail/emails/<message_id>", methods=["GET"])
def get_gmail_email_detail(message_id):
    try:
        gmail    = get_service("gmail", "v1")
        msg_data = gmail.users().messages().get(
            userId="me", id=message_id, format="full"
        ).execute()

        headers = {
            h["name"]: h["value"]
            for h in msg_data.get("payload", {}).get("headers", [])
        }

        body = _extract_body(msg_data.get("payload", {})).strip()
        body = body or msg_data.get("snippet", "")

        email = {
            "id":      message_id,
            "subject": headers.get("Subject", "(Sans sujet)"),
            "sender":  headers.get("From",    "Inconnu"),
            "from":    headers.get("From",    "Inconnu"),
            "to":      headers.get("To",      ""),
            "date":    headers.get("Date",    ""),
            "snippet": msg_data.get("snippet", ""),
            "body":    body,
        }

        return jsonify({"email": email})

    except Exception as e:
        logging.error(f"Erreur get_gmail_email_detail {message_id}: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/emails/<id>/summarize
# ═════════════════════════════════════════════
@app.route("/gmail/emails/<message_id>/summarize", methods=["POST"])
def summarize_email(message_id):
    try:
        gmail    = get_service("gmail", "v1")
        msg_data = gmail.users().messages().get(
            userId="me", id=message_id, format="full"
        ).execute()
        body = _extract_body(msg_data.get("payload", {})).strip()
        body = body or msg_data.get("snippet", "")

        if not body:
            return jsonify({"summary": "Email vide."}), 200

        llm    = _get_llm()
        result = llm.invoke(
            f"Résume cet email en 2-3 phrases claires en français.\n\nEmail:\n{body}"
        )
        return jsonify({"summary": result.content})

    except Exception as e:
        logging.error(f"Erreur summarize {message_id}: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/emails/<id>/suggest-reply
# ═════════════════════════════════════════════
@app.route("/gmail/emails/<message_id>/suggest-reply", methods=["POST"])
def suggest_reply(message_id):
    try:
        gmail    = get_service("gmail", "v1")
        msg_data = gmail.users().messages().get(
            userId="me", id=message_id, format="full"
        ).execute()
        body = _extract_body(msg_data.get("payload", {})).strip()
        body = body or msg_data.get("snippet", "")

        llm    = _get_llm()
        result = llm.invoke(
            f"Rédige une réponse professionnelle et concise à cet email, en français.\n\nEmail:\n{body}"
        )
        return jsonify({"suggested_reply": result.content})

    except Exception as e:
        logging.error(f"Erreur suggest_reply {message_id}: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/emails/<id>/extract-tasks
# ═════════════════════════════════════════════
@app.route("/gmail/emails/<message_id>/extract-tasks", methods=["POST"])
def extract_tasks(message_id):
    try:
        gmail    = get_service("gmail", "v1")
        msg_data = gmail.users().messages().get(
            userId="me", id=message_id, format="full"
        ).execute()
        body = _extract_body(msg_data.get("payload", {})).strip()
        body = body or msg_data.get("snippet", "")

        if not body or len(body.strip()) < 10:
            return jsonify({"tasks": []})

        structured_llm = _get_llm().with_structured_output(TaskList)
        result = structured_llm.invoke(
            "Analyse cet e-mail et extrait uniquement les tâches actionnables "
            "que le destinataire doit accomplir. "
            "Ne retourne que les vraies actions concrètes à faire. "
            "Réponds avec une liste de tâches ayant 'title' et 'notes' (optionnel).\n\n"
            f"Email:\n{body}"
        )
        tasks = [task.dict() for task in result.tasks]
        logging.info(f"Tâches extraites pour {message_id} : {len(tasks)}")
        return jsonify({"tasks": tasks})

    except Exception as e:
        logging.error(f"Erreur extract_tasks {message_id}: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/tasks/confirm
# ═════════════════════════════════════════════
@app.route("/gmail/tasks/confirm", methods=["POST"])
def confirm_tasks():
    try:
        data  = request.get_json(silent=True) or {}
        tasks = data.get("tasks", [])
        logging.info(f"confirm_tasks reçu : {len(tasks)} tâche(s)")

        if not tasks:
            return jsonify({"added": 0, "message": "Aucune tâche à ajouter."})

        tasks_service = get_service("tasks", "v1")

        try:
            tasklists   = tasks_service.tasklists().list().execute()
            items       = tasklists.get("items", [])
            tasklist_id = items[0]["id"] if items else "@default"
        except Exception as tl_err:
            logging.warning(f"Fallback @default : {tl_err}")
            tasklist_id = "@default"

        added = 0
        for task in tasks:
            title = (task.get("title") or "").strip()
            notes = (task.get("notes") or "").strip()
            if not title:
                continue
            body = {"title": title}
            if notes:
                body["notes"] = notes
            result = tasks_service.tasks().insert(
                tasklist=tasklist_id,
                body=body
            ).execute()
            added += 1
            logging.info(f"Tâche ajoutée : '{title}' → id={result.get('id')}")

        return jsonify({
            "added":   added,
            "message": f"{added} tâche(s) ajoutée(s) à Google Tasks."
        })

    except Exception as e:
        logging.error(f"Erreur confirm_tasks: {e}", exc_info=True)
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/emails/<id>/extract-events
# Résolution des dates relatives (jeudi prochain, demain…)
# ═════════════════════════════════════════════
@app.route("/gmail/emails/<message_id>/extract-events", methods=["POST"])
def extract_events(message_id):
    try:
        gmail    = get_service("gmail", "v1")
        msg_data = gmail.users().messages().get(
            userId="me", id=message_id, format="full"
        ).execute()
        body = _extract_body(msg_data.get("payload", {})).strip()
        body = body or msg_data.get("snippet", "")

        if not body or len(body.strip()) < 10:
            return jsonify({"events": []})

        # ── Injection de la date du jour pour résoudre les dates relatives ──
        today_str   = date.today().isoformat()          # "2025-05-26"
        today_human = _today_label()                    # "lundi 26 mai 2025"

        structured_llm = _get_llm().with_structured_output(EventList)
        result = structured_llm.invoke(
            f"Aujourd'hui nous sommes le {today_human} ({today_str}).\n"
            "Analyse cet e-mail et extrait tous les événements, réunions, rendez-vous "
            "ou dates importantes mentionnés.\n"
            "IMPORTANT — Résous systématiquement les dates relatives en date absolue :\n"
            f"  - 'demain' → {(date.today() + timedelta(days=1)).isoformat()}\n"
            "  - 'jeudi prochain' → calcule le prochain jeudi à partir d'aujourd'hui\n"
            "  - 'la semaine prochaine' → calcule le lundi de la semaine suivante\n"
            "  - 'dans 3 jours' → calcule la date exacte\n"
            "Pour chaque événement, fournis : title, start (format ISO 'YYYY-MM-DDTHH:MM' "
            "ou 'YYYY-MM-DD' si pas d'heure), end (optionnel), location (optionnel), "
            "description (optionnel).\n"
            "Ne retourne que les événements avec une date concrète et résolue.\n\n"
            f"Email:\n{body}"
        )
        events = [event.dict() for event in result.events]
        logging.info(f"Événements extraits pour {message_id} : {len(events)}")
        return jsonify({"events": events})

    except Exception as e:
        logging.error(f"Erreur extract_events {message_id}: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/events/confirm
# ═════════════════════════════════════════════
@app.route("/gmail/events/confirm", methods=["POST"])
def confirm_events():
    try:
        data   = request.get_json(silent=True) or {}
        events = data.get("events", [])

        if not events:
            return jsonify({"added": 0, "message": "Aucun événement à ajouter."})

        calendar_service = get_service("calendar", "v3")
        added = 0

        for event in events:
            title = (event.get("title") or "").strip()
            start = (event.get("start") or "").strip()
            end   = (event.get("end")   or "").strip()

            if not title or not start:
                logging.warning(f"Événement ignoré (titre ou date manquant) : {event}")
                continue

            try:
                from dateutil import parser as dateparser
                start_dt = dateparser.parse(start, dayfirst=True)
                end_dt   = dateparser.parse(end, dayfirst=True) if end else start_dt + timedelta(hours=1)

                event_body = {
                    "summary":     title,
                    "description": event.get("description") or "",
                    "location":    event.get("location")    or "",
                    "start": {
                        "dateTime": start_dt.isoformat(),
                        "timeZone": "Africa/Casablanca",
                    },
                    "end": {
                        "dateTime": end_dt.isoformat(),
                        "timeZone": "Africa/Casablanca",
                    },
                }
            except Exception as parse_err:
                logging.warning(f"Parsing date échoué pour '{start}' : {parse_err} — ajout en allDay")
                date_str = start[:10] if len(start) >= 10 else start
                event_body = {
                    "summary":     title,
                    "description": event.get("description") or "",
                    "location":    event.get("location")    or "",
                    "start": {"date": date_str},
                    "end":   {"date": date_str},
                }

            calendar_service.events().insert(
                calendarId="primary",
                body=event_body
            ).execute()
            added += 1
            logging.info(f"Événement ajouté au calendrier : {title}")

        return jsonify({
            "added":   added,
            "message": f"{added} événement(s) ajouté(s) au Calendrier Google."
        })

    except Exception as e:
        logging.error(f"Erreur confirm_events: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTE : POST /gmail/emails/<id>/add-to-memory
# ═════════════════════════════════════════════
@app.route("/gmail/emails/<message_id>/add-to-memory", methods=["POST"])
def add_email_to_memory(message_id):
    try:
        gmail    = get_service("gmail", "v1")
        msg_data = gmail.users().messages().get(
            userId="me", id=message_id, format="full"
        ).execute()

        headers = {
            h["name"]: h["value"]
            for h in msg_data.get("payload", {}).get("headers", [])
        }
        body    = _extract_body(msg_data.get("payload", {})).strip()
        subject = headers.get("Subject", "(Sans sujet)")
        sender  = headers.get("From",    "Inconnu")
        date_h  = headers.get("Date",    "")

        try:
            from phas1.peipline import ProcessingPipeline
            from phas1.chunker  import create_chunks
            from phas1.indexer  import index_chunks

            markdown = (
                f"# EMAIL : {subject}\n"
                f"**De :** {sender}\n"
                f"**Date :** {date_h}\n"
                f"**ID :** {message_id}\n\n---\n\n{body}"
            )
            metadata = {
                "source":       f"email_{message_id}",
                "type":         "email",
                "content_type": "text",
                "subject":      str(subject),
                "sender":       str(sender),
                "message_id":   str(message_id),
                "date":         str(date_h),
                "filename":     f"email_{message_id}.txt",
            }
            chunks = create_chunks(markdown, metadata)
            chunks_to_send = [
                {"text": c.page_content, "metadata": c.metadata}
                for c in chunks
            ]
            indexed = index_chunks(chunks_to_send)
        except ImportError:
            logging.warning("phas1 non disponible, indexation ignorée")
            indexed = 0

        return jsonify({"indexed": indexed, "message_id": message_id})

    except Exception as e:
        logging.error(f"Erreur add_to_memory {message_id}: {e}")
        return jsonify({"error": str(e)}), 500

# ═════════════════════════════════════════════
# ROUTES GOOGLE CALENDAR  ← NOUVELLES
# ═════════════════════════════════════════════

@app.route("/calendar/status", methods=["GET"])
def calendar_status():
    """Vérifie si Google Calendar est accessible."""
    try:
        get_service("calendar", "v3")
        return jsonify({"connected": True})
    except Exception as e:
        logging.warning(f"Calendar non connecté : {e}")
        return jsonify({"connected": False})

@app.route("/calendar/events", methods=["GET"])
def get_calendar_events():
    """
    Retourne les événements Google Calendar.
    Query params : time_min, time_max (ISO 8601), max_results (int)
    """
    try:
        calendar    = get_service("calendar", "v3")
        time_min    = request.args.get("time_min")
        time_max    = request.args.get("time_max")
        max_results = request.args.get("max_results", default=50, type=int)

        params = {
            "calendarId":   "primary",
            "maxResults":   max_results,
            "singleEvents": True,
            "orderBy":      "startTime",
        }
        if time_min:
            params["timeMin"] = time_min
        if time_max:
            params["timeMax"] = time_max

        result = calendar.events().list(**params).execute()
        return jsonify({"events": result.get("items", [])})

    except Exception as e:
        logging.error(f"Erreur get_calendar_events : {e}")
        return jsonify({"error": str(e)}), 500

@app.route("/calendar/events", methods=["POST"])
def create_calendar_event():
    """
    Crée un événement Google Calendar.
    Body JSON : objet événement Google Calendar standard.
    """
    try:
        calendar = get_service("calendar", "v3")
        data     = request.get_json(silent=True) or {}

        if not data.get("summary"):
            return jsonify({"error": "Le champ 'summary' (titre) est obligatoire."}), 400
        if not data.get("start"):
            return jsonify({"error": "Le champ 'start' est obligatoire."}), 400

        # Fuseau horaire par défaut si absent
        for key in ("start", "end"):
            if key in data and "dateTime" in data[key] and "timeZone" not in data[key]:
                data[key]["timeZone"] = "Africa/Casablanca"

        created = calendar.events().insert(
            calendarId="primary",
            body=data
        ).execute()

        logging.info(f"Événement créé : {created.get('summary')} → {created.get('id')}")
        return jsonify(created), 201

    except Exception as e:
        logging.error(f"Erreur create_calendar_event : {e}")
        return jsonify({"error": str(e)}), 500

@app.route("/calendar/events/<event_id>", methods=["PUT"])
def update_calendar_event(event_id):
    """
    Met à jour un événement Google Calendar existant.
    Body JSON : objet événement Google Calendar standard.
    """
    try:
        calendar = get_service("calendar", "v3")
        data     = request.get_json(silent=True) or {}

        # Fuseau horaire par défaut si absent
        for key in ("start", "end"):
            if key in data and "dateTime" in data[key] and "timeZone" not in data[key]:
                data[key]["timeZone"] = "Africa/Casablanca"

        updated = calendar.events().update(
            calendarId="primary",
            eventId=event_id,
            body=data
        ).execute()

        logging.info(f"Événement modifié : {event_id}")
        return jsonify(updated)

    except Exception as e:
        logging.error(f"Erreur update_calendar_event {event_id} : {e}")
        return jsonify({"error": str(e)}), 500

@app.route("/calendar/events/<event_id>", methods=["DELETE"])
def delete_calendar_event(event_id):
    """Supprime un événement Google Calendar."""
    try:
        calendar = get_service("calendar", "v3")
        calendar.events().delete(
            calendarId="primary",
            eventId=event_id
        ).execute()
        logging.info(f"Événement supprimé : {event_id}")
        return jsonify({"deleted": True, "event_id": event_id})

    except Exception as e:
        logging.error(f"Erreur delete_calendar_event {event_id} : {e}")
        return jsonify({"error": str(e)}), 500


# ═════════════════════════════════════════════
# ROUTES GOOGLE TASKS CRUD  ← NOUVELLES
# ═════════════════════════════════════════════

@app.route("/gtasks/lists", methods=["GET"])
def get_task_lists():
    """Retourne toutes les listes Google Tasks."""
    try:
        svc = get_service("tasks", "v1")
        result = svc.tasklists().list(maxResults=20).execute()
        return jsonify({"lists": result.get("items", [])})
    except Exception as e:
        logging.error(f"Erreur get_task_lists: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/gtasks/lists/<list_id>/tasks", methods=["GET"])
def get_tasks(list_id):
    """
    Retourne les tâches d'une liste.
    Query params : show_completed (bool, default false), max_results (int, default 100)
    """
    try:
        svc            = get_service("tasks", "v1")
        show_completed = request.args.get("show_completed", "false").lower() == "true"
        max_results    = request.args.get("max_results", default=100, type=int)

        result = svc.tasks().list(
            tasklist=list_id,
            showCompleted=show_completed,
            showHidden=show_completed,
            maxResults=max_results,
        ).execute()
        return jsonify({"tasks": result.get("items", [])})
    except Exception as e:
        logging.error(f"Erreur get_tasks: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/gtasks/lists/<list_id>/tasks", methods=["POST"])
def create_task(list_id):
    """
    Crée une tâche dans une liste.
    Body JSON : { "title": "...", "notes": "...", "due": "2025-05-30T00:00:00.000Z" }
    """
    try:
        svc  = get_service("tasks", "v1")
        data = request.get_json(silent=True) or {}
        if not data.get("title"):
            return jsonify({"error": "Le champ 'title' est obligatoire."}), 400

        body = {"title": data["title"].strip()}
        if data.get("notes"):
            body["notes"] = data["notes"]
        if data.get("due"):
            body["due"] = data["due"]

        created = svc.tasks().insert(tasklist=list_id, body=body).execute()
        logging.info(f"Tâche créée : {created.get('title')} → {created.get('id')}")
        return jsonify(created), 201
    except Exception as e:
        logging.error(f"Erreur create_task: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/gtasks/lists/<list_id>/tasks/<task_id>", methods=["PATCH"])
def update_task(list_id, task_id):
    """
    Met à jour une tâche (titre, notes, statut completed/needsAction).
    Body JSON : { "title": "...", "notes": "...", "status": "completed"|"needsAction" }
    """
    try:
        svc  = get_service("tasks", "v1")
        data = request.get_json(silent=True) or {}

        body = {}
        if "title"  in data: body["title"]  = data["title"]
        if "notes"  in data: body["notes"]  = data["notes"]
        if "status" in data: body["status"] = data["status"]
        if "due"    in data: body["due"]    = data["due"]

        if not body:
            return jsonify({"error": "Aucun champ à mettre à jour."}), 400

        updated = svc.tasks().patch(tasklist=list_id, task=task_id, body=body).execute()
        logging.info(f"Tâche mise à jour : {task_id} status={body.get('status', '—')}")
        return jsonify(updated)
    except Exception as e:
        logging.error(f"Erreur update_task: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/gtasks/lists/<list_id>/tasks/<task_id>", methods=["DELETE"])
def delete_task(list_id, task_id):
    """Supprime définitivement une tâche."""
    try:
        svc = get_service("tasks", "v1")
        svc.tasks().delete(tasklist=list_id, task=task_id).execute()
        logging.info(f"Tâche supprimée : {task_id}")
        return jsonify({"deleted": True, "task_id": task_id})
    except Exception as e:
        logging.error(f"Erreur delete_task: {e}")
        return jsonify({"error": str(e)}), 500

# ─────────────────────────────────────────────
# TASK VALIDATION (webhook email)
# ─────────────────────────────────────────────
@app.route("/tasks/action", methods=["GET"])
def task_action():
    action  = request.args.get("action")
    task_id = request.args.get("id")

    if task_id not in PENDING_TASKS:
        return "Tâche introuvable", 404

    task = PENDING_TASKS[task_id]

    if action == "approve":
        try:
            tasks_service = get_service("tasks", "v1")
            tasks_service.tasks().insert(
                tasklist="@default",
                body={"title": task["title"], "notes": task["notes"]}
            ).execute()
            del PENDING_TASKS[task_id]
            return "<h2>✅ Tâche ajoutée à Google Tasks</h2>"
        except Exception as e:
            return str(e), 500

    elif action == "reject":
        del PENDING_TASKS[task_id]
        return "<h2>❌ Tâche ignorée</h2>"

    return "Action invalide", 400

# ─────────────────────────────────────────────
# WEBHOOKS
# ─────────────────────────────────────────────
@app.route("/gmail-webhook", methods=["POST"])
def gmail_webhook():
    envelope = request.get_json(silent=True)
    if not envelope:
        return "OK", 200
    data = envelope.get("message", {}).get("data")
    if not data:
        return "OK", 200
    decoded = json.loads(base64.b64decode(data).decode("utf-8"))
    logging.info(decoded)
    return "OK", 200

@app.route("/webhook-drive", methods=["POST"])
def drive_webhook():
    logging.info("Drive webhook reçu")
    return "OK", 200

# ═════════════════════════════════════════════
# ROUTES GOOGLE DRIVE
# ═════════════════════════════════════════════

@app.route("/drive/files", methods=["GET"])
def get_drive_files():
    """
    Retourne les fichiers Google Drive selon la section demandée.
    Query params :
      - section     : "my" | "shared" | "starred" | "recent"  (défaut: "my")
      - query       : texte libre pour filtrer par nom
      - max_results : int (défaut: 50)
    """
    try:
        drive       = get_service("drive", "v3")
        section     = request.args.get("section", "my")
        query_str   = request.args.get("query", "").strip()
        max_results = request.args.get("max_results", default=50, type=int)

        # ── Construction de la requête Drive ──────────────────────────────
        q_parts = ["trashed = false"]

        if section == "starred":
            q_parts.append("starred = true")
        elif section == "shared":
            q_parts.append("sharedWithMe = true")
        # "recent" et "my" → pas de filtre supplémentaire

        if query_str:
            safe = query_str.replace("'", "\\'")
            q_parts.append(f"name contains '{safe}'")

        q = " and ".join(q_parts)
        order = "viewedByMeTime desc" if section == "recent" else "modifiedTime desc"

        results = drive.files().list(
            q=q,
            pageSize=max_results,
            orderBy=order,
            fields=(
                "files(id, name, mimeType, size, modifiedTime, "
                "owners, shared, starred, webViewLink, iconLink, thumbnailLink)"
            ),
        ).execute()

        files = results.get("files", [])
        return jsonify({"files": files, "count": len(files)})

    except Exception as e:
        logging.error(f"Erreur get_drive_files : {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/drive/files/<file_id>/ingest", methods=["POST"])
def ingest_drive_file(file_id):
    """
    Télécharge un fichier Drive via driveextrator.py (même dossier)
    et l'indexe dans ChromaDB via phas1.
    Retourne : { "indexed": <chunks>, "chunks": <chunks>, "file_id": "..." }
    """
    try:
        drive = get_service("drive", "v3")

        # driveextrator.py est dans le même dossier que extraction_rag.py
        from driveextrator import extract_drive_file
        result = extract_drive_file(drive, file_id)

        if not result:
            return jsonify({"error": "Fichier vide ou impossible à extraire."}), 400

        markdown = result.get("markdown", "")
        metadata = result.get("metadata", {})

        indexed = 0
        try:
            from phas1.chunker import create_chunks
            from phas1.indexer import index_chunks
            chunks = create_chunks(markdown, metadata)
            chunks_to_send = [
                {"text": c.page_content, "metadata": c.metadata}
                for c in chunks
            ]
            index_chunks(chunks_to_send)
            indexed = len(chunks_to_send)
            logging.info(f"Drive {file_id} indexé : {indexed} chunks")
        except ImportError:
            logging.warning("phas1 non disponible, indexation ignorée")

        return jsonify({"indexed": indexed, "chunks": indexed, "file_id": file_id})

    except Exception as e:
        logging.error(f"Erreur ingest_drive_file {file_id} : {e}")
        return jsonify({"error": str(e)}), 500

# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    logging.info("🚀 IntelliSuite API démarrée sur http://0.0.0.0:5000")
    app.run(host="0.0.0.0", port=5000, debug=True)

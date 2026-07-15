import os
from dotenv import load_dotenv
from api.routes_gmail import router as gmail_router
from fastapi import Body
from api.routes_drive import router as drive_router

# Charger les variables d'environnement AVANT les imports qui en dépendent
load_dotenv()

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from loguru import logger
import tempfile, shutil
from phas1.peipline import process_file
from phas2.graph import ask

app = FastAPI(title="RAG API", version="1.0")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(gmail_router)
app.include_router(drive_router)

# ── Schémas ────────────────────────────────────────────────

class AskRequest(BaseModel):
    question: str
    user_id: str = "default_user"
    filters: dict = {}
    history: list = []
    context: dict = {}

class AskResponse(BaseModel):
    answer:        str
    sources:       list
    confidence:    float
    type_detected: str


# ── Endpoints ──────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/ask", response_model=AskResponse)
def ask_question(req: AskRequest):
    if not req.question.strip():
        raise HTTPException(400, "La question ne peut pas être vide")

    try:
        result = ask(
            req.question,
            filters=req.filters,
            history=req.history,
            context=req.context,
        )
        return result
    except Exception as e:
        logger.error(f"Erreur /ask : {e}")
        raise HTTPException(500, str(e))


@app.post("/ingest")
async def ingest_file(
    file: UploadFile = File(...),
    source:   str = "unknown",
    filename: str = None,
    user_id:  str = "default_user",
    date:     str = None,
    sender:   str = None,
    subject:  str = None,
    drive_id: str = None,
):
    """
    Endpoint utilisé pour l'ingestion de fichiers.
    Reçoit un fichier, le traite et l'indexe dans ChromaDB.
    """
    # Sauvegarde temporaire
    suffix = os.path.splitext(file.filename)[-1]
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name

    metadata = {
        "source":   source,
        "filename": filename or file.filename,
        "user_id":  user_id,
        "date":     date     or "",
        "sender":   sender   or "",
        "subject":  subject  or "",
        "drive_id": drive_id or "",
    }

    try:
        result = process_file(tmp_path, metadata)
        indexed = result.get("chunks_indexed", 0) if result else 0
        return {"status": "success", "indexed": indexed}
    except Exception as e:
        logger.error(f"Erreur /ingest : {e}")
        raise HTTPException(500, str(e))
    finally:
        os.unlink(tmp_path)   # Supprime le fichier temporaire


# ── Lancement ──────────────────────────────────────────────
# uvicorn api.main:app --reload --port 8000
from services.google_auth_service import get_calendar_service, get_tasks_service


@app.get("/calendar/status")
def calendar_status():
    try:
        service = get_calendar_service()
        service.calendarList().list(maxResults=1).execute()
        return {"connected": True}
    except Exception as e:
        return {"connected": False, "error": str(e)}


@app.get("/calendar/events")
def calendar_events(time_min: str = None, time_max: str = None, max_results: int = 10):
    try:
        service = get_calendar_service()

        params = {
            "calendarId": "primary",
            "maxResults": max_results,
            "singleEvents": True,
            "orderBy": "startTime",
        }

        if time_min:
            params["timeMin"] = time_min
        if time_max:
            params["timeMax"] = time_max

        result = service.events().list(**params).execute()

        return {
            "status": "success",
            "events": result.get("items", []),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/gtasks/lists")
def get_task_lists():
    try:
        service = get_tasks_service()
        result = service.tasklists().list().execute()

        return {
            "status": "success",
            "lists": result.get("items", []),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/tasks")
def get_tasks():
    try:
        service = get_tasks_service()
        result = service.tasks().list(tasklist="@default").execute()

        return {
            "status": "success",
            "tasks": result.get("items", []),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
@app.get("/gtasks/lists/{tasklist_id}/tasks")
def get_tasks_from_list(
    tasklist_id: str,
    show_completed: bool = False,
    max_results: int = 100
):
    try:
        service = get_tasks_service()

        result = service.tasks().list(
            tasklist=tasklist_id,
            showCompleted=show_completed,
            maxResults=max_results,
        ).execute()

        return {
            "status": "success",
            "tasks": result.get("items", []),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/gtasks/lists/{tasklist_id}/tasks")
def create_task_in_list(tasklist_id: str, body: dict = Body(...)):
    try:
        service = get_tasks_service()

        google_task = {
            "title": body.get("title") or "Nouvelle tâche",
            "notes": body.get("notes", ""),
        }

        due = body.get("due")
        if due:
            google_task["due"] = due

        created = service.tasks().insert(
            tasklist=tasklist_id,
            body=google_task,
        ).execute()

        return {
            "status": "success",
            "task": created,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
from fastapi import Body

@app.patch("/gtasks/lists/{tasklist_id}/tasks/{task_id}")
def update_task_in_list(tasklist_id: str, task_id: str, body: dict = Body(...)):
    try:
        service = get_tasks_service()

        google_task = {}

        if "title" in body:
            google_task["title"] = body["title"]

        if "notes" in body:
            google_task["notes"] = body["notes"]

        if "due" in body and body["due"]:
            google_task["due"] = body["due"]

        if "status" in body:
            google_task["status"] = body["status"]

        updated = service.tasks().patch(
            tasklist=tasklist_id,
            task=task_id,
            body=google_task,
        ).execute()

        return {
            "status": "success",
            "task": updated,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/gtasks/lists/{tasklist_id}/tasks/{task_id}")
def delete_task_from_list(tasklist_id: str, task_id: str):
    try:
        service = get_tasks_service()

        service.tasks().delete(
            tasklist=tasklist_id,
            task=task_id,
        ).execute()

        return {
            "status": "success",
            "deleted": True,
            "task_id": task_id,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
@app.get("/api/emails/unread")
def api_emails_unread():
    from services.google_auth_service import get_gmail_service

    try:
        service = get_gmail_service()
        result = service.users().messages().list(
            userId="me",
            q="is:unread",
            maxResults=10
        ).execute()

        return {
            "status": "success",
            "emails": result.get("messages", [])
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/calendar/today")
def api_calendar_today():
    from services.google_auth_service import get_calendar_service
    from datetime import datetime, timezone, timedelta

    try:
        service = get_calendar_service()

        now = datetime.now(timezone.utc)
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)

        result = service.events().list(
            calendarId="primary",
            timeMin=start.isoformat(),
            timeMax=end.isoformat(),
            singleEvents=True,
            orderBy="startTime"
        ).execute()

        return {
            "status": "success",
            "events": result.get("items", [])
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
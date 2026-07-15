from fastapi import APIRouter, HTTPException
import tempfile
import os
from pathlib import Path

from services.google_auth_service import get_drive_service
from phas1.peipline import process_file

router = APIRouter(prefix="/drive", tags=["Google Drive"])


@router.get("/status")
def drive_status():
    try:
        service = get_drive_service()
        service.files().list(pageSize=1, fields="files(id,name)").execute()
        return {"connected": True}
    except Exception as e:
        return {"connected": False, "error": str(e)}


@router.get("/files")
def list_drive_files(section: str = "my", max_results: int = 60):
    try:
        service = get_drive_service()

        query = "trashed=false"

        if section == "my":
            query = "'me' in owners and trashed=false"
        elif section == "shared":
            query = "sharedWithMe=true and trashed=false"
        elif section == "recent":
            query = "trashed=false"

        result = service.files().list(
            q=query,
            pageSize=max_results,
            orderBy="modifiedTime desc" if section == "recent" else "name",
            fields="files(id,name,mimeType,webViewLink,modifiedTime,size,owners,shared)"
        ).execute()

        files = result.get("files", [])

        return {
            "status": "success",
            "count": len(files),
            "files": files,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/files/{file_id}")
def get_drive_file(file_id: str):
    try:
        service = get_drive_service()

        file = service.files().get(
            fileId=file_id,
            fields="id,name,mimeType,webViewLink,modifiedTime,size,owners,shared"
        ).execute()

        return {
            "status": "success",
            "file": file,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/files/{file_id}/ingest")
def ingest_drive_file(file_id: str):
    try:
        service = get_drive_service()

        file_meta = service.files().get(
            fileId=file_id,
            fields="id,name,mimeType,webViewLink,modifiedTime,size,owners,shared"
        ).execute()

        filename = file_meta.get("name", f"{file_id}")
        mime_type = file_meta.get("mimeType", "")

        suffix = Path(filename).suffix.lower()

        if mime_type == "application/vnd.google-apps.document":
            request = service.files().export_media(
                fileId=file_id,
                mimeType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            )
            suffix = ".docx"
            filename = filename + ".docx"

        elif mime_type == "application/vnd.google-apps.spreadsheet":
            request = service.files().export_media(
                fileId=file_id,
                mimeType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
            suffix = ".xlsx"
            filename = filename + ".xlsx"

        elif mime_type == "application/vnd.google-apps.presentation":
            request = service.files().export_media(
                fileId=file_id,
                mimeType="application/vnd.openxmlformats-officedocument.presentationml.presentation"
            )
            suffix = ".pptx"
            filename = filename + ".pptx"

        else:
            request = service.files().get_media(fileId=file_id)
            if not suffix:
                suffix = ".bin"

        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp_path = tmp.name
            tmp.write(request.execute())

        metadata = {
            "source": "drive",
            "filename": filename,
            "drive_id": file_id,
            "mimeType": mime_type,
            "webViewLink": file_meta.get("webViewLink", ""),
            "modifiedTime": file_meta.get("modifiedTime", ""),
        }

        result = process_file(tmp_path, metadata)
        indexed = result.get("chunks_indexed", 0) if result else 0

        return {
            "status": "success",
            "message": "Fichier Drive indexé avec succès.",
            "indexed": indexed,
            "file": filename,
            "drive_id": file_id,
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        try:
            if "tmp_path" in locals() and os.path.exists(tmp_path):
                os.unlink(tmp_path)
        except Exception:
            pass
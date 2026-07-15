import os
import json
import re
from datetime import datetime
from dotenv import load_dotenv
from langchain_groq import ChatGroq

load_dotenv()


def _get_llm():
    return ChatGroq(
        groq_api_key=os.getenv("GROQ_API_KEY"),
        model_name=os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile"),
        temperature=0.2,
    )


def _extract_json(text: str):
    try:
        return json.loads(text)
    except Exception:
        match = re.search(r"\{.*\}|\[.*\]", text, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise ValueError("Réponse IA non JSON valide")


def summarize_email(markdown: str):
    llm = _get_llm()

    prompt = f"""
Tu es un assistant de productivité.
Résume l'email suivant en français de manière claire.

Format demandé :
- Sujet principal
- Points importants
- Action recommandée

EMAIL :
{markdown}
"""
    response = llm.invoke(prompt)
    return {"summary": response.content}


def detect_email_importance(markdown: str):
    llm = _get_llm()

    prompt = f"""
Analyse cet email et donne son importance.

Réponds en JSON strict :
{{
  "importance": "low|medium|high",
  "reason": "raison courte",
  "action_required": true ou false
}}

EMAIL :
{markdown}
"""
    response = llm.invoke(prompt)
    return {"result": response.content}


def suggest_email_reply(markdown: str):
    llm = _get_llm()

    prompt = f"""
Tu es un assistant professionnel.
Propose une réponse courte, polie et professionnelle à cet email.

EMAIL :
{markdown}
"""
    response = llm.invoke(prompt)
    return {"suggested_reply": response.content}


def extract_tasks_from_email(markdown: str):
    llm = _get_llm()

    prompt = f"""
Analyse cet email et extrait uniquement les tâches à faire.

Réponds uniquement en JSON strict sous cette forme :
{{
  "tasks": [
    {{
      "title": "titre court de la tâche",
      "notes": "description courte",
      "due": "YYYY-MM-DD ou null"
    }}
  ]
}}

Si aucune tâche n'existe, retourne :
{{
  "tasks": []
}}

EMAIL :
{markdown}
"""
    response = llm.invoke(prompt)
    return _extract_json(response.content)


def extract_events_from_email(markdown: str):
    llm = _get_llm()
    current_year = datetime.now().year

    prompt = f"""
Analyse cet email et extrait uniquement les événements, réunions ou rendez-vous.

Règles importantes :
- Si l'email mentionne une date comme "17 juin", utilise l'année {current_year}.
- Si l'email mentionne "Jour J" sans date précise, utilise null.
- Si une date existe mais pas d'heure, mets start à 09:00:00 et end à 10:00:00.
- Si une heure de début existe mais pas d'heure de fin, ajoute 1 heure.
- Le format doit être ISO : YYYY-MM-DDTHH:MM:SS.
- Réponds uniquement en JSON strict.

Format obligatoire :
{{
  "events": [
    {{
      "summary": "titre de l'événement",
      "description": "description courte",
      "start": "YYYY-MM-DDTHH:MM:SS ou null",
      "end": "YYYY-MM-DDTHH:MM:SS ou null"
    }}
  ]
}}

Si aucun événement clair n'existe, retourne :
{{
  "events": []
}}

EMAIL :
{markdown}
"""
    response = llm.invoke(prompt)
    return _extract_json(response.content)
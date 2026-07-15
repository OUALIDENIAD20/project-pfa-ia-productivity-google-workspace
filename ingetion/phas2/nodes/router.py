import os
import re
import json
import unicodedata
from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from loguru import logger
from dotenv import load_dotenv
import time

load_dotenv()

llm_router = ChatGroq(
    model="llama-3.1-8b-instant",
    temperature=0,
    api_key=os.getenv("GROQ_API_KEY"),
    model_kwargs={"response_format": {"type": "json_object"}}
)

SMALL_TALK = {
    "bonjour", "salut", "hello", "hi", "merci", "thanks",
    "ça va", "ca va", "cava", "ça va ?", "ca va ?",
    "salam", "bonsoir", "?", "??", "???", "..."
}


GENERAL_QUESTIONS = [
    # FR
    "bonjour", "salut", "merci", "ça va", "ca va",
    "quelle heure", "quel jour", "date d'aujourd'hui", "date aujourd'hui",
    "aujourd'hui", "qui es-tu", "que peux-tu faire",
    "explique", "définition", "definition",
    "c'est quoi", "qu'est-ce que", "comment fonctionne",
    "donne un exemple", "je peux poser une question",
"je peux poser une question",
"poser une question",
"vous pouvez m'aider",
"vous pouvez m aider",
"pouvez-vous m'aider",
"pouvez vous m aider",
"tu peux m'aider",
"tu peux m aider",
"peux-tu m'aider",
"peux tu m aider",
"aide moi",
"aidez-moi",

"give me information",
"give me info",
"tell me about",
"information about",
"what do you know about",
    # EN
    "help me",
"can you help me",
"can you help",
"peux-tu m'aider",
"tu peux m'aider",
"aide moi",

"demain",
"jour de demain",
"quel est le jour",
"quel jour sommes-nous",
"nous sommes quel jour",
"date de demain",

"tomorrow",
"what day is tomorrow",
"what is tomorrow",
"what day are we",
"what day is it",
    "hello", "hi", "hey", "thanks", "thank you",
    "what time", "what day", "today's date", "date today",
    "what date is it", "what day is it", "what is today",
    "who are you", "what can you do",
    "explain", "definition", "define",
    "what is", "what does", "how does", "how do",
    "give an example", "can i ask a question",
]
RAG_KEYWORDS = [
    "drive", "google drive", "document", "documents", "fichier", "file",
    "email", "emails", "mail", "gmail",
    "cv", "pièce jointe", "piece jointe", "attachment",
    "oualid", "soukayna", "souhaila",
    "entreprise x", "entreprise y", "company x", "company y",
    "project phoenix", "projet phoenix",
]
STRUCTURED_PATTERNS = {
    
    "today_critical": [
        "j'ai seulement 5 minutes", "j ai seulement 5 minutes",
        "j'ai 5 minutes", "j ai 5 minutes",
        "donne-moi tout ce qui est critique aujourd'hui",
        "donne moi tout ce qui est critique aujourd'hui",
        "ce qui est critique aujourd'hui", "critique aujourd'hui",
        "critique aujourd hui", "urgent aujourd'hui", "urgent aujourd hui",
        "priorites aujourd'hui", "priorites du jour",
        "resume ma journee", "que dois-je faire aujourd'hui",
        "que dois je faire aujourd'hui"
    ],
    "drive_search": [
        "cherche dans mes documents drive", "chercher dans mes documents drive",
        "recherche dans mes documents drive", "rechercher dans mes documents drive",
        "cherche dans drive", "chercher dans drive",
        "recherche dans drive", "rechercher dans drive",
        "google drive", "documents drive", "mes documents drive", "dans drive"
    ],
    "emails_unread": [
        "email non lu", "emails non lus", "mail non lu",
        "mails non lus", "non lus"
    ],
    "emails_recent": [
        "derniers emails", "derniers mails", "emails recents",
        "mails recents", "emails recus aujourd'hui",
        "emails aujourd'hui", "mails aujourd'hui"
    ],
    "calendar_today": [
    "evenements aujourd'hui", "evenements d'aujourd'hui",
    "rdv aujourd'hui", "rdv d'aujourd'hui",
    "rendez-vous aujourd'hui", "rendez-vous d'aujourd'hui",
    "rendez vous aujourd'hui", "rendez vous d'aujourd'hui",
    "agenda aujourd'hui", "agenda d'aujourd'hui",
    "mes rdv aujourd'hui", "mes rdv d'aujourd'hui",
    "calendrier aujourd'hui"
    ],

    "calendar_all": [
        "mes rdv",
        "mes rendez-vous",
        "mes rendez vous",
        "quels sont mes rdv",
        "quels sont mes rendez-vous",
        "quels sont mes rendez vous",
        "quels rdv",
        "quels rendez-vous",
        "quels rendez vous",
        "liste mes rdv",
        "liste mes rendez-vous",
        "liste mes rendez vous",
        "mes evenements",
        "mes événements",
        "mes events",
    ],
    

    "calendar_week": [
        "evenements cette semaine", "agenda cette semaine",
        "rdv cette semaine", "rendez-vous cette semaine",
        "rendez vous cette semaine", "calendrier cette semaine"
    ],
    "tasks_overdue": [
        "taches en retard", "tache en retard",
        "retard sur mes taches", "taches depassees",
        "echeances depassees"
    ],
    "tasks_pending": [
        "taches en attente", "taches urgentes",
        "tache urgente", "taches a faire",
        "taches à faire", "to-do", "todo", "mes taches",
        "quelles taches sont urgentes", "quelles tâches sont urgentes"
    ],
}
def _looks_like_rag_question(question: str) -> bool:
    q = _norm(question)

    if any(_norm(k) in q for k in RAG_KEYWORDS):
        return True

    if _detect_people(question):
        return True

    if _detect_company(question):
        return True

    if _extract_files(question):
        return True

    if _detect_structured_intent(question):
        return True

    document_terms = [
        "mes documents", "mon document", "ce document",
        "mes emails", "mon email", "cet email",
        "piece jointe", "pièce jointe",
        "cv", "rapport", "fichier",
        "projet phoenix", "entreprise x", "entreprise y"
    ]

    return any(_norm(t) in q for t in document_terms)
def _is_general_llm_question(question: str) -> bool:
    q = _norm(question)

    rag_hit = any(_norm(k) in q for k in RAG_KEYWORDS)

    general_patterns = [
        "je peux poser une question",
        "poser une question",
        "vous pouvez m'aider",
        "vous pouvez m aider",
        "pouvez-vous m'aider",
        "pouvez vous m aider",
        "tu peux m'aider",
        "tu peux m aider",
        "capitale",
"capital of",
"quelle est la capitale",
"what is the capital",
"qui est alan turing",
"who is alan turing",
        "peux-tu m'aider",
        "peux tu m aider",
        "aide moi",
        "aidez-moi",

        "hello",
        "hi",
        "hey",
        "help me",
        "can you help",
        "can you help me",

        "quelle heure",
        "quel jour",
        "jour de demain",
        "date de demain",
        "aujourd'hui",
        "demain",

        "what time",
        "what day",
        "what day is tomorrow",
        "tomorrow",
        "today",

        "explique",
        "definition",
        "définition",
        "c'est quoi",
        "qu'est-ce que",

        "explain",
        "what is",
        "tell me about",
        "give me information",
        "information about",
        "what do you know about",

        "coupe du monde",
        "world cup",
        "cup world",
    ]

    general_hit = any(_norm(p) in q for p in general_patterns)

    logger.warning(
        f"GENERAL_CHECK | q={q} | rag_hit={rag_hit} | general_hit={general_hit}"
    )

    if rag_hit:
        return False

    return general_hit
def _norm(text: str) -> str:
    text = (text or "").lower().strip()
    text = text.replace("’", "'").replace("‘", "'").replace("`", "'")
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return text

def _normalize_short_pronoun_question(question: str) -> str:
    q = _norm(question)

    if re.fullmatch(r"son\s+linkedin\s*\??", q):
        return "Quel est son LinkedIn ?"

    if re.fullmatch(r"son\s+(telephone|tel|numero|num)\s*\??", q):
        return "Quel est son téléphone ?"

    if re.fullmatch(r"son\s+(email|mail)\s*\??", q):
        return "Quel est son email ?"

    if re.fullmatch(r"son\s+github\s*\??", q):
        return "Quel est son GitHub ?"

    if re.fullmatch(r"ses\s+competences\s*\??", q):
        return "Quelles sont ses compétences ?"

    if re.fullmatch(r"sa\s+formation\s*\??", q):
        return "Quelle est sa formation ?"

    if re.fullmatch(r"ses\s+experiences\s*\??", q):
        return "Quelles sont ses expériences ?"

    return question


def _detect_company(text: str) -> str | None:
    q = _norm(text)

    has_x = (
        "entreprise x" in q
        or "enterprise x" in q
        or "entreprise_x" in q
        or "_x" in q
        or "- x" in q
        or re.search(r"\bx\b", q) is not None
    )

    has_y = (
        "entreprise y" in q
        or "enterprise y" in q
        or "entreprise_y" in q
        or "_y" in q
        or "- y" in q
        or re.search(r"\by\b", q) is not None
    )

    if has_x and has_y:
        return "x_y"

    if has_x:
        return "x"

    if has_y:
        return "y"

    return None


def _is_small_talk(question: str) -> bool:
    return _norm(question) in {_norm(x) for x in SMALL_TALK}


def _detect_structured_intent(question: str) -> str | None:
    q = _norm(question)
    for intent, patterns in STRUCTURED_PATTERNS.items():
        if any(_norm(pattern) in q for pattern in patterns):
            return intent
    return None


def _extract_files(text: str) -> list[str]:
    if not text:
        return []

    pattern = r"[\w\-.() ]+\.(?:pdf|docx|txt|xlsx|csv)"
    files = re.findall(pattern, text, flags=re.IGNORECASE)
    return [f.strip() for f in files if f.strip()]


def _detect_people(text: str) -> list[str]:
    if not text:
        return []

    people = []
    t = _norm(text)

    known_aliases = {
     "oualid boutayeb": [
        "oualid boutayeb", "boutayeb oualid",
        "oualid", "boutayeb"
     ],
     "oualid oualid": [
        "oualid oualid"
     ],
     "soukayna betahi": [
        "soukayna betahi", "betahi soukayna",
        "soukayna", "soukyana", "betahi"
     ],
     "souhaila belaidi": [
        "souhaila belaidi", "belaidi souhaila",
        "souhaila", "belaidi"
     ],
 }
    for canonical, aliases in known_aliases.items():
        if any(_norm(alias) in t for alias in aliases):
            people.append(canonical)

    matches = re.findall(
        r"\b[A-ZÉÈÀÂÎÔÛÇ][a-zéèàâîôûç]+(?:\s+[A-ZÉÈÀÂÎÔÛÇ][a-zéèàâîôûç]+)?\b",
        text
    )

    ignored = {
        "Bonjour", "Merci", "Madame", "Monsieur", "CV", "Email",
        "Drive", "Google", "PFA", "IA", "ENIAD", "Résumé", "Resume",
        "Qui", "Que", "Quoi", "Quel", "Quelle", "Quels", "Quelles",
        "Comment", "Pourquoi", "Où", "Ou", "Quand", "Combien",
        "Dans", "Montre", "Montre-moi", "Donne", "Donne-moi",
        "Entreprise", "Projet", "Plan", "Business", "Convention",
        "Document", "Rapport", "Sources", "Objectifs", "Stratégiques",
        "Tableau", "Financier", "Complet", "Budget", "Risques",
        "Chiffre", "Affaires", "Personnes", "Stage", "Taches", "Tâches","Comparer", "Compare", "Comparaison","What", "Who", "Where", "When", "Why", "How",
        "Japan", "Japon", "Tokyo", "Capital", "Capitale","Alan", "Turing"
    }
    ignored_lower = {_norm(x) for x in ignored}

    for name in matches:
        if _norm(name) not in ignored_lower and len(name) >= 3:
            people.append(_norm(name))

    return list(dict.fromkeys(people))

def _clean_people_targets(people: list[str]) -> list[str]:
    raw = [_norm(p) for p in people if p]
    cleaned = []
    INVALID_PEOPLE = {
    "linkedin", "github", "email", "mail",
    "telephone", "téléphone", "tel", "tele",
    "numero", "numéro", "num", "contact","what", "who", "where", "when", "why", "how",
"quel", "quelle", "quels", "quelles", "qui", "quoi",
"japon", "japan", "tokyo",
"capital", "capitale",
}


    alias_map = {
        "oualid": "oualid boutayeb",
        "boutayeb": "oualid boutayeb",
        "oualid boutayeb": "oualid boutayeb",
        "boutayeb oualid": "oualid boutayeb",

        "soukayna": "soukayna betahi",
        "soukyana": "soukayna betahi",
        "betahi": "soukayna betahi",
        "soukayna betahi": "soukayna betahi",
        "betahi soukayna": "soukayna betahi",

        "souhaila": "souhaila belaidi",
        "belaidi": "souhaila belaidi",
        "souhaila belaidi": "souhaila belaidi",
        "belaidi souhaila": "souhaila belaidi",
    }

    bad_prefixes = [
        "comparer ", "compare ", "comparaison ",
        "qui est ", "qui ", "le num de ", "num de ",
        "telephone de ", "linkedin de "
    ]

    for p in raw:
        for prefix in bad_prefixes:
            if p.startswith(prefix):
                p = p.replace(prefix, "").strip()

        p = alias_map.get(p, p)

        if p and p not in cleaned:
            if p in INVALID_PEOPLE:
             continue
            cleaned.append(p)
    for p in people or []:
        p_norm = _norm(p).strip()

        if not p_norm:
            continue

        if p_norm in INVALID_PEOPLE:
            continue

        if p_norm not in cleaned:
            cleaned.append(p_norm)

    return cleaned

    return cleaned
 

def _has_pronoun_reference(question: str) -> bool:
    q = _norm(question)

    pronouns = [
    "son", "sa", "ses", "il", "elle", "lui",
    "les deux", "ces deux", "eux", "elles",
    "both", "them", "these two", "the two",
    "ce candidat", "cette candidate", "ce cv",
    "ce document", "cet email"
]

    for p in pronouns:
        if re.search(rf"\b{re.escape(_norm(p))}\b", q):
            return True

    return False


def _is_two_reference(question: str) -> bool:
    q = _norm(question)
    return any(p in q for p in [
        "les deux", "ces deux", "comparer les deux",
        "compare les deux", "compare both", "both", "them",
        "these two", "the two"
    ])


def _last_explicit_people_from_users(user_msgs: list[str]) -> list[str]:
    for msg in reversed(user_msgs):
        people = _detect_people(msg)
        if people:
            return people
    return []


def _last_two_people_from_users(user_msgs: list[str]) -> list[str]:
    seen = []
    for msg in reversed(user_msgs):
        people = _detect_people(msg)
        for p in reversed(people):
            if p not in seen:
                seen.append(p)
            if len(seen) >= 2:
                return list(reversed(seen))
    return list(reversed(seen))


def _last_explicit_company_from_users(user_msgs: list[str]) -> str | None:
    companies = []
    for msg in user_msgs:
        c = _detect_company(msg)
        if c:
            if c == "x_y":
                companies = ["x", "y"]
            elif c not in companies:
                companies.append(c)

    if "x" in companies and "y" in companies:
        return "x_y"
    if companies:
        return companies[-1]
    return None


def _is_list_or_search_people_question(question: str) -> bool:
    q = _norm(question)

    patterns = [
        "personnes qui cherchent",
        "personnes qui cherche",
        "qui cherchent un stage",
        "qui cherche un stage",
        "qui cherchent stage",
        "qui cherche stage",
        "liste les candidats",
        "lister les candidats",
        "donner les personnes",
        "donne les personnes",
        "candidats pour stage",
        "candidatures pour stage",
        "cherchent un stage",
        "cherche un stage",
    ]

    return any(p in q for p in patterns)


def _is_general_task_question(question: str) -> bool:
    q = _norm(question)
    return any(p in q for p in [
        "quelles taches",
        "quelle tache",
        "taches urgentes",
        "tache urgente",
        "mes taches",
        "taches en attente",
        "taches a faire",
        "todo",
        "to-do",
    ])


def _is_ambiguous_short_question(question: str) -> bool:
    q = _norm(question)
    ambiguous_patterns = [
    "son email", "son mail", "son telephone",
    "son numero", "son num", "son tel",
    "son linkedin", "son github",
    "quel cv", "quelle cv", "ce cv", "ce document",
    "sa formation", "ses competences",
    "ses experiences"
]
    return any(p in q for p in ambiguous_patterns)


def _last_user_ambiguous_request(history: list) -> str | None:
    for msg in reversed(history[-8:]):
        if msg.get("role") != "user":
            continue

        content = _norm(msg.get("content", ""))

        if "email" in content or "mail" in content:
            return "email"
        if (
          "telephone" in content
           or "numero" in content
           or "num" in content
           or "tel" in content
):
            return "telephone"
        if "linkedin" in content:
            return "linkedin"
        if "github" in content:
            return "github"
        if "cv" in content:
            return "cv"
        if "formation" in content:
            return "formation"
        if "competence" in content:
            return "competences"
        if "experience" in content:
            return "experiences"

    return None


def _rewrite_after_clarification(question: str, history: list) -> str:
    people = _detect_people(question)

    if not people:
        return question

    q = _norm(question)

    explicit_question_words = [
        "qui", "quoi", "que", "quel", "quelle", "quels", "quelles",
        "comment", "pourquoi", "ou", "quand",
        "demande", "cherche", "veut", "resume",
        "formation", "competence", "experience", "email", "mail",
        "telephone", "numero", "linkedin", "github", "adresse", "cv"
    ]

    if any(w in q for w in explicit_question_words):
        return question

    words = q.split()
    if len(words) > 3:
        return question

    last_intent = _last_user_ambiguous_request(history)

    if not last_intent:
        return question

    person = " ".join(people)

    if last_intent == "email":
        return f"Quel est l'email de {person} ?"
    if last_intent == "telephone":
        return f"Quel est le téléphone de {person} ?"
    if last_intent == "linkedin":
        return f"Quel est le LinkedIn de {person} ?"
    if last_intent == "github":
        return f"Quel est le GitHub de {person} ?"
    if last_intent == "cv":
        return f"Quel est le CV de {person} ?"
    if last_intent == "formation":
        return f"Quelle est la formation de {person} ?"
    if last_intent == "competences":
        return f"Quelles sont les compétences de {person} ?"
    if last_intent == "experiences":
        return f"Quelles sont les expériences professionnelles de {person} ?"

    return question


def _history_context(history: list) -> dict:
    result = {
        "people": [],
        "file": None,
        "last_focus_people": [],
        "last_focus_file": None,
        "company": None,
        "last_focus_company": None,
    }

    if not history:
        return result

    # IMPORTANT :
    # On utilise uniquement les messages USER pour garder le vrai sujet courant.
    # Les réponses assistant contiennent parfois plusieurs noms et polluent le contexte.
    user_msgs = [
        str(m.get("content", ""))
        for m in history
        if m.get("role") == "user"
    ]

    full_text = "".join(user_msgs[-12:])
    recent_text = "".join(user_msgs[-4:])

    result["people"] = _detect_people(full_text)
    result["last_focus_people"] = _last_explicit_people_from_users(user_msgs[-6:])

    files = _extract_files(full_text)
    if files:
        result["file"] = files[-1]

    recent_files = _extract_files(recent_text)
    if recent_files:
        result["last_focus_file"] = recent_files[-1]

    result["company"] = _detect_company(full_text)
    result["last_focus_company"] = _last_explicit_company_from_users(user_msgs[-8:])

    return result

def _needs_clarification(question: str, history: list) -> tuple[bool, str]:
    q = _norm(question)
    hist = _history_context(history)

    explicit_people = _detect_people(question)
    explicit_files = _extract_files(question)
    explicit_company = _detect_company(question)

    if _is_list_or_search_people_question(question):
        return False, ""

    if _is_general_task_question(question):
        return False, ""

    if explicit_people or explicit_files or explicit_company:
        return False, ""

    if not _is_ambiguous_short_question(question) and not _has_pronoun_reference(question):
        return False, ""

    if hist["last_focus_people"]:
        return False, ""

    if hist["last_focus_file"]:
        return False, ""

    if not hist["people"] and not hist["file"]:
        if "cv" in q:
            return True, "De quel CV parlez-vous ?"
        return True, "De quelle personne parlez-vous ?"

    if len(hist["people"]) > 1:
        names = ", ".join(hist["people"])
        return True, f"De quelle personne parlez-vous : {names} ?"

    return False, ""


ROUTER_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """
Tu es le routeur d'un assistant RAG.

Réponds uniquement en JSON strict :
{{
  "type": "text" | "table" | "mixed" | "small_talk",
  "target_people": ["personnes citées"],
  "search_query": "question optimisée"
}}

Règles :
- Ne jamais inventer un nom de fichier.
- Ne jamais inventer une source comme drive ou gmail_attachment.
- Si la question contient "il", "elle", "son", "sa", "ses", utilise l'historique.
- Pour CV, stage, contact, formation, expérience, compétence, email, document : type="text".
- Si la question demande une information d'une personne déjà mentionnée, conserve cette personne dans target_people.
"""),
    ("human", """
Historique :
{history}

Question :
{question}
""")
])

router_chain = ROUTER_PROMPT | llm_router


def router_node(state: dict) -> dict:
    t0 = time.time()
    question = state["question"]
    
    history = state.get("history", []) or []
    question = _normalize_short_pronoun_question(question)

    logger.info(f"Routeur — Analyse de : {question[:80]}")

    # 1) Small talk direct
    if _is_small_talk(question):
        logger.warning(f"TIME router_node = {time.time() - t0:.2f}s")

        return {
            **state,
            "question_type": "small_talk",
            "structured_intent": None,
            "structured_data": None,
            "target_file": None,
            "target_people": [],
            "target_company": None,
            "source_scope": None,
            "search_query": question,
            "needs_rag": False,
            "answer": "Bonjour, comment puis-je vous aider ?",
            "sources": [],
            "confidence": 1.0,
            "retrieval_attempts": 0,
            "comparison_mode": False,
            "comparison_type": None,
            "comparison_entities": [],
        }

        # 2) Question générale direct LLM : avant email, drive, rag
    is_followup_question = (
        _has_pronoun_reference(question)
        or _is_ambiguous_short_question(question)
    )

    if (
        _is_general_llm_question(question)
        or (
            not _looks_like_rag_question(question)
            and not is_followup_question
        )
    ):
        logger.info("Routeur → general_llm direct, aucun RAG/Gmail/Drive")
        logger.warning(f"TIME router_node = {time.time() - t0:.2f}s")

        return {
            **state,
            "question_type": "general",
            "structured_intent": "general_llm",
            "structured_data": None,
            "target_file": None,
            "target_people": [],
            "target_company": None,
            "source_scope": None,
            "gmail_id": None,
            "drive_id": None,
            "parent_email_subject": None,
            "search_query": question,
            "needs_rag": False,
            "retrieval_attempts": 0,
            "comparison_mode": False,
            "comparison_type": None,
            "comparison_entities": [],
            "sources": [],
            "confidence": 1.0,
        }
    context = state.get("context", {}) or {}

    if context.get("page") == "emails" and context.get("selected_email_id"):
        if not _is_small_talk(question):
            email_subject = context.get("selected_email_subject", "")
            email_sender = context.get("selected_email_sender", "")
            email_date = context.get("selected_email_date", "")
            email_body = context.get("selected_email_body", "")
            attachments = context.get("selected_email_attachments", []) or []

            attachment_names = [
                a.get("filename", "")
                for a in attachments
                if isinstance(a, dict) and a.get("filename")
            ]

            active_email_data = {
                "email_id": context.get("selected_email_id"),
                "subject": email_subject,
                "sender": email_sender,
                "date": email_date,
                "body": email_body,
                "attachments": attachments,
                "attachment_names": attachment_names,
            }

            logger.info(
                f"Routeur → active_email_chat | "
                f"email_id={context.get('selected_email_id')} | "
                f"subject={email_subject}"
            )
            logger.warning(f"TIME router_node = {time.time() - t0:.2f}s")
            return {
                **state,
                "question_type": "structured_query",
                "structured_intent": "active_email_chat",
                "structured_data": active_email_data,
                "target_file": None,
                "target_people": [],
                "target_company": None,
                "source_scope": "active_email",
                "gmail_id": context.get("selected_email_id"),
                "parent_email_subject": email_subject,
                "search_query": question,
                "needs_rag": False,
                "retrieval_attempts": 0,
            }

    structured_intent = _detect_structured_intent(question)

    if structured_intent:
        logger.info(f"Routeur → structured_query détecté: {structured_intent}")
        logger.warning(f"TIME router_node = {time.time() - t0:.2f}s")

        return {
            **state,
            "question_type": "structured_query",
            "structured_intent": structured_intent,
            "structured_data": None,
            "target_file": None,
            "target_people": [],
            "target_company": None,
            "source_scope": "drive" if structured_intent == "drive_search" else None,
            "search_query": question,
            "needs_rag": False,
            "retrieval_attempts": 0,
        }

    question = _rewrite_after_clarification(question, history)

    clarification_needed, clarification_answer = _needs_clarification(question, history)

    if clarification_needed:
        logger.warning(f"TIME router_node = {time.time() - t0:.2f}s")

        return {
            **state,
            "question_type": "text",
            "structured_intent": None,
            "structured_data": None,
            "target_file": None,
            "target_people": [],
            "target_company": None,
            "source_scope": None,
            "search_query": question,
            "needs_rag": False,
            "answer": clarification_answer,
            "sources": [],
            "confidence": 1.0,
            "retrieval_attempts": 0,
        }

    hist_res = _history_context(history)

    history_text = ""
    for msg in history[-12:]:
        role = msg.get("role", "")
        content = msg.get("content", "")
        if role and content:
            history_text += f"{role}: {content}\n"

    try:
        response = router_chain.invoke({
            "question": question,
            "history": history_text
        })
        decision = json.loads(response.content)

    except Exception as e:
        logger.error(f"Erreur routage : {e}")
        decision = {
            "type": "mixed",
            "target_people": [],
            "search_query": question,
        }

    explicit_files = _extract_files(question)
    explicit_people = _detect_people(question)
    target_company = _detect_company(question)

    q = _norm(question)

    if not target_company and _has_pronoun_reference(question):
        target_company = hist_res.get("last_focus_company") or hist_res.get("company")

    if not target_company and _is_two_reference(question):
        if hist_res.get("last_focus_company") == "x_y" or hist_res.get("company") == "x_y":
            target_company = "x_y"

    document_keywords = [
        "entreprise x", "entreprise y",
        "plan business", "business plan",
        "convention", "rapport", "projet phoenix",
        "tableau financier", "chiffre d'affaires",
        "budget", "risques", "objectifs strategiques",
        "previsions financieres", "financement", "kpi"
    ]

    is_document_question = any(_norm(k) in q for k in document_keywords) or target_company is not None

    if explicit_people:
        target_file = explicit_files[0] if explicit_files else None
    else:
        target_file = explicit_files[0] if explicit_files else hist_res["last_focus_file"] or hist_res["file"]

    target_people = decision.get("target_people", [])
    if not isinstance(target_people, list):
        target_people = []

    if _is_list_or_search_people_question(question):
        target_people = []
    elif explicit_people:
        target_people = explicit_people
    elif _is_two_reference(question) and len(hist_res.get("people", [])) >= 2:
        user_msgs_for_people = [
            str(m.get("content", ""))
            for m in history
            if m.get("role") == "user"
        ]
        target_people = _last_two_people_from_users(user_msgs_for_people[-8:])
    elif _has_pronoun_reference(question) and hist_res["last_focus_people"]:
        target_people = hist_res["last_focus_people"]
    elif not target_people and hist_res["last_focus_people"]:
        target_people = hist_res["last_focus_people"]
    elif not target_people:
        target_people = hist_res["people"]

    target_people = _clean_people_targets(target_people)

    source_scope = None

    if (
        "drive" in q
        or "google drive" in q
        or "documents drive" in q
        or "mes documents drive" in q
    ):
        source_scope = "drive"

    elif (
        "piece jointe" in q
        or "document joint" in q
        or "fichier joint" in q
        or "attachment" in q
        or "attached file" in q
    ):
        source_scope = "gmail_attachment"

    elif (
        "email" in q
        or "emails" in q
        or "mail" in q
        or "mails" in q
        or "gmail" in q
    ):
        source_scope = "gmail"

    else:
        source_scope = None

    if is_document_question:
        target_people = []
        if not explicit_files:
            target_file = None

    search_query = decision.get("search_query") or question

    if is_document_question:
        search_query = question

    if target_company:
        if target_company == "x_y":
            search_query += " entreprise x entreprise y comparaison"
        else:
            search_query += f" entreprise {target_company}"

    if target_people:
        search_query += " " + " ".join(target_people)

    if target_file:
        search_query += " " + target_file

    logger.info(
        f"Routeur → needs_rag=True, people={target_people}, "
        f"company={target_company}, file={target_file}, scope={source_scope}, query={search_query}"
    )

    comparison_mode = False
    comparison_type = None
    comparison_entities = []

    is_comparison_question = (
        _is_two_reference(question)
        or any(k in q for k in ["comparer", "compare", "comparaison"])
    )

    if is_comparison_question:
        if target_company == "x_y":
            comparison_mode = True
            comparison_type = "company"
            comparison_entities = ["Entreprise X", "Entreprise Y"]

        elif len(target_people) >= 2:
            comparison_mode = True
            comparison_type = "people"
            comparison_entities = target_people[:2]

        else:
            user_msgs_for_people = [
                str(m.get("content", ""))
                for m in history
                if m.get("role") == "user"
            ]
            last_two_people = _last_two_people_from_users(user_msgs_for_people[-10:])

            if len(last_two_people) >= 2:
                target_people = last_two_people
                comparison_mode = True
                comparison_type = "people"
                comparison_entities = target_people[:2]

    original_question = state.get("original_question") or question
    original_q = _norm(original_question)

    french_markers = [
        "qui", "quoi", "quel", "quelle", "quels", "quelles",
        "son", "sa", "ses", "comparer", "compare les deux",
        "les deux", "des infos", "donner", "cherche", "recherche"
    ]

    if any(re.search(rf"\b{re.escape(m)}\b", original_q) for m in french_markers):
        answer_language = "French"
    else:
        answer_language = state.get("answer_language", "French")

    logger.warning(
        f"COMPARISON ROUTER DEBUG | mode={comparison_mode} | "
        f"type={comparison_type} | entities={comparison_entities} | "
        f"people={target_people} | company={target_company} | "
        f"answer_language={answer_language} | query={search_query}"
    )

    logger.warning(f"TIME router_node = {time.time() - t0:.2f}s")

    return {
        **state,
        "question": question,
        "question_type": decision.get("type", "text"),
        "structured_intent": None,
        "structured_data": None,
        "target_file": target_file,
        "target_people": target_people,
        "target_company": target_company,
        "source_scope": source_scope,
        "search_query": search_query,
        "needs_rag": True,
        "retrieval_attempts": 0,
        "comparison_mode": comparison_mode,
        "comparison_type": comparison_type,
        "comparison_entities": comparison_entities,
        "answer_language": answer_language,
    }
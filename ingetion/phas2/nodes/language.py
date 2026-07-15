import os
from dotenv import load_dotenv
from langchain_groq import ChatGroq

load_dotenv()

llm_language = ChatGroq(
    model="llama-3.1-8b-instant",
    temperature=0,
    api_key=os.getenv("GROQ_API_KEY"),
)


def detect_language(text: str) -> str:
    q = (text or "").lower().strip()

    french_markers = [
        "cherche", "chercher", "recherche", "dans", "mes", "mon", "ma",
        "donne", "donner", "résume", "resume", "avec",
        "quels", "quelle", "quel", "qui", "quoi", "projet"
    ]

    english_markers = [
        "who", "what", "where", "when", "why", "how",
        "give me", "information about", "about",
        "search", "find", "summarize", "compare",
        "answer in english", "what is", "who is",
        "his", "her", "their", "phone", "meeting"
    ]

    if any(m in q for m in french_markers):
        return "fr"

    if any(m in q for m in english_markers):
        return "en"

    return "fr"

def translate_question_to_french(question: str) -> str:
    if not question.strip():
        return question

    try:
        res = llm_language.invoke(
            "Translate this user question to French for a RAG search. "
            "Keep names, emails, file names, company names, and technical terms unchanged. "
            "Return only the translated question.\n\n"
            f"Question: {question}"
        )
        return res.content.strip() or question
    except Exception:
        return question


def translate_answer_to_english(answer: str) -> str:
    if not answer.strip():
        return answer

    if "Information introuvable dans les documents" in answer:
        return "Information not found in the documents."

    try:
        res = llm_language.invoke(
            "Translate this assistant answer to English. "
            "Keep names, emails, file names, numbers, dates, and source labels unchanged. "
            "Return only the translated answer.\n\n"
            f"Answer: {answer}"
        )
        return res.content.strip() or answer
    except Exception:
        return answer
def translate_answer_to_french(answer: str) -> str:
    if not answer.strip():
        return answer

    if "Information introuvable dans les documents" in answer:
        return answer

    try:
        res = llm_language.invoke(
            "Traduis cette réponse en français. "
            "Garde les noms, emails, fichiers, chiffres, dates et sources inchangés. "
            "Retourne uniquement la traduction.\n\n"
            f"Answer: {answer}"
        )
        return res.content.strip() or answer
    except Exception:
        return answer
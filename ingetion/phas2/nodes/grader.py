import os
import json
from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from loguru import logger
import time

llm_grader = ChatGroq(
    model="llama-3.1-8b-instant",
    temperature=0,
    api_key=os.getenv("GROQ_API_KEY"),
    model_kwargs={"response_format": {"type": "json_object"}}
)

KNOWN_PEOPLE = {
    "oualid": ["oualid", "boutayeb", "oualid boutayeb", "boutayeb oualid"],
    "oualid boutayeb": ["oualid", "boutayeb", "oualid boutayeb", "boutayeb oualid"],

    "soukayna": ["soukayna", "betahi", "soukayna betahi", "betahi soukayna"],
    "soukayna betahi": ["soukayna", "betahi", "soukayna betahi", "betahi soukayna"],
    "souhaila belaidi": ["souhaila", "belaidi", "souhaila belaidi", "belaidi souhaila"]
}


def _norm(text: str) -> str:
    return (text or "").lower()


def _matches_people(text: str, filename: str, people: list[str]) -> bool:
    if not people:
        return True

    combined = _norm(f"{filename} {text}")

    for person in people:
        aliases = KNOWN_PEOPLE.get(str(person).lower(), [str(person).lower()])
        if any(alias in combined for alias in aliases):
            return True

    return False


def _is_comparison_question(question: str) -> bool:
    q = _norm(question)
    return any(k in q for k in [
        "comparer", "compare", "comparaison",
        "différence", "difference", "différences", "differences",
        "les deux", "ces deux", "both", "them", "the two"
    ])


def _intent(question: str) -> str:
    q = _norm(question)

    if any(k in q for k in [
        "entreprise", "business", "finance", "financier", "financière",
        "tableau financier", "prévision", "prevision", "chiffre d'affaires",
        "charges", "résultat net", "resultat net", "financement",
        "budget", "risque", "risques", "objectif", "objectifs",
        "convention", "partenariat", "durée", "duree", "date de fin",
        "marché", "marche", "concurrent", "concurrents", "kpi"
    ]):
        return "business_finance"

    if any(k in q for k in ["formation", "école", "ecole", "université", "universite", "diplôme", "diplome"]):
        return "formation"

    if any(k in q for k in ["email", "mail", "contact", "tel", "tele", "num","téléphone", "telephone", "numéro", "numero", "linkedin", "github"]):
        return "contact"

    if any(k in q for k in ["compétence", "competence", "technologie", "technologies", "python", "outils", "outil"]):
        return "skills"

    if any(k in q for k in ["expérience", "experience", "stage", "stages", "travaillé", "travaille"]):
        return "experience"

    if any(k in q for k in ["qui cherche", "candidat", "profil", "cherche un stage"]):
        return "candidate_search"

    return "general"


def _intent_signal(text: str, intent: str) -> bool:
    t = _norm(text)

    signals = {
        "business_finance": [
            "entreprise", "plan business", "business plan", "prévisions financières",
            "previsions financieres", "chiffre d'affaires", "charges", "résultat net",
            "resultat net", "financement recherché", "financement recherche",
            "budget", "convention", "partenariat", "durée", "duree",
            "date de fin", "objectifs", "risques", "kpis", "marché cible",
            "marche cible", "concurrents", "investissement initial",
            "entreprise x", "entreprise y", "projet phoenix"
        ],
        "formation": [
            "formation", "education", "école", "ecole", "université", "universite",
            "diplôme", "diplome", "eniad", "fst", "licence", "baccalauréat", "baccalaureat"
        ],
        "contact": [
            "email", "@", "téléphone", "telephone", "phone", "+212", "linkedin", "github", "contact"
        ],
        "skills": [
            "compétences", "competences", "skills", "python", "tensorflow", "pytorch",
            "scikit", "fastapi", "docker", "react", "machine learning", "deep learning",
            "data science", "powerbi", "numpy", "pandas"
        ],
        "experience": [
            "expérience", "experience", "intern", "stage", "episteme", "chu", "préfecture",
            "prefecture", "developer", "engineer", "mai", "juin", "juil", "sept"
        ],
        "candidate_search": [
            "recherche un stage", "stage pfa", "disponible", "cv", "candidat", "profil"
        ],
        "general": []
    }

    if intent == "general":
        return True

    return any(s in t for s in signals.get(intent, []))


def _ensure_company_coverage(chunks: list[dict]) -> list[dict]:
    best = {"x": None, "y": None}

    for c in chunks:
        md = c.get("metadata", {}) or {}
        txt = _norm(f"{md.get('filename', '')} {c.get('text', '')}")

        if ("entreprise x" in txt or "_x" in txt or "projet phoenix" in txt) and (
            best["x"] is None or c.get("score", 0) > best["x"].get("score", 0)
        ):
            best["x"] = c

        if ("entreprise y" in txt or "_y" in txt) and (
            best["y"] is None or c.get("score", 0) > best["y"].get("score", 0)
        ):
            best["y"] = c

    priority = [c for c in [best["x"], best["y"]] if c]
    final = []
    seen = set()

    for c in priority + chunks:
        md = c.get("metadata", {}) or {}
        key = md.get("filename", "") + c.get("text", "")[:60]
        if key not in seen:
            seen.add(key)
            final.append(c)

    return final


def _ensure_people_coverage(chunks: list[dict], target_people: list[str]) -> list[dict]:
    best = {}

    for c in chunks:
        md = c.get("metadata", {}) or {}
        txt = _norm(f"{md.get('filename', '')} {c.get('text', '')}")

        for person in target_people:
            aliases = KNOWN_PEOPLE.get(_norm(person), [_norm(person)])
            if any(a in txt for a in aliases):
                key = _norm(person)
                if key not in best or c.get("score", 0) > best[key].get("score", 0):
                    best[key] = c

    priority = list(best.values())
    final = []
    seen = set()

    for c in priority + chunks:
        md = c.get("metadata", {}) or {}
        key = md.get("filename", "") + c.get("text", "")[:60]
        if key not in seen:
            seen.add(key)
            final.append(c)

    return final


GRADER_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """
Tu es un évaluateur RAG.

Réponds uniquement en JSON :
{{
  "evaluations": [
    {{"id": 0, "relevant": "yes"}},
    {{"id": 1, "relevant": "no"}}
  ]
}}

Règles :
- Garde uniquement les chunks utiles pour répondre à la question.
- Si une personne est ciblée, rejette les chunks d'autres personnes.
- Si la question compare deux personnes ou deux entreprises, garde les chunks des deux côtés.
- Ne rejette pas un chunk qui contient clairement l'information demandée.
"""),
    ("human", """
Question :
{question}

Intention :
{intent}

Personnes ciblées :
{target_people}

Chunks :
{chunks}
""")
])

grader_chain = GRADER_PROMPT | llm_grader


def grader_node(state: dict) -> dict:
    t0 = time.time()
    question = state["question"]
    chunks = state.get("retrieved_chunks", []) or []
    target_people = state.get("target_people", []) or []
    target_company = state.get("target_company")

    if not chunks:
        return {**state, "relevant_chunks": [], "is_relevant": False}

    intent = _intent(question)
    is_comparison = _is_comparison_question(question)
    is_people_comparison = len(target_people) >= 2 and is_comparison
    is_company_comparison = target_company == "x_y" and is_comparison

    candidates = []

    logger.info(f"Grader intent détectée : {intent}")
    logger.info(
        f"Grader comparaison → people={is_people_comparison}, "
        f"company={is_company_comparison}, target_company={target_company}"
    )

    for chunk in chunks:
        md = chunk.get("metadata", {}) or {}
        filename = str(md.get("filename", ""))
        text = chunk.get("text", "")
        score = float(chunk.get("score", 0))

        if score < 0.30:
            continue

        if target_people and not is_people_comparison and not _matches_people(text, filename, target_people):
            logger.info(f"Grader reject wrong person: {filename}")
            continue

        if target_company:
            from phas2.nodes.retriever import _matches_company
            if not _matches_company(text, filename, target_company):
                logger.info(f"Grader reject wrong company: {filename}")
                continue

        full_text = f"{filename} {text}"

        if is_comparison:
            candidates.append(chunk)
        elif _intent_signal(full_text, intent):
            candidates.append(chunk)

    if not candidates:
        logger.warning("Grader fallback : aucun chunk filtré, conservation meilleurs chunks récupérés.")
        candidates = chunks[:8 if is_comparison else 4]

    candidates = sorted(candidates, key=lambda x: x.get("score", 0), reverse=True)

    if is_company_comparison:
         candidates = _ensure_company_coverage(candidates)
         selected = candidates[:8]

         logger.warning(
            f"GRADER COMPARISON DEBUG | people={is_people_comparison} | "
            f"company={is_company_comparison} | selected={[c.get('metadata', {}).get('filename') for c in selected]}"
        )
         logger.info(f"Grader company comparison → {len(selected)} chunks gardés")
         return {
            **state,
            "relevant_chunks": selected,
            "is_relevant": len(selected) > 0
        }

    if is_people_comparison:
        candidates = _ensure_people_coverage(candidates, target_people)
        selected = candidates[:8]

        logger.warning(
            f"GRADER COMPARISON DEBUG | people={is_people_comparison} | "
            f"company={is_company_comparison} | selected={[c.get('metadata', {}).get('filename') for c in selected]}"
        )

        logger.info(f"Grader people comparison → {len(selected)} chunks gardés")
        return {
            **state,
            "relevant_chunks": selected,
            "is_relevant": len(selected) > 0
        }

    if intent in ["contact", "formation", "skills", "experience", "candidate_search", "business_finance"]:
        selected = candidates[:4]
        logger.info(f"Grader direct intent={intent} → {len(selected)} chunks gardés")
        return {
            **state,
            "relevant_chunks": selected,
            "is_relevant": len(selected) > 0
        }

    chunks_text = ""

    for i, chunk in enumerate(candidates):
        md = chunk.get("metadata", {}) or {}
        chunks_text += (
            f"---\n"
            f"ID: {i}\n"
            f"Fichier: {md.get('filename', '')}\n"
            f"Type: {md.get('source_type', md.get('source', ''))}\n"
            f"Score: {chunk.get('score')}\n"
            f"Contenu: {chunk.get('text', '')[:1200]}\n"
        )

    relevant_chunks = []

    try:
        response = grader_chain.invoke({
            "question": question,
            "intent": intent,
            "target_people": ", ".join(target_people),
            "chunks": chunks_text
        })

        data = json.loads(response.content)

        for item in data.get("evaluations", []):
            idx = item.get("id")
            if isinstance(idx, int) and item.get("relevant") == "yes" and idx < len(candidates):
                relevant_chunks.append(candidates[idx])

    except Exception as e:
        logger.error(f"Erreur grader LLM : {e}")
        relevant_chunks = candidates[:4]

    if not relevant_chunks:
        relevant_chunks = candidates[:4]

    relevant_chunks = sorted(
        relevant_chunks,
        key=lambda x: x.get("score", 0),
        reverse=True
    )[:4]
    logger.warning(f"TIME grader_node = {time.time() - t0:.2f}s")
    return {
        **state,
        "relevant_chunks": relevant_chunks,
        "is_relevant": len(relevant_chunks) > 0
    }
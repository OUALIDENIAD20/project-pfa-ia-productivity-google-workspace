import os
import re
from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from loguru import logger
import time

llm_generator = ChatGroq(
    model="llama-3.1-8b-instant",
    temperature=0.1,
    api_key=os.getenv("GROQ_API_KEY")
)


GENERATOR_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """
Tu es un assistant RAG professionnel.

Objectif :
Répondre uniquement avec les informations présentes dans le contexte fourni.

Règles :
1. Réponds directement et clairement.

Règle langue obligatoire :
- Si answer_language = French, réponds uniquement en français.
- Si answer_language = English, réponds uniquement en anglais.
- La langue est OBLIGATOIRE.
- Ne réponds jamais en anglais lorsque answer_language = French.
- Ne mélange jamais anglais et français.

Même si la question contient :
- compare
- comparer
- comparison
- compare the two
- similarities
- differences
- résumé
- summary

tu réponds toujours dans la langue indiquée par answer_language.

Pour une comparaison :
Si answer_language = French, utilise :
Comparaison entre ...
Similarités
- ...
Différences
- ...
Conclusion
...

Si answer_language = English, utilise :
Comparison between ...
Similarities
- ...
Differences
- ...
Conclusion
...

Si comparison_mode=True :
- Compare uniquement les entités indiquées dans comparison_entities.
- Utilise les informations disponibles pour chaque entité.
- Si une entité a moins d’informations, indique l'information manquante seulement pour cette entité.
- Ne transforme jamais une comparaison en réponse sur une seule entité.

2. Si une personne ciblée est fournie, réponds uniquement sur cette personne.
3. Ne mélange jamais les informations de plusieurs personnes.
4. Si la question demande téléphone, email, LinkedIn, GitHub, date ou adresse, donne une réponse courte.
5. Si la question demande les compétences, réponds uniquement avec les compétences/skills.
6. Si la question demande la formation, réponds uniquement avec la formation/education/diplôme/parcours académique.
7. Si la question demande les stages ou expériences professionnelles, ne réponds pas avec les compétences. Réponds uniquement avec les expériences/stages/projets professionnels trouvés.
8. Si la question demande qui cherche un stage/job/PFE, liste uniquement les personnes candidates trouvées dans le contexte.
9. Si la question concerne un email, utilise les métadonnées email : objet, expéditeur, date.
10. Si la question concerne une pièce jointe, précise qu'elle vient de l'email parent si cette information existe.
11. Si la question cite explicitement Google Drive, réponds seulement avec les sources Drive.
12. Si la question est globale ou ambiguë, utilise toutes les sources fournies : emails, pièces jointes Gmail et documents Drive.
13. Si plusieurs sources parlent du même sujet, distingue clairement :
- ce qui vient de l'email ;
- ce qui vient de la pièce jointe Gmail ;
- ce qui vient du document Drive.
14. Si l'information demandée n'est pas dans le contexte, réponds exactement : Information introuvable dans les documents.
15. N'invente aucune information.
16. Pas de blabla, pas d'emoji, pas de tableau sauf si demandé.
17. Ne rédige jamais la section "Sources consultées". Elle sera ajoutée automatiquement par le système.

IMPORTANT :
Ne jamais afficher :
- source_type
- document_origin
- gmail_id
- drive_id
- parent_email_id
- sender
- metadata
- score
- chunk_id

Répond uniquement avec l'information demandée.
Les sources seront ajoutées automatiquement par le système.

18. Pour les questions commençant par "Qui", répondre avec le nom de la personne concernée.
19. Si question demande tableau financier, répondre sous forme tableau avec les chiffres trouvés.
20. Pour les questions commençant par "Qui est ", répondre par le nom de personne et sa définition.
"""),
    ("human", """
Personnes ciblées :
{target_people}

Mode comparaison :
{comparison_mode}

Type comparaison :
{comparison_type}

Entités à comparer :
{comparison_entities}

Historique récent :
{history}

Contexte :
{context}

Question :
{question}

Langue obligatoire de réponse :
{answer_language}

Réponse :
""")
])

generator_chain = GENERATOR_PROMPT | llm_generator


def _format_context(chunks: list[dict]) -> str:
    parts = []

    for i, chunk in enumerate(chunks, 1):
        md = chunk.get("metadata", {}) or {}

        meta = [
            f"Source {i}",
            f"filename: {md.get('filename', '')}",
            f"source_type: {md.get('source_type', md.get('source', ''))}",
            f"document_origin: {md.get('document_origin', '')}",
            f"subject: {md.get('subject', '')}",
            f"sender: {md.get('sender', '')}",
            f"date: {md.get('date', '')}",
            f"gmail_id: {md.get('gmail_id', '')}",
            f"drive_id: {md.get('drive_id', '')}",
            f"parent_email_subject: {md.get('parent_email_subject', '')}",
            f"parent_email_sender: {md.get('parent_email_sender', '')}",
            f"parent_email_date: {md.get('parent_email_date', '')}",
        ]

        parts.append(
            "\n".join(meta)
            + "\n--- CONTENU ---\n"
            + chunk.get("text", "")
        )

    return "\n\n====================\n\n".join(parts)


def _format_history(history: list[dict]) -> str:
    text = ""

    for msg in history[-20:]:
        role = msg.get("role", "")
        content = msg.get("content", "")

        if role and content:
            text += f"{role}: {content}\n"

    return text.strip()


def _clean_sender(sender: str) -> str:
    return sender or "Non précisé"


def _source_label(md: dict) -> str:
    source_type = md.get("source_type", md.get("source", "N/A"))
    filename = md.get("filename", "Inconnu")

    if source_type == "gmail_email":
        subject = md.get("subject", "")
        sender = _clean_sender(md.get("sender", ""))
        date = md.get("date", "")

        label = f"Email : {subject or filename}"
        if sender:
            label += f" | Expéditeur : {sender}"
        if date:
            label += f" | Date : {date}"
        return label

    if source_type == "gmail_attachment":
        parent_subject = md.get("parent_email_subject", "")
        parent_sender = _clean_sender(md.get("parent_email_sender", ""))

        label = f"Pièce jointe : {filename}"
        if parent_subject:
            label += f" | Email parent : {parent_subject}"
        if parent_sender:
            label += f" | Expéditeur : {parent_sender}"
        return label

    if source_type == "drive":
        owner = md.get("owner", "")
        label = f"Document Drive : {filename}"
        if owner:
            label += f" | Propriétaire : {owner}"
        return label

    return f"{filename} ({source_type})"


def _build_sources(chunks: list[dict]) -> list[dict]:
    sources = []
    seen = set()

    for chunk in chunks:
        md = chunk.get("metadata", {}) or {}

        key = (
            md.get("gmail_id")
            or md.get("drive_id")
            or md.get("filename")
            or md.get("source")
            or "unknown"
        )

        if key in seen:
            continue

        seen.add(key)

        score = float(chunk.get("score", 0))
        score = max(0.0, min(score, 0.99))

        sources.append({
            "file": md.get("filename", "Inconnu"),
            "type": md.get("source_type", md.get("content_type", "N/A")),
            "score": score,
            "gmail_id": md.get("gmail_id", ""),
            "drive_id": md.get("drive_id", ""),
            "subject": md.get("subject", md.get("parent_email_subject", "")),
            "sender": md.get("sender", md.get("parent_email_sender", "")),
            "label": _source_label(md),
        })

    return sources


def _clean_generated_answer(answer: str) -> str:
    answer = answer.strip()

    
    answer = re.sub(
     r"^\s*(la\s+)?réponse\s+traduite\s+en\s+français\s*(est)?\s*:?\s*",
    "",
    answer,
    flags=re.IGNORECASE
).strip()
    return answer


def generator_node(state: dict) -> dict:
    t0 = time.time()
    from phas2.nodes.language import translate_answer_to_french

    question = state["question"]
    relevant_chunks = state.get("relevant_chunks", []) or []
    history = state.get("history", []) or []
    target_people = state.get("target_people", []) or []
    answer_language = state.get("answer_language", "French")

    comparison_mode = state.get("comparison_mode", False)
    comparison_type = state.get("comparison_type") or "Non spécifié"
    comparison_entities = state.get("comparison_entities", []) or []

    if not relevant_chunks:
        return {
            **state,
            "answer": "Information introuvable dans les documents.",
            "sources": [],
            "confidence": 0.0
        }

    context = _format_context(relevant_chunks)
    history_text = _format_history(history)

    try:
        logger.warning(
    f"GENERATOR DEBUG | answer_language={answer_language} | "
    f"comparison_mode={comparison_mode} | comparison_type={comparison_type} | "
    f"entities={comparison_entities} | chunks={[c.get('metadata', {}).get('filename') for c in relevant_chunks]}"
)
        response = generator_chain.invoke({
            "context": context,
            "question": question,
            "history": history_text,
            "answer_language": answer_language,
            "target_people": ", ".join(target_people) if target_people else "Non spécifié",
            "comparison_mode": str(comparison_mode),
            "comparison_type": comparison_type,
            "comparison_entities": ", ".join(comparison_entities) if comparison_entities else "Non spécifié",
        })

        answer = _clean_generated_answer(response.content)

        if answer_language == "French":
            answer = translate_answer_to_french(answer)

        if "information introuvable dans les documents" in answer.lower():
            return {
                **state,
                "answer": "Information introuvable dans les documents.",
                "sources": [],
                "confidence": 0.0
            }

        sources = _build_sources(relevant_chunks)

        footer = "\n\nSources consultées :\n"
        for s in sources:
            footer += f"- {s['label']} | confiance {int(s['score'] * 100)}%\n"

        avg_confidence = round(
            sum(float(c.get("score", 0)) for c in relevant_chunks) / len(relevant_chunks),
            2
        )
        avg_confidence = max(0.0, min(avg_confidence, 0.99))

        logger.success("Génération réussie.")
        logger.warning(f"TIME generator_node = {time.time() - t0:.2f}s")
        return {
            **state,
            "answer": answer + footer,
            "sources": sources,
            "confidence": avg_confidence
        }

    except Exception as e:
        logger.error(f"Erreur génération : {e}")
        return {
            **state,
            "answer": f"Désolé, une erreur technique est survenue : {str(e)}",
            "sources": [],
            "confidence": 0.0
        }
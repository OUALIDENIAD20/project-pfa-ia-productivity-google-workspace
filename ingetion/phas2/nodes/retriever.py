import os
import re
import time
from langchain_groq import ChatGroq
from phas1.indexer import get_collection, get_embedding_fn
from loguru import logger


llm_rewriter = ChatGroq(
    model="llama-3.1-8b-instant",
    temperature=0.2,
    api_key=os.getenv("GROQ_API_KEY")
)

KNOWN_PEOPLE = {
    "oualid": ["oualid", "boutayeb", "oualid boutayeb"],
    "oualid boutayeb": ["oualid", "boutayeb", "oualid boutayeb"],
    "soukayna": ["soukayna", "betahi", "soukayna betahi"],
    "soukayna betahi": ["soukayna", "betahi", "soukayna betahi"],
    "souhaila": ["souhaila", "belaidi", "souhaila belaidi"],
    "souhaila belaidi": ["souhaila", "belaidi", "souhaila belaidi"],
}


def _norm(text: str) -> str:
    return (text or "").lower().strip()


def _is_people_comparison(question: str, target_people: list) -> bool:
    q = _norm(question)
    return len(target_people or []) >= 2 and any(x in q for x in [
        "comparer", "compare", "comparaison",
        "différence", "difference", "différences", "differences",
        "les deux", "ces deux", "both", "them", "the two"
    ])


def _matches_company(text: str, filename: str, target_company: str | None) -> bool:
    if not target_company:
        return True

    combined = _norm(f"{filename} {text}")

    has_x = (
        "_x" in combined
        or "- x" in combined
        or "entreprise x" in combined
        or "enterprise x" in combined
        or "projet phoenix" in combined
    )

    has_y = (
        "_y" in combined
        or "- y" in combined
        or "entreprise y" in combined
        or "enterprise y" in combined
    )

    if target_company == "x_y":
        return has_x or has_y

    if target_company == "x":
        return has_x

    if target_company == "y":
        return has_y

    return True


def _is_sender_question(question: str) -> bool:
    q = _norm(question)
    return any(x in q for x in [
        "a envoyé", "a envoye", "envoyé", "envoye",
        "qui a envoyé", "qui a envoye",
        "envoyé par", "envoye par"
    ])


def _sender_matches(metadata: dict, target_people: list) -> bool:
    sender = _norm(
        metadata.get("sender", "")
        or metadata.get("parent_email_sender", "")
    )

    if not sender:
        return False

    for person in target_people:
        aliases = KNOWN_PEOPLE.get(_norm(person), [_norm(person)])
        if any(alias in sender for alias in aliases):
            return True

    return False


def _simple_file_key(text: str) -> str:
    text = _norm(text)
    text = text.replace(".pdf", "").replace(".docx", "").replace(".txt", "")
    text = text.replace("_", " ").replace("-", " ")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _matches_file(filename: str, target_file: str | None) -> bool:
    if not target_file:
        return True

    f = _simple_file_key(filename)
    target = _simple_file_key(target_file)

    if target in f or f in target:
        return True

    target_words = [w for w in target.split() if len(w) >= 3]
    if not target_words:
        return False

    matched = sum(1 for w in target_words if w in f)
    return matched >= max(2, int(len(target_words) * 0.6))


def _matches_people(text: str, filename: str, target_people: list) -> bool:
    if not target_people:
        return True

    combined = _norm(f"{filename} {text}")

    for person in target_people:
        person_norm = _norm(person)
        aliases = KNOWN_PEOPLE.get(person_norm, [])

        if aliases:
            if any(alias in combined for alias in aliases):
                return True
        else:
            words = [w for w in person_norm.split() if len(w) >= 3]
            if words and all(w in combined for w in words):
                return True
            if person_norm in combined:
                return True

    return False


def _mentions_other_known_person(text: str, filename: str, target_people: list) -> bool:
    if not target_people:
        return False

    if len(target_people) > 1:
        return False

    combined = _norm(f"{filename} {text}")
    filename_norm = _norm(filename)

    target_aliases = set()
    for person in target_people:
        person_norm = _norm(person)
        aliases = KNOWN_PEOPLE.get(person_norm, [person_norm])
        target_aliases.update(_norm(a) for a in aliases)

    for _, aliases in KNOWN_PEOPLE.items():
        aliases_norm = {_norm(a) for a in aliases}

        if aliases_norm & target_aliases:
            continue

        if any(alias in filename_norm for alias in aliases_norm):
            return True

    for _, aliases in KNOWN_PEOPLE.items():
        aliases_norm = {_norm(a) for a in aliases}

        if aliases_norm & target_aliases:
            continue

        has_other_person = any(alias in combined for alias in aliases_norm)
        has_target_person = any(alias in combined for alias in target_aliases)

        if has_other_person and not has_target_person:
            return True

    return False


def _matches_scope(metadata: dict, source_scope: str | None) -> bool:
    if not source_scope:
        return True

    source = _norm(metadata.get("source", ""))
    source_type = _norm(metadata.get("source_type", ""))
    content_type = _norm(metadata.get("content_type", ""))

    real_source = source_type or source

    if source_scope == "drive":
        return real_source == "drive" or source == "drive" or source.startswith("drive_")

    if source_scope == "gmail":
        return (
            real_source in ["gmail_email", "gmail_attachment"]
            or source in ["gmail_email", "gmail_attachment"]
            or content_type in ["email", "attachment"]
        )

    if source_scope == "gmail_email":
        return real_source == "gmail_email" or source == "gmail_email" or content_type == "email"

    if source_scope == "gmail_attachment":
        return real_source == "gmail_attachment" or source == "gmail_attachment" or content_type == "attachment"

    return True


def _extract_topic_terms(question: str, source_scope: str | None) -> list[str]:
    if not source_scope:
        return []

    q = _norm(question)
    noise = [
        "cherche", "chercher", "recherche", "rechercher",
        "dans", "mes", "mon", "ma", "les", "des", "de", "du",
        "emails", "email", "mails", "mail", "gmail",
        "drive", "google", "documents", "document",
        "piece", "jointe", "pièce", "fichier", "joint",
        "sur", "concernant", "a propos", "à propos"
    ]

    words = re.findall(r"[a-zA-ZÀ-ÿ0-9]+", q)
    terms = []

    for w in words:
        w = _norm(w)
        if w in noise:
            continue
        if len(w) >= 4:
            terms.append(w)

    return list(dict.fromkeys(terms))


def _matches_topic(text: str, filename: str, metadata: dict, topic_terms: list[str]) -> bool:
    if not topic_terms:
        return True

    combined = _norm(
        f"{filename} "
        f"{text} "
        f"{metadata.get('subject', '')} "
        f"{metadata.get('parent_email_subject', '')}"
    )

    for term in topic_terms:
        if term in combined:
            return True
        if len(term) > 5 and term[:-1] in combined:
            return True

    return False


def _is_candidate_question(question: str) -> bool:
    q = _norm(question)
    return any(k in q for k in [
        "cv", "stage", "pfe", "candidat", "candidature",
        "contact", "email", "mail", "téléphone", "telephone",
        "numéro", "numero", "linkedin", "github",
        "compétence", "competence", "formation",
        "expérience", "experience", "parcours",
        "technologie", "python", "ia", "data"
    ])


def _main_person_label(person: str) -> str:
    person_norm = _norm(person)
    aliases = KNOWN_PEOPLE.get(person_norm, [person_norm])

    if "oualid" in aliases:
        return "Oualid Boutayeb"
    if "soukayna" in aliases:
        return "Soukayna Betahi"
    if "souhaila" in aliases:
        return "Souhaila Belaidi"

    return person.strip()


def _build_queries(
    question: str,
    target_people: list,
    target_file: str | None,
    target_company: str | None = None
):
    """
    Version optimisée :
    - max 3-5 requêtes pour éviter de saturer Chroma Cloud.
    - garde les mêmes intentions : personne, entreprise, fichier, comparaison.
    """
    queries = []

    q = question.strip()
    if q:
        queries.append(q)

    if target_company:
        if target_company == "x_y":
            queries += [
                "Entreprise X",
                "Entreprise Y",
                "Entreprise X Entreprise Y comparaison",
                "Plan Business Entreprise X Entreprise Y",
                "Convention Entreprise X Entreprise Y",
            ]
        elif target_company == "x":
            queries += [
                "Entreprise X",
                "Plan Business Entreprise X",
                "Convention Entreprise X",
                "Projet Phoenix Entreprise X",
            ]
        elif target_company == "y":
            queries += [
                "Entreprise Y",
                "Plan Business Entreprise Y",
                "Convention Entreprise Y",
                "Onboarding Entreprise Y",
            ]

    if target_file:
        queries.append(target_file)
        queries.append(f"{target_file} {question}")

    if target_people:
        people_labels = [_main_person_label(p) for p in target_people]
        is_compare = len(people_labels) >= 2

        if is_compare:
            for p in people_labels[:2]:
                queries.append(p)
                queries.append(f"CV {p}")
            queries.append(" ".join(people_labels[:2]))
        else:
            p = people_labels[0]
            queries += [
                p,
                f"CV {p}",
                f"{p} téléphone email linkedin github formation compétences expérience",
            ]

    if not target_company and not target_people and not target_file:
        queries.append(question)

    queries = [x.strip() for x in queries if x and x.strip()]
    queries = list(dict.fromkeys(queries))

    return queries[:3]


def _query_collection(collection, embedding_fn, queries, n_results):
    all_results = {}

    for q in queries:
        try:
            query_embedding = embedding_fn([q])[0]

            results = collection.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                include=["documents", "metadatas", "distances"]
            )

            if not results.get("documents"):
                continue

            for i in range(len(results["documents"][0])):
                doc_id = results["ids"][0][i]
                text = results["documents"][0][i]
                metadata = results["metadatas"][0][i] or {}
                distance = results["distances"][0][i]

                score = round(1 - distance, 3)

                if doc_id not in all_results or score > all_results[doc_id]["score"]:
                    all_results[doc_id] = {
                        "text": text,
                        "metadata": metadata,
                        "score": score
                    }

        except Exception as e:
            logger.error(f"Erreur requête Chroma '{q}' : {e}")

    return list(all_results.values())


def _person_key_for_chunk(chunk: dict, target_people: list) -> str | None:
    md = chunk.get("metadata", {}) or {}
    filename = md.get("filename", "")
    text = chunk.get("text", "")
    combined = _norm(f"{filename} {text}")

    for person in target_people:
        person_norm = _norm(person)
        aliases = KNOWN_PEOPLE.get(person_norm, [person_norm])

        if any(_norm(alias) in combined for alias in aliases):
            if "soukayna" in aliases:
                return "soukayna"
            if "oualid" in aliases:
                return "oualid"
            return person_norm

    return None


def _score_chunk(chunk: dict, question: str, target_people: list, target_company: str | None = None):
    metadata = chunk.get("metadata", {}) or {}
    filename = metadata.get("filename", "")
    text = chunk.get("text", "")
    source = _norm(metadata.get("source", ""))
    source_type = _norm(metadata.get("source_type", ""))
    content_type = _norm(metadata.get("content_type", ""))
    real_source = source_type or source

    score = float(chunk.get("score", 0))
    combined = _norm(f"{filename} {text}")

    if target_company and _matches_company(text, filename, target_company):
        score += 0.45

    if real_source == "gmail_attachment" or content_type == "attachment":
        score += 0.12

    if real_source == "gmail_email" or content_type == "email":
        score += 0.08

    if real_source == "drive":
        score += 0.08

    if any(k in _norm(filename) for k in ["cv", "resume", "stage"]):
        score += 0.10

    if target_people and _matches_people(text, filename, target_people):
        score += 0.20

    for person in target_people:
        aliases = KNOWN_PEOPLE.get(_norm(person), [_norm(person)])
        if any(alias in _norm(filename) for alias in aliases):
            score += 0.35
        if any(alias in combined for alias in aliases):
            score += 0.12

    if _is_sender_question(question) and target_people and _sender_matches(metadata, target_people):
        score += 0.35

    if any(k in combined for k in [
        "compétence", "competence", "formation", "expérience", "experience",
        "professionnelle", "professionnel", "intern", "stage",
        "episteme", "chu", "préfecture", "prefecture",
        "python", "tensorflow", "pytorch", "linkedin", "@", "+212",
        "téléphone", "telephone"
    ]):
        score += 0.08

    if any(k in _norm(question) for k in ["expérience", "experience", "stage", "pro"]):
        if any(k in combined for k in [
            "expérience professionnelle", "experience professionnelle",
            "episteme", "chu", "préfecture", "prefecture",
            "intern", "stage"
        ]):
            score += 0.30

    if _is_candidate_question(question):
        if real_source not in ["gmail_attachment", "gmail_email"] and "cv" not in _norm(filename):
            score -= 0.10

    return round(score, 3)


def _ensure_people_comparison_coverage(chunks: list[dict], target_people: list) -> list[dict]:
    if not chunks or len(target_people) < 2:
        return chunks

    best_by_person = {}

    for chunk in chunks:
        key = _person_key_for_chunk(chunk, target_people)
        if not key:
            continue

        if key not in best_by_person or chunk.get("score", 0) > best_by_person[key].get("score", 0):
            best_by_person[key] = chunk

    priority = list(best_by_person.values())

    seen = set()
    final = []

    for chunk in priority + chunks:
        md = chunk.get("metadata", {}) or {}
        unique = (
            md.get("gmail_id")
            or md.get("drive_id")
            or md.get("filename")
            or md.get("source")
            or id(chunk)
        )

        text_key = f"{unique}_{chunk.get('text', '')[:40]}"

        if text_key in seen:
            continue

        seen.add(text_key)
        final.append(chunk)

    return final


def _dedupe_chunks(chunks: list[dict]) -> list[dict]:
    seen = set()
    final = []

    for c in chunks:
        md = c.get("metadata", {}) or {}
        key = (
            md.get("filename", "")
            + "_"
            + str(md.get("chunk_index", ""))
            + "_"
            + c.get("text", "")[:80]
        )

        if key in seen:
            continue

        seen.add(key)
        final.append(c)

    return final


def retriever_node(state: dict) -> dict:
    t0 = time.time()

    question = state.get("search_query") or state["question"]
    original_question = state.get("question", question)
    attempts = state.get("retrieval_attempts", 0)
    target_people = state.get("target_people", []) or []
    target_file = state.get("target_file")
    target_company = state.get("target_company")
    source_scope = state.get("source_scope")
    topic_terms = _extract_topic_terms(original_question, source_scope)

    is_compare_people = _is_people_comparison(original_question, target_people)

    logger.info(f"Retriever — Tentative {attempts + 1}")
    logger.info(f"Retriever — Question: {question}")
    logger.info(
        f"Retriever — People: {target_people}, Company: {target_company}, "
        f"File: {target_file}, Scope: {source_scope}, ComparePeople={is_compare_people}"
    )

    collection = get_collection()
    embedding_fn = get_embedding_fn()

    queries = _build_queries(question, target_people, target_file, target_company)

    logger.warning("========== RETRIEVER DEBUG ==========")
    logger.warning(f"ORIGINAL QUESTION = {original_question}")
    logger.warning(f"SEARCH QUESTION   = {question}")
    logger.warning(f"TARGET PEOPLE     = {target_people}")
    logger.warning(f"TARGET COMPANY    = {target_company}")
    logger.warning(f"TARGET FILE       = {target_file}")
    logger.warning(f"SOURCE SCOPE      = {source_scope}")
    logger.warning(f"COMPARE PEOPLE    = {is_compare_people}")
    logger.warning(f"QUERIES           = {queries}")
    logger.warning("=====================================")

    raw_chunks = _query_collection(
        collection=collection,
        embedding_fn=embedding_fn,
        queries=queries,
        n_results=6 if attempts == 0 else 10
    )

    filtered_chunks = []

    for chunk in raw_chunks:
        metadata = chunk.get("metadata", {}) or {}
        filename = metadata.get("filename", "")
        text = chunk.get("text", "")

        if target_file and not _matches_file(filename, target_file):
            continue

        if target_company and not _matches_company(text, filename, target_company):
            logger.info(f"Retriever reject wrong company: {filename}")
            continue

        if source_scope and not _matches_scope(metadata, source_scope):
            continue

        if source_scope and topic_terms and not _matches_topic(text, filename, metadata, topic_terms):
            logger.info(f"Retriever reject wrong topic: {filename} | terms={topic_terms}")
            continue

        if _is_sender_question(original_question) and target_people:
            if not _sender_matches(metadata, target_people):
                continue

        elif target_people and not _matches_people(text, filename, target_people):
            continue

        if (
            not is_compare_people
            and target_people
            and _mentions_other_known_person(text, filename, target_people)
        ):
            logger.info(f"Retriever reject other person: {filename}")
            continue

        chunk["score"] = _score_chunk(chunk, question, target_people, target_company)

        if chunk["score"] >= 0.20:
            filtered_chunks.append(chunk)

    if not filtered_chunks and (target_file or source_scope):
        logger.warning(
            "Retriever fallback → aucun résultat avec filtres, "
            "relance sans target_file/source_scope"
        )

        new_state = {
            **state,
            "target_file": None,
            "source_scope": None,
            "retrieval_attempts": attempts,
        }
        logger.warning(f"TIME retriever_node = {time.time() - t0:.2f}s")
        return retriever_node(new_state)

    filtered_chunks = sorted(filtered_chunks, key=lambda x: x["score"], reverse=True)
    filtered_chunks = _dedupe_chunks(filtered_chunks)

    grouped = {}

    for chunk in filtered_chunks:
        fname = chunk.get("metadata", {}).get("filename", "unknown")
        grouped.setdefault(fname, [])

        if len(grouped[fname]) < (3 if is_compare_people else 2):
            grouped[fname].append(chunk)

    compact_chunks = []

    for group in grouped.values():
        compact_chunks.extend(group)

    compact_chunks = sorted(compact_chunks, key=lambda x: x["score"], reverse=True)

    if is_compare_people:
        compact_chunks = _ensure_people_comparison_coverage(compact_chunks, target_people)

    compact_chunks = compact_chunks[:8 if is_compare_people else 5]

    for c in compact_chunks:
        md = c.get("metadata", {}) or {}
        logger.info(
            f"Retriever keep: {md.get('filename')} | "
            f"source={md.get('source')} | score={c.get('score')}"
        )

    for i, chunk in enumerate(compact_chunks):
        logger.info("=" * 80)
        logger.info(f"CHUNK {i + 1}")
        logger.info(chunk.get("text", "")[:1200])

    logger.success(f"Retriever → {len(compact_chunks)} chunks récupérés")
    logger.warning(f"TIME retriever_node = {time.time() - t0:.2f}s")

    return {
        **state,
        "retrieved_chunks": compact_chunks,
        "retrieval_attempts": attempts + 1,
        "target_people": target_people,
        "target_file": target_file,
        "target_company": target_company,
        "source_scope": source_scope,
    }
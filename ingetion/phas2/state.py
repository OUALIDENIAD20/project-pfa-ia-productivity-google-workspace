from typing import TypedDict, List, Optional, Literal, Any


class RAGState(TypedDict):
    question: str
    history: Optional[List[dict]]
    context: Optional[dict]

    question_type: Optional[Literal[
        "text", "table", "image", "mixed", "small_talk", "structured_query"
    ]]

    structured_intent: Optional[str]
    structured_data: Optional[Any]

    target_file: Optional[str]
    target_people: Optional[List[str]]
    target_company: Optional[str]

    search_query: Optional[str]
    needs_rag: Optional[bool]

    source_scope: Optional[str]
    parent_email_subject: Optional[str]
    gmail_id: Optional[str]
    drive_id: Optional[str]

    retrieved_chunks: Optional[List[dict]]
    retrieval_attempts: int

    relevant_chunks: Optional[List[dict]]
    is_relevant: Optional[bool]

    answer: Optional[str]
    sources: Optional[List[dict]]
    confidence: Optional[float]
    original_language: Optional[str]
    original_question: Optional[str]
    answer_language: Optional[str]
    comparison_mode: Optional[bool]
    comparison_type: Optional[str]
    comparison_entities: Optional[List[str]]
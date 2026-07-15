from langgraph.graph import StateGraph, END
from loguru import logger
import time
from .state import RAGState
from .nodes.router import router_node
from .nodes.retriever import retriever_node
from .nodes.grader import grader_node
from .nodes.generator import generator_node
from .nodes.structured import structured_node
from .nodes.general import general_node

def after_router(state: dict) -> str:
    if state.get("question_type") == "structured_query":
        logger.info("Décision → structured query")
        return "structured"
    if state.get("structured_intent") == "general_llm":
     logger.info("Décision → general LLM")
     return "general"
    if state.get("needs_rag") is False:
        logger.info("Décision → réponse directe sans RAG")
        return "direct"
    

    return "retrieve"


def should_retry(state: dict) -> str:
    is_relevant = state.get("is_relevant", False)
    attempts = state.get("retrieval_attempts", 0)

    if is_relevant:
        logger.info("Décision → génération")
        return "generate"

    if attempts < 2:
        logger.info(f"Décision → retry (tentative {attempts})")
        return "retry"

    logger.warning("Décision → génération forcée")
    return "generate"


def build_graph() -> StateGraph:
    graph = StateGraph(RAGState)

    graph.add_node("router", router_node)
    graph.add_node("retriever", retriever_node)
    graph.add_node("grader", grader_node)
    graph.add_node("generator", generator_node)
    graph.add_node("structured", structured_node)
    graph.add_node("general", general_node)

    graph.set_entry_point("router")

    graph.add_conditional_edges(
        "router",
        after_router,
        {
            "direct": END,
            "structured": "structured",
            "retrieve": "retriever",
            "general": "general",
        }
    )

    graph.add_edge("structured", END)
    graph.add_edge("retriever", "grader")
    graph.add_edge("general", END)

    graph.add_conditional_edges(
        "grader",
        should_retry,
        {
            "generate": "generator",
            "retry": "retriever",
        }
    )

    graph.add_edge("generator", END)

    return graph.compile()


rag_graph = build_graph()


def ask(question: str, filters: dict = None, history: list = None, context: dict = None) -> dict:
    logger.info(f"Question reçue : {question}")

    from phas2.nodes.language import (
        detect_language,
        translate_question_to_french,
    )

    original_language = detect_language(question)
    original_question = question

    working_question = question
    if original_language == "en":
        working_question = translate_question_to_french(question)
        logger.info(f"Question traduite EN→FR : {working_question}")

    initial_state = {
        "question": working_question,
        "original_language": original_language,
        "original_question": original_question,
        "answer_language": "English" if original_language == "en" else "French",
        "question_type": None,
        "structured_intent": None,
        "structured_data": None,
        "target_file": None,
        "target_people": [],
        "target_company": None,
        "search_query": working_question,
        "needs_rag": True,
        "source_scope": None,
        "parent_email_subject": None,
        "gmail_id": None,
        "drive_id": None,
        "context": context or {},
        "retrieved_chunks": None,
        "retrieval_attempts": 0,
        "relevant_chunks": None,
        "is_relevant": None,
        "answer": None,
        "sources": None,
        "confidence": None,
        "history": history or [],
        "comparison_mode": False,
"comparison_type": None,
"comparison_entities": [],
    }

    final_state = rag_graph.invoke(initial_state)

    answer = final_state.get("answer") or "Information introuvable dans les documents."

    return {
        "answer": answer,
        "sources": final_state.get("sources") or [],
        "confidence": final_state.get("confidence") or 0.0,
        "type_detected": final_state.get("question_type"),
    }
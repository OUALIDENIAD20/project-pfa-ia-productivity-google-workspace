import os
from datetime import datetime
from loguru import logger
from openai import OpenAI


client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=os.getenv("OPENROUTER_API_KEY"),
)


def general_node(state: dict) -> dict:
    logger.warning("GENERAL_NODE APPELÉ — OpenRouter GPT-4o-mini")

    question = state.get("original_question") or state.get("question", "")
    answer_language = state.get("answer_language", "French")
    now = datetime.now()
    system_prompt = f"""
You are a helpful AI assistant.

Rules:

- Answer ONLY in {answer_language}.
- Never mention documents, Gmail, Google Drive or RAG.
- Answer using your own knowledge.
- If the user asks today's date or current time, use this system time:
{now.strftime("%Y-%m-%d %H:%M:%S")}

Keep answers concise unless the user asks for details.
"""

    try:

        response = client.chat.completions.create(
            model="openai/gpt-4o-mini",
            temperature=0.2,
            messages=[
                {
                    "role": "system",
                    "content": system_prompt,
                },
                {
                    "role": "user",
                    "content": question,
                },
            ],
        )

        answer = response.choices[0].message.content.strip()

        return {
            **state,
            "answer": answer,
            "sources": [],
            "confidence": 1.0,
        }

    except Exception as e:
        logger.exception(e)

        return {
            **state,
            "answer": "Une erreur est survenue.",
            "sources": [],
            "confidence": 0.0,
        }
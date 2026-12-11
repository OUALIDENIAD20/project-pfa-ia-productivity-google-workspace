# 🤖 AI-Powered Productivity Assistant for Google Workspace
 
An intelligent AI assistant that connects to **Gmail, Google Drive, Google Calendar and Google Tasks** to help users find information and automate everyday productivity tasks.
 
**Status:** ✅ Completed
 
## ✨ Features
 
- One assistant for Gmail, Drive, Calendar and Tasks
- Retrieval-Augmented Generation (RAG) to ground answers in the user's data
- Agent workflow orchestrated with LangGraph
- Web interface built with React
 
## 🛠️ Tech Stack
 
| Layer | Technologies |
|---|---|
| Backend | Python, FastAPI |
| Frontend | React, Vite |
| Orchestration | LangChain, LangGraph |
| LLM | Llama 3.1 (Groq API) |
| RAG | ChromaDB, sentence-transformers |
| Integrations | Google Workspace APIs |
 
## 📁 Project Structure
 
```
ai-productivity-assistant/
├── backend/     # FastAPI backend
├── frontend/    # React frontend
├── docs/        # Documentation
└── scripts/     # Utility scripts
```
 
## 🚀 Quick Start
 
### Prerequisites
 
- Python and Node.js
- A Groq API key
- A Google Cloud project with the Gmail, Drive, Calendar and Tasks APIs enabled, and OAuth credentials
 
> Store keys and credentials locally (e.g. in `.env`) and never commit them.
 
### Backend
 
```bash
cd backend
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn src.main:app --reload
```
 
### Frontend
 
```bash
cd frontend
npm install
npm run dev
```
 
## 👥 Contributors
 
- **Soukayna Betahi** 
- **Souhaila Belaidi**
- **Oualid Boutayeb**
 
**Supervisor:** Prof. Wassim Khiati
 
*PFA project, ENIAD (École Nationale de l'Intelligence Artificielle et du Digital), Oujda.*
 

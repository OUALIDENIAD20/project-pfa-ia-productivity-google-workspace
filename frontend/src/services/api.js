import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

// ─────────────────────────────────────────────
// RAG
// ─────────────────────────────────────────────
export async function askRag(
  question,
  userId = "test_user",
  history = [],
  context = {}
) {
  try {
    const res = await axios.post(`${API_URL}/ask`, {
      question,
      user_id: userId,
      history,
      context,
    });
    return res.data;
  } catch (error) {
    console.error("Erreur askRag :", error);
    throw error;
  }
}
// ─────────────────────────────────────────────
// HEALTH
// ─────────────────────────────────────────────
export async function healthCheck() {
  try {
    const res = await axios.get(`${API_URL}/health`);
    return res.data;
  } catch (error) {
    console.error("Erreur healthCheck :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// INGEST FILE
// ─────────────────────────────────────────────
export async function ingestFile(file, metadata = {}) {
  try {
    const formData = new FormData();
    formData.append("file", file);
    Object.entries(metadata).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        formData.append(key, value);
      }
    });
    const res = await axios.post(`${API_URL}/ingest`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  } catch (error) {
    console.error("Erreur ingestFile :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – liste des emails
// ─────────────────────────────────────────────
export async function getGmailEmails(maxResults = 20, query = "") {
  try {
    const res = await axios.get(`${API_URL}/gmail/emails`, {
      params: {
        max_results: maxResults,
        ...(query ? { query } : {}),
      },
    });
    const data = res.data;
    if (Array.isArray(data)) {
      return { emails: data };
    }
    return data;
  } catch (error) {
    console.error("Erreur getGmailEmails :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – détail d'un email
// ─────────────────────────────────────────────
export async function getGmailEmailDetail(messageId) {
  try {
    const res = await axios.get(`${API_URL}/gmail/emails/${messageId}`);
    const data = res.data;
    if (data && !data.email) {
      return { email: data };
    }
    return data;
  } catch (error) {
    console.error("Erreur getGmailEmailDetail :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – résumé IA
// ─────────────────────────────────────────────
export async function summarizeGmailEmail(messageId) {
  try {
    const res = await axios.post(
      `${API_URL}/gmail/emails/${messageId}/summarize`
    );
    return res.data;
  } catch (error) {
    console.error("Erreur summarizeGmailEmail :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – suggestion de réponse
// ─────────────────────────────────────────────
export async function suggestGmailEmailReply(messageId) {
  try {
    const res = await axios.post(
      `${API_URL}/gmail/emails/${messageId}/suggest-reply`
    );
    return res.data;
  } catch (error) {
    console.error("Erreur suggestGmailEmailReply :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – extraction de tâches
// ─────────────────────────────────────────────
export async function extractTasksFromEmail(messageId) {
  try {
    const res = await axios.post(
      `${API_URL}/gmail/emails/${messageId}/extract-tasks`
    );
    return res.data;
  } catch (error) {
    console.error("Erreur extractTasksFromEmail :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – confirmation ajout tâche(s) à Google Tasks
// ─────────────────────────────────────────────
export async function confirmAddTasksToGoogleTasks(tasks) {
  try {
    const res = await axios.post(`${API_URL}/gmail/tasks/confirm`, { tasks });
    return res.data;
  } catch (error) {
    console.error("Erreur confirmAddTasksToGoogleTasks :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – extraction d'événements
// ─────────────────────────────────────────────
export async function extractEventsFromEmail(messageId) {
  try {
    const res = await axios.post(
      `${API_URL}/gmail/emails/${messageId}/extract-events`
    );
    return res.data;
  } catch (error) {
    console.error("Erreur extractEventsFromEmail :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – confirmation ajout événement(s) au Calendrier
// ─────────────────────────────────────────────
export async function confirmAddEventsToCalendar(events) {
  try {
    const res = await axios.post(`${API_URL}/gmail/events/confirm`, { events });
    return res.data;
  } catch (error) {
    console.error("Erreur confirmAddEventsToCalendar :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – ajouter à la mémoire RAG
// ─────────────────────────────────────────────
export async function addGmailEmailToMemory(messageId, userId = "test_user") {
  try {
    const res = await axios.post(
      `${API_URL}/gmail/emails/${messageId}/add-to-memory`,
      { user_id: userId }
    );
    return res.data;
  } catch (error) {
    console.error("Erreur addGmailEmailToMemory :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GMAIL – Marquer comme lu
// Note: endpoint optionnel, fallback gracieux si non disponible
// ─────────────────────────────────────────────
export async function markGmailEmailAsRead(messageId) {
  try {
    const res = await axios.post(`${API_URL}/gmail/emails/${messageId}/read`);
    return { success: true, data: res.data };
  } catch (error) {
    if (
      error.response &&
      (error.response.status === 404 || error.response.status === 405)
    ) {
      console.warn("L'endpoint markAsRead n'est pas encore implémenté côté serveur (TODO).");
      return { success: false, reason: "endpoint_unavailable" };
    }
    console.error("Erreur markGmailEmailAsRead :", error);
    return { success: false, reason: "error" };
  }
}

// ─────────────────────────────────────────────
// GMAIL – envoyer un email
// Note: endpoint optionnel, fallback gracieux si non disponible
// ─────────────────────────────────────────────
export async function sendGmailEmail(to, subject, body) {
  try {
    const res = await axios.post(`${API_URL}/gmail/send`, {
      to,
      subject,
      body,
    });
    return { success: true, data: res.data };
  } catch (error) {
    // Endpoint non disponible → signaler au caller pour fallback mailto:
    if (
      error.response &&
      (error.response.status === 404 || error.response.status === 405)
    ) {
      return { success: false, reason: "endpoint_unavailable" };
    }
    console.error("Erreur sendGmailEmail :", error);
    return { success: false, reason: "error" };
  }
}

// ─────────────────────────────────────────────
// EXPORT DEFAULT (rétrocompatibilité)
// ─────────────────────────────────────────────
export default {
  askRag,
  healthCheck,
  ingestFile,
  getGmailEmails,
  getGmailEmailDetail,
  summarizeGmailEmail,
  suggestGmailEmailReply,
  extractTasksFromEmail,
  confirmAddTasksToGoogleTasks,
  extractEventsFromEmail,
  confirmAddEventsToCalendar,
  addGmailEmailToMemory,
  sendGmailEmail,
  markGmailEmailAsRead,
};

// ─────────────────────────────────────────────
// GOOGLE CALENDAR – liste des événements
// ─────────────────────────────────────────────
export async function getCalendarEvents(timeMin, timeMax, maxResults = 50) {
  try {
    const res = await axios.get(`${API_URL}/calendar/events`, {
      params: {
        time_min: timeMin,
        time_max: timeMax,
        max_results: maxResults,
      },
    });
    return res.data; // { events: [...] }
  } catch (error) {
    console.error("Erreur getCalendarEvents :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GOOGLE CALENDAR – créer un événement
// ─────────────────────────────────────────────
export async function createCalendarEvent(event) {
  try {
    const res = await axios.post(`${API_URL}/calendar/events`, event);
    return res.data;
  } catch (error) {
    console.error("Erreur createCalendarEvent :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GOOGLE CALENDAR – modifier un événement
// ─────────────────────────────────────────────
export async function updateCalendarEvent(eventId, event) {
  try {
    const res = await axios.put(`${API_URL}/calendar/events/${eventId}`, event);
    return res.data;
  } catch (error) {
    console.error("Erreur updateCalendarEvent :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GOOGLE CALENDAR – supprimer un événement
// ─────────────────────────────────────────────
export async function deleteCalendarEvent(eventId) {
  try {
    const res = await axios.delete(`${API_URL}/calendar/events/${eventId}`);
    return res.data;
  } catch (error) {
    console.error("Erreur deleteCalendarEvent :", error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// GOOGLE CALENDAR – statut de connexion
// ─────────────────────────────────────────────
export async function getCalendarStatus() {
  try {
    const res = await axios.get(`${API_URL}/calendar/status`);
    return res.data; // { connected: true/false }
  } catch (error) {
    return { connected: false };
  }
}

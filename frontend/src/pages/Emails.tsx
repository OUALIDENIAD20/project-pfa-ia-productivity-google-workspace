import { useEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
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
} from "../services/api";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

// ─── Types ────────────────────────────────────────────────────────────────────

type GmailEmail = {
  id: string;
  thread_id?: string;
  subject: string;
  sender: string;
  date: string;
  snippet: string;
};

type EmailAttachment = {
  filename: string;
  mime_type?: string;
  attachment_id?: string;
  size?: number;
};

type EmailDetail = {
  id: string;
  thread_id?: string;
  subject: string;
  sender: string;
  date: string;
  snippet?: string;
  body?: string;
  attachments?: EmailAttachment[];
};

type ExtractedTask = {
  title: string;
  notes?: string;
  selected?: boolean;
};

type ExtractedEvent = {
  title: string;
  start: string;
  end?: string;
  location?: string;
  description?: string;
  selected?: boolean;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: { filename?: string; source?: string }[];
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function senderName(sender: string) {
  if (!sender) return "Inconnu";
  const match = sender.match(/^(.*?)\s*</);
  return match ? match[1].trim() || "Inconnu" : sender;
}

function senderEmail(sender: string) {
  if (!sender) return "";
  const match = sender.match(/<([^>]+)>/);
  return match ? match[1] : sender;
}

function firstLetter(sender: string) {
  return senderName(sender).charAt(0).toUpperCase() || "U";
}

function formatDate(dateString: string) {
  if (!dateString) return "";
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return dateString;
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isHtml(content: string) {
  return /<\/?[a-z][\s\S]*>/i.test(content);
}

function formatBytes(size?: number) {
  if (!size || size <= 0) return "";
  if (size < 1024) return `${size} o`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} Ko`;
  return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
}

function cleanEmailBody(body: string) {
  if (!body) return "";
  const normalized = body.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const half = Math.floor(normalized.length / 2);
  const first = normalized.slice(0, half).trim();
  const second = normalized.slice(half).trim();
  if (first && second && first.slice(0, 120) === second.slice(0, 120)) {
    return first;
  }
  return normalized;
}

function attachmentIcon(mimeType?: string, filename = "") {
  const name = filename.toLowerCase();
  const mime = (mimeType || "").toLowerCase();
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "📕";
  if (mime.includes("word") || name.endsWith(".docx") || name.endsWith(".doc")) return "📘";
  if (
    mime.includes("excel") ||
    name.endsWith(".xlsx") ||
    name.endsWith(".xls") ||
    name.endsWith(".csv")
  )
    return "📗";
  if (mime.includes("image") || /\.(jpg|jpeg|png|webp)$/i.test(name)) return "🖼️";
  return "📎";
}

function getAttachmentUrl(emailId: string, attachment: EmailAttachment) {
  if (!attachment.attachment_id) return "";
  const filename = encodeURIComponent(attachment.filename || "attachment");
  return `${API_URL}/gmail/emails/${emailId}/attachments/${attachment.attachment_id}?filename=${filename}`;
}

// ─── SVG Icons ────────────────────────────────────────────────────────────────

const IconSend = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
    <path d="M3.105 2.289a.75.75 0 00-.826.95l1.414 4.925A1.5 1.5 0 005.135 9.25h6.115a.75.75 0 010 1.5H5.135a1.5 1.5 0 00-1.442 1.086l-1.414 4.926a.75.75 0 00.826.95 28.896 28.896 0 0015.293-7.154.75.75 0 000-1.115A28.897 28.897 0 003.105 2.289z" />
  </svg>
);

const IconPencil = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
    <path d="M2.695 14.763l-1.262 3.154a.5.5 0 00.65.65l3.155-1.262a4 4 0 001.343-.885L17.5 5.5a2.121 2.121 0 00-3-3L3.58 13.42a4 4 0 00-.885 1.343z" />
  </svg>
);

const IconX = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
    <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
  </svg>
);

const IconRefresh = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
    <path
      fillRule="evenodd"
      d="M15.312 11.424a5.5 5.5 0 01-9.201 2.466l-.312-.311h2.433a.75.75 0 000-1.5H3.989a.75.75 0 00-.75.75v4.242a.75.75 0 001.5 0v-2.43l.31.31a7 7 0 0011.712-3.138.75.75 0 00-1.449-.389zm1.23-3.723a.75.75 0 00.219-.53V2.929a.75.75 0 00-1.5 0V5.36l-.31-.31A7 7 0 003.239 8.188a.75.75 0 101.448.389A5.5 5.5 0 0113.89 6.11l.311.31h-2.432a.75.75 0 000 1.5h4.243a.75.75 0 00.53-.219z"
      clipRule="evenodd"
    />
  </svg>
);

const IconArrowUp = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
    <path
      fillRule="evenodd"
      d="M10 17a.75.75 0 01-.75-.75V5.612L5.29 9.77a.75.75 0 01-1.08-1.04l5.25-5.5a.75.75 0 011.08 0l5.25 5.5a.75.75 0 11-1.08 1.04l-3.96-4.158V16.25A.75.75 0 0110 17z"
      clipRule="evenodd"
    />
  </svg>
);

// ─── Task Validation Modal ────────────────────────────────────────────────────

function TaskValidationModal({
  tasks,
  onConfirm,
  onCancel,
}: {
  tasks: ExtractedTask[];
  onConfirm: (selected: ExtractedTask[]) => void;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<ExtractedTask[]>(
    tasks.map((t) => ({ ...t, selected: true }))
  );
  const toggle = (idx: number) =>
    setItems((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, selected: !t.selected } : t))
    );
  const confirmed = items.filter((t) => t.selected);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        <div className="bg-gradient-to-r from-[#1a3557] to-[#234b7a] px-7 py-5">
          <h2 className="text-xl font-bold text-white">Tâches détectées</h2>
          <p className="text-blue-200 text-sm mt-1">
            Sélectionnez les tâches à ajouter à votre agenda
          </p>
        </div>
        <div className="px-7 py-5 space-y-3 max-h-72 overflow-y-auto">
          {items.map((task, idx) => (
            <label
              key={idx}
              className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                task.selected
                  ? "border-[#1a3557] bg-blue-50"
                  : "border-slate-100 bg-white hover:border-slate-200"
              }`}
            >
              <input
                type="checkbox"
                checked={task.selected}
                onChange={() => toggle(idx)}
                className="mt-1 h-4 w-4 shrink-0 accent-[#1a3557]"
              />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 text-sm leading-snug">{task.title}</p>
                {task.notes && <p className="text-xs text-slate-500 mt-1">{task.notes}</p>}
              </div>
            </label>
          ))}
        </div>
        <div className="px-7 py-5 border-t border-slate-100 flex items-center justify-between gap-3">
          <span className="text-sm text-slate-500">{confirmed.length} tâche(s) sélectionnée(s)</span>
          <div className="flex gap-3">
            <button
              onClick={onCancel}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={() => onConfirm(confirmed)}
              disabled={confirmed.length === 0}
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-[#1a3557] text-white hover:bg-[#112540] disabled:opacity-50 transition-colors"
            >
              Ajouter les tâches ✓
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Event Validation Modal ───────────────────────────────────────────────────

function EventValidationModal({
  events,
  onConfirm,
  onCancel,
}: {
  events: ExtractedEvent[];
  onConfirm: (selected: ExtractedEvent[]) => void;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<ExtractedEvent[]>(
    events.map((e) => ({ ...e, selected: true }))
  );
  const toggle = (idx: number) =>
    setItems((prev) =>
      prev.map((e, i) => (i === idx ? { ...e, selected: !e.selected } : e))
    );
  const confirmed = items.filter((e) => e.selected);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-7 py-5">
          <h2 className="text-xl font-bold text-white">Événements détectés</h2>
          <p className="text-emerald-100 text-sm mt-1">
            Sélectionnez les événements à ajouter à votre agenda
          </p>
        </div>
        <div className="px-7 py-5 space-y-3 max-h-72 overflow-y-auto">
          {items.map((event, idx) => (
            <label
              key={idx}
              className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                event.selected
                  ? "border-emerald-500 bg-emerald-50"
                  : "border-slate-100 bg-white hover:border-slate-200"
              }`}
            >
              <input
                type="checkbox"
                checked={event.selected}
                onChange={() => toggle(idx)}
                className="mt-1 accent-emerald-600 h-4 w-4 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 text-sm leading-snug">{event.title}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                  {event.start && (
                    <span className="text-xs text-slate-500">
                      🗓 {event.start}
                      {event.end ? ` → ${event.end}` : ""}
                    </span>
                  )}
                  {event.location && (
                    <span className="text-xs text-slate-500">📍 {event.location}</span>
                  )}
                </div>
                {event.description && (
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{event.description}</p>
                )}
              </div>
            </label>
          ))}
        </div>
        <div className="px-7 py-5 border-t border-slate-100 flex items-center justify-between gap-3">
          <span className="text-sm text-slate-500">
            {confirmed.length} événement(s) sélectionné(s)
          </span>
          <div className="flex gap-3">
            <button
              onClick={onCancel}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={() => onConfirm(confirmed)}
              disabled={confirmed.length === 0}
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              Ajouter au calendrier ✓
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Compose Modal ────────────────────────────────────────────────────────────

function ComposeModal({ onClose }: { onClose: () => void }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (!to.trim() || !body.trim()) return;
    setSending(true);
    try {
      const result = await sendGmailEmail(to.trim(), subject.trim(), body.trim());
      if (result.success) {
        setSent(true);
        setTimeout(onClose, 1500);
      } else {
        alert("L'envoi d'email depuis l'application n'est pas encore activé côté serveur.");
        setSending(false);
      }
    } catch {
      alert("L'envoi d'email depuis l'application n'est pas encore activé côté serveur.");
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-xl mx-0 sm:mx-4 overflow-hidden animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#1a3557]">
          <div className="flex items-center gap-2.5">
            <IconPencil />
            <span className="text-white font-semibold text-sm">Nouveau message</span>
          </div>
          <button
            onClick={onClose}
            className="text-blue-200 hover:text-white transition-colors"
          >
            <IconX />
          </button>
        </div>

        {/* Fields */}
        <div className="divide-y divide-slate-100">
          <div className="flex items-center px-6 py-3 gap-3">
            <span className="text-xs font-semibold text-slate-400 w-14 shrink-0">À</span>
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="destinataire@exemple.com"
              className="flex-1 text-sm text-slate-800 outline-none placeholder:text-slate-300"
              type="email"
            />
          </div>
          <div className="flex items-center px-6 py-3 gap-3">
            <span className="text-xs font-semibold text-slate-400 w-14 shrink-0">Objet</span>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Sujet de votre email"
              className="flex-1 text-sm text-slate-800 outline-none placeholder:text-slate-300"
            />
          </div>
          <div className="px-6 pt-3 pb-2">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={9}
              placeholder="Rédigez votre message..."
              className="w-full resize-none text-sm text-slate-800 outline-none placeholder:text-slate-300 leading-7"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-t border-slate-100">
          <span className="text-[11px] text-slate-400">{body.length} caractères</span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-200 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={handleSend}
              disabled={sending || !to.trim() || !body.trim()}
              className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold bg-[#1a3557] text-white hover:bg-[#112540] disabled:opacity-50 transition-colors shadow-sm"
            >
              <IconSend />
              {sent ? "Envoyé !" : sending ? "Envoi..." : "Envoyer"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Reply Editor ─────────────────────────────────────────────────────────────

function ReplyEditor({
  initialContent,
  recipient,
  subject,
  onClose,
  onSent,
}: {
  initialContent: string;
  recipient: string;
  subject: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [body, setBody] = useState(initialContent);
  const [sending, setSending] = useState(false);

  const toEmail = (() => {
    const m = recipient.match(/<([^>]+)>/);
    return m ? m[1] : recipient;
  })();
  const toName = (() => {
    const m = recipient.match(/^(.*?)\s*</);
    return m ? m[1].trim() : recipient;
  })();

  const handleSend = async () => {
    setSending(true);
    try {
      const result = await sendGmailEmail(toEmail, "Re: " + subject, body);
      if (!result.success) {
        alert("L'envoi d'email depuis l'application n'est pas encore activé côté serveur.");
        setSending(false);
        return;
      }
      onSent();
    } catch {
      alert("L'envoi d'email depuis l'application n'est pas encore activé côté serveur.");
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col">
      {/* To / Subject info */}
      <div className="px-5 py-3 bg-white border-b border-slate-100 space-y-1.5">
        <div className="flex items-center gap-2 text-xs">
          <span className="w-12 text-slate-400 font-medium shrink-0">À :</span>
          <span className="flex items-center gap-1.5 bg-[#1a3557]/10 text-[#1a3557] rounded-full px-2.5 py-0.5 font-medium truncate max-w-full">
            {toName || toEmail}
            {toName && <span className="text-[#1a3557]/60 font-normal truncate">· {toEmail}</span>}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="w-12 text-slate-400 font-medium shrink-0">Sujet :</span>
          <span className="text-slate-600 truncate">Re: {subject}</span>
        </div>
      </div>

      {/* Editable body */}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={10}
        className="w-full resize-none bg-white px-5 py-4 text-sm leading-7 text-slate-800 outline-none focus:bg-white border-b border-slate-100 placeholder:text-slate-400"
        placeholder="Rédigez votre réponse..."
      />

      {/* Actions */}
      <div className="flex items-center justify-between px-5 py-3 bg-white">
        <span className="text-[11px] text-slate-400">{body.length} caractères</span>
        <div className="flex items-center gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleSend}
            disabled={sending || !body.trim()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#1a3557] text-white hover:bg-[#112540] disabled:opacity-50 transition-colors shadow-sm"
          >
            <IconSend />
            {sending ? "Envoi..." : "Envoyer"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── RAG ChatBot ──────────────────────────────────────────────────────────────

const INITIAL_MESSAGE: ChatMessage = {
  role: "assistant",
  content: "Bonjour ! Sélectionnez un email et posez-moi vos questions à son sujet.",
};

const INITIAL_MESSAGE_WITH_EMAIL = (subject: string): ChatMessage => ({
  role: "assistant",
  content: `Email ouvert : ${subject}\nQue voulez-vous savoir ?`,
});

function RAGChatBot({ selectedEmail }: { selectedEmail: EmailDetail | null }) {
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevEmailId = useRef<string | null>(null);

  // Réinitialiser le chat à chaque changement d'email
  useEffect(() => {
    const currentId = selectedEmail?.id ?? null;
    if (currentId !== prevEmailId.current) {
      prevEmailId.current = currentId;
      setInput("");
      setLoading(false);
      if (selectedEmail) {
        setMessages([INITIAL_MESSAGE_WITH_EMAIL(selectedEmail.subject || "Sans sujet")]);
      } else {
        setMessages([INITIAL_MESSAGE]);
      }
    }
  }, [selectedEmail?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setInput("");
    setLoading(true);

    try {
      const history = messages
        .filter((m) => {
          if (!m.content) return false;
          if (m.role === "user") return true;
          // Exclure les messages d'accueil système de l'assistant
          return (
            !m.content.startsWith("Bonjour !") &&
            !m.content.startsWith("Email ouvert :") &&
            !m.content.startsWith("Sélectionnez un email")
          );
        })
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch(`${API_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          user_id: "default_user",
          filters: {},
          history,
          context: selectedEmail
            ? {
                page: "emails",
                selected_email_id: selectedEmail.id,
                selected_email_subject: selectedEmail.subject,
                selected_email_sender: selectedEmail.sender,
                selected_email_date: selectedEmail.date,
                selected_email_body: selectedEmail.body || selectedEmail.snippet || "",
                selected_email_attachments: selectedEmail.attachments || [],
              }
            : {},
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer || "Pas de réponse.",
          sources: data.sources || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "❌ Erreur de connexion au serveur.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="shrink-0 px-4 py-3.5 border-b border-slate-100 bg-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1a3557] text-white text-sm font-bold shadow-sm shrink-0">
            <img src="/flex-logo.svg" alt="Flex" className="w-5 h-5 object-contain" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 leading-tight">Assistant IA</p>
          </div>

          {selectedEmail && (
            <span className="ml-auto shrink-0 flex items-center gap-1.5 rounded-full bg-[#1a3557]/10 border border-[#1a3557]/20 px-2.5 py-0.5 text-[11px] text-[#1a3557] font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-pulse" />
              Email actif
            </span>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto min-h-0 px-3 py-4 space-y-4">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex items-end gap-2 animate-fade-in ${
              msg.role === "user" ? "flex-row-reverse" : "flex-row"
            }`}
          >
            {msg.role === "assistant" && (
              <div className="shrink-0 flex h-6 w-6 items-center justify-center rounded-lg bg-[#1a3557] mb-0.5 overflow-hidden">
                <img src="/flex-logo.svg" alt="Flex" className="w-4 h-4 object-contain" />
              </div>
            )}

            <div
              className={`group max-w-[85%] ${
                msg.role === "user" ? "items-end" : "items-start"
              } flex flex-col gap-1`}
            >
              <div
                className={`px-3.5 py-2.5 text-sm leading-relaxed rounded-2xl ${
                  msg.role === "user"
                    ? "bg-[#1a3557] text-white rounded-br-sm shadow-sm"
                    : "bg-slate-50 border border-slate-100 text-slate-800 rounded-bl-sm"
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>

              {msg.sources && msg.sources.length > 0 && (
                <div className="flex flex-wrap gap-1 px-1">
                  {msg.sources.slice(0, 3).map((s, i) => (
                    <span
                      key={i}
                      className="flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] text-slate-500 font-medium truncate max-w-[140px]"
                    >
                      <span>📎</span>
                      <span className="truncate">{s.filename || s.source || "Source"}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-end gap-2">
            <div className="shrink-0 flex h-6 w-6 items-center justify-center rounded-lg bg-[#1a3557] overflow-hidden">
              <img src="/flex-logo.svg" alt="Flex" className="w-4 h-4 object-contain" />
            </div>
            <div className="bg-slate-50 border border-slate-100 px-4 py-3 rounded-2xl rounded-bl-sm">
              <div className="flex gap-1.5 items-center">
                <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce" />
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 px-3 py-3 border-t border-slate-100 bg-white">
        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2 focus-within:border-[#1a3557]/40 focus-within:ring-2 focus-within:ring-[#1a3557]/10 transition-all">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder={
              selectedEmail
                ? "Posez votre question sur cet email..."
                : "Sélectionnez un email pour commencer..."
            }
            disabled={loading || !selectedEmail}
            className="flex-1 bg-transparent outline-none text-sm text-slate-700 placeholder:text-slate-400 disabled:cursor-not-allowed"
          />
          <button
            onClick={sendMessage}
            disabled={loading || !input.trim() || !selectedEmail}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1a3557] text-white disabled:opacity-40 transition-opacity hover:bg-[#112540] shrink-0"
          >
            <IconArrowUp />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function Emails() {
  const [emails, setEmails] = useState<GmailEmail[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<EmailDetail | null>(null);

  const [query, setQuery] = useState("");
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [actionLoading, setActionLoading] = useState("");

  const [aiResult, setAiResult] = useState<{ type: string; content: string } | null>(null);
  const [pendingTasks, setPendingTasks] = useState<ExtractedTask[] | null>(null);
  const [pendingEvents, setPendingEvents] = useState<ExtractedEvent[] | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [error, setError] = useState("");
  const [showCompose, setShowCompose] = useState(false);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  // ── Load emails ────────────────────────────────────────────────────────────

  const loadEmails = async () => {
    setLoadingEmails(true);
    setError("");
    try {
      const res = await getGmailEmails(30, query);
      setEmails(res.emails || []);
    } catch {
      setError("Impossible de charger la boîte de réception.");
    } finally {
      setLoadingEmails(false);
    }
  };

  const openEmail = async (id: string) => {
    setLoadingDetail(true);
    setError("");
    setAiResult(null);
    try {
      const res = await getGmailEmailDetail(id);
      setSelectedEmail(res.email);
      // Appel pour marquer comme lu côté Gmail (fire and forget)
      markGmailEmailAsRead(id).catch(console.error);
    } catch {
      setError("Impossible d'ouvrir cet email.");
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    loadEmails();
  }, []);

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleSummarize = async () => {
    if (!selectedEmail) return;
    setActionLoading("summary");
    setAiResult(null);
    setError("");
    try {
      const res = await summarizeGmailEmail(selectedEmail.id);
      setAiResult({ type: "Résumé", content: res.summary || JSON.stringify(res, null, 2) });
    } catch {
      setError("Erreur lors du résumé de l'email.");
    } finally {
      setActionLoading("");
    }
  };

  const handleReply = async () => {
    if (!selectedEmail) return;
    setActionLoading("reply");
    setAiResult(null);
    setError("");
    try {
      const res = await suggestGmailEmailReply(selectedEmail.id);
      setAiResult({
        type: "Suggestion de réponse",
        content: res.suggested_reply || JSON.stringify(res, null, 2),
      });
    } catch {
      setError("Erreur lors de la suggestion de réponse.");
    } finally {
      setActionLoading("");
    }
  };

  const handleExtractTasks = async () => {
    if (!selectedEmail) return;
    setActionLoading("tasks");
    setAiResult(null);
    setError("");
    try {
      const res = await extractTasksFromEmail(selectedEmail.id);
      const tasks: ExtractedTask[] = res.tasks || [];
      if (tasks.length === 0)
        setAiResult({ type: "Extraction tâches", content: "Aucune tâche détectée dans cet email." });
      else setPendingTasks(tasks);
    } catch {
      setError("Erreur lors de l'extraction des tâches.");
    } finally {
      setActionLoading("");
    }
  };

  const handleConfirmTasks = async (selected: ExtractedTask[]) => {
    setPendingTasks(null);
    setActionLoading("tasks-confirm");
    try {
      const res = await confirmAddTasksToGoogleTasks(selected);
      showToast(`✅ ${res.added ?? selected.length} tâche(s) ajoutée(s) avec succès`);
    } catch {
      showToast("❌ Erreur lors de l'ajout des tâches.", false);
    } finally {
      setActionLoading("");
    }
  };

  const handleExtractEvents = async () => {
    if (!selectedEmail) return;
    setActionLoading("events");
    setAiResult(null);
    setError("");
    try {
      const res = await extractEventsFromEmail(selectedEmail.id);
      const events: ExtractedEvent[] = res.events || [];
      if (events.length === 0)
        setAiResult({
          type: "Extraction événements",
          content: "Aucun événement détecté dans cet email.",
        });
      else setPendingEvents(events);
    } catch {
      setError("Erreur lors de l'extraction des événements.");
    } finally {
      setActionLoading("");
    }
  };

  const handleConfirmEvents = async (selected: ExtractedEvent[]) => {
    setPendingEvents(null);
    setActionLoading("events-confirm");
    try {
      const res = await confirmAddEventsToCalendar(selected);
      showToast(`✅ ${res.added ?? selected.length} événement(s) ajouté(s) avec succès`);
    } catch {
      showToast("❌ Erreur lors de l'ajout au calendrier.", false);
    } finally {
      setActionLoading("");
    }
  };

  const handleAddToMemory = async () => {
    if (!selectedEmail) return;
    const ok = window.confirm("Ajouter cet email à la mémoire de l'assistant IA ?");
    if (!ok) return;
    setActionLoading("memory");
    setError("");
    try {
      const res = await addGmailEmailToMemory(selectedEmail.id, "test_user");
      showToast(`✅ Email indexé — ${res.indexed} éléments ajoutés à la mémoire`);
    } catch {
      showToast("❌ Erreur lors de l'ajout à la mémoire IA.", false);
    } finally {
      setActionLoading("");
    }
  };

  const openAttachment = (attachment: EmailAttachment) => {
    if (!selectedEmail || !attachment.attachment_id) {
      showToast("❌ Pièce jointe impossible à ouvrir.", false);
      return;
    }
    const url = getAttachmentUrl(selectedEmail.id, attachment);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const sanitizedBody = useMemo(() => {
    const raw = cleanEmailBody(selectedEmail?.body || selectedEmail?.snippet || "");
    if (!raw) return "";
    if (isHtml(raw)) return DOMPurify.sanitize(raw);
    return DOMPurify.sanitize(raw.replace(/\n/g, "<br/>"));
  }, [selectedEmail]);

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <>
      {pendingTasks && (
        <TaskValidationModal
          tasks={pendingTasks}
          onConfirm={handleConfirmTasks}
          onCancel={() => setPendingTasks(null)}
        />
      )}
      {pendingEvents && (
        <EventValidationModal
          events={pendingEvents}
          onConfirm={handleConfirmEvents}
          onCancel={() => setPendingEvents(null)}
        />
      )}
      {showCompose && <ComposeModal onClose={() => setShowCompose(false)} />}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-xl text-sm font-semibold animate-slide-up ${
            toast.ok ? "bg-[#1a3557] text-white" : "bg-red-600 text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Full-page layout */}
      <div className="flex h-[calc(100vh-72px)] overflow-hidden bg-[#f8f9fb]">

        {/* ── Left: Email list ────────────────────────────────────────────── */}
        <aside className="flex h-full w-[280px] shrink-0 flex-col border-r border-slate-200 bg-white">
          {/* Header */}
          <div className="shrink-0 border-b border-slate-100 px-4 py-4">
            {/* Title + refresh */}
            <div className="flex items-center justify-between mb-3">
              <div>
                <h1 className="text-[15px] font-bold text-slate-900">Boîte de réception</h1>
                <p className="text-[11px] text-slate-400 mt-0.5">{emails.length} message(s)</p>
              </div>
              <button
                onClick={loadEmails}
                title="Actualiser"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
              >
                <IconRefresh />
              </button>
            </div>

            {/* Compose button */}
            <button
              onClick={() => setShowCompose(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1a3557] py-2.5 px-4 text-sm font-semibold text-white hover:bg-[#112540] transition-colors shadow-sm mb-3"
            >
              <IconPencil />
              Nouveau message
            </button>

            {/* Search */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-[#1a3557]/40 focus-within:ring-2 focus-within:ring-[#1a3557]/10 transition-all">
              <span className="text-slate-400 text-sm shrink-0">🔍</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") loadEmails();
                }}
                placeholder='Rechercher...'
                className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 outline-none"
              />
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="mx-3 mt-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 shrink-0">
              {error}
            </div>
          )}

          {/* Scrollable list */}
          <div className="flex-1 overflow-y-auto">
            {loadingEmails && (
              <div className="flex items-center gap-2 p-4 text-sm text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce" />
                <span>Chargement...</span>
              </div>
            )}
            {!loadingEmails && emails.length === 0 && (
              <div className="p-4 text-sm text-slate-400 text-center mt-8">
                Aucun email trouvé.
              </div>
            )}
            {emails.map((email) => (
              <button
                key={email.id}
                onClick={() => openEmail(email.id)}
                className={`w-full border-b border-slate-50 px-4 py-3.5 text-left transition-all hover:bg-slate-50 group ${
                  selectedEmail?.id === email.id
                    ? "border-l-[3px] border-l-[#1a3557] bg-blue-50/60"
                    : "border-l-[3px] border-l-transparent"
                }`}
              >
                <div className="flex gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1a3557]/10 to-[#234b7a]/20 text-xs font-bold text-[#1a3557]">
                    {firstLetter(email.sender)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <p className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-[#1a3557] transition-colors">
                        {senderName(email.sender)}
                      </p>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {formatDate(email.date)}
                      </span>
                    </div>
                    <p className="truncate text-xs font-medium text-slate-600">
                      {email.subject || "Sans sujet"}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                      {email.snippet}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* ── Center: Email reader ────────────────────────────────────────── */}
        <main className="flex-1 min-w-0 h-full overflow-y-auto bg-[#f8f9fb]">
          {/* Empty state */}
          {!selectedEmail && !loadingDetail && (
            <div className="flex h-full items-center justify-center">
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm max-w-sm mx-4">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1a3557]/10">
                  <svg viewBox="0 0 24 24" fill="none" stroke="#1a3557" strokeWidth={1.5} className="w-8 h-8">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                  </svg>
                </div>
                <h2 className="text-lg font-bold text-slate-900">Sélectionnez un email</h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  Choisissez un message dans la liste pour l'afficher ici.
                </p>
              </div>
            </div>
          )}

          {/* Loading */}
          {loadingDetail && (
            <div className="flex items-center gap-2 p-8 text-sm text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#1a3557] animate-bounce" />
              <span>Ouverture de l'email...</span>
            </div>
          )}

          {/* Email content */}
          {!loadingDetail && selectedEmail && (
            <div className="mx-auto max-w-3xl px-5 py-6 animate-fade-in">
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">

                {/* Email header */}
                <div className="px-8 py-6">
                  <h2 className="text-2xl font-normal tracking-tight text-slate-900 leading-snug mb-5">
                    {selectedEmail.subject || "Sans sujet"}
                  </h2>
                  <div className="flex items-start gap-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#1a3557]/10 to-[#234b7a]/20 font-bold text-[#1a3557] text-sm shrink-0 mt-0.5">
                      {firstLetter(selectedEmail.sender)}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-baseline justify-between">
                        <p className="text-[15px] font-bold text-slate-900">
                          {senderName(selectedEmail.sender)} <span className="text-sm font-normal text-slate-500 ml-1">&lt;{senderEmail(selectedEmail.sender)}&gt;</span>
                        </p>
                        <div className="text-xs text-slate-400 shrink-0">
                          {formatDate(selectedEmail.date)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="mt-6 flex gap-2 px-8 pb-4 border-b border-slate-100 pb-4">
                    <button
                      onClick={handleSummarize}
                      disabled={!!actionLoading}
                      className="flex flex-1 items-center justify-center rounded-full bg-[#1a3557] px-2 py-2 text-[11px] font-semibold text-white hover:bg-[#112540] disabled:opacity-60 transition-colors shadow-sm whitespace-nowrap"
                    >
                      {actionLoading === "summary" ? "Génération..." : "Résumer"}
                    </button>
                    <button
                      onClick={handleReply}
                      disabled={!!actionLoading}
                      className="flex flex-1 items-center justify-center rounded-full bg-[#1a3557] px-2 py-2 text-[11px] font-semibold text-white hover:bg-[#112540] disabled:opacity-60 transition-colors shadow-sm whitespace-nowrap"
                    >
                      {actionLoading === "reply" ? "Génération..." : "Suggérer réponse"}
                    </button>
                    <button
                      onClick={handleExtractTasks}
                      disabled={!!actionLoading}
                      className="flex flex-1 items-center justify-center rounded-full bg-[#1a3557] px-2 py-2 text-[11px] font-semibold text-white hover:bg-[#112540] disabled:opacity-60 transition-colors shadow-sm whitespace-nowrap"
                    >
                      {actionLoading === "tasks" ? "Génération..." : "Extraire tâches"}
                    </button>
                    <button
                      onClick={handleExtractEvents}
                      disabled={!!actionLoading}
                      className="flex flex-1 items-center justify-center rounded-full bg-[#1a3557] px-2 py-2 text-[11px] font-semibold text-white hover:bg-[#112540] disabled:opacity-60 transition-colors shadow-sm whitespace-nowrap"
                    >
                      {actionLoading === "events" ? "Génération..." : "Extraire événement"}
                    </button>
                    <button
                      onClick={handleAddToMemory}
                      disabled={!!actionLoading}
                      className="flex flex-1 items-center justify-center rounded-full bg-[#1a3557] px-2 py-2 text-[11px] font-semibold text-white hover:bg-[#112540] disabled:opacity-60 transition-colors shadow-sm whitespace-nowrap"
                    >
                      {actionLoading === "memory" ? "Génération..." : "Ajouter à la mémoire"}
                    </button>
                  </div>
                </div>

                {/* AI result */}
                {aiResult && (
                  <div className="mx-8 mt-6 rounded-xl border border-[#1a3557]/20 bg-[#1a3557]/5 overflow-hidden animate-fade-in">
                    <div className="flex items-center justify-between px-5 py-3 border-b border-[#1a3557]/10">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">
                          {aiResult.type === "Suggestion de réponse"
                            ? "↩️"
                            : aiResult.type === "Résumé"
                            ? "📝"
                            : "✨"}
                        </span>
                        <h3 className="font-bold text-[#1a3557] text-sm">{aiResult.type}</h3>
                      </div>
                      <button
                        onClick={() => setAiResult(null)}
                        className="text-[#1a3557]/40 hover:text-[#1a3557] text-xl leading-none transition-colors"
                      >
                        ×
                      </button>
                    </div>

                    {aiResult.type === "Suggestion de réponse" ? (
                      <ReplyEditor
                        initialContent={aiResult.content}
                        recipient={selectedEmail?.sender ?? ""}
                        subject={selectedEmail?.subject ?? ""}
                        onClose={() => setAiResult(null)}
                        onSent={() => {
                          setAiResult(null);
                          showToast("✅ Email envoyé avec succès !");
                        }}
                      />
                    ) : (
                      <div className="px-5 py-4 whitespace-pre-wrap text-sm leading-7 text-[#1a3557]">
                        {aiResult.content}
                      </div>
                    )}
                  </div>
                )}

                {/* Attachments */}
                {selectedEmail.attachments && selectedEmail.attachments.length > 0 && (
                  <div className="border-b border-slate-100 bg-white px-8 py-5">
                    <div className="mb-4 text-[13px] font-bold text-slate-900">
                      {selectedEmail.attachments.length} pièce(s) jointe(s)
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {selectedEmail.attachments.map((attachment, index) => {
                        const isImage = attachment.mime_type?.startsWith("image/");
                        return (
                          <button
                            key={`${attachment.attachment_id || attachment.filename}-${index}`}
                            type="button"
                            onClick={() => openAttachment(attachment)}
                            className="group relative flex flex-col w-[160px] h-[120px] rounded-xl border border-slate-200 bg-white overflow-hidden text-left transition-all hover:border-[#1a3557]/40 hover:shadow-sm"
                          >
                            <div className="flex-1 bg-slate-50 flex items-center justify-center overflow-hidden">
                              {isImage && attachment.attachment_id ? (
                                <img
                                  src={`${API_URL}/gmail/emails/${selectedEmail.id}/attachments/${attachment.attachment_id}`}
                                  alt={attachment.filename}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="text-3xl text-[#1a3557]/50">
                                  {attachmentIcon(attachment.mime_type, attachment.filename)}
                                </div>
                              )}
                            </div>
                            <div className="h-[46px] px-3 py-2 bg-white border-t border-slate-100 flex flex-col justify-center">
                              <p className="truncate text-xs font-semibold text-slate-800">
                                {attachment.filename || "Pièce jointe"}
                              </p>
                              <p className="text-[10px] text-slate-400 font-medium">
                                {formatBytes(attachment.size)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Body */}
                <article className="px-8 py-6">
                  <div
                    className="email-content text-sm text-slate-800 w-full"
                    dangerouslySetInnerHTML={{ __html: sanitizedBody }}
                  />
                </article>
              </div>
            </div>
          )}
        </main>

        {/* ── Right: Chat panel ───────────────────────────────────────────── */}
        <aside className="hidden xl:flex h-full w-[280px] shrink-0 flex-col border-l border-slate-200 bg-white">
          <div className="flex-1 min-h-0 overflow-hidden">
            <RAGChatBot selectedEmail={selectedEmail} />
          </div>
        </aside>

      </div>
    </>
  );
}

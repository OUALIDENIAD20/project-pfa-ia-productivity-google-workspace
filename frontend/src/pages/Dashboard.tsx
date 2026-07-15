import { useState, useEffect, useRef } from "react";
import { Mail, Calendar, CheckSquare, Inbox, CheckCircle2 } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Email {
  id: string;
  from: string;
  from_email: string;
  subject: string;
  snippet: string;
  time: string;
  avatar: string;
}

interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  location?: string;
  color: string;
}

interface Task {
  id: string;
  text: string;
  done: boolean;
  priority: "high" | "medium" | "low";
  due?: string;
}

interface ChatSource {
  file?: string;
  filename?: string;
  source?: string;
  type?: string;
  score?: number;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
}

// ─── Config ───────────────────────────────────────────────────────────────────
const API_BASE = "http://localhost:8000";

const EVENT_COLORS = ["#4285F4", "#0F9D58", "#F4B400", "#DB4437", "#9C27B0", "#00ACC1"];

function initials(name: string) {
  return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}

function avatarColor(str: string) {
  const palette = ["#DB4437","#4285F4","#0F9D58","#F4B400","#9C27B0","#00ACC1","#E67E22","#1ABC9C"];
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return palette[Math.abs(hash) % palette.length];
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  } catch { return iso; }
}

function nowMinutes() {
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}

function timeToMinutes(timeStr: string) {
  try {
    const d = new Date(timeStr);
    return d.getHours() * 60 + d.getMinutes();
  } catch { return 0; }
}

// ─── Avatar ───────────────────────────────────────────────────────────────────
function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const bg = avatarColor(name);
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", background: bg,
      display: "flex", alignItems: "center", justifyContent: "center",
      color: "white", fontSize: size * 0.33, fontWeight: 700, flexShrink: 0,
      letterSpacing: 0.5,
    }}>
      {initials(name)}
    </div>
  );
}

// ─── Icons Map ────────────────────────────────────────────────────────────────
const IconMap: Record<string, React.ReactNode> = {
  mail: <Mail size={18} />,
  calendar: <Calendar size={18} />,
  check: <CheckSquare size={18} />,
  inbox: <Inbox size={36} />,
  "check-circle": <CheckCircle2 size={36} />,
};

// ─── Section Header ───────────────────────────────────────────────────────────
function SectionHeader({ icon, title, count, color = "#1a3557" }: { icon: string; title: string; count?: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
      <div style={{
        width: 36, height: 36, borderRadius: 10,
        background: color + "18", color: color,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>{IconMap[icon] || icon}</div>
      <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: "#111827", flex: 1 }}>{title}</h2>
      {count !== undefined && (
        <span style={{
          background: color + "15", color, borderRadius: 20,
          padding: "2px 10px", fontSize: 12, fontWeight: 700,
        }}>{count}</span>
      )}
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function Skeleton({ h = 16, w = "100%", r = 8 }: { h?: number; w?: string | number; r?: number }) {
  return (
    <div style={{
      height: h, width: w, borderRadius: r,
      background: "linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)",
      backgroundSize: "200% 100%",
      animation: "shimmer 1.4s infinite",
    }} />
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────
function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 0", gap: 12 }}>
      <div style={{ color: "#94a3b8" }}>{IconMap[icon] || icon}</div>
      <span style={{ fontSize: 13, color: "#64748b", fontWeight: 500 }}>{text}</span>
    </div>
  );
}

// ─── Emails Panel ─────────────────────────────────────────────────────────────
function EmailsPanel() {
  const [emails, setEmails] = useState<Email[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${API_BASE}/api/emails/unread`)
      .then(r => r.json())
      .then(data => {
        // Support { emails: [...] } or direct array
        const list = Array.isArray(data) ? data : (data.emails || []);
        setEmails(list.slice(0, 8));
      })
      .catch(() => setError("Impossible de charger les emails"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={card}>
      <SectionHeader icon="mail" title="Emails non lus" count={emails.length || undefined} color="#1a3557" />
      {loading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <Skeleton h={36} w={36} r={18} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <Skeleton h={12} w="60%" />
                <Skeleton h={11} w="85%" />
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p style={{ fontSize: 13, color: "#ef4444", margin: 0 }}>{error}</p>}
      {!loading && !error && emails.length === 0 && <Empty icon="inbox" text="Aucun email non lu" />}
      {!loading && !error && emails.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {emails.map(email => (
            <div key={email.id} style={{
              display: "flex", gap: 12, alignItems: "flex-start",
              padding: "10px 8px", borderRadius: 10,
              cursor: "pointer", transition: "background .15s",
            }}
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "#f8f9fb"}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = "transparent"}
            >
              <Avatar name={email.from || email.from_email || "?"} size={38} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {email.from || email.from_email}
                  </span>
                  <span style={{ fontSize: 11, color: "#64748b", flexShrink: 0 }}>{email.time}</span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                  {email.subject}
                </div>
                {email.snippet && (
                  <div style={{ fontSize: 12, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                    {email.snippet}
                  </div>
                )}
              </div>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#1a3557", flexShrink: 0, marginTop: 5 }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Calendar Panel ───────────────────────────────────────────────────────────
function CalendarPanel() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const now = nowMinutes();

  useEffect(() => {
    fetch(`${API_BASE}/api/calendar/today`)
      .then(r => r.json())
      .then(data => {
        const list: CalendarEvent[] = (Array.isArray(data) ? data : (data.events || []));
        // Assign flex-compatible colors if missing
        const flexColors = ["#1a3557", "#234b7a", "#475569", "#0f172a"];
        const colored = list.map((ev, i) => ({
          ...ev,
          color: ev.color || flexColors[i % flexColors.length],
        }));
        setEvents(colored);
      })
      .catch(() => setError("Impossible de charger le calendrier"))
      .finally(() => setLoading(false));
  }, []);

  const upcoming = events.filter(ev => timeToMinutes(ev.end) >= now);
  const past = events.filter(ev => timeToMinutes(ev.end) < now);

  return (
    <div style={card}>
      <SectionHeader icon="calendar" title="Événements du jour" count={upcoming.length || undefined} color="#1a3557" />
      {loading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[1, 2, 3].map(i => <Skeleton key={i} h={56} r={10} />)}
        </div>
      )}
      {error && <p style={{ fontSize: 13, color: "#ef4444", margin: 0 }}>{error}</p>}
      {!loading && !error && events.length === 0 && <Empty icon="calendar" text="Aucun événement aujourd'hui" />}
      {!loading && !error && events.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {/* Now indicator */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 8px" }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#ef4444", flexShrink: 0, boxShadow: "0 0 0 3px #fee2e2" }} />
            <span style={{ fontSize: 12, color: "#ef4444", fontWeight: 600 }}>
              {new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} — maintenant
            </span>
          </div>

          {upcoming.map(ev => {
            const isNow = timeToMinutes(ev.start) <= now && timeToMinutes(ev.end) >= now;
            return (
              <div key={ev.id} style={{
                display: "flex", gap: 12, alignItems: "flex-start",
                padding: "12px 14px", borderRadius: 12,
                background: isNow ? ev.color + "08" : "#f8f9fb",
                borderLeft: `3px solid ${ev.color}`,
                outline: isNow ? `1px solid ${ev.color}30` : "1px solid #f1f5f9",
              }}>
                <div style={{ flexShrink: 0, textAlign: "center", minWidth: 44 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}>{formatTime(ev.start)}</div>
                  <div style={{ fontSize: 10, color: "#64748b" }}>→ {formatTime(ev.end)}</div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#1e293b" }}>{ev.title}</div>
                  {ev.location && <div style={{ fontSize: 11, color: "#475569", marginTop: 2 }}>📍 {ev.location}</div>}
                </div>
                {isNow && (
                  <span style={{ fontSize: 10, fontWeight: 700, background: ev.color, color: "white", borderRadius: 6, padding: "2px 8px", flexShrink: 0 }}>
                    EN COURS
                  </span>
                )}
              </div>
            );
          })}

          {past.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>Terminés</div>
              {past.map(ev => (
                <div key={ev.id} style={{
                  display: "flex", gap: 12, alignItems: "center",
                  padding: "8px 14px", borderRadius: 10, opacity: 0.5,
                  borderLeft: `3px solid ${ev.color}`,
                  background: "#f8f9fb"
                }}>
                  <span style={{ fontSize: 12, color: "#94a3b8", minWidth: 44 }}>{formatTime(ev.start)}</span>
                  <span style={{ fontSize: 12, color: "#64748b", textDecoration: "line-through" }}>{ev.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Tasks Panel ──────────────────────────────────────────────────────────────
const PRIORITY_COLOR: Record<string, string> = { high: "#ef4444", medium: "#f59e0b", low: "#10b981" };
const PRIORITY_LABEL: Record<string, string> = { high: "Urgent", medium: "Moyen", low: "Faible" };

function TasksPanel() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newTask, setNewTask] = useState("");
  const [adding, setAdding] = useState(false);

  const loadTasks = () => {
    setLoading(true);
    fetch(`${API_BASE}/api/tasks`)
      .then(r => r.json())
      .then(data => setTasks(Array.isArray(data) ? data : (data.tasks || [])))
      .catch(() => setError("Impossible de charger les tâches"))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadTasks(); }, []);

  const toggleTask = async (task: Task) => {
    const updated = { ...task, done: !task.done };
    setTasks(prev => prev.map(t => t.id === task.id ? updated : t));
    try {
      await fetch(`${API_BASE}/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: updated.done }),
      });
    } catch {
      setTasks(prev => prev.map(t => t.id === task.id ? task : t));
    }
  };

  const addTask = async () => {
    if (!newTask.trim()) return;
    setAdding(true);
    try {
      const res = await fetch(`${API_BASE}/api/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: newTask.trim(), priority: "medium" }),
      });
      const created = await res.json();
      setTasks(prev => [created, ...prev]);
      setNewTask("");
    } catch {
      setError("Erreur lors de l'ajout");
    } finally {
      setAdding(false);
    }
  };

  const pending = tasks.filter(t => !t.done);
  const done = tasks.filter(t => t.done);
  const progress = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;

  return (
    <div style={card}>
      <SectionHeader icon="check" title="Tâches à faire" count={pending.length || undefined} color="#1a3557" />

      {tasks.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#64748b", marginBottom: 6 }}>
            <span>{done.length}/{tasks.length} terminées</span>
            <span style={{ fontWeight: 600, color: progress === 100 ? "#10b981" : "#334155" }}>{progress}%</span>
          </div>
          <div style={{ height: 6, background: "#f1f5f9", borderRadius: 3, overflow: "hidden" }}>
            <div style={{
              height: "100%", borderRadius: 3,
              width: `${progress}%`,
              background: progress === 100 ? "#10b981" : "#1a3557",
              transition: "width .4s ease",
            }} />
          </div>
        </div>
      )}

      {/* Add task input */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          value={newTask}
          onChange={e => setNewTask(e.target.value)}
          onKeyDown={e => e.key === "Enter" && addTask()}
          placeholder="Ajouter une tâche..."
          style={{
            flex: 1, border: "1px solid #e2e8f0", borderRadius: 10,
            padding: "10px 14px", fontSize: 13, outline: "none",
            fontFamily: "inherit", color: "#1e293b",
          }}
        />
        <button onClick={addTask} disabled={adding || !newTask.trim()} style={{
          border: "none", borderRadius: 10, background: "#1a3557",
          color: "white", padding: "10px 16px", cursor: "pointer",
          fontSize: 16, fontWeight: 700, fontFamily: "inherit",
          opacity: !newTask.trim() ? 0.5 : 1, transition: "background .15s",
          display: "flex", alignItems: "center", justifyContent: "center"
        }}>+</button>
      </div>

      {loading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[1, 2, 3].map(i => <Skeleton key={i} h={48} r={10} />)}
        </div>
      )}
      {error && <p style={{ fontSize: 13, color: "#ef4444", margin: 0 }}>{error}</p>}
      {!loading && !error && pending.length === 0 && <Empty icon="check-circle" text="Toutes les tâches sont terminées !" />}

      {!loading && pending.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {pending.sort((a, b) => {
            const order = { high: 0, medium: 1, low: 2 };
            return order[a.priority] - order[b.priority];
          }).map(task => (
            <div key={task.id} onClick={() => toggleTask(task)} style={{
              display: "flex", alignItems: "center", gap: 12,
              padding: "12px 14px", borderRadius: 12,
              border: "1px solid #f1f5f9", background: "white",
              cursor: "pointer", transition: "all .15s",
            }}
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.borderColor = "#cbd5e1"}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.borderColor = "#f1f5f9"}
            >
              <div style={{
                width: 20, height: 20, borderRadius: 6, flexShrink: 0,
                border: "2px solid #cbd5e1", background: "transparent",
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "all .15s",
              }} />
              <span style={{ flex: 1, fontSize: 13, fontWeight: 500, color: "#1e293b" }}>{task.text}</span>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6,
                  background: PRIORITY_COLOR[task.priority] + "15",
                  color: PRIORITY_COLOR[task.priority],
                }}>
                  {PRIORITY_LABEL[task.priority]}
                </span>
                {task.due && <span style={{ fontSize: 10, color: "#94a3b8" }}>{task.due}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && done.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary style={{ fontSize: 12, color: "#64748b", cursor: "pointer", fontWeight: 600, listStyle: "none" }}>
            ▸ {done.length} tâche(s) terminée(s)
          </summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
            {done.map(task => (
              <div key={task.id} onClick={() => toggleTask(task)} style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "10px 14px", borderRadius: 10, cursor: "pointer",
                background: "#f8f9fb", opacity: 0.7,
              }}>
                <div style={{
                  width: 20, height: 20, borderRadius: 6, flexShrink: 0,
                  background: "#10b981", border: "none",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <span style={{ color: "white", fontSize: 11 }}>✓</span>
                </div>
                <span style={{ fontSize: 13, color: "#64748b", textDecoration: "line-through" }}>{task.text}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

// ─── RAG Chat Panel ───────────────────────────────────────────────────────────
function ChatPanel() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Bonjour Souhaila, je suis Flex. Je peux vous aider avec vos emails, documents, tâches et événements.",
    },
  ]);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const buildHistory = (items: ChatMessage[]) =>
    items
      .filter((m) => m.content && !m.content.includes("Bonjour Souhaila, je suis Flex"))
      .slice(-20)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

  const send = async () => {
    const q = input.trim();
    if (!q || loading) return;

    setInput("");

    const userMsg: ChatMessage = { role: "user", content: q };
    const nextMessages = [...messages, userMsg];

    setMessages(nextMessages);
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          user_id: "default_user",
          filters: {},
          history: buildHistory(nextMessages),
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer || "Pas de réponse.",
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Erreur de connexion avec le serveur RAG. Vérifiez que votre backend est démarré sur " + API_BASE,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const suggestions = [
    "Résume mes emails non lus",
    "Quels sont mes RDV d'aujourd'hui ?",
    "Quelles tâches sont urgentes ?",
    "Cherche dans mes documents Drive",
  ];

  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", height: "100%", padding: 0, overflow: "hidden" }}>
      <div style={{
        padding: "20px 24px 16px",
        borderBottom: "1px solid #F3F4F6",
        background: "white",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 12,
            background: "#f8f9fb",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0, border: "1px solid #e2e8f0"
          }}>
            <img src="/flex-logo.svg" alt="Flex" style={{ width: 24, height: 24, objectFit: "contain" }} />
          </div>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "#1a3557", letterSpacing: "-0.01em" }}>Flex</h2>
            <p style={{ fontSize: 13, color: "#64748b", margin: "2px 0 0", fontWeight: 500 }}>Bonjour Souhaila, rendons votre journée plus productive.</p>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
        {messages.length === 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4, marginBottom: 8 }}>
            {suggestions.map(s => (
              <button key={s} onClick={() => setInput(s)} style={{
                border: "1px solid #e2e8f0", borderRadius: 20, padding: "8px 16px",
                background: "white", cursor: "pointer", fontSize: 12, color: "#1a3557",
                fontWeight: 600, fontFamily: "inherit", transition: "all .15s",
                boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
              }}
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "#f8f9fb"}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = "white"}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: msg.role === "user" ? "flex-end" : "flex-start", gap: 6 }}>
            <div style={{
              maxWidth: "85%",
              padding: "12px 16px",
              borderRadius: msg.role === "user" ? "16px 16px 4px 16px" : "4px 16px 16px 16px",
              background: msg.role === "user" ? "#1a3557" : "#f8f9fb",
              color: msg.role === "user" ? "white" : "#1e293b",
              border: msg.role === "user" ? "none" : "1px solid #e2e8f0",
              fontSize: 14,
              lineHeight: 1.6,
              wordBreak: "break-word",
              whiteSpace: "pre-wrap",
            }}>
              {msg.content}
            </div>

            {msg.sources && msg.sources.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxWidth: "85%" }}>
                {msg.sources.map((src, j) => (
                  <span key={j} style={{
                    fontSize: 11, padding: "2px 8px", borderRadius: 6,
                    background: "#f1f5f9", color: "#475569", fontWeight: 500,
                    border: "1px solid #e2e8f0"
                  }}>
                    📄 {src.file || src.filename || src.source || "Source"}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div style={{ display: "flex", alignItems: "flex-start" }}>
            <div style={{
              padding: "14px 18px", borderRadius: "4px 16px 16px 16px",
              background: "#f8f9fb", border: "1px solid #e2e8f0",
              display: "flex", gap: 5, alignItems: "center",
            }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{
                  width: 6, height: 6, borderRadius: "50%", background: "#94a3b8",
                  animation: `bounce 1.2s ${i * 0.2}s infinite`,
                }} />
              ))}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div style={{ padding: "16px 24px 20px", borderTop: "1px solid #e2e8f0" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Posez votre question... (Entrée pour envoyer)"
            rows={1}
            style={{
              flex: 1, border: "1px solid #e2e8f0", borderRadius: 12,
              padding: "12px 16px", fontSize: 14, outline: "none",
              fontFamily: "inherit", color: "#1e293b", resize: "none",
              lineHeight: 1.5, maxHeight: 100, overflowY: "auto",
              boxShadow: "inset 0 1px 2px rgba(0,0,0,0.02)"
            }}
          />

          <button onClick={send} disabled={loading || !input.trim()} style={{
            border: "none", borderRadius: 12,
            background: loading || !input.trim()
              ? "#e2e8f0"
              : "#1a3557",
            color: loading || !input.trim() ? "#94a3b8" : "white",
            width: 44, height: 44, cursor: loading || !input.trim() ? "not-allowed" : "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0, transition: "all .2s",
          }}>
            {loading ? <span style={{ fontSize: 14 }}>⏳</span> : <span style={{ fontSize: 18, transform: "translateY(-1px)" }}>↑</span>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Card style ───────────────────────────────────────────────────────────────
const card: React.CSSProperties = {
  background: "white",
  borderRadius: 20,
  padding: 24,
  boxShadow: "0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.1)",
  border: "1px solid #e2e8f0"
};

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const today = new Date().toLocaleDateString("fr-FR", {
    weekday: "long", day: "numeric", month: "long",
  });

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
        * { box-sizing: border-box; }
        body { margin: 0; }
        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        @keyframes bounce {
          0%, 80%, 100% { transform: translateY(0); opacity: .4; }
          40% { transform: translateY(-6px); opacity: 1; }
        }
        details summary::-webkit-details-marker { display: none; }
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
      `}</style>

      <div style={{
        height: "100%",
        background: "#f8f9fb",
        fontFamily: "'Inter', system-ui, sans-serif",
        color: "#1e293b",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}>
        {/* ── Header ── */}
        <div style={{
          background: "linear-gradient(135deg, #1a3557 0%, #234b7a 100%)",
          padding: "24px 32px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          position: "relative",
          overflow: "hidden",
        }}>
          <div style={{ position: "absolute", top: -30, right: -30, width: 160, height: 160, borderRadius: "50%", background: "rgba(255,255,255,.05)" }} />
          <div style={{ position: "absolute", bottom: -20, right: 120, width: 100, height: 100, borderRadius: "50%", background: "rgba(255,255,255,.04)" }} />
          <div style={{ position: "relative", zIndex: 1 }}>
            <p style={{ color: "rgba(255,255,255,.7)", fontSize: 12, margin: "0 0 4px", textTransform: "uppercase", letterSpacing: 1.2, fontWeight: 600 }}>
              {today}
            </p>
            <h1 style={{ color: "white", fontSize: 24, fontWeight: 800, margin: 0, letterSpacing: "-0.01em" }}>
              Tableau de bord
            </h1>
          </div>
          <div style={{ display: "flex", gap: 10, position: "relative", zIndex: 1 }}>
            <button style={{
              background: "rgba(255,255,255,.1)", border: "1px solid rgba(255,255,255,.2)",
              color: "white", borderRadius: 10, padding: "8px 16px",
              cursor: "pointer", fontSize: 13, fontWeight: 600,
              backdropFilter: "blur(8px)", fontFamily: "inherit",
              transition: "background .15s"
            }}
            onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,.2)"}
            onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,.1)"}
            >⟳ Actualiser</button>
          </div>
        </div>

        {/* ── Grid ── */}
        <div style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "minmax(0, 5fr) minmax(0, 3fr)",
          gap: 24,
          padding: 24,
          maxWidth: 1600,
          margin: "0 auto",
          width: "100%",
          overflow: "hidden",
          minHeight: 0,
        }}>
          {/* Chat on the left — pleine hauteur comme Claude/ChatGPT */}
          <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
            <ChatPanel />
          </div>

          {/* Widgets on the right — scrollable */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24, overflowY: "auto", height: "100%" }}>
            <EmailsPanel />
            <CalendarPanel />
            <TasksPanel />
          </div>
        </div>
      </div>
    </>
  );
}

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Plus, Search, Trash2, CheckCircle2, Circle, Clock,
  AlertCircle, Sparkles, RefreshCw, Loader2, ChevronDown,
  ChevronRight, X, Calendar, ListTodo, MoreHorizontal,
  SlidersHorizontal, Inbox,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

// ─── API base ─────────────────────────────────────────────────────────────────
const API = (import.meta as any).env?.VITE_API_URL ?? "http://127.0.0.1:8000";

async function apiFetch(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json", ...((opts.headers as any) ?? {}) },
    ...opts,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface GTaskList {
  id: string;
  title: string;
  updated?: string;
}

interface GTask {
  id: string;
  title: string;
  notes?: string;
  status: "needsAction" | "completed";
  due?: string;
  updated?: string;
}

// ─── Priority helper (inferred from title keywords) ──────────────────────────
function inferPriority(t: GTask): "high" | "medium" | "low" {
  const text = (t.title + " " + (t.notes ?? "")).toLowerCase();
  if (/urgent|important|critique|priorité|deadline|asap/i.test(text)) return "high";
  if (/revoir|préparer|planifier|réviser|suivre/i.test(text)) return "medium";
  return "low";
}

const PRIORITY_META = {
  high:   { label: "Urgent",  dot: "bg-rose-500",    text: "text-rose-600",    bg: "bg-rose-50 border-rose-200" },
  medium: { label: "Moyen",   dot: "bg-amber-400",   text: "text-amber-600",   bg: "bg-amber-50 border-amber-200" },
  low:    { label: "Normal",  dot: "bg-slate-300",   text: "text-slate-400",   bg: "bg-slate-50 border-slate-200" },
};

// ─── Format due date ──────────────────────────────────────────────────────────
function formatDue(iso?: string): { label: string; overdue: boolean } | null {
  if (!iso) return null;
  const d = new Date(iso);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - now.getTime()) / 86400000);
  const overdue = diff < 0;
  const label =
    diff === 0 ? "Aujourd'hui" :
    diff === 1 ? "Demain" :
    diff === -1 ? "Hier" :
    overdue ? `En retard de ${-diff}j` :
    diff <= 6 ? `Dans ${diff}j` :
    d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
  return { label, overdue };
}

// ─── New Task Modal ───────────────────────────────────────────────────────────
function NewTaskModal({
  onClose, onSave,
}: {
  onClose: () => void;
  onSave: (title: string, notes: string, due: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [due, setDue]     = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr]     = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const handleSave = async () => {
    if (!title.trim()) { setErr("Le titre est obligatoire."); return; }
    setSaving(true); setErr("");
    try {
      await onSave(title.trim(), notes.trim(), due ? `${due}T00:00:00.000Z` : "");
      onClose();
    } catch {
      setErr("Erreur lors de la création.");
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-[#1a3557] flex items-center justify-center">
              <Plus className="h-4 w-4 text-white" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">Nouvelle tâche</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          {err && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</p>
          )}
          <div>
            <input
              ref={inputRef}
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleSave()}
              placeholder="Titre de la tâche *"
              className="w-full text-sm font-medium text-slate-900 placeholder:text-slate-400 border-0 border-b-2 border-slate-100 focus:border-blue-500 outline-none py-2 bg-transparent transition-colors"
            />
          </div>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Notes (optionnel)"
            rows={3}
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
          />
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Date d'échéance
            </label>
            <input
              type="date"
              value={due}
              onChange={e => setDue(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 pb-5 flex items-center justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-[#1a3557] text-white hover:bg-[#234b7a] disabled:opacity-60 shadow-sm transition-all"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Créer
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ─── Task card ────────────────────────────────────────────────────────────────
function TaskCard({
  task,
  onToggle,
  onDelete,
}: {
  task: GTask;
  onToggle: (t: GTask) => void;
  onDelete: (t: GTask) => void;
}) {
  const priority = inferPriority(task);
  const meta     = PRIORITY_META[priority];
  const due      = formatDue(task.due);
  const done     = task.status === "completed";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: done ? 0.55 : 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className={`group relative flex items-start gap-3 px-4 py-3.5 rounded-2xl border bg-white transition-all
        ${done
          ? "border-slate-100"
          : priority === "high"
            ? "border-rose-100 hover:border-rose-200 hover:shadow-sm"
            : "border-slate-100 hover:border-blue-200 hover:shadow-sm"
        }`}
    >
      {/* Priority bar */}
      {!done && (
        <span className={`absolute left-0 top-3 bottom-3 w-0.5 rounded-full ${meta.dot}`} />
      )}

      {/* Checkbox */}
      <button
        onClick={() => onToggle(task)}
        className={`mt-0.5 shrink-0 h-5 w-5 rounded-full border-2 flex items-center justify-center transition-all
          ${done
            ? "bg-emerald-500 border-emerald-500 text-white"
            : priority === "high"
              ? "border-rose-300 hover:border-rose-500"
              : "border-slate-300 hover:border-blue-400"
          }`}
      >
        {done && <CheckCircle2 className="h-3.5 w-3.5" />}
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium leading-snug ${done ? "line-through text-slate-400" : "text-slate-800"}`}>
          {task.title}
        </p>
        {task.notes && !done && (
          <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{task.notes}</p>
        )}
        {due && (
          <div className={`inline-flex items-center gap-1 mt-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full
            ${due.overdue
              ? "bg-rose-50 text-rose-600 border border-rose-200"
              : due.label === "Aujourd'hui"
                ? "bg-amber-50 text-amber-700 border border-amber-200"
                : "bg-slate-50 text-slate-500 border border-slate-200"
            }`}
          >
            <Clock className="h-2.5 w-2.5" />
            {due.label}
          </div>
        )}
      </div>

      {/* Delete */}
      <button
        onClick={() => onDelete(task)}
        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0 p-1.5 rounded-lg text-slate-300 hover:text-rose-500 hover:bg-rose-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const Tasks: React.FC = () => {
  const [lists, setLists]           = useState<GTaskList[]>([]);
  const [activeList, setActiveList] = useState<GTaskList | null>(null);
  const [tasks, setTasks]           = useState<GTask[]>([]);
  const [search, setSearch]         = useState("");
  const [showDone, setShowDone]     = useState(false);
  const [loading, setLoading]       = useState(false);
  const [syncing, setSyncing]       = useState(false);
  const [showModal, setShowModal]   = useState(false);
  const [error, setError]           = useState("");
  const [toast, setToast]           = useState<{ msg: string; ok: boolean } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Load lists ──────────────────────────────────────────────────────────────
  const loadLists = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await apiFetch("/gtasks/lists");
      const items: GTaskList[] = data.lists ?? [];
      setLists(items);
      if (!activeList && items.length > 0) setActiveList(items[0]);
    } catch {
      setError("Impossible de charger les listes Google Tasks. Vérifiez la connexion.");
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Load tasks for active list ──────────────────────────────────────────────
  const loadTasks = useCallback(async (list: GTaskList, silent = false) => {
    silent ? setSyncing(true) : setLoading(true);
    setError("");
    try {
      const data = await apiFetch(
        `/gtasks/lists/${list.id}/tasks?show_completed=${showDone}&max_results=100`
      );
      setTasks(data.tasks ?? []);
    } catch {
      setError("Impossible de charger les tâches.");
    } finally {
      setLoading(false); setSyncing(false);
    }
  }, [showDone]);

  useEffect(() => { loadLists(); }, []);
  useEffect(() => { if (activeList) loadTasks(activeList); }, [activeList, showDone]);

  // ── Toggle completion ───────────────────────────────────────────────────────
  const handleToggle = async (task: GTask) => {
    const newStatus = task.status === "completed" ? "needsAction" : "completed";
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: newStatus } : t));
    try {
      await apiFetch(`/gtasks/lists/${activeList!.id}/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
    } catch {
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: task.status } : t));
      showToast("Erreur lors de la mise à jour.", false);
    }
  };

  // ── Delete ──────────────────────────────────────────────────────────────────
  const handleDelete = async (task: GTask) => {
    setTasks(prev => prev.filter(t => t.id !== task.id));
    try {
      await apiFetch(`/gtasks/lists/${activeList!.id}/tasks/${task.id}`, { method: "DELETE" });
      showToast("Tâche supprimée.");
    } catch {
      await loadTasks(activeList!);
      showToast("Erreur lors de la suppression.", false);
    }
  };

  // ── Create ──────────────────────────────────────────────────────────────────
  const handleCreate = async (title: string, notes: string, due: string) => {
    const created = await apiFetch(`/gtasks/lists/${activeList!.id}/tasks`, {
      method: "POST",
      body: JSON.stringify({ title, notes: notes || undefined, due: due || undefined }),
    });
    setTasks(prev => [created, ...prev]);
    showToast("Tâche créée !");
  };

  // ── Filtered / grouped tasks ────────────────────────────────────────────────
  const filtered = tasks.filter(t =>
    t.title.toLowerCase().includes(search.toLowerCase()) ||
    (t.notes ?? "").toLowerCase().includes(search.toLowerCase())
  );
  const active    = filtered.filter(t => t.status === "needsAction");
  const completed = filtered.filter(t => t.status === "completed");
  const urgent    = active.filter(t => inferPriority(t) === "high");
  const normal    = active.filter(t => inferPriority(t) !== "high");

  const totalActive    = tasks.filter(t => t.status === "needsAction").length;
  const totalCompleted = tasks.filter(t => t.status === "completed").length;
  const pct = totalActive + totalCompleted > 0
    ? Math.round((totalCompleted / (totalActive + totalCompleted)) * 100)
    : 0;

  return (
    <>
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl shadow-lg text-sm font-semibold
              ${toast.ok ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"}`}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* New task modal */}
      <AnimatePresence>
        {showModal && (
          <NewTaskModal
            onClose={() => setShowModal(false)}
            onSave={handleCreate}
          />
        )}
      </AnimatePresence>

      {/* Layout */}
      <div className="flex h-[calc(100vh-72px)] overflow-hidden bg-slate-50">

        {/* ── Sidebar: lists ─────────────────────────────────────────────── */}
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 220, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="shrink-0 bg-white border-r border-slate-100 flex flex-col overflow-hidden"
            >
              <div className="px-4 py-4 border-b border-slate-100">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">Mes listes</p>
                {loading && lists.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Chargement...
                  </div>
                ) : (
                  <div className="space-y-1">
                    {lists.map(list => (
                      <button
                        key={list.id}
                        onClick={() => setActiveList(list)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-left transition-all
                          ${activeList?.id === list.id
                            ? "bg-[#1a3557] text-white shadow-sm"
                            : "text-slate-600 hover:bg-slate-50"
                          }`}
                      >
                        <ListTodo className="h-4 w-4 shrink-0" />
                        <span className="truncate">{list.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* ── Main content ────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">

          {/* Toolbar */}
          <header className="shrink-0 bg-white border-b border-slate-100 px-5 py-3 flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(v => !v)}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <div className="flex-1 min-w-0">
              <h1 className="text-base font-semibold text-slate-900 truncate">
                {activeList?.title ?? "Tâches"}
              </h1>
              {!loading && (
                <p className="text-[11px] text-slate-400 leading-none mt-0.5">
                  {totalActive} active{totalActive !== 1 ? "s" : ""} · {totalCompleted} complétée{totalCompleted !== 1 ? "s" : ""}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Toggle completed */}
              <button
                onClick={() => setShowDone(v => !v)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border
                  ${showDone
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-500 border-transparent hover:border-slate-200"
                  }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complétées
              </button>

              {/* Refresh */}
              <button
                onClick={() => activeList && loadTasks(activeList, true)}
                disabled={syncing}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              </button>

              {/* New task */}
              <button
                onClick={() => setShowModal(true)}
                disabled={!activeList}
                className="flex items-center gap-1.5 bg-[#1a3557] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#234b7a] disabled:opacity-50 shadow-sm active:scale-95 transition-all"
              >
                <Plus className="h-4 w-4" /> Nouvelle tâche
              </button>
            </div>
          </header>

          {/* Search bar */}
          <div className="shrink-0 px-5 py-3 bg-white border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher dans vos tâches..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-sm text-slate-700 placeholder:text-slate-400 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
              />
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="mx-5 mt-3 flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-2.5 text-sm shrink-0">
              <AlertCircle className="h-4 w-4 shrink-0" />{error}
            </div>
          )}

          {/* Task list — scrollable */}
          <div className="flex-1 overflow-y-auto">
            {loading && tasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin" />
                <p className="text-sm">Chargement des tâches...</p>
              </div>
            ) : !activeList ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-400">
                <Inbox className="h-10 w-10 opacity-30" />
                <p className="text-sm">Aucune liste sélectionnée</p>
              </div>
            ) : filtered.length === 0 && !loading ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-400">
                <CheckCircle2 className="h-10 w-10 opacity-30" />
                <p className="text-sm font-medium">Aucune tâche{search ? " trouvée" : " active"}</p>
                <button
                  onClick={() => setShowModal(true)}
                  className="text-xs text-[#1a3557] font-semibold hover:underline"
                >
                  + Ajouter une tâche
                </button>
              </div>
            ) : (
              <div className="px-5 py-4 space-y-6">

                {/* Urgent */}
                {urgent.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-2 mb-3">
                      <AlertCircle className="h-4 w-4 text-rose-500" />
                      <h2 className="text-xs font-bold text-slate-600 uppercase tracking-widest">Urgent</h2>
                      <span className="text-[10px] font-bold bg-rose-100 text-rose-600 px-2 py-0.5 rounded-full">{urgent.length}</span>
                    </div>
                    <AnimatePresence>
                      {urgent.map(t => (
                        <TaskCard key={t.id} task={t} onToggle={handleToggle} onDelete={handleDelete} />
                      ))}
                    </AnimatePresence>
                  </section>
                )}

                {/* Normal active */}
                {normal.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-2 mb-3">
                      <Circle className="h-4 w-4 text-[#1a3557]" />
                      <h2 className="text-xs font-bold text-slate-600 uppercase tracking-widest">À faire</h2>
                      <span className="text-[10px] font-bold bg-[#f8f9fb] text-[#1a3557] px-2 py-0.5 rounded-full">{normal.length}</span>
                    </div>
                    <AnimatePresence>
                      {normal.map(t => (
                        <TaskCard key={t.id} task={t} onToggle={handleToggle} onDelete={handleDelete} />
                      ))}
                    </AnimatePresence>
                  </section>
                )}

                {/* Completed (only if toggled) */}
                {showDone && completed.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-2 mb-3">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      <h2 className="text-xs font-bold text-slate-600 uppercase tracking-widest">Complétées</h2>
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-600 px-2 py-0.5 rounded-full">{completed.length}</span>
                    </div>
                    <AnimatePresence>
                      {completed.map(t => (
                        <TaskCard key={t.id} task={t} onToggle={handleToggle} onDelete={handleDelete} />
                      ))}
                    </AnimatePresence>
                  </section>
                )}
              </div>
            )}
          </div>

          {/* Progress footer */}
          {tasks.length > 0 && (
            <div className="shrink-0 bg-white border-t border-slate-100 px-5 py-3">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span className="font-medium">Progression</span>
                <span className="font-bold text-slate-700">{pct}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-[#1a3557] rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Right panel: stats + AI ──────────────────────────────────────── */}
        <aside className="hidden xl:flex w-64 shrink-0 flex-col border-l border-slate-100 bg-white overflow-y-auto">

          {/* Stats */}
          <div className="px-5 py-5 border-b border-slate-100">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-4">Vue d'ensemble</p>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "Active", value: totalActive,    color: "text-[#1a3557]",    bg: "bg-[#f8f9fb]" },
                { label: "Urgentes", value: tasks.filter(t => t.status === "needsAction" && inferPriority(t) === "high").length, color: "text-rose-600", bg: "bg-rose-50" },
                { label: "Complétées", value: totalCompleted, color: "text-emerald-600", bg: "bg-emerald-50" },
                { label: "Listes", value: lists.length,  color: "text-violet-600",  bg: "bg-violet-50" },
              ].map(({ label, value, color, bg }) => (
                <div key={label} className={`${bg} rounded-2xl p-3 text-center`}>
                  <p className={`text-xl font-bold ${color}`}>{value}</p>
                  <p className="text-[10px] text-slate-400 font-medium mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Progress ring */}
          <div className="px-5 py-5 border-b border-slate-100 flex flex-col items-center gap-3">
            <svg viewBox="0 0 80 80" className="w-20 h-20">
              <circle cx="40" cy="40" r="30" fill="none" stroke="#f1f5f9" strokeWidth="8" />
              <circle
                cx="40" cy="40" r="30"
                fill="none"
                stroke="#1a3557"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 30}`}
                strokeDashoffset={`${2 * Math.PI * 30 * (1 - pct / 100)}`}
                transform="rotate(-90 40 40)"
                style={{ transition: "stroke-dashoffset 0.6s ease" }}
              />
              <text x="40" y="44" textAnchor="middle" className="text-xs font-bold fill-slate-700" fontSize="14" fontWeight="700">{pct}%</text>
            </svg>
            <p className="text-xs text-slate-500 text-center">Taux de complétion</p>
          </div>

        </aside>
      </div>
    </>
  );
};

export default Tasks;

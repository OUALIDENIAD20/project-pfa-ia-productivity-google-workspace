import { useCallback, useEffect, useRef, useState } from "react";
import {
  Folder, FileText, FileSpreadsheet, FileImage, Film, Archive,
  File, Star, Users, Search, RefreshCw, Upload, Plus,
  ChevronRight, Grid3X3, List, AlertCircle, Loader2, X,
  Download, Brain, Check, Home, Clock,
} from "lucide-react";
import { cn } from "@/src/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────
type DriveFileType = "folder" | "doc" | "sheet" | "pdf" | "image" | "video" | "zip" | "other";

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  type: DriveFileType;
  size?: string;
  modifiedTime: string;
  owners?: { displayName: string }[];
  shared: boolean;
  starred?: boolean;
  webViewLink?: string;
  thumbnailLink?: string;
}

type Section = "my" | "shared" | "starred" | "recent";

const API_URL = (import.meta as any).env?.VITE_API_URL ?? "http://127.0.0.1:8000";

// ─── MIME → type ──────────────────────────────────────────────────────────────
function mimeToType(mime: string): DriveFileType {
  if (mime === "application/vnd.google-apps.folder") return "folder";
  if (mime.includes("document") || mime.includes("word")) return "doc";
  if (mime.includes("spreadsheet") || mime.includes("excel") || mime.includes("csv")) return "sheet";
  if (mime.includes("pdf")) return "pdf";
  if (mime.includes("image")) return "image";
  if (mime.includes("video")) return "video";
  if (mime.includes("zip") || mime.includes("archive") || mime.includes("rar")) return "zip";
  return "other";
}

// ─── File config ──────────────────────────────────────────────────────────────
const FILE_CFG: Record<DriveFileType, { icon: React.ReactNode; bg: string; text: string; border: string }> = {
  folder: { icon: <Folder className="h-5 w-5" />,            bg: "bg-blue-50",    text: "text-blue-600",    border: "border-blue-100"   },
  doc:    { icon: <FileText className="h-5 w-5" />,          bg: "bg-indigo-50",  text: "text-indigo-600",  border: "border-indigo-100" },
  sheet:  { icon: <FileSpreadsheet className="h-5 w-5" />,   bg: "bg-emerald-50", text: "text-emerald-600", border: "border-emerald-100"},
  pdf:    { icon: <File className="h-5 w-5" />,              bg: "bg-red-50",     text: "text-red-600",     border: "border-red-100"    },
  image:  { icon: <FileImage className="h-5 w-5" />,         bg: "bg-violet-50",  text: "text-violet-600",  border: "border-violet-100" },
  video:  { icon: <Film className="h-5 w-5" />,              bg: "bg-amber-50",   text: "text-amber-600",   border: "border-amber-100"  },
  zip:    { icon: <Archive className="h-5 w-5" />,           bg: "bg-slate-50",   text: "text-slate-500",   border: "border-slate-200"  },
  other:  { icon: <File className="h-5 w-5" />,              bg: "bg-slate-50",   text: "text-slate-400",   border: "border-slate-200"  },
};

// ─── Format helpers ───────────────────────────────────────────────────────────
function formatSize(bytes?: string): string {
  if (!bytes) return "—";
  const b = parseInt(bytes);
  if (isNaN(b)) return "—";
  if (b < 1024) return `${b} o`;
  if (b < 1048576) return `${(b / 1024).toFixed(0)} Ko`;
  return `${(b / 1048576).toFixed(1)} Mo`;
}

function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const diff = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diff < 60)     return "À l'instant";
  if (diff < 3600)   return `il y a ${Math.floor(diff / 60)}min`;
  if (diff < 86400)  return `il y a ${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return `il y a ${Math.floor(diff / 86400)}j`;
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

// ─── Sidebar nav items ────────────────────────────────────────────────────────
const NAV: { key: Section; icon: React.ReactNode; label: string }[] = [
  { key: "my",      icon: <Home    className="h-4 w-4" />, label: "Mon Drive"  },
  { key: "recent",  icon: <Clock   className="h-4 w-4" />, label: "Récents"    },
  { key: "shared",  icon: <Users   className="h-4 w-4" />, label: "Partagés"   },
  { key: "starred", icon: <Star    className="h-4 w-4" />, label: "Suivis"     },
];

// ─── File Detail Panel ────────────────────────────────────────────────────────
function FileDetailPanel({
  file, onClose, onIngest, ingesting,
}: {
  file: DriveFile; onClose: () => void;
  onIngest: (file: DriveFile) => void; ingesting: boolean;
}) {
  const cfg = FILE_CFG[file.type];
  return (
    <aside className="w-72 shrink-0 border-l border-slate-100 bg-white flex flex-col overflow-y-auto">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
        <p className="text-sm font-bold text-slate-800">Détails</p>
        <button onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Thumbnail / Icon */}
      <div className={cn("mx-5 mt-5 rounded-2xl flex items-center justify-center h-36 border", cfg.bg, cfg.border)}>
        {file.thumbnailLink
          ? <img src={file.thumbnailLink} alt={file.name} className="max-h-full max-w-full rounded-xl object-cover" />
          : <div className={cn("h-12 w-12 flex items-center justify-center rounded-2xl", cfg.bg)}>
              <span className={cfg.text}>{cfg.icon}</span>
            </div>
        }
      </div>

      {/* Metadata */}
      <div className="px-5 py-4 space-y-3">
        <p className="text-sm font-bold text-slate-900 break-words leading-snug">{file.name}</p>
        {[
          { label: "Type",        value: file.mimeType.split(".").pop()?.toUpperCase() || "—" },
          { label: "Taille",      value: formatSize(file.size) },
          { label: "Modifié",     value: formatDate(file.modifiedTime) },
          { label: "Propriétaire",value: file.owners?.[0]?.displayName || "Moi" },
          { label: "Partagé",     value: file.shared ? "Oui" : "Non" },
        ].map(({ label, value }) => (
          <div key={label} className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide shrink-0">{label}</span>
            <span className="text-xs text-slate-700 text-right font-medium">{value}</span>
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="px-5 pb-5 mt-auto space-y-2">
        {file.webViewLink && (
          <a href={file.webViewLink} target="_blank" rel="noreferrer"
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl border-2 border-[#1a3557] text-[#1a3557] text-sm font-semibold hover:bg-slate-50 transition-colors shadow-sm">
            <Download className="h-4 w-4" /> Ouvrir dans Drive
          </a>
        )}
        {file.type !== "folder" && (
          <button onClick={() => onIngest(file)} disabled={ingesting}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-[#1a3557] text-white text-sm font-semibold hover:bg-[#234b7a] disabled:opacity-60 transition-colors shadow-sm">
            {ingesting
              ? <><Loader2 className="h-4 w-4 animate-spin" /> Indexation...</>
              : <><Brain className="h-4 w-4" /> Mémoire IA</>
            }
          </button>
        )}
      </div>
    </aside>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Documents() {
  const [files, setFiles]       = useState<DriveFile[]>([]);
  const [loading, setLoading]   = useState(false);
  const [syncing, setSyncing]   = useState(false);
  const [error, setError]       = useState("");
  const [section, setSection]   = useState<Section>("my");
  const [search, setSearch]     = useState("");
  const [view, setView]         = useState<"grid" | "list">("grid");
  const [selected, setSelected] = useState<DriveFile | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast]       = useState<{ msg: string; ok: boolean } | null>(null);
  const fileInput               = useRef<HTMLInputElement>(null);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  // ── Load files from real Drive ──────────────────────────────────────────────
  const loadFiles = useCallback(async (silent = false) => {
    silent ? setSyncing(true) : setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ section, max_results: "60" });
      if (search.trim()) params.append("query", search.trim());
      const res = await fetch(`${API_URL}/drive/files?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const items: DriveFile[] = (data.files ?? []).map((f: any) => ({
        ...f,
        type: mimeToType(f.mimeType ?? ""),
        shared: f.shared ?? false,
        starred: f.starred ?? false,
      }));
      setFiles(items);
    } catch {
      setError("Impossible de charger Google Drive. Vérifiez la connexion backend.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [section, search]);

  useEffect(() => { loadFiles(); }, [section]);

  // ── Ingest file to RAG memory ───────────────────────────────────────────────
  const handleIngest = async (file: DriveFile) => {
    setIngesting(true);
    try {
      const res = await fetch(`${API_URL}/drive/files/${file.id}/ingest`, { method: "POST" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      showToast(`✅ "${file.name}" indexé — ${data.chunks ?? 0} chunks`);
    } catch {
      showToast("❌ Erreur lors de l'indexation.", false);
    } finally {
      setIngesting(false);
    }
  };

  // ── Upload local file ───────────────────────────────────────────────────────
  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    const file = fileList[0];
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("source", "local");
      formData.append("filename", file.name);
      const res = await fetch(`${API_URL}/ingest`, { method: "POST", body: formData });
      if (!res.ok) throw new Error();
      const data = await res.json();
      showToast(`✅ "${file.name}" indexé — ${data.indexed ?? 0} chunks`);
    } catch {
      showToast("❌ Erreur lors de l'upload.", false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    handleUpload(e.dataTransfer.files);
  };

  // ── Filtered files ──────────────────────────────────────────────────────────
  const filtered  = files.filter(f => f.name.toLowerCase().includes(search.toLowerCase()));
  const folders   = filtered.filter(f => f.type === "folder");
  const fileItems = filtered.filter(f => f.type !== "folder");

  // ── Stats ───────────────────────────────────────────────────────────────────
  const stats = {
    total:   files.length,
    folders: files.filter(f => f.type === "folder").length,
    shared:  files.filter(f => f.shared).length,
    docs:    files.filter(f => ["doc","sheet","pdf"].includes(f.type)).length,
  };

  return (
    <>
      {/* Toast */}
      {toast && (
        <div className={cn(
          "fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-xl text-sm font-semibold",
          toast.ok ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
        )}>
          {toast.msg}
        </div>
      )}

      {/* Drag-drop overlay */}
      {dragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-blue-600/20 backdrop-blur-sm"
          onDragOver={e => e.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}>
          <div className="bg-white rounded-3xl border-2 border-dashed border-blue-400 px-16 py-12 text-center shadow-2xl">
            <Upload className="h-12 w-12 text-blue-400 mx-auto mb-4" />
            <p className="text-xl font-bold text-blue-700">Déposez vos fichiers</p>
            <p className="text-sm text-slate-500 mt-1">Ils seront indexés dans la mémoire IA</p>
          </div>
        </div>
      )}

      <div
        className="flex h-[calc(100vh-64px)] overflow-hidden bg-slate-50"
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDrop={onDrop}
      >
        {/* ── Sidebar ──────────────────────────────────────────────────────── */}
        <aside className="hidden lg:flex w-56 shrink-0 flex-col gap-1 border-r border-slate-100 bg-white px-3 py-5 overflow-y-auto">
          {/* Upload button */}
          <button onClick={() => fileInput.current?.click()}
            className="flex items-center justify-center gap-2 w-full bg-[#1a3557] hover:bg-[#234b7a] text-white rounded-2xl py-2.5 text-sm font-bold shadow-sm transition-all active:scale-95 mb-3">
            <Plus className="h-4 w-4" /> Indexer un fichier
          </button>
          <input ref={fileInput} type="file" hidden onChange={e => handleUpload(e.target.files)} />

          {/* Nav */}
          {NAV.map(({ key, icon, label }) => (
            <button key={key} onClick={() => { setSection(key); setSelected(null); }}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left",
                section === key
                  ? "bg-[#1a3557] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50"
              )}>
              {icon} {label}
            </button>
          ))}

          {/* Stats */}
          <div className="mt-auto pt-4 border-t border-slate-100">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3">
              Statistiques
            </p>
            <div className="space-y-2">
              {[
                { label: "Fichiers total", value: stats.total,   color: "text-blue-600",    bg: "bg-blue-50"    },
                { label: "Dossiers",       value: stats.folders, color: "text-indigo-600",  bg: "bg-indigo-50"  },
                { label: "Partagés",       value: stats.shared,  color: "text-violet-600",  bg: "bg-violet-50"  },
                { label: "Documents",      value: stats.docs,    color: "text-emerald-600", bg: "bg-emerald-50" },
              ].map(({ label, value, color, bg }) => (
                <div key={label} className={cn("flex items-center justify-between px-3 py-2 rounded-xl", bg)}>
                  <span className="text-[11px] text-slate-500 font-medium">{label}</span>
                  <span className={cn("text-sm font-bold", color)}>{value}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* ── Main area ─────────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">

          {/* Toolbar */}
          <header className="shrink-0 flex items-center gap-3 px-6 py-3 bg-white border-b border-slate-100">
            {/* Breadcrumb */}
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <span className="text-xs text-slate-400 font-medium">Google Drive</span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
              <span className="text-sm font-bold text-slate-900 capitalize">
                {NAV.find(n => n.key === section)?.label}
              </span>
              {!loading && (
                <span className="text-xs text-slate-400 ml-1">({filtered.length})</span>
              )}
            </div>

            {/* Search */}
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") loadFiles(); }}
                placeholder="Rechercher... (Entrée)"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-sm text-slate-700 placeholder:text-slate-400 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
              />
            </div>

            {/* Refresh */}
            <button onClick={() => loadFiles(true)} disabled={syncing}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-60"
              title="Rafraîchir">
              <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
            </button>

            {/* View toggle */}
            <div className="flex bg-slate-100 rounded-xl p-0.5 gap-0.5">
              {([
                { v: "grid" as const, icon: <Grid3X3 className="h-3.5 w-3.5" /> },
                { v: "list" as const, icon: <List    className="h-3.5 w-3.5" /> },
              ]).map(({ v, icon }) => (
                <button key={v} onClick={() => setView(v)}
                  className={cn("p-1.5 rounded-lg transition-all",
                    view === v ? "bg-white shadow-sm text-[#1a3557]" : "text-slate-500 hover:text-slate-800")}>
                  {icon}
                </button>
              ))}
            </div>
          </header>

          {/* Error banner */}
          {error && (
            <div className="mx-6 mt-3 shrink-0 flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />{error}
            </div>
          )}

          {/* Content — scrollable */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin" />
                <p className="text-sm">Chargement de Google Drive...</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-400">
                <Folder className="h-10 w-10 opacity-30" />
                <p className="text-sm font-medium">Aucun fichier trouvé</p>
              </div>
            ) : view === "grid" ? (
              /* ── GRID VIEW ──────────────────────────────────────────────── */
              <div className="px-6 py-5 space-y-6">

                {folders.length > 0 && (
                  <section>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                      Dossiers ({folders.length})
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
                      {folders.map(file => {
                        const cfg = FILE_CFG[file.type];
                        return (
                          <button key={file.id}
                            onClick={() => setSelected(selected?.id === file.id ? null : file)}
                            className={cn(
                              "group relative flex flex-col items-center gap-2.5 p-4 rounded-2xl border transition-all hover:shadow-sm",
                              selected?.id === file.id
                                ? "bg-blue-50 border-[#1a3557] ring-1 ring-[#1a3557]"
                                : "bg-white border-slate-100 hover:border-slate-300 hover:bg-slate-50/40"
                            )}>
                            <div className={cn("h-12 w-12 flex items-center justify-center rounded-2xl", cfg.bg)}>
                              <span className={cfg.text}>{cfg.icon}</span>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-800 text-center line-clamp-2 leading-tight w-full">
                              {file.name}
                            </p>
                            {file.shared && (
                              <span className="absolute top-2 right-2">
                                <Users className="h-3 w-3 text-slate-400" />
                              </span>
                            )}
                            {file.starred && (
                              <span className="absolute top-2 left-2">
                                <Star className="h-3 w-3 text-amber-400 fill-amber-400" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {fileItems.length > 0 && (
                  <section>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                      Fichiers ({fileItems.length})
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
                      {fileItems.map(file => {
                        const cfg = FILE_CFG[file.type];
                        return (
                          <button key={file.id}
                            onClick={() => setSelected(selected?.id === file.id ? null : file)}
                            className={cn(
                              "group relative flex flex-col items-center gap-2.5 p-4 rounded-2xl border transition-all hover:shadow-sm",
                              selected?.id === file.id
                                ? "bg-blue-50 border-[#1a3557] ring-1 ring-[#1a3557]"
                                : "bg-white border-slate-100 hover:border-slate-200 hover:shadow-sm"
                            )}>
                            <div className={cn("h-12 w-12 flex items-center justify-center rounded-2xl", cfg.bg)}>
                              <span className={cfg.text}>{cfg.icon}</span>
                            </div>
                            <div className="w-full text-center">
                              <p className="text-[11px] font-semibold text-slate-800 line-clamp-2 leading-tight">{file.name}</p>
                              <p className="text-[10px] text-slate-400 mt-0.5">{formatSize(file.size)}</p>
                            </div>
                            {file.starred && (
                              <span className="absolute top-2 left-2">
                                <Star className="h-3 w-3 text-amber-400 fill-amber-400" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            ) : (
              /* ── LIST VIEW ──────────────────────────────────────────────── */
              <div className="px-6 py-4">
                <div className="grid grid-cols-[2fr_1fr_1fr_1fr_36px] gap-4 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1">
                  <span>Nom</span><span>Propriétaire</span><span>Modifié</span><span>Taille</span><span />
                </div>
                {filtered.map(file => {
                  const cfg = FILE_CFG[file.type];
                  const isSelected = selected?.id === file.id;
                  return (
                    <button key={file.id}
                      onClick={() => setSelected(isSelected ? null : file)}
                      className={cn(
                        "w-full grid grid-cols-[2fr_1fr_1fr_1fr_36px] gap-4 px-3 py-3 rounded-xl text-left transition-all items-center border mb-0.5",
                        isSelected
                          ? "bg-blue-50 border-[#1a3557]"
                          : "bg-white border-transparent hover:bg-slate-50 hover:border-slate-100"
                      )}>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn("h-8 w-8 shrink-0 flex items-center justify-center rounded-xl", cfg.bg)}>
                          <span className={cfg.text}>{cfg.icon}</span>
                        </div>
                        <span className="text-sm font-medium text-slate-800 truncate">{file.name}</span>
                        {file.shared && <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                        {file.starred && <Star className="h-3.5 w-3.5 shrink-0 text-amber-400 fill-amber-400" />}
                      </div>
                      <span className="text-xs text-slate-500 truncate">{file.owners?.[0]?.displayName || "Moi"}</span>
                      <span className="text-xs text-slate-500">{formatDate(file.modifiedTime)}</span>
                      <span className="text-xs text-slate-500">{formatSize(file.size)}</span>
                      <span className="flex items-center justify-center">
                        {isSelected && <Check className="h-4 w-4 text-[#1a3557]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Detail panel (right) ─────────────────────────────────────────── */}
        {selected && (
          <FileDetailPanel
            file={selected}
            onClose={() => setSelected(null)}
            onIngest={handleIngest}
            ingesting={ingesting}
          />
        )}
      </div>
    </>
  );
}

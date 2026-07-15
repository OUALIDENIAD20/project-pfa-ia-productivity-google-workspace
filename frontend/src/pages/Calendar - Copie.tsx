import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  MapPin,
  Users,
  Sparkles,
  Zap,
  Trash2,
  Edit3,
  X,
  Loader2,
  RefreshCw,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isToday,
  addMonths,
  subMonths,
  isSameDay,
  parseISO,
  startOfDay,
  endOfDay,
} from 'date-fns';
import { fr } from 'date-fns/locale';
import { cn } from '@/src/lib/utils';
import {
  getCalendarEvents,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  getCalendarStatus,
} from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'travail' | 'personnel' | 'important' | 'autre';

interface CalEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  type: EventType;
  location?: string;
  participants?: string[];
  description?: string;
  googleId?: string; // ID natif Google Calendar
}

interface NewEventForm {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  type: EventType;
  location: string;
  description: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function colorForType(type: EventType) {
  switch (type) {
    case 'travail':   return { dot: 'bg-blue-500',    badge: 'bg-blue-50 text-blue-700 border-blue-100',   bar: 'bg-blue-600' };
    case 'important': return { dot: 'bg-red-500',     badge: 'bg-red-50 text-red-700 border-red-100',       bar: 'bg-red-500'  };
    case 'personnel': return { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-100', bar: 'bg-emerald-500' };
    default:          return { dot: 'bg-slate-400',   badge: 'bg-slate-50 text-slate-600 border-slate-200', bar: 'bg-slate-400' };
  }
}

function parseGoogleEvent(raw: any): CalEvent {
  const start = raw.start?.dateTime ? parseISO(raw.start.dateTime) : parseISO(raw.start?.date ?? raw.start);
  const end   = raw.end?.dateTime   ? parseISO(raw.end.dateTime)   : parseISO(raw.end?.date   ?? raw.end);

  // Heuristic type detection from Google Calendar colorId or summary keywords
  let type: EventType = 'travail';
  const title = (raw.summary ?? '').toLowerCase();
  if (/déjeuner|dîner|fête|anniversaire|perso|famille|amis/i.test(title)) type = 'personnel';
  if (/urgent|important|critique|deadline|impératif/i.test(title)) type = 'important';

  return {
    id: raw.id ?? String(Math.random()),
    googleId: raw.id,
    title: raw.summary ?? '(Sans titre)',
    start,
    end,
    type,
    location: raw.location,
    description: raw.description,
    participants: raw.attendees?.map((a: any) => a.displayName || a.email) ?? [],
  };
}

// ─── Create / Edit Event Modal ────────────────────────────────────────────────

function EventModal({
  initialDate,
  editEvent,
  onSave,
  onDelete,
  onClose,
}: {
  initialDate: Date;
  editEvent?: CalEvent | null;
  onSave: (form: NewEventForm, id?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<NewEventForm>({
    title: editEvent?.title ?? '',
    date: format(editEvent?.start ?? initialDate, 'yyyy-MM-dd'),
    startTime: editEvent ? format(editEvent.start, 'HH:mm') : '09:00',
    endTime:   editEvent ? format(editEvent.end,   'HH:mm') : '10:00',
    type: editEvent?.type ?? 'travail',
    location: editEvent?.location ?? '',
    description: editEvent?.description ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof NewEventForm, v: string) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  const handleSave = async () => {
    if (!form.title.trim()) { setError('Le titre est obligatoire.'); return; }
    setSaving(true); setError('');
    try {
      await onSave(form, editEvent?.googleId);
      onClose();
    } catch { setError('Erreur lors de la sauvegarde.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!editEvent?.googleId || !onDelete) return;
    if (!window.confirm('Supprimer cet événement ?')) return;
    setDeleting(true);
    try { await onDelete(editEvent.googleId); onClose(); }
    catch { setError('Erreur lors de la suppression.'); }
    finally { setDeleting(false); }
  };

  const typeOptions: { value: EventType; label: string; color: string }[] = [
    { value: 'travail',   label: 'Travail',    color: 'bg-blue-500' },
    { value: 'personnel', label: 'Personnel',  color: 'bg-emerald-500' },
    { value: 'important', label: 'Important',  color: 'bg-red-500' },
    { value: 'autre',     label: 'Autre',      color: 'bg-slate-400' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">
            {editEvent ? 'Modifier l\'événement' : 'Nouvel événement'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <div className="px-7 py-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />{error}
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Titre *</label>
            <input
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="Nom de l'événement"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
            />
          </div>

          {/* Date + Times */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-3 sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Date</label>
              <input type="date" value={form.date} onChange={(e) => set('date', e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Début</label>
              <input type="time" value={form.startTime} onChange={(e) => set('startTime', e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Fin</label>
              <input type="time" value={form.endTime} onChange={(e) => set('endTime', e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all" />
            </div>
          </div>

          {/* Type */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Type</label>
            <div className="flex gap-2 flex-wrap">
              {typeOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => set('type', opt.value)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all',
                    form.type === opt.value
                      ? 'border-current bg-white shadow-sm scale-105'
                      : 'border-transparent bg-slate-100 text-slate-500 hover:bg-slate-200'
                  )}
                  style={form.type === opt.value ? { color: opt.color.replace('bg-', '') } : {}}
                >
                  <span className={cn('h-2 w-2 rounded-full', opt.color)} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Lieu (optionnel)</label>
            <div className="relative">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={form.location}
                onChange={(e) => set('location', e.target.value)}
                placeholder="Salle, adresse..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Description (optionnel)</label>
            <textarea
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              rows={3}
              placeholder="Notes, ordre du jour..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-7 py-5 border-t border-slate-100 flex items-center justify-between gap-3">
          <div>
            {editEvent?.googleId && onDelete && (
              <button onClick={handleDelete} disabled={deleting}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-red-500 hover:bg-red-50 transition-colors disabled:opacity-60">
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Supprimer
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <button onClick={onClose} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-500 hover:bg-slate-100 transition-colors">
              Annuler
            </button>
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors shadow-sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {editEvent ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Calendar Page ───────────────────────────────────────────────────────

const CalendarPage: React.FC = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState<boolean | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalEvent | null>(null);
  const [modalDate, setModalDate] = useState(new Date());

  // View
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const eventsOnSelected = events.filter((e) => isSameDay(e.start, selectedDate));

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  // ── Load events for current month ──────────────────────────────────────────

  const loadEvents = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setSyncing(true);
    setError('');
    try {
      const timeMin = monthStart.toISOString();
      const timeMax = monthEnd.toISOString();
      const data = await getCalendarEvents(timeMin, timeMax, 100);
      const raw: any[] = data.events ?? data ?? [];
      setEvents(raw.map(parseGoogleEvent));
      setConnected(true);
    } catch (e: any) {
      setConnected(false);
      if (!silent) setError('Impossible de charger le calendrier Google. Vérifiez la connexion.');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [currentDate]);

  // Check connection on mount, then load
  useEffect(() => {
    getCalendarStatus().then((s) => {
      setConnected(s.connected);
      if (s.connected) loadEvents();
    });
  }, []);

  // Reload when month changes
  useEffect(() => {
    if (connected) loadEvents(true);
  }, [currentDate]);

  // ── Create / Update event ──────────────────────────────────────────────────

  const handleSave = async (form: NewEventForm, googleId?: string) => {
    const startDT = new Date(`${form.date}T${form.startTime}:00`);
    const endDT   = new Date(`${form.date}T${form.endTime}:00`);

    const payload = {
      summary: form.title,
      start: { dateTime: startDT.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      end:   { dateTime: endDT.toISOString(),   timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      location: form.location || undefined,
      description: form.description || undefined,
    };

    if (googleId) {
      await updateCalendarEvent(googleId, payload);
      showToast('✅ Événement modifié');
    } else {
      await createCalendarEvent(payload);
      showToast('✅ Événement créé');
    }
    await loadEvents(true);
  };

  const handleDelete = async (googleId: string) => {
    await deleteCalendarEvent(googleId);
    showToast('🗑 Événement supprimé');
    await loadEvents(true);
  };

  // ── Open modal helpers ─────────────────────────────────────────────────────

  const openNewEvent = (date: Date) => {
    setEditingEvent(null);
    setModalDate(date);
    setShowModal(true);
  };

  const openEditEvent = (e: CalEvent) => {
    setEditingEvent(e);
    setModalDate(e.start);
    setShowModal(true);
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Toast */}
      {toast && (
        <div className={cn(
          'fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-xl text-sm font-semibold transition-all',
          toast.ok ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        )}>
          {toast.msg}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <EventModal
          initialDate={modalDate}
          editEvent={editingEvent}
          onSave={handleSave}
          onDelete={editingEvent ? handleDelete : undefined}
          onClose={() => setShowModal(false)}
        />
      )}

      <div className="flex h-[calc(100vh-5rem)] gap-6 p-6 overflow-hidden">

        {/* ── Left: Calendar Grid ──────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 bg-white rounded-3xl border border-gray-100 shadow-sm flex flex-col overflow-hidden">

          {/* Toolbar */}
          <div className="shrink-0 px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-white">
            <div className="flex items-center gap-4">
              <h2 className="text-xl font-bold text-gray-900 capitalize">
                {format(currentDate, 'MMMM yyyy', { locale: fr })}
              </h2>
              <div className="flex border border-gray-100 rounded-xl overflow-hidden p-0.5 bg-gray-50">
                <button onClick={() => setCurrentDate(subMonths(currentDate, 1))}
                  className="p-2 hover:bg-white rounded-lg hover:shadow-sm transition-all text-gray-400 hover:text-gray-900">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button onClick={() => { setCurrentDate(new Date()); setSelectedDate(new Date()); }}
                  className="px-3 py-1.5 text-xs font-bold text-gray-600 hover:text-gray-900 transition-colors">
                  Aujourd'hui
                </button>
                <button onClick={() => setCurrentDate(addMonths(currentDate, 1))}
                  className="p-2 hover:bg-white rounded-lg hover:shadow-sm transition-all text-gray-400 hover:text-gray-900">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Sync status */}
              <div className="flex items-center gap-1.5">
                {connected === null && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
                {connected === true && (
                  <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Google Calendar
                  </span>
                )}
                {connected === false && (
                  <span className="flex items-center gap-1.5 text-xs text-red-500 font-medium">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Non connecté
                  </span>
                )}
                <button onClick={() => loadEvents(true)} disabled={syncing}
                  className="ml-1 p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors disabled:opacity-60"
                  title="Rafraîchir">
                  <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                </button>
              </div>
            </div>

            <button onClick={() => openNewEvent(selectedDate)}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-blue-700 shadow-sm shadow-blue-200 transition-all active:scale-95">
              <Plus className="h-4 w-4" /> Nouvel événement
            </button>
          </div>

          {/* Error banner */}
          {error && (
            <div className="mx-6 mt-3 shrink-0 flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />{error}
            </div>
          )}

          {/* Day headers */}
          <div className="shrink-0 grid grid-cols-7 border-b border-gray-50">
            {['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'].map((d) => (
              <div key={d} className="py-3 text-center text-[11px] font-bold uppercase tracking-widest text-gray-400 bg-gray-50/40">
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-slate-400">
                <Loader2 className="h-8 w-8 animate-spin" />
                <span className="text-sm">Chargement du calendrier...</span>
              </div>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-7 grid-rows-6 overflow-hidden">
              {days.map((day, idx) => {
                const dateEvents = events.filter((e) => isSameDay(e.start, day));
                const isSelected = isSameDay(day, selectedDate);
                const isCurrentMonth = isSameMonth(day, monthStart);
                return (
                  <div
                    key={idx}
                    onClick={() => setSelectedDate(day)}
                    className={cn(
                      'border-b border-r border-gray-50 p-2 cursor-pointer transition-colors relative group overflow-hidden',
                      !isCurrentMonth ? 'bg-gray-50/40 opacity-50' : 'hover:bg-blue-50/30',
                      isSelected ? 'bg-blue-50/60 ring-1 ring-inset ring-blue-200' : ''
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className={cn(
                        'h-7 w-7 flex items-center justify-center rounded-full text-xs font-bold transition-colors',
                        isToday(day) ? 'bg-blue-600 text-white' : isSelected ? 'text-blue-700' : 'text-gray-700'
                      )}>
                        {format(day, 'd')}
                      </span>
                      <button
                        onClick={(e) => { e.stopPropagation(); openNewEvent(day); }}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-lg hover:bg-white/80 text-blue-500"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="mt-1 space-y-0.5">
                      {dateEvents.slice(0, 3).map((ev) => {
                        const c = colorForType(ev.type);
                        return (
                          <div
                            key={ev.id}
                            onClick={(e) => { e.stopPropagation(); setSelectedDate(day); openEditEvent(ev); }}
                            className={cn('flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold truncate border cursor-pointer hover:brightness-95 transition-all', c.badge)}
                          >
                            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', c.dot)} />
                            {format(ev.start, 'HH:mm')} {ev.title}
                          </div>
                        );
                      })}
                      {dateEvents.length > 3 && (
                        <p className="text-[10px] text-slate-400 font-medium pl-1">+{dateEvents.length - 3} autres</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Right Sidebar ────────────────────────────────────────────────── */}
        <div className="w-80 shrink-0 flex flex-col gap-4 overflow-y-auto">

          {/* Selected day detail */}
          <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 flex flex-col">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-xs font-bold text-blue-600 uppercase tracking-widest capitalize">
                  {format(selectedDate, 'EEEE', { locale: fr })}
                </p>
                <h3 className="text-xl font-bold text-gray-900 mt-0.5">
                  {format(selectedDate, 'do MMMM', { locale: fr })}
                </h3>
              </div>
              <button
                onClick={() => openNewEvent(selectedDate)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
              {eventsOnSelected.length > 0 ? (
                eventsOnSelected.map((ev) => {
                  const c = colorForType(ev.type);
                  return (
                    <div
                      key={ev.id}
                      className="relative pl-4 before:absolute before:left-0 before:top-1 before:bottom-1 before:w-1 before:rounded-full"
                      style={{ '--tw-before-bg': c.bar } as any}
                    >
                      <div className={cn('absolute left-0 top-1 bottom-1 w-1 rounded-full', c.bar)} />
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-gray-900 leading-snug truncate">{ev.title}</h4>
                          <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                            <Clock className="h-3 w-3 shrink-0" />
                            {format(ev.start, 'HH:mm')} – {format(ev.end, 'HH:mm')}
                          </div>
                          {ev.location && (
                            <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-500">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </div>
                          )}
                          {ev.participants && ev.participants.length > 0 && (
                            <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-500">
                              <Users className="h-3 w-3 shrink-0" />
                              <span className="truncate">{ev.participants.slice(0, 2).join(', ')}{ev.participants.length > 2 ? ` +${ev.participants.length - 2}` : ''}</span>
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => openEditEvent(ev)}
                          className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <div className="h-12 w-12 bg-slate-50 rounded-full flex items-center justify-center mb-3">
                    <Zap className="h-6 w-6 text-slate-200" />
                  </div>
                  <p className="text-sm text-slate-400 font-medium">Aucun événement ce jour.</p>
                  <button
                    onClick={() => openNewEvent(selectedDate)}
                    className="mt-3 text-xs font-bold text-blue-600 hover:underline"
                  >
                    Ajouter un événement
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Stats strip */}
          <section className="bg-white rounded-2xl border border-gray-100 shadow-sm px-5 py-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3">Ce mois-ci</p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Total', value: events.length, color: 'text-blue-600' },
                { label: 'Travail', value: events.filter(e => e.type === 'travail').length, color: 'text-blue-500' },
                { label: 'Perso', value: events.filter(e => e.type === 'personnel').length, color: 'text-emerald-500' },
              ].map(({ label, value, color }) => (
                <div key={label} className="text-center">
                  <p className={cn('text-2xl font-bold', color)}>{value}</p>
                  <p className="text-[10px] text-slate-400 font-medium mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          </section>

          {/* AI tip */}
          <section className="flex-1 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden"
            style={{ background: 'linear-gradient(135deg, #3b82f6 0%, #6366f1 60%, #8b5cf6 100%)' }}>
            <div className="relative z-10">
              <h4 className="text-base font-bold mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-300" /> Conseil IA
              </h4>
              <p className="text-white/85 text-xs leading-relaxed">
                {eventsOnSelected.length === 0
                  ? `${format(selectedDate, 'EEEE', { locale: fr })} est libre — profitez-en pour avancer sur un projet en attente.`
                  : `Vous avez ${eventsOnSelected.length} événement(s) ce jour. Pensez à préparer les points importants à l'avance.`
                }
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <button
                  onClick={() => openNewEvent(selectedDate)}
                  className="w-full bg-white text-blue-700 py-2.5 rounded-xl font-bold text-xs shadow hover:scale-[1.02] transition-all">
                  Bloquer un créneau
                </button>
                <button className="w-full bg-white/10 text-white font-bold py-2.5 rounded-xl text-xs border border-white/20 hover:bg-white/20 transition-all">
                  Me rappeler demain
                </button>
              </div>
            </div>
            <div className="absolute -bottom-8 -right-8 h-28 w-28 bg-white/10 rounded-full blur-2xl" />
          </section>
        </div>
      </div>
    </>
  );
};

export default CalendarPage;

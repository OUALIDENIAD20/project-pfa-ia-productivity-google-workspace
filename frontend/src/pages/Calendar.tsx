import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Plus, Clock, MapPin, Users,
  Sparkles, Zap, Trash2, Edit3, X, Loader2, RefreshCw,
  AlertCircle, Check, Calendar as CalIcon, Grid3X3, List,
} from 'lucide-react';
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth,
  isToday, addMonths, subMonths, isSameDay, parseISO,
  startOfWeek, endOfWeek, addWeeks, subWeeks, addDays,
  getDay, differenceInMinutes, setHours, setMinutes,
} from 'date-fns';
import { fr } from 'date-fns/locale';
import { cn } from '@/src/lib/utils';
import {
  getCalendarEvents, createCalendarEvent,
  updateCalendarEvent, deleteCalendarEvent, getCalendarStatus,
} from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────
type ViewMode = 'month' | 'week' | 'day';
type EventType = 'travail' | 'personnel' | 'important' | 'autre';

interface CalEvent {
  id: string; googleId?: string;
  title: string; start: Date; end: Date;
  type: EventType; location?: string;
  participants?: string[]; description?: string;
  allDay?: boolean;
}
interface NewEventForm {
  title: string; date: string; startTime: string; endTime: string;
  type: EventType; location: string; description: string; allDay: boolean;
}

// ─── Color map ────────────────────────────────────────────────────────────────
const COLORS: Record<EventType, { bg: string; text: string; border: string; solid: string; dot: string }> = {
  travail:   { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200',   solid: 'bg-blue-600',    dot: 'bg-blue-500' },
  important: { bg: 'bg-red-50',     text: 'text-red-700',     border: 'border-red-200',    solid: 'bg-red-500',     dot: 'bg-red-500' },
  personnel: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200',solid: 'bg-emerald-500', dot: 'bg-emerald-500' },
  autre:     { bg: 'bg-violet-50',  text: 'text-violet-700',  border: 'border-violet-200', solid: 'bg-violet-500',  dot: 'bg-violet-400' },
};

function parseGoogleEvent(raw: any): CalEvent {
  const start = raw.start?.dateTime ? parseISO(raw.start.dateTime) : parseISO(raw.start?.date ?? raw.start);
  const end   = raw.end?.dateTime   ? parseISO(raw.end.dateTime)   : parseISO(raw.end?.date ?? raw.end);
  let type: EventType = 'travail';
  const t = (raw.summary ?? '').toLowerCase();
  if (/déjeuner|dîner|fête|anniversaire|perso|famille|amis/i.test(t)) type = 'personnel';
  if (/urgent|important|critique|deadline|impératif/i.test(t)) type = 'important';
  return {
    id: raw.id ?? String(Math.random()), googleId: raw.id,
    title: raw.summary ?? '(Sans titre)', start, end, type,
    location: raw.location, description: raw.description,
    participants: raw.attendees?.map((a: any) => a.displayName || a.email) ?? [],
    allDay: !raw.start?.dateTime,
  };
}

// ─── Hours array (0‑23) ───────────────────────────────────────────────────────
const HOURS = Array.from({ length: 24 }, (_, i) => i);

// ─── Event Modal ──────────────────────────────────────────────────────────────
function EventModal({ initialDate, editEvent, onSave, onDelete, onClose }: {
  initialDate: Date; editEvent?: CalEvent | null;
  onSave: (f: NewEventForm, id?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<NewEventForm>({
    title:       editEvent?.title ?? '',
    date:        format(editEvent?.start ?? initialDate, 'yyyy-MM-dd'),
    startTime:   editEvent ? format(editEvent.start, 'HH:mm') : '09:00',
    endTime:     editEvent ? format(editEvent.end,   'HH:mm') : '10:00',
    type:        editEvent?.type ?? 'travail',
    location:    editEvent?.location ?? '',
    description: editEvent?.description ?? '',
    allDay:      editEvent?.allDay ?? false,
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState('');

  const set = (k: keyof NewEventForm, v: any) => setForm(p => ({ ...p, [k]: v }));

  const handleSave = async () => {
    if (!form.title.trim()) { setErr('Le titre est obligatoire.'); return; }
    setSaving(true); setErr('');
    try { await onSave(form, editEvent?.googleId); onClose(); }
    catch { setErr('Erreur lors de la sauvegarde.'); setSaving(false); }
  };
  const handleDelete = async () => {
    if (!editEvent?.googleId || !onDelete) return;
    if (!window.confirm('Supprimer cet événement ?')) return;
    setDeleting(true);
    try { await onDelete(editEvent.googleId); onClose(); }
    catch { setErr('Erreur suppression.'); setDeleting(false); }
  };

  const types: { v: EventType; label: string }[] = [
    { v: 'travail', label: 'Travail' }, { v: 'personnel', label: 'Personnel' },
    { v: 'important', label: 'Important' }, { v: 'autre', label: 'Autre' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
        {/* header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
          <h2 className="font-bold text-slate-900">{editEvent ? 'Modifier' : 'Nouvel événement'}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700"><X className="h-5 w-5" /></button>
        </div>
        {/* body */}
        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          {err && <div className="flex items-center gap-2 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5 text-sm text-red-700"><AlertCircle className="h-4 w-4 shrink-0"/>{err}</div>}

          <input value={form.title} onChange={e => set('title', e.target.value)}
            placeholder="Titre de l'événement *"
            className="w-full text-base font-semibold border-0 border-b-2 border-slate-100 focus:border-blue-500 outline-none py-2 bg-transparent text-slate-900 placeholder:text-slate-400 transition-colors" />

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <div onClick={() => set('allDay', !form.allDay)}
              className={cn('h-5 w-9 rounded-full transition-colors relative', form.allDay ? 'bg-[#1a3557]' : 'bg-slate-200')}>
              <div className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', form.allDay ? 'translate-x-4' : 'translate-x-0.5')} />
            </div>
            <span className="text-sm text-slate-600 font-medium">Toute la journée</span>
          </label>

          <div className={cn('grid gap-3', form.allDay ? 'grid-cols-1' : 'grid-cols-3')}>
            <div className={form.allDay ? '' : 'col-span-1'}>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Date</label>
              <input type="date" value={form.date} onChange={e => set('date', e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"/>
            </div>
            {!form.allDay && (<>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Début</label>
                <input type="time" value={form.startTime} onChange={e => set('startTime', e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"/>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Fin</label>
                <input type="time" value={form.endTime} onChange={e => set('endTime', e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"/>
              </div>
            </>)}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Catégorie</label>
            <div className="flex gap-2 flex-wrap">
              {types.map(({ v, label }) => {
                const c = COLORS[v];
                return (
                  <button key={v} onClick={() => set('type', v)}
                    className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all',
                      form.type === v ? `${c.bg} ${c.text} ${c.border} shadow-sm` : 'bg-slate-100 text-slate-500 border-transparent hover:bg-slate-200')}>
                    <span className={cn('h-2 w-2 rounded-full', c.dot)} />{label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative">
            <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-slate-400"/>
            <input value={form.location} onChange={e => set('location', e.target.value)}
              placeholder="Ajouter un lieu" className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 py-2.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"/>
          </div>

          <textarea value={form.description} onChange={e => set('description', e.target.value)}
            rows={3} placeholder="Description ou notes..."
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-all"/>
        </div>
        {/* footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between shrink-0">
          <div>
            {editEvent?.googleId && onDelete && (
              <button onClick={handleDelete} disabled={deleting}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-500 hover:bg-red-50 transition-colors disabled:opacity-60">
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin"/> : <Trash2 className="h-3.5 w-3.5"/>} Supprimer
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-500 hover:bg-slate-100">Annuler</button>
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-bold bg-[#1a3557] text-white hover:bg-[#234b7a] disabled:opacity-60 shadow-sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {editEvent ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Week / Day time-grid ─────────────────────────────────────────────────────
function TimeGrid({ days, events, onSlotClick, onEventClick }: {
  days: Date[]; events: CalEvent[];
  onSlotClick: (date: Date) => void;
  onEventClick: (ev: CalEvent) => void;
}) {
  const HOUR_H = 60; // px per hour
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 7 * HOUR_H;
  }, []);

  const colCount = days.length;

  function eventsForDay(day: Date) {
    return events.filter(e => isSameDay(e.start, day) && !e.allDay);
  }
  function topPct(ev: CalEvent) {
    const mins = ev.start.getHours() * 60 + ev.start.getMinutes();
    return (mins / 60) * HOUR_H;
  }
  function heightPx(ev: CalEvent) {
    const dur = differenceInMinutes(ev.end, ev.start);
    return Math.max((dur / 60) * HOUR_H, 20);
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Day headers */}
      <div className={cn('grid shrink-0 border-b border-slate-100 bg-white', `grid-cols-[56px_repeat(${colCount},1fr)]`)}>
        <div className="border-r border-slate-100" />
        {days.map(day => (
          <div key={day.toISOString()} className="py-3 text-center border-r border-slate-50 last:border-r-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {format(day, 'EEE', { locale: fr })}
            </p>
            <p className={cn('mx-auto mt-1 h-8 w-8 flex items-center justify-center rounded-full text-sm font-bold',
              isToday(day) ? 'bg-[#1a3557] text-white' : 'text-slate-900')}>
              {format(day, 'd')}
            </p>
          </div>
        ))}
      </div>

      {/* Scrollable time area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden">
        <div className={cn('grid relative', `grid-cols-[56px_repeat(${colCount},1fr)]`)}
          style={{ height: HOUR_H * 24 }}>

          {/* Hour labels */}
          <div className="relative border-r border-slate-100">
            {HOURS.map(h => (
              <div key={h} className="absolute w-full pr-2 flex justify-end"
                style={{ top: h * HOUR_H - 8 }}>
                {h > 0 && <span className="text-[10px] text-slate-400 font-medium">{h}:00</span>}
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map(day => (
            <div key={day.toISOString()} className="relative border-r border-slate-50 last:border-r-0">
              {/* Hour lines */}
              {HOURS.map(h => (
                <div key={h} className="absolute w-full border-t border-slate-50"
                  style={{ top: h * HOUR_H }}
                  onClick={() => {
                    const d = new Date(day);
                    d.setHours(h); d.setMinutes(0);
                    onSlotClick(d);
                  }}
                />
              ))}
              {/* Half-hour lines */}
              {HOURS.map(h => (
                <div key={`h${h}`} className="absolute w-full border-t border-dashed border-slate-50/60"
                  style={{ top: h * HOUR_H + HOUR_H / 2 }} />
              ))}
              {/* Current time indicator */}
              {isToday(day) && (() => {
                const now = new Date();
                const top = (now.getHours() * 60 + now.getMinutes()) / 60 * HOUR_H;
                return (
                  <div className="absolute left-0 right-0 z-20 flex items-center" style={{ top }}>
                    <div className="h-2.5 w-2.5 rounded-full bg-red-500 -ml-1.5 shrink-0" />
                    <div className="flex-1 h-px bg-red-500" />
                  </div>
                );
              })()}
              {/* Events */}
              {eventsForDay(day).map(ev => {
                const c = COLORS[ev.type];
                return (
                  <div key={ev.id}
                    onClick={e => { e.stopPropagation(); onEventClick(ev); }}
                    className={cn('absolute left-0.5 right-0.5 rounded-lg px-2 py-1 cursor-pointer overflow-hidden z-10 border-l-2 shadow-sm hover:brightness-95 transition-all',
                      c.bg, c.text, c.border)}
                    style={{ top: topPct(ev), height: heightPx(ev) }}>
                    <p className="text-[11px] font-bold leading-tight truncate">{ev.title}</p>
                    <p className="text-[10px] opacity-70 leading-tight">
                      {format(ev.start, 'HH:mm')}–{format(ev.end, 'HH:mm')}
                    </p>
                    {ev.location && heightPx(ev) > 50 && (
                      <p className="text-[10px] opacity-60 truncate mt-0.5">{ev.location}</p>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Mini calendar (sidebar) ──────────────────────────────────────────────────
function MiniCal({ value, events, onChange }: {
  value: Date; events: CalEvent[]; onChange: (d: Date) => void;
}) {
  const [nav, setNav] = useState(value);
  const monthStart = startOfMonth(nav);
  const days = eachDayOfInterval({ start: monthStart, end: endOfMonth(nav) });
  // Padding: 0=Sun, fill leading blank days
  const startPad = getDay(monthStart);
  const blanks = Array.from({ length: startPad });

  return (
    <div className="select-none">
      <div className="flex items-center justify-between mb-3">
        <button onClick={() => setNav(subMonths(nav, 1))} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-bold text-slate-700 capitalize">{format(nav, 'MMMM yyyy', { locale: fr })}</span>
        <button onClick={() => setNav(addMonths(nav, 1))} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {['D','L','M','M','J','V','S'].map((d, i) => (
          <div key={i} className="text-center text-[10px] font-bold text-slate-300 py-1">{d}</div>
        ))}
        {blanks.map((_, i) => <div key={`b${i}`} />)}
        {days.map(day => {
          const hasEv = events.some(e => isSameDay(e.start, day));
          return (
            <button key={day.toISOString()} onClick={() => { onChange(day); setNav(day); }}
              className={cn('h-7 w-7 mx-auto flex flex-col items-center justify-center rounded-full text-[11px] font-semibold transition-colors',
                isToday(day) ? 'bg-[#1a3557] text-white' :
                isSameDay(day, value) ? 'bg-blue-100 text-blue-700' :
                isSameMonth(day, nav) ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-300')}>
              {format(day, 'd')}
              {hasEv && !isToday(day) && <span className="h-1 w-1 rounded-full bg-blue-400 mt-px" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const CalendarPage: React.FC = () => {
  const [view, setView] = useState<ViewMode>('month');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState<boolean | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalEvent | null>(null);
  const [modalDate, setModalDate] = useState(new Date());

  // Computed ranges
  const monthStart = startOfMonth(currentDate);
  const monthEnd   = endOfMonth(currentDate);
  const weekStart  = startOfWeek(currentDate, { weekStartsOn: 0 });
  const weekEnd    = endOfWeek(currentDate, { weekStartsOn: 0 });
  const weekDays   = eachDayOfInterval({ start: weekStart, end: weekEnd });

  // All calendar days (with leading/trailing blanks filled to start from Sunday)
  const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const calEnd   = endOfWeek(monthEnd,    { weekStartsOn: 0 });
  const calDays  = eachDayOfInterval({ start: calStart, end: calEnd });

  const eventsOnSelected = events.filter(e => isSameDay(e.start, selectedDate));

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok }); setTimeout(() => setToast(null), 4000);
  };

  // ── Load ───────────────────────────────────────────────────────────────────
  const loadEvents = useCallback(async (silent = false) => {
    silent ? setSyncing(true) : setLoading(true);
    setError('');
    try {
      const tMin = (view === 'month' ? monthStart : view === 'week' ? weekStart : startOfMonth(currentDate)).toISOString();
      const tMax = (view === 'month' ? monthEnd   : view === 'week' ? weekEnd   : endOfMonth(currentDate)).toISOString();
      const data = await getCalendarEvents(tMin, tMax, 200);
      setEvents((data.events ?? data ?? []).map(parseGoogleEvent));
      setConnected(true);
    } catch {
      setConnected(false);
      if (!silent) setError('Impossible de charger le calendrier Google.');
    } finally { setLoading(false); setSyncing(false); }
  }, [currentDate, view]);

  useEffect(() => {
    getCalendarStatus().then(s => { setConnected(s.connected); if (s.connected) loadEvents(); });
  }, []);
  useEffect(() => { if (connected) loadEvents(true); }, [currentDate, view]);

  // ── Navigate ───────────────────────────────────────────────────────────────
  const prev = () => {
    if (view === 'month') setCurrentDate(subMonths(currentDate, 1));
    else if (view === 'week') setCurrentDate(subWeeks(currentDate, 1));
    else setCurrentDate(addDays(currentDate, -1));
  };
  const next = () => {
    if (view === 'month') setCurrentDate(addMonths(currentDate, 1));
    else if (view === 'week') setCurrentDate(addWeeks(currentDate, 1));
    else setCurrentDate(addDays(currentDate, 1));
  };
  const goToday = () => { setCurrentDate(new Date()); setSelectedDate(new Date()); };

  const navLabel = () => {
    if (view === 'month') return format(currentDate, 'MMMM yyyy', { locale: fr });
    if (view === 'week')  return `${format(weekStart, 'd MMM', { locale: fr })} – ${format(weekEnd, 'd MMM yyyy', { locale: fr })}`;
    return format(currentDate, 'EEEE d MMMM yyyy', { locale: fr });
  };

  // ── CRUD ───────────────────────────────────────────────────────────────────
  const handleSave = async (form: NewEventForm, googleId?: string) => {
    const startDT = form.allDay
      ? new Date(`${form.date}T00:00:00`)
      : new Date(`${form.date}T${form.startTime}:00`);
    const endDT = form.allDay
      ? new Date(`${form.date}T23:59:00`)
      : new Date(`${form.date}T${form.endTime}:00`);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const payload = {
      summary: form.title,
      start: form.allDay ? { date: form.date } : { dateTime: startDT.toISOString(), timeZone: tz },
      end:   form.allDay ? { date: form.date } : { dateTime: endDT.toISOString(),   timeZone: tz },
      location: form.location || undefined,
      description: form.description || undefined,
    };
    if (googleId) { await updateCalendarEvent(googleId, payload); showToast('✅ Événement modifié'); }
    else          { await createCalendarEvent(payload);           showToast('✅ Événement créé');   }
    await loadEvents(true);
  };
  const handleDelete = async (googleId: string) => {
    await deleteCalendarEvent(googleId); showToast('🗑 Événement supprimé'); await loadEvents(true);
  };
  const openNew = (date: Date) => { setEditingEvent(null); setModalDate(date); setShowModal(true); };
  const openEdit = (ev: CalEvent) => { setEditingEvent(ev); setModalDate(ev.start); setShowModal(true); };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      {toast && (
        <div className={cn('fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-xl text-sm font-semibold',
          toast.ok ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white')}>
          {toast.msg}
        </div>
      )}
      {showModal && (
        <EventModal initialDate={modalDate} editEvent={editingEvent}
          onSave={handleSave} onDelete={editingEvent ? handleDelete : undefined} onClose={() => setShowModal(false)} />
      )}

      {/* Page: fills full viewport below nav */}
      <div className="flex h-[calc(100vh-64px)] overflow-hidden bg-slate-50">

        {/* ── Sidebar ─────────────────────────────────────────────────────── */}
        <aside className="hidden lg:flex w-56 shrink-0 flex-col gap-4 border-r border-slate-100 bg-white px-4 py-5 overflow-y-auto">
          {/* New event */}
          <button onClick={() => openNew(selectedDate)}
            className="flex items-center justify-center gap-2 w-full bg-[#1a3557] hover:bg-[#234b7a] text-white rounded-2xl py-2.5 text-sm font-bold shadow-sm shadow-blue-200 transition-all active:scale-95">
            <Plus className="h-4 w-4" /> Créer
          </button>

          {/* Mini calendar */}
          <MiniCal value={selectedDate} events={events} onChange={d => { setSelectedDate(d); setCurrentDate(d); setView('day'); }} />

          {/* Upcoming events */}
          <div className="mt-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Aujourd'hui</p>
            <div className="space-y-1.5">
              {events.filter(e => isSameDay(e.start, new Date())).length === 0
                ? <p className="text-xs text-slate-400">Aucun événement</p>
                : events.filter(e => isSameDay(e.start, new Date())).map(ev => {
                    const c = COLORS[ev.type];
                    return (
                      <button key={ev.id} onClick={() => openEdit(ev)}
                        className={cn('w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer hover:brightness-95 transition-all', c.bg, c.text, c.border)}>
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', c.dot)} />
                        <span className="truncate">{ev.title}</span>
                      </button>
                    );
                  })
              }
            </div>
          </div>

          {/* Legend */}
          <div className="mt-auto">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Catégories</p>
            {(['travail','personnel','important','autre'] as EventType[]).map(t => (
              <div key={t} className="flex items-center gap-2 py-1">
                <span className={cn('h-2.5 w-2.5 rounded-full shrink-0', COLORS[t].dot)} />
                <span className="text-xs text-slate-600 capitalize">{t}</span>
              </div>
            ))}
          </div>
        </aside>

        {/* ── Main area ────────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">

          {/* Toolbar */}
          <header className="shrink-0 flex items-center justify-between px-6 py-3 bg-white border-b border-slate-100 gap-4">
            {/* Nav */}
            <div className="flex items-center gap-2">
              <button onClick={prev} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors"><ChevronLeft className="h-4 w-4"/></button>
              <button onClick={next} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors"><ChevronRight className="h-4 w-4"/></button>
              <button onClick={goToday} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors">Aujourd'hui</button>
              <h2 className="text-base font-bold text-slate-900 capitalize ml-2">{navLabel()}</h2>
            </div>

            <div className="flex items-center gap-3">
              {/* Connection badge */}
              {connected === true && (
                <span className="hidden sm:flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Google Calendar
                </span>
              )}
              {connected === false && (
                <span className="hidden sm:flex items-center gap-1.5 text-xs text-red-500 font-medium">
                  <AlertCircle className="h-3.5 w-3.5" /> Non connecté
                </span>
              )}
              <button onClick={() => loadEvents(true)} disabled={syncing}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors disabled:opacity-60" title="Rafraîchir">
                <RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />
              </button>

              {/* View switcher */}
              <div className="flex bg-slate-100 rounded-xl p-0.5 gap-0.5">
                {([
                  { v: 'month' as ViewMode, icon: <Grid3X3 className="h-3.5 w-3.5"/>, label: 'Mois' },
                  { v: 'week'  as ViewMode, icon: <CalIcon className="h-3.5 w-3.5"/>, label: 'Semaine' },
                  { v: 'day'   as ViewMode, icon: <List className="h-3.5 w-3.5"/>,    label: 'Jour' },
                ]).map(({ v, icon, label }) => (
                  <button key={v} onClick={() => setView(v)}
                    className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all',
                      view === v ? 'bg-white shadow-sm text-[#1a3557]' : 'text-slate-500 hover:text-slate-800')}>
                    {icon}{label}
                  </button>
                ))}
              </div>

              <button onClick={() => openNew(selectedDate)}
                className="flex items-center gap-1.5 bg-[#1a3557] text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-[#234b7a] shadow-sm transition-all active:scale-95">
                <Plus className="h-4 w-4" /> Nouveau
              </button>
            </div>
          </header>

          {error && (
            <div className="mx-6 mt-3 shrink-0 flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0"/>{error}
            </div>
          )}

          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-slate-400">
                <Loader2 className="h-8 w-8 animate-spin"/>
                <span className="text-sm">Chargement...</span>
              </div>
            </div>
          ) : (
            <>
              {/* ── MONTH VIEW ──────────────────────────────────────────── */}
              {view === 'month' && (
                <div className="flex-1 flex flex-col overflow-hidden">
                  {/* Day-of-week header */}
                  <div className="shrink-0 grid grid-cols-7 border-b border-slate-100 bg-white">
                    {['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'].map(d => (
                      <div key={d} className="py-2.5 text-center text-[11px] font-bold uppercase tracking-widest text-slate-400">
                        {d}
                      </div>
                    ))}
                  </div>
                  {/* Grid — scrollable if needed */}
                  <div className="flex-1 overflow-y-auto">
                    <div className="grid grid-cols-7" style={{ minHeight: '100%' }}>
                      {calDays.map((day, idx) => {
                        const dateEvents = events.filter(e => isSameDay(e.start, day));
                        const inMonth = isSameMonth(day, currentDate);
                        const isSelected = isSameDay(day, selectedDate);
                        return (
                          <div key={idx} onClick={() => setSelectedDate(day)}
                            className={cn(
                              'min-h-[110px] border-b border-r border-slate-50 p-2 cursor-pointer transition-colors relative group',
                              !inMonth ? 'bg-slate-50/60' : 'hover:bg-blue-50/30 bg-white',
                              isSelected ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-200' : ''
                            )}>
                            <div className="flex items-center justify-between mb-1">
                              <span className={cn(
                                'h-7 w-7 flex items-center justify-center rounded-full text-xs font-bold transition-colors',
                                isToday(day) ? 'bg-[#1a3557] text-white' :
                                isSelected   ? 'bg-blue-100 text-[#1a3557]' :
                                !inMonth     ? 'text-slate-300' : 'text-slate-800'
                              )}>
                                {format(day, 'd')}
                              </span>
                              <button onClick={e => { e.stopPropagation(); openNew(day); }}
                                className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-lg hover:bg-white text-blue-500 text-xs">
                                <Plus className="h-3 w-3"/>
                              </button>
                            </div>
                            <div className="space-y-0.5">
                              {dateEvents.slice(0, 3).map(ev => {
                                const c = COLORS[ev.type];
                                return (
                                  <div key={ev.id}
                                    onClick={e => { e.stopPropagation(); setSelectedDate(day); openEdit(ev); }}
                                    className={cn('flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold truncate cursor-pointer hover:brightness-95 transition-all', c.bg, c.text)}>
                                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', c.dot)}/>
                                    {!ev.allDay && <span className="shrink-0 opacity-70">{format(ev.start, 'HH:mm')}</span>}
                                    <span className="truncate">{ev.title}</span>
                                  </div>
                                );
                              })}
                              {dateEvents.length > 3 && (
                                <p className="text-[10px] text-slate-400 font-medium pl-1 hover:text-blue-500 cursor-pointer">
                                  +{dateEvents.length - 3} autre{dateEvents.length - 3 > 1 ? 's' : ''}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ── WEEK VIEW ───────────────────────────────────────────── */}
              {view === 'week' && (
                <TimeGrid days={weekDays} events={events}
                  onSlotClick={d => { setSelectedDate(d); openNew(d); }}
                  onEventClick={openEdit} />
              )}

              {/* ── DAY VIEW ────────────────────────────────────────────── */}
              {view === 'day' && (
                <TimeGrid days={[currentDate]} events={events}
                  onSlotClick={d => { setSelectedDate(d); openNew(d); }}
                  onEventClick={openEdit} />
              )}
            </>
          )}
        </div>

        {/* ── Right panel: day detail (month view only) ────────────────────── */}
        {view === 'month' && (
          <aside className="hidden xl:flex w-72 shrink-0 flex-col border-l border-slate-100 bg-white overflow-y-auto">
            {/* Day header */}
            <div className="shrink-0 px-5 py-4 border-b border-slate-100">
              <p className="text-[11px] font-bold text-[#1a3557] uppercase tracking-wider capitalize">
                {format(selectedDate, 'EEEE', { locale: fr })}
              </p>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5">
                {format(selectedDate, 'd MMMM', { locale: fr })}
              </h3>
            </div>

            {/* Events list — scrollable */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {eventsOnSelected.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="h-12 w-12 bg-slate-50 rounded-full flex items-center justify-center mb-3">
                    <Zap className="h-6 w-6 text-slate-200"/>
                  </div>
                  <p className="text-sm text-slate-400">Aucun événement</p>
                  <button onClick={() => openNew(selectedDate)}
                    className="mt-3 text-xs font-bold text-[#1a3557] hover:underline">+ Ajouter</button>
                </div>
              ) : (
                eventsOnSelected.sort((a, b) => a.start.getTime() - b.start.getTime()).map(ev => {
                  const c = COLORS[ev.type];
                  return (
                    <div key={ev.id}
                      className={cn('rounded-2xl border p-4 cursor-pointer hover:brightness-95 transition-all', c.bg, c.border)}
                      onClick={() => openEdit(ev)}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className={cn('text-sm font-bold truncate', c.text)}>{ev.title}</p>
                          <div className="flex items-center gap-1.5 mt-1.5 text-xs opacity-70">
                            <Clock className="h-3 w-3 shrink-0"/>
                            {ev.allDay ? 'Toute la journée' : `${format(ev.start,'HH:mm')} – ${format(ev.end,'HH:mm')}`}
                          </div>
                          {ev.location && (
                            <div className="flex items-center gap-1.5 mt-1 text-xs opacity-70">
                              <MapPin className="h-3 w-3 shrink-0"/>
                              <span className="truncate">{ev.location}</span>
                            </div>
                          )}
                          {ev.participants && ev.participants.length > 0 && (
                            <div className="flex items-center gap-1.5 mt-1 text-xs opacity-70">
                              <Users className="h-3 w-3 shrink-0"/>
                              <span className="truncate">{ev.participants.slice(0,2).join(', ')}{ev.participants.length > 2 ? ` +${ev.participants.length-2}` : ''}</span>
                            </div>
                          )}
                        </div>
                        <Edit3 className={cn('h-3.5 w-3.5 shrink-0 mt-0.5 opacity-50', c.text)}/>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Stats */}
            <div className="shrink-0 border-t border-slate-100 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3">Ce mois-ci</p>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Total',   value: events.length,                                  color: 'text-blue-600' },
                  { label: 'Travail', value: events.filter(e=>e.type==='travail').length,    color: 'text-blue-500' },
                  { label: 'Perso',   value: events.filter(e=>e.type==='personnel').length,  color: 'text-emerald-500' },
                ].map(({ label, value, color }) => (
                  <div key={label}>
                    <p className={cn('text-xl font-bold', color)}>{value}</p>
                    <p className="text-[10px] text-slate-400 font-medium">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>
    </>
  );
};

export default CalendarPage;

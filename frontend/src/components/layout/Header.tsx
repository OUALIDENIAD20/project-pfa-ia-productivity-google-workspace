export function Header() {
  return (
    <header className="fixed left-[248px] right-0 top-0 z-40 h-[72px] border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="flex h-full items-center gap-4 px-6">

        {/* Search bar — centered */}
        <div className="flex flex-1 max-w-2xl items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 focus-within:border-[#1a3557]/40 focus-within:ring-2 focus-within:ring-[#1a3557]/10 transition-all">
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="w-4 h-4 text-slate-400 shrink-0"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <input
            className="w-full bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
            placeholder="Rechercher dans vos emails, documents ou tâches..."
          />
          <kbd className="hidden sm:flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-400 font-mono shrink-0">
            ⌘K
          </kbd>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2 ml-auto">
          {/* Help */}
          <button
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 transition-colors text-sm font-bold border border-slate-200"
            aria-label="Aide"
            title="Aide"
          >
            ?
          </button>

          {/* User avatar */}
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1a3557] text-white text-xs font-bold cursor-pointer hover:opacity-90 transition-opacity shadow-sm">
            SB
          </div>
        </div>
      </div>
    </header>
  );
}
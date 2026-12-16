import {
  ArrowLeftRight,
  Bookmark,
  CopyCheck,
  FlaskConical,
  FolderSearch,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ActiveTab } from '../types/bookmark';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  counts: {
    bookmarks: number;
    rules: number;
    ruleIssues: number;
    analyzerProposals: number;
    duplicates: number;
    pendingMoves: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof Bookmark;
}> = [
  { id: 'bookmarks', label: 'Bookmark & Sortir', icon: Bookmark },
  { id: 'rules', label: 'Aturan & Tag', icon: SlidersHorizontal },
  { id: 'analyzer', label: 'Analisis Folder', icon: FolderSearch },
  { id: 'duplicates', label: 'Deteksi Duplikat', icon: CopyCheck },
  { id: 'import-export', label: 'Impor & Ekspor', icon: ArrowLeftRight },
  { id: 'testing', label: 'Pengujian & Paket', icon: FlaskConical },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  counts,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const getCountText = (id: ActiveTab): string | null => {
    if (id === 'bookmarks') return String(counts.bookmarks);
    if (id === 'rules') {
      return counts.ruleIssues > 0 ? `${counts.rules} · ${counts.ruleIssues}!` : String(counts.rules);
    }
    if (id === 'analyzer') return String(counts.analyzerProposals);
    if (id === 'duplicates') return String(counts.duplicates);
    return null;
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Bookmark Rules
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup menu navigasi"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Navigasi utama" className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const count = getCountText(item.id);
          const hasRuleAlert = item.id === 'rules' && counts.ruleIssues > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {count !== null && (
                <span
                  title={
                    hasRuleAlert
                      ? `${counts.ruleIssues} masalah validasi atau konflik aturan terdeteksi`
                      : undefined
                  }
                  className={`font-mono text-xs tabular-nums ${
                    hasRuleAlert
                      ? 'text-amber-700 font-semibold'
                      : isActive
                        ? 'text-blue-700 font-semibold'
                        : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <p className="font-medium text-slate-700">100% Lokal · Tanpa Pelacakan</p>
        <p className="leading-relaxed">
          Data bookmark &amp; aturan tersimpan hanya di browser Anda.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{navContent}</aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[82vw] h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}

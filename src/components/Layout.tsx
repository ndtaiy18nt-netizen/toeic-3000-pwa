import type { ReactNode } from 'react';
import {
  BookOpenCheck,
  Download,
  Home,
  Layers,
  NotebookText,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppSettings, AppTab } from '../types/vocab';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useBackgroundStyle } from '../services/settingsStore';
import { useAppAvatar } from '../services/appAvatarService';

interface LayoutProps {
  activeTab: AppTab;
  settings: AppSettings;
  onSelectTab: (tab: AppTab) => void;
  children: ReactNode;
  hideChrome?: boolean;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof Home }> = [
  { id: 'dashboard', label: 'Tổng quan', shortLabel: 'Tổng quan', icon: Home },
  { id: 'study', label: 'Học ngay', shortLabel: 'Học', icon: BookOpenCheck },
  { id: 'topics', label: 'Chủ đề', shortLabel: 'Chủ đề', icon: Layers },
  { id: 'journal', label: 'Nhật ký', shortLabel: 'Nhật ký', icon: NotebookText },
  { id: 'settings', label: 'Cài đặt', shortLabel: 'Cài đặt', icon: Settings },
];

export function Layout({ activeTab, settings, onSelectTab, children, hideChrome = false }: LayoutProps) {
  const isOnline = useOnlineStatus();
  const { canInstall, promptInstall } = usePwaInstall();
  const bgStyle = useBackgroundStyle(settings);
  const { avatarSrc } = useAppAvatar(settings);

  if (hideChrome) {
    return (
      <div
        className="h-[100dvh] w-full overflow-hidden bg-[#F6F7F9] dark:bg-[#0B1220]"
        style={bgStyle}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className="flex min-h-[100dvh] flex-col bg-[#F6F7F9] text-slate-900 transition-colors dark:bg-[#0B1220] dark:text-slate-100"
      style={bgStyle}
    >
      {/* Desktop & Mobile Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/88 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#131C2E]/88">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:h-16 sm:px-6">
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="flex items-center gap-2.5 text-left"
          >
            <img
              id="app-header-avatar"
              src={avatarSrc}
              alt="TOEIC 3000"
              className={`h-8 w-8 object-cover shadow-xs ${
                settings.avatarShape === 'circle' ? 'rounded-full' : 'rounded-lg'
              }`}
            />
            <div>
              <span className="block text-sm font-extrabold tracking-tight text-[#0F4C81] dark:text-sky-400">
                TOEIC 3000
              </span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block dark:text-slate-400">
                SRS Flashcards v2
              </span>
            </div>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Điều hướng chính">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  id={`nav-desktop-${item.id}`}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-[#0F4C81]/10 text-[#0F4C81] dark:bg-sky-500/15 dark:text-sky-300'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Status & Install */}
          <div className="flex items-center gap-2">
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0F4C81] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cài ứng dụng</span>
                <span className="sm:hidden">Cài</span>
              </button>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                isOnline
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
              title={isOnline ? 'Đang kết nối mạng' : 'Đang dùng chế độ Offline'}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-7 md:pb-10">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/94 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden dark:border-slate-800 dark:bg-[#131C2E]/94"
        aria-label="Điều hướng di động"
      >
        <div className="grid grid-cols-5 px-1 py-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`nav-mobile-${item.id}`}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
                  isActive
                    ? 'text-[#0F4C81] dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                    isActive ? 'bg-[#0F4C81]/12 dark:bg-sky-500/20' : ''
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

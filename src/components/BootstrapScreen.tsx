import { useEffect, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { loadCustomAppAvatar } from '../db/database';

interface BootstrapScreenProps {
  loaded: number;
  total: number;
  message: string;
  error?: string;
  onRetry?: () => void;
}

export function BootstrapScreen({ loaded, total, message, error, onRetry }: BootstrapScreenProps) {
  const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
  const [avatarUrl, setAvatarUrl] = useState('');

  useEffect(() => {
    let active = true;
    void loadCustomAppAvatar()
      .then((url) => {
        if (active && url) setAvatarUrl(url);
      })
      .catch(() => {
        // ignore if IndexedDB not ready yet
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#F6F7F9] px-5 dark:bg-[#0B1220]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-[#131C2E]">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="TOEIC 3000"
            className="mx-auto mb-5 h-16 w-16 rounded-2xl object-cover shadow-sm"
          />
        ) : (
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0F4C81] text-white shadow-sm">
            <BookOpen className="h-8 w-8" />
          </div>
        )}
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          TOEIC 3000 Flashcards
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Chuẩn bị kho từ vựng offline trên thiết bị của bạn
        </p>

        {error ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f6b]"
              >
                <RefreshCw className="h-4 w-4" />
                Thử lại
              </button>
            )}
          </div>
        ) : (
          <div className="mt-6">
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[#0F4C81] transition-all duration-150 dark:bg-sky-500"
                style={{ width: `${Math.max(pct, 4)}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="truncate pr-2 text-left">{message}</span>
              <span className="font-mono font-semibold text-[#0F4C81] dark:text-sky-400">{pct}%</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

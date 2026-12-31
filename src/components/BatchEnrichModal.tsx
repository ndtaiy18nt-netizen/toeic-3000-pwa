import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Settings, Sparkles, Square, X } from 'lucide-react';
import type { AppSettings, VocabCard } from '../types/vocab';
import { getActiveAiLabel, hasActiveAiKey } from '../services/settingsStore';
import { runBatchEnrichment } from '../services/aiService';

interface BatchEnrichModalProps {
  open: boolean;
  title?: string;
  cards: VocabCard[];
  settings: AppSettings;
  onClose: () => void;
  onOpenSettings: () => void;
  onCardEnriched?: (card: VocabCard) => void;
  onComplete?: (summary: { succeeded: number; failed: number }) => void;
}

export function BatchEnrichModal({
  open,
  title = 'Chuẩn bị bài hôm nay (AI Batch)',
  cards,
  settings,
  onClose,
  onOpenSettings,
  onCardEnriched,
  onComplete,
}: BatchEnrichModalProps) {
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState(0);
  const [currentWords, setCurrentWords] = useState<string[]>([]);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const hasKey = hasActiveAiKey(settings);
  const targetCards = cards.filter((c) => !c.viMeaning || !c.exampleEn);
  const total = targetCards.length;

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setRunning(false);
      setFinished(false);
      setDone(0);
      setFailed(0);
      setCurrentWords([]);
      setStatusText('');
      setErrorMsg('');
    }
  }, [open]);

  if (!open) return null;

  const startBatch = async () => {
    if (total === 0 || !hasKey) return;
    setRunning(true);
    setFinished(false);
    setDone(0);
    setFailed(0);
    setErrorMsg('');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await runBatchEnrichment(targetCards, settings, {
        signal: controller.signal,
        onProgress: (info) => {
          setDone(info.done);
          setFailed(info.failed);
          setCurrentWords(info.currentWords);
          setStatusText(info.statusText);
        },
        onCardEnriched,
      });

      setFinished(true);
      if (result.cancelled) {
        setStatusText(`Đã tạm dừng. Đã cập nhật ${result.succeeded} từ vào IndexedDB.`);
      } else {
        setStatusText(`Hoàn tất! Đã làm giàu ${result.succeeded} từ${result.failed > 0 ? `, lỗi ${result.failed} từ` : ''}.`);
      }
      onComplete?.({ succeeded: result.succeeded, failed: result.failed });
    } catch (err) {
      setErrorMsg((err as Error)?.message || 'Có lỗi xảy ra khi gọi AI Batch.');
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const stopBatch = () => {
    abortRef.current?.abort();
  };

  const pct = total > 0 ? Math.round((done / total) * 100) : 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F4C81]/10 text-[#0F4C81] dark:bg-sky-500/15 dark:text-sky-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Model: {getActiveAiLabel(settings)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {!hasKey ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                Bạn chưa nhập API Key (Google Gemini hoặc OpenAI-compatible). Hãy vào mục Cài đặt để dán Key miễn phí từ Google AI Studio.
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c3f6b]"
              >
                <Settings className="h-4 w-4" />
                Mở Cài đặt AI
              </button>
            </div>
          ) : total === 0 ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Tất cả từ trong danh sách này đã có đầy đủ nghĩa tiếng Việt và ví dụ để học offline!
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-[#0F4C81] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c3f6b]"
              >
                Đóng
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                Có <strong className="text-slate-900 dark:text-white">{total} từ</strong> chưa có đầy đủ nghĩa tiếng Việt & ví dụ. Hệ thống sẽ gọi AI theo cụm 4 từ/lần (nghỉ 1.2s giữa mỗi lượt để tránh lỗi 429) và lưu thẳng vào IndexedDB.
              </div>

              {(running || finished) && (
                <div className="space-y-2">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#0F4C81] transition-all duration-300 dark:bg-sky-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span>
                      {done} / {total} từ{failed > 0 ? ` (${failed} lỗi)` : ''}
                    </span>
                    <span className="font-mono font-bold text-[#0F4C81] dark:text-sky-400">{pct}%</span>
                  </div>
                  {statusText && (
                    <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {running && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
                      <span>{statusText}</span>
                    </p>
                  )}
                  {running && currentWords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {currentWords.map((w) => (
                        <span
                          key={w}
                          className="rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                        >
                          {w}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {running ? (
                  <button
                    type="button"
                    onClick={stopBatch}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
                  >
                    <Square className="h-4 w-4" />
                    Dừng lại
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      onClick={() => void startBatch()}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      <Sparkles className="h-4 w-4" />
                      {finished ? 'Chạy lại phần còn thiếu' : `Bắt đầu làm giàu (${total} từ)`}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

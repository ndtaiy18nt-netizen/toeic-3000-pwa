import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { db } from '../db/database';
import { type AppSettings, type CustomTopicTag, type SrsRating, type StudyTopicFilter, type VocabCard } from '../types/vocab';
import { resolveTopicDisplay } from '../utils/topicTags';
import { applyReviewToDb, buildStudyQueue, previewRatings } from '../services/srsEngine';
import { hasActiveAiKey } from '../services/settingsStore';
import { enrichAndSaveCard } from '../services/aiService';
import { playWordAudio } from '../services/audioService';
import { FlashcardView } from '../components/FlashcardView';
import { BatchEnrichModal } from '../components/BatchEnrichModal';

interface StudyPageProps {
  topic: StudyTopicFilter;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onExit: () => void;
  onOpenSettings: () => void;
}

const RATING_CONFIG: Array<{
  id: SrsRating;
  label: string;
  keyLabel: string;
  classes: string;
}> = [
  {
    id: 'again',
    label: 'Quên',
    keyLabel: '1',
    classes:
      'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 active:bg-rose-200 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-950',
  },
  {
    id: 'hard',
    label: 'Khó',
    keyLabel: '2',
    classes:
      'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 active:bg-amber-200 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950',
  },
  {
    id: 'good',
    label: 'Nhớ',
    keyLabel: '3',
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 active:bg-emerald-200 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950',
  },
  {
    id: 'easy',
    label: 'Quá dễ',
    keyLabel: '4',
    classes:
      'border-sky-200 bg-sky-50 text-[#0F4C81] hover:bg-sky-100 active:bg-sky-200 dark:border-sky-900/60 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-950',
  },
];

export function StudyPage({
  topic,
  settings,
  onUpdateSettings,
  onExit,
  onOpenSettings,
}: StudyPageProps) {
  const [loading, setLoading] = useState(true);
  const [queue, setQueue] = useState<VocabCard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [sessionRatings, setSessionRatings] = useState<Record<SrsRating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });
  const [audioTriggerKey, setAudioTriggerKey] = useState(0);
  const [enrichingId, setEnrichingId] = useState<string | null>(null);
  const [enrichError, setEnrichError] = useState<string>('');
  const [batchOpen, setBatchOpen] = useState(false);
  const [extraAllowance, setExtraAllowance] = useState(0);
  const [totalNewAvailable, setTotalNewAvailable] = useState(0);

  const attemptedLazyIdsRef = useRef<Set<string>>(new Set());
  const hasAiKey = hasActiveAiKey(settings);
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );

  const loadQueue = useCallback(
    async (extra = 0) => {
      setLoading(true);
      try {
        const res = await buildStudyQueue(topic, settings, extra);
        setQueue(res.queue);
        setTotalNewAvailable(res.totalNewAvailable);
        setCurrentIndex(0);
        setIsFlipped(false);
        setEnrichError('');
      } finally {
        setLoading(false);
      }
    },
    [topic, settings.dailyNewLimit, settings.dailyReviewLimit]
  );

  useEffect(() => {
    void loadQueue(0);
    setExtraAllowance(0);
    setSessionReviewed(0);
    setSessionRatings({ again: 0, hard: 0, good: 0, easy: 0 });
    attemptedLazyIdsRef.current.clear();
  }, [topic, loadQueue]);

  const currentCard = queue[currentIndex] || null;
  const remainingUnenriched = useMemo(
    () => queue.slice(currentIndex).filter((c) => !c.viMeaning || !c.exampleEn),
    [queue, currentIndex]
  );

  const previews = useMemo(() => {
    if (!currentCard) return null;
    return previewRatings(currentCard);
  }, [currentCard]);

  const handleCardUpdated = useCallback((updated: VocabCard) => {
    setQueue((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }, []);

  const triggerAiEnrichForCard = useCallback(
    async (card: VocabCard) => {
      if (!hasAiKey || !navigator.onLine) return;
      setEnrichingId(card.id);
      setEnrichError('');
      try {
        const updated = await enrichAndSaveCard(card, settings);
        handleCardUpdated(updated);
      } catch (err) {
        setEnrichError((err as Error)?.message || 'AI tạm thời không phản hồi.');
      } finally {
        setEnrichingId((cur) => (cur === card.id ? null : cur));
      }
    },
    [hasAiKey, settings, handleCardUpdated]
  );

  // Lazy AI Enrichment when entering an unenriched card (runs once automatically per card)
  useEffect(() => {
    if (!currentCard) return;
    setEnrichError('');

    if (settings.autoPlayAudio) {
      void playWordAudio(currentCard, settings.accent, settings.speechRate);
    }

    const needsEnrich = !currentCard.viMeaning || !currentCard.exampleEn;
    if (needsEnrich && hasAiKey && navigator.onLine && !attemptedLazyIdsRef.current.has(currentCard.id)) {
      attemptedLazyIdsRef.current.add(currentCard.id);
      void triggerAiEnrichForCard(currentCard);
    }
  }, [currentCard?.id]);

  const handleRate = useCallback(
    async (rating: SrsRating) => {
      if (!currentCard) return;
      await applyReviewToDb(currentCard, rating);

      setSessionReviewed((n) => n + 1);
      setSessionRatings((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
      setIsFlipped(false);

      // If user clicked Again, re-queue the card a few slots later in this session for active recall
      if (rating === 'again') {
        setQueue((prev) => {
          const updatedCard: VocabCard = {
            ...currentCard,
            status: 'learning',
            interval: 0,
            repetitions: 0,
            lapses: currentCard.lapses + (currentCard.status === 'new' ? 0 : 1),
          };
          const next = [...prev];
          const insertPos = Math.min(next.length, currentIndex + 3);
          next.splice(insertPos, 0, updatedCard);
          return next;
        });
      }

      setCurrentIndex((i) => i + 1);
    },
    [currentCard, currentIndex]
  );

  // PC Keyboard Shortcuts: Space (flip), 1/2/3/4 (rate), R (replay audio)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (batchOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (!currentCard) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setAudioTriggerKey((k) => k + 1);
      } else if (isFlipped) {
        if (e.key === '1') {
          e.preventDefault();
          void handleRate('again');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleRate('hard');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleRate('good');
        } else if (e.key === '4') {
          e.preventDefault();
          void handleRate('easy');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, isFlipped, batchOpen, handleRate]);

  const progressPct = queue.length > 0 ? Math.min(100, Math.round((currentIndex / queue.length) * 100)) : 100;

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      {/* Compact Study Top Bar */}
      <header className="shrink-0 border-b border-slate-200/80 bg-white/90 px-3 py-2.5 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-[#131C2E]/90">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              id="btn-study-exit"
              onClick={onExit}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              aria-label="Thoát phiên học"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                {topic === 'ALL'
                  ? 'Lộ trình tổng hợp'
                  : topic === 'HEALTHCARE'
                    ? 'Bộ Nhân viên Y tế (3 vai trò)'
                    : (() => {
                        const meta = resolveTopicDisplay(topic, customMap);
                        return meta.isHealthcare || meta.isCustom ? meta.labelVi : topic;
                      })()}
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {Math.min(currentIndex + (currentCard ? 1 : 0), queue.length)} / {queue.length} thẻ
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Accent Toggle */}
            <button
              type="button"
              onClick={() => onUpdateSettings({ accent: settings.accent === 'US' ? 'UK' : 'US' })}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Đổi giọng phát âm Anh-Mỹ / Anh-Anh"
            >
              {settings.accent}
            </button>

            {/* Speed Toggle */}
            <button
              type="button"
              onClick={() => onUpdateSettings({ speechRate: settings.speechRate === 1 ? 0.75 : 1 })}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Đổi tốc độ đọc"
            >
              {settings.speechRate}x
            </button>

            {/* AI Batch mini-button */}
            {remainingUnenriched.length > 0 && (
              <button
                type="button"
                onClick={() => setBatchOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C81]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#0F4C81] transition hover:bg-[#0F4C81]/20 dark:bg-sky-500/15 dark:text-sky-300"
                title="Chuẩn bị nghĩa & ví dụ cho các thẻ còn lại"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">AI Batch</span>
                <span>({remainingUnenriched.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Thin session progress bar */}
        <div className="mx-auto mt-2 h-1 max-w-3xl overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-[#0F4C81] transition-all duration-300 dark:bg-sky-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Center Stage */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center px-3 py-3 sm:px-6 sm:py-5">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-[#0F4C81] dark:text-sky-400" />
            <p className="text-sm font-medium">Đang chuẩn bị hàng đợi ôn tập...</p>
          </div>
        ) : currentCard ? (
          <FlashcardView
            card={currentCard}
            isFlipped={isFlipped}
            onFlip={() => setIsFlipped((prev) => !prev)}
            onSwipeRate={(r) => void handleRate(r)}
            settings={settings}
            isEnriching={enrichingId === currentCard.id}
            enrichError={enrichError}
            hasAiKey={hasAiKey}
            onRequestAiEnrich={() => void triggerAiEnrichForCard(currentCard)}
            onOpenSettings={onOpenSettings}
            onCardUpdated={handleCardUpdated}
            audioTriggerKey={audioTriggerKey}
          />
        ) : (
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-[#131C2E]">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Hoàn thành phiên học!
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {sessionReviewed > 0
                ? `Bạn vừa hoàn thành ${sessionReviewed} lượt đánh giá thẻ nhớ.`
                : 'Hôm nay chưa còn thẻ đến hạn trong giới hạn mục tiêu.'}
            </p>

            {sessionReviewed > 0 && (
              <div className="mt-5 grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-rose-50 py-2.5 dark:bg-rose-950/50">
                  <p className="text-base font-extrabold text-rose-600 dark:text-rose-300">
                    {sessionRatings.again}
                  </p>
                  <p className="text-[11px] font-medium text-rose-600/80">Quên</p>
                </div>
                <div className="rounded-xl bg-amber-50 py-2.5 dark:bg-amber-950/50">
                  <p className="text-base font-extrabold text-amber-700 dark:text-amber-300">
                    {sessionRatings.hard}
                  </p>
                  <p className="text-[11px] font-medium text-amber-700/80">Khó</p>
                </div>
                <div className="rounded-xl bg-emerald-50 py-2.5 dark:bg-emerald-950/50">
                  <p className="text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                    {sessionRatings.good}
                  </p>
                  <p className="text-[11px] font-medium text-emerald-700/80">Nhớ</p>
                </div>
                <div className="rounded-xl bg-sky-50 py-2.5 dark:bg-sky-950/50">
                  <p className="text-base font-extrabold text-[#0F4C81] dark:text-sky-300">
                    {sessionRatings.easy}
                  </p>
                  <p className="text-[11px] font-medium text-[#0F4C81]/80 dark:text-sky-300/80">Quá dễ</p>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2.5">
              {totalNewAvailable > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextExtra = extraAllowance + 10;
                    setExtraAllowance(nextExtra);
                    void loadQueue(10);
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-3 text-sm font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  <Plus className="h-4 w-4" />
                  Học thêm 10 từ mới
                </button>
              )}
              <button
                type="button"
                onClick={onExit}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Về trang chủ
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Thumb-Zone Controls */}
      {currentCard && (
        <footer className="shrink-0 border-t border-slate-200/80 bg-white/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="mx-auto max-w-xl">
            {!isFlipped ? (
              <button
                type="button"
                id="btn-flip-card"
                onClick={() => setIsFlipped(true)}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#0F4C81] px-5 py-3.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#0c3f6b] active:scale-[0.99] sm:text-base dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Lật thẻ xem đáp án</span>
                <kbd className="kbd-cap hidden sm:inline border-white/40 text-white">Space</kbd>
              </button>
            ) : (
              <div className="space-y-1.5">
                <div className="grid grid-cols-4 gap-2">
                  {RATING_CONFIG.map((btn) => {
                    const preview = previews?.[btn.id];
                    return (
                      <button
                        key={btn.id}
                        id={`btn-rate-${btn.id}`}
                        type="button"
                        onClick={() => void handleRate(btn.id)}
                        className={`flex flex-col items-center justify-center rounded-2xl border px-1.5 py-2.5 transition active:scale-[0.97] sm:py-3 ${btn.classes}`}
                      >
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-extrabold sm:text-sm">{btn.label}</span>
                          <kbd className="kbd-cap hidden sm:inline">{btn.keyLabel}</kbd>
                        </div>
                        <span className="mt-0.5 text-[11px] font-semibold opacity-80">
                          {preview?.labelVi || ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-center text-[10px] font-medium text-slate-400 sm:hidden">
                  Mẹo: vuốt trái = Quên · vuốt phải = Nhớ
                </p>
              </div>
            )}
          </div>
        </footer>
      )}

      <BatchEnrichModal
        open={batchOpen}
        cards={remainingUnenriched}
        settings={settings}
        onClose={() => setBatchOpen(false)}
        onOpenSettings={() => {
          setBatchOpen(false);
          onOpenSettings();
        }}
        onCardEnriched={handleCardUpdated}
      />
    </div>
  );
}

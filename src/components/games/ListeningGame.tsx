import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  Trophy,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { AppSettings, CustomTopicTag, GameConfig, GameResultSummary, VocabCard } from '../../types/vocab';
import { resolveTopicDisplay } from '../../utils/topicTags';
import { pickDistractors, shuffleArray } from '../../services/gameEngine';
import { playWordAudio } from '../../services/audioService';

interface ListeningGameProps {
  deck: VocabCard[];
  distractorPool: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

interface ListeningQuestion {
  target: VocabCard;
  options: VocabCard[];
}

export function ListeningGame({
  deck,
  distractorPool,
  config,
  settings,
  poolNote,
  onUpdateSettings,
  onComplete,
  onExit,
}: ListeningGameProps) {
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const questions = useMemo<ListeningQuestion[]>(() => {
    return deck.map((target) => {
      const distractors = pickDistractors(target, distractorPool, 3);
      return {
        target,
        options: shuffleArray([target, ...distractors]),
      };
    });
  }, [deck, distractorPool]);

  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lastPoints, setLastPoints] = useState<number | null>(null);

  const startedAtRef = useRef(Date.now());
  const mistakesRef = useRef<Map<string, VocabCard>>(new Map());
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const correctRef = useRef(0);
  const mountedRef = useRef(true);

  const current = questions[index];
  const answered = selectedId !== null;
  const isCorrect = answered && selectedId === current?.target.id;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerAudio = useCallback(
    (card: VocabCard | undefined) => {
      if (!card) return;
      setIsSpeaking(true);
      void playWordAudio(card, settings.accent, settings.speechRate).finally(() => {
        if (mountedRef.current) setIsSpeaking(false);
      });
    },
    [settings.accent, settings.speechRate]
  );

  // Auto-play audio when moving to a new question (non-blocking)
  useEffect(() => {
    if (!current || !config.autoAudio) return;
    const t = window.setTimeout(() => {
      triggerAudio(current.target);
    }, 120);
    return () => window.clearTimeout(t);
  }, [config.autoAudio, current, index, triggerAudio]);

  const handleAnswer = useCallback(
    (optionId: string) => {
      if (!current || answered) return;
      setSelectedId(optionId);

      if (optionId === current.target.id) {
        const nextCombo = comboRef.current + 1;
        comboRef.current = nextCombo;
        bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
        correctRef.current += 1;

        const base = showHint ? 60 : 120;
        const bonus = Math.min(nextCombo, 5) * 20;
        const earned = base + (showHint ? Math.round(bonus / 2) : bonus);
        scoreRef.current += earned;

        setCombo(nextCombo);
        setCorrectCount(correctRef.current);
        setScore(scoreRef.current);
        setLastPoints(earned);
      } else {
        comboRef.current = 0;
        setCombo(0);
        setLastPoints(0);
        mistakesRef.current.set(current.target.id, current.target);
      }
    },
    [answered, current, showHint]
  );

  const handleNext = useCallback(() => {
    if (!current) return;
    if (index + 1 >= questions.length) {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      onComplete({
        gameType: 'listening',
        score: scoreRef.current,
        correctCount: correctRef.current,
        totalCount: questions.length,
        bestCombo: bestComboRef.current,
        durationSec,
        mistakes: Array.from(mistakesRef.current.values()),
      });
      return;
    }
    setIndex((prev) => prev + 1);
    setSelectedId(null);
    setShowHint(false);
    setLastPoints(null);
  }, [current, index, onComplete, questions.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (!answered && ['1', '2', '3', '4'].includes(key) && current) {
        const opt = current.options[Number(key) - 1];
        if (opt) {
          e.preventDefault();
          handleAnswer(opt.id);
        }
      } else if (answered && (key === 'enter' || key === ' ')) {
        e.preventDefault();
        handleNext();
      } else if (key === 'r' && current) {
        e.preventDefault();
        triggerAudio(current.target);
      } else if (key === 'h' && !answered) {
        e.preventDefault();
        setShowHint(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answered, current, handleAnswer, handleNext, triggerAudio]);

  if (!current) return null;

  const meta = resolveTopicDisplay(current.target.topic, customMap);
  const progressPct = ((index + (answered ? 1 : 0)) / questions.length) * 100;
  const fallbackLetterHint =
    current.target.word.length >= 2
      ? `${current.target.word[0]}${'·'.repeat(Math.max(1, current.target.word.length - 2))}${current.target.word[current.target.word.length - 1]}`
      : current.target.word;

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-2xl flex-col px-4 py-3 sm:py-5">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          id="btn-game-exit"
          onClick={onExit}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-3 text-xs font-semibold text-slate-700 backdrop-blur-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Thoát
        </button>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg border border-slate-200 bg-white/95 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-[#131C2E]/95">
            {(['US', 'UK'] as const).map((acc) => (
              <button
                key={acc}
                type="button"
                onClick={() => onUpdateSettings({ accent: acc })}
                className={`rounded-md px-2 py-0.5 transition ${
                  settings.accent === acc
                    ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {acc}
              </button>
            ))}
          </div>
          <div className="flex rounded-lg border border-slate-200 bg-white/95 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-[#131C2E]/95">
            {([0.75, 1] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onUpdateSettings({ speechRate: r })}
                className={`rounded-md px-2 py-0.5 transition ${
                  settings.speechRate === r
                    ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>
          <span
            id="listening-score"
            className="inline-flex items-center gap-1 rounded-full bg-[#0F4C81]/10 px-2.5 py-1 text-xs font-bold text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300"
          >
            <Trophy className="h-3.5 w-3.5" />
            {score}
          </span>
          {combo >= 2 && (
            <span className="animate-pop-in hidden items-center gap-0.5 rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-700 sm:inline-flex dark:bg-amber-950/70 dark:text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              x{combo}
            </span>
          )}
        </div>
      </header>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-cyan-600 transition-all duration-300 dark:bg-cyan-400"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {poolNote && index === 0 && (
        <p className="mt-2 truncate rounded-xl bg-amber-50/95 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* Main */}
      <main className="mt-3 flex min-h-0 flex-1 flex-col justify-between gap-3">
        <section className="flex flex-col items-center rounded-3xl border border-slate-200/90 bg-white/95 p-5 text-center shadow-sm backdrop-blur-xs sm:p-6 dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="flex w-full items-center justify-between text-xs font-semibold">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.accentBg} ${meta.accentText}`}>
              {meta.shortLabel}
            </span>
            <span className="text-slate-400">
              Câu {index + 1}/{questions.length}
            </span>
          </div>

          <button
            type="button"
            id="btn-listening-replay"
            onClick={() => triggerAudio(current.target)}
            className={`mt-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#0F4C81] text-white shadow-md transition hover:bg-[#0c3f6b] active:scale-95 dark:bg-sky-600 dark:hover:bg-sky-500 ${
              isSpeaking ? 'ring-4 ring-sky-400/50' : ''
            }`}
            aria-label="Nghe lại từ vựng"
          >
            <Volume2 className={`h-9 w-9 ${isSpeaking ? 'animate-pulse' : ''}`} />
          </button>

          <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-100">
            Nghe và chọn từ tiếng Anh chính xác
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Nhấn nút loa hoặc phím <span className="kbd-cap">R</span> để nghe lại
          </p>

          <div className="mt-3 min-h-[34px]">
            {showHint || answered ? (
              <div className="animate-pop-in rounded-xl bg-slate-100 px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-sky-200">
                {current.target.ipa ? current.target.ipa : fallbackLetterHint}
              </div>
            ) : (
              <button
                type="button"
                id="btn-listening-hint"
                onClick={() => setShowHint(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300"
              >
                <Eye className="h-3.5 w-3.5" />
                Gợi ý phiên âm IPA
                <span className="kbd-cap hidden sm:inline">H</span>
              </button>
            )}
          </div>
        </section>

        {/* Options */}
        <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {current.options.map((opt, i) => {
            const isTarget = opt.id === current.target.id;
            const isPicked = opt.id === selectedId;
            let cls =
              'border-slate-200/90 bg-white/95 text-slate-900 hover:border-[#0F4C81]/50 hover:bg-sky-50/40 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-white';
            if (answered) {
              if (isTarget) {
                cls =
                  'border-emerald-500 bg-emerald-50/95 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100';
              } else if (isPicked && !isTarget) {
                cls =
                  'animate-shake border-rose-500 bg-rose-50/95 text-rose-900 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-100';
              } else {
                cls =
                  'border-slate-200/60 bg-white/60 text-slate-400 dark:border-slate-800 dark:bg-[#131C2E]/50 dark:text-slate-500';
              }
            }

            return (
              <button
                key={opt.id}
                id={`listening-option-${i}`}
                type="button"
                disabled={answered}
                onClick={() => handleAnswer(opt.id)}
                className={`flex min-h-[58px] w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left shadow-xs backdrop-blur-xs transition ${cls}`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-sm font-extrabold sm:text-base">{opt.word}</span>
                    {opt.pos && <span className="text-xs font-medium opacity-70">{opt.pos}</span>}
                  </span>
                  {answered && isTarget && (
                    <span className="mt-0.5 block line-clamp-1 text-xs font-medium opacity-85">
                      {opt.viMeaning}
                    </span>
                  )}
                </span>
                {answered && isTarget && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                {answered && isPicked && !isTarget && <XCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />}
              </button>
            );
          })}
        </section>

        {/* Bottom feedback */}
        <div className="min-h-[68px] pb-[env(safe-area-inset-bottom)]">
          {answered ? (
            <div
              className={`animate-pop-in flex flex-col gap-2.5 rounded-2xl border p-3.5 backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between ${
                isCorrect
                  ? 'border-emerald-200 bg-emerald-50/95 dark:border-emerald-900/60 dark:bg-emerald-950/60'
                  : 'border-rose-200 bg-rose-50/95 dark:border-rose-900/60 dark:bg-rose-950/60'
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-sm font-extrabold ${
                    isCorrect ? 'text-emerald-800 dark:text-emerald-200' : 'text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {isCorrect ? `Nghe chuẩn! +${lastPoints ?? 0} điểm` : 'Chưa khớp — nghe lại và ghi nhớ'}
                </p>
                <p className="truncate text-xs text-slate-700 dark:text-slate-300">
                  <strong>{current.target.word}</strong> {current.target.ipa ? `· ${current.target.ipa}` : ''} —{' '}
                  {current.target.viMeaning}
                </p>
              </div>
              <button
                type="button"
                id="btn-listening-next"
                onClick={handleNext}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-4 text-sm font-bold text-white transition hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {index + 1 >= questions.length ? 'Xem kết quả' : 'Câu tiếp theo'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-2xl border border-slate-200/70 bg-white/80 px-4 py-3 text-xs text-slate-500 backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/80 dark:text-slate-400">
              <span>Đúng: {correctCount}/{index}</span>
              <span className="hidden sm:inline">
                <span className="kbd-cap">1–4</span> chọn · <span className="kbd-cap">R</span> nghe ·{' '}
                <span className="kbd-cap">H</span> gợi ý
              </span>
              <span className="sm:hidden">Hỗ trợ offline bằng giọng TTS</span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

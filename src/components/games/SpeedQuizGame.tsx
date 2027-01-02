import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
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

interface SpeedQuizGameProps {
  deck: VocabCard[];
  distractorPool: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

interface QuizQuestion {
  target: VocabCard;
  direction: 'en-to-vi' | 'vi-to-en';
  options: VocabCard[];
}

const QUESTION_SECONDS = 12;

export function SpeedQuizGame({
  deck,
  distractorPool,
  config,
  settings,
  poolNote,
  onComplete,
  onExit,
}: SpeedQuizGameProps) {
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const questions = useMemo<QuizQuestion[]>(() => {
    return deck.map((target, idx) => {
      const direction: 'en-to-vi' | 'vi-to-en' =
        config.quizDirection === 'mixed'
          ? idx % 2 === 0
            ? 'en-to-vi'
            : 'vi-to-en'
          : config.quizDirection;
      const distractors = pickDistractors(target, distractorPool, 3);
      return {
        target,
        direction,
        options: shuffleArray([target, ...distractors]),
      };
    });
  }, [deck, distractorPool, config.quizDirection]);

  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(QUESTION_SECONDS);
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

  const current = questions[index];
  const answered = selectedId !== null || timedOut;
  const isCorrect = answered && selectedId === current?.target.id;

  const handlePlayAudio = useCallback(() => {
    if (!current) return;
    void playWordAudio(current.target, settings.accent, settings.speechRate);
  }, [current, settings.accent, settings.speechRate]);

  const handleAnswer = useCallback(
    (optionId: string) => {
      if (!current || answered) return;
      setSelectedId(optionId);

      if (optionId === current.target.id) {
        const nextCombo = comboRef.current + 1;
        comboRef.current = nextCombo;
        bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
        correctRef.current += 1;

        const comboBonus = Math.min(nextCombo, 5) * 20;
        const timeBonus = config.timedQuiz ? Math.max(0, timeLeft) * 5 : 0;
        const earned = 100 + comboBonus + timeBonus;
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

      if (config.autoAudio) {
        void playWordAudio(current.target, settings.accent, settings.speechRate);
      }
    },
    [answered, config.autoAudio, config.timedQuiz, current, settings.accent, settings.speechRate, timeLeft]
  );

  const handleNext = useCallback(() => {
    if (!current) return;
    if (index + 1 >= questions.length) {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      onComplete({
        gameType: 'speed-quiz',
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
    setTimedOut(false);
    setTimeLeft(QUESTION_SECONDS);
    setLastPoints(null);
  }, [current, index, onComplete, questions.length]);

  // Countdown timer when timed mode is enabled
  useEffect(() => {
    if (!config.timedQuiz || answered || !current) return;
    const timerId = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timerId);
          setTimedOut(true);
          comboRef.current = 0;
          setCombo(0);
          setLastPoints(0);
          mistakesRef.current.set(current.target.id, current.target);
          if (config.autoAudio) {
            void playWordAudio(current.target, settings.accent, settings.speechRate);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [answered, config.autoAudio, config.timedQuiz, current, index, settings.accent, settings.speechRate]);

  // Keyboard shortcuts: 1-4 answer, R audio, Enter/Space next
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
      } else if (key === 'r') {
        e.preventDefault();
        handlePlayAudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answered, current, handleAnswer, handleNext, handlePlayAudio]);

  if (!current) return null;

  const meta = resolveTopicDisplay(current.target.topic, customMap);
  const progressPct = ((index + (answered ? 1 : 0)) / questions.length) * 100;
  const timePct = (timeLeft / QUESTION_SECONDS) * 100;

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-2xl flex-col px-4 py-3 sm:py-5">
      {/* Compact HUD */}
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

        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-slate-700 shadow-xs backdrop-blur-xs dark:bg-[#131C2E]/95 dark:text-slate-200">
            {index + 1}/{questions.length}
          </span>
          <span
            id="quiz-score"
            className="inline-flex items-center gap-1 rounded-full bg-[#0F4C81]/10 px-2.5 py-1 text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300"
          >
            <Trophy className="h-3.5 w-3.5" />
            {score}
          </span>
          {combo >= 2 && (
            <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              x{combo}
            </span>
          )}
        </div>
      </header>

      {/* Progress Bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-[#0F4C81] transition-all duration-300 dark:bg-sky-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {poolNote && index === 0 && (
        <p className="mt-2 truncate rounded-xl bg-amber-50/95 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* Main Prompt Area */}
      <main className="mt-3 flex min-h-0 flex-1 flex-col justify-between gap-3">
        <section className="rounded-3xl border border-slate-200/90 bg-white/95 p-5 shadow-sm backdrop-blur-xs sm:p-6 dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.accentBg} ${meta.accentText}`}>
                {meta.shortLabel}
              </span>
              {current.target.pos && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {current.target.pos}
                </span>
              )}
              <span className="text-[11px] font-medium text-slate-400">
                {current.direction === 'en-to-vi' ? 'Anh → Việt' : 'Việt → Anh'}
              </span>
            </div>

            {config.timedQuiz && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                  timeLeft <= 4 && !answered
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {timeLeft}s
              </span>
            )}
          </div>

          {config.timedQuiz && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  timeLeft <= 4 ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${answered ? 0 : timePct}%` }}
              />
            </div>
          )}

          <div className="mt-4 text-center sm:mt-5">
            {current.direction === 'en-to-vi' ? (
              <>
                <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
                  {current.target.word}
                </h2>
                {current.target.ipa && (
                  <p className="mt-1 font-mono text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                    {current.target.ipa}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handlePlayAudio}
                  className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1 text-xs font-semibold text-[#0F4C81] transition hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-300"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Nghe phát âm
                  <span className="kbd-cap hidden sm:inline">R</span>
                </button>
              </>
            ) : (
              <>
                <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
                  Chọn từ tiếng Anh tương ứng
                </p>
                <h2 className="mt-2 line-clamp-3 text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
                  {current.target.viMeaning}
                </h2>
              </>
            )}
          </div>
        </section>

        {/* 4 Choices */}
        <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {current.options.map((opt, i) => {
            const isTarget = opt.id === current.target.id;
            const isPicked = opt.id === selectedId;
            let stateClasses =
              'border-slate-200/90 bg-white/95 text-slate-800 hover:border-[#0F4C81]/50 hover:bg-sky-50/40 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-100 dark:hover:border-sky-500/50';

            if (answered) {
              if (isTarget) {
                stateClasses =
                  'border-emerald-500 bg-emerald-50/95 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100';
              } else if (isPicked && !isTarget) {
                stateClasses =
                  'animate-shake border-rose-500 bg-rose-50/95 text-rose-900 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-100';
              } else {
                stateClasses =
                  'border-slate-200/60 bg-white/60 text-slate-400 dark:border-slate-800 dark:bg-[#131C2E]/50 dark:text-slate-500';
              }
            }

            return (
              <button
                key={opt.id}
                id={`quiz-option-${i}`}
                type="button"
                disabled={answered}
                onClick={() => handleAnswer(opt.id)}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-sm font-semibold shadow-xs backdrop-blur-xs transition ${stateClasses}`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  {current.direction === 'en-to-vi' ? (
                    <span className="line-clamp-2 leading-snug">{opt.viMeaning}</span>
                  ) : (
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-bold">{opt.word}</span>
                      {opt.pos && <span className="text-xs font-medium opacity-70">{opt.pos}</span>}
                    </span>
                  )}
                </span>
                {answered && isTarget && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                {answered && isPicked && !isTarget && <XCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />}
              </button>
            );
          })}
        </section>

        {/* Feedback / Next Bar */}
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
                  {isCorrect
                    ? `Chính xác! +${lastPoints ?? 0} điểm`
                    : timedOut
                      ? 'Hết giờ!'
                      : 'Chưa đúng — ghi nhận để ôn lại'}
                </p>
                <p className="truncate text-xs text-slate-700 dark:text-slate-300">
                  <strong>{current.target.word}</strong> {current.target.ipa ? `· ${current.target.ipa}` : ''} —{' '}
                  {current.target.viMeaning}
                </p>
              </div>
              <button
                type="button"
                id="btn-quiz-next"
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
                Phím tắt: <span className="kbd-cap">1–4</span> chọn · <span className="kbd-cap">R</span> nghe
              </span>
              <span className="sm:hidden">Chạm đáp án để trả lời</span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Delete,
  Flame,
  Lightbulb,
  SkipForward,
  Trophy,
  Volume2,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { AppSettings, CustomTopicTag, GameConfig, GameResultSummary, VocabCard } from '../../types/vocab';
import { resolveTopicDisplay } from '../../utils/topicTags';
import { scrambleLetters, type ScrambledTile } from '../../services/gameEngine';
import { playWordAudio } from '../../services/audioService';

interface WordScrambleGameProps {
  deck: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

export function WordScrambleGame({
  deck,
  config,
  settings,
  poolNote,
  onComplete,
  onExit,
}: WordScrambleGameProps) {
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const tilesPerCard = useMemo<ScrambledTile[][]>(
    () => deck.map((card) => scrambleLetters(card.word)),
    [deck]
  );

  const [index, setIndex] = useState(0);
  const [placedIds, setPlacedIds] = useState<number[]>([]);
  const [lockedCount, setLockedCount] = useState(0);
  const [status, setStatus] = useState<'playing' | 'correct' | 'revealed'>('playing');
  const [shakeWrong, setShakeWrong] = useState(false);
  const [wrongMessage, setWrongMessage] = useState('');
  const [hadMistakeThisWord, setHadMistakeThisWord] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lastPoints, setLastPoints] = useState<number | null>(null);

  const startedAtRef = useRef(Date.now());
  const mistakesRef = useRef<Map<string, VocabCard>>(new Map());
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const correctRef = useRef(0);
  const shakeTimerRef = useRef<number | null>(null);

  const currentCard = deck[index];
  const currentTiles = tilesPerCard[index] || [];
  const targetWord = (currentCard?.word || '').trim().toLowerCase();

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const tileById = useMemo(() => {
    const map = new Map<number, ScrambledTile>();
    for (const t of currentTiles) map.set(t.id, t);
    return map;
  }, [currentTiles]);

  const placedSet = useMemo(() => new Set(placedIds), [placedIds]);

  const handlePlayAudio = useCallback(() => {
    if (!currentCard) return;
    void playWordAudio(currentCard, settings.accent, settings.speechRate);
  }, [currentCard, settings.accent, settings.speechRate]);

  const checkAttempt = useCallback(
    (candidateIds: number[]) => {
      if (!currentCard || status !== 'playing') return;
      const formed = candidateIds.map((id) => tileById.get(id)?.char || '').join('');
      if (formed === targetWord) {
        setStatus('correct');
        setWrongMessage('');

        if (!hadMistakeThisWord) {
          const nextCombo = comboRef.current + 1;
          comboRef.current = nextCombo;
          bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
          correctRef.current += 1;
          setCombo(nextCombo);
          const earned = Math.max(40, 120 - hintsUsed * 25 + Math.min(nextCombo, 5) * 15);
          scoreRef.current += earned;
          setScore(scoreRef.current);
          setLastPoints(earned);
        } else {
          const earned = Math.max(20, 50 - hintsUsed * 10);
          scoreRef.current += earned;
          setScore(scoreRef.current);
          setLastPoints(earned);
        }

        if (config.autoAudio) {
          void playWordAudio(currentCard, settings.accent, settings.speechRate);
        }
      } else {
        setHadMistakeThisWord(true);
        comboRef.current = 0;
        setCombo(0);
        mistakesRef.current.set(currentCard.id, currentCard);
        setWrongMessage('Chưa chính xác — chạm chữ để sửa hoặc dùng Gợi ý');
        setShakeWrong(true);
        if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = window.setTimeout(() => {
          setShakeWrong(false);
        }, 380);
      }
    },
    [
      config.autoAudio,
      currentCard,
      hadMistakeThisWord,
      hintsUsed,
      settings.accent,
      settings.speechRate,
      status,
      targetWord,
      tileById,
    ]
  );

  const handlePlaceTile = useCallback(
    (tileId: number) => {
      if (status !== 'playing' || placedSet.has(tileId)) return;
      if (placedIds.length >= targetWord.length) return;
      setWrongMessage('');
      const next = [...placedIds, tileId];
      setPlacedIds(next);
      if (next.length === targetWord.length) {
        checkAttempt(next);
      }
    },
    [checkAttempt, placedIds, placedSet, status, targetWord.length]
  );

  const handleRemoveAt = useCallback(
    (slotIdx: number) => {
      if (status !== 'playing') return;
      if (slotIdx < lockedCount || slotIdx >= placedIds.length) return;
      setWrongMessage('');
      setPlacedIds((prev) => prev.filter((_, i) => i !== slotIdx));
    },
    [lockedCount, placedIds.length, status]
  );

  const handleBackspace = useCallback(() => {
    if (status !== 'playing') return;
    if (placedIds.length <= lockedCount) return;
    setWrongMessage('');
    setPlacedIds((prev) => prev.slice(0, -1));
  }, [lockedCount, placedIds.length, status]);

  const handleHint = useCallback(() => {
    if (status !== 'playing' || !currentCard) return;
    if (lockedCount >= targetWord.length) return;

    const neededChar = targetWord[lockedCount];
    // Preserve locked prefix; find an eligible tile for neededChar outside locked prefix
    const lockedPrefix = placedIds.slice(0, lockedCount);
    const lockedSet = new Set(lockedPrefix);
    const candidateTile = currentTiles.find((t) => !lockedSet.has(t.id) && t.char === neededChar);
    if (!candidateTile) return;

    const remainingPlaced = placedIds
      .slice(lockedCount)
      .filter((id) => id !== candidateTile.id);
    const nextPlaced = [...lockedPrefix, candidateTile.id, ...remainingPlaced].slice(
      0,
      targetWord.length
    );

    setHintsUsed((prev) => prev + 1);
    setLockedCount((prev) => prev + 1);
    setWrongMessage('');
    setPlacedIds(nextPlaced);

    if (nextPlaced.length === targetWord.length) {
      checkAttempt(nextPlaced);
    }
  }, [checkAttempt, currentCard, currentTiles, lockedCount, placedIds, status, targetWord]);

  const handleRevealSkip = useCallback(() => {
    if (status !== 'playing' || !currentCard) return;
    mistakesRef.current.set(currentCard.id, currentCard);
    comboRef.current = 0;
    setCombo(0);
    setStatus('revealed');
    setWrongMessage('');
    // Fill slots with the correct order
    const used = new Set<number>();
    const ordered: number[] = [];
    for (const ch of targetWord) {
      const tile = currentTiles.find((t) => !used.has(t.id) && t.char === ch);
      if (tile) {
        used.add(tile.id);
        ordered.push(tile.id);
      }
    }
    setPlacedIds(ordered);
    setLockedCount(ordered.length);
    if (config.autoAudio) {
      void playWordAudio(currentCard, settings.accent, settings.speechRate);
    }
  }, [config.autoAudio, currentCard, currentTiles, settings.accent, settings.speechRate, status, targetWord]);

  const handleNext = useCallback(() => {
    if (index + 1 >= deck.length) {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      onComplete({
        gameType: 'scramble',
        score: scoreRef.current,
        correctCount: correctRef.current,
        totalCount: deck.length,
        bestCombo: bestComboRef.current,
        durationSec,
        mistakes: Array.from(mistakesRef.current.values()),
      });
      return;
    }
    setIndex((prev) => prev + 1);
    setPlacedIds([]);
    setLockedCount(0);
    setStatus('playing');
    setShakeWrong(false);
    setWrongMessage('');
    setHadMistakeThisWord(false);
    setHintsUsed(0);
    setLastPoints(null);
  }, [deck.length, index, onComplete]);

  // PC Keyboard input: a-z picks matching unused tile; Backspace pops; Enter advances/checks.
  // Intentionally do NOT hijack 'r' while status === 'playing' so users can type words with 'r'.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (status !== 'playing') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          handleNext();
        } else if (key === 'r') {
          e.preventDefault();
          handlePlayAudio();
        }
        return;
      }

      if (key === 'backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (key === 'enter' && placedIds.length === targetWord.length) {
        e.preventDefault();
        checkAttempt(placedIds);
      } else if (/^[a-z]$/.test(key)) {
        const matchTile = currentTiles.find((t) => !placedSet.has(t.id) && t.char === key);
        if (matchTile) {
          e.preventDefault();
          handlePlaceTile(matchTile.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    checkAttempt,
    currentTiles,
    handleBackspace,
    handleNext,
    handlePlaceTile,
    handlePlayAudio,
    placedIds,
    placedSet,
    status,
    targetWord.length,
  ]);

  if (!currentCard) return null;

  const meta = resolveTopicDisplay(currentCard.topic, customMap);
  const progressPct = ((index + (status !== 'playing' ? 1 : 0)) / deck.length) * 100;
  const isCompactWord = targetWord.length >= 10;

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-2xl flex-col px-3 py-3 sm:px-4 sm:py-5">
      {/* HUD */}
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
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-slate-700 shadow-xs dark:bg-[#131C2E]/95 dark:text-slate-200">
            {index + 1}/{deck.length}
          </span>
          <span
            id="scramble-score"
            className="inline-flex items-center gap-1 rounded-full bg-[#0F4C81]/10 px-2.5 py-1 text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300"
          >
            <Trophy className="h-3.5 w-3.5" />
            {score}
          </span>
          {combo >= 2 && (
            <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              x{combo}
            </span>
          )}
        </div>
      </header>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-amber-500 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {poolNote && index === 0 && (
        <p className="mt-2 truncate rounded-xl bg-amber-50/95 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* Main Content */}
      <main className="mt-3 flex min-h-0 flex-1 flex-col justify-between gap-3">
        {/* Prompt Card */}
        <section className="rounded-3xl border border-slate-200/90 bg-white/95 p-4 text-center shadow-sm backdrop-blur-xs sm:p-6 dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.accentBg} ${meta.accentText}`}>
              {meta.shortLabel}
            </span>
            {currentCard.pos && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {currentCard.pos}
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {targetWord.length} chữ cái
            </span>
          </div>

          <h2 className="mt-3 line-clamp-3 text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
            {currentCard.viMeaning}
          </h2>

          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              id="btn-scramble-audio"
              onClick={handlePlayAudio}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1 text-xs font-semibold text-[#0F4C81] transition hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-300"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Nghe gợi ý
            </button>
            {status !== 'playing' && currentCard.ipa && (
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {currentCard.ipa}
              </span>
            )}
          </div>
        </section>

        {/* Answer Slots & Letter Pool */}
        <section className="flex flex-col items-center gap-4">
          {/* Answer Slots */}
          <div
            className={`flex max-w-full flex-wrap items-center justify-center gap-1.5 sm:gap-2 ${
              shakeWrong ? 'animate-shake' : ''
            }`}
          >
            {Array.from({ length: targetWord.length }).map((_, slotIdx) => {
              const tileId = placedIds[slotIdx];
              const tile = tileId !== undefined ? tileById.get(tileId) : undefined;
              const isLocked = slotIdx < lockedCount;

              let slotCls =
                'border-dashed border-slate-300 bg-white/60 text-slate-400 dark:border-slate-600 dark:bg-slate-900/40';
              if (tile) {
                if (status === 'correct') {
                  slotCls =
                    'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-200';
                } else if (status === 'revealed') {
                  slotCls =
                    'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/70 dark:text-amber-200';
                } else if (isLocked) {
                  slotCls =
                    'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-200';
                } else {
                  slotCls =
                    'border-[#0F4C81] bg-white text-[#0F4C81] shadow-xs dark:border-sky-400 dark:bg-[#131C2E] dark:text-sky-200';
                }
              }

              return (
                <button
                  key={slotIdx}
                  type="button"
                  data-scramble-slot={slotIdx}
                  disabled={!tile || isLocked || status !== 'playing'}
                  onClick={() => handleRemoveAt(slotIdx)}
                  className={`flex items-center justify-center rounded-xl border-2 font-mono font-extrabold uppercase transition ${
                    isCompactWord
                      ? 'h-9 w-8 text-sm sm:h-11 sm:w-10 sm:text-base'
                      : 'h-11 w-9 text-base sm:h-12 sm:w-11 sm:text-lg'
                  } ${slotCls}`}
                >
                  {tile ? tile.char : ''}
                </button>
              );
            })}
          </div>

          {wrongMessage && (
            <p className="text-center text-xs font-semibold text-rose-600 dark:text-rose-400">
              {wrongMessage}
            </p>
          )}

          {/* Shuffled Available Tiles */}
          <div className="flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white/85 p-3 backdrop-blur-xs sm:gap-2 sm:p-4 dark:border-slate-800 dark:bg-[#131C2E]/85">
            {currentTiles.map((tile) => {
              const used = placedSet.has(tile.id);
              return (
                <button
                  key={tile.id}
                  type="button"
                  data-scramble-tile={tile.id}
                  disabled={used || status !== 'playing'}
                  onClick={() => handlePlaceTile(tile.id)}
                  className={`flex items-center justify-center rounded-xl border font-mono font-extrabold uppercase shadow-xs transition ${
                    isCompactWord
                      ? 'min-h-[40px] min-w-[34px] px-2 text-sm sm:min-h-[44px] sm:min-w-[40px] sm:text-base'
                      : 'min-h-[44px] min-w-[40px] px-2.5 text-base sm:min-h-[48px] sm:min-w-[44px] sm:text-lg'
                  } ${
                    used
                      ? 'cursor-default border-slate-200/60 bg-slate-100/70 text-transparent shadow-none dark:border-slate-800 dark:bg-slate-800/40'
                      : 'border-slate-200 bg-white text-slate-900 hover:border-[#0F4C81] hover:bg-sky-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-sky-400'
                  }`}
                >
                  {tile.char}
                </button>
              );
            })}
          </div>
        </section>

        {/* Controls / Feedback */}
        <div className="pb-[env(safe-area-inset-bottom)]">
          {status === 'playing' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                id="btn-scramble-backspace"
                disabled={placedIds.length <= lockedCount}
                onClick={handleBackspace}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 sm:text-sm dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200"
              >
                <Delete className="h-4 w-4" />
                Xóa 1 chữ
              </button>
              <button
                type="button"
                id="btn-scramble-hint"
                onClick={handleHint}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/95 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100 sm:text-sm dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300"
              >
                <Lightbulb className="h-4 w-4" />
                Gợi ý 1 chữ
              </button>
              <button
                type="button"
                id="btn-scramble-skip"
                onClick={handleRevealSkip}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 sm:text-sm dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-300"
              >
                <SkipForward className="h-4 w-4" />
                Đáp án
              </button>
            </div>
          ) : (
            <div
              className={`animate-pop-in flex flex-col gap-2.5 rounded-2xl border p-3.5 backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between ${
                status === 'correct'
                  ? 'border-emerald-200 bg-emerald-50/95 dark:border-emerald-900/60 dark:bg-emerald-950/60'
                  : 'border-amber-200 bg-amber-50/95 dark:border-amber-900/60 dark:bg-amber-950/60'
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-sm font-extrabold ${
                    status === 'correct'
                      ? 'text-emerald-800 dark:text-emerald-200'
                      : 'text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {status === 'correct'
                    ? `Chính xác! +${lastPoints ?? 0} điểm`
                    : 'Đã hiện đáp án — ghi nhận để ôn lại'}
                </p>
                <p className="truncate text-xs text-slate-700 dark:text-slate-300">
                  <strong>{currentCard.word}</strong> {currentCard.ipa ? `· ${currentCard.ipa}` : ''} —{' '}
                  {currentCard.viMeaning}
                </p>
              </div>
              <button
                type="button"
                id="btn-scramble-next"
                onClick={handleNext}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-4 text-sm font-bold text-white transition hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {index + 1 >= deck.length ? 'Xem kết quả' : 'Câu tiếp theo'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
          <p className="mt-2 hidden text-center text-[11px] text-slate-500 sm:block dark:text-slate-400">
            Gõ trực tiếp chữ cái <span className="kbd-cap">A–Z</span> trên bàn phím ·{' '}
            <span className="kbd-cap">Backspace</span> xóa chữ · Sau khi xong nhấn{' '}
            <span className="kbd-cap">Enter</span> sang câu tiếp
          </p>
        </div>
      </main>
    </div>
  );
}

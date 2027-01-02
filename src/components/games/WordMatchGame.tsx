import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Flame, Trophy } from 'lucide-react';
import type { AppSettings, GameConfig, GameResultSummary, VocabCard } from '../../types/vocab';
import { formatDuration, shuffleArray } from '../../services/gameEngine';
import { playWordAudio } from '../../services/audioService';

interface WordMatchGameProps {
  deck: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

const BOARD_SIZE = 5;

export function WordMatchGame({
  deck,
  config,
  settings,
  poolNote,
  onComplete,
  onExit,
}: WordMatchGameProps) {
  const boards = useMemo(() => {
    const chunks: Array<{ left: VocabCard[]; right: VocabCard[] }> = [];
    for (let i = 0; i < deck.length; i += BOARD_SIZE) {
      const slice = deck.slice(i, i + BOARD_SIZE);
      chunks.push({
        left: shuffleArray(slice),
        right: shuffleArray(slice),
      });
    }
    return chunks;
  }, [deck]);

  const [boardIndex, setBoardIndex] = useState(0);
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [selectedRightId, setSelectedRightId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(() => new Set());
  const [wrongPair, setWrongPair] = useState<{ leftId: string; rightId: string } | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [totalMatched, setTotalMatched] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const startedAtRef = useRef(Date.now());
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const attemptsRef = useRef(0);
  const mistakeMapRef = useRef<Map<string, VocabCard>>(new Map());
  const timersRef = useRef<number[]>([]);
  const cardById = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of deck) map.set(c.id, c);
    return map;
  }, [deck]);

  const currentBoard = boards[boardIndex];

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 500);
    return () => {
      window.clearInterval(id);
      for (const t of timersRef.current) window.clearTimeout(t);
    };
  }, []);

  const finishGame = useCallback(() => {
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const mistakeCount = mistakeMapRef.current.size;
    const correctFirstTry = Math.max(0, deck.length - mistakeCount);
    onComplete({
      gameType: 'word-match',
      score: scoreRef.current,
      correctCount: correctFirstTry,
      totalCount: deck.length,
      bestCombo: bestComboRef.current,
      durationSec,
      mistakes: Array.from(mistakeMapRef.current.values()),
    });
  }, [deck.length, onComplete]);

  const resolvePair = useCallback(
    (leftId: string, rightId: string) => {
      attemptsRef.current += 1;
      setAttempts(attemptsRef.current);

      if (leftId === rightId) {
        const nextCombo = comboRef.current + 1;
        comboRef.current = nextCombo;
        bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
        const earned = 100 + Math.min(nextCombo, 5) * 15;
        scoreRef.current += earned;

        setCombo(nextCombo);
        setScore(scoreRef.current);
        setSelectedLeftId(null);
        setSelectedRightId(null);

        const nextMatched = new Set(matchedIds);
        nextMatched.add(leftId);
        setMatchedIds(nextMatched);

        const matchedSoFar = boardIndex * BOARD_SIZE + nextMatched.size;
        setTotalMatched(matchedSoFar);

        const matchedCard = cardById.get(leftId);
        if (config.autoAudio && matchedCard) {
          void playWordAudio(matchedCard, settings.accent, settings.speechRate);
        }

        if (currentBoard && nextMatched.size >= currentBoard.left.length) {
          const timeoutId = window.setTimeout(() => {
            if (boardIndex + 1 >= boards.length) {
              finishGame();
            } else {
              setBoardIndex((prev) => prev + 1);
              setMatchedIds(new Set());
              setSelectedLeftId(null);
              setSelectedRightId(null);
            }
          }, 380);
          timersRef.current.push(timeoutId);
        }
      } else {
        comboRef.current = 0;
        setCombo(0);
        scoreRef.current = Math.max(0, scoreRef.current - 20);
        setScore(scoreRef.current);
        setWrongPair({ leftId, rightId });

        const leftCard = cardById.get(leftId);
        if (leftCard) mistakeMapRef.current.set(leftCard.id, leftCard);

        const timeoutId = window.setTimeout(() => {
          setWrongPair(null);
          setSelectedLeftId(null);
          setSelectedRightId(null);
        }, 420);
        timersRef.current.push(timeoutId);
      }
    },
    [
      boardIndex,
      boards.length,
      cardById,
      config.autoAudio,
      currentBoard,
      finishGame,
      matchedIds,
      settings.accent,
      settings.speechRate,
    ]
  );

  const handleSelectLeft = (id: string) => {
    if (matchedIds.has(id) || wrongPair) return;
    if (selectedLeftId === id) {
      setSelectedLeftId(null);
      return;
    }
    setSelectedLeftId(id);
    if (selectedRightId) {
      resolvePair(id, selectedRightId);
    }
  };

  const handleSelectRight = (id: string) => {
    if (matchedIds.has(id) || wrongPair) return;
    if (selectedRightId === id) {
      setSelectedRightId(null);
      return;
    }
    setSelectedRightId(id);
    if (selectedLeftId) {
      resolvePair(selectedLeftId, id);
    }
  };

  if (!currentBoard) return null;

  const progressPct = (totalMatched / Math.max(1, deck.length)) * 100;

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

        <div className="flex items-center gap-1.5 text-xs font-bold sm:gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-slate-700 shadow-xs tabular-nums dark:bg-[#131C2E]/95 dark:text-slate-200">
            <Clock className="h-3.5 w-3.5" />
            {formatDuration(elapsedSec)}
          </span>
          <span
            id="match-score"
            className="inline-flex items-center gap-1 rounded-full bg-[#0F4C81]/10 px-2.5 py-1 text-[#0F4C81] tabular-nums dark:bg-sky-500/20 dark:text-sky-300"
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
          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="mt-2.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
        <span>
          Bảng {boardIndex + 1}/{boards.length} · Đã ghép {totalMatched}/{deck.length} cặp
        </span>
        <span className="text-slate-400">Số lần thử: {attempts}</span>
      </div>

      {poolNote && boardIndex === 0 && (
        <p className="mt-1.5 truncate rounded-xl bg-amber-50/95 px-3 py-1 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* 2-Column Touch Grid */}
      <main className="mt-3 grid min-h-0 flex-1 grid-cols-2 gap-2 pb-[env(safe-area-inset-bottom)] sm:gap-3">
        {/* Left: English Words */}
        <div className="flex flex-col gap-2 sm:gap-2.5">
          <p className="text-center text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Tiếng Anh
          </p>
          {currentBoard.left.map((card) => {
            const isMatched = matchedIds.has(card.id);
            const isSelected = selectedLeftId === card.id;
            const isWrong = wrongPair?.leftId === card.id;

            let cls =
              'border-slate-200/90 bg-white/95 text-slate-900 hover:border-[#0F4C81]/50 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-white';
            if (isMatched) {
              cls =
                'border-emerald-300 bg-emerald-50/80 text-emerald-700 opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';
            } else if (isWrong) {
              cls =
                'animate-shake border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-200';
            } else if (isSelected) {
              cls =
                'border-[#0F4C81] bg-[#0F4C81]/10 text-[#0F4C81] ring-2 ring-[#0F4C81]/25 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200';
            }

            return (
              <button
                key={card.id}
                type="button"
                data-match-left={card.id}
                disabled={isMatched}
                onClick={() => handleSelectLeft(card.id)}
                className={`flex min-h-[60px] flex-1 flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 text-center shadow-xs backdrop-blur-xs transition sm:px-3 ${cls}`}
              >
                <span className="line-clamp-2 text-sm font-extrabold leading-tight sm:text-base">
                  {card.word}
                </span>
                {card.pos && !isMatched && (
                  <span className="mt-0.5 text-[10px] font-semibold opacity-65">{card.pos}</span>
                )}
                {isMatched && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
              </button>
            );
          })}
        </div>

        {/* Right: Vietnamese Meanings */}
        <div className="flex flex-col gap-2 sm:gap-2.5">
          <p className="text-center text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Nghĩa tiếng Việt
          </p>
          {currentBoard.right.map((card) => {
            const isMatched = matchedIds.has(card.id);
            const isSelected = selectedRightId === card.id;
            const isWrong = wrongPair?.rightId === card.id;

            let cls =
              'border-slate-200/90 bg-white/95 text-slate-800 hover:border-[#0F4C81]/50 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-100';
            if (isMatched) {
              cls =
                'border-emerald-300 bg-emerald-50/80 text-emerald-700 opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';
            } else if (isWrong) {
              cls =
                'animate-shake border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-200';
            } else if (isSelected) {
              cls =
                'border-[#0F4C81] bg-[#0F4C81]/10 text-[#0F4C81] ring-2 ring-[#0F4C81]/25 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200';
            }

            return (
              <button
                key={card.id}
                type="button"
                data-match-right={card.id}
                disabled={isMatched}
                onClick={() => handleSelectRight(card.id)}
                className={`flex min-h-[60px] flex-1 flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 text-center shadow-xs backdrop-blur-xs transition sm:px-3 ${cls}`}
              >
                <span className="line-clamp-2 text-xs font-semibold leading-snug sm:text-sm">
                  {card.viMeaning}
                </span>
                {isMatched && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
              </button>
            );
          })}
        </div>
      </main>

      <footer className="mt-2 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
        Chạm 1 từ tiếng Anh và 1 nghĩa tiếng Việt tương ứng để ghép cặp
      </footer>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ArrowLeft, Flame, Heart, Music, Trophy, Volume2, VolumeX } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import {
  type AppSettings,
  type CustomTopicTag,
  type GameConfig,
  type GameResultSummary,
  type VocabCard,
} from '../../types/vocab';
import { resolveTopicDisplay } from '../../utils/topicTags';
import { pickDistractors, shuffleArray } from '../../services/gameEngine';
import { playWordAudio } from '../../services/audioService';
import {
  drawSprite,
  METEOR_PALETTE,
  METEOR_SPRITE,
  playRetroSfx,
  SPACESHIP_PALETTE,
  SPACESHIP_SPRITE,
  spawnBurst,
  spawnPopup,
  updateAndDrawParticles,
  updateAndDrawPopups,
  type FloatingText,
  type PixelParticle,
} from '../../services/pixelEngine';

interface PixelShooterGameProps {
  deck: VocabCard[];
  distractorPool: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

interface WaveData {
  target: VocabCard;
  lanes: VocabCard[]; // length 3
}

const MAX_HP = 3;
const CANVAS_W = 640;
const CANVAS_H = 360;
const LANE_CENTERS = [110, 320, 530];
const SHIELD_Y = 278;

const SPACE_STARS = Array.from({ length: 36 }, (_, i) => ({
  x: (i * 89 + 19) % CANVAS_W,
  y: (i * 61 + 11) % CANVAS_H,
  speed: 22 + (i % 4) * 18,
  size: i % 5 === 0 ? 4 : 2,
}));

export function PixelShooterGame({
  deck,
  distractorPool,
  config,
  settings,
  poolNote,
  onComplete,
  onExit,
}: PixelShooterGameProps) {
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const waves = useMemo<WaveData[]>(() => {
    return deck.map((target) => {
      const distractors = pickDistractors(target, distractorPool, 2);
      return {
        target,
        lanes: shuffleArray([target, ...distractors]),
      };
    });
  }, [deck, distractorPool]);

  const [wave, setWave] = useState(0);
  const [hp, setHp] = useState(MAX_HP);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [sfxOn, setSfxOn] = useState(true);
  const [locked, setLocked] = useState(false);
  const [pickedLane, setPickedLane] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startedAtRef = useRef(Date.now());
  const mistakesRef = useRef<Map<string, VocabCard>>(new Map());
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const correctRef = useRef(0);
  const hpRef = useRef(MAX_HP);
  const waveRef = useRef(0);
  const sfxRef = useRef(true);
  const stateRef = useRef<'playing' | 'resolving' | 'done'>('playing');
  const timerRef = useRef<number | null>(null);

  const simRef = useRef({
    elapsed: 0,
    shipX: LANE_CENTERS[1],
    shipTargetX: LANE_CENTERS[1],
    meteorY: 28,
    meteorSpeed: 24, // px/sec (from 28 -> 266 in ~10s)
    laser: null as null | { lane: number; yStart: number; yEnd: number; color: string; life: number },
    hiddenLane: -1,
    shakeTimer: 0,
    flashAlpha: 0,
    flashColor: '',
    stars: SPACE_STARS.map((s) => ({ ...s })),
    particles: [] as PixelParticle[],
    popups: [] as FloatingText[],
  });

  useEffect(() => {
    sfxRef.current = sfxOn;
  }, [sfxOn]);

  useEffect(() => {
    waveRef.current = wave;
    const sim = simRef.current;
    sim.meteorY = 28;
    sim.meteorSpeed = Math.min(38, 22 + wave * 1.1);
    sim.hiddenLane = -1;
    stateRef.current = 'playing';
  }, [wave]);

  const current = waves[wave];
  const currentRef = useRef(current);
  currentRef.current = current;

  const finishRun = useCallback(() => {
    if (stateRef.current === 'done') return;
    stateRef.current = 'done';
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    playRetroSfx(hpRef.current > 0 ? 'victory' : 'gameover', sfxRef.current);
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    onComplete({
      gameType: 'pixel-shooter',
      score: scoreRef.current,
      correctCount: correctRef.current,
      totalCount: waves.length,
      bestCombo: bestComboRef.current,
      durationSec,
      mistakes: Array.from(mistakesRef.current.values()),
    });
  }, [onComplete, waves.length]);

  const advanceAfter = useCallback(
    (ms: number) => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        if (hpRef.current <= 0 || waveRef.current + 1 >= waves.length) {
          finishRun();
          return;
        }
        setWave((prev) => prev + 1);
        setLocked(false);
        setPickedLane(null);
        setFeedback(null);
      }, ms);
    },
    [finishRun, waves.length]
  );

  const handleShieldBreach = useCallback(() => {
    const w = currentRef.current;
    if (!w || stateRef.current !== 'playing') return;
    stateRef.current = 'resolving';
    setLocked(true);
    setPickedLane(-1);

    comboRef.current = 0;
    setCombo(0);
    hpRef.current = Math.max(0, hpRef.current - 1);
    setHp(hpRef.current);
    mistakesRef.current.set(w.target.id, w.target);

    const sim = simRef.current;
    sim.shakeTimer = 0.34;
    sim.flashColor = '#EF4444';
    sim.flashAlpha = 0.35;
    spawnBurst(sim.particles, 320, SHIELD_Y, ['#EF4444', '#F97316', '#FACC15'], 22, 160);
    spawnPopup(sim.popups, 320, SHIELD_Y - 36, 'SHIELD HIT! -1 HP', '#FCA5A5', 1.0);
    playRetroSfx('damage', sfxRef.current);

    setFeedback({
      ok: false,
      text: `Chậm tay rồi! Đáp án: ${w.target.word}`,
    });
    if (config.autoAudio) {
      void playWordAudio(w.target, settings.accent, settings.speechRate);
    }
    advanceAfter(hpRef.current <= 0 ? 950 : 1200);
  }, [advanceAfter, config.autoAudio, settings.accent, settings.speechRate]);

  const fireLane = useCallback(
    (laneIdx: number) => {
      const w = currentRef.current;
      if (!w || stateRef.current !== 'playing' || laneIdx < 0 || laneIdx > 2) return;
      stateRef.current = 'resolving';
      setLocked(true);
      setPickedLane(laneIdx);

      const sim = simRef.current;
      sim.shipTargetX = LANE_CENTERS[laneIdx];
      sim.shipX = LANE_CENTERS[laneIdx];
      const chosen = w.lanes[laneIdx];
      const isCorrect = chosen?.id === w.target.id;
      const my = sim.meteorY + 24;

      sim.laser = {
        lane: laneIdx,
        yStart: SHIELD_Y + 6,
        yEnd: my,
        color: isCorrect ? '#38BDF8' : '#F43F5E',
        life: 0.24,
      };
      playRetroSfx('shoot', sfxRef.current);

      if (isCorrect) {
        sim.hiddenLane = laneIdx;
        const nextCombo = comboRef.current + 1;
        comboRef.current = nextCombo;
        bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
        correctRef.current += 1;

        const isCrit = nextCombo >= 3;
        const heightBonus = Math.round(Math.max(0, SHIELD_Y - sim.meteorY) * 0.25);
        const earned = 120 + Math.min(nextCombo, 5) * 20 + heightBonus + (isCrit ? 30 : 0);
        scoreRef.current += earned;

        setCombo(nextCombo);
        setScore(scoreRef.current);
        playRetroSfx(isCrit ? 'crit' : 'hit', sfxRef.current);
        spawnBurst(
          sim.particles,
          LANE_CENTERS[laneIdx],
          my,
          isCrit ? ['#FACC15', '#38BDF8', '#FFFFFF'] : ['#38BDF8', '#6EE7B7', '#FACC15'],
          24,
          170
        );
        spawnPopup(
          sim.popups,
          LANE_CENTERS[laneIdx],
          Math.max(40, my - 10),
          `+${earned}`,
          isCrit ? '#FACC15' : '#6EE7B7',
          0.85
        );
        setFeedback({
          ok: true,
          text: `Trúng mục tiêu "${w.target.word}"! +${earned} điểm`,
        });
        if (config.autoAudio) {
          void playWordAudio(w.target, settings.accent, settings.speechRate);
        }
        advanceAfter(620);
      } else {
        comboRef.current = 0;
        setCombo(0);
        hpRef.current = Math.max(0, hpRef.current - 1);
        setHp(hpRef.current);
        mistakesRef.current.set(w.target.id, w.target);

        sim.shakeTimer = 0.3;
        sim.flashColor = '#EF4444';
        sim.flashAlpha = 0.3;
        spawnBurst(sim.particles, LANE_CENTERS[laneIdx], my, ['#EF4444', '#F97316'], 16, 140);
        spawnPopup(sim.popups, LANE_CENTERS[laneIdx], Math.max(40, my - 8), '-1 HP', '#FCA5A5', 0.95);
        playRetroSfx('damage', sfxRef.current);

        setFeedback({
          ok: false,
          text: `Bắn nhầm "${chosen?.word || ''}"! Đúng là: ${w.target.word}`,
        });
        if (config.autoAudio) {
          void playWordAudio(w.target, settings.accent, settings.speechRate);
        }
        advanceAfter(hpRef.current <= 0 ? 950 : 1200);
      }
    },
    [advanceAfter, config.autoAudio, settings.accent, settings.speechRate]
  );

  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const lane = relX < 1 / 3 ? 0 : relX < 2 / 3 ? 1 : 2;
    fireLane(lane);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === '1' || key === 'arrowleft') {
        e.preventDefault();
        fireLane(0);
      } else if (key === '2' || key === 'arrowdown' || key === 'arrowup') {
        e.preventDefault();
        fireLane(1);
      } else if (key === '3' || key === 'arrowright') {
        e.preventDefault();
        fireLane(2);
      } else if (key === 'r' && currentRef.current) {
        e.preventDefault();
        void playWordAudio(currentRef.current.target, settings.accent, settings.speechRate);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fireLane, settings.accent, settings.speechRate]);

  // 60fps Space Shooter Canvas Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const w = currentRef.current;
      const sim = simRef.current;
      sim.elapsed += dt;

      if (ctx && w) {
        ctx.imageSmoothingEnabled = false;

        if (stateRef.current === 'playing') {
          sim.meteorY += sim.meteorSpeed * dt;
          if (sim.meteorY + 48 >= SHIELD_Y) {
            handleShieldBreach();
          }
        }

        // Smooth ship tracking
        sim.shipX += (sim.shipTargetX - sim.shipX) * Math.min(1, dt * 16);

        let sx = 0;
        let sy = 0;
        if (sim.shakeTimer > 0) {
          sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
          const mag = sim.shakeTimer * 22;
          sx = Math.round((Math.random() - 0.5) * mag);
          sy = Math.round((Math.random() - 0.5) * mag);
        }
        if (sim.flashAlpha > 0) sim.flashAlpha = Math.max(0, sim.flashAlpha - dt * 1.15);

        ctx.save();
        ctx.translate(sx, sy);

        // Space background
        ctx.fillStyle = '#070E20';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Subtle lane guides
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.fillRect(212, 0, 2, SHIELD_Y);
        ctx.fillRect(426, 0, 2, SHIELD_Y);

        // Scrolling starfield
        for (const star of sim.stars) {
          star.y += star.speed * dt;
          if (star.y > CANVAS_H) star.y = 0;
          ctx.fillStyle = star.size > 2 ? '#E2E8F0' : 'rgba(148, 163, 184, 0.65)';
          ctx.fillRect(Math.round(star.x), Math.round(star.y), star.size, star.size);
        }

        // Shield energy line
        ctx.fillStyle = '#0EA5E9';
        ctx.fillRect(0, SHIELD_Y, CANVAS_W, 4);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
        ctx.fillRect(0, SHIELD_Y + 4, CANVAS_W, 6);

        // Descending Pixel Meteors + Crisp Word Badges
        for (let i = 0; i < 3; i += 1) {
          if (sim.hiddenLane === i) continue;
          const card = w.lanes[i];
          if (!card) continue;
          const cx = LANE_CENTERS[i];
          const mx = cx - 30;
          const my = sim.meteorY;

          drawSprite(ctx, METEOR_SPRITE, METEOR_PALETTE, mx, my, 5);

          // Crisp pill badge showing lane number + English word
          const label = `${i + 1}. ${card.word}`;
          ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, monospace';
          const textW = Math.min(182, Math.max(88, ctx.measureText(label).width + 20));
          const isRevealCorrect = stateRef.current === 'resolving' && card.id === w.target.id;
          ctx.fillStyle = isRevealCorrect ? '#059669' : 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(Math.round(cx - textW / 2), Math.round(my + 44), Math.round(textW), 26);
          ctx.strokeStyle = isRevealCorrect ? '#6EE7B7' : '#38BDF8';
          ctx.lineWidth = 2;
          ctx.strokeRect(Math.round(cx - textW / 2), Math.round(my + 44), Math.round(textW), 26);
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          const trimmed = label.length > 18 ? `${label.slice(0, 17)}…` : label;
          ctx.fillText(trimmed, cx, Math.round(my + 62));
        }

        // Active Laser Beam
        if (sim.laser && sim.laser.life > 0) {
          sim.laser.life -= dt;
          const lx = LANE_CENTERS[sim.laser.lane];
          ctx.fillStyle = sim.laser.color;
          ctx.fillRect(lx - 5, Math.round(sim.laser.yEnd), 10, Math.round(sim.laser.yStart - sim.laser.yEnd));
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(lx - 2, Math.round(sim.laser.yEnd), 4, Math.round(sim.laser.yStart - sim.laser.yEnd));
        }

        // Spaceship Sprite
        drawSprite(
          ctx,
          SPACESHIP_SPRITE,
          SPACESHIP_PALETTE,
          sim.shipX - 30,
          SHIELD_Y + 14,
          5
        );

        updateAndDrawParticles(ctx, sim.particles, dt);
        updateAndDrawPopups(ctx, sim.popups, dt);

        if (sim.flashAlpha > 0 && sim.flashColor) {
          ctx.fillStyle = sim.flashColor;
          ctx.globalAlpha = sim.flashAlpha;
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [handleShieldBreach]);

  if (!current) return null;

  const meta = resolveTopicDisplay(current.target.topic, customMap);

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden px-3 py-2.5 sm:px-4 sm:py-4">
      {/* HUD */}
      <header className="flex shrink-0 items-center justify-between gap-2 pb-2">
        <button
          type="button"
          id="btn-game-exit"
          onClick={onExit}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Thoát
        </button>

        <div className="flex items-center gap-1.5 text-xs font-extrabold">
          <div className="flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-1 shadow-xs dark:bg-[#131C2E]/95">
            {Array.from({ length: MAX_HP }).map((_, i) => (
              <Heart
                key={i}
                className={`h-3.5 w-3.5 ${
                  i < hp ? 'fill-rose-500 text-rose-500' : 'text-slate-300 dark:text-slate-700'
                }`}
              />
            ))}
          </div>
          <span className="rounded-full bg-white/95 px-2 py-1 font-mono text-slate-700 shadow-xs dark:bg-[#131C2E]/95 dark:text-slate-200">
            {wave + 1}/{waves.length}
          </span>
          <span
            id="shooter-score"
            className="inline-flex items-center gap-1 rounded-full bg-[#0F4C81]/10 px-2.5 py-1 font-mono text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300"
          >
            <Trophy className="h-3.5 w-3.5" />
            {score}
          </span>
          {combo >= 2 && (
            <span className="hidden items-center gap-0.5 rounded-full bg-amber-100 px-2 py-1 font-mono text-amber-800 sm:inline-flex dark:bg-amber-950/70 dark:text-amber-300">
              <Flame className="h-3 w-3" />
              x{combo}
            </span>
          )}
          <button
            type="button"
            id="btn-sfx-toggle"
            onClick={() => setSfxOn((s) => !s)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-300"
            aria-label="Bật/tắt SFX"
          >
            {sfxOn ? <Music className="h-3.5 w-3.5 text-emerald-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
          </button>
        </div>
      </header>

      {/* Canvas */}
      <div className="w-full shrink-0 overflow-hidden rounded-2xl border-2 border-slate-800 bg-[#070E20] shadow-md">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onClick={handleCanvasClick}
          className="pixel-canvas block max-h-[42dvh] w-full aspect-[16/9] cursor-crosshair object-contain"
        />
      </div>

      {poolNote && wave === 0 && (
        <p className="mt-1.5 shrink-0 truncate rounded-lg bg-amber-50/95 px-2.5 py-1 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* Target Meaning & 3 Fire Buttons */}
      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
        <section className="shrink-0 rounded-2xl border-2 border-slate-200 bg-white/95 px-4 py-3 text-center shadow-xs backdrop-blur-xs dark:border-slate-700 dark:bg-[#131C2E]/95">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.accentBg} ${meta.accentText}`}>
              {meta.shortLabel}
            </span>
            {current.target.pos && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {current.target.pos}
              </span>
            )}
            <button
              type="button"
              onClick={() => void playWordAudio(current.target, settings.accent, settings.speechRate)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-[#0F4C81] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
            >
              <Volume2 className="h-3 w-3" />
              Nghe (R)
            </button>
          </div>
          <h2 className="mt-1.5 line-clamp-2 text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            {current.target.viMeaning}
          </h2>
        </section>

        {/* 3 Lane Fire Controls */}
        <section className="grid grid-cols-3 gap-2">
          {current.lanes.map((card, i) => {
            const isTarget = card.id === current.target.id;
            const isPicked = pickedLane === i;
            let cls =
              'border-sky-300 bg-white/95 text-slate-900 hover:bg-sky-50 active:scale-95 dark:border-sky-700 dark:bg-[#131C2E]/95 dark:text-white';
            if (locked) {
              if (isTarget) {
                cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-100';
              } else if (isPicked && !isTarget) {
                cls = 'animate-shake border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/70 dark:text-rose-100';
              } else {
                cls = 'border-slate-200/60 bg-white/50 text-slate-400 dark:border-slate-800 dark:bg-[#131C2E]/50';
              }
            }

            return (
              <button
                key={card.id}
                id={`shooter-lane-${i}`}
                type="button"
                disabled={locked}
                onClick={() => fireLane(i)}
                className={`flex min-h-[60px] flex-col items-center justify-center rounded-xl border-2 px-2 py-2 text-center shadow-xs transition ${cls}`}
              >
                <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 dark:bg-slate-700">
                  BẮN {i + 1}
                </span>
                <span className="mt-1 line-clamp-2 text-xs font-extrabold leading-tight sm:text-sm">
                  {card.word}
                </span>
              </button>
            );
          })}
        </section>

        <div className="min-h-[24px] shrink-0 text-center text-xs font-bold">
          {feedback ? (
            <span className={feedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {feedback.text}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Chạm làn bắn hoặc thiên thạch đúng nghĩa! <span className="hidden sm:inline">(Phím <span className="kbd-cap">1–3</span> / <span className="kbd-cap">←↓→</span>)</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

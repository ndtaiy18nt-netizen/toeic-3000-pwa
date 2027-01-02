import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  FastForward,
  Flame,
  Heart,
  Music,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import {
  type AppSettings,
  type CustomTopicTag,
  type GameConfig,
  type GameResultSummary,
  type VocabCard,
} from '../../types/vocab';
import { cardIsHealthcare, resolveTopicDisplay } from '../../utils/topicTags';
import { pickDistractors } from '../../services/gameEngine';
import { playWordAudio } from '../../services/audioService';
import {
  COIN_STAR_SPRITE,
  CRATE_SPIKE_SPRITE,
  drawPixelShadow,
  drawSprite,
  HERO_KNIGHT_FRAMES,
  HERO_MEDIC_FRAMES,
  KNIGHT_PALETTE,
  MEDIC_PALETTE,
  playRetroSfx,
  spawnBurst,
  spawnPopup,
  SPIKE_PALETTE,
  STAR_PALETTE,
  updateAndDrawParticles,
  updateAndDrawPopups,
  type FloatingText,
  type PixelParticle,
} from '../../services/pixelEngine';

interface PixelRunnerGameProps {
  deck: VocabCard[];
  distractorPool: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

interface GateWave {
  target: VocabCard;
  distractor: VocabCard;
  correctLane: 'high' | 'low';
  isMedic: boolean;
}

const MAX_HP = 3;
const CANVAS_W = 640;
const CANVAS_H = 320;
const HERO_X = 112;
const HIGH_LANE_Y = 86;
const LOW_LANE_Y = 200;
const GATE_START_X = 670;

export function PixelRunnerGame({
  deck,
  distractorPool,
  config,
  settings,
  poolNote,
  onComplete,
  onExit,
}: PixelRunnerGameProps) {
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const waves = useMemo<GateWave[]>(() => {
    return deck.map((target) => {
      const dist = pickDistractors(target, distractorPool, 1)[0] || target;
      return {
        target,
        distractor: dist,
        correctLane: Math.random() < 0.5 ? 'high' : 'low',
        isMedic: cardIsHealthcare(target),
      };
    });
  }, [deck, distractorPool]);

  const [wave, setWave] = useState(0);
  const [hp, setHp] = useState(MAX_HP);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lane, setLane] = useState<'high' | 'low'>('low');
  const [sfxOn, setSfxOn] = useState(true);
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
  const laneRef = useRef<'high' | 'low'>('low');
  const sfxRef = useRef(true);
  const phaseRef = useRef<'running' | 'resolving' | 'done'>('running');
  const timerRef = useRef<number | null>(null);

  const simRef = useRef({
    elapsed: 0,
    scroll: 0,
    heroY: LOW_LANE_Y,
    gateX: GATE_START_X,
    gateSpeed: 98, // px/sec -> ~5.6s to reach HERO_X
    dashing: false,
    shakeTimer: 0,
    flashColor: '',
    flashAlpha: 0,
    particles: [] as PixelParticle[],
    popups: [] as FloatingText[],
  });

  useEffect(() => {
    sfxRef.current = sfxOn;
  }, [sfxOn]);

  useEffect(() => {
    waveRef.current = wave;
    const sim = simRef.current;
    sim.gateX = GATE_START_X;
    sim.gateSpeed = Math.min(140, 96 + wave * 3.5);
    sim.dashing = false;
    phaseRef.current = 'running';
  }, [wave]);

  const current = waves[wave];
  const currentRef = useRef(current);
  currentRef.current = current;

  const chooseLane = useCallback((nextLane: 'high' | 'low') => {
    if (laneRef.current !== nextLane) {
      playRetroSfx('jump', sfxRef.current);
      const sim = simRef.current;
      spawnBurst(
        sim.particles,
        HERO_X + 26,
        nextLane === 'high' ? HIGH_LANE_Y + 60 : LOW_LANE_Y + 64,
        ['#E2E8F0', '#38BDF8'],
        6,
        65
      );
    }
    laneRef.current = nextLane;
    setLane(nextLane);
  }, []);

  const triggerDash = useCallback(() => {
    if (phaseRef.current !== 'running') return;
    simRef.current.dashing = true;
    playRetroSfx('shoot', sfxRef.current);
  }, []);

  const finishRun = useCallback(() => {
    if (phaseRef.current === 'done') return;
    phaseRef.current = 'done';
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    playRetroSfx(hpRef.current > 0 ? 'victory' : 'gameover', sfxRef.current);
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    onComplete({
      gameType: 'pixel-runner',
      score: scoreRef.current,
      correctCount: correctRef.current,
      totalCount: waves.length,
      bestCombo: bestComboRef.current,
      durationSec,
      mistakes: Array.from(mistakesRef.current.values()),
    });
  }, [onComplete, waves.length]);

  const resolveGate = useCallback(() => {
    const w = currentRef.current;
    if (!w || phaseRef.current !== 'running') return;
    phaseRef.current = 'resolving';
    const sim = simRef.current;
    sim.dashing = false;

    const isCorrect = laneRef.current === w.correctLane;
    const hitY = laneRef.current === 'high' ? HIGH_LANE_Y + 26 : LOW_LANE_Y + 32;

    if (isCorrect) {
      const nextCombo = comboRef.current + 1;
      comboRef.current = nextCombo;
      bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
      correctRef.current += 1;

      const isCrit = nextCombo >= 3;
      const earned = 100 + Math.min(nextCombo, 5) * 20 + (isCrit ? 25 : 0);
      scoreRef.current += earned;

      setCombo(nextCombo);
      setScore(scoreRef.current);
      playRetroSfx(isCrit ? 'crit' : 'hit', sfxRef.current);
      spawnBurst(sim.particles, HERO_X + 42, hitY, ['#FACC15', '#6EE7B7', '#FFFFFF'], 22, 160);
      spawnPopup(sim.popups, HERO_X + 42, hitY - 22, `+${earned}`, '#FACC15', 0.85);
      setFeedback({ ok: true, text: `Tuyệt vời! "${w.target.word}" = ${w.target.viMeaning}` });
    } else {
      comboRef.current = 0;
      setCombo(0);
      hpRef.current = Math.max(0, hpRef.current - 1);
      setHp(hpRef.current);
      mistakesRef.current.set(w.target.id, w.target);

      sim.shakeTimer = 0.3;
      sim.flashColor = '#EF4444';
      sim.flashAlpha = 0.3;
      playRetroSfx('damage', sfxRef.current);
      spawnBurst(sim.particles, HERO_X + 42, hitY, ['#EF4444', '#F97316'], 18, 150);
      spawnPopup(sim.popups, HERO_X + 42, hitY - 22, '-1 HP', '#FCA5A5', 0.9);
      setFeedback({ ok: false, text: `Va chướng ngại vật! Đáp án: ${w.target.viMeaning}` });
    }

    if (config.autoAudio) {
      void playWordAudio(w.target, settings.accent, settings.speechRate);
    }

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (hpRef.current <= 0 || waveRef.current + 1 >= waves.length) {
        finishRun();
        return;
      }
      setWave((prev) => prev + 1);
      setFeedback(null);
    }, isCorrect ? 650 : 1050);
  }, [config.autoAudio, finishRun, settings.accent, settings.speechRate, waves.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') {
        e.preventDefault();
        chooseLane('high');
      } else if (key === 'arrowdown' || key === 's') {
        e.preventDefault();
        chooseLane('low');
      } else if (key === ' ' || key === 'enter') {
        e.preventDefault();
        triggerDash();
      } else if (key === 'r' && currentRef.current) {
        e.preventDefault();
        void playWordAudio(currentRef.current.target, settings.accent, settings.speechRate);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chooseLane, settings.accent, settings.speechRate, triggerDash]);

  // 60fps Parallax Runner Loop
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
        const speedFactor = sim.dashing ? 5.2 : 1;
        sim.scroll += (sim.gateSpeed * 1.4) * dt * speedFactor;

        if (phaseRef.current === 'running') {
          sim.gateX -= sim.gateSpeed * dt * speedFactor;
          if (sim.gateX <= HERO_X + 36) {
            resolveGate();
          }
        }

        // Smooth hero Y lerp
        const targetY = laneRef.current === 'high' ? HIGH_LANE_Y : LOW_LANE_Y;
        sim.heroY += (targetY - sim.heroY) * Math.min(1, dt * 18);

        let sx = 0;
        let sy = 0;
        if (sim.shakeTimer > 0) {
          sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
          const mag = sim.shakeTimer * 22;
          sx = Math.round((Math.random() - 0.5) * mag);
          sy = Math.round((Math.random() - 0.5) * mag);
        }
        if (sim.flashAlpha > 0) sim.flashAlpha = Math.max(0, sim.flashAlpha - dt * 1.2);

        ctx.save();
        ctx.translate(sx, sy);

        // Retro Daylight Sky
        ctx.fillStyle = w.isMedic ? '#0EA5A4' : '#38BDF8';
        ctx.fillRect(0, 0, CANVAS_W, 130);
        ctx.fillStyle = w.isMedic ? '#99F6E4' : '#BAE6FD';
        ctx.fillRect(0, 130, CANVAS_W, 145);

        // Parallax Clouds
        ctx.fillStyle = '#FFFFFF';
        for (let i = 0; i < 4; i += 1) {
          const cx = ((i * 210 - sim.scroll * 0.22) % (CANVAS_W + 120) + (CANVAS_W + 120)) % (CANVAS_W + 120) - 80;
          const cy = 28 + (i % 2) * 32;
          ctx.fillRect(Math.round(cx), cy, 64, 18);
          ctx.fillRect(Math.round(cx + 12), cy - 10, 40, 14);
        }

        // Distant Hills
        ctx.fillStyle = w.isMedic ? '#0F766E' : '#0284C7';
        for (let hx = 0; hx < 8; hx += 1) {
          const px = ((hx * 120 - sim.scroll * 0.45) % (CANVAS_W + 120) + (CANVAS_W + 120)) % (CANVAS_W + 120) - 60;
          ctx.fillRect(Math.round(px), 192, 92, 70);
          ctx.fillRect(Math.round(px + 18), 174, 56, 20);
        }

        // Upper Sky Platform Track
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fillRect(0, HIGH_LANE_Y + 68, CANVAS_W, 6);
        for (let bx = 0; bx < 16; bx += 1) {
          const px = ((bx * 48 - sim.scroll) % (CANVAS_W + 48) + (CANVAS_W + 48)) % (CANVAS_W + 48) - 24;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.fillRect(Math.round(px), HIGH_LANE_Y + 68, 22, 6);
        }

        // Lower Ground Track
        ctx.fillStyle = w.isMedic ? '#14B8A6' : '#22C55E';
        ctx.fillRect(0, 266, CANVAS_W, 14);
        ctx.fillStyle = w.isMedic ? '#1E293B' : '#78350F';
        ctx.fillRect(0, 280, CANVAS_W, 40);
        for (let tx = 0; tx < 16; tx += 1) {
          const px = ((tx * 48 - sim.scroll) % (CANVAS_W + 48) + (CANVAS_W + 48)) % (CANVAS_W + 48) - 24;
          ctx.fillStyle = w.isMedic ? '#334155' : '#92400E';
          ctx.fillRect(Math.round(px), 290, 28, 12);
        }

        // Incoming High & Low Gates
        if (phaseRef.current !== 'done' && sim.gateX > -80) {
          const gx = Math.round(sim.gateX);
          const highCorrect = w.correctLane === 'high';
          const highSprite = highCorrect || phaseRef.current === 'running' ? COIN_STAR_SPRITE : CRATE_SPIKE_SPRITE;
          const lowSprite = !highCorrect || phaseRef.current === 'running' ? COIN_STAR_SPRITE : CRATE_SPIKE_SPRITE;
          const highPal = highCorrect || phaseRef.current === 'running' ? STAR_PALETTE : SPIKE_PALETTE;
          const lowPal = !highCorrect || phaseRef.current === 'running' ? STAR_PALETTE : SPIKE_PALETTE;

          // Gate signpost boxes so user clearly sees ▲ TRÊN vs ▼ DƯỚI
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(gx - 6, HIGH_LANE_Y - 12, 64, 20);
          ctx.fillRect(gx - 6, LOW_LANE_Y - 12, 64, 20);
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#38BDF8';
          ctx.fillText('▲ TRÊN', gx + 26, HIGH_LANE_Y + 2);
          ctx.fillStyle = '#FACC15';
          ctx.fillText('▼ DƯỚI', gx + 26, LOW_LANE_Y + 2);

          // Draw mystery/revealed pickups at both lanes (both look golden while approaching so you must read the meaning!)
          const pulse = Math.floor(sim.elapsed * 6) % 2 === 0 ? -3 : 0;
          drawSprite(ctx, highSprite, highPal, gx + 4, HIGH_LANE_Y + 14 + pulse, 5);
          drawSprite(ctx, lowSprite, lowPal, gx + 4, LOW_LANE_Y + 14 + pulse, 5);
        }

        // Shadow & Running Hero
        drawPixelShadow(ctx, HERO_X + 30, laneRef.current === 'high' ? HIGH_LANE_Y + 70 : 270, 26, 5);
        if (laneRef.current === 'high') {
          // Small pixel jet trail
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(HERO_X - 10, Math.round(sim.heroY + 34), 14, 6);
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(HERO_X - 18, Math.round(sim.heroY + 36), 8, 4);
        }
        const frameIdx = Math.floor(sim.elapsed * (sim.dashing ? 12 : 7)) % 2;
        drawSprite(
          ctx,
          w.isMedic ? HERO_MEDIC_FRAMES[frameIdx] : HERO_KNIGHT_FRAMES[frameIdx],
          w.isMedic ? MEDIC_PALETTE : KNIGHT_PALETTE,
          HERO_X,
          sim.heroY,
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
  }, [resolveGate]);

  if (!current) return null;

  const meta = resolveTopicDisplay(current.target.topic, customMap);
  const highMeaning = current.correctLane === 'high' ? current.target.viMeaning : current.distractor.viMeaning;
  const lowMeaning = current.correctLane === 'low' ? current.target.viMeaning : current.distractor.viMeaning;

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
            id="runner-score"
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

      {/* Runner Canvas */}
      <div className="w-full shrink-0 overflow-hidden rounded-2xl border-2 border-slate-800 bg-sky-400 shadow-md">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onClick={() => chooseLane(lane === 'high' ? 'low' : 'high')}
          className="pixel-canvas block max-h-[36dvh] w-full aspect-[2/1] cursor-pointer object-contain"
        />
      </div>

      {poolNote && wave === 0 && (
        <p className="mt-1.5 shrink-0 truncate rounded-lg bg-amber-50/95 px-2.5 py-1 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* Word Prompt & Dual Lane Controls */}
      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
        <section className="shrink-0 rounded-2xl border-2 border-slate-200 bg-white/95 px-4 py-2.5 text-center shadow-xs dark:border-slate-700 dark:bg-[#131C2E]/95">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.accentBg} ${meta.accentText}`}>
              {meta.shortLabel}
            </span>
            {current.target.pos && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {current.target.pos}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-center gap-2">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {current.target.word}
            </h2>
            <button
              type="button"
              onClick={() => void playWordAudio(current.target, settings.accent, settings.speechRate)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0F4C81] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
              aria-label="Nghe phát âm"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* High / Low Lane Selector Buttons */}
        <div className="grid grid-cols-1 gap-2">
          <button
            id="runner-lane-high"
            type="button"
            onClick={() => chooseLane('high')}
            className={`flex min-h-[54px] w-full items-center gap-3 rounded-xl border-2 px-3.5 py-2 text-left transition ${
              lane === 'high'
                ? 'border-sky-500 bg-sky-50 text-[#0F4C81] ring-2 ring-sky-300/60 dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-100'
                : 'border-slate-200 bg-white/95 text-slate-700 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200'
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
              <ArrowUp className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <span className="block font-mono text-[10px] font-bold opacity-75">ĐƯỜNG TRÊN (W / ↑)</span>
              <span className="line-clamp-2 text-xs font-extrabold sm:text-sm">{highMeaning}</span>
            </div>
          </button>

          <button
            id="runner-lane-low"
            type="button"
            onClick={() => chooseLane('low')}
            className={`flex min-h-[54px] w-full items-center gap-3 rounded-xl border-2 px-3.5 py-2 text-left transition ${
              lane === 'low'
                ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-300/60 dark:border-amber-400 dark:bg-amber-950/70 dark:text-amber-100'
                : 'border-slate-200 bg-white/95 text-slate-700 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200'
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-900">
              <ArrowDown className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <span className="block font-mono text-[10px] font-bold opacity-75">ĐƯỜNG DƯỚI (S / ↓)</span>
              <span className="line-clamp-2 text-xs font-extrabold sm:text-sm">{lowMeaning}</span>
            </div>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 text-xs font-bold">
            {feedback ? (
              <span className={`block truncate ${feedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {feedback.text}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Chọn đường có nghĩa đúng trước khi tới cổng!
              </span>
            )}
          </div>
          <button
            type="button"
            id="runner-dash"
            onClick={triggerDash}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#0F4C81] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <FastForward className="h-3.5 w-3.5" />
            Tăng tốc
          </button>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { cardIsHealthcare, resolveTopicDisplay } from '../../utils/topicTags';
import { pickDistractors, shuffleArray } from '../../services/gameEngine';
import { playWordAudio } from '../../services/audioService';
import {
  BAT_PALETTE,
  BOSS_DRAGON_FRAMES,
  DRAGON_PALETTE,
  drawPixelShadow,
  drawSprite,
  GOLEM_PALETTE,
  HERO_KNIGHT_FRAMES,
  HERO_MEDIC_FRAMES,
  KNIGHT_PALETTE,
  MEDIC_PALETTE,
  MONSTER_BAT_FRAMES,
  MONSTER_GOLEM_FRAMES,
  MONSTER_SLIME_FRAMES,
  MONSTER_VIRUS_FRAMES,
  playRetroSfx,
  SLIME_PALETTE,
  spawnBurst,
  spawnPopup,
  updateAndDrawParticles,
  updateAndDrawPopups,
  VIRUS_PALETTE,
  type FloatingText,
  type PixelPalette,
  type PixelParticle,
} from '../../services/pixelEngine';

interface PixelRpgGameProps {
  deck: VocabCard[];
  distractorPool: VocabCard[];
  config: GameConfig;
  settings: AppSettings;
  poolNote?: string;
  onComplete: (result: GameResultSummary) => void;
  onExit: () => void;
}

interface Encounter {
  target: VocabCard;
  options: VocabCard[];
  isBoss: boolean;
  isMedic: boolean;
  monsterName: string;
  frames: readonly (readonly string[])[];
  palette: PixelPalette;
}

const MAX_HP = 3;
const TURN_SECONDS = 14;
const CANVAS_W = 640;
const CANVAS_H = 320;

const STARS = Array.from({ length: 28 }, (_, i) => ({
  x: (i * 97 + 23) % CANVAS_W,
  y: (i * 53 + 17) % 145,
  size: i % 3 === 0 ? 4 : 2,
  phase: i * 0.7,
}));

function makeEncounter(target: VocabCard, idx: number, distractorPool: VocabCard[]): Encounter {
  const distractors = pickDistractors(target, distractorPool, 3);
  const options = shuffleArray([target, ...distractors]);
  const isMedic = cardIsHealthcare(target);
  const isBoss = (idx + 1) % 5 === 0;

  if (isBoss) {
    return {
      target,
      options,
      isBoss: true,
      isMedic,
      monsterName: isMedic ? 'BOSS SUPER-VIRUS' : 'BOSS DRAGON',
      frames: BOSS_DRAGON_FRAMES,
      palette: isMedic
        ? { ...DRAGON_PALETTE, M: '#0D9488', L: '#14B8A6', D: '#134E4A', F: '#F43F5E' }
        : DRAGON_PALETTE,
    };
  }
  if (isMedic) {
    return idx % 2 === 0
      ? { target, options, isBoss: false, isMedic: true, monsterName: 'VIRUS-BOT', frames: MONSTER_VIRUS_FRAMES, palette: VIRUS_PALETTE }
      : { target, options, isBoss: false, isMedic: true, monsterName: 'TOXIN SLIME', frames: MONSTER_SLIME_FRAMES, palette: { ...SLIME_PALETTE, M: '#0891B2', L: '#67E8F9', D: '#164E63' } };
  }
  const rot = idx % 3;
  if (rot === 0) {
    return { target, options, isBoss: false, isMedic: false, monsterName: 'SLIME', frames: MONSTER_SLIME_FRAMES, palette: SLIME_PALETTE };
  }
  if (rot === 1) {
    return { target, options, isBoss: false, isMedic: false, monsterName: 'NIGHT BAT', frames: MONSTER_BAT_FRAMES, palette: BAT_PALETTE };
  }
  return { target, options, isBoss: false, isMedic: false, monsterName: 'STONE GOLEM', frames: MONSTER_GOLEM_FRAMES, palette: GOLEM_PALETTE };
}

export function PixelRpgGame({
  deck,
  distractorPool,
  config,
  settings,
  poolNote,
  onComplete,
  onExit,
}: PixelRpgGameProps) {
  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const encounters = useMemo(
    () => deck.map((card, i) => makeEncounter(card, i, distractorPool)),
    [deck, distractorPool]
  );

  const [wave, setWave] = useState(0);
  const [hp, setHp] = useState(MAX_HP);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [sfxOn, setSfxOn] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'hit' | 'crit' | 'miss' | 'timeout'; text: string } | null>(null);
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startedAtRef = useRef(Date.now());
  const mistakesRef = useRef<Map<string, VocabCard>>(new Map());
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const correctRef = useRef(0);
  const hpRef = useRef(MAX_HP);
  const waveRef = useRef(0);
  const phaseRef = useRef<'idle' | 'hero-attack' | 'enemy-attack' | 'done'>('idle');
  const sfxRef = useRef(true);
  const advanceTimerRef = useRef<number | null>(null);

  const animRef = useRef({
    elapsed: 0,
    heroX: 118,
    enemyX: 430,
    enemyHpRatio: 1,
    projectileActive: false,
    projectileX: 0,
    projectileColor: '#38BDF8',
    shakeTimer: 0,
    flashColor: '',
    flashAlpha: 0,
    attackTimer: 0,
    particles: [] as PixelParticle[],
    popups: [] as FloatingText[],
  });

  useEffect(() => {
    sfxRef.current = sfxOn;
  }, [sfxOn]);

  useEffect(() => {
    waveRef.current = wave;
    animRef.current.enemyHpRatio = 1;
    animRef.current.enemyX = 430;
    animRef.current.heroX = 118;
    phaseRef.current = 'idle';
  }, [wave]);

  const current = encounters[wave];
  const currentRef = useRef(current);
  currentRef.current = current;

  const finishRun = useCallback(() => {
    if (phaseRef.current === 'done') return;
    phaseRef.current = 'done';
    if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    const won = hpRef.current > 0;
    playRetroSfx(won ? 'victory' : 'gameover', sfxRef.current);
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    onComplete({
      gameType: 'pixel-rpg',
      score: scoreRef.current,
      correctCount: correctRef.current,
      totalCount: encounters.length,
      bestCombo: bestComboRef.current,
      durationSec,
      mistakes: Array.from(mistakesRef.current.values()),
    });
  }, [encounters.length, onComplete]);

  const scheduleNextWave = useCallback(
    (delayMs: number) => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = window.setTimeout(() => {
        if (hpRef.current <= 0 || waveRef.current + 1 >= encounters.length) {
          finishRun();
          return;
        }
        setWave((prev) => prev + 1);
        setSelectedId(null);
        setFeedback(null);
        setTimeLeft(TURN_SECONDS);
      }, delayMs);
    },
    [encounters.length, finishRun]
  );

  const handlePlayAudio = useCallback(() => {
    if (!current) return;
    void playWordAudio(current.target, settings.accent, settings.speechRate);
  }, [current, settings.accent, settings.speechRate]);

  const handleWrong = useCallback(
    (reason: 'miss' | 'timeout', pickedId: string | null) => {
      if (!current || phaseRef.current !== 'idle') return;
      phaseRef.current = 'enemy-attack';
      setSelectedId(pickedId ?? '__TIMEOUT__');

      comboRef.current = 0;
      setCombo(0);
      hpRef.current = Math.max(0, hpRef.current - 1);
      setHp(hpRef.current);
      mistakesRef.current.set(current.target.id, current.target);

      playRetroSfx('damage', sfxRef.current);
      const a = animRef.current;
      a.attackTimer = 0.45;
      a.shakeTimer = 0.32;
      a.flashColor = '#EF4444';
      a.flashAlpha = 0.35;
      spawnBurst(a.particles, 165, 196, ['#EF4444', '#FCA5A5', '#FACC15'], 18, 150);
      spawnPopup(a.popups, 165, 150, '-1 HP', '#FCA5A5', 1.0);

      setFeedback({
        kind: reason,
        text: `${current.target.word}: ${current.target.viMeaning}`,
      });

      if (config.autoAudio) {
        void playWordAudio(current.target, settings.accent, settings.speechRate);
      }
      scheduleNextWave(hpRef.current <= 0 ? 950 : 1200);
    },
    [config.autoAudio, current, scheduleNextWave, settings.accent, settings.speechRate]
  );

  const handleAnswer = useCallback(
    (optionId: string) => {
      if (!current || phaseRef.current !== 'idle') return;
      if (optionId !== current.target.id) {
        handleWrong('miss', optionId);
        return;
      }

      phaseRef.current = 'hero-attack';
      setSelectedId(optionId);

      const nextCombo = comboRef.current + 1;
      comboRef.current = nextCombo;
      bestComboRef.current = Math.max(bestComboRef.current, nextCombo);
      correctRef.current += 1;

      const isCrit = nextCombo >= 3;
      const basePts = current.isBoss ? 180 : 120;
      const speedBonus = Math.round(timeLeft * 5);
      const comboBonus = Math.min(nextCombo, 5) * 20;
      const critBonus = isCrit ? 40 : 0;
      const earned = basePts + speedBonus + comboBonus + critBonus;
      scoreRef.current += earned;

      setCombo(nextCombo);
      setScore(scoreRef.current);

      playRetroSfx(isCrit ? 'crit' : 'hit', sfxRef.current);
      const a = animRef.current;
      a.attackTimer = 0.48;
      a.projectileActive = true;
      a.projectileX = 195;
      a.projectileColor = isCrit ? '#FACC15' : current.isMedic ? '#2DD4BF' : '#38BDF8';
      a.enemyHpRatio = 0;
      a.shakeTimer = isCrit ? 0.28 : 0.16;
      a.flashColor = isCrit ? '#FACC15' : '#38BDF8';
      a.flashAlpha = 0.22;
      spawnBurst(
        a.particles,
        465,
        190,
        isCrit ? ['#FACC15', '#FFFFFF', '#F97316'] : ['#38BDF8', '#2DD4BF', '#FFFFFF'],
        isCrit ? 26 : 18,
        175
      );
      spawnPopup(
        a.popups,
        465,
        140,
        isCrit ? `CRIT +${earned}!` : `+${earned}`,
        isCrit ? '#FACC15' : '#6EE7B7',
        0.95
      );

      setFeedback({
        kind: isCrit ? 'crit' : 'hit',
        text: isCrit ? `CHÍ MẠNG x${nextCombo}! +${earned} điểm` : `Chính xác! +${earned} điểm`,
      });

      if (config.autoAudio) {
        void playWordAudio(current.target, settings.accent, settings.speechRate);
      }
      scheduleNextWave(680);
    },
    [config.autoAudio, current, handleWrong, scheduleNextWave, settings.accent, settings.speechRate, timeLeft]
  );

  // Active Time Battle Countdown
  useEffect(() => {
    if (!current || selectedId !== null) return;
    const id = window.setInterval(() => {
      if (phaseRef.current !== 'idle') return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          handleWrong('timeout', null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [current, handleWrong, selectedId, wave]);

  // Keyboard shortcuts: 1-4 attack, R audio
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (['1', '2', '3', '4'].includes(key) && current && phaseRef.current === 'idle') {
        const opt = current.options[Number(key) - 1];
        if (opt) {
          e.preventDefault();
          handleAnswer(opt.id);
        }
      } else if (key === 'r') {
        e.preventDefault();
        handlePlayAudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, handleAnswer, handlePlayAudio]);

  // 60fps Pixel Arena Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const enc = currentRef.current;
      const a = animRef.current;
      a.elapsed += dt;

      if (ctx && enc) {
        ctx.imageSmoothingEnabled = false;

        // Shake offset
        let sx = 0;
        let sy = 0;
        if (a.shakeTimer > 0) {
          a.shakeTimer = Math.max(0, a.shakeTimer - dt);
          const mag = a.shakeTimer * 24;
          sx = Math.round((Math.random() - 0.5) * mag);
          sy = Math.round((Math.random() - 0.5) * mag);
        }
        if (a.flashAlpha > 0) a.flashAlpha = Math.max(0, a.flashAlpha - dt * 1.1);
        if (a.attackTimer > 0) a.attackTimer = Math.max(0, a.attackTimer - dt);

        ctx.save();
        ctx.translate(sx, sy);

        // Sky backdrop (clinic dusk vs fantasy night)
        if (enc.isMedic) {
          ctx.fillStyle = '#0B2E3B';
          ctx.fillRect(0, 0, CANVAS_W, 130);
          ctx.fillStyle = '#114252';
          ctx.fillRect(0, 130, CANVAS_W, 100);
        } else {
          ctx.fillStyle = enc.isBoss ? '#2A0F24' : '#0F1B35';
          ctx.fillRect(0, 0, CANVAS_W, 130);
          ctx.fillStyle = enc.isBoss ? '#42172E' : '#162A4E';
          ctx.fillRect(0, 130, CANVAS_W, 100);
        }

        // Twinkling pixel stars
        for (const star of STARS) {
          const twinkle = Math.sin(a.elapsed * 3 + star.phase);
          ctx.fillStyle = twinkle > 0.3 ? '#FEF08A' : 'rgba(226, 232, 240, 0.55)';
          ctx.fillRect(star.x, star.y, star.size, star.size);
        }

        // Pixel moon / hospital beacon
        if (enc.isMedic) {
          ctx.fillStyle = '#14B8A6';
          ctx.fillRect(46, 36, 36, 36);
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(60, 42, 8, 24);
          ctx.fillRect(52, 50, 24, 8);
        } else {
          ctx.fillStyle = enc.isBoss ? '#FB7185' : '#FEF3C7';
          ctx.fillRect(48, 30, 32, 32);
          ctx.fillStyle = enc.isBoss ? '#2A0F24' : '#0F1B35';
          ctx.fillRect(62, 26, 24, 24);
        }

        // Distant pixel mountains / clinic skyline
        ctx.fillStyle = enc.isMedic ? '#0F525E' : '#1E3A5F';
        for (let bx = 0; bx < CANVAS_W; bx += 64) {
          const bh = ((bx * 17) % 48) + 28;
          ctx.fillRect(bx, 230 - bh, 56, bh);
        }

        // Ground strip + pixel tiles
        ctx.fillStyle = enc.isMedic ? '#14B8A6' : '#22C55E';
        ctx.fillRect(0, 230, CANVAS_W, 14);
        ctx.fillStyle = enc.isMedic ? '#0F766E' : '#15803D';
        for (let gx = 0; gx < CANVAS_W; gx += 32) {
          ctx.fillRect(gx, 236, 16, 8);
        }
        ctx.fillStyle = enc.isMedic ? '#1E293B' : '#3B2F2F';
        ctx.fillRect(0, 244, CANVAS_W, 76);
        ctx.fillStyle = enc.isMedic ? '#334155' : '#57463F';
        for (let tx = 0; tx < CANVAS_W; tx += 48) {
          ctx.fillRect(tx + 4, 256, 40, 18);
          ctx.fillRect(((tx + 28) % CANVAS_W) - 10, 282, 40, 18);
        }

        // Character positions
        const frameIdx = Math.floor(a.elapsed * 3.5) % 2;
        const heroOffset = phaseRef.current === 'hero-attack' && a.attackTimer > 0.15 ? 48 : 0;
        const enemyOffset = phaseRef.current === 'enemy-attack' && a.attackTimer > 0.15 ? -56 : 0;
        const heroDrawX = a.heroX + heroOffset;
        const heroDrawY = 148 + (frameIdx === 1 ? -4 : 0);

        const monsterPs = enc.isBoss ? 8 : 7;
        const monsterW = (enc.frames[0][0].length || 12) * monsterPs;
        const monsterH = enc.frames[0].length * monsterPs;
        const enemyDrawX = a.enemyX + enemyOffset;
        const enemyDrawY = 232 - monsterH + (frameIdx === 1 ? -6 : 0);

        // Shadows
        drawPixelShadow(ctx, heroDrawX + 36, 234, 34, 6);
        drawPixelShadow(ctx, enemyDrawX + monsterW / 2, 234, monsterW * 0.42, 7);

        // Draw Hero
        drawSprite(
          ctx,
          enc.isMedic ? HERO_MEDIC_FRAMES[frameIdx] : HERO_KNIGHT_FRAMES[frameIdx],
          enc.isMedic ? MEDIC_PALETTE : KNIGHT_PALETTE,
          heroDrawX,
          heroDrawY,
          6
        );

        // Draw Enemy (fade slightly on defeat)
        ctx.save();
        if (a.enemyHpRatio === 0) {
          ctx.globalAlpha = Math.max(0.2, a.attackTimer * 2.1);
        }
        drawSprite(ctx, enc.frames[frameIdx], enc.palette, enemyDrawX, enemyDrawY, monsterPs);
        ctx.restore();

        // Enemy HP Plate above monster
        const barW = enc.isBoss ? 148 : 112;
        const barX = Math.round(enemyDrawX + monsterW / 2 - barW / 2);
        const barY = Math.max(22, enemyDrawY - 34);
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(barX - 4, barY - 18, barW + 8, 34);
        ctx.strokeStyle = enc.isBoss ? '#FACC15' : '#94A3B8';
        ctx.lineWidth = 2;
        ctx.strokeRect(barX - 4, barY - 18, barW + 8, 34);
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = enc.isBoss ? '#FDE047' : '#F8FAFC';
        ctx.fillText(enc.monsterName, barX + barW / 2, barY - 5);
        ctx.fillStyle = '#334155';
        ctx.fillRect(barX, barY, barW, 10);
        ctx.fillStyle = a.enemyHpRatio > 0 ? (enc.isBoss ? '#F59E0B' : '#EF4444') : '#10B981';
        ctx.fillRect(barX, barY, Math.round(barW * a.enemyHpRatio), 10);

        // Slash / energy projectile
        if (a.projectileActive) {
          a.projectileX += 920 * dt;
          ctx.fillStyle = a.projectileColor;
          ctx.fillRect(Math.round(a.projectileX), 178, 34, 10);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(Math.round(a.projectileX + 10), 174, 14, 18);
          if (a.projectileX > enemyDrawX + 10) {
            a.projectileActive = false;
          }
        }

        // Particles & Floating Popups
        updateAndDrawParticles(ctx, a.particles, dt);
        updateAndDrawPopups(ctx, a.popups, dt);

        // Screen flash
        if (a.flashAlpha > 0 && a.flashColor) {
          ctx.fillStyle = a.flashColor;
          ctx.globalAlpha = a.flashAlpha;
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  if (!current) return null;

  const meta = resolveTopicDisplay(current.target.topic, customMap);
  const timePct = (timeLeft / TURN_SECONDS) * 100;

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden px-3 py-2.5 sm:px-4 sm:py-4">
      {/* Compact Retro HUD */}
      <header className="flex shrink-0 items-center justify-between gap-2 pb-2">
        <button
          type="button"
          id="btn-game-exit"
          onClick={onExit}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 text-xs font-bold text-slate-700 backdrop-blur-xs dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200"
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
            {wave + 1}/{encounters.length}
          </span>
          <span
            id="rpg-score"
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
            title="Bật/tắt âm thanh 8-bit"
            aria-label="Bật/tắt SFX"
          >
            {sfxOn ? <Music className="h-3.5 w-3.5 text-emerald-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
          </button>
        </div>
      </header>

      {/* Pixel Arena Canvas */}
      <div className="relative w-full shrink-0 overflow-hidden rounded-2xl border-2 border-slate-800 bg-[#0F1B35] shadow-md">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="pixel-canvas block max-h-[34dvh] w-full aspect-[2/1] object-contain"
        />
        {/* ATB Timer Strip */}
        <div className="h-2 w-full bg-slate-900">
          <div
            className={`h-full transition-all duration-300 ${
              timeLeft <= 4 ? 'bg-rose-500' : current.isBoss ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
            style={{ width: `${selectedId ? 0 : timePct}%` }}
          />
        </div>
      </div>

      {poolNote && wave === 0 && (
        <p className="mt-1.5 shrink-0 truncate rounded-lg bg-amber-50/95 px-2.5 py-1 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {poolNote}
        </p>
      )}

      {/* Word Banner & Attack Commands */}
      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
        <section className="shrink-0 rounded-2xl border-2 border-slate-200 bg-white/95 px-4 py-2.5 text-center shadow-xs backdrop-blur-xs sm:py-3.5 dark:border-slate-700 dark:bg-[#131C2E]/95">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.accentBg} ${meta.accentText}`}>
              {meta.shortLabel}
            </span>
            {current.target.pos && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {current.target.pos}
              </span>
            )}
            {current.isBoss && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                BOSS WAVE
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-center gap-2">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {current.target.word}
            </h2>
            <button
              type="button"
              onClick={handlePlayAudio}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0F4C81] hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
              aria-label="Nghe phát âm"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
          {current.target.ipa && (
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {current.target.ipa}
            </p>
          )}
        </section>

        {/* 4 Attack Command Choices */}
        <section className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {current.options.map((opt, idx) => {
            const isTarget = opt.id === current.target.id;
            const isPicked = opt.id === selectedId;
            let cls =
              'border-slate-200 bg-white/95 text-slate-800 hover:border-[#0F4C81] hover:bg-sky-50/50 dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-100 dark:hover:border-sky-400';

            if (selectedId !== null) {
              if (isTarget) {
                cls =
                  'border-emerald-500 bg-emerald-50/95 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-100';
              } else if (isPicked && !isTarget) {
                cls =
                  'animate-shake border-rose-500 bg-rose-50/95 text-rose-900 dark:border-rose-500 dark:bg-rose-950/70 dark:text-rose-100';
              } else {
                cls = 'border-slate-200/50 bg-white/50 text-slate-400 dark:border-slate-800 dark:bg-[#131C2E]/50 dark:text-slate-500';
              }
            }

            return (
              <button
                key={opt.id}
                id={`rpg-option-${idx}`}
                type="button"
                disabled={selectedId !== null}
                onClick={() => handleAnswer(opt.id)}
                className={`flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold shadow-xs transition sm:min-h-[54px] sm:text-sm ${cls}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-[11px] font-bold text-white dark:bg-slate-700">
                  {idx + 1}
                </span>
                <span className="line-clamp-2 leading-snug">{opt.viMeaning}</span>
              </button>
            );
          })}
        </section>

        <div className="min-h-[26px] shrink-0 text-center text-xs font-bold">
          {feedback ? (
            <span
              className={
                feedback.kind === 'hit' || feedback.kind === 'crit'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }
            >
              {feedback.text}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Chọn đúng nghĩa để tung đòn! <span className="hidden sm:inline">(Phím <span className="kbd-cap">1–4</span> · <span className="kbd-cap">R</span> nghe)</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

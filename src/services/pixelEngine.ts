// Procedural Pixel-Art Sprite Renderer + Particle/Popup System + 8-bit Web Audio SFX

export type PixelPalette = Record<string, string>;

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  grid: readonly string[],
  palette: PixelPalette,
  x: number,
  y: number,
  pixelSize: number,
  flipX = false
): void {
  const ox = Math.round(x);
  const oy = Math.round(y);
  const ps = Math.max(1, Math.round(pixelSize));

  for (let r = 0; r < grid.length; r += 1) {
    const row = grid[r];
    const cols = row.length;
    for (let c = 0; c < cols; c += 1) {
      const ch = row[c];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      const drawCol = flipX ? cols - 1 - c : c;
      ctx.fillStyle = color;
      ctx.fillRect(ox + drawCol * ps, oy + r * ps, ps, ps);
    }
  }
}

export function drawPixelShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry = 5
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(Math.round(cx - rx), Math.round(cy - ry / 2), Math.round(rx * 2), Math.round(ry));
  ctx.fillRect(
    Math.round(cx - rx * 0.72),
    Math.round(cy - ry),
    Math.round(rx * 1.44),
    Math.round(ry * 2)
  );
  ctx.restore();
}

// ---------- Hero Sprites (12x14) ----------

export const KNIGHT_PALETTE: PixelPalette = {
  H: '#1E3A8A', // navy helm
  L: '#38BDF8', // visor/crest glow
  S: '#FDE68A', // skin
  E: '#0F172A', // eyes / outline
  A: '#0F4C81', // armor body
  G: '#F59E0B', // gold trim
  C: '#DC2626', // cape
  W: '#E2E8F0', // sword blade
  B: '#475569', // boots
};

export const MEDIC_PALETTE: PixelPalette = {
  H: '#0F172A', // hair
  L: '#14B8A6', // teal stethoscope/badge
  S: '#FDE68A', // skin
  E: '#0F172A', // eyes
  A: '#F8FAFC', // white lab coat
  G: '#0D9488', // teal cross/trim
  C: '#E11D48', // medical red cross
  W: '#CCFBF1', // light glow clipboard/scanner
  B: '#334155', // shoes
};

export const HERO_KNIGHT_FRAMES: readonly (readonly string[])[] = [
  [
    '....LLLL....',
    '...HHHHHH...',
    '..HHGGGGHH..',
    '..HESSSSEH..',
    '..HSSSSSSH..',
    '.CC.AAAA.W..',
    'CCCAGGGAAW..',
    'CCCAAAAAGW..',
    '.C.AAAAAA...',
    '...AA..AA...',
    '...AA..AA...',
    '...BB..BB...',
    '..BBB..BBB..',
  ],
  [
    '....LLLL....',
    '...HHHHHH...',
    '..HHGGGGHH..',
    '..HESSSSEH..',
    '..HSSSSSSH..',
    'CC..AAAA..W.',
    'CCCAGGGAA.W.',
    '.CCAAAAAGW..',
    '...AAAAAA...',
    '..AA....AA..',
    '..AA....AA..',
    '.BBB....BB..',
    '.BBB...BBB..',
  ],
];

export const HERO_MEDIC_FRAMES: readonly (readonly string[])[] = [
  [
    '...HHHHHH...',
    '..HHHHHHHH..',
    '..HESSSSEH..',
    '..HSSSSSSH..',
    '...SLLLLS...',
    '..AALAAALA..',
    '..AAACAAAC..',
    '..AAACCAAA..',
    '..AAALAAAW..',
    '..AAA..AAA..',
    '..AAA..AAA..',
    '...BB..BB...',
    '..BBB..BBB..',
  ],
  [
    '...HHHHHH...',
    '..HHHHHHHH..',
    '..HESSSSEH..',
    '..HSSSSSSH..',
    '...SLLLLS...',
    '.AAALAAALAA.',
    '..AAACAAAC..',
    '..AAACCAAAW.',
    '..AAALAAAA..',
    '..AA....AA..',
    '..AA....AA..',
    '.BBB....BB..',
    '.BBB...BBB..',
  ],
];

// ---------- Monster Sprites ----------

export const SLIME_PALETTE: PixelPalette = {
  D: '#047857',
  M: '#10B981',
  L: '#6EE7B7',
  E: '#064E3B',
  W: '#FFFFFF',
};

export const MONSTER_SLIME_FRAMES: readonly (readonly string[])[] = [
  [
    '....DDDD....',
    '..DDMMMMDD..',
    '.DMMLMMMMMD.',
    '.DMLMMMMMMD.',
    'DMMMMMMMMMMD',
    'DMMEWMMWEMMD',
    'DMMMMMMMMMMD',
    'DMMWWWWWWMMD',
    '.DMMMMMMMMD.',
    '..DDDDDDDD..',
  ],
  [
    '............',
    '...DDDDDD...',
    '.DDMMMMMMDD.',
    'DMMMLMMMMMMD',
    'DMMLMMMMMMMD',
    'DMMEWMMWEMMD',
    'DMMMMMMMMMMD',
    'DMMWWWWWWMMD',
    'DMMMMMMMMMMD',
    '.DDDDDDDDDD.',
  ],
];

export const BAT_PALETTE: PixelPalette = {
  D: '#312E81',
  M: '#6366F1',
  L: '#A5B4FC',
  E: '#FDE047',
  W: '#FFFFFF',
};

export const MONSTER_BAT_FRAMES: readonly (readonly string[])[] = [
  [
    'DD........DD',
    'DMD.DDDD.DMD',
    'DMMDMLLMDMMD',
    '.DMMMEEMMMD.',
    '..DMMMMMMD..',
    '...DMWWMD...',
    '....DDDD....',
  ],
  [
    '............',
    '....DDDD....',
    '..DDMLLMD...',
    '.DMMMEEMMMD.',
    'DMDMMMMMMDMD',
    'DMD.DWWMD.DD',
    'DD...DD...D.',
  ],
];

export const VIRUS_PALETTE: PixelPalette = {
  S: '#0D9488', // spike teal
  D: '#881337', // core outline
  M: '#F43F5E', // virus body
  L: '#FDA4AF', // highlight
  E: '#FEF08A', // glowing eyes
};

export const MONSTER_VIRUS_FRAMES: readonly (readonly string[])[] = [
  [
    '..S..SS..S..',
    '...DDDDDD...',
    'S.DMMLLMMD.S',
    '.DMMLMMMMMD.',
    'SDMEEMMEEMDS',
    '.DMMMMMMMMD.',
    'S.DMMSSMMD.S',
    '...DDDDDD...',
    '..S..SS..S..',
  ],
  [
    '.S...SS...S.',
    '...DDDDDD...',
    '..DMMLLMMD..',
    'SDMMLMMMMMDS',
    '.DMEEMMEEMD.',
    'SDMMMMMMMMDS',
    '..DMMSSMMD..',
    '...DDDDDD...',
    '.S...SS...S.',
  ],
];

export const GOLEM_PALETTE: PixelPalette = {
  D: '#334155',
  M: '#64748B',
  L: '#CBD5E1',
  C: '#F97316',
  E: '#FDE047',
};

export const MONSTER_GOLEM_FRAMES: readonly (readonly string[])[] = [
  [
    '..DDDDDDDD..',
    '.DLLMMMMLLD.',
    '.DMEEMMEEMD.',
    'DDMMMMMMMMDD',
    'DMLMCCCCMLMD',
    'DMLMCCCCMLMD',
    'DDMMMMMMMMDD',
    '.DDMM..MMDD.',
    '.DMM....MMD.',
    '.DDD....DDD.',
  ],
  [
    '..DDDDDDDD..',
    '.DLLMMMMLLD.',
    '.DMEEMMEEMD.',
    'DMMMMMMMMMMD',
    'DMLMCCCCMLMD',
    'DMLMCCCCMLMD',
    '.DDMMMMMMDD.',
    '..DMM..MMD..',
    '.DMM....MMD.',
    '.DDD....DDD.',
  ],
];

export const DRAGON_PALETTE: PixelPalette = {
  D: '#450A0A',
  M: '#B91C1C',
  L: '#EF4444',
  F: '#F59E0B',
  E: '#FEF08A',
  W: '#FFFFFF',
};

export const BOSS_DRAGON_FRAMES: readonly (readonly string[])[] = [
  [
    'F...DD...DD..F',
    'FF.DMMDDDMMD..',
    '.DDMMLLMMMMMD.',
    'DMMMMEEMMWWMD.',
    'DMMLLLLLMMMMMD',
    '.DMMFFFFFMMMM.',
    '..DMMFFFFMMMD.',
    '...DMMMMMMMD..',
    '..DMM...DMMD..',
    '..DDD...DDD...',
  ],
  [
    '...FDD...DD...',
    '..FDMMDDDMMDF.',
    '.DDMMLLMMMMMD.',
    'DMMMMEEMMWWMD.',
    'DMMLLLLLMMMMMD',
    '.DMMFFFFFMMMM.',
    '.DMMMFFFFMMMD.',
    '..DMMMMMMMDD..',
    '.DMM.....DMM..',
    '.DDD.....DDD..',
  ],
];

// ---------- Arcade Props ----------

export const SPACESHIP_PALETTE: PixelPalette = {
  W: '#F8FAFC',
  B: '#38BDF8',
  N: '#0F4C81',
  R: '#F43F5E',
  F: '#FACC15',
};

export const SPACESHIP_SPRITE: readonly string[] = [
  '.....WW.....',
  '....WBBW....',
  '....WBBW....',
  '...WWNNWW...',
  '..RWWNNWWR..',
  '.RRWWWWWWWR.',
  'RRNWWNNWWNRR',
  'R..FF..FF..R',
  '...FF..FF...',
];

export const METEOR_PALETTE: PixelPalette = {
  D: '#431407',
  M: '#9A3412',
  L: '#F97316',
  G: '#FACC15',
};

export const METEOR_SPRITE: readonly string[] = [
  '...GGLLGG...',
  '..DDDDDDDD..',
  '.DMMLLMMMMD.',
  'DMMLLMMMDMMD',
  'DMMMMMMMMMMD',
  'DMMMDMMLLMMD',
  '.DMMMMMMMMD.',
  '..DDDDDDDD..',
];

export const STAR_PALETTE: PixelPalette = {
  O: '#B45309',
  G: '#FACC15',
  W: '#FEF9C3',
};

export const COIN_STAR_SPRITE: readonly string[] = [
  '....OO....',
  '...OGGO...',
  '.OOOGGOOO.',
  'OGGWGGWGGO',
  '.OGGGGGGO.',
  '..OGGGGO..',
  '.OGG..GGO.',
  '.OO....OO.',
];

export const SPIKE_PALETTE: PixelPalette = {
  D: '#450A0A',
  R: '#EF4444',
  L: '#FCA5A5',
};

export const CRATE_SPIKE_SPRITE: readonly string[] = [
  '.D..DD..D.',
  'DRD.RLD.RD',
  'DRDDRRDDRD',
  'DRRRRRRRRD',
  'DLRDDDDLRD',
  'DRDDRRDDRD',
  'DRRRRRRRRD',
  'DDDDDDDDDD',
];

export const HEART_FULL_SPRITE: readonly string[] = [
  '.RR.RR.',
  'RWRRRWR',
  'RRRRRRR',
  '.RRRRR.',
  '..RRR..',
  '...R...',
];

// ---------- Particles & Popups ----------

export interface PixelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export function spawnBurst(
  particles: PixelParticle[],
  x: number,
  y: number,
  colors: string[],
  count = 16,
  speed = 130
): void {
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const mag = speed * (0.45 + Math.random() * 0.75);
    const maxLife = 0.32 + Math.random() * 0.28;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag - 25,
      color: colors[i % colors.length],
      size: Math.random() > 0.45 ? 6 : 4,
      life: maxLife,
      maxLife,
    });
  }
}

export function updateAndDrawParticles(
  ctx: CanvasRenderingContext2D,
  particles: PixelParticle[],
  dt: number
): void {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 190 * dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x - p.size / 2), Math.round(p.y - p.size / 2), p.size, p.size);
    ctx.restore();
  }
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export function spawnPopup(
  popups: FloatingText[],
  x: number,
  y: number,
  text: string,
  color: string,
  duration = 0.85
): void {
  popups.push({ x, y, text, color, life: duration, maxLife: duration });
}

export function updateAndDrawPopups(
  ctx: CanvasRenderingContext2D,
  popups: FloatingText[],
  dt: number
): void {
  ctx.save();
  ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  for (let i = popups.length - 1; i >= 0; i -= 1) {
    const pop = popups[i];
    pop.life -= dt;
    if (pop.life <= 0) {
      popups.splice(i, 1);
      continue;
    }
    pop.y -= 38 * dt;
    ctx.globalAlpha = Math.max(0, Math.min(1, (pop.life / pop.maxLife) * 1.4));
    ctx.fillStyle = '#0F172A';
    ctx.fillText(pop.text, Math.round(pop.x + 2), Math.round(pop.y + 2));
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, Math.round(pop.x), Math.round(pop.y));
  }
  ctx.restore();
}

// ---------- Procedural 8-bit Web Audio SFX ----------

export type RetroSfxType = 'hit' | 'crit' | 'damage' | 'jump' | 'shoot' | 'victory' | 'gameover';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // ignore autoplay block
    });
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'square',
  volume = 0.08
): void {
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, t0);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
  }
  gain.gain.setValueAtTime(0.001, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export function playRetroSfx(type: RetroSfxType, enabled = true): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (type) {
      case 'hit':
        playTone(ctx, 440, 660, 0, 0.08, 'square', 0.06);
        playTone(ctx, 660, 880, 0.07, 0.1, 'triangle', 0.07);
        break;
      case 'crit':
        playTone(ctx, 523, 784, 0, 0.07, 'square', 0.07);
        playTone(ctx, 784, 1047, 0.06, 0.08, 'square', 0.07);
        playTone(ctx, 1047, 1319, 0.12, 0.15, 'triangle', 0.08);
        break;
      case 'damage':
        playTone(ctx, 220, 85, 0, 0.16, 'sawtooth', 0.07);
        playTone(ctx, 140, 65, 0.12, 0.14, 'square', 0.06);
        break;
      case 'jump':
        playTone(ctx, 280, 560, 0, 0.09, 'square', 0.05);
        break;
      case 'shoot':
        playTone(ctx, 900, 260, 0, 0.08, 'square', 0.05);
        break;
      case 'victory':
        playTone(ctx, 523, 523, 0, 0.1, 'square', 0.06);
        playTone(ctx, 659, 659, 0.11, 0.1, 'square', 0.06);
        playTone(ctx, 784, 784, 0.22, 0.1, 'square', 0.06);
        playTone(ctx, 1047, 1047, 0.34, 0.25, 'triangle', 0.08);
        break;
      case 'gameover':
        playTone(ctx, 392, 330, 0, 0.14, 'sawtooth', 0.06);
        playTone(ctx, 330, 262, 0.15, 0.16, 'sawtooth', 0.06);
        playTone(ctx, 262, 146, 0.32, 0.3, 'sawtooth', 0.06);
        break;
    }
  } catch {
    // silently ignore Web Audio errors on restricted devices
  }
}

import { db } from '../db/database';
import type { AppSettings, ImageSource, ToeicTopic, VocabCard } from '../types/vocab';

const MAX_CACHE_BLOB_BYTES = 450 * 1024;
const SKIP_FILENAME_REGEX = /\.(svg|tif|tiff|pdf|ogv|webm|gif)$/i;
const BAD_TITLE_REGEX = /(flag|coat_of_arms|map_of|logo|icon|symbol|emblem|diagram|signature|chart|graph)/i;

interface ImageCandidate {
  url: string;
  source: ImageSource;
}

const candidatesMemo = new Map<string, ImageCandidate[]>();

const TOPIC_PALETTES: Record<ToeicTopic, Array<{ bg1: string; bg2: string; accent: string; accent2: string; ink: string }>> = {
  'Medical: Doctor': [
    { bg1: '#F0FDFA', bg2: '#CCFBF1', accent: '#0D9488', accent2: '#0F4C81', ink: '#115E59' },
    { bg1: '#ECFDF5', bg2: '#D1FAE5', accent: '#059669', accent2: '#0D9488', ink: '#064E3B' },
    { bg1: '#F0F9FF', bg2: '#E0F2FE', accent: '#0284C7', accent2: '#0D9488', ink: '#0C4A6E' },
  ],
  'Medical: Lab Tech': [
    { bg1: '#ECFEFF', bg2: '#CFFAFE', accent: '#0891B2', accent2: '#0F4C81', ink: '#164E63' },
    { bg1: '#F0F9FF', bg2: '#DBEAFE', accent: '#0369A1', accent2: '#06B6D4', ink: '#0C4A6E' },
    { bg1: '#F0FDFA', bg2: '#CCFBF1', accent: '#0D9488', accent2: '#0284C7', ink: '#115E59' },
  ],
  'Medical: Reception': [
    { bg1: '#FFF1F2', bg2: '#FFE4E6', accent: '#E11D48', accent2: '#0F4C81', ink: '#881337' },
    { bg1: '#FFF7ED', bg2: '#FFEDD5', accent: '#EA580C', accent2: '#E11D48', ink: '#7C2D12' },
    { bg1: '#EFF6FF', bg2: '#FFE4E6', accent: '#0F4C81', accent2: '#E11D48', ink: '#1E3A5F' },
  ],
  Office: [
    { bg1: '#EFF6FF', bg2: '#DBEAFE', accent: '#0F4C81', accent2: '#38BDF8', ink: '#1E3A5F' },
    { bg1: '#F8FAFC', bg2: '#E2E8F0', accent: '#1D4ED8', accent2: '#F59E0B', ink: '#0F172A' },
    { bg1: '#ECFEFF', bg2: '#CFFAFE', accent: '#0369A1', accent2: '#0F4C81', ink: '#164E63' },
  ],
  'Finance & Banking': [
    { bg1: '#ECFDF5', bg2: '#D1FAE5', accent: '#047857', accent2: '#D97706', ink: '#064E3B' },
    { bg1: '#F0FDF4', bg2: '#DCFCE7', accent: '#0F4C81', accent2: '#10B981', ink: '#14532D' },
    { bg1: '#FFFBEB', bg2: '#FEF3C7', accent: '#B45309', accent2: '#059669', ink: '#78350F' },
  ],
  'HR & Recruitment': [
    { bg1: '#FFFBEB', bg2: '#FEF3C7', accent: '#D97706', accent2: '#0F4C81', ink: '#78350F' },
    { bg1: '#EFF6FF', bg2: '#E0E7FF', accent: '#1E40AF', accent2: '#F59E0B', ink: '#1E3A8A' },
    { bg1: '#F8FAFC', bg2: '#FFE4E6', accent: '#BE123C', accent2: '#D97706', ink: '#881337' },
  ],
  'Marketing & Sales': [
    { bg1: '#FFF1F2', bg2: '#FFE4E6', accent: '#E11D48', accent2: '#0F4C81', ink: '#881337' },
    { bg1: '#FFF7ED', bg2: '#FFEDD5', accent: '#EA580C', accent2: '#F59E0B', ink: '#7C2D12' },
    { bg1: '#EFF6FF', bg2: '#DBEAFE', accent: '#0F4C81', accent2: '#E11D48', ink: '#1E3A8A' },
  ],
  'Travel & Logistics': [
    { bg1: '#ECFEFF', bg2: '#CFFAFE', accent: '#0891B2', accent2: '#0F4C81', ink: '#164E63' },
    { bg1: '#F0F9FF', bg2: '#E0F2FE', accent: '#0284C7', accent2: '#F59E0B', ink: '#0C4A6E' },
    { bg1: '#F8FAFC', bg2: '#E2E8F0', accent: '#0F4C81', accent2: '#06B6D4', ink: '#0F172A' },
  ],
  Manufacturing: [
    { bg1: '#FFF7ED', bg2: '#FFEDD5', accent: '#C2410C', accent2: '#0F4C81', ink: '#7C2D12' },
    { bg1: '#F1F5F9', bg2: '#E2E8F0', accent: '#334155', accent2: '#EA580C', ink: '#0F172A' },
    { bg1: '#FEFCE8', bg2: '#FEF9C3', accent: '#A16207', accent2: '#475569', ink: '#713F12' },
  ],
  'Daily Business': [
    { bg1: '#EFF6FF', bg2: '#DBEAFE', accent: '#1D4ED8', accent2: '#0EA5E9', ink: '#1E3A8A' },
    { bg1: '#F8FAFC', bg2: '#E2E8F0', accent: '#0F4C81', accent2: '#D97706', ink: '#0F172A' },
    { bg1: '#ECFDF5', bg2: '#D1FAE5', accent: '#0F766E', accent2: '#0F4C81', ink: '#134E4A' },
  ],
  'Technology & Media': [
    { bg1: '#F0FDFA', bg2: '#CCFBF1', accent: '#0D9488', accent2: '#0F4C81', ink: '#115E59' },
    { bg1: '#ECFEFF', bg2: '#CFFAFE', accent: '#0891B2', accent2: '#0F172A', ink: '#155E75' },
    { bg1: '#F1F5F9', bg2: '#E0F2FE', accent: '#0369A1', accent2: '#14B8A6', ink: '#0F172A' },
  ],
  'Dining, Health & Housing': [
    { bg1: '#F7FEE7', bg2: '#ECFCCB', accent: '#65A30D', accent2: '#059669', ink: '#365314' },
    { bg1: '#FFFBEB', bg2: '#FEF3C7', accent: '#D97706', accent2: '#65A30D', ink: '#78350F' },
    { bg1: '#ECFDF5', bg2: '#DCFCE7', accent: '#059669', accent2: '#0F4C81', ink: '#065F46' },
  ],
  General: [
    { bg1: '#F1F5F9', bg2: '#E2E8F0', accent: '#0F4C81', accent2: '#64748B', ink: '#1E293B' },
    { bg1: '#EFF6FF', bg2: '#E2E8F0', accent: '#1E40AF', accent2: '#0891B2', ink: '#0F172A' },
    { bg1: '#FFFBEB', bg2: '#F1F5F9', accent: '#B45309', accent2: '#334155', ink: '#1E293B' },
  ],
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getTopicSceneSvg(topic: string, accent: string, accent2: string): string {
  switch (topic) {
    case 'Medical: Doctor':
      return `
        <rect x="200" y="54" width="240" height="168" rx="20" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-opacity="0.16" stroke-width="2"/>
        <circle cx="268" cy="112" r="28" fill="${accent}" fill-opacity="0.14"/>
        <path d="M268 96v32M252 112h32" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>
        <path d="M316 94h94M316 118h78M316 142h86" stroke="#CBD5E1" stroke-width="8" stroke-linecap="round"/>
        <path d="M228 176 L266 176 L282 152 L298 194 L314 168 L330 176 L412 176" stroke="${accent2}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <circle cx="430" cy="70" r="20" fill="${accent}"/>
        <path d="M422 70l6 6 11-11" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      `;
    case 'Medical: Lab Tech':
      return `
        <rect x="195" y="56" width="250" height="166" rx="20" fill="#FFFFFF" fill-opacity="0.94" stroke="${accent}" stroke-opacity="0.16" stroke-width="2"/>
        <rect x="234" y="88" width="28" height="92" rx="14" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="3"/>
        <rect x="238" y="132" width="20" height="44" rx="10" fill="${accent}"/>
        <rect x="282" y="88" width="28" height="92" rx="14" fill="${accent2}" fill-opacity="0.14" stroke="${accent2}" stroke-width="3"/>
        <rect x="286" y="118" width="20" height="58" rx="10" fill="${accent2}"/>
        <path d="M356 92h32v30l28 52a10 10 0 0 1-9 15h-70a10 10 0 0 1-9-15l28-52z" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="3.5" stroke-linejoin="round"/>
        <circle cx="364" cy="158" r="5" fill="${accent}"/>
        <circle cx="384" cy="166" r="4" fill="${accent2}"/>
        <rect x="220" y="190" width="200" height="10" rx="5" fill="${accent2}" fill-opacity="0.22"/>
      `;
    case 'Medical: Reception':
      return `
        <rect x="195" y="54" width="250" height="166" rx="20" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-opacity="0.16" stroke-width="2"/>
        <rect x="195" y="54" width="250" height="40" rx="20" fill="${accent}"/>
        <rect x="195" y="76" width="250" height="18" fill="${accent}"/>
        <circle cx="242" cy="74" r="6" fill="#FFFFFF" fill-opacity="0.88"/>
        <circle cx="398" cy="74" r="6" fill="#FFFFFF" fill-opacity="0.88"/>
        <rect x="228" y="114" width="76" height="72" rx="12" fill="${accent}" fill-opacity="0.12"/>
        <path d="M266 134v32M250 150h32" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>
        <rect x="322" y="118" width="90" height="12" rx="6" fill="${accent2}" fill-opacity="0.72"/>
        <rect x="322" y="142" width="76" height="10" rx="5" fill="#CBD5E1"/>
        <rect x="322" y="162" width="84" height="10" rx="5" fill="#CBD5E1"/>
        <circle cx="430" cy="196" r="22" fill="${accent2}"/>
        <path d="M421 196l6 6 12-12" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      `;
    case 'Office':
      return `
        <rect x="200" y="54" width="240" height="162" rx="18" fill="#FFFFFF" fill-opacity="0.92" stroke="${accent}" stroke-opacity="0.14" stroke-width="2"/>
        <rect x="200" y="54" width="240" height="38" rx="18" fill="${accent}"/>
        <rect x="200" y="76" width="240" height="16" fill="${accent}"/>
        <circle cx="242" cy="73" r="6" fill="#FFFFFF" fill-opacity="0.85"/>
        <circle cx="398" cy="73" r="6" fill="#FFFFFF" fill-opacity="0.85"/>
        <rect x="228" y="114" width="44" height="30" rx="6" fill="${accent}" fill-opacity="0.12"/>
        <rect x="284" y="114" width="44" height="30" rx="6" fill="${accent2}" fill-opacity="0.32"/>
        <rect x="340" y="114" width="72" height="30" rx="6" fill="${accent}" fill-opacity="0.08"/>
        <rect x="228" y="156" width="84" height="36" rx="8" fill="${accent}" fill-opacity="0.1"/>
        <rect x="324" y="156" width="88" height="36" rx="8" fill="${accent}" fill-opacity="0.18"/>
        <circle cx="436" cy="198" r="24" fill="${accent2}"/>
        <path d="M426 198l7 7 14-14" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      `;
    case 'Finance & Banking':
      return `
        <rect x="190" y="64" width="260" height="148" rx="18" fill="#FFFFFF" fill-opacity="0.94" stroke="${accent}" stroke-opacity="0.14" stroke-width="2"/>
        <rect x="222" y="142" width="28" height="44" rx="6" fill="${accent}" fill-opacity="0.28"/>
        <rect x="266" y="122" width="28" height="64" rx="6" fill="${accent}" fill-opacity="0.5"/>
        <rect x="310" y="102" width="28" height="84" rx="6" fill="${accent}" fill-opacity="0.72"/>
        <rect x="354" y="84" width="28" height="102" rx="6" fill="${accent}"/>
        <path d="M224 128 L278 104 L324 88 L384 68" stroke="${accent2}" stroke-width="5" stroke-linecap="round" fill="none"/>
        <circle cx="384" cy="68" r="7" fill="${accent2}"/>
        <circle cx="424" cy="166" r="26" fill="${accent2}"/>
        <text x="424" y="175" text-anchor="middle" font-family="system-ui, sans-serif" font-size="26" font-weight="800" fill="#FFFFFF">$</text>
      `;
    case 'HR & Recruitment':
      return `
        <rect x="195" y="54" width="250" height="168" rx="18" fill="#FFFFFF" fill-opacity="0.94" stroke="${accent}" stroke-opacity="0.14" stroke-width="2"/>
        <circle cx="256" cy="116" r="24" fill="${accent}" fill-opacity="0.88"/>
        <path d="M222 178c0-19 15-32 34-32s34 13 34 32" fill="${accent}" fill-opacity="0.22"/>
        <rect x="306" y="92" width="108" height="14" rx="7" fill="${accent2}" fill-opacity="0.45"/>
        <rect x="306" y="118" width="90" height="10" rx="5" fill="#CBD5E1"/>
        <rect x="306" y="138" width="98" height="10" rx="5" fill="#CBD5E1"/>
        <rect x="306" y="160" width="68" height="18" rx="9" fill="${accent}"/>
        <circle cx="430" cy="70" r="20" fill="${accent2}"/>
        <path d="M422 70l6 6 11-11" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      `;
    case 'Marketing & Sales':
      return `
        <circle cx="320" cy="138" r="82" fill="#FFFFFF" fill-opacity="0.88" stroke="${accent}" stroke-opacity="0.12" stroke-width="2"/>
        <circle cx="320" cy="138" r="56" fill="${accent}" fill-opacity="0.14"/>
        <circle cx="320" cy="138" r="30" fill="${accent}" fill-opacity="0.88"/>
        <circle cx="320" cy="138" r="11" fill="#FFFFFF"/>
        <path d="M320 138 L394 74" stroke="${accent2}" stroke-width="6" stroke-linecap="round"/>
        <polygon points="394,74 374,78 386,92" fill="${accent2}"/>
        <rect x="190" y="164" width="92" height="44" rx="12" fill="${accent2}" fill-opacity="0.92"/>
        <rect x="206" y="178" width="58" height="7" rx="3.5" fill="#FFFFFF"/>
        <rect x="206" y="191" width="38" height="6" rx="3" fill="#FFFFFF" fill-opacity="0.72"/>
      `;
    case 'Travel & Logistics':
      return `
        <path d="M168 188 C240 120, 380 120, 472 188" stroke="${accent}" stroke-opacity="0.28" stroke-width="4" stroke-dasharray="10 10" fill="none"/>
        <rect x="230" y="116" width="112" height="86" rx="14" fill="${accent}" fill-opacity="0.88"/>
        <path d="M266 116v-16a10 10 0 0 1 10-10h20a10 10 0 0 1 10 10v16" stroke="${accent}" stroke-width="7" fill="none"/>
        <rect x="252" y="138" width="68" height="10" rx="5" fill="#FFFFFF" fill-opacity="0.82"/>
        <rect x="252" y="158" width="44" height="10" rx="5" fill="#FFFFFF" fill-opacity="0.55"/>
        <rect x="356" y="136" width="76" height="66" rx="10" fill="${accent2}" fill-opacity="0.92"/>
        <path d="M356 156h76M394 136v66" stroke="#FFFFFF" stroke-width="4" stroke-opacity="0.65"/>
        <path d="M386 78 l52 -16 l-10 18 l10 14 l-48 4 z" fill="${accent}"/>
      `;
    case 'Manufacturing':
      return `
        <rect x="190" y="136" width="260" height="78" rx="12" fill="#FFFFFF" fill-opacity="0.92" stroke="${accent}" stroke-opacity="0.14" stroke-width="2"/>
        <circle cx="268" cy="120" r="38" fill="${accent}" fill-opacity="0.88"/>
        <circle cx="268" cy="120" r="16" fill="#FFFFFF"/>
        <circle cx="338" cy="96" r="26" fill="${accent2}"/>
        <circle cx="338" cy="96" r="10" fill="#FFFFFF"/>
        <rect x="218" y="160" width="52" height="32" rx="6" fill="${accent}" fill-opacity="0.18"/>
        <rect x="284" y="160" width="52" height="32" rx="6" fill="${accent2}" fill-opacity="0.32"/>
        <rect x="350" y="160" width="72" height="32" rx="6" fill="${accent}" fill-opacity="0.72"/>
      `;
    case 'Daily Business':
      return `
        <rect x="206" y="54" width="228" height="168" rx="18" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-opacity="0.14" stroke-width="2"/>
        <rect x="234" y="82" width="106" height="12" rx="6" fill="${accent}"/>
        <rect x="234" y="108" width="170" height="10" rx="5" fill="#CBD5E1"/>
        <rect x="234" y="128" width="154" height="10" rx="5" fill="#CBD5E1"/>
        <rect x="234" y="148" width="128" height="10" rx="5" fill="#CBD5E1"/>
        <path d="M236 188 Q258 172, 274 186 T316 182" stroke="${accent2}" stroke-width="4" stroke-linecap="round" fill="none"/>
        <circle cx="394" cy="182" r="22" fill="${accent2}"/>
        <path d="M385 182l6 6 12-12" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      `;
    case 'Technology & Media':
      return `
        <rect x="195" y="58" width="250" height="148" rx="16" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-opacity="0.16" stroke-width="2"/>
        <rect x="215" y="76" width="210" height="112" rx="10" fill="${accent}" fill-opacity="0.1"/>
        <path d="M262 118l-18 14 18 14M378 118l18 14-18 14M332 108l-24 48" stroke="${accent}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <rect x="255" y="212" width="130" height="10" rx="5" fill="${accent}" fill-opacity="0.45"/>
        <circle cx="445" cy="70" r="18" fill="${accent2}"/>
        <circle cx="445" cy="70" r="6" fill="#FFFFFF"/>
      `;
    case 'Dining, Health & Housing':
      return `
        <path d="M200 144 L320 60 L440 144" stroke="${accent}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <rect x="228" y="138" width="184" height="84" rx="14" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-opacity="0.16" stroke-width="2"/>
        <rect x="292" y="164" width="56" height="58" rx="8" fill="${accent}" fill-opacity="0.22"/>
        <circle cx="320" cy="116" r="22" fill="${accent2}"/>
        <path d="M312 116h16M320 108v16" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>
      `;
    default:
      return `
        <rect x="212" y="64" width="216" height="148" rx="20" fill="${accent}" fill-opacity="0.16" transform="rotate(-5 320 138)"/>
        <rect x="212" y="64" width="216" height="148" rx="20" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-opacity="0.15" stroke-width="2"/>
        <rect x="242" y="96" width="84" height="12" rx="6" fill="${accent2}"/>
        <rect x="242" y="124" width="156" height="11" rx="5.5" fill="${accent}" fill-opacity="0.72"/>
        <rect x="242" y="146" width="132" height="11" rx="5.5" fill="#CBD5E1"/>
        <rect x="242" y="168" width="96" height="11" rx="5.5" fill="#CBD5E1"/>
      `;
  }
}

export function generateEditorialIllustrationDataUrl(card: VocabCard, variant = 0): string {
  const palettes = TOPIC_PALETTES[card.topic as ToeicTopic] || TOPIC_PALETTES.General;
  const wordHash = card.word.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const p = palettes[(wordHash + variant) % palettes.length];
  const label = escapeXml((card.imageQuery || card.word).slice(0, 32));
  const rawTopic = card.topic.startsWith('tag-') ? 'CUSTOM TOPIC' : card.topic.toUpperCase();
  const topicText = escapeXml(rawTopic);
  const scene = getTopicSceneSvg(card.topic, p.accent, p.accent2);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 280" width="640" height="280">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p.bg1}"/>
        <stop offset="100%" stop-color="${p.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="280" fill="url(#bg)"/>
    <circle cx="${variant % 2 === 0 ? 105 : 535}" cy="62" r="95" fill="${p.accent}" fill-opacity="0.06"/>
    <circle cx="${variant % 2 === 0 ? 548 : 96}" cy="226" r="110" fill="${p.accent2}" fill-opacity="0.08"/>
    ${scene}
    <g opacity="0.82">
      <text x="24" y="34" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="1.2" fill="${p.ink}">${topicText}</text>
      <text x="616" y="34" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600" fill="${p.ink}" fill-opacity="0.6">${label}</text>
    </g>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function getFallbackIllustration(card: VocabCard, variant = 0): { url: string; source: ImageSource } {
  return {
    url: generateEditorialIllustrationDataUrl(card, variant),
    source: 'illustration',
  };
}

async function fetchPexelsCandidates(query: string, apiKey: string): Promise<ImageCandidate[]> {
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=8&orientation=landscape`;
  const res = await fetch(url, {
    headers: { Authorization: apiKey.trim() },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  const photos = Array.isArray(data?.photos) ? data.photos : [];
  return photos
    .map((p: { src?: { medium?: string; large?: string } }) => p?.src?.medium || p?.src?.large || '')
    .filter(Boolean)
    .map((imgUrl: string) => ({ url: imgUrl, source: 'pexels' as ImageSource }));
}

async function fetchUnsplashCandidates(query: string, accessKey: string): Promise<ImageCandidate[]> {
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=8&orientation=landscape`;
  const res = await fetch(url, {
    headers: { Authorization: `Client-ID ${accessKey.trim()}` },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .map((r: { urls?: { small?: string; regular?: string } }) => r?.urls?.small || r?.urls?.regular || '')
    .filter(Boolean)
    .map((imgUrl: string) => ({ url: imgUrl, source: 'unsplash' as ImageSource }));
}

async function fetchWikipediaCandidates(query: string): Promise<ImageCandidate[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6&prop=pageimages&piprop=thumbnail&pithumbsize=500&format=json&origin=*`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}) as Array<{
    title?: string;
    thumbnail?: { source?: string; width?: number; height?: number };
  }>;
  return pages
    .filter((p) => {
      const src = p?.thumbnail?.source || '';
      if (!src || SKIP_FILENAME_REGEX.test(src) || BAD_TITLE_REGEX.test(src)) return false;
      const w = p.thumbnail?.width || 0;
      const h = p.thumbnail?.height || 0;
      return w >= 200 && h >= 120;
    })
    .map((p) => ({ url: p.thumbnail!.source!, source: 'wikipedia' as ImageSource }));
}

async function fetchWikimediaCommonsCandidates(query: string): Promise<ImageCandidate[]> {
  // Restrict with filetype:bitmap so Wikimedia does not return historical scanned PDFs
  const searchQuery = `${query} filetype:bitmap`;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(searchQuery)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=640&format=json&origin=*`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}) as Array<{
    title?: string;
    imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string; width?: number; height?: number }>;
  }>;

  const list: ImageCandidate[] = [];
  for (const p of pages) {
    const title = p?.title || '';
    if (SKIP_FILENAME_REGEX.test(title) || BAD_TITLE_REGEX.test(title)) continue;
    const info = p?.imageinfo?.[0];
    if (!info) continue;
    if (info.mime && !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) continue;
    const imgUrl = info.thumburl || info.url;
    if (!imgUrl) continue;
    if ((info.width || 0) < 300 || (info.height || 0) < 200) continue;
    list.push({ url: imgUrl, source: 'wikimedia' });
  }
  return list;
}

async function fetchOpenverseCandidates(query: string): Promise<ImageCandidate[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .map((r: { thumbnail?: string; url?: string }) => r?.thumbnail || r?.url || '')
    .filter((u: string) => Boolean(u) && !SKIP_FILENAME_REGEX.test(u))
    .map((imgUrl: string) => ({ url: imgUrl, source: 'openverse' as ImageSource }));
}

function getShortFallbackQuery(query: string, word: string): string {
  const parts = query.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 2) {
    return parts.slice(-2).join(' ');
  }
  return word;
}

async function buildCandidatesForCard(card: VocabCard, settings: AppSettings): Promise<ImageCandidate[]> {
  const query = (card.imageQuery || card.word).trim();
  const shortQuery = getShortFallbackQuery(query, card.word);
  const cacheKey = `${card.id}|${query}|${settings.pexelsApiKey ? 'p' : ''}${settings.unsplashAccessKey ? 'u' : ''}`;
  const memo = candidatesMemo.get(cacheKey);
  if (memo && memo.length > 0) return memo;

  const candidates: ImageCandidate[] = [];

  if (navigator.onLine) {
    // Tier 1: User-configured stock photo APIs
    if (settings.pexelsApiKey.trim()) {
      try {
        const pex = await fetchPexelsCandidates(query, settings.pexelsApiKey);
        candidates.push(...pex);
      } catch {
        // continue fallback
      }
    } else if (settings.unsplashAccessKey.trim()) {
      try {
        const uns = await fetchUnsplashCandidates(query, settings.unsplashAccessKey);
        candidates.push(...uns);
      } catch {
        // continue fallback
      }
    }

    // Tier 2: Default CORS-safe Wikipedia & Wikimedia Commons (bitmap only)
    if (candidates.length === 0) {
      const [wiki, commons] = await Promise.allSettled([
        fetchWikipediaCandidates(query),
        fetchWikimediaCommonsCandidates(query),
      ]);
      if (wiki.status === 'fulfilled') candidates.push(...wiki.value.slice(0, 3));
      if (commons.status === 'fulfilled') candidates.push(...commons.value.slice(0, 4));

      // Retry once with shorter 1-2 word keyword if multi-word query returned nothing
      if (candidates.length === 0 && shortQuery.toLowerCase() !== query.toLowerCase()) {
        const [wikiShort, commonsShort] = await Promise.allSettled([
          fetchWikipediaCandidates(shortQuery),
          fetchWikimediaCommonsCandidates(shortQuery),
        ]);
        if (wikiShort.status === 'fulfilled') candidates.push(...wikiShort.value.slice(0, 3));
        if (commonsShort.status === 'fulfilled') candidates.push(...commonsShort.value.slice(0, 3));
      }
    }

    // Tier 2b: Openverse free CORS-safe photo fallback
    if (candidates.length === 0) {
      try {
        const ov = await fetchOpenverseCandidates(shortQuery);
        candidates.push(...ov.slice(0, 4));
      } catch {
        // continue to built-in editorial illustrations
      }
    }
  }

  // Deduplicate URLs
  const seen = new Set<string>();
  const unique = candidates.filter((c) => {
    if (seen.has(c.url)) return false;
    seen.add(c.url);
    return true;
  });

  // Tier 3: Built-in minimalist editorial SVG illustrations (3 palettes, 100% offline-safe, zero HTTP 402/403)
  unique.push(
    { url: generateEditorialIllustrationDataUrl(card, 0), source: 'illustration' },
    { url: generateEditorialIllustrationDataUrl(card, 1), source: 'illustration' },
    { url: generateEditorialIllustrationDataUrl(card, 2), source: 'illustration' }
  );

  candidatesMemo.set(cacheKey, unique);
  return unique;
}

async function cacheImageBlobInBackground(wordId: string, url: string, source: ImageSource): Promise<void> {
  if (!navigator.onLine || source === 'none' || source === 'illustration' || url.startsWith('data:')) {
    return;
  }
  try {
    const res = await fetch(url, { mode: 'cors', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) return;
    const blob = await res.blob();
    if (blob.size > 0 && blob.size <= MAX_CACHE_BLOB_BYTES) {
      await db.imageCache.put({ wordId, url, source, blob, cachedAt: Date.now() });
    }
  } catch {
    // Non-fatal: remote image may still render directly via <img>
  }
}

export interface ResolvedImageResult {
  url: string;
  source: ImageSource;
  isObjectUrl: boolean;
  variantIndex: number;
}

export async function resolveCardImage(
  card: VocabCard,
  settings: AppSettings,
  options?: { forceNext?: boolean; variantIndex?: number }
): Promise<ResolvedImageResult> {
  const forceNext = options?.forceNext === true;

  if (!forceNext) {
    const cached = await db.imageCache.get(card.id);
    if (cached?.blob && cached.blob.size > 0) {
      return {
        url: URL.createObjectURL(cached.blob),
        source: cached.source,
        isObjectUrl: true,
        variantIndex: card.imageVariantIndex || 0,
      };
    }
    if (card.imageUrl && card.imageSource !== 'none' && !card.imageUrl.includes('pollinations.ai')) {
      return {
        url: card.imageUrl,
        source: card.imageSource || 'wikimedia',
        isObjectUrl: false,
        variantIndex: card.imageVariantIndex || 0,
      };
    }
  }

  const candidates = await buildCandidatesForCard(card, settings);
  const currentIndex = options?.variantIndex ?? (card.imageVariantIndex || 0);
  const nextIndex = forceNext ? (currentIndex + 1) % candidates.length : currentIndex % candidates.length;
  const chosen = candidates[nextIndex];

  await db.words.update(card.id, {
    imageUrl: chosen.url,
    imageSource: chosen.source,
    imageVariantIndex: nextIndex,
  });

  void cacheImageBlobInBackground(card.id, chosen.url, chosen.source);

  return {
    url: chosen.url,
    source: chosen.source,
    isObjectUrl: false,
    variantIndex: nextIndex,
  };
}

export async function clearImageCache(): Promise<void> {
  candidatesMemo.clear();
  await db.imageCache.clear();
  await db.words.toCollection().modify((card) => {
    delete card.imageUrl;
    delete card.imageSource;
    delete card.imageVariantIndex;
  });
}

export async function getImageCacheStats(): Promise<{ count: number; totalBytes: number }> {
  const entries = await db.imageCache.toArray();
  const totalBytes = entries.reduce((sum, e) => sum + (e.blob?.size || 0), 0);
  return { count: entries.length, totalBytes };
}

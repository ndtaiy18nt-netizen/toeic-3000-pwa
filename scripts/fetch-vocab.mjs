import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_WORDS, TOEIC_TOPICS } from './seed-words.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../public/data/toeic-3000.json');
const TARGET_COUNT = 3000;

const SOURCES = {
  toeicJson:
    'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/TOEIC.json',
  tslCsv:
    'https://raw.githubusercontent.com/koba-ninkigumi/ngsl/master/TSL-1.1_en.csv',
  oxfordJson:
    'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/Oxford3000.json',
  bslTxt:
    'https://raw.githubusercontent.com/koba-ninkigumi/ngsl/master/BSL-1.01.txt',
  oxfordFallbackTxt:
    'https://raw.githubusercontent.com/sapbmw/The-Oxford-3000/master/The_Oxford_3000.txt',
};

const CJK_REGEX = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/;
const VALID_WORD_REGEX = /^[a-z][a-z' -]{0,34}$/;

const TOPIC_KEYWORDS = {
  'Finance & Banking': [
    'account', 'audit', 'balance', 'bank', 'bill', 'bond', 'borrow', 'broker', 'budget',
    'capital', 'cash', 'check', 'cheque', 'coin', 'commission', 'cost', 'credit', 'currency',
    'debt', 'deficit', 'deposit', 'dividend', 'dollar', 'earn', 'economic', 'economy', 'equity',
    'euro', 'expense', 'fee', 'finance', 'financial', 'fiscal', 'fund', 'gain', 'income',
    'inflation', 'insurance', 'insure', 'interest', 'invest', 'investor', 'invoice', 'lend',
    'liability', 'loan', 'loss', 'margin', 'monetary', 'money', 'mortgage', 'owe', 'pay',
    'payment', 'pension', 'portfolio', 'price', 'profit', 'rate', 'receipt', 'refund', 'reimburse',
    'revenue', 'save', 'saving', 'shareholder', 'stock', 'surplus', 'tax', 'transaction',
    'transfer', 'treasury', 'valuation', 'wealth', 'withdraw', 'worth', 'bankrupt', 'asset',
  ],
  'HR & Recruitment': [
    'absent', 'applicant', 'application', 'apply', 'appoint', 'apprentice', 'attendance',
    'benefit', 'bonus', 'boss', 'candidate', 'career', 'certify', 'certificate', 'compensation',
    'crew', 'degree', 'department', 'dismiss', 'division', 'employ', 'employee', 'employer',
    'employment', 'executive', 'fire', 'graduate', 'headquarter', 'hire', 'human', 'incentive',
    'intern', 'interview', 'job', 'labor', 'labour', 'leave', 'manager', 'mentor', 'nominate',
    'occupation', 'orientation', 'overtime', 'payroll', 'pension', 'personnel', 'position',
    'profession', 'promote', 'promotion', 'qualify', 'qualification', 'recruit', 'reference',
    'resign', 'retire', 'retirement', 'resume', 'salary', 'shift', 'skill', 'staff', 'strike',
    'supervisor', 'talent', 'terminate', 'train', 'training', 'union', 'vacant', 'vacancy',
    'wage', 'workforce', 'workplace', 'colleague',
  ],
  'Marketing & Sales': [
    'ad', 'advertise', 'advertisement', 'agency', 'audience', 'bargain', 'bid', 'brand',
    'brochure', 'buyer', 'campaign', 'catalog', 'catalogue', 'client', 'commercial', 'compete',
    'competition', 'competitor', 'consumer', 'coupon', 'customer', 'demand', 'demographic',
    'discount', 'display', 'distribute', 'distribution', 'endorse', 'exhibit', 'exhibition',
    'export', 'feature', 'flyer', 'franchise', 'goods', 'import', 'launch', 'logo', 'loyalty',
    'market', 'marketing', 'media', 'merchandise', 'merchant', 'offer', 'online', 'outlet',
    'pamphlet', 'patron', 'persuade', 'pitch', 'poster', 'prefer', 'pricing', 'product',
    'promote', 'publicity', 'publish', 'purchase', 'quota', 'retail', 'sale', 'sales',
    'sample', 'sell', 'shop', 'showcase', 'slogan', 'sponsor', 'store', 'strategy', 'subscribe',
    'subscription', 'survey', 'target', 'trend', 'vendor', 'warranty', 'wholesale',
  ],
  'Travel & Logistics': [
    'aboard', 'accommodation', 'airline', 'airplane', 'airport', 'aisle', 'arrival', 'arrive',
    'aviation', 'baggage', 'board', 'boarding', 'booking', 'border', 'bus', 'cabin', 'cancel',
    'cargo', 'carriage', 'carrier', 'charter', 'checkin', 'coach', 'commute', 'container',
    'courier', 'cruise', 'customs', 'delay', 'deliver', 'delivery', 'depart', 'departure',
    'destination', 'detour', 'dispatch', 'dock', 'driver', 'export', 'fare', 'ferry', 'flight',
    'freight', 'fuel', 'gate', 'harbor', 'harbour', 'highway', 'hotel', 'import', 'inbound',
    'itinerary', 'journey', 'lane', 'load', 'lobby', 'locate', 'location', 'logistics', 'luggage',
    'map', 'mileage', 'motel', 'navigate', 'overseas', 'package', 'parcel', 'parking', 'pass',
    'passenger', 'passport', 'pilot', 'platform', 'port', 'postage', 'rail', 'reservation',
    'reserve', 'resort', 'route', 'runway', 'seat', 'ship', 'shipment', 'shipping', 'shuttle',
    'station', 'suit', 'suitcase', 'taxi', 'terminal', 'ticket', 'tour', 'tourist', 'traffic',
    'train', 'transit', 'transport', 'transportation', 'travel', 'trip', 'truck', 'unpack',
    'unload', 'vacation', 'vehicle', 'vessel', 'visa', 'voyage', 'warehouse',
  ],
  'Manufacturing': [
    'assemble', 'assembly', 'automate', 'automation', 'batch', 'battery', 'blade', 'build',
    'chemical', 'circuit', 'component', 'construct', 'construction', 'conveyor', 'craft',
    'defect', 'defective', 'device', 'durable', 'electric', 'electrical', 'engine', 'engineer',
    'equipment', 'fabric', 'fabricate', 'facility', 'factory', 'fault', 'fiber', 'filter',
    'fixture', 'fuel', 'gear', 'grade', 'hazard', 'helmet', 'industrial', 'industry', 'inspect',
    'inspection', 'install', 'installation', 'instrument', 'inventory', 'iron', 'label',
    'laboratory', 'leak', 'leather', 'machine', 'machinery', 'maintain', 'maintenance',
    'manual', 'manufacture', 'manufacturer', 'material', 'measure', 'mechanic', 'metal',
    'mill', 'mine', 'model', 'modify', 'motor', 'operate', 'operation', 'operator', 'output',
    'package', 'packaging', 'part', 'patent', 'pipe', 'plant', 'plastic', 'power', 'precision',
    'process', 'produce', 'production', 'protective', 'prototype', 'quality', 'raw', 'recycle',
    'repair', 'replace', 'safety', 'screw', 'sensor', 'steel', 'storage', 'supply', 'technical',
    'technician', 'technology', 'test', 'textile', 'tool', 'unit', 'valve', 'wire', 'workshop',
  ],
  'Office': [
    'admin', 'administration', 'administrative', 'agenda', 'announce', 'announcement',
    'appointment', 'archive', 'assistant', 'attach', 'attachment', 'badge', 'binder', 'board',
    'boardroom', 'bulletin', 'cabinet', 'calendar', 'chair', 'clerk', 'clipboard', 'committee',
    'computer', 'conference', 'copy', 'correspondence', 'cubicle', 'database', 'deadline', 'desk',
    'directory', 'document', 'draft', 'drawer', 'edit', 'email', 'envelope', 'fax', 'file',
    'filing', 'folder', 'form', 'furniture', 'hardware', 'inbox', 'keyboard', 'laptop', 'letter',
    'mail', 'mailbox', 'meeting', 'memo', 'memorandum', 'minute', 'monitor', 'network', 'note',
    'notebook', 'notice', 'office', 'paper', 'paperwork', 'pen', 'pencil', 'phone', 'photocopy',
    'portfolio', 'post', 'presentation', 'print', 'printer', 'projector', 'reception',
    'receptionist', 'record', 'register', 'report', 'room', 'scanner', 'screen', 'secretary',
    'seminar', 'sheet', 'signature', 'slide', 'software', 'stamp', 'stapler', 'stationery',
    'submit', 'supplies', 'switchboard', 'system', 'table', 'task', 'telephone', 'type', 'upload',
    'website', 'workspace',
  ],
  'Daily Business': [
    'accept', 'accommodate', 'accomplish', 'acknowledge', 'address', 'advise', 'agree',
    'agreement', 'alliance', 'annual', 'apologize', 'approval', 'approve', 'arrange',
    'arrangement', 'assess', 'assist', 'assistance', 'associate', 'assume', 'attend', 'authorize',
    'brief', 'business', 'calculate', 'clarify', 'clause', 'collaborate', 'commit', 'commitment',
    'communicate', 'communication', 'company', 'complaint', 'comply', 'compliance', 'conclude',
    'conduct', 'confirm', 'confirmation', 'consent', 'consult', 'consultant', 'contract',
    'contribute', 'cooperate', 'coordinate', 'corporate', 'corporation', 'correspond', 'counsel',
    'deal', 'decision', 'delegate', 'develop', 'discuss', 'discussion', 'draft', 'enclose',
    'enforce', 'engage', 'enterprise', 'establish', 'estimate', 'evaluate', 'execute', 'expire',
    'extend', 'feedback', 'firm', 'forecast', 'formal', 'goal', 'grant', 'guideline', 'handle',
    'implement', 'inform', 'inquiry', 'issue', 'joint', 'legal', 'license', 'manage', 'management',
    'measure', 'merge', 'merger', 'negotiate', 'negotiation', 'notify', 'objective', 'obligation',
    'official', 'organize', 'outline', 'overview', 'partner', 'partnership', 'permit', 'plan',
    'policy', 'postpone', 'prepare', 'priority', 'procedure', 'proceed', 'project', 'prompt',
    'proposal', 'propose', 'protocol', 'provide', 'quarterly', 'recommend', 'regulation',
    'reject', 'remind', 'renew', 'renewal', 'reply', 'request', 'resolve', 'respond', 'response',
    'responsible', 'review', 'revise', 'schedule', 'session', 'sign', 'solution', 'specify',
    'statement', 'status', 'submit', 'suggest', 'summary', 'support', 'term', 'update', 'urgent',
    'verify',
  ],
};

function normalizeWord(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!VALID_WORD_REGEX.test(cleaned) || CJK_REGEX.test(cleaned)) return '';
  if (cleaned.length < 2) return '';
  return cleaned;
}

function slugId(word) {
  return word.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function formatIpa(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const stripped = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!stripped || CJK_REGEX.test(stripped)) return '';
  return `/${stripped}/`;
}

function extractPos(transArr) {
  if (!Array.isArray(transArr)) return '';
  const found = [];
  for (const item of transArr) {
    if (typeof item !== 'string') continue;
    // STRICT: capture ONLY leading Latin part-of-speech tag, drop ALL Chinese text.
    const match = item.trim().match(/^(vt|vi|n|v|adj|adv|prep|conj|pron|num|art|int|aux|modal)\./i);
    if (match) {
      let tag = match[1].toLowerCase();
      if (tag === 'vt' || tag === 'vi') tag = 'v';
      const normalized = `${tag}.`;
      if (!found.includes(normalized)) found.push(normalized);
    }
    if (found.length >= 2) break;
  }
  return found.join(' ');
}

function sanitizeEnglishText(text) {
  if (!text || typeof text !== 'string') return '';
  const cleaned = text.trim();
  if (!cleaned || CJK_REGEX.test(cleaned)) return '';
  return cleaned;
}

function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function classifyToeicTopic(word, enDefinition = '') {
  const w = word.toLowerCase();
  const def = (enDefinition || '').toLowerCase();
  let bestTopic = 'General';
  let bestScore = 0;

  for (const topic of TOEIC_TOPICS) {
    if (topic === 'General') continue;
    const kwList = TOPIC_KEYWORDS[topic] || [];
    let score = 0;
    for (const kw of kwList) {
      if (w === kw) {
        score += 10;
      } else if (w.length >= 5 && kw.length >= 5 && (w.startsWith(kw) || kw.startsWith(w))) {
        score += 5;
      } else if (def && new RegExp(`\\b${kw}\\b`).test(def)) {
        score += 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }
  return bestScore > 0 ? bestTopic : 'General';
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'toeic-3000-pwa-fetcher/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function main() {
  const activeSources = ['TOEIC-Seed'];
  const wordMap = new Map(); // normalized word -> entry
  const tslDefs = new Map();
  const oxfordMeta = new Map();
  const bslSet = new Set();

  let toeicList = [];
  let tslList = [];
  let oxfordList = [];
  let fallbackOxfordWords = [];

  // Fetch remote datasets in parallel with graceful individual fallbacks
  const results = await Promise.allSettled([
    fetchText(SOURCES.toeicJson),
    fetchText(SOURCES.tslCsv),
    fetchText(SOURCES.oxfordJson),
    fetchText(SOURCES.bslTxt),
    fetchText(SOURCES.oxfordFallbackTxt),
  ]);

  if (results[0].status === 'fulfilled') {
    try {
      const parsed = JSON.parse(results[0].value);
      if (Array.isArray(parsed)) {
        toeicList = parsed;
        activeSources.push('TOEIC');
        console.log(`[fetch] TOEIC.json: ${toeicList.length} raw items`);
      }
    } catch (e) {
      console.warn('[fetch] TOEIC.json parse failed:', e.message);
    }
  } else {
    console.warn('[fetch] TOEIC.json unavailable:', results[0].reason?.message);
  }

  if (results[1].status === 'fulfilled') {
    const lines = results[1].value.split(/\r?\n/).slice(1);
    for (const line of lines) {
      if (!line.trim()) continue;
      const [rawWord, rawDef] = parseCsvLine(line);
      const w = normalizeWord(rawWord);
      const def = sanitizeEnglishText(rawDef);
      if (w) {
        tslList.push({ word: w, enDefinition: def });
        if (def) tslDefs.set(w, def);
      }
    }
    if (tslList.length > 0) {
      activeSources.push('TSL-1.1');
      console.log(`[fetch] TSL-1.1_en.csv: ${tslList.length} words`);
    }
  } else {
    console.warn('[fetch] TSL-1.1 unavailable:', results[1].reason?.message);
  }

  if (results[2].status === 'fulfilled') {
    try {
      const parsed = JSON.parse(results[2].value);
      if (Array.isArray(parsed)) {
        oxfordList = parsed;
        for (const item of parsed) {
          const w = normalizeWord(item?.name);
          if (!w) continue;
          if (!oxfordMeta.has(w)) {
            oxfordMeta.set(w, {
              ipa: formatIpa(item?.usphone),
              ipaUk: formatIpa(item?.ukphone),
              pos: extractPos(item?.trans),
            });
          }
        }
        activeSources.push('Oxford3000');
        console.log(`[fetch] Oxford3000.json: ${oxfordList.length} raw items`);
      }
    } catch (e) {
      console.warn('[fetch] Oxford3000.json parse failed:', e.message);
    }
  } else {
    console.warn('[fetch] Oxford3000.json unavailable:', results[2].reason?.message);
  }

  if (results[3].status === 'fulfilled') {
    for (const line of results[3].value.split(/\r?\n/)) {
      const w = normalizeWord(line);
      if (w) bslSet.add(w);
    }
    if (bslSet.size > 0) {
      activeSources.push('BSL-1.01');
      console.log(`[fetch] BSL-1.01.txt: ${bslSet.size} business words`);
    }
  } else {
    console.warn('[fetch] BSL-1.01 unavailable:', results[3].reason?.message);
  }

  if (results[4].status === 'fulfilled') {
    for (const line of results[4].value.split(/\r?\n/)) {
      const w = normalizeWord(line);
      if (w) fallbackOxfordWords.push(w);
    }
    if (fallbackOxfordWords.length > 0 && oxfordList.length === 0) {
      activeSources.push('Oxford3000-TXT');
      console.log(`[fetch] Oxford3000 TXT fallback: ${fallbackOxfordWords.length} words`);
    }
  }

  // Helper to safely insert without duplicate id or word
  const usedIds = new Set();
  function addEntry(entry) {
    if (wordMap.size >= TARGET_COUNT) return false;
    const w = normalizeWord(entry.word);
    if (!w) return false;
    const id = slugId(w);
    if (!id) return false;
    // Allow same word only never; seed handles unique words (benefit duplicate check handled below)
    if (wordMap.has(w) || usedIds.has(id)) return false;

    const cleanEntry = {
      id,
      word: w,
      rank: wordMap.size + 1,
      ipa: formatIpa(entry.ipa),
      ipaUk: formatIpa(entry.ipaUk || entry.ipa),
      pos: sanitizeEnglishText(entry.pos),
      topic: TOEIC_TOPICS.includes(entry.topic)
        ? entry.topic
        : classifyToeicTopic(w, entry.enDefinition),
      viMeaning: sanitizeEnglishText(entry.viMeaning),
      enDefinition: sanitizeEnglishText(entry.enDefinition),
      exampleEn: sanitizeEnglishText(entry.exampleEn),
      exampleVi: sanitizeEnglishText(entry.exampleVi),
      mnemonic: sanitizeEnglishText(entry.mnemonic),
      imageQuery: sanitizeEnglishText(entry.imageQuery),
      source: entry.source || 'oxford3000',
    };

    // Final safety check against accidental CJK leak
    if (CJK_REGEX.test(JSON.stringify(cleanEntry))) {
      throw new Error(`CJK character detected in entry: ${w}`);
    }

    wordMap.set(w, cleanEntry);
    usedIds.add(id);
    return true;
  }

  // 1) Curated TOEIC Seed Words (always first, fully enriched in Vietnamese)
  for (const s of SEED_WORDS) {
    addEntry({ ...s, source: 'seed' });
  }
  const seedInserted = wordMap.size;

  // 2) TOEIC.json words
  for (const item of toeicList) {
    const w = normalizeWord(item?.name);
    if (!w) continue;
    const ox = oxfordMeta.get(w) || {};
    addEntry({
      word: w,
      ipa: item?.usphone || ox.ipa || '',
      ipaUk: item?.ukphone || ox.ipaUk || '',
      pos: extractPos(item?.trans) || ox.pos || '',
      enDefinition: tslDefs.get(w) || '',
      source: 'toeic',
    });
  }

  // 3) Remaining TSL-1.1 words
  for (const item of tslList) {
    const ox = oxfordMeta.get(item.word) || {};
    addEntry({
      word: item.word,
      ipa: ox.ipa || '',
      ipaUk: ox.ipaUk || '',
      pos: ox.pos || '',
      enDefinition: item.enDefinition || '',
      source: 'tsl',
    });
  }

  // 4) Oxford 3000 words that appear in BSL business list first
  for (const item of oxfordList) {
    const w = normalizeWord(item?.name);
    if (!w || !bslSet.has(w)) continue;
    addEntry({
      word: w,
      ipa: item?.usphone || '',
      ipaUk: item?.ukphone || '',
      pos: extractPos(item?.trans) || '',
      enDefinition: tslDefs.get(w) || '',
      source: 'oxford3000',
    });
  }

  // 5) Remaining Oxford 3000 words up to 3,000
  for (const item of oxfordList) {
    if (wordMap.size >= TARGET_COUNT) break;
    const w = normalizeWord(item?.name);
    if (!w) continue;
    addEntry({
      word: w,
      ipa: item?.usphone || '',
      ipaUk: item?.ukphone || '',
      pos: extractPos(item?.trans) || '',
      enDefinition: tslDefs.get(w) || '',
      source: 'oxford3000',
    });
  }

  // 6) Fallback plain Oxford list if needed
  for (const w of fallbackOxfordWords) {
    if (wordMap.size >= TARGET_COUNT) break;
    addEntry({
      word: w,
      enDefinition: tslDefs.get(w) || '',
      source: 'oxford3000',
    });
  }

  const words = Array.from(wordMap.values());
  const enrichedCount = words.filter((w) => w.viMeaning && w.exampleEn).length;

  const byTopic = {};
  for (const t of TOEIC_TOPICS) byTopic[t] = 0;
  for (const w of words) byTopic[w.topic] = (byTopic[w.topic] || 0) + 1;

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    count: words.length,
    enrichedCount,
    sources: activeSources,
    words,
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8');

  console.log(`\n[done] Wrote ${words.length} unique TOEIC words (${seedInserted} curated seed, ${enrichedCount} enriched) to ${OUT_FILE}`);
  console.log('[topics]', byTopic);
  if (words.length < TARGET_COUNT) {
    console.log('[note] Running in fallback mode with fewer than 3000 words due to network limits.');
  }
}

main().catch((err) => {
  console.error('[error] fetch-vocab failed:', err);
  process.exit(1);
});

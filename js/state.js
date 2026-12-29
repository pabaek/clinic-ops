import {
  BASE_SIM_MINUTES,
  DEFAULT_SETTINGS,
  INITIAL_DOCTORS,
  INITIAL_STAFF_LEAVE,
  PROCEDURE_CATALOG,
  createInitialCards,
  createInitialChat,
} from './data.js';

export const APP_VERSION = 'v1.0.4';
const STORAGE_KEY = 'clinic-ops:state:v1';

export const STATUS_LABELS = {
  reception: '접수·상담',
  desk: '업무방',
  prep: '준비중',
  waiting: '시술대기',
  in_progress: '진행중',
  aftercare: '후관리',
  completed: '완료',
  cancelled: '취소',
};

export function getStatusLabel(status) {
  return STATUS_LABELS[status] || status;
}

// Web Audio API gentle clinical chimes (zero external file dependency)
let audioCtx = null;
export function playSound(channel, settings) {
  if (!settings?.sounds?.[channel]) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const patterns = {
      desk: [523.25, 659.25],         // C5 -> E5
      anesthesia: [880, 659.25, 880], // A5 alert triple
      call: [587.33, 783.99, 987.77], // D5 -> G5 -> B5
      chat: [698.46],                 // F5 subtle ping
    };
    const freqs = patterns[channel] || [660];
    freqs.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = channel === 'anesthesia' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.2);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.22);
    });
  } catch {
    // ignore autoplay restriction before first user click
  }
}

export function fmtMin(min) {
  if (min === null || min === undefined || Number.isNaN(min)) return '-';
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseTimeStr(str) {
  if (!str || !str.includes(':')) return null;
  const [h, m] = str.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function isDoctorOnLunch(doc, simMinutes) {
  const s = parseTimeStr(doc.lunchStart);
  const e = parseTimeStr(doc.lunchEnd);
  if (s === null || e === null) return false;
  return simMinutes >= s && simMinutes < e;
}

export function getDoctorById(doctors, id) {
  return doctors.find((d) => d.id === id) || null;
}

export function getCardPartType(card) {
  const parts = new Set(card.procedures.map((p) => p.part));
  if (parts.has('간호') && parts.has('관리')) return 'combo';
  if (parts.has('관리')) return 'esthetic';
  return 'nurse';
}

export function getCardPoints(card) {
  return Math.round(card.procedures.reduce((s, p) => s + (Number(p.points) || 0), 0) * 100) / 100;
}

export function getAnesthesiaStatus(card, simMinutes) {
  const a = card.anesthesia;
  if (!a || !a.durationMin || a.startMin === null) {
    return { state: 'none', remainMin: 0, neglectMin: 0, endMin: null };
  }
  const endMin = a.startMin + a.durationMin;
  if (a.removedMin !== null && a.removedMin !== undefined) {
    const neglect = Math.max(0, a.removedMin - endMin);
    return { state: 'removed', remainMin: 0, neglectMin: neglect, endMin };
  }
  if (!a.active) {
    return { state: 'none', remainMin: 0, neglectMin: 0, endMin: null };
  }
  const diff = endMin - simMinutes;
  if (diff > 0) {
    return { state: 'running', remainMin: diff, neglectMin: 0, endMin };
  }
  return { state: 'expired', remainMin: 0, neglectMin: Math.abs(diff), endMin };
}

export function getCallDelayMin(card, simMinutes) {
  const t = card.timestamps || {};
  if (t.calledMin === undefined || t.calledMin === null) return null;
  if (t.procStartMin !== undefined && t.procStartMin !== null) {
    return Math.max(0, t.procStartMin - t.calledMin);
  }
  if (card.status === 'waiting') {
    return Math.max(0, simMinutes - t.calledMin);
  }
  return null;
}

export function getOuttimeRemainMin(card, simMinutes) {
  const outMin = parseTimeStr(card.outTime);
  if (outMin === null) return null;
  const endRef = card.timestamps?.completedMin ?? simMinutes;
  return outMin - endRef;
}

// 고객 1인당 구간별 케어 vs 대기/방치 분해
export function getCardWaterfall(card, simMinutes, slaCallMin = DEFAULT_SETTINGS.slaCallToStartMin) {
  const t = card.timestamps || {};
  const endMin = t.completedMin ?? simMinutes;
  const startRef = t.arrivedMin ?? t.registeredMin ?? endMin;
  const totalMin = Math.max(1, endMin - startRef);

  const segs = [];
  const push = (label, min, kind) => {
    if (min > 0) segs.push({ label, min: Math.round(min), kind }); // care | wait | neglect
  };

  if (t.arrivedMin != null && t.consultStartMin != null) {
    push('접수→상담대기', Math.max(0, t.consultStartMin - t.arrivedMin), 'wait');
  }
  if (t.consultStartMin != null && t.registeredMin != null) {
    push('상담·수납', Math.max(0, t.registeredMin - t.consultStartMin), 'care');
  }
  if (t.registeredMin != null && (t.cleansedMin ?? t.prepStartMin) != null) {
    push('등록→세안대기', Math.max(0, (t.cleansedMin ?? t.prepStartMin) - t.registeredMin), 'wait');
  }

  const a = card.anesthesia;
  if (a && a.startMin != null && a.durationMin > 0) {
    const aEnd = a.startMin + a.durationMin;
    const removed = a.removedMin ?? (a.active ? simMinutes : aEnd);
    const activeDur = Math.min(a.durationMin, Math.max(0, removed - a.startMin));
    const neglect = Math.max(0, removed - aEnd);
    push('마취 도포', activeDur, 'care');
    if (neglect > 0) push('마취 만료 방치', neglect, 'neglect');
  }

  const callDelay = getCallDelayMin(card, simMinutes);
  if (callDelay != null && callDelay > 0) {
    push('원장 콜→시술 대기', callDelay, callDelay >= slaCallMin ? 'neglect' : 'wait');
  }

  if (t.procStartMin != null) {
    const pEnd = t.procEndMin ?? (card.status === 'in_progress' ? simMinutes : t.procStartMin);
    push('원장 시술', Math.max(0, pEnd - t.procStartMin), 'care');
  }

  if (t.procEndMin != null && t.aftercareStartMin != null) {
    push('시술후→후관리 대기', Math.max(0, t.aftercareStartMin - t.procEndMin), 'wait');
  }
  if (t.aftercareStartMin != null) {
    const acEnd = t.completedMin ?? (card.status === 'aftercare' ? simMinutes : t.aftercareStartMin);
    push('후관리·귀가안내', Math.max(0, acEnd - t.aftercareStartMin), 'care');
  }

  const careMin = segs.filter((s) => s.kind === 'care').reduce((a, b) => a + b.min, 0);
  const waitMin = segs.filter((s) => s.kind === 'wait').reduce((a, b) => a + b.min, 0);
  const neglectMin = segs.filter((s) => s.kind === 'neglect').reduce((a, b) => a + b.min, 0);

  return { totalMin, careMin, waitMin, neglectMin, segs };
}

// VegaS 차트 텍스트 복붙 간편 파서 (이중 입력 최소화 프로토타입 기능)
const AMOUNT = {
  shot: { name: '샷수', re: /(\d[\d,]*(?:\.\d+)?)\s*(?:샷|라인|줄|shots?|lines?)/gi, bare: /(?<![\d.,])\d{3,4}(?![\d.,])/g },
  joule: { name: '줄(J) 수', re: /(\d[\d,]*(?:\.\d+)?\s*만?)\s*(?:줄|J)/gi, bare: /\d+(?:\.\d+)?\s*만/g },
  unit: { name: '용량', re: /(\d[\d,]*(?:\.\d+)?)\s*(?:u(?![a-z])|유닛|단위)/gi },
  area: { name: '부위 수', re: /(\d+)\s*부위/g },
  cc: { name: '용량', re: /(\d+(?:\.\d+)?)\s*(?:cc|ml)/gi },
  syringe: { name: '실린지 수', re: /(\d+(?:\.\d+)?)\s*(?:실린지|시린지|syr)/gi },
};

function toAmount(text) {
  const n = Number(text.replace(/[,\s만]/g, ''));
  return text.includes('만') ? n * 10000 : n;
}

// 적힌 수량이 목록과 정확히 하나로 맞을 때만 옵션을 정함
function byAmount(kind, map) {
  return (line) => {
    let found = [...line.matchAll(kind.re)].map((m) => ({ text: m[0].trim(), value: toAmount(m[1]) }));
    if (!found.length && kind.bare) {
      found = [...line.matchAll(kind.bare)].map((m) => ({ text: m[0].trim(), value: toAmount(m[0]) }));
    }
    if (!found.length) return { optId: null, label: `${kind.name} 안 적힘` };
    const multiple = line.match(/[x×*]\s*(?:[2-9]|\d{2,})(?!\d)|(?<!\d)(?:[2-9]|\d{2,})\s*(?:개|병|바이알)/i);
    const optId = map[found[0].value];
    if (found.length === 1 && !multiple && optId) return { optId };
    return { optId: null, label: [...found.map((f) => f.text), ...(multiple ? [multiple[0].trim()] : [])].join(' + ') };
  };
}

function byKind(kinds) {
  return (line) => {
    const hits = kinds.filter(([re]) => re.test(line));
    return hits.length === 1 ? { optId: hits[0][1] } : { optId: null, label: hits.length ? '종류 여러 개' : '종류·부위 확인' };
  };
}

export function countNeedsCheck(procedures) {
  return procedures.filter((p) => p.needsCheck).length;
}

// 포인트를 아직 정하지 못해 합계에서 빠진 시술 수
export function countNoPoints(procedures) {
  return procedures.filter((p) => p.needsCheck || p.noPoints).length;
}

// 목록에 없는 시술을 이름 그대로 등록할 때의 구분
export const CUSTOM_KINDS = {
  nurse: { label: '간호 시술', part: '간호', needsDoctor: true },
  esthetic: { label: '관리 시술', part: '관리', needsDoctor: true },
  solo: { label: '관리 단독 (원장 없음)', part: '관리', needsDoctor: false },
};

export function keepAsCustom(proc, kindId) {
  const kind = CUSTOM_KINDS[kindId];
  if (!kind) return false;
  proc.part = kind.part;
  proc.needsDoctor = kind.needsDoctor;
  proc.optionLabel = '목록 외';
  proc.needsCheck = false;
  proc.noPoints = true;
  return true;
}

// 줄에서 목록에 없는 시술로 보이는 부분만 골라냄 (수량·부위·수면 같은 말만 있으면 제외)
const NOT_PROCEDURE = /\d[\d,.]*\s*만?\s*(?:샷|라인|줄|shots?|lines?|cc|ml|유닛|단위|부위|실린지|시린지|syr|회차?|개|병|바이알|분|[uj](?![a-z]))?|수면|마취|크림|서비스|이벤트|추가|포함|얼굴|전체|풀페이스|이마|미간|눈가|볼|팔자|인중|턱|목|겨드랑이|남자|여자|진정|재생/gi;
const INFO_LINE = /No\.?\s*\d|차트|고객|성함|이름|까지|아웃|퇴실|★|희망|주의|요청|메모|특이|예약|내원|원장|담당|수납|결제|동의서|연락처|전화|생년|알레르기|progress|01\d[-\s]?\d{3,4}|\d{2,4}[-./]\d{1,2}[-./]\d/i;

function findUnlisted(line, rules) {
  return line
    .replace(/\([^)]*\)/g, ' ')
    .split(/[+,]/)
    .map((s) => s.trim())
    .filter((s) => s && !rules.some((r) => r.re.test(s)) && s.replace(NOT_PROCEDURE, '').replace(/[^가-힣a-z]/gi, '').length >= 2);
}

// '확인 필요' 시술에 직원이 고른 옵션을 확정
export function resolveProcedure(proc, optionId, catalogId = proc.catalogId) {
  const cat = PROCEDURE_CATALOG.find((c) => c.id === catalogId);
  const opt = cat?.options.find((o) => o.id === optionId);
  if (!opt) return false;
  if (!proc.memo) proc.memo = `VegaS 원문: ${proc.sourceLine}`;
  proc.catalogId = cat.id;
  proc.name = cat.name;
  proc.part = cat.part;
  proc.needsDoctor = cat.needsDoctor;
  proc.optionId = opt.id;
  proc.optionLabel = opt.label;
  proc.points = opt.points;
  proc.needsCheck = false;
  return true;
}

export function parseVegasClipboardText(rawText) {
  const result = {
    chartNo: '',
    name: '',
    outTime: '',
    requestNote: '',
    procedures: [],
  };
  if (!rawText) return result;

  const chartMatch = rawText.match(/(?:No\.?|차트(?:번호)?\s*[:#]?)\s*(\d{1,7})/i);
  if (chartMatch) result.chartNo = chartMatch[1];

  const outMatch = rawText.match(/(\d{1,2})\s*(?:시|:)\s*(\d{0,2})\s*(?:분)?\s*(?:까지|전|아웃)/);
  if (outMatch) {
    let hh = Number(outMatch[1]);
    const mm = outMatch[2] ? Number(outMatch[2]) : 0;
    if (hh >= 1 && hh <= 8) hh += 12;
    result.outTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  // pick이 null을 돌려주면 임의로 정하지 않고 '확인 필요'로 남김
  const keywordRules = [
    { re: /울쎄라/i, catId: 'lifting-ulthera', pick: byAmount(AMOUNT.shot, { 300: 'ul-300', 600: 'ul-600' }) },
    { re: /슈링크/i, catId: 'lifting-shrink', pick: byAmount(AMOUNT.shot, { 300: 'sh-300', 500: 'sh-500', 600: 'sh-600' }) },
    { re: /올리지오/i, catId: 'lifting-oligio', pick: byAmount(AMOUNT.shot, { 300: 'ol-300', 600: 'ol-600' }) },
    { re: /온다/i, catId: 'lifting-onda', pick: byAmount(AMOUNT.joule, { 40000: 'od-4', 50000: 'od-5', 100000: 'od-b10' }) },
    { re: /턱\s*보톡스/i, catId: 'botox-jaw', pick: byAmount(AMOUNT.unit, { 50: 'bj-50', 100: 'bj-100' }) },
    { re: /(?:주름|이마|미간)\s*보톡스/i, catId: 'botox-wrinkle', pick: byAmount(AMOUNT.area, { 1: 'bw-1', 2: 'bw-2', 3: 'bw-3', 4: 'bw-4', 5: 'bw-5' }) },
    { re: /벨로테로|필러/i, catId: 'filler-belotero', pick: byAmount(AMOUNT.cc, { 1: 'fb-1', 2: 'fb-2', 3: 'fb-3' }) },
    { re: /리쥬란/i, catId: 'booster-rejuran', pick: byAmount(AMOUNT.cc, { 2: 'rj-2', 4: 'rj-4' }) },
    { re: /리투오|셀르디엠/i, catId: 'booster-re2o', pick: byAmount(AMOUNT.syringe, { 1: 'r2-1', 2: 'r2-2' }) },
    { re: /토닝|클라리티|더마브이/i, catId: 'laser-toning', pick: byKind([[/피코/i, 'lt-pico'], [/듀얼/i, 'lt-dual'], [/클라리티|더마브이/i, 'lt-derma']]) },
    { re: /제모|젠맥|아포지/i, catId: 'hair-removal', pick: byKind([[/브라질리언/i, 'hr-braz'], [/인중\s*[+,/&]?\s*턱/i, 'hr-face'], [/겨드랑이|인중(?!\s*[+,/&]?\s*턱)/i, 'hr-arm']]) },
    { re: /라라필/i, catId: 'skincare', pick: () => ({ optId: 'sc-lala' }) },
    { re: /아쿠아필/i, catId: 'skincare', pick: () => ({ optId: 'sc-aqua' }) },
    { re: /크라이오/i, catId: 'skincare', pick: () => ({ optId: 'sc-cryo' }) },
    { re: /LDM/i, catId: 'skincare', pick: () => ({ optId: 'sc-ldm' }) },
    { re: /모델링/i, catId: 'skincare', pick: () => ({ optId: 'sc-model' }) },
    { re: /비타민|소노/i, catId: 'skincare', pick: () => ({ optId: 'sc-vit' }) },
  ];

  // 줄 단위로 읽어 다른 시술의 샷수·용량·수면 여부가 섞이지 않게 함
  // 번호 매긴 줄이 있으면 그 줄만 시술로 보고, 메모 줄의 시술명은 무시
  const allLines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const numbered = allLines.filter((l) => /^\d{1,2}\s*[.)](?!\d)/.test(l));
  const seen = new Set();
  for (const line of numbered.length ? numbered : allLines) {
    const t = line.replace(/^(?:\d{1,2}\s*[.)](?!\d)|[-*•])\s*/, '');
    for (const rule of keywordRules) {
      if (!rule.re.test(t)) continue;
      const cat = PROCEDURE_CATALOG.find((c) => c.id === rule.catId);
      if (!cat) continue;
      const picked = rule.pick(t);
      const opt = cat.options.find((o) => o.id === picked.optId) || null;
      const label = opt ? opt.label : picked.label;
      if (seen.has(`${cat.id}:${label}`)) continue;
      seen.add(`${cat.id}:${label}`);
      result.procedures.push({
        uid: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        catalogId: cat.id,
        optionId: opt ? opt.id : null,
        name: cat.name,
        optionLabel: label,
        part: cat.part,
        points: opt ? opt.points : 0,
        needsCheck: !opt,
        sourceLine: t.slice(0, 60),
        needsDoctor: cat.needsDoctor,
        sleep: /수면/i.test(t),
        memo: '',
        done: false,
      });
    }

    // 목록에 없는 시술은 빠뜨리지 않고 적힌 이름 그대로 '확인 필요'로 남김
    // 번호 줄은 시술로 적은 것이므로 안내 문구로 시작할 때만 건너뜀
    if (numbered.length ? /^(?:★|주의|희망|요청|메모|특이|알레르기|예약|수납|동의서)/.test(t) : INFO_LINE.test(t)) continue;
    for (const text of findUnlisted(t, keywordRules)) {
      if (seen.has(`unlisted:${text}`)) continue;
      seen.add(`unlisted:${text}`);
      result.procedures.push({
        uid: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        catalogId: null,
        optionId: null,
        name: text.slice(0, 60),
        optionLabel: '목록에 없음',
        part: '미정',
        points: 0,
        needsCheck: true,
        sourceLine: t.slice(0, 60),
        needsDoctor: true,
        sleep: /수면/i.test(t),
        memo: '',
        done: false,
      });
    }
  }

  const starLine = allLines.find((l) => l.includes('★') || l.includes('희망') || l.includes('주의'));
  if (starLine) result.requestNote = starLine.replace(/^[-*•★\s]+/, '');

  return result;
}

export function createFreshState() {
  return {
    page: 'ops', // ops | rooms | records | analytics | leave | mypage
    currentRole: '원장',
    currentUserName: '원장 A',
    currentDoctorId: 'doc-1',
    simMinutes: BASE_SIM_MINUTES,
    settings: structuredClone(DEFAULT_SETTINGS),
    doctors: structuredClone(INITIAL_DOCTORS),
    cards: createInitialCards(),
    chat: createInitialChat(),
    staffLeave: structuredClone(INITIAL_STAFF_LEAVE),
    leaveRequests: [],
    ui: {
      activeStage: 'prep',
      partFilter: '전체',
      myOnly: false,
      searchQuery: '',
      regCollapsed: false,
      chatCollapsed: false,
      editingCardId: null,
      chatBg: 'white',
      chatReplyTo: null,
      chatSearch: '',
      recordDate: '2026-12-28',
      recordSearch: '',
      leaveRoleFilter: '전체',
      hideCompletedEsthetic: false,
    },
    alerts: [],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createFreshState();
    const parsed = JSON.parse(raw);
    const fresh = createFreshState();
    return {
      ...fresh,
      ...parsed,
      settings: { ...fresh.settings, ...(parsed.settings || {}), sounds: { ...fresh.settings.sounds, ...(parsed.settings?.sounds || {}) } },
      ui: { ...fresh.ui, ...(parsed.ui || {}) },
    };
  } catch {
    return createFreshState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resetState() {
  localStorage.removeItem(STORAGE_KEY);
  return createFreshState();
}

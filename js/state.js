import {
  BASE_SIM_MINUTES,
  DEFAULT_SETTINGS,
  INITIAL_DOCTORS,
  INITIAL_STAFF_LEAVE,
  PROCEDURE_CATALOG,
  createInitialCards,
  createInitialChat,
} from './data.js';

export const APP_VERSION = 'v1.0.2';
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

  const keywordRules = [
    { re: /울쎄라/i, catId: 'lifting-ulthera', optId: (t) => /600/i.test(t) ? 'ul-600' : 'ul-300' },
    { re: /슈링크/i, catId: 'lifting-shrink', optId: (t) => /600/i.test(t) ? 'sh-600' : /500/i.test(t) ? 'sh-500' : 'sh-300' },
    { re: /올리지오/i, catId: 'lifting-oligio', optId: (t) => /600/i.test(t) ? 'ol-600' : 'ol-300' },
    { re: /온다/i, catId: 'lifting-onda', optId: (t) => /5만|5J/i.test(t) ? 'od-5' : 'od-4' },
    { re: /턱보톡스/i, catId: 'botox-jaw', optId: (t) => /100u/i.test(t) ? 'bj-100' : 'bj-50' },
    { re: /주름보톡스|이마보톡스|미간보톡스/i, catId: 'botox-wrinkle', optId: (t) => /3부위/i.test(t) ? 'bw-3' : /2부위/i.test(t) ? 'bw-2' : 'bw-1' },
    { re: /벨로테로|필러/i, catId: 'filler-belotero', optId: (t) => /2cc/i.test(t) ? 'fb-2' : /3cc/i.test(t) ? 'fb-3' : 'fb-1' },
    { re: /리쥬란/i, catId: 'booster-rejuran', optId: (t) => /4cc/i.test(t) ? 'rj-4' : 'rj-2' },
    { re: /리투오|셀르디엠/i, catId: 'booster-re2o', optId: () => 'r2-1' },
    { re: /피코토닝|토닝|클라리티|더마브이/i, catId: 'laser-toning', optId: (t) => /듀얼/i.test(t) ? 'lt-dual' : 'lt-pico' },
    { re: /제모|젠맥|아포지/i, catId: 'hair-removal', optId: (t) => /브라질리언/i.test(t) ? 'hr-braz' : 'hr-arm' },
    { re: /라라필/i, catId: 'skincare', optId: () => 'sc-lala' },
    { re: /아쿠아필/i, catId: 'skincare', optId: () => 'sc-aqua' },
    { re: /크라이오/i, catId: 'skincare', optId: () => 'sc-cryo' },
    { re: /LDM/i, catId: 'skincare', optId: () => 'sc-ldm' },
  ];

  // 줄 단위로 읽어 다른 시술의 샷수·용량·수면 여부가 섞이지 않게 함
  // 번호 매긴 줄이 있으면 그 줄만 시술로 보고, 메모 줄의 시술명은 무시
  const allLines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const numbered = allLines.filter((l) => /^\d+\s*[.)]/.test(l));
  const seen = new Set();
  for (const t of numbered.length ? numbered : allLines) {
    for (const rule of keywordRules) {
      if (!rule.re.test(t)) continue;
      const cat = PROCEDURE_CATALOG.find((c) => c.id === rule.catId);
      const opt = cat?.options.find((o) => o.id === rule.optId(t)) || cat?.options[0];
      if (!cat || !opt || seen.has(`${cat.id}:${opt.id}`)) continue;
      seen.add(`${cat.id}:${opt.id}`);
      result.procedures.push({
        uid: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        catalogId: cat.id,
        optionId: opt.id,
        name: cat.name,
        optionLabel: opt.label,
        part: cat.part,
        points: opt.points,
        needsDoctor: cat.needsDoctor,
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

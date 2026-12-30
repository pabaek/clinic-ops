import {
  BASE_SIM_MINUTES,
  CONSULT_ROOMS,
  DEFAULT_SETTINGS,
  HOLD_REASONS,
  INITIAL_COSMETICS,
  INITIAL_DEVICES,
  INITIAL_DOCTORS,
  INITIAL_PROCEDURE_CATALOG,
  INITIAL_ROOMS,
  INITIAL_STAFF_LEAVE,
  ROLE_CHAT_BG,
  ZONES,
  createInitialCalendar,
  createInitialCards,
  createInitialChat,
  createInitialManualsByRole,
  createInitialPersonalData,
  generateMonthDays,
} from './data.js?v=3.1.2';
import {
  createInitialAuthState,
  getCategoryDefaultPerms,
  getCategoryMeta,
  getLoggedInAccount,
} from './auth.js?v=3.1.2';
import { DOC_DOMAINS, activeStoreAdapter } from './store.js?v=3.1.2';

export const APP_VERSION = 'v3.1.2';
export const STORAGE_KEY = 'clinic-ops:state:v2_6';
const LEGACY_STORAGE_KEYS = ['clinic-ops:state:v2_5', 'clinic-ops:state:v2_4', 'clinic-ops:state:v2_3'];

export const STAGE_LABELS = {
  reception: '접수·상담',
  desk: '업무방',
  prep: '준비중',
  waiting: '시술대기',
  in_progress: '진행중',
  aftercare: '후관리',
  completed: '완료',
  cancelled: '취소',
};

export const PROC_STATUS_LABELS = {
  unprepared: '미준비',
  prep: '준비중',
  anesthesia: '마취중',
  waiting: '시술대기',
  in_progress: '진행중',
  completed: '완료',
};

export const RX_STATUS_LABELS = {
  none: '처방 없음',
  needed: '원장 처방 미입력',
  entered: '처방 입력됨 · 전달 대기',
  dispensed: '전달·수납 완료',
};

export function getStatusLabel(status) {
  return STAGE_LABELS[status] || PROC_STATUS_LABELS[status] || status;
}

export function getCardLocation(card) {
  return card?.location || card?.room || card?.bed || '';
}

// 직군별 권한·화면 역할 정의 (상담실장 / 코디팀 / 간호팀 / 관리팀 / 원장 / 대표원장)
export function syncStateFromAccount(state) {
  const acc = getLoggedInAccount(state);
  if (!acc || acc.status !== 'active') return null;
  if (acc.category !== 'admin') {
    const meta = getCategoryMeta(acc.category);
    state.isAdmin = false;
    state.currentRole = meta.role;
    state.currentUserName = acc.name;
    state.currentDoctorId = acc.category === 'doctor' ? (acc.linkedDoctorId || 'doc-1') : '';
    state.currentPersona = acc.category === 'doctor' ? (acc.linkedDoctorId || 'doc-1') : acc.category;
    state.ui.chatBg = ROLE_CHAT_BG[meta.role] || 'white';
  }
  return acc;
}

export function getRoleCaps(state) {
  const acc = getLoggedInAccount(state);
  const activeAcc = acc && acc.status === 'active' ? acc : null;

  // 일반 계정(비대표원장)으로 로그인한 경우: 카테고리 기본 권한 + 대표원장이 지정한 permOverrides 엄격 적용
  if (activeAcc && activeAcc.category !== 'admin') {
    const meta = getCategoryMeta(activeAcc.category);
    const isTv = Boolean(meta.readOnlyTv);
    const base = getCategoryDefaultPerms(activeAcc.category);
    const merged = isTv ? { ...base } : { ...base, ...(activeAcc.permOverrides || {}) };
    const role = meta.role;
    const isDoctor = activeAcc.category === 'doctor';
    const isCounselor = activeAcc.category === 'head_counselor' || activeAcc.category === 'counselor';
    const isCoord = activeAcc.category === 'coord';
    const isNurse = activeAcc.category === 'nurse';
    const isEsthetic = activeAcc.category === 'esthetic';
    const isClinicalSupport = isNurse || isEsthetic;

    return {
      role,
      isAdmin: false,
      isDoctor,
      isCounselor,
      isCoord,
      isNurse,
      isEsthetic,
      isClinicalSupport,
      isTvReadOnly: isTv,
      canManageAccounts: false, // 보안 불변식 #1: 대표원장 전용 고정
      canSeeAdminMaster: false,
      canSeeAnesthesiaNeglectStats: false,
      canSeeOwnDoctorPoints: isDoctor,
      canSeeAnesthesiaSafetyAlert: isClinicalSupport,
      canAddProc: !isTv,
      ...merged,
      missionSummary: isTv
        ? 'TV 현황판 전용 · 도면·대기 큐 읽기 전용'
        : `${activeAcc.name} (${meta.label}) 로그인 · 계정 권한 적용 중`,
    };
  }

  const role = state.currentRole;
  const isAdmin = Boolean(state.isAdmin);
  const isDoctor = role === '원장';
  const isCounselor = role === '상담실장';
  const isCoord = role === '코디팀';
  const isNurse = role === '간호팀';
  const isEsthetic = role === '관리팀';
  const isClinicalSupport = isNurse || isEsthetic;

  return {
    role,
    isAdmin,
    isDoctor,
    isCounselor,
    isCoord,
    isNurse,
    isEsthetic,
    isClinicalSupport,
    isTvReadOnly: false,
    canManageAccounts: isAdmin && activeAcc?.category === 'admin',
    canRegisterEdit: isCounselor || isCoord || isClinicalSupport || isDoctor,
    canOperateDesk: isCoord || isClinicalSupport || isAdmin,
    canOperatePrep: isClinicalSupport || isAdmin,
    canStartFinishProcDirect: isDoctor,
    canStartFinishProcProxy: isClinicalSupport, // 대리 조작 시 2중 확인 경고!
    canOperateAftercare: isCoord || isClinicalSupport || isAdmin,
    canAddProc: true,
    canDeleteProcInPrep: isClinicalSupport || isCoord || isCounselor || isAdmin,
    canRevertCompletedProc: isAdmin || isDoctor || isClinicalSupport,
    canRecordHomecare: !isDoctor || isAdmin,
    canSeeAllDoctorPoints: isAdmin,
    canSeeOwnDoctorPoints: isDoctor,
    canSeeAdminMaster: isAdmin,
    canEditRoomDevices: isAdmin,
    canApproveSwap: isAdmin,
    canEditCalendar: isAdmin || isCounselor,
    canApproveOt: isAdmin || isCounselor,
    canEditOthersPersonal: isAdmin || isCounselor,
    canOverrideRxLock: isCoord || isClinicalSupport || isAdmin,
    canSeeAnesthesiaNeglectStats: isAdmin && Boolean(state.settings?.showAdminAnesthesiaStats),
    canSeeAnesthesiaSafetyAlert: isClinicalSupport || isAdmin,
    canEditManuals: isAdmin,
    missionSummary: isAdmin
      ? '대표원장 · 전 구간 관제 · 계정/권한·기기 위치·전체 원장 정산·근무/OT 최종 승인'
      : isDoctor
      ? `${state.currentUserName} 시점 · 시술대기·진행중·차팅·약처방 중심`
      : isCounselor
      ? '상담실장 시점 · 시술 등록·추가상담 팝업·근무표 공지'
      : isCoord
      ? '코디팀(데스크) 시점 · 접수·업무방·후관리(수납·처방전 전달·주의사항 문자·귀가 완료)'
      : isNurse
      ? '간호팀 시점 · 준비중(콜 대기 우선) · 마취·주사마취·위치 배정 · 원장 콜'
      : '관리팀 시점 · 준비중(관리/레이저 세팅)·관리 단독 완료·후관리 진정',
  };
}

// 3개월 근무표 범위 생성 보장
export function ensureCalendarMonth(state, year, month) {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  const hasAny = Object.keys(state.calendar.days || {}).some((k) => k.startsWith(prefix));
  if (!hasAny) {
    const newDays = generateMonthDays(year, month, state.staffLeave, state.settings.clinicOpenDays || [1, 2, 3, 4, 5, 6]);
    state.calendar.days = { ...(state.calendar.days || {}), ...newDays };
  }
}

// 직군별 근무 교환 호환 그룹 (원장↔원장, 상담실장↔상담실장, 코디·간호·관리 상호 호환)
export function getCompatibleSwapRoles(role) {
  if (role === '원장') return ['원장'];
  if (role === '상담실장') return ['상담실장'];
  return ['코디팀', '간호팀', '관리팀'];
}

// 실제 막힘(초과 지연) 누적 시간 계산 (단순 체류시간이 아닌 대기·지연 누적만)
export function getCardDelayAccumulation(card, simMinutes, settings = DEFAULT_SETTINGS, caps = null) {
  const t = card.timestamps || {};
  let totalDelayMin = 0;
  let currentStageWaitMin = 0;
  let currentStageLabel = '';

  // 1) 접수 → 상담 대기
  if (t.arrivedMin != null) {
    const ref = t.consultStartMin ?? (card.stage === 'reception' ? simMinutes : null);
    if (ref != null) {
      const wait = Math.max(0, ref - t.arrivedMin);
      if (wait > 5) totalDelayMin += wait - 5;
      if (card.stage === 'reception' && t.consultStartMin == null) {
        currentStageWaitMin = wait;
        currentStageLabel = '상담 대기';
      }
    }
  }
  // 2) 상담 진행 시간 (목표 초과분만)
  if (t.consultStartMin != null) {
    const ref = t.registeredMin ?? (card.stage === 'reception' ? simMinutes : null);
    if (ref != null) {
      const dur = Math.max(0, ref - t.consultStartMin);
      const target = Number(settings.targetConsultMin) || 15;
      if (dur > target) totalDelayMin += dur - target;
      if (card.stage === 'reception' && t.consultStartMin != null) {
        currentStageWaitMin = dur;
        currentStageLabel = '상담 경과';
      }
    }
  }
  // 3) 업무방 등록 → 세안/준비 대기
  if (t.registeredMin != null) {
    const ref = t.cleansedMin ?? t.prepStartMin ?? (card.stage === 'desk' ? simMinutes : null);
    if (ref != null) {
      const wait = Math.max(0, ref - t.registeredMin);
      if (wait > 5) totalDelayMin += wait - 5;
      if (card.stage === 'desk') {
        currentStageWaitMin = wait;
        currentStageLabel = '세안 대기';
      }
    }
  }
  // 4) 원장 콜 → 시술 시작 대기
  const callDelay = getCardCallDelayMin(card, simMinutes);
  if (callDelay != null && callDelay > 0) {
    if (callDelay >= (Number(settings.slaCallToStartMin) || 5)) {
      totalDelayMin += callDelay;
    }
    if (card.stage === 'active' && card.procedures.some((p) => p.status === 'waiting')) {
      currentStageWaitMin = callDelay;
      currentStageLabel = '콜 대기';
    }
  }
  // 5) 시술 종료 → 후관리 인계 대기
  const handoverDelay = getAftercareHandoverDelayMin(card, simMinutes);
  if (handoverDelay != null && handoverDelay > 0) {
    if (handoverDelay >= (Number(settings.slaAftercareHandoverMin) || 5)) {
      totalDelayMin += handoverDelay;
    }
    if (card.stage === 'aftercare' && t.aftercareStartMin == null) {
      currentStageWaitMin = handoverDelay;
      currentStageLabel = '인계 대기';
    }
  }
  // 6) 마취 만료 초과 (대표원장 통계 ON일 때만 합산!)
  if (caps?.canSeeAnesthesiaNeglectStats) {
    const an = getAnesthesiaStatus(card, simMinutes);
    if (an.neglectMin >= (Number(settings.slaAnesthesiaNeglectMin) || 5)) {
      totalDelayMin += an.neglectMin;
    }
  }

  return {
    totalDelayMin: Math.round(totalDelayMin),
    currentStageWaitMin: Math.round(currentStageWaitMin),
    currentStageLabel,
    isDelayed: totalDelayMin >= 10,
  };
}

// 오프라인 잠금 판정 (실제 브라우저 단선 || 시뮬레이션 단선)
export function isOfflineLocked(state) {
  const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return Boolean(browserOffline || state.ui?.simOffline);
}

// 공통 감사 로그 기록 (추가 전용, 차팅 메모 원문은 기록하지 않음)
export function appendAuditLog(state, entity, summary, reason = '') {
  if (!Array.isArray(state.auditLogs)) state.auditLogs = [];
  state.auditLogs.unshift({
    id: `au-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    at: `${state.ui?.recordDate || '2026-12-29'} ${fmtMin(state.simMinutes)}`,
    by: `${state.currentUserName} (${state.isAdmin ? '대표원장' : state.currentRole})`,
    entity,
    summary: reason ? `${summary} · 사유: ${reason}` : summary,
  });
  if (state.auditLogs.length > 200) state.auditLogs = state.auditLogs.slice(0, 200);
}

// 직군별 매뉴얼 텍스트 직렬화 / 안전 파싱 (고정 ID 기준, 파싱 오류 시 게시 차단!)
export function serializeManualsToText(items) {
  const header = '# 형식: [고정ID] | 카테고리 | 시술/기기명 | 유형(고정/이동/주사) | 위치또는이동구간 | 기본 파라미터 | 한줄 설명 | 핵심 주의점';
  const rows = (items || []).map((it) => {
    const mob = it.mobility === 'fixed' ? '고정' : it.mobility === 'mobile' ? '이동' : '주사';
    const loc = it.mobility === 'fixed' ? (it.roomId || '') : (it.moveRange || it.roomId || '');
    return `[${it.id}] | ${it.category} | ${it.name} | ${mob} | ${loc} | ${it.params} | ${it.summary} | ${it.caution}`;
  });
  return [header, ...rows].join('\n');
}

export function parseManualsFromText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  const items = [];
  const errors = [];
  const seenIds = new Set();

  lines.forEach((line, i) => {
    const parts = line.split('|').map((s) => s.trim());
    if (parts.length !== 8) {
      errors.push(`${i + 1}번째 줄: 구분자(|)로 나뉜 항목은 정확히 8개여야 합니다 (현재 ${parts.length}개)`);
      return;
    }
    const idMatch = parts[0].match(/^\[([a-zA-Z0-9_-]+)\]$/);
    if (!idMatch) {
      errors.push(`${i + 1}번째 줄: 맨 앞 고정 ID([m-...]) 형식이 올바르지 않습니다`);
      return;
    }
    const id = idMatch[1];
    if (seenIds.has(id)) {
      errors.push(`${i + 1}번째 줄: 중복된 고정 ID [${id}] 입니다`);
      return;
    }
    const mobRaw = parts[3];
    if (!['고정', '이동', '주사'].includes(mobRaw)) {
      errors.push(`${i + 1}번째 줄: 유형은 '고정', '이동', '주사' 중 하나여야 합니다 (입력값: ${mobRaw || '빈값'})`);
      return;
    }
    seenIds.add(id);
    const mobility = mobRaw === '고정' ? 'fixed' : mobRaw === '이동' ? 'mobile' : 'injectable';
    const locStr = parts[4] || '';
    items.push({
      id,
      category: parts[1] || '기타',
      name: parts[2] || id,
      mobility,
      roomId: mobility === 'fixed' ? locStr : '',
      moveRange: mobility === 'fixed' ? '' : locStr,
      params: parts[5] || '',
      summary: parts[6] || '',
      caution: parts[7] || '',
    });
  });

  if (items.length === 0 && errors.length === 0) {
    errors.push('최소 1개 이상의 매뉴얼 항목이 필요합니다.');
  }
  return { items, errors };
}

export function diffManualItems(oldItems, newItems) {
  const oldMap = new Map((oldItems || []).map((x) => [x.id, x]));
  const newMap = new Map((newItems || []).map((x) => [x.id, x]));
  const changes = [];
  for (const [id, n] of newMap.entries()) {
    const o = oldMap.get(id);
    if (!o) {
      changes.push({ type: 'added', id, name: n.name, detail: `${n.params}` });
    } else {
      const diffs = [];
      for (const k of ['category', 'name', 'mobility', 'roomId', 'moveRange', 'params', 'summary', 'caution']) {
        if (String(o[k] || '') !== String(n[k] || '')) {
          diffs.push(`${k}: "${o[k] || ''}" → "${n[k] || ''}"`);
        }
      }
      if (diffs.length) changes.push({ type: 'modified', id, name: n.name, detail: diffs.join(' / ') });
    }
  }
  for (const [id, o] of oldMap.entries()) {
    if (!newMap.has(id)) changes.push({ type: 'removed', id, name: o.name, detail: '항목 삭제됨' });
  }
  return changes;
}

// 일별 예약자 수 기반 추천 근무 인원 산정
export function getRecommendedStaffCount(reservations, settings = DEFAULT_SETTINGS) {
  const res = Number(reservations) || 0;
  if (res <= 0) return 0;
  const ratio = Math.max(2, Number(settings?.reservationsPerStaff) || 6);
  return Math.max(5, Math.ceil(res / ratio));
}

// Web Audio API gentle clinical chimes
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
      desk: [523.25, 659.25],
      prep: [880, 659.25, 880],
      waiting: [587.33, 783.99, 987.77],
      in_progress: [659.25, 783.99],
      aftercare: [523.25, 783.99],
      completed: [523.25, 659.25, 783.99],
      chat: [698.46],
    };
    const freqs = patterns[channel] || [660];
    freqs.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = channel === 'prep' ? 'triangle' : 'sine';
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
    // ignore autoplay restriction
  }
}

export function fmtMin(min) {
  if (min === null || min === undefined || Number.isNaN(min)) return '-';
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function fmtPrice(won) {
  if (!won) return '문의';
  return `${Number(won).toLocaleString('ko-KR')}원`;
}

export function parseTimeStr(str) {
  if (!str || !str.includes(':')) return null;
  const [h, m] = str.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function calcLunchEnd(startStr, settings) {
  const start = parseTimeStr(startStr);
  if (start === null) return '';
  const dur = settings?.isHolidayToday ? (Number(settings.lunchHolidayMin) || 30) : (Number(settings.lunchWeekdayMin) || 60);
  return fmtMin(start + dur);
}

export function isDoctorBlockedForCall(doc) {
  return Boolean(doc?.onActualLunch);
}

export function isDoctorPlanLunchNow(doc, simMinutes) {
  const s = parseTimeStr(doc?.lunchPlanStart);
  const e = parseTimeStr(doc?.lunchPlanEnd);
  if (s === null || e === null) return false;
  return simMinutes >= s && simMinutes < e;
}

export function getDoctorById(doctors, id) {
  return doctors.find((d) => d.id === id) || null;
}

export function sortProceduresByFlow(procs) {
  return [...procs].sort((a, b) => (a.flowOrder ?? 99) - (b.flowOrder ?? 99));
}

export function activeProcs(card) {
  return (card?.procedures || []).filter((p) => !p.deleted && p.disposition !== 'deferred' && p.disposition !== 'partial_cancel');
}

export function getCardDispositions(card) {
  return (card?.procedures || []).filter((p) => !p.deleted && (p.disposition === 'deferred' || p.disposition === 'partial_cancel'));
}

export function isCardSedationVisible(card, settings) {
  const hasSedationProc = (card?.procedures || []).some((p) => !p.deleted && p.sleep);
  return Boolean(settings?.enableSedation || card?.sedation?.enabled || hasSedationProc);
}

// 처방전 때문에 실제 귀가가 막혀 있는 긴급 상태 판정 (후관리 진정·마무리 완료 이후)
export function isRxUrgentBlocker(card) {
  return Boolean(card && card.prescriptionStatus === 'needed' && card.stage === 'aftercare' && card.aftercareChecks?.soothing);
}

export function getCardPartType(card) {
  const parts = new Set(activeProcs(card).map((p) => p.part));
  if (parts.has('간호') && parts.has('관리')) return 'combo';
  if (parts.has('관리')) return 'esthetic';
  return 'nurse';
}

export function getCardPoints(card, { completedOnly = false } = {}) {
  const procs = activeProcs(card);
  const list = completedOnly ? procs.filter((p) => p.status === 'completed') : procs;
  return Math.round(list.reduce((s, p) => s + (p.needsCheck || p.noPoints ? 0 : Number(p.points) || 0), 0) * 100) / 100;
}

export function hasUnfinishedProcs(card) {
  const procs = activeProcs(card);
  return procs.length > 0 && procs.some((p) => p.status !== 'completed');
}

export function hasInProgressProc(card) {
  return activeProcs(card).some((p) => p.status === 'in_progress');
}

export function getCardStageBadge(card) {
  if (card.stage !== 'active') return STAGE_LABELS[card.stage] || card.stage;
  const procs = activeProcs(card);
  if (procs.some((p) => p.status === 'in_progress')) return '진행중';
  if (procs.some((p) => p.status === 'waiting')) return '시술대기';
  return '준비중';
}

export function cardMatchesTab(card, tabId) {
  if (['reception', 'desk', 'aftercare', 'completed', 'cancelled'].includes(tabId)) {
    return card.stage === tabId;
  }
  if (card.stage !== 'active') return false;
  const procs = activeProcs(card);
  if (tabId === 'prep') {
    return procs.some((p) => ['unprepared', 'prep', 'anesthesia'].includes(p.status));
  }
  if (tabId === 'waiting') {
    return procs.some((p) => p.status === 'waiting');
  }
  if (tabId === 'in_progress') {
    return procs.some((p) => p.status === 'in_progress');
  }
  return false;
}

export function isCardMine(card, doctorId) {
  if (!doctorId) return false;
  return (
    card.designatedDoctorId === doctorId ||
    card.lastDoctorId === doctorId ||
    activeProcs(card).some((p) => p.doctorId === doctorId)
  );
}

export function syncCardStageAfterProcChange(card, simMinutes) {
  if (card.stage === 'cancelled') return;
  const unfinished = hasUnfinishedProcs(card);
  if (unfinished) {
    if (card.stage === 'aftercare' || card.stage === 'completed') {
      card.stage = 'active';
      card.timestamps.aftercareStartMin = null;
      card.timestamps.aftercareAutoStarted = false;
      card.timestamps.completedMin = null;
      card.aftercareChecks = { soothing: false, prescription: false, payment: false, smsSent: false };
      if (card.sedation?.dischargeApprovedBy) {
        card.sedation.dischargeApprovedBy = '';
        card.sedation.dischargeApprovedAt = '';
      }
    }
    return;
  }
  if (card.stage === 'active' || card.stage === 'desk') {
    card.stage = 'aftercare';
    card.timestamps.allProcEndMin = simMinutes;
    card.timestamps.procEndMin = simMinutes;
    if (card.timestamps.aftercareStartMin == null) {
      card.timestamps.aftercareStartMin = null;
    }
  }
}

// 수면마취 퇴실 안전 조건 통합 판정 (승인 버튼 · 귀가 완료 잠금 양쪽 공통 사용)
export function getSedationSafetyStatus(card, simMinutes) {
  const active = activeProcs(card).some((p) => p.sleep) || Boolean(card?.sedation?.enabled);
  if (!active) {
    return { active: false, checksComplete: true, recoveryReady: true, canApproveDischarge: true, dischargeComplete: true, missing: [] };
  }
  const sd = card.sedation || {};
  const recMin = Number(sd.recoveryMin) || 30;
  const elapsed = sd.recoveryStartMin != null ? Math.max(0, simMinutes - sd.recoveryStartMin) : null;
  const missing = [];
  if (!sd.fastingChecked) missing.push('금식 확인');
  if (!sd.consentChecked) missing.push('수면 동의서');
  if (!sd.guardianChecked) missing.push('보호자·귀가 확인');
  const checksComplete = missing.length === 0;
  const recoveryReady = elapsed != null && elapsed >= recMin;
  if (elapsed == null) missing.push('회복실 타이머 시작');
  else if (!recoveryReady) missing.push(`회복실 ${recMin - elapsed}분 남음`);
  const canApproveDischarge = card.stage === 'aftercare' && checksComplete && recoveryReady;
  const dischargeComplete = canApproveDischarge && Boolean(sd.dischargeApprovedBy);
  if (!sd.dischargeApprovedBy) missing.push('수면 의료진 퇴실 승인');
  return { active: true, checksComplete, recoveryReady, elapsed, recMin, canApproveDischarge, dischargeComplete, missing };
}

// 마취 진행/만료 + 콜 이후 경과시간(sinceEndMin) 지속 추적 + 부위 + 주사 마취
export function getAnesthesiaStatus(card, simMinutes) {
  const a = card.anesthesia;
  const area = a?.area || '';
  const injection = Boolean(a?.injection);
  if (!a || !a.durationMin || a.startMin === null) {
    return { state: 'none', remainMin: 0, neglectMin: 0, endMin: null, sinceEndMin: null, area, injection };
  }
  const endMin = a.startMin + a.durationMin;
  if (a.endPointMin !== null && a.endPointMin !== undefined) {
    const neglect = Math.max(0, a.endPointMin - endMin);
    const sinceEndMin = Math.max(0, simMinutes - a.endPointMin);
    return { state: 'finished', remainMin: 0, neglectMin: neglect, endMin, sinceEndMin, area, injection };
  }
  if (!a.active) {
    return { state: 'none', remainMin: 0, neglectMin: 0, endMin: null, sinceEndMin: null, area, injection };
  }
  const diff = endMin - simMinutes;
  if (diff > 0) {
    return { state: 'running', remainMin: diff, neglectMin: 0, endMin, sinceEndMin: null, area, injection };
  }
  return { state: 'expired', remainMin: 0, neglectMin: Math.abs(diff), endMin, sinceEndMin: null, area, injection };
}

// 간호팀 준비중 3단 우선순위 판정:
// 1) urgent: 보류 복귀 || 마취 완료(제거 필요) || 준비완료 후 기준 시간 이상 콜 미실시 지연
// 2) ready: 준비 항목·위치 모두 완료 → 원장님 콜 대기
// 3) preparing: 세안/동의서/약물/마취 진행 중
export function getPrepPriorityInfo(card, simMinutes, settings = DEFAULT_SETTINGS) {
  const an = getAnesthesiaStatus(card, simMinutes);
  const loc = getCardLocation(card);
  const procs = activeProcs(card);
  const missing = [];
  if (!card.prepChecks?.cleansed) missing.push('세안');
  if (!card.prepChecks?.medReady) missing.push('약물·장비');
  if (!card.prepChecks?.consentSigned) missing.push('동의서');
  if (!loc) missing.push('위치 배정');
  if (an.state === 'running') missing.push(`마취 ${an.remainMin}분 남음`);

  const urgentHoldProcs = procs.filter((p) => p.status !== 'completed' && p.holdUrgent);
  const hasDoctorPrep = procs.some((p) => ['prep', 'anesthesia', 'unprepared'].includes(p.status) && p.needsDoctor);
  const isReady = hasDoctorPrep && Boolean(loc) && missing.length === 0;
  const readyRefMin = card.timestamps?.prepReadyMin ?? null;
  const readyWaitMin = isReady && readyRefMin != null ? Math.max(0, simMinutes - readyRefMin) : 0;
  const readyDelayed = isReady && readyWaitMin >= (Number(settings?.slaCallToStartMin) || 5);

  const isUrgent = urgentHoldProcs.length > 0 || an.state === 'expired' || readyDelayed;
  const tier = isUrgent ? 'urgent' : isReady ? 'ready' : 'preparing';

  return { tier, isUrgent, isReady, readyWaitMin, isCallReady: isUrgent || isReady, missing, urgentHoldProcs, an };
}

export function getCardCallDelayMin(card, simMinutes) {
  const procs = activeProcs(card);
  const waitingProcs = procs.filter((p) => p.status === 'waiting' && p.calledMin != null);
  if (waitingProcs.length) {
    return Math.max(...waitingProcs.map((p) => Math.max(0, simMinutes - p.calledMin)));
  }
  const startedProcs = procs.filter((p) => p.calledMin != null && p.startMin != null);
  if (startedProcs.length) {
    return Math.max(...startedProcs.map((p) => Math.max(0, p.startMin - p.calledMin)));
  }
  return null;
}

export function getAftercareHandoverDelayMin(card, simMinutes) {
  const endMin = card.timestamps?.allProcEndMin ?? card.timestamps?.procEndMin;
  if (endMin == null) return null;
  if (card.timestamps?.aftercareStartMin != null) {
    return Math.max(0, card.timestamps.aftercareStartMin - endMin);
  }
  if (card.stage === 'aftercare') {
    return Math.max(0, simMinutes - endMin);
  }
  return null;
}

export function getOuttimeRemainMin(card, simMinutes) {
  const outMin = parseTimeStr(card.outTime);
  if (outMin === null) return null;
  const endRef = card.timestamps?.completedMin ?? simMinutes;
  return outMin - endRef;
}

// 아웃타임 개별 동적 경고 계산 (남은 시술 예상시간/포인트 + 후관리 버퍼 기반, 중복 시 높은 단계 1개만)
export function getOuttimeRisk(card, simMinutes, settings = DEFAULT_SETTINGS) {
  const remainMin = getOuttimeRemainMin(card, simMinutes);
  if (remainMin === null || card.stage === 'completed' || card.stage === 'cancelled') {
    return { level: 'none', remainMin, neededMin: 0, label: card.outTime || '아웃타임', reason: '' };
  }

  if (remainMin < 0) {
    return {
      level: 'danger',
      remainMin,
      neededMin: 0,
      label: `${card.outTime} (${Math.abs(remainMin)}분 초과)`,
      reason: `희망 퇴실 ${Math.abs(remainMin)}분 초과`,
    };
  }

  const label = `${card.outTime} (${remainMin}m)`;

  // 후관리 단계: 마무리·귀가만 남았으므로 10분 전 주의 / 5분 전 경고
  if (card.stage === 'aftercare') {
    if (remainMin <= 5) return { level: 'danger', remainMin, neededMin: 5, label, reason: `마무리 단계 · 퇴실 ${remainMin}분 전` };
    if (remainMin <= 10) return { level: 'warn', remainMin, neededMin: 10, label, reason: `마무리 단계 · 퇴실 ${remainMin}분 전` };
    return { level: 'ok', remainMin, neededMin: 10, label, reason: '' };
  }

  // 시술 미완료 단계: 진행중 마취 잔여시간(1회) + 남은 시술 예상시간(또는 포인트 환산) 합 + 후관리 버퍼
  const unfinished = activeProcs(card).filter((p) => p.status !== 'completed');
  const ptToMin = Number(settings?.outtimePointsToMin) || 3;
  const an = getAnesthesiaStatus(card, simMinutes);
  const anestRemainMin = an.state === 'running' ? an.remainMin : 0;
  let estRemainProcMin = 0;
  let uncalculable = false;

  for (const p of unfinished) {
    const baseEst = Number(p.expectedMin) || (Number(p.points) > 0 ? Math.round(Number(p.points) * ptToMin) : 0);
    if (baseEst <= 0) {
      uncalculable = true;
      continue;
    }
    if (p.status === 'in_progress' && p.startMin != null) {
      const elapsed = Math.max(0, simMinutes - p.startMin);
      estRemainProcMin += Math.max(2, baseEst - elapsed);
    } else {
      estRemainProcMin += baseEst;
    }
  }

  const buffer = Number(settings?.outtimeAftercareBufferMin) || 10;
  const neededMin = anestRemainMin + estRemainProcMin + buffer;
  const slack = remainMin - neededMin;

  if (uncalculable && estRemainProcMin === 0) {
    return {
      level: remainMin <= 15 ? 'warn' : 'ok',
      remainMin,
      neededMin: 0,
      label,
      reason: remainMin <= 15 ? `잔여 소요 산정불가 · ${remainMin}분 남음` : '',
    };
  }

  if (slack <= 0) {
    return {
      level: 'danger',
      remainMin,
      neededMin,
      label,
      reason: `잔여 시술·마무리 약 ${neededMin}분 필요 vs 여유 ${remainMin}분 — 즉시 진행 필요`,
    };
  }
  if (slack <= 10) {
    return {
      level: 'warn',
      remainMin,
      neededMin,
      label,
      reason: `잔여 약 ${neededMin}분 필요 · 여유 ${remainMin}분 (임박)`,
    };
  }
  return { level: 'ok', remainMin, neededMin, label, reason: '' };
}

export function getCardWaterfall(card, simMinutes, settings = DEFAULT_SETTINGS, doctors = []) {
  const t = card.timestamps || {};
  const endMin = t.completedMin ?? simMinutes;
  const startRef = t.arrivedMin ?? t.registeredMin ?? endMin;
  const totalMin = Math.max(1, endMin - startRef);

  const segs = [];
  const push = (label, min, kind, timeRange = '') => {
    if (min > 0) segs.push({ label, min: Math.round(min), kind, timeRange });
  };

  if (t.arrivedMin != null && t.consultStartMin != null) {
    push('접수→상담 대기', Math.max(0, t.consultStartMin - t.arrivedMin), 'wait', `${fmtMin(t.arrivedMin)}~${fmtMin(t.consultStartMin)}`);
  }
  if (t.consultStartMin != null && t.registeredMin != null) {
    push('상담·수납', Math.max(0, t.registeredMin - t.consultStartMin), 'care', `${fmtMin(t.consultStartMin)}~${fmtMin(t.registeredMin)}`);
  }
  if (t.registeredMin != null && (t.cleansedMin ?? t.prepStartMin) != null) {
    const prepRef = t.cleansedMin ?? t.prepStartMin;
    push('등록→세안·준비 대기', Math.max(0, prepRef - t.registeredMin), 'wait', `${fmtMin(t.registeredMin)}~${fmtMin(prepRef)}`);
  }

  const a = card.anesthesia;
  if (a && a.startMin != null && a.durationMin > 0) {
    const aEnd = a.startMin + a.durationMin;
    const finishRef = a.endPointMin ?? (a.active ? simMinutes : aEnd);
    const activeDur = Math.min(a.durationMin, Math.max(0, finishRef - a.startMin));
    const neglect = Math.max(0, finishRef - aEnd);
    const anestMeta = [a.area, a.injection ? '주사마취' : ''].filter(Boolean).join('·');
    push(anestMeta ? `마취 도포 (${anestMeta})` : '마취 도포', activeDur, 'care', `${fmtMin(a.startMin)}~${fmtMin(Math.min(finishRef, aEnd))}`);
    if (neglect > 0) push('마취 만료→콜 초과', neglect, 'neglect', `${fmtMin(aEnd)}~${fmtMin(finishRef)}`);
  }

  const callDelay = getCardCallDelayMin(card, simMinutes);
  if (callDelay != null && callDelay > 0) {
    push('원장 콜→시술 시작 대기', callDelay, callDelay >= settings.slaCallToStartMin ? 'neglect' : 'wait');
  }

  const startedProcs = activeProcs(card)
    .filter((p) => p.startMin != null)
    .sort((x, y) => x.startMin - y.startMin);
  if (startedProcs.length > 0) {
    for (const p of startedProcs) {
      const pEnd = p.endMin ?? (p.status === 'in_progress' ? simMinutes : p.startMin);
      const dur = Math.max(0, pEnd - p.startMin);
      if (dur <= 0) continue;
      const isEsthetic = p.needsDoctor === false || p.part === '관리';
      const kindWord = isEsthetic ? '관리' : '시술';
      const docName = p.doctorId ? (doctors.find((d) => d.id === p.doctorId)?.name || '') : '';
      const procTitle = p.optionLabel ? `${p.name} ${p.optionLabel}` : p.name;
      const detail = [procTitle, docName].filter(Boolean).join(' · ');
      push(`${kindWord} (${detail})`, dur, 'care', `${fmtMin(p.startMin)}~${fmtMin(pEnd)}`);
    }
  }

  const handoverDelay = getAftercareHandoverDelayMin(card, simMinutes);
  if (handoverDelay != null && handoverDelay > 0) {
    push('시술종료→후관리 인계 대기', handoverDelay, handoverDelay >= settings.slaAftercareHandoverMin ? 'neglect' : 'wait');
  }

  if (t.aftercareStartMin != null) {
    const acEnd = t.completedMin ?? (card.stage === 'aftercare' ? simMinutes : t.aftercareStartMin);
    const acSteps = [];
    if (card.aftercareChecks?.soothing) acSteps.push('진정·마무리');
    if (card.aftercareChecks?.payment) acSteps.push('수납');
    if (card.aftercareChecks?.smsSent) acSteps.push('안내문자');
    const acLabel = acSteps.length > 0 ? `후관리·귀가 (${acSteps.join('·')})` : '후관리·귀가 안내';
    push(acLabel, Math.max(0, acEnd - t.aftercareStartMin), 'care', `${fmtMin(t.aftercareStartMin)}~${fmtMin(acEnd)}`);
  }

  const careMin = segs.filter((s) => s.kind === 'care').reduce((a, b) => a + b.min, 0);
  const waitMin = segs.filter((s) => s.kind === 'wait').reduce((a, b) => a + b.min, 0);
  const neglectMin = segs.filter((s) => s.kind === 'neglect').reduce((a, b) => a + b.min, 0);

  return { totalMin, careMin, waitMin, neglectMin, segs };
}

// 스마트 시간 파서 (1630, 430, 4시반, 오후 2시 30분, +1시간, 90분 후 등 자유 형식 → HH:MM)
export function parseSmartTimeInput(raw, simMinutes = 810) {
  const s = String(raw || '').trim();
  if (!s) return null;

  const formatOut = (totalMin, inferredPm = false) => {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
    const hh = Math.floor(clamped / 60);
    const mm = clamped % 60;
    const hhmm = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    const ampm = hh < 12 ? '오전' : '오후';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    const kr = mm === 0 ? `${ampm} ${h12}시` : mm === 30 ? `${ampm} ${h12}시 반` : `${ampm} ${h12}시 ${mm}분`;
    const diff = clamped - simMinutes;
    const diffTxt =
      diff > 0
        ? (diff >= 60 ? `${Math.floor(diff / 60)}시간${diff % 60 ? ` ${diff % 60}분` : ''} 남음` : `${diff}분 남음`)
        : diff === 0
        ? '현재 시각'
        : `${Math.abs(diff)}분 이전`;
    return { hhmm, minutes: clamped, kr, diff, note: `${kr} · ${diffTxt}${inferredPm ? ' (오후 자동)' : ''}` };
  };

  // 1) 상대 시간: +30분, +1시간, +1시간30분, 1시간 반 뒤, 90분 후
  const relMatch = s.match(/^(?:\+\s*)?(?:(\d+(?:\.\d+)?)\s*시간\s*(?:(반)|(\d{1,2})\s*분?)?|(\d{1,3})\s*분?)\s*(?:뒤|후)?$/);
  if (relMatch && (s.startsWith('+') || /시간|뒤|후/.test(s))) {
    let addMin = 0;
    if (relMatch[1]) {
      addMin += Math.round(parseFloat(relMatch[1]) * 60);
      if (relMatch[2]) addMin += 30;
      else if (relMatch[3]) addMin += parseInt(relMatch[3], 10);
    } else if (relMatch[4]) {
      addMin += parseInt(relMatch[4], 10);
    }
    if (addMin > 0 && addMin <= 720) {
      return formatOut(simMinutes + addMin, false);
    }
  }

  const hasAm = /오전|아침|새벽|am/i.test(s);
  const hasPm = /오후|저녁|밤|pm/i.test(s);
  const cleaned = s
    .replace(/오전|아침|새벽|오후|저녁|밤|am|pm|까지|전|쯤|정도|경/gi, ' ')
    .trim();

  let hh = null;
  let mm = 0;

  // 2) 한글 시/분: 2시 반, 4시 30분, 16시, 3시15
  const krMatch = cleaned.match(/^(\d{1,2})\s*시(?:\s*(반)|(?:\s*(\d{1,2})\s*분?))?$/);
  if (krMatch) {
    hh = parseInt(krMatch[1], 10);
    mm = krMatch[2] ? 30 : krMatch[3] ? parseInt(krMatch[3], 10) : 0;
  }

  // 3) 콜론/점/공백 구분: 16:30, 4.30, 14 20
  if (hh === null) {
    const sepMatch = cleaned.match(/^(\d{1,2})\s*[:.\-\s]\s*(\d{1,2})$/);
    if (sepMatch) {
      hh = parseInt(sepMatch[1], 10);
      mm = parseInt(sepMatch[2], 10);
    }
  }

  // 4) 순수 숫자: 1630, 430, 16, 5
  if (hh === null) {
    const digits = cleaned.replace(/\s+/g, '');
    if (/^\d{4}$/.test(digits)) {
      hh = parseInt(digits.slice(0, 2), 10);
      mm = parseInt(digits.slice(2, 4), 10);
    } else if (/^\d{3}$/.test(digits)) {
      hh = parseInt(digits.slice(0, 1), 10);
      mm = parseInt(digits.slice(1, 3), 10);
    } else if (/^\d{1,2}$/.test(digits)) {
      hh = parseInt(digits, 10);
      mm = 0;
    }
  }

  if (hh === null || Number.isNaN(hh) || Number.isNaN(mm) || mm < 0 || mm > 59) return null;

  let inferredPm = false;
  if (hasPm && hh >= 1 && hh <= 11) {
    hh += 12;
  } else if (hasAm && hh === 12) {
    hh = 0;
  } else if (!hasAm && !hasPm && hh >= 1 && hh <= 8) {
    // 병원 진료시간(09~22시) 기준 1~8시는 오후로 자동 해석
    hh += 12;
    inferredPm = true;
  }

  if (hh < 0 || hh > 23) return null;
  return formatOut(hh * 60 + mm, inferredPm);
}

const CHOSUNG_LIST = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

function toChosung(str) {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSUNG_LIST[Math.floor((code - 0xac00) / 588)];
    } else {
      out += str[i];
    }
  }
  return out;
}

// 초고속 로컬 시술·옵션 검색 (부분일치 + 다중 키워드 + 한글 초성 지원, 1,000건 이상도 <1ms)
export function searchCatalogOptions(catalog, query = '', categoryFilter = '', limit = 50) {
  const qRaw = String(query || '').trim().toLowerCase();
  const tokens = qRaw ? qRaw.split(/\s+/).filter(Boolean) : [];
  const catFilter = String(categoryFilter || '').trim();

  const matched = [];
  for (const cat of catalog || []) {
    if (catFilter && cat.category !== catFilter) continue;
    for (const opt of cat.options || []) {
      if (tokens.length > 0) {
        const hay = `${cat.category} ${cat.name} ${opt.label} ${cat.part} ${cat.targetZone}`.toLowerCase();
        const hayCho = toChosung(hay);
        let ok = true;
        for (const tk of tokens) {
          if (!hay.includes(tk) && !hayCho.includes(tk)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      }
      matched.push({
        key: `${cat.id}|${opt.id}`,
        catId: cat.id,
        optId: opt.id,
        category: cat.category,
        name: cat.name,
        label: opt.label,
        points: opt.points,
        price: opt.price || 0,
        part: cat.part,
        targetZone: cat.targetZone,
      });
    }
  }
  return { items: matched.slice(0, limit), totalCount: matched.length };
}

export function maskPatientName(name, enabled = true) {
  const s = String(name || '').trim();
  if (!enabled || !s) return s;
  if (/^고객\s*\d+/.test(s)) return s;
  if (s.length === 2) return `${s[0]}*`;
  if (s.length >= 3) return `${s[0]}${'*'.repeat(s.length - 2)}${s[s.length - 1]}`;
  return s;
}

export function getHeaderLiveSummary(state) {
  const active = (state.cards || []).filter((c) => c.stage === 'active' || c.stage === 'desk' || c.stage === 'reception');
  const waitingCount = active.filter((c) => activeProcs(c).some((p) => p.status === 'waiting')).length;
  let delayedCount = 0;
  let unassignedCount = 0;
  for (const c of active) {
    const outRisk = getOuttimeRisk(c, state.simMinutes, state.settings);
    const callDelay = getCardCallDelayMin(c, state.simMinutes);
    const an = getAnesthesiaStatus(c, state.simMinutes);
    if (outRisk.level === 'danger' || (callDelay != null && callDelay >= state.settings.slaCallToStartMin) || an.state === 'expired') {
      delayedCount += 1;
    }
    if (c.stage === 'active' && !getCardLocation(c)) unassignedCount += 1;
  }
  const devStats = getDeviceQueueStats(state);
  const conflictCount = devStats.filter((d) => d.hasConflict).length;
  return { waitingCount, delayedCount, unassignedCount, conflictCount };
}

export function getQuickOuttimePresets(simMinutes = 810) {
  const toHhmm = (m) => {
    const c = Math.max(0, Math.min(23 * 60 + 55, m));
    return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
  };
  const round5 = (m) => Math.ceil(m / 5) * 5;
  const relative = [
    { label: '+30분', hhmm: toHhmm(round5(simMinutes + 30)) },
    { label: '+1시간', hhmm: toHhmm(round5(simMinutes + 60)) },
    { label: '+1시간30분', hhmm: toHhmm(round5(simMinutes + 90)) },
    { label: '+2시간', hhmm: toHhmm(round5(simMinutes + 120)) },
  ];
  const nextHalf = Math.ceil((simMinutes + 15) / 30) * 30;
  const slots = [0, 30, 60, 90]
    .map((offset) => nextHalf + offset)
    .filter((m) => m <= 22 * 60)
    .map((m) => ({ label: toHhmm(m), hhmm: toHhmm(m) }));
  return { relative, slots };
}

export function getZoneFlowAndLoad(state) {
  const rooms = state.rooms || INITIAL_ROOMS;
  const s = state.settings;
  const win = Number(s.loadWindowMin) || 10;
  const wIn = Number(s.loadWeightIn) ?? 0.5;
  const wOut = Number(s.loadWeightOut) ?? 0.5;

  const activeCards = state.cards.filter((c) => c.stage === 'active' || c.stage === 'aftercare');
  const roomToZone = (roomId) => rooms.find((r) => r.id === roomId)?.zone || null;

  const zoneStats = {};
  for (const z of ZONES) {
    const zRooms = rooms.filter((r) => r.zone === z);
    zoneStats[z] = { zone: z, totalRooms: Math.max(1, zRooms.length), A: 0, B: 0, C: 0, curPct: 0, predPct: 0 };
  }

  const pairMap = {
    '레이저실|시술실': { a: '레이저실', b: '시술실', aToB: 0, bToA: 0 },
    '레이저실|관리실': { a: '레이저실', b: '관리실', aToB: 0, bToA: 0 },
    '시술실|관리실': { a: '시술실', b: '관리실', aToB: 0, bToA: 0 },
  };
  const addFlow = (fromZ, toZ) => {
    if (!fromZ || !toZ || fromZ === toZ) return;
    if (pairMap[`${fromZ}|${toZ}`]) pairMap[`${fromZ}|${toZ}`].aToB += 1;
    else if (pairMap[`${toZ}|${fromZ}`]) pairMap[`${toZ}|${fromZ}`].bToA += 1;
  };

  const cardNextZone = {};

  for (const card of activeCards) {
    const curRoomId = getCardLocation(card);
    const curZone = roomToZone(curRoomId);
    if (curZone && zoneStats[curZone]) zoneStats[curZone].A += 1;

    const unfinished = card.procedures.filter((p) => p.status !== 'completed');
    const inProg = unfinished.find((p) => p.status === 'in_progress');
    const nextProc = inProg
      ? unfinished.find((p) => p.uid !== inProg.uid)
      : unfinished.find((p) => p.targetZone && p.targetZone !== curZone) || unfinished[0];

    let nextZone = nextProc?.targetZone || (card.stage === 'active' && curZone !== '관리실' ? '관리실' : null);
    if (nextZone === curZone) nextZone = null;
    cardNextZone[card.id] = nextZone;

    let movingSoon = false;
    const an = getAnesthesiaStatus(card, state.simMinutes);
    if (an.state === 'expired' || (an.state === 'running' && an.remainMin <= win)) {
      movingSoon = true;
    } else if (inProg && inProg.startMin != null) {
      const rem = (inProg.startMin + (inProg.expectedMin || 15)) - state.simMinutes;
      if (rem <= win) movingSoon = true;
    } else if (card.stage === 'aftercare') {
      movingSoon = true;
    }

    if (movingSoon && curZone && zoneStats[curZone]) zoneStats[curZone].C += 1;
    if (nextZone && zoneStats[nextZone]) {
      if (movingSoon || unfinished.some((p) => p.status === 'waiting')) zoneStats[nextZone].B += 1;
      addFlow(curZone, nextZone);
    }
  }

  for (const z of ZONES) {
    const st = zoneStats[z];
    st.curPct = Math.round((st.A / st.totalRooms) * 100);
    const predOcc = Math.max(0, st.A + wIn * st.B - wOut * st.C);
    st.predOcc = Math.round(predOcc * 10) / 10;
    st.predPct = Math.round((predOcc / st.totalRooms) * 100);
  }

  return { zoneStats, flowPairs: Object.values(pairMap), pairMap, cardNextZone };
}

// 원내 프론트 구역(라운지 대기 · 로비 데스크 · 상담실 1~5) 실시간 집계 — 원내 모든 고객 누락 없이 위치 파악
export function getFrontAreaStatus(state) {
  const targetConsult = Number(state.settings?.targetConsultMin) || 15;
  const inClinicCards = state.cards.filter((c) => c.stage !== 'completed' && c.stage !== 'cancelled');
  const consultByRoom = new Map();
  const lobbyConsultWait = [];
  const lobbyPrepWait = [];
  const deskCheckoutWait = [];

  for (const c of inClinicCards) {
    if (c.stage === 'reception') {
      if (c.consultRoom) {
        const start = c.timestamps?.consultStartMin ?? c.timestamps?.arrivedMin ?? state.simMinutes;
        const elapsedMin = Math.max(0, state.simMinutes - start);
        consultByRoom.set(c.consultRoom, {
          card: c,
          counselorName: c.counselorName || '상담실장',
          elapsedMin,
          isOverTarget: elapsedMin > targetConsult,
        });
      } else {
        const arrived = c.timestamps?.arrivedMin ?? c.timestamps?.registeredMin ?? state.simMinutes;
        lobbyConsultWait.push({ card: c, waitMin: Math.max(0, state.simMinutes - arrived) });
      }
      continue;
    }

    if (c.stage === 'desk') {
      const ref = c.timestamps?.registeredMin ?? c.timestamps?.arrivedMin ?? state.simMinutes;
      lobbyPrepWait.push({ card: c, waitMin: Math.max(0, state.simMinutes - ref), label: '세안·준비 대기' });
      continue;
    }

    if (c.stage === 'active' && !getCardLocation(c)) {
      const ref = c.timestamps?.prepStartMin ?? c.timestamps?.registeredMin ?? state.simMinutes;
      lobbyPrepWait.push({ card: c, waitMin: Math.max(0, state.simMinutes - ref), label: '배정 대기' });
      continue;
    }

    if (c.stage === 'aftercare') {
      const needsDesk =
        !getCardLocation(c) ||
        c.prescriptionStatus === 'needed' ||
        c.prescriptionStatus === 'entered' ||
        c.postPayPending;
      if (needsDesk) {
        deskCheckoutWait.push({
          card: c,
          reason:
            c.prescriptionStatus === 'needed'
              ? '처방 미입력'
              : c.prescriptionStatus === 'entered'
              ? '처방전 전달'
              : c.postPayPending
              ? '후수납 대기'
              : '귀가 대기',
        });
      }
    }
  }

  const consultTotal = CONSULT_ROOMS.length;
  const consultOccupied = consultByRoom.size;
  const consultPct = consultTotal ? Math.round((consultOccupied / consultTotal) * 100) : 0;
  const unassignedAftercare = deskCheckoutWait.filter((x) => !getCardLocation(x.card));
  const lobbyTotalCount = lobbyConsultWait.length + lobbyPrepWait.length + unassignedAftercare.length;

  return {
    totalInClinic: inClinicCards.length,
    consultRooms: CONSULT_ROOMS,
    consultByRoom,
    consultOccupied,
    consultTotal,
    consultPct,
    lobbyConsultWait,
    lobbyPrepWait,
    deskCheckoutWait,
    lobbyTotalCount,
  };
}

export function getTwoAxisBottlenecks(state) {
  const s = state.settings;
  const valid = state.cards.filter((c) => c.stage !== 'cancelled');
  const minQ = Number(s.congestionQueueMinCount) || 2;

  const waitingConsult = valid.filter((c) => c.stage === 'reception' && (state.simMinutes - (c.timestamps.arrivedMin ?? state.simMinutes)) >= s.targetConsultMin);
  const waitingDesk = valid.filter((c) => c.stage === 'desk' && (state.simMinutes - (c.timestamps.registeredMin ?? state.simMinutes)) >= 5);
  const waitingAnest = valid.filter((c) => c.stage === 'active' && getAnesthesiaStatus(c, state.simMinutes).neglectMin >= s.slaAnesthesiaNeglectMin);
  const waitingCall = valid.filter((c) => c.stage === 'active' && c.procedures.some((p) => p.status === 'waiting') && (getCardCallDelayMin(c, state.simMinutes) ?? 0) >= s.slaCallToStartMin);
  const waitingAftercare = valid.filter((c) => c.stage === 'aftercare' && c.timestamps.aftercareStartMin == null && (getAftercareHandoverDelayMin(c, state.simMinutes) ?? 0) >= s.slaAftercareHandoverMin);

  const queues = [
    { label: '접수 → 상담 대기', waitingCount: waitingConsult.length, threshold: minQ, isCongested: waitingConsult.length >= minQ, targetDesc: `${s.targetConsultMin}분 초과` },
    { label: '업무방 → 세안·준비', waitingCount: waitingDesk.length, threshold: minQ, isCongested: waitingDesk.length >= minQ, targetDesc: '5분 초과' },
    { label: '마취 만료 → 콜 적체', waitingCount: waitingAnest.length, threshold: minQ, isCongested: waitingAnest.length >= minQ, targetDesc: `${s.slaAnesthesiaNeglectMin}분 초과` },
    { label: '원장 콜 → 시술대기 적체', waitingCount: waitingCall.length, threshold: minQ, isCongested: waitingCall.length >= minQ, targetDesc: `${s.slaCallToStartMin}분 초과` },
    { label: '시술종료 → 후관리 인계 적체', waitingCount: waitingAftercare.length, threshold: minQ, isCongested: waitingAftercare.length >= minQ, targetDesc: `${s.slaAftercareHandoverMin}분 초과` },
  ];

  return { queues };
}

// --- VegaS 복붙 파서 ---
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

export function countNoPoints(procedures) {
  return procedures.filter((p) => p.needsCheck || p.noPoints).length;
}

export const CUSTOM_KINDS = {
  nurse: { label: '간호 시술', part: '간호', targetZone: '시술실', flowOrder: 29, needsDoctor: true },
  esthetic: { label: '관리 시술', part: '관리', targetZone: '레이저실', flowOrder: 23, needsDoctor: true },
  solo: { label: '관리 단독 (원장 없음)', part: '관리', targetZone: '관리실', flowOrder: 40, needsDoctor: false },
};

export function keepAsCustom(proc, kindId) {
  const kind = CUSTOM_KINDS[kindId];
  if (!kind) return false;
  proc.part = kind.part;
  proc.targetZone = kind.targetZone;
  proc.flowOrder = kind.flowOrder;
  proc.needsDoctor = kind.needsDoctor;
  proc.optionLabel = '목록 외';
  proc.needsCheck = false;
  proc.noPoints = true;
  return true;
}

const NOT_PROCEDURE = /\d[\d,.]*\s*만?\s*(?:샷|라인|줄|shots?|lines?|cc|ml|유닛|단위|부위|실린지|시린지|syr|회차?|개|병|바이알|분|[uj](?![a-z]))?|수면|마취|크림|서비스|이벤트|추가|포함|얼굴|전체|풀페이스|이마|미간|눈가|볼|팔자|인중|턱|목|겨드랑이|남자|여자|진정|재생/gi;
const INFO_LINE = /No\.?\s*\d|차트|고객|성함|이름|까지|아웃|퇴실|★|희망|주의|요청|메모|특이|예약|내원|원장|담당|수납|결제|동의서|연락처|전화|생년|알레르기|progress|01\d[-\s]?\d{3,4}|\d{2,4}[-./]\d{1,2}[-./]\d/i;

function findUnlisted(line, rules) {
  return line
    .replace(/\([^)]*\)/g, ' ')
    .split(/[+,]/)
    .map((s) => s.trim())
    .filter((s) => s && !rules.some((r) => r.re.test(s)) && s.replace(NOT_PROCEDURE, '').replace(/[^가-힣a-z]/gi, '').length >= 2);
}

export function resolveProcedure(proc, optionId, catalog, catalogId = proc.catalogId) {
  const cat = catalog.find((c) => c.id === catalogId);
  const opt = cat?.options.find((o) => o.id === optionId);
  if (!opt) return false;
  if (!proc.memo && proc.sourceLine) proc.memo = `VegaS 원문: ${proc.sourceLine}`;
  proc.catalogId = cat.id;
  proc.name = cat.name;
  proc.part = cat.part;
  proc.targetZone = cat.targetZone || '시술실';
  proc.flowOrder = cat.flowOrder ?? 30;
  proc.expectedMin = cat.expectedMin ?? 15;
  proc.needsDoctor = cat.needsDoctor;
  proc.optionId = opt.id;
  proc.optionLabel = opt.label;
  proc.points = opt.points;
  proc.needsCheck = false;
  proc.noPoints = false;
  return true;
}

export function parseVegasClipboardText(rawText, catalog = INITIAL_PROCEDURE_CATALOG, { enableSedation = false } = {}) {
  const result = { chartNo: '', name: '', outTime: '', requestNote: '', procedures: [] };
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

  const allLines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const numbered = allLines.filter((l) => /^\d{1,2}\s*[.)](?!\d)/.test(l));
  const seen = new Set();

  for (const line of numbered.length ? numbered : allLines) {
    const t = line.replace(/^(?:\d{1,2}\s*[.)](?!\d)|[-*•])\s*/, '');
    for (const rule of keywordRules) {
      if (!rule.re.test(t)) continue;
      const cat = catalog.find((c) => c.id === rule.catId);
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
        targetZone: cat.targetZone || '시술실',
        flowOrder: cat.flowOrder ?? 30,
        expectedMin: cat.expectedMin ?? 15,
        points: opt ? opt.points : 0,
        needsCheck: !opt,
        sourceLine: t.slice(0, 60),
        needsDoctor: cat.needsDoctor,
        sleep: Boolean(enableSedation && /수면/i.test(t)),
        memo: '',
        status: 'unprepared',
        doctorId: '',
        calledMin: null,
        startMin: null,
        endMin: null,
        holdReason: '',
        holdUrgent: false,
      });
    }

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
        targetZone: '시술실',
        flowOrder: 35,
        expectedMin: 15,
        points: 0,
        needsCheck: true,
        sourceLine: t.slice(0, 60),
        needsDoctor: true,
        sleep: Boolean(enableSedation && /수면/i.test(t)),
        memo: '',
        status: 'unprepared',
        doctorId: '',
        calledMin: null,
        startMin: null,
        endMin: null,
        holdReason: '',
        holdUrgent: false,
      });
    }
  }

  result.procedures = sortProceduresByFlow(result.procedures);
  const starLine = allLines.find((l) => l.includes('★') || l.includes('희망') || l.includes('주의'));
  if (starLine) result.requestNote = starLine.replace(/^[-*•★\s]+/, '');
  return result;
}

// 일일 로데이터 스냅샷 생성 (월별 장기 누적 및 CSV/JSON 내보내기용)
export function buildDailyRawSnapshot(state, dateStr = null) {
  const date = dateStr || state.ui?.recordDate || '2026-12-29';
  const s = state.settings;
  const salesByChart = new Map();
  for (const sale of state.cosmeticSales || []) {
    if (sale.canceledAt || !sale.chartNo || sale.date !== date) continue;
    salesByChart.set(sale.chartNo, (salesByChart.get(sale.chartNo) || 0) + (Number(sale.price) || 0) * (Number(sale.qty) || 1));
  }

  const visits = state.cards
    .filter((c) => c.stage !== 'cancelled')
    .map((c) => {
      const t = c.timestamps || {};
      const wf = getCardWaterfall(c, state.simMinutes, s);
      const an = getAnesthesiaStatus(c, state.simMinutes);
      const procs = activeProcs(c);
      const docNames = [...new Set(procs.map((p) => getDoctorById(state.doctors, p.doctorId)?.name).filter(Boolean))];
      return {
        date,
        chartNo: c.chartNo,
        stage: getCardStageBadge(c),
        location: getCardLocation(c),
        outTime: c.outTime || '',
        procedures: procs.map((p) => `${p.name}(${p.optionLabel})`).join(' + '),
        doctors: docNames.join('/'),
        points: getCardPoints(c, { completedOnly: true }),
        homecareWon: salesByChart.get(c.chartNo) || 0,
        rxStatus: c.prescriptionStatus,
        rxOverridden: Boolean(c.rxOverride),
        reservedAt: fmtMin(t.reservedMin),
        arrivedAt: fmtMin(t.arrivedMin),
        consultStartAt: fmtMin(t.consultStartMin),
        registeredAt: fmtMin(t.registeredMin),
        cleansedAt: fmtMin(t.cleansedMin),
        anestStartAt: fmtMin(c.anesthesia?.startMin),
        anestDurationMin: c.anesthesia?.durationMin || 0,
        anestEndPointAt: fmtMin(c.anesthesia?.endPointMin),
        anestNeglectMin: an.neglectMin || 0,
        calledAt: fmtMin(t.calledMin),
        procStartAt: fmtMin(t.procStartMin),
        procEndAt: fmtMin(t.allProcEndMin ?? t.procEndMin),
        aftercareStartAt: fmtMin(t.aftercareStartMin),
        completedAt: fmtMin(t.completedMin),
        totalStayMin: wf.totalMin,
        careMin: wf.careMin,
        waitMin: wf.waitMin,
        callDelayMin: getCardCallDelayMin(c, state.simMinutes) ?? '',
        handoverDelayMin: getAftercareHandoverDelayMin(c, state.simMinutes) ?? '',
      };
    });

  const dayOts = (state.otRecords || []).filter((o) => o.date === date && o.status !== 'rejected');
  const dayLates = (state.latenessRecords || []).filter((l) => l.date === date);
  const doctorOtMin = dayOts.filter((o) => o.staffRole === '원장').reduce((a, b) => a + (Number(b.minutes) || 0), 0);
  const staffOtMin = dayOts.filter((o) => o.staffRole !== '원장').reduce((a, b) => a + (Number(b.minutes) || 0), 0);

  let deferredCount = 0;
  let partialCancelCount = 0;
  for (const c of state.cards.filter((x) => x.stage !== 'cancelled')) {
    for (const p of getCardDispositions(c)) {
      if (p.disposition === 'deferred') deferredCount += 1;
      if (p.disposition === 'partial_cancel') partialCancelCount += 1;
    }
  }

  return {
    date,
    savedAt: fmtMin(state.simMinutes),
    visitCount: visits.length,
    doctorOtMin,
    staffOtMin,
    latenessCount: dayLates.length,
    deferredCount,
    partialCancelCount,
    hourlyDelays: getHourlyStageDelays(state),
    holdReasons: getHoldReasonStats(state),
    durationStats: getActualDurationStats(state),
    visits,
    otRecords: structuredClone(dayOts),
    latenessRecords: structuredClone(dayLates),
  };
}

export function buildRawAnalyticsCsv(state, { includeArchives = true } = {}) {
  const caps = getRoleCaps(state);
  const showAnestNeglect = caps.canSeeAnesthesiaNeglectStats;
  const todaySnap = buildDailyRawSnapshot(state, state.ui?.recordDate || '2026-12-29');
  const rows = [];

  if (includeArchives) {
    for (const arch of state.dailyArchives || []) {
      if (arch.date !== todaySnap.date) rows.push(...(arch.visits || []));
    }
  }
  rows.push(...todaySnap.visits);

  const cols = [
    ['date', '날짜'],
    ['chartNo', '차트번호'],
    ['stage', '최종상태'],
    ['location', '위치'],
    ['outTime', '희망아웃타임'],
    ['procedures', '시술목록'],
    ['doctors', '담당원장'],
    ['points', '완료포인트'],
    ['homecareWon', '홈케어판매(원)'],
    ['rxStatus', '처방상태'],
    ['reservedAt', '예약시각'],
    ['arrivedAt', '내원시각'],
    ['consultStartAt', '상담시작'],
    ['registeredAt', '업무방등록'],
    ['cleansedAt', '세안확인'],
    ['anestStartAt', '마취시작'],
    ['anestDurationMin', '마취설정(분)'],
    ['anestEndPointAt', '마취종료/콜'],
    ...(showAnestNeglect ? [['anestNeglectMin', '마취만료초과(분)']] : []),
    ['calledAt', '원장콜시각'],
    ['procStartAt', '시술시작'],
    ['procEndAt', '시술종료'],
    ['aftercareStartAt', '후관리시작'],
    ['completedAt', '귀가완료'],
    ['totalStayMin', '총체류(분)'],
    ['careMin', '실제케어(분)'],
    ['waitMin', '대기합계(분)'],
    ['callDelayMin', '콜→시술지연(분)'],
    ['handoverDelayMin', '시술후인계대기(분)'],
  ];

  const csvEsc = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const header = cols.map(([, label]) => csvEsc(label)).join(',');
  const body = rows.map((r) => cols.map(([k]) => csvEsc(r[k])).join(','));
  return '\uFEFF' + [header, ...body].join('\n');
}

export function getArchiveStorageKb(state) {
  try {
    return Math.round((new Blob([JSON.stringify(state.dailyArchives || [])]).size / 1024) * 10) / 10;
  } catch {
    return Math.round((JSON.stringify(state.dailyArchives || []).length / 1024) * 10) / 10;
  }
}

// 실물 기기(장비) 실시간 점유 · 2단 대기 큐 (상담·확정 완료 고객 기준: 업무방~시술대기)
export function getDeviceQueueStats(state) {
  const devices = state.devices || INITIAL_DEVICES;
  const confirmedCards = state.cards.filter((c) => c.stage === 'desk' || c.stage === 'active');
  const trackedCatIds = new Set(devices.flatMap((d) => d.catalogIds || []));

  // 카드별 진행중 복합(묶음) 시술 기기 상태 해석:
  // - deviceState === 'released' → 이미 반납 완료(가용)
  // - 명시적 'active'가 있으면 해당 항목만 사용 중, 나머지 미반납은 'staged'(투입 예정)
  // - 명시적 'active'가 없으면 flowOrder 1순위 1건만 자동 사용 중, 후속은 'staged'(투입 예정)
  const procDeviceRole = new Map(); // uid -> 'active' | 'staged' | 'released'
  for (const c of confirmedCards) {
    const inProgDevProcs = activeProcs(c)
      .filter((p) => p.status === 'in_progress' && trackedCatIds.has(p.catalogId))
      .sort((a, b) => (a.flowOrder ?? 30) - (b.flowOrder ?? 30));
    if (!inProgDevProcs.length) continue;
    const unReleased = [];
    for (const p of inProgDevProcs) {
      if (p.deviceState === 'released') {
        procDeviceRole.set(p.uid, 'released');
      } else {
        unReleased.push(p);
      }
    }
    const explicitActives = unReleased.filter((p) => p.deviceState === 'active');
    if (explicitActives.length > 0) {
      for (const p of unReleased) {
        procDeviceRole.set(p.uid, p.deviceState === 'active' ? 'active' : 'staged');
      }
    } else if (unReleased.length > 0) {
      unReleased.forEach((p, idx) => {
        procDeviceRole.set(p.uid, idx === 0 ? 'active' : 'staged');
      });
    }
  }

  return devices
    .map((dev) => {
      const catSet = new Set(dev.catalogIds || []);
      const inUseList = [];
      const stagedList = [];
      const readyQueue = [];
      const prepQueue = [];

      for (const c of confirmedCards) {
        const procs = activeProcs(c).filter((p) => p.status !== 'completed' && catSet.has(p.catalogId));
        if (!procs.length) continue;
        for (const p of procs) {
          const estMin = Number(p.expectedMin) || 15;
          if (p.status === 'in_progress') {
            const role = procDeviceRole.get(p.uid) || 'active';
            if (role === 'released') continue; // 간호팀 반납 완료 → 이미 사용 가능!
            const elapsed = p.startMin != null ? Math.max(0, state.simMinutes - p.startMin) : 0;
            const remainMin = estMin - elapsed;
            const entry = {
              cardId: c.id,
              uid: p.uid,
              chartNo: c.chartNo,
              name: c.name,
              room: getCardLocation(c) || dev.homeLocation || dev.roomId || '위치 미정',
              doctorName: getDoctorById(state.doctors, p.doctorId)?.name || '담당 미정',
              procName: `${p.name}(${p.optionLabel})`,
              estMin,
              remainMin: Math.max(0, remainMin),
              overtimeMin: remainMin < 0 ? Math.abs(remainMin) : 0,
            };
            if (role === 'staged') {
              stagedList.push(entry);
            } else {
              inUseList.push(entry);
            }
          } else if (p.status === 'waiting') {
            readyQueue.push({ cardId: c.id, uid: p.uid, chartNo: c.chartNo, name: c.name, room: getCardLocation(c) || '', procName: p.name, estMin });
          } else {
            // 확정된 업무방(desk) · 준비중(prep/anesthesia)
            prepQueue.push({ cardId: c.id, uid: p.uid, chartNo: c.chartNo, name: c.name, room: getCardLocation(c) || '', procName: p.name, estMin });
          }
        }
      }

      const stagedMin = stagedList.reduce((s, x) => s + x.estMin, 0);
      const readyMin = readyQueue.reduce((s, x) => s + x.estMin, 0);
      const prepMin = prepQueue.reduce((s, x) => s + x.estMin, 0);
      const readyPatientCount = new Set(readyQueue.map((x) => x.cardId)).size;
      const prepPatientCount = new Set(prepQueue.map((x) => x.cardId)).size;
      const totalWaitingPatients = new Set([
        ...stagedList.map((x) => x.cardId),
        ...readyQueue.map((x) => x.cardId),
        ...prepQueue.map((x) => x.cardId),
      ]).size;

      // 현재 위치 추론:
      // - 사용 중이면 현재 시술 방
      // - 유휴 상태면 이동식 반납 정책 적용: return_home → 기본 거치 위치(homeLocation), stay_last → 마지막 사용 방(roomId)
      const homeLoc = dev.homeLocation || dev.roomId || '';
      const returnPol = dev.returnPolicy || 'return_home';
      const liveRoom =
        dev.mobility === 'mobile'
          ? inUseList[0]?.room || (returnPol === 'stay_last' ? dev.roomId || homeLoc : homeLoc)
          : homeLoc;

      return {
        device: dev,
        homeLocation: homeLoc,
        returnPolicy: returnPol,
        liveRoom,
        inUse: inUseList[0] || null,
        inUseList,
        inUseCount: inUseList.length,
        staged: stagedList[0] || null,
        stagedList,
        hasConflict: inUseList.length > 1,
        readyQueue,
        readyPatientCount,
        readyProcCount: readyQueue.length,
        readyMin,
        prepQueue,
        prepPatientCount,
        prepProcCount: prepQueue.length,
        prepMin,
        totalWaitingPatients,
        totalWorkloadMin: stagedMin + readyMin + prepMin,
      };
    })
    .sort((a, b) => (b.inUse ? 1 : 0) - (a.inUse ? 1 : 0) || (b.staged ? 1 : 0) - (a.staged ? 1 : 0) || b.totalWorkloadMin - a.totalWorkloadMin);
}

// 시간대별(1시간 단위) 구간 지연 분포 (시간 경계 분할 · 묶음 콜 중복 대기 합산 방지)
export function getHourlyStageDelays(state) {
  const buckets = new Map();
  const ensureHour = (h) => {
    if (!buckets.has(h)) {
      buckets.set(h, { hour: h, consultWaitMin: 0, prepWaitMin: 0, callWaitMin: 0, handoverWaitMin: 0, count: 0 });
    }
    return buckets.get(h);
  };
  const addInterval = (startMin, endMin, field) => {
    if (startMin == null || endMin == null || endMin <= startMin) return;
    let cur = Math.floor(startMin);
    const end = Math.floor(endMin);
    const seenHours = new Set();
    while (cur < end) {
      const h = Math.floor(cur / 60) % 24;
      const nextBoundary = (Math.floor(cur / 60) + 1) * 60;
      const seg = Math.min(end, nextBoundary) - cur;
      const b = ensureHour(h);
      b[field] += seg;
      if (!seenHours.has(h)) { b.count += 1; seenHours.add(h); }
      cur += seg;
    }
  };

  for (const c of state.cards.filter((x) => x.stage !== 'cancelled')) {
    const t = c.timestamps || {};
    if (t.arrivedMin != null && t.consultStartMin != null) {
      addInterval(t.arrivedMin, t.consultStartMin, 'consultWaitMin');
    }
    if (t.registeredMin != null && (t.cleansedMin ?? t.prepStartMin) != null) {
      addInterval(t.registeredMin, t.cleansedMin ?? t.prepStartMin, 'prepWaitMin');
    }
    // 같은 묶음 콜(bundleCallId 또는 동일 calledMin)은 1개 대표 구간(최장 대기)으로 합산해 중복 왜곡 방지
    const callSpans = new Map();
    for (const p of activeProcs(c)) {
      if (p.calledMin != null) {
        const end = p.startMin ?? (p.status === 'waiting' ? state.simMinutes : null);
        if (end != null && end > p.calledMin) {
          const gKey = p.bundleCallId ? `b:${p.bundleCallId}` : `t:${p.calledMin}`;
          const prev = callSpans.get(gKey);
          if (!prev) callSpans.set(gKey, { start: p.calledMin, end });
          else {
            prev.start = Math.min(prev.start, p.calledMin);
            prev.end = Math.max(prev.end, end);
          }
        }
      }
    }
    for (const span of callSpans.values()) {
      addInterval(span.start, span.end, 'callWaitMin');
    }
    const pEnd = t.allProcEndMin ?? t.procEndMin;
    if (pEnd != null) {
      const acStart = t.aftercareStartMin ?? (c.stage === 'aftercare' ? state.simMinutes : null);
      if (acStart != null) addInterval(pEnd, acStart, 'handoverWaitMin');
    }
  }

  return Array.from(buckets.values())
    .map((b) => ({ ...b, totalMin: b.consultWaitMin + b.prepWaitMin + b.callWaitMin + b.handoverWaitMin }))
    .sort((a, b) => a.hour - b.hour);
}

// 보류 사유 집계 순위 (대표원장 전용 — holdHistory 정본 + 초기 시드 p.holdReason 중복 방지)
export function getHoldReasonStats(state) {
  const map = new Map();
  for (const c of state.cards) {
    const hist = Array.isArray(c.holdHistory) ? c.holdHistory : [];
    for (const h of hist) {
      const key = String(h.reason || '').trim();
      if (key) map.set(key, (map.get(key) || 0) + 1);
    }
    for (const p of c.procedures || []) {
      if (p.holdReason) {
        const key = p.holdReason.trim();
        const alreadyLogged = hist.some((h) => h.uid === p.uid && String(h.reason || '').trim() === key);
        if (!alreadyLogged) {
          map.set(key, (map.get(key) || 0) + 1);
        }
      }
    }
  }
  return Array.from(map.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);
}

// 시술별 · 원장별 실제 소요시간 역산 (중앙값 · P90 · 표본 수 · 묶음 시술 제외 · 대표원장 전용)
export function getActualDurationStats(state) {
  const calcPercentile = (arr, pct) => {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
    return sorted[idx];
  };
  const calcMedian = (arr) => {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
  };

  const byProc = new Map();
  const byDoc = new Map();

  for (const c of state.cards.filter((x) => x.stage !== 'cancelled')) {
    const allActive = activeProcs(c);
    // 완료 여부와 무관하게 전체 활성 시술 기준으로 동시 시작 묶음 여부를 판정 (묶음 중 1건만 먼저 완료해도 누출 방지)
    const startCounts = new Map();
    const bundleCounts = new Map();
    for (const p of allActive) {
      if (p.startMin != null && p.doctorId) {
        const k = `${p.doctorId}|${p.startMin}`;
        startCounts.set(k, (startCounts.get(k) || 0) + 1);
      }
      if (p.bundleStartId) {
        bundleCounts.set(p.bundleStartId, (bundleCounts.get(p.bundleStartId) || 0) + 1);
      }
    }

    const done = allActive.filter((p) => p.status === 'completed' && p.startMin != null && p.endMin != null && p.endMin > p.startMin);
    for (const p of done) {
      if (p.bundleStartId && (bundleCounts.get(p.bundleStartId) || 0) > 1) continue;
      if ((startCounts.get(`${p.doctorId}|${p.startMin}`) || 0) > 1) continue;
      const dur = p.endMin - p.startMin;
      const pKey = `${p.name} (${p.optionLabel})`;
      if (!byProc.has(pKey)) byProc.set(pKey, { label: pKey, expectedMin: Number(p.expectedMin) || 0, vals: [] });
      byProc.get(pKey).vals.push(dur);

      if (p.doctorId) {
        const dName = getDoctorById(state.doctors, p.doctorId)?.name || p.doctorId;
        if (!byDoc.has(p.doctorId)) byDoc.set(p.doctorId, { doctorId: p.doctorId, doctorName: dName, vals: [] });
        byDoc.get(p.doctorId).vals.push(dur);
      }
    }
  }

  return {
    byProcedure: Array.from(byProc.values()).map((x) => ({
      label: x.label,
      expectedMin: x.expectedMin,
      medianMin: calcMedian(x.vals),
      p90Min: calcPercentile(x.vals, 90),
      sampleCount: x.vals.length,
    })),
    byDoctor: Array.from(byDoc.values()).map((x) => ({
      doctorId: x.doctorId,
      doctorName: x.doctorName,
      medianMin: calcMedian(x.vals),
      p90Min: calcPercentile(x.vals, 90),
      sampleCount: x.vals.length,
    })),
  };
}

// 경영 대시보드(Google Sheets / clinic-api) 일일 마감 단방향 적재용 비식별 요약 생성기
// 환자 실명 · 차트번호 · 차팅 메모 · 자유입력 보류 텍스트 절대 미포함!
// 과거 날짜 선택 시 해당 날짜의 아카이브 스냅샷에서만 생성 (자료 없으면 null 반환)
export function buildDashboardDailySummary(state, dateStr = null) {
  const liveDate = state.liveDate || '2026-12-29';
  const date = dateStr || state.ui?.recordDate || liveDate;
  const standardHoldLabels = new Set(HOLD_REASONS.filter((r) => r.id !== 'custom').map((r) => r.label));

  const sanitizeHoldReasons = (rawStats) => {
    const bucket = new Map();
    for (const item of rawStats) {
      const label = standardHoldLabels.has(item.reason) ? item.reason : '기타(직접 입력)';
      bucket.set(label, (bucket.get(label) || 0) + (Number(item.count) || 0));
    }
    return Array.from(bucket.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  };

  if (date !== liveDate) {
    const arch = (state.dailyArchives || []).find((a) => a.date === date);
    if (!arch) return null;
    const visits = Array.isArray(arch.visits) ? arch.visits : [];
    return {
      schema: 'clinic-ops-daily-summary/v1',
      source: 'archive',
      idempotencyKey: `daily:${date}`,
      date,
      exportedAt: arch.savedAt || fmtMin(state.simMinutes),
      dailyOpsSummary: {
        date,
        visitCount: Number(arch.visitCount) || visits.length,
        completedCount: visits.filter((v) => v.stage === '완료').length,
        doctorOtMin: Number(arch.doctorOtMin) || 0,
        staffOtMin: Number(arch.staffOtMin) || 0,
        latenessCount: Number(arch.latenessCount) || 0,
        homecareWon: visits.reduce((a, v) => a + (Number(v.homecareWon) || 0), 0),
        deferredCount: Number(arch.deferredCount) || 0,
        partialCancelCount: Number(arch.partialCancelCount) || 0,
      },
      hourlyDelays: Array.isArray(arch.hourlyDelays) ? arch.hourlyDelays : [],
      holdReasons: sanitizeHoldReasons(Array.isArray(arch.holdReasons) ? arch.holdReasons : []),
      durationStats: arch.durationStats || { byProcedure: [], byDoctor: [] },
    };
  }

  const validCards = state.cards.filter((c) => c.stage !== 'cancelled');
  const dayOts = (state.otRecords || []).filter((o) => o.date === date && o.status !== 'rejected');
  const dayLates = (state.latenessRecords || []).filter((l) => l.date === date);
  const daySales = (state.cosmeticSales || []).filter((s) => !s.canceledAt && s.date === date);

  let deferredCount = 0;
  let partialCancelCount = 0;
  for (const c of validCards) {
    for (const p of getCardDispositions(c)) {
      if (p.disposition === 'deferred') deferredCount += 1;
      if (p.disposition === 'partial_cancel') partialCancelCount += 1;
    }
  }

  return {
    schema: 'clinic-ops-daily-summary/v1',
    source: 'live',
    idempotencyKey: `daily:${date}`,
    date,
    exportedAt: fmtMin(state.simMinutes),
    dailyOpsSummary: {
      date,
      visitCount: validCards.length,
      completedCount: validCards.filter((c) => c.stage === 'completed').length,
      doctorOtMin: dayOts.filter((o) => o.staffRole === '원장').reduce((a, b) => a + (Number(b.minutes) || 0), 0),
      staffOtMin: dayOts.filter((o) => o.staffRole !== '원장').reduce((a, b) => a + (Number(b.minutes) || 0), 0),
      latenessCount: dayLates.length,
      homecareWon: daySales.reduce((a, s) => a + (Number(s.price) || 0) * (Number(s.qty) || 1), 0),
      deferredCount,
      partialCancelCount,
    },
    hourlyDelays: getHourlyStageDelays(state),
    holdReasons: sanitizeHoldReasons(getHoldReasonStats(state)),
    durationStats: getActualDurationStats(state),
  };
}

export function createFreshState() {
  const personal = createInitialPersonalData();
  const sampleArchive28 = {
    date: '2026-12-28',
    savedAt: '20:15',
    visitCount: 2,
    doctorOtMin: 0,
    staffOtMin: 45,
    latenessCount: 0,
    visits: [
      { date: '2026-12-28', chartNo: '0981', stage: '완료', location: '레2', outTime: '14:00', procedures: '올리지오X(300샷)', doctors: '원장 A', points: 5, homecareWon: 48000, rxStatus: 'none', rxOverridden: false, reservedAt: '12:30', arrivedAt: '12:32', consultStartAt: '12:38', registeredAt: '12:52', cleansedAt: '12:57', anestStartAt: '-', anestDurationMin: 0, anestEndPointAt: '-', anestNeglectMin: 0, calledAt: '13:02', procStartAt: '13:05', procEndAt: '13:25', aftercareStartAt: '13:27', completedAt: '13:45', totalStayMin: 73, careMin: 52, waitMin: 16, callDelayMin: 3, handoverDelayMin: 2 },
      { date: '2026-12-28', chartNo: '0982', stage: '완료', location: '시1', outTime: '', procedures: '리쥬란힐러(2cc) + 주름보톡스(2부위)', doctors: '원장 B', points: 8, homecareWon: 0, rxStatus: 'dispensed', rxOverridden: false, reservedAt: '13:00', arrivedAt: '13:00', consultStartAt: '13:06', registeredAt: '13:20', cleansedAt: '13:25', anestStartAt: '13:26', anestDurationMin: 20, anestEndPointAt: '13:49', anestNeglectMin: 3, calledAt: '13:49', procStartAt: '13:55', procEndAt: '14:12', aftercareStartAt: '14:16', completedAt: '14:35', totalStayMin: 95, careMin: 65, waitMin: 21, callDelayMin: 6, handoverDelayMin: 4 },
    ],
    otRecords: personal.otRecords.filter((o) => o.date === '2026-12-28'),
    latenessRecords: [],
  };
  return {
    floorplanSchema: 'arch-v3',
    page: 'ops',
    currentPersona: 'admin',
    currentRole: '원장',
    currentUserName: '대표원장',
    currentDoctorId: 'doc-1',
    isAdmin: true,
    liveDate: '2026-12-29',
    simMinutes: BASE_SIM_MINUTES,
    lastSyncMin: BASE_SIM_MINUTES,
    settings: structuredClone(DEFAULT_SETTINGS),
    rooms: structuredClone(INITIAL_ROOMS),
    devices: structuredClone(INITIAL_DEVICES),
    catalog: structuredClone(INITIAL_PROCEDURE_CATALOG),
    cosmetics: structuredClone(INITIAL_COSMETICS),
    doctors: structuredClone(INITIAL_DOCTORS),
    cards: createInitialCards(),
    chat: createInitialChat(),
    staffLeave: structuredClone(INITIAL_STAFF_LEAVE),
    leaveRequests: [],
    calendar: createInitialCalendar(INITIAL_STAFF_LEAVE),
    manualsByRole: createInitialManualsByRole(),
    cosmeticSales: personal.cosmeticSales,
    otRecords: personal.otRecords,
    latenessRecords: personal.latenessRecords,
    dailyArchives: [sampleArchive28],
    auditLogs: personal.auditLogs,
    consultRequests: [],
    briefing: {
      cardId: 'c-1007',
      doctorId: 'doc-1',
      startSimMin: 802,
      dismissed: true,
    },
    ui: {
      nurseDeviceBarCollapsed: false,
      activeStage: 'waiting',
      boardViewMode: 'list',
      centerPanelMode: 'workpad',
      partFilter: '전체',
      myOnly: false,
      searchQuery: '',
      regCollapsed: false,
      chatCollapsed: false,
      colChatWidth: 270,
      colCenterWidth: 345,
      workpadWide: false,
      editingCardId: null,
      chatBg: ROLE_CHAT_BG['원장'] || 'blue',
      chatReplyTo: null,
      chatSearch: '',
      recordTab: 'points',
      recordDate: '2026-12-29',
      recordSearch: '',
      recordFilter: 'all',
      expandedRecordId: '',
      leaveRoleFilter: '전체',
      leaveSubTab: 'calendar',
      showFloorDevices: true,
      showFloorArrows: false,
      manualDrawerOpen: false,
      manualViewMode: 'detail',
      manualRoleTab: '',
      selectedManualId: 'm-pico',
      manualFocusMode: false,
      calViewYear: 2026,
      calViewMonth: 12,
      calMonthsCount: 2,
      calSelectMode: false,
      calSelFromDate: '',
      calSelTargetDates: [],
      completedSort: 'checkout_desc',
      compactCards: false,
      expandedCardIds: [],
      workpadCardId: '',
      deferredQueueExpanded: false,
      todayDoneExpanded: false,
      alertInboxUnread: 0,
      lastUndoReturn: null,
      pinLocked: false,
      simOffline: false,
      settingsTab: 'policy',
      hideCompletedEsthetic: false,
      mobileTab: 'board',
    },
    auth: createInitialAuthState(),
    alerts: [],
    alertHistory: [],
  };
}

export function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    let migratedFrom = null;
    if (!raw) {
      for (const oldKey of LEGACY_STORAGE_KEYS) {
        const legacyRaw = localStorage.getItem(oldKey);
        if (legacyRaw) {
          raw = legacyRaw;
          migratedFrom = oldKey;
          break;
        }
      }
    }
    if (!raw) {
      const fresh = createFreshState();
      const { state: hydratedState, hydrated } = activeStoreAdapter.hydrateFromDomainDocs(fresh);
      const out = hydrated ? hydratedState : fresh;
      if (out.auth?.adapter === 'firebase_live' || !Array.isArray(out.auth?.accounts) || out.auth.accounts.length === 0) {
        out.auth = createInitialAuthState();
      }
      return out;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.cards)) {
      return createFreshState();
    }
    const fresh = createFreshState();
    const merged = {
      ...fresh,
      ...parsed,
      settings: { ...fresh.settings, ...(parsed.settings || {}), sounds: { ...fresh.settings.sounds, ...(parsed.settings?.sounds || {}) } },
      ui: { ...fresh.ui, ...(parsed.ui || {}) },
      calendar: parsed.calendar?.days ? parsed.calendar : fresh.calendar,
      devices: Array.isArray(parsed.devices) ? parsed.devices : fresh.devices,
      manualsByRole: parsed.manualsByRole ? parsed.manualsByRole : fresh.manualsByRole,
      cosmetics: Array.isArray(parsed.cosmetics) ? parsed.cosmetics : fresh.cosmetics,
      cosmeticSales: Array.isArray(parsed.cosmeticSales) ? parsed.cosmeticSales : fresh.cosmeticSales,
      otRecords: Array.isArray(parsed.otRecords) ? parsed.otRecords : fresh.otRecords,
      latenessRecords: Array.isArray(parsed.latenessRecords) ? parsed.latenessRecords : fresh.latenessRecords,
      dailyArchives: Array.isArray(parsed.dailyArchives) ? parsed.dailyArchives : fresh.dailyArchives,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : fresh.auditLogs,
      consultRequests: Array.isArray(parsed.consultRequests) ? parsed.consultRequests : [],
      alertHistory: Array.isArray(parsed.alertHistory) ? parsed.alertHistory : [],
      auth:
        parsed.auth && Array.isArray(parsed.auth.accounts) && parsed.auth.accounts.length > 0
          ? { ...fresh.auth, ...parsed.auth }
          : fresh.auth,
    };
    let schemaUpgraded = false;
    if (parsed.floorplanSchema !== 'arch-v3') {
      const legacyRoomMap = { 레4: '레3', 레5: '레3', 레6: '레2' };
      merged.rooms = structuredClone(INITIAL_ROOMS);
      if (parsed.floorplanSchema !== 'arch-v2') {
        merged.devices = structuredClone(INITIAL_DEVICES);
      }
      merged.cards.forEach((c) => {
        if (c.location && legacyRoomMap[c.location]) c.location = legacyRoomMap[c.location];
      });
      merged.floorplanSchema = 'arch-v3';
      schemaUpgraded = true;
    }
    // 기존 저장 기기에 homeLocation / returnPolicy 기본값 보강
    for (const dev of merged.devices || []) {
      const seed = INITIAL_DEVICES.find((x) => x.id === dev.id);
      if (!dev.homeLocation) dev.homeLocation = seed?.homeLocation || dev.roomId || '';
      if (!dev.returnPolicy) dev.returnPolicy = seed?.returnPolicy || 'return_home';
      if (!dev.shortName) dev.shortName = seed?.shortName || dev.name.split(' ')[0];
    }
    activeStoreAdapter.hydrateFromDomainDocs(merged);
    // 실운영(firebase_live) 인증 상태가 로컬 저장소에 남아 데모 모드를 덮어쓰는 것 방지
    if (merged.auth?.adapter === 'firebase_live' || !Array.isArray(merged.auth?.accounts) || merged.auth.accounts.length === 0) {
      merged.auth = createInitialAuthState();
    }
    if (migratedFrom || schemaUpgraded) {
      saveState(merged);
    }
    return merged;
  } catch {
    return createFreshState();
  }
}

export function saveState(state, domains = DOC_DOMAINS) {
  activeStoreAdapter.saveDomains(state, domains, STORAGE_KEY);
}

export function resetState() {
  localStorage.removeItem(STORAGE_KEY);
  return createFreshState();
}

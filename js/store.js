// 클리닉 플로우 — 문서 단위 저장소 어댑터 (storeAdapter, v3.0.0)
// 현재: localStoreAdapter (도메인별 문서 분리 + 낙관적 버전 충돌 방지 + 서버 시각 오프셋)
// 실운영 전환 시: 이 파일의 activeStoreAdapter만 firestoreStoreAdapter(서울 asia-northeast3)로 교체 (UI 코드 수정 0줄)

export const DOC_PREFIX = 'clinic-ops:doc:v3:';
export const DOC_DOMAINS = ['meta', 'cards', 'chat', 'devices', 'settings', 'hr', 'hr_admin', 'auth'];

let serverTimeOffsetMs = 0;

export function extractDomainPayload(state, domain) {
  switch (domain) {
    case 'meta':
      return {
        floorplanSchema: state.floorplanSchema,
        liveDate: state.liveDate,
        simMinutes: state.simMinutes,
        lastSyncMin: state.lastSyncMin,
        briefing: state.briefing,
      };
    case 'cards':
      return { cards: state.cards || [] };
    case 'chat':
      return { chat: state.chat };
    case 'devices':
      return { rooms: state.rooms || [], devices: state.devices || [] };
    case 'settings':
      return {
        settings: state.settings,
        catalog: state.catalog || [],
        cosmetics: state.cosmetics || [],
        doctors: state.doctors || [],
        manualsByRole: state.manualsByRole || {},
      };
    case 'hr':
      return {
        staffLeave: state.staffLeave || [],
        leaveRequests: state.leaveRequests || [],
        calendar: state.calendar,
        cosmeticSales: state.cosmeticSales || [],
        consultRequests: state.consultRequests || [],
      };
    case 'hr_admin':
      return {
        otRecords: state.otRecords || [],
        latenessRecords: state.latenessRecords || [],
        dailyArchives: state.dailyArchives || [],
        auditLogs: state.auditLogs || [],
      };
    case 'auth':
      return { auth: state.auth };
    default:
      return null;
  }
}

function readDomainDoc(domain) {
  try {
    const raw = localStorage.getItem(`${DOC_PREFIX}${domain}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeDomainDoc(domain, payload, expectedRev = null) {
  try {
    const current = readDomainDoc(domain);
    const curRev = Number(current?.rev) || 0;
    if (expectedRev != null && curRev !== expectedRev) {
      return { ok: false, conflict: true, currentRev: curRev };
    }
    const nextRev = curRev + 1;
    const doc = {
      rev: nextRev,
      updatedAtMs: Date.now() + serverTimeOffsetMs,
      data: payload,
    };
    localStorage.setItem(`${DOC_PREFIX}${domain}`, JSON.stringify(doc));
    return { ok: true, rev: nextRev };
  } catch {
    return { ok: false, conflict: false };
  }
}

export const localStoreAdapter = {
  name: 'local_doc_store',

  getServerNowMs() {
    return Date.now() + serverTimeOffsetMs;
  },

  setServerTimeOffset(offsetMs) {
    serverTimeOffsetMs = Number(offsetMs) || 0;
  },

  getAdapterInfo() {
    return {
      adapter: 'local_doc_store',
      domains: DOC_DOMAINS.length,
      serverTimeOffsetMs,
      firebaseSwapReady: true,
    };
  },

  // 도메인 문서가 존재하면 기존 베이스 상태 위에 도메인별 최신 데이터 병합
  hydrateFromDomainDocs(baseState) {
    const revs = {};
    let foundAny = false;
    for (const domain of DOC_DOMAINS) {
      const doc = readDomainDoc(domain);
      if (!doc || !doc.data) continue;
      foundAny = true;
      revs[domain] = Number(doc.rev) || 1;
      Object.assign(baseState, doc.data);
    }
    // 각 카드에 낙관적 락 버전(_rev) 보장
    for (const c of baseState.cards || []) {
      if (typeof c._rev !== 'number') c._rev = 1;
    }
    baseState._docRevs = revs;
    return { state: baseState, hydrated: foundAny };
  },

  saveDomains(state, domains = DOC_DOMAINS, legacyMirrorKey = null) {
    const revs = state._docRevs || {};
    const targetDomains = Array.isArray(domains) && domains.length ? domains : DOC_DOMAINS;
    for (const domain of targetDomains) {
      const payload = extractDomainPayload(state, domain);
      if (!payload) continue;
      const res = writeDomainDoc(domain, payload, null);
      if (res.ok) revs[domain] = res.rev;
    }
    state._docRevs = revs;
    // TV 현황판 및 기존 하위 호환 키 미러 유지 (단일 JSON 미러)
    if (legacyMirrorKey) {
      try {
        localStorage.setItem(legacyMirrorKey, JSON.stringify(state));
      } catch {
        // ignore quota error
      }
    }
    return { ok: true, revs };
  },

  // 낙관적 동시성 제어: 카드 _rev 일치 시에만 변이 커밋 (Firebase Transaction 동일 계약)
  commitCardMutation(state, cardId, expectedCardRev, mutator) {
    const card = (state.cards || []).find((c) => c.id === cardId);
    if (!card) return { ok: false, error: '카드를 찾을 수 없습니다.' };
    const curRev = typeof card._rev === 'number' ? card._rev : 1;
    if (expectedCardRev != null && curRev !== expectedCardRev) {
      return { ok: false, conflict: true, currentRev: curRev, error: '다른 기기에서 방금 수정되었습니다. 최신 상태를 확인해 주세요.' };
    }
    mutator(card);
    card._rev = curRev + 1;
    card._updatedAtMs = this.getServerNowMs();
    this.saveDomains(state, ['cards', 'meta']);
    return { ok: true, rev: card._rev, card };
  },

  subscribe(onDomainChange) {
    if (typeof window === 'undefined' || !window.addEventListener) return () => {};
    const handler = (e) => {
      if (!e.key || !e.key.startsWith(DOC_PREFIX)) return;
      const domain = e.key.slice(DOC_PREFIX.length);
      if (DOC_DOMAINS.includes(domain)) {
        onDomainChange({ domain, raw: e.newValue });
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  },
};

export let activeStoreAdapter = localStoreAdapter;

export function setActiveStoreAdapter(adapter) {
  if (adapter) activeStoreAdapter = adapter;
}

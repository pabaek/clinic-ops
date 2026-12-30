// 클리닉 플로우 — 인증 어댑터(authAdapter) & RBAC 권한 매트릭스 (v2.8.0)
// 현재: localAuthAdapter (브라우저 로컬 데모 인증 — 실제 비밀번호 입력 금지)
// 실운영 전환 시: Firebase Auth + Firestore Security Rules(서울 asia-northeast3) 어댑터로 교체
// [Codex 블라인드 레드팀 보안 불변식 3종 반영]
// 1. 권한 상승 차단: canManageAccounts는 대표원장(admin) 전용 고정, 자기 승격·보유 권한 초과 부여 금지
// 2. 퇴사자/비번변경 미완료 즉시 차단: 매 렌더·액션마다 status==='active' && !mustChangePassword 검증
//    (Firebase 전환 시 revokeRefreshTokens + Firestore Rules에서 매 요청 status/mustChangePassword 검증 필수)
// 3. 대표원장 전원 잠금 방지: 마지막 활성 admin 퇴사·강등 차단 (Firebase 전환 시 Firestore Transaction 필수)

export const ACCOUNT_CATEGORIES = [
  { id: 'admin', label: '대표원장', role: '원장', isAdmin: true, desc: '전 구간 관제 · 계정/권한 · 전체 정산 · 운영 분석 · 마스터 최고 권한' },
  { id: 'doctor', label: '일반 원장', role: '원장', isAdmin: false, desc: '시술대기 · 진행중 · 차팅 · 약처방 · 본인 포인트 정산' },
  { id: 'head_counselor', label: '총괄실장', role: '상담실장', isAdmin: false, desc: '상담·등록 · 근무표 편집 · OT 1차 승인 · 타인 기록 보정(감사로그)' },
  { id: 'counselor', label: '상담실장', role: '상담실장', isAdmin: false, desc: '시술 등록 · 추가상담 · 고객 보드 열람 · 본인 근무/홈케어' },
  { id: 'coord', label: '코디팀', role: '코디팀', isAdmin: false, desc: '접수 · 업무방 · 수납/처방 전달/주의사항 문자/귀가 완료' },
  { id: 'nurse', label: '간호팀', role: '간호팀', isAdmin: false, desc: '준비중 · 마취/주사마취 · 방 배정 · 원장 콜 · 기기 반납/투입' },
  { id: 'esthetic', label: '관리팀', role: '관리팀', isAdmin: false, desc: '관리 준비 · 관리 단독 완료 · 후관리 진정' },
  { id: 'tv_readonly', label: 'TV 현황판', role: '코디팀', isAdmin: false, readOnlyTv: true, desc: '도면 · 대기 큐 · 기기 상태 읽기 전용 (수정·채팅·매출·포인트 전면 차단)' },
];

export const PERMISSION_ITEMS = [
  { key: 'canRegisterEdit', label: '고객 등록 · 수정', group: '현장 운영' },
  { key: 'canOperateDesk', label: '업무방 · 수납/귀가 조작', group: '현장 운영' },
  { key: 'canOperatePrep', label: '준비중 · 마취 · 원장 콜', group: '현장 운영' },
  { key: 'canStartFinishProcDirect', label: '원장 시술 시작 · 완료(직접)', group: '현장 운영' },
  { key: 'canStartFinishProcProxy', label: '시술 대리 조작(2중 확인)', group: '현장 운영' },
  { key: 'canOperateAftercare', label: '후관리 · 귀가 완료 처리', group: '현장 운영' },
  { key: 'canDeleteProcInPrep', label: '시술 삭제 · 이월 · 부분취소', group: '현장 운영' },
  { key: 'canRevertCompletedProc', label: '완료 시술 되돌리기', group: '현장 운영' },
  { key: 'canRecordHomecare', label: '홈케어 판매 등록', group: '현장 운영' },
  { key: 'canOverrideRxLock', label: '처방 락 예외 해제(사유 기록)', group: '현장 운영' },
  { key: 'canEditCalendar', label: '근무표 편집 · 공지', group: '관리 · 열람' },
  { key: 'canApproveOt', label: 'OT 1차 확인 · 승인', group: '관리 · 열람' },
  { key: 'canEditOthersPersonal', label: '타인 개인 기록 보정(감사로그)', group: '관리 · 열람' },
  { key: 'canSeeAllDoctorPoints', label: '전체 원장 포인트 정산 열람', group: '관리 · 열람' },
  { key: 'canApproveSwap', label: '근무 교환 · 연차 최종 승인', group: '관리 · 열람' },
  { key: 'canEditRoomDevices', label: '평면도 기기 위치 · 반납 정책 편집', group: '관리 · 열람' },
  { key: 'canEditManuals', label: '직군별 시술 · 기기 매뉴얼 편집', group: '관리 · 열람' },
];

export const OVERRIDABLE_PERM_KEYS = new Set(PERMISSION_ITEMS.map((p) => p.key));

export function getCategoryMeta(categoryId) {
  return ACCOUNT_CATEGORIES.find((c) => c.id === categoryId) || ACCOUNT_CATEGORIES[4];
}

export function getCategoryDefaultPerms(categoryId) {
  const isAdmin = categoryId === 'admin';
  const isDoctor = categoryId === 'admin' || categoryId === 'doctor';
  const isHead = categoryId === 'head_counselor';
  const isCounselor = categoryId === 'head_counselor' || categoryId === 'counselor';
  const isCoord = categoryId === 'coord';
  const isNurse = categoryId === 'nurse';
  const isEsthetic = categoryId === 'esthetic';
  const isClinical = isNurse || isEsthetic;
  const isTv = categoryId === 'tv_readonly';

  if (isTv) {
    return {
      canRegisterEdit: false,
      canOperateDesk: false,
      canOperatePrep: false,
      canStartFinishProcDirect: false,
      canStartFinishProcProxy: false,
      canOperateAftercare: false,
      canDeleteProcInPrep: false,
      canRevertCompletedProc: false,
      canRecordHomecare: false,
      canOverrideRxLock: false,
      canEditCalendar: false,
      canApproveOt: false,
      canEditOthersPersonal: false,
      canSeeAllDoctorPoints: false,
      canApproveSwap: false,
      canEditRoomDevices: false,
      canEditManuals: false,
    };
  }

  return {
    canRegisterEdit: isCounselor || isCoord || isClinical || isDoctor,
    canOperateDesk: isCoord || isClinical || isAdmin,
    canOperatePrep: isClinical || isAdmin,
    canStartFinishProcDirect: isDoctor,
    canStartFinishProcProxy: isClinical,
    canOperateAftercare: isCoord || isClinical || isAdmin,
    canDeleteProcInPrep: isClinical || isCoord || isCounselor || isAdmin,
    canRevertCompletedProc: isAdmin || isDoctor || isClinical,
    canRecordHomecare: !isDoctor || isAdmin,
    canOverrideRxLock: isCoord || isClinical || isAdmin,
    canEditCalendar: isAdmin || isHead || isCounselor,
    canApproveOt: isAdmin || isHead,
    canEditOthersPersonal: isAdmin || isHead,
    canSeeAllDoctorPoints: isAdmin,
    canApproveSwap: isAdmin,
    canEditRoomDevices: isAdmin,
    canEditManuals: isAdmin,
  };
}

// 동기 폴백 + Web Crypto 비동기 SHA-256 솔트 해시 (로컬 데모 전용)
function fallbackHashHex(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function makeSalt() {
  if (globalThis.crypto?.getRandomValues) {
    const arr = new Uint8Array(8);
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 12);
}

export async function hashPassword(password, salt) {
  const payload = `clinic-ops:v2.8:${salt}:${String(password || '')}`;
  if (globalThis.crypto?.subtle) {
    try {
      const data = new TextEncoder().encode(payload);
      const buf = await globalThis.crypto.subtle.digest('SHA-256', data);
      return `sha256_${Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    } catch {
      // fall through
    }
  }
  return fallbackHashHex(payload);
}

function makeSeedAccount({ id, loginId, name, category, linkedDoctorId = '', demoPassword = '123456', mustChangePassword = false }) {
  const salt = `seed_${id}`;
  return {
    id,
    loginId,
    name,
    category,
    linkedDoctorId,
    salt,
    // 초기 시드 계정은 동기 폴백 해시와 demoPassword 매칭 둘 다 검증 가능하게 초기화
    passwordHash: fallbackHashHex(`clinic-ops:v2.8:${salt}:${demoPassword}`),
    hashAlgo: 'fb',
    mustChangePassword,
    status: 'active',
    permOverrides: {},
    createdAt: '2026-12-30',
    updatedAt: '2026-12-30',
  };
}

export function createInitialAccounts() {
  return [
    makeSeedAccount({ id: 'acc-admin', loginId: 'admin', name: '대표원장', category: 'admin', linkedDoctorId: 'doc-1' }),
    makeSeedAccount({ id: 'acc-doc1', loginId: 'doc1', name: '원장 A', category: 'doctor', linkedDoctorId: 'doc-1' }),
    makeSeedAccount({ id: 'acc-doc2', loginId: 'doc2', name: '원장 B', category: 'doctor', linkedDoctorId: 'doc-2' }),
    makeSeedAccount({ id: 'acc-head1', loginId: 'head1', name: '총괄실장 1', category: 'head_counselor' }),
    makeSeedAccount({ id: 'acc-coord1', loginId: 'coord1', name: '코디 1', category: 'coord' }),
    makeSeedAccount({ id: 'acc-nurse1', loginId: 'nurse1', name: '간호 1', category: 'nurse' }),
    makeSeedAccount({ id: 'acc-est1', loginId: 'est1', name: '관리 1', category: 'esthetic' }),
    makeSeedAccount({ id: 'acc-tv1', loginId: 'tv01', name: '원내 TV 현황판', category: 'tv_readonly' }),
  ];
}

export function createInitialAuthState() {
  return {
    adapter: 'local_demo',
    loggedInAccountId: 'acc-admin',
    accounts: createInitialAccounts(),
    lastLogoutReason: '',
  };
}

export function getLoggedInAccount(state) {
  const id = state?.auth?.loggedInAccountId;
  if (!id) return null;
  return (state.auth?.accounts || []).find((a) => a.id === id) || null;
}

export function countActiveAdmins(accounts) {
  return (accounts || []).filter((a) => a.category === 'admin' && a.status === 'active').length;
}

export function sanitizeOverrides(categoryId, rawOverrides) {
  if (categoryId === 'tv_readonly' || categoryId === 'admin') return {};
  const defaults = getCategoryDefaultPerms(categoryId);
  const clean = {};
  for (const [k, v] of Object.entries(rawOverrides || {})) {
    if (!OVERRIDABLE_PERM_KEYS.has(k)) continue;
    const boolVal = Boolean(v);
    if (boolVal !== Boolean(defaults[k])) clean[k] = boolVal;
  }
  return clean;
}

async function verifyAccountPassword(acc, password) {
  const raw = String(password || '');
  if (!acc || !raw) return false;
  if (acc.hashAlgo === 'fb' || String(acc.passwordHash || '').startsWith('fb_')) {
    return acc.passwordHash === fallbackHashHex(`clinic-ops:v2.8:${acc.salt}:${raw}`);
  }
  const hashed = await hashPassword(raw, acc.salt);
  return hashed === acc.passwordHash;
}

// localAuthAdapter — 추후 firebaseAuthAdapter로 교체되는 단일 인터페이스
export const localAuthAdapter = {
  async signIn(state, loginId, password) {
    const idNorm = String(loginId || '').trim().toLowerCase();
    const acc = (state.auth?.accounts || []).find((a) => a.loginId.toLowerCase() === idNorm);
    if (!acc) return { ok: false, error: '등록되지 않은 아이디입니다.' };
    if (acc.status !== 'active') return { ok: false, error: '퇴사(비활성) 처리된 계정입니다. 대표원장에게 문의해 주세요.' };
    const matched = await verifyAccountPassword(acc, password);
    if (!matched) return { ok: false, error: '비밀번호가 일치하지 않습니다.' };
    state.auth.loggedInAccountId = acc.id;
    state.auth.lastLogoutReason = '';
    return { ok: true, account: acc };
  },

  signOut(state, reason = '') {
    state.auth.loggedInAccountId = '';
    state.auth.lastLogoutReason = reason;
    return { ok: true };
  },

  async changePassword(state, accountId, currentPassword, newPassword) {
    const acc = (state.auth?.accounts || []).find((a) => a.id === accountId);
    if (!acc) return { ok: false, error: '계정을 찾을 수 없습니다.' };
    if (acc.status !== 'active') return { ok: false, error: '비활성 계정입니다.' };
    const matched = await verifyAccountPassword(acc, currentPassword);
    if (!matched) return { ok: false, error: '현재 비밀번호가 일치하지 않습니다.' };
    const nextPw = String(newPassword || '').trim();
    if (nextPw.length < 6) return { ok: false, error: '새 비밀번호는 6자 이상으로 입력해 주세요.' };
    if (nextPw === currentPassword) return { ok: false, error: '이전과 다른 새 비밀번호를 입력해 주세요.' };
    const salt = makeSalt();
    acc.salt = salt;
    acc.passwordHash = await hashPassword(nextPw, salt);
    acc.hashAlgo = acc.passwordHash.startsWith('sha256_') ? 'sha256' : 'fb';
    acc.mustChangePassword = false;
    acc.updatedAt = new Date().toISOString().slice(0, 10);
    return { ok: true, account: acc };
  },

  async createAccount(state, actorAccount, payload) {
    // 보안 불변식 #1: 대표원장(admin) 전용
    if (!actorAccount || actorAccount.category !== 'admin' || actorAccount.status !== 'active') {
      return { ok: false, error: '계정 생성은 활성 대표원장만 가능합니다.' };
    }
    const loginId = String(payload.loginId || '').trim().toLowerCase();
    const name = String(payload.name || '').trim();
    const category = ACCOUNT_CATEGORIES.some((c) => c.id === payload.category) ? payload.category : 'coord';
    const tempPw = String(payload.tempPassword || '').trim();
    if (!/^[a-z0-9._-]{3,32}$/.test(loginId)) {
      return { ok: false, error: '아이디는 영문 소문자·숫자·._- 3~32자로 입력해 주세요.' };
    }
    if (!name) return { ok: false, error: '표시 이름을 입력해 주세요.' };
    if (tempPw.length < 6) return { ok: false, error: '임시 비밀번호는 6자 이상이어야 합니다.' };
    if ((state.auth?.accounts || []).some((a) => a.loginId.toLowerCase() === loginId)) {
      return { ok: false, error: '이미 사용 중인 아이디입니다.' };
    }
    const salt = makeSalt();
    const passwordHash = await hashPassword(tempPw, salt);
    const acc = {
      id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      loginId,
      name,
      category,
      linkedDoctorId: category === 'admin' || category === 'doctor' ? (payload.linkedDoctorId || 'doc-1') : '',
      salt,
      passwordHash,
      hashAlgo: passwordHash.startsWith('sha256_') ? 'sha256' : 'fb',
      mustChangePassword: payload.mustChangePassword !== false,
      status: 'active',
      permOverrides: sanitizeOverrides(category, payload.permOverrides),
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    state.auth.accounts.push(acc);
    return { ok: true, account: acc };
  },

  updateAccount(state, actorAccount, targetId, patch) {
    if (!actorAccount || actorAccount.category !== 'admin' || actorAccount.status !== 'active') {
      return { ok: false, error: '계정·권한 수정은 활성 대표원장만 가능합니다.' };
    }
    const target = (state.auth?.accounts || []).find((a) => a.id === targetId);
    if (!target) return { ok: false, error: '대상 계정을 찾을 수 없습니다.' };
    const nextCat = ACCOUNT_CATEGORIES.some((c) => c.id === patch.category) ? patch.category : target.category;
    // 보안 불변식 #3: 마지막 활성 대표원장 강등 방지
    if (target.category === 'admin' && target.status === 'active' && nextCat !== 'admin') {
      if (countActiveAdmins(state.auth.accounts) <= 1) {
        return { ok: false, error: '마지막 활성 대표원장 계정의 등급은 내릴 수 없습니다.' };
      }
    }
    if (patch.name !== undefined && String(patch.name).trim()) target.name = String(patch.name).trim();
    target.category = nextCat;
    target.linkedDoctorId = nextCat === 'admin' || nextCat === 'doctor' ? (patch.linkedDoctorId || target.linkedDoctorId || 'doc-1') : '';
    target.permOverrides = sanitizeOverrides(nextCat, patch.permOverrides);
    target.updatedAt = new Date().toISOString().slice(0, 10);
    return { ok: true, account: target };
  },

  async resetPassword(state, actorAccount, targetId, tempPassword) {
    if (!actorAccount || actorAccount.category !== 'admin' || actorAccount.status !== 'active') {
      return { ok: false, error: '비밀번호 초기화는 활성 대표원장만 가능합니다.' };
    }
    const target = (state.auth?.accounts || []).find((a) => a.id === targetId);
    if (!target) return { ok: false, error: '대상 계정을 찾을 수 없습니다.' };
    const nextPw = String(tempPassword || '').trim();
    if (nextPw.length < 6) return { ok: false, error: '임시 비밀번호는 6자 이상이어야 합니다.' };
    const salt = makeSalt();
    target.salt = salt;
    target.passwordHash = await hashPassword(nextPw, salt);
    target.hashAlgo = target.passwordHash.startsWith('sha256_') ? 'sha256' : 'fb';
    target.mustChangePassword = true;
    target.updatedAt = new Date().toISOString().slice(0, 10);
    return { ok: true, account: target };
  },

  setAccountStatus(state, actorAccount, targetId, nextStatus) {
    if (!actorAccount || actorAccount.category !== 'admin' || actorAccount.status !== 'active') {
      return { ok: false, error: '계정 상태 변경은 활성 대표원장만 가능합니다.' };
    }
    const target = (state.auth?.accounts || []).find((a) => a.id === targetId);
    if (!target) return { ok: false, error: '대상 계정을 찾을 수 없습니다.' };
    const status = nextStatus === 'retired' ? 'retired' : 'active';
    // 보안 불변식 #3: 마지막 활성 대표원장 퇴사 차단 방지
    if (target.category === 'admin' && target.status === 'active' && status === 'retired') {
      if (countActiveAdmins(state.auth.accounts) <= 1) {
        return { ok: false, error: '마지막 활성 대표원장 계정은 퇴사 차단할 수 없습니다.' };
      }
    }
    target.status = status;
    target.updatedAt = new Date().toISOString().slice(0, 10);
    // 보안 불변식 #2: 퇴사 처리 시 대상 세션 즉시 무효화
    if (status === 'retired' && state.auth.loggedInAccountId === target.id) {
      state.auth.loggedInAccountId = '';
      state.auth.lastLogoutReason = '퇴사(비활성) 처리되어 세션이 종료되었습니다.';
    }
    return { ok: true, account: target };
  },
};

let currentAuthAdapter = localAuthAdapter;

export function getActiveAuthAdapter() {
  return currentAuthAdapter;
}

export function setActiveAuthAdapter(adapter) {
  if (adapter) currentAuthAdapter = adapter;
}

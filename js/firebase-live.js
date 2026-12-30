// 케어플로우 (CareFlow) — Firebase 실운영 어댑터 (서울 asia-northeast3, v3.1.0)
// careflow-ops.web.app / careflow-ops.firebaseapp.com 또는 ?mode=live 에서만 자동 활성화
// GitHub Pages 공개 체험판 및 Playwright 로컬 E2E는 기존 localAuthAdapter/localStoreAdapter 유지

import { DOC_DOMAINS, extractDomainPayload } from './store.js?v=3.1.1';

export const FIREBASE_CONFIG = {
  projectId: 'careflow-ops',
  appId: '1:321135945503:web:33e065ea412c6d7c09322a',
  storageBucket: 'careflow-ops.firebasestorage.app',
  apiKey: 'AIzaSyBUQ43aM-eTKjv9p08NFNiKQkDQ_TLd-lY',
  authDomain: 'careflow-ops.firebaseapp.com',
  messagingSenderId: '321135945503',
};

const FIREBASE_CDN = 'https://www.gstatic.com/firebasejs/11.6.0';
const REGION = 'asia-northeast3';
const INTERNAL_EMAIL_DOMAIN = 'careflow.internal';

export function isFirebaseLiveMode() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'demo') return false;
  if (params.get('mode') === 'live') return true;
  const host = String(window.location.hostname || '').toLowerCase();
  return host === 'careflow-ops.web.app' || host === 'careflow-ops.firebaseapp.com';
}

function loginIdToEmail(loginId) {
  const clean = String(loginId || '').trim().toLowerCase();
  return clean.includes('@') ? clean : `${clean}@${INTERNAL_EMAIL_DOMAIN}`;
}

function friendlyAuthError(err) {
  const code = String(err?.code || '');
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return '아이디 또는 비밀번호가 일치하지 않습니다.';
  }
  if (code.includes('user-disabled')) {
    return '퇴사(비활성) 처리된 계정입니다. 대표원장에게 문의해 주세요.';
  }
  if (code.includes('too-many-requests')) {
    return '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (code.includes('network-request-failed')) {
    return '네트워크 연결을 확인해 주세요.';
  }
  return err?.message || '인증 처리 중 오류가 발생했습니다.';
}

function normalizeAccountDoc(id, data) {
  return {
    id,
    uid: id,
    loginId: data.loginId || '',
    name: data.name || '직원',
    category: data.category || 'coord',
    linkedDoctorId: data.linkedDoctorId || '',
    status: data.status || 'active',
    mustChangePassword: Boolean(data.mustChangePassword),
    permOverrides: data.permOverrides && typeof data.permOverrides === 'object' ? data.permOverrides : {},
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString().slice(0, 10) : '',
    updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString().slice(0, 10) : '',
  };
}

export async function createFirebaseLiveAdapters({ getState, onRemoteUpdate, onAuthChanged }) {
  const [appMod, authMod, fsMod, fnMod] = await Promise.all([
    import(`${FIREBASE_CDN}/firebase-app.js`),
    import(`${FIREBASE_CDN}/firebase-auth.js`),
    import(`${FIREBASE_CDN}/firebase-firestore.js`),
    import(`${FIREBASE_CDN}/firebase-functions.js`),
  ]);

  const fbApp = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
  const auth = authMod.getAuth(fbApp);
  const db = fsMod.getFirestore(fbApp);
  const functions = fnMod.getFunctions(fbApp, REGION);

  let serverTimeOffsetMs = 0;
  let activeUnsubs = [];
  let applyingRemote = false;
  const writeTimers = new Map();
  const pendingDomains = new Set();

  function clearSubscriptions() {
    activeUnsubs.forEach((u) => {
      try {
        u();
      } catch {
        // ignore
      }
    });
    activeUnsubs = [];
  }

  async function refreshAccountsIntoState(state, uid, myProfile) {
    if (!state.auth) state.auth = { adapter: 'firebase_live', loggedInAccountId: '', accounts: [], lastLogoutReason: '' };
    state.auth.adapter = 'firebase_live';
    if (!uid || !myProfile) {
      state.auth.loggedInAccountId = '';
      state.auth.accounts = [];
      return;
    }
    const accMap = new Map();
    accMap.set(uid, normalizeAccountDoc(uid, myProfile));

    if (myProfile.status === 'active' && !myProfile.mustChangePassword) {
      try {
        if (myProfile.category === 'admin') {
          const snap = await fsMod.getDocs(fsMod.collection(db, 'staff_profiles'));
          snap.forEach((d) => accMap.set(d.id, normalizeAccountDoc(d.id, d.data())));
        } else if (myProfile.category !== 'tv_readonly') {
          const snap = await fsMod.getDocs(fsMod.collection(db, 'staff_directory'));
          snap.forEach((d) => {
            if (!accMap.has(d.id)) accMap.set(d.id, normalizeAccountDoc(d.id, d.data()));
          });
        }
      } catch {
        // Keep own profile at minimum
      }
    }

    state.auth.accounts = Array.from(accMap.values());
    state.auth.loggedInAccountId = uid;
  }

  function startDomainSubscriptions(myProfile) {
    clearSubscriptions();
    if (!myProfile || myProfile.status !== 'active' || myProfile.mustChangePassword) return;

    const isTv = myProfile.category === 'tv_readonly';
    const isManager = myProfile.category === 'admin' || myProfile.category === 'head_counselor';
    const domains = isTv
      ? ['meta', 'cards', 'devices']
      : isManager
        ? ['meta', 'cards', 'chat', 'devices', 'settings', 'hr', 'hr_admin']
        : ['meta', 'cards', 'chat', 'devices', 'settings', 'hr'];

    // Watch own profile in real-time so retire / password reset takes effect immediately
    const myProfUnsub = fsMod.onSnapshot(
      fsMod.doc(db, 'staff_profiles', myProfile.uid),
      (snap) => {
        const state = getState();
        if (!snap.exists()) {
          authMod.signOut(auth).catch(() => {});
          return;
        }
        const latest = normalizeAccountDoc(snap.id, snap.data());
        const idx = (state.auth?.accounts || []).findIndex((a) => a.id === latest.id);
        if (idx >= 0) state.auth.accounts[idx] = latest;
        else state.auth.accounts.push(latest);
        if (latest.status !== 'active') {
          state.auth.loggedInAccountId = '';
          state.auth.lastLogoutReason = '퇴사(비활성) 처리되어 세션이 종료되었습니다.';
          clearSubscriptions();
          authMod.signOut(auth).catch(() => {});
        }
        onRemoteUpdate('auth');
      },
      () => {}
    );
    activeUnsubs.push(myProfUnsub);

    for (const domain of domains) {
      const unsub = fsMod.onSnapshot(
        fsMod.doc(db, 'clinic_domains', domain),
        (snap) => {
          if (!snap.exists()) return;
          const docData = snap.data();
          if (!docData || !docData.data) return;
          if (docData.updatedAt?.toMillis) {
            const diff = docData.updatedAt.toMillis() - Date.now();
            if (Math.abs(diff) < 3600_000) serverTimeOffsetMs = diff;
          }
          const state = getState();
          state._docRevs = state._docRevs || {};
          const incomingRev = Number(docData.rev) || 1;
          if (state._docRevs[domain] === incomingRev) return;

          applyingRemote = true;
          try {
            Object.assign(state, docData.data);
            state._docRevs[domain] = incomingRev;
            if (domain === 'cards') {
              for (const c of state.cards || []) {
                if (typeof c._rev !== 'number') c._rev = 1;
              }
            }
          } finally {
            applyingRemote = false;
          }
          onRemoteUpdate(domain === 'hr_admin' ? 'hr' : domain);
        },
        () => {}
      );
      activeUnsubs.push(unsub);
    }
  }

  async function flushDomainToFirestore(state, domain) {
    const user = auth.currentUser;
    if (!user) return;
    const acc = (state.auth?.accounts || []).find((a) => a.id === user.uid);
    if (!acc || acc.status !== 'active' || acc.mustChangePassword || acc.category === 'tv_readonly') return;
    if (domain === 'settings' && acc.category !== 'admin') return;
    if (domain === 'hr_admin' && acc.category !== 'admin' && acc.category !== 'head_counselor') return;

    const payload = extractDomainPayload(state, domain);
    if (!payload) return;

    const ref = fsMod.doc(db, 'clinic_domains', domain);
    try {
      await fsMod.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const curRev = snap.exists() ? Number(snap.data()?.rev) || 0 : 0;
        const nextRev = curRev + 1;
        const body = {
          rev: nextRev,
          updatedAt: fsMod.serverTimestamp(),
          updatedByUid: user.uid,
          updatedByName: String(acc.name || acc.loginId || '직원').slice(0, 50),
          data: JSON.parse(JSON.stringify(payload)),
        };
        if (snap.exists()) tx.update(ref, body);
        else tx.set(ref, body);
        state._docRevs = state._docRevs || {};
        state._docRevs[domain] = nextRev;
      });
    } catch (err) {
      console.warn(`[CareFlow Firestore] ${domain} save skipped:`, err?.code || err?.message);
    }
  }

  const firebaseStoreAdapter = {
    name: 'firebase_firestore',

    getServerNowMs() {
      return Date.now() + serverTimeOffsetMs;
    },

    setServerTimeOffset(offsetMs) {
      serverTimeOffsetMs = Number(offsetMs) || 0;
    },

    getAdapterInfo() {
      return {
        adapter: 'firebase_firestore',
        projectId: FIREBASE_CONFIG.projectId,
        region: REGION,
        domains: DOC_DOMAINS.length,
        serverTimeOffsetMs,
        firebaseSwapReady: true,
      };
    },

    hydrateFromDomainDocs(baseState) {
      baseState._docRevs = baseState._docRevs || {};
      return { state: baseState, hydrated: false };
    },

    saveDomains(state, domains = DOC_DOMAINS) {
      if (applyingRemote) return { ok: true, revs: state._docRevs || {} };
      const targetDomains = Array.isArray(domains) && domains.length ? domains : DOC_DOMAINS;
      for (const rawDomain of targetDomains) {
        if (rawDomain === 'auth') continue;
        const expanded = rawDomain === 'hr' ? ['hr', 'hr_admin'] : [rawDomain];
        for (const d of expanded) {
          pendingDomains.add(d);
          if (writeTimers.has(d)) clearTimeout(writeTimers.get(d));
          const timer = setTimeout(() => {
            writeTimers.delete(d);
            pendingDomains.delete(d);
            flushDomainToFirestore(state, d);
          }, 250);
          writeTimers.set(d, timer);
        }
      }
      return { ok: true, revs: state._docRevs || {} };
    },

    commitCardMutation(state, cardId, expectedCardRev, mutator) {
      const card = (state.cards || []).find((c) => c.id === cardId);
      if (!card) return { ok: false, error: '카드를 찾을 수 없습니다.' };
      const curRev = typeof card._rev === 'number' ? card._rev : 1;
      if (expectedCardRev != null && curRev !== expectedCardRev) {
        return {
          ok: false,
          conflict: true,
          currentRev: curRev,
          error: '다른 기기에서 방금 수정되었습니다. 최신 상태를 확인해 주세요.',
        };
      }
      mutator(card);
      card._rev = curRev + 1;
      card._updatedAtMs = this.getServerNowMs();
      this.saveDomains(state, ['cards', 'meta']);
      return { ok: true, rev: card._rev, card };
    },

    subscribe() {
      // Real-time subscriptions are managed by onAuthStateChanged -> startDomainSubscriptions
      return () => clearSubscriptions();
    },
  };

  const firebaseAuthAdapter = {
    async signIn(state, loginId, password) {
      try {
        const email = loginIdToEmail(loginId);
        const cred = await authMod.signInWithEmailAndPassword(auth, email, String(password || ''));
        const uid = cred.user.uid;
        const profSnap = await fsMod.getDoc(fsMod.doc(db, 'staff_profiles', uid));
        if (!profSnap.exists()) {
          await authMod.signOut(auth);
          return { ok: false, error: '직원 프로필이 등록되지 않은 계정입니다.' };
        }
        const profile = profSnap.data();
        if (profile.status !== 'active') {
          await authMod.signOut(auth);
          return { ok: false, error: '퇴사(비활성) 처리된 계정입니다. 대표원장에게 문의해 주세요.' };
        }
        await refreshAccountsIntoState(state, uid, { ...profile, uid });
        state.auth.lastLogoutReason = '';
        startDomainSubscriptions({ ...profile, uid });
        const acc = (state.auth.accounts || []).find((a) => a.id === uid);
        return { ok: true, account: acc };
      } catch (err) {
        return { ok: false, error: friendlyAuthError(err) };
      }
    },

    signOut(state, reason = '') {
      clearSubscriptions();
      state.auth.loggedInAccountId = '';
      state.auth.lastLogoutReason = reason;
      authMod.signOut(auth).catch(() => {});
      return { ok: true };
    },

    async changePassword(state, accountId, currentPassword, newPassword) {
      const user = auth.currentUser;
      if (!user || user.uid !== accountId) {
        return { ok: false, error: '로그인 세션을 찾을 수 없습니다.' };
      }
      const nextPw = String(newPassword || '').trim();
      if (nextPw.length < 6) return { ok: false, error: '새 비밀번호는 6자 이상으로 입력해 주세요.' };
      if (nextPw === currentPassword) return { ok: false, error: '이전과 다른 새 비밀번호를 입력해 주세요.' };
      try {
        const cred = authMod.EmailAuthProvider.credential(user.email, String(currentPassword || ''));
        await authMod.reauthenticateWithCredential(user, cred);
        const call = fnMod.httpsCallable(functions, 'changeMyPassword');
        await call({ newPassword: nextPw });
        // Re-sign-in so client gets fresh token after server password update
        await authMod.signInWithEmailAndPassword(auth, user.email, nextPw);
        const profSnap = await fsMod.getDoc(fsMod.doc(db, 'staff_profiles', user.uid));
        if (profSnap.exists()) {
          const profile = { ...profSnap.data(), uid: user.uid };
          await refreshAccountsIntoState(state, user.uid, profile);
          startDomainSubscriptions(profile);
        }
        const acc = (state.auth.accounts || []).find((a) => a.id === user.uid);
        return { ok: true, account: acc };
      } catch (err) {
        return { ok: false, error: friendlyAuthError(err) };
      }
    },

    async createAccount(state, _actorAccount, payload) {
      try {
        const call = fnMod.httpsCallable(functions, 'adminCreateStaff');
        const res = await call(payload);
        const acc = res.data?.account;
        if (acc) {
          state.auth.accounts.push(acc);
        }
        return { ok: true, account: acc };
      } catch (err) {
        return { ok: false, error: err?.message || '계정 생성에 실패했습니다.' };
      }
    },

    async updateAccount(state, _actorAccount, targetId, patch) {
      try {
        const call = fnMod.httpsCallable(functions, 'adminUpdateStaff');
        const res = await call({ targetUid: targetId, ...patch });
        const acc = res.data?.account;
        if (acc) {
          const idx = state.auth.accounts.findIndex((a) => a.id === targetId);
          if (idx >= 0) state.auth.accounts[idx] = acc;
        }
        return { ok: true, account: acc };
      } catch (err) {
        return { ok: false, error: err?.message || '계정 수정에 실패했습니다.' };
      }
    },

    async resetPassword(state, _actorAccount, targetId, tempPassword) {
      try {
        const call = fnMod.httpsCallable(functions, 'adminResetStaffPassword');
        await call({ targetUid: targetId, tempPassword });
        const acc = state.auth.accounts.find((a) => a.id === targetId);
        if (acc && acc.category !== 'tv_readonly') acc.mustChangePassword = true;
        return { ok: true, account: acc };
      } catch (err) {
        return { ok: false, error: err?.message || '비밀번호 초기화에 실패했습니다.' };
      }
    },

    async setAccountStatus(state, _actorAccount, targetId, nextStatus) {
      try {
        const call = fnMod.httpsCallable(functions, 'adminSetStaffStatus');
        const res = await call({ targetUid: targetId, status: nextStatus });
        const acc = state.auth.accounts.find((a) => a.id === targetId);
        if (acc) acc.status = nextStatus;
        return { ok: true, account: acc || res.data?.account };
      } catch (err) {
        return { ok: false, error: err?.message || '계정 상태 변경에 실패했습니다.' };
      }
    },

    async bootstrapInitialOwner({ setupCode, loginId, name, password }) {
      try {
        const call = fnMod.httpsCallable(functions, 'bootstrapInitialOwner');
        const res = await call({ setupCode, loginId, name, password });
        return { ok: true, data: res.data };
      } catch (err) {
        return { ok: false, error: err?.message || '초기 대표원장 설정에 실패했습니다.' };
      }
    },
  };

  // Restore existing Firebase Auth session on reload
  authMod.onAuthStateChanged(auth, async (user) => {
    const state = getState();
    state.auth = state.auth || { adapter: 'firebase_live', loggedInAccountId: '', accounts: [], lastLogoutReason: '' };
    state.auth.adapter = 'firebase_live';
    if (!user) {
      clearSubscriptions();
      state.auth.loggedInAccountId = '';
      onAuthChanged(null);
      return;
    }
    try {
      const profSnap = await fsMod.getDoc(fsMod.doc(db, 'staff_profiles', user.uid));
      if (!profSnap.exists() || profSnap.data()?.status !== 'active') {
        clearSubscriptions();
        state.auth.loggedInAccountId = '';
        await authMod.signOut(auth);
        onAuthChanged(null);
        return;
      }
      const profile = { ...profSnap.data(), uid: user.uid };
      await refreshAccountsIntoState(state, user.uid, profile);
      startDomainSubscriptions(profile);
      onAuthChanged((state.auth.accounts || []).find((a) => a.id === user.uid) || null);
    } catch {
      onAuthChanged(null);
    }
  });

  return { firebaseAuthAdapter, firebaseStoreAdapter };
}

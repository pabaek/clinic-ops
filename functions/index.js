// CareFlow Cloud Functions (v2, asia-northeast3)
// Enforces 3 RBAC Security Invariants via Admin SDK + Firestore Transactions:
// 1. Only active admin (대표원장) can create/update/reset/retire staff accounts (no privilege escalation).
// 2. Retired accounts are immediately disabled + refresh tokens revoked + Firestore Rules blocked.
// 3. Last active admin cannot be demoted or retired (enforced inside Firestore Transaction).

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();

const REGION = 'asia-northeast3';
const CALL_OPTS = { region: REGION, maxInstances: 10, cors: true };
const INTERNAL_EMAIL_DOMAIN = 'careflow.internal';

const VALID_CATEGORIES = new Set([
  'admin',
  'doctor',
  'head_counselor',
  'counselor',
  'coord',
  'nurse',
  'esthetic',
  'tv_readonly',
]);

const OVERRIDABLE_PERM_KEYS = new Set([
  'canRegisterEdit',
  'canOperateDesk',
  'canOperatePrep',
  'canStartFinishProcDirect',
  'canStartFinishProcProxy',
  'canOperateAftercare',
  'canDeleteProcInPrep',
  'canRevertCompletedProc',
  'canRecordHomecare',
  'canOverrideRxLock',
  'canEditCalendar',
  'canApproveOt',
  'canEditOthersPersonal',
  'canSeeAllDoctorPoints',
  'canApproveSwap',
  'canEditRoomDevices',
  'canEditManuals',
]);

function normalizeLoginId(raw) {
  return String(raw || '').trim().toLowerCase();
}

function isValidLoginId(loginId) {
  return /^[a-z0-9._-]{3,32}$/.test(loginId);
}

function loginIdToEmail(loginId) {
  return `${loginId}@${INTERNAL_EMAIL_DOMAIN}`;
}

function sanitizeOverrides(category, raw) {
  if (category === 'admin' || category === 'tv_readonly') return {};
  const clean = {};
  if (!raw || typeof raw !== 'object') return clean;
  for (const [k, v] of Object.entries(raw)) {
    if (OVERRIDABLE_PERM_KEYS.has(k)) clean[k] = Boolean(v);
  }
  return clean;
}

async function assertTokenNotRevoked(auth, request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  const userRecord = await auth.getUser(uid);
  if (userRecord.disabled) {
    throw new HttpsError('permission-denied', '비활성(퇴사) 처리된 계정입니다.');
  }
  const validAfterMs = userRecord.tokensValidAfterTime ? Date.parse(userRecord.tokensValidAfterTime) : 0;
  const iatMs = Number(request.auth.token?.iat || 0) * 1000;
  if (validAfterMs && iatMs && iatMs < validAfterMs - 1000) {
    throw new HttpsError('unauthenticated', '세션이 만료되었습니다. 다시 로그인해 주세요.');
  }
  return userRecord;
}

async function requireActiveAdmin(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  }
  const auth = getAuth();
  await assertTokenNotRevoked(auth, request);
  const db = getFirestore();
  const snap = await db.collection('staff_profiles').doc(request.auth.uid).get();
  if (!snap.exists) {
    throw new HttpsError('permission-denied', '등록된 직원 계정이 아닙니다.');
  }
  const profile = snap.data();
  if (profile.status !== 'active' || profile.mustChangePassword) {
    throw new HttpsError('permission-denied', '활성 상태이며 비밀번호 변경을 마친 계정만 가능합니다.');
  }
  if (profile.category !== 'admin') {
    throw new HttpsError('permission-denied', '대표원장 전용 기능입니다.');
  }
  return profile;
}

function buildDirectoryEntry(profile) {
  return {
    uid: profile.uid,
    loginId: profile.loginId,
    name: profile.name,
    category: profile.category,
    linkedDoctorId: profile.linkedDoctorId || '',
    status: profile.status,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

// 1. One-time initial owner bootstrap (requires one-time setupCode stored in system_meta/bootstrap_key; permanently locks after first admin)
exports.bootstrapInitialOwner = onCall(CALL_OPTS, async (request) => {
  const setupCode = String(request.data?.setupCode || '').trim();
  const loginId = normalizeLoginId(request.data?.loginId || 'admin');
  const name = String(request.data?.name || '대표원장').trim().slice(0, 40);
  const password = String(request.data?.password || '');

  if (!setupCode) {
    throw new HttpsError('permission-denied', '초기 설정 코드(setupCode)가 필요합니다.');
  }
  if (!isValidLoginId(loginId)) {
    throw new HttpsError('invalid-argument', '아이디는 영문 소문자·숫자·._- 3~32자여야 합니다.');
  }
  if (!name) {
    throw new HttpsError('invalid-argument', '표시 이름을 입력해 주세요.');
  }
  if (password.length < 8) {
    throw new HttpsError('invalid-argument', '초기 대표원장 비밀번호는 8자 이상이어야 합니다.');
  }

  const db = getFirestore();
  const auth = getAuth();
  const lockRef = db.collection('system_meta').doc('bootstrap');

  // Step A: Verify setupCode & claim bootstrap lock atomically in a transaction
  await db.runTransaction(async (tx) => {
    const lockSnap = await tx.get(lockRef);
    if (!lockSnap.exists) {
      throw new HttpsError('failed-precondition', '초기 설정 코드가 준비되지 않았습니다. 관리자에게 문의해 주세요.');
    }
    const lockData = lockSnap.data() || {};
    if (lockData.completed === true || lockData.claiming === true) {
      throw new HttpsError('failed-precondition', '이미 초기 대표원장 설정이 진행 중이거나 완료되었습니다.');
    }
    if (!lockData.setupCode || lockData.setupCode !== setupCode) {
      throw new HttpsError('permission-denied', '초기 설정 코드가 일치하지 않습니다.');
    }
    const existing = await tx.get(db.collection('staff_profiles').limit(1));
    if (!existing.empty) {
      throw new HttpsError('failed-precondition', '이미 등록된 계정이 존재합니다.');
    }
    tx.update(lockRef, {
      claiming: true,
      claimingAt: FieldValue.serverTimestamp(),
      loginId,
    });
  });

  // Step B: Create Auth user & write profile; rollback claiming flag on failure
  let userRecord = null;
  try {
    userRecord = await auth.createUser({
      email: loginIdToEmail(loginId),
      password,
      displayName: name,
      disabled: false,
    });
    await auth.setCustomUserClaims(userRecord.uid, { role: 'admin', status: 'active' });

    const profile = {
      uid: userRecord.uid,
      loginId,
      name,
      category: 'admin',
      linkedDoctorId: 'doc-1',
      status: 'active',
      mustChangePassword: false,
      permOverrides: {},
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const batch = db.batch();
    batch.set(db.collection('staff_profiles').doc(userRecord.uid), profile);
    batch.set(db.collection('staff_directory').doc(userRecord.uid), buildDirectoryEntry(profile));
    batch.set(lockRef, {
      completed: true,
      claiming: false,
      ownerUid: userRecord.uid,
      loginId,
      completedAt: FieldValue.serverTimestamp(),
    });
    batch.set(db.collection('audit_logs').doc(), {
      action: 'bootstrap_owner',
      targetId: userRecord.uid,
      detail: `초기 대표원장(${loginId}) 계정 생성`,
      actorUid: userRecord.uid,
      actorName: name,
      actorRole: 'admin',
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return { ok: true, uid: userRecord.uid, loginId, name };
  } catch (err) {
    if (userRecord) {
      await auth.deleteUser(userRecord.uid).catch(() => {});
    }
    await lockRef.update({ claiming: false }).catch(() => {});
    if (err instanceof HttpsError) throw err;
    throw new HttpsError('internal', err?.message || '초기 대표원장 생성에 실패했습니다.');
  }
});

// 2. Admin: Create new staff account
exports.adminCreateStaff = onCall(CALL_OPTS, async (request) => {
  const actor = await requireActiveAdmin(request);
  const loginId = normalizeLoginId(request.data?.loginId);
  const name = String(request.data?.name || '').trim().slice(0, 40);
  const category = VALID_CATEGORIES.has(request.data?.category) ? request.data.category : null;
  const tempPassword = String(request.data?.tempPassword || '');
  const mustChangePassword = request.data?.mustChangePassword !== false;
  const linkedDoctorId =
    category === 'admin' || category === 'doctor'
      ? String(request.data?.linkedDoctorId || 'doc-1').trim().slice(0, 40)
      : '';
  const permOverrides = sanitizeOverrides(category, request.data?.permOverrides);

  if (!isValidLoginId(loginId)) {
    throw new HttpsError('invalid-argument', '아이디는 영문 소문자·숫자·._- 3~32자여야 합니다.');
  }
  if (!name) {
    throw new HttpsError('invalid-argument', '표시 이름을 입력해 주세요.');
  }
  if (!category) {
    throw new HttpsError('invalid-argument', '유효하지 않은 계정 카테고리입니다.');
  }
  if (tempPassword.length < 6) {
    throw new HttpsError('invalid-argument', '임시 비밀번호는 6자 이상이어야 합니다.');
  }

  const db = getFirestore();
  const auth = getAuth();

  // Check duplicate loginId
  const dup = await db.collection('staff_profiles').where('loginId', '==', loginId).limit(1).get();
  if (!dup.empty) {
    throw new HttpsError('already-exists', '이미 사용 중인 아이디입니다.');
  }

  let userRecord = null;
  try {
    userRecord = await auth.createUser({
      email: loginIdToEmail(loginId),
      password: tempPassword,
      displayName: name,
      disabled: false,
    });
    await auth.setCustomUserClaims(userRecord.uid, { role: category, status: 'active' });

    const profile = {
      uid: userRecord.uid,
      loginId,
      name,
      category,
      linkedDoctorId,
      status: 'active',
      mustChangePassword: category === 'tv_readonly' ? false : mustChangePassword,
      permOverrides,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const batch = db.batch();
    batch.set(db.collection('staff_profiles').doc(userRecord.uid), profile);
    batch.set(db.collection('staff_directory').doc(userRecord.uid), buildDirectoryEntry(profile));
    batch.set(db.collection('audit_logs').doc(), {
      action: 'account_create',
      targetId: userRecord.uid,
      detail: `${loginId} (${category}) 계정 생성`,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.category,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return {
      ok: true,
      account: {
        id: userRecord.uid,
        uid: userRecord.uid,
        loginId,
        name,
        category,
        linkedDoctorId,
        status: 'active',
        mustChangePassword: profile.mustChangePassword,
        permOverrides,
      },
    };
  } catch (err) {
    if (userRecord) {
      await auth.deleteUser(userRecord.uid).catch(() => {});
    }
    if (err?.code === 'auth/email-already-exists') {
      throw new HttpsError('already-exists', '이미 사용 중인 아이디입니다.');
    }
    if (err instanceof HttpsError) throw err;
    throw new HttpsError('internal', err?.message || '계정 생성에 실패했습니다.');
  }
});

// 3. Admin: Update staff role/name/permissions (with Transaction last-admin protection)
exports.adminUpdateStaff = onCall(CALL_OPTS, async (request) => {
  const actor = await requireActiveAdmin(request);
  const targetUid = String(request.data?.targetUid || '').trim();
  if (!targetUid) {
    throw new HttpsError('invalid-argument', '대상 계정이 지정되지 않았습니다.');
  }

  const db = getFirestore();
  const auth = getAuth();
  const targetRef = db.collection('staff_profiles').doc(targetUid);
  const dirRef = db.collection('staff_directory').doc(targetUid);

  const updated = await db.runTransaction(async (tx) => {
    const snap = await tx.get(targetRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', '대상 계정을 찾을 수 없습니다.');
    }
    const cur = snap.data();
    const nextCat = VALID_CATEGORIES.has(request.data?.category) ? request.data.category : cur.category;
    const nextName = String(request.data?.name || cur.name).trim().slice(0, 40) || cur.name;
    const nextLinkedDoctor =
      nextCat === 'admin' || nextCat === 'doctor'
        ? String(request.data?.linkedDoctorId || cur.linkedDoctorId || 'doc-1').trim().slice(0, 40)
        : '';
    const nextOverrides = sanitizeOverrides(nextCat, request.data?.permOverrides);

    // Invariant #3: Prevent demoting the last active admin
    if (cur.category === 'admin' && cur.status === 'active' && nextCat !== 'admin') {
      const adminsSnap = await tx.get(
        db.collection('staff_profiles').where('category', '==', 'admin').where('status', '==', 'active')
      );
      if (adminsSnap.size <= 1) {
        throw new HttpsError('failed-precondition', '마지막 활성 대표원장 계정의 등급은 내릴 수 없습니다.');
      }
    }

    const nextProfile = {
      ...cur,
      name: nextName,
      category: nextCat,
      linkedDoctorId: nextLinkedDoctor,
      permOverrides: nextOverrides,
      updatedAt: FieldValue.serverTimestamp(),
    };

    tx.update(targetRef, {
      name: nextName,
      category: nextCat,
      linkedDoctorId: nextLinkedDoctor,
      permOverrides: nextOverrides,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(dirRef, buildDirectoryEntry(nextProfile), { merge: true });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'account_update',
      targetId: targetUid,
      detail: `${cur.loginId} 카테고리(${nextCat})·권한 수정`,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.category,
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      id: targetUid,
      uid: targetUid,
      loginId: cur.loginId,
      name: nextName,
      category: nextCat,
      linkedDoctorId: nextLinkedDoctor,
      status: cur.status,
      mustChangePassword: Boolean(cur.mustChangePassword),
      permOverrides: nextOverrides,
    };
  });

  await auth.updateUser(targetUid, { displayName: updated.name });
  await auth.setCustomUserClaims(targetUid, { role: updated.category, status: updated.status });

  return { ok: true, account: updated };
});

// 4. Admin: Reset staff password + force change + revoke active sessions
exports.adminResetStaffPassword = onCall(CALL_OPTS, async (request) => {
  const actor = await requireActiveAdmin(request);
  const targetUid = String(request.data?.targetUid || '').trim();
  const tempPassword = String(request.data?.tempPassword || '');

  if (!targetUid) throw new HttpsError('invalid-argument', '대상 계정이 지정되지 않았습니다.');
  if (tempPassword.length < 6) {
    throw new HttpsError('invalid-argument', '임시 비밀번호는 6자 이상이어야 합니다.');
  }

  const db = getFirestore();
  const auth = getAuth();
  const targetRef = db.collection('staff_profiles').doc(targetUid);
  const snap = await targetRef.get();
  if (!snap.exists) throw new HttpsError('not-found', '대상 계정을 찾을 수 없습니다.');
  const cur = snap.data();

  await auth.updateUser(targetUid, { password: tempPassword });
  await auth.revokeRefreshTokens(targetUid);

  const batch = db.batch();
  batch.update(targetRef, {
    mustChangePassword: cur.category === 'tv_readonly' ? false : true,
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('audit_logs').doc(), {
    action: 'password_reset',
    targetId: targetUid,
    detail: `${cur.loginId} 임시 비밀번호 초기화 및 세션 무효화`,
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: actor.category,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return { ok: true, targetUid };
});

// 5. Admin: Retire / Reactivate staff (Transaction last-admin check + Auth disable + revoke tokens)
exports.adminSetStaffStatus = onCall(CALL_OPTS, async (request) => {
  const actor = await requireActiveAdmin(request);
  const targetUid = String(request.data?.targetUid || '').trim();
  const nextStatus = request.data?.status === 'retired' ? 'retired' : 'active';

  if (!targetUid) throw new HttpsError('invalid-argument', '대상 계정이 지정되지 않았습니다.');

  const db = getFirestore();
  const auth = getAuth();
  const targetRef = db.collection('staff_profiles').doc(targetUid);
  const dirRef = db.collection('staff_directory').doc(targetUid);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(targetRef);
    if (!snap.exists) throw new HttpsError('not-found', '대상 계정을 찾을 수 없습니다.');
    const cur = snap.data();

    if (cur.category === 'admin' && cur.status === 'active' && nextStatus === 'retired') {
      const adminsSnap = await tx.get(
        db.collection('staff_profiles').where('category', '==', 'admin').where('status', '==', 'active')
      );
      if (adminsSnap.size <= 1) {
        throw new HttpsError('failed-precondition', '마지막 활성 대표원장 계정은 퇴사 차단할 수 없습니다.');
      }
    }

    tx.update(targetRef, {
      status: nextStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(dirRef, { status: nextStatus, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'account_status',
      targetId: targetUid,
      detail: `${cur.loginId} 상태 → ${nextStatus === 'retired' ? '퇴사 차단' : '재활성화'}`,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.category,
      createdAt: FieldValue.serverTimestamp(),
    });

    return { uid: targetUid, loginId: cur.loginId, name: cur.name, category: cur.category, status: nextStatus };
  });

  await auth.updateUser(targetUid, { disabled: nextStatus === 'retired' });
  await auth.setCustomUserClaims(targetUid, { role: result.category, status: nextStatus });
  if (nextStatus === 'retired') {
    await auth.revokeRefreshTokens(targetUid);
  }

  return { ok: true, account: result };
});

// 6. Staff: Change own password atomically on server (requires recent non-revoked auth within 180s) & clear mustChangePassword
exports.changeMyPassword = onCall(CALL_OPTS, async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  }
  const uid = request.auth.uid;
  const auth = getAuth();
  await assertTokenNotRevoked(auth, request);

  const authTimeSec = Number(request.auth.token?.auth_time || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authTimeSec || nowSec - authTimeSec > 180) {
    throw new HttpsError('failed-precondition', '보안을 위해 현재 비밀번호로 다시 인증해 주세요.');
  }

  const newPassword = String(request.data?.newPassword || '').trim();
  if (newPassword.length < 6) {
    throw new HttpsError('invalid-argument', '새 비밀번호는 6자 이상이어야 합니다.');
  }

  const db = getFirestore();
  const ref = db.collection('staff_profiles').doc(uid);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', '등록된 직원 계정이 아닙니다.');
  const cur = snap.data();
  if (cur.status !== 'active') {
    throw new HttpsError('permission-denied', '퇴사(비활성) 계정입니다.');
  }
  if (cur.category === 'tv_readonly') {
    throw new HttpsError('permission-denied', 'TV 전용 계정은 비밀번호를 직접 변경할 수 없습니다.');
  }

  // Server updates Auth password directly so mustChangePassword cannot be bypassed without actual password update
  await auth.updateUser(uid, { password: newPassword });

  const batch = db.batch();
  batch.update(ref, {
    mustChangePassword: false,
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('audit_logs').doc(), {
    action: 'password_change',
    targetId: uid,
    detail: `${cur.loginId} 비밀번호 변경 완료`,
    actorUid: uid,
    actorName: cur.name,
    actorRole: cur.category,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return { ok: true };
});

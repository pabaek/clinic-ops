// 클리닉 플로우 — 인증 · 계정 · 권한(RBAC) 액션 모듈 (v3.0.0)
// app.js에서 분리된 독립 도메인 핸들러 (authAdapter 호출 전담)

import { ROLE_CHAT_BG } from './data.js?v=3.1.2';
import { getActiveAuthAdapter, getCategoryMeta, getLoggedInAccount } from './auth.js?v=3.1.2';
import { appendAuditLog, getRoleCaps, syncStateFromAccount } from './state.js?v=3.1.2';
import { renderAccountFormModalHtml } from './ui-pages.js?v=3.1.2';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function handleAuthAction(action, el, { state, render, openModal, closeModal, pushToast }) {
  switch (action) {
    case 'auth-fill-demo': {
      const idEl = document.getElementById('login-id');
      const pwEl = document.getElementById('login-pw');
      if (idEl) idEl.value = el.dataset.loginId || '';
      if (pwEl) pwEl.value = '123456';
      pwEl?.focus();
      return true;
    }
    case 'auth-submit-login': {
      const loginId = document.getElementById('login-id')?.value || '';
      const pw = document.getElementById('login-pw')?.value || '';
      getActiveAuthAdapter().signIn(state, loginId, pw).then((res) => {
        if (!res.ok) {
          const errEl = document.getElementById('auth-login-error');
          if (errEl) {
            errEl.textContent = res.error;
            errEl.classList.remove('hidden');
          }
          return;
        }
        const acc = res.account;
        if (acc.category === 'admin') {
          state.currentPersona = 'admin';
          state.isAdmin = true;
          state.currentRole = '원장';
          state.currentUserName = acc.name;
          state.currentDoctorId = acc.linkedDoctorId || 'doc-1';
          state.ui.chatBg = ROLE_CHAT_BG['원장'] || 'blue';
        } else {
          syncStateFromAccount(state);
        }
        state.page = 'ops';
        render();
        pushToast({
          title: '로그인 완료',
          body: `${acc.name} (${getCategoryMeta(acc.category).label}) 계정으로 로그인했습니다.`,
          kind: 'info',
        });
      });
      return true;
    }
    case 'auth-logout':
      getActiveAuthAdapter().signOut(state, '');
      closeModal();
      render();
      return true;
    case 'open-bootstrap-modal':
      openModal(
        `
        <div class="modal-head">
          <div class="modal-title">초기 대표원장 최초 설정 (1회 전용)</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">
          서버에 발급된 <strong>1회용 초기 설정 코드</strong>로 첫 대표원장 계정을 생성합니다. 완료 후 이 기능은 영구 잠금됩니다.
        </div>
        <div id="bootstrap-error" class="auth-error-banner hidden"></div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div><div class="field-label"><span>초기 설정 코드 (setupCode)</span></div><input id="bs-code" type="text" class="input num" placeholder="관리자 발급 코드 입력" /></div>
          <div><div class="field-label"><span>대표원장 아이디</span></div><input id="bs-login-id" type="text" class="input" value="admin" /></div>
          <div><div class="field-label"><span>표시 이름</span></div><input id="bs-name" type="text" class="input" value="대표원장" /></div>
          <div><div class="field-label"><span>비밀번호 (8자 이상)</span></div><input id="bs-pw" type="password" class="input" placeholder="8자 이상 안전한 비밀번호" /></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-bootstrap-owner">대표원장 생성</button>
        </div>
      `,
        'sm'
      );
      return true;
    case 'submit-bootstrap-owner': {
      const adapter = getActiveAuthAdapter();
      if (typeof adapter.bootstrapInitialOwner !== 'function') return true;
      const setupCode = document.getElementById('bs-code')?.value || '';
      const loginId = document.getElementById('bs-login-id')?.value || 'admin';
      const name = document.getElementById('bs-name')?.value || '대표원장';
      const password = document.getElementById('bs-pw')?.value || '';
      const errEl = document.getElementById('bootstrap-error');
      adapter.bootstrapInitialOwner({ setupCode, loginId, name, password }).then((res) => {
        if (!res.ok) {
          if (errEl) {
            errEl.textContent = res.error;
            errEl.classList.remove('hidden');
          }
          return;
        }
        closeModal();
        const idEl = document.getElementById('login-id');
        if (idEl) idEl.value = loginId;
        pushToast({ title: '초기 대표원장 생성 완료', body: `${name} (${loginId}) 계정으로 지금 로그인해 주세요.`, kind: 'info' });
      });
      return true;
    }
    case 'auth-submit-force-pw': {
      const curPw = document.getElementById('force-pw-cur')?.value || '';
      const nextPw = document.getElementById('force-pw-next')?.value || '';
      const confirmPw = document.getElementById('force-pw-confirm')?.value || '';
      const errEl = document.getElementById('force-pw-error');
      const showErr = (msg) => {
        if (errEl) {
          errEl.textContent = msg;
          errEl.classList.remove('hidden');
        }
      };
      if (nextPw !== confirmPw) {
        showErr('새 비밀번호와 확인이 일치하지 않습니다.');
        return true;
      }
      const acc = getLoggedInAccount(state);
      if (!acc) return true;
      getActiveAuthAdapter().changePassword(state, acc.id, curPw, nextPw).then((res) => {
        if (!res.ok) {
          showErr(res.error);
          return;
        }
        appendAuditLog(state, 'password_change', acc.id, '최초 비밀번호 변경 완료');
        render();
        pushToast({ title: '비밀번호 변경 완료', body: '새 비밀번호가 저장되었습니다.', kind: 'info' });
      });
      return true;
    }
    case 'open-change-my-pw-modal': {
      const acc = getLoggedInAccount(state);
      if (!acc) return true;
      openModal(
        `
        <div class="modal-head">
          <div class="modal-title">내 비밀번호 변경 — ${esc(acc.name)} (${esc(acc.loginId)})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div><div class="field-label"><span>현재 비밀번호</span></div><input id="my-pw-cur" type="password" class="input" /></div>
          <div><div class="field-label"><span>새 비밀번호 (6자 이상)</span></div><input id="my-pw-next" type="password" class="input" /></div>
          <div><div class="field-label"><span>새 비밀번호 확인</span></div><input id="my-pw-confirm" type="password" class="input" /></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-change-my-pw">변경 저장</button>
        </div>
      `,
        'sm'
      );
      return true;
    }
    case 'submit-change-my-pw': {
      const acc = getLoggedInAccount(state);
      if (!acc) return true;
      const curPw = document.getElementById('my-pw-cur')?.value || '';
      const nextPw = document.getElementById('my-pw-next')?.value || '';
      const confirmPw = document.getElementById('my-pw-confirm')?.value || '';
      if (nextPw !== confirmPw) {
        pushToast({ title: '비밀번호 확인', body: '새 비밀번호와 확인이 일치하지 않습니다.', kind: 'warn' });
        return true;
      }
      getActiveAuthAdapter().changePassword(state, acc.id, curPw, nextPw).then((res) => {
        if (!res.ok) {
          pushToast({ title: '변경 실패', body: res.error, kind: 'danger' });
          return;
        }
        appendAuditLog(state, 'password_change', acc.id, '본인 비밀번호 변경');
        closeModal();
        render();
        pushToast({ title: '비밀번호 변경 완료', body: '새 비밀번호로 저장되었습니다.', kind: 'info' });
      });
      return true;
    }
    case 'open-create-account-modal':
      if (!getRoleCaps(state).canManageAccounts) return true;
      openModal(renderAccountFormModalHtml(state, null, 'coord'), 'lg');
      return true;
    case 'open-edit-account-modal': {
      if (!getRoleCaps(state).canManageAccounts) return true;
      const target = (state.auth?.accounts || []).find((a) => a.id === el.dataset.accId);
      if (!target) return true;
      openModal(renderAccountFormModalHtml(state, target, target.category), 'lg');
      return true;
    }
    case 'gen-acc-temp-pw': {
      const inp = document.getElementById('acc-form-temp-pw') || document.getElementById('reset-pw-input');
      if (inp) {
        const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
        let out = '';
        for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
        inp.value = out;
      }
      return true;
    }
    case 'submit-create-account': {
      const actor = getLoggedInAccount(state);
      const loginId = document.getElementById('acc-form-login-id')?.value || '';
      const name = document.getElementById('acc-form-name')?.value || '';
      const category = document.getElementById('acc-form-category')?.value || 'coord';
      const linkedDoctorId = document.getElementById('acc-form-doctor')?.value || '';
      const tempPassword = document.getElementById('acc-form-temp-pw')?.value || '';
      const mustChangePassword = Boolean(document.getElementById('acc-form-must-change')?.checked);
      const permOverrides = {};
      document.querySelectorAll('[data-acc-perm]').forEach((cb) => {
        permOverrides[cb.dataset.accPerm] = cb.checked;
      });
      getActiveAuthAdapter()
        .createAccount(state, actor, { loginId, name, category, linkedDoctorId, tempPassword, mustChangePassword, permOverrides })
        .then((res) => {
          if (!res.ok) {
            pushToast({ title: '계정 생성 실패', body: res.error, kind: 'danger' });
            return;
          }
          appendAuditLog(state, 'account_create', res.account.id, `${res.account.loginId} (${getCategoryMeta(res.account.category).label}) 계정 생성`);
          closeModal();
          render();
          pushToast({ title: '계정 생성 완료', body: `${res.account.name} (${res.account.loginId}) 계정이 생성되었습니다.`, kind: 'info' });
        });
      return true;
    }
    case 'submit-edit-account': {
      const actor = getLoggedInAccount(state);
      const editId = el.dataset.editId || '';
      const name = document.getElementById('acc-form-name')?.value || '';
      const category = document.getElementById('acc-form-category')?.value || 'coord';
      const linkedDoctorId = document.getElementById('acc-form-doctor')?.value || '';
      const permOverrides = {};
      document.querySelectorAll('[data-acc-perm]').forEach((cb) => {
        permOverrides[cb.dataset.accPerm] = cb.checked;
      });
      Promise.resolve(
        getActiveAuthAdapter().updateAccount(state, actor, editId, { name, category, linkedDoctorId, permOverrides })
      ).then((res) => {
        if (!res.ok) {
          pushToast({ title: '수정 실패', body: res.error, kind: 'danger' });
          return;
        }
        appendAuditLog(state, 'account_update', res.account.id, `${res.account.loginId} 카테고리(${getCategoryMeta(res.account.category).label})·권한 수정`);
        closeModal();
        render();
        pushToast({ title: '권한·정보 저장', body: `${res.account.name} 계정 설정이 반영되었습니다.`, kind: 'info' });
      });
      return true;
    }
    case 'open-reset-pw-modal': {
      if (!getRoleCaps(state).canManageAccounts) return true;
      const target = (state.auth?.accounts || []).find((a) => a.id === el.dataset.accId);
      if (!target) return true;
      openModal(
        `
        <div class="modal-head">
          <div class="modal-title">비밀번호 초기화 — ${esc(target.name)} (${esc(target.loginId)})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">
          임시 비밀번호를 발급하면 다음 로그인 시 <strong>새 비밀번호 변경이 강제</strong>됩니다.
        </div>
        <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
          <div>
            <div class="field-label"><span>새 임시 비밀번호 (6자 이상)</span></div>
            <input id="reset-pw-input" type="text" class="input num" value="123456" />
          </div>
          <button type="button" class="btn btn-sm" data-action="gen-acc-temp-pw">랜덤 생성</button>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-reset-pw" data-acc-id="${esc(target.id)}">초기화 적용</button>
        </div>
      `,
        'sm'
      );
      return true;
    }
    case 'submit-reset-pw': {
      const actor = getLoggedInAccount(state);
      const targetId = el.dataset.accId || '';
      const tempPw = document.getElementById('reset-pw-input')?.value || '';
      getActiveAuthAdapter().resetPassword(state, actor, targetId, tempPw).then((res) => {
        if (!res.ok) {
          pushToast({ title: '초기화 실패', body: res.error, kind: 'danger' });
          return;
        }
        appendAuditLog(state, 'password_reset', res.account.id, `${res.account.loginId} 임시 비밀번호 초기화`);
        closeModal();
        render();
        pushToast({ title: '비밀번호 초기화 완료', body: `${res.account.name} 계정의 임시 비밀번호가 발급되었습니다.`, kind: 'info' });
      });
      return true;
    }
    case 'toggle-account-status': {
      const actor = getLoggedInAccount(state);
      const targetId = el.dataset.accId || '';
      const nextStatus = el.dataset.nextStatus === 'retired' ? 'retired' : 'active';
      Promise.resolve(getActiveAuthAdapter().setAccountStatus(state, actor, targetId, nextStatus)).then((res) => {
        if (!res.ok) {
          pushToast({ title: '상태 변경 불가', body: res.error, kind: 'danger' });
          return;
        }
        appendAuditLog(state, 'account_status', res.account.id, `${res.account.loginId} 상태 → ${nextStatus === 'retired' ? '퇴사 차단' : '재활성화'}`);
        render();
        pushToast({
          title: nextStatus === 'retired' ? '퇴사 차단 완료' : '계정 재활성화',
          body: `${res.account.name} (${res.account.loginId}) 계정이 ${nextStatus === 'retired' ? '즉시 차단' : '활성화'}되었습니다.`,
          kind: nextStatus === 'retired' ? 'warn' : 'info',
        });
      });
      return true;
    }
    default:
      return false;
  }
}

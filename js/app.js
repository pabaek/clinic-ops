import { CONSULT_ROOMS, HOLD_REASONS, ROLE_CHAT_BG, ROLES, ZONES } from './data.js?v=2.9.0';
import {
  getCategoryMeta,
  getLoggedInAccount,
  localAuthAdapter,
} from './auth.js?v=2.9.0';
import {
  APP_VERSION,
  STORAGE_KEY,
  activeProcs,
  appendAuditLog,
  buildDailyRawSnapshot,
  buildDashboardDailySummary,
  buildRawAnalyticsCsv,
  calcLunchEnd,
  countNeedsCheck,
  diffManualItems,
  ensureCalendarMonth,
  fmtMin,
  fmtPrice,
  getAnesthesiaStatus,
  getCardDispositions,
  getCardLocation,
  getCardStageBadge,
  getCardWaterfall,
  getCompatibleSwapRoles,
  getDoctorById,
  getHeaderLiveSummary,
  getQuickOuttimePresets,
  getRecommendedStaffCount,
  getRoleCaps,
  getSedationSafetyStatus,
  hasInProgressProc,
  hasUnfinishedProcs,
  isDoctorBlockedForCall,
  isOfflineLocked,
  isRxUrgentBlocker,
  keepAsCustom,
  loadState,
  parseManualsFromText,
  parseSmartTimeInput,
  parseTimeStr,
  parseVegasClipboardText,
  playSound,
  resetState,
  resolveProcedure,
  saveState,
  searchCatalogOptions,
  serializeManualsToText,
  sortProceduresByFlow,
  syncCardStageAfterProcChange,
  syncStateFromAccount,
} from './state.js?v=2.9.0';
import { renderDraftProcResultsHtml, renderOpsView, renderPrecautionsSummary } from './ui-board.js?v=2.9.0';
import { renderAnalyticsView } from './ui-analytics.js?v=2.9.0';
import {
  renderAccountFormModalHtml,
  renderForcePasswordChangeScreen,
  renderLeaveView,
  renderLoginScreen,
  renderMyPageView,
  renderRecordsView,
  renderRoomsView,
  renderTvBoardView,
  renderWaterfallModalHtml,
} from './ui-pages.js?v=2.9.0';

const IS_TV_MODE = new URLSearchParams(window.location.search).get('tv') === '1';
let state = loadState();
let draft = createEmptyDraft();
let addProcModalState = { cardId: '', tab: 'consult', query: '', selected: [] };
let manualBulkState = { role: '', rawText: '', parsedItems: null, diff: null };
let pendingAnim = {};
let pendingVegasDup = null;

const OFFLINE_GUARDED_ACTIONS = new Set([
  'submit-card',
  'finish-consult',
  'confirm-cleansing',
  'cleanse-and-anesthesia',
  'delete-card-proc',
  'restore-deleted-proc',
  'purge-deleted-proc',
  'submit-proc-disposition',
  'revert-proc-disposition',
  'toggle-disposition-settled',
  'toggle-sedation-check',
  'start-sedation-recovery',
  'approve-sedation-discharge',
  'add-card-comment',
  'submit-add-spot-done',
  'submit-add-prep',
  'call-proc',
  'call-proc-bundle',
  'complete-solo-proc',
  'revert-solo-proc',
  'start-proc',
  'start-proc-bundle',
  'undo-start-bundle',
  'confirm-subset-start',
  'confirm-lunch-end-start',
  'confirm-proxy-start',
  'confirm-other-doc-start',
  'confirm-start-proc',
  'return-proc-prep',
  'return-card-waiting-prep',
  'restore-proc-waiting',
  'undo-return-prep',
  'revert-proc-to-waiting',
  'confirm-revert-completed',
  'revert-checkout',
  'finish-single-proc',
  'confirm-proxy-finish',
  'complete-workpad-procs',
  'finish-workpad-charting',
  'release-device-proc',
  'activate-device-proc',
  'open-hold-modal',
  'apply-hold-reason',
  'apply-hold-custom',
  'mark-rx-entered',
  'mark-rx-dispensed',
  'confirm-rx-override',
  'start-aftercare',
  'toggle-aftercare-check',
  'complete-checkout',
  'submit-cosmetic-sale',
  'submit-card-cosmetic-sale',
  'cancel-cosmetic-sale',
  'confirm-admin-cancel-cosmetic',
  'submit-ot-record',
  'approve-ot',
  'reject-ot',
  'submit-lateness-record',
  'delete-lateness-record',
  'save-cal-day',
  'submit-swap-request',
  'submit-cal-pick-swap',
  'accept-open-swap',
  'approve-swap',
  'confirm-reject-swap',
  'reopen-swap',
  'publish-manual-bulk',
  'restore-manual-version',
]);

function createEmptyDraft() {
  return {
    name: '',
    chartNo: '',
    vip: false,
    selectedCatalogId: '',
    procQuery: '',
    procCategory: '',
    procedures: [],
    requestNote: '',
    designatedDoctorId: '',
    outTime: '',
  };
}

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const toastTimers = new Map();

function pushToast({ title, body, kind = 'danger', cardId = null, soundChannel = null, undoAction = null, undoPayload = null }) {
  const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const item = { id, title, body, kind, cardId, undoAction, undoPayload, time: fmtMin(state.simMinutes) };
  state.alerts.unshift(item);
  if (state.alerts.length > 3) state.alerts = state.alerts.slice(0, 3);
  if (!Array.isArray(state.alertHistory)) state.alertHistory = [];
  state.alertHistory.unshift({ id, title, body, kind, cardId, time: item.time });
  if (state.alertHistory.length > 30) state.alertHistory = state.alertHistory.slice(0, 30);
  state.ui.alertInboxUnread = Math.min(99, (Number(state.ui.alertInboxUnread) || 0) + 1);
  if (soundChannel) playSound(soundChannel, state.settings);
  renderAlerts();
  updateAlertBellBadge();

  const durationMs = undoAction ? 7000 : 4500;
  const tid = setTimeout(() => {
    toastTimers.delete(id);
    if (state.alerts.some((a) => a.id === id)) {
      state.alerts = state.alerts.filter((a) => a.id !== id);
      renderAlerts();
    }
  }, durationMs);
  toastTimers.set(id, tid);
}

function updateAlertBellBadge() {
  const badge = document.getElementById('alert-inbox-badge');
  if (!badge) return;
  const cnt = Number(state.ui.alertInboxUnread) || 0;
  if (cnt > 0) {
    badge.textContent = String(cnt);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function openAlertInboxModal() {
  state.ui.alertInboxUnread = 0;
  updateAlertBellBadge();
  saveState(state);
  const hist = state.alertHistory || [];
  openModal(`
    <div class="modal-head">
      <div class="modal-title">🔔 최근 알림함 (${hist.length}건)</div>
      <div style="display:flex;gap:5px;align-items:center;">
        ${hist.length ? `<button class="btn btn-xs" data-action="clear-alert-history">비우기</button>` : ''}
        <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
      </div>
    </div>
    ${
      hist.length === 0
        ? `<div style="padding:24px;text-align:center;color:var(--ink-muted);font-size:12.5px;">기록된 알림이 없습니다.</div>`
        : `<div style="display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow-y:auto;">
             ${hist
               .map(
                 (a) => `
               <div style="border:1px solid var(--border-light);border-left:3px solid ${a.kind === 'danger' ? 'var(--signal-rose)' : a.kind === 'call' ? 'var(--part-nurse)' : 'var(--accent-teal)'};border-radius:7px;padding:7px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                 <div>
                   <div style="font-size:12px;font-weight:700;">${esc(a.title)} <span class="num" style="font-size:10.5px;color:var(--ink-muted);font-weight:500;">${esc(a.time || '')}</span></div>
                   <div style="font-size:11.5px;color:var(--ink-secondary);margin-top:2px;">${esc(a.body)}</div>
                 </div>
                 ${a.cardId ? `<button class="btn btn-xs" data-action="inbox-jump-card" data-card-id="${esc(a.cardId)}">이동</button>` : ''}
               </div>
             `
               )
               .join('')}
           </div>`
    }
  `);
}

function renderAlerts() {
  const stack = document.getElementById('alert-stack');
  if (!stack) return;
  stack.innerHTML = state.alerts
    .map(
      (a) => `
    <div class="alert-toast ${a.kind === 'call' ? 'toast-call' : a.kind === 'info' ? 'toast-info' : ''}">
      <div>
        <div class="alert-toast-title">${esc(a.title)}</div>
        <div class="alert-toast-body">${esc(a.body)}</div>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0;">
        ${a.undoAction ? `<button class="btn btn-xs btn-amber" data-action="${esc(a.undoAction)}" data-toast-id="${esc(a.id)}">↩ 방금 되돌리기 취소</button>` : ''}
        ${a.cardId ? `<button class="btn btn-xs btn-danger" data-action="toast-jump-card" data-card-id="${esc(a.cardId)}" data-toast-id="${esc(a.id)}">확인하기</button>` : ''}
        <button class="btn btn-xs" data-action="dismiss-toast" data-toast-id="${esc(a.id)}">닫기</button>
      </div>
    </div>
  `
    )
    .join('');
}

function openModal(html, size = '') {
  const backdrop = document.getElementById('modal-backdrop');
  const dialog = document.getElementById('modal-dialog');
  let resolved = size;
  if (!resolved) {
    const needsWide = /data-table|perm-check-grid|manual-bulk-textarea|wf-bar|add-price-search|add-proc-multi-search/.test(html);
    const isCompact = !needsWide && !/grid-template-columns\s*:\s*1fr\s+1fr|grid-template-columns\s*:\s*repeat/.test(html);
    resolved = needsWide ? 'lg' : isCompact ? 'sm' : 'md';
  }
  dialog.className = `modal-dialog modal-${resolved}`;
  dialog.innerHTML = html;
  backdrop.classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  const dialog = document.getElementById('modal-dialog');
  dialog.className = 'modal-dialog';
  dialog.innerHTML = '';
}

function createConsultRequest(card, kindLabel, memo) {
  const req = {
    id: `cr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    cardId: card.id,
    chartNo: card.chartNo,
    custName: card.name,
    location: getCardLocation(card) || '위치 미정',
    requester: `${state.currentUserName} (${state.currentRole})`,
    kind: kindLabel,
    memo: memo || '',
    time: fmtMin(state.simMinutes),
    resolved: false,
  };
  state.consultRequests.unshift(req);
  card.consultPending = true;
  if (state.currentRole === '상담실장') {
    openConsultQueueModal();
  }
  pushToast({
    title: `💬 상담실장 호출 · ${kindLabel}`,
    body: `#${card.chartNo} ${card.name} (${req.location}) — ${memo || '추가 상담 요청'}`,
    kind: 'call',
    cardId: card.id,
    soundChannel: 'desk',
  });
}

function openConsultQueueModal() {
  const pending = state.consultRequests.filter((r) => !r.resolved);
  openModal(`
    <div class="modal-head">
      <div class="modal-title">💬 추가 상담 · 가격 안내 요청 (${pending.length}건)</div>
      <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
    </div>
    ${
      pending.length === 0
        ? `<div style="padding:22px;text-align:center;color:var(--ink-muted);font-size:13px;">대기 중인 추가 상담 요청이 없습니다.</div>`
        : `<div style="display:flex;flex-direction:column;gap:8px;">
            ${pending
              .map(
                (r) => `
              <div style="border:1.5px solid #F59E0B;background:#FFFBEB;border-radius:9px;padding:10px 12px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                  <div>
                    <span class="badge badge-amber">${esc(r.kind)}</span>
                    <strong style="margin-left:4px;font-size:13.5px;">#${esc(r.chartNo)} ${esc(r.custName)}</strong>
                    <span class="badge badge-nurse" style="margin-left:4px;">위치: ${esc(r.location)}</span>
                  </div>
                  <span class="num" style="font-size:11px;color:var(--ink-muted);">${esc(r.time)} · ${esc(r.requester)}</span>
                </div>
                <div style="font-size:12.5px;color:var(--ink-primary);background:#fff;padding:7px 9px;border-radius:6px;border:1px solid #FDE68A;margin-bottom:7px;">
                  ${esc(r.memo || '(세부 메모 없음)')}
                </div>
                <div style="display:flex;justify-content:flex-end;gap:6px;">
                  <button class="btn btn-xs" data-action="resolve-consult-and-edit" data-req-id="${esc(r.id)}" data-card-id="${esc(r.cardId)}">확인 후 시술 수정</button>
                  <button class="btn btn-xs btn-primary" data-action="resolve-consult-req" data-req-id="${esc(r.id)}">상담 완료 처리</button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>`
    }
  `);
}

function openAnesthesiaModal(card, hint = '') {
  const a = card.anesthesia || {};
  openModal(`
    <div class="modal-head">
      <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} — 마취 상세 · 주사 마취</div>
      <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
    </div>
    ${hint ? `<div class="sla-banner warn" style="margin-bottom:10px;">${esc(hint)}</div>` : ''}
    <div style="display:flex;flex-direction:column;gap:10px;">
      <div>
        <div class="field-label"><span>마취 도포 시간 (분)</span></div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="modal-anest-min" type="number" min="1" max="90" class="input num" value="${a.durationMin || state.settings.defaultAnesthesiaMin}" />
          <span style="white-space:nowrap;">분</span>
        </div>
      </div>
      <div>
        <div class="field-label"><span>마취 부위 메모</span></div>
        <input id="modal-anest-area" class="input" placeholder="예: 풀페이스, 양볼·턱선, 눈밑, 인중" value="${esc(a.area || '')}" />
      </div>
      <label style="display:flex;align-items:center;gap:8px;padding:9px 11px;border:1.5px solid #FCA5A5;background:#FFF5F5;border-radius:8px;cursor:pointer;">
        <input id="modal-anest-inj" type="checkbox" ${a.injection ? 'checked' : ''} style="width:17px;height:17px;" />
        <div>
          <strong style="font-size:12.5px;color:#991B1B;">+ 주사 마취</strong>
          <div style="font-size:11px;color:var(--ink-secondary);">체크 시 마취 배너 하단에 <strong>+ 주사 마취</strong> 배지가 원장·간호 화면에 함께 표시됩니다.</div>
        </div>
      </label>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
      <button class="btn" data-action="clear-anesthesia" data-card-id="${esc(card.id)}">마취 해제</button>
      <button class="btn btn-primary" data-action="save-anesthesia-modal" data-card-id="${esc(card.id)}">시작 / 저장</button>
    </div>
  `);
}

function renderAddProcModalContent() {
  const card = state.cards.find((c) => c.id === addProcModalState.cardId);
  if (!card) return '';
  const tab = addProcModalState.tab;
  const lastDocName = getDoctorById(state.doctors, card.lastDoctorId || card.designatedDoctorId)?.name || '미지정';
  const { items: filteredOpts } = searchCatalogOptions(state.catalog, addProcModalState.query || '', '', 60);

  let bodyHtml = '';
  if (tab === 'consult') {
    bodyHtml = `
      <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">
        시술이 아직 확정되지 않았거나 상담이 필요할 때 경위를 적어 요청하면 <strong>상담실장에게 즉시 팝업</strong>으로 전달됩니다.
      </div>
      <textarea id="add-consult-memo" class="textarea" rows="4" placeholder="예: 리프팅 중 볼 꺼짐 고민 말씀하셔서 필러/부스터 추가 상담 원하심"></textarea>
      <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
        <button class="btn" data-action="close-modal">취소</button>
        <button class="btn btn-primary" data-action="submit-add-consult" data-card-id="${esc(card.id)}">상담실장에게 요청 보내기</button>
      </div>
    `;
  } else if (tab === 'price') {
    bodyHtml = `
      <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">
        현장 실무진이 바로 가격을 확인해 안내할 수 있습니다. (예시 수가 · 상세 상담 필요 시 아래 버튼으로 상담실장 호출)
      </div>
      <input id="add-price-search" class="input" placeholder="시술명·옵션 검색 (예: 보톡스, 리쥬란, 슈링크, 울쎄라)" value="${esc(addProcModalState.query)}" data-action="filter-add-price" />
      <div style="max-height:240px;overflow-y:auto;margin-top:8px;border:1px solid var(--border-light);border-radius:8px;">
        <table class="data-table">
          <thead><tr><th>시술 · 옵션</th><th>구역</th><th style="text-align:right;">예시 가격</th></tr></thead>
          <tbody>
            ${filteredOpts
              .map(
                (o) => `
              <tr>
                <td><strong>${esc(o.name)}</strong> <span style="color:var(--ink-secondary);">(${esc(o.label)})</span></td>
                <td><span class="badge badge-slate">${esc(o.targetZone)}</span></td>
                <td class="num" style="text-align:right;font-weight:800;color:var(--accent-teal-dark);">${fmtPrice(o.price)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:12px;">
        <button class="btn btn-amber" data-action="call-price-counselor" data-card-id="${esc(card.id)}">가격안내 상담실장 호출</button>
        <button class="btn" data-action="close-modal">닫기</button>
      </div>
    `;
  } else {
    const isSpot = tab === 'spot_done';
    const selSet = new Set(addProcModalState.selected);
    bodyHtml = `
      <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">
        ${
          isSpot
            ? `현장에서 원장이 시술 중 바로 추가 시술까지 완료하고 나온 경우입니다. <strong>복수 선택 가능</strong>하며 완료 처리(원장 포인트 반영) 및 데스크에 <strong>후수납 추가</strong> 배지가 표시됩니다.`
            : `당장 시행하지 못해 준비·마취가 필요한 경우입니다. <strong>복수 선택 가능</strong>하며 <strong>준비중</strong>으로 들어가고 준비 완료 시 기존 담당 원장(<strong>${esc(lastDocName)}</strong>)에게 우선 콜됩니다.`
        }
      </div>
      <input id="add-proc-multi-search" class="input" placeholder="시술 검색..." value="${esc(addProcModalState.query)}" data-action="filter-add-price" />
      <div style="max-height:230px;overflow-y:auto;margin-top:8px;border:1px solid var(--border-light);border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:4px;">
        ${filteredOpts
          .map(
            (o) => `
          <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:6px;background:${selSet.has(o.key) ? 'var(--accent-teal-soft)' : 'var(--bg-subtle)'};cursor:pointer;font-size:12px;">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <input type="checkbox" data-action="toggle-add-proc-pick" value="${esc(o.key)}" ${selSet.has(o.key) ? 'checked' : ''} />
              <strong>${esc(o.name)}</strong> (${esc(o.label)})
            </span>
            <span class="num" style="color:var(--ink-muted);">${o.points}P · ${fmtPrice(o.price)}</span>
          </label>
        `
          )
          .join('')}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
        <span style="font-size:12px;font-weight:700;color:var(--accent-teal-dark);">선택됨: ${addProcModalState.selected.length}건</span>
        <div style="display:flex;gap:6px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="${isSpot ? 'submit-add-spot-done' : 'submit-add-prep'}" data-card-id="${esc(card.id)}" ${addProcModalState.selected.length === 0 || isOfflineLocked(state) ? 'disabled' : ''}>
            ${isOfflineLocked(state) ? '오프라인 잠금' : isSpot ? `현장 추가 완료 (${addProcModalState.selected.length}건 · 후수납)` : `준비중으로 추가 (${addProcModalState.selected.length}건)`}
          </button>
        </div>
      </div>
    `;
  }

  return `
    <div class="modal-head">
      <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} — 추가 시술 · 상담 · 가격 안내</div>
      <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
    </div>
    <div class="sub-tabs" style="width:100%;display:grid;grid-template-columns:repeat(4,1fr);margin-bottom:12px;">
      <button class="sub-tab ${tab === 'consult' ? 'active' : ''}" data-action="switch-add-proc-tab" data-tab="consult">① 상담 연결</button>
      <button class="sub-tab ${tab === 'price' ? 'active' : ''}" data-action="switch-add-proc-tab" data-tab="price">② 가격 안내</button>
      <button class="sub-tab ${tab === 'spot_done' ? 'active' : ''}" data-action="switch-add-proc-tab" data-tab="spot_done">③ 현장완료(후수납)</button>
      <button class="sub-tab ${tab === 'prep_add' ? 'active' : ''}" data-action="switch-add-proc-tab" data-tab="prep_add">④ 준비중 추가</button>
    </div>
    ${bodyHtml}
  `;
}

function checkAnesthesiaExpirations() {
  const caps = getRoleCaps(state);
  if (!caps.canSeeAnesthesiaSafetyAlert) return;
  for (const card of state.cards) {
    if (card.stage !== 'active') continue;
    const an = getAnesthesiaStatus(card, state.simMinutes);
    if (an.state === 'expired' && !card.anesthesia.expiredAlerted) {
      card.anesthesia.expiredAlerted = true;
      pushToast({
        title: '마취 완료 — 제거 필요',
        body: `#${card.chartNo} ${card.name} (${getCardLocation(card) || '위치 미정'}) · 도포 ${card.anesthesia.durationMin}분 완료, 제거 및 확인 필요`,
        kind: 'danger',
        cardId: card.id,
        soundChannel: 'prep',
      });
    }
  }
}

function render() {
  if (IS_TV_MODE) {
    document.body.classList.add('tv-mode');
    document.querySelector('.app-header')?.classList.add('hidden');
    ['offline-bar', 'rx-alert-bar', 'consult-alert-bar', 'unread-chat-bar', 'update-banner'].forEach((id) => {
      document.getElementById(id)?.classList.add('hidden');
    });
    const main = document.getElementById('app-main');
    if (main) main.innerHTML = renderTvBoardView(state);
    return;
  }

  document.body.classList.remove('tv-mode');

  // 보안 불변식 #2: 매 렌더마다 로그인 세션 · 퇴사 차단 · 최초 비밀번호 변경 강제 검증
  const loggedAcc = getLoggedInAccount(state);
  if (!loggedAcc || loggedAcc.status !== 'active') {
    if (loggedAcc && loggedAcc.status !== 'active') {
      localAuthAdapter.signOut(state, '퇴사(비활성) 처리된 계정입니다. 대표원장에게 문의해 주세요.');
    }
    saveState(state);
    document.querySelector('.app-header')?.classList.add('hidden');
    document.getElementById('mobile-bottom-nav')?.classList.add('hidden');
    ['offline-bar', 'rx-alert-bar', 'consult-alert-bar', 'unread-chat-bar'].forEach((id) => {
      document.getElementById(id)?.classList.add('hidden');
    });
    const main = document.getElementById('app-main');
    if (main) main.innerHTML = renderLoginScreen(state);
    return;
  }

  if (loggedAcc.mustChangePassword) {
    saveState(state);
    document.querySelector('.app-header')?.classList.add('hidden');
    document.getElementById('mobile-bottom-nav')?.classList.add('hidden');
    ['offline-bar', 'rx-alert-bar', 'consult-alert-bar', 'unread-chat-bar'].forEach((id) => {
      document.getElementById(id)?.classList.add('hidden');
    });
    const main = document.getElementById('app-main');
    if (main) main.innerHTML = renderForcePasswordChangeScreen(state, loggedAcc);
    return;
  }

  if (loggedAcc.category === 'tv_readonly') {
    saveState(state);
    document.body.classList.add('tv-mode');
    document.querySelector('.app-header')?.classList.add('hidden');
    document.getElementById('mobile-bottom-nav')?.classList.add('hidden');
    ['offline-bar', 'rx-alert-bar', 'consult-alert-bar', 'unread-chat-bar'].forEach((id) => {
      document.getElementById(id)?.classList.add('hidden');
    });
    const main = document.getElementById('app-main');
    if (main) {
      main.innerHTML = `
        <div style="position:fixed;top:10px;right:12px;z-index:500;">
          <button class="btn btn-xs" data-action="auth-logout" style="opacity:0.85;">📺 TV 로그아웃</button>
        </div>
        ${renderTvBoardView(state)}
      `;
    }
    return;
  }

  document.querySelector('.app-header')?.classList.remove('hidden');
  document.getElementById('mobile-bottom-nav')?.classList.remove('hidden');
  syncStateFromAccount(state);

  const liveSum = getHeaderLiveSummary(state);
  const liveStrip = document.getElementById('header-live-strip');
  if (liveStrip) {
    const chips = [];
    if (liveSum.delayedCount > 0) chips.push(`<button class="live-chip is-danger num" data-action="header-jump-stage" data-stage="waiting">⚠ 지연·주의 ${liveSum.delayedCount}</button>`);
    if (liveSum.conflictCount > 0) chips.push(`<button class="live-chip is-danger num" data-action="header-jump-rooms">⚡ 기기충돌 ${liveSum.conflictCount}</button>`);
    if (liveSum.waitingCount > 0) chips.push(`<button class="live-chip is-wait num" data-action="header-jump-stage" data-stage="waiting">시술대기 ${liveSum.waitingCount}</button>`);
    if (liveSum.unassignedCount > 0) chips.push(`<button class="live-chip is-warn num" data-action="header-jump-stage" data-stage="prep">미배정 ${liveSum.unassignedCount}</button>`);
    liveStrip.innerHTML = chips.length ? chips.join('') : `<span class="live-chip is-ok">● 정상 가동</span>`;
  }

  const mobBtns = document.querySelectorAll('#mobile-bottom-nav .mob-nav-btn');
  mobBtns.forEach((b) => {
    const mt = b.dataset.mobTab;
    const active =
      (mt === 'board' && state.page === 'ops' && (state.ui.mobileTab || 'board') === 'board') ||
      (mt === 'chat' && state.page === 'ops' && state.ui.mobileTab === 'chat') ||
      (mt === 'rooms' && state.page === 'rooms') ||
      (mt === 'leave' && state.page === 'leave');
    b.classList.toggle('active', active);
  });

  const authPill = document.getElementById('auth-account-pill');
  if (authPill) {
    authPill.textContent = `${loggedAcc.name} (${getCategoryMeta(loggedAcc.category).label})`;
  }
  const roleSimWrap = document.getElementById('role-sim-wrap');
  if (roleSimWrap) {
    roleSimWrap.classList.toggle('hidden', loggedAcc.category !== 'admin');
  }

  const offline = isOfflineLocked(state);
  if (!offline) {
    state.lastSyncMin = state.simMinutes;
  }
  saveState(state);

  document.getElementById('app-version').textContent = APP_VERSION;
  document.getElementById('sim-clock').textContent = fmtMin(state.simMinutes);
  const switcher = document.getElementById('role-switcher');
  if (switcher && loggedAcc.category === 'admin') switcher.value = state.currentPersona;

  const offlineBar = document.getElementById('offline-bar');
  const simOfflineBtn = document.getElementById('btn-sim-offline');
  if (offlineBar) {
    if (offline) {
      offlineBar.classList.remove('hidden');
      const txt = document.getElementById('offline-bar-text');
      if (txt) {
        txt.textContent = `연결 끊김 (마지막 갱신 ${fmtMin(state.lastSyncMin)}) — 오프라인 상태에서는 원장 콜·시술 시작·귀가·실적 저장이 잠깁니다.`;
      }
    } else {
      offlineBar.classList.add('hidden');
    }
  }
  if (simOfflineBtn) {
    simOfflineBtn.classList.toggle('btn-danger', Boolean(state.ui.simOffline));
    simOfflineBtn.textContent = state.ui.simOffline ? '오프라인 ON' : '오프라인';
  }

  let soundOnCount = 0;
  document.querySelectorAll('.sound-chip').forEach((btn) => {
    const ch = btn.dataset.sound;
    const on = Boolean(state.settings.sounds[ch]);
    if (on && ch !== 'chat') soundOnCount += 1;
    btn.classList.toggle('on', on);
    const st = btn.querySelector('.sound-state');
    if (st) st.textContent = on ? 'ON' : 'OFF';
  });
  const soundCntEl = document.getElementById('sound-popover-count');
  if (soundCntEl) soundCntEl.textContent = `${soundOnCount}/6`;

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.page === state.page);
  });

  // 원장 미완료 약 처방 상단 고정 경고 배너: 실제 귀가 막힘(후관리 마무리 완료) 건만 빨간 긴급 배너로 노출!
  const rxBar = document.getElementById('rx-alert-bar');
  const myUrgentRx = state.currentDoctorId
    ? state.cards.filter((c) => isRxUrgentBlocker(c) && (!c.prescriptionDoctorId || c.prescriptionDoctorId === state.currentDoctorId))
    : [];
  if (myUrgentRx.length > 0) {
    rxBar.classList.remove('hidden');
    document.getElementById('rx-alert-text').textContent =
      `⚠ 귀가 보류 중 · 긴급 약 처방 ${myUrgentRx.length}건 (${myUrgentRx.map((c) => `#${c.chartNo} ${c.name}`).join(', ')}) — 후관리 마무리 완료, 처방 입력 전 귀가 불가`;
  } else {
    rxBar.classList.add('hidden');
  }

  // 상담실장 추가상담 대기 상단 배너
  const consultBar = document.getElementById('consult-alert-bar');
  const pendingConsults = state.consultRequests.filter((r) => !r.resolved);
  if (consultBar) {
    if (pendingConsults.length > 0 && (state.currentRole === '상담실장' || state.isAdmin)) {
      consultBar.classList.remove('hidden');
      document.getElementById('consult-alert-text').textContent =
        `💬 추가 상담·가격 안내 요청 ${pendingConsults.length}건 대기 (${pendingConsults.map((r) => `#${r.chartNo} ${r.custName}`).join(', ')})`;
    } else {
      consultBar.classList.add('hidden');
    }
  }

  const unreadBar = document.getElementById('unread-chat-bar');
  if (state.chat.unreadCount > 0 && state.page !== 'ops') {
    unreadBar.classList.remove('hidden');
    document.getElementById('unread-chat-text').textContent = `지점 채팅에 확인하지 않은 메시지 ${state.chat.unreadCount}건이 있습니다.`;
  } else {
    unreadBar.classList.add('hidden');
  }

  const main = document.getElementById('app-main');
  const animForRender = pendingAnim;
  pendingAnim = {};
  if (state.page === 'ops') main.innerHTML = renderOpsView(state, draft, animForRender);
  else if (state.page === 'rooms') main.innerHTML = renderRoomsView(state);
  else if (state.page === 'records') main.innerHTML = renderRecordsView(state);
  else if (state.page === 'analytics') main.innerHTML = renderAnalyticsView(state);
  else if (state.page === 'leave') main.innerHTML = renderLeaveView(state);
  else if (state.page === 'mypage') main.innerHTML = renderMyPageView(state);

  renderAlerts();
  updateAlertBellBadge();
}

function advanceTime(deltaMin) {
  state.simMinutes += deltaMin;
  checkAnesthesiaExpirations();
  render();
}

function sendChatMessage() {
  const input = document.getElementById('chat-input');
  const text = (input?.value || '').trim();
  if (!text) return;
  state.chat.messages.push({
    id: `m-${Date.now()}`,
    roomId: state.chat.activeRoomId,
    sender: state.currentUserName,
    role: state.currentRole,
    time: fmtMin(state.simMinutes),
    bg: state.ui.chatBg,
    text,
    replyTo: state.ui.chatReplyTo,
  });
  state.ui.chatReplyTo = null;
  playSound('chat', state.settings);
  render();
  const box = document.getElementById('chat-messages');
  if (box) box.scrollTop = box.scrollHeight;
}

function findProcByUid(el) {
  const list = el.dataset.cardId
    ? state.cards.find((c) => c.id === el.dataset.cardId)?.procedures
    : draft.procedures;
  return list?.find((p) => p.uid === el.dataset.uid);
}

function submitCardForm() {
  const name = draft.name.trim();
  const chartNo = draft.chartNo.trim();
  if (!name || !chartNo) {
    pushToast({ title: '입력 확인', body: '고객 성함과 차트번호를 입력해 주세요.', kind: 'info' });
    return;
  }
  if (draft.procedures.length === 0) {
    pushToast({ title: '시술 선택 필요', body: '최소 1개 이상의 시술 옵션을 추가해 주세요.', kind: 'info' });
    return;
  }

  let normalizedOutTime = '';
  if ((draft.outTime || '').trim()) {
    const parsedOut = parseSmartTimeInput(draft.outTime, state.simMinutes);
    if (!parsedOut) {
      pushToast({ title: '아웃타임 형식 확인', body: '예: 1630, 4시반, 오후 2시 30분, +1시간 형태로 입력해 주세요.', kind: 'warn' });
      return;
    }
    normalizedOutTime = parsedOut.hhmm;
  }

  if (state.ui.editingCardId) {
    const target = state.cards.find((c) => c.id === state.ui.editingCardId);
    if (target) {
      target.name = name;
      target.chartNo = chartNo;
      target.tags = draft.vip ? ['★'] : [];
      // 정산 추적이 걸린 이월·부분취소 시술은 일반 편집에서 유실·변조되지 않도록 원본 보존
      const existingDisps = target.procedures.filter((p) => p.disposition === 'deferred' || p.disposition === 'partial_cancel');
      const existingDispMap = new Map(existingDisps.map((p) => [p.uid, p]));
      const nextProcs = structuredClone(draft.procedures).map((p) => {
        if (existingDispMap.has(p.uid)) return existingDispMap.get(p.uid);
        if (!state.settings.enableSedation && !target.sedation?.enabled) p.sleep = false;
        return p;
      });
      for (const dp of existingDisps) {
        if (!nextProcs.some((p) => p.uid === dp.uid)) nextProcs.push(dp);
      }
      target.procedures = nextProcs;
      target.requestNote = draft.requestNote.trim();
      target.designatedDoctorId = draft.designatedDoctorId;
      target.outTime = normalizedOutTime;
      if (state.settings.enableSedation && nextProcs.some((p) => p.sleep) && !target.sedation?.enabled) {
        target.sedation = { enabled: true, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '', dischargeApprovedAt: '' };
      }
      syncCardStageAfterProcChange(target, state.simMinutes);
    }
    state.ui.editingCardId = null;
    draft = createEmptyDraft();
    pushToast({ title: '수정 완료', body: `#${chartNo} ${name} 카드가 수정되었습니다.`, kind: 'info' });
    render();
    return;
  }

  const startStage = state.settings.includeReceptionFlow ? 'reception' : 'desk';
  const newProcs = structuredClone(draft.procedures).map((p) => {
    if (!state.settings.enableSedation) p.sleep = false;
    return p;
  });
  const newCard = {
    id: `c-${Date.now()}`,
    chartNo,
    name,
    tags: draft.vip ? ['★'] : [],
    stage: startStage,
    requestNote: draft.requestNote.trim(),
    outTime: normalizedOutTime,
    designatedDoctorId: draft.designatedDoctorId,
    lastDoctorId: '',
    location: '',
    nurseMemo: '',
    postPayPending: false,
    consultPending: false,
    prepChecks: { cleansed: false, medReady: false, consentSigned: false },
    anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
    sedation: state.settings.enableSedation && newProcs.some((p) => p.sleep)
      ? { enabled: true, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '', dischargeApprovedAt: '' }
      : { enabled: false, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '', dischargeApprovedAt: '' },
    prescriptionStatus: 'none',
    prescriptionDoctorId: '',
    chartMemo: '',
    procedures: newProcs,
    registrar: state.currentUserName,
    timestamps: {
      reservedMin: state.simMinutes,
      arrivedMin: state.simMinutes,
      consultStartMin: startStage === 'reception' ? state.simMinutes : null,
      registeredMin: state.simMinutes,
    },
    completedMemo: '',
    aftercareChecks: { soothing: false, prescription: false, payment: false, smsSent: false },
  };

  state.cards.unshift(newCard);
  state.ui.activeStage = startStage;
  draft = createEmptyDraft();
  pushToast({
    title: '새 시술 등록',
    body: `#${newCard.chartNo} ${newCard.name}님이 ${startStage === 'reception' ? '접수·상담' : '업무방'}에 등록되었습니다.`,
    kind: 'info',
    soundChannel: 'desk',
  });
  render();
}

function syncMobileDeviceRoom(catalogId, loc) {
  if (!catalogId || !loc) return;
  for (const dev of state.devices || []) {
    if (dev.mobility === 'mobile' && Array.isArray(dev.catalogIds) && dev.catalogIds.includes(catalogId)) {
      dev.roomId = loc;
    }
  }
}

function returnMobileDeviceIfConfigured(catalogId) {
  if (!catalogId) return;
  for (const dev of state.devices || []) {
    if (dev.mobility === 'mobile' && (dev.returnPolicy || 'return_home') === 'return_home' && Array.isArray(dev.catalogIds) && dev.catalogIds.includes(catalogId)) {
      dev.roomId = dev.homeLocation || dev.roomId;
    }
  }
}

function executeStartBundle(card, uids, docId, prevAction = 'none', { endLunchIfBlocked = false } = {}) {
  const uidSet = new Set(uids);
  const procs = activeProcs(card).filter((p) => uidSet.has(p.uid) && p.status === 'waiting');
  if (procs.length === 0) return;

  const doc = getDoctorById(state.doctors, docId);
  if (endLunchIfBlocked && doc && doc.onActualLunch) {
    doc.onActualLunch = false;
    doc.lunchActualEnd = fmtMin(state.simMinutes);
  }

  if (prevAction !== 'none') {
    for (const c of state.cards) {
      if (c.stage !== 'active') continue;
      for (const p of c.procedures) {
        if (p.status === 'in_progress' && p.doctorId === docId && !(c.id === card.id && uidSet.has(p.uid))) {
          if (prevAction === 'complete') {
            p.status = 'completed';
            p.endMin = state.simMinutes;
            c.lastDoctorId = docId;
            syncCardStageAfterProcChange(c, state.simMinutes);
          } else if (prevAction === 'hold') {
            p.status = 'prep';
            p.holdReason = '이전 시술 중 보류';
            p.holdUrgent = true;
            p.startMin = null;
          }
        }
      }
    }
  }

  const bundleStartId = procs.length > 1 ? `bs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` : '';
  const loc = getCardLocation(card);
  const trackedCats = new Set((state.devices || []).flatMap((d) => d.catalogIds || []));
  const sortedProcs = [...procs].sort((a, b) => (a.flowOrder ?? 30) - (b.flowOrder ?? 30));
  let firstDevSynced = false;
  for (const proc of sortedProcs) {
    proc.doctorId = docId;
    proc.status = 'in_progress';
    proc.startMin = state.simMinutes;
    proc.bundleStartId = bundleStartId;
    proc.deviceState = '';
    proc.holdReason = '';
    proc.holdUrgent = false;
    proc.returnedFromWaiting = false;
    if (!firstDevSynced && loc && proc.catalogId && trackedCats.has(proc.catalogId)) {
      syncMobileDeviceRoom(proc.catalogId, loc);
      firstDevSynced = true;
    }
  }
  card.stage = 'active';
  card.timestamps.procStartMin = card.timestamps.procStartMin ?? state.simMinutes;

  state.briefing = {
    cardId: card.id,
    doctorId: docId,
    startSimMin: state.simMinutes,
    dismissed: false,
  };
  const startedUids = procs.map((p) => p.uid);
  if (state.currentDoctorId === docId) {
    state.ui.centerPanelMode = 'workpad';
    state.ui.regCollapsed = false;
    state.ui.workpadCardId = card.id;
  }
  appendAuditLog(state, '시술 시작', `#${card.chartNo} ${card.name} · ${doc?.name || docId} (입력: ${state.currentUserName})`);
  pushToast({
    title: `${doc?.name || '원장'} 시술 시작됨`,
    body: `#${card.chartNo} ${card.name} (${getCardLocation(card) || '-'}) · 실수로 눌렀다면 바로 취소할 수 있습니다.`,
    kind: 'info',
    soundChannel: 'in_progress',
    undoAction: 'undo-start-bundle',
    undoPayload: { cardId: card.id, uids: startedUids },
  });
  render();
}

function attemptStartBundle(
  card,
  uids,
  docId,
  { skipSubsetConfirm = false, skipLunchConfirm = false, skipRoleConfirm = false, skipOtherDocConfirm = false, endLunchIfBlocked = false } = {}
) {
  const caps = getRoleCaps(state);
  const doc = getDoctorById(state.doctors, docId);
  if (!doc || !uids.length) return;
  const uidStr = uids.join(',');
  const waitingProcs = activeProcs(card).filter((p) => p.status === 'waiting');
  const selectedSet = new Set(uids);
  const selectedProcs = waitingProcs.filter((p) => selectedSet.has(p.uid));
  const uncheckedProcs = waitingProcs.filter((p) => !selectedSet.has(p.uid));
  if (selectedProcs.length === 0) return;

  // 0) 대기 시술 중 일부만 체크한 경우 경고 확인
  if (uncheckedProcs.length > 0 && !skipSubsetConfirm) {
    openModal(`
      <div class="modal-head">
        <div class="modal-title">⚠ 체크하지 않은 대기 시술 확인</div>
        <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
      </div>
      <p style="font-size:13px;margin:0 0 10px;">
        <strong>#${esc(card.chartNo)} ${esc(card.name)}</strong> 고객의 시술대기 목록에 <strong>체크하지 않은 시술 ${uncheckedProcs.length}건</strong>이 남아 있습니다.
      </p>
      <div style="background:#FFFBEB;border:1px solid #FCD34D;border-radius:8px;padding:9px 11px;font-size:12.5px;margin-bottom:10px;">
        <div><strong>선택 시작:</strong> ${esc(selectedProcs.map((p) => p.name).join(', '))}</div>
        <div style="color:#B45309;margin-top:4px;"><strong>체크 안 됨 (대기 유지):</strong> ${esc(uncheckedProcs.map((p) => p.name).join(', '))}</div>
      </div>
      <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:12px;">
        선택한 시술만 먼저 진행할까요? 완료 처리 시 남은 대기 시술 알림이 바로 다시 표시됩니다.
      </div>
      <div style="display:flex;justify-content:flex-end;gap:6px;">
        <button class="btn" data-action="close-modal">취소</button>
        <button class="btn btn-amber" data-action="confirm-subset-start" data-card-id="${esc(card.id)}" data-uids="${esc(uidStr)}" data-doc-id="${esc(docId)}">선택한 ${selectedProcs.length}건만 먼저 시작</button>
      </div>
    `);
    return;
  }

  // 0.5) 점심 중인 원장이 선택된 경우: 점심 종료(복귀) 후 시작 확인
  if (isDoctorBlockedForCall(doc) && !skipLunchConfirm) {
    openModal(`
      <div class="modal-head">
        <div class="modal-title">${esc(doc.name)} — 점심중 복귀 확인</div>
        <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
      </div>
      <p style="font-size:13px;margin:0 0 12px;">
        <strong>${esc(doc.name)}</strong>님은 현재 <strong>점심중</strong> 상태입니다.<br/>
        점심 종료(복귀) 처리 후 바로 시술을 시작할까요?
      </p>
      <div style="display:flex;justify-content:flex-end;gap:6px;">
        <button class="btn" data-action="close-modal">취소 (대기 유지)</button>
        <button class="btn btn-primary" data-action="confirm-lunch-end-start" data-card-id="${esc(card.id)}" data-uids="${esc(uidStr)}" data-doc-id="${esc(docId)}">점심 종료 후 바로 시작</button>
      </div>
    `);
    return;
  }

  const procNames = selectedProcs.map((p) => p.name).join(' + ');

  // 1) 간호/관리팀 대리 조작 2중 확인 경고
  if (caps.canStartFinishProcProxy && !skipRoleConfirm) {
    openModal(`
      <div class="modal-head">
        <div class="modal-title">⚠ 원장 영역 대리 조작 확인</div>
        <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
      </div>
      <p style="font-size:13px;margin:0 0 12px;">
        현재 계정은 <strong>${esc(state.currentUserName)} (${esc(state.currentRole)})</strong>입니다.<br/>
        <strong>${esc(doc.name)}</strong> 대신 <strong>#${esc(card.chartNo)} ${esc(card.name)} (${esc(procNames)})</strong> 시술 시작을 누르시겠습니까?
      </p>
      <div style="display:flex;justify-content:flex-end;gap:6px;">
        <button class="btn" data-action="close-modal">취소</button>
        <button class="btn btn-amber" data-action="confirm-proxy-start" data-card-id="${esc(card.id)}" data-uids="${esc(uidStr)}" data-doc-id="${esc(docId)}" data-end-lunch="${endLunchIfBlocked ? '1' : ''}">대리 시작 확인</button>
      </div>
    `);
    return;
  }

  // 2) 원장이 타 원장 지정 시술을 본인으로 변경하거나, '변경 ▾'으로 타 원장을 대신 선택해 시작할 때 확인 1회
  const designatedDoc = card.designatedDoctorId ? getDoctorById(state.doctors, card.designatedDoctorId) : null;
  const isOtherOverride = caps.isDoctor && state.currentDoctorId && docId !== state.currentDoctorId;
  const isDesigMismatch = caps.isDoctor && designatedDoc && designatedDoc.id !== docId;
  if ((isOtherOverride || isDesigMismatch) && !skipOtherDocConfirm) {
    openModal(`
      <div class="modal-head">
        <div class="modal-title">${isOtherOverride ? '타 원장 이름으로 변경 · 시작 확인' : '지정 원장 변경 · 시작 확인'}</div>
        <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
      </div>
      <p style="font-size:13px;margin:0 0 12px;">
        ${
          isOtherOverride
            ? `현재 로그인은 <strong>${esc(state.currentUserName)}</strong>이며, 시술 원장을 <strong>${esc(doc.name)}</strong>로 변경해 시작합니다.<br/>고객: <strong>#${esc(card.chartNo)} ${esc(card.name)}</strong> (${esc(procNames)})`
            : `<strong>#${esc(card.chartNo)} ${esc(card.name)}</strong> 고객은 <strong>${esc(designatedDoc.name)} 지정</strong> 시술입니다.<br/>담당 원장을 <strong>${esc(doc.name)}</strong>로 변경하고 시술을 시작할까요?`
        }
      </p>
      <div style="display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;">
        <button class="btn" data-action="close-modal">취소</button>
        <button class="btn btn-amber" data-action="confirm-other-doc-start" data-card-id="${esc(card.id)}" data-uids="${esc(uidStr)}" data-doc-id="${esc(docId)}" data-end-lunch="${endLunchIfBlocked ? '1' : ''}">
          ${esc(doc.name)}로 ${isOtherOverride ? '대신 시작' : '변경 · 시작'}
        </button>
      </div>
    `);
    return;
  }

  // 3) 이전 진행중 시술이 남아있으면 완료/보류 분기 확인
  const prevActive = state.cards
    .filter((c) => c.stage === 'active')
    .flatMap((c) => activeProcs(c).filter((p) => p.status === 'in_progress' && p.doctorId === docId && !(c.id === card.id && selectedSet.has(p.uid))).map((p) => ({ c, p })));

  if (prevActive.length > 0) {
    const desc = prevActive.map((x) => `#${x.c.chartNo} ${x.c.name} (${x.p.name})`).join(', ');
    openModal(`
      <div class="modal-head">
        <div class="modal-title">${esc(doc.name)} — 진행중인 이전 시술 처리 확인</div>
        <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
      </div>
      <p style="font-size:13px;margin:0 0 12px;">
        현재 진행중인 <strong>${esc(desc)}</strong> 시술이 있습니다. 포인트 오정산을 막기 위해 처리 방식을 선택해 주세요.
      </p>
      <div style="display:flex;flex-direction:column;gap:7px;">
        <button class="btn btn-primary" data-action="confirm-start-proc" data-card-id="${esc(card.id)}" data-uids="${esc(uidStr)}" data-doc-id="${esc(docId)}" data-prev="complete" data-end-lunch="${endLunchIfBlocked ? '1' : ''}">
          이전 시술 완료 처리 후 새 시술 시작
        </button>
        <button class="btn btn-amber" data-action="confirm-start-proc" data-card-id="${esc(card.id)}" data-uids="${esc(uidStr)}" data-doc-id="${esc(docId)}" data-prev="hold" data-end-lunch="${endLunchIfBlocked ? '1' : ''}">
          이전 시술 보류(준비중 복귀) 후 새 시술 시작
        </button>
        <button class="btn" data-action="close-modal">취소</button>
      </div>
    `);
    return;
  }

  executeStartBundle(card, uids, docId, 'none', { endLunchIfBlocked });
}

function notifyRemainingWaitingProcs(card) {
  const remWait = activeProcs(card).filter((p) => p.status === 'waiting');
  if (remWait.length > 0) {
    pushToast({
      title: `남은 대기 시술 ${remWait.length}건 — 시술대기 확인`,
      body: `#${card.chartNo} ${card.name} (${getCardLocation(card) || '위치 미정'}) — ${remWait.map((p) => p.name).join(', ')}`,
      kind: 'call',
      cardId: card.id,
      soundChannel: 'waiting',
    });
  }
}

function executeFinishSingleProc(card, proc) {
  proc.status = 'completed';
  proc.endMin = state.simMinutes;
  proc.deviceState = '';
  returnMobileDeviceIfConfigured(proc.catalogId);
  card.lastDoctorId = proc.doctorId || card.lastDoctorId;
  card.chartStatus = 'pending';
  card.chartDoctorId = proc.doctorId || state.currentDoctorId || card.chartDoctorId || '';
  if (state.currentDoctorId && (!proc.doctorId || proc.doctorId === state.currentDoctorId)) {
    state.ui.workpadCardId = card.id;
  }
  const beforeStage = card.stage;
  syncCardStageAfterProcChange(card, state.simMinutes);
  const movedAftercare = beforeStage !== 'aftercare' && card.stage === 'aftercare';
  pushToast({
    title: '시술 완료 처리',
    body: `#${card.chartNo} ${proc.name} 완료 (${hasUnfinishedProcs(card) ? '남은 시술 확인' : '후관리 인계됨'})`,
    kind: 'info',
    soundChannel: movedAftercare ? 'aftercare' : null,
  });
  notifyRemainingWaitingProcs(card);
  render();
}

function applyHoldByReason(card, proc, reasonObj, customText = '') {
  const reasonLabel = reasonObj.id === 'custom' ? (customText.trim() || '기타 보류') : reasonObj.label;
  proc.startMin = null;
  proc.holdReason = reasonLabel;
  if (!Array.isArray(card.holdHistory)) card.holdHistory = [];
  card.holdHistory.push({
    uid: proc.uid,
    procName: proc.name,
    reason: reasonLabel,
    at: fmtMin(state.simMinutes),
    by: state.currentUserName,
  });

  if (reasonObj.route === 'waiting_change_doc') {
    proc.status = 'waiting';
    proc.doctorId = '';
    proc.calledMin = state.simMinutes;
    proc.holdUrgent = false;
    card.designatedDoctorId = '';
    closeModal();
    pushToast({
      title: `시술대기(원장 변경 요청) · #${card.chartNo}`,
      body: `${card.name} — ${proc.name}: 다른 원장님 배정 대기`,
      kind: 'call',
      cardId: card.id,
      soundChannel: 'waiting',
    });
    render();
    return;
  }

  // 나머지는 모두 준비중으로 복귀
  proc.status = 'prep';
  proc.calledMin = null;
  proc.holdUrgent = true;
  closeModal();

  if (reasonObj.route === 'prep_anest') {
    render();
    openAnesthesiaModal(card, `보류 사유: [마취 추가] — 추가 마취 시간과 부위/주사 마취를 입력해 주세요.`);
    return;
  }

  if (reasonObj.route === 'consult') {
    createConsultRequest(card, '시술 중 보류 · 추가 상담', `${proc.name} 진행 중 보류 — 추가 상담 요청`);
    render();
    return;
  }

  if (reasonObj.route === 'prep_warn_desk') {
    createConsultRequest(card, '잘못 안내됨 확인 요청', `${proc.name} — 부위·옵션·안내 사항 재확인 필요`);
    render();
    return;
  }

  pushToast({
    title: `⚠ 보류 → 준비중 긴급 복귀 (${reasonLabel})`,
    body: `#${card.chartNo} ${card.name} (${getCardLocation(card) || '위치 미정'}) — 간호팀 준비중 최상단에 강조 표시됨`,
    kind: 'danger',
    cardId: card.id,
    soundChannel: 'prep',
  });
  render();
}

function exportAnalyticsCsv({ includeArchives = false } = {}) {
  const csv = buildRawAnalyticsCsv(state, { includeArchives });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `clinic-ops-${includeArchives ? 'raw-all' : 'raw-day'}-${state.ui.recordDate}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function updatePrepReadyTimestamp(card) {
  const loc = getCardLocation(card);
  const ready = Boolean(loc && card.prepChecks?.cleansed && card.prepChecks?.medReady && card.prepChecks?.consentSigned);
  if (ready) {
    card.timestamps.prepReadyMin = card.timestamps.prepReadyMin ?? state.simMinutes;
  } else {
    card.timestamps.prepReadyMin = null;
  }
}

function addCommentToCard(card, rawText) {
  const text = (rawText || '').trim();
  if (!card || !text) return;
  const caps = getRoleCaps(state);
  if (!Array.isArray(card.comments)) card.comments = [];
  const isPrepRequest = caps.isDoctor && state.ui.activeStage === 'prep';
  card.comments.push({
    id: `cm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    author: state.currentUserName,
    role: state.currentRole,
    time: fmtMin(state.simMinutes),
    text,
    isPrepRequest,
  });
  if (isPrepRequest) {
    pushToast({
      title: `원장 준비 요청 · #${card.chartNo} ${card.name}`,
      body: `${state.currentUserName}: ${text}`,
      kind: 'call',
      cardId: card.id,
      soundChannel: 'prep',
    });
  }
  render();
}

// Column Drag-Resizer
let activeResize = null;
document.addEventListener('mousedown', (e) => {
  const handle = e.target.closest('.col-resizer');
  if (!handle) return;
  activeResize = {
    target: handle.dataset.resize,
    startX: e.clientX,
    startWidth: handle.dataset.resize === 'chat' ? state.ui.colChatWidth : state.ui.colCenterWidth,
    handle,
  };
  handle.classList.add('dragging');
  document.body.style.cursor = 'col-resize';
});
document.addEventListener('mousemove', (e) => {
  if (!activeResize) return;
  const dx = e.clientX - activeResize.startX;
  if (activeResize.target === 'chat') {
    state.ui.colChatWidth = Math.max(220, Math.min(460, activeResize.startWidth + dx));
    const el = document.querySelector('.ops-col-chat');
    if (el) el.style.width = `${state.ui.colChatWidth}px`;
  } else {
    state.ui.colCenterWidth = Math.max(270, Math.min(780, activeResize.startWidth + dx));
    const el = document.querySelector('.ops-col-center');
    if (el) el.style.width = `${state.ui.colCenterWidth}px`;
  }
});
document.addEventListener('mouseup', () => {
  if (!activeResize) return;
  activeResize.handle.classList.remove('dragging');
  document.body.style.cursor = '';
  activeResize = null;
  saveState(state);
});

// HTML5 Drag & Drop: (1) Procedure Reordering + (2) Calendar My-Work Shift Drag Swap/Move
let dragInfo = null;
let calDragDate = null;

function openDragSwapModal(fromDate, toDate) {
  const mySt = state.staffLeave.find((s) => s.name === state.currentUserName) || state.staffLeave[0];
  if (!mySt) return;
  const compatRoles = getCompatibleSwapRoles(mySt.role);
  const toWorkers = (state.calendar.days?.[toDate]?.workingStaffIds || [])
    .map((id) => state.staffLeave.find((s) => s.id === id))
    .filter((s) => s && s.id !== mySt.id);
  const fromWorkerSet = new Set(state.calendar.days?.[fromDate]?.workingStaffIds || []);

  // 교환 후보: 내 원래 근무일(fromDate)에 비근무 & 호환 직군 (같은 직군 우선 정렬)
  const candidates = toWorkers
    .filter((w) => compatRoles.includes(w.role) && !fromWorkerSet.has(w.id))
    .sort((a, b) => (a.role === mySt.role ? -1 : 1) - (b.role === mySt.role ? -1 : 1));

  openModal(`
    <div class="modal-head">
      <div class="modal-title">근무 변경 · 교환 신청 (${esc(fromDate.slice(5))} → ${esc(toDate.slice(5))})</div>
      <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
    </div>
    <div style="font-size:12.5px;color:var(--ink-secondary);margin-bottom:10px;">
      <strong>${esc(mySt.name)} (${esc(mySt.role)})</strong>님의 <strong>${esc(fromDate)}</strong> 근무를 <strong>${esc(toDate)}</strong>로 변경·교환합니다.
    </div>
    <input type="hidden" id="swap-req-id" value="${esc(mySt.id)}" />
    <input type="hidden" id="swap-req-date" value="${esc(fromDate)}" />
    <input type="hidden" id="swap-tgt-date" value="${esc(toDate)}" />

    <div style="margin-bottom:10px;">
      <div class="field-label"><span>교환 대상 동료 선택 (선택 안 하면 단순 근무일 변경 신청)</span></div>
      <select id="swap-tgt-id" class="select">
        <option value="">상대 없이 단순 근무일 변경 요청 (${esc(fromDate.slice(5))} → ${esc(toDate.slice(5))})</option>
        ${candidates.map((w) => `<option value="${esc(w.id)}">${esc(w.name)} (${esc(w.role)}${w.role === mySt.role ? ' · 동일 직군' : ' · 호환 직군'})</option>`).join('')}
      </select>
      ${candidates.length === 0 ? `<div style="font-size:11px;color:var(--ink-muted);margin-top:4px;">${esc(toDate.slice(5))}에 교환 가능한 비겹침 호환 직군 동료가 없습니다. 단순 근무일 변경으로 신청할 수 있습니다.</div>` : ''}
    </div>

    <label style="display:flex;align-items:center;gap:8px;padding:9px 10px;border:1.5px solid #C7D2FE;background:#EEF2FF;border-radius:8px;cursor:pointer;margin-bottom:10px;">
      <input id="swap-open-recruit" type="checkbox" style="width:16px;height:16px;" />
      <div>
        <strong style="font-size:12.5px;color:#3730A3;">그날(${esc(toDate.slice(5))}) 근무자 중 교환 희망자 모집 (오픈 제안)</strong>
        <div style="font-size:11px;color:var(--ink-secondary);">체크 시 ${esc(fromDate.slice(5))} 비근무 호환 동료들에게 제안이 전달되며, 동료가 수락하면 최종 승인함으로 넘어갑니다.</div>
      </div>
    </label>

    <div>
      <div class="field-label"><span>사유</span></div>
      <input id="swap-reason" class="input" placeholder="예: 개인 일정으로 근무일 변경/교환 요청" />
    </div>
    <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
      <button class="btn" data-action="close-modal">취소</button>
      <button class="btn btn-primary" data-action="submit-swap-request">신청 등록</button>
    </div>
  `);
}

document.addEventListener('dragstart', (e) => {
  const calCell = e.target.closest('[data-drag-cal-date]');
  if (calCell) {
    calDragDate = calCell.dataset.dragCalDate;
    calCell.classList.add('cal-dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', calDragDate); } catch {}
    return;
  }
  const row = e.target.closest('.draggable-proc');
  if (!row) return;
  dragInfo = {
    scope: row.dataset.dragScope,
    cardId: row.dataset.cardId || '',
    fromIdx: Number(row.dataset.dragIdx),
  };
  row.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', String(dragInfo.fromIdx)); } catch {}
});
document.addEventListener('dragover', (e) => {
  if (calDragDate) {
    const tgt = e.target.closest('[data-drop-cal-date]');
    if (!tgt || tgt.dataset.dropCalDate === calDragDate) return;
    e.preventDefault();
    document.querySelectorAll('.cal-cell.cal-drop-over').forEach((el) => el.classList.remove('cal-drop-over'));
    tgt.classList.add('cal-drop-over');
    return;
  }
  if (!dragInfo) return;
  const row = e.target.closest('.draggable-proc');
  if (!row) return;
  if (row.dataset.dragScope !== dragInfo.scope || (row.dataset.cardId || '') !== dragInfo.cardId) return;
  e.preventDefault();
  document.querySelectorAll('.draggable-proc.drag-over').forEach((el) => el.classList.remove('drag-over'));
  row.classList.add('drag-over');
});
document.addEventListener('dragleave', (e) => {
  const tgt = e.target.closest('[data-drop-cal-date]');
  if (tgt) tgt.classList.remove('cal-drop-over');
  const row = e.target.closest('.draggable-proc');
  if (row) row.classList.remove('drag-over');
});
document.addEventListener('drop', (e) => {
  if (calDragDate) {
    const tgt = e.target.closest('[data-drop-cal-date]');
    document.querySelectorAll('.cal-cell.cal-drop-over, .cal-cell.cal-dragging').forEach((el) => el.classList.remove('cal-drop-over', 'cal-dragging'));
    const from = calDragDate;
    calDragDate = null;
    if (tgt && tgt.dataset.dropCalDate && tgt.dataset.dropCalDate !== from) {
      e.preventDefault();
      openDragSwapModal(from, tgt.dataset.dropCalDate);
    }
    return;
  }
  if (!dragInfo) return;
  const row = e.target.closest('.draggable-proc');
  document.querySelectorAll('.draggable-proc.drag-over, .draggable-proc.dragging').forEach((el) => el.classList.remove('drag-over', 'dragging'));
  if (!row) { dragInfo = null; return; }
  if (row.dataset.dragScope !== dragInfo.scope || (row.dataset.cardId || '') !== dragInfo.cardId) { dragInfo = null; return; }
  e.preventDefault();
  const toIdx = Number(row.dataset.dragIdx);
  const fromIdx = dragInfo.fromIdx;
  if (fromIdx !== toIdx) {
    const list = dragInfo.scope === 'draft'
      ? draft.procedures
      : state.cards.find((c) => c.id === dragInfo.cardId)?.procedures;
    if (list && fromIdx >= 0 && toIdx >= 0 && fromIdx < list.length && toIdx < list.length) {
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      render();
    }
  }
  dragInfo = null;
});
document.addEventListener('dragend', () => {
  document.querySelectorAll('.draggable-proc.drag-over, .draggable-proc.dragging, .cal-cell.cal-drop-over, .cal-cell.cal-dragging').forEach((el) => el.classList.remove('drag-over', 'dragging', 'cal-drop-over', 'cal-dragging'));
  dragInfo = null;
  calDragDate = null;
});

// Modal Backdrop Drag-Close Bug Fix (mousedown & mouseup BOTH on #modal-backdrop)
let modalBackdropMouseDown = false;
document.getElementById('modal-backdrop')?.addEventListener('mousedown', (e) => {
  modalBackdropMouseDown = e.target.id === 'modal-backdrop';
});
document.getElementById('modal-backdrop')?.addEventListener('mouseup', (e) => {
  if (modalBackdropMouseDown && e.target.id === 'modal-backdrop') {
    closeModal();
  }
  modalBackdropMouseDown = false;
});

// Global Click Delegation
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action], .nav-btn, .sound-chip');
  if (!el) return;

  if (el.classList.contains('nav-btn')) {
    state.page = el.dataset.page;
    if (state.page === 'ops') state.chat.unreadCount = 0;
    render();
    return;
  }

  if (el.classList.contains('sound-chip')) {
    const ch = el.dataset.sound;
    state.settings.sounds[ch] = !state.settings.sounds[ch];
    if (state.settings.sounds[ch]) playSound(ch, state.settings);
    render();
    return;
  }

  const action = el.dataset.action;
  const cardId = el.dataset.cardId;
  const card = cardId ? state.cards.find((c) => c.id === cardId) : null;

  if (OFFLINE_GUARDED_ACTIONS.has(action) && isOfflineLocked(state)) {
    pushToast({
      title: '오프라인 상태 — 중요 조작 잠금',
      body: `마지막 갱신 ${fmtMin(state.lastSyncMin)}. 네트워크 연결이 복구된 뒤 다시 시도해 주세요.`,
      kind: 'danger',
    });
    return;
  }

  switch (action) {
    case 'toggle-reg-collapse':
      state.ui.regCollapsed = !state.ui.regCollapsed;
      render();
      break;
    case 'toggle-workpad-wide':
      state.ui.workpadWide = !state.ui.workpadWide;
      state.ui.colCenterWidth = state.ui.workpadWide ? 560 : 345;
      render();
      break;
    case 'set-completed-sort':
      state.ui.completedSort = el.dataset.sort || 'checkout_desc';
      render();
      break;
    case 'set-compact-cards':
      state.ui.compactCards = el.dataset.compact === '1';
      state.ui.expandedCardIds = [];
      render();
      break;
    case 'toggle-card-expand': {
      const cid = el.dataset.cardId;
      if (!cid) break;
      const list = Array.isArray(state.ui.expandedCardIds) ? [...state.ui.expandedCardIds] : [];
      const idx = list.indexOf(cid);
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        list.push(cid);
        pendingAnim = { expandedCardId: cid };
      }
      state.ui.expandedCardIds = list;
      render();
      break;
    }
    case 'open-tv-window':
      window.open('./?tv=1', 'clinic-ops-tv', 'noopener');
      break;
    case 'add-card-comment': {
      if (!card) break;
      const inp = document.querySelector(`.card-comment-input[data-comment-card-id="${card.id}"]`);
      if ((inp?.value || '').trim()) {
        state.ui.openCommentCardId = '';
        addCommentToCard(card, inp.value);
      }
      break;
    }
    case 'toggle-comment-compose': {
      if (!card) break;
      state.ui.openCommentCardId = state.ui.openCommentCardId === card.id ? '' : card.id;
      render();
      if (state.ui.openCommentCardId === card.id) {
        document.querySelector(`.card-comment-input[data-comment-card-id="${card.id}"]`)?.focus();
      }
      break;
    }
    case 'toggle-chat-collapse':
      state.ui.chatCollapsed = !state.ui.chatCollapsed;
      render();
      break;
    case 'set-center-mode':
      state.ui.centerPanelMode = el.dataset.mode;
      render();
      break;
    case 'set-board-view':
      state.ui.boardViewMode = el.dataset.mode;
      render();
      break;
    case 'set-load-window':
      state.settings.loadWindowMin = Number(el.dataset.min) || 10;
      render();
      break;
    case 'pick-chat-bg':
      state.ui.chatBg = el.dataset.bg;
      render();
      break;
    case 'send-chat':
      sendChatMessage();
      break;
    case 'reply-chat': {
      const m = state.chat.messages.find((x) => x.id === el.dataset.msgId);
      if (m) {
        state.ui.chatReplyTo = { msgId: m.id, sender: m.sender, text: m.text };
        render();
        document.getElementById('chat-input')?.focus();
      }
      break;
    }
    case 'jump-chat-msg': {
      const targetId = el.dataset.msgId || '';
      const rSender = el.dataset.replySender || '';
      const rText = el.dataset.replyText || '';
      let targetMsg = targetId
        ? state.chat.messages.find((x) => x.id === targetId && x.roomId === state.chat.activeRoomId)
        : null;
      if (!targetMsg && (rSender || rText)) {
        targetMsg = state.chat.messages.find(
          (x) => x.roomId === state.chat.activeRoomId && (!rSender || x.sender === rSender) && (!rText || x.text.includes(rText))
        );
      }
      if (!targetMsg) {
        pushToast({ title: '원문 없음', body: '현재 방에서 해당 원문 메시지를 찾을 수 없습니다.', kind: 'info' });
        break;
      }
      const focusTarget = () => {
        const node = document.querySelector(`[data-chat-msg-id="${CSS.escape(targetMsg.id)}"]`);
        if (!node) return;
        node.scrollIntoView({ behavior: 'smooth', block: 'center' });
        node.classList.remove('chat-jump-flash');
        void node.offsetWidth;
        node.classList.add('chat-jump-flash');
        setTimeout(() => node.classList.remove('chat-jump-flash'), 1700);
      };
      if (state.ui.chatSearch) {
        state.ui.chatSearch = '';
        render();
        requestAnimationFrame(focusTarget);
      } else {
        focusTarget();
      }
      break;
    }
    case 'pick-draft-proc-cat': {
      draft.procCategory = el.dataset.cat || '';
      const box = document.getElementById('draft-proc-results');
      if (box) {
        box.innerHTML = renderDraftProcResultsHtml(state.catalog, draft.procQuery || '', draft.procCategory);
        document.querySelectorAll('#draft-proc-cat-chips .smart-time-chip').forEach((btn) => {
          btn.classList.toggle('is-active', (btn.dataset.cat || '') === draft.procCategory);
        });
      } else {
        render();
      }
      break;
    }
    case 'clear-draft-proc-search': {
      draft.procQuery = '';
      const inp = document.getElementById('draft-proc-search');
      if (inp) { inp.value = ''; inp.focus(); }
      const box = document.getElementById('draft-proc-results');
      if (box) box.innerHTML = renderDraftProcResultsHtml(state.catalog, '', draft.procCategory || '');
      else render();
      break;
    }
    case 'pick-draft-outtime':
      draft.outTime = el.dataset.hhmm || '';
      render();
      break;
    case 'cancel-reply':
      state.ui.chatReplyTo = null;
      render();
      break;
    case 'new-chat-room': {
      const roomName = window.prompt('새 채팅방 이름을 입력하세요');
      if (roomName && roomName.trim()) {
        const id = `room-${Date.now()}`;
        state.chat.rooms.push({ id, name: roomName.trim() });
        state.chat.activeRoomId = id;
        render();
      }
      break;
    }
    case 'add-draft-proc': {
      const cat = state.catalog.find((c) => c.id === el.dataset.catId);
      const opt = cat?.options.find((o) => o.id === el.dataset.optId);
      if (cat && opt) {
        draft.procedures.push({
          uid: `p-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          catalogId: cat.id,
          optionId: opt.id,
          name: cat.name,
          optionLabel: opt.label,
          part: cat.part,
          targetZone: cat.targetZone || '시술실',
          flowOrder: cat.flowOrder ?? 30,
          expectedMin: cat.expectedMin ?? 15,
          points: opt.points,
          needsDoctor: cat.needsDoctor,
          sleep: false,
          memo: '',
          status: 'unprepared',
          doctorId: '',
          calledMin: null,
          startMin: null,
          endMin: null,
          holdReason: '',
          holdUrgent: false,
        });
        draft.procedures = sortProceduresByFlow(draft.procedures);
        render();
      }
      break;
    }
    case 'remove-draft-proc': {
      const idx = Number(el.dataset.idx);
      const targetProc = draft.procedures[idx];
      if (targetProc && (targetProc.disposition === 'deferred' || targetProc.disposition === 'partial_cancel')) break;
      draft.procedures.splice(idx, 1);
      render();
      break;
    }
    case 'delete-card-proc': {
      if (!card || !getRoleCaps(state).canDeleteProcInPrep) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || proc.status === 'completed' || proc.deleted) break;
      proc.deleted = true;
      syncCardStageAfterProcChange(card, state.simMinutes);
      pushToast({ title: '시술 취소선 삭제 (복구 가능)', body: `#${card.chartNo} ${proc.name} — [복구]로 되돌리거나 [영구삭제]로 기록을 지울 수 있습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'restore-deleted-proc': {
      if (!card || !getRoleCaps(state).canDeleteProcInPrep) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || !proc.deleted) break;
      proc.deleted = false;
      syncCardStageAfterProcChange(card, state.simMinutes);
      pushToast({ title: '시술 복구 완료', body: `#${card.chartNo} ${proc.name} 시술이 복구되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'purge-deleted-proc': {
      if (!card || !getRoleCaps(state).canDeleteProcInPrep) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || !proc.deleted) break;
      card.procedures = card.procedures.filter((p) => p.uid !== proc.uid);
      syncCardStageAfterProcChange(card, state.simMinutes);
      render();
      break;
    }
    case 'open-proc-disposition-modal': {
      const caps = getRoleCaps(state);
      if (!card || (!caps.canDeleteProcInPrep && !caps.isDoctor)) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || proc.deleted || proc.status === 'completed' || proc.status === 'in_progress') {
        if (proc?.status === 'in_progress') {
          pushToast({ title: '진행중 시술은 보류 후 처리', body: '진행 중인 시술은 먼저 보류 또는 시술대기로 되돌린 뒤 이월·부분 취소할 수 있습니다.', kind: 'info' });
        }
        break;
      }
      openModal(`
        <div class="modal-head">
          <div class="modal-title">다음 방문 (추후 진행) · 부분 취소 — #${esc(card.chartNo)} ${esc(card.name)}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12.5px;color:var(--ink-secondary);margin-bottom:10px;">
          대상 시술: <strong>${esc(proc.name)} (${esc(proc.optionLabel)})</strong><br/>
          단순 오입력 삭제(✕)와 달리 정산·환불·다음 방문 추적 기록이 남으며, 데스크 정산 확인 전에는 귀가 완료가 잠깁니다.
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
          <label style="border:1.5px solid #F59E0B;background:#FFFBEB;border-radius:8px;padding:9px 10px;cursor:pointer;display:flex;gap:7px;align-items:flex-start;">
            <input type="radio" name="disp-kind" value="deferred" checked style="margin-top:2px;" />
            <div><strong style="font-size:12.5px;color:#92400E;">다음 방문 (오늘 미시행)</strong><div style="font-size:11px;color:var(--ink-secondary);">오늘 안 하고 다음 내원 시 이어서 진행</div></div>
          </label>
          <label style="border:1.5px solid #FCA5A5;background:#FFF5F5;border-radius:8px;padding:9px 10px;cursor:pointer;display:flex;gap:7px;align-items:flex-start;">
            <input type="radio" name="disp-kind" value="partial_cancel" style="margin-top:2px;" />
            <div><strong style="font-size:12.5px;color:#991B1B;">부분 취소 (환불 요청)</strong><div style="font-size:11px;color:var(--ink-secondary);">이 시술만 취소 · 데스크 환불 정산 필요</div></div>
          </label>
        </div>
        <div class="chip-grid" style="margin-bottom:8px;">
          ${['아웃타임(시간 부족)', '피부 컨디션·자극', '고객 변심·일정 변경', '기기 대기 지연']
            .map((r) => `<button type="button" class="chip" data-action="fill-disp-reason" data-text="${esc(r)}">${esc(r)}</button>`)
            .join('')}
        </div>
        <input id="disp-reason-input" class="input" placeholder="다음 방문 또는 부분 취소 사유를 입력하세요 (필수)" />
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-proc-disposition" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}">다음 방문 · 부분 취소 적용</button>
        </div>
      `);
      break;
    }
    case 'fill-disp-reason': {
      const inp = document.getElementById('disp-reason-input');
      if (inp) inp.value = el.dataset.text || '';
      break;
    }
    case 'submit-proc-disposition': {
      const caps = getRoleCaps(state);
      if (!card || (!caps.canDeleteProcInPrep && !caps.isDoctor)) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || proc.deleted || proc.status === 'completed' || proc.status === 'in_progress') break;
      const kind = document.querySelector('input[name="disp-kind"]:checked')?.value === 'partial_cancel' ? 'partial_cancel' : 'deferred';
      const reason = (document.getElementById('disp-reason-input')?.value || '').trim();
      if (!reason) {
        pushToast({ title: '사유 필수', body: '이월 또는 부분 취소 사유를 입력해 주세요.', kind: 'danger' });
        break;
      }
      proc.disposition = kind;
      proc.dispositionReason = reason;
      proc.dispositionBy = state.currentUserName;
      proc.dispositionAt = fmtMin(state.simMinutes);
      proc.deskSettled = false;
      proc.status = 'prep';
      proc.calledMin = null;
      proc.startMin = null;
      proc.holdUrgent = false;
      syncCardStageAfterProcChange(card, state.simMinutes);
      const label = kind === 'partial_cancel' ? '부분 취소(환불요청)' : '당일 이월';
      appendAuditLog(state, label, `#${card.chartNo} ${card.name} · ${proc.name}`, reason);
      closeModal();
      pushToast({ title: `${label} 반영됨`, body: `#${card.chartNo} ${proc.name} — 데스크 정산 확인 대기 항목에 추가되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'revert-proc-disposition': {
      const caps = getRoleCaps(state);
      if (!card || card.stage === 'completed' || (!caps.canDeleteProcInPrep && !caps.isDoctor)) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || !proc.disposition) break;
      const prevLabel = proc.disposition === 'partial_cancel' ? '부분 취소' : '당일 이월';
      proc.disposition = '';
      proc.dispositionReason = '';
      proc.dispositionBy = '';
      proc.dispositionAt = '';
      proc.deskSettled = false;
      proc.status = 'prep';
      syncCardStageAfterProcChange(card, state.simMinutes);
      appendAuditLog(state, `${prevLabel} 원복`, `#${card.chartNo} ${card.name} · ${proc.name}`);
      pushToast({ title: `${prevLabel} 원복 완료`, body: `#${card.chartNo} ${proc.name} 시술이 준비중으로 복귀했습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'toggle-disposition-settled': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canOperateAftercare) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || !proc.disposition) break;
      proc.deskSettled = !proc.deskSettled;
      appendAuditLog(state, '이월·환불 데스크 확인', `#${card.chartNo} ${card.name} · ${proc.name} (${proc.deskSettled ? '확인' : '해제'})`);
      render();
      break;
    }
    case 'toggle-sedation-check': {
      const caps = getRoleCaps(state);
      if (!card || (!caps.canOperatePrep && !caps.canOperateAftercare && !caps.isDoctor)) break;
      const key = el.dataset.key;
      if (!['fastingChecked', 'consentChecked', 'guardianChecked'].includes(key)) break;
      if (!card.sedation) {
        card.sedation = { enabled: true, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '', dischargeApprovedAt: '' };
      }
      card.sedation[key] = !card.sedation[key];
      if (!card.sedation[key] && card.sedation.dischargeApprovedBy) {
        card.sedation.dischargeApprovedBy = '';
        card.sedation.dischargeApprovedAt = '';
      }
      render();
      break;
    }
    case 'start-sedation-recovery': {
      const caps = getRoleCaps(state);
      if (!card || (!caps.canOperatePrep && !caps.canOperateAftercare && !caps.isDoctor)) break;
      if (!card.sedation) {
        card.sedation = { enabled: true, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '', dischargeApprovedAt: '' };
      }
      card.sedation.enabled = true;
      card.sedation.recoveryStartMin = state.simMinutes;
      appendAuditLog(state, '수면 회복실 시작', `#${card.chartNo} ${card.name} (${fmtMin(state.simMinutes)})`);
      pushToast({ title: '수면 회복실 타이머 시작', body: `#${card.chartNo} ${card.name} — 30분 회복 및 의료진 퇴실 승인 대기`, kind: 'info' });
      render();
      break;
    }
    case 'approve-sedation-discharge': {
      const caps = getRoleCaps(state);
      if (!card || !caps.isDoctor) break;
      const safe = getSedationSafetyStatus(card, state.simMinutes);
      if (!safe.canApproveDischarge) {
        pushToast({
          title: '수면 퇴실 승인 조건 미충족',
          body: `후관리 단계 진입 후 금식·동의서·보호자 확인 및 회복 30분 경과가 필요합니다. (${safe.missing.join(', ')})`,
          kind: 'danger',
        });
        break;
      }
      if (!card.sedation) {
        card.sedation = { enabled: true, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '', dischargeApprovedAt: '' };
      }
      card.sedation.dischargeApprovedBy = state.currentUserName;
      card.sedation.dischargeApprovedAt = fmtMin(state.simMinutes);
      appendAuditLog(state, '수면 의료진 퇴실 승인', `#${card.chartNo} ${card.name} (${state.currentUserName})`);
      pushToast({ title: '수면 의료진 퇴실 승인 완료', body: `#${card.chartNo} ${card.name} — 수면 퇴실 잠금이 해제되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'resolve-proc': {
      const proc = findProcByUid(el);
      if (proc && resolveProcedure(proc, el.dataset.optId, state.catalog)) render();
      break;
    }
    case 'keep-custom-proc': {
      const proc = findProcByUid(el);
      if (proc && keepAsCustom(proc, el.dataset.kind)) render();
      break;
    }
    case 'submit-card':
      submitCardForm();
      break;
    case 'cancel-edit-card':
      state.ui.editingCardId = null;
      draft = createEmptyDraft();
      render();
      break;
    case 'edit-card':
      if (!card) break;
      state.ui.editingCardId = card.id;
      state.ui.regCollapsed = false;
      state.ui.centerPanelMode = 'register';
      draft = {
        name: card.name,
        chartNo: card.chartNo,
        vip: card.tags?.includes('★'),
        selectedCatalogId: '',
        procedures: structuredClone(card.procedures),
        requestNote: card.requestNote || '',
        designatedDoctorId: card.designatedDoctorId || '',
        outTime: card.outTime || '',
      };
      render();
      break;

    // +추가 4가지 현실 임상 분기
    case 'open-add-proc-to-card':
      if (!card) break;
      addProcModalState = { cardId: card.id, tab: 'consult', query: '', selected: [] };
      openModal(renderAddProcModalContent());
      break;
    case 'switch-add-proc-tab':
      addProcModalState.tab = el.dataset.tab;
      addProcModalState.query = '';
      openModal(renderAddProcModalContent());
      break;
    case 'submit-add-consult': {
      if (!card) break;
      const memo = (document.getElementById('add-consult-memo')?.value || '').trim();
      closeModal();
      createConsultRequest(card, '추가 상담 연결 요청', memo);
      render();
      break;
    }
    case 'call-price-counselor':
      if (!card) break;
      closeModal();
      createConsultRequest(card, '가격 안내 요청', '현장에서 추가 시술 가격 안내 상담 요청');
      render();
      break;
    case 'submit-add-spot-done':
    case 'submit-add-prep': {
      if (!card || addProcModalState.selected.length === 0) break;
      const isSpot = action === 'submit-add-spot-done';
      const docId = state.currentDoctorId || card.lastDoctorId || card.designatedDoctorId || '';
      let addedCount = 0;
      for (const key of addProcModalState.selected) {
        const [catId, optId] = key.split('|');
        const cat = state.catalog.find((c) => c.id === catId);
        const opt = cat?.options.find((o) => o.id === optId);
        if (!cat || !opt) continue;
        card.procedures.push({
          uid: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          catalogId: cat.id,
          optionId: opt.id,
          name: cat.name,
          optionLabel: opt.label,
          part: cat.part,
          targetZone: cat.targetZone || '시술실',
          flowOrder: cat.flowOrder ?? 30,
          expectedMin: cat.expectedMin ?? 15,
          points: opt.points,
          needsDoctor: cat.needsDoctor,
          sleep: false,
          memo: isSpot ? '현장 추가 완료(후수납)' : '추가 시술',
          status: isSpot ? 'completed' : 'prep',
          doctorId: isSpot ? docId : '',
          calledMin: isSpot ? state.simMinutes : null,
          startMin: isSpot ? state.simMinutes : null,
          endMin: isSpot ? state.simMinutes : null,
          holdReason: '',
          holdUrgent: false,
        });
        addedCount += 1;
      }
      if (isSpot) {
        card.postPayPending = true;
        if (docId) card.lastDoctorId = docId;
      } else {
        if (!card.designatedDoctorId && card.lastDoctorId) card.designatedDoctorId = card.lastDoctorId;
      }
      syncCardStageAfterProcChange(card, state.simMinutes);
      closeModal();
      pushToast({
        title: isSpot ? `현장 추가 완료 ${addedCount}건 (후수납)` : `추가 시술 ${addedCount}건 → 준비중`,
        body: isSpot
          ? `#${card.chartNo} ${card.name} — 포인트 반영 + 데스크/후관리에 [후수납 추가] 배지 표시`
          : `#${card.chartNo} ${card.name} — 준비 완료 시 기존 원장에게 우선 콜됩니다.`,
        kind: 'info',
        soundChannel: isSpot ? 'aftercare' : 'prep',
      });
      render();
      break;
    }
    case 'open-consult-queue':
      openConsultQueueModal();
      break;
    case 'resolve-consult-req': {
      const req = state.consultRequests.find((r) => r.id === el.dataset.reqId);
      if (req) {
        req.resolved = true;
        const c = state.cards.find((x) => x.id === req.cardId);
        if (c && !state.consultRequests.some((r) => !r.resolved && r.cardId === c.id)) {
          c.consultPending = false;
        }
      }
      openConsultQueueModal();
      render();
      break;
    }
    case 'resolve-consult-and-edit': {
      const req = state.consultRequests.find((r) => r.id === el.dataset.reqId);
      if (req) req.resolved = true;
      if (card) {
        card.consultPending = false;
        closeModal();
        state.page = 'ops';
        state.ui.editingCardId = card.id;
        state.ui.regCollapsed = false;
        state.ui.centerPanelMode = 'register';
        draft = {
          name: card.name,
          chartNo: card.chartNo,
          vip: card.tags?.includes('★'),
          selectedCatalogId: '',
          procedures: structuredClone(card.procedures),
          requestNote: card.requestNote || '',
          designatedDoctorId: card.designatedDoctorId || '',
          outTime: card.outTime || '',
        };
        render();
      }
      break;
    }

    // 보류 원클릭 사유 칩 모달
    case 'open-hold-modal': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid) || card.procedures.find((p) => p.status === 'in_progress');
      if (!proc) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">보류 사유 선택 — #${esc(card.chartNo)} ${esc(card.name)} (${esc(proc.name)})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="font-size:12px;color:var(--ink-secondary);margin:0 0 10px;">
          원클릭으로 사유를 선택하면 해당 팀(간호·상담·원장 대기)으로 자동 전달 및 강조 표시됩니다.
        </p>
        <div class="hold-reason-grid">
          ${HOLD_REASONS.filter((r) => r.id !== 'custom')
            .map(
              (r) => `
            <button type="button" class="hold-reason-btn" data-action="apply-hold-reason" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" data-reason-id="${esc(r.id)}">
              <strong>${esc(r.label)}</strong>
              <span>${esc(r.desc)}</span>
            </button>
          `
            )
            .join('')}
        </div>
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-light);display:flex;gap:6px;">
          <input id="hold-custom-text" class="input" placeholder="기타 사유 직접 입력 (준비중 경고 표시)" />
          <button class="btn btn-amber" data-action="apply-hold-custom" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}">직접 입력 보류</button>
        </div>
      `);
      break;
    }
    case 'apply-hold-reason': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      const reasonObj = HOLD_REASONS.find((r) => r.id === el.dataset.reasonId);
      if (proc && reasonObj) applyHoldByReason(card, proc, reasonObj);
      break;
    }
    case 'apply-hold-custom': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      const reasonObj = HOLD_REASONS.find((r) => r.id === 'custom');
      const txt = document.getElementById('hold-custom-text')?.value || '';
      if (proc && reasonObj) applyHoldByReason(card, proc, reasonObj, txt);
      break;
    }

    // SVG 도면 방 클릭 → 상세 + 기기 위치 편집(대표원장) + 구역 가변 전환 모달
    case 'open-consult-room-modal': {
      const roomId = el.dataset.consultRoom;
      const cr = CONSULT_ROOMS.find((x) => x.id === roomId);
      if (!cr) break;
      const occ = state.cards.find((c) => c.stage === 'reception' && c.consultRoom === roomId);
      const waitingLobby = state.cards.filter((c) => c.stage === 'reception' && !c.consultRoom);
      const caps = getRoleCaps(state);
      const canAssign = caps.isCounselor || caps.isCoord || caps.isAdmin;
      const elapsed = occ ? Math.max(0, state.simMinutes - (occ.timestamps?.consultStartMin ?? occ.timestamps?.arrivedMin ?? state.simMinutes)) : 0;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(cr.name)} (${esc(cr.id)}) 실시간 현황</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        ${
          occ
            ? `<div style="border:1px solid #CA8A04;background:#FEF9C3;padding:10px 12px;border-radius:8px;margin-bottom:10px;">
                 <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                   <div>
                     <strong>#${esc(occ.chartNo)} ${esc(occ.name)}</strong>
                     <span class="badge badge-amber num" style="margin-left:5px;">상담 ${elapsed}분 경과</span>
                     <div style="font-size:12px;color:#713F12;margin-top:3px;">담당: ${esc(occ.counselorName || '상담실장')} · ${esc(occ.requestNote || '상담 진행 중')}</div>
                   </div>
                   <button class="btn btn-xs" data-action="open-waterfall-modal" data-card-id="${esc(occ.id)}">타임라인</button>
                 </div>
                 ${
                   canAssign
                     ? `<div style="display:flex;gap:6px;margin-top:10px;">
                          <button class="btn btn-sm btn-primary btn-flex" data-action="finish-consult-modal" data-card-id="${esc(occ.id)}">상담·수납 완료 → 업무방</button>
                          <button class="btn btn-sm" data-action="vacate-consult-room" data-card-id="${esc(occ.id)}">로비 대기로 비우기</button>
                        </div>`
                     : ''
                 }
               </div>`
            : `<div style="background:var(--bg-subtle);padding:10px 12px;border-radius:8px;font-size:12.5px;color:var(--ink-muted);margin-bottom:10px;">현재 비어 있는 상담실입니다.</div>`
        }
        ${
          !occ && canAssign
            ? `<div>
                 <div class="field-label"><span>로비 상담 대기 고객 바로 입실 (${waitingLobby.length}명)</span></div>
                 ${
                   waitingLobby.length === 0
                     ? `<div style="font-size:12px;color:var(--ink-muted);padding:6px 0;">현재 로비에 상담 대기 중인 고객이 없습니다.</div>`
                     : `<div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">
                          ${waitingLobby
                            .map((w) => {
                              const wm = Math.max(0, state.simMinutes - (w.timestamps?.arrivedMin ?? state.simMinutes));
                              return `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 9px;border:1px solid var(--border-light);border-radius:7px;">
                                <span style="font-size:12.5px;"><strong>#${esc(w.chartNo)} ${esc(w.name)}</strong> <span class="num" style="color:var(--ink-muted);">(대기 ${wm}분)</span></span>
                                <button class="btn btn-xs btn-primary" data-action="seat-lobby-to-consult" data-card-id="${esc(w.id)}" data-consult-room="${esc(cr.id)}">${esc(cr.id)} 입실</button>
                              </div>`;
                            })
                            .join('')}
                        </div>`
                 }
               </div>`
            : ''
        }
      `);
      break;
    }
    case 'seat-lobby-to-consult': {
      const caps = getRoleCaps(state);
      if (!card || (!caps.isCounselor && !caps.isCoord && !caps.isAdmin)) break;
      const roomId = el.dataset.consultRoom;
      card.consultRoom = roomId;
      card.counselorName = caps.isCounselor ? state.currentUserName : card.counselorName || '실장 1';
      card.timestamps.consultStartMin = card.timestamps.consultStartMin ?? state.simMinutes;
      closeModal();
      pushToast({ title: `${roomId} 상담 시작`, body: `#${card.chartNo} ${card.name} — ${roomId} 입실 반영`, kind: 'info' });
      render();
      break;
    }
    case 'vacate-consult-room': {
      if (!card) break;
      card.consultRoom = '';
      closeModal();
      render();
      break;
    }
    case 'finish-consult-modal': {
      if (!card) break;
      card.stage = 'desk';
      card.consultRoom = '';
      card.timestamps.registeredMin = state.simMinutes;
      closeModal();
      pushToast({ title: '상담 완료 → 업무방', body: `#${card.chartNo} ${card.name}님이 업무방으로 인계되었습니다.`, kind: 'info', soundChannel: 'desk' });
      render();
      break;
    }
    case 'open-floor-room-modal': {
      const room = state.rooms.find((r) => r.id === el.dataset.roomId);
      if (!room) break;
      const caps = getRoleCaps(state);
      const occ = state.cards.find((c) => (c.stage === 'active' || c.stage === 'aftercare') && getCardLocation(c) === room.id);
      const devs = Array.isArray(room.devices) ? room.devices : [];
      const mobileHere = (state.devices || []).filter((d) => d.mobility === 'mobile' && d.roomId === room.id);
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(room.name)} (${esc(room.id)}) — 현재 구역: ${esc(room.zone)}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="margin-bottom:12px;">
          ${
            occ
              ? `<div style="border:1px solid var(--accent-teal);background:var(--accent-teal-soft);padding:10px 12px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                   <div>
                     <strong>#${esc(occ.chartNo)} ${esc(occ.name)}</strong> (${esc(getCardStageBadge(occ))})
                     <div style="font-size:12px;color:var(--ink-secondary);">${esc(occ.procedures.filter((p) => p.status !== 'completed').map((p) => p.name).join(', ') || '후관리')}</div>
                   </div>
                   <button class="btn btn-xs btn-primary" data-action="open-waterfall-modal" data-card-id="${esc(occ.id)}">타임라인 보기</button>
                 </div>`
              : `<div style="background:var(--bg-subtle);padding:10px 12px;border-radius:8px;font-size:12.5px;color:var(--ink-muted);">현재 비어 있는 방입니다.</div>`
          }
        </div>
        ${
          mobileHere.length > 0
            ? `<div style="border-top:1px solid var(--border-light);padding-top:10px;margin-bottom:12px;">
                 <div class="field-label"><span>🔄 현재 이 방의 이동식 기기 (시술 콜·시작 기준 자동 감지)</span></div>
                 <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
                   ${mobileHere.map((m) => `<span class="tv-mob-tag">🔄 ${esc(m.name)}</span>`).join('')}
                 </div>
               </div>`
            : ''
        }
        <div style="border-top:1px solid var(--border-light);padding-top:10px;margin-bottom:12px;">
          <div class="field-label">
            <span>⚙ 배치된 고정 시술 기기</span>
            ${caps.canEditRoomDevices ? `<span class="badge badge-combo">편집 가능</span>` : ''}
          </div>
          ${
            caps.canEditRoomDevices
              ? `<div style="display:flex;gap:6px;margin-top:4px;">
                   <input id="modal-room-devices" class="input" placeholder="쉼표(,)로 구분 (예: 올리지오X, 슈링크유니버스)" value="${esc(devs.join(', '))}" />
                   <button class="btn btn-primary btn-sm" data-action="save-room-devices-modal" data-room-id="${esc(room.id)}">기기 저장</button>
                 </div>`
              : `<div style="font-size:12.5px;padding:7px 9px;background:var(--bg-subtle);border-radius:6px;color:var(--ink-primary);">
                   ${devs.length ? devs.map((d) => `<span class="badge badge-slate" style="margin-right:4px;">⚙ ${esc(d)}</span>`).join('') : '<span style="color:var(--ink-muted);">등록된 고정 기기 없음</span>'}
                 </div>`
          }
        </div>
        <div style="border-top:1px solid var(--border-light);padding-top:10px;">
          <div class="field-label"><span>방 용도(구역) 가변 전환 (예: 시술실 부족 시 관리실을 시술실로 임시 전환)</span></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
            ${ZONES.map(
              (z) => `<button class="btn btn-sm ${room.zone === z ? 'btn-primary' : ''}" data-action="set-room-zone-modal" data-room-id="${esc(room.id)}" data-zone="${esc(z)}">${esc(z)}${z === room.defaultZone ? ' (기본)' : ''}</button>`
            ).join('')}
          </div>
        </div>
      `);
      break;
    }
    case 'toggle-nurse-dev-bar':
      state.ui.nurseDeviceBarCollapsed = !state.ui.nurseDeviceBarCollapsed;
      render();
      break;
    case 'release-device-proc': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canOperatePrep) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      const dev = (state.devices || []).find((d) => d.id === el.dataset.deviceId);
      if (!proc || !dev) break;
      proc.deviceState = 'released';
      if (dev.mobility === 'mobile' && (dev.returnPolicy || 'return_home') === 'return_home') {
        dev.roomId = dev.homeLocation || dev.roomId;
      }
      // 같은 묶음의 다음 미반납 기기 시술이 있으면 자동 투입(active) 승격
      const trackedCats = new Set((state.devices || []).flatMap((d) => d.catalogIds || []));
      const nextStaged = activeProcs(card)
        .filter((p) => p.status === 'in_progress' && p.uid !== proc.uid && p.deviceState !== 'released' && p.deviceState !== 'active' && trackedCats.has(p.catalogId))
        .sort((a, b) => (a.flowOrder ?? 30) - (b.flowOrder ?? 30))[0];
      let promotedLabel = '';
      if (nextStaged) {
        nextStaged.deviceState = 'active';
        const loc = getCardLocation(card);
        if (loc) syncMobileDeviceRoom(nextStaged.catalogId, loc);
        promotedLabel = nextStaged.name;
      }
      appendAuditLog(
        state,
        '기기 반납',
        `${dev.shortName || dev.name} 반납 (#${card.chartNo})${promotedLabel ? ` → ${promotedLabel} 자동 투입` : ''}`
      );
      pushToast({
        title: `${dev.shortName || dev.name} 반납 완료`,
        body: promotedLabel
          ? `즉시 사용 가능(${dev.mobility === 'mobile' ? dev.roomId : dev.homeLocation}) · 후속 ${promotedLabel} 사용 중 전환`
          : `즉시 사용 가능 (${dev.mobility === 'mobile' ? dev.roomId : dev.homeLocation})`,
        kind: 'info',
      });
      render();
      break;
    }
    case 'activate-device-proc': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canOperatePrep) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      const dev = (state.devices || []).find((d) => d.id === el.dataset.deviceId);
      if (!proc || !dev) break;
      proc.deviceState = 'active';
      const loc = getCardLocation(card);
      if (loc) syncMobileDeviceRoom(proc.catalogId, loc);
      appendAuditLog(state, '기기 투입', `${dev.shortName || dev.name} → ${loc || '-'} (#${card.chartNo} ${proc.name})`);
      pushToast({
        title: `${dev.shortName || dev.name} 투입됨`,
        body: `${loc || '-'} · #${card.chartNo} ${card.name} (${proc.name}) 사용 중 전환`,
        kind: 'info',
      });
      render();
      break;
    }
    case 'open-add-device-modal': {
      if (!state.isAdmin) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">+ 새 실물 기기 추가</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div>
            <div class="field-label"><span>기기 정식 명칭</span></div>
            <input id="new-dev-name" class="input" placeholder="예: 인모드 리프팅 1호기" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div>
              <div class="field-label"><span>현황판 약칭</span></div>
              <input id="new-dev-short" class="input" placeholder="예: 인모드" />
            </div>
            <div>
              <div class="field-label"><span>구분</span></div>
              <select id="new-dev-mob" class="select">
                <option value="fixed">고정 기기</option>
                <option value="mobile">🔄 이동식 기기</option>
              </select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div>
              <div class="field-label"><span>기본 거치 위치 (방/구역 직접 입력)</span></div>
              <input id="new-dev-home" class="input" value="직원 준비실" placeholder="예: 레1, 직원 준비실" />
            </div>
            <div>
              <div class="field-label"><span>이동식 반납 시 동작</span></div>
              <select id="new-dev-policy" class="select">
                <option value="return_home">반납 시 기본 위치 복귀</option>
                <option value="stay_last">마지막 사용 방에 유지</option>
              </select>
            </div>
          </div>
          <div>
            <div class="field-label"><span>연결 시술 (대기 큐 자동 연동)</span></div>
            <select id="new-dev-cat" class="select">
              <option value="">연결 시술 선택 (선택)</option>
              ${state.catalog.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.targetZone)})</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:4px;">
            <button class="btn" data-action="close-modal">취소</button>
            <button class="btn btn-primary" data-action="submit-add-device">기기 등록</button>
          </div>
        </div>
      `);
      break;
    }
    case 'submit-add-device': {
      if (!state.isAdmin) break;
      const name = (document.getElementById('new-dev-name')?.value || '').trim();
      const shortName = (document.getElementById('new-dev-short')?.value || '').trim() || name.split(' ')[0];
      const mobility = document.getElementById('new-dev-mob')?.value === 'mobile' ? 'mobile' : 'fixed';
      const homeLocation = (document.getElementById('new-dev-home')?.value || '').trim() || '직원 준비실';
      const returnPolicy = document.getElementById('new-dev-policy')?.value === 'stay_last' ? 'stay_last' : 'return_home';
      const catId = document.getElementById('new-dev-cat')?.value || '';
      if (!name) {
        pushToast({ title: '입력 확인', body: '기기 정식 명칭을 입력해 주세요.', kind: 'danger' });
        break;
      }
      if (!Array.isArray(state.devices)) state.devices = [];
      state.devices.push({
        id: `dev-${Date.now()}`,
        name,
        shortName,
        mobility,
        roomId: homeLocation,
        homeLocation,
        returnPolicy,
        moveRange: '',
        catalogIds: catId ? [catId] : [],
        status: 'ok',
      });
      appendAuditLog(state, '실물 기기 추가', `${name} (${mobility === 'mobile' ? '이동식' : '고정'} · 거치 ${homeLocation})`);
      closeModal();
      pushToast({ title: '기기 추가 완료', body: `${name} — 기본 거치 ${homeLocation}`, kind: 'info' });
      render();
      break;
    }
    case 'admin-del-device': {
      if (!state.isAdmin) break;
      const idx = (state.devices || []).findIndex((d) => d.id === el.dataset.deviceId);
      if (idx >= 0) {
        const removed = state.devices[idx];
        state.devices.splice(idx, 1);
        appendAuditLog(state, '실물 기기 삭제', removed.name);
        render();
      }
      break;
    }
    case 'save-room-devices-modal': {
      if (!state.isAdmin) break;
      const room = state.rooms.find((r) => r.id === el.dataset.roomId);
      if (room) {
        const raw = document.getElementById('modal-room-devices')?.value || '';
        room.devices = raw.split(',').map((s) => s.trim()).filter(Boolean);
        closeModal();
        pushToast({ title: '기기 위치 업데이트', body: `${room.name}(${room.id}) 기기 목록이 평면도에 즉시 반영되었습니다.`, kind: 'info' });
        render();
      }
      break;
    }
    case 'set-room-zone-modal': {
      const room = state.rooms.find((r) => r.id === el.dataset.roomId);
      if (room) {
        room.zone = el.dataset.zone;
        closeModal();
        pushToast({ title: '룸 구역 변경 적용', body: `${room.name}(${room.id}) → ${room.zone} 구역으로 즉시 반영되었습니다.`, kind: 'info' });
        render();
      }
      break;
    }
    case 'reset-room-zones':
      state.rooms.forEach((r) => { if (r.defaultZone) r.zone = r.defaultZone; });
      pushToast({ title: '기본 구역 복원', body: '모든 방이 기본 구역으로 복원되었습니다.', kind: 'info' });
      render();
      break;

    case 'open-vegas-paste':
      openModal(`
        <div class="modal-head">
          <div class="modal-title">VegaS 차트 텍스트 복붙 자동 입력</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="margin:0 0 8px;font-size:12.5px;color:var(--ink-secondary);">
          VegaS Progress Note 텍스트를 붙여 넣으면 권장 시술 순서대로 자동 정렬·입력합니다.
        </p>
        <textarea id="vegas-paste-area" class="textarea" rows="6" placeholder="예시:&#10;No.2001 ★ 3시30분까지 나가보셔야 함!&#10;1. 주름보톡스 2부위&#10;2. 피코토닝&#10;3. 슈링크 유니버스 300샷"></textarea>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:10px;">
          <button class="btn" data-action="fill-vegas-sample">예시 채우기</button>
          <button class="btn btn-primary" data-action="apply-vegas-paste">자동 파싱 적용</button>
        </div>
      `);
      break;
    case 'fill-vegas-sample': {
      const area = document.getElementById('vegas-paste-area');
      if (area) area.value = 'No.2001 ★ 15:30까지 나가보셔야 함!\n1. 주름보톡스 2부위\n2. 피코토닝\n3. 슈링크 유니버스 300샷\n4. 라라필 1회';
      break;
    }
    case 'header-jump-stage':
      state.page = 'ops';
      state.ui.activeStage = el.dataset.stage || 'waiting';
      state.ui.mobileTab = 'board';
      render();
      break;
    case 'header-jump-rooms':
      state.page = 'rooms';
      render();
      break;
    case 'mobile-nav': {
      const mt = el.dataset.mobTab || 'board';
      if (mt === 'board' || mt === 'chat') {
        state.page = 'ops';
        state.ui.mobileTab = mt;
        if (mt === 'chat') state.ui.chatCollapsed = false;
      } else if (mt === 'rooms') {
        state.page = 'rooms';
      } else if (mt === 'leave') {
        state.page = 'leave';
      }
      render();
      break;
    }
    case 'apply-vegas-paste': {
      const raw = document.getElementById('vegas-paste-area')?.value || '';
      const parsed = parseVegasClipboardText(raw, state.catalog, { enableSedation: Boolean(state.settings.enableSedation) });
      const existingCard = parsed.chartNo
        ? state.cards.find((c) => c.chartNo === parsed.chartNo && c.stage !== 'completed' && c.stage !== 'cancelled')
        : null;
      if (existingCard && !state.ui.editingCardId) {
        pendingVegasDup = { parsed, existingCardId: existingCard.id };
        openModal(
          `
          <div class="modal-head">
            <div class="modal-title">중복 차트 감지 — #${esc(existingCard.chartNo)} ${esc(existingCard.name)}</div>
            <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
          </div>
          <div style="font-size:12.5px;color:var(--ink-secondary);line-height:1.5;margin-bottom:10px;">
            오늘 이미 진행 중인 카드(<strong>${esc(getCardStageBadge(existingCard))}</strong> · 위치 ${esc(getCardLocation(existingCard) || '미배정')})가 있습니다.<br/>
            추출된 시술 <strong>${parsed.procedures.length}건</strong>을 기존 카드에 병합할까요, 새 카드로 등록할까요?
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            <button class="btn btn-primary" data-action="vegas-dup-merge">기존 카드에 시술 ${parsed.procedures.length}건 병합 (권장)</button>
            <button class="btn" data-action="vegas-dup-new">새 카드 등록 폼에 그대로 입력</button>
          </div>
        `,
          'sm'
        );
        break;
      }
      if (parsed.chartNo) {
        draft.chartNo = parsed.chartNo;
        if (!draft.name) draft.name = `고객 ${parsed.chartNo}`;
      }
      if (parsed.outTime) draft.outTime = parsed.outTime;
      if (parsed.requestNote) draft.requestNote = parsed.requestNote;
      if (parsed.procedures.length) draft.procedures = parsed.procedures;
      closeModal();
      render();
      const checkCount = countNeedsCheck(parsed.procedures);
      pushToast({
        title: checkCount ? `VegaS 입력 · 확인 필요 ${checkCount}건` : 'VegaS 파싱 · 권장 순서 정렬 완료',
        body: checkCount ? `시술 ${parsed.procedures.length}건 중 ${checkCount}건을 확인해 주세요.` : `시술 ${parsed.procedures.length}건이 권장 순서대로 입력되었습니다.`,
        kind: checkCount ? 'danger' : 'info',
      });
      break;
    }
    case 'vegas-dup-merge': {
      if (!pendingVegasDup) break;
      const { parsed, existingCardId } = pendingVegasDup;
      const target = state.cards.find((c) => c.id === existingCardId);
      pendingVegasDup = null;
      if (target) {
        if (parsed.outTime && !target.outTime) target.outTime = parsed.outTime;
        if (parsed.requestNote) target.requestNote = target.requestNote ? `${target.requestNote} / ${parsed.requestNote}` : parsed.requestNote;
        if (parsed.procedures.length) {
          target.procedures = sortProceduresByFlow([...target.procedures, ...parsed.procedures]);
          syncCardStageAfterProcChange(target, state.simMinutes);
        }
        pushToast({ title: '기존 카드 병합 완료', body: `#${target.chartNo} ${target.name} 카드에 시술 ${parsed.procedures.length}건이 추가되었습니다.`, kind: 'info' });
      }
      closeModal();
      render();
      break;
    }
    case 'vegas-dup-new': {
      if (!pendingVegasDup) break;
      const { parsed } = pendingVegasDup;
      pendingVegasDup = null;
      if (parsed.chartNo) {
        draft.chartNo = parsed.chartNo;
        if (!draft.name) draft.name = `고객 ${parsed.chartNo}`;
      }
      if (parsed.outTime) draft.outTime = parsed.outTime;
      if (parsed.requestNote) draft.requestNote = parsed.requestNote;
      if (parsed.procedures.length) draft.procedures = parsed.procedures;
      closeModal();
      render();
      break;
    }
    case 'select-stage':
      state.ui.activeStage = el.dataset.stage;
      render();
      break;
    case 'toggle-hide-esthetic':
      state.ui.hideCompletedEsthetic = !state.ui.hideCompletedEsthetic;
      render();
      break;
    case 'finish-consult':
      if (!card) break;
      card.stage = 'desk';
      card.consultRoom = '';
      card.timestamps.registeredMin = state.simMinutes;
      pushToast({ title: '상담 완료 → 업무방', body: `#${card.chartNo} ${card.name}님이 업무방으로 인계되었습니다.`, kind: 'info', soundChannel: 'desk' });
      render();
      break;
    case 'confirm-cleansing':
      if (!card) break;
      card.prepChecks.cleansed = true;
      card.timestamps.cleansedMin = state.simMinutes;
      card.timestamps.prepStartMin = state.simMinutes;
      card.stage = 'active';
      activeProcs(card).forEach((p) => { if (p.status === 'unprepared') p.status = 'prep'; });
      updatePrepReadyTimestamp(card);
      pushToast({ title: '세안 확인 → 준비중', body: `#${card.chartNo} ${card.name}님이 준비중으로 이동했습니다.`, kind: 'info', soundChannel: 'prep' });
      render();
      break;
    case 'cleanse-and-anesthesia': {
      if (!card || !getRoleCaps(state).canOperatePrep) break;
      const dur = Number(el.dataset.min) || state.settings.defaultAnesthesiaMin;
      card.prepChecks.cleansed = true;
      card.timestamps.cleansedMin = card.timestamps.cleansedMin ?? state.simMinutes;
      card.timestamps.prepStartMin = card.timestamps.prepStartMin ?? state.simMinutes;
      card.stage = 'active';
      card.anesthesia = {
        active: true,
        durationMin: dur,
        startMin: state.simMinutes,
        endPointMin: null,
        expiredAlerted: false,
        area: card.anesthesia?.area || '',
        injection: Boolean(card.anesthesia?.injection),
      };
      activeProcs(card).forEach((p) => {
        if (p.status === 'unprepared' || p.status === 'prep') p.status = 'anesthesia';
      });
      updatePrepReadyTimestamp(card);
      pushToast({
        title: `세안 확인 + 마취 ${dur}분 시작`,
        body: `#${card.chartNo} ${card.name} — 명시적 합산 버튼으로 세안 확인과 마취 타이머가 동시 시작되었습니다.`,
        kind: 'info',
        soundChannel: 'prep',
      });
      render();
      break;
    }
    case 'toggle-prep-check':
      if (!card) break;
      card.prepChecks[el.dataset.key] = !card.prepChecks[el.dataset.key];
      updatePrepReadyTimestamp(card);
      render();
      break;
    case 'toggle-aftercare-check':
      if (!card) break;
      card.aftercareChecks[el.dataset.key] = !card.aftercareChecks[el.dataset.key];
      if (el.dataset.key === 'soothing') {
        if (card.aftercareChecks.soothing && state.settings.autoLinkAftercareStart !== false && card.timestamps.aftercareStartMin == null) {
          card.timestamps.aftercareStartMin = state.simMinutes;
          card.timestamps.aftercareAutoStarted = true;
        } else if (!card.aftercareChecks.soothing && card.timestamps.aftercareAutoStarted) {
          card.timestamps.aftercareStartMin = null;
          card.timestamps.aftercareAutoStarted = false;
        }
      }
      if (el.dataset.key === 'payment' && card.aftercareChecks.payment) {
        card.postPayPending = false;
      }
      render();
      break;
    case 'start-anesthesia':
      if (!card) break;
      card.anesthesia = {
        active: true,
        durationMin: Number(el.dataset.min) || state.settings.defaultAnesthesiaMin,
        startMin: state.simMinutes,
        endPointMin: null,
        expiredAlerted: false,
        area: card.anesthesia?.area || '',
        injection: Boolean(card.anesthesia?.injection),
      };
      card.procedures.forEach((p) => { if (p.status === 'prep' || p.status === 'unprepared') p.status = 'anesthesia'; });
      render();
      break;
    case 'open-anesthesia-modal':
      if (!card) break;
      openAnesthesiaModal(card);
      break;
    case 'clear-anesthesia':
      if (!card) break;
      card.anesthesia = { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false };
      card.procedures.forEach((p) => { if (p.status === 'anesthesia') p.status = 'prep'; });
      closeModal();
      render();
      break;
    case 'save-anesthesia-modal': {
      if (!card) break;
      const mins = Math.max(1, Number(document.getElementById('modal-anest-min')?.value) || 20);
      const area = (document.getElementById('modal-anest-area')?.value || '').trim();
      const injection = Boolean(document.getElementById('modal-anest-inj')?.checked);
      card.anesthesia = {
        active: true,
        durationMin: mins,
        startMin: card.anesthesia?.active && card.anesthesia?.startMin != null ? card.anesthesia.startMin : state.simMinutes,
        endPointMin: null,
        expiredAlerted: false,
        area,
        injection,
      };
      card.procedures.forEach((p) => { if (p.status === 'prep' || p.status === 'unprepared') p.status = 'anesthesia'; });
      closeModal();
      checkAnesthesiaExpirations();
      render();
      break;
    }

    // 현재 위치 단일화 모달
    case 'open-room-modal': {
      if (!card) break;
      const curLoc = getCardLocation(card);
      openModal(`
        <div class="modal-head">
          <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} — 현재 위치 배정</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div>
          <div class="field-label"><span>현재 위치 (아래 룸 칩 클릭 시 즉시 반영 · 콜 필수)</span></div>
          <input id="modal-location" class="input" placeholder="예: 레1, 시1, 관3" value="${esc(curLoc)}" />
        </div>
        ${ZONES.map(
          (z) => `
          <div style="margin-top:9px;">
            <div style="font-size:11px;font-weight:700;color:var(--ink-muted);margin-bottom:4px;">${esc(z)}</div>
            <div class="chip-grid" style="margin-top:0;">
              ${state.rooms
                .filter((r) => r.zone === z)
                .map((r) => `<button type="button" class="chip ${curLoc === r.id ? 'active' : ''}" data-action="quick-pick-location" data-room="${esc(r.id)}">${esc(r.id)}</button>`)
                .join('')}
            </div>
          </div>
        `
        ).join('')}
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="save-room-modal" data-card-id="${esc(card.id)}">저장</button>
        </div>
      `);
      break;
    }
    case 'quick-pick-location': {
      const inp = document.getElementById('modal-location');
      if (inp) inp.value = el.dataset.room;
      document.querySelectorAll('[data-action="quick-pick-location"]').forEach((b) => b.classList.toggle('active', b.dataset.room === el.dataset.room));
      break;
    }
    case 'save-room-modal':
      if (!card) break;
      card.location = (document.getElementById('modal-location')?.value || '').trim();
      updatePrepReadyTimestamp(card);
      closeModal();
      render();
      break;

    case 'open-outtime-modal': {
      if (!card) break;
      const presets = getQuickOuttimePresets(state.simMinutes);
      const curParsed = parseSmartTimeInput(card.outTime, state.simMinutes);
      openModal(`
        <div class="modal-head">
          <div class="modal-title">아웃타임 (희망 퇴실 시간) — #${esc(card.chartNo)} ${esc(card.name)}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-muted);margin-bottom:6px;">
          숫자·한글·상대시간 모두 자유롭게 입력 가능합니다 (예: <code>1630</code>, <code>4시반</code>, <code>오후 2시 30분</code>, <code>+1시간</code>)
        </div>
        <input id="modal-outtime" type="text" class="input num" placeholder="예: 1630, 4시반, 오후 2시 30분, +1시간" value="${esc(card.outTime)}" data-card-id="${esc(card.id)}" autocomplete="off" />
        <div id="modal-outtime-preview" class="smart-time-preview ${curParsed ? 'ok' : ''}" style="margin-top:5px;">
          ${curParsed ? `→ <strong>${esc(curParsed.hhmm)}</strong> (${esc(curParsed.note)})` : '입력하면 자동으로 24시간 형식(HH:MM)으로 변환됩니다.'}
        </div>
        <div style="margin-top:10px;">
          <div style="font-size:11px;font-weight:700;color:var(--ink-muted);margin-bottom:4px;">빠른 선택 (상대 시간)</div>
          <div class="smart-time-chips">
            ${presets.relative.map((pr) => `<button type="button" class="smart-time-chip" data-action="pick-modal-outtime" data-card-id="${esc(card.id)}" data-hhmm="${esc(pr.hhmm)}">${esc(pr.label)} <span class="num">(${esc(pr.hhmm)})</span></button>`).join('')}
          </div>
          ${
            presets.slots.length > 0
              ? `<div style="font-size:11px;font-weight:700;color:var(--ink-muted);margin:8px 0 4px;">가까운 30분 단위</div>
                 <div class="smart-time-chips">
                   ${presets.slots.map((sl) => `<button type="button" class="smart-time-chip num" data-action="pick-modal-outtime" data-card-id="${esc(card.id)}" data-hhmm="${esc(sl.hhmm)}">${esc(sl.label)}</button>`).join('')}
                 </div>`
              : ''
          }
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
          <button class="btn" data-action="clear-outtime" data-card-id="${esc(card.id)}">삭제</button>
          <button class="btn btn-primary" data-action="save-outtime" data-card-id="${esc(card.id)}">저장</button>
        </div>
      `);
      setTimeout(() => {
        const inp = document.getElementById('modal-outtime');
        if (inp) { inp.focus(); inp.select(); }
      }, 20);
      break;
    }
    case 'pick-modal-outtime':
      if (!card) break;
      card.outTime = el.dataset.hhmm || '';
      closeModal();
      render();
      break;
    case 'clear-outtime':
      if (!card) break;
      card.outTime = '';
      closeModal();
      render();
      break;
    case 'save-outtime': {
      if (!card) break;
      const raw = (document.getElementById('modal-outtime')?.value || '').trim();
      if (!raw) {
        card.outTime = '';
        closeModal();
        render();
        break;
      }
      const parsed = parseSmartTimeInput(raw, state.simMinutes);
      if (!parsed) {
        pushToast({ title: '시간 형식 확인', body: '예: 1630, 4시반, 오후 2시 30분, +1시간 형태로 입력해 주세요.', kind: 'warn' });
        break;
      }
      card.outTime = parsed.hhmm;
      closeModal();
      render();
      break;
    }
    case 'open-assign-doc-modal':
      if (!card) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">지정 원장 선택</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button class="btn ${!card.designatedDoctorId ? 'btn-primary' : ''}" data-action="apply-doc-assign" data-card-id="${esc(card.id)}" data-doc-id="">미지정 (공용)</button>
          ${state.doctors
            .map(
              (d) => `<button class="btn ${card.designatedDoctorId === d.id ? 'btn-primary' : ''}" data-action="apply-doc-assign" data-card-id="${esc(card.id)}" data-doc-id="${esc(d.id)}">
                ${esc(d.name)} ${d.onActualLunch ? '(실제 점심중 · 콜 차단)' : `(예정 ${d.lunchPlanStart}~${d.lunchPlanEnd})`}
              </button>`
            )
            .join('')}
        </div>
      `);
      break;
    case 'apply-doc-assign':
      if (!card) break;
      card.designatedDoctorId = el.dataset.docId;
      closeModal();
      render();
      break;
    case 'open-lunch-modal': {
      const doc = getDoctorById(state.doctors, el.dataset.docId);
      if (!doc) break;
      const dur = state.settings.isHolidayToday ? state.settings.lunchHolidayMin : state.settings.lunchWeekdayMin;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(doc.name)} 점심시간 (예정 자동계산 · 실제 사후 보정)</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:10px;">
          시작 시각을 바꾸면 오늘 기준(<strong>${state.settings.isHolidayToday ? '토·공휴일' : '평일'} +${dur}분</strong>)으로 예정 종료가 자동 계산됩니다. 실제 콜 차단은 <strong>실제 점심중 체크</strong> 기준입니다.
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
          <div><div class="field-label"><span>예정 시작</span></div><input id="modal-lunch-start" type="time" class="input num" value="${esc(doc.lunchPlanStart)}" data-action="auto-calc-lunch-end" /></div>
          <div><div class="field-label"><span>예정 종료 (자동)</span></div><input id="modal-lunch-end" type="time" class="input num" value="${esc(doc.lunchPlanEnd)}" /></div>
        </div>
        <div style="padding:10px;background:var(--bg-subtle);border-radius:8px;margin-bottom:12px;">
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;margin-bottom:8px;cursor:pointer;">
            <input id="modal-lunch-actual-on" type="checkbox" ${doc.onActualLunch ? 'checked' : ''} /> 현재 실제 점심중 (콜 차단 발동)
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div><div class="field-label"><span>실제 시작 (사후 보정)</span></div><input id="modal-lunch-act-start" type="time" class="input num" value="${esc(doc.lunchActualStart)}" /></div>
            <div><div class="field-label"><span>실제 종료 (사후 보정)</span></div><input id="modal-lunch-act-end" type="time" class="input num" value="${esc(doc.lunchActualEnd)}" /></div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="save-lunch-modal" data-doc-id="${esc(doc.id)}">저장</button>
        </div>
      `);
      break;
    }
    case 'save-lunch-modal': {
      const doc = getDoctorById(state.doctors, el.dataset.docId);
      if (doc) {
        doc.lunchPlanStart = document.getElementById('modal-lunch-start')?.value || '';
        doc.lunchPlanEnd = document.getElementById('modal-lunch-end')?.value || '';
        doc.onActualLunch = Boolean(document.getElementById('modal-lunch-actual-on')?.checked);
        doc.lunchActualStart = document.getElementById('modal-lunch-act-start')?.value || '';
        doc.lunchActualEnd = document.getElementById('modal-lunch-act-end')?.value || '';
      }
      closeModal();
      render();
      break;
    }
    case 'toggle-my-lunch': {
      const doc = getDoctorById(state.doctors, state.currentDoctorId);
      if (!doc) break;
      if (doc.onActualLunch) {
        doc.onActualLunch = false;
        doc.lunchActualEnd = fmtMin(state.simMinutes);
        pushToast({ title: `${doc.name} 점심 종료`, body: `${doc.lunchActualEnd} 복귀 처리됨 — 시술 콜 수신이 재개됩니다.`, kind: 'info' });
      } else {
        doc.onActualLunch = true;
        doc.lunchActualStart = fmtMin(state.simMinutes);
        doc.lunchActualEnd = '';
        pushToast({ title: `${doc.name} 실제 점심 시작`, body: `${doc.lunchActualStart}부터 점심중으로 전환되어 콜이 차단됩니다.`, kind: 'info' });
      }
      render();
      break;
    }
    case 'call-proc': {
      const loc = getCardLocation(card);
      if (!card || !loc) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc) break;
      if (card.anesthesia.active && card.anesthesia.endPointMin == null) {
        card.anesthesia.active = false;
        card.anesthesia.endPointMin = state.simMinutes;
      }
      if (!card.designatedDoctorId && card.lastDoctorId) {
        card.designatedDoctorId = card.lastDoctorId;
      }
      proc.status = 'waiting';
      proc.calledMin = state.simMinutes;
      proc.holdUrgent = false;
      proc.returnedFromWaiting = false;
      syncMobileDeviceRoom(proc.catalogId, loc);
      card.timestamps.calledMin = state.simMinutes;
      const desigDoc = getDoctorById(state.doctors, card.designatedDoctorId);
      const notifyMe = !state.currentDoctorId || !desigDoc || desigDoc.id === state.currentDoctorId;
      if (notifyMe) {
        pushToast({
          title: `원장님 콜 · ${loc}${desigDoc ? ` (${desigDoc.name} 지정)` : ''}`,
          body: `#${card.chartNo} ${card.name} — ${proc.name} (${proc.optionLabel})`,
          kind: 'call',
          cardId: card.id,
          soundChannel: 'waiting',
        });
      }
      render();
      break;
    }
    case 'call-proc-bundle': {
      const loc = getCardLocation(card);
      if (!card || !loc) break;
      const checkedUids = [...document.querySelectorAll(`.prep-call-chk[data-card-id="${card.id}"]:checked`)].map((i) => i.value);
      const targets = activeProcs(card).filter(
        (p) => ['unprepared', 'prep', 'anesthesia'].includes(p.status) && p.needsDoctor && (checkedUids.length ? checkedUids.includes(p.uid) : true)
      );
      if (checkedUids.length === 0) {
        pushToast({ title: '시술 선택 필요', body: '묶음 콜할 시술을 1개 이상 체크해 주세요.', kind: 'info' });
        break;
      }
      if (targets.length === 0) break;
      if (card.anesthesia.active && card.anesthesia.endPointMin == null) {
        card.anesthesia.active = false;
        card.anesthesia.endPointMin = state.simMinutes;
      }
      if (!card.designatedDoctorId && card.lastDoctorId) {
        card.designatedDoctorId = card.lastDoctorId;
      }
      const bundleCallId = targets.length > 1 ? `bc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` : '';
      for (const p of targets) {
        p.status = 'waiting';
        p.calledMin = state.simMinutes;
        p.bundleCallId = bundleCallId;
        p.holdUrgent = false;
        p.returnedFromWaiting = false;
        syncMobileDeviceRoom(p.catalogId, loc);
      }
      card.timestamps.calledMin = state.simMinutes;
      const desigDoc = getDoctorById(state.doctors, card.designatedDoctorId);
      const notifyMe = !state.currentDoctorId || !desigDoc || desigDoc.id === state.currentDoctorId;
      if (notifyMe) {
        pushToast({
          title: `원장님 묶음 콜 (${targets.length}건) · ${loc}${desigDoc ? ` (${desigDoc.name} 지정)` : ''}`,
          body: `#${card.chartNo} ${card.name} — ${targets.map((p) => p.name).join(' + ')}`,
          kind: 'call',
          cardId: card.id,
          soundChannel: 'waiting',
        });
      }
      render();
      break;
    }
    case 'complete-solo-proc': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || proc.needsDoctor) break;
      if (card.anesthesia.active && card.anesthesia.endPointMin == null) {
        card.anesthesia.active = false;
        card.anesthesia.endPointMin = state.simMinutes;
      }
      proc.status = 'completed';
      proc.startMin = proc.startMin ?? state.simMinutes;
      proc.endMin = state.simMinutes;
      proc.holdReason = '';
      proc.holdUrgent = false;
      syncCardStageAfterProcChange(card, state.simMinutes);
      pushToast({
        title: '관리 단독 시술 완료',
        body: `#${card.chartNo} ${proc.name} 완료 (${hasUnfinishedProcs(card) ? '남은 시술 유지' : '후관리로 이동'})`,
        kind: 'info',
        soundChannel: card.stage === 'aftercare' ? 'aftercare' : null,
      });
      render();
      break;
    }
    case 'revert-completed-proc': {
      const caps = getRoleCaps(state);
      if (!card || (!caps.canRevertCompletedProc && !caps.isDoctor && !caps.isAdmin)) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || !proc.needsDoctor || proc.status !== 'completed') break;
      proc.status = 'in_progress';
      proc.endMin = null;
      if (proc.startMin == null) proc.startMin = state.simMinutes;
      if (card.timestamps) {
        card.timestamps.allProcEndMin = null;
        card.timestamps.procEndMin = null;
      }
      syncCardStageAfterProcChange(card, state.simMinutes);
      state.ui.activeStage = 'in_progress';
      appendAuditLog(state, '시술 완료 취소', `#${card.chartNo} ${card.name} · ${proc.name} → 진행중`);
      pushToast({ title: '시술 완료 취소됨', body: `#${card.chartNo} ${proc.name} 시술이 진행중으로 복구되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'revert-solo-proc': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc || proc.needsDoctor || proc.status !== 'completed') break;
      proc.status = 'prep';
      proc.startMin = null;
      proc.endMin = null;
      syncCardStageAfterProcChange(card, state.simMinutes);
      state.ui.activeStage = 'prep';
      appendAuditLog(state, '관리 단독 완료 취소', `#${card.chartNo} ${card.name} · ${proc.name} → 준비중`);
      pushToast({ title: '관리 단독 완료 취소됨', body: `#${card.chartNo} ${proc.name} 시술이 준비중으로 복구되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'pick-card-waiting-doc': {
      if (!card) break;
      const docId = el.dataset.docId;
      for (const p of card.procedures) {
        if (p.status === 'waiting') p.doctorId = docId;
      }
      render();
      break;
    }
    case 'pick-proc-doc': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (proc) { proc.doctorId = el.dataset.docId; render(); }
      break;
    }
    case 'start-proc-bundle': {
      if (!card) break;
      const waitingProcs = activeProcs(card).filter((p) => p.status === 'waiting');
      if (!waitingProcs.length) break;
      const chkEls = [...document.querySelectorAll(`.wait-start-chk[data-card-id="${card.id}"]`)];
      const uids = chkEls.length
        ? chkEls.filter((i) => i.checked).map((i) => i.value)
        : waitingProcs.map((p) => p.uid);
      if (uids.length === 0) {
        pushToast({ title: '시술 선택 필요', body: '시작할 시술을 1개 이상 체크해 주세요.', kind: 'info' });
        break;
      }
      const btnDocId = el.dataset.docId || '';
      const docId = btnDocId || waitingProcs.find((p) => p.doctorId)?.doctorId || (getRoleCaps(state).isDoctor ? state.currentDoctorId : '') || '';
      if (!docId) break;
      attemptStartBundle(card, uids, docId);
      break;
    }
    case 'undo-start-bundle': {
      const toastObj = state.alerts.find((a) => a.id === el.dataset.toastId);
      const payload = toastObj?.undoPayload;
      if (payload) {
        const c = state.cards.find((x) => x.id === payload.cardId);
        if (c) {
          for (const uid of payload.uids || []) {
            const p = c.procedures.find((x) => x.uid === uid);
            if (p && p.status === 'in_progress') {
              p.status = 'waiting';
              p.startMin = null;
              p.bundleStartId = '';
              p.doctorId = '';
            }
          }
          if (state.briefing?.cardId === c.id) state.briefing.dismissed = true;
          state.ui.activeStage = 'waiting';
          appendAuditLog(state, '시술 시작 취소', `#${c.chartNo} ${c.name} → 시술대기 복귀`);
        }
      }
      state.alerts = state.alerts.filter((a) => a.id !== el.dataset.toastId);
      render();
      break;
    }
    case 'start-proc': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc) break;
      const docId = proc.doctorId || card.designatedDoctorId;
      attemptStartBundle(card, [proc.uid], docId);
      break;
    }
    case 'confirm-subset-start': {
      if (!card) break;
      const uids = (el.dataset.uids || '').split(',').filter(Boolean);
      closeModal();
      attemptStartBundle(card, uids, el.dataset.docId, { skipSubsetConfirm: true });
      break;
    }
    case 'confirm-lunch-end-start': {
      if (!card) break;
      const uids = (el.dataset.uids || '').split(',').filter(Boolean);
      closeModal();
      attemptStartBundle(card, uids, el.dataset.docId, { skipSubsetConfirm: true, skipLunchConfirm: true, endLunchIfBlocked: true });
      break;
    }
    case 'confirm-proxy-start': {
      if (!card) break;
      const uids = (el.dataset.uids || el.dataset.uid || '').split(',').filter(Boolean);
      const endLunchIfBlocked = el.dataset.endLunch === '1';
      closeModal();
      attemptStartBundle(card, uids, el.dataset.docId, { skipSubsetConfirm: true, skipLunchConfirm: true, skipRoleConfirm: true, endLunchIfBlocked });
      break;
    }
    case 'confirm-other-doc-start': {
      if (!card) break;
      const uids = (el.dataset.uids || el.dataset.uid || '').split(',').filter(Boolean);
      const endLunchIfBlocked = el.dataset.endLunch === '1';
      closeModal();
      attemptStartBundle(card, uids, el.dataset.docId, { skipSubsetConfirm: true, skipLunchConfirm: true, skipRoleConfirm: true, skipOtherDocConfirm: true, endLunchIfBlocked });
      break;
    }
    case 'confirm-start-proc': {
      if (!card) break;
      const uids = (el.dataset.uids || el.dataset.uid || '').split(',').filter(Boolean);
      const endLunchIfBlocked = el.dataset.endLunch === '1';
      closeModal();
      executeStartBundle(card, uids, el.dataset.docId, el.dataset.prev, { endLunchIfBlocked });
      break;
    }
    case 'return-proc-prep': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (proc) {
        const prevCalled = proc.calledMin;
        proc.status = 'prep';
        proc.calledMin = null;
        proc.returnedFromWaiting = true;
        pushToast({
          title: '준비중으로 되돌림',
          body: `#${card.chartNo} ${proc.name} — 실수였다면 바로 취소할 수 있습니다.`,
          kind: 'info',
          undoAction: 'undo-return-prep',
          undoPayload: { cardId: card.id, items: [{ uid: proc.uid, prevCalledMin: prevCalled }] },
        });
        render();
      }
      break;
    }
    case 'return-card-waiting-prep': {
      if (!card) break;
      const waitingProcs = activeProcs(card).filter((p) => p.status === 'waiting');
      if (!waitingProcs.length) break;
      const items = waitingProcs.map((p) => ({ uid: p.uid, prevCalledMin: p.calledMin }));
      for (const p of waitingProcs) {
        p.status = 'prep';
        p.calledMin = null;
        p.returnedFromWaiting = true;
      }
      pushToast({
        title: `준비중으로 되돌림 (${items.length}건)`,
        body: `#${card.chartNo} ${card.name} — 실수였다면 바로 취소할 수 있습니다.`,
        kind: 'info',
        undoAction: 'undo-return-prep',
        undoPayload: { cardId: card.id, items },
      });
      render();
      break;
    }
    case 'undo-return-prep': {
      const toastObj = state.alerts.find((a) => a.id === el.dataset.toastId);
      const payload = toastObj?.undoPayload;
      if (payload) {
        const c = state.cards.find((x) => x.id === payload.cardId);
        if (c) {
          for (const item of payload.items || []) {
            const p = c.procedures.find((x) => x.uid === item.uid);
            if (p && p.status === 'prep') {
              p.status = 'waiting';
              p.calledMin = item.prevCalledMin ?? state.simMinutes;
              p.returnedFromWaiting = false;
            }
          }
          state.ui.activeStage = 'waiting';
        }
      }
      state.alerts = state.alerts.filter((a) => a.id !== el.dataset.toastId);
      render();
      break;
    }
    case 'restore-proc-waiting': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (proc && proc.status === 'prep') {
        proc.status = 'waiting';
        proc.calledMin = state.simMinutes;
        proc.returnedFromWaiting = false;
        state.ui.activeStage = 'waiting';
        pushToast({ title: '시술대기로 복구 완료', body: `#${card.chartNo} ${proc.name} 시술이 시술대기로 돌아왔습니다.`, kind: 'info' });
        render();
      }
      break;
    }
    case 'revert-proc-to-waiting': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (proc && proc.status === 'in_progress') {
        proc.status = 'waiting';
        proc.startMin = null;
        proc.calledMin = proc.calledMin ?? state.simMinutes;
        if (!card.procedures.some((p) => p.status === 'in_progress') && state.briefing?.cardId === card.id) {
          state.briefing.dismissed = true;
        }
        appendAuditLog(state, '진행중 되돌리기', `#${card.chartNo} ${card.name} · ${proc.name} → 시술대기`);
        pushToast({ title: '시술대기로 되돌림', body: `#${card.chartNo} ${proc.name} 시술이 시술대기로 복구되었습니다.`, kind: 'info' });
        render();
      }
      break;
    }
    case 'open-revert-completed-modal': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canRevertCompletedProc) break;
      const doneProcs = activeProcs(card).filter((p) => p.status === 'completed');
      openModal(`
        <div class="modal-head">
          <div class="modal-title">↩ 시술 완료 취소 · 복구 — #${esc(card.chartNo)} ${esc(card.name)}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="font-size:12.5px;color:var(--ink-secondary);margin:0 0 10px;">
          잘못 완료 처리된 시술을 선택하면 이전 단계로 즉시 되돌립니다.
        </p>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${doneProcs
            .map(
              (p) => `
            <div style="border:1px solid var(--border-light);border-radius:8px;padding:8px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <strong>${esc(p.name)}</strong> (${esc(p.optionLabel)})
                <span style="font-size:11px;color:var(--ink-muted);">· ${p.needsDoctor ? esc(getDoctorById(state.doctors, p.doctorId)?.name || '담당 미정') : '관리 단독'}</span>
              </div>
              <div style="display:flex;gap:5px;">
                ${
                  p.needsDoctor
                    ? `<button class="btn btn-xs btn-blue" data-action="confirm-revert-completed" data-card-id="${esc(card.id)}" data-uid="${esc(p.uid)}" data-target="in_progress">진행중으로 복구</button>
                       <button class="btn btn-xs" data-action="confirm-revert-completed" data-card-id="${esc(card.id)}" data-uid="${esc(p.uid)}" data-target="waiting">시술대기로 복구</button>`
                    : `<button class="btn btn-xs btn-primary" data-action="confirm-revert-completed" data-card-id="${esc(card.id)}" data-uid="${esc(p.uid)}" data-target="prep">준비중으로 복구</button>`
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `);
      break;
    }
    case 'confirm-revert-completed': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canRevertCompletedProc) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      const tgt = el.dataset.target === 'prep' ? 'prep' : el.dataset.target === 'waiting' ? 'waiting' : 'in_progress';
      if (!proc) break;
      proc.status = tgt;
      proc.endMin = null;
      if (tgt === 'prep') {
        proc.startMin = null;
        proc.calledMin = null;
      } else if (tgt === 'waiting') {
        proc.startMin = null;
        proc.calledMin = proc.calledMin ?? state.simMinutes;
      } else {
        proc.startMin = proc.startMin ?? state.simMinutes;
        if (!proc.doctorId) proc.doctorId = state.currentDoctorId || card.lastDoctorId || card.designatedDoctorId || '';
      }
      card.stage = 'active';
      card.timestamps.allProcEndMin = null;
      card.timestamps.procEndMin = null;
      card.timestamps.aftercareStartMin = null;
      card.timestamps.aftercareAutoStarted = false;
      card.aftercareChecks = { soothing: false, prescription: false, payment: false, smsSent: false };
      if (card.sedation?.dischargeApprovedBy) {
        card.sedation.dischargeApprovedBy = '';
        card.sedation.dischargeApprovedAt = '';
      }
      state.ui.activeStage = tgt;
      const tgtLabel = tgt === 'prep' ? '준비중' : tgt === 'waiting' ? '시술대기' : '진행중';
      appendAuditLog(state, '시술 완료 취소', `#${card.chartNo} ${card.name} · ${proc.name} → ${tgtLabel}`);
      closeModal();
      pushToast({ title: '시술 완료 취소 · 복구됨', body: `#${card.chartNo} ${proc.name} → ${tgtLabel}`, kind: 'info' });
      render();
      break;
    }
    case 'revert-checkout': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canOperateAftercare || card.stage !== 'completed') break;
      card.stage = 'aftercare';
      card.timestamps.completedMin = null;
      state.ui.activeStage = 'aftercare';
      appendAuditLog(state, '귀가 완료 취소', `#${card.chartNo} ${card.name} → 후관리 복구`);
      pushToast({ title: '후관리로 되돌림', body: `#${card.chartNo} ${card.name} 카드가 후관리로 복구되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'finish-single-proc': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      if (!proc) break;
      const caps = getRoleCaps(state);
      if (caps.canStartFinishProcProxy) {
        openModal(`
          <div class="modal-head">
            <div class="modal-title">⚠ 원장 영역 대리 완료 확인</div>
            <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
          </div>
          <p style="font-size:13px;margin:0 0 12px;">
            현재 계정은 <strong>${esc(state.currentUserName)} (${esc(state.currentRole)})</strong>입니다.<br/>
            원장 대신 <strong>#${esc(card.chartNo)} ${esc(card.name)} (${esc(proc.name)})</strong> 시술을 완료 처리할까요?
          </p>
          <div style="display:flex;justify-content:flex-end;gap:6px;">
            <button class="btn" data-action="close-modal">취소</button>
            <button class="btn btn-amber" data-action="confirm-proxy-finish" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}">대리 완료 확인</button>
          </div>
        `);
        break;
      }
      executeFinishSingleProc(card, proc);
      break;
    }
    case 'confirm-proxy-finish': {
      if (!card) break;
      const proc = card.procedures.find((p) => p.uid === el.dataset.uid);
      closeModal();
      if (proc) executeFinishSingleProc(card, proc);
      break;
    }
    case 'complete-workpad-procs': {
      if (!card) break;
      const checkedUids = new Set([...document.querySelectorAll('.workpad-done-chk:checked')].map((i) => i.value));
      if (checkedUids.size === 0) {
        pushToast({ title: '시술 선택', body: '완료할 시술을 1개 이상 체크해 주세요.', kind: 'info' });
        break;
      }
      const beforeStage = card.stage;
      for (const p of card.procedures) {
        if (checkedUids.has(p.uid)) {
          p.status = 'completed';
          p.endMin = state.simMinutes;
          p.deviceState = '';
          returnMobileDeviceIfConfigured(p.catalogId);
          card.lastDoctorId = p.doctorId || state.currentDoctorId || card.lastDoctorId;
        }
      }
      card.chartStatus = 'pending';
      card.chartDoctorId = state.currentDoctorId || card.lastDoctorId || '';
      state.ui.workpadCardId = card.id;
      syncCardStageAfterProcChange(card, state.simMinutes);
      pushToast({
        title: '시술 완료 · 후관리 인계',
        body: `#${card.chartNo} ${card.name} — 직원에 인계되었으며 차팅창은 그대로 유지됩니다.`,
        kind: 'info',
        soundChannel: beforeStage !== 'aftercare' && card.stage === 'aftercare' ? 'aftercare' : null,
      });
      notifyRemainingWaitingProcs(card);
      render();
      break;
    }
    case 'finish-workpad-charting': {
      if (!card) break;
      const hadRx = card.prescriptionStatus === 'needed';
      card.chartStatus = 'done';
      if (hadRx) {
        card.prescriptionStatus = 'entered';
        card.rxOverride = null;
        appendAuditLog(state, '원장 처방·차팅 완료', `#${card.chartNo} ${card.name} 처방 입력 완료`);
        pushToast({
          title: '처방 입력 완료 · 데스크 전달',
          body: `#${card.chartNo} ${card.name} — 데스크에 처방전 전달·수납 확인이 요청되었습니다.`,
          kind: 'info',
          soundChannel: 'aftercare',
        });
      }
      if (state.ui.workpadCardId === card.id) state.ui.workpadCardId = '';
      render();
      break;
    }
    case 'toggle-workpad-card': {
      if (!card) break;
      const docId = state.currentDoctorId;
      const fallbackActive = docId
        ? state.cards.find((c) => c.stage === 'active' && activeProcs(c).some((p) => p.status === 'in_progress' && p.doctorId === docId))
        : null;
      const currentOpen = state.ui.workpadCardId || (fallbackActive ? fallbackActive.id : '');
      state.ui.workpadCardId = currentOpen === card.id ? '__none__' : card.id;
      render();
      break;
    }
    case 'fold-workpad-card':
      state.ui.workpadCardId = '__none__';
      render();
      break;
    case 'open-workpad-card':
      if (!card) break;
      state.ui.workpadCardId = card.id;
      state.ui.centerPanelMode = 'workpad';
      state.ui.regCollapsed = false;
      render();
      break;
    case 'toggle-deferred-queue':
      state.ui.deferredQueueExpanded = !state.ui.deferredQueueExpanded;
      render();
      break;
    case 'toggle-today-done':
      state.ui.todayDoneExpanded = !state.ui.todayDoneExpanded;
      render();
      break;
    case 'mark-chart-done-quick':
      if (!card) break;
      card.chartStatus = 'done';
      render();
      break;
    case 'clear-alert-history':
      state.alertHistory = [];
      state.ui.alertInboxUnread = 0;
      openAlertInboxModal();
      render();
      break;
    case 'inbox-jump-card':
      closeModal();
      if (card) {
        state.page = 'ops';
        state.ui.boardViewMode = 'list';
        state.ui.activeStage = card.stage === 'active' ? (activeProcs(card).some((p) => p.status === 'waiting') ? 'waiting' : 'prep') : card.stage;
      }
      render();
      break;
    case 'dismiss-briefing':
      if (state.briefing) state.briefing.dismissed = true;
      render();
      break;
    case 'reopen-briefing':
      if (card) {
        state.briefing = { cardId: card.id, doctorId: state.currentDoctorId, startSimMin: state.simMinutes, dismissed: false };
        render();
      }
      break;
    case 'copy-chart-memo':
      if (!card) break;
      navigator.clipboard?.writeText(card.chartMemo || '').catch(() => {});
      pushToast({ title: '클립보드 복사 완료', body: `#${card.chartNo} 차팅 메모가 복사되었습니다. VegaS에 붙여넣기 하세요.`, kind: 'info' });
      break;
    case 'open-vegas-placeholder':
      if (!card) break;
      pushToast({
        title: `VegaS 환자 창 연동 (예정) · #${card.chartNo}`,
        body: '추후 VegaS 연동 방식 확정 시 이 버튼으로 해당 환자 차트를 바로 엽니다.',
        kind: 'info',
      });
      break;
    case 'mark-rx-entered':
      if (!card) break;
      card.prescriptionStatus = 'entered';
      card.chartStatus = 'done';
      card.rxOverride = null;
      if (state.ui.workpadCardId === card.id) state.ui.workpadCardId = '';
      appendAuditLog(state, '원장 처방 입력', `#${card.chartNo} ${card.name} 처방 입력 완료`);
      pushToast({ title: '원장 처방 입력 완료', body: `#${card.chartNo} ${card.name} — 데스크에 처방전 전달·수납 알림이 전송되었습니다.`, kind: 'info', soundChannel: 'aftercare' });
      render();
      break;
    case 'mark-rx-dispensed':
      if (!card) break;
      card.prescriptionStatus = 'dispensed';
      card.aftercareChecks.prescription = true;
      appendAuditLog(state, '처방전 전달', `#${card.chartNo} ${card.name} 처방전 전달·수납 완료`);
      pushToast({ title: '처방전 전달·수납 완료', body: `#${card.chartNo} ${card.name} 귀가 보류 잠금이 해제되었습니다.`, kind: 'info' });
      render();
      break;
    case 'open-rx-override-modal': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canOverrideRxLock) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">VegaS 처방 확인 · 귀가 보류 예외 해제</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="font-size:12.5px;color:var(--ink-secondary);margin:0 0 10px;">
          원장이 VegaS에서 직접 처방전을 발급·전달했으나 클리닉 플로우 버튼을 누르지 못한 경우에만 예외 해제합니다.<br/>
          해제 기록은 <strong>관리자 감사 로그</strong>에 남으며, 원장이 추후 처방을 다시 체크하면 예외 해제는 자동 무효화됩니다.
        </p>
        <div class="chip-grid" style="margin-bottom:8px;">
          <button type="button" class="chip" data-action="fill-rx-override-reason" data-text="VegaS 처방 입력 및 원장 구두 확인 완료">VegaS 입력 · 원장 구두 확인</button>
          <button type="button" class="chip" data-action="fill-rx-override-reason" data-text="VegaS 확인 결과 약 처방 불필요(취소) 확인">약 처방 불필요 확인</button>
          <button type="button" class="chip" data-action="fill-rx-override-reason" data-text="처방전 출력·전달 완료(원장 버튼 미누름)">처방전 이미 전달 완료</button>
        </div>
        <input id="rx-override-reason" class="input" placeholder="예외 해제 사유를 반드시 입력하세요" />
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-amber" data-action="confirm-rx-override" data-card-id="${esc(card.id)}">예외 해제 적용</button>
        </div>
      `);
      break;
    }
    case 'fill-rx-override-reason': {
      const inp = document.getElementById('rx-override-reason');
      if (inp) inp.value = el.dataset.text || '';
      break;
    }
    case 'confirm-rx-override': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canOverrideRxLock) break;
      const reasonText = (document.getElementById('rx-override-reason')?.value || '').trim();
      if (!reasonText) {
        pushToast({ title: '사유 필수', body: '예외 해제 사유를 입력해 주세요.', kind: 'danger' });
        break;
      }
      const actor = `${state.currentUserName} (${state.isAdmin ? '대표원장' : state.currentRole})`;
      card.prescriptionStatus = 'dispensed';
      card.rxOverride = {
        rxVersion: card.rxVersion || 1,
        reasonText,
        by: actor,
        at: fmtMin(state.simMinutes),
      };
      appendAuditLog(state, '처방 예외 해제', `#${card.chartNo} ${card.name} (v${card.rxOverride.rxVersion})`, reasonText);
      closeModal();
      pushToast({ title: '처방 예외 해제 완료', body: `#${card.chartNo} ${card.name} — 수납 여부는 별도 확인해 주세요. (감사 로그 기록됨)`, kind: 'info' });
      render();
      break;
    }
    case 'open-card-cosmetic-modal': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canRecordHomecare) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">🧴 홈케어 제품 판매 등록 — #${esc(card.chartNo)} ${esc(card.name)}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:10px;">
          원내 제품 마스터에서 선택해 등록하면 <strong>카드·데스크 수납 금액에 즉시 표시</strong>되며 <strong>${esc(state.currentUserName)}</strong> 판매 실적으로 기록됩니다.
        </div>
        <div style="display:grid;grid-template-columns:1.8fr 0.6fr;gap:8px;margin-bottom:8px;">
          <div>
            <div class="field-label"><span>홈케어 제품 (마스터 선택)</span></div>
            <select id="card-cos-prod" class="select">
              ${state.cosmetics.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${fmtPrice(c.price)})</option>`).join('')}
            </select>
          </div>
          <div>
            <div class="field-label"><span>수량</span></div>
            <input id="card-cos-qty" type="number" min="1" max="20" class="input num" value="1" />
          </div>
        </div>
        <div>
          <div class="field-label"><span>비고 (선택)</span></div>
          <input id="card-cos-memo" class="input" placeholder="예: 레이저 후 재생크림 판매" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-card-cosmetic-sale" data-card-id="${esc(card.id)}">판매 등록</button>
        </div>
      `);
      break;
    }
    case 'submit-card-cosmetic-sale': {
      const caps = getRoleCaps(state);
      if (!card || !caps.canRecordHomecare) break;
      const prodId = document.getElementById('card-cos-prod')?.value;
      const prod = state.cosmetics.find((c) => c.id === prodId);
      const qty = Math.max(1, Math.min(20, Number(document.getElementById('card-cos-qty')?.value) || 1));
      const memo = (document.getElementById('card-cos-memo')?.value || '').trim();
      if (!prod) break;
      if (!Array.isArray(state.cosmeticSales)) state.cosmeticSales = [];
      state.cosmeticSales.unshift({
        id: `cs-${Date.now()}`,
        date: state.ui.recordDate || '2026-12-29',
        staffName: state.currentUserName,
        staffRole: state.currentRole,
        productId: prod.id,
        nameSnapshot: prod.name,
        price: prod.price,
        qty,
        chartNo: card.chartNo,
        memo,
        canceledAt: null,
        editedBy: '',
      });
      appendAuditLog(state, '화장품 판매', `${state.currentUserName} · ${prod.name} ×${qty} (#${card.chartNo})`);
      closeModal();
      pushToast({ title: '화장품 판매 등록 완료', body: `${prod.name} ×${qty} (${state.currentUserName} 실적 반영)`, kind: 'info' });
      render();
      break;
    }
    case 'submit-cosmetic-sale': {
      const caps = getRoleCaps(state);
      if (!caps.canRecordHomecare) break;
      const prodId = document.getElementById('my-cos-prod')?.value;
      const prod = state.cosmetics.find((c) => c.id === prodId);
      const qty = Math.max(1, Math.min(20, Number(document.getElementById('my-cos-qty')?.value) || 1));
      const chartNo = (document.getElementById('my-cos-chart')?.value || '').trim();
      if (!prod) break;
      if (!Array.isArray(state.cosmeticSales)) state.cosmeticSales = [];
      state.cosmeticSales.unshift({
        id: `cs-${Date.now()}`,
        date: state.ui.recordDate || '2026-12-29',
        staffName: state.currentUserName,
        staffRole: state.currentRole,
        productId: prod.id,
        nameSnapshot: prod.name,
        price: prod.price,
        qty,
        chartNo,
        memo: '',
        canceledAt: null,
        editedBy: '',
      });
      appendAuditLog(state, '화장품 판매', `${state.currentUserName} · ${prod.name} ×${qty}${chartNo ? ` (#${chartNo})` : ''}`);
      pushToast({ title: '화장품 판매 등록 완료', body: `${prod.name} ×${qty} (${fmtPrice(prod.price * qty)})`, kind: 'info' });
      render();
      break;
    }
    case 'cancel-cosmetic-sale': {
      const sale = (state.cosmeticSales || []).find((s) => s.id === el.dataset.saleId);
      if (!sale || sale.canceledAt || sale.staffName !== state.currentUserName) break;
      sale.canceledAt = fmtMin(state.simMinutes);
      sale.editedBy = state.currentUserName;
      appendAuditLog(state, '화장품 판매 취소', `${state.currentUserName} 본인 취소 · ${sale.nameSnapshot} ×${sale.qty}`);
      pushToast({ title: '판매 취소 완료', body: `${sale.nameSnapshot} ×${sale.qty} 내역이 취소되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'admin-cancel-cosmetic-sale': {
      const caps = getRoleCaps(state);
      const sale = (state.cosmeticSales || []).find((s) => s.id === el.dataset.saleId);
      if (!caps.canEditOthersPersonal || !sale || sale.canceledAt) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">관리자 화장품 판매 취소 (감사 로그 기록)</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="font-size:12.5px;margin:0 0 10px;">
          대상: <strong>${esc(sale.staffName)}</strong> · ${esc(sale.nameSnapshot)} ×${sale.qty} (${fmtPrice(sale.price * sale.qty)})
        </p>
        <input id="admin-cancel-cos-reason" class="input" placeholder="취소 사유를 입력하세요 (필수)" />
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">닫기</button>
          <button class="btn btn-amber" data-action="confirm-admin-cancel-cosmetic" data-sale-id="${esc(sale.id)}">관리자 취소 확정</button>
        </div>
      `);
      break;
    }
    case 'confirm-admin-cancel-cosmetic': {
      const caps = getRoleCaps(state);
      const sale = (state.cosmeticSales || []).find((s) => s.id === el.dataset.saleId);
      const reason = (document.getElementById('admin-cancel-cos-reason')?.value || '').trim();
      if (!caps.canEditOthersPersonal || !sale || sale.canceledAt) break;
      if (!reason) {
        pushToast({ title: '사유 필수', body: '관리자 취소 사유를 입력해 주세요.', kind: 'danger' });
        break;
      }
      sale.canceledAt = fmtMin(state.simMinutes);
      sale.editedBy = `${state.currentUserName} (${state.isAdmin ? '대표원장' : state.currentRole})`;
      appendAuditLog(state, '화장품 관리자 취소', `${sale.staffName} · ${sale.nameSnapshot} ×${sale.qty}`, reason);
      closeModal();
      pushToast({ title: '관리자 취소 완료', body: '감사 로그에 취소 사유가 기록되었습니다.', kind: 'info' });
      render();
      break;
    }
    case 'submit-ot-record': {
      const date = document.getElementById('my-ot-date')?.value || state.ui.recordDate || '2026-12-29';
      const startTime = document.getElementById('my-ot-start')?.value || '';
      const endTime = document.getElementById('my-ot-end')?.value || '';
      const reason = (document.getElementById('my-ot-reason')?.value || '').trim();
      const sMin = parseTimeStr(startTime);
      const eMin = parseTimeStr(endTime);
      if (sMin === null || eMin === null || eMin <= sMin) {
        pushToast({ title: 'OT 시간 확인', body: '종료 시각은 시작 시각보다 늦어야 하며 자정 경계를 넘길 수 없습니다.', kind: 'danger' });
        break;
      }
      if (!reason) {
        pushToast({ title: 'OT 사유 필수', body: '연장근로 사유를 입력해 주세요.', kind: 'info' });
        break;
      }
      if (!Array.isArray(state.otRecords)) state.otRecords = [];
      const minutes = eMin - sMin;
      state.otRecords.unshift({
        id: `ot-${Date.now()}`,
        date,
        staffName: state.currentUserName,
        staffRole: state.currentRole,
        startTime,
        endTime,
        minutes,
        reason,
        status: 'pending',
        approvedBy: '',
        rev: 1,
      });
      appendAuditLog(state, 'OT 기록 등록', `${state.currentUserName} · ${date} ${startTime}~${endTime} (${minutes}m)`, reason);
      pushToast({ title: 'OT 기록 등록 완료', body: `${startTime}~${endTime} (${minutes}분) — 관리자 승인 대기`, kind: 'info' });
      render();
      break;
    }
    case 'approve-ot':
    case 'reject-ot': {
      const caps = getRoleCaps(state);
      const ot = (state.otRecords || []).find((o) => o.id === el.dataset.otId);
      if (!ot || ot.status !== 'pending') break;
      // 대표원장(isAdmin)은 모든 OT 최종 승인 가능; 총괄실장은 본인 제외 비원장 직원 OT 승인 가능
      const allowed = caps.isAdmin || (caps.canApproveOt && ot.staffRole !== '원장' && ot.staffName !== state.currentUserName);
      if (!allowed) {
        pushToast({ title: '승인 권한 확인', body: '해당 OT 건은 대표원장 승인이 필요합니다.', kind: 'danger' });
        break;
      }
      const isApprove = action === 'approve-ot';
      ot.status = isApprove ? 'approved' : 'rejected';
      ot.approvedBy = state.isAdmin ? '대표원장' : `${state.currentUserName} (${state.currentRole})`;
      appendAuditLog(state, isApprove ? 'OT 승인' : 'OT 반려', `${ot.staffName} · ${ot.date} ${ot.startTime}~${ot.endTime} (${ot.minutes}m)`);
      pushToast({ title: isApprove ? 'OT 승인 완료' : 'OT 반려 처리', body: `${ot.staffName} (${ot.minutes}분) 처리됨`, kind: 'info' });
      render();
      break;
    }
    case 'submit-lateness-record': {
      const caps = getRoleCaps(state);
      const date = document.getElementById('late-date')?.value || state.ui.recordDate || '2026-12-29';
      const staffName = caps.canEditOthersPersonal
        ? (document.getElementById('late-staff')?.value || state.currentUserName)
        : state.currentUserName;
      const stObj = state.staffLeave.find((s) => s.name === staffName);
      const schedTime = document.getElementById('late-sched')?.value || '10:00';
      const actualTime = document.getElementById('late-actual')?.value || '';
      const reason = (document.getElementById('late-reason')?.value || '').trim();
      const sMin = parseTimeStr(schedTime);
      const aMin = parseTimeStr(actualTime);
      if (sMin === null || aMin === null || aMin <= sMin) {
        pushToast({ title: '지각 시각 확인', body: '실제 출근 시각은 예정 시각보다 늦어야 합니다.', kind: 'danger' });
        break;
      }
      if (!Array.isArray(state.latenessRecords)) state.latenessRecords = [];
      const minutes = aMin - sMin;
      state.latenessRecords.unshift({
        id: `lt-${Date.now()}`,
        date,
        staffName,
        staffRole: stObj?.role || state.currentRole,
        scheduledTime: schedTime,
        actualTime,
        minutes,
        reason,
        recordedBy: state.currentUserName,
      });
      appendAuditLog(state, '지각 기록', `${staffName} · ${date} ${actualTime} (+${minutes}m)`, reason);
      pushToast({ title: '지각 기록 저장됨', body: `${staffName} ${date.slice(5)} (+${minutes}분)`, kind: 'info' });
      render();
      break;
    }
    case 'delete-lateness-record': {
      if (!state.isAdmin) break;
      const lt = (state.latenessRecords || []).find((x) => x.id === el.dataset.lateId);
      if (lt) {
        state.latenessRecords = state.latenessRecords.filter((x) => x.id !== lt.id);
        appendAuditLog(state, '지각 기록 삭제', `${lt.staffName} · ${lt.date} (+${lt.minutes}m)`);
        render();
      }
      break;
    }
    case 'lock-pin':
      state.ui.pinLocked = true;
      render();
      break;
    case 'unlock-pin-demo': {
      const pin = (document.getElementById('demo-pin-input')?.value || '').trim();
      if (pin === '123456') {
        state.ui.pinLocked = false;
        pushToast({ title: 'PIN 잠금 해제', body: `${state.currentUserName} 내 정보 잠금이 해제되었습니다.`, kind: 'info' });
        render();
      } else {
        pushToast({ title: 'PIN 불일치', body: '데모 테스트 PIN은 123456 입니다.', kind: 'danger' });
      }
      break;
    }

    // 직군별 시술 · 기기 매뉴얼 (평면도 연동 + 전체 요약 + 대표원장 한 페이지 통편집 Diff & 복구)
    case 'toggle-manual-drawer':
      state.ui.manualDrawerOpen = !state.ui.manualDrawerOpen;
      if (!state.ui.manualDrawerOpen) state.ui.manualFocusMode = false;
      render();
      break;
    case 'set-manual-view':
      state.ui.manualViewMode = el.dataset.mode === 'summary' ? 'summary' : 'detail';
      render();
      break;
    case 'select-manual-item':
      state.ui.selectedManualId = el.dataset.manualId || '';
      state.ui.manualFocusMode = true;
      if (state.ui.manualViewMode === 'summary') state.ui.manualViewMode = 'detail';
      render();
      break;
    case 'copy-manual-summary': {
      const role = el.dataset.role || state.currentRole;
      const roleDoc = state.manualsByRole?.[role];
      if (!roleDoc) break;
      const lines = [
        `[${role} 시술·기기 기본 매뉴얼 v${roleDoc.version || 1}]`,
        ...roleDoc.items.map((it) => {
          const loc = it.mobility === 'fixed' ? `고정:${it.roomId}` : it.mobility === 'mobile' ? `이동:${it.moveRange}` : `주사:${it.moveRange || it.roomId}`;
          return `- ${it.name} (${loc}) | ${it.params} | ${it.summary}${it.caution ? ` | 주의:${it.caution}` : ''}`;
        }),
      ];
      navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
      pushToast({ title: '매뉴얼 요약 복사 완료', body: `${role} 매뉴얼 ${roleDoc.items.length}종이 클립보드에 복사되었습니다.`, kind: 'info' });
      break;
    }
    case 'open-manual-bulk-edit': {
      if (!state.isAdmin) break;
      const role = el.dataset.role || state.ui.manualRoleTab || state.currentRole;
      const roleDoc = state.manualsByRole?.[role] || { version: 1, items: [], history: [] };
      const rawText = serializeManualsToText(roleDoc.items);
      manualBulkState = { role, rawText, parsedItems: null, diff: null };
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(role)} 매뉴얼 한 페이지 통편집 (현재 v${roleDoc.version || 1})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px;">
          맨 앞 <code>[고정ID]</code>를 유지한 채 바꿀 줄만 수정하거나 새 줄(<code>[m-new]</code>)을 추가하세요. 파싱 오류가 있으면 게시가 자동 차단되며, 게시 전 변경점(Diff)을 확인할 수 있습니다.
        </div>
        <textarea id="manual-bulk-textarea" class="textarea num" rows="12" style="font-family:Consolas,monospace;font-size:12px;line-height:1.5;">${esc(rawText)}</textarea>
        <div id="manual-bulk-diff-area" style="margin-top:10px;"></div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="preview-manual-bulk-diff">변경점(Diff) 검사</button>
        </div>
      `);
      break;
    }
    case 'preview-manual-bulk-diff': {
      if (!state.isAdmin) break;
      const role = manualBulkState.role;
      const roleDoc = state.manualsByRole?.[role] || { version: 1, items: [], history: [] };
      const rawText = document.getElementById('manual-bulk-textarea')?.value || '';
      const { items, errors } = parseManualsFromText(rawText);
      const area = document.getElementById('manual-bulk-diff-area');
      if (!area) break;
      if (errors.length > 0) {
        manualBulkState.parsedItems = null;
        manualBulkState.diff = null;
        area.innerHTML = `
          <div class="sla-banner danger" style="flex-direction:column;align-items:flex-start;">
            <strong>파싱 오류 ${errors.length}건 — 오류 수정 전까지 게시가 차단됩니다</strong>
            <ul style="margin:4px 0 0;padding-left:18px;font-weight:500;">
              ${errors.map((err) => `<li>${esc(err)}</li>`).join('')}
            </ul>
          </div>
        `;
        break;
      }
      const changes = diffManualItems(roleDoc.items, items);
      manualBulkState.rawText = rawText;
      manualBulkState.parsedItems = items;
      manualBulkState.diff = changes;
      area.innerHTML = `
        <div style="border:1.5px solid var(--accent-teal);background:var(--bg-subtle);border-radius:8px;padding:10px 12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:12.5px;color:var(--accent-teal-dark);">변경점 미리보기 (${changes.length}건) · 게시 시 v${(roleDoc.version || 1) + 1}</strong>
            ${
              changes.length > 0
                ? `<button class="btn btn-xs btn-primary" data-action="publish-manual-bulk">확인 후 게시</button>`
                : `<span class="badge badge-slate">변경된 내용 없음</span>`
            }
          </div>
          ${
            changes.length === 0
              ? `<div style="font-size:12px;color:var(--ink-muted);">기존 매뉴얼과 동일한 내용입니다.</div>`
              : `<div style="display:flex;flex-direction:column;gap:4px;max-height:160px;overflow-y:auto;">
                   ${changes
                     .map(
                       (ch) => `<div class="diff-item ${ch.type}">
                         <span class="badge ${ch.type === 'added' ? 'badge-green' : ch.type === 'removed' ? 'badge-rose' : 'badge-amber'}">${ch.type === 'added' ? '추가' : ch.type === 'removed' ? '삭제' : '수정'}</span>
                         <strong>${esc(ch.name)}</strong> <span style="color:var(--ink-secondary);">${esc(ch.detail)}</span>
                       </div>`
                     )
                     .join('')}
                 </div>`
          }
        </div>
      `;
      break;
    }
    case 'publish-manual-bulk': {
      if (!state.isAdmin || !manualBulkState.parsedItems) break;
      const role = manualBulkState.role;
      const roleDoc = state.manualsByRole?.[role];
      if (!roleDoc) break;
      if (!Array.isArray(roleDoc.history)) roleDoc.history = [];
      roleDoc.history.unshift({
        version: roleDoc.version || 1,
        updatedAt: roleDoc.updatedAt || `${state.ui.recordDate} ${fmtMin(state.simMinutes)}`,
        updatedBy: roleDoc.updatedBy || '이전 게시자',
        items: structuredClone(roleDoc.items),
      });
      if (roleDoc.history.length > 15) roleDoc.history = roleDoc.history.slice(0, 15);
      roleDoc.version = (roleDoc.version || 1) + 1;
      roleDoc.updatedAt = `${state.ui.recordDate} ${fmtMin(state.simMinutes)}`;
      roleDoc.updatedBy = state.currentUserName;
      roleDoc.items = structuredClone(manualBulkState.parsedItems);
      state.ui.selectedManualId = roleDoc.items[0]?.id || '';
      appendAuditLog(state, '매뉴얼 통편집 게시', `${role} 매뉴얼 v${roleDoc.version} (${(manualBulkState.diff || []).length}건 변경)`);
      manualBulkState = { role: '', rawText: '', parsedItems: null, diff: null };
      closeModal();
      pushToast({ title: '매뉴얼 게시 완료', body: `${role} 매뉴얼 v${roleDoc.version}이 반영되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'open-manual-history': {
      if (!state.isAdmin) break;
      const role = el.dataset.role || state.ui.manualRoleTab || state.currentRole;
      const roleDoc = state.manualsByRole?.[role];
      const hist = roleDoc?.history || [];
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(role)} 매뉴얼 이전 버전 복구 (현재 v${roleDoc?.version || 1})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:10px;">
          복구 시 이전 내용을 덮어쓰지 않고 <strong>새 버전(v${(roleDoc?.version || 1) + 1})</strong>으로 등록되어 이력이 보존됩니다.
        </div>
        ${
          hist.length === 0
            ? `<div style="padding:16px;text-align:center;color:var(--ink-muted);font-size:12.5px;">저장된 이전 버전이 없습니다.</div>`
            : `<div style="display:flex;flex-direction:column;gap:8px;">
                ${hist
                  .map(
                    (h, idx) => `
                  <div style="border:1px solid var(--border-light);border-radius:8px;padding:9px 11px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <div>
                      <strong>v${h.version}</strong> <span style="font-size:11.5px;color:var(--ink-muted);">(${h.items.length}종 · ${esc(h.updatedAt)} · ${esc(h.updatedBy)})</span>
                    </div>
                    <button class="btn btn-xs btn-amber" data-action="restore-manual-version" data-role="${esc(role)}" data-hist-idx="${idx}">이 버전으로 복구</button>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
      `);
      break;
    }
    case 'restore-manual-version': {
      if (!state.isAdmin) break;
      const role = el.dataset.role;
      const idx = Number(el.dataset.histIdx);
      const roleDoc = state.manualsByRole?.[role];
      const snap = roleDoc?.history?.[idx];
      if (!roleDoc || !snap) break;
      const restoredItems = structuredClone(snap.items);
      const fromVer = snap.version;
      roleDoc.history.unshift({
        version: roleDoc.version || 1,
        updatedAt: roleDoc.updatedAt || `${state.ui.recordDate} ${fmtMin(state.simMinutes)}`,
        updatedBy: roleDoc.updatedBy || state.currentUserName,
        items: structuredClone(roleDoc.items),
      });
      roleDoc.version = (roleDoc.version || 1) + 1;
      roleDoc.updatedAt = `${state.ui.recordDate} ${fmtMin(state.simMinutes)}`;
      roleDoc.updatedBy = state.currentUserName;
      roleDoc.items = restoredItems;
      state.ui.selectedManualId = roleDoc.items[0]?.id || '';
      appendAuditLog(state, '매뉴얼 버전 복구', `${role} 매뉴얼 v${fromVer} 내용을 v${roleDoc.version}으로 복구`);
      closeModal();
      pushToast({ title: '이전 버전 복구 완료', body: `${role} 매뉴얼 v${fromVer} 내용이 v${roleDoc.version}으로 반영되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'start-aftercare':
      if (!card) break;
      card.timestamps.aftercareStartMin = state.simMinutes;
      card.timestamps.aftercareAutoStarted = false;
      pushToast({ title: '후관리 시작 기록', body: `#${card.chartNo} ${card.name}님 후관리 인계가 시작되었습니다.`, kind: 'info' });
      render();
      break;
    case 'complete-checkout': {
      if (!card) break;
      const ac = card.aftercareChecks || {};
      const unsettledDisps = getCardDispositions(card).filter((p) => !p.deskSettled);
      const sedSafe = getSedationSafetyStatus(card, state.simMinutes);
      const needsSedationSafety = sedSafe.active && !sedSafe.dischargeComplete;
      if (
        hasUnfinishedProcs(card) ||
        card.prescriptionStatus === 'needed' ||
        card.prescriptionStatus === 'entered' ||
        card.postPayPending ||
        !ac.soothing ||
        !ac.payment ||
        !ac.smsSent ||
        unsettledDisps.length > 0 ||
        needsSedationSafety
      ) {
        const extra = [];
        if (unsettledDisps.length > 0) extra.push('이월·환불 데스크 확인');
        if (needsSedationSafety) extra.push(`수면 안전(${sedSafe.missing.join(', ')})`);
        pushToast({
          title: '귀가 체크 미완료',
          body: `진정·마무리, 수납 확인, 주의사항 문자, 처방 잠금${extra.length ? `, ${extra.join(', ')}` : ''}을 모두 완료해 주세요.`,
          kind: 'danger',
        });
        break;
      }
      if (card.timestamps.aftercareStartMin == null) card.timestamps.aftercareStartMin = state.simMinutes;
      card.timestamps.completedMin = state.simMinutes;
      card.stage = 'completed';
      pushToast({ title: '최종 귀가 완료', body: `#${card.chartNo} ${card.name} 고객이 완료 처리되었습니다.`, kind: 'info', soundChannel: 'completed' });
      render();
      break;
    }
    case 'cancel-card':
      if (!card) break;
      card.stage = 'cancelled';
      render();
      break;
    case 'restore-card':
      if (!card) break;
      card.stage = 'desk';
      pushToast({ title: '업무방으로 복구됨', body: `#${card.chartNo} ${card.name} 고객이 업무방으로 복구되었습니다.`, kind: 'info' });
      render();
      break;
    case 'delete-card':
      state.cards = state.cards.filter((c) => c.id !== cardId);
      render();
      break;
    case 'open-waterfall-modal':
      if (!card) break;
      openModal(renderWaterfallModalHtml(state, card));
      break;
    case 'open-precautions-modal': {
      const keys = (el.dataset.keys || '').split(',').filter(Boolean);
      openModal(`
        <div class="modal-head">
          <div class="modal-title">시술 후 주의사항 문자 미리보기</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        ${renderPrecautionsSummary(keys)}
      `);
      break;
    }
    case 'open-memo-modal':
      if (!card) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} 완료 메모</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <textarea id="modal-comp-memo" class="textarea" rows="3">${esc(card.completedMemo)}</textarea>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:10px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="save-comp-memo" data-card-id="${esc(card.id)}">저장</button>
        </div>
      `);
      break;
    case 'save-comp-memo':
      if (!card) break;
      card.completedMemo = (document.getElementById('modal-comp-memo')?.value || '').trim();
      closeModal();
      render();
      break;
    case 'switch-record-tab':
      state.ui.recordTab = el.dataset.tab;
      render();
      break;
    case 'set-record-filter':
      state.ui.recordFilter = el.dataset.filter || 'all';
      render();
      break;
    case 'toggle-record-expand':
      state.ui.expandedRecordId = state.ui.expandedRecordId === el.dataset.cardId ? '' : (el.dataset.cardId || '');
      render();
      break;
    case 'switch-settings-tab':
      if (el.dataset.tab === 'master' && !getRoleCaps(state).canSeeAdminMaster) break;
      if (el.dataset.tab === 'accounts' && !getRoleCaps(state).canManageAccounts) break;
      state.ui.settingsTab = el.dataset.tab;
      render();
      break;

    // v2.8.0: 로그인 · 비밀번호 · 계정/권한 관리 (authAdapter)
    case 'auth-fill-demo': {
      const idEl = document.getElementById('login-id');
      const pwEl = document.getElementById('login-pw');
      if (idEl) idEl.value = el.dataset.loginId || '';
      if (pwEl) pwEl.value = '123456';
      pwEl?.focus();
      break;
    }
    case 'auth-submit-login': {
      const loginId = document.getElementById('login-id')?.value || '';
      const pw = document.getElementById('login-pw')?.value || '';
      localAuthAdapter.signIn(state, loginId, pw).then((res) => {
        if (!res.ok) {
          const errEl = document.getElementById('auth-login-error');
          if (errEl) { errEl.textContent = res.error; errEl.classList.remove('hidden'); }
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
        pushToast({ title: '로그인 완료', body: `${acc.name} (${getCategoryMeta(acc.category).label}) 계정으로 로그인했습니다.`, kind: 'info' });
      });
      break;
    }
    case 'auth-logout':
      localAuthAdapter.signOut(state, '');
      closeModal();
      render();
      break;
    case 'auth-submit-force-pw': {
      const curPw = document.getElementById('force-pw-cur')?.value || '';
      const nextPw = document.getElementById('force-pw-next')?.value || '';
      const confirmPw = document.getElementById('force-pw-confirm')?.value || '';
      const errEl = document.getElementById('force-pw-error');
      const showErr = (msg) => {
        if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
      };
      if (nextPw !== confirmPw) { showErr('새 비밀번호와 확인이 일치하지 않습니다.'); break; }
      const acc = getLoggedInAccount(state);
      if (!acc) break;
      localAuthAdapter.changePassword(state, acc.id, curPw, nextPw).then((res) => {
        if (!res.ok) { showErr(res.error); return; }
        appendAuditLog(state, 'password_change', acc.id, '최초 비밀번호 변경 완료');
        render();
        pushToast({ title: '비밀번호 변경 완료', body: '새 비밀번호가 저장되었습니다.', kind: 'info' });
      });
      break;
    }
    case 'open-change-my-pw-modal': {
      const acc = getLoggedInAccount(state);
      if (!acc) break;
      openModal(`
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
      `);
      break;
    }
    case 'submit-change-my-pw': {
      const acc = getLoggedInAccount(state);
      if (!acc) break;
      const curPw = document.getElementById('my-pw-cur')?.value || '';
      const nextPw = document.getElementById('my-pw-next')?.value || '';
      const confirmPw = document.getElementById('my-pw-confirm')?.value || '';
      if (nextPw !== confirmPw) {
        pushToast({ title: '비밀번호 확인', body: '새 비밀번호와 확인이 일치하지 않습니다.', kind: 'warn' });
        break;
      }
      localAuthAdapter.changePassword(state, acc.id, curPw, nextPw).then((res) => {
        if (!res.ok) { pushToast({ title: '변경 실패', body: res.error, kind: 'danger' }); return; }
        appendAuditLog(state, 'password_change', acc.id, '본인 비밀번호 변경');
        closeModal();
        render();
        pushToast({ title: '비밀번호 변경 완료', body: '새 비밀번호로 저장되었습니다.', kind: 'info' });
      });
      break;
    }
    case 'open-create-account-modal':
      if (!getRoleCaps(state).canManageAccounts) break;
      openModal(renderAccountFormModalHtml(state, null, 'coord'));
      break;
    case 'open-edit-account-modal': {
      if (!getRoleCaps(state).canManageAccounts) break;
      const target = (state.auth?.accounts || []).find((a) => a.id === el.dataset.accId);
      if (!target) break;
      openModal(renderAccountFormModalHtml(state, target, target.category));
      break;
    }
    case 'gen-acc-temp-pw': {
      const inp = document.getElementById('acc-form-temp-pw') || document.getElementById('reset-pw-input');
      if (inp) {
        const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
        let out = '';
        for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
        inp.value = out;
      }
      break;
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
      document.querySelectorAll('[data-acc-perm]').forEach((cb) => { permOverrides[cb.dataset.accPerm] = cb.checked; });
      localAuthAdapter.createAccount(state, actor, { loginId, name, category, linkedDoctorId, tempPassword, mustChangePassword, permOverrides }).then((res) => {
        if (!res.ok) { pushToast({ title: '계정 생성 실패', body: res.error, kind: 'danger' }); return; }
        appendAuditLog(state, 'account_create', res.account.id, `${res.account.loginId} (${getCategoryMeta(res.account.category).label}) 계정 생성`);
        closeModal();
        render();
        pushToast({ title: '계정 생성 완료', body: `${res.account.name} (${res.account.loginId}) 계정이 생성되었습니다.`, kind: 'info' });
      });
      break;
    }
    case 'submit-edit-account': {
      const actor = getLoggedInAccount(state);
      const editId = el.dataset.editId || '';
      const name = document.getElementById('acc-form-name')?.value || '';
      const category = document.getElementById('acc-form-category')?.value || 'coord';
      const linkedDoctorId = document.getElementById('acc-form-doctor')?.value || '';
      const permOverrides = {};
      document.querySelectorAll('[data-acc-perm]').forEach((cb) => { permOverrides[cb.dataset.accPerm] = cb.checked; });
      const res = localAuthAdapter.updateAccount(state, actor, editId, { name, category, linkedDoctorId, permOverrides });
      if (!res.ok) { pushToast({ title: '수정 실패', body: res.error, kind: 'danger' }); break; }
      appendAuditLog(state, 'account_update', res.account.id, `${res.account.loginId} 카테고리(${getCategoryMeta(res.account.category).label})·권한 수정`);
      closeModal();
      render();
      pushToast({ title: '권한·정보 저장', body: `${res.account.name} 계정 설정이 반영되었습니다.`, kind: 'info' });
      break;
    }
    case 'open-reset-pw-modal': {
      if (!getRoleCaps(state).canManageAccounts) break;
      const target = (state.auth?.accounts || []).find((a) => a.id === el.dataset.accId);
      if (!target) break;
      openModal(`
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
      `);
      break;
    }
    case 'submit-reset-pw': {
      const actor = getLoggedInAccount(state);
      const targetId = el.dataset.accId || '';
      const tempPw = document.getElementById('reset-pw-input')?.value || '';
      localAuthAdapter.resetPassword(state, actor, targetId, tempPw).then((res) => {
        if (!res.ok) { pushToast({ title: '초기화 실패', body: res.error, kind: 'danger' }); return; }
        appendAuditLog(state, 'password_reset', res.account.id, `${res.account.loginId} 임시 비밀번호 초기화`);
        closeModal();
        render();
        pushToast({ title: '비밀번호 초기화 완료', body: `${res.account.name} 계정의 임시 비밀번호가 발급되었습니다.`, kind: 'info' });
      });
      break;
    }
    case 'toggle-account-status': {
      const actor = getLoggedInAccount(state);
      const targetId = el.dataset.accId || '';
      const nextStatus = el.dataset.nextStatus === 'retired' ? 'retired' : 'active';
      const res = localAuthAdapter.setAccountStatus(state, actor, targetId, nextStatus);
      if (!res.ok) { pushToast({ title: '상태 변경 불가', body: res.error, kind: 'danger' }); break; }
      appendAuditLog(state, 'account_status', res.account.id, `${res.account.loginId} 상태 → ${nextStatus === 'retired' ? '퇴사 차단' : '재활성화'}`);
      render();
      pushToast({
        title: nextStatus === 'retired' ? '퇴사 차단 완료' : '계정 재활성화',
        body: `${res.account.name} (${res.account.loginId}) 계정이 ${nextStatus === 'retired' ? '즉시 차단' : '활성화'}되었습니다.`,
        kind: nextStatus === 'retired' ? 'warn' : 'info',
      });
      break;
    }
    case 'leave-role-filter':
      state.ui.leaveRoleFilter = el.dataset.role;
      render();
      break;
    case 'cal-nav-month': {
      const delta = Number(el.dataset.delta) || 0;
      let y = state.ui.calViewYear || 2026;
      let m = (state.ui.calViewMonth || 12) + delta;
      if (m > 12) { y += 1; m = 1; }
      if (m < 1) { y -= 1; m = 12; }
      const ym = y * 12 + (m - 1);
      if (ym < 2026 * 12 + 11 || ym > 2027 * 12 + 1) break;
      state.ui.calViewYear = y;
      state.ui.calViewMonth = m;
      ensureCalendarMonth(state, y, m);
      render();
      break;
    }
    case 'set-cal-months':
      state.ui.calMonthsCount = Number(el.dataset.count) === 1 ? 1 : 2;
      render();
      break;
    case 'toggle-cal-select-mode':
      state.ui.calSelectMode = !state.ui.calSelectMode;
      state.ui.calSelFromDate = '';
      state.ui.calSelTargetDates = [];
      if (state.ui.calSelectMode) state.ui.calMonthsCount = 2;
      render();
      break;
    case 'reset-cal-select':
      state.ui.calSelFromDate = '';
      state.ui.calSelTargetDates = [];
      render();
      break;
    case 'cal-pick-date': {
      const dateStr = el.dataset.date;
      const dayInfo = state.calendar?.days?.[dateStr];
      if (!dayInfo || dayInfo.isClosed) break;
      const mySt = state.staffLeave.find((s) => s.name === state.currentUserName);
      if (!mySt) {
        pushToast({ title: '신청 불가', body: '현재 계정에 연결된 근무자 정보가 없습니다.', kind: 'info' });
        break;
      }
      const isMyWork = (dayInfo.workingStaffIds || []).includes(mySt.id);
      if (!state.ui.calSelFromDate) {
        if (!isMyWork) {
          pushToast({ title: '내 근무일 먼저 선택', body: '먼저 뺄 본인의 근무일(청록 테두리)을 클릭해 주세요.', kind: 'info' });
          break;
        }
        state.ui.calSelFromDate = dateStr;
        state.ui.calSelTargetDates = [];
        render();
        break;
      }
      if (state.ui.calSelFromDate === dateStr) {
        state.ui.calSelFromDate = '';
        state.ui.calSelTargetDates = [];
        render();
        break;
      }
      const list = Array.isArray(state.ui.calSelTargetDates) ? [...state.ui.calSelTargetDates] : [];
      const idx = list.indexOf(dateStr);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(dateStr);
      state.ui.calSelTargetDates = list.sort();
      render();
      break;
    }
    case 'submit-cal-pick-swap': {
      const mySt = state.staffLeave.find((s) => s.name === state.currentUserName);
      const fromDate = state.ui.calSelFromDate;
      const targets = Array.isArray(state.ui.calSelTargetDates) ? [...state.ui.calSelTargetDates].sort() : [];
      if (!mySt || !fromDate || targets.length === 0) break;
      const reason = (document.getElementById('cal-pick-reason')?.value || '').trim();
      let type = 'open_swap';
      let status = 'open_waiting';
      let targetId = '';
      let targetName = '';
      let targetDate = targets[0];
      let targetDates = targets;

      if (targets.length === 1) {
        const choice = document.getElementById('cal-pick-peer')?.value || '__open__';
        if (choice === '__move__') {
          const d2Workers = state.calendar.days?.[targetDate]?.workingStaffIds || [];
          if (d2Workers.includes(mySt.id)) {
            pushToast({ title: '중복 근무일 확인', body: `${mySt.name}님은 이미 ${targetDate.slice(5)}에 근무 예정입니다.`, kind: 'danger' });
            break;
          }
          type = 'move';
          status = 'pending';
          targetDates = [targetDate];
        } else if (choice !== '__open__') {
          const peer = state.staffLeave.find((s) => s.id === choice);
          if (!peer) break;
          type = 'swap';
          status = 'pending';
          targetId = peer.id;
          targetName = peer.name;
          targetDates = [targetDate];
        }
      }

      state.calendar.swapRequests.unshift({
        id: `sw-${Date.now()}`,
        type,
        requesterId: mySt.id,
        requesterName: mySt.name,
        requesterRole: mySt.role,
        requesterDate: fromDate,
        targetId,
        targetName,
        targetDate,
        targetDates,
        reason,
        status,
        rejectReason: '',
        appliedDelta: null,
        createdAt: state.ui.recordDate || '2026-12-29',
        decidedBy: '',
      });
      state.ui.calSelectMode = false;
      state.ui.calSelFromDate = '';
      state.ui.calSelTargetDates = [];
      appendAuditLog(state, '근무 변경·교환 신청', `${mySt.name} (${fromDate.slice(5)} → ${targetDates.map((d) => d.slice(5)).join(',')}, ${type})`);
      pushToast({
        title: type === 'open_swap' ? `오픈 교환 모집 완료 (${targetDates.length}일)` : '근무 변경·교환 신청 완료',
        body: type === 'open_swap'
          ? `${targetDates.map((d) => d.slice(5)).join(', ')} 근무 동료들에게 한 묶음으로 제안이 전달되었습니다.`
          : `${mySt.name} (${fromDate.slice(5)} → ${targetDate.slice(5)}) 승인 대기 등록됨`,
        kind: 'info',
      });
      render();
      break;
    }
    case 'switch-leave-subtab':
      state.ui.leaveSubTab = el.dataset.tab;
      render();
      break;
    case 'open-clinic-hours-modal': {
      const caps = getRoleCaps(state);
      if (!caps.canEditCalendar) break;
      const s = state.settings;
      const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
      const openDays = s.clinicOpenDays || [1, 2, 3, 4, 5, 6];
      openModal(`
        <div class="modal-head">
          <div class="modal-title">병원 근무시간 · 진료요일 · 월간 전체 공지 설정</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div><div class="field-label"><span>평일 기본 근무시간</span></div><input id="cal-weekday-h" class="input num" value="${esc(s.weekdayHours)}" /></div>
            <div><div class="field-label"><span>토·공휴일 근무시간</span></div><input id="cal-holiday-h" class="input num" value="${esc(s.weekendHolidayHours)}" /></div>
          </div>
          <div>
            <div class="field-label"><span>이번 달 기본 진료 요일 (체크 해제 시 해당 요일 휴무 반영)</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
              ${dayNames
                .map(
                  (nm, idx) => `<label class="prep-chip ${openDays.includes(idx) ? 'done' : ''}" style="cursor:pointer;">
                    <input type="checkbox" class="cal-open-dow" value="${idx}" ${openDays.includes(idx) ? 'checked' : ''} style="margin-right:3px;" />${nm}
                  </label>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <div class="field-label"><span>추천 근무 인원 기준 (예약 N명당 1인)</span></div>
            <input id="cal-res-per-staff" type="number" min="2" max="30" class="input num" value="${s.reservationsPerStaff || 6}" />
          </div>
          <div>
            <div class="field-label"><span>월간 전체 공지 메모 (전 직원 달력 상단 노출)</span></div>
            <textarea id="cal-month-notice" class="textarea" rows="3">${esc(state.calendar.monthNotice || '')}</textarea>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="save-clinic-hours">저장</button>
        </div>
      `);
      break;
    }
    case 'save-clinic-hours': {
      const caps = getRoleCaps(state);
      if (!caps.canEditCalendar) break;
      state.settings.weekdayHours = (document.getElementById('cal-weekday-h')?.value || '10:00 ~ 20:00').trim();
      state.settings.weekendHolidayHours = (document.getElementById('cal-holiday-h')?.value || '10:00 ~ 17:00').trim();
      state.settings.reservationsPerStaff = Math.max(2, Number(document.getElementById('cal-res-per-staff')?.value) || 6);
      const openDays = [...document.querySelectorAll('.cal-open-dow:checked')].map((c) => Number(c.value));
      state.settings.clinicOpenDays = openDays;
      state.calendar.monthNotice = (document.getElementById('cal-month-notice')?.value || '').trim();
      for (const [dateStr, dayInfo] of Object.entries(state.calendar.days)) {
        const dow = new Date(`${dateStr}T00:00:00`).getDay();
        const shouldClose = !openDays.includes(dow);
        dayInfo.isClosed = shouldClose;
        if (shouldClose) dayInfo.workingStaffIds = [];
        else if (dayInfo.workingStaffIds.length === 0) {
          dayInfo.workingStaffIds = state.staffLeave.filter((st) => (st.workDays || []).includes(dow)).map((st) => st.id);
        }
      }
      closeModal();
      pushToast({ title: '근무시간·공지 저장 완료', body: '월간 근무표에 즉시 반영되었습니다.', kind: 'info' });
      render();
      break;
    }
    case 'open-cal-day-modal': {
      const dateStr = el.dataset.date;
      const dayInfo = state.calendar?.days?.[dateStr];
      if (!dayInfo) break;
      const caps = getRoleCaps(state);
      const rec = dayInfo.isClosed ? 0 : getRecommendedStaffCount(dayInfo.reservations, state.settings);
      const curSet = new Set(dayInfo.workingStaffIds || []);
      const dis = caps.canEditCalendar ? '' : 'disabled';
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(dateStr)} 근무표 상세 ${caps.canEditCalendar ? '(수정 가능)' : '(조회 · 교환 신청)'}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
          <div>
            <div class="field-label"><span>예약자 수 (명 · 추후 VegaS 연동)</span></div>
            <input id="cal-day-res" type="number" min="0" class="input num" value="${dayInfo.reservations || 0}" ${dis} />
          </div>
          <div>
            <div class="field-label"><span>추천 인원 vs 현재 배치</span></div>
            <div style="padding:6px 9px;background:var(--bg-subtle);border-radius:6px;font-weight:800;" class="num">
              추천 ${rec}명 / 현재 ${curSet.size}명
            </div>
          </div>
        </div>
        <div style="display:flex;gap:12px;margin-bottom:10px;flex-wrap:wrap;">
          <label style="font-size:12.5px;font-weight:700;display:inline-flex;align-items:center;gap:5px;">
            <input id="cal-day-hol" type="checkbox" ${dayInfo.isHoliday ? 'checked' : ''} ${dis} /> 공휴일(단축시간 적용)
          </label>
          <label style="font-size:12.5px;font-weight:700;display:inline-flex;align-items:center;gap:5px;">
            <input id="cal-day-closed" type="checkbox" ${dayInfo.isClosed ? 'checked' : ''} ${dis} /> 휴무일
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:10px;margin-bottom:10px;">
          <div>
            <div class="field-label"><span>해당일 특수 근무시간 (비우면 기본)</span></div>
            <input id="cal-day-hours" class="input num" placeholder="예: 10:00 ~ 18:00" value="${esc(dayInfo.customHours || '')}" ${dis} />
          </div>
          <div>
            <div class="field-label"><span>일별 특이사항 메모</span></div>
            <input id="cal-day-note" class="input" placeholder="예: 연말 행사, 기기 점검 등" value="${esc(dayInfo.note || '')}" ${dis} />
          </div>
        </div>
        <div>
          <div class="field-label"><span>근무자 배치 (${curSet.size}명)</span></div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(145px, 1fr));gap:5px;max-height:170px;overflow-y:auto;padding:6px;border:1px solid var(--border-light);border-radius:8px;">
            ${state.staffLeave
              .map(
                (st) => `<label style="display:flex;align-items:center;gap:5px;font-size:12px;padding:4px 6px;border-radius:5px;background:${curSet.has(st.id) ? 'var(--accent-teal-soft)' : 'var(--bg-subtle)'};">
                  <input type="checkbox" class="cal-day-staff-chk" value="${esc(st.id)}" ${curSet.has(st.id) ? 'checked' : ''} ${dis} />
                  <span><strong>${esc(st.name)}</strong> <span style="font-size:10.5px;color:var(--ink-muted);">(${esc(st.role)})</span></span>
                </label>`
              )
              .join('')}
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:14px;flex-wrap:wrap;">
          <div style="display:flex;gap:5px;">
            <button class="btn btn-sm" data-action="open-leave-modal" data-prefill-date="${esc(dateStr)}">이 날짜 연차 신청</button>
            <button class="btn btn-amber btn-sm" data-action="open-swap-modal" data-prefill-date="${esc(dateStr)}">근무 변경·교환 신청</button>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn" data-action="close-modal">닫기</button>
            ${caps.canEditCalendar ? `<button class="btn btn-primary" data-action="save-cal-day" data-date="${esc(dateStr)}">저장</button>` : ''}
          </div>
        </div>
      `);
      break;
    }
    case 'save-cal-day': {
      const caps = getRoleCaps(state);
      const dateStr = el.dataset.date;
      const dayInfo = state.calendar?.days?.[dateStr];
      if (!caps.canEditCalendar || !dayInfo) break;
      dayInfo.reservations = Math.max(0, Number(document.getElementById('cal-day-res')?.value) || 0);
      dayInfo.isHoliday = Boolean(document.getElementById('cal-day-hol')?.checked);
      dayInfo.isClosed = Boolean(document.getElementById('cal-day-closed')?.checked);
      dayInfo.customHours = (document.getElementById('cal-day-hours')?.value || '').trim();
      dayInfo.note = (document.getElementById('cal-day-note')?.value || '').trim();
      dayInfo.workingStaffIds = dayInfo.isClosed ? [] : [...document.querySelectorAll('.cal-day-staff-chk:checked')].map((c) => c.value);
      closeModal();
      render();
      break;
    }
    case 'open-swap-modal': {
      const preDate = el.dataset.prefillDate || '2026-12-29';
      const mySt = state.staffLeave.find((s) => s.name === state.currentUserName) || state.staffLeave[0];
      const compatRoles = getCompatibleSwapRoles(mySt.role);
      const dateList = Object.keys(state.calendar.days).filter((k) => !state.calendar.days[k].isClosed).sort();
      const defaultTgtDate = dateList.find((d) => d > preDate) || dateList[0] || preDate;
      const compatPeers = state.staffLeave.filter((st) => st.id !== mySt.id && compatRoles.includes(st.role));
      openModal(`
        <div class="modal-head">
          <div class="modal-title">근무 변경 · 교환 신청</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <div class="field-label"><span>신청자</span></div>
            ${
              state.isAdmin
                ? `<select id="swap-req-id" class="select">
                     ${state.staffLeave.map((st) => `<option value="${esc(st.id)}" ${st.id === mySt.id ? 'selected' : ''}>${esc(st.name)} (${esc(st.role)})</option>`).join('')}
                   </select>`
                : `<input type="hidden" id="swap-req-id" value="${esc(mySt.id)}" />
                   <div class="input" style="background:var(--bg-subtle);font-weight:700;">${esc(mySt.name)} (${esc(mySt.role)})</div>`
            }
          </div>
          <div>
            <div class="field-label"><span>내 원래 근무 날짜</span></div>
            <select id="swap-req-date" class="select num">
              ${dateList.map((d) => `<option value="${d}" ${d === preDate ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </div>
          <div>
            <div class="field-label"><span>변경·교환 희망 날짜</span></div>
            <select id="swap-tgt-date" class="select num">
              ${dateList.map((d) => `<option value="${d}" ${d === defaultTgtDate ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </div>
          <div>
            <div class="field-label"><span>교환 대상 동료 (선택)</span></div>
            <select id="swap-tgt-id" class="select">
              <option value="">상대 없이 단순 근무일 변경</option>
              ${compatPeers.map((st) => `<option value="${esc(st.id)}">${esc(st.name)} (${esc(st.role)})</option>`).join('')}
            </select>
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #C7D2FE;background:#EEF2FF;border-radius:8px;cursor:pointer;margin-top:10px;">
          <input id="swap-open-recruit" type="checkbox" style="width:16px;height:16px;" />
          <span style="font-size:12px;"><strong>희망 날짜 근무자 중 교환 희망자 모집 (오픈 제안)</strong> — 동료가 수락하면 최종 승인함으로 전달됩니다</span>
        </label>
        <div style="margin-top:10px;">
          <div class="field-label"><span>사유</span></div>
          <input id="swap-reason" class="input" placeholder="예: 개인 일정으로 근무일 변경/교환 요청" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-swap-request">신청 등록</button>
        </div>
      `);
      break;
    }
    case 'submit-swap-request': {
      const reqId = document.getElementById('swap-req-id')?.value;
      const reqDate = document.getElementById('swap-req-date')?.value;
      const tgtId = document.getElementById('swap-tgt-id')?.value || '';
      const tgtDate = document.getElementById('swap-tgt-date')?.value;
      const openRecruit = Boolean(document.getElementById('swap-open-recruit')?.checked);
      const reason = (document.getElementById('swap-reason')?.value || '').trim();
      const mySt = state.staffLeave.find((s) => s.name === state.currentUserName);
      const reqSt = state.isAdmin ? state.staffLeave.find((s) => s.id === reqId) : mySt;
      const tgtSt = tgtId ? state.staffLeave.find((s) => s.id === tgtId) : null;
      if (!reqSt || !reqDate || !tgtDate || reqDate === tgtDate) {
        pushToast({ title: '날짜 확인', body: '서로 다른 두 날짜를 선택해 주세요.', kind: 'info' });
        break;
      }
      const d1Workers = state.calendar.days?.[reqDate]?.workingStaffIds || [];
      const d2Workers = state.calendar.days?.[tgtDate]?.workingStaffIds || [];
      if (!d1Workers.includes(reqSt.id)) {
        pushToast({ title: '원래 근무일 확인', body: `${reqSt.name}님은 ${reqDate.slice(5)}에 근무 배정되어 있지 않습니다.`, kind: 'danger' });
        break;
      }
      if (!openRecruit && !tgtSt && d2Workers.includes(reqSt.id)) {
        pushToast({ title: '중복 근무일 확인', body: `${reqSt.name}님은 이미 ${tgtDate.slice(5)}에 근무 예정입니다.`, kind: 'danger' });
        break;
      }
      const type = openRecruit ? 'open_swap' : tgtSt ? 'swap' : 'move';
      const status = openRecruit ? 'open_waiting' : 'pending';
      state.calendar.swapRequests.unshift({
        id: `sw-${Date.now()}`,
        type,
        requesterId: reqSt.id,
        requesterName: reqSt.name,
        requesterRole: reqSt.role,
        requesterDate: reqDate,
        targetId: openRecruit ? '' : (tgtSt?.id || ''),
        targetName: openRecruit ? '' : (tgtSt?.name || ''),
        targetDate: tgtDate,
        reason,
        status,
        rejectReason: '',
        appliedDelta: null,
        createdAt: state.ui.recordDate || '2026-12-29',
        decidedBy: '',
      });
      appendAuditLog(state, '근무 변경·교환 신청', `${reqSt.name} (${reqDate.slice(5)} → ${tgtDate.slice(5)}, ${type})`);
      closeModal();
      pushToast({
        title: openRecruit ? '교환 희망자 모집 등록 완료' : type === 'move' ? '근무일 변경 신청 완료' : '근무 교환 신청 완료',
        body: openRecruit
          ? `${tgtDate.slice(5)} 근무 호환 동료들에게 교환 제안이 전달되었습니다.`
          : `${reqSt.name} (${reqDate.slice(5)} → ${tgtDate.slice(5)}) 승인 대기 등록됨`,
        kind: 'info',
      });
      render();
      break;
    }
    case 'accept-open-swap': {
      const sw = state.calendar.swapRequests.find((x) => x.id === el.dataset.swapId);
      const mySt = state.staffLeave.find((s) => s.name === state.currentUserName);
      if (!sw || sw.status !== 'open_waiting' || !mySt || sw.requesterId === mySt.id) break;
      const chosenDate = el.dataset.chosenDate || sw.targetDate;
      const datePool = Array.isArray(sw.targetDates) && sw.targetDates.length ? sw.targetDates : [sw.targetDate];
      if (!datePool.includes(chosenDate)) break;
      const tgtWorkers = state.calendar.days?.[chosenDate]?.workingStaffIds || [];
      const reqWorkers = state.calendar.days?.[sw.requesterDate]?.workingStaffIds || [];
      if (!tgtWorkers.includes(mySt.id) || reqWorkers.includes(mySt.id)) {
        pushToast({ title: '교환 조건 불일치', body: '현재 근무표 기준으로 해당 날짜와 교환할 수 없습니다.', kind: 'danger' });
        break;
      }
      sw.targetDate = chosenDate;
      sw.targetId = mySt.id;
      sw.targetName = mySt.name;
      sw.status = 'pending';
      appendAuditLog(state, '오픈 교환 동료 수락', `${sw.requesterName}(${sw.requesterDate.slice(5)}) ↔ ${mySt.name}(${chosenDate.slice(5)})`);
      pushToast({
        title: '교환 수락 완료 — 최종 승인 대기',
        body: `${sw.requesterName}(${sw.requesterDate.slice(5)}) ↔ ${mySt.name}(${chosenDate.slice(5)}) 매칭되어 승인함으로 전달되었습니다.`,
        kind: 'info',
      });
      render();
      break;
    }
    case 'approve-swap': {
      const caps = getRoleCaps(state);
      if (!caps.canApproveSwap) break;
      const sw = state.calendar.swapRequests.find((x) => x.id === el.dataset.swapId);
      if (!sw || (sw.status !== 'pending' && sw.status !== 'rejected')) break;
      const d1 = state.calendar.days[sw.requesterDate];
      const d2 = state.calendar.days[sw.targetDate];
      if (!d1 || !d2) break;
      const isMove = sw.type === 'move' || !sw.targetId;
      if (isMove) {
        if (!d1.workingStaffIds.includes(sw.requesterId) || d2.workingStaffIds.includes(sw.requesterId)) {
          pushToast({ title: '승인 불가 — 근무표 조건 불일치', body: `${sw.requesterName}님의 현재 근무 배치가 신청 당시와 달라져 승인할 수 없습니다.`, kind: 'danger' });
          break;
        }
      } else {
        const condOk =
          d1.workingStaffIds.includes(sw.requesterId) &&
          d2.workingStaffIds.includes(sw.targetId) &&
          !d1.workingStaffIds.includes(sw.targetId) &&
          !d2.workingStaffIds.includes(sw.requesterId);
        if (!condOk) {
          pushToast({ title: '승인 불가 — 근무표 조건 불일치', body: '선행 승인 또는 근무 변경으로 양측 근무 조건이 맞지 않습니다. 반려 후 재신청해 주세요.', kind: 'danger' });
          break;
        }
      }
      const delta = { d1Removed: [], d1Added: [], d2Removed: [], d2Added: [] };
      if (isMove) {
        if (d1.workingStaffIds.includes(sw.requesterId)) {
          d1.workingStaffIds = d1.workingStaffIds.filter((id) => id !== sw.requesterId);
          delta.d1Removed.push(sw.requesterId);
        }
        if (!d2.workingStaffIds.includes(sw.requesterId)) {
          d2.workingStaffIds.push(sw.requesterId);
          delta.d2Added.push(sw.requesterId);
        }
      } else {
        if (d1.workingStaffIds.includes(sw.requesterId)) {
          d1.workingStaffIds = d1.workingStaffIds.filter((id) => id !== sw.requesterId);
          delta.d1Removed.push(sw.requesterId);
        }
        if (!d1.workingStaffIds.includes(sw.targetId)) {
          d1.workingStaffIds.push(sw.targetId);
          delta.d1Added.push(sw.targetId);
        }
        if (d2.workingStaffIds.includes(sw.targetId)) {
          d2.workingStaffIds = d2.workingStaffIds.filter((id) => id !== sw.targetId);
          delta.d2Removed.push(sw.targetId);
        }
        if (!d2.workingStaffIds.includes(sw.requesterId)) {
          d2.workingStaffIds.push(sw.requesterId);
          delta.d2Added.push(sw.requesterId);
        }
      }
      sw.appliedDelta = delta;
      sw.status = 'approved';
      sw.rejectReason = '';
      sw.decidedBy = '대표원장';
      appendAuditLog(state, '근무 변경·교환 승인', `${sw.requesterName}(${sw.requesterDate.slice(5)}) → ${sw.targetName || '이동'}(${sw.targetDate.slice(5)})`);
      pushToast({ title: '승인 · 달력 반영 완료', body: '변경된 근무가 월간 근무표에 즉시 반영되었습니다.', kind: 'info' });
      render();
      break;
    }
    case 'open-reject-swap-modal': {
      const caps = getRoleCaps(state);
      const sw = state.calendar.swapRequests.find((x) => x.id === el.dataset.swapId);
      if (!caps.canApproveSwap || !sw) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">근무 변경 · 교환 반려 사유 입력</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="font-size:12.5px;margin:0 0 10px;">
          대상: <strong>${esc(sw.requesterName)}</strong> (${esc(sw.requesterDate.slice(5))} → ${esc(sw.targetDate.slice(5))})
        </p>
        <input id="reject-swap-reason" class="input" placeholder="반려 사유를 입력하세요 (예: 해당일 예약 집중으로 인원 부족)" value="${esc(sw.rejectReason || '')}" />
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-danger" data-action="confirm-reject-swap" data-swap-id="${esc(sw.id)}">반려 처리</button>
        </div>
      `);
      break;
    }
    case 'confirm-reject-swap': {
      const caps = getRoleCaps(state);
      const sw = state.calendar.swapRequests.find((x) => x.id === el.dataset.swapId);
      if (!caps.canApproveSwap || !sw) break;
      sw.status = 'rejected';
      sw.rejectReason = (document.getElementById('reject-swap-reason')?.value || '').trim();
      sw.decidedBy = '대표원장';
      appendAuditLog(state, '근무 변경·교환 반려', `${sw.requesterName} (${sw.requesterDate.slice(5)} → ${sw.targetDate.slice(5)})`, sw.rejectReason);
      closeModal();
      pushToast({ title: '반려 처리됨', body: '필요 시 언제든 [대기 복귀] 또는 [수락으로 변경]할 수 있습니다.', kind: 'info' });
      render();
      break;
    }
    case 'reopen-swap': {
      const caps = getRoleCaps(state);
      const sw = state.calendar.swapRequests.find((x) => x.id === el.dataset.swapId);
      if (!caps.canApproveSwap || !sw) break;
      // 이미 승인되어 달력에 반영됐던 건을 철회하는 경우 실제 변경된 delta 항목만 정확히 역복구
      if (sw.status === 'approved' && sw.appliedDelta) {
        const d1 = state.calendar.days[sw.requesterDate];
        const d2 = state.calendar.days[sw.targetDate];
        const { d1Removed = [], d1Added = [], d2Removed = [], d2Added = [] } = sw.appliedDelta;
        if (d1) {
          d1.workingStaffIds = d1.workingStaffIds.filter((id) => !d1Added.includes(id));
          d1Removed.forEach((id) => { if (!d1.workingStaffIds.includes(id)) d1.workingStaffIds.push(id); });
        }
        if (d2) {
          d2.workingStaffIds = d2.workingStaffIds.filter((id) => !d2Added.includes(id));
          d2Removed.forEach((id) => { if (!d2.workingStaffIds.includes(id)) d2.workingStaffIds.push(id); });
        }
        sw.appliedDelta = null;
      }
      sw.status = 'pending';
      sw.decidedBy = '';
      appendAuditLog(state, '근무 변경·교환 대기 복귀', `${sw.requesterName} (${sw.requesterDate.slice(5)} → ${sw.targetDate.slice(5)})`);
      pushToast({ title: '승인 대기로 복귀됨', body: '다시 수락 또는 반려 처리할 수 있습니다.', kind: 'info' });
      render();
      break;
    }
    case 'open-leave-modal': {
      const preDate = el.dataset.prefillDate || '2026-12-31';
      openModal(`
        <div class="modal-head">
          <div class="modal-title">내 연차 사용 신청 (${esc(state.currentUserName)})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div><div class="field-label"><span>날짜</span></div><input id="modal-leave-date" type="date" class="input num" value="${esc(preDate)}" /></div>
          <div><div class="field-label"><span>일수</span></div><select id="modal-leave-days" class="select"><option value="1">연차 (1일)</option><option value="0.5">반차 (0.5일)</option></select></div>
        </div>
        <div style="margin-top:10px;"><div class="field-label"><span>사유</span></div><input id="modal-leave-reason" class="input" placeholder="개인 사유" /></div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-leave">신청</button>
        </div>
      `);
      break;
    }
    case 'submit-leave': {
      const date = document.getElementById('modal-leave-date')?.value || '2026-12-31';
      const days = Number(document.getElementById('modal-leave-days')?.value) || 1;
      const reason = (document.getElementById('modal-leave-reason')?.value || '').trim();
      const staff = state.staffLeave.find((s) => s.name === state.currentUserName);
      if (staff) staff.used = Math.round((staff.used + days) * 10) / 10;
      state.leaveRequests.unshift({ staffName: state.currentUserName, date, days, reason });
      closeModal();
      render();
      break;
    }
    case 'open-add-doctor-modal':
      if (!state.isAdmin) break;
      openModal(`
        <div class="modal-head"><div class="modal-title">새 원장 추가</div><button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button></div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <input id="adm-doc-name" class="input" placeholder="예: 원장 F" />
          <input id="adm-doc-lunch" type="time" class="input num" value="13:00" />
          <input id="adm-doc-memo" class="input" placeholder="근무 스케줄 메모 (예: 월~금 고정)" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="admin-save-doctor">추가</button>
        </div>
      `);
      break;
    case 'admin-save-doctor': {
      if (!state.isAdmin) break;
      const name = (document.getElementById('adm-doc-name')?.value || '').trim();
      const lunchStart = document.getElementById('adm-doc-lunch')?.value || '13:00';
      const memo = (document.getElementById('adm-doc-memo')?.value || '').trim() || '주 5일';
      if (!name) break;
      const id = `doc-${Date.now()}`;
      state.doctors.push({ id, name, online: true, lunchPlanStart: lunchStart, lunchPlanEnd: calcLunchEnd(lunchStart, state.settings), onActualLunch: false, lunchActualStart: '', lunchActualEnd: '' });
      state.staffLeave.push({ id: `st-${Date.now()}`, name, role: '원장', bday: '01-10', joined: '2026-12-29', type: '주 5일', workDays: [1, 2, 3, 4, 5], isRotating: false, scheduleMemo: memo, granted: 15, used: 0 });
      closeModal();
      render();
      break;
    }
    case 'open-add-staff-modal':
      if (!state.isAdmin) break;
      openModal(`
        <div class="modal-head"><div class="modal-title">새 직원 추가</div><button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button></div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <input id="adm-st-name" class="input" placeholder="예: 간호 3" />
          <select id="adm-st-role" class="select">${ROLES.filter((r) => r !== '원장').map((r) => `<option value="${r}">${r}</option>`).join('')}</select>
          <input id="adm-st-type" class="input" value="주 5일" placeholder="근무형태 (주 5일 / 스케줄 근무)" />
          <input id="adm-st-memo" class="input" placeholder="스케줄·특수 조건 메모" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="admin-save-staff">추가</button>
        </div>
      `);
      break;
    case 'admin-save-staff': {
      if (!state.isAdmin) break;
      const name = (document.getElementById('adm-st-name')?.value || '').trim();
      if (!name) break;
      const type = (document.getElementById('adm-st-type')?.value || '주 5일').trim();
      state.staffLeave.push({
        id: `st-${Date.now()}`,
        name,
        role: document.getElementById('adm-st-role')?.value || '간호팀',
        bday: '01-15',
        joined: '2026-12-29',
        type,
        workDays: [1, 2, 3, 4, 5],
        isRotating: type.includes('스케줄'),
        scheduleMemo: (document.getElementById('adm-st-memo')?.value || '').trim(),
        granted: 15,
        used: 0,
      });
      closeModal();
      render();
      break;
    }
    case 'admin-del-staff': {
      if (!state.isAdmin) break;
      const st = state.staffLeave.find((x) => x.id === el.dataset.staffId);
      if (st) {
        state.staffLeave = state.staffLeave.filter((x) => x.id !== st.id);
        if (st.role === '원장') state.doctors = state.doctors.filter((d) => d.name !== st.name);
        render();
      }
      break;
    }
    case 'open-add-proc-modal':
      if (!state.isAdmin) break;
      openModal(`
        <div class="modal-head"><div class="modal-title">새 시술 마스터 추가</div><button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div><div class="field-label"><span>시술명</span></div><input id="adm-pr-name" class="input" placeholder="예: 인모드 FX" /></div>
          <div><div class="field-label"><span>카테고리</span></div><input id="adm-pr-cat" class="input" value="리프팅 · 레이저" /></div>
          <div><div class="field-label"><span>파트</span></div><select id="adm-pr-part" class="select"><option value="관리">관리</option><option value="간호">간호</option></select></div>
          <div><div class="field-label"><span>이동 구역(존)</span></div><select id="adm-pr-zone" class="select">${ZONES.map((z) => `<option value="${z}">${z}</option>`).join('')}</select></div>
          <div><div class="field-label"><span>권장 순서(작을수록 먼저)</span></div><input id="adm-pr-order" type="number" class="input num" value="15" /></div>
          <div><div class="field-label"><span>예상 소요(분)</span></div><input id="adm-pr-exp" type="number" class="input num" value="15" /></div>
          <div><div class="field-label"><span>기본 옵션명</span></div><input id="adm-pr-opt" class="input" value="1회" /></div>
          <div><div class="field-label"><span>포인트(P)</span></div><input id="adm-pr-pts" type="number" class="input num" value="5" /></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="admin-save-proc">추가</button>
        </div>
      `);
      break;
    case 'admin-save-proc': {
      if (!state.isAdmin) break;
      const name = (document.getElementById('adm-pr-name')?.value || '').trim();
      if (!name) break;
      const id = `custom-${Date.now()}`;
      state.catalog.push({
        id,
        category: (document.getElementById('adm-pr-cat')?.value || '기타').trim(),
        name,
        part: document.getElementById('adm-pr-part')?.value || '관리',
        targetZone: document.getElementById('adm-pr-zone')?.value || '레이저실',
        flowOrder: Number(document.getElementById('adm-pr-order')?.value) || 25,
        expectedMin: Number(document.getElementById('adm-pr-exp')?.value) || 15,
        needsDoctor: true,
        defaultAnesthesiaMin: 0,
        needsCleansing: true,
        precautionKey: 'rf',
        options: [{ id: `${id}-o1`, label: (document.getElementById('adm-pr-opt')?.value || '1회').trim(), points: Number(document.getElementById('adm-pr-pts')?.value) || 3, price: 99000 }],
      });
      closeModal();
      render();
      break;
    }
    case 'admin-del-proc':
      if (!state.isAdmin) break;
      state.catalog = state.catalog.filter((c) => c.id !== el.dataset.catId);
      render();
      break;
    case 'dismiss-toast':
      state.alerts = state.alerts.filter((a) => a.id !== el.dataset.toastId);
      renderAlerts();
      break;
    case 'toast-jump-card':
      state.alerts = state.alerts.filter((a) => a.id !== el.dataset.toastId);
      if (card) {
        state.page = 'ops';
        state.ui.boardViewMode = 'list';
        state.ui.activeStage = card.stage === 'active' ? (card.procedures.some((p) => p.status === 'waiting') ? 'waiting' : 'prep') : card.stage;
      }
      render();
      break;
    case 'export-analytics-csv':
      exportAnalyticsCsv({ includeArchives: false });
      break;
    case 'export-raw-csv-all':
      exportAnalyticsCsv({ includeArchives: true });
      break;
    case 'save-daily-archive': {
      const snap = buildDailyRawSnapshot(state, state.ui.recordDate || '2026-12-29');
      if (!Array.isArray(state.dailyArchives)) state.dailyArchives = [];
      state.dailyArchives = [snap, ...state.dailyArchives.filter((a) => a.date !== snap.date)].sort((a, b) => b.date.localeCompare(a.date));
      appendAuditLog(state, '일일 로데이터 마감', `${snap.date} (${snap.visitCount}명 · 의OT ${snap.doctorOtMin}m · 직OT ${snap.staffOtMin}m)`);
      pushToast({ title: '일일 로데이터 누적 저장됨', body: `${snap.date} 기록(${snap.visitCount}명)이 장기 아카이브에 저장되었습니다.`, kind: 'info' });
      render();
      break;
    }
    case 'export-archive-json': {
      const payload = {
        app: 'clinic-ops',
        version: APP_VERSION,
        exportedAt: `${state.ui.recordDate} ${fmtMin(state.simMinutes)}`,
        dailyArchives: state.dailyArchives || [],
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clinic-ops-archive-${(state.ui.recordDate || '2026-12-29').slice(0, 7)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({ title: '월별 백업 JSON 내보내기 완료', body: `누적 ${(state.dailyArchives || []).length}일 로데이터가 저장되었습니다.`, kind: 'info' });
      break;
    }
    case 'export-dashboard-summary-json': {
      if (!state.isAdmin) break;
      const targetDate = state.ui.recordDate || state.liveDate || '2026-12-29';
      const summary = buildDashboardDailySummary(state, targetDate);
      if (!summary) {
        pushToast({
          title: '선택일 마감 데이터 없음',
          body: `${targetDate}의 일일 마감 아카이브가 없어 요약을 추출할 수 없습니다.`,
          kind: 'danger',
        });
        break;
      }
      const blob = new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clinic-ops-dashboard-daily-${summary.date}.json`;
      a.click();
      URL.revokeObjectURL(url);
      appendAuditLog(state, '경영 대시보드 일일 요약 추출', `${summary.date} (키 ${summary.idempotencyKey} · 비식별 통계)`);
      pushToast({
        title: '경영 대시보드 일일 요약 JSON 추출 완료',
        body: `${summary.date} 비식별 통계(${summary.idempotencyKey}) — 환자 성함·차트번호·차팅 메모 미포함`,
        kind: 'info',
      });
      break;
    }
    case 'reset-demo-data':
      if (window.confirm('프로토타입 데모 데이터를 초기 상태로 되돌릴까요?')) {
        state = resetState();
        draft = createEmptyDraft();
        render();
      }
      break;
    case 'close-modal':
      closeModal();
      break;
  }
});

// Input & Change Delegation
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'draft-proc-search') {
    draft.procQuery = el.value;
    const box = document.getElementById('draft-proc-results');
    if (box) box.innerHTML = renderDraftProcResultsHtml(state.catalog, draft.procQuery, draft.procCategory || '');
    return;
  }
  if (el.id === 'modal-outtime') {
    const pv = document.getElementById('modal-outtime-preview');
    if (pv) {
      const raw = el.value.trim();
      const p = parseSmartTimeInput(raw, state.simMinutes);
      pv.className = `smart-time-preview ${p ? 'ok' : raw ? 'err' : ''}`;
      pv.innerHTML = p
        ? `→ <strong>${esc(p.hhmm)}</strong> (${esc(p.note)})`
        : raw
        ? '인식할 수 없는 형식입니다 (예: 1630, 4시반, 오후 2시 30분, +1시간)'
        : '입력하면 자동으로 24시간 형식(HH:MM)으로 변환됩니다.';
    }
    return;
  }
  if (el.dataset.draftSmartTime === 'outTime') {
    draft.outTime = el.value;
    const pv = document.getElementById('draft-outtime-preview');
    if (pv) {
      const raw = el.value.trim();
      const p = parseSmartTimeInput(raw, state.simMinutes);
      pv.className = `smart-time-preview ${p ? 'ok' : raw ? 'err' : ''}`;
      pv.innerHTML = p
        ? `→ <strong>${esc(p.hhmm)}</strong> (${esc(p.note)})`
        : raw
        ? '형식 예: 1630, 4시반, 오후 2시 30분, +1시간'
        : '';
    }
    return;
  }
  if (el.dataset.draft && el.type !== 'checkbox' && el.tagName !== 'SELECT') {
    draft[el.dataset.draft] = el.value;
    return;
  }
  if (el.dataset.action === 'edit-workpad-memo') {
    const c = state.cards.find((x) => x.id === el.dataset.cardId);
    if (c) { c.chartMemo = el.value; saveState(state); }
    return;
  }
  if (el.dataset.action === 'edit-nurse-memo') {
    const c = state.cards.find((x) => x.id === el.dataset.cardId);
    if (c) { c.nurseMemo = el.value; saveState(state); }
    return;
  }
  if (el.dataset.action === 'edit-room-devices') {
    if (!state.isAdmin) return;
    const r = state.rooms.find((x) => x.id === el.dataset.roomId);
    if (r) {
      r.devices = el.value.split(',').map((s) => s.trim()).filter(Boolean);
      saveState(state);
    }
    return;
  }
  if (el.dataset.action === 'filter-add-price') {
    addProcModalState.query = el.value;
    const id = el.id;
    const pos = el.selectionStart;
    openModal(renderAddProcModalContent());
    const inp = document.getElementById(id);
    if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    return;
  }
  if (el.dataset.action === 'board-search') {
    state.ui.searchQuery = el.value;
    render();
    const inp = document.querySelector('[data-action="board-search"]');
    if (inp) { inp.focus(); inp.selectionStart = inp.selectionEnd = inp.value.length; }
    return;
  }
  if (el.dataset.action === 'chat-search') {
    state.ui.chatSearch = el.value;
    render();
    const inp = document.querySelector('[data-action="chat-search"]');
    if (inp) { inp.focus(); inp.selectionStart = inp.selectionEnd = inp.value.length; }
    return;
  }
  if (el.dataset.action === 'record-search') {
    state.ui.recordSearch = el.value;
    render();
    const inp = document.querySelector('[data-action="record-search"]');
    if (inp) { inp.focus(); inp.selectionStart = inp.selectionEnd = inp.value.length; }
    return;
  }
  if (el.dataset.action === 'edit-draft-proc-memo') {
    const idx = Number(el.dataset.idx);
    if (draft.procedures[idx]) draft.procedures[idx].memo = el.value;
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'role-switcher') {
    const map = {
      'doc-1': { role: '원장', name: '원장 A', docId: 'doc-1', admin: false, defaultStage: 'waiting', center: 'workpad' },
      'doc-2': { role: '원장', name: '원장 B', docId: 'doc-2', admin: false, defaultStage: 'waiting', center: 'workpad' },
      admin: { role: '원장', name: '대표원장', docId: 'doc-1', admin: true, defaultStage: 'waiting', center: 'workpad' },
      counselor: { role: '상담실장', name: '실장 1', docId: '', admin: false, defaultStage: 'desk', center: 'register' },
      coord: { role: '코디팀', name: '코디 1', docId: '', admin: false, defaultStage: 'aftercare', center: 'register' },
      nurse: { role: '간호팀', name: '간호 1', docId: '', admin: false, defaultStage: 'prep', center: 'register' },
      esthetic: { role: '관리팀', name: '관리 1', docId: '', admin: false, defaultStage: 'prep', center: 'register' },
    };
    const p = map[el.value] || map['doc-1'];
    state.currentPersona = el.value;
    state.currentRole = p.role;
    state.currentUserName = p.name;
    state.currentDoctorId = p.docId;
    state.isAdmin = p.admin;
    state.ui.activeStage = p.defaultStage;
    state.ui.centerPanelMode = p.center;
    state.ui.chatBg = ROLE_CHAT_BG[p.role] || 'white';
    state.ui.manualRoleTab = '';
    state.ui.manualFocusMode = false;
    state.ui.pinLocked = false;
    state.ui.workpadCardId = '';
    state.ui.selectedManualId = state.manualsByRole?.[p.role]?.items?.[0]?.id || '';
    if (!p.admin && state.ui.settingsTab === 'master') state.ui.settingsTab = 'policy';
    if (p.admin || p.docId) state.ui.recordTab = 'points';
    else state.ui.recordTab = 'followup';
    render();
    if (p.role === '상담실장' && state.consultRequests.some((r) => !r.resolved)) {
      openConsultQueueModal();
    }
    return;
  }
  if (el.dataset.action === 'toggle-admin-anest-stats') {
    if (state.isAdmin) {
      state.settings.showAdminAnesthesiaStats = el.checked;
      render();
    }
    return;
  }
  if (el.dataset.action === 'switch-manual-role') {
    if (state.isAdmin) {
      state.ui.manualRoleTab = el.value;
      state.ui.selectedManualId = state.manualsByRole?.[el.value]?.items?.[0]?.id || '';
      render();
    }
    return;
  }
  if (el.dataset.action === 'change-card-waiting-doc') {
    const c = state.cards.find((x) => x.id === el.dataset.cardId);
    if (c) {
      const nextId = el.value || (getRoleCaps(state).isDoctor ? state.currentDoctorId : '');
      for (const p of activeProcs(c)) {
        if (p.status === 'waiting') p.doctorId = el.value ? nextId : '';
      }
      render();
    }
    return;
  }
  if (el.classList.contains('prep-call-chk')) {
    const cid = el.dataset.cardId;
    const cnt = document.querySelectorAll(`.prep-call-chk[data-card-id="${cid}"]:checked`).length;
    const btn = document.querySelector(`[data-bundle-btn="call"][data-card-id="${cid}"]`);
    const c = state.cards.find((x) => x.id === cid);
    const hasLoc = Boolean(getCardLocation(c));
    if (btn) {
      btn.disabled = cnt === 0 || !hasLoc || isOfflineLocked(state);
      btn.textContent = !hasLoc
        ? '현재 위치 배정 후 묶음 콜 가능'
        : cnt === 0
        ? '콜할 시술을 1개 이상 선택하세요'
        : cnt === 1
        ? '선택 시술 원장님 콜 (1건)'
        : `선택 시술 묶음 원장님 콜 (${cnt}건 · 알림 1회)`;
    }
    return;
  }
  if (el.classList.contains('wait-start-chk')) {
    const cid = el.dataset.cardId;
    const cnt = document.querySelectorAll(`.wait-start-chk[data-card-id="${cid}"]:checked`).length;
    const btn = document.querySelector(`[data-bundle-btn="start"][data-card-id="${cid}"]`);
    if (btn) {
      const docName = btn.dataset.docName || '';
      const blocked = btn.dataset.chosenBlocked === '1';
      const otherDoc = btn.dataset.otherDoc === '1';
      const proxy = btn.dataset.proxy === '1';
      btn.disabled = cnt === 0 || !docName || isOfflineLocked(state);
      if (cnt === 0) btn.textContent = '시술 선택';
      else if (blocked) btn.textContent = `${docName} 복귀·시작 (${cnt})`;
      else if (proxy) btn.textContent = `${docName} 대리 시작 (${cnt})`;
      else if (otherDoc) btn.textContent = `${docName}로 시작 (${cnt}건)`;
      else btn.textContent = cnt === 1 ? `${docName}로 시작` : `${docName}로 시작 (${cnt}건)`;
    }
    return;
  }
  if (el.dataset.action === 'import-archive-json') {
    const file = el.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt);
        const incoming = Array.isArray(parsed?.dailyArchives) ? parsed.dailyArchives : null;
        if (!incoming || incoming.length === 0) {
          pushToast({ title: '백업 파일 확인', body: '불러올 일일 로데이터(dailyArchives)가 없습니다.', kind: 'danger' });
          return;
        }
        const sanitized = [];
        for (const a of incoming) {
          if (!a || typeof a.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a.date) || !Array.isArray(a.visits)) {
            pushToast({ title: '백업 스키마 오류', body: '날짜 형식 또는 visits 배열이 누락된 항목이 있어 기존 데이터를 유지했습니다.', kind: 'danger' });
            return;
          }
          sanitized.push({
            date: a.date,
            savedAt: typeof a.savedAt === 'string' ? a.savedAt.slice(0, 16) : '-',
            visitCount: Number.isFinite(Number(a.visitCount)) ? Number(a.visitCount) : a.visits.length,
            doctorOtMin: Number.isFinite(Number(a.doctorOtMin)) ? Number(a.doctorOtMin) : 0,
            staffOtMin: Number.isFinite(Number(a.staffOtMin)) ? Number(a.staffOtMin) : 0,
            latenessCount: Number.isFinite(Number(a.latenessCount)) ? Number(a.latenessCount) : 0,
            visits: a.visits,
            otRecords: Array.isArray(a.otRecords) ? a.otRecords : [],
            latenessRecords: Array.isArray(a.latenessRecords) ? a.latenessRecords : [],
          });
        }
        const byDate = new Map((state.dailyArchives || []).map((a) => [a.date, a]));
        sanitized.forEach((a) => byDate.set(a.date, a));
        state.dailyArchives = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
        pushToast({ title: '백업 JSON 병합 완료', body: `${sanitized.length}일 로데이터를 검증 후 병합했습니다 (총 ${state.dailyArchives.length}일).`, kind: 'info' });
        render();
      } catch {
        pushToast({ title: 'JSON 파싱 실패', body: '올바른 클리닉 플로우 백업 JSON 파일이 아닙니다.', kind: 'danger' });
      }
    });
    return;
  }
  if (el.dataset.action === 'toggle-add-proc-pick') {
    const val = el.value;
    if (el.checked) {
      if (!addProcModalState.selected.includes(val)) addProcModalState.selected.push(val);
    } else {
      addProcModalState.selected = addProcModalState.selected.filter((x) => x !== val);
    }
    openModal(renderAddProcModalContent());
    return;
  }
  if (el.dataset.action === 'assign-consult-room') {
    const c = state.cards.find((x) => x.id === el.dataset.cardId);
    if (c) {
      c.consultRoom = el.value || '';
      if (c.consultRoom) {
        if (!c.timestamps.consultStartMin) c.timestamps.consultStartMin = state.simMinutes;
        if (!c.counselorName) c.counselorName = state.currentRole === '상담실장' ? state.currentUserName : '실장 1';
      }
      render();
    }
    return;
  }
  if (el.dataset.action === 'change-room-zone') {
    const r = state.rooms.find((x) => x.id === el.dataset.roomId);
    if (r) { r.zone = el.value; render(); }
    return;
  }
  if (el.dataset.action === 'admin-device-mobility') {
    if (!state.isAdmin) return;
    const dev = (state.devices || []).find((d) => d.id === el.dataset.deviceId);
    if (dev) {
      dev.mobility = el.value === 'mobile' ? 'mobile' : 'fixed';
      if (dev.mobility === 'fixed') dev.roomId = dev.homeLocation || dev.roomId;
      appendAuditLog(state, '기기 구분 변경', `${dev.name} → ${dev.mobility === 'mobile' ? '이동식' : '고정'}`);
      render();
    }
    return;
  }
  if (el.dataset.action === 'admin-device-home-select' || el.dataset.action === 'admin-device-home-input') {
    if (!state.isAdmin) return;
    const dev = (state.devices || []).find((d) => d.id === el.dataset.deviceId);
    const val = (el.value || '').trim();
    if (dev && val) {
      dev.homeLocation = val;
      if (dev.mobility !== 'mobile' || (dev.returnPolicy || 'return_home') === 'return_home') {
        dev.roomId = val;
      }
      appendAuditLog(state, '기기 기본 거치 변경', `${dev.name} → ${val}`);
      render();
    }
    return;
  }
  if (el.dataset.action === 'admin-device-return-policy') {
    if (!state.isAdmin) return;
    const dev = (state.devices || []).find((d) => d.id === el.dataset.deviceId);
    if (dev) {
      dev.returnPolicy = el.value === 'stay_last' ? 'stay_last' : 'return_home';
      if (dev.returnPolicy === 'return_home') dev.roomId = dev.homeLocation || dev.roomId;
      appendAuditLog(state, '기기 반납 정책 변경', `${dev.name} → ${dev.returnPolicy === 'stay_last' ? '마지막 방 유지' : '기본 위치 복귀'}`);
      render();
    }
    return;
  }
  if (el.dataset.action === 'auto-calc-lunch-end') {
    const endInp = document.getElementById('modal-lunch-end');
    if (endInp) endInp.value = calcLunchEnd(el.value, state.settings);
    return;
  }
  if (el.dataset.action === 'toggle-workpad-rx') {
    if (isOfflineLocked(state)) {
      el.checked = !el.checked;
      pushToast({ title: '오프라인 상태 — 조작 잠금', body: '네트워크 연결 복구 후 처방 체크를 변경해 주세요.', kind: 'danger' });
      return;
    }
    const c = state.cards.find((x) => x.id === el.dataset.cardId);
    if (c) {
      if (el.checked) {
        c.prescriptionStatus = 'needed';
        c.prescriptionDoctorId = state.currentDoctorId;
        c.rxVersion = (c.rxVersion || 0) + 1;
        c.rxOverride = null;
        c.aftercareChecks.prescription = false;
      } else {
        c.prescriptionStatus = 'none';
        c.prescriptionDoctorId = '';
      }
      render();
    }
    return;
  }
  if (el.dataset.draft) {
    draft[el.dataset.draft] = el.type === 'checkbox' ? el.checked : el.value;
    render();
    return;
  }
  if (el.dataset.action === 'resolve-proc-select') {
    const proc = findProcByUid(el);
    const [catId, optId] = el.value.split('|');
    if (proc && resolveProcedure(proc, optId, state.catalog, catId)) render();
    return;
  }
  if (el.dataset.action === 'toggle-draft-proc-sleep') {
    const idx = Number(el.dataset.idx);
    if (draft.procedures[idx]) draft.procedures[idx].sleep = el.checked;
    return;
  }
  if (el.dataset.action === 'change-acc-form-category') {
    const editId = el.dataset.editId || '';
    const editAcc = editId ? (state.auth?.accounts || []).find((a) => a.id === editId) : null;
    const prevLoginId = document.getElementById('acc-form-login-id')?.value || '';
    const prevName = document.getElementById('acc-form-name')?.value || '';
    const prevTempPw = document.getElementById('acc-form-temp-pw')?.value || '123456';
    const prevMust = document.getElementById('acc-form-must-change')?.checked ?? true;
    openModal(renderAccountFormModalHtml(state, editAcc, el.value));
    if (!editAcc) {
      const idEl = document.getElementById('acc-form-login-id');
      const pwEl = document.getElementById('acc-form-temp-pw');
      const mcEl = document.getElementById('acc-form-must-change');
      if (idEl) idEl.value = prevLoginId;
      if (pwEl) pwEl.value = prevTempPw;
      if (mcEl) mcEl.checked = prevMust;
    }
    const nameEl = document.getElementById('acc-form-name');
    if (nameEl && prevName) nameEl.value = prevName;
    return;
  }
  if (el.dataset.action === 'change-chat-room') { state.chat.activeRoomId = el.value; render(); return; }
  if (el.dataset.action === 'select-part') { state.ui.partFilter = el.value; render(); return; }
  if (el.dataset.action === 'toggle-my-only') { state.ui.myOnly = el.checked; render(); return; }
  if (el.dataset.action === 'toggle-manual-focus') { state.ui.manualFocusMode = el.checked; render(); return; }
  if (el.dataset.action === 'toggle-floor-devices') { state.ui.showFloorDevices = el.checked; render(); return; }
  if (el.dataset.action === 'toggle-floor-arrows') { state.ui.showFloorArrows = el.checked; render(); return; }
  if (el.dataset.action === 'toggle-reception-flow') { state.settings.includeReceptionFlow = el.checked; render(); return; }
  if (el.dataset.action === 'toggle-holiday-mode') { state.settings.isHolidayToday = el.checked; render(); return; }
  if (el.dataset.settingBool) {
    const key = el.dataset.settingBool;
    if (!['enableSedation', 'showCombinedCleanseAnestBtn', 'autoLinkAftercareStart', 'maskTvPatientNames'].includes(key)) return;
    if (isOfflineLocked(state)) {
      el.checked = Boolean(state.settings[key]);
      pushToast({ title: '오프라인 상태 — 설정 잠금', body: '네트워크 연결 복구 후 운영 설정을 변경해 주세요.', kind: 'danger' });
      return;
    }
    if (key === 'enableSedation' && !state.isAdmin) {
      el.checked = Boolean(state.settings.enableSedation);
      return;
    }
    state.settings[key] = el.checked;
    if (key === 'enableSedation') {
      appendAuditLog(state, '수면마취 설정 변경', el.checked ? 'ON (신규 등록·프로토콜 활성)' : 'OFF (신규 등록 숨김 · 기존 수면 환자 유지)');
    }
    render();
    return;
  }
  if (el.dataset.action === 'record-date') { state.ui.recordDate = el.value; render(); return; }
  if (el.dataset.setting) {
    const key = el.dataset.setting;
    if (key === 'chartMemoRetentionDays') {
      const v = Number(el.value);
      state.settings[key] = Number.isNaN(v) || v < 0 ? 30 : v;
    } else {
      state.settings[key] = Math.max(1, Number(el.value) || 1);
    }
    render();
    return;
  }
  if (el.dataset.settingFloat) {
    state.settings[el.dataset.settingFloat] = Math.max(0, Number(el.value) || 0);
    render();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target?.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
  if (e.target?.classList?.contains('card-comment-input') && e.key === 'Enter') {
    e.preventDefault();
    const cid = e.target.dataset.commentCardId;
    const c = state.cards.find((x) => x.id === cid);
    if (c && !isOfflineLocked(state) && (e.target.value || '').trim()) {
      state.ui.openCommentCardId = '';
      addCommentToCard(c, e.target.value);
    }
  }
  if (e.key === 'Escape') closeModal();
});

document.getElementById('btn-time-plus5')?.addEventListener('click', () => advanceTime(5));
document.getElementById('btn-trigger-expiry')?.addEventListener('click', () => {
  const caps = getRoleCaps(state);
  const prepAnest = state.cards.find((c) => c.stage === 'active' && c.anesthesia.active);
  if (prepAnest) {
    const endMin = prepAnest.anesthesia.startMin + prepAnest.anesthesia.durationMin;
    if (state.simMinutes < endMin) state.simMinutes = endMin;
    prepAnest.anesthesia.expiredAlerted = false;
    checkAnesthesiaExpirations();
    render();
  }
  if (!caps.canSeeAnesthesiaSafetyAlert) {
    pushToast({ title: '권한 격리 확인', body: '마취 완료·제거 알림은 간호·관리팀과 대표원장 시점에서만 표시됩니다.', kind: 'info' });
  } else if (!prepAnest) {
    pushToast({ title: '마취 완료 — 제거 필요 (테스트)', body: '시1 위치 마취 도포 완료 — 제거 및 확인 필요', kind: 'danger', soundChannel: 'prep' });
  }
});
document.getElementById('btn-jump-chat')?.addEventListener('click', () => {
  state.page = 'ops';
  state.ui.chatCollapsed = false;
  state.chat.unreadCount = 0;
  render();
});
document.getElementById('btn-jump-rx')?.addEventListener('click', () => {
  state.page = 'ops';
  state.ui.centerPanelMode = 'workpad';
  state.ui.regCollapsed = false;
  if (state.briefing) state.briefing.dismissed = true;
  const urgent = state.cards.find((c) => isRxUrgentBlocker(c) && (!state.currentDoctorId || !c.prescriptionDoctorId || c.prescriptionDoctorId === state.currentDoctorId));
  if (urgent) state.ui.workpadCardId = urgent.id;
  render();
  document.getElementById('rx-queue-section')?.scrollIntoView({ behavior: 'smooth' });
});
document.getElementById('btn-open-consult-queue')?.addEventListener('click', () => {
  openConsultQueueModal();
});

document.getElementById('btn-open-alert-inbox')?.addEventListener('click', () => {
  openAlertInboxModal();
});
document.getElementById('btn-sim-offline')?.addEventListener('click', () => {
  state.ui.simOffline = !state.ui.simOffline;
  if (!state.ui.simOffline) state.lastSyncMin = state.simMinutes;
  render();
});
document.getElementById('btn-toggle-offline-sim')?.addEventListener('click', () => {
  state.ui.simOffline = false;
  state.lastSyncMin = state.simMinutes;
  render();
});
window.addEventListener('online', () => {
  state.lastSyncMin = state.simMinutes;
  render();
});
window.addEventListener('offline', () => {
  render();
});
window.addEventListener('storage', (e) => {
  if (IS_TV_MODE && e.key === STORAGE_KEY) {
    state = loadState();
    render();
  }
});

async function checkForUpdate() {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data?.version && data.version !== APP_VERSION) {
      document.getElementById('update-banner')?.classList.remove('hidden');
    }
  } catch {
    // ignore offline
  }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target?.id === 'login-pw' || e.target?.id === 'login-id')) {
    e.preventDefault();
    document.querySelector('[data-action="auth-submit-login"]')?.click();
    return;
  }
  if (e.key === 'Enter' && e.target?.id === 'force-pw-confirm') {
    e.preventDefault();
    document.querySelector('[data-action="auth-submit-force-pw"]')?.click();
    return;
  }
  if (e.key === 'Enter' && e.target?.id === 'modal-outtime') {
    e.preventDefault();
    const cardId = e.target.dataset.cardId;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    const raw = e.target.value.trim();
    if (!raw) {
      c.outTime = '';
      closeModal();
      render();
      return;
    }
    const parsed = parseSmartTimeInput(raw, state.simMinutes);
    if (!parsed) {
      pushToast({ title: '시간 형식 확인', body: '예: 1630, 4시반, 오후 2시 30분, +1시간 형태로 입력해 주세요.', kind: 'warn' });
      return;
    }
    c.outTime = parsed.hhmm;
    closeModal();
    render();
  }
});

const APP_FILES = ['./', './index.html', './styles.css?v=2.9.0', './manifest.webmanifest', ...['app', 'auth', 'data', 'state', 'ui-analytics', 'ui-board', 'ui-pages'].map((n) => `./js/${n}.js?v=2.9.0`)];
document.getElementById('btn-apply-update')?.addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  await Promise.allSettled(APP_FILES.map((f) => fetch(f, { cache: 'reload' }).then((r) => r.blob())));
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('clinic-ops:')).map((k) => caches.delete(k)));
  }
  window.location.reload();
});

render();
checkForUpdate();

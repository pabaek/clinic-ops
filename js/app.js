import { PROCEDURE_CATALOG, ROOMS } from './data.js';
import {
  APP_VERSION,
  fmtMin,
  getAnesthesiaStatus,
  getCardWaterfall,
  getDoctorById,
  getStatusLabel,
  isDoctorOnLunch,
  countNeedsCheck,
  keepAsCustom,
  loadState,
  parseTimeStr,
  parseVegasClipboardText,
  playSound,
  resetState,
  resolveProcedure,
  saveState,
} from './state.js';
import { renderOpsView, renderPrecautionsSummary } from './ui-board.js';
import { renderAnalyticsView } from './ui-analytics.js';
import {
  renderLeaveView,
  renderMyPageView,
  renderRecordsView,
  renderRoomsView,
  renderWaterfallModalHtml,
} from './ui-pages.js';

let state = loadState();
let draft = createEmptyDraft();

function createEmptyDraft() {
  return {
    name: '',
    chartNo: '',
    vip: false,
    selectedCatalogId: '',
    procedures: [],
    requestNote: '',
    assignedDoctorId: '',
    outTime: '',
    reservedTime: '',
    arrivedTime: '',
  };
}

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function pushToast({ title, body, kind = 'danger', cardId = null, soundChannel = null }) {
  const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  state.alerts.unshift({ id, title, body, kind, cardId });
  if (state.alerts.length > 3) state.alerts = state.alerts.slice(0, 3);
  if (soundChannel) playSound(soundChannel, state.settings);
  renderAlerts();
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
        ${a.cardId ? `<button class="btn btn-xs btn-danger" data-action="toast-jump-card" data-card-id="${esc(a.cardId)}" data-toast-id="${esc(a.id)}">확인하기</button>` : ''}
        <button class="btn btn-xs" data-action="dismiss-toast" data-toast-id="${esc(a.id)}">닫기</button>
      </div>
    </div>
  `
    )
    .join('');
}

function openModal(html) {
  const backdrop = document.getElementById('modal-backdrop');
  const dialog = document.getElementById('modal-dialog');
  dialog.innerHTML = html;
  backdrop.classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  document.getElementById('modal-dialog').innerHTML = '';
}

function checkAnesthesiaExpirations() {
  for (const card of state.cards) {
    if (card.status !== 'prep') continue;
    const an = getAnesthesiaStatus(card, state.simMinutes);
    if (an.state === 'expired' && !card.anesthesia.expiredAlerted) {
      card.anesthesia.expiredAlerted = true;
      pushToast({
        title: '마취 시간 만료',
        body: `#${card.chartNo} ${card.name} (${card.bed || '베드 미정'}) · ${card.anesthesia.durationMin}분 경과 — 즉시 제거 확인 필요`,
        kind: 'danger',
        cardId: card.id,
        soundChannel: 'anesthesia',
      });
    }
  }
}

function render() {
  saveState(state);

  // Header sync
  document.getElementById('app-version').textContent = APP_VERSION;
  document.getElementById('sim-clock').textContent = fmtMin(state.simMinutes);
  document.getElementById('role-switcher').value = state.currentRole;

  document.querySelectorAll('.sound-chip').forEach((btn) => {
    const ch = btn.dataset.sound;
    const on = Boolean(state.settings.sounds[ch]);
    btn.classList.toggle('on', on);
    btn.querySelector('.sound-state').textContent = on ? 'ON' : 'OFF';
  });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.page === state.page);
  });

  const unreadBar = document.getElementById('unread-chat-bar');
  if (state.chat.unreadCount > 0 && state.page !== 'ops') {
    unreadBar.classList.remove('hidden');
    document.getElementById('unread-chat-text').textContent = `지점 채팅에 확인하지 않은 메시지 ${state.chat.unreadCount}건이 있습니다.`;
  } else {
    unreadBar.classList.add('hidden');
  }

  const main = document.getElementById('app-main');
  if (state.page === 'ops') main.innerHTML = renderOpsView(state, draft);
  else if (state.page === 'rooms') main.innerHTML = renderRoomsView(state);
  else if (state.page === 'records') main.innerHTML = renderRecordsView(state);
  else if (state.page === 'analytics') main.innerHTML = renderAnalyticsView(state);
  else if (state.page === 'leave') main.innerHTML = renderLeaveView(state);
  else if (state.page === 'mypage') main.innerHTML = renderMyPageView(state);

  renderAlerts();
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

// 카드에 등록된 시술 또는 등록 폼의 시술을 찾음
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

  if (state.ui.editingCardId) {
    const target = state.cards.find((c) => c.id === state.ui.editingCardId);
    if (target) {
      target.name = name;
      target.chartNo = chartNo;
      target.tags = draft.vip ? ['★'] : [];
      target.procedures = structuredClone(draft.procedures);
      target.requestNote = draft.requestNote.trim();
      target.assignedDoctorId = draft.assignedDoctorId;
      target.outTime = draft.outTime;
    }
    state.ui.editingCardId = null;
    draft = createEmptyDraft();
    pushToast({ title: '수정 완료', body: `#${chartNo} ${name} 카드가 수정되었습니다.`, kind: 'info' });
    render();
    return;
  }

  const startStage = state.settings.includeReceptionFlow && draft.arrivedTime ? 'reception' : 'desk';
  const newCard = {
    id: `c-${Date.now()}`,
    chartNo,
    name,
    tags: draft.vip ? ['★'] : [],
    status: startStage,
    partOrder: '관리 후 간호',
    combineCard: true,
    requestNote: draft.requestNote.trim(),
    outTime: draft.outTime,
    assignedDoctorId: draft.assignedDoctorId,
    bed: '',
    room: '',
    prepChecks: { cleansed: false, medReady: false, consentSigned: false },
    anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
    procedures: structuredClone(draft.procedures),
    registrar: state.currentUserName,
    timestamps: {
      reservedMin: parseTimeStr(draft.reservedTime) ?? state.simMinutes,
      arrivedMin: parseTimeStr(draft.arrivedTime) ?? state.simMinutes,
      registeredMin: state.simMinutes,
    },
    completedMemo: '',
    aftercareChecks: { soothing: false, prescription: false, smsSent: false },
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

function exportAnalyticsCsv() {
  const header = ['차트번호', '고객명', '상태', '총체류(분)', '케어(분)', '대기(분)', '방치/지연(분)', '등록시각', '콜시각', '시술시작', '완료시각'];
  const rows = state.cards
    .filter((c) => c.status !== 'cancelled')
    .map((c) => {
      const wf = getCardWaterfall(c, state.simMinutes, state.settings.slaCallToStartMin);
      return [
        c.chartNo,
        c.name,
        getStatusLabel(c.status),
        wf.totalMin,
        wf.careMin,
        wf.waitMin,
        wf.neglectMin,
        fmtMin(c.timestamps?.registeredMin),
        fmtMin(c.timestamps?.calledMin),
        fmtMin(c.timestamps?.procStartMin),
        fmtMin(c.timestamps?.completedMin),
      ].join(',');
    });
  const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `clinic-ops-analytics-${state.ui.recordDate}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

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

  switch (action) {
    case 'toggle-reg-collapse':
      state.ui.regCollapsed = !state.ui.regCollapsed;
      render();
      break;
    case 'toggle-chat-collapse':
      state.ui.chatCollapsed = !state.ui.chatCollapsed;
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
        state.ui.chatReplyTo = { sender: m.sender, text: m.text };
        render();
        document.getElementById('chat-input')?.focus();
      }
      break;
    }
    case 'cancel-reply':
      state.ui.chatReplyTo = null;
      render();
      break;
    case 'new-chat-room': {
      const roomName = window.prompt('새 채팅방 이름을 입력하세요 (예: 2층 레이저팀)');
      if (roomName && roomName.trim()) {
        const id = `room-${Date.now()}`;
        state.chat.rooms.push({ id, name: roomName.trim() });
        state.chat.activeRoomId = id;
        render();
      }
      break;
    }
    case 'add-draft-proc': {
      const cat = PROCEDURE_CATALOG.find((c) => c.id === el.dataset.catId);
      const opt = cat?.options.find((o) => o.id === el.dataset.optId);
      if (cat && opt) {
        draft.procedures.push({
          uid: `p-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          catalogId: cat.id,
          optionId: opt.id,
          name: cat.name,
          optionLabel: opt.label,
          part: cat.part,
          points: opt.points,
          needsDoctor: cat.needsDoctor,
          sleep: false,
          memo: '',
          done: false,
        });
        render();
      }
      break;
    }
    case 'remove-draft-proc':
      draft.procedures.splice(Number(el.dataset.idx), 1);
      render();
      break;
    case 'resolve-proc': {
      const proc = findProcByUid(el);
      if (proc && resolveProcedure(proc, el.dataset.optId)) render();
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
      draft = {
        name: card.name,
        chartNo: card.chartNo,
        vip: card.tags?.includes('★'),
        selectedCatalogId: '',
        procedures: structuredClone(card.procedures),
        requestNote: card.requestNote || '',
        assignedDoctorId: card.assignedDoctorId || '',
        outTime: card.outTime || '',
        reservedTime: card.timestamps?.reservedMin != null ? fmtMin(card.timestamps.reservedMin) : '',
        arrivedTime: card.timestamps?.arrivedMin != null ? fmtMin(card.timestamps.arrivedMin) : '',
      };
      render();
      break;
    case 'open-vegas-paste':
      openModal(`
        <div class="modal-head">
          <div class="modal-title">VegaS 차트 텍스트 복붙 자동 입력</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="margin:0 0 8px;font-size:12.5px;color:var(--ink-secondary);">
          VegaS Progress Note 텍스트를 붙여 넣으면 차트번호·시술 항목·아웃타임을 자동으로 채웁니다.
        </p>
        <textarea id="vegas-paste-area" class="textarea" rows="6" placeholder="예시:&#10;No.2001 ★ 3시30분까지 나가보셔야 함!&#10;1. 슈링크 유니버스 300샷&#10;2. 주름보톡스 2부위&#10;3. 라라필 1회"></textarea>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:10px;">
          <button class="btn" data-action="fill-vegas-sample">예시 채우기</button>
          <button class="btn btn-primary" data-action="apply-vegas-paste">자동 파싱 적용</button>
        </div>
      `);
      break;
    case 'fill-vegas-sample': {
      const area = document.getElementById('vegas-paste-area');
      if (area) {
        area.value = 'No.2001 ★ 15:30까지 나가보셔야 함!\n1. 슈링크 유니버스 300샷\n2. 주름보톡스 2부위 (미간, 이마)\n3. 라라필 1회';
      }
      break;
    }
    case 'apply-vegas-paste': {
      const raw = document.getElementById('vegas-paste-area')?.value || '';
      const parsed = parseVegasClipboardText(raw);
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
        title: checkCount ? `VegaS 입력 · 확인 필요 ${checkCount}건` : 'VegaS 파싱 완료',
        body: checkCount
          ? `시술 ${parsed.procedures.length}건 중 ${checkCount}건은 직접 골라 주세요. 고르기 전에는 포인트에 넣지 않습니다.`
          : `시술 ${parsed.procedures.length}건이 등록 폼에 자동 입력되었습니다.`,
        kind: checkCount ? 'danger' : 'info',
      });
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
    case 'confirm-cleansing':
      if (!card) break;
      card.prepChecks.cleansed = true;
      card.timestamps.cleansedMin = state.simMinutes;
      card.timestamps.prepStartMin = state.simMinutes;
      card.status = 'prep';
      state.ui.activeStage = 'prep';
      pushToast({ title: '세안 확인 → 준비중', body: `#${card.chartNo} ${card.name}님이 준비중으로 이동했습니다.`, kind: 'info' });
      render();
      break;
    case 'toggle-prep-check':
      if (!card) break;
      card.prepChecks[el.dataset.key] = !card.prepChecks[el.dataset.key];
      render();
      break;
    case 'toggle-aftercare-check':
      if (!card) break;
      card.aftercareChecks[el.dataset.key] = !card.aftercareChecks[el.dataset.key];
      render();
      break;
    case 'flip-order':
      if (!card) break;
      card.partOrder = card.partOrder === '간호 후 관리' ? '관리 후 간호' : '간호 후 관리';
      render();
      break;
    case 'start-anesthesia':
      if (!card) break;
      card.anesthesia = {
        active: true,
        durationMin: Number(el.dataset.min) || 20,
        startMin: state.simMinutes,
        removedMin: null,
        expiredAlerted: false,
      };
      render();
      break;
    case 'remove-anesthesia':
      if (!card) break;
      card.anesthesia.active = false;
      card.anesthesia.removedMin = state.simMinutes;
      render();
      break;
    case 'open-anesthesia-modal':
      if (!card) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} — 마취 타이머 설정</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="modal-anest-min" type="number" min="5" max="60" class="input num" value="${card.anesthesia.durationMin || 20}" />
          <span style="white-space:nowrap;">분</span>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="clear-anesthesia" data-card-id="${esc(card.id)}">타이머 해제</button>
          <button class="btn btn-primary" data-action="save-anesthesia-modal" data-card-id="${esc(card.id)}">시작 / 저장</button>
        </div>
      `);
      break;
    case 'clear-anesthesia':
      if (!card) break;
      card.anesthesia = { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false };
      closeModal();
      render();
      break;
    case 'save-anesthesia-modal': {
      if (!card) break;
      const mins = Math.max(1, Number(document.getElementById('modal-anest-min')?.value) || 20);
      card.anesthesia = {
        active: true,
        durationMin: mins,
        startMin: card.anesthesia.active && card.anesthesia.startMin != null ? card.anesthesia.startMin : state.simMinutes,
        removedMin: null,
        expiredAlerted: false,
      };
      closeModal();
      checkAnesthesiaExpirations();
      render();
      break;
    }
    case 'open-room-modal':
      if (!card) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} — 베드 · 시술실 배정</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <div class="field-label"><span>베드</span></div>
            <input id="modal-bed" class="input" placeholder="예: 관5" value="${esc(card.bed)}" />
          </div>
          <div>
            <div class="field-label"><span>시술실 (원장 콜 필수)</span></div>
            <input id="modal-room" class="input" placeholder="예: 레4, 시1" value="${esc(card.room)}" />
          </div>
        </div>
        <div class="chip-grid" style="margin-top:10px;">
          ${ROOMS.map((r) => `<button type="button" class="chip" data-action="quick-pick-room" data-room="${esc(r.id)}">${esc(r.id)}</button>`).join('')}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="save-room-modal" data-card-id="${esc(card.id)}">저장</button>
        </div>
      `);
      break;
    case 'quick-pick-room': {
      const inp = document.getElementById('modal-room');
      if (inp) inp.value = el.dataset.room;
      break;
    }
    case 'save-room-modal':
      if (!card) break;
      card.bed = (document.getElementById('modal-bed')?.value || '').trim();
      card.room = (document.getElementById('modal-room')?.value || '').trim();
      closeModal();
      render();
      break;
    case 'open-outtime-modal':
      if (!card) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">아웃타임 (희망 퇴실 시간) — #${esc(card.chartNo)} ${esc(card.name)}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <input id="modal-outtime" type="time" class="input num" value="${esc(card.outTime)}" />
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="clear-outtime" data-card-id="${esc(card.id)}">삭제</button>
          <button class="btn btn-primary" data-action="save-outtime" data-card-id="${esc(card.id)}">저장</button>
        </div>
      `);
      break;
    case 'clear-outtime':
      if (!card) break;
      card.outTime = '';
      closeModal();
      render();
      break;
    case 'save-outtime':
      if (!card) break;
      card.outTime = document.getElementById('modal-outtime')?.value || '';
      closeModal();
      render();
      break;
    case 'open-assign-doc-modal':
    case 'open-change-doc-modal': {
      if (!card) break;
      const isChange = action === 'open-change-doc-modal';
      const busyIds = new Set(state.cards.filter((c) => c.status === 'in_progress' && c.id !== card.id).map((c) => c.assignedDoctorId));
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${isChange ? '담당 원장 변경' : '지정 원장 선택'}</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <p style="font-size:12px;color:var(--ink-secondary);margin:0 0 10px;">
          ${isChange ? '시작 시각은 유지되며, 다른 시술을 진행 중인 원장에게는 변경할 수 없습니다.' : '점심 중인 원장은 노란색으로 표시됩니다.'}
        </p>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${state.doctors
            .map((d) => {
              const lunch = isDoctorOnLunch(d, state.simMinutes);
              const busy = busyIds.has(d.id);
              const disabled = isChange && busy;
              return `
                <button class="btn ${card.assignedDoctorId === d.id ? 'btn-primary' : ''}" ${disabled ? 'disabled' : ''}
                  data-action="apply-doc-assign" data-card-id="${esc(card.id)}" data-doc-id="${esc(d.id)}">
                  ${esc(d.name)} ${lunch ? '(점심중)' : ''} ${busy ? '(다른 시술 진행중)' : ''}
                </button>
              `;
            })
            .join('')}
        </div>
      `);
      break;
    }
    case 'apply-doc-assign':
      if (!card) break;
      card.assignedDoctorId = el.dataset.docId;
      closeModal();
      render();
      break;
    case 'open-lunch-modal': {
      const doc = getDoctorById(state.doctors, el.dataset.docId);
      if (!doc) break;
      openModal(`
        <div class="modal-head">
          <div class="modal-title">${esc(doc.name)} 점심시간 설정</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <div class="field-label"><span>시작</span></div>
            <input id="modal-lunch-start" type="time" class="input num" value="${esc(doc.lunchStart)}" />
          </div>
          <div>
            <div class="field-label"><span>종료</span></div>
            <input id="modal-lunch-end" type="time" class="input num" value="${esc(doc.lunchEnd)}" />
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="save-lunch-modal" data-doc-id="${esc(doc.id)}">저장</button>
        </div>
      `);
      break;
    }
    case 'save-lunch-modal': {
      const doc = getDoctorById(state.doctors, el.dataset.docId);
      if (doc) {
        doc.lunchStart = document.getElementById('modal-lunch-start')?.value || '';
        doc.lunchEnd = document.getElementById('modal-lunch-end')?.value || '';
      }
      closeModal();
      render();
      break;
    }
    case 'call-doctor':
      if (!card || !card.room) break;
      if (card.anesthesia.active && card.anesthesia.removedMin === null) {
        card.anesthesia.active = false;
        card.anesthesia.removedMin = state.simMinutes;
      }
      card.status = 'waiting';
      card.timestamps.calledMin = state.simMinutes;
      state.ui.activeStage = 'waiting';
      pushToast({
        title: `원장님 콜 · ${card.room}`,
        body: `#${card.chartNo} ${card.name}님 준비 완료 (${card.procedures.map((p) => p.name).join(', ')})`,
        kind: 'call',
        cardId: card.id,
        soundChannel: 'call',
      });
      render();
      break;
    case 'pick-waiting-doc':
      if (!card) break;
      card.assignedDoctorId = el.dataset.docId;
      render();
      break;
    case 'start-procedure': {
      if (!card || !card.assignedDoctorId) break;
      // 기존 핵심 규칙: 같은 원장이 다른 시술을 시작하면 이전 진행중 시술 자동 완료!
      const prevCards = state.cards.filter(
        (c) => c.status === 'in_progress' && c.assignedDoctorId === card.assignedDoctorId && c.id !== card.id
      );
      for (const prev of prevCards) {
        prev.timestamps.procEndMin = state.simMinutes;
        prev.timestamps.aftercareStartMin = state.simMinutes;
        prev.procedures.forEach((p) => {
          if (p.needsDoctor) p.done = true;
        });
        prev.status = 'aftercare';
      }
      card.status = 'in_progress';
      card.timestamps.procStartMin = state.simMinutes;
      state.ui.activeStage = 'in_progress';
      if (prevCards.length) {
        pushToast({
          title: '이전 시술 자동 후관리 전환',
          body: `동일 원장님의 이전 시술(${prevCards.map((x) => `#${x.chartNo}`).join(', ')})이 자동 완료되어 후관리로 이동했습니다.`,
          kind: 'info',
        });
      }
      render();
      break;
    }
    case 'finish-to-aftercare':
      if (!card) break;
      card.timestamps.procEndMin = state.simMinutes;
      card.timestamps.aftercareStartMin = state.simMinutes;
      card.procedures.forEach((p) => {
        if (p.needsDoctor) p.done = true;
      });
      card.status = 'aftercare';
      state.ui.activeStage = 'aftercare';
      pushToast({ title: '시술 완료 → 후관리 알림', body: `#${card.chartNo} ${card.name}님 후관리·귀가 안내 부탁드립니다.`, kind: 'info' });
      render();
      break;
    case 'complete-esthetic-only':
    case 'complete-now':
      if (!card) break;
      card.procedures.forEach((p) => (p.done = true));
      if (!card.timestamps.procEndMin && card.timestamps.procStartMin) card.timestamps.procEndMin = state.simMinutes;
      card.timestamps.completedMin = state.simMinutes;
      card.status = 'completed';
      state.ui.activeStage = 'completed';
      render();
      break;
    case 'move-stage':
      if (!card) break;
      card.status = el.dataset.to;
      state.ui.activeStage = el.dataset.to;
      render();
      break;
    case 'cancel-card':
      if (!card) break;
      card.status = 'cancelled';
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
        <textarea id="modal-comp-memo" class="textarea" rows="3" placeholder="시술 특이사항·후속 안내 기록">${esc(card.completedMemo)}</textarea>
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
    case 'dismiss-toast':
      state.alerts = state.alerts.filter((a) => a.id !== el.dataset.toastId);
      renderAlerts();
      break;
    case 'toast-jump-card': {
      state.alerts = state.alerts.filter((a) => a.id !== el.dataset.toastId);
      if (card) {
        state.page = 'ops';
        state.ui.activeStage = card.status;
      }
      render();
      break;
    }
    case 'leave-role-filter':
      state.ui.leaveRoleFilter = el.dataset.role;
      render();
      break;
    case 'open-leave-modal':
      openModal(`
        <div class="modal-head">
          <div class="modal-title">내 연차 사용 신청 (${esc(state.currentUserName)})</div>
          <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <div class="field-label"><span>사용 날짜</span></div>
            <input id="modal-leave-date" type="date" class="input num" value="2026-12-31" />
          </div>
          <div>
            <div class="field-label"><span>일수</span></div>
            <select id="modal-leave-days" class="select">
              <option value="1">연차 (1일)</option>
              <option value="0.5">반차 (0.5일)</option>
            </select>
          </div>
        </div>
        <div style="margin-top:10px;">
          <div class="field-label"><span>사유 (선택)</span></div>
          <input id="modal-leave-reason" class="input" placeholder="예: 개인 휴가" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px;">
          <button class="btn" data-action="close-modal">취소</button>
          <button class="btn btn-primary" data-action="submit-leave">신청 완료</button>
        </div>
      `);
      break;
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
    case 'export-analytics-csv':
      exportAnalyticsCsv();
      break;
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
  if (el.dataset.draft && el.type !== 'checkbox' && el.tagName !== 'SELECT') {
    draft[el.dataset.draft] = el.value;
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
    const roleMap = {
      원장: { name: '원장 A', docId: 'doc-1' },
      상담실장: { name: '실장 1', docId: '' },
      코디팀: { name: '코디 1', docId: '' },
      간호팀: { name: '간호 1', docId: '' },
      관리팀: { name: '관리 1', docId: '' },
    };
    state.currentRole = el.value;
    state.currentUserName = roleMap[el.value]?.name || el.value;
    state.currentDoctorId = roleMap[el.value]?.docId || '';
    render();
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
    if (proc && resolveProcedure(proc, optId, catId)) render();
    return;
  }
  if (el.dataset.action === 'toggle-draft-proc-sleep') {
    const idx = Number(el.dataset.idx);
    if (draft.procedures[idx]) draft.procedures[idx].sleep = el.checked;
    return;
  }
  if (el.dataset.action === 'change-chat-room') {
    state.chat.activeRoomId = el.value;
    render();
    return;
  }
  if (el.dataset.action === 'select-part') {
    state.ui.partFilter = el.value;
    render();
    return;
  }
  if (el.dataset.action === 'toggle-my-only') {
    state.ui.myOnly = el.checked;
    render();
    return;
  }
  if (el.dataset.action === 'toggle-reception-flow') {
    state.settings.includeReceptionFlow = el.checked;
    render();
    return;
  }
  if (el.dataset.action === 'record-date') {
    state.ui.recordDate = el.value;
    render();
    return;
  }
  if (el.dataset.setting) {
    state.settings[el.dataset.setting] = Math.max(1, Number(el.value) || 3);
    render();
  }
});

// Enter to send chat
document.addEventListener('keydown', (e) => {
  if (e.target?.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
  if (e.key === 'Escape') closeModal();
});

// Header simulator buttons
document.getElementById('btn-time-plus5')?.addEventListener('click', () => advanceTime(5));
document.getElementById('btn-trigger-expiry')?.addEventListener('click', () => {
  const prepAnest = state.cards.find((c) => c.status === 'prep' && c.anesthesia.active);
  if (prepAnest) {
    const endMin = prepAnest.anesthesia.startMin + prepAnest.anesthesia.durationMin;
    if (state.simMinutes < endMin) state.simMinutes = endMin;
    prepAnest.anesthesia.expiredAlerted = false;
    checkAnesthesiaExpirations();
    render();
  } else {
    pushToast({
      title: '마취 시간 만료 (테스트)',
      body: '관5 베드 마취 20분 종료 — 즉시 제거 확인 필요',
      kind: 'danger',
      soundChannel: 'anesthesia',
    });
  }
});

document.getElementById('btn-jump-chat')?.addEventListener('click', () => {
  state.page = 'ops';
  state.ui.chatCollapsed = false;
  state.chat.unreadCount = 0;
  render();
});

document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
  if (e.target.id === 'modal-backdrop') closeModal();
});

// Version check (offline-safe, per webapp deploy rules)
async function checkForUpdate() {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data?.version && data.version !== APP_VERSION) {
      document.getElementById('update-banner')?.classList.remove('hidden');
    }
  } catch {
    // silently ignore offline/file errors
  }
}
// 파일을 추가하면 여기에도 넣어야 업데이트 때 함께 새로 받음
const APP_FILES = ['./', './index.html', './styles.css', './manifest.webmanifest', ...['app', 'data', 'state', 'ui-analytics', 'ui-board', 'ui-pages'].map((n) => `./js/${n}.js`)];

document.getElementById('btn-apply-update')?.addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  // 브라우저가 최대 10분 보관한 옛 파일을 새 파일로 바꾼 뒤 새로고침
  await Promise.allSettled(APP_FILES.map((f) => fetch(f, { cache: 'reload' }).then((r) => r.blob())));
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('clinic-ops:')).map((k) => caches.delete(k)));
  }
  window.location.reload();
});

render();
checkForUpdate();

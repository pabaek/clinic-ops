import { PROCEDURE_CATALOG, PRECAUTIONS } from './data.js';
import {
  fmtMin,
  getAnesthesiaStatus,
  getCallDelayMin,
  getCardPartType,
  CUSTOM_KINDS,
  countNeedsCheck,
  getCardPoints,
  getDoctorById,
  getOuttimeRemainMin,
  isDoctorOnLunch,
} from './state.js';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderOpsView(state, draft) {
  const gridCls = [
    'ops-grid',
    state.ui.regCollapsed ? 'reg-collapsed' : '',
    state.ui.chatCollapsed ? 'chat-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div class="${gridCls}">
      ${renderChatPanel(state)}
      ${renderRegPanel(state, draft)}
      ${renderBoardPanel(state)}
    </div>
  `;
}

function renderChatPanel(state) {
  if (state.ui.chatCollapsed) {
    return `
      <aside class="panel collapsed-rail" data-action="toggle-chat-collapse" title="직원 채팅 펼치기">
        <button class="btn btn-xs btn-ghost">»</button>
        <span>직원 채팅</span>
      </aside>
    `;
  }

  const rooms = state.chat.rooms;
  const activeId = state.chat.activeRoomId;
  const q = (state.ui.chatSearch || '').trim().toLowerCase();
  const msgs = state.chat.messages.filter(
    (m) => m.roomId === activeId && (!q || m.text.toLowerCase().includes(q) || m.sender.toLowerCase().includes(q))
  );

  const colors = [
    { key: 'white', hex: '#F8FAFC', label: '기본' },
    { key: 'yellow', hex: '#FEF08A', label: '강조' },
    { key: 'green', hex: '#BBF7D0', label: '관리팀' },
    { key: 'blue', hex: '#BFDBFE', label: '간호/원장' },
    { key: 'pink', hex: '#FBCFE8', label: '긴급/처방' },
  ];

  return `
    <aside class="panel chat-panel" id="chat-panel">
      <div class="panel-header">
        <div class="panel-title">직원 채팅 <span class="badge badge-green">연결됨</span></div>
        <button class="btn btn-xs btn-ghost" data-action="toggle-chat-collapse" title="접기">«</button>
      </div>
      <div class="chat-toolbar">
        <div class="chat-row">
          <select class="select" data-action="change-chat-room">
            ${rooms.map((r) => `<option value="${esc(r.id)}" ${r.id === activeId ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
          </select>
          <button class="btn btn-sm" data-action="new-chat-room" style="white-space:nowrap">+ 새 방</button>
        </div>
        <input class="input" placeholder="대화 내용·발신자 검색" value="${esc(state.ui.chatSearch)}" data-action="chat-search" />
      </div>

      <div class="chat-messages" id="chat-messages">
        ${
          msgs.length === 0
            ? `<div style="color:var(--ink-muted);text-align:center;padding:24px 0;font-size:12px;">표시할 메시지가 없습니다.</div>`
            : msgs
                .map(
                  (m) => `
                <div class="chat-msg">
                  <div class="chat-msg-head">
                    <span class="chat-sender">${esc(m.sender)}</span>
                    <span class="chat-role-badge">${esc(m.role)}</span>
                    <span class="chat-time num">${esc(m.time)}</span>
                  </div>
                  <div class="chat-bubble bg-${esc(m.bg || 'white')}">
                    ${
                      m.replyTo
                        ? `<div class="chat-quote"><strong>${esc(m.replyTo.sender)}에게 답장</strong><br/>${esc(m.replyTo.text)}</div>`
                        : ''
                    }
                    ${esc(m.text)}
                  </div>
                  <div class="chat-actions">
                    <button data-action="reply-chat" data-msg-id="${esc(m.id)}">답장</button>
                  </div>
                </div>
              `
                )
                .join('')
        }
      </div>

      <div class="chat-composer">
        ${
          state.ui.chatReplyTo
            ? `<div class="chat-quote" style="display:flex;justify-content:space-between;align-items:center;">
                 <span><strong>${esc(state.ui.chatReplyTo.sender)}</strong>에게 답장 중</span>
                 <button class="btn btn-xs btn-ghost" data-action="cancel-reply">취소</button>
               </div>`
            : ''
        }
        <div class="color-palette" title="메시지 배경색 선택">
          ${colors
            .map(
              (c) => `
            <button type="button" class="color-dot ${state.ui.chatBg === c.key ? 'selected' : ''}"
              style="background:${c.hex}" title="${c.label}"
              data-action="pick-chat-bg" data-bg="${c.key}"></button>
          `
            )
            .join('')}
        </div>
        <div class="chat-row">
          <textarea id="chat-input" class="textarea" rows="2" placeholder="메시지 입력 (Enter 전송 · Shift+Enter 줄바꿈)"></textarea>
          <button class="btn btn-primary" data-action="send-chat" style="height:54px;">전송</button>
        </div>
      </div>
    </aside>
  `;
}

function renderRegPanel(state, draft) {
  if (state.ui.regCollapsed) {
    return `
      <section class="panel collapsed-rail" data-action="toggle-reg-collapse" title="시술 등록 펼치기">
        <button class="btn btn-xs btn-ghost">»</button>
        <span>+ 시술 등록</span>
      </section>
    `;
  }

  const isEdit = Boolean(state.ui.editingCardId);
  const selectedCat = PROCEDURE_CATALOG.find((c) => c.id === draft.selectedCatalogId);
  const groupedCats = PROCEDURE_CATALOG.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});

  const totalP = Math.round(draft.procedures.reduce((s, p) => s + (Number(p.points) || 0), 0) * 100) / 100;

  return `
    <section class="panel reg-panel">
      <div class="panel-header">
        <div class="panel-title">${isEdit ? '시술 등록 수정' : '+ 시술 등록'}</div>
        <div style="display:flex;gap:4px;">
          <button class="btn btn-xs" data-action="open-vegas-paste" title="VegaS 차트 텍스트 붙여넣기로 자동 입력">VegaS 복붙</button>
          <button class="btn btn-xs btn-ghost" data-action="toggle-reg-collapse">숨기기</button>
        </div>
      </div>

      <div class="reg-body">
        <div>
          <div class="field-label">
            <span>고객 성함 / 차트번호<span class="req">*</span></span>
            <label style="font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
              <input type="checkbox" data-draft="vip" ${draft.vip ? 'checked' : ''} /> ★ VIP/주의
            </label>
          </div>
          <div style="display:grid;grid-template-columns:1.3fr 0.9fr;gap:6px;">
            <input class="input" placeholder="예: 고객 2001" value="${esc(draft.name)}" data-draft="name" />
            <input class="input num" placeholder="차트번호" value="${esc(draft.chartNo)}" data-draft="chartNo" />
          </div>
        </div>

        <div>
          <div class="field-label">
            <span>시술 추가<span class="req">*</span></span>
            <span class="badge badge-slate num">합계 ${totalP}P${countNeedsCheck(draft.procedures) ? ` · 확인 필요 ${countNeedsCheck(draft.procedures)}건` : ''}</span>
          </div>
          <select class="select" data-draft="selectedCatalogId">
            <option value="">시술 선택...</option>
            ${Object.entries(groupedCats)
              .map(
                ([cat, items]) => `
              <optgroup label="${esc(cat)}">
                ${items
                  .map(
                    (it) => `<option value="${esc(it.id)}" ${draft.selectedCatalogId === it.id ? 'selected' : ''}>[${it.part}] ${esc(it.name)}</option>`
                  )
                  .join('')}
              </optgroup>
            `
              )
              .join('')}
          </select>

          ${
            selectedCat
              ? `<div class="chip-grid">
                  ${selectedCat.options
                    .map(
                      (o) => `
                    <button type="button" class="chip" data-action="add-draft-proc"
                      data-cat-id="${esc(selectedCat.id)}" data-opt-id="${esc(o.id)}">
                      + ${esc(o.label)} · ${o.points}P
                    </button>
                  `
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div class="selected-proc-list">
            ${draft.procedures
              .map(
                (p, idx) => `
              <div class="selected-proc-item">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <div>
                    <span class="badge ${partBadge(p.part)}">${p.part}</span>
                    <strong>${esc(p.name)}</strong> (${esc(p.optionLabel)} · <span class="num">${p.needsCheck || p.noPoints ? '포인트 미정' : `${p.points}P`}</span>)
                  </div>
                  <button class="btn btn-xs btn-ghost" data-action="remove-draft-proc" data-idx="${idx}">✕</button>
                </div>
                ${renderNeedsCheck(p)}
                <div style="display:flex;gap:6px;margin-top:6px;align-items:center;">
                  <input class="input" style="padding:4px 7px;font-size:11.5px;" placeholder="시술 메모 (부위·특이사항)"
                    value="${esc(p.memo)}" data-action="edit-draft-proc-memo" data-idx="${idx}" />
                  <label style="white-space:nowrap;font-size:11.5px;display:inline-flex;align-items:center;gap:3px;">
                    <input type="checkbox" ${p.sleep ? 'checked' : ''} data-action="toggle-draft-proc-sleep" data-idx="${idx}" /> 수면
                  </label>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div>
          <div class="field-label"><span>고객 요청사항</span></div>
          <textarea class="textarea" rows="2" placeholder="카드 노란 박스에 표시될 요청사항" data-draft="requestNote">${esc(draft.requestNote)}</textarea>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <div class="field-label"><span>지정 원장</span></div>
            <select class="select" data-draft="assignedDoctorId">
              <option value="">미지정</option>
              ${state.doctors
                .map((d) => {
                  const lunch = isDoctorOnLunch(d, state.simMinutes) ? ' (점심중)' : '';
                  return `<option value="${esc(d.id)}" ${draft.assignedDoctorId === d.id ? 'selected' : ''}>${esc(d.name)}${lunch}</option>`;
                })
                .join('')}
            </select>
          </div>
          <div>
            <div class="field-label"><span>아웃타임 (희망 퇴실)</span></div>
            <input type="time" class="input num" value="${esc(draft.outTime)}" data-draft="outTime" />
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <div class="field-label"><span>예약 시각 (선택)</span></div>
            <input type="time" class="input num" value="${esc(draft.reservedTime)}" data-draft="reservedTime" />
          </div>
          <div>
            <div class="field-label"><span>내원 시각 (선택)</span></div>
            <input type="time" class="input num" value="${esc(draft.arrivedTime)}" data-draft="arrivedTime" />
          </div>
        </div>

        <div style="display:flex;gap:6px;margin-top:2px;">
          ${isEdit ? `<button class="btn" data-action="cancel-edit-card">취소</button>` : ''}
          <button class="btn btn-primary btn-block" data-action="submit-card">
            ${isEdit ? '수정 저장' : '+ 시술 등록'}
          </button>
        </div>
      </div>
    </section>
  `;
}

function renderBoardPanel(state) {
  const busyDoctorIds = new Set(
    state.cards.filter((c) => c.status === 'in_progress' && c.assignedDoctorId).map((c) => c.assignedDoctorId)
  );

  const stages = [
    ...(state.settings.includeReceptionFlow ? [{ id: 'reception', label: '접수·상담' }] : []),
    { id: 'desk', label: '업무방' },
    { id: 'prep', label: '준비중' },
    { id: 'waiting', label: '시술대기' },
    { id: 'in_progress', label: '진행중' },
    { id: 'aftercare', label: '후관리' },
    { id: 'completed', label: '완료' },
    { id: 'cancelled', label: '취소' },
  ];

  // Filter cards by part, search, myOnly
  const q = (state.ui.searchQuery || '').trim().toLowerCase();
  const baseFilter = (card) => {
    if (state.ui.partFilter === '간호' && !card.procedures.some((p) => p.part === '간호' || p.part === '미정')) return false;
    if (state.ui.partFilter === '관리' && !card.procedures.some((p) => p.part === '관리' || p.part === '미정')) return false;
    if (state.ui.myOnly && state.currentRole === '원장' && card.assignedDoctorId !== state.currentDoctorId) return false;
    if (q) {
      const hay = `${card.chartNo} ${card.name} ${card.bed} ${card.room} ${card.requestNote} ${card.procedures.map((p) => p.name + p.optionLabel).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const countByStage = {};
  const alertByStage = {};
  for (const s of stages) {
    const list = state.cards.filter((c) => c.status === s.id && baseFilter(c));
    countByStage[s.id] = list.length;
    alertByStage[s.id] = list.some((c) => {
      const an = getAnesthesiaStatus(c, state.simMinutes);
      const cd = getCallDelayMin(c, state.simMinutes);
      return (an.state === 'expired' && an.neglectMin >= state.settings.slaAnesthesiaNeglectMin) ||
             (c.status === 'waiting' && cd !== null && cd >= state.settings.slaCallToStartMin);
    });
  }

  let activeStage = state.ui.activeStage;
  if (!stages.some((s) => s.id === activeStage)) activeStage = 'desk';
  const stageCards = state.cards.filter((c) => c.status === activeStage && baseFilter(c));

  return `
    <section class="panel board-panel">
      <div class="doctor-bar">
        <div class="doctor-pills">
          ${state.doctors
            .map((d) => {
              const lunch = isDoctorOnLunch(d, state.simMinutes);
              const busy = busyDoctorIds.has(d.id);
              const cls = lunch ? 'on-lunch' : busy ? 'busy' : '';
              const sub = lunch ? `점심중 ${d.lunchStart}~${d.lunchEnd}` : busy ? '시술중' : `점심 ${d.lunchStart}~${d.lunchEnd}`;
              return `
                <button class="doc-pill ${cls}" data-action="open-lunch-modal" data-doc-id="${esc(d.id)}" title="클릭해 점심시간 변경">
                  <span class="status-dot"></span>
                  <strong>${esc(d.name)}</strong>
                  <span class="num" style="opacity:0.8">${esc(sub)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <label style="font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:4px;cursor:pointer;" title="접수·상담 앞단 탭을 켜거나 끕니다">
            <input type="checkbox" data-action="toggle-reception-flow" ${state.settings.includeReceptionFlow ? 'checked' : ''} /> 접수·상담 탭
          </label>
          <label style="font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" data-action="toggle-my-only" ${state.ui.myOnly ? 'checked' : ''} /> 내 시술만
          </label>
        </div>
      </div>

      <div class="board-controls">
        <div class="stage-tabs">
          ${stages
            .map(
              (s) => `
            <button class="stage-tab ${s.id === activeStage ? 'active' : ''} ${alertByStage[s.id] ? 'has-alert' : ''}"
              data-action="select-stage" data-stage="${s.id}">
              <span>${s.label}</span>
              <span class="cnt num">${countByStage[s.id] ?? 0}</span>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="part-radios">
          ${['전체', '간호', '관리']
            .map(
              (p) => `
            <label>
              <input type="radio" name="partFilter" value="${p}" ${state.ui.partFilter === p ? 'checked' : ''} data-action="select-part" />
              ${p}
            </label>
          `
            )
            .join('')}
        </div>
      </div>

      <div style="margin-top:10px;display:flex;gap:8px;align-items:center;">
        <input class="input" placeholder="고객명 · 차트번호 · 시술명 · 베드/시술실 검색"
          value="${esc(state.ui.searchQuery)}" data-action="board-search" />
        ${
          activeStage === 'completed'
            ? `<button class="btn btn-sm" style="white-space:nowrap" data-action="toggle-hide-esthetic">
                ${state.ui.hideCompletedEsthetic ? '관리 시술 표시' : '관리 단독 숨김'}
               </button>`
            : ''
        }
      </div>

      ${renderStageBody(state, activeStage, stageCards, busyDoctorIds)}
    </section>
  `;
}

function renderStageBody(state, stage, cards, busyDoctorIds) {
  if (cards.length === 0) {
    return `<div style="text-align:center;padding:42px 16px;color:var(--ink-muted);font-size:13px;">
      현재 단계에 해당하는 고객 카드가 없습니다.
    </div>`;
  }

  // 진행중: 원장별 그룹핑 (기존 규칙 그대로)
  if (stage === 'in_progress') {
    const byDoc = new Map();
    for (const c of cards) {
      const key = c.assignedDoctorId || '_none';
      if (!byDoc.has(key)) byDoc.set(key, []);
      byDoc.get(key).push(c);
    }
    return `
      <div style="margin-top:12px;">
        ${Array.from(byDoc.entries())
          .map(([docId, list]) => {
            const doc = getDoctorById(state.doctors, docId);
            return `
              <div class="doc-group">
                <div class="doc-group-head">
                  <span class="status-dot"></span>
                  <span>${esc(doc ? doc.name : '미지정')} · 진행중 ${list.length}건</span>
                </div>
                <div class="board-columns-2" style="margin-top:0;">
                  ${list.map((c) => renderCard(state, c, busyDoctorIds)).join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // 접수·상담 / 업무방 / 후관리: 2열 그리드
  if (stage === 'reception' || stage === 'desk' || stage === 'aftercare') {
    return `
      <div class="board-columns-2">
        ${cards.map((c) => renderCard(state, c, busyDoctorIds)).join('')}
      </div>
    `;
  }

  // 준비중 / 시술대기 / 완료 / 취소: 기존 3열 그룹 (간호+관리 | 관리 | 간호)
  const filtered =
    stage === 'completed' && state.ui.hideCompletedEsthetic
      ? cards.filter((c) => getCardPartType(c) !== 'esthetic')
      : cards;

  const combo = filtered.filter((c) => getCardPartType(c) === 'combo');
  const esthetic = filtered.filter((c) => getCardPartType(c) === 'esthetic');
  const nurse = filtered.filter((c) => getCardPartType(c) === 'nurse');

  const cols = [];
  if (state.ui.partFilter === '전체' || combo.length > 0) cols.push({ key: 'combo', title: '간호+관리 시술', list: combo });
  if (state.ui.partFilter !== '간호') cols.push({ key: 'esthetic', title: '관리 시술', list: esthetic });
  if (state.ui.partFilter !== '관리') cols.push({ key: 'nurse', title: '간호 시술', list: nurse });

  return `
    <div class="${cols.length === 3 ? 'board-columns-3' : 'board-columns-2'}">
      ${cols
        .map(
          (col) => `
        <div>
          <div class="col-heading ${col.key}">
            <span>${col.title} (${col.list.length}건)</span>
          </div>
          <div class="card-stack">
            ${
              col.list.length === 0
                ? `<div style="border:1px dashed var(--border-mid);border-radius:8px;padding:18px;text-align:center;color:var(--ink-muted);font-size:12px;">없음</div>`
                : col.list.map((c) => renderCard(state, c, busyDoctorIds)).join('')
            }
          </div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

function partBadge(part) {
  return part === '간호' ? 'badge-nurse' : part === '관리' ? 'badge-esthetic' : 'badge-amber';
}

// 목록에 없는 시술: 목록에서 고르거나 적힌 이름 그대로 등록
function renderUnlistedPicker(p, cardAttr) {
  const attrs = `data-uid="${esc(p.uid)}" ${cardAttr}`;
  return `
    <select class="select" style="margin-top:6px;" aria-label="목록에서 시술 고르기" data-action="resolve-proc-select" ${attrs}>
      <option value="">목록에서 고르기...</option>
      ${PROCEDURE_CATALOG.map(
        (c) => `<optgroup label="${esc(c.name)}">
          ${c.options.map((o) => `<option value="${esc(c.id)}|${esc(o.id)}">${esc(o.label)} · ${o.points}P</option>`).join('')}
        </optgroup>`
      ).join('')}
    </select>
    <div style="margin-top:6px;">목록에 없으면 이름 그대로 등록 (포인트 미정)</div>
    <div class="chip-grid">
      ${Object.entries(CUSTOM_KINDS)
        .map(([id, k]) => `<button type="button" class="chip" data-action="keep-custom-proc" data-kind="${id}" ${attrs}>${k.label}</button>`)
        .join('')}
    </div>
  `;
}

// 자동으로 정하지 못한 옵션을 직원이 바로 고르는 칸 (cardId가 없으면 등록 폼)
function renderNeedsCheck(p, cardId = '') {
  if (!p.needsCheck) return '';
  const cat = PROCEDURE_CATALOG.find((c) => c.id === p.catalogId);
  if (!cat) {
    return `
      <div class="needs-check">
        <div><strong>확인 필요</strong> · VegaS 원문: ${esc(p.sourceLine)}</div>
        ${renderUnlistedPicker(p, cardId ? `data-card-id="${esc(cardId)}"` : '')}
      </div>
    `;
  }
  return `
    <div class="needs-check">
      <div><strong>확인 필요</strong> · VegaS 원문: ${esc(p.sourceLine)}</div>
      <div class="chip-grid">
        ${(cat?.options || [])
          .map(
            (o) => `<button type="button" class="chip" data-action="resolve-proc" data-uid="${esc(p.uid)}"
              data-opt-id="${esc(o.id)}" ${cardId ? `data-card-id="${esc(cardId)}"` : ''}>${esc(o.label)} · ${o.points}P</button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderCard(state, card, busyDoctorIds) {
  const partType = getCardPartType(card);
  const doc = getDoctorById(state.doctors, card.assignedDoctorId);
  const pts = getCardPoints(card);
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const callDelay = getCallDelayMin(card, state.simMinutes);
  const outRemain = getOuttimeRemainMin(card, state.simMinutes);

  const isAnestNeglectDanger = an.state === 'expired' && an.neglectMin >= state.settings.slaAnesthesiaNeglectMin;
  const isCallDanger = card.status === 'waiting' && callDelay !== null && callDelay >= state.settings.slaCallToStartMin;
  const isOutDanger = card.status !== 'completed' && card.status !== 'cancelled' && outRemain !== null && outRemain <= state.settings.slaOuttimeWarnMin;

  const cardSlaCls = isAnestNeglectDanger || isCallDanger || (outRemain !== null && outRemain < 0 && card.status !== 'completed')
    ? 'sla-danger'
    : isOutDanger
    ? 'sla-warn'
    : '';

  const regMin = card.timestamps?.registeredMin ?? state.simMinutes;
  const waitMin = card.status === 'completed'
    ? Math.max(0, (card.timestamps.completedMin ?? regMin) - regMin)
    : Math.max(0, state.simMinutes - regMin);

  const outLabel = card.outTime
    ? `아웃 ${card.outTime}${outRemain !== null && card.status !== 'completed' ? (outRemain >= 0 ? ` (${outRemain}분 남음)` : ` (${Math.abs(outRemain)}분 초과)`) : ''}`
    : '아웃타임';

  return `
    <article class="p-card part-${partType} ${cardSlaCls}">
      <div class="card-top">
        <div class="card-top-row">
          <div class="card-id">
            <span class="chart-no num">#${esc(card.chartNo)}</span>
            ${card.tags?.includes('★') ? '<span class="vip-star">★</span>' : ''}
            <span class="cust-name">${esc(card.name)}</span>
            <span class="badge badge-slate num">${pts}P</span>
            ${countNeedsCheck(card.procedures) ? '<span class="badge badge-amber">확인 필요</span>' : ''}
          </div>
          <div style="display:flex;gap:4px;align-items:center;">
            <button class="btn btn-xs btn-ghost" data-action="open-waterfall-modal" data-card-id="${esc(card.id)}" title="고객 타임라인 상세 보기">타임라인</button>
            ${card.status !== 'cancelled' && card.status !== 'completed' ? `<button class="btn btn-xs btn-ghost" data-action="cancel-card" data-card-id="${esc(card.id)}" title="시술 취소">✕</button>` : ''}
          </div>
        </div>
        <div class="card-top-row">
          <div class="meta-row">
            <span style="color:var(--ink-secondary);font-weight:600;white-space:nowrap;">원장: ${esc(doc ? doc.name : '미지정')}</span>
            ${card.bed ? `<span class="badge badge-slate">베드 ${esc(card.bed)}</span>` : ''}
            ${card.room ? `<span class="badge badge-nurse">시술실 ${esc(card.room)}</span>` : ''}
          </div>
          <button class="outtime-btn ${card.outTime ? 'set' : ''} num" data-action="open-outtime-modal" data-card-id="${esc(card.id)}" title="희망 퇴실 시간 설정">
            ${esc(outLabel)}
          </button>
        </div>
        <div class="card-right-meta">
          <span class="num">등록 ${fmtMin(regMin)} · 경과 ${waitMin}분</span>
          ${card.timestamps?.procStartMin != null ? `<span class="num">시술시작 ${fmtMin(card.timestamps.procStartMin)}</span>` : ''}
        </div>
      </div>

      <!-- 실시간 SLA 경보 배너 -->
      ${
        an.state === 'expired'
          ? `<div class="sla-banner danger">
               <span class="num">마취 만료 +${an.neglectMin}분 방치 중 (종료 ${fmtMin(an.endMin)})</span>
               <button class="btn btn-xs btn-danger" data-action="remove-anesthesia" data-card-id="${esc(card.id)}">마취 제거 완료</button>
             </div>`
          : an.state === 'running'
          ? `<div class="sla-banner warn">
               <span class="num">마취 ${card.anesthesia.durationMin}분 진행중 · ${an.remainMin}분 남음 (${fmtMin(an.endMin)} 종료)</span>
               <button class="btn btn-xs" data-action="remove-anesthesia" data-card-id="${esc(card.id)}">조기 제거</button>
             </div>`
          : an.state === 'removed' && an.neglectMin > 0
          ? `<div class="badge badge-rose num" style="align-self:flex-start;">마취 만료 후 ${an.neglectMin}분 방치 기록됨</div>`
          : ''
      }

      ${
        card.status === 'waiting' && callDelay !== null
          ? `<div class="sla-banner ${isCallDanger ? 'danger' : 'warn'}">
               <span class="num">콜 ${fmtMin(card.timestamps.calledMin)} · 시술 대기 +${callDelay}분</span>
               <span>${isCallDanger ? 'SLA 초과' : '원장 입실 대기'}</span>
             </div>`
          : ''
      }

      ${card.requestNote ? `<div class="request-box">요청: ${esc(card.requestNote)}</div>` : ''}

      <!-- 복합시술 순서 표시 -->
      ${
        partType === 'combo'
          ? `<div class="meta-row">
               <span class="badge badge-combo">순서: ${esc(card.partOrder)}</span>
               ${
                 card.status === 'desk' || card.status === 'prep'
                   ? `<button class="btn btn-xs" data-action="flip-order" data-card-id="${esc(card.id)}">순서 변경</button>`
                   : ''
               }
             </div>`
          : ''
      }

      <!-- 준비중 단계 전용 컨트롤 (베드·시술실·약물/장비 체크·마취 타이머) -->
      ${card.status === 'prep' ? renderPrepControls(state, card, an) : ''}

      <!-- 시술 목록 -->
      <div class="proc-list">
        ${card.procedures
          .map(
            (p) => `
          <div class="proc-row">
            <div>
              <span class="badge ${partBadge(p.part)}">${p.part}</span>
              <span class="proc-name" style="${p.done ? 'text-decoration:line-through;opacity:0.55;' : ''}">${esc(p.name)}</span>
              <span class="proc-sub">(${esc(p.optionLabel)})</span>
              ${p.sleep ? '<span class="badge badge-rose">수면</span>' : ''}
              ${p.done ? '<span class="badge badge-green">완료</span>' : ''}
              ${p.memo ? `<div class="proc-sub" style="margin-top:2px;">메모: ${esc(p.memo)}</div>` : ''}
            </div>
            <span class="num" style="font-size:11px;color:var(--ink-muted);">${p.needsCheck || p.noPoints ? '포인트 미정' : `${p.points}P`}</span>
          </div>
          ${renderNeedsCheck(p, card.id)}
        `
          )
          .join('')}
      </div>

      <!-- 단계별 CTA 영역 -->
      ${renderCardFooterActions(state, card, busyDoctorIds)}
    </article>
  `;
}

function renderPrepControls(state, card, an) {
  return `
    <div style="display:flex;flex-direction:column;gap:6px;">
      <div class="prep-checks">
        <button class="prep-chip ${card.prepChecks.cleansed ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="cleansed">
          ${card.prepChecks.cleansed ? '✓' : '○'} 세안
        </button>
        <button class="prep-chip ${card.prepChecks.medReady ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="medReady">
          ${card.prepChecks.medReady ? '✓' : '○'} 약물·장비 준비
        </button>
        <button class="prep-chip ${card.prepChecks.consentSigned ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="consentSigned">
          ${card.prepChecks.consentSigned ? '✓' : '○'} 동의서
        </button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        <button class="btn btn-xs" data-action="open-room-modal" data-card-id="${esc(card.id)}">
          ${card.bed || card.room ? `베드/시술실 수정 (${esc(card.bed || '-')} / ${esc(card.room || '미정')})` : '베드 · 시술실 지정'}
        </button>
        <button class="btn btn-xs" data-action="open-assign-doc-modal" data-card-id="${esc(card.id)}">+ 원장 지정</button>
        ${
          an.state === 'none' || an.state === 'removed'
            ? `<button class="btn btn-xs" data-action="start-anesthesia" data-card-id="${esc(card.id)}" data-min="20">마취 20분</button>
               <button class="btn btn-xs" data-action="open-anesthesia-modal" data-card-id="${esc(card.id)}">마취 직접입력</button>`
            : `<button class="btn btn-xs" data-action="open-anesthesia-modal" data-card-id="${esc(card.id)}">마취 수정</button>`
        }
      </div>
      ${
        !card.room && card.procedures.some((p) => p.needsDoctor && !p.done)
          ? `<div style="background:#FFF7ED;border:1px solid #FDBA74;color:#9A3412;border-radius:6px;padding:5px 8px;font-size:11.5px;font-weight:600;">
               시술실을 지정하면 원장님 콜이 활성화됩니다.
             </div>`
          : ''
      }
    </div>
  `;
}

function renderCardFooterActions(state, card, busyDoctorIds) {
  if (card.status === 'reception') {
    return `
      <div class="card-actions">
        <button class="btn btn-sm" data-action="edit-card" data-card-id="${esc(card.id)}">내용 수정</button>
        <button class="btn btn-sm btn-primary" data-action="move-stage" data-card-id="${esc(card.id)}" data-to="desk">상담·수납 완료 → 업무방</button>
      </div>
    `;
  }

  if (card.status === 'desk') {
    return `
      <div class="card-actions">
        <button class="btn btn-sm" data-action="edit-card" data-card-id="${esc(card.id)}">시술 수정</button>
        <button class="btn btn-sm btn-orange" data-action="confirm-cleansing" data-card-id="${esc(card.id)}">세안 확인 → 준비중</button>
      </div>
    `;
  }

  if (card.status === 'prep') {
    const needsDoctor = card.procedures.some((p) => p.needsDoctor && !p.done);
    const hasEstheticOnly = card.procedures.some((p) => p.part === '관리' && !p.needsDoctor && !p.done);
    const canCall = Boolean(card.room);
    return `
      <div class="card-actions">
        <button class="btn btn-xs" data-action="move-stage" data-card-id="${esc(card.id)}" data-to="desk">업무방으로</button>
        ${
          hasEstheticOnly
            ? `<button class="btn btn-sm btn-primary" data-action="complete-esthetic-only" data-card-id="${esc(card.id)}">관리 단독 완료</button>`
            : ''
        }
        ${
          needsDoctor
            ? `<button class="btn btn-sm btn-blue" data-action="call-doctor" data-card-id="${esc(card.id)}" ${canCall ? '' : 'disabled'}>원장님 콜</button>`
            : ''
        }
      </div>
    `;
  }

  if (card.status === 'waiting') {
    // 기존 시술대기 카드 구조 그대로 재현: 원장 칩 선택(점심중/시술중 표기) + 시술 시작
    return `
      <div style="border-top:1px solid var(--border-light);padding-top:8px;display:flex;flex-direction:column;gap:7px;">
        <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);">담당 원장 선택 (선택 후 시술 시작)</div>
        <div class="chip-grid" style="margin-top:0;">
          ${state.doctors
            .map((d) => {
              const lunch = isDoctorOnLunch(d, state.simMinutes);
              const busy = busyDoctorIds.has(d.id);
              const selected = card.assignedDoctorId === d.id;
              const tag = lunch ? ' (점심중)' : busy ? ' (시술중·자동완료)' : '';
              return `
                <button class="chip ${selected ? 'active' : ''}" data-action="pick-waiting-doc"
                  data-card-id="${esc(card.id)}" data-doc-id="${esc(d.id)}">
                  ${esc(d.name)}${tag}
                </button>
              `;
            })
            .join('')}
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm" data-action="move-stage" data-card-id="${esc(card.id)}" data-to="prep">되돌리기</button>
          <button class="btn btn-sm btn-blue btn-block" data-action="start-procedure"
            data-card-id="${esc(card.id)}" ${card.assignedDoctorId ? '' : 'disabled'}>
            시술 시작
          </button>
        </div>
      </div>
    `;
  }

  if (card.status === 'in_progress') {
    return `
      <div class="card-actions">
        <button class="btn btn-xs" data-action="open-change-doc-modal" data-card-id="${esc(card.id)}">담당 원장 변경</button>
        <button class="btn btn-xs" data-action="move-stage" data-card-id="${esc(card.id)}" data-to="waiting">시술대기로</button>
        <button class="btn btn-sm btn-primary" data-action="finish-to-aftercare" data-card-id="${esc(card.id)}">시술 완료 → 후관리</button>
        <button class="btn btn-xs" data-action="complete-now" data-card-id="${esc(card.id)}">바로 귀가완료</button>
      </div>
    `;
  }

  if (card.status === 'aftercare') {
    const c = card.aftercareChecks || { soothing: false, prescription: false, smsSent: false };
    const preKeys = [...new Set(card.procedures.map((p) => {
      const cat = PROCEDURE_CATALOG.find((x) => x.id === p.catalogId);
      const opt = cat?.options.find((o) => o.id === p.optionId);
      return opt?.precautionKey || cat?.precautionKey;
    }).filter(Boolean))];
    return `
      <div style="border-top:1px solid var(--border-light);padding-top:8px;display:flex;flex-direction:column;gap:7px;">
        <div class="prep-checks">
          <button class="prep-chip ${c.soothing ? 'done' : ''}" data-action="toggle-aftercare-check" data-card-id="${esc(card.id)}" data-key="soothing">
            ${c.soothing ? '✓' : '○'} 진정·마무리
          </button>
          <button class="prep-chip ${c.prescription ? 'done' : ''}" data-action="toggle-aftercare-check" data-card-id="${esc(card.id)}" data-key="prescription">
            ${c.prescription ? '✓' : '○'} 처방전·수납 확인
          </button>
          <button class="prep-chip ${c.smsSent ? 'done' : ''}" data-action="toggle-aftercare-check" data-card-id="${esc(card.id)}" data-key="smsSent">
            ${c.smsSent ? '✓' : '○'} 주의사항 문자
          </button>
        </div>
        ${
          preKeys.length > 0
            ? `<button class="btn btn-xs" data-action="open-precautions-modal" data-keys="${esc(preKeys.join(','))}">
                 해당 시술 주의사항 문자 미리보기 (${preKeys.length}종)
               </button>`
            : ''
        }
        <button class="btn btn-sm btn-primary btn-block" data-action="complete-now" data-card-id="${esc(card.id)}">최종 귀가 완료 처리</button>
      </div>
    `;
  }

  if (card.status === 'completed') {
    return `
      <div class="card-actions">
        <button class="btn btn-xs" data-action="open-memo-modal" data-card-id="${esc(card.id)}">
          ${card.completedMemo ? '완료 메모 수정' : '완료 메모 작성'}
        </button>
        <button class="btn btn-xs" data-action="move-stage" data-card-id="${esc(card.id)}" data-to="waiting">시술대기로 되돌리기</button>
      </div>
      ${card.completedMemo ? `<div style="font-size:11.5px;color:var(--ink-secondary);background:var(--bg-subtle);padding:5px 7px;border-radius:5px;">메모: ${esc(card.completedMemo)}</div>` : ''}
    `;
  }

  // cancelled
  return `
    <div class="card-actions">
      <button class="btn btn-xs btn-primary" data-action="move-stage" data-card-id="${esc(card.id)}" data-to="desk">업무방으로 복구</button>
      <button class="btn btn-xs btn-danger-outline" data-action="delete-card" data-card-id="${esc(card.id)}">취소 내역 삭제</button>
    </div>
  `;
}

export function renderPrecautionsSummary(keys) {
  return keys
    .map((k) => PRECAUTIONS[k])
    .filter(Boolean)
    .map(
      (item) => `
      <div style="border:1px solid var(--border-light);border-radius:8px;padding:10px 12px;margin-bottom:8px;background:var(--bg-subtle);">
        <div style="font-weight:800;font-size:13px;color:var(--accent-teal-dark);margin-bottom:4px;">${esc(item.title)}</div>
        <div style="font-size:12.5px;color:var(--ink-primary);">${esc(item.body)}</div>
      </div>
    `
    )
    .join('');
}

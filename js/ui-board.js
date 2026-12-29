import { PRECAUTIONS } from './data.js?v=2.5.0';
import {
  CUSTOM_KINDS,
  PROC_STATUS_LABELS,
  RX_STATUS_LABELS,
  activeProcs,
  cardMatchesTab,
  countNeedsCheck,
  countNoPoints,
  fmtMin,
  fmtPrice,
  getAftercareHandoverDelayMin,
  getAnesthesiaStatus,
  getCardCallDelayMin,
  getCardDelayAccumulation,
  getCardLocation,
  getCardPartType,
  getCardPoints,
  getDoctorById,
  getOuttimeRisk,
  getPrepPriorityInfo,
  getRoleCaps,
  hasInProgressProc,
  hasUnfinishedProcs,
  isCardMine,
  isDoctorBlockedForCall,
  isDoctorPlanLunchNow,
  isOfflineLocked,
  isRxUrgentBlocker,
} from './state.js?v=2.5.0';
import { renderArchitecturalSvg, renderRoomsView } from './ui-pages.js?v=2.5.0';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderOpsView(state, draft) {
  const chatW = state.ui.chatCollapsed ? 44 : Math.max(220, Math.min(460, state.ui.colChatWidth || 270));
  const baseCenterW = state.ui.workpadWide ? Math.max(540, state.ui.colCenterWidth || 540) : (state.ui.colCenterWidth || 345);
  const centerW = state.ui.regCollapsed ? 44 : Math.max(270, Math.min(780, baseCenterW));
  const caps = getRoleCaps(state);
  const showWorkpad = caps.isDoctor && state.ui.centerPanelMode !== 'register' && !state.ui.editingCardId;

  // 원장 시술 시작 대형 집중 브리핑 오버레이 판정 (좌측 채팅만 남기고 우측 전체 덮음!)
  const docId = state.currentDoctorId;
  const activeCard = docId
    ? state.cards.find((c) => c.stage === 'active' && c.procedures.some((p) => p.status === 'in_progress' && p.doctorId === docId))
    : null;
  const b = state.briefing;
  const briefingElapsed = b && b.startSimMin != null ? state.simMinutes - b.startSimMin : 999;
  const briefingRemain = Math.max(0, (state.settings.briefingDurationMin || 3) - briefingElapsed);
  const showBriefingOverlay = Boolean(
    caps.isDoctor &&
      activeCard &&
      b &&
      b.cardId === activeCard.id &&
      b.doctorId === docId &&
      !b.dismissed &&
      briefingRemain > 0
  );

  return `
    <div class="ops-workspace">
      <div class="ops-col-chat" style="width:${chatW}px;">
        ${renderChatPanel(state)}
      </div>
      <div class="col-resizer" data-resize="chat" title="좌우로 드래그해 채팅 창 너비 조절"></div>

      <div class="ops-right-area">
        ${showBriefingOverlay ? renderFocusedBriefingOverlay(state, activeCard, briefingRemain) : ''}
        <div class="ops-col-center" style="width:${centerW}px;">
          ${showWorkpad ? renderDoctorWorkpad(state, activeCard) : renderRegPanel(state, draft, caps)}
        </div>
        <div class="col-resizer" data-resize="center" title="좌우로 드래그해 중앙 패널 너비 조절"></div>
        <div class="ops-col-board">
          ${renderBoardPanel(state, caps)}
        </div>
      </div>
    </div>
  `;
}

// 시술 시작 시 좌측 채팅을 제외한 우측 전체를 덮는 대형 집중 브리핑 팝업
function renderFocusedBriefingOverlay(state, card, remainMin) {
  const loc = getCardLocation(card) || '위치 미지정';
  const inProgProcs = card.procedures.filter((p) => p.status === 'in_progress' && p.doctorId === state.currentDoctorId);
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const caps = getRoleCaps(state);

  return `
    <div class="briefing-overlay" role="dialog" aria-label="원장 입실 집중 브리핑">
      <div class="briefing-overlay-card">
        <div class="briefing-overlay-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="badge badge-rose" style="font-size:12px;padding:4px 9px;">입실 집중 브리핑</span>
            <span class="num" style="font-size:12.5px;font-weight:700;color:var(--ink-secondary);">${remainMin}분 후 자동 닫힘 (차팅 창 전환)</span>
          </div>
          <button class="btn btn-sm" data-action="dismiss-briefing" title="잠깐 내려놓고 대기/차팅 창 보기">잠깐 내려놓기 ▾</button>
        </div>

        <div class="briefing-hero-row">
          <div class="briefing-room-callout">
            <div style="font-size:12px;font-weight:700;color:#991B1B;">이동할 위치</div>
            <div class="briefing-room-big">${esc(loc)}</div>
          </div>
          <div style="flex:1;min-width:220px;">
            <div style="font-size:20px;font-weight:900;color:var(--ink-primary);">
              #${esc(card.chartNo)} ${card.tags?.includes('★') ? '<span class="vip-star">★</span> ' : ''}${esc(card.name)}
            </div>
            ${card.requestNote ? `<div class="request-box" style="margin-top:8px;font-size:13.5px;padding:9px 12px;">⚠ 주의 · 요청사항: ${esc(card.requestNote)}</div>` : ''}
            ${renderAnesthesiaBadgeBlock(card, an, { prominent: true, caps })}
          </div>
        </div>

        <div class="briefing-procs-box">
          <div style="font-size:12.5px;font-weight:800;color:var(--part-nurse);margin-bottom:6px;">이번에 시행할 시술 (${inProgProcs.length}건)</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${inProgProcs
              .map(
                (p) => `
              <div class="briefing-proc-pill">
                <strong>${esc(p.name)}</strong> (${esc(p.optionLabel)})
                ${p.sleep ? '<span class="badge badge-rose">수면</span>' : ''}
                ${p.memo ? `<span style="color:var(--ink-secondary);"> · ${esc(p.memo)}</span>` : ''}
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div style="margin-top:4px;">
          <div style="font-size:12px;font-weight:800;color:var(--ink-secondary);margin-bottom:6px;">이동할 방 위치 (레이저·시술·관리 3구역 집중 표시)</div>
          ${renderArchitecturalSvg(state, { highlightRoomId: loc, mode: 'briefing' })}
        </div>
      </div>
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
  const chatSoundOn = Boolean(state.settings.sounds.chat);

  const colors = [
    { key: 'white', hex: '#F8FAFC', label: '코디팀 기본 (흰색)' },
    { key: 'blue', hex: '#BFDBFE', label: '원장 기본 (파랑)' },
    { key: 'yellow', hex: '#FEF08A', label: '상담실장 기본 (노랑)' },
    { key: 'pink', hex: '#FBCFE8', label: '간호팀 기본 (분홍)' },
    { key: 'green', hex: '#BBF7D0', label: '관리팀 기본 (초록)' },
  ];

  return `
    <aside class="panel chat-panel" id="chat-panel">
      <div class="panel-header">
        <div class="panel-title">직원 채팅</div>
        <div style="display:flex;align-items:center;gap:4px;">
          <button class="sound-chip ${chatSoundOn ? 'on' : ''}" data-sound="chat" title="채팅 알림음 켜기/끄기">
            ${chatSoundOn ? '🔔' : '🔕'} <span class="sound-state">${chatSoundOn ? 'ON' : 'OFF'}</span>
          </button>
          <button class="btn btn-xs btn-ghost" data-action="toggle-chat-collapse" title="접기">«</button>
        </div>
      </div>
      <div class="chat-toolbar">
        <div class="chat-row">
          <select class="select" data-action="change-chat-room">
            ${rooms.map((r) => `<option value="${esc(r.id)}" ${r.id === activeId ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
          </select>
          <button class="btn btn-sm" data-action="new-chat-room">+ 새 방</button>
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
                    ${m.replyTo ? `<div class="chat-quote"><strong>${esc(m.replyTo.sender)}에게 답장</strong><br/>${esc(m.replyTo.text)}</div>` : ''}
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
        <div class="color-palette" title="직군 기본색 자동 선택 (클릭 시 수동 변경)">
          ${colors
            .map(
              (c) => `
            <button type="button" class="color-dot ${state.ui.chatBg === c.key ? 'selected' : ''}"
              style="background:${c.hex}" title="${c.label}"
              data-action="pick-chat-bg" data-bg="${c.key}"></button>
          `
            )
            .join('')}
          <span style="font-size:10.5px;color:var(--ink-muted);margin-left:auto;">${esc(state.currentRole)} 기본색</span>
        </div>
        <div class="chat-row">
          <textarea id="chat-input" class="textarea" rows="2" placeholder="메시지 입력 (Enter 전송 · Shift+Enter 줄바꿈)"></textarea>
          <button class="btn btn-primary" data-action="send-chat" style="height:54px;">전송</button>
        </div>
      </div>
    </aside>
  `;
}

// 원장 전용 중앙 상시 패널: 진행중 차팅·완료 + 고강도 경고 미완료 약 처방 큐(차팅 직접 수정!)
function renderDoctorWorkpad(state, activeCard) {
  if (state.ui.regCollapsed) {
    return `
      <section class="panel collapsed-rail" data-action="toggle-reg-collapse" title="원장 시술·차팅 패널 펼치기">
        <button class="btn btn-xs btn-ghost">»</button>
        <span>원장 차팅·처방</span>
      </section>
    `;
  }

  const docId = state.currentDoctorId;
  const pendingRxCards = state.cards.filter(
    (c) => c.stage !== 'cancelled' && c.prescriptionStatus === 'needed' && (!docId || !c.prescriptionDoctorId || c.prescriptionDoctorId === docId)
  );
  const urgentRxCards = pendingRxCards.filter((c) => isRxUrgentBlocker(c));
  const calmRxCards = pendingRxCards.filter((c) => !isRxUrgentBlocker(c));
  const memoRows = state.ui.workpadWide ? 6 : 3;

  const renderRxCardItem = (c, urgent) => `
    <div class="${urgent ? 'rx-queue-item-urgent' : 'rx-queue-item-calm'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <strong style="font-size:13px;">#${esc(c.chartNo)} ${esc(c.name)}</strong>
        <span class="badge ${urgent ? 'badge-rose' : 'badge-slate'}">${urgent ? '마무리 완료 · 귀가 대기' : esc(getCardLocation(c) || '진행/후관리중')}</span>
      </div>
      <div style="font-size:11.5px;color:var(--ink-secondary);">
        ${esc(activeProcs(c).map((p) => `${p.name}(${p.optionLabel})`).join(', '))}
      </div>
      <textarea class="textarea" rows="${memoRows}" style="font-size:12px;background:#fff;"
        placeholder="밀린 차팅·처방 메모를 여기서 바로 작성/수정하세요"
        data-action="edit-workpad-memo" data-card-id="${esc(c.id)}">${esc(c.chartMemo || '')}</textarea>
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        <button class="btn btn-xs" data-action="copy-chart-memo" data-card-id="${esc(c.id)}">메모 복사</button>
        <button class="btn btn-xs" data-action="open-vegas-placeholder" data-card-id="${esc(c.id)}">VegaS 열기</button>
        <button class="btn btn-xs ${urgent ? 'btn-danger' : 'btn-primary'} btn-flex" data-action="mark-rx-entered" data-card-id="${esc(c.id)}">✓ 처방 입력 완료</button>
      </div>
    </div>
  `;

  return `
    <section class="panel doc-workpad" id="doctor-workpad">
      <div class="panel-header">
        <div class="sub-tabs">
          <button class="sub-tab active" data-action="set-center-mode" data-mode="workpad">내 시술·차팅</button>
          <button class="sub-tab" data-action="set-center-mode" data-mode="register">+ 시술 등록</button>
        </div>
        <div style="display:flex;gap:4px;align-items:center;">
          <button class="btn btn-xs ${state.ui.workpadWide ? 'btn-primary' : ''}" data-action="toggle-workpad-wide" title="차팅 패널 폭과 메모창을 넓힙니다">
            ${state.ui.workpadWide ? '기본 폭 ⤡' : '넓게 보기 ⤢'}
          </button>
          <button class="btn btn-xs btn-ghost" data-action="toggle-reg-collapse">숨기기</button>
        </div>
      </div>

      <div class="reg-body">
        <!-- 1) 실제 귀가 막힘(후관리 마무리 완료) 긴급 처방 경고 -->
        ${
          urgentRxCards.length > 0
            ? `
          <div class="rx-urgent-panel" id="rx-queue-section">
            <div class="rx-urgent-head">
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span class="pulse-dot"></span>
                <strong>⚠ 귀가 보류 중 · 긴급 약 처방 (${urgentRxCards.length}건)</strong>
              </span>
              <span class="badge badge-rose">귀가 대기중</span>
            </div>
            <div style="font-size:11px;color:#991B1B;margin-bottom:8px;">
              후관리 마무리까지 끝났으나 처방 입력 전이라 고객이 귀가하지 못하고 있습니다.
            </div>
            ${urgentRxCards.map((c) => renderRxCardItem(c, true)).join('')}
          </div>
        `
            : ''
        }

        <!-- 2) 아직 시술/후관리 중인 차분한 처방·차팅 대기 -->
        ${
          calmRxCards.length > 0
            ? `
          <div class="rx-calm-panel" ${urgentRxCards.length === 0 ? 'id="rx-queue-section"' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:12.5px;color:#92400E;">📋 차팅 · 처방 작성 대기 (${calmRxCards.length}건)</strong>
              <span class="badge badge-amber">진행 · 후관리중</span>
            </div>
            ${calmRxCards.map((c) => renderRxCardItem(c, false)).join('')}
          </div>
        `
            : ''
        }

        ${
          pendingRxCards.length === 0
            ? `<div id="rx-queue-section" style="font-size:11.5px;color:var(--ink-muted);background:var(--bg-subtle);padding:8px 10px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
                 <span>미완료 약 처방 대기</span><strong>0건 (정상)</strong>
               </div>`
            : ''
        }

        ${
          !activeCard
            ? `<div style="border:1.5px dashed var(--border-mid);border-radius:10px;padding:18px 12px;text-align:center;color:var(--ink-muted);font-size:12.5px;">
                 <div style="font-weight:700;color:var(--ink-secondary);margin-bottom:4px;">현재 진행중인 시술이 없습니다</div>
                 우측 <strong>시술대기</strong>에서 <strong>시술 시작</strong>을 누르면<br/>대형 입실 브리핑(${state.settings.briefingDurationMin}분) → 차팅·완료 창이 자동 표시됩니다.
               </div>`
            : renderActiveDoctorPanel(state, activeCard)
        }
      </div>
    </section>
  `;
}

function renderActiveDoctorPanel(state, card) {
  const inProgProcs = card.procedures.filter((p) => p.status === 'in_progress' && p.doctorId === state.currentDoctorId);
  const remainOtherProcs = card.procedures.filter((p) => p.status !== 'completed' && !inProgProcs.some((x) => x.uid === p.uid));
  const loc = getCardLocation(card) || '-';
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const caps = getRoleCaps(state);
  const offline = isOfflineLocked(state);

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;background:var(--part-nurse-soft);padding:9px 10px;border-radius:8px;border:1px solid #BFDBFE;">
      <div>
        <span class="badge badge-nurse">시술중 · ${esc(loc)}</span>
        <strong style="margin-left:4px;">#${esc(card.chartNo)} ${esc(card.name)}</strong>
      </div>
      <button class="btn btn-xs btn-blue" data-action="reopen-briefing" data-card-id="${esc(card.id)}">도면 브리핑</button>
    </div>

    ${card.requestNote ? `<div class="request-box">요청: ${esc(card.requestNote)}</div>` : ''}
    ${renderAnesthesiaBadgeBlock(card, an, { caps })}

    <div>
      <div class="field-label">
        <span>완료 체크할 시술</span>
        <span style="font-weight:600;color:var(--ink-muted);">${remainOtherProcs.length ? `남은 후속 시술 ${remainOtherProcs.length}건` : '마지막 시술'}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;">
        ${inProgProcs
          .map(
            (p) => `
          <label style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border:1px solid var(--border-light);border-radius:7px;background:var(--bg-subtle);cursor:pointer;font-size:12px;">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <input type="checkbox" class="workpad-done-chk" value="${esc(p.uid)}" checked />
              <strong>${esc(p.name)}</strong> (${esc(p.optionLabel)})
            </span>
            <span class="num" style="color:var(--ink-muted);">${p.points}P</span>
          </label>
        `
          )
          .join('')}
      </div>
    </div>

    <div>
      <div class="field-label">
        <span>시술 · 차팅 메모 (VegaS 붙여넣기용)</span>
        <div style="display:flex;gap:4px;">
          <button class="btn btn-xs" data-action="copy-chart-memo" data-card-id="${esc(card.id)}">복사</button>
          <button class="btn btn-xs" data-action="open-vegas-placeholder" data-card-id="${esc(card.id)}">VegaS 열기</button>
        </div>
      </div>
      <textarea id="workpad-chart-memo" class="textarea" rows="${state.ui.workpadWide ? 10 : 6}"
        placeholder="시술 샷수·에너지·반응·특이사항 입력 (복사 후 VegaS 붙여넣기)"
        data-action="edit-workpad-memo" data-card-id="${esc(card.id)}">${esc(card.chartMemo || '')}</textarea>
    </div>

    <label style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border:1.5px solid ${card.prescriptionStatus === 'needed' ? 'var(--signal-rose)' : 'var(--border-mid)'};background:${card.prescriptionStatus === 'needed' ? '#FFF5F5' : '#fff'};border-radius:8px;cursor:pointer;">
      <div>
        <strong style="font-size:12.5px;color:${card.prescriptionStatus === 'needed' ? 'var(--signal-rose)' : 'var(--ink-primary)'};">약 처방 필요 (데스크 귀가 보류 락)</strong>
        <div style="font-size:11px;color:var(--ink-muted);">체크해 두면 급한 시술 후에도 상단 처방·차팅 큐에 유지됩니다</div>
      </div>
      <input type="checkbox" data-action="toggle-workpad-rx" data-card-id="${esc(card.id)}" ${card.prescriptionStatus === 'needed' ? 'checked' : ''} style="width:18px;height:18px;" />
    </label>

    <div style="display:flex;gap:6px;">
      <button class="btn btn-sm" data-action="open-hold-modal" data-card-id="${esc(card.id)}" data-uid="${esc(inProgProcs[0]?.uid || '')}" ${offline ? 'disabled' : ''}>보류</button>
      <button class="btn btn-primary btn-flex" data-action="complete-workpad-procs" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''} title="${offline ? '오프라인 상태에서는 완료 처리가 잠깁니다' : ''}">
        ${remainOtherProcs.length ? '체크 시술 완료 (남은 시술 전환)' : '시술 완료 → 후관리로 이동'}
      </button>
    </div>
  `;
}

function renderUnlistedPicker(catalog, p, cardAttr) {
  const attrs = `data-uid="${esc(p.uid)}" ${cardAttr}`;
  return `
    <select class="select" style="margin-top:6px;" aria-label="목록에서 시술 고르기" data-action="resolve-proc-select" ${attrs}>
      <option value="">목록에서 고르기...</option>
      ${catalog
        .map(
          (c) => `<optgroup label="${esc(c.name)}">
          ${c.options.map((o) => `<option value="${esc(c.id)}|${esc(o.id)}">${esc(o.label)} · ${o.points}P</option>`).join('')}
        </optgroup>`
        )
        .join('')}
    </select>
    <div style="margin-top:5px;">목록에 없으면 이름 그대로 등록 (포인트 미정)</div>
    <div class="chip-grid">
      ${Object.entries(CUSTOM_KINDS)
        .map(([id, k]) => `<button type="button" class="chip" data-action="keep-custom-proc" data-kind="${id}" ${attrs}>${k.label}</button>`)
        .join('')}
    </div>
  `;
}

function renderNeedsCheck(catalog, p, cardId = '') {
  if (!p.needsCheck) return '';
  const cat = catalog.find((c) => c.id === p.catalogId);
  if (!cat) {
    return `
      <div class="needs-check">
        <div><strong>확인 필요</strong> · 원문: ${esc(p.sourceLine)}</div>
        ${renderUnlistedPicker(catalog, p, cardId ? `data-card-id="${esc(cardId)}"` : '')}
      </div>
    `;
  }
  return `
    <div class="needs-check">
      <div><strong>확인 필요</strong> · 원문: ${esc(p.sourceLine)}</div>
      <div class="chip-grid">
        ${(cat.options || [])
          .map(
            (o) => `<button type="button" class="chip" data-action="resolve-proc" data-uid="${esc(p.uid)}"
              data-opt-id="${esc(o.id)}" ${cardId ? `data-card-id="${esc(cardId)}"` : ''}>${esc(o.label)} · ${o.points}P</button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderRegPanel(state, draft, caps) {
  if (state.ui.regCollapsed) {
    return `
      <section class="panel collapsed-rail" data-action="toggle-reg-collapse" title="시술 등록 펼치기">
        <button class="btn btn-xs btn-ghost">»</button>
        <span>+ 시술 등록</span>
      </section>
    `;
  }

  const isEdit = Boolean(state.ui.editingCardId);
  const selectedCat = state.catalog.find((c) => c.id === draft.selectedCatalogId);
  const groupedCats = state.catalog.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});
  const totalP = Math.round(draft.procedures.reduce((s, p) => s + (p.needsCheck || p.noPoints ? 0 : Number(p.points) || 0), 0) * 100) / 100;

  return `
    <section class="panel reg-panel">
      <div class="panel-header">
        ${
          caps.isDoctor && !isEdit
            ? `<div class="sub-tabs">
                 <button class="sub-tab" data-action="set-center-mode" data-mode="workpad">내 시술·차팅</button>
                 <button class="sub-tab active" data-action="set-center-mode" data-mode="register">+ 시술 등록</button>
               </div>`
            : `<div class="panel-title">${isEdit ? '시술 등록 수정' : '+ 시술 등록'}</div>`
        }
        <div style="display:flex;gap:4px;">
          <button class="btn btn-xs" data-action="open-vegas-paste" title="VegaS 텍스트 자동 입력">VegaS 복붙</button>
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
            <span>시술 추가 (드래그로 순서 변경)<span class="req">*</span></span>
            <span class="badge badge-slate num">합계 ${totalP}P${countNoPoints(draft.procedures) ? ' · 미정 포함' : ''}</span>
          </div>
          <select class="select" data-draft="selectedCatalogId">
            <option value="">시술 선택...</option>
            ${Object.entries(groupedCats)
              .map(
                ([cat, items]) => `
              <optgroup label="${esc(cat)}">
                ${items.map((it) => `<option value="${esc(it.id)}" ${draft.selectedCatalogId === it.id ? 'selected' : ''}>[${it.part}·${it.targetZone}] ${esc(it.name)}</option>`).join('')}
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
                      (o) => `<button type="button" class="chip" data-action="add-draft-proc" data-cat-id="${esc(selectedCat.id)}" data-opt-id="${esc(o.id)}">+ ${esc(o.label)} · ${o.points}P</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div class="selected-proc-list">
            ${draft.procedures
              .map(
                (p, idx) => `
              <div class="selected-proc-item draggable-proc" draggable="true" data-drag-scope="draft" data-drag-idx="${idx}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                  <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                    <span class="drag-handle" title="드래그해서 순서 변경">⋮⋮</span>
                    <span class="badge badge-slate num">${idx + 1}</span>
                    <span class="badge ${p.part === '간호' ? 'badge-nurse' : p.part === '관리' ? 'badge-esthetic' : 'badge-amber'}">${p.part}</span>
                    <strong>${esc(p.name)}</strong> (${esc(p.optionLabel)})
                  </div>
                  <button class="btn btn-xs btn-ghost" data-action="remove-draft-proc" data-idx="${idx}" title="삭제">✕</button>
                </div>
                ${renderNeedsCheck(state.catalog, p)}
                <div style="display:flex;gap:6px;margin-top:5px;align-items:center;">
                  <input class="input" style="padding:4px 7px;font-size:11.5px;" placeholder="시술 메모" value="${esc(p.memo)}" data-action="edit-draft-proc-memo" data-idx="${idx}" />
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
          <textarea class="textarea" rows="2" placeholder="카드 노란 박스에 표시될 요청·주의사항" data-draft="requestNote">${esc(draft.requestNote)}</textarea>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <div class="field-label"><span>지정 원장</span></div>
            <select class="select" data-draft="designatedDoctorId">
              <option value="">미지정</option>
              ${state.doctors
                .map((d) => `<option value="${esc(d.id)}" ${draft.designatedDoctorId === d.id ? 'selected' : ''}>${esc(d.name)}${d.onActualLunch ? ' (실제 점심중)' : ''}</option>`)
                .join('')}
            </select>
          </div>
          <div>
            <div class="field-label"><span>아웃타임 (희망 퇴실)</span></div>
            <input type="time" class="input num" value="${esc(draft.outTime)}" data-draft="outTime" />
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

function renderBoardPanel(state, caps) {
  const busyDoctorIds = new Set(
    state.cards
      .filter((c) => c.stage === 'active')
      .flatMap((c) => c.procedures.filter((p) => p.status === 'in_progress' && p.doctorId).map((p) => p.doctorId))
  );
  const myDoc = state.currentDoctorId ? getDoctorById(state.doctors, state.currentDoctorId) : null;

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

  const roleFocusStages = {
    원장: ['waiting', 'in_progress'],
    상담실장: ['reception', 'desk'],
    코디팀: ['reception', 'desk', 'aftercare'],
    간호팀: ['prep', 'waiting'],
    관리팀: ['prep', 'aftercare'],
  }[state.currentRole] || [];

  const q = (state.ui.searchQuery || '').trim().toLowerCase();
  // 주의: v2.1.0에서는 myOnly를 켜도 타 원장 시술을 숨기지 않고 하단 반투명/회색 소프트 포커스로 표시!
  const baseFilter = (card) => {
    if (state.ui.partFilter === '간호' && !card.procedures.some((p) => p.part === '간호')) return false;
    if (state.ui.partFilter === '관리' && !card.procedures.some((p) => p.part === '관리')) return false;
    if (q) {
      const hay = `${card.chartNo} ${card.name} ${getCardLocation(card)} ${card.requestNote} ${card.nurseMemo || ''} ${card.procedures.map((p) => p.name + p.optionLabel).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const countByStage = {};
  const alertByStage = {};
  for (const s of stages) {
    const list = state.cards.filter((c) => cardMatchesTab(c, s.id) && baseFilter(c));
    countByStage[s.id] = list.length;
    alertByStage[s.id] = list.some((c) => {
      const an = getAnesthesiaStatus(c, state.simMinutes);
      const cd = getCardCallDelayMin(c, state.simMinutes);
      const hd = getAftercareHandoverDelayMin(c, state.simMinutes);
      const hasUrgentHold = c.procedures.some((p) => p.status !== 'completed' && p.holdUrgent);
      if (s.id === 'prep') {
        const anestAlert = caps.canSeeAnesthesiaNeglectStats
          ? an.state === 'expired' && an.neglectMin >= state.settings.slaAnesthesiaNeglectMin
          : caps.canSeeAnesthesiaSafetyAlert
          ? an.state === 'expired'
          : false;
        return hasUrgentHold || anestAlert;
      }
      if (s.id === 'waiting') return cd !== null && cd >= state.settings.slaCallToStartMin;
      if (s.id === 'aftercare') return c.prescriptionStatus === 'needed' || c.postPayPending || (hd !== null && hd >= state.settings.slaAftercareHandoverMin);
      return false;
    });
  }

  let activeStage = state.ui.activeStage;
  if (!stages.some((s) => s.id === activeStage)) activeStage = 'desk';
  const stageCards = state.cards.filter((c) => cardMatchesTab(c, activeStage) && baseFilter(c));

  return `
    <section class="panel board-panel">
      <!-- 직군별 역할 명확화 배너 -->
      <div class="role-mission-bar role-${esc(caps.isAdmin ? 'admin' : caps.isDoctor ? 'doctor' : caps.isCounselor ? 'counselor' : caps.isCoord ? 'coord' : caps.isNurse ? 'nurse' : 'esthetic')}">
        <span><strong>${esc(caps.missionSummary)}</strong></span>
        ${caps.isCounselor && state.consultRequests.filter((r) => !r.resolved).length > 0 ? `<button class="btn btn-xs btn-amber" data-action="open-consult-queue">추가상담 요청 ${state.consultRequests.filter((r) => !r.resolved).length}건</button>` : ''}
      </div>

      <div class="doctor-bar">
        <div class="doctor-pills">
          ${state.doctors
            .map((d) => {
              const actualLunch = d.onActualLunch;
              const planNow = !actualLunch && isDoctorPlanLunchNow(d, state.simMinutes);
              const busy = busyDoctorIds.has(d.id);
              const cls = actualLunch ? 'on-lunch' : busy ? 'busy' : planNow ? 'plan-lunch' : '';
              const sub = actualLunch
                ? `점심중 (${d.lunchActualStart}~ · 콜차단)`
                : busy
                ? '시술중'
                : `예정 ${d.lunchPlanStart}~${d.lunchPlanEnd}`;
              return `
                <button class="doc-pill ${cls}" data-action="open-lunch-modal" data-doc-id="${esc(d.id)}" title="클릭: 점심 예정/실제 기록 수정">
                  <span class="status-dot"></span>
                  <strong>${esc(d.name)}</strong>
                  <span class="num" style="opacity:0.85">${esc(sub)}</span>
                </button>
              `;
            })
            .join('')}
        </div>

        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
          ${
            myDoc
              ? `<button class="btn btn-xs ${myDoc.onActualLunch ? 'btn-amber' : ''}" data-action="toggle-my-lunch">
                   ${myDoc.onActualLunch ? '내 점심 종료 (콜 재개)' : '내 점심 시작 (콜 차단)'}
                 </button>`
              : ''
          }
          <div class="sub-tabs" title="현황판 보기 방식 전환">
            <button class="sub-tab ${state.ui.boardViewMode === 'list' ? 'active' : ''}" data-action="set-board-view" data-mode="list">리스트 보드</button>
            <button class="sub-tab ${state.ui.boardViewMode === 'floorplan' ? 'active' : ''}" data-action="set-board-view" data-mode="floorplan">도면 뷰</button>
          </div>
        </div>
      </div>

      ${
        state.ui.boardViewMode === 'floorplan'
          ? `<div style="margin-top:12px;">${renderRoomsView(state, { embedded: true })}</div>`
          : `
        <div class="board-controls">
          <div class="stage-tabs">
            ${stages
              .map(
                (s) => `
              <button class="stage-tab ${s.id === activeStage ? 'active' : ''} ${alertByStage[s.id] ? 'has-alert' : ''} ${roleFocusStages.includes(s.id) ? 'role-focus' : ''}"
                data-action="select-stage" data-stage="${s.id}">
                <span>${roleFocusStages.includes(s.id) ? '★ ' : ''}${s.label}</span>
                <span class="cnt num">${countByStage[s.id] ?? 0}</span>
              </button>
            `
              )
              .join('')}
          </div>

          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div class="part-radios">
              ${['전체', '간호', '관리']
                .map((p) => `<label><input type="radio" name="partFilter" value="${p}" ${state.ui.partFilter === p ? 'checked' : ''} data-action="select-part" /> ${p}</label>`)
                .join('')}
            </div>
            <label style="font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
              <input type="checkbox" data-action="toggle-reception-flow" ${state.settings.includeReceptionFlow ? 'checked' : ''} /> 접수·상담
            </label>
            ${
              state.currentDoctorId
                ? `<label style="font-size:12px;font-weight:700;color:var(--part-nurse);display:inline-flex;align-items:center;gap:4px;cursor:pointer;" title="켜면 내 시술은 상단 집중, 타 원장 시술은 하단 회색 반투명 표시">
                     <input type="checkbox" data-action="toggle-my-only" ${state.ui.myOnly ? 'checked' : ''} /> 내 시술 강조
                   </label>`
                : ''
            }
          </div>
        </div>

        <div style="margin-top:9px;display:flex;gap:8px;align-items:center;">
          <input class="input" placeholder="고객명 · 차트번호 · 시술명 · 현재 위치 · 간호 메모 검색" value="${esc(state.ui.searchQuery)}" data-action="board-search" />
          ${
            activeStage === 'completed'
              ? `<button class="btn btn-sm" data-action="toggle-hide-esthetic">${state.ui.hideCompletedEsthetic ? '관리 시술 표시' : '관리 단독 숨김'}</button>`
              : ''
          }
        </div>

        ${renderStageBody(state, activeStage, stageCards, busyDoctorIds, caps)}
      `
      }
    </section>
  `;
}

function renderStageBody(state, stage, cards, busyDoctorIds, caps) {
  if (cards.length === 0) {
    return `<div style="text-align:center;padding:42px 16px;color:var(--ink-muted);font-size:13px;">현재 단계에 해당하는 고객 카드가 없습니다.</div>`;
  }

  // 1) 시술대기: 컴팩트 다열 그리드 + 원장 시점 [내 지정 콜] 상단 분리 + [타 원장 지정 경고]
  if (stage === 'waiting') {
    if (state.currentDoctorId) {
      const myDesignated = cards.filter((c) => c.designatedDoctorId === state.currentDoctorId);
      const others = cards.filter((c) => c.designatedDoctorId !== state.currentDoctorId);
      return `
        ${
          myDesignated.length
            ? `<div class="designated-section">
                 <div class="designated-head">
                   <span>★ 내 지정 콜 (${esc(state.currentUserName)} · ${myDesignated.length}건)</span>
                   <span class="badge badge-nurse">우선 입실</span>
                 </div>
                 <div class="board-cards-compact" style="margin-top:0;">
                   ${myDesignated.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}
                 </div>
               </div>`
            : ''
        }
        <div style="margin-top:12px;">
          <div class="col-heading" style="color:var(--ink-secondary);">
            <span>공용 · 타 원장 지정 대기 (${others.length}건)</span>
          </div>
          <div class="board-cards-compact" style="margin-top:4px;">
            ${others
              .map((c) => {
                const isOtherDesignated = Boolean(c.designatedDoctorId && c.designatedDoctorId !== state.currentDoctorId);
                return renderCard(state, c, stage, busyDoctorIds, caps, { dimmed: isOtherDesignated || state.ui.myOnly });
              })
              .join('')}
          </div>
        </div>
      `;
    }
    return `<div class="board-cards-compact">${cards.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>`;
  }

  // 2) 간호·관리팀 시점의 [준비중]: 3단 분리 (① 긴급: 보류·마취완료·콜지연 / ② 준비 완료·콜 대기 / ③ 준비 진행 중)
  if (stage === 'prep' && caps.isClinicalSupport) {
    const urgentList = [];
    const readyList = [];
    const preparingList = [];
    for (const c of cards) {
      const info = getPrepPriorityInfo(c, state.simMinutes, state.settings);
      if (info.tier === 'urgent') urgentList.push({ c, info });
      else if (info.tier === 'ready') readyList.push({ c, info });
      else preparingList.push({ c, info });
    }
    return `
      <div class="priority-band urgent">
        <div class="priority-band-head">
          <span>🔴 ① 긴급 처리 — 보류 복귀 · 마취 완료 · 준비후 지연 (${urgentList.length}건)</span>
          <span class="badge badge-rose">최우선 확인</span>
        </div>
        ${
          urgentList.length === 0
            ? `<div style="font-size:12px;color:var(--ink-muted);padding:8px 4px;">긴급 처리 대상이 없습니다.</div>`
            : `<div class="board-cards-compact">${urgentList.map(({ c }) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>`
        }
      </div>

      <div class="priority-band ready">
        <div class="priority-band-head" style="color:#0F766E;">
          <span>🟢 ② 준비 완료 · 원장 콜 대기 (${readyList.length}건)</span>
          <span class="badge badge-green">세팅 완료 · 콜 가능</span>
        </div>
        ${
          readyList.length === 0
            ? `<div style="font-size:12px;color:var(--ink-muted);padding:8px 4px;">준비 완료 후 대기 중인 환자가 없습니다.</div>`
            : `<div class="board-cards-compact">${readyList.map(({ c }) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>`
        }
      </div>

      <div class="priority-band normal">
        <div class="priority-band-head" style="color:var(--ink-secondary);">
          <span>🛠 ③ 준비 진행 중 (${preparingList.length}건) — 세안 · 마취 · 세팅 확인</span>
        </div>
        ${
          preparingList.length === 0
            ? `<div style="font-size:12px;color:var(--ink-muted);padding:8px 4px;">준비 진행 중인 환자가 없습니다.</div>`
            : `<div class="board-cards-compact">${preparingList.map(({ c }) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>`
        }
      </div>
    `;
  }

  // 3) 원장 [내 시술 강조(myOnly)] 소프트 포커스 (진행중 / 완료 / 후관리 등)
  if (state.currentDoctorId && state.ui.myOnly && ['in_progress', 'completed', 'aftercare', 'prep'].includes(stage)) {
    const filtered = stage === 'completed' && state.ui.hideCompletedEsthetic ? cards.filter((c) => getCardPartType(c) !== 'esthetic') : cards;
    const mine = filtered.filter((c) => isCardMine(c, state.currentDoctorId));
    const others = filtered.filter((c) => !isCardMine(c, state.currentDoctorId));
    return `
      <div class="designated-section">
        <div class="designated-head">
          <span>★ ${esc(state.currentUserName)} 담당 시술 (${mine.length}건)</span>
          <span class="badge badge-nurse">내 시술 모아보기</span>
        </div>
        ${
          mine.length === 0
            ? `<div style="font-size:12px;color:var(--ink-muted);padding:12px;">현재 단계에 본인 담당 시술이 없습니다.</div>`
            : `<div class="board-cards-compact" style="margin-top:0;">${mine.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>`
        }
      </div>
      ${
        others.length
          ? `<div style="margin-top:14px;">
               <div class="col-heading" style="color:var(--ink-muted);"><span>타 원장 시술 (${others.length}건 · 반투명 표시)</span></div>
               <div class="board-cards-compact" style="margin-top:4px;">
                 ${others.map((c) => renderCard(state, c, stage, busyDoctorIds, caps, { softOther: true })).join('')}
               </div>
             </div>`
          : ''
      }
    `;
  }

  // 4) 진행중: 원장별 그룹핑 (내 그룹 최상단)
  if (stage === 'in_progress') {
    const byDoc = new Map();
    for (const c of cards) {
      const inProg = c.procedures.find((p) => p.status === 'in_progress');
      const key = inProg?.doctorId || '_none';
      if (!byDoc.has(key)) byDoc.set(key, []);
      byDoc.get(key).push(c);
    }
    const entries = Array.from(byDoc.entries()).sort(([a], [b]) => (a === state.currentDoctorId ? -1 : b === state.currentDoctorId ? 1 : 0));
    return `
      <div style="margin-top:12px;">
        ${entries
          .map(([docId, list]) => {
            const doc = getDoctorById(state.doctors, docId);
            const isMineGroup = docId === state.currentDoctorId;
            return `
              <div class="doc-group ${isMineGroup ? 'mine' : ''}">
                <div class="doc-group-head"><span class="status-dot"></span><span>${esc(doc ? doc.name : '미지정')} · 진행중 ${list.length}건${isMineGroup ? ' (내 시술)' : ''}</span></div>
                <div class="board-cards-compact" style="margin-top:0;">
                  ${list.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  if (stage === 'reception' || stage === 'desk' || stage === 'aftercare') {
    return `<div class="board-cards-compact">${cards.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>`;
  }

  // 완료 탭: 3열 분리 대신 단일 정렬 목록 (최근 퇴실순 / 내원순 / 가나다순)
  if (stage === 'completed') {
    const filtered = state.ui.hideCompletedEsthetic ? cards.filter((c) => getCardPartType(c) !== 'esthetic') : [...cards];
    const sortMode = state.ui.completedSort || 'checkout_desc';
    filtered.sort((a, b) => {
      if (sortMode === 'name_asc') return a.name.localeCompare(b.name, 'ko');
      if (sortMode === 'reg_desc') return (b.timestamps?.arrivedMin ?? b.timestamps?.registeredMin ?? 0) - (a.timestamps?.arrivedMin ?? a.timestamps?.registeredMin ?? 0);
      return (b.timestamps?.completedMin ?? 0) - (a.timestamps?.completedMin ?? 0);
    });
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <span style="font-size:12px;font-weight:700;color:var(--ink-secondary);">완료 고객 ${filtered.length}명</span>
        <div class="sub-tabs">
          <button class="sub-tab ${sortMode === 'checkout_desc' ? 'active' : ''}" data-action="set-completed-sort" data-sort="checkout_desc">최근 퇴실순</button>
          <button class="sub-tab ${sortMode === 'reg_desc' ? 'active' : ''}" data-action="set-completed-sort" data-sort="reg_desc">내원(등록)순</button>
          <button class="sub-tab ${sortMode === 'name_asc' ? 'active' : ''}" data-action="set-completed-sort" data-sort="name_asc">이름 가나다순</button>
        </div>
      </div>
      <div class="board-cards-compact">${filtered.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')}</div>
    `;
  }

  // 준비중(비간호/비관리) / 취소: 3열 그룹
  const filtered = cards;
  const combo = filtered.filter((c) => getCardPartType(c) === 'combo');
  const esthetic = filtered.filter((c) => getCardPartType(c) === 'esthetic');
  const nurse = filtered.filter((c) => getCardPartType(c) === 'nurse');

  const cols = [];
  if (state.ui.partFilter === '전체' || combo.length > 0) cols.push({ key: 'combo', title: '간호+관리', list: combo });
  if (state.ui.partFilter !== '간호') cols.push({ key: 'esthetic', title: '관리', list: esthetic });
  if (state.ui.partFilter !== '관리') cols.push({ key: 'nurse', title: '간호', list: nurse });

  return `
    <div class="${cols.length === 3 ? 'board-columns-3' : 'board-columns-2'}">
      ${cols
        .map(
          (col) => `
        <div>
          <div class="col-heading ${col.key}"><span>${col.title} (${col.list.length}건)</span></div>
          <div class="card-stack">
            ${
              col.list.length === 0
                ? `<div style="border:1px dashed var(--border-mid);border-radius:8px;padding:16px;text-align:center;color:var(--ink-muted);font-size:12px;">없음</div>`
                : col.list.map((c) => renderCard(state, c, stage, busyDoctorIds, caps)).join('')
            }
          </div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

// 마취 3단계 분리 표시:
// - 간호/관리팀: 제거 필요 안전 알림 상시(지연 점수 비노출)
// - 일반 원장: 제거 후 경과·부위·+ 주사 마취만 (만료 초과 비노출)
// - 대표원장: 토글 ON 시 관리자 참고 지연 배지 추가
function renderAnesthesiaBadgeBlock(card, an, { prominent = false, caps = null } = {}) {
  if (an.state === 'none') return '';
  const areaTxt = an.area ? ` · ${esc(an.area)}` : '';
  const injBadge = an.injection
    ? `<div style="margin-top:4px;"><span class="badge badge-rose" style="font-size:11px;">+ 주사 마취</span></div>`
    : '';

  if (an.state === 'expired') {
    if (caps?.canSeeAnesthesiaSafetyAlert) {
      return `
        <div class="sla-banner danger" style="${prominent ? 'font-size:13px;padding:9px 11px;' : ''}">
          <div>
            <div class="num">
              <strong>마취 ${card.anesthesia.durationMin}분 완료 — 제거 필요</strong>${areaTxt}
              ${caps.canSeeAnesthesiaNeglectStats ? `<span class="badge badge-rose" style="margin-left:5px;">관리자 +${an.neglectMin}분</span>` : ''}
            </div>
            ${injBadge}
          </div>
        </div>
      `;
    }
    // 일반 원장·상담실장·코디: 감시/초과 문구 없이 도포 완료 상태만 깔끔 표시
    return `
      <div class="anest-elapsed-box" style="${prominent ? 'font-size:12.5px;padding:8px 10px;margin-top:6px;' : ''}">
        <div class="num"><strong>마취 ${card.anesthesia.durationMin}분 도포 완료</strong>${areaTxt}</div>
        ${injBadge}
      </div>
    `;
  }
  if (an.state === 'running') {
    return `
      <div class="sla-banner warn" style="${prominent ? 'font-size:13px;padding:9px 11px;' : ''}">
        <div>
          <div class="num">마취 ${card.anesthesia.durationMin}분 진행중 · ${an.remainMin}분 남음 (${fmtMin(an.endMin)} 종료${areaTxt})</div>
          ${injBadge}
        </div>
      </div>
    `;
  }
  return `
    <div class="anest-elapsed-box" style="${prominent ? 'font-size:12.5px;padding:8px 10px;margin-top:6px;' : ''}">
      <div class="num">
        <strong>마취 ${card.anesthesia.durationMin}분 완료</strong> · 제거 후 <strong style="color:${an.sinceEndMin >= 20 ? 'var(--signal-rose)' : 'var(--accent-teal-dark)'};">${an.sinceEndMin}분 경과</strong>${areaTxt}
      </div>
      ${injBadge}
    </div>
  `;
}

function renderCard(state, card, stage, busyDoctorIds, caps, { dimmed = false, softOther = false } = {}) {
  const partType = getCardPartType(card);
  const desigDoc = getDoctorById(state.doctors, card.designatedDoctorId);
  const loc = getCardLocation(card);
  const pts = getCardPoints(card);
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const callDelay = getCardCallDelayMin(card, state.simMinutes);
  const handoverDelay = getAftercareHandoverDelayMin(card, state.simMinutes);
  const outRisk = getOuttimeRisk(card, state.simMinutes, state.settings);
  const delayInfo = getCardDelayAccumulation(card, state.simMinutes, state.settings, caps);
  const prepInfo = stage === 'prep' ? getPrepPriorityInfo(card, state.simMinutes) : null;
  const offline = isOfflineLocked(state);

  const isAnestSafetyDanger = an.state === 'expired' && caps.canSeeAnesthesiaSafetyAlert;
  const isCallDanger = stage === 'waiting' && callDelay !== null && callDelay >= state.settings.slaCallToStartMin;
  const hasHoldWarning = card.procedures.some((p) => p.status !== 'completed' && p.holdReason);
  const cardSlaCls = isAnestSafetyDanger || isCallDanger || hasHoldWarning || outRisk.level === 'danger' ? 'sla-danger' : outRisk.level === 'warn' || delayInfo.isDelayed ? 'sla-warn' : '';

  const regMin = card.timestamps?.arrivedMin ?? card.timestamps?.registeredMin ?? state.simMinutes;
  const completedMin = card.timestamps?.completedMin ?? null;
  const totalStayMin = completedMin != null ? Math.max(0, completedMin - regMin) : Math.max(0, state.simMinutes - regMin);
  const outLabel = outRisk.label;
  const todayDate = state.ui.recordDate || '2026-12-29';
  const cardSales = (state.cosmeticSales || []).filter((s) => !s.canceledAt && s.chartNo === card.chartNo && s.date === todayDate);
  const cardSalesTotal = cardSales.reduce((acc, s) => acc + (Number(s.price) || 0) * (Number(s.qty) || 1), 0);
  const cardComments = Array.isArray(card.comments) ? card.comments : [];

  return `
    <article class="p-card part-${partType} ${cardSlaCls} ${dimmed ? 'card-dimmed' : ''} ${softOther ? 'card-other-dimmed' : ''}">
      <div class="card-top">
        <div class="card-top-row">
          <div class="card-id">
            <span class="chart-no num">#${esc(card.chartNo)}</span>
            ${card.tags?.includes('★') ? '<span class="vip-star">★</span>' : ''}
            <span class="cust-name">${esc(card.name)}</span>
            <span class="badge badge-slate num">${pts}P</span>
            ${countNeedsCheck(card.procedures) ? '<span class="badge badge-amber">확인 필요</span>' : ''}
            ${card.postPayPending ? '<span class="badge badge-amber">💳 후수납 추가</span>' : ''}
            ${card.consultPending ? '<span class="badge badge-rose">💬 추가상담 대기</span>' : ''}
          </div>
          <div style="display:flex;gap:3px;align-items:center;">
            ${caps.canAddProc ? `<button class="btn btn-xs btn-ghost" data-action="open-add-proc-to-card" data-card-id="${esc(card.id)}" title="추가 시술 · 상담 · 가격안내">+추가</button>` : ''}
            <button class="btn btn-xs btn-ghost" data-action="open-waterfall-modal" data-card-id="${esc(card.id)}">타임라인</button>
            ${card.stage !== 'cancelled' && card.stage !== 'completed' && !caps.isCounselor ? `<button class="btn btn-xs btn-ghost" data-action="cancel-card" data-card-id="${esc(card.id)}" title="취소">✕</button>` : ''}
          </div>
        </div>
        <div class="card-top-row">
          <div class="meta-row">
            <span style="color:var(--ink-secondary);font-weight:600;white-space:nowrap;">지정: ${esc(desigDoc ? desigDoc.name : '미지정')}</span>
            <span class="badge ${loc ? 'badge-nurse' : 'badge-slate'}">위치: ${esc(loc || '미배정')}</span>
            ${dimmed && desigDoc && state.currentDoctorId && desigDoc.id !== state.currentDoctorId ? `<span class="badge badge-amber">타 원장(${esc(desigDoc.name)}) 지정</span>` : ''}
          </div>
        <!-- 통합 시간 흐름 바: 내원 → 희망/퇴실 · 지연 누적 -->
        <div class="card-time-strip num">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span><strong>내원 ${fmtMin(regMin)}</strong></span>
            <span>→</span>
            ${
              completedMin != null
                ? `<span style="color:var(--accent-teal-dark);font-weight:800;">퇴실 ${fmtMin(completedMin)} (총 ${totalStayMin}분)</span>`
                : card.outTime
                ? `<button class="outtime-btn ${outRisk.level === 'danger' ? 'set' : outRisk.level === 'warn' ? 'warn' : 'set-calm'} num" data-action="open-outtime-modal" data-card-id="${esc(card.id)}">희망 ${esc(outLabel)}</button>`
                : `<button class="outtime-btn num" data-action="open-outtime-modal" data-card-id="${esc(card.id)}">+ 희망아웃타임</button>`
            }
            ${delayInfo.currentStageWaitMin >= 5 && (stage === 'reception' || stage === 'desk') ? `<span class="badge badge-amber num">${esc(delayInfo.currentStageLabel)} ${delayInfo.currentStageWaitMin}분</span>` : ''}
            ${delayInfo.totalDelayMin > 0 ? `<span class="badge ${delayInfo.isDelayed ? 'badge-rose' : 'badge-amber'} num" title="접수·상담·콜·인계에서 실제 지연·막힘이 누적된 시간">지연 +${delayInfo.totalDelayMin}분</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
            ${card.prescriptionStatus !== 'none' ? `<span class="badge ${isRxUrgentBlocker(card) ? 'badge-rose' : card.prescriptionStatus === 'needed' || card.prescriptionStatus === 'entered' ? 'badge-amber' : 'badge-green'}">${RX_STATUS_LABELS[card.prescriptionStatus]}</span>` : ''}
            ${card.rxOverride ? `<span class="badge badge-amber" title="${esc(card.rxOverride.reasonText)}">예외해제(${esc(card.rxOverride.by)})</span>` : ''}
          </div>
        </div>
      </div>

      ${
        outRisk.level === 'danger' || outRisk.level === 'warn'
          ? `<div class="sla-banner ${outRisk.level === 'danger' ? 'danger' : 'warn'}">
               <span>⏰ 아웃타임 경고 · ${esc(outRisk.reason)}</span>
             </div>`
          : ''
      }

      <!-- 마취 상태 (3단계 역할 분리) -->
      ${renderAnesthesiaBadgeBlock(card, an, { caps })}

      ${
        stage === 'waiting' && callDelay !== null
          ? `<div class="sla-banner ${isCallDanger ? 'danger' : 'warn'}">
               <span class="num">시술대기 +${callDelay}분</span>
               <span>${isCallDanger ? `기준(${state.settings.slaCallToStartMin}분) 초과` : '원장 입실 대기'}</span>
             </div>`
          : ''
      }

      ${
        stage === 'aftercare' && card.timestamps.aftercareStartMin == null && handoverDelay !== null
          ? `<div class="sla-banner ${handoverDelay >= state.settings.slaAftercareHandoverMin ? 'danger' : 'warn'}">
               <span class="num">원장 종료 후 인계 대기 +${handoverDelay}분</span>
               ${caps.canOperateAftercare ? `<button class="btn btn-xs btn-primary" data-action="start-aftercare" data-card-id="${esc(card.id)}">후관리 시작</button>` : ''}
             </div>`
          : ''
      }

      ${
        card.prescriptionStatus === 'needed' || card.prescriptionStatus === 'entered'
          ? `<div class="rx-lock-banner">
               <span>${card.prescriptionStatus === 'needed' ? '🔒 처방전 대기(원장 미입력) — 귀가 보류' : '💊 처방 입력 완료 — 데스크 전달·수납 확인 필요'}</span>
               <div style="display:flex;gap:4px;flex-shrink:0;">
                 ${card.prescriptionStatus === 'needed' && caps.canOverrideRxLock ? `<button class="btn btn-xs btn-amber" data-action="open-rx-override-modal" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>VegaS 확인 · 예외 해제</button>` : ''}
                 ${card.prescriptionStatus === 'entered' && caps.canOperateAftercare ? `<button class="btn btn-xs btn-primary" data-action="mark-rx-dispensed" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>전달·수납 완료</button>` : ''}
               </div>
             </div>`
          : ''
      }

      ${card.requestNote ? `<div class="request-box">요청: ${esc(card.requestNote)}</div>` : ''}

      <!-- 카드별 전 직군 코멘트 (원장 선제 준비 요청 · 간호/코디 메모 — 작성자·직군 표시) -->
      ${
        cardComments.length > 0 || stage !== 'cancelled'
          ? `<div class="card-comments-box">
               ${cardComments
                 .map(
                   (cm) => `
                 <div class="card-comment-item ${cm.isPrepRequest ? 'prep-req' : ''}">
                   <span class="badge ${cm.role === '원장' ? 'badge-nurse' : cm.role === '간호팀' ? 'badge-rose' : cm.role === '관리팀' ? 'badge-esthetic' : 'badge-slate'}" style="font-size:10px;">
                     ${esc(cm.author)} · ${esc(cm.role)}
                   </span>
                   <span style="flex:1;">${cm.isPrepRequest ? '<strong>[준비요청]</strong> ' : ''}${esc(cm.text)}</span>
                   <span class="num" style="font-size:10px;color:var(--ink-muted);">${esc(cm.time)}</span>
                 </div>
               `
                 )
                 .join('')}
               ${
                 stage !== 'cancelled'
                   ? `<div class="card-comment-compose">
                        <input class="input card-comment-input" data-comment-card-id="${esc(card.id)}" placeholder="${caps.isDoctor && stage === 'prep' ? '간호·관리팀에 준비 요청 코멘트 남기기...' : '코멘트 입력 (직군·이름 자동 표기)...'}" />
                        <button class="btn btn-xs" data-action="add-card-comment" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>${caps.isDoctor && stage === 'prep' ? '준비요청' : '코멘트'}</button>
                      </div>`
                   : ''
               }
             </div>`
          : ''
      }

      <!-- 홈케어 제품 판매 내역 (카드·데스크 수납 연동 및 즉시 취소) -->
      ${
        cardSales.length > 0
          ? `<div class="card-homecare-box">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                 <strong style="font-size:11.5px;color:var(--accent-teal-dark);">🧴 홈케어 판매 (${cardSales.length}건 · 수납 +${fmtPrice(cardSalesTotal)})</strong>
               </div>
               ${cardSales
                 .map((s) => {
                   const canCancel = !offline && (s.staffName === state.currentUserName || caps.canEditOthersPersonal);
                   return `
                     <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;font-size:11.5px;padding:2px 0;">
                       <span><strong>${esc(s.nameSnapshot)}</strong> ×${s.qty} <span class="num">(${fmtPrice(s.price * s.qty)})</span> · <span style="color:var(--ink-muted);">판매: ${esc(s.staffName)}</span></span>
                       ${canCancel ? `<button class="btn btn-xs btn-danger-outline" data-action="${s.staffName === state.currentUserName ? 'cancel-cosmetic-sale' : 'admin-cancel-cosmetic-sale'}" data-sale-id="${esc(s.id)}">취소</button>` : ''}
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
          : ''
      }

      <!-- 준비중: 간호·관리팀 전용 준비 체크 + 미완료 항목 안내 + 간호 인라인 메모 (원장·상담실장은 읽기 전용 요약!) -->
      ${stage === 'prep' ? renderPrepControls(state, card, caps, prepInfo) : ''}

      <!-- 시술 항목별 독립 상태 목록 (드래그 순서 변경 + 묶음 콜/시작 + 양방향 삭제) -->
      <div class="proc-list">
        ${card.procedures.map((p, idx) => renderProcItem(state, card, p, idx, stage, busyDoctorIds, caps)).join('')}
      </div>

      ${renderStageBatchControls(state, card, stage, busyDoctorIds, caps)}

      ${renderCardFooterActions(state, card, stage, caps)}
    </article>
  `;
}

function renderPrepControls(state, card, caps, prepInfo) {
  const loc = getCardLocation(card);
  if (!caps.canOperatePrep) {
    return `
      <div style="font-size:11.5px;color:var(--ink-secondary);background:var(--bg-subtle);padding:6px 8px;border-radius:6px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <span>준비 현황:</span>
        <span>${card.prepChecks.cleansed ? '✓ 세안' : '☐ 세안'}</span>
        <span>${card.prepChecks.medReady ? '✓ 약물·장비' : '☐ 약물·장비'}</span>
        <span>${card.prepChecks.consentSigned ? '✓ 동의서' : '☐ 동의서'}</span>
        ${card.nurseMemo ? `<span style="color:var(--accent-teal-dark);font-weight:700;">· 간호메모: ${esc(card.nurseMemo)}</span>` : ''}
      </div>
    `;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:5px;">
      ${
        prepInfo && prepInfo.missing.length > 0
          ? `<div style="font-size:11px;color:#9A3412;background:#FFF7ED;padding:4px 7px;border-radius:5px;">
               남은 준비: <strong>${esc(prepInfo.missing.join(' · '))}</strong>
             </div>`
          : `<div style="font-size:11px;color:#166534;background:#DCFCE7;padding:4px 7px;border-radius:5px;font-weight:700;">
               ✓ 준비 완료 — 아래에서 원장님 콜 가능
             </div>`
      }
      <div class="prep-checks">
        <button class="prep-chip ${card.prepChecks.cleansed ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="cleansed">${card.prepChecks.cleansed ? '✓' : '☐'} 세안</button>
        <button class="prep-chip ${card.prepChecks.medReady ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="medReady">${card.prepChecks.medReady ? '✓' : '☐'} 약물·장비</button>
        <button class="prep-chip ${card.prepChecks.consentSigned ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="consentSigned">${card.prepChecks.consentSigned ? '✓' : '☐'} 동의서</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        <button class="btn btn-xs" data-action="open-room-modal" data-card-id="${esc(card.id)}">
          ${loc ? `현재 위치: ${esc(loc)}` : '현재 위치 배정'}
        </button>
        <button class="btn btn-xs" data-action="open-assign-doc-modal" data-card-id="${esc(card.id)}">+ 지정원장</button>
        <button class="btn btn-xs" data-action="start-anesthesia" data-card-id="${esc(card.id)}" data-min="${state.settings.defaultAnesthesiaMin}">마취 ${state.settings.defaultAnesthesiaMin}분</button>
        <button class="btn btn-xs" data-action="open-anesthesia-modal" data-card-id="${esc(card.id)}">마취 상세/주사</button>
      </div>
      <input class="input" style="padding:4px 8px;font-size:11.5px;" placeholder="간호·관리팀 현장 메모 (예: 면도 완료, 겔 준비됨)" value="${esc(card.nurseMemo || '')}" data-action="edit-nurse-memo" data-card-id="${esc(card.id)}" />
    </div>
  `;
}

function renderProcItem(state, card, proc, idx, stage, busyDoctorIds, caps) {
  const loc = getCardLocation(card);
  const offline = isOfflineLocked(state);

  // 2단계 삭제 보호: 1차 클릭으로 취소선 삭제된 시술은 삭제 권한 보유자만 복구 또는 2차 영구삭제 가능
  if (proc.deleted) {
    return `
      <div class="proc-item proc-deleted">
        <div class="proc-row">
          <div>
            <span class="badge badge-slate">삭제됨</span>
            <span class="proc-name" style="text-decoration:line-through;color:var(--ink-muted);">${esc(proc.name)}</span>
            <span class="proc-sub" style="text-decoration:line-through;">(${esc(proc.optionLabel)})</span>
          </div>
          ${
            caps.canDeleteProcInPrep
              ? `<div style="display:flex;gap:4px;flex-shrink:0;">
                   <button class="btn btn-xs btn-primary" data-action="restore-deleted-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>↩ 복구</button>
                   <button class="btn btn-xs btn-danger-outline" data-action="purge-deleted-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''} title="기록까지 완전히 제거">✕ 영구삭제</button>
                 </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  const isFocused =
    (stage === 'prep' && ['unprepared', 'prep', 'anesthesia'].includes(proc.status)) ||
    (stage === 'waiting' && proc.status === 'waiting') ||
    (stage === 'in_progress' && proc.status === 'in_progress');
  const statusBadgeCls =
    proc.status === 'completed' ? 'badge-green' :
    proc.status === 'in_progress' ? 'badge-nurse' :
    proc.status === 'waiting' ? 'badge-combo' :
    proc.status === 'anesthesia' ? 'badge-amber' : 'badge-slate';
  const procDoc = getDoctorById(state.doctors, proc.doctorId);
  const canDrag = (stage === 'desk' || stage === 'prep') && (caps.canOperatePrep || caps.canOperateDesk || caps.isCounselor);
  const canDel = (stage === 'desk' || stage === 'prep') && proc.status !== 'completed' && caps.canDeleteProcInPrep;
  const canSeeStartControls = caps.canStartFinishProcDirect || caps.canStartFinishProcProxy;

  const readyDocProcs = activeProcs(card).filter((p) => ['unprepared', 'prep', 'anesthesia'].includes(p.status) && p.needsDoctor);
  const showPrepBundleChk = stage === 'prep' && isFocused && caps.canOperatePrep && proc.needsDoctor && readyDocProcs.length >= 2;
  const waitingProcs = activeProcs(card).filter((p) => p.status === 'waiting');
  const showWaitBundleChk = stage === 'waiting' && isFocused && canSeeStartControls && waitingProcs.length >= 2;

  return `
    <div class="proc-item ${isFocused ? 'focused' : ''} ${proc.status === 'completed' ? 'done' : ''} ${proc.holdReason ? 'hold-flagged' : ''} ${canDrag ? 'draggable-proc' : ''}"
      ${canDrag ? `draggable="true" data-drag-scope="card" data-card-id="${esc(card.id)}" data-drag-idx="${idx}"` : ''}>
      <div class="proc-row">
        <div style="display:flex;align-items:flex-start;gap:5px;">
          ${showPrepBundleChk ? `<input type="checkbox" class="prep-call-chk" data-card-id="${esc(card.id)}" value="${esc(proc.uid)}" checked style="margin-top:2px;width:15px;height:15px;" title="함께 원장님 콜할 시술 선택" />` : ''}
          ${showWaitBundleChk ? `<input type="checkbox" class="wait-start-chk" data-card-id="${esc(card.id)}" value="${esc(proc.uid)}" checked style="margin-top:2px;width:15px;height:15px;" title="함께 시작할 시술 선택 (체크 해제 시 나머지 시술은 대기에 유지)" />` : ''}
          ${canDrag ? `<span class="drag-handle" title="드래그해 시술 순서 변경">⋮⋮</span>` : ''}
          <div>
            <span class="badge ${statusBadgeCls}">${PROC_STATUS_LABELS[proc.status]}</span>
            <span class="badge ${proc.part === '간호' ? 'badge-nurse' : proc.part === '관리' ? 'badge-esthetic' : 'badge-amber'}">${proc.part}</span>
            <span class="proc-name">${esc(proc.name)}</span>
            <span class="proc-sub">(${esc(proc.optionLabel)} · ${esc(proc.targetZone || '-')})</span>
            ${proc.sleep ? '<span class="badge badge-rose">수면</span>' : ''}
            ${procDoc ? `<span class="proc-sub">· ${esc(procDoc.name)}</span>` : ''}
            ${proc.holdReason ? `<div style="margin-top:3px;"><span class="badge badge-rose">⚠ 보류 복귀: ${esc(proc.holdReason)}</span></div>` : ''}
            ${proc.memo ? `<div class="proc-sub">메모: ${esc(proc.memo)}</div>` : ''}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
          <span class="num" style="font-size:11px;color:var(--ink-muted);">${proc.needsCheck || proc.noPoints ? '미정' : `${proc.points}P`}</span>
          ${proc.status === 'completed' && !proc.needsDoctor && (caps.canOperatePrep || caps.canRevertCompletedProc) && stage !== 'completed' ? `<button class="btn btn-xs" data-action="revert-solo-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''} title="관리 단독 완료 취소">↩ 취소</button>` : ''}
          ${stage === 'waiting' && isFocused && canSeeStartControls ? `<button class="btn btn-xs btn-ghost" data-action="return-proc-prep" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" title="준비중으로 되돌리기">↩</button>` : ''}
          ${canDel ? `<button class="btn btn-xs btn-ghost" data-action="delete-card-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" title="1차 취소선 삭제 (복구 가능)">✕</button>` : ''}
        </div>
      </div>

      ${renderNeedsCheck(state.catalog, proc, card.id)}

      <!-- 준비중 탭: 단독 1건 원장 콜 / 관리 단독 완료 / 원장 실수 되돌리기 즉시 복구 -->
      ${
        stage === 'prep' && isFocused && caps.canOperatePrep && !showPrepBundleChk
          ? `<div style="display:flex;gap:5px;flex-wrap:wrap;">
               ${
                 proc.needsDoctor
                   ? `<button class="btn btn-xs btn-blue" data-action="call-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${loc && !offline ? '' : 'disabled'}>
                        ${loc ? '원장님 콜' : '위치 배정 후 콜'}
                      </button>`
                   : `<button class="btn btn-xs btn-primary" data-action="complete-solo-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>관리 단독 완료</button>`
               }
             </div>`
          : stage === 'prep' && isFocused && caps.canOperatePrep && !proc.needsDoctor
          ? `<div style="display:flex;gap:5px;flex-wrap:wrap;">
               <button class="btn btn-xs btn-primary" data-action="complete-solo-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>관리 단독 완료</button>
             </div>`
          : ''
      }

      ${
        stage === 'prep' && isFocused && proc.returnedFromWaiting && caps.isDoctor && !caps.canOperatePrep
          ? `<div style="display:flex;gap:5px;flex-wrap:wrap;">
               <button class="btn btn-xs btn-blue" data-action="restore-proc-waiting" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>↩ 실수 복구 (시술대기로)</button>
             </div>`
          : ''
      }

      <!-- 진행중 탭: 실수 되돌리기 / 보류(사유 선택) / 이 시술 완료 -->
      ${
        stage === 'in_progress' && isFocused && canSeeStartControls
          ? `<div style="display:flex;gap:5px;flex-wrap:wrap;">
               <button class="btn btn-xs" data-action="revert-proc-to-waiting" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>↩ 시술대기로</button>
               <button class="btn btn-xs" data-action="open-hold-modal" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>보류 (사유 선택)</button>
               <button class="btn btn-xs ${caps.canStartFinishProcProxy ? 'btn-amber' : 'btn-primary'}" data-action="finish-single-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>
                 ${caps.canStartFinishProcProxy ? '대리 시술 완료' : '이 시술 완료'}
               </button>
             </div>`
          : ''
      }
    </div>
  `;
}

// 카드 단위 묶음 원장 콜(준비중) & 묶음 시술 시작(시술대기, 점심 원장 지정 허용)
function renderStageBatchControls(state, card, stage, busyDoctorIds, caps) {
  const loc = getCardLocation(card);
  const offline = isOfflineLocked(state);

  if (stage === 'prep' && caps.canOperatePrep) {
    const readyDocProcs = activeProcs(card).filter((p) => ['unprepared', 'prep', 'anesthesia'].includes(p.status) && p.needsDoctor);
    if (readyDocProcs.length >= 2) {
      return `
        <div style="display:flex;gap:6px;align-items:center;padding-top:4px;">
          <button class="btn btn-sm btn-blue btn-block" data-action="call-proc-bundle" data-card-id="${esc(card.id)}" data-bundle-btn="call" ${loc && !offline ? '' : 'disabled'}>
            ${loc ? `선택 시술 묶음 원장님 콜 (${readyDocProcs.length}건 · 알림 1회)` : '현재 위치 배정 후 묶음 콜 가능'}
          </button>
        </div>
      `;
    }
    return '';
  }

  const canSeeStartControls = caps.canStartFinishProcDirect || caps.canStartFinishProcProxy;
  if (stage === 'waiting' && canSeeStartControls) {
    const waitingProcs = activeProcs(card).filter((p) => p.status === 'waiting');
    if (waitingProcs.length === 0) return '';

    const chosenDocId = waitingProcs.find((p) => p.doctorId)?.doctorId || card.designatedDoctorId || '';
    const chosenDoc = getDoctorById(state.doctors, chosenDocId);
    const chosenBlocked = chosenDoc ? isDoctorBlockedForCall(chosenDoc) : false;
    const isOtherDocStart =
      caps.isDoctor &&
      state.currentDoctorId &&
      Boolean(chosenDocId) &&
      chosenDocId !== state.currentDoctorId;

    return `
      <div style="display:flex;flex-direction:column;gap:6px;padding-top:6px;border-top:1px solid var(--border-light);">
        <div style="font-size:11px;color:var(--ink-muted);display:flex;justify-content:space-between;align-items:center;">
          <span>담당 원장 선택 (점심중 원장 지정·대기 가능)</span>
          ${waitingProcs.length >= 2 ? `<span>체크된 시술 묶음 시작</span>` : ''}
        </div>
        <div class="chip-grid" style="margin-top:0;">
          ${state.doctors
            .map((d) => {
              const onLunch = isDoctorBlockedForCall(d);
              const busy = busyDoctorIds.has(d.id);
              const selected = chosenDocId === d.id;
              const tag = onLunch ? ' (점심중)' : busy ? ' (시술중)' : '';
              return `<button class="chip ${selected ? 'active' : ''}" data-action="pick-card-waiting-doc" data-card-id="${esc(card.id)}" data-doc-id="${esc(d.id)}">${esc(d.name)}${tag}</button>`;
            })
            .join('')}
        </div>
        ${!chosenDocId ? `<div style="font-size:11px;color:#9A3412;background:#FFF7ED;padding:4px 7px;border-radius:5px;">담당 원장을 선택해야 시술을 시작할 수 있습니다.</div>` : ''}
        ${chosenBlocked ? `<div style="font-size:11px;color:#92400E;background:#FEF3C7;padding:4px 7px;border-radius:5px;">${esc(chosenDoc.name)}님은 점심중입니다. 복귀 대기 상태로 두거나, 다른 원장을 선택해 바로 시작할 수 있습니다.</div>` : ''}
        <div style="display:flex;gap:6px;width:100%;">
          <button class="btn btn-sm" data-action="return-card-waiting-prep" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>되돌리기</button>
          <button class="btn btn-sm ${chosenBlocked || isOtherDocStart || caps.canStartFinishProcProxy ? 'btn-amber' : 'btn-blue'} btn-flex"
            data-action="start-proc-bundle" data-card-id="${esc(card.id)}" data-bundle-btn="start"
            data-doc-name="${esc(chosenDoc?.name || '')}" data-chosen-blocked="${chosenBlocked ? '1' : ''}" data-other-doc="${isOtherDocStart ? '1' : ''}" data-proxy="${caps.canStartFinishProcProxy ? '1' : ''}"
            ${!chosenDocId || offline ? 'disabled' : ''}>
            ${
              chosenBlocked
                ? `${esc(chosenDoc.name)} 점심 복귀 후 시작`
                : caps.canStartFinishProcProxy
                ? `대리 시술 시작 (${esc(chosenDoc?.name || '')})`
                : isOtherDocStart
                ? `타 원장(${esc(chosenDoc?.name)}) 지정 · 대신 시작`
                : waitingProcs.length >= 2
                ? `선택 시술 묶음 시작 (${waitingProcs.length}건)`
                : '시술 시작'
            }
          </button>
        </div>
      </div>
    `;
  }
  return '';
}

function renderCardFooterActions(state, card, stage, caps) {
  if (stage === 'reception') {
    if (!caps.isCounselor && !caps.isCoord && !caps.isAdmin) return '';
    return `
      <div class="card-actions">
        <button class="btn btn-sm" data-action="edit-card" data-card-id="${esc(card.id)}">내용 수정</button>
        <button class="btn btn-sm btn-primary btn-flex" data-action="finish-consult" data-card-id="${esc(card.id)}">상담·수납 완료 → 업무방</button>
      </div>
    `;
  }
  if (stage === 'desk') {
    return `
      <div class="card-actions">
        ${caps.canRegisterEdit ? `<button class="btn btn-sm" data-action="edit-card" data-card-id="${esc(card.id)}">시술 수정</button>` : ''}
        ${caps.canOperateDesk ? `<button class="btn btn-sm btn-orange btn-flex" data-action="confirm-cleansing" data-card-id="${esc(card.id)}">세안 확인 → 준비중</button>` : `<span style="font-size:11.5px;color:var(--ink-muted);align-self:center;">세안 확인은 코디/간호/관리팀에서 진행</span>`}
      </div>
    `;
  }
  if (stage === 'aftercare') {
    const c = card.aftercareChecks || { soothing: false, prescription: false, payment: false, smsSent: false };
    const preKeys = [...new Set(card.procedures.map((p) => {
      const cat = state.catalog.find((x) => x.id === p.catalogId);
      const opt = cat?.options.find((o) => o.id === p.optionId);
      return opt?.precautionKey || cat?.precautionKey;
    }).filter(Boolean))];
    const rxBlocked = card.prescriptionStatus === 'needed' || card.prescriptionStatus === 'entered';
    const postPayBlocked = Boolean(card.postPayPending);
    const procUnfinished = hasUnfinishedProcs(card);
    const offline = isOfflineLocked(state);

    const missingChecks = [];
    if (!c.soothing) missingChecks.push('진정·마무리');
    if (!c.payment || postPayBlocked) missingChecks.push(postPayBlocked ? '후수납 확인' : '수납 확인');
    if (!c.smsSent) missingChecks.push('주의사항 문자');
    const checksIncomplete = missingChecks.length > 0;

    if (!caps.canOperateAftercare) {
      return `
        <div style="border-top:1px solid var(--border-light);padding-top:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <span style="font-size:11.5px;color:var(--ink-muted);">후관리·귀가 체크 진행 중</span>
          ${caps.canRevertCompletedProc ? `<button class="btn btn-xs" data-action="open-revert-completed-modal" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>↩ 시술 완료 취소</button>` : ''}
        </div>
      `;
    }

    return `
      <div style="border-top:1px solid var(--border-light);padding-top:7px;display:flex;flex-direction:column;gap:6px;">
        <div class="prep-checks">
          <button class="prep-chip ${c.soothing ? 'done' : ''}" data-action="toggle-aftercare-check" data-card-id="${esc(card.id)}" data-key="soothing" ${offline ? 'disabled' : ''}>${c.soothing ? '✓' : '☐'} 진정·마무리</button>
          <button class="prep-chip ${c.payment && !postPayBlocked ? 'done' : ''}" data-action="toggle-aftercare-check" data-card-id="${esc(card.id)}" data-key="payment" ${offline ? 'disabled' : ''}>${c.payment && !postPayBlocked ? '✓' : '☐'} ${postPayBlocked ? '후수납 확인 필요' : '수납 확인'}</button>
          <button class="prep-chip ${c.smsSent ? 'done' : ''}" data-action="toggle-aftercare-check" data-card-id="${esc(card.id)}" data-key="smsSent" ${offline ? 'disabled' : ''}>${c.smsSent ? '✓' : '☐'} 주의사항 문자</button>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${preKeys.length ? `<button class="btn btn-xs" data-action="open-precautions-modal" data-keys="${esc(preKeys.join(','))}">주의사항 문자 (${preKeys.length}종)</button>` : ''}
          ${caps.canRecordHomecare ? `<button class="btn btn-xs" data-action="open-card-cosmetic-modal" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>🧴 홈케어 판매</button>` : ''}
          ${caps.canRevertCompletedProc ? `<button class="btn btn-xs" data-action="open-revert-completed-modal" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>↩ 시술 완료 취소</button>` : ''}
        </div>
        <button class="btn btn-sm btn-primary btn-block" data-action="complete-checkout" data-card-id="${esc(card.id)}" ${rxBlocked || procUnfinished || checksIncomplete || offline ? 'disabled' : ''}>
          ${
            offline
              ? '오프라인 — 연결 복구 후 귀가 처리'
              : rxBlocked
              ? '처방전 확인 또는 예외 해제 후 귀가 가능'
              : procUnfinished
              ? '미완료 시술 있어 귀가 불가'
              : checksIncomplete
              ? `체크 필요: ${missingChecks.join(', ')}`
              : '최종 귀가 완료 처리'
          }
        </button>
      </div>
    `;
  }
  if (stage === 'completed') {
    const offline = isOfflineLocked(state);
    return `
      <div class="card-actions">
        <button class="btn btn-xs" data-action="open-memo-modal" data-card-id="${esc(card.id)}">${card.completedMemo ? '완료 메모 수정' : '완료 메모 작성'}</button>
        ${caps.canRecordHomecare ? `<button class="btn btn-xs" data-action="open-card-cosmetic-modal" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>🧴 홈케어 판매</button>` : ''}
        ${caps.canOperateAftercare ? `<button class="btn btn-xs" data-action="revert-checkout" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>↩ 후관리로 되돌리기</button>` : ''}
      </div>
      ${card.completedMemo ? `<div style="font-size:11.5px;color:var(--ink-secondary);background:var(--bg-subtle);padding:5px 7px;border-radius:5px;">메모: ${esc(card.completedMemo)}</div>` : ''}
    `;
  }
  if (stage === 'cancelled') {
    return `
      <div class="card-actions">
        <button class="btn btn-xs btn-primary" data-action="restore-card" data-card-id="${esc(card.id)}">업무방으로 복구</button>
        <button class="btn btn-xs btn-danger-outline" data-action="delete-card" data-card-id="${esc(card.id)}">취소 내역 삭제</button>
      </div>
    `;
  }
  return '';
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

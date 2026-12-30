import { CONSULT_ROOMS, PRECAUTIONS } from './data.js?v=3.1.1';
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
  getCardDispositions,
  getCardLocation,
  getCardPartType,
  getCardPoints,
  getDoctorById,
  getOuttimeRisk,
  getPrepPriorityInfo,
  getQuickOuttimePresets,
  getRoleCaps,
  getSedationSafetyStatus,
  hasInProgressProc,
  hasUnfinishedProcs,
  isCardMine,
  isCardSedationVisible,
  isDoctorBlockedForCall,
  isDoctorPlanLunchNow,
  isOfflineLocked,
  isRxUrgentBlocker,
  parseSmartTimeInput,
  searchCatalogOptions,
} from './state.js?v=3.1.1';
import { renderArchitecturalSvg, renderNurseDeviceBar, renderRoomsView } from './ui-pages.js?v=3.1.1';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

let currentRenderAnim = {};

export function renderOpsView(state, draft, anim = {}) {
  currentRenderAnim = anim || {};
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

  const mobTab = state.ui.mobileTab || 'board';
  return `
    <div class="ops-workspace mobile-tab-${esc(mobTab)}">
      <div class="ops-col-chat" style="width:${chatW}px;">
        ${renderChatPanel(state)}
      </div>
      <div class="col-resizer" data-resize="chat" title="좌우로 드래그해 채팅 창 너비 조절"></div>

      <div class="ops-right-area">
        ${showBriefingOverlay ? renderFocusedBriefingOverlay(state, activeCard, briefingRemain) : ''}
        <div class="ops-col-center" style="width:${centerW}px;">
          ${showWorkpad ? renderDoctorWorkpad(state, activeCard, anim) : renderRegPanel(state, draft, caps)}
        </div>
        <div class="col-resizer" data-resize="center" title="좌우로 드래그해 중앙 패널 너비 조절"></div>
        <div class="ops-col-board">
          ${renderBoardPanel(state, caps, anim)}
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

export function renderChatPanel(state) {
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
                .map((m, idx) => {
                  const isMine = m.sender === state.currentUserName;
                  const prev = idx > 0 ? msgs[idx - 1] : null;
                  const grouped = Boolean(prev && prev.sender === m.sender && prev.time === m.time);
                  const quoteHtml = m.replyTo
                    ? `<button type="button" class="chat-quote chat-quote-btn" data-action="jump-chat-msg" data-msg-id="${esc(m.replyTo.msgId || '')}" data-reply-sender="${esc(m.replyTo.sender || '')}" data-reply-text="${esc((m.replyTo.text || '').slice(0, 40))}" title="원문 메시지로 이동">
                         <span class="chat-quote-top"><strong>↩ ${esc(m.replyTo.sender)}에게 답장</strong><span class="chat-quote-jump">원문 ↗</span></span>
                         <span class="chat-quote-text">${esc(m.replyTo.text)}</span>
                       </button>`
                    : '';
                  return `
                <div class="chat-msg ${isMine ? 'is-mine' : 'is-other'} ${grouped ? 'is-grouped' : ''}" data-chat-msg-id="${esc(m.id)}">
                  ${
                    grouped
                      ? ''
                      : `<div class="chat-msg-head">
                           <span class="chat-sender">${esc(m.sender)}</span>
                           <span class="chat-role-badge">${esc(m.role)}</span>
                         </div>`
                  }
                  <div class="chat-bubble-row">
                    <div class="chat-bubble bg-${esc(m.bg || 'white')}">
                      ${quoteHtml}
                      <div class="chat-bubble-text">${esc(m.text)}</div>
                    </div>
                    <div class="chat-side-meta">
                      <span class="chat-time num">${esc(m.time)}</span>
                      <button type="button" class="chat-reply-link" data-action="reply-chat" data-msg-id="${esc(m.id)}">답장</button>
                    </div>
                  </div>
                </div>
              `;
                })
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

// 원장 전용 중앙 상시 패널: 제자리 아코디언(In-Place Single Expand)
// - 카드가 다른 위치로 이동·텔레포트하지 않고, 클릭한 고객 행이 그 자리에서 바로 펼쳐지고 나머지는 1줄로 접힘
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
  const openCardId = state.ui.workpadCardId || (activeCard ? activeCard.id : '');

  // 1) 진행중 · 미완료(처방/차팅) 목록을 하나의 고정 리스트로 정렬 (긴급 귀가보류 처방 > 시술중 > 처방 대기 > 차팅 대기)
  const validCards = state.cards.filter((c) => c.stage !== 'cancelled');
  const activeQueue = [];
  const activeQueueIds = new Set();

  for (const c of validCards) {
    const myInProg = docId && c.stage === 'active' && activeProcs(c).some((p) => p.status === 'in_progress' && p.doctorId === docId);
    const needsRx = c.prescriptionStatus === 'needed' && (!docId || !c.prescriptionDoctorId || c.prescriptionDoctorId === docId);
    const isUrgentRx = needsRx && isRxUrgentBlocker(c);
    const needsChart = c.chartStatus === 'pending' && (!docId || !c.chartDoctorId || c.chartDoctorId === docId);

    if (!myInProg && !needsRx && !needsChart) continue;
    const kind = isUrgentRx ? 'urgent' : myInProg ? 'inprog' : needsRx ? 'rx' : 'chart';
    const order = isUrgentRx ? 0 : myInProg ? 1 : needsRx ? 2 : 3;
    activeQueue.push({ card: c, kind, order });
    activeQueueIds.add(c.id);
  }
  activeQueue.sort((a, b) => a.order - b.order);

  // 2) 오늘 내 완료 시술 (이미 차팅·처방까지 끝난 고객들 — 평소엔 1줄 접힘, 펼치면 각 행이 제자리에서 열림)
  const todayDoneCards = docId
    ? validCards
        .filter((c) => !activeQueueIds.has(c.id) && activeProcs(c).some((p) => p.status === 'completed' && p.doctorId === docId))
        .map((c) => {
          const myDone = activeProcs(c).filter((p) => p.status === 'completed' && p.doctorId === docId);
          const lastEnd = Math.max(0, ...myDone.map((p) => Number(p.endMin) || 0));
          return { card: c, myDone, lastEnd };
        })
        .sort((a, b) => b.lastEnd - a.lastEnd)
    : [];

  const doneHasOpen = todayDoneCards.some((x) => x.card.id === openCardId);
  const showDoneList = Boolean(state.ui.todayDoneExpanded || doneHasOpen);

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

      <div class="reg-body" id="rx-queue-section">
        <!-- ① 진행중 · 미완료(처방/차팅) 제자리 아코디언 목록 -->
        ${
          activeQueue.length === 0
            ? `<div style="border:1.5px dashed var(--border-mid);border-radius:10px;padding:16px 12px;text-align:center;color:var(--ink-muted);font-size:12px;">
                 <div style="font-weight:700;color:var(--ink-secondary);margin-bottom:3px;">진행 · 미완료 차팅 없음</div>
                 우측 <strong>시술대기</strong>에서 <strong>시술 시작</strong>을 누르면 여기에 열립니다.
               </div>`
            : `<div class="wp-section-label">
                 <span>진행 · 미완료 (${activeQueue.length}건)</span>
                 <span style="font-weight:500;">클릭한 행만 제자리 펼침</span>
               </div>
               <div class="wp-stack">
                 ${activeQueue
                   .map(({ card: c, kind }) => renderWorkpadAccordionItem(state, c, kind, openCardId === c.id))
                   .join('')}
               </div>`
        }

        <!-- ② 오늘 내 완료 시술 (평소엔 1줄 접힘, 펼치면 클릭한 고객이 바로 그 행에서 열림) -->
        ${
          todayDoneCards.length > 0
            ? `<div class="workpad-accordion" style="margin-top:4px;">
                 <button type="button" class="workpad-acc-btn" data-action="toggle-today-done">
                   <span>오늘 내 완료 시술 <strong class="num">(${todayDoneCards.length}명)</strong></span>
                   <span style="font-size:11px;color:var(--ink-muted);">${showDoneList ? '접기 ▴' : '목록 ▾'}</span>
                 </button>
                 ${
                   showDoneList
                     ? `<div class="workpad-acc-body">
                          <div class="wp-stack">
                            ${todayDoneCards
                              .map(({ card: c, lastEnd }) => renderWorkpadAccordionItem(state, c, 'review', openCardId === c.id, lastEnd))
                              .join('')}
                          </div>
                        </div>`
                     : ''
                 }
               </div>`
            : ''
        }
      </div>
    </section>
  `;
}

function renderWorkpadAccordionItem(state, card, kind, isOpen, lastEndMin = 0) {
  const inProgProcs = activeProcs(card).filter((p) => p.status === 'in_progress' && p.doctorId === state.currentDoctorId);
  const isInProgress = inProgProcs.length > 0;
  const remainOtherProcs = activeProcs(card).filter((p) => p.status !== 'completed' && !inProgProcs.some((x) => x.uid === p.uid));
  const doneProcs = activeProcs(card).filter((p) => p.status === 'completed');
  const loc = getCardLocation(card) || '-';
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const caps = getRoleCaps(state);
  const offline = isOfflineLocked(state);
  const needsRx = card.prescriptionStatus === 'needed';
  const rxAlreadyDone = card.prescriptionStatus === 'entered' || card.prescriptionStatus === 'dispensed';
  const isReviewMode = kind === 'review';

  const badgeHtml =
    kind === 'urgent'
      ? `<span class="badge badge-rose">귀가 보류 · 처방</span>`
      : kind === 'inprog'
      ? `<span class="badge badge-nurse">시술중 · ${esc(loc)}</span>`
      : kind === 'rx'
      ? `<span class="badge badge-amber">처방 · 차팅</span>`
      : kind === 'chart'
      ? `<span class="badge badge-esthetic">차팅 중</span>`
      : `<span class="badge badge-slate">완료</span>`;

  const procSummary = (isInProgress ? inProgProcs : doneProcs.length ? doneProcs : activeProcs(card))
    .map((p) => p.name)
    .slice(0, 2)
    .join(' + ');

  return `
    <div class="wp-item kind-${kind} ${isOpen ? 'is-open' : ''}" data-workpad-card-id="${esc(card.id)}">
      <button type="button" class="wp-item-row" data-action="toggle-workpad-card" data-card-id="${esc(card.id)}">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;">
          ${badgeHtml}
          <strong style="font-size:${isOpen ? '14.5px' : '13px'};white-space:nowrap;">${esc(card.name)}</strong>
          ${!isOpen ? `<span style="font-size:11.5px;color:var(--ink-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(procSummary)}</span>` : `<span class="num" style="font-size:11.5px;color:var(--ink-muted);">#${esc(card.chartNo)}</span>`}
        </div>
        <span class="num" style="font-size:11px;color:var(--ink-muted);flex-shrink:0;">
          ${isReviewMode && lastEndMin && !isOpen ? `${fmtMin(lastEndMin)} ` : ''}${isOpen ? '▴' : '▾'}
        </span>
      </button>

      ${
        isOpen
          ? `<div class="wp-item-body">
               ${!isInProgress && !isReviewMode ? `<div style="font-size:11px;color:var(--accent-teal-dark);background:var(--accent-teal-soft);padding:4px 8px;border-radius:6px;">환자는 후관리로 인계되었습니다. 완료를 누르면 오늘 완료 목록으로 접힙니다.</div>` : ''}
               ${card.requestNote ? `<div class="request-line-v2"><strong>요청</strong> ${esc(card.requestNote)}</div>` : ''}
               ${isInProgress ? renderAnesthesiaBadgeBlock(card, an, { caps }) : ''}

               ${
                 isInProgress
                   ? `<div>
                        <div class="field-label">
                          <span>완료 체크할 시술</span>
                          <div style="display:flex;gap:5px;align-items:center;">
                            <span style="font-weight:600;color:var(--ink-muted);">${remainOtherProcs.length ? `후속 ${remainOtherProcs.length}건` : '마지막 시술'}</span>
                            <button class="btn btn-xs btn-blue" data-action="reopen-briefing" data-card-id="${esc(card.id)}">도면</button>
                          </div>
                        </div>
                        <div style="display:flex;flex-direction:column;gap:4px;">
                          ${inProgProcs
                            .map(
                              (p) => `
                            <label style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border:1px solid var(--border-light);border-radius:6px;background:var(--bg-subtle);cursor:pointer;font-size:12px;">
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
                      </div>`
                   : `<div style="font-size:12px;color:var(--ink-secondary);">
                        <strong>시술:</strong> ${esc(doneProcs.map((p) => `${p.name}(${p.optionLabel})`).join(' + ') || '-')}
                      </div>`
               }

               <div>
                 <div class="field-label">
                   <span>시술 · 차팅 메모</span>
                   <div style="display:flex;gap:4px;">
                     <button class="btn btn-xs" data-action="copy-chart-memo" data-card-id="${esc(card.id)}">복사</button>
                     <button class="btn btn-xs" data-action="open-vegas-placeholder" data-card-id="${esc(card.id)}">VegaS 열기</button>
                   </div>
                 </div>
                 <textarea id="workpad-chart-memo" class="textarea" rows="${state.ui.workpadWide ? 8 : 4}"
                   placeholder="샷수·에너지·반응·특이사항 입력"
                   data-action="edit-workpad-memo" data-card-id="${esc(card.id)}">${esc(card.chartMemo || '')}</textarea>
               </div>

               ${
                 rxAlreadyDone
                   ? `<div style="font-size:11.5px;color:#166534;background:#DCFCE7;padding:5px 8px;border-radius:6px;font-weight:700;">
                        ✓ ${card.prescriptionStatus === 'dispensed' ? '처방전 전달·수납 완료됨' : '처방 입력 완료됨 (데스크 전달 대기)'}
                      </div>`
                   : `<label style="display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border:1.5px solid ${needsRx ? 'var(--signal-rose)' : 'var(--border-light)'};background:${needsRx ? '#FFF5F5' : 'var(--bg-subtle)'};border-radius:7px;cursor:pointer;">
                        <div>
                          <strong style="font-size:12px;color:${needsRx ? 'var(--signal-rose)' : 'var(--ink-primary)'};">약 처방 필요 (데스크 귀가 보류)</strong>
                          <div style="font-size:10.5px;color:var(--ink-muted);">체크하면 데스크 귀가가 보류되며 처방 완료 시 해제됩니다</div>
                        </div>
                        <input type="checkbox" data-action="toggle-workpad-rx" data-card-id="${esc(card.id)}" ${needsRx ? 'checked' : ''} style="width:17px;height:17px;" />
                      </label>`
               }

               ${
                 isInProgress
                   ? `<div style="display:flex;gap:6px;">
                        <button class="btn btn-sm" data-action="open-hold-modal" data-card-id="${esc(card.id)}" data-uid="${esc(inProgProcs[0]?.uid || '')}" ${offline ? 'disabled' : ''}>보류</button>
                        <button class="btn btn-primary btn-flex" data-action="complete-workpad-procs" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>
                          ${remainOtherProcs.length ? '시술 완료 (남은 시술 전환)' : '시술 완료 → 후관리 인계'}
                        </button>
                      </div>`
                   : isReviewMode
                   ? `<div style="display:flex;gap:6px;">
                        <button class="btn btn-sm btn-block" data-action="toggle-workpad-card" data-card-id="${esc(card.id)}">접기</button>
                      </div>`
                   : `<div style="display:flex;gap:6px;">
                        <button class="btn ${needsRx ? 'btn-danger' : 'btn-primary'} btn-block" data-action="finish-workpad-charting" data-card-id="${esc(card.id)}" ${offline && needsRx ? 'disabled' : ''}>
                          ${needsRx ? '✓ 처방 · 차팅 완료 (귀가 보류 해제)' : '✓ 차팅 완료'}
                        </button>
                      </div>`
               }
             </div>`
          : ''
      }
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

export function renderDraftProcResultsHtml(catalog, query = '', categoryFilter = '') {
  const { items, totalCount } = searchCatalogOptions(catalog, query, categoryFilter, 40);
  if (items.length === 0) {
    return `<div style="padding:12px;text-align:center;font-size:11.5px;color:var(--ink-muted);">일치하는 시술이 없습니다. 다른 키워드나 초성으로 검색해 보세요.</div>`;
  }
  return `
    ${items
      .map(
        (it) => `
      <button type="button" class="proc-search-item" data-action="add-draft-proc" data-cat-id="${esc(it.catId)}" data-opt-id="${esc(it.optId)}">
        <span class="proc-search-main">
          <span class="badge ${it.part === '간호' ? 'badge-nurse' : it.part === '관리' ? 'badge-esthetic' : 'badge-amber'}">${esc(it.part)}</span>
          <strong>${esc(it.name)}</strong>
          <span class="proc-search-opt">${esc(it.label)}</span>
        </span>
        <span class="proc-search-meta num">
          <span style="color:var(--ink-muted);">${esc(it.category)}</span>
          <strong>${it.points}P</strong>
          <span class="proc-add-plus">+</span>
        </span>
      </button>
    `
      )
      .join('')}
    ${
      totalCount > items.length
        ? `<div style="padding:6px 8px;text-align:center;font-size:11px;color:var(--ink-muted);border-top:1px solid var(--border-light);">상위 ${items.length}건 표시 (전체 ${totalCount}건) — 검색어를 더 입력해 좁혀 주세요</div>`
        : ''
    }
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
  const categories = [...new Set((state.catalog || []).map((c) => c.category).filter(Boolean))];
  const procQuery = draft.procQuery || '';
  const procCat = draft.procCategory || '';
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
            <span>시술 검색 · 추가 (클릭 즉시 추가 · 드래그 순서 변경)<span class="req">*</span></span>
            <span class="badge badge-slate num">합계 ${totalP}P${countNoPoints(draft.procedures) ? ' · 미정 포함' : ''}</span>
          </div>
          <div class="proc-search-input-wrap">
            <input id="draft-proc-search" type="text" class="input" placeholder="시술·카테고리·초성 검색 (예: 보톡스, 제모, ㅂㅌㅅ, 300샷)" value="${esc(procQuery)}" autocomplete="off" />
            ${procQuery ? `<button type="button" class="btn btn-xs btn-ghost proc-search-clear" data-action="clear-draft-proc-search" title="검색어 지우기">✕</button>` : ''}
          </div>
          <div class="smart-time-chips" style="margin-top:5px;" id="draft-proc-cat-chips">
            <button type="button" class="smart-time-chip ${!procCat ? 'is-active' : ''}" data-action="pick-draft-proc-cat" data-cat="">전체</button>
            ${categories
              .map(
                (cat) => `<button type="button" class="smart-time-chip ${procCat === cat ? 'is-active' : ''}" data-action="pick-draft-proc-cat" data-cat="${esc(cat)}">${esc(cat)}</button>`
              )
              .join('')}
          </div>
          <div id="draft-proc-results" class="proc-search-list">
            ${renderDraftProcResultsHtml(state.catalog, procQuery, procCat)}
          </div>

          <div class="selected-proc-list">
            ${draft.procedures
              .map((p, idx) => {
                const isDispLocked = p.disposition === 'deferred' || p.disposition === 'partial_cancel';
                return `
              <div class="selected-proc-item ${isDispLocked ? 'proc-disposition' : 'draggable-proc'}" ${isDispLocked ? '' : `draggable="true" data-drag-scope="draft" data-drag-idx="${idx}"`}>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                  <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                    ${isDispLocked ? `<span class="badge ${p.disposition === 'partial_cancel' ? 'badge-rose' : 'badge-amber'}">${p.disposition === 'partial_cancel' ? '부분취소 잠금' : '이월 잠금'}</span>` : `<span class="drag-handle" title="드래그해서 순서 변경">⋮⋮</span>`}
                    <span class="badge badge-slate num">${idx + 1}</span>
                    <span class="badge ${p.part === '간호' ? 'badge-nurse' : p.part === '관리' ? 'badge-esthetic' : 'badge-amber'}">${p.part}</span>
                    <strong>${esc(p.name)}</strong> (${esc(p.optionLabel)})
                  </div>
                  ${isDispLocked ? `<span style="font-size:10.5px;color:var(--ink-muted);">카드에서 전용 원복</span>` : `<button class="btn btn-xs btn-ghost" data-action="remove-draft-proc" data-idx="${idx}" title="삭제">✕</button>`}
                </div>
                ${renderNeedsCheck(state.catalog, p)}
                ${
                  isDispLocked
                    ? `<div style="font-size:11px;color:var(--ink-secondary);margin-top:4px;">정산 추적 항목은 일반 수정에서 삭제할 수 없습니다.</div>`
                    : `<div style="display:flex;gap:6px;margin-top:5px;align-items:center;">
                         <input class="input" style="padding:4px 7px;font-size:11.5px;" placeholder="시술 메모" value="${esc(p.memo)}" data-action="edit-draft-proc-memo" data-idx="${idx}" />
                         ${
                           state.settings.enableSedation
                             ? `<label style="white-space:nowrap;font-size:11.5px;display:inline-flex;align-items:center;gap:3px;">
                                  <input type="checkbox" ${p.sleep ? 'checked' : ''} data-action="toggle-draft-proc-sleep" data-idx="${idx}" /> 수면
                                </label>`
                             : ''
                         }
                       </div>`
                }
              </div>
            `;
              })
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
            <input type="text" class="input num" placeholder="1630 · 4시반 · +1시간" value="${esc(draft.outTime)}" data-draft-smart-time="outTime" autocomplete="off" />
            ${(() => {
              const p = parseSmartTimeInput(draft.outTime, state.simMinutes);
              const presets = getQuickOuttimePresets(state.simMinutes).relative.slice(0, 3);
              return `
                <div id="draft-outtime-preview" class="smart-time-preview ${p ? 'ok' : draft.outTime ? 'err' : ''}">
                  ${p ? `→ <strong>${esc(p.hhmm)}</strong> (${esc(p.note)})` : draft.outTime ? '형식 예: 1630, 4시반, 오후 2시 30분, +1시간' : ''}
                </div>
                <div class="smart-time-chips" style="margin-top:4px;">
                  ${presets.map((pr) => `<button type="button" class="smart-time-chip" data-action="pick-draft-outtime" data-hhmm="${esc(pr.hhmm)}">${esc(pr.label)}</button>`).join('')}
                  ${draft.outTime ? `<button type="button" class="smart-time-chip" data-action="pick-draft-outtime" data-hhmm="">지움</button>` : ''}
                </div>
              `;
            })()}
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

function renderBoardPanel(state, caps, anim = {}) {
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
        ${renderNurseDeviceBar(state, caps)}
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

        <div style="margin-top:9px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input class="input" style="flex:1;min-width:200px;" placeholder="고객명 · 차트번호 · 시술명 · 현재 위치 · 간호 메모 검색" value="${esc(state.ui.searchQuery)}" data-action="board-search" />
          <div class="sub-tabs" title="카드 밀도 전환 (컴팩트 모드에서 카드 클릭 시 상세 펼침)">
            <button class="sub-tab ${!state.ui.compactCards ? 'active' : ''}" data-action="set-compact-cards" data-compact="0">상세 카드</button>
            <button class="sub-tab ${state.ui.compactCards ? 'active' : ''}" data-action="set-compact-cards" data-compact="1">컴팩트 카드</button>
          </div>
          ${
            activeStage === 'completed'
              ? `<button class="btn btn-sm" data-action="toggle-hide-esthetic">${state.ui.hideCompletedEsthetic ? '관리 시술 표시' : '관리 단독 숨김'}</button>`
              : ''
          }
        </div>

        ${renderStageBody(state, activeStage, stageCards, busyDoctorIds, caps, anim)}
      `
      }
    </section>
  `;
}

function renderStageBody(state, stage, cards, busyDoctorIds, caps, anim = {}) {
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

const CONTRA_RE = /알레르기|금기|임신|항응고|아스피린|켈로이드|쇼크|부작용/;

// 카드용 조건부 마취 정보 (시술대기 N분과 동일하면 중복 숨김, 앞 시술 경과로 다르면서 20분↑ 시만 승격)
function renderAnesthesiaCardTag(card, an, stage, caps, callDelay = null) {
  if (an.state === 'none') return '';
  const areaTxt = an.area ? `(${esc(an.area)})` : '';
  const tags = [];
  if (an.injection) {
    tags.push(`<span class="clin-chip clin-chip-warn">+ 주사 마취</span>`);
  }
  if (an.state === 'expired') {
    if (caps?.canSeeAnesthesiaSafetyAlert) return tags.join(''); // 상단 단일 경고에서 표시
    if (stage === 'prep') tags.push(`<span class="clin-chip">마취 완료${areaTxt}</span>`);
  } else if (an.state === 'running') {
    if (stage === 'prep' || caps?.isClinicalSupport) {
      tags.push(`<span class="clin-chip clin-chip-warn num">마취 ${an.remainMin}분 남음${areaTxt}</span>`);
    }
  } else if (an.state === 'finished') {
    // 시술대기 N분과 동일한 숫자(±1분)이면 중복 생략; 앞 시술 거쳐 다르고 20분↑일 때만 노출
    const sameAsCallWait = stage === 'waiting' && callDelay != null && Math.abs(an.sinceEndMin - callDelay) <= 1;
    if (!sameAsCallWait && an.sinceEndMin >= 20) {
      tags.push(`<span class="clin-chip clin-chip-warn num">마취후 ${an.sinceEndMin}분${areaTxt}</span>`);
    }
  }
  return tags.join('');
}

function renderCard(state, card, stage, busyDoctorIds, caps, { dimmed = false, softOther = false } = {}) {
  const partType = getCardPartType(card);
  const desigDoc = getDoctorById(state.doctors, card.designatedDoctorId);
  const loc = getCardLocation(card);
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const callDelay = getCardCallDelayMin(card, state.simMinutes);
  const handoverDelay = getAftercareHandoverDelayMin(card, state.simMinutes);
  const outRisk = getOuttimeRisk(card, state.simMinutes, state.settings);
  const delayInfo = getCardDelayAccumulation(card, state.simMinutes, state.settings, caps);
  const prepInfo = stage === 'prep' ? getPrepPriorityInfo(card, state.simMinutes, state.settings) : null;
  const offline = isOfflineLocked(state);

  const isAnestSafetyDanger = an.state === 'expired' && caps.canSeeAnesthesiaSafetyAlert;
  // 일반 대기로 재촉하지 않고, 실제 퇴실 약속(아웃타임)·안전(금기/마취제거/보류)만 강하게 강조
  const hasHoldWarning = activeProcs(card).some((p) => p.status !== 'completed' && p.holdReason);
  const hasContraNote = CONTRA_RE.test(card.requestNote || '') || (card.comments || []).some((cm) => CONTRA_RE.test(cm.text || ''));
  const cardEdgeCls =
    hasContraNote || isAnestSafetyDanger || hasHoldWarning || outRisk.level === 'danger'
      ? 'card-edge-danger'
      : outRisk.level === 'warn'
      ? 'card-edge-warn'
      : '';

  const regMin = card.timestamps?.arrivedMin ?? card.timestamps?.registeredMin ?? state.simMinutes;
  const completedMin = card.timestamps?.completedMin ?? null;
  const totalStayMin = completedMin != null ? Math.max(0, completedMin - regMin) : Math.max(0, state.simMinutes - regMin);
  const todayDate = state.ui.recordDate || '2026-12-29';
  const cardSales = (state.cosmeticSales || []).filter((s) => !s.canceledAt && s.chartNo === card.chartNo && s.date === todayDate);
  const cardSalesTotal = cardSales.reduce((acc, s) => acc + (Number(s.price) || 0) * (Number(s.qty) || 1), 0);
  const cardComments = Array.isArray(card.comments) ? card.comments : [];
  const commentOpen = state.ui.openCommentCardId === card.id;
  const dispositions = getCardDispositions(card);
  const unsettledDisps = dispositions.filter((p) => !p.deskSettled);
  const showSedation = isCardSedationVisible(card, state.settings);
  const hasActiveSedation = activeProcs(card).some((p) => p.sleep) || Boolean(card.sedation?.enabled);

  // 컴팩트 카드 모드 (개별 펼침 상태가 아닐 때 2줄 요약 + 핵심 경고 항상 노출)
  const expandedIds = Array.isArray(state.ui.expandedCardIds) ? state.ui.expandedCardIds : [];
  if (state.ui.compactCards && !expandedIds.includes(card.id)) {
    const filteredProcs = activeProcs(card).filter((p) => stage === 'completed' || stage === 'aftercare' || p.status !== 'completed');
    const coreProcs = filteredProcs.map((p) => p.name).slice(0, 2).join(' + ');
    const moreCnt = Math.max(0, filteredProcs.length - 2);
    return `
      <article class="p-card p-card-compact part-${partType} ${cardEdgeCls} ${dimmed ? 'card-dimmed' : ''} ${softOther ? 'card-other-dimmed' : ''}">
        <div class="card-top-row" style="cursor:pointer;" data-action="toggle-card-expand" data-card-id="${esc(card.id)}" title="클릭해서 상세 펼치기">
          <div class="card-id">
            <span class="loc-pill ${loc ? 'assigned' : ''}">${esc(loc || '미배정')}</span>
            <span class="cust-name">${esc(card.name)}</span>
            <span class="chart-no num">#${esc(card.chartNo)}</span>
            ${card.tags?.includes('★') ? '<span class="vip-star">★</span>' : ''}
            ${hasContraNote ? '<span class="badge badge-rose">⚠ 금기</span>' : ''}
            ${hasActiveSedation ? '<span class="badge badge-rose">수면</span>' : ''}
            ${unsettledDisps.length ? `<span class="badge badge-amber">이월·환불 ${unsettledDisps.length}</span>` : ''}
            ${card.prescriptionStatus === 'needed' ? `<span class="badge ${isRxUrgentBlocker(card) ? 'badge-rose' : 'badge-amber'}">처방대기</span>` : ''}
            ${hasHoldWarning ? '<span class="badge badge-rose">보류</span>' : ''}
            ${outRisk.level === 'danger' ? `<span class="badge badge-rose num">~${esc(card.outTime)}</span>` : stage === 'waiting' && callDelay !== null ? `<span class="badge badge-slate num">대기 ${callDelay}분</span>` : ''}
          </div>
          <button class="btn-icon-quiet" data-action="toggle-card-expand" data-card-id="${esc(card.id)}">▾</button>
        </div>
        <div class="card-top-row" style="font-size:12px;color:var(--ink-secondary);">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <strong style="color:var(--ink-primary);">${esc(coreProcs || '후관리')}</strong>${moreCnt ? ` 외 ${moreCnt}건` : ''}${desigDoc ? ` · 지정 ${esc(desigDoc.name)}` : ''}${an.injection ? ' · +주사마취' : ''}
          </span>
          <span class="num" style="font-size:11px;flex-shrink:0;">
            ${completedMin != null ? `퇴실 ${fmtMin(completedMin)}` : stage === 'waiting' && callDelay !== null ? `대기 ${callDelay}분` : `내원 ${fmtMin(regMin)}`}
          </span>
        </div>
      </article>
    `;
  }

  // 3자 합의 시간 표시 단일화: 카드 헤더 우측에는 시간 숫자 딱 1개만 (누적 지연·기준 초과 문구 제거, 색으로만 단계 구분)
  // 아웃타임 위험/임박 시 아웃타임이 현 단계 대기시간을 대체해 최우선 승격
  let headerTimePill = '';
  if (stage === 'completed' && completedMin != null) {
    headerTimePill = `<span class="card-timer-pill num">퇴실 ${fmtMin(completedMin)} · ${totalStayMin}분</span>`;
  } else if (outRisk.level === 'danger' || outRisk.level === 'warn') {
    headerTimePill = `<button class="card-timer-pill ${outRisk.level === 'danger' ? 'danger' : 'warn'} num" style="border:none;cursor:pointer;font-family:inherit;" data-action="open-outtime-modal" data-card-id="${esc(card.id)}" title="${esc(outRisk.reason)}">~${esc(outRisk.label)}</button>`;
  } else if (stage === 'waiting' && callDelay !== null) {
    headerTimePill = `<span class="card-timer-pill num">대기 ${callDelay}분</span>`;
  } else if (stage === 'in_progress') {
    const inProg = activeProcs(card).find((p) => p.status === 'in_progress');
    if (inProg && inProg.startMin != null) {
      const elapsed = Math.max(0, state.simMinutes - inProg.startMin);
      const est = Number(inProg.expectedMin) || 15;
      headerTimePill = `<span class="card-timer-pill ${elapsed > est ? 'warn' : ''} num">${elapsed}/${est}분</span>`;
    }
  } else if ((stage === 'reception' || stage === 'desk') && delayInfo.currentStageWaitMin > 0) {
    headerTimePill = `<span class="card-timer-pill ${delayInfo.currentStageWaitMin >= 10 ? 'warn' : ''} num">대기 ${delayInfo.currentStageWaitMin}분</span>`;
  } else if (card.outTime) {
    headerTimePill = `<button class="card-timer-pill num" style="border:none;cursor:pointer;font-family:inherit;" data-action="open-outtime-modal" data-card-id="${esc(card.id)}">~${esc(card.outTime)}</button>`;
  }

  // 카드당 핵심 행동 경고 슬롯 (안전/처방잠금/인계지연 등 즉시 조치 필요 시에만, 정상 시 0개)
  const criticalSignals = [];
  if (isAnestSafetyDanger) {
    criticalSignals.push(`
      <div class="card-signal danger">
        <span class="num"><strong>마취 ${card.anesthesia.durationMin}분 완료 · 제거 필요</strong>${an.area ? ` (${esc(an.area)})` : ''}${caps.canSeeAnesthesiaNeglectStats ? ` · 관리자 +${an.neglectMin}m` : ''}</span>
      </div>
    `);
  }
  if (card.prescriptionStatus === 'needed' || card.prescriptionStatus === 'entered') {
    criticalSignals.push(`
      <div class="card-signal ${isRxUrgentBlocker(card) || card.prescriptionStatus === 'needed' ? 'danger' : 'warn'}">
        <span>${card.prescriptionStatus === 'needed' ? '처방 미입력 · 귀가 보류' : '처방 입력 완료 · 데스크 전달 확인'}</span>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          ${card.prescriptionStatus === 'needed' && caps.canOverrideRxLock ? `<button class="btn btn-xs btn-amber" data-action="open-rx-override-modal" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>예외 해제</button>` : ''}
          ${card.prescriptionStatus === 'entered' && caps.canOperateAftercare ? `<button class="btn btn-xs btn-primary" data-action="mark-rx-dispensed" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>전달 완료</button>` : ''}
        </div>
      </div>
    `);
  }
  if (stage === 'aftercare' && card.timestamps.aftercareStartMin == null && handoverDelay !== null && handoverDelay >= state.settings.slaAftercareHandoverMin) {
    criticalSignals.push(`
      <div class="card-signal danger">
        <span class="num">후관리 인계 대기 ${handoverDelay}분</span>
        ${caps.canOperateAftercare ? `<button class="btn btn-xs btn-primary" data-action="start-aftercare" data-card-id="${esc(card.id)}">후관리 시작</button>` : ''}
      </div>
    `);
  }

  // 조건부 필수 임상 태그 (지정 원장 · + 주사 마취 · 조건부 마취 경과 — 있을 때만 표시, 없으면 공간 0)
  const clinChips = [];
  if (desigDoc) {
    const isOtherDesig = Boolean(state.currentDoctorId && desigDoc.id !== state.currentDoctorId);
    clinChips.push(`<span class="clin-chip ${isOtherDesig ? 'clin-chip-warn' : 'clin-chip-doc'}">지정 · ${esc(desigDoc.name)}</span>`);
  }
  const anestTagHtml = renderAnesthesiaCardTag(card, an, stage, caps, callDelay);
  if (anestTagHtml) clinChips.push(anestTagHtml);
  if (card.rxOverride) {
    clinChips.push(`<span class="clin-chip clin-chip-warn" title="${esc(card.rxOverride.reasonText)}">처방예외(${esc(card.rxOverride.by)})</span>`);
  }

  // 요청사항 + 코멘트 통합 블록('확인 · 전달') 구성 — 알레르기/금기 키워드는 최상단 빨간 줄 분리
  const hasNotes = Boolean(card.requestNote) || cardComments.length > 0;
  const reqIsContra = CONTRA_RE.test(card.requestNote || '');
  const outtimeAlreadyInHeader = headerTimePill.includes('open-outtime-modal');
  const headerOuttimeBtn =
    stage !== 'completed' && stage !== 'cancelled' && !outtimeAlreadyInHeader
      ? card.outTime
        ? `<button class="btn-icon-quiet num" data-action="open-outtime-modal" data-card-id="${esc(card.id)}" title="희망 퇴실 시간(아웃타임) 수정">~${esc(card.outTime)}</button>`
        : `<button class="btn-icon-quiet num" data-action="open-outtime-modal" data-card-id="${esc(card.id)}" title="희망 퇴실 시간(아웃타임) 설정">+ 아웃타임</button>`
      : '';

  const isAnomalyUnassigned = (stage === 'prep' || stage === 'waiting') && !loc;
  const isAnomalyDelay =
    outRisk.level === 'danger' ||
    (callDelay !== null && callDelay >= state.settings.slaCallToStartMin) ||
    isAnestSafetyDanger ||
    isAnomalyUnassigned;
  const anomalyCls = isAnomalyDelay ? 'card-anomaly' : '';

  return `
    <article class="p-card part-${partType} ${cardEdgeCls} ${anomalyCls} ${dimmed ? 'card-dimmed' : ''} ${softOther ? 'card-other-dimmed' : ''} ${currentRenderAnim.expandedCardId === card.id ? 'anim-card-expand' : ''}">
      <!-- 1구역: 위치 + 이름 + 단일 시간 신호 -->
      <div class="card-head-v2">
        <div class="card-id">
          <span class="loc-pill ${loc ? 'assigned' : ''}">${esc(loc || '미배정')}</span>
          <span class="cust-name">${esc(card.name)}</span>
          <span class="chart-no num">#${esc(card.chartNo)}</span>
          ${card.tags?.includes('★') ? '<span class="vip-star">★</span>' : ''}
          ${hasActiveSedation ? '<span class="badge badge-rose">수면</span>' : ''}
          ${countNeedsCheck(card.procedures) ? '<span class="badge badge-amber">확인</span>' : ''}
          ${unsettledDisps.length ? `<span class="badge badge-amber">다음방문·환불 ${unsettledDisps.length}</span>` : ''}
          ${card.postPayPending ? '<span class="badge badge-amber">후수납</span>' : ''}
          ${card.consultPending ? '<span class="badge badge-rose">추가상담</span>' : ''}
        </div>
        <div class="card-head-right">
          ${headerTimePill}
          ${headerOuttimeBtn}
          ${state.ui.compactCards ? `<button class="btn-icon-quiet" data-action="toggle-card-expand" data-card-id="${esc(card.id)}" title="접기">▴</button>` : ''}
          ${stage !== 'cancelled' ? `<button class="btn-icon-quiet ${cardComments.length > 0 || commentOpen ? 'has-note' : ''}" data-action="toggle-comment-compose" data-card-id="${esc(card.id)}" title="확인·전달 메모 추가">${cardComments.length ? `💬${cardComments.length}` : '+ 전달'}</button>` : ''}
          ${caps.canAddProc ? `<button class="btn-icon-quiet" data-action="open-add-proc-to-card" data-card-id="${esc(card.id)}" title="추가 시술 · 상담 · 가격안내">+추가</button>` : ''}
          <button class="btn-icon-quiet" data-action="open-waterfall-modal" data-card-id="${esc(card.id)}" title="전체 타임라인 · 포인트 · 마취 상세">상세</button>
          ${card.stage !== 'cancelled' && card.stage !== 'completed' && !caps.isCounselor ? `<button class="btn-icon-quiet" data-action="cancel-card" data-card-id="${esc(card.id)}" title="취소">✕</button>` : ''}
        </div>
      </div>

      ${criticalSignals.join('')}

      ${
        showSedation && hasActiveSedation && (stage === 'prep' || stage === 'waiting' || stage === 'in_progress' || stage === 'aftercare')
          ? renderSedationSafetyBox(state, card, caps, offline)
          : ''
      }

      <!-- 2구역: 시술 전체 목록 (최우선 시선) -->
      <div class="proc-list-v2">
        ${card.procedures.map((p, idx) => renderProcItem(state, card, p, idx, stage, busyDoctorIds, caps)).join('')}
      </div>

      <!-- 조건부 핵심 태그 (지정 원장 · + 주사 마취 · 마취 20분↑ 초과 시만 노출) -->
      ${clinChips.length ? `<div class="clin-chips-row">${clinChips.join('')}</div>` : ''}

      <!-- 3구역: 확인 · 전달 통합 블록 (요청사항 + 직원/원장 코멘트 동일 카테고리) -->
      ${
        hasNotes || commentOpen
          ? `<div class="card-notes-box ${hasContraNote ? 'has-contra' : ''}">
               <div class="card-notes-head">
                 <span>확인 · 전달</span>
                 ${stage !== 'cancelled' && !commentOpen ? `<button class="btn-icon-quiet" data-action="toggle-comment-compose" data-card-id="${esc(card.id)}">+ 추가</button>` : ''}
               </div>
               ${
                 card.requestNote
                   ? `<div class="note-line ${reqIsContra ? 'is-contra' : ''}">
                        <span class="note-src ${reqIsContra ? 'src-contra' : 'src-cust'}">${reqIsContra ? '⚠ 금기' : '요청'}</span>
                        <span class="note-body">${esc(card.requestNote)}</span>
                      </div>`
                   : ''
               }
               ${cardComments
                 .map((cm) => {
                   const isContra = CONTRA_RE.test(cm.text || '');
                   return `
                     <div class="note-line ${isContra ? 'is-contra' : cm.isPrepRequest ? 'is-prep-req' : ''}">
                       <span class="note-src ${isContra ? 'src-contra' : ''}">${isContra ? '⚠ 금기' : esc(cm.author)}</span>
                       <span class="note-body">${cm.isPrepRequest ? '<strong>[준비요청]</strong> ' : ''}${esc(cm.text)}</span>
                       <span class="note-time num">${esc(cm.time)}</span>
                     </div>
                   `;
                 })
                 .join('')}
               ${
                 commentOpen && stage !== 'cancelled'
                   ? `<div class="card-comment-compose" style="margin-top:3px;">
                        <input class="input card-comment-input" data-comment-card-id="${esc(card.id)}" placeholder="${caps.isDoctor && stage === 'prep' ? '간호·관리팀에 준비 요청 남기기...' : '전달·주의사항 입력 (Enter)...'}" />
                        <button class="btn btn-xs btn-primary" data-action="add-card-comment" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>등록</button>
                      </div>`
                   : ''
               }
             </div>`
          : ''
      }

      ${
        cardSales.length > 0
          ? `<div class="card-homecare-box">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                 <strong style="font-size:11px;color:var(--accent-teal-dark);">🧴 홈케어 ${cardSales.length}건 (+${fmtPrice(cardSalesTotal)})</strong>
               </div>
               ${cardSales
                 .map((s) => {
                   const canCancel = !offline && (s.staffName === state.currentUserName || caps.canEditOthersPersonal);
                   return `
                     <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;font-size:11px;padding-top:2px;">
                       <span>${esc(s.nameSnapshot)} ×${s.qty} · ${esc(s.staffName)}</span>
                       ${canCancel ? `<button class="btn-icon-quiet" data-action="${s.staffName === state.currentUserName ? 'cancel-cosmetic-sale' : 'admin-cancel-cosmetic-sale'}" data-sale-id="${esc(s.id)}">취소</button>` : ''}
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
          : ''
      }

      <!-- 준비중: 간호·관리팀 전용 콤팩트 체크 -->
      ${stage === 'prep' ? renderPrepControls(state, card, caps, prepInfo) : ''}

      <!-- 4구역: 단일 라인 액션 푸터 -->
      ${renderStageBatchControls(state, card, stage, busyDoctorIds, caps)}
      ${renderCardFooterActions(state, card, stage, caps)}
    </article>
  `;
}

function renderPrepControls(state, card, caps, prepInfo) {
  const loc = getCardLocation(card);
  if (!caps.canOperatePrep) {
    return `
      <div class="card-meta-line">
        <span>${card.prepChecks.cleansed ? '✓세안' : '☐세안'}</span>
        <span class="meta-sep">·</span>
        <span>${card.prepChecks.medReady ? '✓약물·장비' : '☐약물·장비'}</span>
        <span class="meta-sep">·</span>
        <span>${card.prepChecks.consentSigned ? '✓동의서' : '☐동의서'}</span>
        ${card.nurseMemo ? `<span class="meta-sep">·</span><strong style="color:var(--accent-teal-dark);">${esc(card.nurseMemo)}</strong>` : ''}
      </div>
    `;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:5px;padding-top:2px;">
      <div class="prep-checks">
        <button class="prep-chip ${card.prepChecks.cleansed ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="cleansed">${card.prepChecks.cleansed ? '✓' : '☐'} 세안</button>
        <button class="prep-chip ${card.prepChecks.medReady ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="medReady">${card.prepChecks.medReady ? '✓' : '☐'} 약물·장비</button>
        <button class="prep-chip ${card.prepChecks.consentSigned ? 'done' : ''}" data-action="toggle-prep-check" data-card-id="${esc(card.id)}" data-key="consentSigned">${card.prepChecks.consentSigned ? '✓' : '☐'} 동의서</button>
        <button class="btn btn-xs" data-action="open-room-modal" data-card-id="${esc(card.id)}">${loc ? `위치:${esc(loc)}` : '+ 위치'}</button>
        <button class="btn btn-xs" data-action="open-assign-doc-modal" data-card-id="${esc(card.id)}">지정</button>
        ${
          state.settings.showCombinedCleanseAnestBtn && !card.prepChecks.cleansed && !card.anesthesia?.active
            ? `<button class="btn btn-xs btn-primary" data-action="cleanse-and-anesthesia" data-card-id="${esc(card.id)}" data-min="${state.settings.defaultAnesthesiaMin}">세안+마취</button>`
            : `<button class="btn btn-xs" data-action="start-anesthesia" data-card-id="${esc(card.id)}" data-min="${state.settings.defaultAnesthesiaMin}">마취 ${state.settings.defaultAnesthesiaMin}m</button>`
        }
        <button class="btn btn-xs" data-action="open-anesthesia-modal" data-card-id="${esc(card.id)}">상세</button>
      </div>
      <input class="input" style="padding:3px 7px;font-size:11px;border-color:transparent;background:var(--bg-subtle);" placeholder="간호 메모 (예: 면도 완료, 겔 세팅)" value="${esc(card.nurseMemo || '')}" data-action="edit-nurse-memo" data-card-id="${esc(card.id)}" />
    </div>
  `;
}

function renderSedationSafetyBox(state, card, caps, offline) {
  const sd = card.sedation || { enabled: true, fastingChecked: false, consentChecked: false, guardianChecked: false, recoveryStartMin: null, recoveryMin: 30, dischargeApprovedBy: '' };
  const safe = getSedationSafetyStatus(card, state.simMinutes);
  const canOperateSedation = caps.canOperatePrep || caps.canOperateAftercare || caps.isDoctor;
  const recElapsed = sd.recoveryStartMin != null ? Math.max(0, state.simMinutes - sd.recoveryStartMin) : null;
  const recRemain = recElapsed != null ? Math.max(0, (sd.recoveryMin || 30) - recElapsed) : null;

  return `
    <div style="background:#FFF1F2;border:1.5px solid #FDA4AF;border-radius:7px;padding:7px 9px;display:flex;flex-direction:column;gap:5px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <strong style="font-size:11.5px;color:#991B1B;">🩺 수면마취 안전 프로토콜</strong>
        ${
          sd.dischargeApprovedBy
            ? `<span class="badge badge-green">의료진 퇴실 승인 (${esc(sd.dischargeApprovedBy)})</span>`
            : recElapsed != null
            ? `<span class="badge ${recRemain === 0 ? 'badge-amber' : 'badge-rose'} num">회복실 ${recElapsed}분 경과${recRemain > 0 ? ` (${recRemain}분 남음)` : ' · 의식/보행 확인 후 승인 가능'}</span>`
            : canOperateSedation
            ? `<button class="btn btn-xs btn-danger-outline" data-action="start-sedation-recovery" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''}>회복실 타이머 시작 (30분)</button>`
            : `<span class="badge badge-slate">회복실 대기</span>`
        }
      </div>
      <div class="prep-checks">
        <button class="prep-chip ${sd.fastingChecked ? 'done' : ''}" data-action="toggle-sedation-check" data-card-id="${esc(card.id)}" data-key="fastingChecked" ${offline || !canOperateSedation ? 'disabled' : ''}>${sd.fastingChecked ? '✓' : '☐'} 금식 확인</button>
        <button class="prep-chip ${sd.consentChecked ? 'done' : ''}" data-action="toggle-sedation-check" data-card-id="${esc(card.id)}" data-key="consentChecked" ${offline || !canOperateSedation ? 'disabled' : ''}>${sd.consentChecked ? '✓' : '☐'} 수면 동의서</button>
        <button class="prep-chip ${sd.guardianChecked ? 'done' : ''}" data-action="toggle-sedation-check" data-card-id="${esc(card.id)}" data-key="guardianChecked" ${offline || !canOperateSedation ? 'disabled' : ''}>${sd.guardianChecked ? '✓' : '☐'} 보호자·귀가 확인</button>
        ${
          caps.isDoctor && !sd.dischargeApprovedBy
            ? `<button class="btn btn-xs btn-primary" data-action="approve-sedation-discharge" data-card-id="${esc(card.id)}" ${offline || !safe.canApproveDischarge ? 'disabled' : ''} title="${safe.canApproveDischarge ? '후관리·필수체크·회복시간 충족 — 퇴실 승인 가능' : '후관리 단계 진입 + 3개 안전 체크 + 회복 30분 충족 후 승인 가능'}">의료진 퇴실 승인</button>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderProcItem(state, card, proc, idx, stage, busyDoctorIds, caps) {
  const loc = getCardLocation(card);
  const offline = isOfflineLocked(state);

  // 부분 취소(환불 요청) · 당일 이월(다음 방문) 표시 — 단순 오입력 삭제와 분리!
  if (!proc.deleted && (proc.disposition === 'deferred' || proc.disposition === 'partial_cancel')) {
    const isCancel = proc.disposition === 'partial_cancel';
    return `
      <div class="proc-item proc-disposition ${isCancel ? 'disp-cancel' : 'disp-defer'}">
        <div class="proc-row">
          <div>
            <span class="badge ${isCancel ? 'badge-rose' : 'badge-amber'}">${isCancel ? '부분 취소 · 환불요청' : '다음 방문 (추후 진행)'}</span>
            <span class="proc-name">${esc(proc.name)}</span>
            <span class="proc-sub">(${esc(proc.optionLabel)})</span>
            ${proc.dispositionReason ? `<div class="proc-sub">사유: ${esc(proc.dispositionReason)} · ${esc(proc.dispositionBy || '')} (${esc(proc.dispositionAt || '')})</div>` : ''}
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0;align-items:center;">
            ${
              caps.canOperateAftercare
                ? `<button class="prep-chip ${proc.deskSettled ? 'done' : ''}" data-action="toggle-disposition-settled" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>${proc.deskSettled ? '✓ 데스크 정산확인' : '☐ 데스크 확인'}</button>`
                : `<span class="badge ${proc.deskSettled ? 'badge-green' : 'badge-slate'}">${proc.deskSettled ? '정산확인됨' : '데스크 확인대기'}</span>`
            }
            ${
              card.stage !== 'completed' && (caps.canDeleteProcInPrep || caps.isDoctor)
                ? `<button class="btn btn-xs" data-action="revert-proc-disposition" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''}>↩ 원복</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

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
  // 현재 탭과 상태가 다를 때만 상태 태그 표시 (시술대기 탭에서 모든 줄에 [시술대기] 반복 제거!)
  const showStatusPill = !isFocused && stage !== 'completed' && stage !== 'aftercare' && stage !== 'desk' && stage !== 'reception';

  return `
    <div class="proc-row-v2 ${isFocused ? 'is-focus' : ''} ${proc.status === 'completed' ? 'is-done' : ''} ${proc.holdReason ? 'is-hold' : ''} ${canDrag ? 'draggable-proc' : ''}"
      ${canDrag ? `draggable="true" data-drag-scope="card" data-card-id="${esc(card.id)}" data-drag-idx="${idx}"` : ''}>
      <div class="proc-row">
        <div style="display:flex;align-items:flex-start;gap:5px;min-width:0;">
          ${showPrepBundleChk ? `<input type="checkbox" class="prep-call-chk" data-card-id="${esc(card.id)}" value="${esc(proc.uid)}" checked style="margin-top:2px;width:14px;height:14px;flex-shrink:0;" title="함께 원장님 콜할 시술 선택" />` : ''}
          ${showWaitBundleChk ? `<input type="checkbox" class="wait-start-chk" data-card-id="${esc(card.id)}" value="${esc(proc.uid)}" checked style="margin-top:2px;width:14px;height:14px;flex-shrink:0;" title="함께 시작할 시술 선택" />` : ''}
          ${canDrag ? `<span class="drag-handle" title="드래그해 시술 순서 변경">⋮⋮</span>` : ''}
          <div style="min-width:0;">
            <span class="proc-name-v2">${esc(proc.name)}</span>
            <span class="proc-opt-v2">${esc(proc.optionLabel)}</span>
            ${showStatusPill ? `<span class="badge ${statusBadgeCls}" style="font-size:10px;padding:1px 5px;">${PROC_STATUS_LABELS[proc.status]}</span>` : ''}
            ${proc.sleep ? '<span class="badge badge-rose" style="font-size:10px;padding:1px 5px;">수면</span>' : ''}
            ${procDoc && stage === 'in_progress' ? `<span class="proc-opt-v2">· ${esc(procDoc.name)}</span>` : ''}
            ${proc.holdReason ? `<div style="margin-top:2px;"><span class="badge badge-rose">보류: ${esc(proc.holdReason)}</span></div>` : ''}
            ${proc.memo ? `<div class="proc-sub" style="margin-top:1px;">${esc(proc.memo)}</div>` : ''}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:3px;flex-shrink:0;">
          ${(caps.isDoctor || caps.isAdmin) && stage !== 'waiting' ? `<span class="num" style="font-size:11px;color:var(--ink-muted);">${proc.needsCheck || proc.noPoints ? '미정' : `${proc.points}P`}</span>` : ''}
          ${proc.status !== 'completed' && proc.status !== 'in_progress' && stage !== 'completed' && stage !== 'cancelled' && (caps.canDeleteProcInPrep || caps.isDoctor) ? `<button class="btn-icon-quiet" data-action="open-proc-disposition-modal" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''} title="오늘 미시행(다음 방문) 또는 부분 취소">다음 방문</button>` : ''}
          ${proc.status === 'completed' && !proc.needsDoctor && (caps.canOperatePrep || caps.canRevertCompletedProc) && stage !== 'completed' && stage !== 'cancelled' ? `<button class="btn-icon-quiet" data-action="revert-solo-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''} title="관리 단독 완료 취소">↩ 완료 취소</button>` : ''}
          ${proc.status === 'completed' && proc.needsDoctor && (caps.canRevertCompletedProc || caps.isDoctor || caps.isAdmin) && stage !== 'completed' && stage !== 'cancelled' ? `<button class="btn-icon-quiet" data-action="revert-completed-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" ${offline ? 'disabled' : ''} title="실수로 완료한 시술을 진행중으로 되돌리기">↩ 완료 취소</button>` : ''}
          ${stage === 'waiting' && isFocused && canSeeStartControls ? `<button class="btn-icon-quiet" data-action="return-proc-prep" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" title="준비중으로 되돌리기">↩</button>` : ''}
          ${canDel ? `<button class="btn-icon-quiet" data-action="delete-card-proc" data-card-id="${esc(card.id)}" data-uid="${esc(proc.uid)}" title="오입력 삭제 (복구 가능)">✕</button>` : ''}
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

    // 3자 합의 1클릭 시작 UX:
    // - 원장 로그인: 기본은 항상 본인(state.currentDoctorId). 예외로 '변경 ▾'에서 타 원장을 직접 고른 경우에만 override 사용
    // - 비원장 로그인(간호/관리 대리): 기본 선택 없음(지정 원장만 추천 표기), 반드시 원장 선택 후 확인 1회
    const manualPickedId = waitingProcs.find((p) => p.doctorId)?.doctorId || '';
    const chosenDocId = caps.isDoctor
      ? manualPickedId || state.currentDoctorId || ''
      : manualPickedId || '';
    const chosenDoc = getDoctorById(state.doctors, chosenDocId);
    const chosenBlocked = chosenDoc ? isDoctorBlockedForCall(chosenDoc) : false;
    const isOtherDocOverride = Boolean(caps.isDoctor && state.currentDoctorId && chosenDocId && chosenDocId !== state.currentDoctorId);
    const isOtherDesignatedMismatch = Boolean(caps.isDoctor && card.designatedDoctorId && chosenDocId && card.designatedDoctorId !== chosenDocId);
    const needsWarnBtn = chosenBlocked || isOtherDocOverride || isOtherDesignatedMismatch || caps.canStartFinishProcProxy;

    const primaryLabel = !chosenDocId
      ? '원장 선택'
      : chosenBlocked
      ? `${esc(chosenDoc.name)} 복귀·시작`
      : caps.canStartFinishProcProxy
      ? `${esc(chosenDoc.name)} 대리 시작`
      : isOtherDocOverride
      ? `${esc(chosenDoc.name)}로 변경·시작`
      : isOtherDesignatedMismatch
      ? `${esc(chosenDoc.name)}로 시작 (지정 변경)`
      : waitingProcs.length >= 2
      ? `${esc(chosenDoc.name)}로 시작 (${waitingProcs.length}건)`
      : `${esc(chosenDoc.name)}로 시작`;

    return `
      <div class="wait-action-bar">
        <button class="btn btn-sm ${needsWarnBtn ? 'btn-amber' : 'btn-blue'} btn-flex"
          data-action="start-proc-bundle" data-card-id="${esc(card.id)}" data-bundle-btn="start"
          data-doc-id="${esc(chosenDocId)}" data-doc-name="${esc(chosenDoc?.name || '')}"
          data-chosen-blocked="${chosenBlocked ? '1' : ''}" data-other-doc="${isOtherDocOverride || isOtherDesignatedMismatch ? '1' : ''}" data-proxy="${caps.canStartFinishProcProxy ? '1' : ''}"
          ${!chosenDocId || offline ? 'disabled' : ''}>
          ${primaryLabel}
        </button>
        <select class="select-compact wait-change-select" data-action="change-card-waiting-doc" data-card-id="${esc(card.id)}" aria-label="담당 원장 변경">
          ${
            caps.isDoctor
              ? `<option value="" ${!manualPickedId || manualPickedId === state.currentDoctorId ? 'selected' : ''}>변경 ▾</option>`
              : `<option value="" ${!chosenDocId ? 'selected' : ''}>원장 ▾</option>`
          }
          ${state.doctors
            .map((d) => {
              const onLunch = isDoctorBlockedForCall(d);
              const busy = busyDoctorIds.has(d.id);
              const tag = onLunch ? ' (점심)' : busy ? ' (시술중)' : card.designatedDoctorId === d.id ? ' (지정)' : d.id === state.currentDoctorId ? ' (본인)' : '';
              const isSel = caps.isDoctor ? Boolean(manualPickedId && manualPickedId !== state.currentDoctorId && manualPickedId === d.id) : chosenDocId === d.id;
              return `<option value="${esc(d.id)}" ${isSel ? 'selected' : ''}>${esc(d.name)}${tag}</option>`;
            })
            .join('')}
        </select>
        <button class="btn btn-sm" data-action="return-card-waiting-prep" data-card-id="${esc(card.id)}" ${offline ? 'disabled' : ''} title="준비중으로 되돌리기">↩</button>
      </div>
    `;
  }
  return '';
}

function renderCardFooterActions(state, card, stage, caps) {
  if (stage === 'reception') {
    if (!caps.isCounselor && !caps.isCoord && !caps.isAdmin) return '';
    return `
      <div class="card-actions" style="flex-wrap:wrap;align-items:center;">
        <select class="select-compact" data-action="assign-consult-room" data-card-id="${esc(card.id)}" title="상담실 배정 (선택 즉시 도면·TV 상담중 반영)">
          <option value="" ${!card.consultRoom ? 'selected' : ''}>로비 대기</option>
          ${CONSULT_ROOMS.map((cr) => `<option value="${esc(cr.id)}" ${card.consultRoom === cr.id ? 'selected' : ''}>${esc(cr.name)} 배정</option>`).join('')}
        </select>
        <button class="btn btn-sm" data-action="edit-card" data-card-id="${esc(card.id)}">내용 수정</button>
        <button class="btn btn-sm btn-primary btn-flex" data-action="finish-consult" data-card-id="${esc(card.id)}">상담·수납 완료 → 업무방</button>
      </div>
    `;
  }
  if (stage === 'desk') {
    return `
      <div class="card-actions">
        ${caps.canRegisterEdit ? `<button class="btn btn-sm" data-action="edit-card" data-card-id="${esc(card.id)}">시술 수정</button>` : ''}
        ${
          caps.canOperateDesk
            ? `<button class="btn btn-sm btn-orange btn-flex" data-action="confirm-cleansing" data-card-id="${esc(card.id)}">세안 확인 → 준비중</button>
               ${state.settings.showCombinedCleanseAnestBtn && caps.canOperatePrep ? `<button class="btn btn-sm btn-primary" data-action="cleanse-and-anesthesia" data-card-id="${esc(card.id)}" data-min="${state.settings.defaultAnesthesiaMin}">세안+마취 ${state.settings.defaultAnesthesiaMin}분</button>` : ''}`
            : `<span style="font-size:11.5px;color:var(--ink-muted);align-self:center;">세안 확인은 코디/간호/관리팀에서 진행</span>`
        }
      </div>
    `;
  }
  if (stage === 'aftercare') {
    const c = card.aftercareChecks || { soothing: false, prescription: false, payment: false, smsSent: false };
    const preKeys = [...new Set(activeProcs(card).filter((p) => p.status === 'completed').map((p) => {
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
    const unsettledDisps = getCardDispositions(card).filter((p) => !p.deskSettled);
    if (unsettledDisps.length > 0) missingChecks.push('다음방문·환불 데스크 확인');
    const sedSafe = getSedationSafetyStatus(card, state.simMinutes);
    if (sedSafe.active && !sedSafe.dischargeComplete) {
      sedSafe.missing.forEach((m) => missingChecks.push(`수면:${m}`));
    }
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

import { ROLES, ZONES } from './data.js?v=2.5.0';
import {
  APP_VERSION,
  RX_STATUS_LABELS,
  activeProcs,
  ensureCalendarMonth,
  fmtMin,
  fmtPrice,
  getAnesthesiaStatus,
  getCardCallDelayMin,
  getCardLocation,
  getCardStageBadge,
  getCardWaterfall,
  getCompatibleSwapRoles,
  getDoctorById,
  getRecommendedStaffCount,
  getRoleCaps,
  getZoneFlowAndLoad,
  isOfflineLocked,
} from './state.js?v=2.5.0';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// 그림형 SVG 평면도: mode='briefing'(원장 입실 초간단 3구역) vs mode='full'(도면·기기 관제 + 매뉴얼 집중 모드)
export function renderArchitecturalSvg(state, { highlightRoomId = null, highlightRoomIds = [], highlightLabel = '', manualFocus = false, mode = 'full' } = {}) {
  const s = state.settings;
  const activeCards = state.cards.filter((c) => c.stage === 'active' || c.stage === 'aftercare');
  const hlSet = new Set([...(highlightRoomIds || []), ...(highlightRoomId ? [highlightRoomId] : [])].filter(Boolean));

  // 1) 원장 집중 브리핑 전용 초간단 3구역 평면도 (로비/화살표/이동예정/예측포화도 완전 제거!)
  if (mode === 'briefing') {
    const zBoxes = [
      { zone: '레이저실', x: 14, y: 14, w: 236, h: 286, fill: '#F8FAFC', stroke: '#93C5FD', ink: '#1D4ED8', cols: 2 },
      { zone: '시술실', x: 268, y: 14, w: 214, h: 286, fill: '#F8FAFC', stroke: '#A5B4FC', ink: '#4338CA', cols: 1 },
      { zone: '관리실', x: 500, y: 14, w: 246, h: 286, fill: '#F8FAFC', stroke: '#5EEAD4', ink: '#0F766E', cols: 2 },
    ];

    const tilesHtml = zBoxes
      .map((zb) => {
        const zRooms = state.rooms.filter((r) => r.zone === zb.zone);
        const pad = 10;
        const topOff = 36;
        const innerW = zb.w - pad * 2;
        const innerH = zb.h - topOff - pad;
        const rows = Math.max(1, Math.ceil(zRooms.length / zb.cols));
        const gap = 8;
        const cellW = (innerW - gap * (zb.cols - 1)) / zb.cols;
        const cellH = Math.min(76, (innerH - gap * (rows - 1)) / rows);

        const roomCells = zRooms
          .map((r, i) => {
            const col = i % zb.cols;
            const row = Math.floor(i / zb.cols);
            const rx = zb.x + pad + col * (cellW + gap);
            const ry = zb.y + topOff + row * (cellH + gap);
            const occupant = activeCards.find((c) => getCardLocation(c) === r.id);
            const isTarget = highlightRoomId === r.id;

            const fill = isTarget ? '#DC2626' : occupant ? '#E2E8F0' : '#FFFFFF';
            const stroke = isTarget ? '#991B1B' : occupant ? '#94A3B8' : '#CBD5E1';
            const sw = isTarget ? 3 : 1.3;
            const titleFill = isTarget ? '#FFFFFF' : occupant ? '#334155' : '#94A3B8';
            const subFill = isTarget ? '#FEE2E2' : occupant ? '#475569' : '#CBD5E1';

            return `
              <g>
                <rect x="${rx}" y="${ry}" width="${cellW}" height="${cellH}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
                <text x="${rx + cellW / 2}" y="${ry + cellH / 2 - (isTarget ? 4 : 2)}" text-anchor="middle" font-size="${isTarget ? 18 : 14}" font-weight="900" fill="${titleFill}">${esc(r.id)}</text>
                <text x="${rx + cellW / 2}" y="${ry + cellH / 2 + 16}" text-anchor="middle" font-size="${isTarget ? 11.5 : 10}" font-weight="700" fill="${subFill}">
                  ${isTarget ? '★ 여기로 입실' : occupant ? '재실' : '빈 방'}
                </text>
              </g>
            `;
          })
          .join('');

        return `
          <rect x="${zb.x}" y="${zb.y}" width="${zb.w}" height="${zb.h}" rx="12" fill="${zb.fill}" stroke="${zb.stroke}" stroke-width="2" />
          <text x="${zb.x + 12}" y="${zb.y + 24}" font-size="13.5" font-weight="800" fill="${zb.ink}">${zb.zone}</text>
          ${roomCells}
        `;
      })
      .join('');

    return `
      <div class="svg-floorplan-wrap" style="padding:6px;">
        <svg viewBox="0 0 760 314" class="clinic-svg" style="min-width:520px;" role="img" aria-label="원장 입실 위치 평면도">
          <rect x="4" y="4" width="752" height="306" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5" />
          ${tilesHtml}
        </svg>
      </div>
    `;
  }

  // 2) 전체 관제 평면도 (도면 · 기기 페이지 & 업무 화면 도면 뷰)
  const { zoneStats, pairMap, cardNextZone } = getZoneFlowAndLoad(state);
  const showDevices = state.ui.showFloorDevices !== false;
  const showArrows = Boolean(state.ui.showFloorArrows);

  const zColor = {
    레이저실: { fill: '#EFF6FF', stroke: '#93C5FD', label: '#1D4ED8' },
    시술실: { fill: '#EEF2FF', stroke: '#A5B4FC', label: '#4338CA' },
    관리실: { fill: '#F0FDFA', stroke: '#5EEAD4', label: '#0F766E' },
  };

  const fLR = pairMap['레이저실|시술실'] || { aToB: 0, bToA: 0 };
  const fRM = pairMap['시술실|관리실'] || { aToB: 0, bToA: 0 };
  const fLM = pairMap['레이저실|관리실'] || { aToB: 0, bToA: 0 };

  const zoneTitle = (z, x, y, w) => {
    const st = zoneStats[z];
    return `
      <text x="${x + 10}" y="${y + 23}" font-size="12.5" font-weight="800" fill="${zColor[z].label}">${z} (${st.A}/${st.totalRooms})</text>
      <text x="${x + w - 10}" y="${y + 23}" text-anchor="end" font-size="10.5" font-weight="700" fill="#475569">점유 ${st.curPct}%</text>
    `;
  };

  const roomSvg = state.rooms
    .map((r) => {
      const box = r.svg || { x: 240, y: 60, w: 100, h: 75 };
      const occupant = activeCards.find((c) => getCardLocation(c) === r.id);
      const isReassigned = r.defaultZone && r.zone !== r.defaultZone;
      const isHighlight = hlSet.has(r.id);
      const devList = Array.isArray(r.devices) ? r.devices : [];
      const devText = devList.length ? devList.join('·') : '';

      let fill = '#FFFFFF';
      let stroke = zColor[r.zone]?.stroke || '#CBD5E1';
      let strokeW = 1.5;
      let statusTag = '빈 방';
      let statusColor = '#64748B';

      if (occupant && !manualFocus) {
        const an = getAnesthesiaStatus(occupant, state.simMinutes);
        const cd = getCardCallDelayMin(occupant, state.simMinutes);
        const hasWaiting = occupant.procedures.some((p) => p.status === 'waiting');
        const caps = getRoleCaps(state);
        const isAlert =
          (an.state === 'expired' && caps.canSeeAnesthesiaSafetyAlert) ||
          (hasWaiting && cd !== null && cd >= s.slaCallToStartMin);

        if (isAlert) {
          fill = '#FFF1F2'; stroke = '#DC2626'; strokeW = 2.4; statusTag = an.state === 'expired' ? '마취제거' : `콜+${cd}m`; statusColor = '#DC2626';
        } else if (hasWaiting) {
          fill = '#EFF6FF'; stroke = '#2563EB'; strokeW = 2.2; statusTag = '콜 대기'; statusColor = '#1D4ED8';
        } else {
          fill = '#F0FDFA'; stroke = '#0B8A80'; strokeW = 2; statusTag = getCardStageBadge(occupant); statusColor = '#086E66';
        }
      }

      if (manualFocus) {
        if (isHighlight) {
          fill = '#FEF08A'; stroke = '#D97706'; strokeW = 4; statusTag = '선택 기기'; statusColor = '#92400E';
        } else {
          fill = '#F8FAFC'; stroke = '#E2E8F0'; strokeW = 1.1; statusTag = occupant ? '재실' : ''; statusColor = '#CBD5E1';
        }
      } else if (isHighlight) {
        fill = '#FEF3C7'; stroke = '#D97706'; strokeW = 3.4;
      }

      const nextZ = !manualFocus && showArrows && occupant ? cardNextZone[occupant.id] : null;
      const maxChars = box.w > 130 ? 15 : 10;
      const tileOpacity = manualFocus && !isHighlight ? '0.32' : '1';

      return `
        <g class="svg-room-tile" data-action="open-floor-room-modal" data-room-id="${esc(r.id)}" style="cursor:pointer;" opacity="${tileOpacity}">
          <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />
          ${isHighlight ? `<circle cx="${box.x + box.w - 11}" cy="${box.y + 11}" r="6" fill="#D97706" />` : ''}
          <text x="${box.x + 7}" y="${box.y + 18}" font-size="${isHighlight && manualFocus ? 14 : 12}" font-weight="900" fill="${isHighlight && manualFocus ? '#78350F' : '#13222E'}">${esc(r.id)}${isReassigned ? '*' : ''}</text>
          ${statusTag ? `<text x="${box.x + box.w - (isHighlight ? 21 : 7)}" y="${box.y + 18}" text-anchor="end" font-size="9.5" font-weight="700" fill="${statusColor}">${esc(statusTag)}</text>` : ''}
          ${
            manualFocus && isHighlight
              ? `<rect x="${box.x + 5}" y="${box.y + 26}" width="${box.w - 10}" height="24" rx="5" fill="#D97706" />
                 <text x="${box.x + box.w / 2}" y="${box.y + 42}" text-anchor="middle" font-size="10.5" font-weight="900" fill="#FFFFFF">${esc((highlightLabel || devText || r.id).slice(0, maxChars))}</text>`
              : !manualFocus && occupant
              ? `<text x="${box.x + 7}" y="${box.y + 36}" font-size="10.5" font-weight="800" fill="#0F172A">#${esc(occupant.chartNo)} ${esc(occupant.name.slice(0, 6))}</text>
                 <text x="${box.x + 7}" y="${box.y + 51}" font-size="9.2" fill="#475569">${esc((occupant.procedures.find((p) => p.status !== 'completed')?.name || '후관리').slice(0, maxChars))}</text>`
              : !manualFocus
              ? `<text x="${box.x + 7}" y="${box.y + 39}" font-size="10" fill="#94A3B8">${isReassigned ? `용도: ${esc(r.zone)}` : '배정 가능'}</text>`
              : ''
          }
          ${
            showDevices && devText
              ? `<rect x="${box.x + 5}" y="${box.y + box.h - 21}" width="${box.w - 10}" height="16" rx="4" fill="${isHighlight && manualFocus ? '#FEF9C3' : '#F1F5F9'}" />
                 <text x="${box.x + 9}" y="${box.y + box.h - 10}" font-size="8.8" font-weight="700" fill="${isHighlight && manualFocus ? '#78350F' : '#334155'}">⚙ ${esc(devText.slice(0, maxChars + 1))}</text>`
              : nextZ
              ? `<text x="${box.x + 7}" y="${box.y + box.h - 7}" font-size="9.2" font-weight="800" fill="#4F46E5">→ ${esc(nextZ)}</text>`
              : ''
          }
        </g>
      `;
    })
    .join('');

  const arrowsSvg = showArrows
    ? `
      <line x1="468" y1="138" x2="498" y2="138" stroke="${fLR.aToB > 0 ? '#4F46E5' : '#CBD5E1'}" stroke-width="${fLR.aToB > 0 ? 3 : 1.5}" marker-end="url(#${fLR.aToB > 0 ? 'arrow-active' : 'arrow-muted'})" />
      <line x1="498" y1="186" x2="468" y2="186" stroke="${fLR.bToA > 0 ? '#4F46E5' : '#CBD5E1'}" stroke-width="${fLR.bToA > 0 ? 3 : 1.5}" marker-end="url(#${fLR.bToA > 0 ? 'arrow-active' : 'arrow-muted'})" />
      <rect x="466" y="112" width="36" height="19" rx="9" fill="${fLR.aToB > 0 ? '#4F46E5' : '#E2E8F0'}" />
      <text x="484" y="125" text-anchor="middle" font-size="10" font-weight="800" fill="${fLR.aToB > 0 ? '#fff' : '#64748B'}">${fLR.aToB}명→</text>
      <rect x="466" y="194" width="36" height="19" rx="9" fill="${fLR.bToA > 0 ? '#4F46E5' : '#E2E8F0'}" />
      <text x="484" y="207" text-anchor="middle" font-size="10" font-weight="800" fill="${fLR.bToA > 0 ? '#fff' : '#64748B'}">←${fLR.bToA}명</text>

      <line x1="678" y1="138" x2="710" y2="138" stroke="${fRM.aToB > 0 ? '#4F46E5' : '#CBD5E1'}" stroke-width="${fRM.aToB > 0 ? 3 : 1.5}" marker-end="url(#${fRM.aToB > 0 ? 'arrow-active' : 'arrow-muted'})" />
      <line x1="710" y1="186" x2="678" y2="186" stroke="${fRM.bToA > 0 ? '#4F46E5' : '#CBD5E1'}" stroke-width="${fRM.bToA > 0 ? 3 : 1.5}" marker-end="url(#${fRM.bToA > 0 ? 'arrow-active' : 'arrow-muted'})" />
      <rect x="676" y="112" width="38" height="19" rx="9" fill="${fRM.aToB > 0 ? '#4F46E5' : '#E2E8F0'}" />
      <text x="695" y="125" text-anchor="middle" font-size="10" font-weight="800" fill="${fRM.aToB > 0 ? '#fff' : '#64748B'}">${fRM.aToB}명→</text>
      <rect x="676" y="194" width="38" height="19" rx="9" fill="${fRM.bToA > 0 ? '#4F46E5' : '#E2E8F0'}" />
      <text x="695" y="207" text-anchor="middle" font-size="10" font-weight="800" fill="${fRM.bToA > 0 ? '#fff' : '#64748B'}">←${fRM.bToA}명</text>

      <path d="M 348 346 L 348 388 L 840 388 L 840 348" fill="none" stroke="${fLM.aToB > 0 ? '#4F46E5' : '#CBD5E1'}" stroke-width="${fLM.aToB > 0 ? 2.4 : 1.4}" marker-end="url(#${fLM.aToB > 0 ? 'arrow-active' : 'arrow-muted'})" />
      <path d="M 814 346 L 814 414 L 374 414 L 374 348" fill="none" stroke="${fLM.bToA > 0 ? '#4F46E5' : '#CBD5E1'}" stroke-width="${fLM.bToA > 0 ? 2.4 : 1.4}" marker-end="url(#${fLM.bToA > 0 ? 'arrow-active' : 'arrow-muted'})" />
      <rect x="524" y="376" width="136" height="22" rx="11" fill="${fLM.aToB > 0 ? '#4F46E5' : '#E2E8F0'}" />
      <text x="592" y="391" text-anchor="middle" font-size="10.5" font-weight="800" fill="${fLM.aToB > 0 ? '#fff' : '#64748B'}">레이저 → 관리 ${fLM.aToB}명</text>
      <rect x="524" y="403" width="136" height="22" rx="11" fill="${fLM.bToA > 0 ? '#4F46E5' : '#E2E8F0'}" />
      <text x="592" y="418" text-anchor="middle" font-size="10.5" font-weight="800" fill="${fLM.bToA > 0 ? '#fff' : '#64748B'}">관리 → 레이저 ${fLM.bToA}명</text>
    `
    : '';

  const svgHeight = showArrows ? 442 : 368;

  return `
    <div class="svg-floorplan-wrap">
      <svg viewBox="0 0 980 ${svgHeight}" class="clinic-svg" role="img" aria-label="미용병원 실시간 평면도 및 기기 배치">
        <defs>
          <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#4F46E5" />
          </marker>
          <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#CBD5E1" />
          </marker>
        </defs>

        <rect x="8" y="8" width="964" height="${svgHeight - 16}" rx="14" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2" />

        <!-- Left Support Wing -->
        <rect x="20" y="20" width="194" height="162" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-dasharray="4 3" />
        <text x="32" y="42" font-size="12" font-weight="800" fill="#475569">로비 · 접수 데스크</text>
        <text x="32" y="62" font-size="10.5" fill="#64748B">입구(ENT) · 대기 라운지</text>
        <rect x="32" y="76" width="170" height="40" rx="6" fill="#F1F5F9" stroke="#E2E8F0" />
        <text x="117" y="100" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">수납 · 처방전 전달 데스크</text>
        <rect x="32" y="124" width="82" height="44" rx="6" fill="#FEF9C3" stroke="#FDE047" />
        <text x="73" y="150" text-anchor="middle" font-size="10.5" font-weight="700" fill="#854D0E">상담실 1~2</text>
        <rect x="120" y="124" width="82" height="44" rx="6" fill="#FEF9C3" stroke="#FDE047" />
        <text x="161" y="150" text-anchor="middle" font-size="10.5" font-weight="700" fill="#854D0E">상담실 3~4</text>

        <rect x="20" y="192" width="194" height="152" rx="10" fill="#FFFFFF" stroke="#CBD5E1" stroke-dasharray="4 3" />
        <text x="32" y="214" font-size="12" font-weight="800" fill="#475569">파우더 · 세안 · 의국</text>
        <rect x="32" y="226" width="170" height="44" rx="6" fill="#F0FDF4" stroke="#BBF7D0" />
        <text x="117" y="252" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">세안실 · 파우더 · 탈의실</text>
        <rect x="32" y="278" width="170" height="52" rx="6" fill="#EFF6FF" stroke="#BFDBFE" />
        <text x="117" y="308" text-anchor="middle" font-size="11" font-weight="800" fill="#1E40AF">원장실 · 의국</text>

        <!-- Zone 1: 레이저실 -->
        <rect x="228" y="20" width="240" height="324" rx="12" fill="${zColor['레이저실'].fill}" stroke="${zColor['레이저실'].stroke}" stroke-width="1.8" />
        ${zoneTitle('레이저실', 228, 20, 240)}

        <!-- Zone 2: 시술실 -->
        <rect x="500" y="20" width="178" height="324" rx="12" fill="${zColor['시술실'].fill}" stroke="${zColor['시술실'].stroke}" stroke-width="1.8" />
        ${zoneTitle('시술실', 500, 20, 178)}
        <rect x="512" y="302" width="154" height="32" rx="6" fill="#FFFFFF" stroke="#C7D2FE" stroke-dasharray="3 2" />
        <text x="589" y="322" text-anchor="middle" font-size="10.5" font-weight="700" fill="#4338CA">통합준비 · 마취 스테이션</text>

        <!-- Zone 3: 관리실 -->
        <rect x="712" y="20" width="256" height="324" rx="12" fill="${zColor['관리실'].fill}" stroke="${zColor['관리실'].stroke}" stroke-width="1.8" />
        ${zoneTitle('관리실', 712, 20, 256)}

        ${roomSvg}
        ${arrowsSvg}
      </svg>
    </div>
  `;
}

// 도면 · 기기 · 직군별 시술 매뉴얼 뷰 (좌우 2단 + 매뉴얼 집중 모드)
export function renderRoomsView(state, { embedded = false } = {}) {
  const caps = getRoleCaps(state);
  const s = state.settings;
  const activeRole = caps.isAdmin && state.ui.manualRoleTab ? state.ui.manualRoleTab : state.currentRole;
  const roleDoc = state.manualsByRole?.[activeRole] || { version: 1, items: [], history: [] };
  const selectedManual = roleDoc.items.find((x) => x.id === state.ui.selectedManualId) || roleDoc.items[0] || null;

  // 선택된 매뉴얼의 고정 방 또는 이동 구간 방(예: 레4 ↔ 레6) 모두 강조
  const highlightRoomIds = [];
  if (!embedded && selectedManual) {
    if (selectedManual.mobility === 'fixed' && selectedManual.roomId) {
      highlightRoomIds.push(selectedManual.roomId);
    } else if (selectedManual.moveRange) {
      const matches = selectedManual.moveRange.match(/(레|시|관)\d+/g) || [];
      matches.forEach((m) => { if (!highlightRoomIds.includes(m)) highlightRoomIds.push(m); });
    }
  }
  const manualFocus = !embedded && Boolean(state.ui.manualFocusMode);

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          ${
            embedded
              ? `<div style="font-size:12px;color:var(--ink-muted);">방 클릭: 고객 상세 · 구역 변경${caps.canEditRoomDevices ? ' · <strong>기기 위치 수정</strong>' : ''}</div>`
              : `<h2 style="margin:0;font-size:17.5px;font-weight:800;">병원 평면도 · 기기 위치 · 시술 매뉴얼</h2>
                 <div style="font-size:12px;color:var(--ink-muted);">
                   오른쪽 매뉴얼 항목을 누르면 왼쪽 평면도에서 해당 기기 위치가 강조됩니다.
                 </div>`
          }
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${
            !embedded
              ? `<label style="font-size:12px;font-weight:700;display:inline-flex;align-items:center;gap:4px;cursor:pointer;padding:3px 8px;border-radius:6px;background:${manualFocus ? '#FEF3C7' : 'var(--bg-subtle)'};border:1px solid ${manualFocus ? '#F59E0B' : 'var(--border-light)'};">
                   <input type="checkbox" data-action="toggle-manual-focus" ${manualFocus ? 'checked' : ''} /> 매뉴얼 집중 (환자 흐리게)
                 </label>`
              : ''
          }
          <label style="font-size:12px;font-weight:700;display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" data-action="toggle-floor-devices" ${state.ui.showFloorDevices !== false ? 'checked' : ''} /> ⚙ 기기 표시
          </label>
          <label style="font-size:12px;font-weight:600;color:var(--ink-secondary);display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" data-action="toggle-floor-arrows" ${state.ui.showFloorArrows ? 'checked' : ''} /> 구역 이동 화살표
          </label>
          ${
            state.ui.showFloorArrows
              ? `<div class="sub-tabs">
                   ${[10, 30, 60].map((m) => `<button class="sub-tab ${Number(s.loadWindowMin) === m ? 'active' : ''}" data-action="set-load-window" data-min="${m}">${m}분</button>`).join('')}
                 </div>`
              : ''
          }
        </div>
      </div>

      ${
        embedded
          ? renderArchitecturalSvg(state, { mode: 'full' })
          : `<div class="rooms-manual-layout">
               <div>
                 ${renderArchitecturalSvg(state, { highlightRoomIds, highlightLabel: selectedManual?.name || '', manualFocus, mode: 'full' })}
               </div>
               <div class="rooms-manual-side">
                 ${renderRoleManualsSection(state, caps, activeRole, roleDoc, selectedManual)}
               </div>
             </div>`
      }
    </div>
  `;
}

function renderRoleManualsSection(state, caps, activeRole, roleDoc, selectedManual) {
  const mode = state.ui.manualViewMode || 'detail';
  const mobLabel = (it) =>
    it.mobility === 'fixed'
      ? `고정 · ${it.roomId || '방 미정'}`
      : it.mobility === 'mobile'
      ? `이동식 · ${it.moveRange || '이동 구간 미정'}`
      : `주사/공용 · ${it.moveRange || it.roomId || '시술실'}`;

  return `
    <section class="panel" style="padding:14px 15px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:14.5px;">${esc(activeRole)} 시술 · 기기 매뉴얼</strong>
          <span class="badge badge-slate num">v${roleDoc.version || 1} · ${roleDoc.items.length}종</span>
          <div class="sub-tabs">
            <button class="sub-tab ${mode === 'detail' ? 'active' : ''}" data-action="set-manual-view" data-mode="detail">평면도 연동</button>
            <button class="sub-tab ${mode === 'summary' ? 'active' : ''}" data-action="set-manual-view" data-mode="summary">전체 요약 시트</button>
          </div>
        </div>
        <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
          ${
            caps.isAdmin
              ? `<select class="select-compact" data-action="switch-manual-role">
                   ${ROLES.map((r) => `<option value="${r}" ${activeRole === r ? 'selected' : ''}>${r} 매뉴얼</option>`).join('')}
                 </select>
                 <button class="btn btn-xs btn-primary" data-action="open-manual-bulk-edit" data-role="${esc(activeRole)}">통편집 (Diff)</button>
                 ${(roleDoc.history || []).length > 0 ? `<button class="btn btn-xs" data-action="open-manual-history" data-role="${esc(activeRole)}">복구 (${roleDoc.history.length})</button>` : ''}`
              : ''
          }
          <button class="btn btn-xs" data-action="copy-manual-summary" data-role="${esc(activeRole)}">요약 복사</button>
        </div>
      </div>

      ${
        mode === 'summary'
          ? `
        <div style="overflow-x:auto;max-height:540px;overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr><th>기기 · 시술명</th><th>배치 / 이동</th><th>기본 파라미터</th><th>핵심 설명 · 주의</th></tr>
            </thead>
            <tbody>
              ${roleDoc.items
                .map(
                  (it) => `
                <tr style="cursor:pointer;" data-action="select-manual-item" data-manual-id="${esc(it.id)}">
                  <td><strong>${esc(it.name)}</strong><div style="font-size:10.5px;color:var(--ink-muted);">${esc(it.category)}</div></td>
                  <td><span class="badge ${it.mobility === 'fixed' ? 'badge-amber' : it.mobility === 'mobile' ? 'badge-combo' : 'badge-nurse'}">${esc(mobLabel(it))}</span></td>
                  <td style="font-size:11.5px;font-weight:700;color:var(--accent-teal-dark);">${esc(it.params)}</td>
                  <td style="font-size:11.5px;color:var(--ink-secondary);">${esc(it.summary)}${it.caution ? ` <span style="color:var(--signal-rose);">· 주의: ${esc(it.caution)}</span>` : ''}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div class="chip-grid" style="margin-top:0;">
            ${roleDoc.items
              .map(
                (it) => `
              <button type="button" class="chip ${selectedManual?.id === it.id ? 'active' : ''}" data-action="select-manual-item" data-manual-id="${esc(it.id)}">
                [${esc(it.category)}] ${esc(it.name)}
              </button>
            `
              )
              .join('')}
          </div>
          ${
            selectedManual
              ? `
            <div class="manual-detail-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:15px;">${esc(selectedManual.name)}</strong>
                <span class="badge ${selectedManual.mobility === 'fixed' ? 'badge-amber' : selectedManual.mobility === 'mobile' ? 'badge-combo' : 'badge-nurse'}">
                  ${selectedManual.mobility === 'fixed' ? `📍 고정: ${esc(selectedManual.roomId)}` : selectedManual.mobility === 'mobile' ? `🔄 이동식: ${esc(selectedManual.moveRange)}` : `💉 주사: ${esc(selectedManual.moveRange || selectedManual.roomId)}`}
                </span>
              </div>
              <div style="background:var(--accent-teal-soft);border:1px solid #99F6E4;border-radius:8px;padding:9px 11px;font-size:12.5px;">
                <div style="font-size:11px;font-weight:800;color:var(--accent-teal-dark);margin-bottom:2px;">기본 파라미터 · 용량 (예시)</div>
                <strong>${esc(selectedManual.params)}</strong>
              </div>
              <div style="font-size:12.5px;color:var(--ink-primary);"><strong>기본 설명:</strong> ${esc(selectedManual.summary)}</div>
              ${selectedManual.caution ? `<div class="request-box">⚠ 주의사항: ${esc(selectedManual.caution)}</div>` : ''}
            </div>
          `
              : `<div style="color:var(--ink-muted);font-size:12.5px;padding:12px;">등록된 매뉴얼 항목이 없습니다.</div>`
          }
        </div>
      `
      }
    </section>
  `;
}

// 시술 기록
export function renderRecordsView(state) {
  const caps = getRoleCaps(state);
  const canSeePointsTab = caps.canSeeAllDoctorPoints || caps.canSeeOwnDoctorPoints;
  const tab = canSeePointsTab ? (state.ui.recordTab || 'points') : 'followup';
  const q = (state.ui.recordSearch || '').trim().toLowerCase();
  const valid = state.cards.filter((c) => c.stage !== 'cancelled');

  const visibleDoctors = caps.canSeeAllDoctorPoints
    ? state.doctors
    : caps.canSeeOwnDoctorPoints
    ? state.doctors.filter((d) => d.id === state.currentDoctorId)
    : [];

  const docSummary = visibleDoctors.map((d) => {
    const items = [];
    for (const c of valid) {
      for (const p of c.procedures) {
        if (p.status === 'completed' && p.doctorId === d.id) items.push({ card: c, proc: p });
      }
    }
    const pts = Math.round(items.reduce((s, x) => s + (x.proc.needsCheck || x.proc.noPoints ? 0 : Number(x.proc.points) || 0), 0) * 100) / 100;
    return { doc: d, items, pts };
  });

  const followupCards = valid
    .filter((c) => c.stage === 'completed' || c.stage === 'aftercare')
    .filter((c) => !q || `${c.chartNo} ${c.name} ${c.procedures.map((p) => p.name + p.optionLabel).join(' ')}`.toLowerCase().includes(q));

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <h2 style="margin:0;font-size:17.5px;font-weight:800;">시술 기록</h2>
          <div class="sub-tabs">
            ${
              canSeePointsTab
                ? `<button class="sub-tab ${tab === 'points' ? 'active' : ''}" data-action="switch-record-tab" data-tab="points">${caps.canSeeAllDoctorPoints ? '전체 원장 포인트(P) 정산' : '내 포인트(P) 정산'}</button>`
                : ''
            }
            <button class="sub-tab ${tab === 'followup' ? 'active' : ''}" data-action="switch-record-tab" data-tab="followup">고객별 시술·체류 팔로업</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="date" class="input num" style="width:150px;" value="${esc(state.ui.recordDate)}" data-action="record-date" />
          ${tab === 'followup' ? `<input class="input" style="width:230px;" placeholder="고객명 · 차트번호 · 시술명" value="${esc(state.ui.recordSearch)}" data-action="record-search" />` : ''}
        </div>
      </div>

      ${
        tab === 'points' && canSeePointsTab
          ? `
        <section class="panel" style="padding:14px 16px;margin-bottom:12px;">
          <div style="font-size:12px;font-weight:700;color:var(--ink-muted);margin-bottom:8px;">
            ${esc(state.ui.recordDate)} ${caps.canSeeAllDoctorPoints ? '전체 원장 완료 시술 누적 포인트' : `${esc(state.currentUserName)} 완료 시술 누적 포인트`}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${docSummary
              .map(
                (ds) => `<span class="badge badge-slate num" style="font-size:13px;padding:6px 11px;">
                  <strong>${esc(ds.doc.name)}</strong>&nbsp;${ds.pts}P <span style="color:var(--ink-muted);">(${ds.items.length}건)</span>
                </span>`
              )
              .join('')}
          </div>
        </section>

        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(360px, 1fr));gap:12px;">
          ${docSummary
            .map(
              (ds) => `
            <section class="panel" style="padding:13px 15px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <strong style="font-size:14.5px;">${esc(ds.doc.name)}</strong>
                <span class="badge badge-esthetic num" style="font-size:12.5px;">합계 ${ds.pts}P · ${ds.items.length}건</span>
              </div>
              ${
                ds.items.length === 0
                  ? `<div style="font-size:12px;color:var(--ink-muted);padding:12px 0;">완료된 시술이 없습니다.</div>`
                  : `<table class="data-table">
                      <thead><tr><th>고객</th><th>시술</th><th>시술 시각</th><th>포인트</th></tr></thead>
                      <tbody>
                        ${ds.items
                          .map(
                            ({ card, proc }) => `
                          <tr style="cursor:pointer;" data-action="open-waterfall-modal" data-card-id="${esc(card.id)}">
                            <td><strong>#${esc(card.chartNo)}</strong> ${esc(card.name)}</td>
                            <td>${esc(proc.name)} (${esc(proc.optionLabel)})</td>
                            <td class="num">${fmtMin(proc.startMin)}~${fmtMin(proc.endMin)}</td>
                            <td class="num"><strong>${proc.points}P</strong></td>
                          </tr>
                        `
                          )
                          .join('')}
                      </tbody>
                    </table>`
              }
            </section>
          `
            )
            .join('')}
        </div>
      `
          : `
        <section class="panel" style="padding:14px 16px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>차트 / 고객</th>
                <th>상태</th>
                <th>진행 시술 목록</th>
                <th>처방 · 수납</th>
                <th>내원 → 완료</th>
                <th>고객 총 체류</th>
                <th>완료 메모</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${followupCards
                .map((c) => {
                  const wf = getCardWaterfall(c, state.simMinutes, state.settings);
                  return `
                    <tr>
                      <td><strong>#${esc(c.chartNo)} ${esc(c.name)}</strong></td>
                      <td><span class="badge badge-slate">${esc(getCardStageBadge(c))}</span></td>
                      <td>${esc(c.procedures.map((p) => `${p.name}(${p.optionLabel})`).join(' + '))}</td>
                      <td>
                        <span class="badge ${c.prescriptionStatus === 'needed' ? 'badge-rose' : c.prescriptionStatus === 'entered' ? 'badge-amber' : 'badge-slate'}">${RX_STATUS_LABELS[c.prescriptionStatus]}</span>
                        ${c.postPayPending ? '<span class="badge badge-amber">후수납 추가</span>' : ''}
                      </td>
                      <td class="num">${fmtMin(c.timestamps?.arrivedMin ?? c.timestamps?.registeredMin)} → ${fmtMin(c.timestamps?.completedMin)}</td>
                      <td class="num"><strong>${wf.totalMin}분</strong></td>
                      <td style="font-size:12px;color:var(--ink-secondary);">${esc(c.completedMemo || c.chartMemo || '-')}</td>
                      <td><button class="btn btn-xs" data-action="open-waterfall-modal" data-card-id="${esc(c.id)}">타임라인</button></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </section>
      `
      }
    </div>
  `;
}

// 내 정보 · 근무표 · 연차 통합 뷰
export function renderLeaveView(state) {
  const caps = getRoleCaps(state);
  const subTab = state.ui.leaveSubTab || 'calendar';
  const pendingSwaps = caps.canApproveSwap
    ? (state.calendar?.swapRequests || []).filter((s) => s.status === 'pending')
    : [];
  const pendingOts = caps.isAdmin
    ? (state.otRecords || []).filter((o) => o.status === 'pending')
    : caps.canApproveOt
    ? (state.otRecords || []).filter((o) => o.status === 'pending' && o.staffRole !== '원장' && o.staffName !== state.currentUserName)
    : [];

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <h2 style="margin:0;font-size:17.5px;font-weight:800;">내 정보 · 근무표 · 연차</h2>
          <div class="sub-tabs">
            <button class="sub-tab ${subTab === 'calendar' ? 'active' : ''}" data-action="switch-leave-subtab" data-tab="calendar">
              월간 근무표${pendingSwaps.length ? ` (${pendingSwaps.length})` : ''}
            </button>
            <button class="sub-tab ${subTab === 'myinfo' ? 'active' : ''}" data-action="switch-leave-subtab" data-tab="myinfo">
              내 정보 (${caps.canRecordHomecare ? 'OT·홈케어' : 'OT·실적'})${pendingOts.length ? ` · 승인 ${pendingOts.length}` : ''}
            </button>
            <button class="sub-tab ${subTab === 'leave' ? 'active' : ''}" data-action="switch-leave-subtab" data-tab="leave">연차대장 · 주간 근무</button>
          </div>
        </div>
        <div style="display:flex;gap:6px;">
          ${
            subTab === 'calendar'
              ? `<button class="btn btn-sm" data-action="open-leave-modal">+ 연차 신청</button>
                 <button class="btn ${state.ui.calSelectMode ? 'btn-amber' : 'btn-primary'} btn-sm" data-action="toggle-cal-select-mode">
                   ${state.ui.calSelectMode ? '✕ 달력 선택 종료' : '📅 달력에서 변경·교환 선택'}
                 </button>`
              : subTab === 'myinfo'
              ? state.ui.pinLocked
                ? `<span class="badge badge-rose">🔒 PIN 잠금 중 (6자리 입력 필요)</span>`
                : `<button class="btn btn-sm" data-action="lock-pin">🔒 공용 PC PIN 잠금</button>`
              : `<button class="btn btn-primary btn-sm" data-action="open-leave-modal">내 연차 사용 신청</button>`
          }
        </div>
      </div>

      ${subTab === 'calendar' ? renderMonthlyCalendarTab(state, caps) : subTab === 'myinfo' ? renderMyInfoTab(state, caps) : renderAnnualLeaveTab(state)}
    </div>
  `;
}

// 내 정보 탭 (홈케어 제품 안내[원장 제외, 대표원장은 관리 열람] + OT[대표원장 전체 승인] + 감사 로그)
function renderMyInfoTab(state, caps) {
  const offline = isOfflineLocked(state);
  if (state.ui.pinLocked) {
    return `
      <section class="panel" style="max-width:440px;margin:24px auto;padding:24px;text-align:center;">
        <div style="font-size:28px;margin-bottom:8px;">🔒</div>
        <h3 style="margin:0 0 6px;">공용 PC 개인 정보 잠금 (${esc(state.currentUserName)})</h3>
        <p style="font-size:12.5px;color:var(--ink-secondary);margin:0 0 14px;">
          ${caps.canRecordHomecare ? '개인 실적(OT·홈케어·연차)' : '개인 실적(OT·연차)'}은 본인 확인 후 열람·수정할 수 있습니다.
        </p>
        <div style="display:flex;gap:6px;justify-content:center;">
          <input id="demo-pin-input" type="password" maxlength="6" class="input num" style="width:150px;text-align:center;" placeholder="6자리 PIN (데모: 123456)" />
          <button class="btn btn-primary" data-action="unlock-pin-demo">잠금 해제</button>
        </div>
      </section>
    `;
  }

  const me = state.currentUserName;
  const visibleSales = (state.cosmeticSales || []).filter((s) => caps.canEditOthersPersonal || s.staffName === me);
  const myActiveSales = visibleSales.filter((s) => !s.canceledAt && s.staffName === me);
  const mySalesTotal = myActiveSales.reduce((acc, s) => acc + (Number(s.price) || 0) * (Number(s.qty) || 1), 0);

  const visibleOts = (state.otRecords || []).filter((o) => caps.isAdmin || (caps.canApproveOt && o.staffRole !== '원장') || o.staffName === me);
  const visibleLates = (state.latenessRecords || []).filter((l) => caps.isAdmin || caps.canEditOthersPersonal || l.staffName === me);

  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(360px, 1fr));gap:14px;">
      ${
        caps.canRecordHomecare
          ? `
        <!-- 1. 홈케어(화장품) 판매 실적 (일반 원장 제외) -->
        <section class="panel" style="padding:15px 17px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
            <div>
              <strong style="font-size:14.5px;">🧴 홈케어(화장품) 판매 실적</strong>
              <div style="font-size:11.5px;color:var(--ink-muted);">원내 등록 마스터에서 선택 · 카드/수납에 즉시 반영 · 본인 취소 가능</div>
            </div>
            ${!caps.isAdmin ? `<span class="badge badge-esthetic num">내 판매 ${myActiveSales.length}건 · ${fmtPrice(mySalesTotal)}</span>` : `<span class="badge badge-slate num">전체 ${visibleSales.filter((s) => !s.canceledAt).length}건</span>`}
          </div>

          ${
            !caps.isAdmin
              ? `<div style="display:grid;grid-template-columns:1.5fr 0.6fr 0.7fr auto;gap:6px;margin-bottom:10px;">
                   <select id="my-cos-prod" class="select">
                     ${state.cosmetics.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${fmtPrice(c.price)})</option>`).join('')}
                   </select>
                   <input id="my-cos-qty" type="number" min="1" max="20" class="input num" value="1" title="수량" />
                   <input id="my-cos-chart" class="input num" placeholder="차트번호" />
                   <button class="btn btn-primary btn-sm" data-action="submit-cosmetic-sale" ${offline ? 'disabled' : ''}>판매 등록</button>
                 </div>`
              : ''
          }

          <table class="data-table">
            <thead><tr><th>날짜·판매자</th><th>제품(차트)</th><th>금액</th><th>관리</th></tr></thead>
            <tbody>
              ${
                visibleSales.length === 0
                  ? `<tr><td colspan="4" style="text-align:center;color:var(--ink-muted);">등록된 홈케어 판매 내역이 없습니다.</td></tr>`
                  : visibleSales
                      .map((s) => {
                        const isMine = s.staffName === me;
                        return `
                          <tr style="${s.canceledAt ? 'opacity:0.5;text-decoration:line-through;' : ''}">
                            <td><span class="num">${esc(s.date.slice(5))}</span> <strong>${esc(s.staffName)}</strong></td>
                            <td>${esc(s.nameSnapshot)} ×${s.qty}${s.chartNo ? ` <span class="num" style="color:var(--ink-muted);">(#${esc(s.chartNo)})</span>` : ''}</td>
                            <td class="num">${fmtPrice(s.price * s.qty)}</td>
                            <td>
                              ${
                                s.canceledAt
                                  ? `<span class="badge badge-slate">취소됨</span>`
                                  : isMine
                                  ? `<button class="btn btn-xs btn-danger-outline" data-action="cancel-cosmetic-sale" data-sale-id="${esc(s.id)}" ${offline ? 'disabled' : ''}>취소</button>`
                                  : caps.canEditOthersPersonal
                                  ? `<button class="btn btn-xs btn-amber" data-action="admin-cancel-cosmetic-sale" data-sale-id="${esc(s.id)}" ${offline ? 'disabled' : ''}>취소 처리</button>`
                                  : ''
                              }
                            </td>
                          </tr>
                        `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </section>
      `
          : ''
      }

      <!-- 2. OT(연장근로) 기록 및 승인 -->
      <section class="panel" style="padding:15px 17px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <div>
            <strong style="font-size:14.5px;">⏱ OT(연장근로) 기록 · 승인</strong>
            <div style="font-size:11.5px;color:var(--ink-muted);">본인 기록 → 승인 후 급여·근태 반영</div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 0.8fr 0.8fr;gap:6px;margin-bottom:6px;">
          <input id="my-ot-date" type="date" class="input num" value="2026-12-29" />
          <input id="my-ot-start" type="time" class="input num" value="20:00" title="OT 시작" />
          <input id="my-ot-end" type="time" class="input num" value="20:30" title="OT 종료" />
        </div>
        <div style="display:flex;gap:6px;margin-bottom:10px;">
          <input id="my-ot-reason" class="input" placeholder="연장근로 사유 입력 (예: 막차 시술 마무리 및 정리)" />
          <button class="btn btn-primary btn-sm" data-action="submit-ot-record" ${offline ? 'disabled' : ''}>OT 기록</button>
        </div>

        <table class="data-table">
          <thead><tr><th>날짜·이름</th><th>시간</th><th>사유</th><th>상태/처리</th></tr></thead>
          <tbody>
            ${
              visibleOts.length === 0
                ? `<tr><td colspan="4" style="text-align:center;color:var(--ink-muted);">등록된 OT 기록이 없습니다.</td></tr>`
                : visibleOts
                    .map((o) => {
                      const canDecide = o.status === 'pending' && (caps.isAdmin || (caps.canApproveOt && o.staffRole !== '원장' && o.staffName !== me));
                      return `
                        <tr>
                          <td><span class="num">${esc(o.date.slice(5))}</span> <strong>${esc(o.staffName)}</strong></td>
                          <td class="num">${esc(o.startTime)}~${esc(o.endTime)} (${o.minutes}m)</td>
                          <td style="font-size:11.5px;">${esc(o.reason)}</td>
                          <td>
                            ${
                              canDecide
                                ? `<div style="display:flex;gap:4px;">
                                     <button class="btn btn-xs btn-primary" data-action="approve-ot" data-ot-id="${esc(o.id)}" ${offline ? 'disabled' : ''}>승인</button>
                                     <button class="btn btn-xs btn-danger-outline" data-action="reject-ot" data-ot-id="${esc(o.id)}" ${offline ? 'disabled' : ''}>반려</button>
                                   </div>`
                                : `<span class="badge ${o.status === 'approved' ? 'badge-green' : o.status === 'rejected' ? 'badge-rose' : 'badge-amber'}">
                                     ${o.status === 'approved' ? '승인됨' : o.status === 'rejected' ? '반려됨' : '승인 대기'}
                                   </span>`
                            }
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </section>

      <!-- 3. 지각(근태) 기록 (OT와 세트로 관리) -->
      <section class="panel" style="padding:15px 17px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <div>
            <strong style="font-size:14.5px;">⏰ 지각(출근 지연) 기록</strong>
            <div style="font-size:11.5px;color:var(--ink-muted);">OT와 함께 근태 기록으로 관리됩니다</div>
          </div>
          <span class="badge badge-slate num">${visibleLates.length}건</span>
        </div>

        <div style="display:grid;grid-template-columns:${caps.canEditOthersPersonal ? '1fr 0.9fr 0.7fr 0.7fr' : '1fr 0.8fr 0.8fr'};gap:6px;margin-bottom:6px;">
          <input id="late-date" type="date" class="input num" value="2026-12-29" />
          ${
            caps.canEditOthersPersonal
              ? `<select id="late-staff" class="select">
                   ${state.staffLeave.map((st) => `<option value="${esc(st.name)}">${esc(st.name)} (${esc(st.role)})</option>`).join('')}
                 </select>`
              : ''
          }
          <input id="late-sched" type="time" class="input num" value="10:00" title="출근 예정 시각" />
          <input id="late-actual" type="time" class="input num" value="10:15" title="실제 출근 시각" />
        </div>
        <div style="display:flex;gap:6px;margin-bottom:10px;">
          <input id="late-reason" class="input" placeholder="지각 사유 입력 (예: 대중교통 지연)" />
          <button class="btn btn-amber btn-sm" data-action="submit-lateness-record" ${offline ? 'disabled' : ''}>지각 기록</button>
        </div>

        <table class="data-table">
          <thead><tr><th>날짜·이름</th><th>출근 (지연)</th><th>사유</th><th></th></tr></thead>
          <tbody>
            ${
              visibleLates.length === 0
                ? `<tr><td colspan="4" style="text-align:center;color:var(--ink-muted);">등록된 지각 기록이 없습니다.</td></tr>`
                : visibleLates
                    .map(
                      (l) => `
                    <tr>
                      <td><span class="num">${esc(l.date.slice(5))}</span> <strong>${esc(l.staffName)}</strong></td>
                      <td class="num">${esc(l.actualTime)} <span class="badge badge-rose">+${l.minutes}m</span></td>
                      <td style="font-size:11.5px;">${esc(l.reason || '-')}</td>
                      <td>${caps.isAdmin ? `<button class="btn btn-xs btn-ghost" data-action="delete-lateness-record" data-late-id="${esc(l.id)}" ${offline ? 'disabled' : ''}>✕</button>` : ''}</td>
                    </tr>
                  `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </section>
    </div>

    ${
      caps.isAdmin
        ? `
      <section class="panel" style="padding:14px 16px;margin-top:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:14px;">📜 감사 로그 (추가 전용)</strong>
          <span class="badge badge-slate num">${(state.auditLogs || []).length}건</span>
        </div>
        <div style="max-height:180px;overflow-y:auto;">
          <table class="data-table">
            <thead><tr><th>시각</th><th>수행자</th><th>대상</th><th>변경 내역 (차팅 원문 미포함)</th></tr></thead>
            <tbody>
              ${(state.auditLogs || [])
                .slice(0, 20)
                .map(
                  (a) => `
                <tr>
                  <td class="num" style="white-space:nowrap;">${esc(a.at)}</td>
                  <td style="white-space:nowrap;"><strong>${esc(a.by)}</strong></td>
                  <td><span class="badge badge-slate">${esc(a.entity)}</span></td>
                  <td style="font-size:12px;">${esc(a.summary)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    `
        : ''
    }
  `;
}

function renderMonthlyCalendarTab(state, caps) {
  const cal = state.calendar;
  const s = state.settings;
  const startYear = state.ui.calViewYear || cal.year || 2026;
  const startMonth = state.ui.calViewMonth || cal.month || 12;
  const selectMode = Boolean(state.ui.calSelectMode);
  const monthsCount = selectMode ? 2 : (Number(state.ui.calMonthsCount) || 2);

  const monthList = [];
  let curY = startYear;
  let curM = startMonth;
  for (let idx = 0; idx < monthsCount; idx++) {
    const ym = curY * 12 + (curM - 1);
    if (ym > 2027 * 12 + 1) break;
    ensureCalendarMonth(state, curY, curM);
    monthList.push({ year: curY, month: curM });
    curM += 1;
    if (curM > 12) { curY += 1; curM = 1; }
  }

  const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
  const staffById = new Map(state.staffLeave.map((st) => [st.id, st]));
  const myStaff = state.staffLeave.find((st) => st.name === state.currentUserName) || null;
  const roleChipCls = { 원장: 'cal-st-doc', 상담실장: 'cal-st-coun', 코디팀: 'cal-st-coord', 간호팀: 'cal-st-nurse', 관리팀: 'cal-st-est' };

  const ymIndex = startYear * 12 + (startMonth - 1);
  const canPrev = ymIndex > 2026 * 12 + 11;
  const canNext = ymIndex < 2027 * 12 + 1;

  // 대표원장 전용: 날짜별 의사 OT / 직원 OT / 지각 집계 및 호버 상세 생성
  const dailyMetaByDate = new Map();
  if (caps.isAdmin) {
    for (const o of state.otRecords || []) {
      if (o.status === 'rejected') continue;
      if (!dailyMetaByDate.has(o.date)) dailyMetaByDate.set(o.date, { docOt: 0, staffOt: 0, otLines: [], lates: [] });
      const m = dailyMetaByDate.get(o.date);
      if (o.staffRole === '원장') m.docOt += Number(o.minutes) || 0;
      else m.staffOt += Number(o.minutes) || 0;
      m.otLines.push(`${o.staffName}(${o.staffRole}) ${o.startTime}~${o.endTime} ${o.minutes}분 - ${o.reason}`);
    }
    for (const l of state.latenessRecords || []) {
      if (!dailyMetaByDate.has(l.date)) dailyMetaByDate.set(l.date, { docOt: 0, staffOt: 0, otLines: [], lates: [] });
      dailyMetaByDate.get(l.date).lates.push(l);
    }
  }

  const selFrom = state.ui.calSelFromDate || '';
  const selTargets = Array.isArray(state.ui.calSelTargetDates) ? state.ui.calSelTargetDates : [];
  const selTargetSet = new Set(selTargets);

  const renderSingleMonthBlock = ({ year, month }) => {
    const firstDow = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push('<div class="cal-cell empty"></div>');

    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, d).getDay();
      const info = cal.days[key] || { date: key, reservations: 0, isHoliday: false, isClosed: dow === 0, customHours: '', note: '', workingStaffIds: [] };
      const isSat = dow === 6;
      const isSun = dow === 0;
      const hours = info.isClosed
        ? '휴무'
        : info.customHours || (info.isHoliday || isSat || isSun ? s.weekendHolidayHours : s.weekdayHours);
      const workers = (info.workingStaffIds || []).map((id) => staffById.get(id)).filter(Boolean);
      const docWorkers = workers.filter((w) => w.role === '원장');
      const staffWorkers = workers.filter((w) => w.role !== '원장');
      const isMyWork = Boolean(myStaff && (info.workingStaffIds || []).includes(myStaff.id));

      const rec = info.isClosed ? 0 : getRecommendedStaffCount(info.reservations, s);
      const diff = workers.length - rec;
      const staffStateCls = info.isClosed ? '' : diff < 0 ? 'under' : diff === 0 ? 'match' : 'over';
      const isToday = key === '2026-12-29';
      const isSelFrom = selectMode && selFrom === key;
      const isSelTarget = selectMode && selTargetSet.has(key);
      const dm = caps.isAdmin ? dailyMetaByDate.get(key) : null;
      const otTooltip = dm && dm.otLines.length ? `OT 상세:\n${dm.otLines.join('\n')}` : '';
      const lateTooltip = dm && dm.lates.length ? `지각 상세:\n${dm.lates.map((l) => `${l.staffName} ${l.actualTime} (+${l.minutes}분 · ${l.reason || '-'})`).join('\n')}` : '';

      cells.push(`
        <div class="cal-cell ${info.isClosed ? 'closed' : ''} ${info.isHoliday ? 'holiday' : ''} ${isToday ? 'today' : ''} ${isMyWork ? 'my-work' : ''} ${isSelFrom ? 'cal-sel-from' : ''} ${isSelTarget ? 'cal-sel-target' : ''}"
          data-action="${selectMode ? 'cal-pick-date' : 'open-cal-day-modal'}" data-date="${key}"
          ${!info.isClosed ? `data-drop-cal-date="${key}"` : ''}
          ${!selectMode && isMyWork && !info.isClosed ? `draggable="true" data-drag-cal-date="${key}" title="내 근무일 — 다른 날짜로 드래그하거나 상단 [달력에서 변경·교환 선택] 사용"` : ''}>
          <div class="cal-cell-head">
            <span class="cal-day-num ${isSun || info.isHoliday ? 'sun' : isSat ? 'sat' : ''} num">
              ${d}${info.isHoliday ? ' 공휴' : ''}
              ${isSelFrom ? `<span class="badge badge-rose" style="font-size:9px;padding:1px 4px;">뺄 날</span>` : isSelTarget ? `<span class="badge badge-combo" style="font-size:9px;padding:1px 4px;">희망</span>` : isMyWork ? `<span class="cal-my-badge">내 근무</span>` : ''}
            </span>
            <span class="cal-hours num">${esc(hours)}</span>
          </div>
          ${
            info.isClosed
              ? `<div style="font-size:11px;color:var(--ink-muted);margin-top:8px;text-align:center;">휴무일</div>`
              : `
            <div class="cal-metrics num">
              <span>예약 <strong>${info.reservations}</strong></span>
              <span class="cal-rec-pill ${staffStateCls}" title="예약자 ${info.reservations}명 기준 추천 ${rec}명 / 현재 배치 ${workers.length}명">
                ${workers.length}/${rec}명${diff < 0 ? ` (${diff})` : ''}
              </span>
            </div>
            <!-- 원장 구분 행 (전체 이름 명시) -->
            <div class="cal-doc-section">
              ${
                docWorkers.length
                  ? docWorkers.map((w) => `<span class="cal-st-chip cal-st-doc ${w.id === myStaff?.id ? 'is-me' : ''}">${esc(w.name)}</span>`).join('')
                  : `<span style="font-size:9.5px;color:var(--ink-muted);">원장 미배정</span>`
              }
            </div>
            <!-- 직원 구분 행 (원장과 시각 분리) -->
            <div class="cal-staff-section">
              ${staffWorkers
                .slice(0, 5)
                .map((w) => `<span class="cal-st-chip ${roleChipCls[w.role] || ''} ${w.id === myStaff?.id ? 'is-me' : ''}">${esc(w.name)}</span>`)
                .join('')}
              ${staffWorkers.length > 5 ? `<span class="cal-st-chip">+${staffWorkers.length - 5}</span>` : ''}
            </div>
          `
          }
          ${
            dm && (dm.docOt > 0 || dm.staffOt > 0 || dm.lates.length > 0)
              ? `<div class="cal-admin-meta">
                   ${dm.docOt > 0 ? `<span class="cal-ot-pill doc" title="${esc(otTooltip)}">의OT ${dm.docOt}m</span>` : ''}
                   ${dm.staffOt > 0 ? `<span class="cal-ot-pill staff" title="${esc(otTooltip)}">직OT ${dm.staffOt}m</span>` : ''}
                   ${dm.lates.length > 0 ? `<span class="cal-late-pill" title="${esc(lateTooltip)}">지각 ${dm.lates.length}</span>` : ''}
                 </div>`
              : ''
          }
          ${info.note ? `<div class="cal-day-note" title="${esc(info.note)}">📌 ${esc(info.note)}</div>` : ''}
        </div>
      `);
    }

    return `
      <div style="margin-bottom:14px;">
        <div style="font-weight:800;font-size:14px;margin-bottom:6px;color:var(--ink-primary);" class="num">${year}년 ${month}월</div>
        <div class="cal-dow-row">
          ${dayNames.map((n, i) => `<div class="cal-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${n}</div>`).join('')}
        </div>
        <div class="cal-grid">${cells.join('')}</div>
      </div>
    `;
  };

  const allSwaps = cal.swapRequests || [];
  const myCompatRoles = myStaff ? getCompatibleSwapRoles(myStaff.role) : [];

  // 나에게 온 오픈 교환 모집 제안 (다중 날짜 묶음 표시: 한 사람의 한 신청에 대해 내가 교환 가능한 날짜들만 모아 버튼 제공!)
  const openInvitesForMe = myStaff
    ? allSwaps
        .map((sw) => {
          if (sw.status !== 'open_waiting' || sw.requesterId === myStaff.id) return null;
          if (!myCompatRoles.includes(sw.requesterRole || '간호팀')) return null;
          const reqWorkers = cal.days?.[sw.requesterDate]?.workingStaffIds || [];
          if (reqWorkers.includes(myStaff.id)) return null;
          const datePool = Array.isArray(sw.targetDates) && sw.targetDates.length ? sw.targetDates : [sw.targetDate].filter(Boolean);
          const matchingDates = datePool.filter((dt) => (cal.days?.[dt]?.workingStaffIds || []).includes(myStaff.id));
          if (matchingDates.length === 0) return null;
          return { sw, matchingDates };
        })
        .filter(Boolean)
    : [];

  const myOwnSwaps = myStaff
    ? allSwaps.filter((sw) => sw.requesterId === myStaff.id || sw.targetId === myStaff.id)
    : [];

  const statusBadge = (st) => {
    if (st === 'open_waiting') return { cls: 'badge-combo', txt: '동료 수락 대기' };
    if (st === 'pending') return { cls: 'badge-amber', txt: '최종 승인 대기' };
    if (st === 'approved') return { cls: 'badge-green', txt: '승인 · 반영됨' };
    return { cls: 'badge-rose', txt: '반려됨' };
  };

  const formatSwapDesc = (sw) => {
    if (sw.type === 'move') return `${sw.requesterName}: ${sw.requesterDate.slice(5)} → ${sw.targetDate.slice(5)} 근무일 변경`;
    if (sw.type === 'open_swap' && !sw.targetName) {
      const dates = Array.isArray(sw.targetDates) && sw.targetDates.length ? sw.targetDates : [sw.targetDate];
      return `${sw.requesterName} (${sw.requesterDate.slice(5)}) ↔ [${dates.map((d) => d.slice(5)).join(', ')}] 중 모집`;
    }
    return `${sw.requesterName} (${sw.requesterDate.slice(5)}) ↔ ${sw.targetName} (${sw.targetDate.slice(5)})`;
  };

  const titleRange = monthList.length > 1
    ? `${monthList[0].year}년 ${monthList[0].month}월 ~ ${monthList[1].year}년 ${monthList[1].month}월`
    : `${startYear}년 ${startMonth}월`;

  // 달력 선택 모드에서 1개 희망 날짜일 때의 교환 후보 동료
  let singleDatePeers = [];
  if (selectMode && selFrom && selTargets.length === 1 && myStaff) {
    const tDate = selTargets[0];
    const fromSet = new Set(cal.days?.[selFrom]?.workingStaffIds || []);
    singleDatePeers = (cal.days?.[tDate]?.workingStaffIds || [])
      .map((id) => staffById.get(id))
      .filter((w) => w && w.id !== myStaff.id && myCompatRoles.includes(w.role) && !fromSet.has(w.id));
  }

  return `
    <!-- 병원 근무시간 · 2개월 연속 이동 · 월간 전체 공지 바 -->
    <section class="panel" style="padding:12px 15px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-xs" data-action="cal-nav-month" data-delta="-1" ${canPrev ? '' : 'disabled'}>◀ 이전 달</button>
          <strong style="font-size:15.5px;" class="num">${titleRange} 근무표</strong>
          <button class="btn btn-xs" data-action="cal-nav-month" data-delta="1" ${canNext ? '' : 'disabled'}>다음 달 ▶</button>
          <div class="sub-tabs">
            <button class="sub-tab ${monthsCount === 1 ? 'active' : ''}" data-action="set-cal-months" data-count="1">1개월</button>
            <button class="sub-tab ${monthsCount === 2 ? 'active' : ''}" data-action="set-cal-months" data-count="2">2개월 연속</button>
          </div>
          <span class="badge badge-slate num">평일 ${esc(s.weekdayHours)}</span>
          <span class="badge badge-amber num">토·공휴일 ${esc(s.weekendHolidayHours)}</span>
        </div>
        ${
          caps.canEditCalendar
            ? `<button class="btn btn-xs" data-action="open-clinic-hours-modal">근무시간·요일·공지 설정</button>`
            : `<span style="font-size:11.5px;color:var(--ink-muted);">달력에서 [변경·교환 선택] 또는 내 근무일 드래그로 2개월 교차 신청</span>`
        }
      </div>
      <div class="request-box">
        <span>📢 <strong>월간 전체 공지:</strong> ${esc(cal.monthNotice || '등록된 공지사항이 없습니다.')}</span>
      </div>

      ${
        selectMode
          ? `
        <div style="margin-top:10px;padding:11px 13px;border:2px solid var(--part-combo);background:#EEF2FF;border-radius:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:13px;color:#3730A3;">📅 달력 직접 선택 모드 (월 경계 교차 · 다중 날짜 선택 가능)</strong>
            <button class="btn btn-xs" data-action="reset-cal-select">선택 초기화</button>
          </div>
          <div style="font-size:12px;color:var(--ink-primary);display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
            <span>① 뺄 내 근무일: ${selFrom ? `<strong class="badge badge-rose num">${esc(selFrom)}</strong>` : '<span style="color:var(--ink-muted);">아래 달력에서 내 근무일을 클릭하세요</span>'}</span>
            <span>② 희망 날짜 (${selTargets.length}개): ${selTargets.length ? selTargets.map((d) => `<span class="badge badge-combo num">${esc(d.slice(5))}</span>`).join(' ') : '<span style="color:var(--ink-muted);">바꾸고 싶은 날짜를 1개 이상 클릭하세요 (다중 선택 가능)</span>'}</span>
          </div>
          ${
            selFrom && selTargets.length > 0
              ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              ${
                selTargets.length === 1
                  ? `<select id="cal-pick-peer" class="select" style="width:auto;min-width:210px;">
                       <option value="__open__">오픈 교환 모집 (${esc(selTargets[0].slice(5))} 근무자 중 모집)</option>
                       <option value="__move__">상대 없이 단순 근무일 변경</option>
                       ${singleDatePeers.map((w) => `<option value="${esc(w.id)}">1:1 지정 교환: ${esc(w.name)} (${esc(w.role)})</option>`).join('')}
                     </select>`
                  : `<span class="badge badge-combo">다중 날짜(${selTargets.length}일) 오픈 교환 모집으로 일괄 전송됩니다</span>`
              }
              <input id="cal-pick-reason" class="input" style="flex:1;min-width:180px;" placeholder="교환·변경 사유 입력" />
              <button class="btn btn-primary btn-sm" data-action="submit-cal-pick-swap">일괄 신청 보내기</button>
            </div>
          `
              : ''
          }
        </div>
      `
          : ''
      }
    </section>

    <div class="cal-layout">
      <!-- 1개월 또는 2개월 연속 달력 그리드 -->
      <section class="panel" style="padding:12px;">
        ${monthList.map((m) => renderSingleMonthBlock(m)).join('')}
        <div style="margin-top:4px;display:flex;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--ink-muted);align-items:center;">
          <span><span class="cal-my-badge">내 근무</span> 드래그/선택→교환</span>
          <span><span class="cal-st-chip cal-st-doc">원장</span> (상단 구분)</span>
          <span><span class="cal-st-chip cal-st-coun">상담실장</span></span>
          <span><span class="cal-st-chip cal-st-coord">코디</span></span>
          <span><span class="cal-st-chip cal-st-nurse">간호</span></span>
          <span><span class="cal-st-chip cal-st-est">관리</span></span>
          ${caps.isAdmin ? `<span><span class="cal-ot-pill doc">의OT</span> <span class="cal-ot-pill staff">직OT</span> <span class="cal-late-pill">지각</span> (커서 올리면 상세)</span>` : ''}
        </div>
      </section>

      <!-- 우측: 대표원장은 전체 승인·재검토함 / 일반 직원은 묶음 오픈 교환 제안 + 본인 신청만 표시 -->
      <aside class="panel" style="padding:14px;height:fit-content;display:flex;flex-direction:column;gap:12px;">
        ${
          caps.canApproveSwap
            ? `
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong style="font-size:14px;">근무 변경 · 교환 승인함</strong>
              <span class="badge ${allSwaps.filter((x) => x.status === 'pending').length ? 'badge-rose' : 'badge-slate'} num">대기 ${allSwaps.filter((x) => x.status === 'pending').length}건</span>
            </div>
            ${
              allSwaps.length === 0
                ? `<div style="font-size:12px;color:var(--ink-muted);padding:14px;text-align:center;background:var(--bg-subtle);border-radius:8px;">신청 내역이 없습니다.</div>`
                : allSwaps
                    .map((sw) => {
                      const sb = statusBadge(sw.status);
                      return `
                        <div class="swap-card ${sw.status}">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                            <span class="badge ${sb.cls}">${sb.txt}</span>
                            <span class="num" style="font-size:10.5px;color:var(--ink-muted);">${esc(sw.createdAt)}</span>
                          </div>
                          <div style="font-size:12.5px;font-weight:700;margin-top:4px;">${esc(formatSwapDesc(sw))}</div>
                          <div style="font-size:11.5px;color:var(--ink-secondary);margin-top:2px;">${esc(sw.reason || '사유 없음')}</div>
                          ${sw.rejectReason ? `<div style="font-size:11px;color:var(--signal-rose);margin-top:3px;">반려 사유: ${esc(sw.rejectReason)}</div>` : ''}
                          ${sw.decidedBy ? `<div style="font-size:10.5px;color:var(--ink-muted);margin-top:2px;">처리: ${esc(sw.decidedBy)}</div>` : ''}
                          <div style="display:flex;gap:5px;margin-top:7px;flex-wrap:wrap;">
                            ${
                              sw.status === 'pending'
                                ? `<button class="btn btn-xs btn-primary btn-flex" data-action="approve-swap" data-swap-id="${esc(sw.id)}">✓ 수락 (달력 반영)</button>
                                   <button class="btn btn-xs btn-danger-outline" data-action="open-reject-swap-modal" data-swap-id="${esc(sw.id)}">반려</button>`
                                : sw.status === 'rejected'
                                ? `<button class="btn btn-xs btn-amber btn-flex" data-action="reopen-swap" data-swap-id="${esc(sw.id)}">↩ 대기 복귀 (재수정)</button>
                                   <button class="btn btn-xs btn-primary" data-action="approve-swap" data-swap-id="${esc(sw.id)}">수락으로 변경</button>`
                                : sw.status === 'open_waiting'
                                ? `<span style="font-size:10.5px;color:var(--part-combo);">동료 수락 대기 중</span>`
                                : `<button class="btn btn-xs" data-action="reopen-swap" data-swap-id="${esc(sw.id)}">↩ 승인 철회</button>`
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        `
            : `
          <!-- 1. 나에게 온 오픈 교환 모집 제안 (같은 신청자·같은 뺄 날짜는 한 카드로 묶어 가능한 날짜 선택!) -->
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:13.5px;">나에게 온 근무 교환 제안</strong>
              <span class="badge ${openInvitesForMe.length ? 'badge-combo' : 'badge-slate'} num">${openInvitesForMe.length}건</span>
            </div>
            ${
              openInvitesForMe.length === 0
                ? `<div style="font-size:11.5px;color:var(--ink-muted);padding:10px;text-align:center;background:var(--bg-subtle);border-radius:8px;">내 근무일과 교환할 수 있는 오픈 제안이 없습니다.</div>`
                : openInvitesForMe
                    .map(
                      ({ sw, matchingDates }) => `
                    <div class="swap-card pending">
                      <div style="font-size:12px;font-weight:800;">${esc(sw.requesterName)} (${esc(sw.requesterDate.slice(5))} 근무) 교환 희망</div>
                      <div style="font-size:11.5px;color:var(--ink-secondary);margin-top:2px;">${esc(sw.reason || '아래 날짜 중 하나 선택 시 교환 수락')}</div>
                      <div style="font-size:11px;font-weight:700;color:#3730A3;margin-top:6px;">내가 교환 가능한 날짜 선택 (${matchingDates.length}개):</div>
                      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;">
                        ${matchingDates
                          .map(
                            (dt) => `<button class="btn btn-xs btn-primary num" data-action="accept-open-swap" data-swap-id="${esc(sw.id)}" data-chosen-date="${esc(dt)}">✓ ${esc(dt.slice(5))} 수락</button>`
                          )
                          .join('')}
                      </div>
                    </div>
                  `
                    )
                    .join('')
            }
          </div>

          <!-- 2. 내가 신청한 변경 · 교환 내역 -->
          <div style="border-top:1px solid var(--border-light);padding-top:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:13.5px;">내 변경 · 교환 신청</strong>
              <span class="badge badge-slate num">${myOwnSwaps.length}건</span>
            </div>
            ${
              myOwnSwaps.length === 0
                ? `<div style="font-size:11.5px;color:var(--ink-muted);padding:10px;text-align:center;background:var(--bg-subtle);border-radius:8px;">상단 [달력에서 변경·교환 선택]으로 신청해 보세요.</div>`
                : myOwnSwaps
                    .map((sw) => {
                      const sb = statusBadge(sw.status);
                      return `
                        <div class="swap-card ${sw.status}">
                          <div style="display:flex;justify-content:space-between;align-items:center;">
                            <span class="badge ${sb.cls}">${sb.txt}</span>
                            <span class="num" style="font-size:10.5px;color:var(--ink-muted);">${esc(sw.createdAt)}</span>
                          </div>
                          <div style="font-size:12px;font-weight:700;margin-top:4px;">${esc(formatSwapDesc(sw))}</div>
                          ${sw.rejectReason ? `<div style="font-size:11px;color:var(--signal-rose);margin-top:3px;">반려 사유: ${esc(sw.rejectReason)}</div>` : ''}
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        `
        }
      </aside>
    </div>
  `;
}

function renderAnnualLeaveTab(state) {
  const roleFilter = state.ui.leaveRoleFilter || '전체';
  const isFullAccess = state.isAdmin;
  const staff = state.staffLeave.filter((s) => roleFilter === '전체' || s.role === roleFilter);
  const myStaff = state.staffLeave.find((s) => s.name === state.currentUserName) || state.staffLeave[0];
  const dayNames = ['일', '월', '화', '수', '목', '금', '토'];

  const renderWeekBar = (st) => {
    const days = Array.isArray(st.workDays) ? st.workDays : [1, 2, 3, 4, 5];
    return `
      <div class="week-bar" title="${st.isRotating ? '교대/스케줄 근무 (이번 주 기준)' : '고정 근무 요일'}">
        ${dayNames
          .map((lbl, i) => {
            const on = days.includes(i);
            const cls = on ? (st.isRotating ? 'on-rot' : 'on') : '';
            return `<span class="day-cell ${cls}">${lbl}</span>`;
          })
          .join('')}
        ${st.isRotating ? '<span class="badge badge-amber" style="margin-left:3px;font-size:10px;">교대</span>' : ''}
      </div>
    `;
  };

  const upcoming = state.staffLeave
    .map((s) => {
      const [mm, dd] = s.bday.split('-').map(Number);
      const base = new Date(2026, 11, 28);
      let target = new Date(2026, mm - 1, dd);
      if (target < base) target = new Date(2027, mm - 1, dd);
      const diffDays = Math.round((target - base) / 86400000);
      return { ...s, diffDays };
    })
    .filter((s) => s.diffDays >= 0 && s.diffDays <= 30)
    .sort((a, b) => a.diffDays - b.diffDays);

  return `
    <div class="leave-layout">
      <div style="display:flex;flex-direction:column;gap:12px;">
        <section class="panel" style="padding:13px 15px;">
          <div style="font-weight:800;font-size:13.5px;">다가오는 생일 (30일 이내)</div>
          <div class="bday-chips">
            ${upcoming
              .map((u) => `<span class="bday-chip">${esc(u.name)} (${esc(u.role)}) · ${u.bday.replace('-', '월 ')}일 · ${u.diffDays === 0 ? '오늘' : `D-${u.diffDays}`}</span>`)
              .join('')}
          </div>
        </section>

        <section class="panel" style="padding:13px 15px;">
          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;justify-content:space-between;align-items:center;">
            <div style="display:flex;flex-wrap:wrap;gap:5px;">
              ${['전체', ...ROLES]
                .map((r) => {
                  const cnt = r === '전체' ? state.staffLeave.length : state.staffLeave.filter((s) => s.role === r).length;
                  return `<button class="chip ${roleFilter === r ? 'active' : ''}" data-action="leave-role-filter" data-role="${r}">${r} ${cnt}</button>`;
                })
                .join('')}
            </div>
            <div style="font-size:11px;color:var(--ink-muted);display:flex;gap:8px;align-items:center;">
              <span><span class="day-cell on" style="display:inline-grid;">월</span> 고정 출근</span>
              <span><span class="day-cell on-rot" style="display:inline-grid;">월</span> 교대 스케줄</span>
            </div>
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th>이름</th>
                <th>소속</th>
                <th>주간 근무 (일~토)</th>
                <th>메모</th>
                ${isFullAccess ? '<th>입사일</th><th>발생</th><th>사용</th><th>잔여</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${staff
                .map((s) => {
                  return `
                    <tr>
                      <td><strong>${esc(s.name)}</strong> <span style="font-size:11px;color:var(--ink-muted);">(${s.bday})</span></td>
                      <td><span class="badge badge-slate">${esc(s.role)}</span></td>
                      <td>${renderWeekBar(s)}</td>
                      <td style="font-size:12px;color:var(--ink-secondary);">${esc(s.scheduleMemo || '-')}</td>
                      ${
                        isFullAccess
                          ? `<td class="num">${esc(s.joined)}</td>
                             <td class="num">${s.granted}일</td>
                             <td class="num">${s.used}일</td>
                             <td class="num"><strong style="color:var(--accent-teal-dark);">${Math.max(0, s.granted - s.used)}일</strong></td>`
                          : ''
                      }
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </section>
      </div>

      <aside class="panel" style="padding:15px;height:fit-content;">
        <div style="font-size:11.5px;color:var(--ink-muted);font-weight:700;">${esc(myStaff.role)}</div>
        <div style="font-size:19px;font-weight:800;margin:2px 0 6px;">${esc(myStaff.name)}</div>
        <div style="margin-bottom:8px;">${renderWeekBar(myStaff)}</div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:10px;">${esc(myStaff.type)} · ${esc(myStaff.scheduleMemo || '')}</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:12px;">
          <div style="background:var(--bg-subtle);padding:9px;border-radius:8px;text-align:center;">
            <div style="font-size:11px;color:var(--ink-muted);">발생</div>
            <div class="num" style="font-size:17px;font-weight:800;">${myStaff.granted}일</div>
          </div>
          <div style="background:var(--bg-subtle);padding:9px;border-radius:8px;text-align:center;">
            <div style="font-size:11px;color:var(--ink-muted);">사용</div>
            <div class="num" style="font-size:17px;font-weight:800;">${myStaff.used}일</div>
          </div>
          <div style="background:var(--accent-teal-soft);padding:9px;border-radius:8px;text-align:center;">
            <div style="font-size:11px;color:var(--accent-teal-dark);">잔여</div>
            <div class="num" style="font-size:17px;font-weight:800;color:var(--accent-teal-dark);">${Math.max(0, myStaff.granted - myStaff.used)}일</div>
          </div>
        </div>

        <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">연차 처리 이력 (${state.leaveRequests.length}건)</div>
        ${
          state.leaveRequests.length === 0
            ? `<div style="font-size:12px;color:var(--ink-muted);padding:10px 0;">등록된 연차 사용 이력이 없습니다.</div>`
            : state.leaveRequests
                .map(
                  (lr) => `
                <div style="border:1px solid var(--border-light);border-radius:7px;padding:7px 9px;margin-bottom:6px;font-size:12px;">
                  <div><strong>${esc(lr.staffName)}</strong> · ${esc(lr.date)} (${lr.days}일)</div>
                  <div style="color:var(--ink-muted);">${esc(lr.reason || '개인 사유')}</div>
                </div>
              `
                )
                .join('')
        }
      </aside>
    </div>
  `;
}

// 설정·관리
export function renderMyPageView(state) {
  const s = state.settings;
  const caps = getRoleCaps(state);
  const tab = caps.canSeeAdminMaster ? (state.ui.settingsTab || 'policy') : 'policy';

  return `
    <div style="max-width:960px;margin:0 auto;display:flex;flex-direction:column;gap:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <h2 style="margin:0;font-size:17.5px;font-weight:800;">${caps.canSeeAdminMaster ? '설정 · 관리자 마스터' : '병원 기준 · 내 설정'}</h2>
          ${
            caps.canSeeAdminMaster
              ? `<div class="sub-tabs">
                   <button class="sub-tab ${tab === 'policy' ? 'active' : ''}" data-action="switch-settings-tab" data-tab="policy">병원 기준 · 내 설정</button>
                   <button class="sub-tab ${tab === 'master' ? 'active' : ''}" data-action="switch-settings-tab" data-tab="master">관리자 마스터 (원장·직원·시술·룸·기기)</button>
                 </div>`
              : ''
          }
        </div>
        ${caps.canSeeAdminMaster ? `<span class="badge badge-combo">관리자 마스터 활성</span>` : ''}
      </div>

      ${
        tab === 'policy'
          ? `
        <section class="panel" style="padding:16px 18px;">
          <h3 style="margin:0 0 12px;font-size:15px;font-weight:800;">병원 운영 · 병목 SLA · 근무 추천 기준</h3>
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;">
                <div><strong>접수·상담 앞단 탭</strong><div style="font-size:11.5px;color:var(--ink-muted);">접수→상담 대기까지 추적</div></div>
                <input type="checkbox" data-action="toggle-reception-flow" ${s.includeReceptionFlow ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;">
                <div><strong>토·공휴일 점심 모드</strong><div style="font-size:11.5px;color:var(--ink-muted);">켜면 점심 자동 종료 ${s.lunchHolidayMin}분 적용</div></div>
                <input type="checkbox" data-action="toggle-holiday-mode" ${s.isHolidayToday ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));gap:10px;">
              <div><div class="field-label"><span>평일 점심시간 (분)</span></div><input type="number" class="input num" value="${s.lunchWeekdayMin}" data-setting="lunchWeekdayMin" /></div>
              <div><div class="field-label"><span>토·공휴일 점심 (분)</span></div><input type="number" class="input num" value="${s.lunchHolidayMin}" data-setting="lunchHolidayMin" /></div>
              <div><div class="field-label"><span>원장 브리핑 표시 (분)</span></div><input type="number" class="input num" value="${s.briefingDurationMin}" data-setting="briefingDurationMin" /></div>
              <div><div class="field-label"><span>상담 목표 시간 (분)</span></div><input type="number" class="input num" value="${s.targetConsultMin}" data-setting="targetConsultMin" /></div>
              <div><div class="field-label"><span>기본 마취 시간 (분)</span></div><input type="number" class="input num" value="${s.defaultAnesthesiaMin}" data-setting="defaultAnesthesiaMin" /></div>
              <div><div class="field-label"><span>마취 만료→콜 허용 (분)</span></div><input type="number" class="input num" value="${s.slaAnesthesiaNeglectMin}" data-setting="slaAnesthesiaNeglectMin" /></div>
              <div><div class="field-label"><span>원장 콜→시작 허용 (분)</span></div><input type="number" class="input num" value="${s.slaCallToStartMin}" data-setting="slaCallToStartMin" /></div>
              <div><div class="field-label"><span>시술종료→후관리 인계 (분)</span></div><input type="number" class="input num" value="${s.slaAftercareHandoverMin}" data-setting="slaAftercareHandoverMin" /></div>
              <div><div class="field-label"><span>적체 병목 최소 인원 (명)</span></div><input type="number" class="input num" value="${s.congestionQueueMinCount}" data-setting="congestionQueueMinCount" /></div>
              <div><div class="field-label"><span>예약 N명당 추천 직원 1인</span></div><input type="number" class="input num" value="${s.reservationsPerStaff || 6}" data-setting="reservationsPerStaff" /></div>
              <div>
                <div class="field-label"><span>차팅 메모 자동 보관 기간</span></div>
                <select class="select" data-setting="chartMemoRetentionDays">
                  ${[
                    { v: 7, l: '7일 보관 후 정리' },
                    { v: 30, l: '30일 보관 (기본 권장)' },
                    { v: 90, l: '90일 보관' },
                    { v: 0, l: '수동 정리만' },
                  ]
                    .map((o) => `<option value="${o.v}" ${Number(s.chartMemoRetentionDays ?? 30) === o.v ? 'selected' : ''}>${o.l}</option>`)
                    .join('')}
                </select>
              </div>
              <div><div class="field-label"><span>후관리 아웃타임 버퍼 (분)</span></div><input type="number" class="input num" value="${s.outtimeAftercareBufferMin || 10}" data-setting="outtimeAftercareBufferMin" /></div>
            </div>
          </div>
        </section>

        <section class="panel" style="padding:14px 18px;border-color:#FCD34D;background:#FFFBEB;">
          <div style="font-weight:800;font-size:13.5px;color:#92400E;margin-bottom:5px;">실운영 전환 체크리스트 (현재: 무료 로컬 시험판 · 결제 미연결)</div>
          <ul style="margin:0;padding-left:18px;font-size:12px;color:#78350F;line-height:1.6;">
            <li><strong>Firebase 리전</strong>: 프로젝트 최초 생성 시 반드시 <strong>서울(asia-northeast3)</strong> 고정 (생성 후 변경 불가).</li>
            <li><strong>Firebase Blaze(종량제)</strong>: 실운영에서 공용 PC 서버 PIN·퇴사 즉시 차단(Cloud Functions)을 켜려면 결제 카드 등록이 필요합니다. (무료 한도 내 0원, 단 예산 알림은 알림만 보내고 과금을 자동 차단하지 않음)</li>
            <li><strong>경영 대시보드 연동</strong>: 실운영 전환 시 <code>clinic-api</code> 멱등성 키(<code>requestId</code>) 브릿지로 직원 명부·근무표·OT·화장품 판매를 동기화합니다.</li>
            <li><strong>의무기록 분리</strong>: 정식 진료기록은 VegaS(EMR)에 저장하고, 시술 이력·포인트·통계는 장기 보관, 차팅 메모만 위 보관 기간에 따라 정리합니다.</li>
          </ul>
        </section>

        <section class="panel" style="padding:16px 18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div style="font-size:12.5px;color:var(--ink-secondary);">
              현재 시점: <strong>${esc(state.currentUserName)} (${state.isAdmin ? '대표원장 · 관리자' : esc(state.currentRole)})</strong> · 앱 버전 <strong class="num">${APP_VERSION}</strong> · 저장소 <code>clinic-ops:state:v2_3</code>
            </div>
            <button class="btn btn-danger-outline" data-action="reset-demo-data">데모 데이터 초기화</button>
          </div>
        </section>
      `
          : renderAdminMasterSection(state)
      }
    </div>
  `;
}

function renderAdminMasterSection(state) {
  return `
    <section class="panel" style="padding:15px 17px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h3 style="margin:0;font-size:14.5px;font-weight:800;">1. 원장 · 직원 마스터 (${state.doctors.length}명 원장 / ${state.staffLeave.length}명 전체)</h3>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm btn-primary" data-action="open-add-doctor-modal">+ 원장 추가</button>
          <button class="btn btn-sm" data-action="open-add-staff-modal">+ 직원 추가</button>
        </div>
      </div>
      <table class="data-table">
        <thead><tr><th>이름</th><th>직군</th><th>근무형태</th><th>스케줄 메모</th><th>관리</th></tr></thead>
        <tbody>
          ${state.staffLeave
            .map(
              (st) => `
            <tr>
              <td><strong>${esc(st.name)}</strong></td>
              <td>${esc(st.role)}</td>
              <td>${esc(st.type)}</td>
              <td style="font-size:12px;">${esc(st.scheduleMemo || '-')}</td>
              <td><button class="btn btn-xs btn-danger-outline" data-action="admin-del-staff" data-staff-id="${esc(st.id)}">삭제</button></td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </section>

    <section class="panel" style="padding:15px 17px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h3 style="margin:0;font-size:14.5px;font-weight:800;">2. 룸 · 구역 · 고정 시술 기기 위치 관리 (${state.rooms.length}실)</h3>
        <button class="btn btn-xs" data-action="reset-room-zones">기본 구역 복원</button>
      </div>
      <div style="font-size:12px;color:var(--ink-muted);margin-bottom:10px;">
        쉼표(,)로 구분해 고정/배치된 기기를 입력하면 평면도에 즉시 반영됩니다. 이동식 기기는 비워 두고 이동 시에만 업데이트하세요.
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(210px, 1fr));gap:8px;">
        ${state.rooms
          .map(
            (r) => `
          <div style="border:1px solid ${r.zone !== r.defaultZone ? '#F59E0B' : 'var(--border-light)'};background:${r.zone !== r.defaultZone ? '#FFFBEB' : 'var(--bg-subtle)'};border-radius:8px;padding:8px 9px;display:flex;flex-direction:column;gap:5px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:12.5px;">${esc(r.id)} (${esc(r.name)})</strong>
            </div>
            <select class="select" style="padding:4px 6px;font-size:11.5px;" data-action="change-room-zone" data-room-id="${esc(r.id)}">
              ${ZONES.map((z) => `<option value="${z}" ${r.zone === z ? 'selected' : ''}>${z}${z === r.defaultZone ? ' (기본)' : ''}</option>`).join('')}
            </select>
            <input class="input" style="padding:4px 7px;font-size:11.5px;" placeholder="기기 (쉼표 구분, 이동식 제외)" value="${esc((r.devices || []).join(', '))}" data-action="edit-room-devices" data-room-id="${esc(r.id)}" />
          </div>
        `
          )
          .join('')}
      </div>
    </section>

    <section class="panel" style="padding:15px 17px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h3 style="margin:0;font-size:14.5px;font-weight:800;">3. 시술 · 순서 · 구역 · 포인트 · 예시 수가 마스터 (${state.catalog.length}종)</h3>
        <button class="btn btn-sm btn-primary" data-action="open-add-proc-modal">+ 새 시술 추가</button>
      </div>
      <table class="data-table">
        <thead><tr><th>순서</th><th>카테고리</th><th>시술명</th><th>파트 / 구역</th><th>예상 / 마취</th><th>옵션 · 포인트</th><th>관리</th></tr></thead>
        <tbody>
          ${[...state.catalog]
            .sort((a, b) => (a.flowOrder ?? 99) - (b.flowOrder ?? 99))
            .map(
              (cat) => `
            <tr>
              <td class="num"><strong>${cat.flowOrder ?? 30}</strong></td>
              <td style="font-size:11.5px;color:var(--ink-muted);">${esc(cat.category)}</td>
              <td><strong>${esc(cat.name)}</strong></td>
              <td><span class="badge ${cat.part === '간호' ? 'badge-nurse' : 'badge-esthetic'}">${cat.part}</span> <span class="badge badge-slate">${esc(cat.targetZone)}</span></td>
              <td class="num">${cat.expectedMin}분 / 마취 ${cat.defaultAnesthesiaMin}분</td>
              <td style="font-size:11.5px;">${cat.options.map((o) => `${esc(o.label)}(${o.points}P)`).join(', ')}</td>
              <td><button class="btn btn-xs btn-danger-outline" data-action="admin-del-proc" data-cat-id="${esc(cat.id)}">삭제</button></td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </section>
  `;
}

export function renderWaterfallModalHtml(state, card) {
  const caps = getRoleCaps(state);
  const showAnestNeglect = caps.canSeeAnesthesiaNeglectStats;
  const wf = getCardWaterfall(card, state.simMinutes, state.settings);
  const visibleSegs = showAnestNeglect ? wf.segs : wf.segs.filter((s) => s.label !== '마취 만료→콜 초과');
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const cd = getCardCallDelayMin(card, state.simMinutes);
  const totalSeg = Math.max(1, visibleSegs.reduce((s, x) => s + x.min, 0));
  const colors = { care: '#0B8A80', wait: '#D97706', neglect: '#DC2626' };

  return `
    <div class="modal-head">
      <div class="modal-title">#${esc(card.chartNo)} ${esc(card.name)} — 고객 여정 타임라인</div>
      <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
      <span class="badge badge-slate num">총 체류 ${wf.totalMin}분</span>
      <span class="badge badge-esthetic num">실제 케어 ${wf.careMin}분</span>
      <span class="badge badge-amber num">일반 대기 ${wf.waitMin}분</span>
      ${showAnestNeglect ? `<span class="badge badge-rose num">지연·초과 ${wf.neglectMin}분</span>` : ''}
      <span class="badge badge-combo">${RX_STATUS_LABELS[card.prescriptionStatus]}</span>
    </div>

    <div class="wf-bar">
      ${visibleSegs
        .map((s) => {
          const pct = Math.max(6, Math.round((s.min / totalSeg) * 100));
          return `<div class="wf-seg" style="width:${pct}%;background:${colors[s.kind]}" title="${esc(s.label)}: ${s.min}분">${s.min}m</div>`;
        })
        .join('')}
    </div>

    <table class="data-table" style="margin-top:10px;">
      <thead><tr><th>구간</th><th>분류</th><th>소요</th></tr></thead>
      <tbody>
        ${visibleSegs
          .map(
            (s) => `
          <tr>
            <td>${esc(s.label)}</td>
            <td><span class="badge ${s.kind === 'care' ? 'badge-esthetic' : s.kind === 'wait' ? 'badge-amber' : 'badge-rose'}">${s.kind === 'care' ? '케어' : s.kind === 'wait' ? '대기' : '지연'}</span></td>
            <td class="num"><strong>${s.min}분</strong></td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>

    <div style="margin-top:12px;font-size:12px;color:var(--ink-secondary);background:var(--bg-subtle);padding:10px;border-radius:8px;">
      <div><strong>현재 위치:</strong> ${esc(getCardLocation(card) || '미배정')}</div>
      <div style="margin-top:4px;"><strong>원시 타임스탬프:</strong>
        예약 ${fmtMin(card.timestamps?.reservedMin)} · 내원 ${fmtMin(card.timestamps?.arrivedMin)} ·
        등록 ${fmtMin(card.timestamps?.registeredMin)} · 세안 ${fmtMin(card.timestamps?.cleansedMin)} ·
        시술종료 ${fmtMin(card.timestamps?.allProcEndMin ?? card.timestamps?.procEndMin)} ·
        후관리시작 ${fmtMin(card.timestamps?.aftercareStartMin)} · 완료 ${fmtMin(card.timestamps?.completedMin)}
      </div>
      ${
        an.state !== 'none'
          ? `<div style="margin-top:4px;"><strong>마취 기록:</strong> ${card.anesthesia.durationMin}분${an.area ? ` (${esc(an.area)})` : ''}${an.injection ? ' · + 주사 마취' : ''}${an.sinceEndMin != null ? ` · 제거 후 경과 ${an.sinceEndMin}분` : ''}${showAnestNeglect ? ` · [관리자] 마취초과 ${an.neglectMin}분` : ''}</div>`
          : ''
      }
      ${cd !== null ? `<div style="margin-top:4px;"><strong>원장 콜→시술 시작 리드타임:</strong> ${cd}분</div>` : ''}
      ${card.rxOverride ? `<div style="margin-top:4px;color:#92400E;"><strong>처방 예외 해제 이력:</strong> ${esc(card.rxOverride.by)} (${esc(card.rxOverride.at)}) · ${esc(card.rxOverride.reasonText)}</div>` : ''}
    </div>
  `;
}

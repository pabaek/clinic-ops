import { CONSULT_ROOMS, ROLES, ZONES } from './data.js?v=3.1.2';
import {
  ACCOUNT_CATEGORIES,
  PERMISSION_ITEMS,
  countActiveAdmins,
  getCategoryDefaultPerms,
  getCategoryMeta,
  getLoggedInAccount,
} from './auth.js?v=3.1.2';
import {
  APP_VERSION,
  RX_STATUS_LABELS,
  STORAGE_KEY,
  activeProcs,
  ensureCalendarMonth,
  fmtMin,
  fmtPrice,
  getAnesthesiaStatus,
  getCardCallDelayMin,
  getCardDispositions,
  getCardLocation,
  getCardStageBadge,
  getCardWaterfall,
  getCompatibleSwapRoles,
  getDeviceQueueStats,
  getDoctorById,
  getFrontAreaStatus,
  getOuttimeRisk,
  getRecommendedStaffCount,
  getRoleCaps,
  getZoneFlowAndLoad,
  isOfflineLocked,
  maskPatientName,
} from './state.js?v=3.1.2';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// 공통 1:1 건축 평면도 배경 골격 (viewBox 0 0 1120 536 · 비율 2.09:1 · 라운지 대기 · 로비 데스크 · 상담 1~5 라이브 통합)
function renderArchitecturalShell(zoneStats, { muted = false, prepRoomMobiles = [], frontStatus = null, clickableConsult = false } = {}) {
  const wallStroke = muted ? '#CBD5E1' : '#64748B';
  const roomFill = muted ? '#F8FAFC' : '#FFFFFF';
  const roomStroke = muted ? '#E2E8F0' : '#94A3B8';
  const textMain = muted ? '#94A3B8' : '#334155';
  const textSub = muted ? '#CBD5E1' : '#64748B';
  const consultFill = muted ? '#F8FAFC' : '#FEFCE8';
  const consultStroke = muted ? '#E2E8F0' : '#FDE047';
  const consultInk = muted ? '#94A3B8' : '#854D0E';
  const docFill = muted ? '#F1F5F9' : '#EFF6FF';
  const docStroke = muted ? '#CBD5E1' : '#93C5FD';
  const docInk = muted ? '#475569' : '#1E40AF';
  const prepFill = muted ? '#F8FAFC' : '#F0FDF4';
  const prepStroke = muted ? '#E2E8F0' : '#86EFAC';
  const prepInk = muted ? '#64748B' : '#166534';

  const zsL = zoneStats?.['레이저실'];
  const zsP = zoneStats?.['시술실'];
  const zsM = zoneStats?.['관리실'];

  const lobbyWaitList = frontStatus
    ? [
        ...frontStatus.lobbyConsultWait.map((x) => ({ name: x.card.name, sub: `상담대기 ${x.waitMin}m`, kind: 'consult' })),
        ...frontStatus.lobbyPrepWait.map((x) => ({ name: x.card.name, sub: `${x.label.replace(' 대기', '')} ${x.waitMin}m`, kind: 'prep' })),
      ]
    : [];
  const deskWaitCnt = frontStatus ? frontStatus.deskCheckoutWait.length : 0;

  const consultRoomsSvg = (frontStatus?.consultRooms || CONSULT_ROOMS)
    .map((cr) => {
      const box = cr.svg;
      const occ = !muted && frontStatus ? frontStatus.consultByRoom.get(cr.id) : null;
      if (muted) {
        return `
          <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="4" fill="${consultFill}" stroke="${consultStroke}" stroke-width="1.2" />
          <text x="${box.x + box.w / 2}" y="${box.y + box.h / 2 + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="${consultInk}">${esc(cr.id.replace('상담', '상담 '))}</text>
        `;
      }
      const fill = occ ? (occ.isOverTarget ? '#FFF7ED' : '#FEF9C3') : '#FFFDF5';
      const stroke = occ ? (occ.isOverTarget ? '#EA580C' : '#CA8A04') : '#EAB308';
      const sw = occ ? 2.2 : 1.2;
      const clickAttr = clickableConsult ? `class="svg-room-tile" data-action="open-consult-room-modal" data-consult-room="${esc(cr.id)}" style="cursor:pointer;"` : '';
      return `
        <g ${clickAttr}>
          <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
          <foreignObject x="${box.x + 2}" y="${box.y + 2}" width="${box.w - 4}" height="${box.h - 4}">
            <div xmlns="http://www.w3.org/1999/xhtml" class="tv-svg-tile is-compact">
              <div class="tv-svg-top">
                <span class="tv-svg-id" style="font-size:10px;color:#713F12;">${esc(cr.id)}</span>
                <span class="tv-svg-badge ${occ ? (occ.isOverTarget ? 'tv-b-over' : 'tv-b-amber') : 'tv-b-empty'}">${occ ? `${occ.elapsedMin}m` : '빈 방'}</span>
              </div>
              ${
                occ
                  ? `<div class="tv-svg-cust" style="font-size:9.5px;">${esc(occ.card.name)}</div>
                     <div class="tv-svg-proc" style="font-size:8.5px;color:#854D0E;">${esc(occ.counselorName)}</div>
                     <div class="tv-svg-dev" style="margin-top:auto;font-size:7.8px;background:${occ.isOverTarget ? '#FFEDD5' : '#FEF3C7'};color:${occ.isOverTarget ? '#9A3412' : '#92400E'};">${occ.isOverTarget ? '상담 지연' : '상담 중'}</div>`
                  : `<div class="tv-svg-empty" style="font-size:8.5px;">대기 가능</div>`
              }
            </div>
          </foreignObject>
        </g>
      `;
    })
    .join('');

  return `
    <!-- 외벽 + 복도 바닥(회색 통로) -->
    <rect x="10" y="10" width="1100" height="516" rx="10" fill="#E2E8F0" stroke="${wallStroke}" stroke-width="2.4" />

    <!-- 좌측 프론트 윙: 라운지 · 대기 손님 현황 · 로비 데스크 -->
    <rect x="16" y="16" width="358" height="292" rx="6" fill="${roomFill}" stroke="${roomStroke}" stroke-width="1.3" />
    <!-- 입구 (ENT) -->
    <rect x="104" y="6" width="66" height="14" rx="4" fill="${muted ? '#E2E8F0' : '#0F172A'}" />
    <text x="137" y="16.5" text-anchor="middle" font-size="9.5" font-weight="800" fill="${muted ? '#64748B' : '#FFFFFF'}">ENT ↓</text>

    <!-- 간이 상담 테이블 -->
    <rect x="24" y="114" width="76" height="114" rx="5" fill="#F8FAFC" stroke="${roomStroke}" stroke-dasharray="3 2" />
    <text x="62" y="168" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textSub}">간이 상담</text>
    <text x="62" y="182" text-anchor="middle" font-size="8.5" fill="${textSub}">테이블</text>

    <!-- 대기 라운지 실시간 대기 손님 패널 -->
    ${
      muted
        ? `<text x="244" y="96" text-anchor="middle" font-size="12" font-weight="800" fill="${textMain}">라운지 · 대기 로비</text>`
        : `<foreignObject x="110" y="24" width="256" height="184">
             <div xmlns="http://www.w3.org/1999/xhtml" class="svg-lobby-box">
               <div class="svg-lobby-head">
                 <strong>라운지 · 대기 로비</strong>
                 <span class="svg-lobby-cnt ${frontStatus && frontStatus.lobbyTotalCount > 0 ? 'has-wait' : ''}">대기 ${frontStatus ? frontStatus.lobbyTotalCount : 0}명</span>
               </div>
               <div class="svg-lobby-meta">
                 상담대기 ${frontStatus ? frontStatus.lobbyConsultWait.length : 0} · 세안/준비대기 ${frontStatus ? frontStatus.lobbyPrepWait.length : 0}
               </div>
               <div class="svg-lobby-list">
                 ${
                   lobbyWaitList.length === 0
                     ? `<span class="svg-lobby-empty">현재 로비 대기 손님 없음</span>`
                     : lobbyWaitList
                         .slice(0, 6)
                         .map(
                           (w) => `<span class="svg-lobby-chip ${w.kind === 'consult' ? 'is-consult' : 'is-prep'}"><strong>${esc(w.name)}</strong> ${esc(w.sub)}</span>`
                         )
                         .join('') +
                       (lobbyWaitList.length > 6 ? `<span class="svg-lobby-chip">+${lobbyWaitList.length - 6}명</span>` : '')
                 }
               </div>
             </div>
           </foreignObject>`
    }

    <!-- 로비 데스크 (접수 · 수납 · 처방전 전달) -->
    <rect x="114" y="216" width="250" height="48" rx="6" fill="${deskWaitCnt > 0 && !muted ? '#FFF7ED' : '#F1F5F9'}" stroke="${deskWaitCnt > 0 && !muted ? '#F59E0B' : muted ? '#E2E8F0' : '#94A3B8'}" stroke-width="1.4" />
    <text x="239" y="236" text-anchor="middle" font-size="10.5" font-weight="800" fill="${textMain}">로비 데스크 · 수납 · 처방전</text>
    <text x="239" y="253" text-anchor="middle" font-size="9" font-weight="${deskWaitCnt > 0 && !muted ? '800' : '600'}" fill="${deskWaitCnt > 0 && !muted ? '#B45309' : textSub}">
      ${!muted && deskWaitCnt > 0 ? `처방·수납 확인 대기 ${deskWaitCnt}명` : '접수 · 수납 · 처방전 전달 원활'}
    </text>

    <!-- 상담실 1~5 실시간 타일 -->
    ${consultRoomsSvg}

    <!-- 원장실 · 부원장실 -->
    <rect x="180" y="414" width="132" height="106" rx="5" fill="${docFill}" stroke="${docStroke}" stroke-width="1.4" />
    <text x="246" y="466" text-anchor="middle" font-size="11.5" font-weight="800" fill="${docInk}">원장실</text>
    <text x="246" y="482" text-anchor="middle" font-size="9" fill="${textSub}">의국 · 브리핑</text>

    <rect x="316" y="414" width="128" height="106" rx="5" fill="${docFill}" stroke="${docStroke}" stroke-width="1.4" />
    <text x="380" y="466" text-anchor="middle" font-size="11" font-weight="800" fill="${docInk}">부원장실</text>
    <text x="380" y="482" text-anchor="middle" font-size="9" fill="${textSub}">의국</text>

    <!-- 상단 중앙 지원실: 탈의실(남/여) · 촬영실 (우측에 레3 배치) -->
    <rect x="378" y="16" width="56" height="92" rx="4" fill="${roomFill}" stroke="${roomStroke}" stroke-width="1.1" />
    <text x="406" y="59" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textMain}">탈의</text>
    <text x="406" y="73" text-anchor="middle" font-size="8.5" fill="${textSub}">(남)</text>

    <rect x="438" y="16" width="66" height="92" rx="4" fill="${roomFill}" stroke="${roomStroke}" stroke-width="1.1" />
    <text x="471" y="59" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textMain}">탈의·파우더</text>
    <text x="471" y="73" text-anchor="middle" font-size="8.5" fill="${textSub}">(여)</text>

    <rect x="508" y="16" width="54" height="92" rx="4" fill="${roomFill}" stroke="${roomStroke}" stroke-width="1.1" />
    <text x="535" y="66" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textMain}">촬영실</text>

    <!-- 중앙 복도 안내 라벨 -->
    <text x="468" y="134" text-anchor="middle" font-size="9.5" font-weight="700" fill="${muted ? '#94A3B8' : '#475569'}" letter-spacing="1.5">메인 복도</text>
    <text x="537" y="278" text-anchor="middle" font-size="9" font-weight="700" fill="${muted ? '#94A3B8' : '#475569'}" transform="rotate(-90 537 278)">시술 · 레이저 복도</text>

    <!-- 중앙 하단 직원 준비실 (시술실·레이저실·관리실 중앙 허브 + 이동식 기본 거치 핀) -->
    <rect x="448" y="414" width="236" height="106" rx="5" fill="${prepFill}" stroke="${prepStroke}" stroke-width="1.4" />
    <text x="566" y="${prepRoomMobiles.length ? 446 : 464}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${prepInk}">직원 준비실 · 마취 스테이션</text>
    <text x="566" y="${prepRoomMobiles.length ? 462 : 481}" text-anchor="middle" font-size="9" fill="${textSub}">약물 · 기구 세팅 · 이동식 거치</text>
    ${
      !muted && prepRoomMobiles.length > 0
        ? `<foreignObject x="454" y="472" width="224" height="42">
             <div xmlns="http://www.w3.org/1999/xhtml" style="display:flex;flex-wrap:wrap;justify-content:center;gap:4px;font-family:'Pretendard',sans-serif;">
               ${prepRoomMobiles.map((m) => `<span class="tv-svg-mob-pin">🔄 ${esc(m.shortName || m.name.split(' ')[0])} (거치)</span>`).join('')}
             </div>
           </foreignObject>`
        : ''
    }

    <!-- 우측 관리실 #1/#2 외곽 + 내부 복도 라벨 -->
    <rect x="714" y="16" width="390" height="228" rx="6" fill="${muted ? '#F8FAFC' : '#F0FDFA'}" stroke="${muted ? '#CBD5E1' : '#5EEAD4'}" stroke-width="1.6" />
    <rect x="716" y="114" width="386" height="32" fill="#E2E8F0" opacity="0.7" />
    <text x="909" y="134" text-anchor="middle" font-size="10" font-weight="800" fill="${muted ? '#94A3B8' : '#0F766E'}">피부 관리실 #1 (6베드)${!muted && zsM ? ` · 관리 전체 ${zsM.A}/${zsM.totalRooms} (${zsM.curPct}%)` : ''}</text>

    <rect x="714" y="256" width="390" height="216" rx="6" fill="${muted ? '#F8FAFC' : '#F0FDFA'}" stroke="${muted ? '#CBD5E1' : '#5EEAD4'}" stroke-width="1.6" />
    <rect x="716" y="350" width="386" height="28" fill="#E2E8F0" opacity="0.7" />
    <text x="909" y="368" text-anchor="middle" font-size="10" font-weight="800" fill="${muted ? '#94A3B8' : '#0F766E'}">피부 관리실 #2 (6베드)</text>

    <!-- 중앙 시술실 존 프레임 (시1~시3 구역 경계 명확화) -->
    <rect x="382" y="148" width="136" height="258" rx="6" fill="${muted ? '#F8FAFC' : '#EEF2FF'}" stroke="${muted ? '#CBD5E1' : '#818CF8'}" stroke-width="1.6" />
    <text x="389" y="162" font-size="10" font-weight="800" fill="${muted ? '#94A3B8' : '#4338CA'}">시술실 존</text>
    ${!muted && zsP ? `<text x="511" y="162" text-anchor="end" font-size="9.5" font-weight="800" fill="#4338CA">${zsP.A}/${zsP.totalRooms} (${zsP.curPct}%)</text>` : ''}

    <!-- 중앙·상단 레이저실 존 프레임 (레1~레2 + 복도 위 레3 동일 파란 톤 구역 통일) -->
    <rect x="556" y="148" width="132" height="258" rx="6" fill="${muted ? '#F8FAFC' : '#EFF6FF'}" stroke="${muted ? '#CBD5E1' : '#60A5FA'}" stroke-width="1.6" />
    <text x="563" y="162" font-size="10" font-weight="800" fill="${muted ? '#94A3B8' : '#1D4ED8'}">레이저실 존</text>
    ${!muted && zsL ? `<text x="681" y="162" text-anchor="end" font-size="9.5" font-weight="800" fill="#1D4ED8">${zsL.A}/${zsL.totalRooms} (${zsL.curPct}%)</text>` : ''}

    <rect x="562" y="14" width="126" height="96" rx="6" fill="${muted ? '#F8FAFC' : '#EFF6FF'}" stroke="${muted ? '#CBD5E1' : '#60A5FA'}" stroke-width="1.6" />

    <!-- 우측 하단 린넨·보관 + 직원 탈의실 -->
    <rect x="714" y="478" width="248" height="42" rx="4" fill="${roomFill}" stroke="${roomStroke}" stroke-width="1.1" />
    <text x="838" y="503" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textSub}">린넨 · 소독 · 기구 보관</text>

    <rect x="966" y="478" width="138" height="42" rx="4" fill="${roomFill}" stroke="${roomStroke}" stroke-width="1.1" />
    <text x="1035" y="503" text-anchor="middle" font-size="9.5" font-weight="700" fill="${textMain}">직원 탈의실</text>
  `;
}

// 전 구역 점유율 · 로비 대기 상단 1줄 요약 바 (로비대기 · 상담실 · 레이저실 · 시술실 · 관리실 5구역 통합)
function renderZoneOccupancyBar(zoneStats, frontStatus) {
  const specs = [
    { key: '레이저실', unit: '실', cls: 'zo-laser' },
    { key: '시술실', unit: '실', cls: 'zo-proc' },
    { key: '관리실', unit: '베드', cls: 'zo-care' },
  ];
  const fs = frontStatus || { totalInClinic: 0, lobbyTotalCount: 0, lobbyConsultWait: [], lobbyPrepWait: [], consultOccupied: 0, consultTotal: 5, consultPct: 0 };
  return `
    <div class="zone-occ-bar is-5col" aria-label="원내 전 구역 실시간 점유 및 대기 현황">
      <div class="zone-occ-item zo-lobby">
        <span class="zone-occ-dot"></span>
        <strong class="zone-occ-name">로비 대기</strong>
        <span class="zone-occ-ratio num"><strong>${fs.lobbyTotalCount}</strong>명</span>
        <span class="zone-occ-empty" style="margin-left:auto;">상담${fs.lobbyConsultWait.length} · 준비${fs.lobbyPrepWait.length}</span>
      </div>
      <div class="zone-occ-item zo-consult">
        <span class="zone-occ-dot"></span>
        <strong class="zone-occ-name">상담실</strong>
        <span class="zone-occ-ratio num"><strong>${fs.consultOccupied}</strong>/${fs.consultTotal}실</span>
        <div class="zone-occ-track"><div class="zone-occ-fill" style="width:${Math.min(100, fs.consultPct)}%"></div></div>
        <span class="zone-occ-pct num">${fs.consultPct}%</span>
      </div>
      ${specs
        .map((sp) => {
          const st = zoneStats[sp.key] || { A: 0, totalRooms: 0, curPct: 0 };
          return `
            <div class="zone-occ-item ${sp.cls}">
              <span class="zone-occ-dot"></span>
              <strong class="zone-occ-name">${sp.key}</strong>
              <span class="zone-occ-ratio num"><strong>${st.A}</strong>/${st.totalRooms}${sp.unit}</span>
              <div class="zone-occ-track"><div class="zone-occ-fill" style="width:${Math.min(100, st.curPct)}%"></div></div>
              <span class="zone-occ-pct num">${st.curPct}%</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

// 그림형 1:1 건축 평면도 SVG: mode='briefing' | 'tv' | 'full' 모두 동일 1120×536 실측 좌표 공유
export function renderArchitecturalSvg(state, { highlightRoomId = null, highlightRoomIds = [], highlightLabel = '', manualFocus = false, mode = 'full' } = {}) {
  const s = state.settings;
  const activeCards = state.cards.filter((c) => c.stage === 'active' || c.stage === 'aftercare');
  const hlSet = new Set([...(highlightRoomIds || []), ...(highlightRoomId ? [highlightRoomId] : [])].filter(Boolean));
  const { zoneStats, pairMap, cardNextZone } = getZoneFlowAndLoad(state);
  const frontStatus = getFrontAreaStatus(state);

  // 이동식 기기 현재 방 자동 추론 맵핑 (liveRoom 기준 · 직원 준비실 거치도 별도 수집)
  const mobileByRoom = new Map();
  const prepRoomMobiles = [];
  for (const st of getDeviceQueueStats(state)) {
    const dev = st.device;
    if (dev.mobility === 'mobile' && st.liveRoom) {
      if (st.liveRoom.includes('준비실')) {
        prepRoomMobiles.push(dev);
      } else {
        if (!mobileByRoom.has(st.liveRoom)) mobileByRoom.set(st.liveRoom, []);
        mobileByRoom.get(st.liveRoom).push(dev);
      }
    }
  }

  // 1) 원장 집중 브리핑 전용 — 동일 1:1 건축 도면 위에서 비임상 공간은 연하게, 목표 방만 선명하게 강조!
  if (mode === 'briefing') {
    const briefTiles = state.rooms
      .map((r) => {
        const box = r.svg || { x: 560, y: 152, w: 124, h: 120 };
        const occupant = activeCards.find((c) => getCardLocation(c) === r.id);
        const isTarget = highlightRoomId === r.id;
        const fill = isTarget ? '#DC2626' : occupant ? '#E2E8F0' : '#FFFFFF';
        const stroke = isTarget ? '#991B1B' : occupant ? '#94A3B8' : '#CBD5E1';
        const sw = isTarget ? 3.5 : 1.3;
        const titleFill = isTarget ? '#FFFFFF' : occupant ? '#334155' : '#94A3B8';
        const subFill = isTarget ? '#FEE2E2' : occupant ? '#475569' : '#CBD5E1';

        return `
          <g>
            <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
            <text x="${box.x + box.w / 2}" y="${box.y + box.h / 2 - 4}" text-anchor="middle" font-size="${isTarget ? 18 : 13}" font-weight="900" fill="${titleFill}">${esc(r.id)}</text>
            <text x="${box.x + box.w / 2}" y="${box.y + box.h / 2 + 15}" text-anchor="middle" font-size="${isTarget ? 11.5 : 9.5}" font-weight="700" fill="${subFill}">
              ${isTarget ? '★ 여기로 입실' : occupant ? '재실' : '빈 방'}
            </text>
          </g>
        `;
      })
      .join('');

    return `
      <div class="svg-floorplan-wrap" style="padding:6px;">
        <svg viewBox="0 0 1120 536" class="clinic-svg tv-clinic-svg" role="img" aria-label="원장 입실 위치 건축 평면도">
          ${renderArchitecturalShell(zoneStats, { muted: true })}
          ${briefTiles}
        </svg>
      </div>
    `;
  }

  const zStroke = { 레이저실: '#60A5FA', 시술실: '#818CF8', 관리실: '#2DD4BF' };

  // 2) 실시간 TV 현황판 모드 (read-only, foreignObject 클리핑 + 이동식 기기 핀)
  if (mode === 'tv') {
    const tvRoomTiles = state.rooms
      .map((r) => {
        const box = r.svg || { x: 560, y: 152, w: 124, h: 120 };
        const occupant = activeCards.find((c) => getCardLocation(c) === r.id);
        const procs = occupant ? activeProcs(occupant) : [];
        const inProg = procs.find((p) => p.status === 'in_progress');
        const waiting = procs.find((p) => p.status === 'waiting');
        const nextProc = inProg || waiting || procs.find((p) => p.status !== 'completed');
        const mobList = mobileByRoom.get(r.id) || [];
        const devText = (r.devices || []).join('·');

        let fill = '#FFFFFF';
        let stroke = zStroke[r.zone] || '#CBD5E1';
        let sw = 1.6;
        let badgeText = '빈 방';
        let badgeCls = 'tv-b-empty';
        let docName = '';
        let subLine = '';

        if (occupant) {
          if (inProg) {
            const est = Number(inProg.expectedMin) || 15;
            const elapsed = inProg.startMin != null ? Math.max(0, state.simMinutes - inProg.startMin) : 0;
            const rem = est - elapsed;
            docName = getDoctorById(state.doctors, inProg.doctorId)?.name || '';
            if (rem < 0) {
              fill = '#FFFBEB'; stroke = '#F59E0B'; sw = 2.4;
              badgeText = `+${Math.abs(rem)}분`; badgeCls = 'tv-b-warn';
            } else {
              fill = '#ECFDF5'; stroke = '#0B8A80'; sw = 2.4;
              badgeText = `${rem}m`; badgeCls = 'tv-b-green';
            }
          } else if (waiting) {
            const cd = getCardCallDelayMin(occupant, state.simMinutes) ?? 0;
            docName = getDoctorById(state.doctors, waiting.doctorId || occupant.designatedDoctorId)?.name || '';
            fill = '#EFF6FF'; stroke = '#3B82F6'; sw = 2.4;
            badgeText = `콜 +${cd}분`; badgeCls = 'tv-b-blue';
          } else if (occupant.stage === 'aftercare') {
            fill = '#F0FDFA'; stroke = '#0D9488'; sw = 2.1;
            badgeText = '후관리'; badgeCls = 'tv-b-teal';
            subLine = occupant.prescriptionStatus === 'needed' ? '처방대기' : '';
          } else {
            const an = getAnesthesiaStatus(occupant, state.simMinutes);
            fill = an.state === 'expired' ? '#FFFBEB' : '#F8FAFC';
            stroke = an.state === 'expired' ? '#D97706' : '#94A3B8';
            sw = 1.9;
            badgeText = an.state === 'running' ? `마취 ${an.remainMin}m` : an.state === 'expired' ? '마취완료' : '준비중';
            badgeCls = an.state === 'expired' ? 'tv-b-warn' : 'tv-b-slate';
          }
        }

        const mobPinsHtml = mobList
          .map((m) => `<span class="tv-svg-mob-pin">🔄 ${esc(m.shortName || m.name.split(' ')[0])}</span>`)
          .join('');

        return `
          <g>
            <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
            <foreignObject x="${box.x + 2}" y="${box.y + 2}" width="${box.w - 4}" height="${box.h - 4}">
              <div xmlns="http://www.w3.org/1999/xhtml" class="tv-svg-tile ${box.h <= 86 ? 'is-compact' : ''}">
                <div class="tv-svg-top">
                  <span class="tv-svg-id">${esc(r.id)}</span>
                  <span class="tv-svg-badge ${badgeCls}">${esc(badgeText)}</span>
                </div>
                ${
                  occupant
                    ? `<div class="tv-svg-cust">${esc(occupant.name)}${docName ? ` · ${esc(docName)}` : ''}</div>
                       <div class="tv-svg-proc">${esc(nextProc?.name || '후관리')}${subLine ? ` · ${esc(subLine)}` : ''}</div>`
                    : `<div class="tv-svg-empty">배정 가능</div>`
                }
                ${
                  mobPinsHtml || devText
                    ? `<div class="tv-svg-foot">${mobPinsHtml}${devText ? `<span class="tv-svg-dev">⚙ ${esc(devText)}</span>` : ''}</div>`
                    : ''
                }
              </div>
            </foreignObject>
          </g>
        `;
      })
      .join('');

    return `
      <div class="svg-floorplan-wrap tv-svg-wrap">
        ${renderZoneOccupancyBar(zoneStats, frontStatus)}
        <svg viewBox="0 0 1120 536" class="clinic-svg tv-clinic-svg" role="img" aria-label="미용병원 1:1 건축 실시간 TV 평면도">
          ${renderArchitecturalShell(zoneStats, { muted: false, prepRoomMobiles, frontStatus, clickableConsult: false })}
          ${tvRoomTiles}
        </svg>
      </div>
    `;
  }

  // 3) 전체 관제 평면도 (도면 · 매뉴얼 & 업무화면 도면 뷰 — 클릭 모달 + foreignObject + 이동식 기기 핀)
  const showDevices = state.ui.showFloorDevices !== false;
  const showArrows = Boolean(state.ui.showFloorArrows);
  const fLR = pairMap['레이저실|시술실'] || { aToB: 0, bToA: 0 };
  const fRM = pairMap['시술실|관리실'] || { aToB: 0, bToA: 0 };
  const fLM = pairMap['레이저실|관리실'] || { aToB: 0, bToA: 0 };

  const roomSvg = state.rooms
    .map((r) => {
      const box = r.svg || { x: 560, y: 152, w: 124, h: 120 };
      const occupant = activeCards.find((c) => getCardLocation(c) === r.id);
      const isReassigned = r.defaultZone && r.zone !== r.defaultZone;
      const isHighlight = hlSet.has(r.id);
      const devList = Array.isArray(r.devices) ? r.devices : [];
      const devText = devList.join('·');
      const mobList = mobileByRoom.get(r.id) || [];

      let fill = '#FFFFFF';
      let stroke = zStroke[r.zone] || '#CBD5E1';
      let strokeW = 1.5;
      let badgeText = '빈 방';
      let badgeCls = 'tv-b-empty';

      if (occupant && !manualFocus) {
        const an = getAnesthesiaStatus(occupant, state.simMinutes);
        const cd = getCardCallDelayMin(occupant, state.simMinutes);
        const hasWaiting = activeProcs(occupant).some((p) => p.status === 'waiting');
        const caps = getRoleCaps(state);
        const isAlert =
          (an.state === 'expired' && caps.canSeeAnesthesiaSafetyAlert) ||
          (hasWaiting && cd !== null && cd >= s.slaCallToStartMin);

        if (isAlert) {
          fill = '#FFF1F2'; stroke = '#DC2626'; strokeW = 2.4; badgeText = an.state === 'expired' ? '마취제거' : `콜+${cd}m`; badgeCls = 'tv-b-warn';
        } else if (hasWaiting) {
          fill = '#EFF6FF'; stroke = '#2563EB'; strokeW = 2.2; badgeText = '콜 대기'; badgeCls = 'tv-b-blue';
        } else {
          fill = '#F0FDFA'; stroke = '#0B8A80'; strokeW = 2; badgeText = getCardStageBadge(occupant); badgeCls = 'tv-b-teal';
        }
      }

      if (manualFocus) {
        if (isHighlight) {
          fill = '#FEF08A'; stroke = '#D97706'; strokeW = 3.6; badgeText = '선택 기기'; badgeCls = 'tv-b-warn';
        } else {
          fill = '#F8FAFC'; stroke = '#E2E8F0'; strokeW = 1.1; badgeText = occupant ? '재실' : ''; badgeCls = 'tv-b-empty';
        }
      } else if (isHighlight) {
        fill = '#FEF3C7'; stroke = '#D97706'; strokeW = 3.2;
      }

      const nextZ = !manualFocus && showArrows && occupant ? cardNextZone[occupant.id] : null;
      const tileOpacity = manualFocus && !isHighlight ? '0.35' : '1';
      const mobPinsHtml = showDevices
        ? mobList.map((m) => `<span class="tv-svg-mob-pin">🔄 ${esc(m.shortName || m.name.split(' ')[0])}</span>`).join('')
        : '';

      return `
        <g class="svg-room-tile" data-action="open-floor-room-modal" data-room-id="${esc(r.id)}" style="cursor:pointer;" opacity="${tileOpacity}">
          <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />
          <foreignObject x="${box.x + 2}" y="${box.y + 2}" width="${box.w - 4}" height="${box.h - 4}">
            <div xmlns="http://www.w3.org/1999/xhtml" class="tv-svg-tile ${box.h <= 86 ? 'is-compact' : ''}">
              <div class="tv-svg-top">
                <span class="tv-svg-id">${esc(r.id)}${isReassigned ? '*' : ''}</span>
                ${badgeText ? `<span class="tv-svg-badge ${badgeCls}">${esc(badgeText)}</span>` : ''}
              </div>
              ${
                manualFocus && isHighlight
                  ? `<div class="tv-svg-focus-pill">${esc(highlightLabel || devText || r.id)}</div>`
                  : !manualFocus && occupant
                  ? `<div class="tv-svg-cust">#${esc(occupant.chartNo)} ${esc(occupant.name)}</div>
                     <div class="tv-svg-proc">${esc(activeProcs(occupant).find((p) => p.status !== 'completed')?.name || '후관리')}</div>`
                  : !manualFocus
                  ? `<div class="tv-svg-empty">${isReassigned ? `용도: ${esc(r.zone)}` : '배정 가능'}</div>`
                  : ''
              }
              ${
                nextZ
                  ? `<div class="tv-svg-next">→ ${esc(nextZ)}</div>`
                  : showDevices && (mobPinsHtml || devText)
                  ? `<div class="tv-svg-foot">${mobPinsHtml}${devText ? `<span class="tv-svg-dev">⚙ ${esc(devText)}</span>` : ''}</div>`
                  : ''
              }
            </div>
          </foreignObject>
        </g>
      `;
    })
    .join('');

  const arrowsSvg = showArrows
    ? `
      <g>
        <rect x="448" y="116" width="234" height="26" rx="13" fill="#FFFFFF" stroke="#6366F1" stroke-width="1.4" />
        <text x="565" y="133" text-anchor="middle" font-size="10" font-weight="800" fill="#4338CA">
          레→시 ${fLR.aToB} · 시→레 ${fLR.bToA} | 시→관 ${fRM.aToB} | 레→관 ${fLM.aToB}
        </text>
      </g>
    `
    : '';

  return `
    <div class="svg-floorplan-wrap">
      ${renderZoneOccupancyBar(zoneStats, frontStatus)}
      <svg viewBox="0 0 1120 536" class="clinic-svg tv-clinic-svg" role="img" aria-label="미용병원 1:1 건축 평면도 및 기기 배치">
        ${renderArchitecturalShell(zoneStats, { muted: false, prepRoomMobiles, frontStatus, clickableConsult: true })}
        ${roomSvg}
        ${arrowsSvg}
      </svg>
    </div>
  `;
}

// 간호·관리팀 전용 업무 화면 상단 1줄 기기 현황 바 (탭 이동 없이 가능/사용중/투입예정 확인 + 1탭 반납·투입)
export function renderNurseDeviceBar(state, caps) {
  if (!caps?.canOperatePrep) return '';
  const stats = getDeviceQueueStats(state);
  const availCnt = stats.filter((d) => !d.inUse).length;
  const busyCnt = stats.filter((d) => Boolean(d.inUse)).length;
  const stagedCnt = stats.filter((d) => !d.inUse && Boolean(d.staged)).length;
  const collapsed = Boolean(state.ui.nurseDeviceBarCollapsed);
  const offline = isOfflineLocked(state);

  return `
    <div class="nurse-dev-bar">
      <div class="nurse-dev-bar-head">
        <button class="nurse-dev-toggle" data-action="toggle-nurse-dev-bar">
          <span>${collapsed ? '▸' : '▾'} ⚙ 실물 기기 실시간 현황</span>
          <span class="badge badge-green num">가능 ${availCnt}/${stats.length}</span>
          ${busyCnt > 0 ? `<span class="badge badge-amber num">사용중 ${busyCnt}</span>` : ''}
          ${stagedCnt > 0 ? `<span class="badge badge-combo num">투입예정 ${stagedCnt}</span>` : ''}
        </button>
        <span style="font-size:11px;color:var(--ink-muted);">묶음 시술 A 종료 시 <strong>[반납]</strong> 1탭 → A 즉시 가능 · 다음 기기 자동 투입</span>
      </div>
      ${
        collapsed
          ? ''
          : `<div class="nurse-dev-chip-wrap">
               ${stats
                 .map((st) => {
                   const dev = st.device;
                   const isMob = dev.mobility === 'mobile';
                   const busy = Boolean(st.inUse);
                   const staged = !busy && Boolean(st.staged);
                   const loc = st.liveRoom || '-';
                   const cls = st.hasConflict ? 'is-conflict' : busy ? 'is-busy' : staged ? 'is-staged' : 'is-free';
                   const stTxt = st.hasConflict
                     ? `충돌(${st.inUseCount})`
                     : busy
                     ? `중 ${st.inUse.overtimeMin > 0 ? `+${st.inUse.overtimeMin}m` : `${st.inUse.remainMin}m`}`
                     : staged
                     ? `예정(${st.staged.room})`
                     : '가능';
                   return `
                     <div class="nurse-dev-chip ${cls}" title="${esc(dev.name)} · 기본거치 ${esc(st.homeLocation || '-')} · 대기 ${st.totalWaitingPatients}명(${st.totalWorkloadMin}분)">
                       <span class="dev-mini-dot"></span>
                       <strong>${esc(dev.shortName || dev.name)}</strong>
                       <span class="tv-dev-loc ${isMob ? 'is-mob' : ''}">${isMob ? '🔄' : ''}${esc(loc)}</span>
                       <span class="tv-dev-st">${esc(stTxt)}</span>
                       <span class="tv-dev-q num">${st.totalWaitingPatients}명·${st.totalWorkloadMin}m</span>
                       ${
                         busy
                           ? `<button class="btn-dev-act is-release" data-action="release-device-proc" data-card-id="${esc(st.inUse.cardId)}" data-uid="${esc(st.inUse.uid)}" data-device-id="${esc(dev.id)}" ${offline ? 'disabled' : ''} title="이 기기 사용 완료 → 즉시 반납(가능) 및 묶음 다음 기기 자동 투입">반납</button>`
                           : staged
                           ? `<button class="btn-dev-act is-stage" data-action="activate-device-proc" data-card-id="${esc(st.staged.cardId)}" data-uid="${esc(st.staged.uid)}" data-device-id="${esc(dev.id)}" ${offline ? 'disabled' : ''} title="이 기기를 해당 방으로 즉시 투입(사용 중 전환)">투입</button>`
                           : ''
                       }
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;
}

// 실물 기기 실시간 현황 초압축 타일 그리드 (20대 이상 확장 대응 · 단일 자동 + 묶음 1탭 반납/투입)
function renderDeviceQueuePanel(state) {
  const caps = getRoleCaps(state);
  const stats = getDeviceQueueStats(state);
  const availCnt = stats.filter((d) => !d.inUse).length;
  const offline = isOfflineLocked(state);
  return `
    <section class="panel" style="padding:11px 13px;margin-top:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:13.5px;">⚙ 실물 기기 현황</strong>
          <span class="badge badge-green num">가능 ${availCnt}/${stats.length}</span>
          <span style="font-size:11px;color:var(--ink-muted);">
            단일 시술 자동 추적 · 묶음 시술은 1순위만 사용중(후속은 투입예정)${caps.canOperatePrep ? ' · 간호/관리 1탭 반납·투입 가능' : ''}
          </span>
        </div>
        ${caps.canSeeAdminMaster ? `<span style="font-size:11px;color:var(--ink-muted);">기본 거치 위치·반납 정책은 [설정·관리 → 관리자 마스터]에서 변경</span>` : ''}
      </div>
      <div class="dev-mini-grid">
        ${stats
          .map((st) => {
            const dev = st.device;
            const isMobile = dev.mobility === 'mobile';
            const busy = Boolean(st.inUse);
            const staged = !busy && Boolean(st.staged);
            const locText = st.liveRoom || '-';
            const stateText = st.hasConflict
              ? `충돌(${st.inUseCount})`
              : busy
              ? st.inUse.overtimeMin > 0
                ? `시술중 +${st.inUse.overtimeMin}m`
                : `시술중 ${st.inUse.remainMin}m`
              : staged
              ? `투입예정 ${st.staged.room}`
              : '가능';
            const waitText =
              st.totalWaitingPatients > 0
                ? `대기 ${st.totalWaitingPatients}명${st.stagedList.length > 0 ? ` (예정${st.stagedList.length})` : st.readyPatientCount > 0 ? ` (즉시${st.readyPatientCount})` : ''}`
                : '대기 0명';
            const polText = isMobile
              ? st.returnPolicy === 'stay_last'
                ? '반납 시 마지막 방 유지'
                : `반납 시 ${st.homeLocation || '기본 위치'} 복귀`
              : `고정 ${st.homeLocation || '-'}`;
            const tipParts = [
              `${dev.name} (${polText})`,
              busy ? `사용중: ${st.inUseList.map((u) => `${u.room} ${u.name}(${u.doctorName})`).join(', ')}` : staged ? `투입예정: ${st.staged.room} ${st.staged.name}` : '현재 사용 가능',
              `즉시 대기 ${st.readyPatientCount}명(${st.readyMin}분) · 준비중 ${st.prepPatientCount}명(${st.prepMin}분)`,
            ];
            return `
              <div class="dev-mini-card ${st.hasConflict ? 'is-conflict' : busy ? 'is-busy' : staged ? 'is-staged' : 'is-free'}" title="${esc(tipParts.join(' / '))}">
                <div class="dev-mini-top">
                  <span class="dev-mini-dot"></span>
                  <strong class="dev-mini-name">${esc(dev.shortName || dev.name)}</strong>
                  <span class="dev-mini-loc ${isMobile ? 'is-mobile' : ''}">${isMobile ? '🔄' : ''}${esc(locText)}</span>
                  <span class="dev-mini-st">${esc(stateText)}</span>
                </div>
                <div class="dev-mini-sub">
                  <span>${esc(waitText)}</span>
                  <div style="display:flex;align-items:center;gap:5px;">
                    <strong class="num ${st.totalWorkloadMin >= 40 ? 'is-heavy' : st.totalWorkloadMin >= 20 ? 'is-mid' : ''}">
                      ${st.totalWorkloadMin > 0 ? `예상 ${st.totalWorkloadMin}분` : '0분'}
                    </strong>
                    ${
                      caps.canOperatePrep && busy
                        ? `<button class="btn-dev-act is-release" data-action="release-device-proc" data-card-id="${esc(st.inUse.cardId)}" data-uid="${esc(st.inUse.uid)}" data-device-id="${esc(dev.id)}" ${offline ? 'disabled' : ''}>반납</button>`
                        : caps.canOperatePrep && staged
                        ? `<button class="btn-dev-act is-stage" data-action="activate-device-proc" data-card-id="${esc(st.staged.cardId)}" data-uid="${esc(st.staged.uid)}" data-device-id="${esc(dev.id)}" ${offline ? 'disabled' : ''}>투입</button>`
                        : ''
                    }
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

// 독립 읽기 전용 실시간 TV 현황판 뷰 (?tv=1) — 상단 전체폭 1:1 건축 평면도 + 하단 초압축 2단 스트립
export function renderTvBoardView(state) {
  const s = state.settings;
  const offline = isOfflineLocked(state);
  const validCards = state.cards.filter((c) => c.stage !== 'cancelled' && c.stage !== 'completed');
  const primaryStage = (c) => {
    if (c.stage === 'aftercare') return 'aftercare';
    if (c.stage !== 'active') return c.stage;
    const procs = activeProcs(c);
    if (procs.some((p) => p.status === 'in_progress')) return 'in_progress';
    if (procs.some((p) => p.status === 'waiting')) return 'waiting';
    return 'prep';
  };
  const inProgCards = validCards.filter((c) => primaryStage(c) === 'in_progress');
  const waitingCards = validCards.filter((c) => primaryStage(c) === 'waiting');
  const prepCards = validCards.filter((c) => primaryStage(c) === 'prep');
  const aftercareCards = validCards.filter((c) => primaryStage(c) === 'aftercare');

  const frontStatus = getFrontAreaStatus(state);
  const alerts = [];
  for (const [roomId, info] of frontStatus.consultByRoom.entries()) {
    if (info.isOverTarget) {
      alerts.push({ level: 'warn', text: `상담 ${info.elapsedMin}m · ${roomId} ${info.card.name}` });
    }
  }
  for (const w of frontStatus.lobbyConsultWait) {
    if (w.waitMin >= 10) alerts.push({ level: 'warn', text: `로비대기 ${w.waitMin}m · ${w.card.name}` });
  }
  for (const c of validCards) {
    const loc = getCardLocation(c) || '미정';
    const procs = activeProcs(c);
    for (const p of procs) {
      if (p.status === 'in_progress' && p.startMin != null) {
        const est = Number(p.expectedMin) || 15;
        const over = state.simMinutes - (p.startMin + est);
        if (over > 0) alerts.push({ level: 'warn', text: `초과 +${over}분 · ${loc} ${c.name}` });
      }
      if (p.status !== 'completed' && p.holdUrgent) {
        alerts.push({ level: 'danger', text: `보류 · ${loc} ${c.name}` });
      }
    }
    const outRisk = getOuttimeRisk(c, state.simMinutes, s);
    if (outRisk.level === 'danger') {
      alerts.push({ level: 'danger', text: `아웃타임 ${outRisk.label} · ${loc} ${c.name}` });
    }
  }

  const { cardNextZone } = getZoneFlowAndLoad(state);
  const movingQueue = validCards
    .filter((c) => (c.stage === 'active' || c.stage === 'aftercare') && cardNextZone[c.id])
    .slice(0, 6);

  const allDevStats = getDeviceQueueStats(state);
  const mobileDevs = allDevStats.filter((d) => d.device.mobility === 'mobile');
  const fixedDevs = allDevStats.filter((d) => d.device.mobility !== 'mobile');
  const availDevCount = allDevStats.filter((d) => !d.inUse).length;

  const tvMask = state.settings?.maskTvPatientNames !== false;
  const tvName = (n) => maskPatientName(n, tvMask);

  return `
    <div class="tv-shell">
      <header class="tv-header">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <strong style="font-size:16.5px;letter-spacing:-0.02em;">📺 클리닉 플로우 실시간 현황판</strong>
          <span class="badge badge-slate">원내 직원 · 원장실 전용</span>
          ${tvMask ? '<span class="badge badge-esthetic">고객명 마스킹 ON</span>' : ''}
          <span class="badge badge-slate num">${APP_VERSION}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="badge badge-slate num" style="font-size:12px;padding:3px 8px;font-weight:900;">원내 ${frontStatus.totalInClinic}명</span>
          <span class="badge badge-amber num" style="font-size:12px;padding:3px 8px;">로비대기 ${frontStatus.lobbyTotalCount}</span>
          <span class="badge badge-combo num" style="font-size:12px;padding:3px 8px;">상담중 ${frontStatus.consultOccupied}/${frontStatus.consultTotal}</span>
          <span class="badge badge-green num" style="font-size:12px;padding:3px 8px;">시술중 ${inProgCards.length}</span>
          <span class="badge badge-nurse num" style="font-size:12px;padding:3px 8px;">시술대기 ${waitingCards.length}</span>
          <span class="badge badge-amber num" style="font-size:12px;padding:3px 8px;">준비중 ${prepCards.length}</span>
          <span class="badge badge-esthetic num" style="font-size:12px;padding:3px 8px;">후관리 ${aftercareCards.length}</span>
          <span class="num" style="font-size:18px;font-weight:900;color:var(--accent-teal-dark);padding:0 4px;">${fmtMin(state.simMinutes)}</span>
          <span class="num" style="font-size:11px;color:var(--ink-muted);">갱신 ${fmtMin(state.lastSyncMin)}</span>
          <a href="./" class="btn btn-xs">일반 화면으로</a>
        </div>
      </header>

      ${
        offline
          ? `<div class="sla-banner danger" style="margin-bottom:4px;">
               연결 끊김 — 마지막 갱신 ${fmtMin(state.lastSyncMin)} (실시간 동기화 중단 상태)
             </div>`
          : ''
      }

      <!-- 상단 100% 전체 폭 1:1 건축 평면도 -->
      <div class="tv-floor-main">
        ${renderArchitecturalSvg(state, { mode: 'tv' })}
      </div>

      <!-- 하단 초압축 2단 스트립 (20대 확장 대응 5요소 기기 칩 + 시술대기·이동예정·우선확인) -->
      <div class="tv-bottom-strip">
        <section class="panel tv-strip-card">
          <div class="tv-strip-head">
            <strong>⚙ 기기 현황 (이름 · 위치 · 상태 · 대기 · 총시간)</strong>
            <span class="badge badge-green num">가능 ${availDevCount}/${allDevStats.length}</span>
          </div>
          <div class="tv-dev-chip-grid">
            ${[...mobileDevs, ...fixedDevs]
              .map((d) => {
                const dev = d.device;
                const isMob = dev.mobility === 'mobile';
                const busy = Boolean(d.inUse);
                const staged = !busy && Boolean(d.staged);
                const loc = d.liveRoom || '-';
                const stTxt = d.hasConflict
                  ? '충돌'
                  : busy
                  ? `중 ${d.inUse.overtimeMin > 0 ? `+${d.inUse.overtimeMin}m` : `${d.inUse.remainMin}m`}`
                  : staged
                  ? `예정(${d.staged.room})`
                  : '가능';
                return `<span class="tv-dev-mini ${d.hasConflict ? 'is-conflict' : busy ? 'is-busy' : staged ? 'is-staged' : 'is-free'} ${isMob ? 'is-mob' : ''}">
                  <span class="dev-mini-dot"></span>
                  <strong>${esc(dev.shortName || dev.name)}</strong>
                  <span class="tv-dev-loc">${isMob ? '🔄' : ''}${esc(loc)}</span>
                  <span class="tv-dev-st">${esc(stTxt)}</span>
                  <span class="tv-dev-q num">${d.totalWaitingPatients}명·${d.totalWorkloadMin}m</span>
                </span>`;
              })
              .join('')}
          </div>
        </section>

        <section class="panel tv-strip-card">
          <div class="tv-strip-head">
            <strong>시술대기 · 이동 예정 · 우선 확인</strong>
            <div style="display:flex;gap:4px;">
              <span class="badge badge-nurse num">대기 ${waitingCards.length}</span>
              ${alerts.length > 0 ? `<span class="badge badge-rose num">확인 ${alerts.length}</span>` : ''}
            </div>
          </div>
          <div class="tv-chip-row">
            ${
              waitingCards.length === 0 && movingQueue.length === 0 && alerts.length === 0
                ? `<span style="font-size:11.5px;color:var(--ink-muted);">현재 대기·이동 예정 및 우선 확인 항목이 없습니다.</span>`
                : `${waitingCards
                    .slice(0, 6)
                    .map((c) => {
                      const cd = getCardCallDelayMin(c, state.simMinutes) ?? 0;
                      const doc = getDoctorById(state.doctors, c.designatedDoctorId)?.name || '공용';
                      return `<span class="tv-wait-chip"><strong>${esc(getCardLocation(c) || '-')}</strong> ${esc(tvName(c.name))}(${esc(doc)}) <span class="num">+${cd}분</span></span>`;
                    })
                    .join('')}
                  ${movingQueue
                    .slice(0, 5)
                    .map((c) => `<span class="tv-move-chip">${esc(tvName(c.name))} ${esc(getCardLocation(c) || '-')}→<strong>${esc(cardNextZone[c.id])}</strong></span>`)
                    .join('')}
                  ${alerts
                    .slice(0, 4)
                    .map((a) => `<span class="tv-alert-chip ${a.level === 'danger' ? 'is-danger' : 'is-warn'}">${esc(a.text)}</span>`)
                    .join('')}`
            }
          </div>
        </section>
      </div>
    </div>
  `;
}

// 도면 · 기기 · 직군별 시술 매뉴얼 뷰 (기본 평면도 전체폭 + 매뉴얼 접기/펼치기 + 실물 기기 2단 큐)
export function renderRoomsView(state, { embedded = false } = {}) {
  const caps = getRoleCaps(state);
  const s = state.settings;
  const activeRole = caps.isAdmin && state.ui.manualRoleTab ? state.ui.manualRoleTab : state.currentRole;
  const roleDoc = state.manualsByRole?.[activeRole] || { version: 1, items: [], history: [] };
  const selectedManual = roleDoc.items.find((x) => x.id === state.ui.selectedManualId) || roleDoc.items[0] || null;
  const manualOpen = !embedded && Boolean(state.ui.manualDrawerOpen);

  // 선택된 매뉴얼의 고정 방 또는 이동 구간 방(예: 레1 ↔ 레3) 강조는 매뉴얼이 열려 있을 때만
  const highlightRoomIds = [];
  if (manualOpen && selectedManual) {
    if (selectedManual.mobility === 'fixed' && selectedManual.roomId) {
      highlightRoomIds.push(selectedManual.roomId);
    } else if (selectedManual.moveRange) {
      const matches = selectedManual.moveRange.match(/(레|시|관)\d+/g) || [];
      matches.forEach((m) => { if (!highlightRoomIds.includes(m)) highlightRoomIds.push(m); });
    }
  }
  const manualFocus = manualOpen && Boolean(state.ui.manualFocusMode);

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          ${
            embedded
              ? `<div style="font-size:12px;color:var(--ink-muted);">방 클릭: 고객 상세 · 구역 변경${caps.canEditRoomDevices ? ' · <strong>기기 위치 수정</strong>' : ''}</div>`
              : `<h2 style="margin:0;font-size:17.5px;font-weight:800;">병원 평면도 · 기기 위치 · 시술 매뉴얼</h2>
                 <div style="font-size:12px;color:var(--ink-muted);">
                   ${
                     manualOpen
                       ? '오른쪽 매뉴얼 항목을 누르면 왼쪽 평면도에서 해당 기기 위치가 강조됩니다.'
                       : '방 클릭: 고객 상세 · 기기/구역 변경 (신규·확인용 매뉴얼은 우측 상단 매뉴얼 열기 버튼)'
                   }
                 </div>`
          }
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${
            !embedded
              ? `<button class="btn btn-xs btn-primary" data-action="open-tv-window" title="원내 직원실·원장실 모니터용 독립 실시간 현황판 창을 엽니다">📺 TV 현황판 새 창</button>
                 <button class="btn btn-xs ${manualOpen ? 'btn-primary' : ''}" data-action="toggle-manual-drawer" title="신규·확인용 직군별 시술·기기 매뉴얼 열기/접기">📖 매뉴얼 ${manualOpen ? '접기' : `열기 (${roleDoc.items.length})`}</button>
                 ${
                   manualOpen
                     ? `<label style="font-size:12px;font-weight:700;display:inline-flex;align-items:center;gap:4px;cursor:pointer;padding:3px 8px;border-radius:6px;background:${manualFocus ? 'var(--signal-amber-soft)' : 'var(--bg-subtle)'};border:1px solid ${manualFocus ? 'var(--signal-amber)' : 'var(--border-light)'};">
                          <input type="checkbox" data-action="toggle-manual-focus" ${manualFocus ? 'checked' : ''} /> 매뉴얼 집중 (환자 흐리게)
                        </label>`
                     : ''
                 }`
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
        embedded || !manualOpen
          ? `<div>
               ${renderArchitecturalSvg(state, { mode: 'full' })}
               ${renderDeviceQueuePanel(state)}
             </div>`
          : `<div class="rooms-manual-layout">
               <div>
                 ${renderArchitecturalSvg(state, { highlightRoomIds, highlightLabel: selectedManual?.name || '', manualFocus, mode: 'full' })}
                 ${renderDeviceQueuePanel(state)}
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
          <button class="btn btn-xs btn-ghost" data-action="toggle-manual-drawer" title="매뉴얼 접기">✕ 접기</button>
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
  const rFilter = state.ui.recordFilter || 'all';
  const expandedId = state.ui.expandedRecordId || '';
  const showAnestNeglect = caps.canSeeAnesthesiaNeglectStats;
  const valid = state.cards.filter((c) => c.stage !== 'cancelled');
  const wfColors = { care: '#0B8A80', wait: '#D97706', neglect: '#DC2626' };

  const visibleDoctors = caps.canSeeAllDoctorPoints
    ? state.doctors
    : caps.canSeeOwnDoctorPoints
    ? state.doctors.filter((d) => d.id === state.currentDoctorId)
    : [];

  const docSummary = visibleDoctors.map((d) => {
    const items = [];
    for (const c of valid) {
      for (const p of activeProcs(c)) {
        if (p.status === 'completed' && p.doctorId === d.id) items.push({ card: c, proc: p });
      }
    }
    const pts = Math.round(items.reduce((s, x) => s + (x.proc.needsCheck || x.proc.noPoints ? 0 : Number(x.proc.points) || 0), 0) * 100) / 100;
    const durList = items
      .filter((x) => x.proc.startMin != null && x.proc.endMin != null && x.proc.endMin > x.proc.startMin)
      .map((x) => x.proc.endMin - x.proc.startMin);
    const avgMin = durList.length > 0 ? Math.round(durList.reduce((a, b) => a + b, 0) / durList.length) : null;
    const byPart = {};
    for (const { proc } of items) {
      const k = proc.part || '기타';
      if (!byPart[k]) byPart[k] = { count: 0, pts: 0 };
      byPart[k].count += 1;
      byPart[k].pts = Math.round((byPart[k].pts + (proc.needsCheck || proc.noPoints ? 0 : Number(proc.points) || 0)) * 100) / 100;
    }
    return { doc: d, items, pts, avgMin, byPart };
  });

  const allFollowup = valid
    .filter((c) => c.stage === 'completed' || c.stage === 'aftercare')
    .map((c) => {
      const wf = getCardWaterfall(c, state.simMinutes, state.settings, state.doctors);
      const visibleSegs = showAnestNeglect ? wf.segs : wf.segs.filter((s) => s.label !== '마취 만료→콜 초과');
      const disps = getCardDispositions(c);
      const sales = (state.cosmeticSales || []).filter((s) => s.cardId === c.id && !s.cancelled);
      const pendingClose = c.prescriptionStatus === 'needed' || Boolean(c.postPayPending) || disps.some((d) => !d.deskSettled);
      const hasDelay = visibleSegs.some((s) => s.kind === 'neglect');
      return { card: c, wf, visibleSegs, disps, sales, pendingClose, hasDelay };
    });

  const avgTotalMin = allFollowup.length > 0 ? Math.round(allFollowup.reduce((s, x) => s + x.wf.totalMin, 0) / allFollowup.length) : 0;
  const avgCareMin = allFollowup.length > 0 ? Math.round(allFollowup.reduce((s, x) => s + x.wf.careMin, 0) / allFollowup.length) : 0;
  const pendingCloseCnt = allFollowup.filter((x) => x.pendingClose).length;
  const dispCnt = allFollowup.filter((x) => x.disps.length > 0).length;
  const delayCnt = allFollowup.filter((x) => x.hasDelay).length;
  const totalCosmeticAmt = allFollowup.reduce((s, x) => s + x.sales.reduce((a, b) => a + (Number(b.totalPrice) || 0), 0), 0);

  const followupRows = allFollowup
    .filter(({ card: c }) => !q || `${c.chartNo} ${c.name} ${c.procedures.map((p) => p.name + p.optionLabel).join(' ')}`.toLowerCase().includes(q))
    .filter((x) => {
      if (rFilter === 'pending_close') return x.pendingClose;
      if (rFilter === 'disposition') return x.disps.length > 0;
      if (rFilter === 'delayed') return x.hasDelay;
      return true;
    });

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
                  <strong>${esc(ds.doc.name)}</strong>&nbsp;${ds.pts}P <span style="color:var(--ink-muted);">(${ds.items.length}건${ds.avgMin != null ? ` · 평균 ${ds.avgMin}분/건` : ''})</span>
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
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
                <strong style="font-size:14.5px;">${esc(ds.doc.name)}</strong>
                <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                  ${ds.avgMin != null ? `<span class="badge badge-slate num">평균 ${ds.avgMin}분/건</span>` : ''}
                  <span class="badge badge-esthetic num" style="font-size:12.5px;">합계 ${ds.pts}P · ${ds.items.length}건</span>
                </div>
              </div>
              ${
                Object.keys(ds.byPart).length > 0
                  ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
                       ${Object.entries(ds.byPart)
                         .map(
                           ([part, info]) => `<span class="badge ${part === '관리' ? 'badge-esthetic' : part === '복합' ? 'badge-combo' : 'badge-nurse'} num">${esc(part)} ${info.count}건 · ${info.pts}P</span>`
                         )
                         .join('')}
                     </div>`
                  : ''
              }
              ${
                ds.items.length === 0
                  ? `<div style="font-size:12px;color:var(--ink-muted);padding:12px 0;">완료된 시술이 없습니다.</div>`
                  : `<table class="data-table">
                      <thead><tr><th>고객</th><th>시술</th><th>시술 시각</th><th>포인트</th></tr></thead>
                      <tbody>
                        ${ds.items
                          .map(({ card, proc }) => {
                            const dur = proc.startMin != null && proc.endMin != null && proc.endMin > proc.startMin ? ` (${proc.endMin - proc.startMin}분)` : '';
                            return `
                          <tr style="cursor:pointer;" data-action="open-waterfall-modal" data-card-id="${esc(card.id)}">
                            <td><strong>#${esc(card.chartNo)}</strong> ${esc(card.name)}</td>
                            <td>${esc(proc.name)} (${esc(proc.optionLabel)})</td>
                            <td class="num">${fmtMin(proc.startMin)}~${fmtMin(proc.endMin)}<span style="color:var(--ink-muted);font-size:11px;">${dur}</span></td>
                            <td class="num"><strong>${proc.points}P</strong></td>
                          </tr>
                        `;
                          })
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
        <section class="panel record-summary-strip">
          <div class="record-kpi-row">
            <span class="badge badge-slate num">완료·후관리 <strong>${allFollowup.length}명</strong></span>
            <span class="badge badge-esthetic num">평균 체류 <strong>${avgTotalMin}분</strong> (케어 ${avgCareMin}분)</span>
            ${pendingCloseCnt > 0 ? `<span class="badge badge-rose num">처방·정산 미완료 <strong>${pendingCloseCnt}건</strong></span>` : `<span class="badge badge-slate">처방·정산 모두 완료</span>`}
            ${dispCnt > 0 ? `<span class="badge badge-amber num">이월·부분취소 <strong>${dispCnt}건</strong></span>` : ''}
            ${totalCosmeticAmt > 0 ? `<span class="badge badge-combo num">홈케어 판매 <strong>${fmtPrice(totalCosmeticAmt)}</strong></span>` : ''}
          </div>
          <div class="record-filter-row">
            <button class="chip ${rFilter === 'all' ? 'active' : ''}" data-action="set-record-filter" data-filter="all">전체 (${allFollowup.length})</button>
            <button class="chip ${rFilter === 'pending_close' ? 'active' : ''}" data-action="set-record-filter" data-filter="pending_close">처방·정산 미완료 (${pendingCloseCnt})</button>
            <button class="chip ${rFilter === 'disposition' ? 'active' : ''}" data-action="set-record-filter" data-filter="disposition">이월·부분취소 (${dispCnt})</button>
            <button class="chip ${rFilter === 'delayed' ? 'active' : ''}" data-action="set-record-filter" data-filter="delayed">지연 발생 (${delayCnt})</button>
          </div>
        </section>

        <section class="panel" style="padding:14px 16px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>차트 / 고객</th>
                <th>상태</th>
                <th>진행 시술 목록</th>
                <th>여정 비율 (케어/대기)</th>
                <th>처방 · 수납</th>
                <th>내원 → 완료</th>
                <th>총 체류</th>
                <th>완료 메모</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${
                followupRows.length === 0
                  ? `<tr><td colspan="9" style="text-align:center;color:var(--ink-muted);padding:18px;">조건에 맞는 기록이 없습니다.</td></tr>`
                  : followupRows
                      .map(({ card: c, wf, visibleSegs, disps, sales }) => {
                        const isExpanded = expandedId === c.id;
                        const totalSeg = Math.max(1, visibleSegs.reduce((s, x) => s + x.min, 0));
                        const docs = [...new Set(activeProcs(c).map((p) => getDoctorById(state.doctors, p.doctorId)?.name).filter(Boolean))];
                        return `
                    <tr class="record-main-row ${isExpanded ? 'is-expanded' : ''}" data-action="toggle-record-expand" data-card-id="${esc(c.id)}" style="cursor:pointer;">
                      <td><strong>#${esc(c.chartNo)} ${esc(c.name)}</strong>${docs.length ? `<div style="font-size:10.5px;color:var(--ink-muted);">${esc(docs.join(', '))}</div>` : ''}</td>
                      <td><span class="badge badge-slate">${esc(getCardStageBadge(c))}</span></td>
                      <td>
                        ${esc(activeProcs(c).map((p) => `${p.name}(${p.optionLabel})`).join(' + ') || '-')}
                        ${disps.map((d) => `<span class="badge ${d.disposition === 'deferred' ? 'badge-amber' : 'badge-rose'}" style="margin-left:3px;">${d.disposition === 'deferred' ? '이월' : '부분취소'}: ${esc(d.name)}</span>`).join('')}
                        ${sales.length > 0 ? `<span class="badge badge-combo" style="margin-left:3px;">홈케어 ${sales.length}건</span>` : ''}
                      </td>
                      <td style="min-width:130px;">
                        <div class="wf-mini-bar" title="케어 ${wf.careMin}분 / 대기 ${wf.waitMin}분${showAnestNeglect && wf.neglectMin ? ` / 지연 ${wf.neglectMin}분` : ''}">
                          ${visibleSegs
                            .map((seg) => `<span class="wf-mini-seg" style="width:${Math.max(5, Math.round((seg.min / totalSeg) * 100))}%;background:${wfColors[seg.kind]};" title="${esc(seg.label)}: ${seg.min}분"></span>`)
                            .join('')}
                        </div>
                        <div style="font-size:10.5px;color:var(--ink-muted);margin-top:2px;" class="num">케어 ${wf.careMin}m · 대기 ${wf.waitMin}m${showAnestNeglect && wf.neglectMin ? ` · 지연 ${wf.neglectMin}m` : ''}</div>
                      </td>
                      <td>
                        <span class="badge ${c.prescriptionStatus === 'needed' ? 'badge-rose' : c.prescriptionStatus === 'entered' ? 'badge-amber' : 'badge-slate'}">${RX_STATUS_LABELS[c.prescriptionStatus]}</span>
                        ${c.postPayPending ? '<span class="badge badge-amber">후수납 추가</span>' : ''}
                      </td>
                      <td class="num">${fmtMin(c.timestamps?.arrivedMin ?? c.timestamps?.registeredMin)} → ${fmtMin(c.timestamps?.completedMin)}</td>
                      <td class="num"><strong>${wf.totalMin}분</strong></td>
                      <td style="font-size:12px;color:var(--ink-secondary);">${esc(c.completedMemo || c.chartMemo || '-')}</td>
                      <td style="white-space:nowrap;">
                        <button class="btn btn-xs" data-action="toggle-record-expand" data-card-id="${esc(c.id)}">${isExpanded ? '접기 ▴' : '상세 ▾'}</button>
                        <button class="btn btn-xs btn-ghost" data-action="open-waterfall-modal" data-card-id="${esc(c.id)}" title="큰 모달로 보기">⤢</button>
                      </td>
                    </tr>
                    ${
                      isExpanded
                        ? `<tr class="record-expand-row">
                             <td colspan="9">
                               <div class="record-expand-box">
                                 <div class="record-expand-col">
                                   <div class="record-expand-title">단계별 타임라인 (시술·관리 상세)</div>
                                   <div class="record-seg-list">
                                     ${visibleSegs
                                       .map(
                                         (seg) => `
                                       <div class="record-seg-item">
                                         <span class="record-seg-dot" style="background:${wfColors[seg.kind]};"></span>
                                         <span class="record-seg-label">${esc(seg.label)}</span>
                                         ${seg.timeRange ? `<span class="record-seg-time num">${esc(seg.timeRange)}</span>` : ''}
                                         <strong class="num">${seg.min}분</strong>
                                       </div>
                                     `
                                       )
                                       .join('')}
                                   </div>
                                 </div>
                                 <div class="record-expand-col">
                                   <div class="record-expand-title">진료 · 정산 · 메모 상세</div>
                                   <div class="record-detail-meta">
                                     <div><strong>최종 위치:</strong> ${esc(getCardLocation(c) || '미배정')}${c.outTime ? ` · <strong>아웃타임:</strong> <span class="num">${esc(c.outTime)}</span>` : ''}</div>
                                     ${c.chartMemo ? `<div><strong>원장 차팅:</strong> ${esc(c.chartMemo)}</div>` : ''}
                                     ${c.completedMemo ? `<div><strong>완료 메모:</strong> ${esc(c.completedMemo)}</div>` : ''}
                                     ${
                                       disps.length > 0
                                         ? `<div><strong>이월·부분취소:</strong> ${disps.map((d) => `${d.disposition === 'deferred' ? '이월' : '부분취소'} ${esc(d.name)}(${esc(d.dispositionReason || '사유 미기재')}${d.deskSettled ? ' · 정산완료' : ' · 정산미확인'})`).join(' / ')}</div>`
                                         : ''
                                     }
                                     ${
                                       sales.length > 0
                                         ? `<div><strong>홈케어 판매:</strong> ${sales.map((s) => `${esc(s.itemName)} ×${s.qty} (${fmtPrice(s.totalPrice)})`).join(', ')}</div>`
                                         : ''
                                     }
                                     ${
                                       (c.comments || []).length > 0
                                         ? `<div><strong>직원 코멘트:</strong> ${(c.comments || []).slice(-3).map((cm) => `[${esc(cm.author)}] ${esc(cm.text)}`).join(' · ')}</div>`
                                         : ''
                                     }
                                   </div>
                                 </div>
                               </div>
                             </td>
                           </tr>`
                        : ''
                    }
                  `;
                      })
                      .join('')
              }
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
export function renderLoginScreen(state) {
  const isLive = state.auth?.adapter === 'firebase_live';
  const accounts = (state.auth?.accounts || []).filter((a) => a.status === 'active');
  const reason = state.auth?.lastLogoutReason || '';
  return `
    <div class="auth-screen">
      <div class="panel auth-card">
        <div class="auth-brand">
          <div class="brand-mark" aria-hidden="true">CF</div>
          <div>
            <div style="font-size:18px;font-weight:900;color:var(--ink-primary);">케어플로우 <span class="version-pill">${esc(APP_VERSION)}</span></div>
            <div style="font-size:12px;color:var(--ink-muted);">미용병원 시술 운영 · 병목 관제 로그인</div>
          </div>
        </div>

        ${
          isLive
            ? `<div class="auth-demo-notice" style="background:var(--accent-soft);border-color:var(--accent);color:var(--ink-primary);">
                <strong>실운영 서버 연결됨 (서울 asia-northeast3)</strong> — 등록된 직원 아이디와 비밀번호로 로그인해 주세요.
              </div>`
            : `<div class="auth-demo-notice">
                <strong>체험판 로컬 데모 인증</strong> — 브라우저 로컬 저장소 기반 테스트용입니다. <strong>실제 비밀번호는 입력하지 마세요.</strong> (실운영: careflow-ops.web.app)
              </div>`
        }

        ${reason ? `<div class="auth-error-banner">${esc(reason)}</div>` : ''}
        <div id="auth-login-error" class="auth-error-banner hidden"></div>

        <div style="display:flex;flex-direction:column;gap:9px;margin-top:8px;">
          <div>
            <div class="field-label"><span>아이디</span></div>
            <input id="login-id" type="text" class="input" placeholder="예: admin, doc1, nurse1" autocomplete="username" />
          </div>
          <div>
            <div class="field-label"><span>비밀번호</span></div>
            <input id="login-pw" type="password" class="input" placeholder="${isLive ? '비밀번호 입력' : '비밀번호 입력 (데모 초기값: 123456)'}" autocomplete="current-password" />
          </div>
          <button type="button" class="btn btn-primary btn-block" data-action="auth-submit-login" style="margin-top:4px;padding:9px 12px;">로그인</button>
        </div>

        ${
          isLive
            ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-light);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <a class="btn btn-sm" href="./?mode=demo">🧪 체험판(견본) 둘러보기</a>
                <button type="button" class="btn btn-xs btn-ghost" data-action="open-bootstrap-modal">최초 대표원장 계정 설정 (1회)</button>
              </div>`
            : `<div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border-light);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
                  <div style="font-size:11.5px;font-weight:700;color:var(--ink-muted);">체험판 빠른 계정 채우기 (클릭 시 아이디·데모 비번 자동 입력)</div>
                  <a class="btn btn-xs btn-ghost" href="https://careflow-ops.web.app/">🔒 실운영 서버 로그인</a>
                </div>
                <div class="smart-time-chips">
                  ${accounts
                    .slice(0, 10)
                    .map((a) => {
                      const meta = getCategoryMeta(a.category);
                      return `<button type="button" class="smart-time-chip" data-action="auth-fill-demo" data-login-id="${esc(a.loginId)}">${esc(a.name)} <span style="opacity:0.7;">(${esc(meta.label)})</span></button>`;
                    })
                    .join('')}
                </div>
              </div>`
        }
      </div>
    </div>
  `;
}

export function renderForcePasswordChangeScreen(state, acc) {
  const meta = getCategoryMeta(acc.category);
  return `
    <div class="auth-screen">
      <div class="panel auth-card">
        <div class="auth-brand">
          <div class="brand-mark" aria-hidden="true">CF</div>
          <div>
            <div style="font-size:17px;font-weight:900;color:var(--ink-primary);">최초 비밀번호 변경 필요</div>
            <div style="font-size:12px;color:var(--ink-muted);">${esc(acc.name)} (${esc(acc.loginId)} · ${esc(meta.label)})</div>
          </div>
        </div>

        <div class="auth-demo-notice">
          관리자가 발급한 임시 비밀번호로 로그인했습니다. <strong>새 비밀번호(6자 이상)로 변경</strong>해야 업무 화면에 진입할 수 있습니다.
        </div>

        <div id="force-pw-error" class="auth-error-banner hidden"></div>

        <div style="display:flex;flex-direction:column;gap:9px;margin-top:8px;">
          <div>
            <div class="field-label"><span>현재 (임시) 비밀번호</span></div>
            <input id="force-pw-cur" type="password" class="input" placeholder="방금 로그인한 임시 비밀번호" autocomplete="current-password" />
          </div>
          <div>
            <div class="field-label"><span>새 비밀번호 (6자 이상)</span></div>
            <input id="force-pw-next" type="password" class="input" placeholder="새 비밀번호" autocomplete="new-password" />
          </div>
          <div>
            <div class="field-label"><span>새 비밀번호 확인</span></div>
            <input id="force-pw-confirm" type="password" class="input" placeholder="새 비밀번호 다시 입력" autocomplete="new-password" />
          </div>
          <div style="display:flex;gap:8px;margin-top:4px;">
            <button type="button" class="btn" data-action="auth-logout">로그아웃</button>
            <button type="button" class="btn btn-primary" style="flex:1;" data-action="auth-submit-force-pw">비밀번호 변경 후 시작</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderAccountFormModalHtml(state, editAcc = null, selectedCat = null) {
  const isEdit = Boolean(editAcc);
  const cat = selectedCat || editAcc?.category || 'coord';
  const defaults = getCategoryDefaultPerms(cat);
  const currentPerms =
    cat === 'tv_readonly' || cat === 'admin'
      ? defaults
      : { ...defaults, ...(isEdit && editAcc.category === cat ? editAcc.permOverrides || {} : {}) };
  const isFixedCat = cat === 'admin' || cat === 'tv_readonly';
  const opsPerms = PERMISSION_ITEMS.filter((p) => p.group === '현장 운영');
  const mgmtPerms = PERMISSION_ITEMS.filter((p) => p.group === '관리 · 열람');

  return `
    <div class="modal-head">
      <div class="modal-title">${isEdit ? `계정·권한 수정 — ${esc(editAcc.name)} (${esc(editAcc.loginId)})` : '새 직원 계정 만들기'}</div>
      <button class="btn btn-xs btn-ghost" data-action="close-modal">✕</button>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div>
        <div class="field-label"><span>아이디 <span class="req">*</span></span></div>
        <input id="acc-form-login-id" type="text" class="input" placeholder="영문소문자·숫자 (예: nurse2)" value="${esc(editAcc?.loginId || '')}" ${isEdit ? 'disabled' : ''} />
      </div>
      <div>
        <div class="field-label"><span>표시 이름 <span class="req">*</span></span></div>
        <input id="acc-form-name" type="text" class="input" placeholder="예: 간호 2 / 원장 C" value="${esc(editAcc?.name || '')}" />
      </div>
      <div>
        <div class="field-label"><span>계정 카테고리 (직군) <span class="req">*</span></span></div>
        <select id="acc-form-category" class="select" data-action="change-acc-form-category" data-edit-id="${esc(editAcc?.id || '')}">
          ${ACCOUNT_CATEGORIES.map((c) => `<option value="${esc(c.id)}" ${cat === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>
      </div>
      ${
        cat === 'admin' || cat === 'doctor'
          ? `<div>
               <div class="field-label"><span>연결 원장 (포인트·차팅 매핑)</span></div>
               <select id="acc-form-doctor" class="select">
                 ${state.doctors.map((d) => `<option value="${esc(d.id)}" ${(editAcc?.linkedDoctorId || 'doc-1') === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
               </select>
             </div>`
          : `<div>
               <div class="field-label"><span>카테고리 설명</span></div>
               <div style="font-size:11.5px;color:var(--ink-secondary);padding:6px 8px;background:var(--bg-subtle);border-radius:6px;">${esc(getCategoryMeta(cat).desc)}</div>
             </div>`
      }
    </div>

    ${
      !isEdit
        ? `<div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;margin-top:8px;">
             <div>
               <div class="field-label"><span>임시 비밀번호 (6자 이상) <span class="req">*</span></span></div>
               <input id="acc-form-temp-pw" type="text" class="input num" placeholder="예: clinic2026" value="123456" />
             </div>
             <button type="button" class="btn btn-sm" data-action="gen-acc-temp-pw">랜덤 생성</button>
           </div>
           <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-top:6px;cursor:pointer;">
             <input id="acc-form-must-change" type="checkbox" checked /> 최초 로그인 시 본인 비밀번호 변경 강제 (권장)
           </label>`
        : ''
    }

    <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-light);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <strong style="font-size:12.5px;">세부 권한 설정</strong>
        <span style="font-size:11px;color:var(--ink-muted);">
          ${
            cat === 'admin'
              ? '대표원장 카테고리는 전체 권한 및 계정 관리 권한이 고정됩니다.'
              : cat === 'tv_readonly'
              ? 'TV 현황판은 보안상 읽기 전용으로 고정되며 권한을 추가할 수 없습니다.'
              : '카테고리 기본값이 자동 선택됩니다. 팀장·부원장 등은 필요한 항목만 개별 ON/OFF 하세요.'
          }
        </span>
      </div>

      <div class="perm-group-title">현장 운영 권한</div>
      <div class="perm-check-grid">
        ${opsPerms
          .map(
            (p) => `
          <label class="perm-check-item ${isFixedCat ? 'is-locked' : ''}">
            <input type="checkbox" data-acc-perm="${esc(p.key)}" ${currentPerms[p.key] ? 'checked' : ''} ${isFixedCat ? 'disabled' : ''} />
            <span>${esc(p.label)}</span>
          </label>
        `
          )
          .join('')}
      </div>

      <div class="perm-group-title" style="margin-top:8px;">관리 · 열람 권한 (계정 관리·마취방치 통계·마스터는 대표원장 전용 고정)</div>
      <div class="perm-check-grid">
        ${mgmtPerms
          .map(
            (p) => `
          <label class="perm-check-item ${isFixedCat ? 'is-locked' : ''}">
            <input type="checkbox" data-acc-perm="${esc(p.key)}" ${currentPerms[p.key] ? 'checked' : ''} ${isFixedCat ? 'disabled' : ''} />
            <span>${esc(p.label)}</span>
          </label>
        `
          )
          .join('')}
      </div>
    </div>

    <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:14px;">
      <button type="button" class="btn" data-action="close-modal">취소</button>
      <button type="button" class="btn btn-primary" data-action="${isEdit ? 'submit-edit-account' : 'submit-create-account'}" data-edit-id="${esc(editAcc?.id || '')}">
        ${isEdit ? '권한·정보 저장' : '계정 생성'}
      </button>
    </div>
  `;
}

export function renderMyPageView(state) {
  const s = state.settings;
  const caps = getRoleCaps(state);
  const loggedAcc = getLoggedInAccount(state);
  const activeAdmins = countActiveAdmins(state.auth?.accounts || []);
  let tab = state.ui.settingsTab || 'policy';
  if (tab === 'master' && !caps.canSeeAdminMaster) tab = 'policy';
  if (tab === 'accounts' && !caps.canManageAccounts) tab = 'policy';

  return `
    <div style="max-width:980px;margin:0 auto;display:flex;flex-direction:column;gap:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <h2 style="margin:0;font-size:17.5px;font-weight:800;">${caps.canSeeAdminMaster ? '설정 · 계정 · 관리자 마스터' : '병원 기준 · 내 계정'}</h2>
          ${
            caps.canSeeAdminMaster || caps.canManageAccounts
              ? `<div class="sub-tabs">
                   <button class="sub-tab ${tab === 'policy' ? 'active' : ''}" data-action="switch-settings-tab" data-tab="policy">병원 기준 · 내 계정</button>
                   ${caps.canManageAccounts ? `<button class="sub-tab ${tab === 'accounts' ? 'active' : ''}" data-action="switch-settings-tab" data-tab="accounts">계정 · 권한 관리 (${(state.auth?.accounts || []).length})</button>` : ''}
                   ${caps.canSeeAdminMaster ? `<button class="sub-tab ${tab === 'master' ? 'active' : ''}" data-action="switch-settings-tab" data-tab="master">관리자 마스터 (원장·직원·시술·룸·기기)</button>` : ''}
                 </div>`
              : ''
          }
        </div>
        ${caps.canSeeAdminMaster ? `<span class="badge badge-combo">관리자 마스터 활성</span>` : ''}
      </div>

      ${
        tab === 'accounts' && caps.canManageAccounts
          ? `
        <section class="panel" style="padding:15px 17px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <h3 style="margin:0;font-size:15px;font-weight:800;">직원 계정 · 카테고리 · 세부 권한 관리</h3>
              <div style="font-size:12px;color:var(--ink-muted);">
                계정 생성 시 직군 카테고리(8종) 기본 권한이 자동 적용되며, 필요한 권한만 체크박스로 개별 추가/제한할 수 있습니다. 퇴사 처리 시 즉시 로그인이 차단됩니다.
              </div>
            </div>
            <button class="btn btn-sm btn-primary" data-action="open-create-account-modal">+ 새 계정 만들기</button>
          </div>

          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>아이디</th>
                  <th>이름</th>
                  <th>카테고리</th>
                  <th>권한 상태</th>
                  <th>계정 상태</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                ${(state.auth?.accounts || [])
                  .map((a) => {
                    const meta = getCategoryMeta(a.category);
                    const ovEntries = Object.entries(a.permOverrides || {});
                    const plusCnt = ovEntries.filter(([, v]) => v).length;
                    const minusCnt = ovEntries.filter(([, v]) => !v).length;
                    const isLastAdmin = a.category === 'admin' && a.status === 'active' && activeAdmins <= 1;
                    const isSelf = loggedAcc?.id === a.id;
                    return `
                  <tr style="${a.status === 'retired' ? 'opacity:0.58;' : ''}">
                    <td class="num"><strong>${esc(a.loginId)}</strong>${isSelf ? ' <span class="badge badge-esthetic">나</span>' : ''}</td>
                    <td><strong>${esc(a.name)}</strong>${a.linkedDoctorId ? ` <span style="font-size:11px;color:var(--ink-muted);">(${esc(getDoctorById(state.doctors, a.linkedDoctorId)?.name || a.linkedDoctorId)})</span>` : ''}</td>
                    <td><span class="badge ${a.category === 'admin' ? 'badge-combo' : a.category === 'tv_readonly' ? 'badge-amber' : 'badge-slate'}">${esc(meta.label)}</span></td>
                    <td style="font-size:11.5px;">
                      ${
                        a.category === 'admin'
                          ? '<span class="badge badge-combo">최고 권한 고정</span>'
                          : a.category === 'tv_readonly'
                          ? '<span class="badge badge-amber">읽기 전용 고정</span>'
                          : ovEntries.length === 0
                          ? '<span style="color:var(--ink-muted);">카테고리 기본</span>'
                          : `<span class="badge badge-nurse num">커스텀 ${plusCnt ? `+${plusCnt}` : ''}${minusCnt ? ` -${minusCnt}` : ''}</span>`
                      }
                      ${a.mustChangePassword ? ' <span class="badge badge-amber">최초 비번 변경 대기</span>' : ''}
                    </td>
                    <td>
                      <span class="badge ${a.status === 'active' ? 'badge-esthetic' : 'badge-rose'}">${a.status === 'active' ? '활성' : '퇴사 차단'}</span>
                    </td>
                    <td style="white-space:nowrap;">
                      <button class="btn btn-xs" data-action="open-edit-account-modal" data-acc-id="${esc(a.id)}">권한·수정</button>
                      <button class="btn btn-xs" data-action="open-reset-pw-modal" data-acc-id="${esc(a.id)}">비번 초기화</button>
                      ${
                        a.status === 'active'
                          ? `<button class="btn btn-xs btn-danger-outline" data-action="toggle-account-status" data-acc-id="${esc(a.id)}" data-next-status="retired" ${isLastAdmin ? 'disabled title="마지막 활성 대표원장은 퇴사 차단할 수 없습니다"' : ''}>퇴사 차단</button>`
                          : `<button class="btn btn-xs btn-primary" data-action="toggle-account-status" data-acc-id="${esc(a.id)}" data-next-status="active">재활성화</button>`
                      }
                    </td>
                  </tr>
                `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>

          <div style="margin-top:10px;font-size:11.5px;color:var(--ink-muted);background:var(--bg-subtle);padding:9px 11px;border-radius:8px;">
            <strong>보안 원칙:</strong> 계정·권한 관리, 마취 방치 통계, 관리자 마스터는 대표원장 전용 고정(권한 상승 차단). 마지막 활성 대표원장 계정은 잠금 방지를 위해 퇴사·강등이 차단됩니다.
          </div>
        </section>
      `
          : tab === 'policy'
          ? `
        ${
          loggedAcc
            ? `<section class="panel" style="padding:14px 16px;">
                 <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                   <div>
                     <strong style="font-size:14.5px;">내 로그인 계정</strong>
                     <div style="font-size:12px;color:var(--ink-secondary);margin-top:2px;">
                       <strong>${esc(loggedAcc.name)}</strong> (<span class="num">${esc(loggedAcc.loginId)}</span>) · <span class="badge badge-slate">${esc(getCategoryMeta(loggedAcc.category).label)}</span>
                       <span style="color:var(--ink-muted);margin-left:6px;">로컬 데모 인증</span>
                     </div>
                   </div>
                   <div style="display:flex;gap:6px;flex-wrap:wrap;">
                     <button class="btn btn-xs" data-action="open-change-my-pw-modal">비밀번호 변경</button>
                     <button class="btn btn-xs btn-danger-outline" data-action="auth-logout">로그아웃 / 계정 전환</button>
                   </div>
                 </div>
               </section>`
            : ''
        }
        <section class="panel" style="padding:16px 18px;">
          <h3 style="margin:0 0 12px;font-size:15px;font-weight:800;">병원 운영 · 병목 SLA · 근무 추천 기준</h3>
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;cursor:pointer;">
                <div><strong>접수·상담 앞단 탭</strong><div style="font-size:11.5px;color:var(--ink-muted);">접수→상담 대기까지 추적</div></div>
                <input type="checkbox" data-action="toggle-reception-flow" ${s.includeReceptionFlow ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;cursor:pointer;">
                <div><strong>토·공휴일 점심 모드</strong><div style="font-size:11.5px;color:var(--ink-muted);">켜면 점심 자동 종료 ${s.lunchHolidayMin}분 적용</div></div>
                <input type="checkbox" data-action="toggle-holiday-mode" ${s.isHolidayToday ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;cursor:pointer;">
                <div><strong>세안+마취 동시 시작 버튼</strong><div style="font-size:11.5px;color:var(--ink-muted);">명시적 합산 버튼 노출 (암묵적 자동 체크 없음)</div></div>
                <input type="checkbox" data-setting-bool="showCombinedCleanseAnestBtn" ${s.showCombinedCleanseAnestBtn !== false ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;cursor:pointer;">
                <div><strong>진정·마무리 → 후관리 시작 자동 연동</strong><div style="font-size:11.5px;color:var(--ink-muted);">첫 체크 시 시작시각 자동 기록 (해제 시 원복)</div></div>
                <input type="checkbox" data-setting-bool="autoLinkAftercareStart" ${s.autoLinkAftercareStart !== false ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
              <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg-subtle);border-radius:8px;cursor:pointer;">
                <div><strong>TV 현황판 고객명 마스킹 (김*수)</strong><div style="font-size:11.5px;color:var(--ink-muted);">원내 TV 화면에서 환자 실명 노출 방지 (기본 ON)</div></div>
                <input type="checkbox" data-setting-bool="maskTvPatientNames" ${s.maskTvPatientNames !== false ? 'checked' : ''} style="width:17px;height:17px;" />
              </label>
              ${
                caps.isAdmin
                  ? `<label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:#EEF2FF;border:1px solid #C7D2FE;border-radius:8px;cursor:pointer;grid-column:1 / -1;">
                       <div><strong>수면마취 운영 기능 (ON / OFF)</strong><div style="font-size:11.5px;color:var(--ink-secondary);">켜면 수면 시술 등록·금식/보호자/회복실/의료진 퇴실 승인 UI가 표시됩니다. 꺼도 이미 진행 중인 수면 고객의 안전 체크는 유지됩니다.</div></div>
                       <input type="checkbox" data-setting-bool="enableSedation" ${s.enableSedation ? 'checked' : ''} style="width:18px;height:18px;" />
                     </label>`
                  : ''
              }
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
              현재 시점: <strong>${esc(state.currentUserName)} (${state.isAdmin ? '대표원장 · 관리자' : esc(state.currentRole)})</strong> · 앱 버전 <strong class="num">${APP_VERSION}</strong> · 저장소 <code>${esc(STORAGE_KEY)}</code>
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
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <div>
          <h3 style="margin:0;font-size:14.5px;font-weight:800;">2-2. 실물 기기 · 기본 거치 위치 · 이동식 반납 정책 (${(state.devices || []).length}대)</h3>
          <div style="font-size:11.5px;color:var(--ink-muted);">
            고정/이동식 구분, 유휴 시 기본 거치 방·구역(예: 직원 준비실, 레3, 직접 입력), 이동식 반납 후 정책(기본 위치 복귀 vs 마지막 사용 방 유지)을 병원 운영에 맞게 설정합니다.
          </div>
        </div>
        <button class="btn btn-sm btn-primary" data-action="open-add-device-modal">+ 새 기기 추가</button>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>기기명 (약칭)</th>
              <th>구분</th>
              <th>기본 거치 위치 (방 / 구역 직접 입력)</th>
              <th>이동식 반납 시 동작</th>
              <th>연결 시술</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            ${(state.devices || [])
              .map((dev) => {
                const homeVal = dev.homeLocation || dev.roomId || '';
                const presetOpts = ['직원 준비실', '레이저실 복도', ...state.rooms.map((r) => r.id)];
                const isPreset = presetOpts.includes(homeVal);
                const linkedNames = (dev.catalogIds || [])
                  .map((cid) => state.catalog.find((c) => c.id === cid)?.name || cid)
                  .join(', ');
                return `
                  <tr>
                    <td>
                      <strong>${esc(dev.name)}</strong>
                      <div style="font-size:11px;color:var(--ink-muted);">약칭: ${esc(dev.shortName || dev.name)}</div>
                    </td>
                    <td>
                      <select class="select-compact" data-action="admin-device-mobility" data-device-id="${esc(dev.id)}">
                        <option value="fixed" ${dev.mobility !== 'mobile' ? 'selected' : ''}>고정 기기</option>
                        <option value="mobile" ${dev.mobility === 'mobile' ? 'selected' : ''}>🔄 이동식 기기</option>
                      </select>
                    </td>
                    <td>
                      <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
                        <select class="select-compact" data-action="admin-device-home-select" data-device-id="${esc(dev.id)}">
                          <option value="직원 준비실" ${homeVal === '직원 준비실' ? 'selected' : ''}>직원 준비실 (보관)</option>
                          <option value="레이저실 복도" ${homeVal === '레이저실 복도' ? 'selected' : ''}>레이저실 복도</option>
                          ${state.rooms.map((r) => `<option value="${esc(r.id)}" ${homeVal === r.id ? 'selected' : ''}>${esc(r.id)} (${esc(r.name)})</option>`).join('')}
                          ${!isPreset && homeVal ? `<option value="${esc(homeVal)}" selected>직접입력: ${esc(homeVal)}</option>` : ''}
                        </select>
                        <input class="input" style="width:110px;padding:3px 6px;font-size:11.5px;" placeholder="직접 입력" value="${esc(homeVal)}" data-action="admin-device-home-input" data-device-id="${esc(dev.id)}" title="병원 자체 보관 구역명 직접 입력 가능" />
                      </div>
                    </td>
                    <td>
                      ${
                        dev.mobility === 'mobile'
                          ? `<select class="select-compact" data-action="admin-device-return-policy" data-device-id="${esc(dev.id)}">
                               <option value="return_home" ${(dev.returnPolicy || 'return_home') === 'return_home' ? 'selected' : ''}>반납 시 기본 위치 복귀</option>
                               <option value="stay_last" ${dev.returnPolicy === 'stay_last' ? 'selected' : ''}>마지막 사용 방에 유지</option>
                             </select>`
                          : `<span style="font-size:11.5px;color:var(--ink-muted);">고정 배치</span>`
                      }
                    </td>
                    <td style="font-size:11.5px;color:var(--ink-secondary);">${esc(linkedNames || '-')}</td>
                    <td>
                      <button class="btn btn-xs btn-danger-outline" data-action="admin-del-device" data-device-id="${esc(dev.id)}">삭제</button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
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
  const wf = getCardWaterfall(card, state.simMinutes, state.settings, state.doctors);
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
      <thead><tr><th>구간 (시술·관리 상세)</th><th>시각</th><th>분류</th><th>소요</th></tr></thead>
      <tbody>
        ${visibleSegs
          .map(
            (s) => `
          <tr>
            <td>${esc(s.label)}</td>
            <td class="num" style="color:var(--ink-muted);font-size:11.5px;">${esc(s.timeRange || '-')}</td>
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

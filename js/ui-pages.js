import { ROLES, ROOMS } from './data.js';
import {
  APP_VERSION,
  fmtMin,
  getAnesthesiaStatus,
  getCallDelayMin,
  getCardPartType,
  countNeedsCheck,
  countNoPoints,
  getCardPoints,
  getCardWaterfall,
  getDoctorById,
  getStatusLabel,
} from './state.js';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderRoomsView(state) {
  const activeCards = state.cards.filter((c) => ['prep', 'waiting', 'in_progress', 'aftercare'].includes(c.status));
  const zones = ['레이저실', '시술실', '관리실'];

  return `
    <div class="room-sections">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <h2 style="margin:0;font-size:18px;font-weight:800;">실시간 룸 · 베드 점유 현황판</h2>
          <div style="font-size:12.5px;color:var(--ink-muted);">어느 방이 비었고 누가 마취 중·콜 대기 중인지 공간 단위로 즉시 확인합니다.</div>
        </div>
        <div style="display:flex;gap:8px;font-size:12px;">
          <span class="badge badge-slate">빈 방</span>
          <span class="badge badge-esthetic">준비·진행중</span>
          <span class="badge badge-nurse">원장 콜 대기</span>
          <span class="badge badge-rose">마취만료·SLA 초과</span>
        </div>
      </div>

      ${zones
        .map((zone) => {
          const zRooms = ROOMS.filter((r) => r.zone === zone);
          return `
            <section>
              <h3 style="margin:0 0 8px;font-size:14.5px;font-weight:800;color:var(--ink-secondary);">${zone} (${zRooms.length})</h3>
              <div class="room-grid">
                ${zRooms
                  .map((r) => {
                    const occupant = activeCards.find((c) => c.room === r.id || c.bed === r.id);
                    if (!occupant) {
                      return `
                        <div class="room-tile">
                          <div class="room-name"><span>${esc(r.name)}</span><span class="badge badge-slate">비어있음</span></div>
                          <div style="font-size:12px;color:var(--ink-muted);">배정 가능 (${esc(r.id)})</div>
                        </div>
                      `;
                    }
                    const an = getAnesthesiaStatus(occupant, state.simMinutes);
                    const cd = getCallDelayMin(occupant, state.simMinutes);
                    const isAlert = (an.state === 'expired' && an.neglectMin >= state.settings.slaAnesthesiaNeglectMin) ||
                                    (occupant.status === 'waiting' && cd !== null && cd >= state.settings.slaCallToStartMin);
                    const cls = isAlert ? 'alert' : occupant.status === 'waiting' ? 'calling' : 'occupied';
                    const doc = getDoctorById(state.doctors, occupant.assignedDoctorId);
                    return `
                      <div class="room-tile ${cls}" style="cursor:pointer;" data-action="open-waterfall-modal" data-card-id="${esc(occupant.id)}">
                        <div class="room-name">
                          <span>${esc(r.name)}</span>
                          <span class="badge ${isAlert ? 'badge-rose' : occupant.status === 'waiting' ? 'badge-nurse' : 'badge-esthetic'}">
                            ${esc(getStatusLabel(occupant.status))}
                          </span>
                        </div>
                        <div style="font-weight:800;font-size:13.5px;">#${esc(occupant.chartNo)} ${esc(occupant.name)}</div>
                        <div style="font-size:12px;color:var(--ink-secondary);">
                          ${esc(occupant.procedures.map((p) => p.name).join(', '))}
                        </div>
                        <div style="font-size:11.5px;color:var(--ink-muted);">
                          원장: ${esc(doc ? doc.name : '미지정')}
                          ${an.state === 'running' ? ` · 마취 ${an.remainMin}분 남음` : ''}
                          ${an.state === 'expired' ? ` · <strong style="color:var(--signal-rose)">마취 만료 +${an.neglectMin}분!</strong>` : ''}
                          ${occupant.status === 'waiting' && cd !== null ? ` · <strong style="color:var(--part-nurse)">콜 +${cd}분</strong>` : ''}
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderRecordsView(state) {
  const q = (state.ui.recordSearch || '').trim().toLowerCase();
  const completed = state.cards.filter((c) => c.status === 'completed' || c.status === 'aftercare');
  const filtered = completed.filter((c) => {
    if (!q) return true;
    return `${c.chartNo} ${c.name} ${c.procedures.map((p) => p.name + p.optionLabel).join(' ')}`.toLowerCase().includes(q);
  });

  // 원장별 일일 포인트 합계 (ID 기반 정확 합산!)
  const docTotals = state.doctors.map((d) => {
    const sum = completed
      .filter((c) => c.assignedDoctorId === d.id)
      .reduce((s, c) => s + getCardPoints(c), 0);
    return { name: d.name, points: Math.round(sum * 100) / 100 };
  });
  const uncheckedCount = completed.reduce((s, c) => s + countNoPoints(c.procedures), 0);
  const unassignedPts = Math.round(
    completed.filter((c) => !c.assignedDoctorId).reduce((s, c) => s + getCardPoints(c), 0) * 100
  ) / 100;

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <h2 style="margin:0;font-size:18px;font-weight:800;">시술 기록 · 원장별 일일 포인트(P)</h2>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="date" class="input num" style="width:155px;" value="${esc(state.ui.recordDate)}" data-action="record-date" />
          <input class="input" style="width:240px;" placeholder="고객명 · 차트번호 · 시술명 검색" value="${esc(state.ui.recordSearch)}" data-action="record-search" />
        </div>
      </div>

      <section class="panel" style="padding:14px 16px;margin-bottom:14px;">
        <div style="font-size:12px;font-weight:700;color:var(--ink-muted);margin-bottom:8px;">
          ${esc(state.ui.recordDate)} 원장별 누적 포인트 (프리셋 ID 기반 계산 — 괄호 메모 누락 버그 방지)
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${docTotals
            .map(
              (d) => `<span class="badge badge-slate num" style="font-size:13px;padding:5px 10px;">
                <strong>${esc(d.name)}</strong>&nbsp;${d.points}P
              </span>`
            )
            .join('')}
          <span class="badge badge-slate num" style="font-size:13px;padding:5px 10px;">미지정 ${unassignedPts}P</span>
          ${uncheckedCount ? `<span class="badge badge-amber" style="font-size:13px;padding:5px 10px;">포인트 미정 ${uncheckedCount}건은 합계에서 빠짐</span>` : ''}
        </div>
      </section>

      <section class="panel" style="padding:14px 16px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>차트 / 고객</th>
              <th>구분</th>
              <th>시술 내용</th>
              <th>포인트</th>
              <th>베드 → 시술실</th>
              <th>담당 원장</th>
              <th>등록 → 완료</th>
              <th>총 체류</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map((c) => {
                const pt = getCardPartType(c);
                const doc = getDoctorById(state.doctors, c.assignedDoctorId);
                const wf = getCardWaterfall(c, state.simMinutes, state.settings.slaCallToStartMin);
                return `
                  <tr>
                    <td><strong>#${esc(c.chartNo)} ${esc(c.name)}</strong></td>
                    <td><span class="badge ${pt === 'combo' ? 'badge-combo' : pt === 'esthetic' ? 'badge-esthetic' : 'badge-nurse'}">${pt === 'combo' ? '간호+관리' : pt === 'esthetic' ? '관리' : '간호'}</span></td>
                    <td>${esc(c.procedures.map((p) => `${p.name}(${p.optionLabel})`).join(' + '))}</td>
                    <td class="num"><strong>${getCardPoints(c)}P</strong>${countNoPoints(c.procedures) ? ` <span class="badge badge-amber">${countNeedsCheck(c.procedures) ? '확인 필요' : '포인트 미정'}</span>` : ''}</td>
                    <td>${esc(c.bed || '-')} → ${esc(c.room || '-')}</td>
                    <td>${esc(doc ? doc.name : '미지정')}</td>
                    <td class="num">${fmtMin(c.timestamps?.registeredMin)} → ${fmtMin(c.timestamps?.completedMin)}</td>
                    <td class="num">${wf.totalMin}분</td>
                    <td><button class="btn btn-xs" data-action="open-waterfall-modal" data-card-id="${esc(c.id)}">타임라인</button></td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </section>
    </div>
  `;
}

export function renderLeaveView(state) {
  const roleFilter = state.ui.leaveRoleFilter || '전체';
  const staff = state.staffLeave.filter((s) => roleFilter === '전체' || s.role === roleFilter);
  const myStaff = state.staffLeave.find((s) => s.name === state.currentUserName) || state.staffLeave[0];

  // 기준일 12-28 기준 30일 이내 생일 계산 (월·일만 사용)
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
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h2 style="margin:0;font-size:18px;font-weight:800;">연차대장 · 지점 생일 일정</h2>
        <button class="btn btn-primary btn-sm" data-action="open-leave-modal">내 연차 사용 신청</button>
      </div>

      <div class="leave-layout">
        <div style="display:flex;flex-direction:column;gap:14px;">
          <section class="panel" style="padding:14px 16px;">
            <div style="font-weight:800;font-size:14px;">다가오는 생일 (30일 이내)</div>
            <div class="bday-chips">
              ${upcoming
                .map(
                  (u) => `<span class="bday-chip">${esc(u.name)} (${esc(u.role)}) · ${u.bday.replace('-', '월 ')}일 · ${u.diffDays === 0 ? '오늘' : `D-${u.diffDays}`}</span>`
                )
                .join('')}
            </div>
          </section>

          <section class="panel" style="padding:14px 16px;">
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
              ${['전체', ...ROLES]
                .map((r) => {
                  const cnt = r === '전체' ? state.staffLeave.length : state.staffLeave.filter((s) => s.role === r).length;
                  return `<button class="chip ${roleFilter === r ? 'active' : ''}" data-action="leave-role-filter" data-role="${r}">${r} ${cnt}</button>`;
                })
                .join('')}
            </div>

            <table class="data-table">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>소속</th>
                  <th>입사일</th>
                  <th>근무형태</th>
                  <th>발생</th>
                  <th>사용</th>
                  <th>잔여</th>
                </tr>
              </thead>
              <tbody>
                ${staff
                  .map(
                    (s) => `
                  <tr>
                    <td><strong>${esc(s.name)}</strong> <span style="font-size:11px;color:var(--ink-muted);">(${s.bday})</span></td>
                    <td>${esc(s.role)}</td>
                    <td class="num">${esc(s.joined)}</td>
                    <td>${esc(s.type)}</td>
                    <td class="num">${s.granted}일</td>
                    <td class="num">${s.used}일</td>
                    <td class="num"><strong style="color:var(--accent-teal-dark);">${Math.max(0, s.granted - s.used)}일</strong></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </section>
        </div>

        <aside class="panel" style="padding:16px;height:fit-content;">
          <div style="font-size:12px;color:var(--ink-muted);font-weight:700;">${esc(myStaff.role)}</div>
          <div style="font-size:20px;font-weight:800;margin:2px 0 10px;">${esc(myStaff.name)}</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">
            <div style="background:var(--bg-subtle);padding:10px;border-radius:8px;text-align:center;">
              <div style="font-size:11px;color:var(--ink-muted);">발생</div>
              <div class="num" style="font-size:18px;font-weight:800;">${myStaff.granted}일</div>
            </div>
            <div style="background:var(--bg-subtle);padding:10px;border-radius:8px;text-align:center;">
              <div style="font-size:11px;color:var(--ink-muted);">사용</div>
              <div class="num" style="font-size:18px;font-weight:800;">${myStaff.used}일</div>
            </div>
            <div style="background:var(--accent-teal-soft);padding:10px;border-radius:8px;text-align:center;">
              <div style="font-size:11px;color:var(--accent-teal-dark);">잔여</div>
              <div class="num" style="font-size:18px;font-weight:800;color:var(--accent-teal-dark);">${Math.max(0, myStaff.granted - myStaff.used)}일</div>
            </div>
          </div>

          <div style="font-weight:700;font-size:13px;margin-bottom:6px;">연차 처리 이력 (${state.leaveRequests.length}건)</div>
          ${
            state.leaveRequests.length === 0
              ? `<div style="font-size:12px;color:var(--ink-muted);padding:12px 0;">등록된 연차 사용 이력이 없습니다.</div>`
              : state.leaveRequests
                  .map(
                    (lr) => `
                  <div style="border:1px solid var(--border-light);border-radius:7px;padding:8px;margin-bottom:6px;font-size:12px;">
                    <div><strong>${esc(lr.staffName)}</strong> · ${esc(lr.date)} (${lr.days}일)</div>
                    <div style="color:var(--ink-muted);">${esc(lr.reason || '개인 사유')}</div>
                  </div>
                `
                  )
                  .join('')
          }
        </aside>
      </div>
    </div>
  `;
}

export function renderMyPageView(state) {
  return `
    <div style="max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:14px;">
      <section class="panel" style="padding:18px 20px;">
        <h2 style="margin:0 0 12px;font-size:17px;font-weight:800;">운영 정책 · 병목 SLA 기준 설정</h2>
        <div style="display:flex;flex-direction:column;gap:12px;">
          <label style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:var(--bg-subtle);border-radius:8px;">
            <div>
              <strong>접수 · 상담 앞단 파이프라인 포함</strong>
              <div style="font-size:12px;color:var(--ink-muted);">끄면 업무방(시술 등록)부터 시작, 켜면 예약/내원→상담 대기까지 추적합니다.</div>
            </div>
            <input type="checkbox" data-action="toggle-reception-flow" ${state.settings.includeReceptionFlow ? 'checked' : ''} style="width:18px;height:18px;" />
          </label>

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
            <div>
              <div class="field-label"><span>마취 만료 방치 경고 (분)</span></div>
              <input type="number" min="1" max="30" class="input num" value="${state.settings.slaAnesthesiaNeglectMin}" data-setting="slaAnesthesiaNeglectMin" />
            </div>
            <div>
              <div class="field-label"><span>원장 콜→시작 지연 경고 (분)</span></div>
              <input type="number" min="1" max="30" class="input num" value="${state.settings.slaCallToStartMin}" data-setting="slaCallToStartMin" />
            </div>
            <div>
              <div class="field-label"><span>아웃타임 임박 경고 (분 전)</span></div>
              <input type="number" min="5" max="60" class="input num" value="${state.settings.slaOuttimeWarnMin}" data-setting="slaOuttimeWarnMin" />
            </div>
          </div>
        </div>
      </section>

      <section class="panel" style="padding:18px 20px;">
        <h3 style="margin:0 0 10px;font-size:15px;font-weight:800;">계정 정보 (시뮬레이션)</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px;">
          <div><span style="color:var(--ink-muted);">현재 시점:</span> <strong>${esc(state.currentUserName)} (${esc(state.currentRole)})</strong></div>
          <div><span style="color:var(--ink-muted);">승인 상태:</span> <span class="badge badge-green">승인됨</span></div>
          <div><span style="color:var(--ink-muted);">앱 버전:</span> <strong class="num">${APP_VERSION}</strong></div>
          <div><span style="color:var(--ink-muted);">저장소 키:</span> <code>clinic-ops:state:v1</code></div>
        </div>
        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-light);display:flex;justify-content:flex-end;">
          <button class="btn btn-danger-outline" data-action="reset-demo-data">데모 데이터 초기화</button>
        </div>
      </section>
    </div>
  `;
}

export function renderWaterfallModalHtml(state, card) {
  const wf = getCardWaterfall(card, state.simMinutes, state.settings.slaCallToStartMin);
  const an = getAnesthesiaStatus(card, state.simMinutes);
  const cd = getCallDelayMin(card, state.simMinutes);
  const totalSeg = Math.max(1, wf.segs.reduce((s, x) => s + x.min, 0));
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
      <span class="badge badge-rose num">핵심 방치·지연 ${wf.neglectMin}분</span>
    </div>

    <div class="wf-bar">
      ${wf.segs
        .map((s) => {
          const pct = Math.max(6, Math.round((s.min / totalSeg) * 100));
          return `<div class="wf-seg" style="width:${pct}%;background:${colors[s.kind]}" title="${esc(s.label)}: ${s.min}분">${s.min}m</div>`;
        })
        .join('')}
    </div>

    <table class="data-table" style="margin-top:10px;">
      <thead>
        <tr><th>구간</th><th>분류</th><th>소요</th></tr>
      </thead>
      <tbody>
        ${wf.segs
          .map(
            (s) => `
          <tr>
            <td>${esc(s.label)}</td>
            <td><span class="badge ${s.kind === 'care' ? 'badge-esthetic' : s.kind === 'wait' ? 'badge-amber' : 'badge-rose'}">${s.kind === 'care' ? '케어' : s.kind === 'wait' ? '대기' : '병목·방치'}</span></td>
            <td class="num"><strong>${s.min}분</strong></td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>

    <div style="margin-top:12px;font-size:12px;color:var(--ink-secondary);background:var(--bg-subtle);padding:10px;border-radius:8px;">
      <div><strong>원시 타임스탬프:</strong>
        예약 ${fmtMin(card.timestamps?.reservedMin)} · 내원 ${fmtMin(card.timestamps?.arrivedMin)} ·
        등록 ${fmtMin(card.timestamps?.registeredMin)} · 세안 ${fmtMin(card.timestamps?.cleansedMin)} ·
        콜 ${fmtMin(card.timestamps?.calledMin)} · 시작 ${fmtMin(card.timestamps?.procStartMin)} ·
        완료 ${fmtMin(card.timestamps?.completedMin)}
      </div>
      ${an.state !== 'none' ? `<div style="margin-top:4px;"><strong>마취 기록:</strong> ${card.anesthesia.durationMin}분 (종료예정 ${fmtMin(an.endMin)} · 방치 ${an.neglectMin}분)</div>` : ''}
      ${cd !== null ? `<div style="margin-top:4px;"><strong>콜→시작 리드타임:</strong> ${cd}분</div>` : ''}
    </div>
  `;
}

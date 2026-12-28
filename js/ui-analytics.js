import {
  fmtMin,
  getAnesthesiaStatus,
  getCallDelayMin,
  getCardPoints,
  getCardWaterfall,
  getOuttimeRemainMin,
  getStatusLabel,
} from './state.js';

function avg(arr) {
  if (!arr.length) return 0;
  return Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;
}

export function renderAnalyticsView(state) {
  const validCards = state.cards.filter((c) => c.status !== 'cancelled');
  const completedCards = validCards.filter((c) => c.status === 'completed');

  // 1) 마취 만료 → 제거 방치 통계
  const anestRecords = validCards
    .map((c) => ({ card: c, an: getAnesthesiaStatus(c, state.simMinutes) }))
    .filter((x) => x.an.state === 'expired' || x.an.state === 'removed');
  const neglectVals = anestRecords.map((x) => x.an.neglectMin);
  const avgNeglect = avg(neglectVals);
  const slaNeglectOver = anestRecords.filter((x) => x.an.neglectMin >= state.settings.slaAnesthesiaNeglectMin);

  // 2) 원장 콜 → 시술 시작 지연 통계
  const callRecords = validCards
    .map((c) => ({ card: c, delay: getCallDelayMin(c, state.simMinutes) }))
    .filter((x) => x.delay !== null);
  const avgCallDelay = avg(callRecords.map((x) => x.delay));
  const slaCallOver = callRecords.filter((x) => x.delay >= state.settings.slaCallToStartMin);

  // 3) 고객 총 체류시간 vs 순수 대기·방치 비율
  const waterfalls = validCards
    .filter((c) => c.status === 'completed' || c.status === 'aftercare' || c.status === 'in_progress')
    .map((c) => ({ card: c, wf: getCardWaterfall(c, state.simMinutes, state.settings.slaCallToStartMin) }));
  const avgTotal = avg(waterfalls.map((w) => w.wf.totalMin));
  const totalCare = waterfalls.reduce((s, w) => s + w.wf.careMin, 0);
  const totalWait = waterfalls.reduce((s, w) => s + w.wf.waitMin, 0);
  const totalNeglect = waterfalls.reduce((s, w) => s + w.wf.neglectMin, 0);
  const totalTracked = Math.max(1, totalCare + totalWait + totalNeglect);
  const idlePct = Math.round(((totalWait + totalNeglect) / totalTracked) * 100);

  // 4) 아웃타임 준수율
  const outCards = validCards.filter((c) => c.outTime);
  const outOnTime = outCards.filter((c) => {
    const r = getOuttimeRemainMin(c, state.simMinutes);
    return r !== null && r >= 0;
  });
  const outRate = outCards.length ? Math.round((outOnTime.length / outCards.length) * 100) : 100;

  // 단계별 평균 소요시간 집계
  const stageBuckets = [
    { label: '접수→상담 대기', kind: 'wait', vals: [] },
    { label: '상담·수납', kind: 'care', vals: [] },
    { label: '등록→세안 대기', kind: 'wait', vals: [] },
    { label: '마취 도포', kind: 'care', vals: [] },
    { label: '마취 만료 방치', kind: 'neglect', vals: [] },
    { label: '원장 콜→시술 대기', kind: 'neglect', vals: [] },
    { label: '원장 시술', kind: 'care', vals: [] },
    { label: '시술후→후관리 대기', kind: 'wait', vals: [] },
    { label: '후관리·귀가 안내', kind: 'care', vals: [] },
  ];
  for (const { wf } of waterfalls) {
    for (const seg of wf.segs) {
      const b = stageBuckets.find((x) => x.label.replace(/\s/g, '') === seg.label.replace(/\s/g, '') || seg.label.includes(x.label.slice(0, 4)));
      if (b) b.vals.push(seg.min);
    }
  }
  const maxStageAvg = Math.max(10, ...stageBuckets.map((b) => avg(b.vals)));

  // 원장별 생산성 & 콜 지연 매트릭스
  const docRows = state.doctors.map((d) => {
    const dc = validCards.filter((c) => c.assignedDoctorId === d.id);
    const done = dc.filter((c) => c.status === 'completed' || c.status === 'aftercare');
    const pts = Math.round(done.reduce((s, c) => s + getCardPoints(c), 0) * 100) / 100;
    const delays = dc.map((c) => getCallDelayMin(c, state.simMinutes)).filter((v) => v !== null);
    const procDurs = dc
      .filter((c) => c.timestamps?.procStartMin != null && c.timestamps?.procEndMin != null)
      .map((c) => Math.max(1, c.timestamps.procEndMin - c.timestamps.procStartMin));
    return {
      name: d.name,
      lunch: `${d.lunchStart}~${d.lunchEnd}`,
      doneCount: done.length,
      points: pts,
      avgDelay: avg(delays),
      avgProc: avg(procDurs),
    };
  });

  // 자동 병목 원인 진단 TOP 3
  const diagnoses = [];
  if (avgNeglect >= state.settings.slaAnesthesiaNeglectMin) {
    diagnoses.push({
      level: 'danger',
      title: `마취 만료 후 평균 ${avgNeglect}분 방치 (${slaNeglectOver.length}/${anestRecords.length}건 기준 초과)`,
      desc: `마취 타이머 종료 후 실제 제거까지 기준(${state.settings.slaAnesthesiaNeglectMin}분)을 넘기는 구간이 반복됩니다. 종료 3분 전 예고 알림과 관리팀 베드 전담 체크가 필요합니다.`,
    });
  }
  if (avgCallDelay >= state.settings.slaCallToStartMin) {
    const slowest = [...docRows].sort((a, b) => b.avgDelay - a.avgDelay)[0];
    diagnoses.push({
      level: 'danger',
      title: `원장 콜 후 시술 시작까지 평균 ${avgCallDelay}분 지연 (${slaCallOver.length}건 기준 초과)`,
      desc: `기준(${state.settings.slaCallToStartMin}분)을 넘는 콜이 반복됩니다.${slowest && slowest.avgDelay > 0 ? ` 현재 최고 지연: ${slowest.name} 평균 ${slowest.avgDelay}분.` : ''}`,
    });
  }
  if (outRate < 90) {
    diagnoses.push({
      level: 'warn',
      title: `고객 희망 퇴실(아웃타임) 준수율 ${outRate}% (${outOnTime.length}/${outCards.length}건)`,
      desc: `아웃타임 지정 고객의 앞단 대기·마취 방치를 우선 처리하도록 상단 자동 정렬 규칙 도입을 권장합니다.`,
    });
  }
  if (diagnoses.length === 0) {
    diagnoses.push({
      level: 'good',
      title: '현재 모든 병목 지표가 설정된 SLA 기준 이내입니다.',
      desc: '상단의 [+5분] 또는 [마취만료 테스트] 버튼으로 지연 상황을 시뮬레이션하면 실시간 병목 진단을 확인할 수 있습니다.',
    });
  }

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
        <div>
          <h2 style="margin:0;font-size:18px;font-weight:800;">병원 운영 · 고객 체감 병목 분석</h2>
          <div style="font-size:12.5px;color:var(--ink-muted);margin-top:2px;">
            실제 카드의 전 구간 타임스탬프를 바탕으로 실시간 집계됩니다 (유효 ${validCards.length}건 · 완료 ${completedCards.length}건 · 기준시각 <span class="num">${fmtMin(state.simMinutes)}</span>)
          </div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm" data-action="export-analytics-csv">근거 데이터 CSV 내보내기</button>
        </div>
      </div>

      <!-- Top 4 KPI -->
      <div class="analytics-grid-4">
        <div class="kpi-card ${idlePct >= 35 ? 'warn' : 'good'}">
          <div class="kpi-label">고객 평균 총 체류시간</div>
          <div class="kpi-value num">${avgTotal}분</div>
          <div class="kpi-sub">이 중 대기·방치 비중 <strong class="num">${idlePct}%</strong> (케어 ${100 - idlePct}%)</div>
        </div>
        <div class="kpi-card ${avgNeglect >= state.settings.slaAnesthesiaNeglectMin ? 'danger' : 'good'}">
          <div class="kpi-label">마취 만료 → 제거 평균 방치</div>
          <div class="kpi-value num">${avgNeglect}분</div>
          <div class="kpi-sub">기준(${state.settings.slaAnesthesiaNeglectMin}분) 초과 <strong class="num">${slaNeglectOver.length}건</strong> / 총 ${anestRecords.length}건</div>
        </div>
        <div class="kpi-card ${avgCallDelay >= state.settings.slaCallToStartMin ? 'danger' : 'good'}">
          <div class="kpi-label">원장 콜 → 시술 시작 평균 지연</div>
          <div class="kpi-value num">${avgCallDelay}분</div>
          <div class="kpi-sub">기준(${state.settings.slaCallToStartMin}분) 초과 <strong class="num">${slaCallOver.length}건</strong> / 총 ${callRecords.length}건</div>
        </div>
        <div class="kpi-card ${outRate < 85 ? 'danger' : outRate < 95 ? 'warn' : 'good'}">
          <div class="kpi-label">아웃타임(희망 퇴실) 준수율</div>
          <div class="kpi-value num">${outRate}%</div>
          <div class="kpi-sub">준수 <strong class="num">${outOnTime.length}건</strong> / 지정 ${outCards.length}건</div>
        </div>
      </div>

      <!-- Waterfall & Auto Diagnosis -->
      <div class="analytics-split">
        <section class="panel" style="padding:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3 style="margin:0;font-size:14.5px;font-weight:800;">고객 여정 단계별 평균 소요시간 (케어 vs 대기·방치)</h3>
            <div style="display:flex;gap:10px;font-size:11.5px;color:var(--ink-secondary);">
              <span><strong style="color:var(--accent-teal)">■</strong> 실제 케어</span>
              <span><strong style="color:var(--signal-amber)">■</strong> 일반 대기</span>
              <span><strong style="color:var(--signal-rose)">■</strong> 핵심 병목/방치</span>
            </div>
          </div>
          ${stageBuckets
            .map((b) => {
              const v = avg(b.vals);
              const pct = Math.min(100, Math.round((v / maxStageAvg) * 100));
              return `
                <div class="bar-row">
                  <span style="font-weight:600;color:var(--ink-secondary);">${b.label}</span>
                  <div class="bar-track">
                    <div class="bar-fill ${b.kind}" style="width:${pct}%"></div>
                  </div>
                  <span class="num" style="text-align:right;font-weight:700;">${v}분 <span style="color:var(--ink-muted);font-weight:400;">(${b.vals.length})</span></span>
                </div>
              `;
            })
            .join('')}
        </section>

        <section class="panel" style="padding:16px;">
          <h3 style="margin:0 0 12px;font-size:14.5px;font-weight:800;">오늘 병원 운영 문제 자동 진단</h3>
          ${diagnoses
            .map(
              (d) => `
            <div class="diag-item ${d.level}">
              <div class="diag-title">${d.title}</div>
              <div class="diag-desc">${d.desc}</div>
            </div>
          `
            )
            .join('')}
        </section>
      </div>

      <!-- Doctor Matrix & Individual Bottleneck Cases -->
      <div class="analytics-split">
        <section class="panel" style="padding:16px;">
          <h3 style="margin:0 0 10px;font-size:14.5px;font-weight:800;">원장별 포인트(P) · 시술속도 · 콜 지연 현황</h3>
          <table class="data-table">
            <thead>
              <tr>
                <th>원장</th>
                <th>점심시간</th>
                <th>완료 건수</th>
                <th>누적 포인트</th>
                <th>평균 시술</th>
                <th>콜→시작 지연</th>
              </tr>
            </thead>
            <tbody>
              ${docRows
                .map(
                  (r) => `
                <tr>
                  <td><strong>${r.name}</strong></td>
                  <td class="num">${r.lunch}</td>
                  <td class="num">${r.doneCount}건</td>
                  <td class="num"><strong>${r.points}P</strong></td>
                  <td class="num">${r.avgProc}분</td>
                  <td class="num">
                    <span class="badge ${r.avgDelay >= state.settings.slaCallToStartMin ? 'badge-rose' : 'badge-green'}">
                      ${r.avgDelay}분
                    </span>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </section>

        <section class="panel" style="padding:16px;">
          <h3 style="margin:0 0 10px;font-size:14.5px;font-weight:800;">고객별 병목 상세 (클릭 시 타임라인 워터폴)</h3>
          <table class="data-table">
            <thead>
              <tr>
                <th>고객</th>
                <th>상태</th>
                <th>총 체류</th>
                <th>마취 방치</th>
                <th>콜 지연</th>
              </tr>
            </thead>
            <tbody>
              ${validCards
                .map((c) => {
                  const wf = getCardWaterfall(c, state.simMinutes, state.settings.slaCallToStartMin);
                  const an = getAnesthesiaStatus(c, state.simMinutes);
                  const cd = getCallDelayMin(c, state.simMinutes);
                  return `
                    <tr style="cursor:pointer;" data-action="open-waterfall-modal" data-card-id="${c.id}">
                      <td><strong>#${c.chartNo} ${c.name}</strong></td>
                      <td><span class="badge badge-slate">${getStatusLabel(c.status)}</span></td>
                      <td class="num">${wf.totalMin}분</td>
                      <td class="num">${an.neglectMin > 0 ? `<span class="badge badge-rose">+${an.neglectMin}분</span>` : '-'}</td>
                      <td class="num">${cd !== null ? `<span class="badge ${cd >= state.settings.slaCallToStartMin ? 'badge-rose' : 'badge-slate'}">${cd}분</span>` : '-'}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  `;
}

import {
  fmtMin,
  getAftercareHandoverDelayMin,
  getAnesthesiaStatus,
  getArchiveStorageKb,
  getCardCallDelayMin,
  getCardStageBadge,
  getCardWaterfall,
  getOuttimeRemainMin,
  getRoleCaps,
  getTwoAxisBottlenecks,
} from './state.js?v=2.5.0';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function avg(arr) {
  if (!arr.length) return 0;
  return Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;
}

export function renderAnalyticsView(state) {
  const s = state.settings;
  const caps = getRoleCaps(state);
  const showAnestNeglect = caps.canSeeAnesthesiaNeglectStats; // 대표원장 전용 + ON/OFF 토글 (selector 레벨 완전 분리)
  const validCards = state.cards.filter((c) => c.stage !== 'cancelled');
  const completedCards = validCards.filter((c) => c.stage === 'completed');

  const anestRecords = showAnestNeglect
    ? validCards.map((c) => ({ card: c, an: getAnesthesiaStatus(c, state.simMinutes) })).filter((x) => x.an.state === 'expired' || x.an.state === 'finished')
    : [];
  const avgNeglect = avg(anestRecords.map((x) => x.an.neglectMin));
  const slaNeglectOver = anestRecords.filter((x) => x.an.neglectMin >= s.slaAnesthesiaNeglectMin);

  const callRecords = validCards
    .map((c) => ({ card: c, delay: getCardCallDelayMin(c, state.simMinutes) }))
    .filter((x) => x.delay !== null);
  const avgCallDelay = avg(callRecords.map((x) => x.delay));
  const slaCallOver = callRecords.filter((x) => x.delay >= s.slaCallToStartMin);

  const handoverRecords = validCards
    .map((c) => ({ card: c, delay: getAftercareHandoverDelayMin(c, state.simMinutes) }))
    .filter((x) => x.delay !== null);
  const avgHandover = avg(handoverRecords.map((x) => x.delay));
  const slaHandoverOver = handoverRecords.filter((x) => x.delay >= s.slaAftercareHandoverMin);

  const outCards = validCards.filter((c) => c.outTime);
  const outOnTime = outCards.filter((c) => {
    const r = getOuttimeRemainMin(c, state.simMinutes);
    return r !== null && r >= 0;
  });
  const outRate = outCards.length ? Math.round((outOnTime.length / outCards.length) * 100) : 100;

  const { queues: rawQueues } = getTwoAxisBottlenecks(state);
  const queues = showAnestNeglect ? rawQueues : rawQueues.filter((q) => !q.label.includes('마취 만료'));
  const congestedQueues = queues.filter((q) => q.isCongested);

  const waterfalls = validCards
    .filter((c) => c.stage !== 'reception' && c.stage !== 'desk')
    .map((c) => ({ card: c, wf: getCardWaterfall(c, state.simMinutes, s) }));
  const avgCareMin = avg(waterfalls.map((x) => x.wf.careMin));

  const stageBuckets = [
    { label: '접수→상담 대기', kind: 'wait', vals: [] },
    { label: '상담·수납', kind: 'care', vals: [] },
    { label: '등록→세안·준비 대기', kind: 'wait', vals: [] },
    { label: '마취 도포', kind: 'care', vals: [] },
    ...(showAnestNeglect ? [{ label: '마취 만료→콜 초과', kind: 'neglect', vals: [] }] : []),
    { label: '원장 콜→시술 시작 대기', kind: 'neglect', vals: [] },
    { label: '원장 시술', kind: 'care', vals: [] },
    { label: '시술종료→후관리 인계 대기', kind: 'neglect', vals: [] },
    { label: '후관리·귀가 안내', kind: 'care', vals: [] },
  ];
  for (const { wf } of waterfalls) {
    for (const seg of wf.segs) {
      const b = stageBuckets.find((x) => x.label === seg.label);
      if (b) b.vals.push(seg.min);
    }
  }
  const maxStageAvg = Math.max(10, ...stageBuckets.map((b) => avg(b.vals)));

  const visibleDoctors = caps.canSeeAllDoctorPoints
    ? state.doctors
    : caps.canSeeOwnDoctorPoints
    ? state.doctors.filter((d) => d.id === state.currentDoctorId)
    : [];

  const docRows = visibleDoctors.map((d) => {
    const doneProcs = validCards.flatMap((c) =>
      c.procedures.filter((p) => p.status === 'completed' && p.doctorId === d.id)
    );
    const pts = Math.round(doneProcs.reduce((acc, p) => acc + (p.needsCheck || p.noPoints ? 0 : Number(p.points) || 0), 0) * 100) / 100;
    const delays = doneProcs.filter((p) => p.calledMin != null && p.startMin != null).map((p) => Math.max(0, p.startMin - p.calledMin));
    const procDurs = doneProcs.filter((p) => p.startMin != null && p.endMin != null).map((p) => Math.max(1, p.endMin - p.startMin));
    return {
      name: d.name,
      lunch: d.onActualLunch ? `실제 점심중 (${d.lunchActualStart}~)` : `예정 ${d.lunchPlanStart}~${d.lunchPlanEnd}`,
      doneCount: doneProcs.length,
      points: pts,
      avgDelay: avg(delays),
      avgProc: avg(procDurs),
    };
  });

  const diagnoses = [];
  if (congestedQueues.length > 0) {
    diagnoses.push({
      level: 'danger',
      title: `실시간 적체 병목 발생 (${congestedQueues.map((q) => `${q.label} ${q.waitingCount}명`).join(', ')})`,
      desc: `허용 시간 초과 대기 인원이 병원 기준(${s.congestionQueueMinCount}명) 이상 쌓여 있습니다. 인력·공간 재배치가 필요한 실제 병목 구간입니다.`,
    });
  } else {
    diagnoses.push({
      level: 'good',
      title: `구간 적체 병목 없음 (동시 초과 대기 ${s.congestionQueueMinCount}명 이상 구간 0곳)`,
      desc: '단순히 시술·상담 시간이 길더라도 뒤에서 못 받고 쌓인 대기 인원이 없으면 병목으로 오판하지 않습니다.',
    });
  }
  if (showAnestNeglect && avgNeglect >= s.slaAnesthesiaNeglectMin) {
    diagnoses.push({
      level: 'danger',
      title: `[대표원장 전용] 마취 만료→콜 초과 평균 ${avgNeglect}분 (${slaNeglectOver.length}/${anestRecords.length}건 기준 초과)`,
      desc: `병원 기준(${s.slaAnesthesiaNeglectMin}분) 초과. 마취 종료 직전에 미리 세팅을 마치고 닦자마자 콜할 수 있도록 준비실 조율이 필요합니다.`,
    });
  }
  if (avgCallDelay >= s.slaCallToStartMin) {
    diagnoses.push({
      level: 'warn',
      title: `원장 콜→시술 시작 평균 ${avgCallDelay}분 (${slaCallOver.length}건 기준 초과)`,
      desc: `병원 기준(${s.slaCallToStartMin}분) 초과. 시술대기 탭에서 지정·가용 원장 배분 확인이 필요합니다.`,
    });
  }
  if (avgHandover >= s.slaAftercareHandoverMin) {
    diagnoses.push({
      level: 'warn',
      title: `시술종료→후관리 인계 평균 ${avgHandover}분 (${slaHandoverOver.length}건 기준 초과)`,
      desc: `원장 시술 종료 후 후관리 담당이 이어받기까지 기준(${s.slaAftercareHandoverMin}분)을 초과했습니다.`,
    });
  }

  return `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div>
          <h2 style="margin:0;font-size:17.5px;font-weight:800;">병원 운영 · 2축 병목 분석</h2>
          <div style="font-size:12px;color:var(--ink-muted);margin-top:2px;">
            병원 기준: 콜지연 ${s.slaCallToStartMin}분 · 후관리인계 ${s.slaAftercareHandoverMin}분 · 적체 판정 ${s.congestionQueueMinCount}명↑ · 기준시각 <span class="num">${fmtMin(state.simMinutes)}</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${
            caps.isAdmin
              ? `<label class="prep-chip ${s.showAdminAnesthesiaStats ? 'done' : ''}" style="cursor:pointer;" title="끄면 화면 표시만 숨기고 데이터 수집은 계속 유지됩니다">
                   <input type="checkbox" data-action="toggle-admin-anest-stats" ${s.showAdminAnesthesiaStats ? 'checked' : ''} style="margin-right:4px;" />
                   마취초과 통계 ${s.showAdminAnesthesiaStats ? 'ON' : 'OFF'}
                 </label>`
              : ''
          }
          <button class="btn btn-sm" data-action="export-analytics-csv">근거 데이터 CSV 내보내기</button>
        </div>
      </div>

      <div class="analytics-grid-4">
        ${
          showAnestNeglect
            ? `<div class="kpi-card ${avgNeglect >= s.slaAnesthesiaNeglectMin ? 'danger' : 'good'}">
                 <div class="kpi-label">마취 만료 → 콜 초과</div>
                 <div class="kpi-value num">${avgNeglect}분</div>
                 <div class="kpi-sub">기준(${s.slaAnesthesiaNeglectMin}분) 초과 <strong class="num">${slaNeglectOver.length}건</strong> / ${anestRecords.length}건</div>
               </div>`
            : `<div class="kpi-card good">
                 <div class="kpi-label">평균 실제 케어 시간</div>
                 <div class="kpi-value num">${avgCareMin}분</div>
                 <div class="kpi-sub">유효 고객 <strong class="num">${waterfalls.length}명</strong> 기준</div>
               </div>`
        }
        <div class="kpi-card ${avgCallDelay >= s.slaCallToStartMin ? 'danger' : 'good'}">
          <div class="kpi-label">원장 콜 → 시술 시작 지연</div>
          <div class="kpi-value num">${avgCallDelay}분</div>
          <div class="kpi-sub">기준(${s.slaCallToStartMin}분) 초과 <strong class="num">${slaCallOver.length}건</strong> / ${callRecords.length}건</div>
        </div>
        <div class="kpi-card ${avgHandover >= s.slaAftercareHandoverMin ? 'warn' : 'good'}">
          <div class="kpi-label">시술종료 → 후관리 인계 대기</div>
          <div class="kpi-value num">${avgHandover}분</div>
          <div class="kpi-sub">기준(${s.slaAftercareHandoverMin}분) 초과 <strong class="num">${slaHandoverOver.length}건</strong> / ${handoverRecords.length}건</div>
        </div>
        <div class="kpi-card ${outRate < 85 ? 'danger' : outRate < 95 ? 'warn' : 'good'}">
          <div class="kpi-label">아웃타임 준수율 · 완료</div>
          <div class="kpi-value num">${outRate}%</div>
          <div class="kpi-sub">준수 ${outOnTime.length}/${outCards.length}건 · 당일 완료 ${completedCards.length}명</div>
        </div>
      </div>

      <section class="panel" style="padding:14px 16px;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;font-size:14px;font-weight:800;">축 B · 실시간 구간 적체 병목 판정 (동시 초과 대기 ≥ ${s.congestionQueueMinCount}명일 때만 병목)</h3>
          <span style="font-size:11.5px;color:var(--ink-muted);">앞 단계에 사람이 안 쌓였으면 시간이 길어도 병목이 아닙니다</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(185px, 1fr));gap:9px;">
          ${queues
            .map(
              (q) => `
            <div style="border:1.5px solid ${q.isCongested ? 'var(--signal-rose)' : 'var(--border-light)'};background:${q.isCongested ? '#FFF5F5' : 'var(--bg-subtle)'};border-radius:9px;padding:10px 11px;">
              <div style="font-weight:700;font-size:12px;color:var(--ink-secondary);">${q.label}</div>
              <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:5px;">
                <span class="num" style="font-size:20px;font-weight:800;color:${q.isCongested ? 'var(--signal-rose)' : 'var(--ink-primary)'};">${q.waitingCount}명</span>
                <span class="badge ${q.isCongested ? 'badge-rose' : 'badge-green'}">${q.isCongested ? '적체 병목' : '정상'}</span>
              </div>
              <div style="font-size:11px;color:var(--ink-muted);margin-top:3px;">기준: ${q.targetDesc} · ${q.threshold}명↑</div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>

      <div class="analytics-split">
        <section class="panel" style="padding:15px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <h3 style="margin:0;font-size:14px;font-weight:800;">고객 여정 구간별 평균 시간</h3>
            <div style="display:flex;gap:8px;font-size:11px;color:var(--ink-secondary);">
              <span><strong style="color:var(--accent-teal)">■</strong> 케어</span>
              <span><strong style="color:var(--signal-amber)">■</strong> 일반대기</span>
              <span><strong style="color:var(--signal-rose)">■</strong> 지연</span>
            </div>
          </div>
          ${stageBuckets
            .map((b) => {
              const v = avg(b.vals);
              const pct = Math.min(100, Math.round((v / maxStageAvg) * 100));
              return `
                <div class="bar-row">
                  <span style="font-weight:600;color:var(--ink-secondary);">${b.label}</span>
                  <div class="bar-track"><div class="bar-fill ${b.kind}" style="width:${pct}%"></div></div>
                  <span class="num" style="text-align:right;font-weight:700;">${v}분 <span style="color:var(--ink-muted);font-weight:400;">(${b.vals.length})</span></span>
                </div>
              `;
            })
            .join('')}
        </section>

        <section class="panel" style="padding:15px;">
          <h3 style="margin:0 0 10px;font-size:14px;font-weight:800;">병원 운영 문제 자동 진단</h3>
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

      <div class="analytics-split" ${docRows.length === 0 ? 'style="grid-template-columns:1fr;"' : ''}>
        ${
          docRows.length > 0
            ? `<section class="panel" style="padding:15px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;">
                  <h3 style="margin:0;font-size:14px;font-weight:800;">${caps.canSeeAllDoctorPoints ? '원장별 완료 시술 · 포인트(P) · 콜 지연' : '내 완료 시술 · 포인트(P) · 콜 지연'}</h3>
                </div>
                <table class="data-table">
                  <thead>
                    <tr><th>원장</th><th>점심 상태</th><th>완료 시술</th><th>누적 P</th><th>평균 시술</th><th>콜→시작</th></tr>
                  </thead>
                  <tbody>
                    ${docRows
                      .map(
                        (r) => `
                      <tr>
                        <td><strong>${r.name}</strong></td>
                        <td style="font-size:11.5px;">${r.lunch}</td>
                        <td class="num">${r.doneCount}건</td>
                        <td class="num"><strong>${r.points}P</strong></td>
                        <td class="num">${r.avgProc}분</td>
                        <td class="num"><span class="badge ${r.avgDelay >= s.slaCallToStartMin ? 'badge-rose' : 'badge-green'}">${r.avgDelay}분</span></td>
                      </tr>
                    `
                      )
                      .join('')}
                  </tbody>
                </table>
              </section>`
            : ''
        }

        <section class="panel" style="padding:15px;">
          <h3 style="margin:0 0 9px;font-size:14px;font-weight:800;">고객별 타임라인 요약 (클릭 시 워터폴)</h3>
          <table class="data-table">
            <thead>
              <tr><th>고객</th><th>상태</th><th>총 체류</th>${showAnestNeglect ? '<th>마취초과</th>' : ''}<th>콜지연</th><th>후관리대기</th></tr>
            </thead>
            <tbody>
              ${validCards
                .map((c) => {
                  const wf = getCardWaterfall(c, state.simMinutes, s);
                  const an = getAnesthesiaStatus(c, state.simMinutes);
                  const cd = getCardCallDelayMin(c, state.simMinutes);
                  const hd = getAftercareHandoverDelayMin(c, state.simMinutes);
                  return `
                    <tr style="cursor:pointer;" data-action="open-waterfall-modal" data-card-id="${c.id}">
                      <td><strong>#${c.chartNo} ${c.name}</strong></td>
                      <td><span class="badge badge-slate">${getCardStageBadge(c)}</span></td>
                      <td class="num">${wf.totalMin}분</td>
                      ${showAnestNeglect ? `<td class="num">${an.neglectMin > 0 ? `<span class="badge badge-rose">+${an.neglectMin}분</span>` : '-'}</td>` : ''}
                      <td class="num">${cd !== null ? `<span class="badge ${cd >= s.slaCallToStartMin ? 'badge-rose' : 'badge-slate'}">${cd}분</span>` : '-'}</td>
                      <td class="num">${hd !== null ? `<span class="badge ${hd >= s.slaAftercareHandoverMin ? 'badge-amber' : 'badge-slate'}">${hd}분</span>` : '-'}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </section>
      </div>

      <!-- 장기 로데이터 누적 · 월별 백업 아카이브 (CSV / JSON) -->
      <section class="panel" style="padding:15px 17px;margin-top:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div>
            <strong style="font-size:14.5px;">📦 운영 로데이터(Raw Data) 장기 누적 · 월별 내보내기</strong>
            <div style="font-size:11.5px;color:var(--ink-muted);">
              고객별 전 구간 타임스탬프·소요시간·시술·원장·OT·지각 로데이터를 일 단위로 누적 저장하고, 월말마다 CSV/JSON으로 백업해 보관합니다.
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span class="badge badge-slate num">누적 ${(state.dailyArchives || []).length}일 · ${getArchiveStorageKb(state)}KB</span>
            <button class="btn btn-xs btn-primary" data-action="save-daily-archive">오늘 일일 마감 저장</button>
            <button class="btn btn-xs" data-action="export-raw-csv-all">누적 로데이터 CSV</button>
            <button class="btn btn-xs" data-action="export-archive-json">월별 백업 JSON</button>
            <label class="btn btn-xs" style="cursor:pointer;">
              백업 JSON 불러오기
              <input type="file" accept=".json" data-action="import-archive-json" style="display:none;" />
            </label>
          </div>
        </div>
        <table class="data-table">
          <thead><tr><th>날짜</th><th>방문 기록</th><th>원장 OT</th><th>직원 OT</th><th>지각</th><th>마감 시각</th></tr></thead>
          <tbody>
            ${
              (state.dailyArchives || []).length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);">아직 마감 저장된 일일 로데이터가 없습니다.</td></tr>`
                : (state.dailyArchives || [])
                    .slice(0, 12)
                    .map(
                      (a) => `
                    <tr>
                      <td class="num"><strong>${esc(a.date)}</strong></td>
                      <td class="num">${Number(a.visitCount) || 0}명</td>
                      <td class="num">${Number(a.doctorOtMin) || 0}분</td>
                      <td class="num">${Number(a.staffOtMin) || 0}분</td>
                      <td class="num">${Number(a.latenessCount) || 0}건</td>
                      <td class="num">${esc(a.savedAt || '-')}</td>
                    </tr>
                  `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </section>
    </div>
  `;
}

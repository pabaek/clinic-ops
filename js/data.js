// 가명·가상 데모 마스터 데이터 (실제 환자·직원·지점 개인정보 일체 미포함)
// 포인트·수가·차트번호·요청사항·직원 정보·평면도 구획은 모두 일반화된 예시 값

export const ROLES = ['원장', '상담실장', '코디팀', '간호팀', '관리팀'];
export const ZONES = ['레이저실', '시술실', '관리실'];

export const ROLE_CHAT_BG = {
  원장: 'blue',
  상담실장: 'yellow',
  코디팀: 'white',
  간호팀: 'pink',
  관리팀: 'green',
};

export const HOLD_REASONS = [
  { id: 'prep_lack', label: '준비 미비', desc: '장비·약물·세팅 미완료 → 간호팀 준비중 최상단 긴급 강조', route: 'prep_urgent' },
  { id: 'more_anest', label: '마취 추가', desc: '통증 민감·마취 부족 → 준비중 복귀 + 마취 타이머 창 자동 오픈', route: 'prep_anest' },
  { id: 'shave_cleanse', label: '면도·세안 필요', desc: '면도 미실시·잔여물 제거 필요 → 간호팀 빠른 체크 강조', route: 'prep_urgent' },
  { id: 'add_consult', label: '추가 상담 필요', desc: '시술 변경·추가 의향 → 상담실장 즉시 팝업 전달 + 추가상담 대기', route: 'consult' },
  { id: 'wrong_guide', label: '잘못 안내됨', desc: '부위·옵션·주의사항 오안내 → 준비중 경고 + 데스크/상담 확인 알림', route: 'prep_warn_desk' },
  { id: 'change_doc', label: '원장 변경', desc: '시술 가능 상태, 담당 원장 변경 → 시술대기(원장 변경 요청)', route: 'waiting_change_doc' },
  { id: 'custom', label: '직접 입력', desc: '기타 사유 입력 → 준비중(경고 표시) 복귀', route: 'prep_warn' },
];

export const DEFAULT_SETTINGS = {
  includeReceptionFlow: true,     // 접수·상담 앞단 탭 ON/OFF 토글 (상담실·로비 대기 실시간 추적)
  isHolidayToday: false,          // 토·공휴일 모드 (점심 30분 자동 계산)
  lunchWeekdayMin: 60,            // 평일 기본 점심시간(분)
  lunchHolidayMin: 30,            // 토·공휴일 기본 점심시간(분)
  briefingDurationMin: 3,         // 원장 시술 시작 후 대형 브리핑 자동 닫힘 시간(분)
  targetConsultMin: 15,           // 상담 목표 시간(분)
  defaultAnesthesiaMin: 20,       // 병원 기본 마취 시간(분)
  slaAnesthesiaNeglectMin: 3,     // 마취 만료→콜 초과 허용(분)
  slaCallToStartMin: 5,           // 원장 콜→시술 시작 허용(분)
  slaAftercareHandoverMin: 5,     // 시술 종료→후관리 인계 허용(분)
  slaOuttimeWarnMin: 20,          // 기본 아웃타임 기준(하위호환)
  outtimeAftercareBufferMin: 10,  // 시술 후 마무리·귀가 버퍼(분)
  outtimePointsToMin: 3,          // 예상시간 미입력 시 포인트당 환산 시간(분/P)
  showAdminAnesthesiaStats: true, // 대표원장 전용 마취초과 통계 표시 ON/OFF (수집은 상시 유지)
  enableSedation: false,          // 수면마취 기능 ON/OFF (기본 OFF · OFF 시 신규 등록 및 수면 UI 숨김, 진행중 수면 환자만 안전 유지)
  autoLinkAftercareStart: true,   // 진정·마무리 첫 클릭 시 후관리 시작 시각 자동 기록
  showCombinedCleanseAnestBtn: true, // 세안 확인 + 마취 시작 통합 버튼 표시
  maskTvPatientNames: true,       // TV 현황판 고객명 마스킹 (김*수) 기본 ON
  chartMemoRetentionDays: 30,     // 차팅 메모 보관 기간 (7 | 30 | 90 | 0=수동)
  congestionQueueMinCount: 2,     // 구간 적체 병목 판정 최소 동시 대기 인원(명)
  loadWindowMin: 10,              // 예측 포화도 시간창(분) — 10/30/60 (공식 추후 확정 예정)
  loadWeightIn: 0.5,              // 유입 예정 가중치 (B)
  loadWeightOut: 0.5,             // 퇴실 예정 가중치 (C)
  loadWarnPct: 70,                // 구역 혼잡 경고 기준(%)
  loadDangerPct: 95,              // 구역 포화 경고 기준(%)
  weekdayHours: '10:00 ~ 20:00',  // 평일 기본 근무시간
  weekendHolidayHours: '10:00 ~ 17:00', // 토·공휴일 기본 근무시간
  clinicOpenDays: [1, 2, 3, 4, 5, 6],   // 기본 진료 요일 (월~토)
  reservationsPerStaff: 6,        // 예약자 N명당 추천 총 근무 인원 1명 (최소 5명)
  sounds: {
    desk: true,
    prep: true,
    waiting: true,
    in_progress: false,
    aftercare: true,
    completed: false,
    chat: true,
  },
};

// 1:1 건축 평면도 상담실 1~5 좌표 (좌측 하단)
export const CONSULT_ROOMS = [
  { id: '상담1', name: '상담실 1', svg: { x: 16, y: 314, w: 68, h: 96 } },
  { id: '상담2', name: '상담실 2', svg: { x: 16, y: 414, w: 84, h: 106 } },
  { id: '상담3', name: '상담실 3', svg: { x: 104, y: 414, w: 72, h: 106 } },
  { id: '상담4', name: '상담실 4', svg: { x: 88, y: 314, w: 94, h: 96 } },
  { id: '상담5', name: '상담실 5', svg: { x: 186, y: 314, w: 96, h: 96 } },
];

// 1:1 건축 평면도 좌표(1120×536, 기준 비율 2.09:1) + 방별 고정 기기 (이동식 기기는 시술 콜·시작 시 자동 위치 추적)
export const INITIAL_ROOMS = [
  // 레이저 존: 상단 복도 위 레3 + 중앙 코어 우측 레1~레2 (파란 구역 프레임 내부 정렬)
  { id: '레1', name: '레이저실 1', zone: '레이저실', defaultZone: '레이저실', devices: ['피코토닝', '더마브이'], svg: { x: 560, y: 168, w: 124, h: 113 } },
  { id: '레2', name: '레이저실 2', zone: '레이저실', defaultZone: '레이저실', devices: ['올리지오X', '울쎄라피'], svg: { x: 560, y: 285, w: 124, h: 115 } },
  { id: '레3', name: '레이저실 3', zone: '레이저실', defaultZone: '레이저실', devices: ['젠맥/아포지 제모'], svg: { x: 566, y: 18, w: 118, h: 88 } },
  // 시술 존: 중앙 코어 좌측 수직 3실 (인디고 구역 프레임 내부 정렬)
  { id: '시1', name: '시술실 1', zone: '시술실', defaultZone: '시술실', devices: ['필러·부스터 세트'], svg: { x: 386, y: 168, w: 128, h: 74 } },
  { id: '시2', name: '시술실 2', zone: '시술실', defaultZone: '시술실', devices: ['보톡스·스킨부스터'], svg: { x: 386, y: 246, w: 128, h: 74 } },
  { id: '시3', name: '시술실 3', zone: '시술실', defaultZone: '시술실', devices: ['수면 모니터링'], svg: { x: 386, y: 324, w: 128, h: 76 } },
  // 피부 관리실 #1 (우측 상단 6베드: 상단 관1~관3 / 복도 / 하단 관4~관6)
  { id: '관1', name: '관리실 1-1', zone: '관리실', defaultZone: '관리실', devices: ['LDM'], svg: { x: 720, y: 20, w: 124, h: 90 } },
  { id: '관2', name: '관리실 1-2', zone: '관리실', defaultZone: '관리실', devices: ['크라이오'], svg: { x: 848, y: 20, w: 124, h: 90 } },
  { id: '관3', name: '관리실 1-3', zone: '관리실', defaultZone: '관리실', devices: ['아쿠아필'], svg: { x: 976, y: 20, w: 124, h: 90 } },
  { id: '관4', name: '관리실 1-4', zone: '관리실', defaultZone: '관리실', devices: ['소노/이온토'], svg: { x: 720, y: 150, w: 124, h: 90 } },
  { id: '관5', name: '관리실 1-5', zone: '관리실', defaultZone: '관리실', devices: ['LDM'], svg: { x: 848, y: 150, w: 124, h: 90 } },
  { id: '관6', name: '관리실 1-6', zone: '관리실', defaultZone: '관리실', devices: [], svg: { x: 976, y: 150, w: 124, h: 90 } },
  // 피부 관리실 #2 (우측 하단 6베드: 상단 관7~관9 / 복도 / 하단 관10~관12)
  { id: '관7', name: '관리실 2-1', zone: '관리실', defaultZone: '관리실', devices: ['크라이오'], svg: { x: 720, y: 260, w: 124, h: 86 } },
  { id: '관8', name: '관리실 2-2', zone: '관리실', defaultZone: '관리실', devices: ['아쿠아필'], svg: { x: 848, y: 260, w: 124, h: 86 } },
  { id: '관9', name: '관리실 2-3', zone: '관리실', defaultZone: '관리실', devices: [], svg: { x: 976, y: 260, w: 124, h: 86 } },
  { id: '관10', name: '관리실 2-4', zone: '관리실', defaultZone: '관리실', devices: ['소노/이온토'], svg: { x: 720, y: 382, w: 124, h: 86 } },
  { id: '관11', name: '관리실 2-5', zone: '관리실', defaultZone: '관리실', devices: [], svg: { x: 848, y: 382, w: 124, h: 86 } },
  { id: '관12', name: '관리실 2-6', zone: '관리실', defaultZone: '관리실', devices: [], svg: { x: 976, y: 382, w: 124, h: 86 } },
];

// 실물 기기(장비) 마스터 — 고정 기기 + 이동식 기기(기본 거치 위치 homeLocation + 반납 정책 returnPolicy: 'return_home' | 'stay_last')
export const INITIAL_DEVICES = [
  { id: 'dev-pico-1', name: '피코슈어 프로 1호기', shortName: '피코슈어', mobility: 'fixed', roomId: '레1', homeLocation: '레1', returnPolicy: 'return_home', moveRange: '', catalogIds: ['laser-toning'], status: 'ok' },
  { id: 'dev-oligio-1', name: '올리지오X 1호기', shortName: '올리지오X', mobility: 'fixed', roomId: '레2', homeLocation: '레2', returnPolicy: 'return_home', moveRange: '', catalogIds: ['lifting-oligio'], status: 'ok' },
  { id: 'dev-ulthera-1', name: '울쎄라피 프라임 1호기', shortName: '울쎄라피', mobility: 'fixed', roomId: '레2', homeLocation: '레2', returnPolicy: 'return_home', moveRange: '', catalogIds: ['lifting-ulthera'], status: 'ok' },
  { id: 'dev-hair-1', name: '젠맥/아포지 제모 1호기', shortName: '제모', mobility: 'fixed', roomId: '레3', homeLocation: '레3', returnPolicy: 'return_home', moveRange: '', catalogIds: ['hair-removal'], status: 'ok' },
  { id: 'dev-onda-1', name: '온다 리프팅 1호기', shortName: '온다', mobility: 'mobile', roomId: '레2', homeLocation: '직원 준비실', returnPolicy: 'return_home', moveRange: '레1 ↔ 레3', catalogIds: ['lifting-onda'], status: 'ok' },
  { id: 'dev-shrink-1', name: '슈링크유니버스 1호기', shortName: '슈링크', mobility: 'mobile', roomId: '레3', homeLocation: '레3', returnPolicy: 'return_home', moveRange: '레1 ↔ 시3', catalogIds: ['lifting-shrink'], status: 'ok' },
];

// flowOrder: 10(무마취 레이저) → 20(마취필요 리프팅/부스터/필러) → 30(보톡스/제모) → 40(피부관리·진정)
// price: 현장 가격 안내 기능 시연용 가상 예시 금액(원)
export const INITIAL_PROCEDURE_CATALOG = [
  {
    id: 'laser-toning',
    category: '색소 · 혈관 레이저',
    name: '피코토닝 / 듀얼토닝',
    part: '관리',
    targetZone: '레이저실',
    flowOrder: 10,
    expectedMin: 10,
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: true,
    precautionKey: 'pigment',
    options: [
      { id: 'lt-pico', label: '피코토닝', points: 3, price: 69000 },
      { id: 'lt-dual', label: '듀얼토닝', points: 5, price: 119000 },
      { id: 'lt-derma', label: '더마브이/클라리티', points: 7, price: 169000 },
    ],
  },
  {
    id: 'lifting-onda',
    category: '리프팅 · 레이저',
    name: '온다 리프팅',
    part: '관리',
    targetZone: '레이저실',
    flowOrder: 12,
    expectedMin: 15,
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: true,
    precautionKey: 'onda',
    options: [
      { id: 'od-4', label: '4만줄', points: 3, price: 290000 },
      { id: 'od-5', label: '5만줄', points: 5, price: 360000 },
      { id: 'od-b10', label: '바디 10만줄', points: 7, price: 590000 },
    ],
  },
  {
    id: 'lifting-ulthera',
    category: '리프팅 · 레이저',
    name: '울쎄라피 프라임',
    part: '관리',
    targetZone: '레이저실',
    flowOrder: 20,
    expectedMin: 25,
    needsDoctor: true,
    defaultAnesthesiaMin: 30,
    needsCleansing: true,
    precautionKey: 'hifu',
    options: [
      { id: 'ul-300', label: '300샷', points: 3, price: 890000 },
      { id: 'ul-600', label: '600샷', points: 5, price: 1650000 },
    ],
  },
  {
    id: 'lifting-shrink',
    category: '리프팅 · 레이저',
    name: '슈링크유니버스',
    part: '관리',
    targetZone: '레이저실',
    flowOrder: 21,
    expectedMin: 15,
    needsDoctor: true,
    defaultAnesthesiaMin: 15,
    needsCleansing: true,
    precautionKey: 'hifu',
    options: [
      { id: 'sh-300', label: '300샷', points: 3, price: 110000 },
      { id: 'sh-500', label: '500샷', points: 5, price: 175000 },
      { id: 'sh-600', label: '600샷', points: 7, price: 205000 },
    ],
  },
  {
    id: 'lifting-oligio',
    category: '리프팅 · 레이저',
    name: '올리지오X',
    part: '관리',
    targetZone: '레이저실',
    flowOrder: 22,
    expectedMin: 20,
    needsDoctor: true,
    defaultAnesthesiaMin: 20,
    needsCleansing: true,
    precautionKey: 'rf',
    options: [
      { id: 'ol-300', label: '300샷', points: 3, price: 450000 },
      { id: 'ol-600', label: '600샷', points: 5, price: 820000 },
    ],
  },
  {
    id: 'booster-rejuran',
    category: '스킨부스터',
    name: '리쥬란힐러',
    part: '간호',
    targetZone: '시술실',
    flowOrder: 25,
    expectedMin: 12,
    needsDoctor: true,
    defaultAnesthesiaMin: 25,
    needsCleansing: true,
    precautionKey: 'skin-injection',
    options: [
      { id: 'rj-2', label: '2cc', points: 3, price: 250000 },
      { id: 'rj-4', label: '4cc', points: 5, price: 460000 },
    ],
  },
  {
    id: 'booster-re2o',
    category: '스킨부스터',
    name: '엘라비에 리투오 / 셀르디엠',
    part: '간호',
    targetZone: '시술실',
    flowOrder: 26,
    expectedMin: 15,
    needsDoctor: true,
    defaultAnesthesiaMin: 25,
    needsCleansing: true,
    precautionKey: 're2o',
    options: [
      { id: 'r2-1', label: '1실린지', points: 3, price: 320000 },
      { id: 'r2-2', label: '2실린지', points: 5, price: 590000 },
    ],
  },
  {
    id: 'filler-belotero',
    category: '쁘띠 · 필러',
    name: '벨로테로 필러',
    part: '간호',
    targetZone: '시술실',
    flowOrder: 28,
    expectedMin: 20,
    needsDoctor: true,
    defaultAnesthesiaMin: 20,
    needsCleansing: true,
    precautionKey: 'filler',
    options: [
      { id: 'fb-1', label: '1cc', points: 3, price: 290000 },
      { id: 'fb-2', label: '2cc', points: 5, price: 550000 },
      { id: 'fb-3', label: '3cc', points: 7, price: 790000 },
    ],
  },
  {
    id: 'botox-wrinkle',
    category: '쁘띠 · 보톡스',
    name: '주름보톡스 (국산/코어/제오민)',
    part: '간호',
    targetZone: '시술실',
    flowOrder: 30,
    expectedMin: 5,
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: false,
    precautionKey: 'botox',
    options: [
      { id: 'bw-1', label: '1부위', points: 3, price: 25000 },
      { id: 'bw-2', label: '2부위', points: 5, price: 45000 },
      { id: 'bw-3', label: '3부위', points: 7, price: 65000 },
      { id: 'bw-4', label: '4부위', points: 9, price: 85000 },
      { id: 'bw-5', label: '5부위', points: 11, price: 105000 },
    ],
  },
  {
    id: 'botox-jaw',
    category: '쁘띠 · 보톡스',
    name: '턱보톡스 (국산/코어/제오민)',
    part: '간호',
    targetZone: '시술실',
    flowOrder: 31,
    expectedMin: 5,
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: false,
    precautionKey: 'botox',
    options: [
      { id: 'bj-50', label: '50u', points: 3, price: 39000 },
      { id: 'bj-100', label: '100u', points: 5, price: 75000 },
    ],
  },
  {
    id: 'hair-removal',
    category: '제모',
    name: '젠맥 / 아포지 제모',
    part: '간호',
    targetZone: '레이저실',
    flowOrder: 32,
    expectedMin: 10,
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: false,
    precautionKey: 'hair',
    options: [
      { id: 'hr-arm', label: '겨드랑이/인중', points: 3, price: 19000 },
      { id: 'hr-face', label: '남자 인중+턱', points: 5, price: 49000 },
      { id: 'hr-braz', label: '브라질리언+항문', points: 7, price: 99000 },
    ],
  },
  {
    id: 'skincare',
    category: '피부관리 (관리팀 단독)',
    name: '피부관리',
    part: '관리',
    targetZone: '관리실',
    flowOrder: 40,
    expectedMin: 20,
    needsDoctor: false,
    defaultAnesthesiaMin: 0,
    needsCleansing: true,
    precautionKey: 'basic-care',
    options: [
      { id: 'sc-aqua', label: '아쿠아필', points: 1, price: 45000 },
      { id: 'sc-ldm', label: 'LDM', points: 1, price: 59000 },
      { id: 'sc-cryo', label: '크라이오', points: 1, price: 39000 },
      { id: 'sc-lala', label: '라라필', points: 1, price: 69000, precautionKey: 'lala' },
      { id: 'sc-model', label: '모델링팩', points: 1, price: 25000 },
      { id: 'sc-vit', label: '비타민/소노', points: 1, price: 45000 },
    ],
  },
];

export const PRECAUTIONS = {
  rf: { title: '고주파 리프팅 (인모드·올리지오·써마지)', body: '열감 유지를 위해 1주간 찬물 세수·차가운 팩 피함 / 1주간 사우나·음주·격한 운동 금지 / 자외선 차단제 도포' },
  hifu: { title: '초음파 리프팅 (울쎄라·슈링크)', body: '열감 유지를 위해 1주간 찬물 세수·냉팩 피함 / 마사지·강한 자극 금지 / 사우나·땀 나는 운동 주의' },
  onda: { title: '온다 리프팅', body: '홍조·열감 3~4일 지속 가능 / 3~7일 사우나·격한 운동 피함 / 호호바 오일 알레르기 시 트러블 가능' },
  botox: { title: '보톡스', body: '2~3일간 술·담배·사우나·입욕 삼가 / 시술 부위 경락·마사지 및 과도한 근육 움직임 최소화' },
  filler: { title: '필러', body: '2~3일간 술·담배·사우나·마사지 금지 / 시술 부위 압력 주의 / 통증 심화·피부색 변화 시 즉시 문의' },
  'skin-injection': { title: '피부주사 (물광·리쥬란·레디어스)', body: '엠보싱 2~3일 내 자연 소실 / 2~3일간 흡연·음주·사우나·수영장·압박 삼가' },
  re2o: { title: '셀르디엠 · 리투오', body: '2~3일 울퉁불퉁함 정상 / 음주·흡연·사우나·강한 압박 삼가 / 건조 시 보습 관리 / 알레르기 홍반 시 문의' },
  pigment: { title: '색소 레이저 (토닝·더마브이·클라리티)', body: '자외선 차단제·보습 필수 / 딱지 5~7일 자연 탈락(문지름 금지) / 사우나·각질제거 1주 삼가' },
  'basic-care': { title: '기본 피부관리', body: '1주간 사우나·스크럽·각질제거 금지 / 자외선 차단제·보습 충분히 / 각질 자연 탈락 유도' },
  lala: { title: '라라필', body: '관리 후 최소 8시간 세안 피함 / 1주일간 비타민 앰플 금지 / 충분한 보습 및 자외선 차단' },
  hair: { title: '레이저 제모', body: '4~6주 간격 권장 / 가벼운 샤워 당일 가능 / 털 뽑지 말고 면도 / 찜질방·사우나 자극 피함' },
};

export const INITIAL_DOCTORS = [
  { id: 'doc-1', name: '원장 A', online: true, lunchPlanStart: '12:00', lunchPlanEnd: '13:00', onActualLunch: false, lunchActualStart: '12:05', lunchActualEnd: '13:05' },
  { id: 'doc-2', name: '원장 B', online: true, lunchPlanStart: '13:00', lunchPlanEnd: '14:00', onActualLunch: true, lunchActualStart: '13:15', lunchActualEnd: '' },
  { id: 'doc-3', name: '원장 C', online: true, lunchPlanStart: '14:00', lunchPlanEnd: '15:00', onActualLunch: false, lunchActualStart: '', lunchActualEnd: '' },
  { id: 'doc-4', name: '원장 D', online: true, lunchPlanStart: '13:00', lunchPlanEnd: '14:00', onActualLunch: false, lunchActualStart: '', lunchActualEnd: '' },
  { id: 'doc-5', name: '원장 E', online: true, lunchPlanStart: '12:00', lunchPlanEnd: '13:00', onActualLunch: false, lunchActualStart: '12:00', lunchActualEnd: '13:00' },
];

// workDays: 0=일, 1=월, 2=화, 3=수, 4=목, 5=금, 6=토
export const INITIAL_STAFF_LEAVE = [
  { id: 'st-1', name: '원장 A', role: '원장', bday: '12-30', joined: '2025-01-01', type: '주 5일', workDays: [1, 2, 3, 4, 5], isRotating: false, scheduleMemo: '토요일 격주 출근', granted: 15, used: 0 },
  { id: 'st-2', name: '원장 B', role: '원장', bday: '02-02', joined: '2025-02-01', type: '주 5일', workDays: [2, 3, 4, 5, 6], isRotating: false, scheduleMemo: '월 고정 휴무', granted: 15, used: 1 },
  { id: 'st-3', name: '원장 C', role: '원장', bday: '03-03', joined: '2025-03-01', type: '스케줄 근무', workDays: [1, 3, 4, 5, 6], isRotating: true, scheduleMemo: '월별 교대(경영대시보드 기준)', granted: 15, used: 2 },
  { id: 'st-4', name: '실장 1', role: '상담실장', bday: '01-07', joined: '2025-04-01', type: '주 5일', workDays: [1, 2, 4, 5, 6], isRotating: false, scheduleMemo: '수 고정 휴무', granted: 15, used: 3 },
  { id: 'st-5', name: '실장 2', role: '상담실장', bday: '05-05', joined: '2025-05-01', type: '주 5일', workDays: [1, 2, 3, 4, 5], isRotating: false, scheduleMemo: '평일 고정', granted: 15, used: 4 },
  { id: 'st-6', name: '코디 1', role: '코디팀', bday: '06-06', joined: '2025-06-01', type: '스케줄 근무', workDays: [1, 2, 3, 5, 6], isRotating: true, scheduleMemo: '오픈/마감 주간 교대', granted: 15, used: 0 },
  { id: 'st-7', name: '코디 2', role: '코디팀', bday: '01-15', joined: '2025-07-01', type: '주 5일', workDays: [1, 3, 4, 5, 6], isRotating: false, scheduleMemo: '오전 고정 · 화 휴무', granted: 15, used: 1 },
  { id: 'st-8', name: '간호 1', role: '간호팀', bday: '08-08', joined: '2025-08-01', type: '주 5일', workDays: [1, 2, 4, 5, 6], isRotating: false, scheduleMemo: '시술실 전담 · 수 휴무', granted: 15, used: 2 },
  { id: 'st-9', name: '간호 2', role: '간호팀', bday: '09-09', joined: '2025-09-01', type: '단축 근무', workDays: [1, 2, 4, 5], isRotating: false, scheduleMemo: '주 4일 단축(육아기)', granted: 15, used: 3 },
  { id: 'st-10', name: '관리 1', role: '관리팀', bday: '10-10', joined: '2025-10-01', type: '주 5일', workDays: [1, 2, 3, 5, 6], isRotating: false, scheduleMemo: '관리실 메인 · 목 휴무', granted: 15, used: 4 },
  { id: 'st-11', name: '관리 2', role: '관리팀', bday: '01-21', joined: '2025-11-01', type: '스케줄 근무', workDays: [2, 3, 4, 5, 6], isRotating: true, scheduleMemo: '주 5일 로테이션', granted: 15, used: 0 },
];

export const BASE_SIM_MINUTES = 13 * 60 + 30; // 13:30

export function createInitialCards() {
  return [
    // 0) 접수·상담 — 상담4 진행중(20분 경과 · 상담 병목 시연), 상담1 진행중(8분), 로비 상담대기 1명
    {
      id: 'c-1001', chartNo: '1001', name: '고객 1001', tags: ['★'],
      stage: 'reception',
      consultRoom: '상담4', counselorName: '실장 1',
      requestNote: '울쎄라·보톡스 패키지 상세 상담 중 (예시)',
      outTime: '15:30', designatedDoctorId: '', lastDoctorId: '',
      location: '', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: false, medReady: false, consentSigned: false },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1001-1', catalogId: 'lifting-ulthera', optionId: 'ul-300', name: '울쎄라피 프라임', optionLabel: '300샷', part: '관리', targetZone: '레이저실', flowOrder: 20, expectedMin: 25, points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'unprepared', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1001-2', catalogId: 'botox-jaw', optionId: 'bj-50', name: '턱보톡스 (국산/코어/제오민)', optionLabel: '50u', part: '간호', targetZone: '시술실', flowOrder: 31, expectedMin: 5, points: 3, needsDoctor: true, sleep: false, memo: '', status: 'unprepared', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 780, arrivedMin: 783, consultStartMin: 790, registeredMin: null },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },
    {
      id: 'c-1017', chartNo: '1017', name: '고객 1017', tags: [],
      stage: 'reception',
      consultRoom: '상담1', counselorName: '실장 2',
      requestNote: '재상담 · 보톡스 부위 확인 (예시)',
      outTime: '', designatedDoctorId: '', lastDoctorId: '',
      location: '', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: false, medReady: false, consentSigned: false },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1017-1', catalogId: 'botox-wrinkle', optionId: 'bw-2', name: '주름보톡스 (국산/코어/제오민)', optionLabel: '2부위', part: '간호', targetZone: '시술실', flowOrder: 30, expectedMin: 5, points: 5, needsDoctor: true, sleep: false, memo: '', status: 'unprepared', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 790, arrivedMin: 796, consultStartMin: 802, registeredMin: null },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },
    {
      id: 'c-1016', chartNo: '1016', name: '고객 1016', tags: [],
      stage: 'reception',
      consultRoom: '', counselorName: '',
      requestNote: '초진 접수 완료 · 로비 상담 대기 중 (예시)',
      outTime: '', designatedDoctorId: '', lastDoctorId: '',
      location: '', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: false, medReady: false, consentSigned: false },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [],
      registrar: '코디 1',
      timestamps: { reservedMin: 800, arrivedMin: 801, consultStartMin: null, registeredMin: null },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 1) 업무방
    {
      id: 'c-1002', chartNo: '1002', name: '고객 1002', tags: [],
      stage: 'desk',
      requestNote: '순한 세안제 요청 (예시)',
      outTime: '15:00', designatedDoctorId: '', lastDoctorId: '',
      location: '', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: false, medReady: false, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1002-1', catalogId: 'laser-toning', optionId: 'lt-pico', name: '피코토닝 / 듀얼토닝', optionLabel: '피코토닝', part: '관리', targetZone: '레이저실', flowOrder: 10, expectedMin: 10, points: 3, needsDoctor: true, sleep: false, memo: '무마취 선시술', status: 'unprepared', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1002-2', catalogId: 'botox-wrinkle', optionId: 'bw-2', name: '주름보톡스 (국산/코어/제오민)', optionLabel: '2부위', part: '간호', targetZone: '시술실', flowOrder: 30, expectedMin: 5, points: 5, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'unprepared', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 780, arrivedMin: 782, consultStartMin: 790, registeredMin: 804 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 2) 준비중 — 마취 만료 +6분 방치 + 주사 마취 추가 (간호팀 콜 대기 최우선 밴드 시연!)
    {
      id: 'c-1003', chartNo: '1003', name: '고객 1003', tags: ['★'],
      stage: 'active',
      requestNote: '통증 민감 · 14:30 퇴실 희망 (예시)',
      outTime: '14:30', designatedDoctorId: 'doc-1', lastDoctorId: '',
      location: '시1', nurseMemo: '리투오 세팅 완료, 주사 마취 준비됨', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: true, durationMin: 20, startMin: 784, endPointMin: null, expiredAlerted: true, area: '양볼·이마', injection: true },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1003-1', catalogId: 'booster-re2o', optionId: 'r2-1', name: '엘라비에 리투오 / 셀르디엠', optionLabel: '1실린지', part: '간호', targetZone: '시술실', flowOrder: 26, expectedMin: 15, points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'anesthesia', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1003-2', catalogId: 'botox-jaw', optionId: 'bj-50', name: '턱보톡스 (국산/코어/제오민)', optionLabel: '50u', part: '간호', targetZone: '시술실', flowOrder: 31, expectedMin: 5, points: 3, needsDoctor: true, sleep: false, memo: '', status: 'prep', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 750, arrivedMin: 752, consultStartMin: 760, registeredMin: 774, cleansedMin: 780, prepStartMin: 780 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 3) 복합 다단계 시술 (1번 토닝 완료 → 2번 리쥬란 마취중(8분 남음) → 3번 크라이오 준비중)
    {
      id: 'c-1004', chartNo: '1004', name: '고객 1004', tags: [],
      stage: 'active',
      requestNote: '담요 요청 · 토닝 후 마취 (예시)',
      outTime: '', designatedDoctorId: 'doc-3', lastDoctorId: 'doc-3',
      location: '관4', nurseMemo: '약물 준비 중', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: false, consentSigned: true },
      anesthesia: { active: true, durationMin: 20, startMin: 798, endPointMin: null, expiredAlerted: false, area: '풀페이스', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1004-0', catalogId: 'laser-toning', optionId: 'lt-pico', name: '피코토닝 / 듀얼토닝', optionLabel: '피코토닝', part: '관리', targetZone: '레이저실', flowOrder: 10, expectedMin: 10, points: 3, needsDoctor: true, sleep: false, memo: '', status: 'completed', doctorId: 'doc-3', calledMin: 785, startMin: 788, endMin: 796, holdReason: '', holdUrgent: false },
        { uid: 'p-1004-1', catalogId: 'booster-rejuran', optionId: 'rj-2', name: '리쥬란힐러', optionLabel: '2cc', part: '간호', targetZone: '시술실', flowOrder: 25, expectedMin: 12, points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'anesthesia', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1004-2', catalogId: 'skincare', optionId: 'sc-cryo', name: '피부관리', optionLabel: '크라이오', part: '관리', targetZone: '관리실', flowOrder: 40, expectedMin: 15, points: 1, needsDoctor: false, sleep: false, memo: '진정 마무리', status: 'prep', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 760, arrivedMin: 765, consultStartMin: 772, registeredMin: 780, cleansedMin: 783, prepStartMin: 783 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 4) 준비중 — 관리 단독 (라라필)
    {
      id: 'c-1005', chartNo: '1005', name: '고객 1005', tags: [],
      stage: 'active',
      requestNote: '',
      outTime: '', designatedDoctorId: '', lastDoctorId: '',
      location: '관3', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1005-1', catalogId: 'skincare', optionId: 'sc-lala', name: '피부관리', optionLabel: '라라필', part: '관리', targetZone: '관리실', flowOrder: 40, expectedMin: 20, points: 1, needsDoctor: false, sleep: false, memo: '예시 메모', status: 'prep', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 780, arrivedMin: 785, consultStartMin: 792, registeredMin: 798, cleansedMin: 803, prepStartMin: 803 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 5) 시술대기 — 원장 A 지정 콜 (+7분 지연, 마취 완료 후 7분 경과 지속 표시!)
    {
      id: 'c-1006', chartNo: '1006', name: '고객 1006', tags: ['★'],
      stage: 'active',
      requestNote: '원장 A 지정 · 통화 후 진행 희망 (예시)',
      outTime: '14:15', designatedDoctorId: 'doc-1', lastDoctorId: '',
      location: '레3', nurseMemo: '초음파 겔 도포 완료', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 15, startMin: 780, endPointMin: 803, expiredAlerted: true, area: '턱선·볼', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1006-1', catalogId: 'lifting-shrink', optionId: 'sh-300', name: '슈링크유니버스', optionLabel: '300샷', part: '관리', targetZone: '레이저실', flowOrder: 21, expectedMin: 15, points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'waiting', doctorId: '', calledMin: 803, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1006-2', catalogId: 'botox-wrinkle', optionId: 'bw-3', name: '주름보톡스 (국산/코어/제오민)', optionLabel: '3부위', part: '간호', targetZone: '시술실', flowOrder: 30, expectedMin: 5, points: 7, needsDoctor: true, sleep: false, memo: '슈링크와 함께 진행 가능', status: 'waiting', doctorId: '', calledMin: 803, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 740, arrivedMin: 745, consultStartMin: 752, registeredMin: 765, cleansedMin: 774, prepStartMin: 774, calledMin: 803 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 5-2) 시술대기 — 원장 C 지정 콜 (타 원장 경고 시연!)
    {
      id: 'c-1015', chartNo: '1015', name: '고객 1015', tags: [],
      stage: 'active',
      requestNote: '원장 C 지정 시술 (예시)',
      outTime: '', designatedDoctorId: 'doc-3', lastDoctorId: '',
      location: '레1', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1015-1', catalogId: 'lifting-onda', optionId: 'od-4', name: '온다 리프팅', optionLabel: '4만줄', part: '관리', targetZone: '레이저실', flowOrder: 12, expectedMin: 15, points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'waiting', doctorId: '', calledMin: 804, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 770, arrivedMin: 773, consultStartMin: 782, registeredMin: 794, cleansedMin: 799, prepStartMin: 799, calledMin: 804 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 6) 진행중 — 원장 A 시술중 (마취 완료 후 16분 경과 + 주사마취 표시!)
    {
      id: 'c-1007', chartNo: '1007', name: '고객 1007', tags: [],
      stage: 'active',
      requestNote: '설명 천천히 요청 · 통증 민감 (예시)',
      outTime: '', designatedDoctorId: 'doc-1', lastDoctorId: 'doc-1',
      location: '레2', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 770, endPointMin: 794, expiredAlerted: false, area: '풀페이스', injection: true },
      prescriptionStatus: 'none', prescriptionDoctorId: '',
      chartMemo: '온다 4만줄 후 올리지오X 300샷 연속 진행 중',
      procedures: [
        { uid: 'p-1007-0', catalogId: 'lifting-onda', optionId: 'od-4', name: '온다 리프팅', optionLabel: '4만줄', part: '관리', targetZone: '레이저실', flowOrder: 12, expectedMin: 15, points: 3, needsDoctor: true, sleep: false, memo: '1차 온다 후 올리지오 연속', status: 'in_progress', doctorId: 'doc-1', bundleStartId: 'bs-seed-1007', calledMin: 794, startMin: 802, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1007-1', catalogId: 'lifting-oligio', optionId: 'ol-300', name: '올리지오X', optionLabel: '300샷', part: '관리', targetZone: '레이저실', flowOrder: 22, expectedMin: 20, points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'in_progress', doctorId: 'doc-1', bundleStartId: 'bs-seed-1007', calledMin: 794, startMin: 802, endMin: null, holdReason: '', holdUrgent: false },
        { uid: 'p-1007-2', catalogId: 'skincare', optionId: 'sc-model', name: '피부관리', optionLabel: '모델링팩', part: '관리', targetZone: '관리실', flowOrder: 40, expectedMin: 15, points: 1, needsDoctor: false, sleep: false, memo: '리프팅 후 진정', status: 'prep', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 730, arrivedMin: 735, consultStartMin: 745, registeredMin: 760, cleansedMin: 766, prepStartMin: 766, calledMin: 794, procStartMin: 802 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 7) 후관리 — 약 처방 미입력(needed) 양방향 락 + 차팅 수정 가능 시연!
    {
      id: 'c-1008', chartNo: '1008', name: '고객 1008', tags: [],
      stage: 'aftercare',
      requestNote: '예방약 처방전 필요 · 영수증 요청 (예시)',
      outTime: '14:00', designatedDoctorId: 'doc-1', lastDoctorId: 'doc-1',
      location: '관2', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 740, endPointMin: 767, expiredAlerted: true, area: '팔자·앞볼', injection: false },
      prescriptionStatus: 'needed',
      prescriptionDoctorId: 'doc-1',
      chartMemo: '필러 2cc 진행 완료, 예방약 처방 필요 (세부 차팅 작성 대기)',
      procedures: [
        { uid: 'p-1008-1', catalogId: 'filler-belotero', optionId: 'fb-2', name: '벨로테로 필러', optionLabel: '2cc', part: '간호', targetZone: '시술실', flowOrder: 28, expectedMin: 20, points: 5, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'completed', doctorId: 'doc-1', calledMin: 767, startMin: 774, endMin: 796, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 710, arrivedMin: 714, consultStartMin: 722, registeredMin: 734, cleansedMin: 738, prepStartMin: 738, calledMin: 767, procStartMin: 774, procEndMin: 796, allProcEndMin: 796, aftercareStartMin: null },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: true },
    },

    // 8~12) 당일 완료 케이스
    {
      id: 'c-1009', chartNo: '1009', name: '고객 1009', tags: ['★'],
      stage: 'completed',
      requestNote: '주차 등록 요청 (예시)',
      outTime: '11:30', designatedDoctorId: 'doc-1', lastDoctorId: 'doc-1',
      location: '레1', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 30, startMin: 615, endPointMin: 653, expiredAlerted: true, area: '풀페이스', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '울쎄라 600샷 완료',
      procedures: [
        { uid: 'p-1009-1', catalogId: 'lifting-ulthera', optionId: 'ul-600', name: '울쎄라피 프라임', optionLabel: '600샷', part: '관리', targetZone: '레이저실', flowOrder: 20, expectedMin: 25, points: 5, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'completed', doctorId: 'doc-1', calledMin: 653, startMin: 659, endMin: 686, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 590, arrivedMin: 592, consultStartMin: 598, registeredMin: 608, cleansedMin: 613, prepStartMin: 613, calledMin: 653, procStartMin: 659, procEndMin: 686, allProcEndMin: 686, aftercareStartMin: 690, completedMin: 702 },
      completedMemo: '예시 완료 메모',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1010', chartNo: '1010', name: '고객 1010', tags: [],
      stage: 'completed',
      requestNote: '다음 예약 문의 (예시)',
      outTime: '12:20', designatedDoctorId: 'doc-5', lastDoctorId: 'doc-5',
      location: '시2', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1010-1', catalogId: 'lifting-onda', optionId: 'od-5', name: '온다 리프팅', optionLabel: '5만줄', part: '관리', targetZone: '레이저실', flowOrder: 12, expectedMin: 15, points: 5, needsDoctor: true, sleep: false, memo: '', status: 'completed', doctorId: 'doc-5', calledMin: 706, startMin: 710, endMin: 726, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 670, arrivedMin: 673, consultStartMin: 680, registeredMin: 695, cleansedMin: 700, prepStartMin: 700, calledMin: 706, procStartMin: 710, procEndMin: 726, allProcEndMin: 726, aftercareStartMin: 729, completedMin: 736 },
      completedMemo: '',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1011', chartNo: '1011', name: '고객 1011', tags: [],
      stage: 'completed',
      requestNote: '',
      outTime: '12:50', designatedDoctorId: 'doc-2', lastDoctorId: 'doc-2',
      location: '레3', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 685, endPointMin: 716, expiredAlerted: true, area: '양볼', injection: false },
      prescriptionStatus: 'dispensed', prescriptionDoctorId: 'doc-2', chartMemo: '',
      procedures: [
        { uid: 'p-1011-1', catalogId: 'laser-toning', optionId: 'lt-dual', name: '피코토닝 / 듀얼토닝', optionLabel: '듀얼토닝', part: '관리', targetZone: '레이저실', flowOrder: 10, expectedMin: 10, points: 5, needsDoctor: true, sleep: false, memo: '', status: 'completed', doctorId: 'doc-2', calledMin: 716, startMin: 727, endMin: 737, holdReason: '', holdUrgent: false },
        { uid: 'p-1011-2', catalogId: 'botox-wrinkle', optionId: 'bw-3', name: '주름보톡스 (국산/코어/제오민)', optionLabel: '3부위', part: '간호', targetZone: '시술실', flowOrder: 30, expectedMin: 5, points: 7, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'completed', doctorId: 'doc-2', calledMin: 737, startMin: 738, endMin: 744, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 660, arrivedMin: 662, consultStartMin: 670, registeredMin: 678, cleansedMin: 683, prepStartMin: 683, calledMin: 716, procStartMin: 727, procEndMin: 744, allProcEndMin: 744, aftercareStartMin: 751, completedMin: 760 },
      completedMemo: '',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1012', chartNo: '1012', name: '고객 1012', tags: [],
      stage: 'completed',
      requestNote: '동행인 있음 (예시)',
      outTime: '12:40', designatedDoctorId: 'doc-4', lastDoctorId: 'doc-4',
      location: '시1', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 725, endPointMin: 752, expiredAlerted: true, area: '볼·눈밑', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1012-1', catalogId: 'booster-rejuran', optionId: 'rj-2', name: '리쥬란힐러', optionLabel: '2cc', part: '간호', targetZone: '시술실', flowOrder: 25, expectedMin: 12, points: 3, needsDoctor: true, sleep: false, memo: '', status: 'completed', doctorId: 'doc-4', calledMin: 752, startMin: 761, endMin: 772, holdReason: '', holdUrgent: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 720, arrivedMin: 718, consultStartMin: 720, registeredMin: 722, cleansedMin: 724, prepStartMin: 724, calledMin: 752, procStartMin: 761, procEndMin: 772, allProcEndMin: 772, aftercareStartMin: 778, completedMin: 785 },
      completedMemo: '예시 완료 메모',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1013', chartNo: '1013', name: '고객 1013', tags: [],
      stage: 'completed',
      requestNote: '',
      outTime: '', designatedDoctorId: 'doc-3', lastDoctorId: 'doc-3',
      location: '레3', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'dispensed', prescriptionDoctorId: 'doc-3', chartMemo: '',
      procedures: [
        { uid: 'p-1013-1', catalogId: 'hair-removal', optionId: 'hr-braz', name: '젠맥 / 아포지 제모', optionLabel: '브라질리언+항문', part: '간호', targetZone: '레이저실', flowOrder: 32, expectedMin: 10, points: 7, needsDoctor: true, sleep: false, memo: '예시 메모', status: 'completed', doctorId: 'doc-3', calledMin: 738, startMin: 742, endMin: 755, holdReason: '', holdUrgent: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 720, arrivedMin: 722, consultStartMin: 726, registeredMin: 732, cleansedMin: 734, prepStartMin: 734, calledMin: 738, procStartMin: 742, procEndMin: 755, allProcEndMin: 755, aftercareStartMin: 757, completedMin: 762 },
      completedMemo: '예시 완료 메모',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },

    // 13) 취소 1건
    {
      id: 'c-1014', chartNo: '1014', name: '고객 1014', tags: [],
      stage: 'cancelled',
      requestNote: '다른 날로 변경 (예시)',
      outTime: '', designatedDoctorId: '', lastDoctorId: '',
      location: '', nurseMemo: '', postPayPending: false, consultPending: false,
      prepChecks: { cleansed: false, medReady: false, consentSigned: false },
      anesthesia: { active: false, durationMin: 0, startMin: null, endPointMin: null, expiredAlerted: false, area: '', injection: false },
      prescriptionStatus: 'none', prescriptionDoctorId: '', chartMemo: '',
      procedures: [
        { uid: 'p-1014-1', catalogId: 'botox-wrinkle', optionId: 'bw-1', name: '주름보톡스 (국산/코어/제오민)', optionLabel: '1부위', part: '간호', targetZone: '시술실', flowOrder: 30, expectedMin: 5, points: 3, needsDoctor: true, sleep: false, memo: '', status: 'unprepared', doctorId: '', calledMin: null, startMin: null, endMin: null, holdReason: '', holdUrgent: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 660, arrivedMin: 660, registeredMin: 665 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },
  ];
}

export function createInitialChat() {
  return {
    rooms: [
      { id: 'all', name: '지점 전체방' },
      { id: 'nurse-esthetic', name: '간호·관리 협업방' },
      { id: 'desk', name: '데스크·처방 알림방' },
    ],
    activeRoomId: 'all',
    unreadCount: 1,
    messages: [
      {
        id: 'm-1', roomId: 'all', sender: '원장 A', role: '원장', time: '13:16',
        bg: 'blue', text: '고객 1008님 예방약 처방 예정입니다. 잠시 후 VegaS 입력하겠습니다.', replyTo: null,
      },
      {
        id: 'm-2', roomId: 'all', sender: '코디 1', role: '코디팀', time: '13:17',
        bg: 'white', text: '네 확인했습니다! 처방 입력 완료 전까지 귀가 보류해 두겠습니다.',
        replyTo: { msgId: 'm-1', sender: '원장 A', text: '고객 1008님 예방약 처방 예정입니다. 잠시 후 VegaS 입력하겠습니다.' },
      },
      {
        id: 'm-3', roomId: 'all', sender: '관리 1', role: '관리팀', time: '13:24',
        bg: 'green', text: '#1003 고객님 마취 만료됐습니다. 시1 이동·세팅 완료되어 콜 대기 중입니다!', replyTo: null,
      },
    ],
  };
}

// 원내 등록 화장품 마스터 (자유 텍스트 금지, 경영 대시보드 ③ 화장품 목록 동기화 전제)
export const INITIAL_COSMETICS = [
  { id: 'cos-1', name: '재생 크림 50ml (예시)', price: 48000, incentiveRate: 0.1 },
  { id: 'cos-2', name: '저자극 장벽 로션 100ml (예시)', price: 39000, incentiveRate: 0.1 },
  { id: 'cos-3', name: '시술 후 진정 앰플 30ml (예시)', price: 65000, incentiveRate: 0.1 },
  { id: 'cos-4', name: '무기자차 선크림 50ml (예시)', price: 32000, incentiveRate: 0.1 },
  { id: 'cos-5', name: '더마 시트 마스크 1박스 (예시)', price: 42000, incentiveRate: 0.1 },
];

// 직군별 분리 시술·기기 매뉴얼 (문서 단위 분리 전제: manuals/{role}, 고정 ID로 통편집 유실 방지)
// 원장용 매뉴얼 우선 구축(일반화된 교육 예시), 타 직군 파트는 대표원장 추후 입력용 빈 틀 제공
export function createInitialManualsByRole() {
  return {
    원장: {
      version: 1,
      updatedAt: '2026-12-29',
      updatedBy: '대표원장',
      items: [
        { id: 'm-pico', category: '레이저', name: '피코토닝', mobility: 'fixed', roomId: '레1', moveRange: '', params: '1064nm · 8mm · 0.6~0.9 J/cm² · 10Hz (예시)', summary: '기미·색소 기본 토닝. 홍반 확인하며 2~3패스 균일 조사.', caution: '기미 악화 이력 시 저에너지(0.5~0.6) 시작, 눈썹·헤어라인 보호.' },
        { id: 'm-derma', category: '레이저', name: '더마브이 / 클라리티', mobility: 'fixed', roomId: '레1', moveRange: '', params: '532/1064nm · 혈관/홍조 모드 · 쿨링 ON (예시)', summary: '홍조·잡티·혈관 병변 타겟.', caution: '태닝 피부·기미 동반 시 과조사 주의, 쿨링 노즐 간격 확인.' },
        { id: 'm-oligio', category: '리프팅', name: '올리지오X', mobility: 'fixed', roomId: '레2', moveRange: '', params: '레벨 3.0~4.0 · 300~600샷 · G/X 모드 병행 (예시)', summary: '고주파 탄력·타이트닝. 볼패임 부위는 레벨 낮춰 통과.', caution: '접지 패드 밀착 필수, 팁 쿨링 이상·뜨거움 호소 시 즉시 중단.' },
        { id: 'm-ulthera', category: '리프팅', name: '울쎄라피 프라임', mobility: 'fixed', roomId: '레2', moveRange: '', params: '4.5mm SMAS + 3.0mm 진피 · 300~600샷 (예시)', summary: '초음파 영상 확인 후 SMAS층 정확 타겟팅.', caution: '안면신경 주행 부위(측두/하악연) 회피, 겔 충분히 도포.' },
        { id: 'm-shrink', category: '리프팅', name: '슈링크유니버스', mobility: 'mobile', roomId: '', moveRange: '레1 ↔ 시3 이동', params: 'MP/Normal · 4.5/3.0/2.0mm · 0.6~0.9J (예시)', summary: '가성비 초음파 리프팅. 부위별 카트리지 전환.', caution: '볼 꺼짐 부위 깊은 팁 과다 조사 금지.' },
        { id: 'm-onda', category: '리프팅', name: '온다 리프팅', mobility: 'mobile', roomId: '', moveRange: '레1 ↔ 레3 이동', params: '3mm/7mm 핸드피스 · 4만~5만줄 · 쿨링 유지 (예시)', summary: '극초단파(마이크로웨이브) 무마취 리프팅. 오일 도포 후 빠른 러빙.', caution: '호호바 오일 알레르기 확인, 한 지점 정체 시 열감 화상 주의.' },
        { id: 'm-hair', category: '제모', name: '젠맥 / 아포지 제모', mobility: 'fixed', roomId: '레3', moveRange: '', params: '755nm · 18~20mm · 피부톤별 플루언스 조절 (예시)', summary: '부위별 레이저 제모. 쿨링 에어 동시 적용.', caution: '면도 미실시 시 화상 위험(간호팀 면도 확인 필수), 점·문신 회피.' },
        { id: 'm-rejuran', category: '주사·부스터', name: '리쥬란힐러', mobility: 'injectable', roomId: '', moveRange: '시1 ↔ 시2 공통', params: '2~4cc · 진피층 미세 엠보싱 균일 주입 (예시)', summary: 'PN 스킨부스터. 눈가·볼 위주 얕은 진피 주입.', caution: '마취 크림 25분+ 및 제거 후 경과시간 확인, 통증 민감 시 주사 마취 병행.' },
        { id: 'm-re2o', category: '주사·부스터', name: '리투오 / 셀르디엠', mobility: 'injectable', roomId: '', moveRange: '시1 ↔ 시2 공통', params: '1~2실린지 · 희석 프로토콜 준수 (예시)', summary: 'ECM 스킨부스터. 결절 방지를 위한 균일 분산 주입.', caution: '알레르기 병력 문진, 시술 후 2~3일 울퉁불퉁함 사전 안내.' },
        { id: 'm-filler', category: '주사·필러', name: '벨로테로 필러', mobility: 'injectable', roomId: '', moveRange: '시1 ↔ 시2 공통', params: '소프트/밸런스/인텐스 부위별 층 선택 · 캐뉼라 우선 (예시)', summary: '볼륨·주름 교정 필러.', caution: '혈관 주행 부위 아스피레이션·저압 천천히 주입, 블랜칭 즉시 대응.' },
        { id: 'm-botox', category: '주사·보톡스', name: '주름 · 턱 보톡스', mobility: 'injectable', roomId: '', moveRange: '시1 ↔ 시2 공통', params: '주름 부위당 8~12u · 턱 양측 50u (예시)', summary: '표정 주름·교근 축소 보톡스.', caution: '이마 과용량 시 안검하수 주의, 턱 보톡스 교근 경계 촉진 후 주입.' },
      ],
      history: [],
    },
    간호팀: {
      version: 1,
      updatedAt: '2026-12-29',
      updatedBy: '대표원장',
      items: [
        { id: 'mn-1', category: '준비 기본', name: '주사 시술 기본 세팅 (예시 틀)', mobility: 'injectable', roomId: '', moveRange: '시1 ↔ 시2', params: '마취 도포·제거, 동의서·약물·주사기 세팅', summary: '주사 시술 전 기본 세팅 가이드입니다.', caution: '알레르기·복용약·임신 여부 사전 확인.' },
      ],
      history: [],
    },
    관리팀: {
      version: 1,
      updatedAt: '2026-12-29',
      updatedBy: '대표원장',
      items: [
        { id: 'me-1', category: '관리 기본', name: '진정·장비 관리 기본 (예시 틀)', mobility: 'fixed', roomId: '관1', moveRange: '', params: '세안 → 겔/앰플 → LDM·크라이오·모델링', summary: '시술 후 진정·피부관리 기본 가이드입니다.', caution: '열감 리프팅 직후 과도한 냉찜질 주의.' },
      ],
      history: [],
    },
    상담실장: {
      version: 1,
      updatedAt: '2026-12-29',
      updatedBy: '대표원장',
      items: [
        { id: 'mc-1', category: '상담 기본', name: '시술 안내 기본 가이드 (예시 틀)', mobility: 'injectable', roomId: '', moveRange: '상담실 1~4', params: '소요시간·마취 여부·주의사항 사전 고지', summary: '상담 시 안내 체크포인트입니다.', caution: '아웃타임 희망 고객 등록 시 즉시 입력.' },
      ],
      history: [],
    },
    코디팀: {
      version: 1,
      updatedAt: '2026-12-29',
      updatedBy: '대표원장',
      items: [
        { id: 'md-1', category: '데스크 기본', name: '접수·수납·처방 전달 가이드 (예시 틀)', mobility: 'injectable', roomId: '', moveRange: '로비 데스크', params: '접수 확인 → 처방전 잠금 확인 → 주의사항 문자 발송', summary: '데스크 접수·귀가 확인 가이드입니다.', caution: '약 처방 체크 고객은 처방전 전달 전 귀가 금지.' },
      ],
      history: [],
    },
  };
}

export function createInitialPersonalData() {
  return {
    cosmeticSales: [
      { id: 'cs-1', date: '2026-12-29', staffName: '관리 1', staffRole: '관리팀', chartNo: '1009', productId: 'cos-1', nameSnapshot: '재생 크림 50ml (예시)', qty: 1, price: 48000, memo: '울쎄라 후 진정 추천', canceledAt: null, editedBy: '' },
      { id: 'cs-2', date: '2026-12-29', staffName: '간호 1', staffRole: '간호팀', chartNo: '1008', productId: 'cos-3', nameSnapshot: '시술 후 진정 앰플 30ml (예시)', qty: 1, price: 65000, memo: '필러 후 추천', canceledAt: null, editedBy: '' },
    ],
    otRecords: [
      { id: 'ot-1', date: '2026-12-28', staffName: '간호 1', staffRole: '간호팀', startTime: '20:00', endTime: '20:45', minutes: 45, reason: '막차 필러 고객 마무리 및 기구 멸균', status: 'pending', approvedBy: '', rev: 1 },
      { id: 'ot-2', date: '2026-12-29', staffName: '원장 A', staffRole: '원장', startTime: '20:00', endTime: '20:30', minutes: 30, reason: '연말 리프팅 막차 시술 연장', status: 'approved', approvedBy: '대표원장', rev: 1 },
      { id: 'ot-3', date: '2026-12-29', staffName: '관리 1', staffRole: '관리팀', startTime: '20:00', endTime: '20:40', minutes: 40, reason: '후관리 정리 및 장비 소독', status: 'approved', approvedBy: '대표원장', rev: 1 },
    ],
    latenessRecords: [
      { id: 'lt-1', date: '2026-12-29', staffName: '코디 1', staffRole: '코디팀', scheduledTime: '10:00', actualTime: '10:12', minutes: 12, reason: '출근길 교통 정체 (사전 연락)', recordedBy: '코디 1' },
    ],
    auditLogs: [
      { id: 'au-1', at: '2026-12-29 13:10', by: '시스템', entity: '초기화', summary: 'v2.6.0 감사 로그(추가 전용) 활성화' },
    ],
  };
}

// 월별 근무표 생성 헬퍼 (3개월 탐색 지원: 2026-12, 2027-01, 2027-02)
export function generateMonthDays(year, month, staffLeave = INITIAL_STAFF_LEAVE, openDays = [1, 2, 3, 4, 5, 6]) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const holidays = new Set(['2026-12-25', '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08']);
  const holidayNotes = {
    '2026-12-25': '성탄절 단축 진료',
    '2026-12-29': '연말 리프팅 예약 집중',
    '2026-12-31': '연말 마감 · 18시 조기종료 검토',
    '2027-01-01': '신정 단축·휴무 검토',
    '2027-02-06': '설날 연휴',
    '2027-02-07': '설날',
    '2027-02-08': '설날 연휴',
  };
  const sampleReservationsDec = {
    1: 38, 2: 42, 3: 45, 4: 50, 5: 62,
    7: 40, 8: 44, 9: 46, 10: 48, 11: 54, 12: 68,
    14: 41, 15: 43, 16: 49, 17: 51, 18: 56, 19: 72,
    21: 42, 22: 47, 23: 52, 24: 60, 25: 34, 26: 66,
    28: 48, 29: 52, 30: 58, 31: 64,
  };
  const days = {};
  const isDec = year === 2026 && month === 12;

  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dow = new Date(year, month - 1, d).getDay();
    const isHoliday = holidays.has(key);
    const isClosed = !openDays.includes(dow);
    const workers = isClosed
      ? []
      : staffLeave
          .filter((st) => Array.isArray(st.workDays) && st.workDays.includes(dow))
          .map((st) => st.id);

    days[key] = {
      date: key,
      reservations: isClosed ? 0 : isDec ? (sampleReservationsDec[d] || (dow === 6 ? 60 : 44)) : (dow === 6 ? 35 : 22),
      isHoliday,
      isClosed,
      customHours: '',
      note: holidayNotes[key] || '',
      workingStaffIds: workers,
    };
  }
  return days;
}

// 월간 근무표 초기 예시 데이터 (2026-12 ~ 2027-02 3개월 기본 탑재)
export function createInitialCalendar(staffLeave = INITIAL_STAFF_LEAVE) {
  const days = {
    ...generateMonthDays(2026, 12, staffLeave),
    ...generateMonthDays(2027, 1, staffLeave),
    ...generateMonthDays(2027, 2, staffLeave),
  };

  return {
    year: 2026,
    month: 12,
    monthNotice: '12월 연말 이벤트 예약 집중 기간입니다. 토요일·12/25은 단축 근무(10:00~17:00) 적용됩니다.',
    days,
    swapRequests: [
      {
        id: 'sw-1',
        type: 'swap', // swap | open_swap | move
        requesterId: 'st-8',
        requesterName: '간호 1',
        requesterRole: '간호팀',
        requesterDate: '2026-12-29',
        targetId: 'st-9',
        targetName: '간호 2',
        targetDate: '2026-12-30',
        reason: '개인 일정으로 12/29 ↔ 12/30 간호팀 근무 교환 신청합니다.',
        status: 'pending', // open_waiting | pending | approved | rejected
        rejectReason: '',
        createdAt: '2026-12-28',
        decidedBy: '',
      },
      {
        id: 'sw-2',
        type: 'open_swap',
        requesterId: 'st-2',
        requesterName: '원장 B',
        requesterRole: '원장',
        requesterDate: '2026-12-26',
        targetId: '',
        targetName: '',
        targetDate: '2026-12-29',
        targetDates: ['2026-12-29', '2026-12-30', '2027-01-04'],
        reason: '12/26(토) 근무 대신 아래 날짜 중 가능한 날 교환 희망합니다.',
        status: 'open_waiting',
        rejectReason: '',
        createdAt: '2026-12-28',
        decidedBy: '',
      },
    ],
  };
}

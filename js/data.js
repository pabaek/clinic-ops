// 가명·가상 데모 마스터 데이터 (실제 환자·직원 개인정보 일체 미포함)
// 포인트·차트번호·요청사항·직원 정보는 모두 지어낸 예시 값

export const ROLES = ['원장', '상담실장', '코디팀', '간호팀', '관리팀'];

export const DEFAULT_SETTINGS = {
  includeReceptionFlow: false, // 접수·상담 앞단 탭 ON/OFF 토글
  slaAnesthesiaNeglectMin: 3,  // 마취 만료 후 허용 방치 시간(분)
  slaCallToStartMin: 5,        // 원장 콜 후 시술 시작 허용 시간(분)
  slaOuttimeWarnMin: 20,       // 아웃타임 임박 경고 기준(분)
  sounds: {
    desk: true,
    anesthesia: true,
    call: true,
    chat: true,
  },
};

export const ROOMS = [
  { id: '레1', name: '레이저실 1', zone: '레이저실' },
  { id: '레2', name: '레이저실 2', zone: '레이저실' },
  { id: '레3', name: '레이저실 3', zone: '레이저실' },
  { id: '레4', name: '레이저실 4', zone: '레이저실' },
  { id: '레5', name: '레이저실 5', zone: '레이저실' },
  { id: '레6', name: '레이저실 6', zone: '레이저실' },
  { id: '시1', name: '시술실 1', zone: '시술실' },
  { id: '시2', name: '시술실 2', zone: '시술실' },
  { id: '시3', name: '시술실 3', zone: '시술실' },
  { id: '관1', name: '관리베드 1', zone: '관리실' },
  { id: '관2', name: '관리베드 2', zone: '관리실' },
  { id: '관3', name: '관리베드 3', zone: '관리실' },
  { id: '관4', name: '관리베드 4', zone: '관리실' },
  { id: '관5', name: '관리베드 5', zone: '관리실' },
  { id: '관6', name: '관리베드 6', zone: '관리실' },
];

// ID 기반 포인트 계산
export const PROCEDURE_CATALOG = [
  {
    id: 'botox-wrinkle',
    category: '쁘띠 · 보톡스',
    name: '주름보톡스 (국산/코어/제오민)',
    part: '간호',
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: false,
    precautionKey: 'botox',
    options: [
      { id: 'bw-1', label: '1부위', points: 3 },
      { id: 'bw-2', label: '2부위', points: 5 },
      { id: 'bw-3', label: '3부위', points: 7 },
      { id: 'bw-4', label: '4부위', points: 9 },
      { id: 'bw-5', label: '5부위', points: 11 },
    ],
  },
  {
    id: 'botox-jaw',
    category: '쁘띠 · 보톡스',
    name: '턱보톡스 (국산/코어/제오민)',
    part: '간호',
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: false,
    precautionKey: 'botox',
    options: [
      { id: 'bj-50', label: '50u', points: 3 },
      { id: 'bj-100', label: '100u', points: 5 },
    ],
  },
  {
    id: 'filler-belotero',
    category: '쁘띠 · 필러',
    name: '벨로테로 필러',
    part: '간호',
    needsDoctor: true,
    defaultAnesthesiaMin: 20,
    needsCleansing: true,
    precautionKey: 'filler',
    options: [
      { id: 'fb-1', label: '1cc', points: 3 },
      { id: 'fb-2', label: '2cc', points: 5 },
      { id: 'fb-3', label: '3cc', points: 7 },
    ],
  },
  {
    id: 'booster-rejuran',
    category: '스킨부스터',
    name: '리쥬란힐러',
    part: '간호',
    needsDoctor: true,
    defaultAnesthesiaMin: 25,
    needsCleansing: true,
    precautionKey: 'skin-injection',
    options: [
      { id: 'rj-2', label: '2cc', points: 3 },
      { id: 'rj-4', label: '4cc', points: 5 },
    ],
  },
  {
    id: 'booster-re2o',
    category: '스킨부스터',
    name: '엘라비에 리투오 / 셀르디엠',
    part: '간호',
    needsDoctor: true,
    defaultAnesthesiaMin: 25,
    needsCleansing: true,
    precautionKey: 're2o',
    options: [
      { id: 'r2-1', label: '1실린지', points: 3 },
      { id: 'r2-2', label: '2실린지', points: 5 },
    ],
  },
  {
    id: 'lifting-ulthera',
    category: '리프팅 · 레이저',
    name: '울쎄라피 프라임',
    part: '관리',
    needsDoctor: true,
    defaultAnesthesiaMin: 30,
    needsCleansing: true,
    precautionKey: 'hifu',
    options: [
      { id: 'ul-300', label: '300샷', points: 3 },
      { id: 'ul-600', label: '600샷', points: 5 },
    ],
  },
  {
    id: 'lifting-shrink',
    category: '리프팅 · 레이저',
    name: '슈링크유니버스',
    part: '관리',
    needsDoctor: true,
    defaultAnesthesiaMin: 15,
    needsCleansing: true,
    precautionKey: 'hifu',
    options: [
      { id: 'sh-300', label: '300샷', points: 3 },
      { id: 'sh-500', label: '500샷', points: 5 },
      { id: 'sh-600', label: '600샷', points: 7 },
    ],
  },
  {
    id: 'lifting-oligio',
    category: '리프팅 · 레이저',
    name: '올리지오X',
    part: '관리',
    needsDoctor: true,
    defaultAnesthesiaMin: 20,
    needsCleansing: true,
    precautionKey: 'rf',
    options: [
      { id: 'ol-300', label: '300샷', points: 3 },
      { id: 'ol-600', label: '600샷', points: 5 },
    ],
  },
  {
    id: 'lifting-onda',
    category: '리프팅 · 레이저',
    name: '온다 리프팅',
    part: '관리',
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: true,
    precautionKey: 'onda',
    options: [
      { id: 'od-4', label: '4만줄', points: 3 },
      { id: 'od-5', label: '5만줄', points: 5 },
      { id: 'od-b10', label: '바디 10만줄', points: 7 },
    ],
  },
  {
    id: 'laser-toning',
    category: '색소 · 혈관 레이저',
    name: '피코토닝 / 듀얼토닝',
    part: '관리',
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: true,
    precautionKey: 'pigment',
    options: [
      { id: 'lt-pico', label: '피코토닝', points: 3 },
      { id: 'lt-dual', label: '듀얼토닝', points: 5 },
      { id: 'lt-derma', label: '더마브이/클라리티', points: 7 },
    ],
  },
  {
    id: 'hair-removal',
    category: '제모',
    name: '젠맥 / 아포지 제모',
    part: '간호',
    needsDoctor: true,
    defaultAnesthesiaMin: 0,
    needsCleansing: false,
    precautionKey: 'hair',
    options: [
      { id: 'hr-arm', label: '겨드랑이/인중', points: 3 },
      { id: 'hr-face', label: '남자 인중+턱', points: 5 },
      { id: 'hr-braz', label: '브라질리언+항문', points: 7 },
    ],
  },
  {
    id: 'skincare',
    category: '피부관리 (관리팀 단독)',
    name: '피부관리',
    part: '관리',
    needsDoctor: false,
    defaultAnesthesiaMin: 0,
    needsCleansing: true,
    precautionKey: 'basic-care',
    options: [
      { id: 'sc-aqua', label: '아쿠아필', points: 1 },
      { id: 'sc-ldm', label: 'LDM', points: 1 },
      { id: 'sc-cryo', label: '크라이오', points: 1 },
      { id: 'sc-lala', label: '라라필', points: 1, precautionKey: 'lala' },
      { id: 'sc-model', label: '모델링팩', points: 1 },
      { id: 'sc-vit', label: '비타민/소노', points: 1 },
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
  { id: 'doc-1', name: '원장 A', online: true, lunchStart: '12:00', lunchEnd: '13:00' },
  { id: 'doc-2', name: '원장 B', online: true, lunchStart: '13:00', lunchEnd: '14:00' },
  { id: 'doc-3', name: '원장 C', online: true, lunchStart: '14:00', lunchEnd: '15:00' },
  { id: 'doc-4', name: '원장 D', online: true, lunchStart: '13:00', lunchEnd: '14:00' },
  { id: 'doc-5', name: '원장 E', online: true, lunchStart: '12:00', lunchEnd: '13:00' },
];

export const INITIAL_STAFF_LEAVE = [
  { id: 'st-1', name: '원장 A', role: '원장', bday: '12-30', joined: '2025-01-01', type: '주 5일', granted: 15, used: 0 },
  { id: 'st-2', name: '원장 B', role: '원장', bday: '02-02', joined: '2025-02-01', type: '주 5일', granted: 15, used: 1 },
  { id: 'st-3', name: '원장 C', role: '원장', bday: '03-03', joined: '2025-03-01', type: '주 5일', granted: 15, used: 2 },
  { id: 'st-4', name: '실장 1', role: '상담실장', bday: '01-07', joined: '2025-04-01', type: '주 5일', granted: 15, used: 3 },
  { id: 'st-5', name: '실장 2', role: '상담실장', bday: '05-05', joined: '2025-05-01', type: '주 5일', granted: 15, used: 4 },
  { id: 'st-6', name: '코디 1', role: '코디팀', bday: '06-06', joined: '2025-06-01', type: '주 5일', granted: 15, used: 0 },
  { id: 'st-7', name: '코디 2', role: '코디팀', bday: '01-15', joined: '2025-07-01', type: '주 5일', granted: 15, used: 1 },
  { id: 'st-8', name: '간호 1', role: '간호팀', bday: '08-08', joined: '2025-08-01', type: '주 5일', granted: 15, used: 2 },
  { id: 'st-9', name: '간호 2', role: '간호팀', bday: '09-09', joined: '2025-09-01', type: '주 5일', granted: 15, used: 3 },
  { id: 'st-10', name: '관리 1', role: '관리팀', bday: '10-10', joined: '2025-10-01', type: '주 5일', granted: 15, used: 4 },
  { id: 'st-11', name: '관리 2', role: '관리팀', bday: '01-21', joined: '2025-11-01', type: '주 5일', granted: 15, used: 0 },
];

// 기준 시뮬레이션 시각: 2026-12-28 13:30 (분 단위: 13*60+30 = 810)
export const BASE_SIM_MINUTES = 13 * 60 + 30;

export function createInitialCards() {
  // 모든 시각은 당일 분(minutes since 00:00)으로 관리해 타임워프(+5분)와 통계 계산이 100% 정합!
  return [
    // 0) 접수/상담 (앞단 모드 ON일 때 노출)
    {
      id: 'c-1001', chartNo: '1001', name: '고객 1001', tags: ['★'],
      status: 'reception', // reception | desk | prep | waiting | in_progress | aftercare | completed | cancelled
      partOrder: '관리 후 간호', combineCard: true,
      requestNote: '상담 진행 중 (예시)',
      outTime: '15:30', assignedDoctorId: '',
      bed: '', room: '',
      prepChecks: { cleansed: false, medReady: false, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
      procedures: [
        { uid: 'p-1001-1', catalogId: 'lifting-ulthera', optionId: 'ul-300', name: '울쎄라피 프라임', optionLabel: '300샷', part: '관리', points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
        { uid: 'p-1001-2', catalogId: 'botox-jaw', optionId: 'bj-50', name: '턱보톡스', optionLabel: '50u', part: '간호', points: 3, needsDoctor: true, sleep: false, memo: '', done: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 780, arrivedMin: 785, consultStartMin: 798, registeredMin: 810 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 1) 업무방 (세안 확인 대기)
    {
      id: 'c-1002', chartNo: '1002', name: '고객 1002', tags: [],
      status: 'desk',
      partOrder: '관리 후 간호', combineCard: true,
      requestNote: '순한 세안제 요청 (예시)',
      outTime: '15:00', assignedDoctorId: '',
      bed: '', room: '',
      prepChecks: { cleansed: false, medReady: false, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
      procedures: [
        { uid: 'p-1002-1', catalogId: 'laser-toning', optionId: 'lt-pico', name: '피코토닝 / 듀얼토닝', optionLabel: '피코토닝', part: '관리', points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
        { uid: 'p-1002-2', catalogId: 'botox-wrinkle', optionId: 'bw-2', name: '주름보톡스', optionLabel: '2부위', part: '간호', points: 5, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 780, arrivedMin: 782, consultStartMin: 790, registeredMin: 804 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 2) 준비중 — 마취 만료 +6분 방치 중 (병목 즉시 체감용!)
    {
      id: 'c-1003', chartNo: '1003', name: '고객 1003', tags: ['★'],
      status: 'prep',
      partOrder: '간호 후 관리', combineCard: false,
      requestNote: '조용한 자리 희망 (예시)',
      outTime: '14:30', assignedDoctorId: 'doc-1',
      bed: '관5', room: '시1',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: true, durationMin: 20, startMin: 784, removedMin: null, expiredAlerted: true }, // 784+20=804, 현재 810 -> 6분 방치!
      procedures: [
        { uid: 'p-1003-1', catalogId: 'booster-re2o', optionId: 'r2-1', name: '엘라비에 리투오 / 셀르디엠', optionLabel: '1실린지', part: '간호', points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
        { uid: 'p-1003-2', catalogId: 'botox-jaw', optionId: 'bj-50', name: '턱보톡스', optionLabel: '50u', part: '간호', points: 3, needsDoctor: true, sleep: false, memo: '', done: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 750, arrivedMin: 752, consultStartMin: 760, registeredMin: 774, cleansedMin: 780, prepStartMin: 780 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 3) 준비중 — 마취 진행중 (남은 시간 8분)
    {
      id: 'c-1004', chartNo: '1004', name: '고객 1004', tags: [],
      status: 'prep',
      partOrder: '관리 후 간호', combineCard: true,
      requestNote: '담요 요청 (예시)',
      outTime: '', assignedDoctorId: '',
      bed: '관4', room: '',
      prepChecks: { cleansed: true, medReady: false, consentSigned: true },
      anesthesia: { active: true, durationMin: 20, startMin: 798, removedMin: null, expiredAlerted: false }, // 818 종료 예정
      procedures: [
        { uid: 'p-1004-1', catalogId: 'skincare', optionId: 'sc-aqua', name: '피부관리', optionLabel: '아쿠아필', part: '관리', points: 1, needsDoctor: false, sleep: false, memo: '', done: true },
        { uid: 'p-1004-2', catalogId: 'booster-rejuran', optionId: 'rj-2', name: '리쥬란힐러', optionLabel: '2cc', part: '간호', points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 760, arrivedMin: 765, consultStartMin: 772, registeredMin: 786, cleansedMin: 792, prepStartMin: 792 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 4) 준비중 — 관리 단독 (원장 콜 불필요, 관리 진행으로 바로 완료 가능)
    {
      id: 'c-1005', chartNo: '1005', name: '고객 1005', tags: [],
      status: 'prep',
      partOrder: '관리 후 간호', combineCard: false,
      requestNote: '',
      outTime: '', assignedDoctorId: '',
      bed: '관3', room: '관3',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
      procedures: [
        { uid: 'p-1005-1', catalogId: 'skincare', optionId: 'sc-lala', name: '피부관리', optionLabel: '라라필', part: '관리', points: 1, needsDoctor: false, sleep: false, memo: '예시 메모', done: false },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 780, arrivedMin: 785, consultStartMin: 792, registeredMin: 798, cleansedMin: 803, prepStartMin: 803 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 5) 시술대기 — 원장 콜 후 +7분 지연 중! (SLA 초과 경고)
    {
      id: 'c-1006', chartNo: '1006', name: '고객 1006', tags: [],
      status: 'waiting',
      partOrder: '관리 후 간호', combineCard: true,
      requestNote: '통화 후 진행 희망 (예시)',
      outTime: '14:15', assignedDoctorId: '',
      bed: '관6', room: '레4',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 15, startMin: 780, removedMin: 799, expiredAlerted: true }, // 4분 방치 이력
      procedures: [
        { uid: 'p-1006-1', catalogId: 'lifting-shrink', optionId: 'sh-300', name: '슈링크유니버스', optionLabel: '300샷', part: '관리', points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
        { uid: 'p-1006-2', catalogId: 'botox-wrinkle', optionId: 'bw-3', name: '주름보톡스', optionLabel: '3부위', part: '간호', points: 7, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 740, arrivedMin: 745, consultStartMin: 752, registeredMin: 765, cleansedMin: 774, prepStartMin: 774, calledMin: 803 }, // 810-803 = 7분 지연!
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 6) 진행중 — 원장 A 시술중
    {
      id: 'c-1007', chartNo: '1007', name: '고객 1007', tags: [],
      status: 'in_progress',
      partOrder: '관리 후 간호', combineCard: false,
      requestNote: '설명 천천히 요청 (예시)',
      outTime: '', assignedDoctorId: 'doc-1',
      bed: '관1', room: '레2',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 770, removedMin: 792, expiredAlerted: false },
      procedures: [
        { uid: 'p-1007-1', catalogId: 'lifting-oligio', optionId: 'ol-300', name: '올리지오X', optionLabel: '300샷', part: '관리', points: 3, needsDoctor: true, sleep: false, memo: '예시 메모', done: false },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 730, arrivedMin: 735, consultStartMin: 745, registeredMin: 760, cleansedMin: 766, prepStartMin: 766, calledMin: 794, procStartMin: 798 },
      completedMemo: '',
      aftercareChecks: { soothing: false, prescription: false, smsSent: false },
    },

    // 7) 후관리 단계
    {
      id: 'c-1008', chartNo: '1008', name: '고객 1008', tags: [],
      status: 'aftercare',
      partOrder: '간호 후 관리', combineCard: true,
      requestNote: '영수증 요청 (예시)',
      outTime: '14:00', assignedDoctorId: 'doc-3',
      bed: '관2', room: '관2',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 740, removedMin: 765, expiredAlerted: true },
      procedures: [
        { uid: 'p-1008-1', catalogId: 'filler-belotero', optionId: 'fb-2', name: '벨로테로 필러', optionLabel: '2cc', part: '간호', points: 5, needsDoctor: true, sleep: false, memo: '예시 메모', done: true },
        { uid: 'p-1008-2', catalogId: 'skincare', optionId: 'sc-cryo', name: '피부관리', optionLabel: '크라이오', part: '관리', points: 1, needsDoctor: false, sleep: false, memo: '예시 메모', done: false },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 710, arrivedMin: 714, consultStartMin: 722, registeredMin: 734, cleansedMin: 738, prepStartMin: 738, calledMin: 767, procStartMin: 774, procEndMin: 796, aftercareStartMin: 800 },
      completedMemo: '',
      aftercareChecks: { soothing: true, prescription: false, smsSent: true },
    },

    // 8~13) 당일 완료 케이스 (풍부한 병목 통계·원장별 포인트 집계 기반 데이터!)
    {
      id: 'c-1009', chartNo: '1009', name: '고객 1009', tags: ['★'],
      status: 'completed',
      partOrder: '관리 후 간호', combineCard: false,
      requestNote: '주차 등록 요청 (예시)',
      outTime: '11:30', assignedDoctorId: 'doc-1',
      bed: '관4', room: '레1',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 30, startMin: 615, removedMin: 651, expiredAlerted: true }, // +6분 방치
      procedures: [
        { uid: 'p-1009-1', catalogId: 'lifting-ulthera', optionId: 'ul-600', name: '울쎄라피 프라임', optionLabel: '600샷', part: '관리', points: 5, needsDoctor: true, sleep: false, memo: '예시 메모', done: true },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 590, arrivedMin: 592, consultStartMin: 598, registeredMin: 608, cleansedMin: 613, prepStartMin: 613, calledMin: 653, procStartMin: 659, procEndMin: 686, aftercareStartMin: 689, completedMin: 702 },
      completedMemo: '예시 완료 메모',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1010', chartNo: '1010', name: '고객 1010', tags: [],
      status: 'completed',
      partOrder: '관리 후 간호', combineCard: false,
      requestNote: '다음 예약 문의 (예시)',
      outTime: '12:20', assignedDoctorId: 'doc-5',
      bed: '시2', room: '시2',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
      procedures: [
        { uid: 'p-1010-1', catalogId: 'lifting-onda', optionId: 'od-5', name: '온다 리프팅', optionLabel: '5만줄', part: '관리', points: 5, needsDoctor: true, sleep: false, memo: '', done: true },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 670, arrivedMin: 673, consultStartMin: 680, registeredMin: 695, cleansedMin: 700, prepStartMin: 700, calledMin: 706, procStartMin: 710, procEndMin: 726, aftercareStartMin: 728, completedMin: 736 },
      completedMemo: '',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1011', chartNo: '1011', name: '고객 1011', tags: [],
      status: 'completed',
      partOrder: '관리 후 간호', combineCard: true,
      requestNote: '',
      outTime: '12:50', assignedDoctorId: 'doc-2',
      bed: '관5', room: '레3',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 685, removedMin: 713, expiredAlerted: true }, // +8분 방치!
      procedures: [
        { uid: 'p-1011-1', catalogId: 'laser-toning', optionId: 'lt-dual', name: '피코토닝 / 듀얼토닝', optionLabel: '듀얼토닝', part: '관리', points: 5, needsDoctor: true, sleep: false, memo: '', done: true },
        { uid: 'p-1011-2', catalogId: 'botox-wrinkle', optionId: 'bw-3', name: '주름보톡스', optionLabel: '3부위', part: '간호', points: 7, needsDoctor: true, sleep: false, memo: '예시 메모', done: true },
      ],
      registrar: '실장 1',
      timestamps: { reservedMin: 660, arrivedMin: 662, consultStartMin: 670, registeredMin: 678, cleansedMin: 683, prepStartMin: 683, calledMin: 716, procStartMin: 727, procEndMin: 742, aftercareStartMin: 746, completedMin: 760 }, // 콜대기 11분! 아웃타임 12:50(770) 준수
      completedMemo: '',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1012', chartNo: '1012', name: '고객 1012', tags: [],
      status: 'completed',
      partOrder: '간호 후 관리', combineCard: false,
      requestNote: '동행인 있음 (예시)',
      outTime: '12:40', assignedDoctorId: 'doc-4',
      bed: '시1', room: '시1',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 20, startMin: 725, removedMin: 750, expiredAlerted: true }, // +5분 방치
      procedures: [
        { uid: 'p-1012-1', catalogId: 'booster-rejuran', optionId: 'rj-2', name: '리쥬란힐러', optionLabel: '2cc', part: '간호', points: 3, needsDoctor: true, sleep: false, memo: '', done: true },
      ],
      registrar: '코디 1',
      timestamps: { reservedMin: 720, arrivedMin: 718, consultStartMin: 720, registeredMin: 722, cleansedMin: 724, prepStartMin: 724, calledMin: 752, procStartMin: 761, procEndMin: 772, aftercareStartMin: 775, completedMin: 785 }, // 아웃타임 760 초과!
      completedMemo: '예시 완료 메모',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },
    {
      id: 'c-1013', chartNo: '1013', name: '고객 1013', tags: [],
      status: 'completed',
      partOrder: '관리 후 간호', combineCard: false,
      requestNote: '',
      outTime: '', assignedDoctorId: 'doc-3',
      bed: '레5', room: '레5',
      prepChecks: { cleansed: true, medReady: true, consentSigned: true },
      anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
      procedures: [
        { uid: 'p-1013-1', catalogId: 'hair-removal', optionId: 'hr-braz', name: '젠맥 / 아포지 제모', optionLabel: '브라질리언+항문', part: '간호', points: 7, needsDoctor: true, sleep: false, memo: '예시 메모', done: true },
      ],
      registrar: '실장 2',
      timestamps: { reservedMin: 720, arrivedMin: 722, consultStartMin: 726, registeredMin: 732, cleansedMin: 734, prepStartMin: 734, calledMin: 738, procStartMin: 742, procEndMin: 755, aftercareStartMin: 756, completedMin: 762 },
      completedMemo: '예시 완료 메모',
      aftercareChecks: { soothing: true, prescription: true, smsSent: true },
    },

    // 14) 취소 1건
    {
      id: 'c-1014', chartNo: '1014', name: '고객 1014', tags: [],
      status: 'cancelled',
      partOrder: '간호 후 관리', combineCard: false,
      requestNote: '다른 날로 변경 (예시)',
      outTime: '', assignedDoctorId: '',
      bed: '', room: '',
      prepChecks: { cleansed: false, medReady: false, consentSigned: false },
      anesthesia: { active: false, durationMin: 0, startMin: null, removedMin: null, expiredAlerted: false },
      procedures: [
        { uid: 'p-1014-1', catalogId: 'botox-wrinkle', optionId: 'bw-1', name: '주름보톡스', optionLabel: '1부위', part: '간호', points: 3, needsDoctor: true, sleep: false, memo: '', done: false },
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
        id: 'm-1', roomId: 'all', sender: '원장 C', role: '원장', time: '12:53',
        bg: 'white', text: '고객 1008님 서류 준비됐습니다 (예시)', replyTo: null,
      },
      {
        id: 'm-2', roomId: 'all', sender: '간호 1', role: '간호팀', time: '12:56',
        bg: 'pink', text: '네 확인했습니다! 데스크에 전달할게요.',
        replyTo: { sender: '원장 C', text: '고객 1008님 서류 준비됐습니다 (예시)' },
      },
      {
        id: 'm-3', roomId: 'all', sender: '관리 1', role: '관리팀', time: '13:24',
        bg: 'yellow', text: '#1003 고객님 마취 시간 지났는데 관5 베드 확인 부탁드립니다!', replyTo: null,
      },
    ],
  };
}

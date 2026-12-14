// 화면 문구 한국어·영어. 영어 사전은 한국어 사전과 같은 타입이라 키가 빠지면 컴파일 오류가 난다.
// 현재 언어는 모듈 상태 하나로 둔다(Spring의 LocaleContextHolder와 비슷). 바꾸면 다음 그리기부터 반영된다.
import type { ReplyState, SessionStatus } from '../shared/view.js';

export const LOCALES = ['ko', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

const ko = {
  status: {
    working: '작업 중',
    needs_input: '입력 필요',
    done: '완료',
    idle: '대기',
    failed: '실패',
    stale: '확인 안 됨',
    ended: '종료',
  } satisfies Record<SessionStatus, string>,
  reply: {
    awaiting: '답 대기',
    replied: '답함',
    cannot_reply: '답할 수 없음(상대 종료)',
    not_applicable: '',
  } satisfies Record<ReplyState, string>,
  duration: {
    seconds: (n: number) => `${n}초`,
    minutes: (n: number) => `${n}분`,
    hours: (n: number) => `${n}시간`,
    hoursMinutes: (h: number, m: number) => `${h}시간 ${m}분`,
  },
  activity: {
    awaitingApproval: (tool: string) => `승인 대기: ${tool}`,
    awaitingAnswer: '사용자 응답을 기다리는 중',
    error: (message: string) => `오류: ${message}`,
    unknown: '알 수 없음',
    ended: '종료됨',
    stale: '상태를 확인할 수 없음(서버 재시작 직후 또는 오래 소식 없음)',
    background: (n: number) => `백그라운드 작업 ${n}개`,
    working: '작업 중',
    taskNotice: (status: string) => `백그라운드 작업 알림: ${status}`,
    messageFrom: (name: string, preview: string) => `${name}의 메시지: ${preview}`,
    otherSession: '다른 세션',
    subagents: '서브에이전트',
    agent: '에이전트',
  },
  message: {
    failed: '전송 실패',
    notDelivered: '도착 확인 전',
  },
  /** SessionEnd reason(공식 문서 값)과 reconciler의 vanished. 모르는 값은 그대로 보인다 */
  endReasons: {
    clear: '/clear',
    logout: '로그아웃',
    prompt_input_exit: '사용자가 종료',
    bypass_permissions_disabled: '권한 우회 해제',
    other: '정상 종료',
    vanished: '목록에서 사라짐',
  } as Record<string, string>,
  history: {
    allSessions: '모든 세션',
    started: '시작',
    needsInput: (what: string) => (what ? `입력 필요: ${what}` : '입력 필요'),
    resolved: (waited: string) => (waited ? `입력 해결(${waited} 기다림)` : '입력 해결'),
    done: '완료',
    failed: (error: string) => `실패: ${error}`,
    ended: (reason: string) => (reason ? `종료(${reason})` : '종료'),
    messageSent: (to: string, summary: string) => `메시지 → ${to}: ${summary}`,
    messageFailed: (to: string, summary: string) => `전송 실패 → ${to}: ${summary}`,
  },
  page: {
    connecting: '연결하는 중',
    connected: '연결됨',
    disconnected: '서버 연결 끊김 — 다시 연결하는 중',
    sessions: '세션',
    sessionsEmpty:
      '아직 세션이 없습니다. Claude Code 세션에서 무엇이든 입력하면 여기에 나타납니다.',
    messages: '세션 간 메시지',
    messagesEmpty: '주고받은 메시지가 없습니다.',
    waited: (duration: string) => `${duration}째 대기`,
    unanswered: (n: number) => `미답 메시지 ${n}`,
    language: '언어',
    unansweredOnly: '답 안 된 것만',
    theme: '테마',
    themes: { auto: '자동', day: '주간', night: '야간' },
    historyTitle: '최근 이력',
    historyFilter: '세션',
    historyEmpty: '아직 이력이 없습니다.',
    historyKind: '종류',
    historyKinds: {
      all: '전체',
      needs_input: '입력 필요',
      messages: '메시지',
      endings: '종료·실패',
    },
    historyPrev: '이전',
    historyNext: '다음',
    historyPage: (page: number, pages: number) => `${page} / ${pages}쪽`,
    historyPagerLabel: '이력 쪽 넘기기',
    historyNewer: (n: number) => `새 이력 ${n}건 — 최신으로`,
    settings: '설정',
    skin: '스킨',
    notify: '입력 필요 알림',
    notifyBlocked: '브라우저 알림이 허용되지 않아 소리만 냅니다',
    skins: { office: '오피스', kitchen: '주방' },
    sort: '정렬',
    sorts: { arrival: '도착순', name: '이름순', attention: '주의 먼저' },
    hide: '숨기기',
    hideLabel: (name: string) => `${name} 숨기기`,
    open: { focus: '열기', desktop: '열기', resume: '이어 열기' },
    openLabel: (name: string) => `${name} 창 열기`,
    showHidden: (n: number) => `숨긴 세션 ${n}개 보이기`,
    photo: '배경 사진',
    photoPick: '사진 고르기',
    photoClear: '지우기',
    photoFit: '맞추기',
    photoFits: { cover: '채우기', contain: '전체 보기' },
    photoBlur: '흐림',
    photoVeil: '투명도',
    photoPixelate: '픽셀 느낌',
    photoHint:
      '오피스 스킨에서만 보입니다. 사진은 이 브라우저에만 저장되고 서버로 보내지 않습니다.',
    photoErrors: {
      read: '이 사진을 읽을 수 없습니다(다른 형식으로 저장해 보세요)',
      tooBig: '사진이 너무 커서 저장할 수 없습니다',
      storage: '브라우저 저장 공간이 모자라 이번 화면에만 보입니다',
    },
  },
  tooltip: {
    folder: (cwd: string) => `폴더: ${cwd}`,
    lastEvent: (ago: string) => `마지막 소식: ${ago} 전`,
    note: (from: string, summary: string, ago: string) => `✉ ${from}: ${summary} (${ago} 전)`,
    moreNotes: (n: number) => `외 ${n}통`,
  },
  open: {
    hint: {
      focus: '클릭: 이 세션 창으로 이동',
      desktop: '클릭: 데스크톱 앱으로 이동',
      resume: '클릭: 새 창에서 이어 열기',
    },
    blocked: {
      no_conversation: '대화가 없어 이어 열 수 없음',
      no_folder: '작업 폴더를 몰라 열 수 없음',
      no_window: '창이 없는 세션(-p)',
      no_process: '세션 프로세스를 몰라 창을 찾을 수 없음',
    },
    opening: (name: string) => `${name}: 새 창에서 여는 중`,
    failed: {
      unsupported_os: '이 OS에서는 아직 창 열기를 지원하지 않습니다',
      invalid_session: '이 세션은 열 수 없습니다',
      folder_missing: '작업 폴더가 없어 열 수 없습니다',
      window_not_found: '세션 창을 찾지 못했습니다',
      not_in_front: 'Windows가 창 전환을 막았습니다. 작업 표시줄을 확인하세요',
      launch_failed: '창을 열지 못했습니다',
      timeout: '창을 여는 데 시간이 너무 걸렸습니다',
      busy: '잠시 후 다시 누르세요',
      disabled: '데모에서는 창을 열지 않습니다',
      network: '현황판 서버에 연결할 수 없습니다',
    },
  },
  alert: {
    needsInput: (name: string) => `${name}: 입력이 필요합니다`,
    failed: (name: string) => `${name}: 실패했습니다`,
  },
  office: {
    empty: 'Claude Code 세션을 시작하면 책상이 생깁니다',
    allHidden: '모든 세션을 숨겼습니다',
    hidden: (n: number) => `숨김 ${n}`,
    live: '실시간',
    leftForTheDay: '퇴근',
    away: '자리 비움',
    approve: (what: string) => `승인: ${what}`,
    needsYou: '응답 필요',
  },
  kitchen: {
    empty: 'Claude Code 세션을 시작하면 조리대에 불이 켜집니다',
    offShift: '퇴근',
    away: '자리 비움',
    callJudge: '심사 요청',
    /** 심사대: 오늘 완료한 접시 수 */
    judged: (n: number) => `심사 ${n}`,
    /** 도구 종류별 조리 동사. 모르는 도구는 cooking */
    verbs: {
      shell: '볶는 중',
      edit: '손질 중',
      read: '재료 확인',
      web: '장보는 중',
      agent: '보조 호출',
      message: '주문 전달',
      plan: '메뉴 정리',
      cooking: '조리 중',
    },
    /** 입구 보드의 상태 이름(주방 말) */
    board: {
      working: '조리 중',
      needs_input: '호출',
      done: '완료',
      idle: '대기',
      failed: '실패',
      stale: '확인 안 됨',
      ended: '퇴근',
    } satisfies Record<SessionStatus, string>,
  },
};

export type Messages = typeof ko;

const en: Messages = {
  status: {
    working: 'Working',
    needs_input: 'Needs you',
    done: 'Done',
    idle: 'Idle',
    failed: 'Failed',
    stale: 'Unknown',
    ended: 'Ended',
  },
  reply: {
    awaiting: 'Awaiting reply',
    replied: 'Replied',
    cannot_reply: 'Cannot reply (recipient ended)',
    not_applicable: '',
  },
  duration: {
    seconds: (n) => `${n}s`,
    minutes: (n) => `${n}m`,
    hours: (n) => `${n}h`,
    hoursMinutes: (h, m) => `${h}h ${m}m`,
  },
  activity: {
    awaitingApproval: (tool) => `Waiting for approval: ${tool}`,
    awaitingAnswer: 'Waiting for your answer',
    error: (message) => `Error: ${message}`,
    unknown: 'unknown',
    ended: 'Ended',
    stale: 'Status unknown (just restarted, or no news for a while)',
    background: (n) => `${n} background ${n === 1 ? 'task' : 'tasks'}`,
    working: 'Working',
    taskNotice: (status) => `Background task: ${status}`,
    messageFrom: (name, preview) => `Message from ${name}: ${preview}`,
    otherSession: 'another session',
    subagents: 'Subagents',
    agent: 'agent',
  },
  endReasons: {
    clear: '/clear',
    logout: 'logged out',
    prompt_input_exit: 'exited by user',
    bypass_permissions_disabled: 'bypass permissions disabled',
    other: 'exited',
    vanished: 'disappeared from list',
  },
  history: {
    allSessions: 'All sessions',
    started: 'started',
    needsInput: (what) => (what ? `needs input: ${what}` : 'needs input'),
    resolved: (waited) => (waited ? `input resolved (waited ${waited})` : 'input resolved'),
    done: 'done',
    failed: (error) => `failed: ${error}`,
    ended: (reason) => (reason ? `ended (${reason})` : 'ended'),
    messageSent: (to, summary) => `message → ${to}: ${summary}`,
    messageFailed: (to, summary) => `send failed → ${to}: ${summary}`,
  },
  message: {
    failed: 'Send failed',
    notDelivered: 'not delivered yet',
  },
  page: {
    connecting: 'Connecting',
    connected: 'Connected',
    disconnected: 'Disconnected — reconnecting',
    sessions: 'Sessions',
    sessionsEmpty: 'No sessions yet. Type anything in a Claude Code session and it shows up here.',
    messages: 'Messages between sessions',
    messagesEmpty: 'No messages yet.',
    waited: (duration) => `waiting ${duration}`,
    unanswered: (n) => `${n} unanswered`,
    language: 'Language',
    unansweredOnly: 'Unanswered only',
    theme: 'Theme',
    themes: { auto: 'Auto', day: 'Day', night: 'Night' },
    historyTitle: 'Recent history',
    historyFilter: 'Session',
    historyEmpty: 'No history yet.',
    historyKind: 'Kind',
    historyKinds: {
      all: 'All',
      needs_input: 'Needs input',
      messages: 'Messages',
      endings: 'Ended & failed',
    },
    historyPrev: 'Previous',
    historyNext: 'Next',
    historyPage: (page, pages) => `Page ${page} of ${pages}`,
    historyPagerLabel: 'History pages',
    historyNewer: (n) => `${n} new — show latest`,
    settings: 'Settings',
    skin: 'Skin',
    notify: 'Needs-input alerts',
    notifyBlocked: 'Browser notifications are not allowed; sound only',
    skins: { office: 'Office', kitchen: 'Kitchen' },
    sort: 'Sort',
    sorts: { arrival: 'Arrival', name: 'Name', attention: 'Needs attention' },
    hide: 'Hide',
    hideLabel: (name) => `Hide ${name}`,
    open: { focus: 'Open', desktop: 'Open', resume: 'Resume' },
    openLabel: (name) => `Open ${name}`,
    showHidden: (n) => `Show ${n} hidden`,
    photo: 'Background photo',
    photoPick: 'Choose photo',
    photoClear: 'Remove',
    photoFit: 'Fit',
    photoFits: { cover: 'Fill', contain: 'Show all' },
    photoBlur: 'Blur',
    photoVeil: 'Transparency',
    photoPixelate: 'Pixelate',
    photoHint: 'Office skin only. The photo stays in this browser and is never sent to the server.',
    photoErrors: {
      read: 'Cannot read this photo (try saving it in another format)',
      tooBig: 'The photo is too large to store',
      storage: 'Browser storage is full; shown for this page only',
    },
  },
  tooltip: {
    folder: (cwd) => `Folder: ${cwd}`,
    lastEvent: (ago) => `Last activity: ${ago} ago`,
    note: (from, summary, ago) => `✉ ${from}: ${summary} (${ago} ago)`,
    moreNotes: (n) => `and ${n} more`,
  },
  open: {
    hint: {
      focus: 'Click: go to this session window',
      desktop: 'Click: go to the desktop app',
      resume: 'Click: resume in a new window',
    },
    blocked: {
      no_conversation: 'No conversation to resume',
      no_folder: 'Working folder unknown',
      no_window: 'Session has no window (-p)',
      no_process: 'Session process unknown; cannot find its window',
    },
    opening: (name) => `${name}: opening in a new window`,
    failed: {
      unsupported_os: 'Opening windows is not supported on this OS yet',
      invalid_session: 'This session cannot be opened',
      folder_missing: 'The working folder no longer exists',
      window_not_found: 'Could not find the session window',
      not_in_front: 'Windows blocked the switch. Check the taskbar',
      launch_failed: 'Could not open the window',
      timeout: 'Opening the window took too long',
      busy: 'Wait a moment and try again',
      disabled: 'The demo does not open windows',
      network: 'Cannot reach the dashboard server',
    },
  },
  alert: {
    needsInput: (name) => `${name} needs your input`,
    failed: (name) => `${name} failed`,
  },
  office: {
    empty: 'Start a Claude Code session and a desk appears',
    allHidden: 'All sessions are hidden',
    hidden: (n) => `${n} hidden`,
    live: 'Live',
    leftForTheDay: 'Off',
    away: 'Away',
    approve: (what) => `Approve: ${what}`,
    needsYou: 'Needs you',
  },
  kitchen: {
    empty: 'Start a Claude Code session and a station fires up',
    offShift: 'Off',
    away: 'Away',
    callJudge: 'Tasting call',
    judged: (n: number) => `Judged ${n}`,
    verbs: {
      shell: 'Sautéing',
      edit: 'Prepping',
      read: 'Checking',
      web: 'Shopping',
      agent: 'Briefing',
      message: 'Passing order',
      plan: 'Planning menu',
      cooking: 'Cooking',
    },
    board: {
      working: 'Cooking',
      needs_input: 'Calling',
      done: 'Served',
      idle: 'Idle',
      failed: 'Burnt',
      stale: 'Unknown',
      ended: 'Off',
    },
  },
};

const DICTIONARIES: Readonly<Record<Locale, Messages>> = { ko, en };

let current: Locale = 'ko';

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

/** 현재 언어의 문구 */
export function t(): Messages {
  return DICTIONARIES[current];
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * 처음 언어: 저장된 선택 → 브라우저 언어(ko로 시작하면 한국어) → 영어.
 * 저장값은 localStorage라 사용자가 바꿀 수 있으므로 형식을 확인한다.
 */
export function detectLocale(stored: string | null, languages: readonly string[]): Locale {
  if (isLocale(stored)) return stored;
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0];
    if (isLocale(base)) return base;
  }
  return 'en';
}

/** 언어 선택 목록에 보일 이름(각 언어로 적는다) */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { ko: '한국어', en: 'English' };

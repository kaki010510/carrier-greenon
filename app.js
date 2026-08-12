// Carrier GreenON 단계별 개발
// 이 파일은 화면 전환, 가상 에어컨, 미션, 포인트 지갑, 리워드 숍 상호작용을 담당합니다.
// 현재는 학습하기 쉽도록 한 파일에 모았고, 기능이 커지면 역할별 모듈로 분리할 수 있습니다.

// 날씨 API가 일시적으로 응답하지 않을 때 화면이 비지 않도록 사용하는 교육용 대체 데이터입니다.
// 실제 날씨와 구분할 수 있도록 source를 simulation으로 유지하고 오류 상태를 함께 안내합니다.
const sampleWeather = {
  source: "simulation",
  location: "서울",
  condition: "맑음",
  temperature: 31,
  humidity: 68,
  summary: "햇볕이 강해요. 무리한 냉방보다 적정 온도를 지켜보세요.",
};

// Open-Meteo는 공개 좌표 기반 API이므로 브라우저에 비밀키를 저장하지 않아도 됩니다.
// 위치 권한을 요청하지 않고 서비스 기준 지역인 서울시청 좌표를 사용해 개인정보 노출을 줄입니다.
const WEATHER_API_CONFIG = {
  endpoint: "https://api.open-meteo.com/v1/forecast",
  location: "서울",
  latitude: 37.5665,
  longitude: 126.978,
  timezone: "Asia/Seoul",
  timeoutMilliseconds: 8000,
};

// 실제 Carrier 에어컨 API 대신 사용하는 가상 IoT 데이터입니다.
// 이후 시뮬레이션 단계에서 이 값을 버튼으로 변경하며 상태 변화를 확인하게 됩니다.
const airconScenarios = {
  normal: {
    source: "simulation",
    name: "거실 에어컨",
    status: "정상 작동",
    power: "ON",
    mode: "냉방",
    temperature: 26,
    fan: "자동",
    runtime: "1시간 30분",
    filter: 92,
    filterLabel: "양호",
    updatedAt: "방금 전",
    severity: "normal",
  },
  filter: {
    source: "simulation",
    name: "거실 에어컨",
    status: "필터 점검 필요",
    power: "ON",
    mode: "냉방",
    temperature: 26,
    fan: "자동",
    runtime: "148시간",
    filter: 8,
    filterLabel: "교체 필요",
    updatedAt: "방금 전",
    severity: "filter-warning",
    alertTitle: "필터 점검이 필요해요",
    alertMessage: "필터 수명이 10% 미만이에요. 깨끗한 공기를 위해 필터를 교체해 주세요.",
  },
  sensor: {
    source: "simulation",
    name: "거실 에어컨",
    status: "센서 오류",
    power: "ON",
    mode: "냉방",
    temperature: "--",
    fan: "자동",
    runtime: "1시간 30분",
    filter: 92,
    filterLabel: "양호",
    updatedAt: "연결 확인 필요",
    severity: "sensor-error",
    alertTitle: "온도 센서를 확인해 주세요",
    alertMessage: "현재 온도를 읽을 수 없어요. 센서 연결 상태를 점검해 주세요.",
  },
};

// 날씨와 Supabase 미션 카탈로그가 준비되기 전 표시하는 기본 GREEN MISSION입니다.
// API 연결 뒤에는 오늘 날씨에 맞는 카탈로그 행으로 교체되며, 참여를 시작하면 그날 기록으로 고정됩니다.
let todayMission = {
  source: "simulation",
  code: "temperature-26-60",
  title: "26℃로 지구를 지켜요",
  description: "설정온도를 26℃ 이상으로 유지하며 60분 동안 친환경 냉방을 실천해요.",
  reward: 300,
  durationMinutes: 60,
  minimumTemperature: 26,
  status: "참여 전",
  selectionReason: "서울 날씨에 맞는 미션을 확인하고 있어요.",
  selectionState: "loading",
};

// 리워드 상품은 Supabase rewards 테이블에서 불러와 이 런타임 배열에만 보관합니다.
// 상품명과 가격을 소스코드에 중복 저장하지 않아 관리자 데이터 변경이 새로고침 뒤 바로 반영됩니다.
let rewardProducts = [];

// Supabase 저장 전 단계에서만 사용하는 메모리 기반 참여 상태입니다.
// 새로고침 시 초기화되며, 데이터베이스 전환 단계에서 사용자별 기록으로 교체합니다.
const missionParticipation = {
  id: null,
  state: "ready",
  startedAt: null,
  elapsedMinutes: 0,
  completedAt: null,
  failureReason: null,
  rewardGranted: false,
  rewardGrantedAt: null,
  rewardSaveError: null,
};

// Supabase point_transactions를 화면에 표시하기 위한 런타임 캐시입니다.
// 잔액을 별도 임시 값으로 두지 않고, RLS로 읽은 최신 원장의 balance_after에서 계산합니다.
let pointTransactions = [];

// GREEN LEVEL은 현재 잔액이 아닌 누적 적립 포인트로 결정합니다.
// 리워드를 구매해 포인트를 사용해도 사용자의 친환경 실천 기록과 레벨이 내려가지 않습니다.
const greenLevels = [
  { id: "seed", number: 1, name: "GREEN SEED", minimumPoints: 0, icon: "🌰", description: "첫 친환경 냉방을 준비하는 단계예요." },
  { id: "sprout", number: 2, name: "GREEN SPROUT", minimumPoints: 600, icon: "🌱", description: "꾸준한 냉방 습관이 새싹처럼 자라고 있어요." },
  { id: "leaf", number: 3, name: "GREEN LEAF", minimumPoints: 1500, icon: "🍃", description: "친환경 실천이 일상의 푸른 잎이 되었어요." },
  { id: "forest", number: 4, name: "GREEN FOREST", minimumPoints: 3000, icon: "🌳", description: "지속 가능한 냉방 습관으로 숲을 이루었어요." },
];

// Supabase reward_orders를 화면에 표시하기 위한 사용자별 런타임 캐시입니다.
// 로그아웃하면 즉시 비우고 로그인·새로고침 때 RLS로 자신의 주문만 다시 읽습니다.
let rewardOrders = [];

// 브라우저 공개용 Supabase URL과 publishable key만 읽습니다.
// 권한을 우회하는 service_role 또는 secret key는 클라이언트에서 절대 사용하지 않습니다.
const supabaseConfig = window.GREENON_SUPABASE_CONFIG || {};

const navigationItems = document.querySelectorAll("[data-nav]");
const pagePanels = document.querySelectorAll("[data-page]");
const brandHomeLink = document.querySelector(".brand");
const todayLabel = document.querySelector("#today-label");
const exploreButton = document.querySelector("[data-action='explore']");
const notificationButton = document.querySelector("[aria-label='알림 확인']");
const toast = document.querySelector(".toast");
const weatherCard = document.querySelector(".weather-card");
const weatherSourceBadge = document.querySelector("[data-weather-source]");
const weatherUpdated = document.querySelector("[data-weather-updated]");
const missionWeatherContext = document.querySelector("[data-mission-weather-context]");
const airconCard = document.querySelector(".aircon-status-card");
const airconAlert = document.querySelector("[data-aircon-alert]");
const scenarioButtons = document.querySelectorAll("[data-aircon-scenario]");
const missionCard = document.querySelector(".daily-mission-card");
const missionStartButton = document.querySelector("[data-mission-start]");
const missionProgressPanel = document.querySelector("[data-mission-progress]");
const missionAdvanceButton = document.querySelector("[data-time-advance]");
const missionWarning = document.querySelector("[data-mission-warning]");
const missionProgressTrack = document.querySelector("[data-progress-track]");
const missionPointAward = document.querySelector("[data-point-award]");
const walletOpenButton = document.querySelector("[data-open-wallet]");
const walletBackButton = document.querySelector("[data-wallet-back]");
const walletMissionButton = document.querySelector("[data-wallet-mission]");
const pointFilterButtons = document.querySelectorAll("[data-point-filter]");
const pointHistoryList = document.querySelector("[data-point-history-list]");
const pointHistoryEmpty = document.querySelector("[data-point-history-empty]");
const rewardCategoryButtons = document.querySelectorAll("[data-reward-category]");
const rewardProductList = document.querySelector("[data-reward-product-list]");
const rewardProductEmpty = document.querySelector("[data-reward-product-empty]");
const rewardDetailModal = document.querySelector("[data-reward-detail-modal]");
const rewardDetailCloseButtons = document.querySelectorAll("[data-reward-detail-close]");
const rewardDetailCloseButton = document.querySelector(".reward-detail-close");
const rewardPurchaseButton = document.querySelector("[data-reward-purchase]");
const rewardPurchaseWarning = document.querySelector("[data-reward-purchase-warning]");
const rewardPurchaseConfirmation = document.querySelector("[data-reward-purchase-confirmation]");
const rewardPurchaseConfirmButton = document.querySelector("[data-reward-purchase-confirm]");
const rewardPurchaseCancelButton = document.querySelector("[data-reward-purchase-cancel]");
const rewardPurchaseSuccess = document.querySelector("[data-reward-purchase-success]");
const rewardOrderSection = document.querySelector("[data-reward-order-section]");
const rewardOrderList = document.querySelector("[data-reward-order-list]");
const rewardOrderEmpty = document.querySelector("[data-reward-order-empty]");
const rewardOrderViewButton = document.querySelector("[data-view-reward-orders]");
const signupForm = document.querySelector("[data-signup-form]");
const signupSubmitButton = document.querySelector("[data-signup-submit]");
const signupStatus = document.querySelector("[data-signup-status]");
const loginForm = document.querySelector("[data-login-form]");
const loginSubmitButton = document.querySelector("[data-login-submit]");
const loginStatus = document.querySelector("[data-login-status]");
const authModeButtons = document.querySelectorAll("[data-auth-mode]");
const authPanels = document.querySelectorAll("[data-auth-panel]");
const authTitle = document.querySelector("[data-auth-title]");
const authKicker = document.querySelector("[data-auth-kicker]");
const authEntry = document.querySelector("[data-auth-entry]");
const authSessionPanel = document.querySelector("[data-auth-session]");
const authSessionNames = document.querySelectorAll("[data-auth-session-name]");
const authSessionEmails = document.querySelectorAll("[data-auth-session-email]");
const authSessionAvatar = document.querySelector("[data-auth-session-avatar]");
const myHeroTitle = document.querySelector("[data-my-hero-title]");
const myHeroDescription = document.querySelector("[data-my-hero-description]");
const myHeroIcon = document.querySelector("[data-my-hero-icon]");
const myDestinationButtons = document.querySelectorAll("[data-my-destination]");
const myMissionCount = document.querySelector("[data-my-mission-count]");
const myMissionState = document.querySelector("[data-my-mission-state]");
const myOrderCount = document.querySelector("[data-my-order-count]");
const greenLevelCard = document.querySelector("[data-green-level-card]");
const greenLevelIcon = document.querySelector("[data-green-level-icon]");
const greenLevelNumber = document.querySelector("[data-green-level-number]");
const greenLevelName = document.querySelector("[data-green-level-name]");
const greenLevelDescription = document.querySelector("[data-green-level-description]");
const greenLevelEarned = document.querySelector("[data-green-level-earned]");
const greenLevelNext = document.querySelector("[data-green-level-next]");
const greenLevelProgress = document.querySelector("[data-green-level-progress]");
const greenLevelProgressFill = document.querySelector("[data-green-level-progress-fill]");
const greenLevelSteps = document.querySelectorAll("[data-green-level-step]");
const reportBackButton = document.querySelector("[data-report-back]");
const reportMissionButton = document.querySelector("[data-report-mission]");
const reportMyButton = document.querySelector("[data-report-my]");
const reportHero = document.querySelector("[data-report-hero]");
const reportMissionCard = document.querySelector("[data-report-mission-card]");
const reportProgress = document.querySelector("[data-report-progress]");
const reportProgressFill = document.querySelector("[data-report-progress-fill]");
const reportLevelProgress = document.querySelector("[data-report-level-progress]");
const reportLevelProgressFill = document.querySelector("[data-report-level-progress-fill]");
const logoutButton = document.querySelector("[data-logout]");
const logoutStatus = document.querySelector("[data-logout-status]");

// Supabase 클라이언트 라이브러리의 브라우저 기본 동작처럼 세션만 전용 키에 보관합니다.
// 비밀번호와 publishable key는 이 저장소에 넣지 않습니다.
const AUTH_SESSION_STORAGE_KEY = "greenon.supabase.auth.session";

let toastTimer;
let activeAirconScenarioName = "normal";
let activePointFilter = "all";
let activeRewardCategory = "ALL";
let rewardCatalogState = "loading";
let selectedRewardProductId = null;
let lastRewardFocusElement = null;
let currentAuthSession = null;
let missionRequestPending = false;
let rewardPurchasePending = false;
let currentWeather = sampleWeather;
let missionSelectionPending = true;
let missionSelectionVersion = 0;
let missionLockedToRecord = false;

/**
 * 현재 날짜를 한국어 형식으로 표시합니다.
 * 실제 날씨 정보는 PHASE 9에서 별도의 데이터 구조로 연결합니다.
 */
function renderToday() {
  const today = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date());

  todayLabel.textContent = `${today} · 오늘의 GreenON`;
}

/**
 * 공개 설정이 실제 Supabase 프로젝트 형식인지 확인합니다.
 * secret/service role 키가 실수로 들어오면 브라우저 요청을 중단합니다.
 * @returns {boolean} 안전한 공개 설정 여부
 */
function hasSafeSupabaseConfig() {
  const isProjectUrl = /^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(supabaseConfig.url || "");
  const isPublishableKey = (supabaseConfig.publishableKey || "").startsWith("sb_publishable_");
  return isProjectUrl && isPublishableKey;
}

/**
 * Supabase Auth REST API에 공개 키로만 요청합니다.
 * @param {string} path /auth/v1 뒤에 붙는 경로
 * @param {{method?: string, body?: object, accessToken?: string}} options 요청 옵션
 * @returns {Promise<object>} Auth 응답 JSON
 */
async function requestSupabaseAuth(path, options = {}) {
  if (!hasSafeSupabaseConfig()) {
    const configError = new Error("Supabase 공개 설정을 확인해 주세요.");
    configError.code = "supabase_config_missing";
    throw configError;
  }

  const response = await fetch(`${supabaseConfig.url}/auth/v1${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: supabaseConfig.publishableKey,
      Authorization: `Bearer ${options.accessToken || supabaseConfig.publishableKey}`,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const responseText = await response.text();
  let responseBody = {};

  // 네트워크 장비나 일시적인 서버 오류가 JSON이 아닌 본문을 반환해도 화면이 멈추지 않게 합니다.
  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = {};
    }
  }

  if (!response.ok) {
    const authError = new Error(responseBody.message || responseBody.msg || "회원가입 요청을 처리하지 못했어요.");
    authError.code = responseBody.code || responseBody.error_code || `http_${response.status}`;
    throw authError;
  }

  return responseBody;
}

/**
 * 로그인 사용자의 access token으로 Supabase Data REST API를 호출합니다.
 * 브라우저에는 publishable key만 두고, 행 접근 범위는 데이터베이스의 RLS가 결정합니다.
 * @param {string} path /rest/v1 뒤에 붙는 경로와 쿼리 문자열
 * @param {{method?: string, body?: object, accessToken: string}} options 요청 옵션
 * @returns {Promise<object|Array>} Data API 응답 JSON
 */
async function requestSupabaseData(path, options = {}) {
  if (!hasSafeSupabaseConfig()) {
    const configError = new Error("Supabase 공개 설정을 확인해 주세요.");
    configError.code = "supabase_config_missing";
    throw configError;
  }

  if (!options.accessToken) {
    const sessionError = new Error("로그인 세션을 확인할 수 없습니다.");
    sessionError.code = "invalid_session_response";
    throw sessionError;
  }

  const response = await fetch(`${supabaseConfig.url}/rest/v1${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: supabaseConfig.publishableKey,
      Authorization: `Bearer ${options.accessToken}`,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const responseText = await response.text();
  let responseBody = {};

  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = {};
    }
  }

  if (!response.ok) {
    const dataError = new Error(responseBody.message || "사용자 정보를 불러오지 못했어요.");
    dataError.code = responseBody.code || `http_${response.status}`;
    throw dataError;
  }

  return responseBody;
}

/**
 * 로그인하지 않은 사용자도 볼 수 있는 공개 카탈로그를 읽기 전용으로 요청합니다.
 * publishable key는 프로젝트 식별용 공개 키이며, 실제 노출 행은 각 테이블의 RLS 정책이 결정합니다.
 * @param {string} path /rest/v1 뒤에 붙는 경로와 쿼리 문자열
 * @returns {Promise<Array>} 공개 Data API 응답 배열
 */
async function requestSupabasePublicData(path) {
  if (!hasSafeSupabaseConfig()) {
    const configError = new Error("Supabase 공개 설정을 확인해 주세요.");
    configError.code = "supabase_config_missing";
    throw configError;
  }

  const response = await fetch(`${supabaseConfig.url}/rest/v1${path}`, {
    method: "GET",
    headers: {
      apikey: supabaseConfig.publishableKey,
      Authorization: `Bearer ${supabaseConfig.publishableKey}`,
      Accept: "application/json",
    },
  });
  const responseText = await response.text();
  let responseBody = [];

  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = [];
    }
  }

  if (!response.ok) {
    const dataError = new Error(responseBody.message || "공개 데이터를 불러오지 못했어요.");
    dataError.code = responseBody.code || `http_${response.status}`;
    throw dataError;
  }

  if (!Array.isArray(responseBody)) {
    const responseError = new Error("공개 데이터 응답 형식을 확인해 주세요.");
    responseError.code = "invalid_public_data_response";
    throw responseError;
  }

  return responseBody;
}

/**
 * 회원가입과 로그인 화면을 같은 카드 안에서 전환합니다.
 * 숨김 상태와 탭 선택 상태를 함께 바꿔 키보드·스크린리더 사용자도 현재 화면을 알 수 있습니다.
 * @param {"signup"|"login"} mode 표시할 인증 화면
 */
function showAuthMode(mode) {
  const safeMode = mode === "login" ? "login" : "signup";

  authPanels.forEach((panel) => {
    panel.hidden = panel.dataset.authPanel !== safeMode;
  });

  authModeButtons.forEach((button) => {
    const isActive = button.dataset.authMode === safeMode;
    button.classList.toggle("is-active", isActive && button.classList.contains("auth-mode-button"));
    if (button.getAttribute("role") === "tab") {
      button.setAttribute("aria-selected", String(isActive));
    }
  });

  authTitle.textContent = safeMode === "login" ? "로그인" : "회원가입";
  authKicker.textContent = safeMode === "login" ? "WELCOME BACK" : "CREATE ACCOUNT";
}

/**
 * 로그인 성공 응답에서 이후 API 호출에 필요한 토큰 정보만 골라 저장합니다.
 * 이메일과 표시 이름 같은 사용자 정보는 localStorage에 복제하지 않고 Supabase에서 다시 확인합니다.
 * @param {{access_token?: string, refresh_token?: string, expires_in?: number, token_type?: string}} authData Supabase Auth 응답
 */
function saveAuthSession(authData) {
  if (!authData.access_token || !authData.refresh_token) {
    const sessionError = new Error("Supabase 세션 응답이 완전하지 않습니다.");
    sessionError.code = "invalid_session_response";
    throw sessionError;
  }

  const session = {
    accessToken: authData.access_token,
    refreshToken: authData.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000) + Number(authData.expires_in || 3600),
    tokenType: authData.token_type || "bearer",
  };

  try {
    localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    const storageError = new Error("브라우저에 로그인 세션을 저장하지 못했습니다.");
    storageError.code = "session_storage_failed";
    throw storageError;
  }

  return session;
}

/**
 * 브라우저의 인증 세션 저장값을 제거합니다.
 * 저장소 접근이 차단된 환경에서는 false를 반환해 화면에서 오류를 안내할 수 있게 합니다.
 * @returns {boolean} 제거 성공 여부
 */
function clearStoredAuthSession() {
  try {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * 브라우저에 저장된 Supabase 토큰을 읽고 최소 필수 구조를 확인합니다.
 * 예전 버전에 저장된 임시 user 복사본이 있더라도 토큰만 다시 저장해 제거합니다.
 * @returns {{accessToken: string, refreshToken: string, expiresAt: number, tokenType: string}|null}
 */
function getStoredAuthSession() {
  try {
    const storedValue = JSON.parse(localStorage.getItem(AUTH_SESSION_STORAGE_KEY) || "null");
    const isValid = storedValue?.accessToken && storedValue?.refreshToken;

    if (!isValid) {
      clearStoredAuthSession();
      return null;
    }

    const session = {
      accessToken: storedValue.accessToken,
      refreshToken: storedValue.refreshToken,
      expiresAt: Number(storedValue.expiresAt || 0),
      tokenType: storedValue.tokenType || "bearer",
    };
    localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
    return session;
  } catch {
    clearStoredAuthSession();
    return null;
  }
}

/**
 * 액세스 토큰이 만료되기 전에 refresh token으로 세션을 한 번 갱신합니다.
 * Supabase refresh token은 회전될 수 있으므로 새 응답 전체를 즉시 다시 저장합니다.
 * @param {object} session 현재 저장된 세션
 * @returns {Promise<object>} 갱신해 저장한 세션
 */
async function refreshAuthSession(session) {
  const authData = await requestSupabaseAuth("/token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: session.refreshToken },
  });
  return saveAuthSession(authData);
}

/**
 * 저장된 토큰을 Supabase Auth 서버에서 검증하고 RLS가 적용된 프로필을 읽습니다.
 * 반환 객체의 user는 현재 메모리에서만 사용하며 localStorage에는 저장하지 않습니다.
 * @param {object} session 저장된 토큰 세션
 * @returns {Promise<object>} 서버에서 확인된 사용자 정보가 결합된 런타임 세션
 */
async function loadAuthenticatedSession(session) {
  let verifiedSession = session;

  if (Number(verifiedSession.expiresAt || 0) <= Math.floor(Date.now() / 1000) + 30) {
    verifiedSession = await refreshAuthSession(verifiedSession);
  }

  const authUser = await requestSupabaseAuth("/user", {
    accessToken: verifiedSession.accessToken,
  });

  if (!authUser?.id) {
    const sessionError = new Error("Supabase 사용자를 확인할 수 없습니다.");
    sessionError.code = "invalid_session_response";
    throw sessionError;
  }

  const profileRows = await requestSupabaseData(
    `/profiles?select=id,display_name&id=eq.${encodeURIComponent(authUser.id)}&limit=1`,
    { accessToken: verifiedSession.accessToken },
  );
  const profile = Array.isArray(profileRows) ? profileRows[0] : null;

  return {
    ...verifiedSession,
    user: {
      id: authUser.id,
      email: authUser.email || "",
      displayName: profile?.display_name || "GreenON 사용자",
    },
  };
}

/**
 * 새로고침 시 저장 토큰만 읽은 뒤 Supabase에서 현재 사용자를 다시 확인합니다.
 * 유효하지 않은 토큰은 제거하고, 일시적인 네트워크 오류라면 토큰을 보존한 채 로그인을 요구합니다.
 */
async function initializeAuthSession() {
  const storedSession = getStoredAuthSession();

  if (!storedSession) {
    renderAuthSession(null);
    return;
  }

  try {
    const verifiedSession = await loadAuthenticatedSession(storedSession);
    renderAuthSession(verifiedSession);
    await Promise.all([
      synchronizePointTransactions(verifiedSession),
      synchronizeRewardOrders(verifiedSession),
      synchronizeTodayUserMission(verifiedSession),
    ]);
  } catch (error) {
    const invalidSessionCodes = [
      "bad_jwt",
      "invalid_jwt",
      "invalid_token",
      "refresh_token_not_found",
      "refresh_token_already_used",
      "session_not_found",
      "user_not_found",
      "http_401",
      "http_403",
    ];
    const isInvalidSession = invalidSessionCodes.includes(error.code);

    if (isInvalidSession) {
      clearStoredAuthSession();
    }

    renderAuthSession(null);
    showAuthMode("login");

    const errorTitle = document.createElement("strong");
    const errorMessage = document.createElement("p");
    errorTitle.textContent = "로그인 상태를 다시 확인해 주세요";
    errorMessage.textContent = isInvalidSession
      ? "저장된 Supabase 세션이 만료되어 안전하게 제거했어요. 다시 로그인해 주세요."
      : "Supabase에서 사용자 정보를 확인하지 못했어요. 연결을 확인한 뒤 다시 로그인해 주세요.";
    loginStatus.className = "auth-form-status is-error";
    loginStatus.replaceChildren(errorTitle, errorMessage);
    loginStatus.hidden = false;
  }
}

/**
 * 로그인 여부에 따라 인증 폼 또는 현재 세션 종료 화면을 표시합니다.
 * 서버에서 확인한 런타임 사용자만 표시하며 권한 판단에는 RLS를 사용합니다.
 * @param {object|null} session Supabase에서 확인한 현재 런타임 세션
 */
function renderAuthSession(session) {
  const isSignedIn = Boolean(session?.user?.id);
  currentAuthSession = isSignedIn ? session : null;
  authEntry.hidden = isSignedIn;
  authSessionPanel.hidden = !isSignedIn;

  if (isSignedIn) {
    const displayName = session.user.displayName || "GreenON 사용자";
    const email = session.user.email || "이메일 정보 없음";
    authSessionNames.forEach((element) => { element.textContent = displayName; });
    authSessionEmails.forEach((element) => { element.textContent = email; });
    authSessionAvatar.textContent = Array.from(displayName)[0]?.toUpperCase() || "G";
    myHeroTitle.textContent = `${displayName}님의 GreenON`;
    myHeroDescription.textContent = "오늘의 친환경 냉방 활동과 GREEN POINT를 한눈에 확인해 보세요.";
    myHeroIcon.textContent = "🌿";
    logoutStatus.hidden = true;
    logoutStatus.className = "auth-form-status";
    renderMyDashboard();
  } else {
    clearPointTransactions();
    clearRewardOrders();
    clearUserMissionRecord();
    myHeroTitle.textContent = "초록 습관을 함께 시작해요";
    myHeroDescription.textContent = "내 미션과 GREEN POINT를 안전하게 보관할 계정을 만들어 보세요.";
    myHeroIcon.textContent = "🌱";
  }
}

/**
 * MY 화면의 활동 요약을 기존 미션·포인트·주문 상태에서 계산해 표시합니다.
 * 임시 데이터를 새로 복제하지 않아 각 화면의 숫자가 서로 달라지지 않게 합니다.
 */
function renderMyDashboard() {
  const missionLabels = {
    ready: "참여 전 →",
    running: "진행 중 →",
    success: "성공 완료 →",
    failed: "다시 도전 →",
  };

  myMissionCount.textContent = missionParticipation.state === "success" ? "1" : "0";
  myMissionState.textContent = missionLabels[missionParticipation.state] || missionLabels.ready;
  myOrderCount.textContent = String(rewardOrders.length);
  renderGreenLevel();
}

/**
 * 누적 적립 포인트에 맞는 현재 레벨, 다음 레벨, 구간 진행률을 계산합니다.
 * 경계값 계산을 화면 렌더링과 분리해 모든 레벨 전환을 쉽게 검증할 수 있습니다.
 * @param {number} totalEarnedPoints 누적 적립 포인트
 * @returns {{currentLevel: object, currentIndex: number, nextLevel: object|null, progressPercent: number, remainingPoints: number}}
 */
function getGreenLevelState(totalEarnedPoints) {
  const numericEarnedPoints = Number(totalEarnedPoints);
  const safeEarnedPoints = Number.isFinite(numericEarnedPoints) ? Math.max(0, numericEarnedPoints) : 0;
  let currentIndex = 0;

  greenLevels.forEach((level, index) => {
    if (safeEarnedPoints >= level.minimumPoints) {
      currentIndex = index;
    }
  });

  const currentLevel = greenLevels[currentIndex];
  const nextLevel = greenLevels[currentIndex + 1] || null;
  const currentRangePoints = safeEarnedPoints - currentLevel.minimumPoints;
  const rangeGoal = nextLevel ? nextLevel.minimumPoints - currentLevel.minimumPoints : 0;
  const progressPercent = nextLevel
    ? Math.min(100, Math.max(0, Math.round((currentRangePoints / rangeGoal) * 100)))
    : 100;

  return {
    currentLevel,
    currentIndex,
    nextLevel,
    progressPercent,
    remainingPoints: nextLevel ? Math.max(0, nextLevel.minimumPoints - safeEarnedPoints) : 0,
  };
}

/**
 * Supabase point_transactions 행을 기존 GREEN WALLET 화면 형식으로 변환합니다.
 * 외부 데이터의 숫자와 날짜를 검증해 잘못된 값이 화면 계산을 오염시키지 않게 합니다.
 * @param {object} row Supabase Data API가 반환한 포인트 원장 행
 * @returns {object|null} 화면용 포인트 거래 또는 사용할 수 없는 행일 때 null
 */
function normalizePointTransaction(row) {
  const type = row?.transaction_type;
  const amount = Number(row?.amount);
  const balanceAfter = Number(row?.balance_after);
  const createdAt = new Date(row?.created_at);

  if (
    (type !== "earn" && type !== "spend")
    || !Number.isFinite(amount)
    || amount <= 0
    || !Number.isFinite(balanceAfter)
    || balanceAfter < 0
    || Number.isNaN(createdAt.getTime())
  ) {
    return null;
  }

  return {
    id: String(row.id),
    type,
    reason: row.reason || "adjustment",
    amount,
    title: row.title || "GREEN POINT",
    description: row.description || "포인트 거래",
    createdAt,
    balanceAfter,
  };
}

/**
 * 로그인 사용자의 포인트 원장을 Supabase에서 최신순으로 읽습니다.
 * user_id 필터를 브라우저에서 받지 않고 RLS가 현재 사용자의 행만 반환하도록 합니다.
 * @param {object} session Supabase에서 검증된 현재 런타임 세션
 * @returns {Promise<Array>} 정규화된 사용자별 포인트 거래
 */
async function loadPointTransactions(session) {
  const rows = await requestSupabaseData(
    "/point_transactions?select=id,transaction_type,reason,amount,balance_after,title,description,created_at&order=created_at.desc,id.desc",
    { accessToken: session.accessToken },
  );

  if (!Array.isArray(rows)) {
    const dataError = new Error("포인트 원장 응답 형식을 확인할 수 없습니다.");
    dataError.code = "invalid_point_transactions_response";
    throw dataError;
  }

  pointTransactions = rows
    .map(normalizePointTransaction)
    .filter(Boolean);
  renderPointBalance();
  renderPointHistory();
  renderGreenLevel();
  renderGreenReport();
  return pointTransactions;
}

/**
 * 포인트 조회 실패가 인증 성공까지 취소하지 않도록 사용자 데이터 동기화를 분리합니다.
 * 실패 시 다른 사용자의 캐시를 남기지 않고 Red 알림으로 재시도를 안내합니다.
 * @param {object} session Supabase에서 검증된 현재 런타임 세션
 * @returns {Promise<boolean>} 포인트 원장 동기화 성공 여부
 */
async function synchronizePointTransactions(session) {
  try {
    await loadPointTransactions(session);
    return true;
  } catch {
    clearPointTransactions();
    showToast("GREEN POINT를 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.", "error");
    return false;
  }
}

/**
 * Supabase reward_orders 행을 구매내역 화면에서 사용하는 안전한 값으로 변환합니다.
 * 주문 당시 상품명과 가격 스냅샷을 사용하므로 이후 상품 정보가 바뀌어도 구매기록은 유지됩니다.
 * @param {object} row Supabase Data API가 반환한 주문 행
 * @returns {object|null} 화면용 주문 또는 사용할 수 없는 행일 때 null
 */
function normalizeRewardOrder(row) {
  const databaseId = Number(row?.id);
  const pointSpent = Number(row?.point_spent);
  const purchasedAt = new Date(row?.purchased_at);
  const knownCategories = ["FOOD", "LIFE", "CARRIER"];
  const knownStatuses = ["pending", "completed", "cancelled"];

  if (
    !Number.isSafeInteger(databaseId)
    || databaseId <= 0
    || typeof row?.reward_code !== "string"
    || !row.reward_code
    || typeof row?.product_name !== "string"
    || !row.product_name
    || !knownCategories.includes(row.category)
    || !knownStatuses.includes(row.status)
    || !Number.isSafeInteger(pointSpent)
    || pointSpent <= 0
    || Number.isNaN(purchasedAt.getTime())
  ) {
    return null;
  }

  return {
    id: String(databaseId),
    productId: row.reward_code,
    productName: row.product_name,
    category: row.category,
    pointSpent,
    rewardType: row.reward_type || "리워드",
    validity: row.validity || "상품 안내 참조",
    status: row.status,
    purchasedAt,
  };
}

/**
 * 로그인 사용자의 주문을 최신순으로 읽습니다.
 * user_id 쿼리 값을 브라우저에서 받지 않고 RLS가 현재 사용자의 행만 반환하도록 합니다.
 * @param {object} session Supabase에서 검증된 현재 런타임 세션
 * @returns {Promise<Array>} 정규화된 사용자별 구매내역
 */
async function loadRewardOrders(session) {
  const rows = await requestSupabaseData(
    "/reward_orders?select=id,reward_code,product_name,category,point_spent,reward_type,validity,status,purchased_at&order=purchased_at.desc,id.desc",
    { accessToken: session.accessToken },
  );

  if (!Array.isArray(rows)) {
    const dataError = new Error("리워드 구매내역 응답 형식을 확인할 수 없습니다.");
    dataError.code = "invalid_reward_orders_response";
    throw dataError;
  }

  rewardOrders = rows
    .map(normalizeRewardOrder)
    .filter(Boolean);
  renderRewardOrderHistory();
  renderMyDashboard();
  renderGreenReport();
  return rewardOrders;
}

/**
 * 구매내역 조회 실패가 인증 성공을 취소하지 않도록 별도로 동기화합니다.
 * 실패하면 이전 사용자의 캐시를 제거하고 실제 오류이므로 Red 토스트를 표시합니다.
 * @param {object} session Supabase에서 검증된 현재 런타임 세션
 * @returns {Promise<boolean>} 구매내역 동기화 성공 여부
 */
async function synchronizeRewardOrders(session) {
  try {
    await loadRewardOrders(session);
    return true;
  } catch {
    clearRewardOrders();
    showToast("리워드 구매내역을 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.", "error");
    return false;
  }
}

/**
 * 로그아웃하거나 세션이 유효하지 않을 때 이전 사용자의 주문 캐시를 즉시 비웁니다.
 */
function clearRewardOrders() {
  rewardOrders = [];
  renderRewardOrderHistory();
  renderMyDashboard();
  renderGreenReport();
}

/**
 * 로그아웃하거나 세션이 유효하지 않을 때 이전 사용자의 포인트 캐시를 즉시 비웁니다.
 */
function clearPointTransactions() {
  pointTransactions = [];
  renderPointBalance();
  renderPointHistory();
  renderGreenLevel();
  renderGreenReport();
}

/**
 * 최신 포인트 원장의 balance_after를 현재 잔액으로 사용합니다.
 * 거래가 없는 신규 사용자는 0 P이며 별도의 임시 잔액을 만들지 않습니다.
 * @returns {number} 현재 GREEN POINT 잔액
 */
function getPointBalance() {
  const latestBalance = Number(pointTransactions[0]?.balanceAfter || 0);
  return Number.isFinite(latestBalance) ? Math.max(0, latestBalance) : 0;
}

/**
 * 현재 세션의 포인트 거래 내역을 적립과 사용으로 나누어 합산합니다.
 * 지갑, 레벨, 리포트가 같은 원본 데이터를 사용하도록 집계 로직을 한곳에 둡니다.
 * @returns {{earned: number, spent: number}}
 */
function getPointTotals() {
  return pointTransactions.reduce((totals, transaction) => {
    const safeAmount = Math.max(0, Number(transaction.amount) || 0);

    if (transaction.type === "earn") {
      totals.earned += safeAmount;
    } else if (transaction.type === "spend") {
      totals.spent += safeAmount;
    }

    return totals;
  }, { earned: 0, spent: 0 });
}

/**
 * 포인트 거래 내역의 적립 건만 합산해 GREEN LEVEL 카드와 로드맵을 갱신합니다.
 */
function renderGreenLevel() {
  const totalEarnedPoints = getPointTotals().earned;
  const levelState = getGreenLevelState(totalEarnedPoints);

  greenLevelCard.dataset.level = levelState.currentLevel.id;
  greenLevelIcon.textContent = levelState.currentLevel.icon;
  greenLevelNumber.textContent = `LEVEL ${levelState.currentLevel.number}`;
  greenLevelName.textContent = levelState.currentLevel.name;
  greenLevelDescription.textContent = levelState.currentLevel.description;
  greenLevelEarned.textContent = totalEarnedPoints.toLocaleString("ko-KR");
  greenLevelNext.textContent = levelState.nextLevel
    ? `다음 레벨까지 ${levelState.remainingPoints.toLocaleString("ko-KR")} P`
    : "최고 레벨을 달성했어요";
  greenLevelProgress.setAttribute("aria-valuenow", String(levelState.progressPercent));
  greenLevelProgressFill.style.width = `${levelState.progressPercent}%`;

  greenLevelSteps.forEach((step, index) => {
    step.classList.toggle("is-reached", index <= levelState.currentIndex);
    step.classList.toggle("is-current", index === levelState.currentIndex);
  });
}

/**
 * 미션·포인트·구매·레벨의 현재 세션 값을 GREEN REPORT에 모아 표시합니다.
 * 실제 전력 절감량이나 탄소 저감량은 측정 데이터가 없으므로 임의로 계산하지 않습니다.
 */
function renderGreenReport() {
  const state = missionParticipation.state;
  const elapsedMinutes = Math.min(todayMission.durationMinutes, Math.max(0, Number(missionParticipation.elapsedMinutes) || 0));
  const progressPercent = state === "success"
    ? 100
    : Math.min(100, Math.round((elapsedMinutes / todayMission.durationMinutes) * 100));
  const pointTotals = getPointTotals();
  const levelState = getGreenLevelState(pointTotals.earned);
  const reportStates = {
    ready: {
      label: "참여 전",
      headline: "오늘의 초록 실천을 준비하고 있어요",
      description: "미션을 시작하면 진행 상황이 이곳에 기록돼요.",
      message: `설정온도 ${todayMission.minimumTemperature}℃ 이상을 유지하며 미션에 참여해 보세요.`,
    },
    running: {
      label: "진행 중",
      headline: "좋은 냉방 습관을 실천하고 있어요",
      description: `${elapsedMinutes}분 동안 ${todayMission.minimumTemperature}℃ 친환경 냉방을 이어가고 있어요.`,
      message: `목표까지 ${Math.max(0, todayMission.durationMinutes - elapsedMinutes)}분 남았어요.`,
    },
    success: {
      label: "미션 성공",
      headline: "오늘의 초록 실천을 완료했어요",
      description: `${todayMission.durationMinutes}분 동안 친환경 냉방 조건을 지켰어요.`,
      message: `미션 보상 ${todayMission.reward.toLocaleString("ko-KR")} P 지급 조건을 달성했어요.`,
    },
    failed: {
      label: "조건 위반",
      headline: "미션 조건을 다시 확인해 주세요",
      description: "설정온도 또는 에어컨 상태가 미션 조건을 벗어났어요.",
      message: missionParticipation.failureReason || `정상 상태와 ${todayMission.minimumTemperature}℃ 이상 설정을 확인한 뒤 다시 도전해 보세요.`,
    },
  };
  const reportState = reportStates[state] || reportStates.ready;
  const earnedBarPercent = pointTotals.earned > 0 ? 100 : 0;
  const spentBarPercent = pointTotals.earned > 0
    ? Math.min(100, Math.round((pointTotals.spent / pointTotals.earned) * 100))
    : pointTotals.spent > 0 ? 100 : 0;

  document.querySelector("[data-report-date]").textContent = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date());
  document.querySelector("[data-report-headline]").textContent = reportState.headline;
  document.querySelector("[data-report-description]").textContent = reportState.description;
  document.querySelector("[data-report-status]").textContent = reportState.label;
  document.querySelector("[data-report-mission-label]").textContent = reportState.label;
  document.querySelector("[data-report-mission-message]").textContent = reportState.message;
  document.querySelector("[data-report-minutes]").textContent = elapsedMinutes.toLocaleString("ko-KR");
  document.querySelector("[data-report-mission-rate]").textContent = String(progressPercent);
  document.querySelector("[data-report-progress-minutes]").textContent = String(elapsedMinutes);
  document.querySelector("[data-report-goal-minutes]").textContent = String(todayMission.durationMinutes);
  document.querySelector("[data-report-progress-percent]").textContent = String(progressPercent);
  document.querySelector("[data-report-earned]").textContent = pointTotals.earned.toLocaleString("ko-KR");
  document.querySelector("[data-report-earned-detail]").textContent = pointTotals.earned.toLocaleString("ko-KR");
  document.querySelector("[data-report-spent]").textContent = pointTotals.spent.toLocaleString("ko-KR");
  document.querySelector("[data-report-balance]").textContent = getPointBalance().toLocaleString("ko-KR");
  document.querySelector("[data-report-orders]").textContent = String(rewardOrders.length);
  document.querySelector("[data-report-level-icon]").textContent = levelState.currentLevel.icon;
  document.querySelector("[data-report-level-number]").textContent = `LEVEL ${levelState.currentLevel.number}`;
  document.querySelector("[data-report-level-name]").textContent = levelState.currentLevel.name;
  document.querySelector("[data-report-level-description]").textContent = levelState.currentLevel.description;
  document.querySelector("[data-report-level-next]").textContent = levelState.nextLevel
    ? `다음 레벨까지 ${levelState.remainingPoints.toLocaleString("ko-KR")} P`
    : "최고 레벨을 달성했어요";

  reportHero.dataset.state = state;
  reportMissionCard.dataset.state = state;
  reportProgress.setAttribute("aria-valuenow", String(progressPercent));
  reportProgressFill.style.width = `${progressPercent}%`;
  reportLevelProgress.setAttribute("aria-valuenow", String(levelState.progressPercent));
  reportLevelProgressFill.style.width = `${levelState.progressPercent}%`;
  document.querySelector("[data-report-earned-bar]").style.width = `${earnedBarPercent}%`;
  document.querySelector("[data-report-spent-bar]").style.width = `${spentBarPercent}%`;
}

/**
 * 한 입력칸의 안내 문구와 오류 스타일을 갱신합니다.
 * @param {string} fieldName 폼 input name
 * @param {string|null} message 오류 문구 또는 정상 상태
 */
function setSignupFieldError(fieldName, message) {
  const input = signupForm.elements[fieldName];
  const messageElement = signupForm.querySelector(`[data-field-error="${fieldName}"]`);
  const fieldWrapper = input.closest(".auth-field") || input.closest(".auth-consent");

  messageElement.textContent = message || messageElement.dataset.defaultMessage;
  messageElement.classList.toggle("is-error", Boolean(message));
  fieldWrapper.classList.toggle("is-error", Boolean(message));
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

/**
 * 회원가입 입력값을 검사하고 Supabase에 전송할 안전한 값을 반환합니다.
 * @returns {{displayName: string, email: string, password: string}|null} 검증된 값 또는 실패 시 null
 */
function validateSignupForm() {
  const formData = new FormData(signupForm);
  const displayName = String(formData.get("displayName") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const passwordConfirm = String(formData.get("passwordConfirm") || "");
  const consent = formData.get("consent") === "on";
  const emailInput = signupForm.elements.email;
  let isValid = true;

  const errors = {
    displayName: displayName.length >= 2 && displayName.length <= 20 ? null : "닉네임은 2~20자로 입력해 주세요.",
    email: email && emailInput.validity.valid ? null : "올바른 이메일 주소를 입력해 주세요.",
    password: password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password)
      ? null
      : "영문과 숫자를 포함해 8자 이상 입력해 주세요.",
    passwordConfirm: passwordConfirm && passwordConfirm === password ? null : "비밀번호가 서로 일치하지 않아요.",
    consent: consent ? null : "필수 동의 항목을 확인해 주세요.",
  };

  Object.entries(errors).forEach(([fieldName, message]) => {
    setSignupFieldError(fieldName, message);
    isValid = isValid && !message;
  });

  if (!isValid) {
    signupForm.querySelector('[aria-invalid="true"]')?.focus();
    return null;
  }

  return { displayName, email, password };
}

/**
 * Supabase 오류 코드를 사용자에게 안전하고 이해하기 쉬운 한국어로 바꿉니다.
 * @param {{code?: string}} error Supabase Auth 오류
 * @returns {string} 화면에 표시할 오류 문구
 */
function getSignupErrorMessage(error) {
  const knownErrors = {
    email_address_invalid: "사용할 수 있는 이메일 주소인지 확인해 주세요.",
    weak_password: "비밀번호가 충분히 안전하지 않아요. 더 길고 복잡하게 입력해 주세요.",
    user_already_exists: "이미 가입했거나 확인을 기다리는 이메일이에요.",
    over_email_send_rate_limit: "확인 메일 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
    supabase_config_missing: "Supabase 프로젝트 연결 설정을 확인해 주세요.",
  };

  return knownErrors[error.code] || "회원가입을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

/**
 * 검증된 이메일과 비밀번호를 Supabase Auth에 등록합니다.
 * 닉네임은 표시용 user_metadata이며 향후 RLS 권한 판단에는 사용하지 않습니다.
 * @param {SubmitEvent} event 폼 제출 이벤트
 */
async function handleSignupSubmit(event) {
  event.preventDefault();
  signupStatus.hidden = true;
  signupStatus.className = "auth-form-status";

  const signupValues = validateSignupForm();
  if (!signupValues) {
    return;
  }

  signupSubmitButton.disabled = true;
  signupSubmitButton.textContent = "안전하게 계정을 만드는 중…";

  try {
    const authData = await requestSupabaseAuth("/signup", {
      method: "POST",
      body: {
        email: signupValues.email,
        password: signupValues.password,
        data: { display_name: signupValues.displayName },
      },
    });

    const successTitle = document.createElement("strong");
    const successMessage = document.createElement("p");
    successTitle.textContent = "가입 요청이 완료됐어요";
    successMessage.textContent = `${signupValues.email}로 보낸 확인 메일을 확인해 주세요.`;
    signupStatus.classList.add("is-success");
    signupStatus.replaceChildren(successTitle, successMessage);
    signupStatus.hidden = false;
    signupForm.reset();
    signupForm.querySelectorAll("[data-field-error]").forEach((messageElement) => {
      messageElement.textContent = messageElement.dataset.defaultMessage;
      messageElement.classList.remove("is-error");
    });

    // 이메일 확인이 꺼진 환경에서 세션이 즉시 발급되어도 로그인 UI 반영은 다음 단계에서 처리합니다.
    if (authData.access_token) {
      successMessage.textContent = "계정이 생성됐어요. 로그인 상태 연결은 다음 단계에서 이어집니다.";
    }
  } catch (error) {
    const errorTitle = document.createElement("strong");
    const errorMessage = document.createElement("p");
    errorTitle.textContent = "회원가입을 확인해 주세요";
    errorMessage.textContent = getSignupErrorMessage(error);
    signupStatus.classList.add("is-error");
    signupStatus.replaceChildren(errorTitle, errorMessage);
    signupStatus.hidden = false;
  } finally {
    signupSubmitButton.disabled = false;
    signupSubmitButton.textContent = "Supabase로 회원가입";
  }
}

/**
 * 로그인 입력칸의 안내 문구와 오류 상태를 함께 갱신합니다.
 * @param {string} fieldName 로그인 input name
 * @param {string|null} message 오류 문구 또는 정상 상태
 */
function setLoginFieldError(fieldName, message) {
  const input = loginForm.elements[fieldName];
  const messageElement = loginForm.querySelector(`[data-login-field-error="${fieldName}"]`);
  const fieldWrapper = input.closest(".auth-field");

  messageElement.textContent = message || messageElement.dataset.defaultMessage;
  messageElement.classList.toggle("is-error", Boolean(message));
  fieldWrapper.classList.toggle("is-error", Boolean(message));
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

/**
 * 로그인 폼을 검사해 Auth 서버에 보낼 이메일과 비밀번호를 반환합니다.
 * @returns {{email: string, password: string}|null} 검증된 값 또는 실패 시 null
 */
function validateLoginForm() {
  const formData = new FormData(loginForm);
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const errors = {
    email: email && loginForm.elements.email.validity.valid ? null : "올바른 이메일 주소를 입력해 주세요.",
    password: password ? null : "비밀번호를 입력해 주세요.",
  };
  let isValid = true;

  Object.entries(errors).forEach(([fieldName, message]) => {
    setLoginFieldError(fieldName, message);
    isValid = isValid && !message;
  });

  if (!isValid) {
    loginForm.querySelector('[aria-invalid="true"]')?.focus();
    return null;
  }

  return { email, password };
}

/**
 * 계정 존재 여부를 노출하지 않는 Supabase 원칙에 맞춰 로그인 실패 문구를 표시합니다.
 * @param {{code?: string}} error Supabase Auth 오류
 * @returns {string} 화면에 표시할 한국어 오류 문구
 */
function getLoginErrorMessage(error) {
  const knownErrors = {
    invalid_credentials: "이메일 또는 비밀번호를 확인해 주세요.",
    email_not_confirmed: "이메일 확인을 완료한 뒤 로그인해 주세요.",
    over_request_rate_limit: "로그인 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
    invalid_session_response: "로그인 세션을 확인하지 못했어요. 다시 시도해 주세요.",
    session_storage_failed: "브라우저 저장소를 사용할 수 없어 로그인 상태를 유지할 수 없어요.",
    supabase_config_missing: "Supabase 프로젝트 연결 설정을 확인해 주세요.",
  };

  return knownErrors[error.code] || "로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

/**
 * Supabase 비밀번호 인증으로 로그인하고 발급된 세션을 브라우저에 보관합니다.
 * 비밀번호 자체는 저장하지 않으며 다음 MY 단계에서 저장된 세션을 사용자 화면과 연결합니다.
 * @param {SubmitEvent} event 폼 제출 이벤트
 */
async function handleLoginSubmit(event) {
  event.preventDefault();
  loginStatus.hidden = true;
  loginStatus.className = "auth-form-status";
  let didStoreSession = false;

  const loginValues = validateLoginForm();
  if (!loginValues) {
    return;
  }

  loginSubmitButton.disabled = true;
  loginSubmitButton.textContent = "안전하게 로그인하는 중…";

  try {
    const authData = await requestSupabaseAuth("/token?grant_type=password", {
      method: "POST",
      body: loginValues,
    });
    let session = saveAuthSession(authData);
    didStoreSession = true;
    session = await loadAuthenticatedSession(session);

    const successTitle = document.createElement("strong");
    const successMessage = document.createElement("p");
    successTitle.textContent = "로그인했어요";
    successMessage.textContent = `${session.user.email || loginValues.email} 계정으로 안전하게 연결됐어요.`;
    loginStatus.classList.add("is-success");
    loginStatus.replaceChildren(successTitle, successMessage);
    loginStatus.hidden = false;
    loginForm.reset();
    renderAuthSession(session);
    await Promise.all([
      synchronizePointTransactions(session),
      synchronizeRewardOrders(session),
      synchronizeTodayUserMission(session),
    ]);
  } catch (error) {
    if (didStoreSession) {
      clearStoredAuthSession();
    }

    const errorTitle = document.createElement("strong");
    const errorMessage = document.createElement("p");
    errorTitle.textContent = "로그인 정보를 확인해 주세요";
    errorMessage.textContent = getLoginErrorMessage(error);
    loginStatus.classList.add("is-error");
    loginStatus.replaceChildren(errorTitle, errorMessage);
    loginStatus.hidden = false;
  } finally {
    loginSubmitButton.disabled = false;
    loginSubmitButton.textContent = "Supabase로 로그인";
  }
}

/**
 * Supabase에서 현재 기기 세션만 종료하고 성공했을 때 브라우저 토큰을 제거합니다.
 * 다른 기기의 로그인은 유지하도록 local 범위를 명시합니다.
 */
async function handleLogout() {
  let session = getStoredAuthSession();

  if (!session) {
    renderAuthSession(null);
    showAuthMode("login");
    return;
  }

  logoutStatus.hidden = true;
  logoutStatus.className = "auth-form-status";
  logoutButton.disabled = true;
  logoutButton.textContent = "현재 기기 세션을 종료하는 중…";

  try {
    // 만료됐거나 30초 안에 만료될 토큰은 먼저 갱신해 로그아웃 요청이 거부되지 않게 합니다.
    if (Number(session.expiresAt || 0) <= Math.floor(Date.now() / 1000) + 30) {
      session = await refreshAuthSession(session);
    }

    await requestSupabaseAuth("/logout?scope=local", {
      method: "POST",
      accessToken: session.accessToken,
    });

    if (!clearStoredAuthSession()) {
      const storageError = new Error("브라우저 세션을 제거하지 못했습니다.");
      storageError.code = "session_storage_failed";
      throw storageError;
    }
    renderAuthSession(null);
    showAuthMode("login");

    const successTitle = document.createElement("strong");
    const successMessage = document.createElement("p");
    successTitle.textContent = "로그아웃했어요";
    successMessage.textContent = "이 브라우저의 Supabase 세션을 안전하게 종료했어요.";
    loginStatus.className = "auth-form-status is-success";
    loginStatus.replaceChildren(successTitle, successMessage);
    loginStatus.hidden = false;
  } catch {
    const errorTitle = document.createElement("strong");
    const errorMessage = document.createElement("p");
    errorTitle.textContent = "로그아웃을 완료하지 못했어요";
    errorMessage.textContent = "서버 세션을 종료하지 못해 로그인 상태를 유지했어요. 잠시 후 다시 시도해 주세요.";
    logoutStatus.classList.add("is-error");
    logoutStatus.replaceChildren(errorTitle, errorMessage);
    logoutStatus.hidden = false;
  } finally {
    logoutButton.disabled = false;
    logoutButton.textContent = "이 기기에서 로그아웃";
  }
}

/**
 * 홈 요약 카드와 GREEN WALLET의 모든 포인트 표시를 같은 잔액으로 갱신합니다.
 * 포인트 데이터의 원본은 Supabase 원장 캐시이며 잔액을 별도 상태로 중복 저장하지 않습니다.
 */
function renderPointBalance() {
  const pointBalance = getPointBalance();
  const formattedBalance = pointBalance.toLocaleString("ko-KR");

  document.querySelectorAll("[data-current-points]").forEach((pointElement) => {
    pointElement.textContent = formattedBalance;
  });

  missionPointAward.dataset.pointBalance = String(pointBalance);
}

/**
 * 포인트 거래 시각을 지갑에서 읽기 쉬운 한국어 날짜와 시간으로 바꿉니다.
 * @param {Date|string} createdAt 거래 생성 시각
 * @returns {string} 화면에 표시할 날짜 문자열
 */
function formatPointTransactionDate(createdAt) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(createdAt));
}

/**
 * 한 건의 포인트 거래를 목록 항목으로 만듭니다.
 * 텍스트는 textContent로 넣어 이후 외부 데이터가 연결되어도 HTML로 실행되지 않게 합니다.
 * @param {{type: "earn"|"spend", amount: number, title: string, description: string, createdAt: Date|string}} transaction
 * @returns {HTMLLIElement} 완성된 거래 목록 항목
 */
function createPointHistoryItem(transaction) {
  const isEarn = transaction.type === "earn";
  const item = document.createElement("li");
  const icon = document.createElement("span");
  const copy = document.createElement("div");
  const title = document.createElement("strong");
  const description = document.createElement("p");
  const time = document.createElement("time");
  const amountBox = document.createElement("div");
  const typeLabel = document.createElement("span");
  const amount = document.createElement("strong");

  item.className = `point-history-item is-${transaction.type}`;
  icon.className = "point-history-icon";
  icon.textContent = isEarn ? "+" : "−";
  copy.className = "point-history-copy";
  title.textContent = transaction.title;
  description.textContent = transaction.description;
  time.dateTime = new Date(transaction.createdAt).toISOString();
  time.textContent = formatPointTransactionDate(transaction.createdAt);
  amountBox.className = "point-history-amount";
  typeLabel.textContent = isEarn ? "적립" : "사용";
  amount.textContent = `${isEarn ? "+" : "−"}${Math.abs(transaction.amount).toLocaleString("ko-KR")} P`;

  copy.append(title, description, time);
  amountBox.append(typeLabel, amount);
  item.append(icon, copy, amountBox);
  return item;
}

/**
 * 선택한 필터에 맞는 포인트 내역과 유형별 빈 상태를 표시합니다.
 */
function renderPointHistory() {
  const visibleTransactions = activePointFilter === "all"
    ? pointTransactions
    : pointTransactions.filter((transaction) => transaction.type === activePointFilter);

  pointFilterButtons.forEach((button) => {
    const isActive = button.dataset.pointFilter === activePointFilter;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });

  pointHistoryList.replaceChildren(...visibleTransactions.map(createPointHistoryItem));
  pointHistoryList.hidden = visibleTransactions.length === 0;
  pointHistoryEmpty.hidden = visibleTransactions.length > 0;
  document.querySelector("[data-point-history-count]").textContent = visibleTransactions.length;

  const emptyCopy = {
    all: {
      title: "아직 포인트 기록이 없어요",
      message: "GREEN MISSION에 성공하면 적립 내역이 여기에 표시돼요.",
    },
    earn: {
      title: "아직 적립 기록이 없어요",
      message: "GREEN MISSION 보상을 받으면 적립 기록이 생겨요.",
    },
    spend: {
      title: "아직 사용 기록이 없어요",
      message: "리워드 숍에서 포인트를 사용하면 이곳에서 확인할 수 있어요.",
    },
  };

  document.querySelector("[data-point-empty-title]").textContent = emptyCopy[activePointFilter].title;
  document.querySelector("[data-point-empty-message]").textContent = emptyCopy[activePointFilter].message;
}

/**
 * 한 개의 리워드 상품 데이터를 반응형 카드 요소로 만듭니다.
 * 상세 보기 버튼에는 상품 ID만 연결하고, 실제 내용은 상세창을 열 때 안전하게 채웁니다.
 * @param {{id: string, category: string, name: string, description: string, price: number, icon: string, tone: string}} product
 * @returns {HTMLElement} 완성된 상품 카드
 */
function createRewardProductCard(product) {
  const card = document.createElement("article");
  const visual = document.createElement("div");
  const categoryBadge = document.createElement("span");
  const icon = document.createElement("span");
  const copy = document.createElement("div");
  const category = document.createElement("p");
  const title = document.createElement("h3");
  const description = document.createElement("p");
  const footer = document.createElement("div");
  const price = document.createElement("strong");
  const detailButton = document.createElement("button");

  card.className = `reward-product-card reward-tone-${product.tone}`;
  card.dataset.rewardProductId = product.id;
  card.dataset.rewardProductCategory = product.category;
  visual.className = "reward-product-visual";
  categoryBadge.className = "reward-visual-category";
  categoryBadge.textContent = product.category;
  icon.className = "reward-product-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = product.icon;
  copy.className = "reward-product-copy";
  category.className = "reward-product-category";
  category.textContent = product.category;
  title.textContent = product.name;
  description.className = "reward-product-description";
  description.textContent = product.description;
  footer.className = "reward-product-footer";
  price.textContent = `${product.price.toLocaleString("ko-KR")} P`;
  detailButton.className = "reward-detail-button";
  detailButton.type = "button";
  detailButton.dataset.rewardDetail = product.id;
  detailButton.setAttribute("aria-label", `${product.name} 상세 보기`);
  detailButton.textContent = "상세 보기";

  visual.append(categoryBadge, icon);
  copy.append(category, title, description);
  footer.append(price, detailButton);
  card.append(visual, copy, footer);
  return card;
}

/**
 * 선택한 상품의 상세 정보를 모달에 채우고 엽니다.
 * Supabase 상품의 상세 정보와 현재 포인트 기준 구매 상태를 함께 표시합니다.
 * @param {string} productId 상세 정보를 확인할 상품 ID
 */
function openRewardDetail(productId) {
  const product = rewardProducts.find((rewardProduct) => rewardProduct.id === productId);

  if (!product) {
    return;
  }

  selectedRewardProductId = product.id;
  lastRewardFocusElement = document.activeElement;

  rewardDetailModal.querySelector("[data-reward-detail-category]").textContent = product.category;
  rewardDetailModal.querySelector("[data-reward-detail-title]").textContent = product.name;
  rewardDetailModal.querySelector("[data-reward-detail-description]").textContent = product.description;
  rewardDetailModal.querySelector("[data-reward-detail-type]").textContent = product.rewardType;
  rewardDetailModal.querySelector("[data-reward-detail-use]").textContent = product.howToUse;
  rewardDetailModal.querySelector("[data-reward-detail-validity]").textContent = product.validity;
  rewardDetailModal.querySelector("[data-reward-detail-price]").textContent = `${product.price.toLocaleString("ko-KR")} P`;

  const detailVisual = rewardDetailModal.querySelector("[data-reward-detail-visual]");
  detailVisual.className = `reward-detail-visual reward-tone-${product.tone}`;
  detailVisual.querySelector("[data-reward-detail-icon]").textContent = product.icon;
  resetRewardPurchasePanel(product);

  rewardDetailModal.hidden = false;
  rewardDetailModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("is-dialog-open");

  // 화면 전환이 반영된 뒤 닫기 버튼으로 초점을 옮겨 키보드 사용자를 돕습니다.
  window.requestAnimationFrame(() => rewardDetailCloseButton.focus());
}

/**
 * 상세창을 열 때 이전 상품의 구매 확인, 경고, 성공 상태를 초기화합니다.
 * @param {{name: string, price: number}} product 현재 상세 상품
 */
function resetRewardPurchasePanel(product) {
  rewardPurchaseWarning.hidden = true;
  rewardPurchaseConfirmation.hidden = true;
  rewardPurchaseSuccess.hidden = true;
  rewardPurchaseButton.hidden = false;
  rewardPurchaseButton.disabled = false;
  rewardPurchaseConfirmButton.disabled = false;
  rewardPurchaseCancelButton.disabled = false;
  rewardPurchaseConfirmButton.textContent = "구매 확정";
  rewardPurchaseButton.removeAttribute("aria-describedby");
  rewardPurchaseButton.textContent = `${product.price.toLocaleString("ko-KR")} P로 구매하기`;
}

/**
 * 현재 잔액과 상품 가격의 차이를 Red Warning으로 안내합니다.
 * Red는 포인트 부족이라는 비정상 상태에서만 사용합니다.
 * @param {{price: number}} product 구매하려는 상품
 */
function showRewardPurchaseWarning(product) {
  const shortage = Math.max(0, product.price - getPointBalance());

  rewardPurchaseConfirmation.hidden = true;
  rewardPurchaseSuccess.hidden = true;
  rewardPurchaseButton.hidden = false;
  rewardPurchaseWarning.querySelector("[data-reward-shortage]").textContent = shortage.toLocaleString("ko-KR");
  rewardPurchaseWarning.hidden = false;
  rewardPurchaseButton.setAttribute("aria-describedby", "reward-purchase-warning-message");
}

/**
 * 포인트가 충분할 때 상품명과 사용 포인트를 다시 확인하는 단계를 보여 줍니다.
 */
function requestRewardPurchase() {
  const product = rewardProducts.find((rewardProduct) => rewardProduct.id === selectedRewardProductId);

  if (!product) {
    return;
  }

  if (!currentAuthSession) {
    showToast("리워드를 구매하려면 먼저 로그인해 주세요.", "error");
    return;
  }

  if (getPointBalance() < product.price) {
    showRewardPurchaseWarning(product);
    return;
  }

  rewardPurchaseWarning.hidden = true;
  rewardPurchaseButton.removeAttribute("aria-describedby");
  rewardPurchaseConfirmation.querySelector("[data-reward-confirm-name]").textContent = product.name;
  rewardPurchaseConfirmation.querySelector("[data-reward-confirm-price]").textContent = `${product.price.toLocaleString("ko-KR")} P`;
  rewardPurchaseButton.hidden = true;
  rewardPurchaseConfirmation.hidden = false;
  window.requestAnimationFrame(() => rewardPurchaseConfirmButton.focus());
}

/**
 * 구매 확인을 취소하고 상세창의 구매 버튼으로 돌아갑니다.
 */
function cancelRewardPurchase() {
  rewardPurchaseConfirmation.hidden = true;
  rewardPurchaseButton.hidden = false;
  rewardPurchaseButton.focus();
}

/**
 * Supabase RPC가 서버의 실제 상품 가격과 잔액을 다시 검사해 주문과 포인트 차감을 한 번에 저장합니다.
 * @returns {Promise<object|null>} 완료된 Supabase 주문 또는 구매할 수 없을 때 null
 */
async function completeRewardPurchase() {
  const product = rewardProducts.find((rewardProduct) => rewardProduct.id === selectedRewardProductId);

  if (!product || rewardPurchasePending) {
    return null;
  }

  // 확인창을 띄운 뒤 잔액이 바뀌었을 가능성까지 고려해 서버 요청 직전에도 검사합니다.
  if (getPointBalance() < product.price) {
    showRewardPurchaseWarning(product);
    rewardPurchaseButton.focus();
    return null;
  }

  rewardPurchasePending = true;
  rewardPurchaseConfirmButton.disabled = true;
  rewardPurchaseCancelButton.disabled = true;
  rewardPurchaseConfirmButton.textContent = "구매 중...";

  try {
    const session = await getAuthenticatedWriteSession();
    const resultRows = await requestSupabaseData("/rpc/purchase_green_reward", {
      method: "POST",
      accessToken: session.accessToken,
      body: { p_reward_code: product.id },
    });
    const result = Array.isArray(resultRows) ? resultRows[0] : null;
    const completedOrder = normalizeRewardOrder({
      id: result?.order_id,
      reward_code: result?.reward_code,
      product_name: result?.product_name,
      category: result?.category,
      point_spent: result?.point_spent,
      reward_type: result?.reward_type,
      validity: result?.validity,
      status: result?.status,
      purchased_at: result?.purchased_at,
    });
    const savedTransaction = normalizePointTransaction({
      id: result?.transaction_id,
      transaction_type: "spend",
      reason: "reward_purchase",
      amount: result?.point_spent,
      balance_after: result?.balance_after,
      title: `${result?.product_name || product.name} 구매`,
      description: `GREEN REWARD SHOP · ${result?.category || product.category}`,
      created_at: result?.purchased_at,
    });

    if (!completedOrder || !savedTransaction) {
      const responseError = new Error("리워드 구매 응답을 확인할 수 없습니다.");
      responseError.code = "invalid_reward_purchase_response";
      throw responseError;
    }

    rewardOrders.unshift(completedOrder);
    pointTransactions.unshift(savedTransaction);
    renderRewardOrderHistory();
    renderPointBalance();
    renderPointHistory();
    renderGreenLevel();
    renderGreenReport();
    renderMyDashboard();

    rewardPurchaseConfirmation.hidden = true;
    rewardPurchaseWarning.hidden = true;
    rewardPurchaseSuccess.querySelector("[data-reward-success-name]").textContent = completedOrder.productName;
    rewardPurchaseSuccess.querySelector("[data-reward-remaining-points]").textContent = savedTransaction.balanceAfter.toLocaleString("ko-KR");
    rewardPurchaseSuccess.hidden = false;
    rewardPurchaseButton.hidden = true;
    rewardDetailCloseButton.focus();
    showToast(`${completedOrder.productName} 구매가 완료됐어요.`);
    return completedOrder;
  } catch (error) {
    const isInsufficientPoints = error.message?.includes("POINT가 부족");
    const isUnavailableReward = error.message?.includes("구매 가능한 리워드");

    if (isInsufficientPoints) {
      await synchronizePointTransactions(currentAuthSession);
      showRewardPurchaseWarning(product);
      showToast("GREEN POINT가 부족해 구매하지 못했어요.", "error");
    } else if (isUnavailableReward) {
      await loadRewardProducts();
      closeRewardDetail();
      showToast("현재 구매할 수 없는 리워드예요. 상품 목록을 새로 확인했어요.", "error");
    } else {
      showToast("리워드 구매를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
    }

    return null;
  } finally {
    rewardPurchasePending = false;
    rewardPurchaseConfirmButton.disabled = false;
    rewardPurchaseCancelButton.disabled = false;
    rewardPurchaseConfirmButton.textContent = "구매 확정";
  }
}

/**
 * 주문 시각을 구매내역에서 읽기 쉬운 한국어 날짜와 시간으로 표시합니다.
 * @param {Date|string} purchasedAt 구매 완료 시각
 * @returns {string} 화면용 구매 날짜
 */
function formatRewardOrderDate(purchasedAt) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(purchasedAt));
}

/**
 * 완료된 주문 한 건을 구매내역 카드로 만듭니다.
 * 상품 표시는 productId로 현재 Supabase 상품을 찾아 아이콘과 색상을 함께 표시합니다.
 * @param {{id: string, productId: string, productName: string, category: string, pointSpent: number, status: string, purchasedAt: Date|string}} order
 * @returns {HTMLLIElement} 완성된 구매내역 항목
 */
function createRewardOrderHistoryItem(order) {
  const product = rewardProducts.find((rewardProduct) => rewardProduct.id === order.productId);
  const item = document.createElement("li");
  const visual = document.createElement("span");
  const copy = document.createElement("div");
  const category = document.createElement("span");
  const title = document.createElement("strong");
  const purchasedAt = document.createElement("time");
  const meta = document.createElement("div");
  const status = document.createElement("span");
  const point = document.createElement("strong");

  item.className = "reward-order-item";
  item.dataset.rewardOrderId = order.id;
  visual.className = `reward-order-visual reward-tone-${product?.tone || "blue"}`;
  visual.setAttribute("aria-hidden", "true");
  visual.textContent = product?.icon || "🎁";
  copy.className = "reward-order-copy";
  category.textContent = order.category;
  title.textContent = order.productName;
  purchasedAt.dateTime = new Date(order.purchasedAt).toISOString();
  purchasedAt.textContent = formatRewardOrderDate(order.purchasedAt);
  meta.className = "reward-order-meta";
  status.textContent = order.status === "completed" ? "구매 완료" : "처리 중";
  point.textContent = `−${order.pointSpent.toLocaleString("ko-KR")} P`;

  copy.append(category, title, purchasedAt);
  meta.append(status, point);
  item.append(visual, copy, meta);
  return item;
}

/**
 * 현재 세션의 주문 배열을 구매내역 목록과 빈 상태에 반영합니다.
 */
function renderRewardOrderHistory() {
  rewardOrderList.replaceChildren(...rewardOrders.map(createRewardOrderHistoryItem));
  rewardOrderList.hidden = rewardOrders.length === 0;
  rewardOrderEmpty.hidden = rewardOrders.length > 0;
  rewardOrderSection.querySelector("[data-reward-order-count]").textContent = rewardOrders.length;
}

/**
 * 구매 완료 모달을 닫고 숍 하단의 구매내역으로 이동합니다.
 */
function viewRewardOrderHistory() {
  closeRewardDetail();

  window.requestAnimationFrame(() => {
    rewardOrderSection.scrollIntoView({ behavior: "smooth", block: "start" });
    rewardOrderSection.focus({ preventScroll: true });
  });
}

/**
 * 상품 상세창을 닫고 상세 보기를 눌렀던 요소로 초점을 돌려보냅니다.
 */
function closeRewardDetail() {
  if (rewardDetailModal.hidden) {
    return;
  }

  selectedRewardProductId = null;
  rewardDetailModal.hidden = true;
  rewardDetailModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("is-dialog-open");

  if (lastRewardFocusElement instanceof HTMLElement && document.contains(lastRewardFocusElement)) {
    lastRewardFocusElement.focus();
  }
}

/**
 * Supabase rewards 행을 현재 리워드 카드가 사용하는 안전한 화면 데이터로 바꿉니다.
 * 필수 값이 없으면 잘못된 상품을 임의로 노출하지 않고 전체 조회 오류로 처리합니다.
 * @param {object} row Supabase rewards 테이블의 한 행
 * @returns {object} 화면용 리워드 상품
 */
function normalizeRewardProduct(row) {
  const allowedCategories = ["FOOD", "LIFE", "CARRIER"];
  const allowedTones = ["sky", "mint", "blue"];
  const databaseId = Number(row.id);
  const price = Number(row.price_points);
  const requiredTextValues = [
    row.code,
    row.name,
    row.description,
    row.reward_type,
    row.how_to_use,
    row.validity,
  ];

  if (
    !Number.isSafeInteger(databaseId)
    || databaseId <= 0
    || !Number.isSafeInteger(price)
    || price <= 0
    || !allowedCategories.includes(row.category)
    || requiredTextValues.some((value) => typeof value !== "string" || !value.trim())
  ) {
    const productError = new Error("Supabase 리워드 상품 데이터 형식이 올바르지 않습니다.");
    productError.code = "invalid_reward_product";
    throw productError;
  }

  return {
    databaseId,
    id: row.code,
    category: row.category,
    name: row.name,
    description: row.description,
    price,
    icon: typeof row.icon === "string" && row.icon.trim() ? row.icon : "🎁",
    tone: allowedTones.includes(row.tone) ? row.tone : "blue",
    rewardType: row.reward_type,
    howToUse: row.how_to_use,
    validity: row.validity,
    stockQuantity: row.stock_quantity === null ? null : Number(row.stock_quantity),
  };
}

/**
 * RLS가 허용한 판매 가능 상품만 display_order 순서대로 Supabase에서 불러옵니다.
 * 조회 실패는 빈 카테고리와 구분해 Red 오류 상태와 토스트로 안내합니다.
 */
async function loadRewardProducts() {
  rewardCatalogState = "loading";
  renderRewardProducts();

  try {
    const rows = await requestSupabasePublicData(
      "/rewards?select=id,code,category,name,description,price_points,icon,tone,reward_type,how_to_use,validity,stock_quantity&order=display_order.asc,id.asc",
    );

    rewardProducts = rows.map(normalizeRewardProduct);
    rewardCatalogState = "ready";
  } catch (error) {
    rewardProducts = [];
    rewardCatalogState = "error";
    console.error("Supabase 리워드 상품 조회 실패", error);
    showToast("리워드 상품을 불러오지 못했어요. 잠시 후 새로고침해 주세요.", "error");
  }

  renderRewardProducts();
}

/**
 * 선택한 카테고리에 맞는 리워드 상품 목록과 개수를 표시합니다.
 */
function renderRewardProducts() {
  const categoryLabels = {
    ALL: "전체",
    FOOD: "푸드",
    LIFE: "라이프",
    CARRIER: "캐리어",
  };
  const visibleProducts = activeRewardCategory === "ALL"
    ? rewardProducts
    : rewardProducts.filter((product) => product.category === activeRewardCategory);
  const emptyIcon = rewardProductEmpty.querySelector("span");
  const emptyTitle = rewardProductEmpty.querySelector("strong");
  const emptyDescription = rewardProductEmpty.querySelector("p");

  rewardCategoryButtons.forEach((button) => {
    const isActive = button.dataset.rewardCategory === activeRewardCategory;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });

  rewardProductList.replaceChildren(...visibleProducts.map(createRewardProductCard));
  rewardProductList.hidden = visibleProducts.length === 0;
  rewardProductEmpty.classList.toggle("is-error", rewardCatalogState === "error");

  if (rewardCatalogState === "loading") {
    emptyIcon.textContent = "⏳";
    emptyTitle.textContent = "상품 정보를 불러오고 있어요";
    emptyDescription.textContent = "Supabase 리워드 카탈로그를 확인하는 중이에요.";
  } else if (rewardCatalogState === "error") {
    emptyIcon.textContent = "⚠️";
    emptyTitle.textContent = "상품 정보를 불러오지 못했어요";
    emptyDescription.textContent = "연결 상태를 확인한 뒤 새로고침해 주세요.";
  } else {
    emptyIcon.textContent = "🎁";
    emptyTitle.textContent = "해당 카테고리 상품을 준비 중이에요";
    emptyDescription.textContent = "다른 카테고리를 선택해 보세요.";
  }

  rewardProductEmpty.hidden = visibleProducts.length > 0;
  document.querySelector("[data-reward-count]").textContent = visibleProducts.length;
  document.querySelector("[data-reward-category-label]").textContent = categoryLabels[activeRewardCategory];
}

/**
 * 현재 날씨를 더위·고습도·일반 조건으로 나누고 연결할 Supabase 미션 코드를 고릅니다.
 * 비·안개·뇌우는 습도 수치가 잠시 낮게 관측돼도 고습도 미션을 우선하도록 WMO 코드도 함께 확인합니다.
 * @param {{source: string, temperature: number, humidity: number, weatherCode?: number}} weather 정규화된 현재 날씨
 * @returns {{code: string, reason: string, rule: string}} 선택할 미션 코드와 사용자 안내
 */
function getWeatherMissionSelection(weather) {
  const wetWeatherCodes = [45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];
  const weatherCode = Number(weather.weatherCode);
  const isHumidWeather = Number(weather.humidity) >= 70 || wetWeatherCodes.includes(weatherCode);
  const sourceLabel = weather.source === "open-meteo" ? "실시간 날씨" : "샘플 날씨";

  if (isHumidWeather) {
    return {
      code: "humidity-26-30",
      reason: `${sourceLabel} · 습도 70% 이상 또는 비 날씨 맞춤`,
      rule: "humid",
    };
  }

  if (Number(weather.temperature) >= 30) {
    return {
      code: "temperature-26-60",
      reason: `${sourceLabel} · 외부온도 30℃ 이상 맞춤`,
      rule: "hot",
    };
  }

  return {
    code: "mild-26-30",
    reason: `${sourceLabel} · 외부온도 30℃ 미만 맞춤`,
    rule: "mild",
  };
}

/**
 * Supabase missions 행을 앱에서 사용하는 미션 구조로 바꾸고 허용 범위를 검증합니다.
 * 사용자 참여 기록을 복원할 때는 당시 저장된 보상·시간·온도 스냅샷을 같은 형식으로 전달합니다.
 * @param {object} row missions 테이블 또는 참여 기록과 결합한 미션 행
 * @returns {object} 검증된 화면용 미션
 */
function normalizeMissionDefinition(row) {
  const reward = Number(row?.reward_points);
  const durationMinutes = Number(row?.duration_minutes);
  const minimumTemperature = Number(row?.minimum_temperature);
  const isValid = typeof row?.code === "string"
    && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.code)
    && typeof row?.title === "string"
    && row.title.length >= 1
    && typeof row?.description === "string"
    && row.description.length >= 1
    && Number.isInteger(reward)
    && reward >= 0
    && Number.isInteger(durationMinutes)
    && durationMinutes >= 1
    && durationMinutes <= 1440
    && Number.isFinite(minimumTemperature)
    && minimumTemperature >= 16
    && minimumTemperature <= 32;

  if (!isValid) {
    const responseError = new Error("Supabase 미션 응답 형식을 확인할 수 없습니다.");
    responseError.code = "invalid_mission_definition";
    throw responseError;
  }

  return {
    source: "supabase",
    code: row.code,
    title: row.title,
    description: row.description,
    reward,
    durationMinutes,
    minimumTemperature,
    status: "참여 전",
  };
}

/**
 * RLS가 공개한 활성 미션 한 건을 Supabase 카탈로그에서 읽습니다.
 * anon 역할은 SELECT만 허용되므로 브라우저에서 미션 정의를 수정할 수 없습니다.
 * @param {string} missionCode 날씨 규칙으로 선택한 안정적인 미션 코드
 * @returns {Promise<object>} 검증된 화면용 미션
 */
async function loadMissionDefinition(missionCode) {
  const rows = await requestSupabasePublicData(
    `/missions?select=code,title,description,reward_points,duration_minutes,minimum_temperature&code=eq.${encodeURIComponent(missionCode)}&limit=1`,
  );

  if (rows.length !== 1) {
    const responseError = new Error("참여 가능한 날씨 미션을 찾을 수 없습니다.");
    responseError.code = "weather_mission_not_found";
    throw responseError;
  }

  return normalizeMissionDefinition(rows[0]);
}

/**
 * 날씨에 맞는 Supabase 미션을 카드에 반영합니다.
 * 로그인 사용자의 오늘 기록이 있으면 그 미션을 잠가 날씨 갱신이나 여러 탭에서도 목표가 바뀌지 않게 합니다.
 * @param {object} weather 정규화된 현재 날씨
 * @returns {Promise<object>} 최종 적용된 오늘의 미션
 */
async function synchronizeWeatherMission(weather) {
  currentWeather = weather;

  if (missionLockedToRecord) {
    return todayMission;
  }

  const selection = getWeatherMissionSelection(weather);
  const requestVersion = ++missionSelectionVersion;
  missionSelectionPending = true;
  todayMission = {
    ...todayMission,
    selectionReason: "Supabase에서 날씨 맞춤 미션을 확인하고 있어요.",
    selectionState: "loading",
  };
  renderTodayMission(todayMission);
  renderMissionParticipation(missionParticipation.state);

  try {
    const mission = await loadMissionDefinition(selection.code);
    if (missionLockedToRecord || requestVersion !== missionSelectionVersion) {
      return todayMission;
    }

    todayMission = {
      ...mission,
      selectionReason: selection.reason,
      selectionState: "ready",
      weatherRule: selection.rule,
    };
    renderTodayMission(todayMission);
    renderMissionParticipation(missionParticipation.state);
    renderMyDashboard();
    renderGreenReport();
    return todayMission;
  } catch {
    if (!missionLockedToRecord && requestVersion === missionSelectionVersion) {
      todayMission = {
        ...todayMission,
        selectionReason: "미션 카탈로그 연결 오류 · 기본 미션으로 참여할 수 있어요.",
        selectionState: "error",
      };
      renderTodayMission(todayMission);
      renderMissionParticipation(missionParticipation.state);
    }
    return todayMission;
  } finally {
    if (requestVersion === missionSelectionVersion) {
      missionSelectionPending = false;
      renderMissionParticipation(missionParticipation.state);
    }
  }
}

/**
 * 오늘의 미션 카드에 날짜와 날씨 맞춤 미션 정보를 표시합니다.
 * 참여 상태는 별도 렌더링 함수에서 갱신하며 최초 화면은 '참여 전'으로 시작합니다.
 * @param {{title: string, description: string, reward: number, durationMinutes: number, minimumTemperature: number, status: string, selectionReason?: string, selectionState?: string}} mission
 */
function renderTodayMission(mission) {
  const missionDate = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
  }).format(new Date());

  document.querySelector("[data-mission-date]").textContent = missionDate;
  document.querySelector("[data-mission-status]").textContent = mission.status;
  document.querySelector("[data-mission-title]").textContent = mission.title;
  document.querySelector("[data-mission-description]").textContent = mission.description;
  document.querySelector("[data-mission-reward]").textContent = mission.reward.toLocaleString("ko-KR");
  document.querySelector("[data-mission-duration]").textContent = mission.durationMinutes;
  document.querySelector("[data-mission-temperature]").textContent = mission.minimumTemperature;
  document.querySelector("[data-mission-temperature-condition]").textContent = mission.minimumTemperature;
  missionWeatherContext.textContent = mission.selectionReason || "현재 날씨에 맞춘 GREEN MISSION";
  missionWeatherContext.classList.toggle("is-loading", mission.selectionState === "loading");
  missionWeatherContext.classList.toggle("is-error", mission.selectionState === "error");
}

/**
 * 쓰기 요청 전에 현재 Supabase 세션을 확인하고 만료 직전이면 안전하게 갱신합니다.
 * @returns {Promise<object>} 쓰기에 사용할 검증된 런타임 세션
 */
async function getAuthenticatedWriteSession() {
  if (!currentAuthSession) {
    const authError = new Error("로그인이 필요한 요청입니다.");
    authError.code = "auth_required";
    throw authError;
  }

  let session = currentAuthSession;

  if (Number(session.expiresAt || 0) <= Math.floor(Date.now() / 1000) + 30) {
    session = await refreshAuthSession(session);
    session = await loadAuthenticatedSession(session);
    renderAuthSession(session);
  }

  return session;
}

/**
 * Supabase RPC가 반환한 사용자 미션 행을 화면 상태에 맞는 안전한 값으로 변환합니다.
 * @param {object} row user_missions 기반 RPC 응답 한 행
 * @returns {object} 검증된 화면용 미션 참여 기록
 */
function normalizeUserMissionRecord(row) {
  const knownStates = ["running", "success", "failed"];
  const elapsedMinutes = Number(row?.elapsed_minutes);
  const startedAt = row?.started_at ? new Date(row.started_at) : null;
  const completedAt = row?.completed_at ? new Date(row.completed_at) : null;
  const rewardGrantedAt = row?.reward_granted_at ? new Date(row.reward_granted_at) : null;

  if (
    !row?.user_mission_id
    || !knownStates.includes(row.status)
    || !Number.isFinite(elapsedMinutes)
    || elapsedMinutes < 0
    || elapsedMinutes > todayMission.durationMinutes
    || (startedAt && Number.isNaN(startedAt.getTime()))
    || (completedAt && Number.isNaN(completedAt.getTime()))
    || (rewardGrantedAt && Number.isNaN(rewardGrantedAt.getTime()))
  ) {
    const responseError = new Error("미션 기록 응답을 확인할 수 없습니다.");
    responseError.code = "invalid_user_mission_response";
    throw responseError;
  }

  return {
    id: row.user_mission_id,
    state: row.status,
    elapsedMinutes,
    startedAt,
    completedAt,
    failureReason: row.failure_reason || null,
    rewardGranted: Boolean(row.reward_granted),
    rewardGrantedAt,
  };
}

/**
 * 서버에서 확인된 사용자 미션 기록을 현재 화면 상태에 반영합니다.
 * @param {object} record normalizeUserMissionRecord가 반환한 기록
 */
function applyUserMissionRecord(record) {
  missionParticipation.id = record.id;
  missionParticipation.state = record.state;
  missionParticipation.elapsedMinutes = record.elapsedMinutes;
  missionParticipation.startedAt = record.startedAt;
  missionParticipation.completedAt = record.completedAt;
  missionParticipation.failureReason = record.failureReason;
  missionParticipation.rewardGranted = record.rewardGranted;
  missionParticipation.rewardGrantedAt = record.rewardGrantedAt;
  missionParticipation.rewardSaveError = null;
}

/**
 * 로그아웃 시 이전 사용자의 미션 기록이 다음 사용자 화면에 남지 않도록 초기화합니다.
 */
function clearUserMissionRecord() {
  const shouldRestoreWeatherMission = missionLockedToRecord;
  missionLockedToRecord = false;
  missionParticipation.id = null;
  missionParticipation.state = "ready";
  missionParticipation.startedAt = null;
  missionParticipation.elapsedMinutes = 0;
  missionParticipation.completedAt = null;
  missionParticipation.failureReason = null;
  missionParticipation.rewardGranted = false;
  missionParticipation.rewardGrantedAt = null;
  missionParticipation.rewardSaveError = null;
  renderMissionParticipation(missionParticipation.state);

  if (shouldRestoreWeatherMission) {
    synchronizeWeatherMission(currentWeather);
  }
}

/**
 * Supabase 미션 날짜 기준과 일치하도록 현재 서울 날짜를 YYYY-MM-DD 형식으로 만듭니다.
 * 사용자의 기기 시간대가 달라도 같은 날의 GREEN MISSION 기록을 조회할 수 있습니다.
 * @returns {string} 서울 기준 날짜 키
 */
function getSeoulDateKey() {
  const dateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/**
 * 로그인 사용자의 오늘 미션 기록과 당시 목표 스냅샷을 RLS가 적용된 Data API에서 한 건만 읽습니다.
 * 기록이 있으면 날씨가 바뀌어도 그 미션을 유지하고, 다른 사용자의 ID는 쿼리로 받지 않습니다.
 * @param {object} session Supabase에서 검증된 현재 런타임 세션
 * @returns {Promise<object|null>} 복원된 미션 기록 또는 오늘 기록이 없을 때 null
 */
async function loadTodayUserMission(session) {
  const missionDate = getSeoulDateKey();
  const rows = await requestSupabaseData(
    `/user_missions?select=id,status,elapsed_minutes,started_at,completed_at,failure_reason,reward_granted,reward_granted_at,reward_points,goal_duration_minutes,goal_minimum_temperature,missions!inner(code,title,description)&mission_date=eq.${missionDate}&order=created_at.desc&limit=1`,
    { accessToken: session.accessToken },
  );

  if (!Array.isArray(rows)) {
    const dataError = new Error("미션 참여 기록 응답 형식을 확인할 수 없습니다.");
    dataError.code = "invalid_user_missions_response";
    throw dataError;
  }

  if (rows.length === 0) {
    clearUserMissionRecord();
    return null;
  }

  const row = rows[0];
  const storedMission = normalizeMissionDefinition({
    ...row.missions,
    reward_points: row.reward_points,
    duration_minutes: row.goal_duration_minutes,
    minimum_temperature: row.goal_minimum_temperature,
  });
  missionLockedToRecord = true;
  missionSelectionVersion += 1;
  missionSelectionPending = false;
  todayMission = {
    ...storedMission,
    selectionReason: "오늘 처음 선택한 날씨 미션 · 참여 기록 유지",
    selectionState: "ready",
    weatherRule: "stored",
  };
  renderTodayMission(todayMission);

  const record = normalizeUserMissionRecord({
    ...row,
    user_mission_id: row.id,
  });
  applyUserMissionRecord(record);
  renderMissionParticipation(record.state);
  renderMyDashboard();
  renderGreenReport();
  return record;
}

/**
 * 미션 복원 실패가 로그인 자체를 취소하지 않도록 별도 동기화하고 Red 오류로 안내합니다.
 * @param {object} session Supabase에서 검증된 현재 런타임 세션
 * @returns {Promise<boolean>} 미션 기록 동기화 성공 여부
 */
async function synchronizeTodayUserMission(session) {
  try {
    await loadTodayUserMission(session);
    return true;
  } catch {
    clearUserMissionRecord();
    showToast("오늘의 GREEN MISSION 기록을 불러오지 못했어요. 연결을 확인해 주세요.", "error");
    return false;
  }
}

/**
 * 미션 RPC를 현재 사용자 토큰으로 호출하고 응답 한 행을 화면용 기록으로 변환합니다.
 * @param {string} rpcName 호출할 제한된 Supabase RPC 이름
 * @param {object} body RPC 파라미터
 * @returns {Promise<object>} 정규화된 사용자 미션 기록
 */
async function saveUserMissionRecord(rpcName, body) {
  const session = await getAuthenticatedWriteSession();
  const rows = await requestSupabaseData(`/rpc/${rpcName}`, {
    method: "POST",
    accessToken: session.accessToken,
    body,
  });
  const row = Array.isArray(rows) ? rows[0] : null;
  return normalizeUserMissionRecord(row);
}

/**
 * 미션 참여 상태에 맞춰 배지, 안내 문구, 시작 버튼을 함께 갱신합니다.
 * @param {"ready"|"running"|"success"|"failed"} state 현재 미션 참여 상태
 */
function renderMissionParticipation(state) {
  const isRunning = state === "running";
  const isSuccess = state === "success";
  const isFailed = state === "failed";
  const isParticipating = state !== "ready";
  const statusBadge = document.querySelector("[data-mission-status]");
  const stateBox = document.querySelector("[data-mission-state]");

  statusBadge.textContent = isSuccess ? "성공" : isFailed ? "실패" : isRunning ? "진행 중" : "참여 전";
  statusBadge.classList.toggle("is-running", isRunning);
  statusBadge.classList.toggle("is-success", isSuccess);
  statusBadge.classList.toggle("is-failed", isFailed);
  missionCard.classList.toggle("is-running", isRunning);
  missionCard.classList.toggle("is-success", isSuccess);
  missionCard.classList.toggle("is-failed", isFailed);
  stateBox.classList.toggle("is-running", isRunning);
  stateBox.classList.toggle("is-success", isSuccess);
  stateBox.classList.toggle("is-failed", isFailed);

  document.querySelector("[data-mission-state-icon]").textContent = isSuccess
    ? "🏆"
    : isFailed
      ? "⚠️"
      : isRunning
        ? "❄️"
        : "🌱";
  document.querySelector("[data-mission-state-title]").textContent = isSuccess
    ? "GREEN MISSION 성공!"
    : isFailed
      ? "미션 조건을 지키지 못했어요"
    : isRunning
      ? "GREEN MISSION에 참여했어요"
      : "아직 미션 참여 전이에요";
  document.querySelector("[data-mission-state-message]").textContent = isSuccess
    ? missionParticipation.rewardGranted
      ? `${todayMission.reward.toLocaleString("ko-KR")} GREEN POINT가 Supabase에 저장됐어요.`
      : missionParticipation.rewardSaveError || "미션 성공을 확인했어요. GREEN POINT를 안전하게 저장하고 있어요."
    : isFailed
      ? "가상 에어컨 상태를 정상으로 바꾼 뒤 다시 도전해 보세요."
    : isRunning
      ? "현재 조건을 확인하고 시간 +30분 버튼으로 미션을 진행해 보세요."
      : "준비가 되었다면 아래 버튼으로 참여해 보세요.";

  missionProgressPanel.hidden = !isParticipating;
  missionPointAward.hidden = !isSuccess || !missionParticipation.rewardGranted;
  document.querySelector("[data-point-award-value]").textContent = todayMission.reward.toLocaleString("ko-KR");
  missionStartButton.disabled = missionSelectionPending || missionRequestPending || isRunning || isSuccess;
  missionStartButton.textContent = missionSelectionPending
    ? "날씨 미션 확인 중…"
    : missionRequestPending
    ? "Supabase에 기록하는 중…"
    : isSuccess
    ? "미션 성공 완료"
    : isFailed
      ? "미션 다시 도전하기"
      : isRunning
        ? "미션 진행 중"
        : "미션 시작하기";

  if (isParticipating) {
    renderMissionProgress();
  }
}

/**
 * 오늘의 미션 참여를 시작합니다.
 * 포인트를 사용자별로 저장해야 하므로 로그인된 Supabase 세션에서만 참여를 시작합니다.
 */
async function startMission() {
  const isRetry = missionParticipation.state === "failed";

  if (!currentAuthSession) {
    navigateToPage("my");
    showAuthMode("login");
    showToast("GREEN MISSION 참여와 포인트 적립은 로그인 후 이용해 주세요.", "error");
    return;
  }

  if (missionRequestPending || (missionParticipation.state !== "ready" && !isRetry)) {
    return;
  }

  missionRequestPending = true;
  renderMissionParticipation(missionParticipation.state);

  try {
    const record = await saveUserMissionRecord("start_green_mission", {
      p_mission_code: todayMission.code,
    });
    applyUserMissionRecord(record);
    await synchronizeTodayUserMission(currentAuthSession);

    // 실패 후 재도전이 DB에 저장된 뒤 가상 에어컨도 정상 상태로 되돌립니다.
    if (isRetry) {
      selectAirconScenario("normal");
    }

    showToast(
      missionParticipation.state === "success"
        ? "오늘의 GREEN MISSION은 이미 성공했어요."
        : isRetry
          ? "재도전 상태가 Supabase에 저장됐어요!"
          : "GREEN MISSION 참여가 Supabase에 저장됐어요!",
    );
  } catch {
    showToast("미션 참여 기록을 Supabase에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
  } finally {
    missionRequestPending = false;
    renderMissionParticipation(missionParticipation.state);
  }
}

/**
 * 현재 가상 에어컨 값이 오늘의 미션 조건을 만족하는지 확인합니다.
 * 센서 오류처럼 숫자 온도를 확인할 수 없는 상태도 조건 위반으로 처리합니다.
 * @returns {{passed: boolean, powerValid: boolean, temperatureValid: boolean, aircon: object, warningTitle: string, warningMessage: string}}
 */
function evaluateMissionConditions() {
  const aircon = airconScenarios[activeAirconScenarioName] || airconScenarios.normal;
  const powerValid = aircon.power === "ON";
  const hasTemperature = typeof aircon.temperature === "number";
  const temperatureValid = hasTemperature && aircon.temperature >= todayMission.minimumTemperature;
  let warningTitle = "";
  let warningMessage = "";

  if (!powerValid) {
    warningTitle = "에어컨 전원이 꺼져 있어요";
    warningMessage = "POWER를 ON으로 변경한 뒤 시간을 다시 진행해 주세요.";
  } else if (!hasTemperature) {
    warningTitle = "온도 센서를 확인할 수 없어요";
    warningMessage = "센서 오류를 해결한 뒤 미션 조건을 다시 확인해 주세요.";
  } else if (!temperatureValid) {
    warningTitle = "설정온도가 너무 낮아요";
    warningMessage = `${todayMission.minimumTemperature}℃ 이상으로 맞춘 뒤 시간을 다시 진행해 주세요.`;
  }

  return {
    passed: powerValid && temperatureValid,
    powerValid,
    temperatureValid,
    aircon,
    warningTitle,
    warningMessage,
  };
}

/**
 * 현재 에어컨의 POWER와 설정온도를 진행 패널에 표시합니다.
 * 조건 위반 항목과 경고만 Red 계열로 바꾸고 정상 항목은 Blue를 유지합니다.
 * @param {ReturnType<typeof evaluateMissionConditions>} conditions 검사한 미션 조건
 */
function renderMissionConditions(conditions) {
  const powerCondition = document.querySelector("[data-current-condition='power']");
  const temperatureCondition = document.querySelector("[data-current-condition='temperature']");

  document.querySelector("[data-current-power]").textContent = conditions.aircon.power;
  document.querySelector("[data-current-temperature]").textContent = conditions.aircon.temperature;
  powerCondition.classList.toggle("is-invalid", !conditions.powerValid);
  temperatureCondition.classList.toggle("is-invalid", !conditions.temperatureValid);
  missionWarning.hidden = conditions.passed;

  if (!conditions.passed) {
    document.querySelector("[data-mission-warning-title]").textContent = conditions.warningTitle;
    document.querySelector("[data-mission-warning-message]").textContent = conditions.warningMessage;
  }
}

/**
 * 누적된 가상 시간을 퍼센트, 단계, 진행 막대로 함께 표시합니다.
 * 성공과 실패가 확정되면 시간 버튼을 잠가 중복 결과 처리를 막습니다.
 */
function renderMissionProgress() {
  const elapsedMinutes = missionParticipation.elapsedMinutes;
  const progressPercent = Math.min(100, Math.round((elapsedMinutes / todayMission.durationMinutes) * 100));
  const totalSteps = Math.max(1, Math.ceil(todayMission.durationMinutes / 30));
  const progressStep = Math.min(totalSteps, Math.floor(elapsedMinutes / 30));

  document.querySelector("[data-progress-minutes]").textContent = elapsedMinutes;
  document.querySelector("[data-progress-goal]").textContent = todayMission.durationMinutes;
  document.querySelector("[data-progress-percent]").textContent = progressPercent;
  document.querySelector("[data-progress-step]").textContent = `${progressStep} / ${totalSteps} STEP`;
  document.querySelector("[data-progress-fill]").style.width = `${progressPercent}%`;
  missionProgressTrack.setAttribute("aria-valuenow", String(progressPercent));

  const isSuccess = missionParticipation.state === "success";
  const isFailed = missionParticipation.state === "failed";
  missionAdvanceButton.disabled = missionRequestPending || isSuccess || isFailed;
  missionAdvanceButton.textContent = missionRequestPending
    ? "Supabase에 기록하는 중…"
    : isSuccess
      ? "미션 성공"
      : isFailed
        ? "미션 실패"
        : "시간 +30분";
  renderMissionConditions(evaluateMissionConditions());
}

/**
 * 버튼 한 번에 가상 시간을 30분 진행합니다.
 * 현재 에어컨 조건이 유효하지 않으면 시간을 증가시키지 않고 실패로 확정합니다.
 */
async function advanceMissionTime() {
  if (missionParticipation.state !== "running" || missionRequestPending) {
    return;
  }

  const conditions = evaluateMissionConditions();
  renderMissionConditions(conditions);
  missionRequestPending = true;
  renderMissionParticipation(missionParticipation.state);

  try {
    if (!conditions.passed) {
      const failedRecord = await saveUserMissionRecord("record_green_mission_progress", {
        p_mission_code: todayMission.code,
        p_elapsed_minutes: missionParticipation.elapsedMinutes,
        p_status: "failed",
        p_failure_reason: conditions.warningTitle,
      });
      applyUserMissionRecord(failedRecord);
      showToast("미션 조건 위반과 실패 기록이 Supabase에 저장됐어요.", "error");
      return;
    }

    const nextElapsedMinutes = Math.min(
      todayMission.durationMinutes,
      missionParticipation.elapsedMinutes + 30,
    );

    if (nextElapsedMinutes >= todayMission.durationMinutes) {
      const rewardResult = await grantMissionReward(conditions, nextElapsedMinutes);

      if (!rewardResult.confirmed) {
        showToast(rewardResult.message, "error");
      } else if (rewardResult.synced) {
        showToast(
          rewardResult.awarded
            ? `미션 성공 기록과 +${todayMission.reward.toLocaleString("ko-KR")} GREEN POINT가 Supabase에 저장됐어요.`
            : "오늘의 미션 성공 기록과 보상이 이미 저장되어 있어요.",
        );
      }
      return;
    }

    const runningRecord = await saveUserMissionRecord("record_green_mission_progress", {
      p_mission_code: todayMission.code,
      p_elapsed_minutes: nextElapsedMinutes,
      p_status: "running",
      p_failure_reason: null,
    });
    applyUserMissionRecord(runningRecord);
    showToast("가상 시간 30분 진행 기록이 Supabase에 저장됐어요.");
  } catch {
    showToast("미션 진행 기록을 Supabase에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
  } finally {
    missionRequestPending = false;
    renderMissionParticipation(missionParticipation.state);
  }
}

/**
 * 성공한 시뮬레이션 값을 제한된 Supabase RPC에 전달해 GREEN POINT를 원자적으로 저장합니다.
 * 보상액과 사용자 ID는 브라우저가 보내지 않으며 DB의 미션과 auth.uid()에서 결정됩니다.
 * @param {object} conditions 성공 시점에 확인한 가상 에어컨 조건
 * @param {number} elapsedMinutes 서버에 기록할 최종 진행 시간
 * @returns {Promise<{confirmed: boolean, awarded: boolean, synced: boolean, message: string}>} 저장 및 지갑 동기화 결과
 */
async function grantMissionReward(conditions, elapsedMinutes) {
  if (missionParticipation.rewardGranted) {
    return { confirmed: false, awarded: false, synced: false, message: "지급할 수 있는 미션 보상이 없어요." };
  }

  if (!currentAuthSession) {
    missionParticipation.rewardSaveError = "GREEN POINT를 받으려면 먼저 로그인해 주세요.";
    return {
      confirmed: false,
      awarded: false,
      synced: false,
      message: missionParticipation.rewardSaveError,
    };
  }

  try {
    const session = await getAuthenticatedWriteSession();

    const resultRows = await requestSupabaseData("/rpc/complete_green_mission", {
      method: "POST",
      accessToken: session.accessToken,
      body: {
        p_mission_code: todayMission.code,
        p_elapsed_minutes: elapsedMinutes,
        p_set_temperature: conditions.aircon.temperature,
        p_aircon_power: conditions.aircon.power === "ON",
        p_aircon_severity: conditions.aircon.severity,
      },
    });
    const result = Array.isArray(resultRows) ? resultRows[0] : null;

    if (!result?.transaction_id || !Number.isFinite(Number(result.balance_after))) {
      const responseError = new Error("포인트 저장 결과를 확인할 수 없습니다.");
      responseError.code = "invalid_point_reward_response";
      throw responseError;
    }

    missionParticipation.id = result.user_mission_id;
    missionParticipation.state = "success";
    missionParticipation.elapsedMinutes = elapsedMinutes;
    missionParticipation.completedAt = new Date();
    missionParticipation.failureReason = null;
    missionParticipation.rewardGranted = true;
    missionParticipation.rewardGrantedAt = new Date();
    missionParticipation.rewardSaveError = null;
    const synced = await synchronizePointTransactions(session);

    return {
      confirmed: true,
      awarded: Boolean(result.awarded),
      synced,
      message: "",
    };
  } catch (error) {
    const isConditionError = error.code === "22023";
    const isAuthError = error.code === "42501" || error.code === "http_401" || error.code === "http_403";
    missionParticipation.rewardSaveError = isConditionError
      ? "Supabase에서 미션 성공 조건을 확인하지 못했어요. 조건을 확인하고 다시 도전해 주세요."
      : isAuthError
        ? "로그인 세션을 확인할 수 없어요. 다시 로그인해 주세요."
        : "GREEN POINT를 Supabase에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.";

    return {
      confirmed: false,
      awarded: false,
      synced: false,
      message: missionParticipation.rewardSaveError,
    };
  }
}

/**
 * WMO 날씨 코드를 사용자가 이해하기 쉬운 한국어 상태와 냉방 안내로 바꿉니다.
 * 날씨 조건별 미션 선택에서도 이 코드 값을 비·안개·뇌우 조건 판별에 재사용합니다.
 * @param {number} weatherCode Open-Meteo current.weather_code 값
 * @returns {{condition: string, summary: string}}
 */
function getWeatherDescription(weatherCode) {
  if (weatherCode === 0) {
    return { condition: "맑음", summary: "햇볕이 강할 수 있어요. 무리한 냉방보다 적정 온도를 지켜보세요." };
  }

  if ([1, 2].includes(weatherCode)) {
    return { condition: "구름 조금", summary: "구름 사이로 햇볕이 보여요. 실내외 온도 차를 줄여 시원함을 오래 유지해 보세요." };
  }

  if (weatherCode === 3) {
    return { condition: "흐림", summary: "구름이 많은 날이에요. 실내 열기를 먼저 환기한 뒤 냉방을 시작해 보세요." };
  }

  if ([45, 48].includes(weatherCode)) {
    return { condition: "안개", summary: "안개가 낀 날이에요. 습도를 확인하고 제습 모드를 알맞게 활용해 보세요." };
  }

  if ([51, 53, 55, 56, 57].includes(weatherCode)) {
    return { condition: "이슬비", summary: "가벼운 비로 습도가 높을 수 있어요. 과도한 냉방보다 쾌적한 습도를 유지해 보세요." };
  }

  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(weatherCode)) {
    return { condition: "비", summary: "비가 내려 습도가 높아요. 문을 닫고 제습과 적정 온도를 함께 지켜보세요." };
  }

  if ([71, 73, 75, 77, 85, 86].includes(weatherCode)) {
    return { condition: "눈", summary: "눈이 오는 날이에요. 냉방 대신 실내 환기와 에너지 절약 상태를 확인해 보세요." };
  }

  if ([95, 96, 99].includes(weatherCode)) {
    return { condition: "뇌우", summary: "천둥·번개가 예상돼요. 외출과 환기를 줄이고 기기 전원 상태를 안전하게 확인하세요." };
  }

  return { condition: "날씨 확인 중", summary: "현재 날씨 코드를 확인하고 있어요. 적정 온도 냉방 습관을 이어가 보세요." };
}

/**
 * 공개 날씨 API 호출 주소를 URLSearchParams로 조립해 인코딩 실수를 방지합니다.
 * 현재 화면에 필요한 온도·습도·날씨 코드만 요청해 응답 크기와 호출 비용을 줄입니다.
 * @returns {string} Open-Meteo 현재 날씨 요청 URL
 */
function buildWeatherApiUrl() {
  const query = new URLSearchParams({
    latitude: String(WEATHER_API_CONFIG.latitude),
    longitude: String(WEATHER_API_CONFIG.longitude),
    current: "temperature_2m,relative_humidity_2m,weather_code",
    timezone: WEATHER_API_CONFIG.timezone,
    forecast_days: "1",
  });

  return `${WEATHER_API_CONFIG.endpoint}?${query.toString()}`;
}

/**
 * 외부 API 응답을 앱 내부 날씨 형식으로 변환하면서 범위와 필수 값을 확인합니다.
 * 잘못된 숫자를 그대로 화면이나 다음 단계의 미션 조건에 사용하지 않도록 즉시 오류로 처리합니다.
 * @param {object} responseBody Open-Meteo JSON 응답
 * @returns {{source: string, location: string, condition: string, temperature: number, humidity: number, summary: string, weatherCode: number, observedAt: string}}
 */
function normalizeWeatherApiResponse(responseBody) {
  const current = responseBody?.current;
  const temperature = Number(current?.temperature_2m);
  const humidity = Number(current?.relative_humidity_2m);
  const weatherCode = Number(current?.weather_code);
  const observedAt = typeof current?.time === "string" ? current.time : "";
  const isValid = Number.isFinite(temperature)
    && temperature >= -90
    && temperature <= 60
    && Number.isFinite(humidity)
    && humidity >= 0
    && humidity <= 100
    && Number.isInteger(weatherCode)
    && weatherCode >= 0
    && weatherCode <= 99
    && observedAt.length > 0;

  if (!isValid) {
    const responseError = new Error("날씨 API 응답 형식이 올바르지 않습니다.");
    responseError.code = "invalid_weather_response";
    throw responseError;
  }

  const description = getWeatherDescription(weatherCode);
  return {
    source: "open-meteo",
    location: WEATHER_API_CONFIG.location,
    condition: description.condition,
    temperature: Math.round(temperature),
    humidity: Math.round(humidity),
    summary: description.summary,
    weatherCode,
    observedAt,
  };
}

/**
 * 날씨 출처의 로딩·성공·오류 상태를 색상과 문구로 명확히 구분합니다.
 * API 장애는 요구사항에 따라 Red로 표시하되 샘플 데이터로 홈 화면 기능은 유지합니다.
 * @param {"loading"|"live"|"error"} state 현재 날씨 연결 상태
 */
function renderWeatherSourceState(state) {
  const stateLabels = {
    loading: "날씨 불러오는 중",
    live: "실시간 API",
    error: "샘플 데이터 · 연결 오류",
  };

  weatherCard.dataset.weatherState = state;
  weatherSourceBadge.textContent = stateLabels[state];
  weatherSourceBadge.classList.toggle("is-loading", state === "loading");
  weatherSourceBadge.classList.toggle("is-live", state === "live");
  weatherSourceBadge.classList.toggle("is-error", state === "error");
  weatherSourceBadge.title = state === "error"
    ? "날씨 API에 연결하지 못해 샘플 데이터를 표시하고 있습니다."
    : "";
}

/**
 * 전달받은 날씨 데이터를 홈 화면 카드에 표시합니다.
 * @param {{source: string, location: string, condition: string, temperature: number, humidity: number, summary: string, observedAt?: string}} weather
 */
function renderWeather(weather) {
  document.querySelector("[data-weather-location]").textContent = weather.location;
  document.querySelector("[data-weather-condition]").textContent = weather.condition;
  document.querySelector("[data-weather-temperature]").textContent = weather.temperature;
  document.querySelector("[data-weather-humidity]").textContent = weather.humidity;
  document.querySelector("[data-weather-summary]").textContent = weather.summary;

  if (weather.source === "open-meteo" && weather.observedAt) {
    const observedTime = new Date(`${weather.observedAt}:00+09:00`);
    weatherUpdated.textContent = Number.isNaN(observedTime.getTime())
      ? "최근 관측"
      : `${new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" }).format(observedTime)} 관측`;
  } else {
    weatherUpdated.textContent = "샘플 기준";
  }
}

/**
 * 앱 시작 시 현재 날씨를 불러오고, 시간 초과나 응답 오류가 발생하면 샘플 데이터로 복귀합니다.
 * 오류 내용을 사용자 데이터와 섞어 저장하지 않으며 다음 새로고침에서 다시 연결을 시도합니다.
 * @returns {Promise<object>} 화면에 최종 반영된 날씨 데이터
 */
async function loadCurrentWeather() {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), WEATHER_API_CONFIG.timeoutMilliseconds);
  renderWeatherSourceState("loading");

  try {
    const response = await fetch(buildWeatherApiUrl(), {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      const requestError = new Error(`날씨 API 요청 실패: ${response.status}`);
      requestError.code = `weather_http_${response.status}`;
      throw requestError;
    }

    const weather = normalizeWeatherApiResponse(await response.json());
    renderWeather(weather);
    renderWeatherSourceState("live");
    await synchronizeWeatherMission(weather);
    return weather;
  } catch {
    const fallbackWeather = {
      ...sampleWeather,
      summary: "실시간 날씨를 불러오지 못해 샘플 정보를 표시하고 있어요. 잠시 후 새로고침해 주세요.",
    };
    renderWeather(fallbackWeather);
    renderWeatherSourceState("error");
    await synchronizeWeatherMission(fallbackWeather);
    return fallbackWeather;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * 가상 에어컨 상태 데이터를 카드의 각 항목에 표시합니다.
 * 실제 기기 API를 호출하지 않으며, 전달받은 시뮬레이션 값만 화면에 반영합니다.
 * @param {{name: string, status: string, power: string, mode: string, temperature: number|string, fan: string, runtime: string, filter: number, filterLabel: string, updatedAt: string, severity: string, alertTitle?: string, alertMessage?: string}} aircon
 */
function renderAirconStatus(aircon) {
  document.querySelector("[data-aircon-name]").textContent = aircon.name;
  document.querySelector("[data-aircon-status-label]").textContent = aircon.status;
  document.querySelector("[data-aircon-power]").textContent = aircon.power;
  document.querySelector("[data-aircon-mode]").textContent = aircon.mode;
  document.querySelector("[data-aircon-temperature]").textContent = aircon.temperature;
  document.querySelector("[data-aircon-fan]").textContent = aircon.fan;
  document.querySelector("[data-aircon-runtime]").textContent = aircon.runtime;
  document.querySelector("[data-aircon-filter]").textContent = aircon.filter;
  document.querySelector("[data-aircon-filter-label]").textContent = aircon.filterLabel;
  document.querySelector("[data-aircon-updated]").textContent = aircon.updatedAt;

  // 정상일 때는 기본 Blue UI를 유지하고, 실제 점검이 필요한 시나리오에서만 Red UI를 적용합니다.
  const isDanger = aircon.severity !== "normal";
  airconCard.classList.toggle("is-danger", isDanger);
  airconCard.classList.toggle("is-filter-warning", aircon.severity === "filter-warning");
  airconCard.classList.toggle("is-sensor-error", aircon.severity === "sensor-error");

  // 위험 상태에서는 사용자가 원인과 조치 방법을 바로 알 수 있도록 경고 문구를 표시합니다.
  airconAlert.hidden = !isDanger;
  if (isDanger) {
    document.querySelector("[data-aircon-alert-title]").textContent = aircon.alertTitle;
    document.querySelector("[data-aircon-alert-message]").textContent = aircon.alertMessage;
  }
}

/**
 * 사용자가 선택한 가상 시나리오를 에어컨 카드에 적용합니다.
 * 이 동작은 교육용 화면 시뮬레이션이며 실제 에어컨을 제어하지 않습니다.
 * @param {string} scenarioName airconScenarios에 정의된 시나리오 이름
 */
function selectAirconScenario(scenarioName) {
  const selectedScenario = airconScenarios[scenarioName];

  // 정의되지 않은 값이 전달되면 화면이 깨지지 않도록 정상 시나리오를 사용합니다.
  if (!selectedScenario) {
    activeAirconScenarioName = "normal";
    renderAirconStatus(airconScenarios.normal);
    if (missionParticipation.state === "running" || missionParticipation.state === "failed") {
      renderMissionProgress();
    }
    return;
  }

  activeAirconScenarioName = scenarioName;
  renderAirconStatus(selectedScenario);

  scenarioButtons.forEach((button) => {
    const isSelected = button.dataset.airconScenario === scenarioName;
    button.classList.toggle("is-active", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });

  const message = selectedScenario.severity === "normal"
    ? "에어컨 상태가 정상으로 돌아왔어요."
    : `${selectedScenario.status} 시나리오를 확인하고 있어요.`;
  showToast(message);

  // 진행 중인 미션에는 변경된 가상 IoT 값을 즉시 반영합니다.
  if (missionParticipation.state === "running" || missionParticipation.state === "failed") {
    renderMissionProgress();
  }
}

/**
 * 접근성 알림 영역을 이용해 짧은 안내 메시지를 보여줍니다.
 * 같은 알림이 겹치지 않도록 이전 타이머를 먼저 정리합니다.
 * @param {string} message 사용자에게 보여줄 메시지
 * @param {"normal"|"error"} tone 정상 안내 또는 오류 안내 색상
 */
function showToast(message, tone = "normal") {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle("is-error", tone === "error");
  toast.classList.add("is-visible");

  toastTimer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
  }, 2400);
}

/**
 * 선택한 하단 메뉴에 맞는 화면만 표시합니다.
 * 아직 구현 전인 메뉴는 빈 상태 화면을 보여 주어 전체 구조를 미리 확인할 수 있습니다.
 * @param {string} pageName 이동할 화면 이름
 */
function activatePage(pageName) {
  const targetPanel = document.querySelector(`[data-page="${pageName}"]`);

  // 주소에 잘못된 해시가 입력되면 안전하게 홈 화면으로 이동합니다.
  if (!targetPanel) {
    window.location.hash = "home";
    return;
  }

  pagePanels.forEach((panel) => {
    const isTarget = panel === targetPanel;
    panel.hidden = !isTarget;
    panel.classList.toggle("is-active", isTarget);
  });

  navigationItems.forEach((item) => {
    const isCurrent = item.dataset.nav === pageName;
    item.classList.toggle("is-active", isCurrent);

    if (isCurrent) {
      item.setAttribute("aria-current", "page");
    } else {
      item.removeAttribute("aria-current");
    }
  });

  if (pageName === "my" && getStoredAuthSession()) {
    renderMyDashboard();
  }

  if (pageName === "report") {
    renderGreenReport();
  }

  // 기본 앵커 스크롤이 고정 헤더와 겹치지 않도록 화면 전환 직후 최상단으로 이동합니다.
  window.scrollTo({ top: 0, behavior: "auto" });
}

/**
 * 브라우저 주소와 실제 화면을 함께 변경합니다.
 * 지갑처럼 하단 메뉴에 없는 내부 화면도 같은 방식으로 안전하게 이동할 수 있습니다.
 * @param {string} pageName 이동할 화면 이름
 */
function navigateToPage(pageName) {
  window.history.pushState(null, "", `#${pageName}`);
  activatePage(pageName);
}

navigationItems.forEach((item) => {
  item.addEventListener("click", (event) => {
    event.preventDefault();
    navigateToPage(item.dataset.nav);
  });
});

// 로고를 눌렀을 때도 브라우저 기본 앵커 스크롤 없이 홈으로 이동합니다.
brandHomeLink.addEventListener("click", (event) => {
  event.preventDefault();
  navigateToPage("home");
});

// 브라우저 뒤로/앞으로 이동 시 주소의 해시에 맞는 화면을 다시 활성화합니다.
window.addEventListener("popstate", () => {
  activatePage(window.location.hash.replace("#", "") || "home");
});

exploreButton.addEventListener("click", () => {
  document.querySelector("#journey-title").scrollIntoView({ behavior: "smooth", block: "start" });
});

notificationButton.addEventListener("click", () => {
  showToast("새 알림은 다음 기능 단계에서 연결할게요.");
});

// 홈 요약 카드에서 지갑으로 이동하고, 지갑 안에서는 홈 또는 미션으로 바로 이동할 수 있습니다.
walletOpenButton.addEventListener("click", () => {
  navigateToPage("wallet");
});

walletBackButton.addEventListener("click", () => {
  navigateToPage("home");
});

walletMissionButton.addEventListener("click", () => {
  navigateToPage("mission");
});

pointFilterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    activePointFilter = button.dataset.pointFilter;
    renderPointHistory();
  });
});

rewardCategoryButtons.forEach((button) => {
  button.addEventListener("click", () => {
    activeRewardCategory = button.dataset.rewardCategory;
    renderRewardProducts();
  });
});

// 상품 목록은 카테고리 변경 때 다시 그려지므로 이벤트 위임으로 상세 버튼을 처리합니다.
rewardProductList.addEventListener("click", (event) => {
  const detailButton = event.target.closest("[data-reward-detail]");

  if (detailButton) {
    openRewardDetail(detailButton.dataset.rewardDetail);
  }
});

rewardDetailCloseButtons.forEach((button) => {
  button.addEventListener("click", closeRewardDetail);
});

rewardPurchaseButton.addEventListener("click", requestRewardPurchase);
rewardPurchaseCancelButton.addEventListener("click", cancelRewardPurchase);
rewardPurchaseConfirmButton.addEventListener("click", completeRewardPurchase);
rewardOrderViewButton.addEventListener("click", viewRewardOrderHistory);

signupForm.addEventListener("submit", handleSignupSubmit);
signupForm.addEventListener("input", (event) => {
  if (event.target.name && signupForm.querySelector(`[data-field-error="${event.target.name}"]`)) {
    setSignupFieldError(event.target.name, null);
  }
});

loginForm.addEventListener("submit", handleLoginSubmit);
loginForm.addEventListener("input", (event) => {
  if (event.target.name && loginForm.querySelector(`[data-login-field-error="${event.target.name}"]`)) {
    setLoginFieldError(event.target.name, null);
  }
});

authModeButtons.forEach((button) => {
  button.addEventListener("click", () => showAuthMode(button.dataset.authMode));
});

logoutButton.addEventListener("click", handleLogout);

myDestinationButtons.forEach((button) => {
  button.addEventListener("click", () => navigateToPage(button.dataset.myDestination));
});

reportBackButton.addEventListener("click", () => navigateToPage("my"));
reportMyButton.addEventListener("click", () => navigateToPage("my"));
reportMissionButton.addEventListener("click", () => navigateToPage("mission"));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !rewardDetailModal.hidden) {
    closeRewardDetail();
  }
});

scenarioButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectAirconScenario(button.dataset.airconScenario);
  });
});

missionStartButton.addEventListener("click", startMission);
missionAdvanceButton.addEventListener("click", advanceMissionTime);

renderToday();
renderPointBalance();
renderPointHistory();
loadRewardProducts();
renderRewardOrderHistory();
renderWeather(sampleWeather);
loadCurrentWeather();
renderAirconStatus(airconScenarios.normal);
renderTodayMission(todayMission);
renderMissionParticipation(missionParticipation.state);
// 화면을 먼저 로그아웃 상태로 그린 뒤, 저장된 토큰은 Supabase에서 검증해 로그인 상태를 복원합니다.
renderAuthSession(null);
initializeAuthSession();
activatePage(window.location.hash.replace("#", "") || "home");

// 지문 화이트보드 필기는 서버(Firestore)가 아니라 학생 기기의 브라우저(localStorage)에만
// 저장합니다. 같은 기기·같은 브라우저에서만 다시 보이고, 브라우저 기록을 지우면 사라집니다.
// 개인정보 보호 모드 등에서는 localStorage 자체가 막혀 있을 수 있어 모두 try/catch로 감쌉니다.
const PREFIX = "whiteboard:v2:passage:";

export function whiteboardKey(passageId) {
  return `${PREFIX}${passageId}`;
}

export function loadBoard(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && Array.isArray(data.strokes) ? data : null;
  } catch {
    return null;
  }
}

// 저장에 실패하면(용량 부족 등) false를 돌려줍니다. data가 null이면 저장된 것을 지웁니다.
export function saveBoard(key, data) {
  try {
    if (!data) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(data));
    }
    return true;
  } catch {
    return false;
  }
}

export function hasBoard(key) {
  try {
    return !!window.localStorage.getItem(key);
  } catch {
    return false;
  }
}

// 펜 모드, 패널 숨김 같은 화이트보드 화면 설정 (모든 지문 공통)
const PREFS_KEY = "whiteboard:prefs";

export function loadPrefs() {
  try {
    return JSON.parse(window.localStorage.getItem(PREFS_KEY)) || {};
  } catch {
    return {};
  }
}

export function savePrefs(patch) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ ...loadPrefs(), ...patch }));
  } catch {}
}

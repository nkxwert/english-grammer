// 사이트 설정 (학생 기기에만 저장). 홈 화면 "설정"에서 바꿉니다.
// - notesEnabled: 논술형 수업 풀이 화면에 필기 도구(펜 버튼)를 보일지 (기본: 켬)
// - notesPenMode: 필기 펜 모드 (기본: 켬)
// - exam: 맨 위 시험 스위치에서 고른 시험 ("final" | "midterm", 없으면 화면이 알아서 정함)
const KEY = "site:prefs";
const DEFAULTS = { notesEnabled: true };

export function loadSitePrefs() {
  try {
    return { ...DEFAULTS, ...(JSON.parse(window.localStorage.getItem(KEY)) || {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSitePrefs(patch) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...loadSitePrefs(), ...patch }));
  } catch {}
}

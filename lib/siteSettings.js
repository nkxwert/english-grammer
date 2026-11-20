import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { withTimeout } from "@/lib/withTimeout";

// 사이트 전체 설정 (Firestore settings/site). 관리자 "설정"에서 바꿈
// - termLabel: 홈 제목 앞의 학기 이름 (예: "2학기" → "2학기 기말고사 대비")
// - gamesMode: 학생 게임 화면. "battle"(기본) = 문법 배틀만, 게임 버튼을 누르면 바로 문법 배틀로 / "all" = 모든 게임 목록
export const DEFAULT_TERM_LABEL = "2학기";
export const DEFAULT_GAMES_MODE = "battle";

export async function loadSiteSettings() {
  try {
    const snap = await readWithRecovery(() => getDoc(doc(db, "settings", "site")));
    const d = snap.exists() ? snap.data() : {};
    return {
      termLabel: typeof d.termLabel === "string" ? d.termLabel : DEFAULT_TERM_LABEL,
      gamesMode: d.gamesMode === "all" ? "all" : DEFAULT_GAMES_MODE,
    };
  } catch {
    return { termLabel: DEFAULT_TERM_LABEL, gamesMode: DEFAULT_GAMES_MODE };
  }
}

export async function saveSiteSettings(patch) {
  await withTimeout(setDoc(doc(db, "settings", "site"), patch, { merge: true }), 20000);
}

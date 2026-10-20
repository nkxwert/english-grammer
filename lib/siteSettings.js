import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { withTimeout } from "@/lib/withTimeout";

// 사이트 전체 설정 (Firestore settings/site). 관리자 "설정"에서 바꿈
// - termLabel: 홈 제목 앞의 학기 이름 (예: "2학기" → "2학기 기말고사 대비")
export const DEFAULT_TERM_LABEL = "2학기";

export async function loadSiteSettings() {
  try {
    const snap = await readWithRecovery(() => getDoc(doc(db, "settings", "site")));
    const d = snap.exists() ? snap.data() : {};
    return { termLabel: typeof d.termLabel === "string" ? d.termLabel : DEFAULT_TERM_LABEL };
  } catch {
    return { termLabel: DEFAULT_TERM_LABEL };
  }
}

export async function saveSiteSettings(patch) {
  await withTimeout(setDoc(doc(db, "settings", "site"), patch, { merge: true }), 20000);
}

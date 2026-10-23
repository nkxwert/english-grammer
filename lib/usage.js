import { doc, increment, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

// 사이트 사용량 기록 (관리자 "사용 현황"용). Firestore usageDaily/{YYYY-MM-DD} 한 문서에
// 숫자만 늘립니다 (학생 이름 등은 남기지 않음).
// - visits: 학생 화면을 연 횟수 (탭마다 하루 한 번)
// - lessonOpens.{수업id}: 수업을 연 횟수 / passageOpens.{지문id}: 지문 분석을 연 횟수

// 한국 시간 기준 날짜 "2026-10-23"
export function dayKey(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function trackUsage(kind, id = "") {
  try {
    if (typeof window === "undefined") return;
    if (kind !== "visit" && !id) return;
    const day = dayKey();
    const flag = `usage:${kind}:${id}:${day}`;
    if (sessionStorage.getItem(flag)) return; // 같은 탭에서 새로고침해도 한 번만
    sessionStorage.setItem(flag, "1");
    const data =
      kind === "visit"
        ? { visits: increment(1) }
        : { [kind === "lesson" ? "lessonOpens" : "passageOpens"]: { [id]: increment(1) } };
    setDoc(doc(db, "usageDaily", day), data, { merge: true }).catch(() => {});
  } catch {
    // 기록 실패는 화면에 영향 없음
  }
}

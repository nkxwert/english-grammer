// 수업 풀이 임시저장 (이 기기에만 저장, 7일 지나면 버림)
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function lessonDraftKey(lessonId) {
  return `lessondraft:v1:${lessonId}`;
}

export function loadLessonDraft(lessonId) {
  try {
    const raw = localStorage.getItem(lessonDraftKey(lessonId));
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object" || !(Date.now() - (d.savedAt || 0) < MAX_AGE_MS)) {
      localStorage.removeItem(lessonDraftKey(lessonId));
      return null;
    }
    return {
      studentName: typeof d.studentName === "string" ? d.studentName : "",
      studentNumber: typeof d.studentNumber === "string" ? d.studentNumber : "",
      nameConfirmed: d.nameConfirmed === true,
      answers: d.answers && typeof d.answers === "object" ? d.answers : {},
      results: d.results && typeof d.results === "object" ? d.results : {},
      savedAt: d.savedAt,
    };
  } catch {
    return null;
  }
}

export function saveLessonDraft(lessonId, draft) {
  try {
    // 아직 답을 하나도 안 적었으면 저장하지 않음 (이름만으로는 "이어서 풀까요?"를 띄우지 않으니)
    if (!draftHasWork(draft)) {
      localStorage.removeItem(lessonDraftKey(lessonId));
      return;
    }
    localStorage.setItem(lessonDraftKey(lessonId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // 저장 공간이 꽉 찼거나 막혀 있으면 조용히 넘어감
  }
}

export function clearLessonDraft(lessonId) {
  try {
    localStorage.removeItem(lessonDraftKey(lessonId));
  } catch {
    // 무시
  }
}

// 답을 하나라도 적었거나 채점받았는지 (이름만 적은 상태는 저장·불러오기 대상이 아님)
export function draftHasWork(d) {
  if (!d) return false;
  const filled = (v) =>
    typeof v === "string" ? v.trim() !== "" : v && typeof v === "object" ? Object.values(v).some(filled) : false;
  return Object.values(d.answers).some(filled) || Object.keys(d.results).length > 0;
}

// 팝업에 보여 줄 내용: 적은 답 수, 채점받은 문제 수
export function draftSummary(d) {
  const filled = (v) =>
    typeof v === "string" ? v.trim() !== "" : v && typeof v === "object" ? Object.values(v).some(filled) : false;
  return {
    answered: Object.values(d.answers).filter(filled).length,
    graded: Object.values(d.results).filter((r) => r && !r.error).length,
  };
}

// "10월 12일 오후 3:42 (5분 전)"
export function formatSavedAt(savedAt) {
  const date = new Date(savedAt);
  const abs = date.toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  const min = Math.floor((Date.now() - savedAt) / 60000);
  const rel =
    min < 1 ? "방금" : min < 60 ? `${min}분 전` : min < 1440 ? `${Math.floor(min / 60)}시간 전` : `${Math.floor(min / 1440)}일 전`;
  return `${abs} (${rel})`;
}

// 7일 지난 다른 수업의 임시저장 정리
export function pruneLessonDrafts() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith("lessondraft:v1:")) continue;
      try {
        const d = JSON.parse(localStorage.getItem(k));
        if (!(Date.now() - (d?.savedAt || 0) < MAX_AGE_MS)) localStorage.removeItem(k);
      } catch {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // 무시
  }
}

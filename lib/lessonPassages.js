// "지문 분석하기"(화이트보드)에 띄울 수 있는 지문 목록입니다.
// - 논술형 수업: essayPassages (구버전은 bodyText 하나)
// - 일반 수업은 넣지 않습니다. 일반 수업 본문은 영작 문제의 정답이 들어 있어서
//   풀이 화면에서도 "모든 문제를 채점받은 뒤에" 보이게 잠가 두었기 때문입니다.
// 목록 화면과 화이트보드 화면이 같은 함수를 써야 지문 번호(p)가 서로 맞습니다.
export function lessonPassages(lesson) {
  if (!lesson || lesson.category !== "essay") return [];
  const list =
    Array.isArray(lesson.essayPassages) && lesson.essayPassages.length
      ? lesson.essayPassages
      : lesson.bodyText
        ? [lesson.bodyText]
        : [];
  return list.map((t) => String(t || "").trim()).filter(Boolean);
}

export function passageTitle(lesson, index, total) {
  return total > 1 ? `${lesson.title} · 지문 ${index + 1}` : lesson.title;
}

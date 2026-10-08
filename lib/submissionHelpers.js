export function studentKeyOf(s) {
  return `${s.studentNumber || ""}__${s.studentName || ""}`;
}

export function formatDateHeading(ts) {
  const d = ts?.toDate?.();
  if (!d) return "날짜 미상";
  return d.toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

export function formatTime(ts) {
  const d = ts?.toDate?.();
  if (!d) return "";
  return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
}

// submissions가 이미 최신순으로 정렬되어 있다는 전제 하에, 같은 날짜가 연속으로
// 나올 때만 묶으면 날짜별 그룹이 자연스럽게 만들어집니다.
export function buildDateGroups(subs) {
  const groups = [];
  subs.forEach((s) => {
    const key = formatDateHeading(s.submittedAt);
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.items.push(s);
    } else {
      groups.push({ key, items: [s] });
    }
  });
  return groups;
}

// 학번+이름 기준으로 제출 건수/정답 건수를 집계합니다.
export function buildStudentSummaries(submissions) {
  const studentMap = new Map();
  submissions.forEach((s) => {
    const key = studentKeyOf(s);
    if (!studentMap.has(key)) {
      studentMap.set(key, {
        key,
        studentNumber: String(s.studentNumber ?? ""),
        studentName: String(s.studentName || "(이름 없음)"),
        count: 0,
        correctCount: 0,
      });
    }
    const entry = studentMap.get(key);
    entry.count += 1;
    if (s.aiFeedback?.isCorrect === true) entry.correctCount += 1;
  });
  return Array.from(studentMap.values()).sort((a, b) =>
    a.studentNumber.localeCompare(b.studentNumber, "ko")
  );
}

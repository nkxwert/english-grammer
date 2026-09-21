"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, getDoc, getDocs, orderBy, query, where } from "firebase/firestore";
import Link from "next/link";
import { auth, db } from "@/lib/firebase";
import { normalizeLesson } from "@/lib/normalizeLesson";
import { lookupQuestion } from "@/lib/lookupQuestion";
import {
  studentKeyOf,
  buildDateGroups,
  buildStudentSummaries,
  formatTime,
} from "@/lib/submissionHelpers";

export default function AllSubmissions() {
  const router = useRouter();
  const [user, setUser] = useState(undefined);

  const [lessons, setLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [lessonTab, setLessonTab] = useState("general");
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [submissions, setSubmissions] = useState(null); // null = 아직 조회 전
  const [lessonMap, setLessonMap] = useState({});
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentKey, setSelectedStudentKey] = useState(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) router.push("/admin/login");
    });
    return unsub;
  }, [router]);

  useEffect(() => {
    if (!user) return;
    loadLessons();
  }, [user]);

  async function loadLessons() {
    setLoadingLessons(true);
    try {
      const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      setLessons(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingLessons(false);
    }
  }

  const lessonsInTab = lessons.filter((l) => (l.category || "general") === lessonTab);

  function toggleLesson(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllInTab() {
    setSelectedIds((prev) => new Set([...prev, ...lessonsInTab.map((l) => l.id)]));
  }

  function clearAllInTab() {
    const idsInTab = new Set(lessonsInTab.map((l) => l.id));
    setSelectedIds((prev) => new Set([...prev].filter((id) => !idsInTab.has(id))));
  }

  async function handleLoadSubmissions() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      setLoadError("최소 1개 수업을 선택해주세요.");
      return;
    }
    setLoadError("");
    setLoadingSubs(true);
    setSelectedStudentKey(null);
    try {
      const [lessonDocs, subsSnaps] = await Promise.all([
        Promise.all(ids.map((id) => getDoc(doc(db, "lessons", id)))),
        Promise.all(
          ids.map((id) => getDocs(query(collection(db, "submissions"), where("lessonId", "==", id))))
        ),
      ]);

      const map = {};
      lessonDocs.forEach((snap) => {
        if (snap.exists()) map[snap.id] = normalizeLesson(snap.id, snap.data());
      });
      setLessonMap(map);

      const all = [];
      subsSnaps.forEach((snap) => {
        snap.docs.forEach((d) => all.push({ id: d.id, ...d.data() }));
      });
      all.sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0));
      setSubmissions(all);
    } catch (err) {
      console.error(err);
      setLoadError("제출 현황을 불러오지 못했습니다: " + err.message);
    } finally {
      setLoadingSubs(false);
    }
  }

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  const students = submissions ? buildStudentSummaries(submissions) : [];
  const searchLower = studentSearch.trim().toLowerCase();
  const filteredStudents = searchLower
    ? students.filter(
        (st) =>
          st.studentName.toLowerCase().includes(searchLower) ||
          st.studentNumber.toLowerCase().includes(searchLower)
      )
    : students;

  const selectedStudent = students.find((st) => st.key === selectedStudentKey);
  const studentSubmissions =
    selectedStudent && submissions
      ? submissions.filter((s) => studentKeyOf(s) === selectedStudentKey)
      : [];

  function renderSubmissionCard(s) {
    const lesson = lessonMap[s.lessonId];
    const q = lookupQuestion(lesson, s.grammarPointId);
    return (
      <div key={s.id} className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <div style={{ fontWeight: 500 }}>
            {s.studentName} <span className="muted">({s.studentNumber || "학번 없음"})</span>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              {formatTime(s.submittedAt)}
            </span>
            <div className={`score ${s.aiFeedback?.isCorrect ? "correct" : "incorrect"}`}>
              {s.aiFeedback?.score ?? "-"}/10
            </div>
          </div>
        </div>

        <p className="muted" style={{ marginTop: 8, marginBottom: 0, fontSize: 13 }}>
          수업: {lesson?.title || "(알 수 없음)"}
        </p>
        <div className="grammar-note" style={{ marginTop: 6 }}>
          {q.category}
        </div>

        <p className="muted" style={{ marginTop: 8, marginBottom: 2 }}>
          {q.label}
        </p>
        <p style={{ margin: 0 }}>{s.studentAnswer}</p>

        <p className="muted" style={{ marginTop: 8, marginBottom: 0, fontSize: 13 }}>
          {s.aiFeedback?.isCorrect ? "정답" : "재검토 필요"}
        </p>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand">영작 연습장 · 관리자</div>
        <div className="actions">
          <Link href="/admin">← 목록으로</Link>
        </div>
      </div>

      <h1>여러 수업 제출 현황</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        아래에서 수업을 체크박스로 고른 뒤 "조회하기"를 누르면, 고른 수업들의
        제출 기록을 한 곳에서 학생별로 볼 수 있습니다.
      </p>

      <div className="section">
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={lessonTab === "general" ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => setLessonTab("general")}
          >
            일반
          </button>
          <button
            type="button"
            className={lessonTab === "essay" ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => setLessonTab("essay")}
          >
            학교 논술형 ver
          </button>
        </div>

        {loadingLessons ? (
          <p className="muted">불러오는 중...</p>
        ) : lessonsInTab.length === 0 ? (
          <p className="muted">이 카테고리에는 아직 만든 수업이 없습니다.</p>
        ) : (
          <div className="card">
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button type="button" className="btn btn-outline" onClick={selectAllInTab}>
                이 카테고리 전체 선택
              </button>
              <button type="button" className="btn btn-outline" onClick={clearAllInTab}>
                이 카테고리 선택 해제
              </button>
            </div>
            {lessonsInTab.map((l) => (
              <label key={l.id} className="lesson-list-item" style={{ cursor: "pointer" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={selectedIds.has(l.id)}
                    onChange={() => toggleLesson(l.id)}
                    style={{ width: "auto" }}
                  />
                  <div>
                    <div style={{ fontWeight: 500, color: l.hidden ? "var(--muted)" : "inherit" }}>
                      {l.title} {l.hidden && <span className="muted">(숨김)</span>}
                    </div>
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}

        <div style={{ marginTop: 16, textAlign: "center" }}>
          <p className="muted" style={{ marginBottom: 8 }}>
            {selectedIds.size}개 수업 선택됨
          </p>
          <button
            type="button"
            className="btn btn-accent"
            onClick={handleLoadSubmissions}
            disabled={loadingSubs}
          >
            {loadingSubs ? "불러오는 중..." : "조회하기"}
          </button>
          {loadError && <p className="error-text">{loadError}</p>}
        </div>
      </div>

      {submissions && (
        <div className="section">
          <h3>
            제출 현황 ({submissions.length}건 · 학생 {students.length}명 ·{" "}
            {selectedIds.size}개 수업)
          </h3>

          {submissions.length === 0 ? (
            <p className="muted">선택한 수업에 제출된 답안이 없습니다.</p>
          ) : selectedStudent ? (
            <div>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setSelectedStudentKey(null)}
                style={{ marginBottom: 16 }}
              >
                ← 학생 목록으로
              </button>
              <p style={{ fontWeight: 500, marginBottom: 2 }}>
                {selectedStudent.studentName}{" "}
                <span className="muted">({selectedStudent.studentNumber || "학번 없음"})</span>
              </p>
              <p className="muted" style={{ marginBottom: 16 }}>
                총 {selectedStudent.count}건 제출 · 정답 {selectedStudent.correctCount}건
              </p>
              {buildDateGroups(studentSubmissions).map((group) => (
                <div key={group.key} style={{ marginBottom: 24 }}>
                  <p
                    style={{
                      fontSize: 14,
                      fontWeight: 500,
                      color: "var(--muted)",
                      borderBottom: "1px solid var(--line)",
                      paddingBottom: 6,
                      marginBottom: 12,
                    }}
                  >
                    {group.key} · {group.items.length}건
                  </p>
                  {group.items.map(renderSubmissionCard)}
                </div>
              ))}
            </div>
          ) : (
            <div>
              <div className="field">
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="이름 또는 학번으로 검색"
                />
              </div>
              <div className="card">
                {filteredStudents.length === 0 ? (
                  <p className="muted">검색 결과가 없습니다.</p>
                ) : (
                  filteredStudents.map((st) => (
                    <div
                      key={st.key}
                      className="lesson-list-item"
                      style={{ cursor: "pointer" }}
                      onClick={() => setSelectedStudentKey(st.key)}
                    >
                      <div>
                        <div style={{ fontWeight: 500 }}>
                          {st.studentName} <span className="muted">({st.studentNumber || "학번 없음"})</span>
                        </div>
                        <div className="muted">제출 {st.count}건 · 정답 {st.correctCount}건</div>
                      </div>
                      <span className="btn btn-outline">보기</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

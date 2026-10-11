"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import Link from "next/link";
import { auth, db } from "@/lib/firebase";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import { normalizeLesson } from "@/lib/normalizeLesson";
import { lookupQuestion } from "@/lib/lookupQuestion";
import LoadingDots from "@/components/LoadingDots";
import {
  studentKeyOf,
  buildDateGroups,
  buildStudentSummaries,
  formatTime,
} from "@/lib/submissionHelpers";

export default function LessonSubmissions() {
  const { id } = useParams();
  const router = useRouter();
  const [user, setUser] = useState(undefined);
  const [lesson, setLesson] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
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
    if (!user || !id) return;
    load();
  }, [user, id]);

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const lessonSnap = await getDoc(doc(db, "lessons", id));
      setLesson(lessonSnap.exists() ? normalizeLesson(lessonSnap.id, lessonSnap.data()) : null);

      const q = query(collection(db, "submissions"), where("lessonId", "==", id));
      const snap = await getDocs(q);
      const subs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      subs.sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0));
      setSubmissions(subs);
    } catch (err) {
      console.error(err);
      setLoadError("제출 현황을 불러오지 못했습니다: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  if (user === undefined || loading) {
    return (
      <LoadingDots full />
    );
  }

  if (!lesson) {
    return (
      <div className="page fade-in">
        <div className="topbar">
          <div className="brand">영작 연습장 · 관리자</div>
        </div>
        <NotFoundDisplay reason="이 수업은 존재하지 않아요." />
        <div style={{ textAlign: "center" }}>
          <Link href="/admin" className="btn btn-outline">돌아가기</Link>
        </div>
      </div>
    );
  }

  const students = buildStudentSummaries(submissions);

  const searchLower = studentSearch.trim().toLowerCase();
  const filteredStudents = searchLower
    ? students.filter(
        (st) =>
          st.studentName.toLowerCase().includes(searchLower) ||
          st.studentNumber.toLowerCase().includes(searchLower)
      )
    : students;

  const selectedStudent = students.find((st) => st.key === selectedStudentKey);
  const studentSubmissions = selectedStudent
    ? submissions.filter((s) => studentKeyOf(s) === selectedStudentKey)
    : [];

  function renderSubmissionCard(s) {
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

        <div className="grammar-note" style={{ marginTop: 10 }}>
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
    <div className="page fade-in">
      <div className="topbar">
        <div className="brand">영작 연습장 · 관리자</div>
        <div className="actions">
          <Link href="/admin">← 목록으로</Link>
        </div>
      </div>

      <h1>{lesson.title}</h1>
      <p className="copy-link" style={{ marginBottom: 8 }}>
        학생 공유 링크: {origin}/lesson/{lesson.id}
      </p>
      <p style={{ marginBottom: 8 }}>
        <Link href={`/admin/lessons/${lesson.id}/edit`}>이 수업 수정하기</Link>
      </p>
      <p style={{ marginBottom: 24 }}>
        <Link href="/admin/submissions">여러 수업 제출 현황 한번에 보기 →</Link>
      </p>

      {loadError && <p className="error-text">{loadError}</p>}

      <div className="section">
        <h3>제출 현황 ({submissions.length}건 · 학생 {students.length}명)</h3>

        {submissions.length === 0 ? (
          <p className="muted">아직 제출된 답안이 없습니다.</p>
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
    </div>
  );
}

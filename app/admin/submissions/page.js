"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import { withTimeout } from "@/lib/withTimeout";
import { normalizeLesson } from "@/lib/normalizeLesson";
import { lookupQuestion } from "@/lib/lookupQuestion";
import { buildDateGroups, formatTime } from "@/lib/submissionHelpers";
import LoadingDots from "@/components/LoadingDots";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";

function toDateInputValue(d) {
  // <input type="date">가 기대하는 YYYY-MM-DD 형식으로 변환
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function AllSubmissions() {
  const user = useAdminAuth();

  const [lessons, setLessons] = useState([]);
  const [lessonMap, setLessonMap] = useState({});
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterTab, setFilterTab] = useState("general");
  const [selectedLessonIds, setSelectedLessonIds] = useState(new Set()); // 비어있으면 "전체"
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  // 제출 기록이 수천 건이 되면 한 번에 다 그리느라 화면이 굳어서, 100건씩 나눠 보여줍니다.
  const PAGE_SIZE = 100;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [exam, setExam] = useExam(loading ? null : lessons);
  useExamColor(loading ? null : exam);
  // 시험을 바꾸면 다른 시험의 수업을 고른 필터는 풀어 줌
  useEffect(() => {
    setSelectedLessonIds(new Set());
  }, [exam]);

  const uid = user ? user.uid : null;
  useEffect(() => {
    if (!uid) return;
    loadAll();
  }, [uid]);

  async function loadAll() {
    setLoading(true);
    setLoadError("");
    try {
      const lessonsSnap = await readWithRecovery(() => getDocs(query(collection(db, "lessons"), orderBy("createdAt", "desc"))));
      const lessonList = lessonsSnap.docs.map((d) => normalizeLesson(d.id, d.data()));
      setLessons(lessonList);
      setLessonMap(Object.fromEntries(lessonList.map((l) => [l.id, l])));

      // 수업별로 필터링하지 않고 전체를 한 번에 가져온 뒤 화면에서 필터링합니다.
      // (필터를 바꿀 때마다 다시 불러올 필요 없이 즉시 반영되도록)
      const subsSnap = await readWithRecovery(() => getDocs(collection(db, "submissions")), {
        firstTimeoutMs: 12000,
        retryTimeoutMs: 40000,
      });
      const subs = subsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      subs.sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0));
      setSubmissions(subs);
    } catch (err) {
      console.error(err);
      setLoadError("불러오지 못했습니다: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  const lessonsInTab = lessons.filter((l) => examOf(l) === exam && (l.category || "general") === filterTab);

  function toggleLesson(id) {
    setSelectedLessonIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const activeFilterCount =
    selectedLessonIds.size + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0);

  const filteredSubmissions = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    const fromMs = dateFrom ? new Date(dateFrom + "T00:00:00").getTime() : null;
    const toMs = dateTo ? new Date(dateTo + "T23:59:59").getTime() : null;

    return submissions.filter((s) => {
      // 지금 고른 시험의 수업 제출만 (지워진 수업의 제출은 중간고사로)
      if (examOf(lessonMap[s.lessonId]) !== exam) return false;
      if (selectedLessonIds.size > 0 && !selectedLessonIds.has(s.lessonId)) return false;

      const ms = s.submittedAt?.toMillis?.();
      if (fromMs !== null && (ms === undefined || ms < fromMs)) return false;
      if (toMs !== null && (ms === undefined || ms > toMs)) return false;

      if (searchLower) {
        const name = String(s.studentName ?? "").toLowerCase();
        const number = String(s.studentNumber ?? "").toLowerCase();
        if (!name.includes(searchLower) && !number.includes(searchLower)) return false;
      }

      return true;
    });
  }, [submissions, lessonMap, exam, selectedLessonIds, dateFrom, dateTo, search]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [exam, selectedLessonIds, dateFrom, dateTo, search]);

  const dateGroups = useMemo(
    () => buildDateGroups(filteredSubmissions.slice(0, visibleCount)),
    [filteredSubmissions, visibleCount]
  );

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  return (
    <div className="page">
      <AdminTopbar exam={exam} onExamChange={setExam} />

      <h1 style={{ marginBottom: 20 }}>
        <span className="hero-exam">{examLabel(exam)}</span> · 제출 현황
      </h1>

      {loadError && <p className="error-text">{loadError}</p>}

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="이름 또는 학번으로 검색"
          style={{ flex: 1 }}
        />
        <button
          type="button"
          className={activeFilterCount > 0 ? "btn btn-accent" : "btn btn-outline"}
          onClick={() => setFilterOpen((v) => !v)}
          style={{ flexShrink: 0 }}
        >
          필터{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </button>
      </div>

      {filterOpen && (
        <div className="card" style={{ marginBottom: 20, background: "var(--paper)" }}>
          <p style={{ fontWeight: 500, marginBottom: 8 }}>기간</p>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              style={{ flex: 1, minWidth: 140 }}
            />
            <span className="muted">~</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              style={{ flex: 1, minWidth: 140 }}
            />
            {(dateFrom || dateTo) && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                초기화
              </button>
            )}
          </div>

          <p style={{ fontWeight: 500, marginBottom: 8 }}>
            수업 {selectedLessonIds.size > 0 ? `(${selectedLessonIds.size}개 선택됨)` : "(전체)"}
          </p>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <button
              type="button"
              className={filterTab === "general" ? "btn btn-accent" : "btn btn-outline"}
              onClick={() => setFilterTab("general")}
            >
              일반
            </button>
            <button
              type="button"
              className={filterTab === "essay" ? "btn btn-accent" : "btn btn-outline"}
              onClick={() => setFilterTab("essay")}
            >
              학교 논술형 ver
            </button>
            <button
              type="button"
              className={filterTab === "translate" ? "btn btn-accent" : "btn btn-outline"}
              onClick={() => setFilterTab("translate")}
            >
              전 지문 영작
            </button>
          </div>

          {lessonsInTab.length === 0 ? (
            <p className="muted">이 카테고리에는 수업이 없습니다.</p>
          ) : (
            <div>
              {lessonsInTab.map((l) => (
                <label
                  key={l.id}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", cursor: "pointer" }}
                >
                  <input
                    type="checkbox"
                    checked={selectedLessonIds.has(l.id)}
                    onChange={() => toggleLesson(l.id)}
                    style={{ width: "auto" }}
                  />
                  {l.title}
                </label>
              ))}
            </div>
          )}
          {selectedLessonIds.size > 0 && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ marginTop: 8 }}
              onClick={() => setSelectedLessonIds(new Set())}
            >
              수업 선택 초기화 (전체 보기)
            </button>
          )}
        </div>
      )}

      {loading ? (
        <LoadingDots />
      ) : (
        <div className="section fade-in">
          <p className="muted" style={{ marginBottom: 16 }}>
            {filteredSubmissions.length}건
          </p>

          {filteredSubmissions.length === 0 ? (
            <p className="muted">조건에 맞는 제출 기록이 없습니다.</p>
          ) : (
            dateGroups.map((group) => (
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
                {group.items.map((s) => {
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
                          <div className={`score ${s.aiFeedback?.isCorrect === true ? "correct" : "incorrect"}`}>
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
                        {s.questionLabel || q.label}
                      </p>
                      <p style={{ margin: 0 }}>{s.studentAnswer}</p>

                      <p className="muted" style={{ marginTop: 8, marginBottom: 0, fontSize: 13 }}>
                        {s.aiFeedback?.isCorrect === true ? "정답" : "재검토 필요"}
                      </p>
                    </div>
                  );
                })}
              </div>
            ))
          )}
          {filteredSubmissions.length > visibleCount && (
            <div style={{ textAlign: "center", marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              >
                더 보기 ({visibleCount}/{filteredSubmissions.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

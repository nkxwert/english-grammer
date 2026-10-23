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
import { buildDateGroups, formatTime, studentKeyOf } from "@/lib/submissionHelpers";
import LoadingDots from "@/components/LoadingDots";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";
import { dayKey } from "@/lib/usage";
import { DayColumns, RankBars, RateBars, StatTiles } from "@/components/UsageCharts";

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIODS = [
  { key: 7, label: "최근 7일" },
  { key: 30, label: "최근 30일" },
  { key: 0, label: "전체" },
];
const TYPE_LABELS = [
  { key: "general", label: "문법 영작" },
  { key: "essay", label: "학교 논술형" },
  { key: "translate", label: "전 지문 영작" },
];

function subDay(s) {
  const d = s.submittedAt?.toDate?.();
  return d ? dayKey(d) : null;
}

function dayLabels(key) {
  const [y, m, d] = key.split("-").map(Number);
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return { label: `${m}월 ${d}일 (${wd})`, short: `${m}/${d}` };
}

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
  const [usageDays, setUsageDays] = useState([]); // [{ id: "YYYY-MM-DD", visits, lessonOpens, passageOpens }]
  const [passageMap, setPassageMap] = useState({});
  const [usageError, setUsageError] = useState("");
  const [period, setPeriod] = useState(7);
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

      // 날짜별 사용량·지문 이름 (못 불러와도 채점 통계는 보여 줌)
      const [usageRes, passageRes] = await Promise.allSettled([
        readWithRecovery(() => getDocs(collection(db, "usageDaily"))),
        readWithRecovery(() => getDocs(collection(db, "passages"))),
      ]);
      if (usageRes.status === "fulfilled") {
        setUsageDays(usageRes.value.docs.map((d) => ({ id: d.id, ...d.data() })));
        setUsageError("");
      } else {
        console.error(usageRes.reason);
        setUsageError("방문·지문 분석 기록을 불러오지 못했어요. Firebase 콘솔에 새 규칙을 게시했는지 확인해 주세요.");
      }
      if (passageRes.status === "fulfilled") {
        setPassageMap(Object.fromEntries(passageRes.value.docs.map((d) => [d.id, { id: d.id, ...d.data() }])));
      }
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

  // ---- 사용 현황 통계 ----
  const stats = useMemo(() => {
    const today = dayKey();
    let days;
    if (period) {
      days = Array.from({ length: period }, (_, i) => dayKey(new Date(Date.now() - (period - 1 - i) * DAY_MS)));
    } else {
      // 전체: 가장 오래된 기록부터 오늘까지 (그래프는 최근 90일까지만)
      const firsts = [...submissions.map(subDay).filter(Boolean), ...usageDays.map((u) => u.id)].sort();
      const first = firsts[0] || today;
      const span = Math.min(90, Math.round((Date.parse(today) - Date.parse(first)) / DAY_MS) + 1);
      days = Array.from({ length: Math.max(1, span) }, (_, i) => dayKey(new Date(Date.now() - (span - 1 - i) * DAY_MS)));
    }
    const from = period ? days[0] : "0000-00-00";
    const inPeriod = (k) => k && k >= from && k <= today;

    const subs = submissions.filter((x) => examOf(lessonMap[x.lessonId]) === exam && inPeriod(subDay(x)));
    const usage = usageDays.filter((u) => inPeriod(u.id));

    const students = new Set(subs.map(studentKeyOf));
    const scores = subs.map((x) => Number(x.aiFeedback?.score)).filter((n) => !Number.isNaN(n));
    const visits = usage.reduce((a, u) => a + (Number(u.visits) || 0), 0);

    const gradedByDay = {};
    for (const x of subs) gradedByDay[subDay(x)] = (gradedByDay[subDay(x)] || 0) + 1;
    const visitsByDay = Object.fromEntries(usage.map((u) => [u.id, Number(u.visits) || 0]));
    const mkDays = (map) => days.map((k) => ({ key: k, value: map[k] || 0, ...dayLabels(k) }));

    // 수업별: 공부한 학생 수, 채점 수, 평균 점수, 연 횟수
    const opens = {};
    for (const u of usage) for (const [id, n] of Object.entries(u.lessonOpens || {})) opens[id] = (opens[id] || 0) + (Number(n) || 0);
    const byLesson = {};
    for (const x of subs) {
      const b = (byLesson[x.lessonId] ||= { students: new Set(), count: 0, sum: 0, n: 0 });
      b.students.add(studentKeyOf(x));
      b.count++;
      const sc = Number(x.aiFeedback?.score);
      if (!Number.isNaN(sc)) {
        b.sum += sc;
        b.n++;
      }
    }
    const lessonRows = Object.entries(byLesson)
      .map(([id, b]) => ({
        key: id,
        label: lessonMap[id]?.title || "(지운 수업)",
        value: b.students.size,
        sub: `채점 ${b.count}문제 · 평균 ${b.n ? (b.sum / b.n).toFixed(1) : "-"}점${opens[id] ? ` · 연 횟수 ${opens[id]}` : ""}`,
        href: lessonMap[id] ? `/admin/lessons/${id}` : null,
        count: b.count,
      }))
      .sort((a, b) => b.value - a.value || b.count - a.count);

    // 지문 분석: 연 횟수 (지금 시험의 지문만)
    const pOpens = {};
    for (const u of usage) for (const [id, n] of Object.entries(u.passageOpens || {})) pOpens[id] = (pOpens[id] || 0) + (Number(n) || 0);
    const passageRows = Object.entries(pOpens)
      .filter(([id]) => (passageMap[id] ? examOf(passageMap[id]) === exam : exam === "midterm"))
      .map(([id, n]) => ({ key: id, label: passageMap[id]?.title || "(지운 지문)", value: n }))
      .sort((a, b) => b.value - a.value);

    // 유형별 정답률
    const rates = TYPE_LABELS.map((t) => {
      const list = subs.filter((x) => (lessonMap[x.lessonId]?.category || "general") === t.key);
      return { ...t, total: list.length, correct: list.filter((x) => x.aiFeedback?.isCorrect === true).length };
    });

    return {
      tiles: [
        { label: "방문 수", value: visits.toLocaleString(), note: "시험 구분 없이 전체" },
        { label: "공부한 학생", value: `${students.size.toLocaleString()}명` },
        { label: "채점한 문제", value: subs.length.toLocaleString() },
        { label: "평균 점수", value: scores.length ? `${(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)}점` : "-" },
      ],
      visitDays: mkDays(visitsByDay),
      gradedDays: mkDays(gradedByDay),
      lessonRows,
      passageRows,
      rates,
      capped: !period && days.length >= 90,
    };
  }, [submissions, usageDays, lessonMap, passageMap, exam, period]);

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

      <h1 style={{ marginBottom: 16 }}>
        <span className="hero-exam">{examLabel(exam)}</span> · 사용 현황
      </h1>

      {loadError && <p className="error-text">{loadError}</p>}

      {loading ? (
        <LoadingDots />
      ) : (
        <div className="fade-in">
          <div className="uc-periods" role="tablist" aria-label="기간">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
                role="tab"
                aria-selected={period === p.key}
                className={period === p.key ? "active" : ""}
                onClick={() => setPeriod(p.key)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {usageError && <p className="error-text" style={{ marginBottom: 12 }}>{usageError}</p>}
          <StatTiles items={stats.tiles} />
          <div className="uc-grid">
            <DayColumns title="날짜별 방문 수" days={stats.visitDays} unit="번" />
            <DayColumns title="날짜별 채점한 문제" days={stats.gradedDays} unit="문제" />
          </div>
          {stats.capped && <p className="muted" style={{ margin: "-8px 0 16px" }}>그래프는 최근 90일만 보여요. 위 숫자는 전체 기간이에요.</p>}
          <RankBars
            title="많이 공부한 수업"
            note="막대 = 공부한 학생 수 · 누르면 학생별 기록"
            rows={stats.lessonRows}
            unit="명"
            empty="이 기간에 채점받은 수업이 없어요."
          />
          <RankBars
            title="많이 본 지문 (지문 분석)"
            note="화이트보드로 연 횟수"
            rows={stats.passageRows}
            unit="번"
            empty="이 기간에 연 지문이 없어요. (지문 분석 기록은 이 기능을 넣은 날부터 쌓여요)"
          />
          <RateBars title="유형별 정답률" rows={stats.rates} />
        </div>
      )}

      <details className="uc-details">
        <summary>개별 제출 기록 보기 ({filteredSubmissions.length}건)</summary>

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
      </details>
    </div>
  );
}

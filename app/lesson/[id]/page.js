"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import LoadingOverlay from "@/components/LoadingOverlay";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import BlankFillQuestion from "@/components/BlankFillQuestion";
import GrammarErrorPlay from "@/components/GrammarErrorPlay";
import OrderQuestionPlay from "@/components/OrderQuestionPlay";
import SummaryQuestionPlay from "@/components/SummaryQuestionPlay";
import FindWordQuestionPlay from "@/components/FindWordQuestionPlay";
import ConditionEssayQuestionPlay from "@/components/ConditionEssayQuestionPlay";
import { normalizeLesson } from "@/lib/normalizeLesson";

// 채점 AI가 빈칸이 들어간 문장/표 전체를 볼 수 있도록, 빈칸 자리를 (A)로 표시한 텍스트를 만듭니다.
function buildSummaryContext(q) {
  return (q.parts || []).map((p) => (p.type === "text" ? p.value : `(${p.marker})`)).join("");
}

// 문제 유형에 따라 시험지처럼 지시문을 다르게 보여줍니다.
function summaryInstruction(q) {
  const blanks = (q.parts || []).filter((p) => p.type === "blank");
  if (blanks.some((b) => b.korean)) {
    return "밑줄 친 우리말과 의미가 같도록 <조건>에 맞추어 각각 영작하시오.";
  }
  if (q.layout === "table") {
    return "윗글의 내용 중 일부를 표로 정리하고자 한다. 빈칸에 들어갈 적절한 말을 <조건>에 맞추어 쓰시오.";
  }
  if (q.passage2) {
    return "다음 두 글을 읽고 빈칸에 들어갈 적절한 말을 <조건>에 맞추어 쓰시오.";
  }
  return "다음 글과 요약문을 읽고 <조건>에 맞추어 작성하시오.";
}

export default function LessonPractice() {
  const { id } = useParams();
  const [lesson, setLesson] = useState(undefined); // undefined = 로딩중, null = 없음
  const [studentName, setStudentName] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [nameConfirmed, setNameConfirmed] = useState(false);

  const [answers, setAnswers] = useState({});
  const [results, setResults] = useState({});
  const [grading, setGrading] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [copiedId, setCopiedId] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "lessons", id));
        setLesson(snap.exists() ? normalizeLesson(snap.id, snap.data()) : null);
      } catch (err) {
        console.error(err);
        setLesson(null);
      }
    })();
  }, [id]);

  useEffect(() => {
    return () => {
      if (timerRef.current) cancelAnimationFrame(timerRef.current);
    };
  }, []);

  const isEssay = lesson?.category === "essay";
  const grammarPoints = lesson?.grammarPoints || [];
  const blankQuestions = lesson?.blankQuestions || [];
  const orderQuestions = lesson?.orderQuestions || [];
  const grammarErrorQuestions = lesson?.grammarErrorQuestions || [];
  const summaryQuestions = lesson?.summaryQuestions || [];
  const findWordQuestions = lesson?.findWordQuestions || [];
  const conditionQuestions = lesson?.conditionQuestions || [];

  const allFilled = useMemo(() => {
    if (!lesson) return false;
    if (isEssay) {
      const sOk = summaryQuestions.every((q) =>
        q.parts
          .filter((p) => p.type === "blank")
          .every((b) => ((answers[q.id] || {})[b.id] || "").trim())
      );
      const fOk = findWordQuestions.every((q) =>
        q.parts
          .filter((p) => p.type === "blank")
          .every((b) => ((answers[q.id] || {})[b.id] || "").trim())
      );
      const cOk = conditionQuestions.every((q) => (answers[q.id] || "").trim());
      return sOk && fOk && cOk;
    }
    const gpOk = grammarPoints.every((p) => (answers[p.id] || "").trim());
    const bqOk = blankQuestions.every((q) => {
      const a = answers[q.id] || {};
      return q.parts.filter((p) => p.type === "blank").every((p) => (a[p.id] || "").trim());
    });
    const oqOk = orderQuestions.every((q) => (answers[q.id] || "").trim());
    const geqOk = grammarErrorQuestions.every((q) => (answers[q.id] || "").trim());
    return gpOk && bqOk && oqOk && geqOk;
  }, [lesson, answers, isEssay, grammarPoints, blankQuestions, orderQuestions, grammarErrorQuestions, summaryQuestions, findWordQuestions, conditionQuestions]);

  const allAttempted = useMemo(() => {
    if (!lesson) return false;
    if (isEssay) {
      const sOk = summaryQuestions.every((q) => {
        const r = results[q.id];
        if (!r) return false;
        return q.parts.filter((p) => p.type === "blank").every((b) => !!r.perBlank[b.id]);
      });
      const fOk = findWordQuestions.every((q) => {
        const r = results[q.id];
        if (!r) return false;
        return q.parts.filter((p) => p.type === "blank").every((b) => !!r.perBlank[b.id]);
      });
      const cOk = conditionQuestions.every((q) => !!results[q.id]);
      return sOk && fOk && cOk;
    }
    return (
      grammarPoints.every((p) => !!results[p.id]) &&
      blankQuestions.every((q) => !!results[q.id]) &&
      orderQuestions.every((q) => !!results[q.id]) &&
      grammarErrorQuestions.every((q) => !!results[q.id])
    );
  }, [lesson, results, isEssay, grammarPoints, blankQuestions, orderQuestions, grammarErrorQuestions, summaryQuestions, findWordQuestions, conditionQuestions]);

  function logSubmission(fields) {
    addDoc(collection(db, "submissions"), {
      lessonId: lesson.id,
      studentName: studentName.trim(),
      studentNumber: studentNumber.trim(),
      submittedAt: serverTimestamp(),
      ...fields,
    }).catch((err) => console.error("제출 기록 저장 실패:", err));
  }

  // ---- 일반 카테고리 채점 ----
  async function gradeOnePoint(point) {
    const answer = (answers[point.id] || "").trim();
    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          korean: point.korean,
          modelAnswer: point.modelAnswer,
          grammarCategory: point.grammarCategory,
          grammarDetail: point.grammarDetail,
          studentAnswer: answer,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        const err = new Error(data.error || "채점 서버 오류");
        err.status = res.status;
        err.raw = data.raw || data.detail || JSON.stringify(data);
        throw err;
      }
      setResults((prev) => ({ ...prev, [point.id]: data }));
      logSubmission({ questionType: "translation", grammarPointId: point.id, studentAnswer: answer, aiFeedback: data });
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [point.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function gradeOneBlank(q) {
    const a = answers[q.id] || {};
    const blanks = q.parts.filter((p) => p.type === "blank");
    const perBlank = {};
    let correctCount = 0;
    blanks.forEach((b) => {
      const ok = (a[b.id] || "").trim().toLowerCase() === b.answer.trim().toLowerCase();
      perBlank[b.id] = ok;
      if (ok) correctCount += 1;
    });
    const result = { perBlank, correctCount, total: blanks.length };
    setResults((prev) => ({ ...prev, [q.id]: result }));
    const filledSentence = q.parts
      .map((p) => (p.type === "text" ? p.value : (a[p.id] || "").trim() || "____"))
      .join(" ");
    logSubmission({
      questionType: "blank",
      grammarPointId: q.id,
      studentAnswer: filledSentence,
      aiFeedback: { score: blanks.length ? Math.round((correctCount / blanks.length) * 10) : 0, isCorrect: correctCount === blanks.length },
    });
    setCompletedCount((c) => c + 1);
  }

  async function gradeOneOrder(q) {
    const typed = (answers[q.id] || "").trim();
    const studentWords = typed.split(/\s+/).filter(Boolean);
    let correctCount = 0;
    q.words.forEach((w, i) => {
      if ((studentWords[i] || "").toLowerCase() === w.answer.toLowerCase()) correctCount += 1;
    });
    const result = { correctCount, total: q.words.length };
    setResults((prev) => ({ ...prev, [q.id]: result }));
    logSubmission({
      questionType: "order",
      grammarPointId: q.id,
      studentAnswer: typed,
      aiFeedback: { score: q.words.length ? Math.round((correctCount / q.words.length) * 10) : 0, isCorrect: correctCount === q.words.length },
    });
    setCompletedCount((c) => c + 1);
  }

  async function gradeOneGrammarError(q) {
    const answer = (answers[q.id] || "").trim();
    const errorPart = (q.parts || []).find((p) => p.type === "error");
    const sentence = (q.parts || [])
      .map((p) => (p.type === "text" ? p.value : p.wrong + (p.trailing || "")))
      .join(" ");
    try {
      const res = await fetch("/api/grade-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sentence,
          wrong: errorPart?.wrong || "",
          correct: q.correct,
          explanation: q.explanation,
          studentAnswer: answer,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        const err = new Error(data.error || "채점 서버 오류");
        err.status = res.status;
        err.raw = data.raw || data.detail || JSON.stringify(data);
        throw err;
      }
      setResults((prev) => ({ ...prev, [q.id]: data }));
      logSubmission({ questionType: "grammarError", grammarPointId: q.id, studentAnswer: answer, aiFeedback: data });
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [q.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  // ---- 논술형 카테고리 채점 ----
  function mergeBlankResult(qId, blankId, total, data) {
    setResults((prev) => {
      const prevQ = prev[qId] || { perBlank: {}, correctCount: 0, total };
      const perBlank = { ...prevQ.perBlank, [blankId]: data };
      const correctCount = Object.values(perBlank).filter((r) => !r.error && r.isCorrect).length;
      return { ...prev, [qId]: { perBlank, correctCount, total } };
    });
  }

  async function gradeOneSummaryBlank(q, b) {
    const a = answers[q.id] || {};
    const studentAnswer = (a[b.id] || "").trim();
    const total = q.parts.filter((p) => p.type === "blank").length;
    try {
      const res = await fetch("/api/grade-essay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "summary",
          passage: q.passage,
          passage2: q.passage2 || "",
          summaryText: buildSummaryContext(q),
          marker: b.marker,
          answer: b.answer,
          conditions: b.conditions,
          wordBank: b.wordBank,
          wordBankRequireAll: !!b.wordBankRequireAll,
          korean: b.korean || "",
          minWords: b.minWords || null,
          maxWords: b.maxWords || null,
          startsWith: b.startsWith || "",
          studentAnswer,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        const err = new Error(data.error || "채점 서버 오류");
        err.status = res.status;
        err.raw = data.raw || data.detail;
        throw err;
      }
      mergeBlankResult(q.id, b.id, total, data);
      logSubmission({ questionType: "summary", grammarPointId: `${q.id}:${b.id}`, studentAnswer, aiFeedback: data });
    } catch (err) {
      mergeBlankResult(q.id, b.id, total, {
        error: true,
        message: err.message,
        status: err.status,
        raw: err.raw,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function gradeOneFindWordBlank(q, b) {
    const a = answers[q.id] || {};
    const studentAnswer = (a[b.id] || "").trim();
    const total = q.parts.filter((p) => p.type === "blank").length;
    const passageWithBlank = q.parts
      .map((p) => (p.type === "text" ? p.value : p.id === b.id ? "___" : p.answer))
      .join(" ");
    try {
      const res = await fetch("/api/grade-essay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "findword", passage: passageWithBlank, answer: b.answer, studentAnswer }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        const err = new Error(data.error || "채점 서버 오류");
        err.status = res.status;
        err.raw = data.raw || data.detail;
        throw err;
      }
      mergeBlankResult(q.id, b.id, total, data);
      logSubmission({ questionType: "findword", grammarPointId: `${q.id}:${b.id}`, studentAnswer, aiFeedback: data });
    } catch (err) {
      mergeBlankResult(q.id, b.id, total, {
        error: true,
        message: err.message,
        status: err.status,
        raw: err.raw,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function gradeOneCondition(q) {
    const studentAnswer = (answers[q.id] || "").trim();
    try {
      const res = await fetch("/api/grade-essay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "condition",
          before: q.before,
          korean: q.korean,
          wordBank: q.wordBank,
          answer: q.answer,
          conditions: q.conditions,
          after: q.after,
          studentAnswer,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        const err = new Error(data.error || "채점 서버 오류");
        err.status = res.status;
        err.raw = data.raw || data.detail;
        throw err;
      }
      setResults((prev) => ({ ...prev, [q.id]: data }));
      logSubmission({ questionType: "condition", grammarPointId: q.id, studentAnswer, aiFeedback: data });
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [q.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function handleGradeAll() {
    if (grading || !allFilled) return;

    const jobs = isEssay
      ? [
          ...summaryQuestions.flatMap((q) =>
            q.parts.filter((p) => p.type === "blank").map((b) => () => gradeOneSummaryBlank(q, b))
          ),
          ...findWordQuestions.flatMap((q) =>
            q.parts.filter((p) => p.type === "blank").map((b) => () => gradeOneFindWordBlank(q, b))
          ),
          ...conditionQuestions.map((q) => () => gradeOneCondition(q)),
        ]
      : [
          ...grammarPoints.map((p) => () => gradeOnePoint(p)),
          ...blankQuestions.map((q) => () => gradeOneBlank(q)),
          ...orderQuestions.map((q) => () => gradeOneOrder(q)),
          ...grammarErrorQuestions.map((q) => () => gradeOneGrammarError(q)),
        ];

    setGrading(true);
    setCompletedCount(0);
    setTotalCount(jobs.length);
    setElapsedMs(0);

    const startTime = performance.now();
    const tick = () => {
      setElapsedMs(Math.round(performance.now() - startTime));
      timerRef.current = requestAnimationFrame(tick);
    };
    timerRef.current = requestAnimationFrame(tick);

    await Promise.all(jobs.map((job) => job()));

    cancelAnimationFrame(timerRef.current);
    setElapsedMs(Math.round(performance.now() - startTime));
    setGrading(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleRetry() {
    setAnswers({});
    setResults({});
    setCompletedCount(0);
    setTotalCount(0);
    setElapsedMs(0);
  }

  function copyError(label, key, err) {
    const text = [
      "[채점 오류]",
      `문제: ${label}`,
      `시간: ${err.timestamp || ""}`,
      `상태 코드: ${err.status ?? "-"}`,
      `메시지: ${err.message || ""}`,
      err.raw ? `세부: ${typeof err.raw === "string" ? err.raw : JSON.stringify(err.raw)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedId(key);
        setTimeout(() => setCopiedId((c) => (c === key ? null : c)), 1500);
      });
    }
  }

  if (lesson === undefined) {
    return <LoadingOverlay label="수업을 불러오는 중..." />;
  }

  if (lesson === null) {
    return (
      <div className="page">
        <div className="topbar">
          <div className="brand">영작 연습장</div>
        </div>
        <NotFoundDisplay reason="이 수업 링크는 존재하지 않아요. 링크를 다시 확인해주세요." />
      </div>
    );
  }

  if (lesson.hidden) {
    return (
      <div className="page">
        <p>이 수업은 현재 비공개 상태입니다. 선생님께 문의해주세요.</p>
      </div>
    );
  }

  if (!nameConfirmed) {
    return (
      <div className="page">
        <div className="topbar">
          <div className="brand">영작 연습장</div>
        </div>
        <h1>{lesson.title}</h1>
        <div className="card" style={{ maxWidth: 400 }}>
          <div className="field">
            <label htmlFor="name">이름</label>
            <input
              id="name"
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="예: 김민준"
            />
          </div>
          <div className="field">
            <label htmlFor="studentNumber">학번</label>
            <input
              id="studentNumber"
              type="text"
              value={studentNumber}
              onChange={(e) => setStudentNumber(e.target.value)}
              placeholder="예: 10203"
            />
          </div>
          <button
            className="btn"
            disabled={!studentName.trim() || !studentNumber.trim()}
            onClick={() => setNameConfirmed(true)}
          >
            시작하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      {grading && (
        <LoadingOverlay
          label={`채점 중입니다 (${completedCount}/${totalCount})`}
          sublabel={`${elapsedMs}ms`}
        />
      )}

      <div className="topbar">
        <div className="brand">영작 연습장</div>
        <div className="muted">{studentName} · {studentNumber}</div>
      </div>

      <h1>{lesson.title}</h1>

      {!isEssay && (
        <div className="section">
          <h3>수업 본문</h3>
          {allAttempted ? (
            <details>
              <summary style={{ cursor: "pointer", marginBottom: 8 }}>수업 본문 보기</summary>
              <div className="card" style={{ whiteSpace: "pre-wrap" }}>{lesson.bodyText}</div>
            </details>
          ) : (
            <div className="locked-box">모든 문제를 채점받은 뒤에 본문을 볼 수 있습니다.</div>
          )}
        </div>
      )}

      {!isEssay && (
        <>
          <div className="section">
            <h3>영작 문제</h3>
            {grammarPoints.map((point, idx) => {
              const result = results[point.id];
              return (
                <div key={point.id} className="card">
                  <div className="korean-sentence">{idx + 1}. {point.korean}</div>
                  <textarea
                    value={answers[point.id] || ""}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [point.id]: e.target.value }))}
                    placeholder="영어로 작문하세요"
                    disabled={grading || !!result}
                  />
                  {result && result.error && (
                    <div className="feedback incorrect">
                      <p>채점 중 오류가 발생했습니다: {result.message}</p>
                      <button className="error-copy-btn" onClick={() => copyError(point.korean, point.id, result)}>
                        {copiedId === point.id ? "복사됨!" : "에러 복사하기"}
                      </button>
                    </div>
                  )}
                  {result && !result.error && (
                    <div className={`feedback ${result.isCorrect ? "correct" : "incorrect"}`}>
                      {point.grammarCategory && <div className="grammar-note">{point.grammarCategory}</div>}
                      {point.grammarDetail && <p className="muted" style={{ marginBottom: 8 }}>{point.grammarDetail}</p>}
                      <div className={`score ${result.isCorrect ? "correct" : "incorrect"}`}>{result.score}/10</div>
                      <p style={{ marginTop: 8 }}>{result.explanation}</p>
                      {result.suggestion && <p className="muted" style={{ marginTop: 8 }}>제안: {result.suggestion}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {orderQuestions.length > 0 && (
            <div className="section">
              <h3>순서 맞추기</h3>
              {orderQuestions.map((q, idx) => (
                <div key={q.id} className="card">
                  <p className="muted" style={{ marginBottom: 8 }}>{idx + 1}번</p>
                  <OrderQuestionPlay
                    question={q}
                    value={answers[q.id] || ""}
                    onChange={(v) => setAnswers((prev) => ({ ...prev, [q.id]: v }))}
                    disabled={grading || !!results[q.id]}
                    result={results[q.id]}
                    showHint={!!lesson.showTransformHint}
                  />
                </div>
              ))}
            </div>
          )}

          {blankQuestions.length > 0 && (
            <div className="section">
              <h3>단어 넣기</h3>
              {blankQuestions.map((q, idx) => (
                <div key={q.id} className="card">
                  <p className="muted" style={{ marginBottom: 8 }}>{idx + 1}번</p>
                  <BlankFillQuestion
                    question={q}
                    value={answers[q.id]}
                    onChange={(blankId, v) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] || {}), [blankId]: v } }))
                    }
                    disabled={grading || !!results[q.id]}
                    result={results[q.id]}
                    showHint={!!lesson.showTransformHint}
                  />
                </div>
              ))}
            </div>
          )}

          {grammarErrorQuestions.length > 0 && (
            <div className="section">
              <h3>어법 오류 고치기</h3>
              {grammarErrorQuestions.map((q, idx) => {
                const result = results[q.id];
                return (
                  <div key={q.id} className="card">
                    <p className="muted" style={{ marginBottom: 8 }}>{idx + 1}번</p>
                    <GrammarErrorPlay
                      question={q}
                      value={answers[q.id]}
                      onChange={(v) => setAnswers((prev) => ({ ...prev, [q.id]: v }))}
                      disabled={grading || !!result}
                      result={result}
                    />
                    {result && result.error && (
                      <button
                        className="error-copy-btn"
                        onClick={() =>
                          copyError(
                            (q.parts || []).map((p) => (p.type === "text" ? p.value : p.wrong)).join(" "),
                            q.id,
                            result
                          )
                        }
                      >
                        {copiedId === q.id ? "복사됨!" : "에러 복사하기"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {isEssay && (
        <div className="section">
          {[
            ...summaryQuestions.map((q) => ({ type: "summary", q })),
            ...findWordQuestions.map((q) => ({ type: "findword", q })),
            ...conditionQuestions.map((q) => ({ type: "condition", q })),
          ].map((item, idx) => {
            const num = idx + 1;
            const q = item.q;

            if (item.type === "summary") {
              return (
                <div key={q.id} className="card">
                  <p style={{ fontWeight: 500, marginBottom: 12 }}>
                    {num}. {summaryInstruction(q)}
                  </p>
                  <SummaryQuestionPlay
                    question={q}
                    value={answers[q.id]}
                    onChange={(blankId, v) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] || {}), [blankId]: v } }))
                    }
                    disabled={grading || !!results[q.id]}
                    result={results[q.id]}
                  />
                </div>
              );
            }

            if (item.type === "findword") {
              return (
                <div key={q.id} className="card">
                  <p style={{ fontWeight: 500, marginBottom: 12 }}>
                    {num}. 다음 글을 읽고 빈칸에 들어갈 말을 본문에서 찾아 쓰시오.
                  </p>
                  <FindWordQuestionPlay
                    question={q}
                    value={answers[q.id]}
                    onChange={(blankId, v) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] || {}), [blankId]: v } }))
                    }
                    disabled={grading || !!results[q.id]}
                    result={results[q.id]}
                  />
                </div>
              );
            }

            const result = results[q.id];
            return (
              <div key={q.id} className="card">
                <p style={{ fontWeight: 500, marginBottom: 12 }}>
                  {num}. 다음 글을 읽고 밑줄 친 우리말을 &lt;조건&gt;에 맞추어 영작하시오.
                </p>
                <ConditionEssayQuestionPlay
                  question={q}
                  value={answers[q.id]}
                  onChange={(v) => setAnswers((prev) => ({ ...prev, [q.id]: v }))}
                  disabled={grading || !!result}
                  result={result}
                />
                {result && result.error && (
                  <button className="error-copy-btn" onClick={() => copyError(q.korean, q.id, result)}>
                    {copiedId === q.id ? "복사됨!" : "에러 복사하기"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="section">
        {!allAttempted && (
          <div style={{ marginTop: 8, textAlign: "center" }}>
            <button className="btn btn-accent" onClick={handleGradeAll} disabled={grading || !allFilled}>
              {grading ? "채점 중..." : "채점하기"}
            </button>
            {!allFilled && (
              <p className="muted" style={{ marginTop: 8 }}>
                모든 문제에 답을 작성해야 채점할 수 있어요.
              </p>
            )}
          </div>
        )}

        {allAttempted && (
          <div className="bottom-actions">
            <Link href="/" className="btn btn-outline">홈 화면으로</Link>
            <button className="btn" onClick={handleRetry}>다시 하기</button>
          </div>
        )}
      </div>
    </div>
  );
}

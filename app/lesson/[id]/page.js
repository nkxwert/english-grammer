"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import GradingGauge from "@/components/GradingGauge";
import DraftRestoreDialog from "@/components/DraftRestoreDialog";
import LessonNotes from "@/components/LessonNotes";
import { loadSitePrefs } from "@/lib/sitePrefs";
import LoadingDots from "@/components/LoadingDots";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import BlankFillQuestion from "@/components/BlankFillQuestion";
import GrammarErrorPlay from "@/components/GrammarErrorPlay";
import OrderQuestionPlay from "@/components/OrderQuestionPlay";
import SummaryQuestionPlay from "@/components/SummaryQuestionPlay";
import FindWordQuestionPlay from "@/components/FindWordQuestionPlay";
import ConditionEssayQuestionPlay from "@/components/ConditionEssayQuestionPlay";
import { normalizeLesson } from "@/lib/normalizeLesson";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExamColor } from "@/lib/useExam";
import { withTimeout } from "@/lib/withTimeout";
import { copyText } from "@/lib/copyText";
import { reportContext, reportError } from "@/lib/reportError";
import { trackUsage } from "@/lib/usage";
import { TranslationSentence, TranslationSummary } from "@/components/TranslationPlay";
import UnderlineQuestionPlay, { gradeUnderline, markTexts, parsePicks, underlineUnit, wrongIndexes } from "@/components/UnderlineQuestionPlay";
import DialogueQuestionPlay from "@/components/DialogueQuestionPlay";
import AppealBox from "@/components/AppealBox";
import ErrorReportBanner from "@/components/ErrorReportBanner";
import { lookupQuestion } from "@/lib/lookupQuestion";
import { buildRuleLines } from "@/lib/blankRules";
import { clearLessonDraft, draftHasWork, draftSummary, formatSavedAt, loadLessonDraft, pruneLessonDrafts, saveLessonDraft } from "@/lib/lessonDraft";

// 채점 결과가 "정상적으로" 나왔는지 (오류 결과는 아직 안 푼 것으로 취급해서 다시 채점 가능)
function isOk(r) {
  return !!r && !r.error;
}

// 모든 문제를 채점받았는지
function isAllGraded(lesson, results) {
  if (lesson.category === "translate") {
    return (lesson.translateSentences || []).every((x) => isOk(results[x.id]));
  }
  if (lesson.category === "essay") {
    return (
      (lesson.summaryQuestions || []).every((q) => isMultiBlankDone(q, results[q.id])) &&
      (lesson.findWordQuestions || []).every((q) => isMultiBlankDone(q, results[q.id])) &&
      (lesson.conditionQuestions || []).every((q) => isOk(results[q.id])) &&
      (lesson.dialogueQuestions || []).every((q) => isDialogueDone(q, results[q.id]))
    );
  }
  return ["grammarPoints", "blankQuestions", "orderQuestions", "grammarErrorQuestions", "underlineQuestions"].every((k) =>
    (lesson[k] || []).every((q) => isOk(results[q.id]))
  );
}

// 빈칸 여러 개짜리 문제는 모든 빈칸이 정상 채점되어야 끝난 것으로 봅니다.
function isDialogueDone(q, r) {
  return (q.blanks || []).every((b) => isOk(r?.perBlank?.[b.id]));
}

function isMultiBlankDone(q, r) {
  if (!r || !r.perBlank) return false;
  return (q.parts || []).filter((p) => p.type === "blank").every((b) => isOk(r.perBlank[b.id]));
}

// 대소문자, 끝 문장부호, 굽은 따옴표 차이로 오답 처리되지 않도록 정리해서 비교합니다.
function normWord(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/^[\s"'(\[]+|[\s.,!?;:"')\]]+$/g, "")
    .trim();
}

// 서버가 HTML 오류 페이지(504 등)를 돌려줘도 "Unexpected token <" 대신
// 알아볼 수 있는 메시지가 나오도록 응답을 안전하게 읽습니다.
// 응답 자체를 못 받은 경우(Failed to fetch / Load failed: 와이파이가 잠깐 끊김, 화면을 잠깐 껐다 켬 등)는
// 잠깐 기다렸다가 최대 2번 더 보냄
const NETWORK_RETRY_MS = [1200, 3000];

async function postJSON(url, body, question) {
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await postJSONOnce(url, body);
      } catch (err) {
        const network = err instanceof TypeError && err.status === undefined;
        if (!network || attempt >= NETWORK_RETRY_MS.length) {
          if (network) {
            err.message = `인터넷 연결이 잠시 끊겨 채점 서버에 닿지 못했어요 (${err.message}). 연결을 확인하고 다시 채점해 주세요.`;
          }
          throw err;
        }
        await new Promise((r) => setTimeout(r, NETWORK_RETRY_MS[attempt]));
      }
    }
  } catch (err) {
    // 채점이 실패하면 관리자 이메일로 알림 (같은 오류는 10분에 한 번)
    reportError({ kind: "grading", message: err.message, status: err.status, detail: err.raw, question: question || url });
    throw err;
  }
}

async function postJSONOnce(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    const err = new Error(
      res.status === 504 ? "timeout — 채점 서버 응답이 너무 늦어요. 다시 채점해 주세요." : `채점 서버 오류 (상태 코드 ${res.status})`
    );
    err.status = res.status;
    throw err;
  }
  if (!res.ok || data.error) {
    const err = new Error(data.error || "채점 서버 오류");
    err.status = res.status;
    err.raw = data.raw || data.detail || JSON.stringify(data);
    throw err;
  }
  return data;
}

// 문제가 많을 때 AI 요청을 한꺼번에 수십 개 보내면 요청 과다(429)로 실패하는
// 경우가 생겨서, 동시에 최대 limit개씩만 보냅니다.
async function runWithConcurrency(jobs, limit) {
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++];
      await job();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
}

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

const lessonNotesKey = (lessonId) => `lessonnotes:v1:${lessonId}`; // 논술형 수업 필기 (기기에 저장)

export default function LessonPractice() {
  const { id } = useParams();
  const [lesson, setLesson] = useState(undefined); // undefined = 로딩중, null = 없음
  const [loadError, setLoadError] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [nameConfirmed, setNameConfirmed] = useState(false);

  const [answers, setAnswers] = useState({});
  const [results, setResults] = useState({});
  const [grading, setGrading] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [gradingNow, setGradingNow] = useState([]); // 지금 채점 중인 문제 [{ order, label }]
  const [jobStatus, setJobStatus] = useState([]); // 채점할 문제마다 "wait" | "run" | "ok" | "err" (게이지 칸 색)
  const [copiedId, setCopiedId] = useState(null);
  const [draftReady, setDraftReady] = useState(false); // 임시저장을 불러올지 정한 뒤에만 저장 시작
  const [pendingDraft, setPendingDraft] = useState(null); // 불러올지 물어보는 중인 임시저장

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDoc(doc(db, "lessons", id)));
        const loaded = snap.exists() ? normalizeLesson(snap.id, snap.data()) : null;
        // 잘못 나갔다 들어와도 쓰던 답이 남도록 이 기기에 임시저장해 둔 게 있으면 불러올지 물어봄
        const d = loaded ? loadLessonDraft(loaded.id) : null;
        setLesson(loaded);
        if (!loaded) return;
        trackUsage("visit");
        trackUsage("lesson", loaded.id);
        pruneLessonDrafts();
        if (d && draftHasWork(d) && !isAllGraded(loaded, d.results)) {
          setPendingDraft(d); // 항상 물어본 뒤에만 불러옴
          return;
        }
        if (d) clearLessonDraft(loaded.id); // 다 풀고 끝났거나 이름만 적어 둔 것은 처음부터
        setDraftReady(true);
      } catch (err) {
        console.error(err);
        setLoadError("수업을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setLesson(null);
      }
    })();
  }, [id]);

  const draftRef = useRef(null);
  // 저장 대기 중에 화면을 떠나면 바로 저장
  useEffect(() => {
    const flush = () => {
      const p = draftRef.current;
      if (p) saveLessonDraft(p.lessonId, p.data);
      draftRef.current = null;
    };
    // 아이패드 등에서 뒤로 가기·앱 전환 뒤 보던 화면을 메모리에서 그대로 꺼내 보여 주면
    // 페이지가 새로 열리지 않아 "이어서 풀까요?"가 안 뜸 → 그럴 땐 새로 열어 다시 물어봄
    const onShow = (e) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("pageshow", onShow);
      flush();
    };
  }, []);

  function applyDraft(d) {
    setStudentName(d.studentName);
    setStudentNumber(d.studentNumber);
    setNameConfirmed(d.nameConfirmed && !!d.studentName.trim() && !!d.studentNumber.trim());
    setAnswers(d.answers);
    setResults(d.results);
  }

  function answerDraft(load) {
    if (load) applyDraft(pendingDraft);
    else {
      // 처음부터: 임시저장한 답과 이 수업의 필기를 모두 지움
      clearLessonDraft(lesson.id);
      try {
        localStorage.removeItem(lessonNotesKey(lesson.id));
      } catch {}
    }
    setPendingDraft(null);
    setDraftReady(true);
  }

  function startOver() {
    if (grading) return;
    setAnswers({});
    setResults({});
    setCompletedCount(0);
    setTotalCount(0);
    if (lesson) clearLessonDraft(lesson.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const isEssay = lesson?.category === "essay";
  const isTranslate = lesson?.category === "translate";
  const translateSentences = lesson?.translateSentences || [];
  // 오류 알림 메일에 넣을 지금 상황
  useEffect(() => {
    reportContext.lessonTitle = lesson ? `${lesson.title} (${lesson.id})` : "";
    reportContext.student = nameConfirmed ? `${studentName} · ${studentNumber}` : "";
  }, [lesson, nameConfirmed, studentName, studentNumber]);
  useExamColor(lesson ? examOf(lesson) : null); // 강조색을 이 수업의 시험 색으로
  // 논술형 수업 필기 도구 (홈 화면 "설정"에서 끌 수 있음)
  const [notesEnabled, setNotesEnabled] = useState(false);
  useEffect(() => {
    setNotesEnabled(loadSitePrefs().notesEnabled);
  }, []);
  const showNotes = isEssay && notesEnabled;
  const grammarPoints = lesson?.grammarPoints || [];
  const blankQuestions = lesson?.blankQuestions || [];
  const orderQuestions = lesson?.orderQuestions || [];
  const grammarErrorQuestions = lesson?.grammarErrorQuestions || [];
  const summaryQuestions = lesson?.summaryQuestions || [];
  const findWordQuestions = lesson?.findWordQuestions || [];
  const conditionQuestions = lesson?.conditionQuestions || [];
  const underlineQuestions = lesson?.underlineQuestions || [];
  const dialogueQuestions = lesson?.dialogueQuestions || [];

  const allFilled = useMemo(() => {
    if (!lesson) return false;
    if (isTranslate) return translateSentences.every((x) => (answers[x.id] || "").trim());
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
      const dOk = dialogueQuestions.every((q) => (q.blanks || []).every((b) => ((answers[q.id] || {})[b.id] || "").trim()));
      return sOk && fOk && cOk && dOk;
    }
    const gpOk = grammarPoints.every((p) => (answers[p.id] || "").trim());
    const bqOk = blankQuestions.every((q) => {
      const a = answers[q.id] || {};
      return q.parts.filter((p) => p.type === "blank").every((p) => (a[p.id] || "").trim());
    });
    const oqOk = orderQuestions.every((q) => (answers[q.id] || "").trim());
    const geqOk = grammarErrorQuestions.every((q) => (answers[q.id] || "").trim());
    const ulOk = underlineQuestions.every((q) => parsePicks(answers[q.id]).length === (wrongIndexes(q).length || 1));
    return gpOk && bqOk && oqOk && geqOk && ulOk;
  }, [lesson, answers, isEssay, isTranslate, translateSentences, grammarPoints, blankQuestions, orderQuestions, grammarErrorQuestions, summaryQuestions, findWordQuestions, conditionQuestions, underlineQuestions, dialogueQuestions]);

  const allAttempted = useMemo(() => !!lesson && isAllGraded(lesson, results), [lesson, results]);

  // 다 채점받은 수업은 임시저장하지 않음 (다시 들어와도 "이어서 풀까요?"가 뜨지 않게)
  useEffect(() => {
    if (!draftReady || !lesson) return;
    if (allAttempted) {
      draftRef.current = null;
      clearLessonDraft(lesson.id);
      return;
    }
    draftRef.current = { lessonId: lesson.id, data: { studentName, studentNumber, nameConfirmed, answers, results } };
    const t = setTimeout(() => {
      saveLessonDraft(lesson.id, draftRef.current.data);
      draftRef.current = null;
    }, 300);
    return () => clearTimeout(t);
  }, [draftReady, lesson, allAttempted, studentName, studentNumber, nameConfirmed, answers, results]);

  // 일부 문제가 채점 오류로 끝났는지 (다시 채점 버튼 문구용)
  const hasGradeErrors = Object.values(results).some(
    (r) => r && (r.error || (r.perBlank && Object.values(r.perBlank).some((b) => b && b.error)))
  );

  // 채점 오류 목록 (선생님께 보내기용)
  const gradeErrors = useMemo(() => {
    if (!lesson) return [];
    const out = [];
    const push = (key, r) =>
      out.push({ label: lookupQuestion(lesson, key).label, message: r.message || "오류", status: r.status, timestamp: r.timestamp });
    for (const [k, r] of Object.entries(results)) {
      if (r?.error) push(k, r);
      if (r?.perBlank) for (const [b, br] of Object.entries(r.perBlank)) if (br?.error) push(`${k}:${b}`, br);
    }
    return out;
  }, [results, lesson]);

  // 재채점 요청 상자에 넘길 값 (run = 그 문제의 채점 함수에 재채점 사유를 넣어 부르기)
  const appealProps = (result, run, label) => ({
    label,
    result,
    disabled: grading,
    onAppeal: (reason) => run({ reason, previousScore: result?.score, previousExplanation: result?.explanation }),
  });

  function logSubmission(fields) {
    // Firestore 규칙의 길이 제한 안으로 잘라서 저장 (넘으면 기록이 통째로 거절되므로)
    const cut = (v, n) => (typeof v === "string" && v.length > n ? v.slice(0, n - 1) + "…" : v);
    const fb = fields.aiFeedback || {};
    addDoc(collection(db, "submissions"), {
      lessonId: lesson.id,
      studentName: cut(studentName.trim(), 50),
      studentNumber: cut(studentNumber.trim(), 30),
      submittedAt: serverTimestamp(),
      ...fields,
      questionLabel: cut(fields.questionLabel || "", 2000),
      studentAnswer: cut(fields.studentAnswer || "", 5000),
      aiFeedback: {
        ...fb,
        ...(typeof fb.explanation === "string" ? { explanation: cut(fb.explanation, 3000) } : {}),
        ...(typeof fb.suggestion === "string" ? { suggestion: cut(fb.suggestion, 2000) } : {}),
        ...(Array.isArray(fb.errors) ? { errors: fb.errors.slice(0, 15) } : {}),
      },
    }).catch((err) => console.error("제출 기록 저장 실패:", err));
  }

  // ---- 일반 카테고리 채점 ----
  async function gradeOnePoint(point, appeal = null) {
    const answer = (answers[point.id] || "").trim();
    try {
      const data = await postJSON("/api/grade", {
        appeal,
        korean: point.korean,
        modelAnswer: point.modelAnswer,
        grammarCategory: point.grammarCategory,
        grammarDetail: point.grammarDetail,
        studentAnswer: answer,
      });
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      setResults((prev) => ({ ...prev, [point.id]: data }));
      logSubmission({
        questionType: "translation",
        grammarPointId: point.id,
        questionLabel: point.korean,
        studentAnswer: answer,
        aiFeedback: data,
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      setResults((prev) => ({
        ...prev,
        [point.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
      return false; // 채점 오류 (게이지 칸을 빨갛게)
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
      const ok = normWord(a[b.id]) === normWord(b.answer);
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
      questionLabel: q.parts.map((p) => (p.type === "text" ? p.value : "____")).join(" "),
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
      if (normWord(studentWords[i]) === normWord(w.answer)) correctCount += 1;
    });
    const result = { correctCount, total: q.words.length };
    setResults((prev) => ({ ...prev, [q.id]: result }));
    logSubmission({
      questionType: "order",
      grammarPointId: q.id,
      questionLabel: q.words.map((w) => w.answer).join(" "),
      studentAnswer: typed,
      aiFeedback: { score: q.words.length ? Math.round((correctCount / q.words.length) * 10) : 0, isCorrect: correctCount === q.words.length },
    });
    setCompletedCount((c) => c + 1);
  }

  async function gradeOneGrammarError(q, appeal = null) {
    const answer = (answers[q.id] || "").trim();
    const errorPart = (q.parts || []).find((p) => p.type === "error");
    const sentence = (q.parts || [])
      .map((p) => (p.type === "text" ? p.value : p.wrong + (p.trailing || "")))
      .join(" ");
    try {
      const data = await postJSON("/api/grade-error", {
        appeal,
        sentence,
        wrong: errorPart?.wrong || "",
        correct: q.correct,
        explanation: q.explanation,
        studentAnswer: answer,
      });
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      setResults((prev) => ({ ...prev, [q.id]: data }));
      logSubmission({
        questionType: "grammarError",
        grammarPointId: q.id,
        questionLabel: (q.parts || []).map((p) => (p.type === "text" ? p.value : `[${p.wrong}]`)).join(" "),
        studentAnswer: answer,
        aiFeedback: data,
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      setResults((prev) => ({
        ...prev,
        [q.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
      return false; // 채점 오류 (게이지 칸을 빨갛게)
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  // ---- 논술형 카테고리 채점 ----
  function mergeBlankResult(qId, blankId, total, data) {
    setResults((prev) => {
      const prevQ = prev[qId] || { perBlank: {}, correctCount: 0, total };
      const perBlank = { ...prevQ.perBlank, [blankId]: data };
      const correctCount = Object.values(perBlank).filter((r) => r && !r.error && r.isCorrect === true).length;
      return { ...prev, [qId]: { perBlank, correctCount, total } };
    });
  }

  async function gradeOneSummaryBlank(q, b, appeal = null) {
    const a = answers[q.id] || {};
    const studentAnswer = (a[b.id] || "").trim();
    const total = q.parts.filter((p) => p.type === "blank").length;
    try {
      const data = await postJSON("/api/grade-essay", {
          appeal,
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
      });
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      mergeBlankResult(q.id, b.id, total, data);
      logSubmission({
        questionType: "summary",
        grammarPointId: `${q.id}:${b.id}`,
        questionLabel: `요약문 (${b.marker})`,
        studentAnswer,
        aiFeedback: data,
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      mergeBlankResult(q.id, b.id, total, {
        error: true,
        message: err.message,
        status: err.status,
        raw: err.raw,
        timestamp: new Date().toISOString(),
      });
      return false; // 채점 오류 (게이지 칸을 빨갛게)
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function gradeOneFindWordBlank(q, b, appeal = null) {
    const a = answers[q.id] || {};
    const studentAnswer = (a[b.id] || "").trim();
    const total = q.parts.filter((p) => p.type === "blank").length;
    const passageWithBlank = q.parts
      .map((p) => (p.type === "text" ? p.value : p.id === b.id ? "___" : p.answer))
      .join(" ");
    try {
      const data = await postJSON("/api/grade-essay", {
        appeal,
        type: "findword",
        passage: passageWithBlank,
        answer: b.answer,
        studentAnswer,
      });
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      mergeBlankResult(q.id, b.id, total, data);
      logSubmission({
        questionType: "findword",
        grammarPointId: `${q.id}:${b.id}`,
        questionLabel: q.parts.map((p) => (p.type === "text" ? p.value : "____")).join(" ").slice(0, 300),
        studentAnswer,
        aiFeedback: data,
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      mergeBlankResult(q.id, b.id, total, {
        error: true,
        message: err.message,
        status: err.status,
        raw: err.raw,
        timestamp: new Date().toISOString(),
      });
      return false; // 채점 오류 (게이지 칸을 빨갛게)
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function gradeOneCondition(q, appeal = null) {
    const studentAnswer = (answers[q.id] || "").trim();
    try {
      const data = await postJSON("/api/grade-essay", {
        appeal,
        type: "condition",
        before: q.before,
        korean: q.korean,
        wordBank: q.wordBank,
        answer: q.answer,
        conditions: q.conditions,
        after: q.after,
        studentAnswer,
      });
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      setResults((prev) => ({ ...prev, [q.id]: data }));
      logSubmission({
        questionType: "condition",
        grammarPointId: q.id,
        questionLabel: q.korean,
        studentAnswer,
        aiFeedback: data,
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      setResults((prev) => ({
        ...prev,
        [q.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
      return false; // 채점 오류 (게이지 칸을 빨갛게)
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  // ---- 밑줄 틀린 것 고르기 (AI 없이 바로 채점) ----
  async function gradeOneUnderline(q) {
    try {
      const data = gradeUnderline(q, answers[q.id]);
      setResults((prev) => ({ ...prev, [q.id]: data }));
      const texts = markTexts(q);
      logSubmission({
        questionType: "underline",
        grammarPointId: q.id,
        questionLabel: String(q.text || "").replace(/\[\[|\]\]/g, "").slice(0, 300),
        studentAnswer: parsePicks(answers[q.id]).map((i) => `${i + 1}번(${texts[i] || ""})`).join(", "),
        aiFeedback: data,
      });
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  // ---- 대화문 빈칸 (빈칸마다, 조건은 코드로 먼저 검사한 뒤 AI) ----
  async function gradeOneDialogueBlank(q, b, appeal = null) {
    const studentAnswer = ((answers[q.id] || {})[b.id] || "").trim();
    const total = (q.blanks || []).length;
    const sourceText = b.source === "dialogue" ? q.dialogue : b.source === "passage" ? q.passage : "";
    try {
      const data = await postJSON(
        "/api/grade-essay",
        {
          appeal,
          type: "summary",
          passage: q.passage,
          summaryText: `대화문:\n${q.dialogue}`,
          marker: b.marker,
          answer: b.answer,
          conditions: [...(b.conditions || []), ...buildRuleLines([b])],
          wordBank: b.wordBank,
          wordBankRequireAll: !!b.wordBankRequireAll,
          minWords: b.minWords || null,
          maxWords: b.maxWords || null,
          startsWith: b.startsWith || "",
          source: b.source,
          sourceText,
          allowInflection: !!b.allowInflection,
          studentAnswer,
        },
        `대화문 빈칸 (${b.marker})`
      );
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      mergeBlankResult(q.id, b.id, total, data);
      logSubmission({
        questionType: "dialogue",
        grammarPointId: `${q.id}:${b.id}`,
        questionLabel: `대화문 빈칸 (${b.marker})`,
        studentAnswer,
        aiFeedback: data,
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      mergeBlankResult(q.id, b.id, total, {
        error: true,
        message: err.message,
        status: err.status,
        raw: err.raw,
        timestamp: new Date().toISOString(),
      });
      return false;
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  // ---- 전 지문 영작 채점 (문장마다) ----
  async function gradeOneSentence(x, appeal = null) {
    const i = translateSentences.findIndex((y) => y.id === x.id);
    const studentAnswer = (answers[x.id] || "").trim();
    try {
      const data = await postJSON(
        "/api/grade-translation",
        {
          appeal,
          korean: x.korean,
          english: x.english,
          studentAnswer,
          prev: translateSentences[i - 1]?.english || "",
          next: translateSentences[i + 1]?.english || "",
        },
        `${i + 1}번 문장: ${x.korean}`
      );
      if (appeal) Object.assign(data, { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore });
      setResults((prev) => ({ ...prev, [x.id]: data }));
      logSubmission({
        questionType: "translation",
        grammarPointId: x.id,
        questionLabel: x.korean,
        studentAnswer,
        aiFeedback: {
          score: data.score,
          isCorrect: data.isCorrect,
          explanation: data.explanation,
          suggestion: data.corrected || "",
          errors: data.errors || [],
          ...(appeal ? { appealed: true, appealReason: appeal.reason, previousScore: appeal.previousScore } : {}),
        },
      });
    } catch (err) {
      if (appeal) throw err; // 재채점이 실패하면 이전 채점 결과는 그대로 두고 알림
      setResults((prev) => ({
        ...prev,
        [x.id]: { error: true, message: err.message, status: err.status, raw: err.raw, timestamp: new Date().toISOString() },
      }));
      return false; // 채점 오류 (게이지 칸을 빨갛게)
    } finally {
      setCompletedCount((c) => c + 1);
    }
  }

  async function handleGradeAll() {
    if (grading || !allFilled) return;

    // 이미 정상 채점된 문제는 건너뛰고, 아직 안 했거나 오류가 난 문제만 채점합니다.
    const blankNotDone = (q) => (b) => !isOk(results[q.id]?.perBlank?.[b.id]);
    // 문제마다 화면에 보이는 이름(채점 중 게이지 아래에 표시)과 채점 함수를 묶습니다.
    const blanksOf = (q, num, grade) => {
      const blanks = q.parts.filter((p) => p.type === "blank");
      return blanks
        .filter(blankNotDone(q))
        .map((b) => ({ label: blanks.length > 1 ? `${num}번 (${b.marker}) 빈칸` : `${num}번`, run: () => grade(q, b) }));
    };
    const pending = (list, title, grade) =>
      list.flatMap((q, i) => (isOk(results[q.id]) ? [] : [{ label: `${title} ${i + 1}번`, run: () => grade(q) }]));
    const jobs = isTranslate
      ? translateSentences.flatMap((x, i) => (isOk(results[x.id]) ? [] : [{ label: `${i + 1}번 문장`, run: () => gradeOneSentence(x) }]))
      : isEssay
      ? [
          ...summaryQuestions.flatMap((q, i) => blanksOf(q, i + 1, gradeOneSummaryBlank)),
          ...findWordQuestions.flatMap((q, i) => blanksOf(q, summaryQuestions.length + i + 1, gradeOneFindWordBlank)),
          ...conditionQuestions.flatMap((q, i) =>
            isOk(results[q.id])
              ? []
              : [{ label: `${summaryQuestions.length + findWordQuestions.length + i + 1}번`, run: () => gradeOneCondition(q) }]
          ),
          ...dialogueQuestions.flatMap((q, i) => {
            const num = summaryQuestions.length + findWordQuestions.length + conditionQuestions.length + i + 1;
            return (q.blanks || [])
              .filter((b) => !isOk(results[q.id]?.perBlank?.[b.id]))
              .map((b) => ({ label: `${num}번 (${b.marker}) 빈칸`, run: () => gradeOneDialogueBlank(q, b) }));
          }),
        ]
      : [
          ...pending(grammarPoints, "영작 문제", gradeOnePoint),
          ...pending(orderQuestions, "순서 맞추기", gradeOneOrder),
          ...pending(blankQuestions, "단어 넣기", gradeOneBlank),
          ...pending(grammarErrorQuestions, "어법 오류 고치기", gradeOneGrammarError),
          ...pending(underlineQuestions, "틀린 것 고르기", gradeOneUnderline),
        ];

    if (jobs.length === 0) return;

    setGrading(true);
    setCompletedCount(0);
    setTotalCount(jobs.length);
    setGradingNow([]);
    setJobStatus(jobs.map(() => "wait"));
    const setStatus = (order, st) => setJobStatus((prev) => prev.map((v, i) => (i === order ? st : v)));

    // 채점을 시작한 문제는 목록에 넣고, 끝나면 뺍니다. (동시에 최대 4개)
    const tracked = jobs.map((job, order) => async () => {
      setGradingNow((prev) => [...prev, { order, label: job.label }].sort((a, b) => a.order - b.order));
      setStatus(order, "run");
      let ok = false;
      try {
        ok = (await job.run()) !== false;
      } finally {
        setStatus(order, ok ? "ok" : "err");
        setGradingNow((prev) => prev.filter((g) => g.order !== order));
      }
    });
    await runWithConcurrency(tracked, 4);
    setGrading(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleRetry() {
    startOver();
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

    copyText(text).then((ok) => {
      if (!ok) return;
      setCopiedId(key);
      setTimeout(() => setCopiedId((c) => (c === key ? null : c)), 1500);
    });
  }

  if (lesson === undefined) {
    return <LoadingDots full label="수업을 불러오는 중" />;
  }

  if (lesson === null) {
    return (
      <div className="page fade-in">
        <div className="topbar">
          <div className="brand">영작 연습장</div>
        </div>
        <NotFoundDisplay reason={loadError || "이 수업 링크는 존재하지 않아요. 링크를 다시 확인해주세요."} />
      </div>
    );
  }

  if (lesson.hidden) {
    return (
      <div className="page fade-in">
        <p>이 수업은 현재 비공개 상태입니다. 선생님께 문의해주세요.</p>
      </div>
    );
  }

  if (!nameConfirmed) {
    return (
      <div className="page fade-in">
        <div className="topbar">
          <div className="brand">영작 연습장</div>
        </div>
        <div className="exam-badge">{examLabel(examOf(lesson))}</div>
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
        {pendingDraft && <DraftRestoreDialog draft={pendingDraft} withNotes={isEssay} onAnswer={answerDraft} />}
      </div>
    );
  }

  return (
    <div className={`page fade-in${showNotes ? " has-notes" : ""}`} data-note-root>
      {grading && (
        <GradingGauge statuses={jobStatus} current={gradingNow} />
      )}

      <div className="topbar">
        <div className="brand">영작 연습장</div>
        <div className="muted">{studentName} · {studentNumber}</div>
      </div>

      <div className="exam-badge">{examLabel(examOf(lesson))}</div>
      <h1>{lesson.title}</h1>

      {!isEssay && !isTranslate && (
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

      {isTranslate && (
        <div className="section">
          <TranslationSummary sentences={translateSentences} results={results} />
          <p className="muted" style={{ marginBottom: 12 }}>
            한국어 문장을 보고 영어 지문 전체를 영작하세요. 관사, 시제, 수 일치, 전치사, 철자까지 꼼꼼히 채점해요.
          </p>
          <div className="card tr-card">
            {translateSentences.map((x, idx) => {
              const result = results[x.id];
              return (
                <div key={x.id}>
                  <TranslationSentence
                    num={idx + 1}
                    sentence={x}
                    value={answers[x.id]}
                    onChange={(v) => setAnswers((prev) => ({ ...prev, [x.id]: v }))}
                    disabled={grading || isOk(result)}
                    result={result}
                  />
                  <AppealBox {...appealProps(result, (ap) => gradeOneSentence(x, ap))} />
                  {result && result.error && (
                    <div className="feedback incorrect" style={{ marginTop: 4 }}>
                      <p>채점 중 오류가 발생했습니다: {result.message}</p>
                      <button className="error-copy-btn" onClick={() => copyError(x.korean, x.id, result)}>
                        {copiedId === x.id ? "복사됨!" : "에러 복사하기"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {allAttempted && lesson.bodyText && (
            <details style={{ marginTop: 16 }}>
              <summary style={{ cursor: "pointer", marginBottom: 8 }}>원문 지문 전체 보기</summary>
              <div className="card" style={{ whiteSpace: "pre-wrap" }}>{lesson.bodyText}</div>
            </details>
          )}
        </div>
      )}

      {!isEssay && !isTranslate && (
        <>
          {grammarPoints.length > 0 && (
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
                    disabled={grading || isOk(result)}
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
                  <AppealBox {...appealProps(result, (ap) => gradeOnePoint(point, ap))} />
                </div>
              );
            })}
          </div>
          )}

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
                    disabled={grading || isOk(results[q.id])}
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
                    disabled={grading || isOk(results[q.id])}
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
                      disabled={grading || isOk(result)}
                      result={result}
                    />
                    <AppealBox {...appealProps(result, (ap) => gradeOneGrammarError(q, ap))} />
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

          {underlineQuestions.length > 0 && (
            <div className="section">
              <h3>밑줄 친 문장 중 틀린 것 고르기</h3>
              {underlineQuestions.map((q, idx) => {
                const need = wrongIndexes(q).length || 1;
                return (
                  <div key={q.id} className="card">
                    <p style={{ fontWeight: 500, marginBottom: 12 }}>
                      {idx + 1}. 다음 글의 밑줄 친 {underlineUnit(q)} 중, 어법상 틀린 것을 {need === 1 ? "고르시오" : `${need}개 고르시오`}.
                    </p>
                    <UnderlineQuestionPlay
                      question={q}
                      value={answers[q.id]}
                      onChange={(v) => setAnswers((prev) => ({ ...prev, [q.id]: v }))}
                      disabled={grading || isOk(results[q.id])}
                      result={results[q.id]}
                    />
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
            ...dialogueQuestions.map((q) => ({ type: "dialogue", q })),
          ].map((item, idx) => {
            const num = idx + 1;
            const q = item.q;

            if (item.type === "summary") {
              return (
                <div key={q.id} className="card" data-note-anchor={q.id}>
                  <p style={{ fontWeight: 500, marginBottom: 12 }}>
                    {num}. {summaryInstruction(q)}
                  </p>
                  <SummaryQuestionPlay
                    question={q}
                    value={answers[q.id]}
                    onChange={(blankId, v) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] || {}), [blankId]: v } }))
                    }
                    disabled={grading || isMultiBlankDone(q, results[q.id])}
                    result={results[q.id]}
                  />
                  {q.parts
                    .filter((p) => p.type === "blank")
                    .map((b) => (
                      <AppealBox
                        key={b.id}
                        {...appealProps(results[q.id]?.perBlank?.[b.id], (ap) => gradeOneSummaryBlank(q, b, ap), `(${b.marker})`)}
                      />
                    ))}
                </div>
              );
            }

            if (item.type === "findword") {
              return (
                <div key={q.id} className="card" data-note-anchor={q.id}>
                  <p style={{ fontWeight: 500, marginBottom: 12 }}>
                    {num}. 다음 글을 읽고 빈칸에 들어갈 말을 본문에서 찾아 쓰시오.
                  </p>
                  <FindWordQuestionPlay
                    question={q}
                    value={answers[q.id]}
                    onChange={(blankId, v) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] || {}), [blankId]: v } }))
                    }
                    disabled={grading || isMultiBlankDone(q, results[q.id])}
                    result={results[q.id]}
                  />
                  {q.parts
                    .filter((p) => p.type === "blank")
                    .map((b, bi, all) => (
                      <AppealBox
                        key={b.id}
                        {...appealProps(
                          results[q.id]?.perBlank?.[b.id],
                          (ap) => gradeOneFindWordBlank(q, b, ap),
                          all.length > 1 ? `(빈칸 ${bi + 1})` : ""
                        )}
                      />
                    ))}
                </div>
              );
            }

            if (item.type === "dialogue") {
              return (
                <div key={q.id} className="card" data-note-anchor={q.id}>
                  <p style={{ fontWeight: 500, marginBottom: 12 }}>
                    {num}. 다음 글과 대화를 읽고, 빈칸에 들어갈 말을 &lt;조건&gt;에 맞추어 쓰시오.
                  </p>
                  <DialogueQuestionPlay
                    question={q}
                    value={answers[q.id]}
                    onChange={(blankId, v) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] || {}), [blankId]: v } }))
                    }
                    disabled={grading || isDialogueDone(q, results[q.id])}
                    result={results[q.id]}
                  />
                  {(q.blanks || []).map((b) => (
                    <AppealBox
                      key={b.id}
                      {...appealProps(results[q.id]?.perBlank?.[b.id], (ap) => gradeOneDialogueBlank(q, b, ap), `(${b.marker})`)}
                    />
                  ))}
                </div>
              );
            }

            const result = results[q.id];
            return (
              <div key={q.id} className="card" data-note-anchor={q.id}>
                <p style={{ fontWeight: 500, marginBottom: 12 }}>
                  {num}. 다음 글을 읽고 밑줄 친 우리말을 &lt;조건&gt;에 맞추어 영작하시오.
                </p>
                <ConditionEssayQuestionPlay
                  question={q}
                  value={answers[q.id]}
                  onChange={(v) => setAnswers((prev) => ({ ...prev, [q.id]: v }))}
                  disabled={grading || isOk(result)}
                  result={result}
                />
                <AppealBox {...appealProps(result, (ap) => gradeOneCondition(q, ap))} />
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
        {!grading && <ErrorReportBanner errors={gradeErrors} />}
        {!allAttempted && (
          <div style={{ marginTop: 8, textAlign: "center" }}>
            <button className="btn btn-accent" onClick={handleGradeAll} disabled={grading || !allFilled}>
              {grading ? "채점 중..." : hasGradeErrors ? "오류 난 문제 다시 채점하기" : "채점하기"}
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
      {showNotes && <LessonNotes storageKey={lessonNotesKey(lesson.id)} />}
    </div>
  );
}

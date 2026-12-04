"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { doc, getDoc, serverTimestamp, updateDoc } from "firebase/firestore";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import { normalizeLesson } from "@/lib/normalizeLesson";
import { withTimeout, isTimeoutError } from "@/lib/withTimeout";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";
import { examOf } from "@/lib/examTerm";
import { reportError } from "@/lib/reportError";
import LessonForm, { partsToEditable, findWordPartsToEditable, errorPartsToEditable } from "@/components/LessonForm";
import { orderWordsToEditable } from "@/components/OrderQuestionEditor";
import { summaryPartsToEditable } from "@/components/SummaryQuestionEditor";
import LoadingDots from "@/components/LoadingDots";
import { lessonQuestionCount } from "@/lib/summary";

export default function EditLesson() {
  const { id } = useParams();
  const user = useAdminAuth();

  const [lesson, setLesson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);

  // user 객체는 토큰 갱신 등으로 참조가 바뀔 수 있어서, uid가 같으면 다시 불러오지 않습니다.
  // (다시 불러오면 로딩 화면으로 바뀌며 편집 중인 폼이 사라지고 멈춘 것처럼 보였음)
  const uid = user ? user.uid : null;

  useEffect(() => {
    if (!uid || !id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const snap = await readWithRecovery(() => getDoc(doc(db, "lessons", id)));
        if (cancelled) return;
        setLesson(snap.exists() ? normalizeLesson(snap.id, snap.data()) : null);
      } catch (err) {
        console.error(err);
        if (!cancelled) setLoadError("수업을 불러오지 못했습니다: " + err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, id]);

  async function handleSave(data) {
    setSaveError("");
    setSaving(true);
    setSaved(false);
    try {
      // undefined 값이 하나라도 있으면 Firestore가 저장을 거부하므로 미리 제거합니다.
      const clean = JSON.parse(JSON.stringify(data));
      await withTimeout(updateDoc(doc(db, "lessons", id), {
          ...clean,
          questionCount: lessonQuestionCount({ ...lesson, ...clean }),
          updatedAt: serverTimestamp(),
        }), 20000);
      setSaved(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      reportError({ kind: "save", message: err.message, question: "수업 수정 저장" });
      setSaveError(
        isTimeoutError(err)
          ? "timeout — 20초 안에 저장되지 않았어요. 인터넷 연결을 확인하고 다시 저장해 주세요."
          : "저장 중 오류가 발생했습니다: " + err.message
      );
    } finally {
      setSaving(false);
    }
  }

  if (user === undefined || (loading && !lesson)) {
    return (
      <LoadingDots full />
    );
  }

  if (!lesson) {
    return (
      <div className="page fade-in">
        <AdminTopbar />
        {loadError ? (
          <p className="error-text" style={{ marginTop: 24 }}>{loadError}</p>
        ) : (
          <NotFoundDisplay reason="이 수업은 존재하지 않아요." />
        )}
        <div style={{ textAlign: "center" }}>
          <Link href="/admin" className="btn btn-outline">돌아가기</Link>
        </div>
      </div>
    );
  }

  const knownCategories = GRAMMAR_CATEGORIES.filter((c) => c !== OTHER_CATEGORY);

  const initialPoints = (lesson.grammarPoints || []).map((p) => {
    const isKnown = knownCategories.includes(p.grammarCategory);
    return {
      id: p.id || crypto.randomUUID(),
      korean: p.korean || "",
      modelAnswer: p.modelAnswer || "",
      grammarCategory: isKnown ? p.grammarCategory : OTHER_CATEGORY,
      customCategory: isKnown ? "" : p.grammarCategory || "",
      grammarDetail: p.grammarDetail || "",
    };
  });

  const initialBlankQuestions = (lesson.blankQuestions || []).map((q) => {
    const { sentence, tokens } = partsToEditable(q.parts);
    return { id: q.id || crypto.randomUUID(), sentence, tokens };
  });

  const initialOrderQuestions = (lesson.orderQuestions || []).map((q) => {
    const { sentence, tokens } = orderWordsToEditable(q.words);
    return { id: q.id || crypto.randomUUID(), sentence, tokens };
  });

  const initialGrammarErrorQuestions = (lesson.grammarErrorQuestions || []).map((q) => {
    const { sentence, tokens } = errorPartsToEditable(q.parts);
    return {
      id: q.id || crypto.randomUUID(),
      sentence,
      tokens,
      correctAnswer: q.correct || "",
      explanation: q.explanation || "",
    };
  });

  const initialSummaryQuestions = (lesson.summaryQuestions || []).map((q) => {
    const { passage, summaryTemplate, blanksMeta } = summaryPartsToEditable(q.passage, q.parts);
    return {
      id: q.id || crypto.randomUUID(),
      passage,
      passage2: q.passage2 || "",
      layout: q.layout === "table" ? "table" : "paragraph",
      summaryTemplate,
      blanksMeta,
    };
  });

  const initialFindWordQuestions = (lesson.findWordQuestions || []).map((q) => {
    const { passage, tokens } = findWordPartsToEditable(q.parts);
    return { id: q.id || crypto.randomUUID(), passage, tokens };
  });

  const initialConditionQuestions = (lesson.conditionQuestions || []).map((q) => ({
    id: q.id || crypto.randomUUID(),
    before: q.before || "",
    korean: q.korean || "",
    wordBank: q.wordBank || [],
    answer: q.answer || "",
    conditions: q.conditions || [],
    after: q.after || "",
  }));

  // 구버전 논술형 수업은 지문이 essayPassages 없이 bodyText 하나뿐이었으므로,
  // 그 경우 bodyText를 지문 1개로 취급해 복원합니다.
  const initialEssayPassages =
    lesson.essayPassages && lesson.essayPassages.length
      ? lesson.essayPassages
      : lesson.bodyText
      ? [lesson.bodyText]
      : [];

  return (
    <div className="page fade-in">
      <AdminTopbar />

      <h1 style={{ marginBottom: 20 }}>수업 수정</h1>

      {saved && (
        <div className="card" style={{ marginBottom: 20, borderColor: "var(--good)" }}>
          저장되었습니다.
        </div>
      )}

      <LessonForm
        initialCategory={lesson.category || "general"}
        initialExam={examOf(lesson)}
        initialTitle={lesson.title || ""}
        initialBodyText={lesson.bodyText || ""}
        initialPoints={initialPoints}
        initialBlankQuestions={initialBlankQuestions}
        initialOrderQuestions={initialOrderQuestions}
        initialGrammarErrorQuestions={initialGrammarErrorQuestions}
        initialShowTransformHint={!!lesson.showTransformHint}
        initialSummaryQuestions={initialSummaryQuestions}
        initialFindWordQuestions={initialFindWordQuestions}
        initialConditionQuestions={initialConditionQuestions}
        initialEssayPassages={initialEssayPassages}
        initialUnderlineQuestions={lesson.underlineQuestions}
        initialDialogueQuestions={lesson.dialogueQuestions}
        initialTranslateSentences={(lesson.translateSentences || []).map((x) => ({
          id: x.id || crypto.randomUUID(),
          english: String(x.english || ""),
          korean: String(x.korean || ""),
        }))}
        onSave={handleSave}
        saving={saving}
        saveError={saveError}
        saveLabel="수정 저장"
      />
    </div>
  );
}

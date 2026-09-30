"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import { normalizeLesson } from "@/lib/normalizeLesson";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";
import LessonForm, { partsToEditable, findWordPartsToEditable, errorPartsToEditable } from "@/components/LessonForm";
import { orderWordsToEditable } from "@/components/OrderQuestionEditor";
import { summaryPartsToEditable } from "@/components/SummaryQuestionEditor";

export default function EditLesson() {
  const { id } = useParams();
  const user = useAdminAuth();

  const [lesson, setLesson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user || !id) return;
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const snap = await getDoc(doc(db, "lessons", id));
        setLesson(snap.exists() ? normalizeLesson(snap.id, snap.data()) : null);
      } catch (err) {
        console.error(err);
        setLoadError("수업을 불러오지 못했습니다: " + err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [user, id]);

  async function handleSave(data) {
    setSaveError("");
    setSaving(true);
    setSaved(false);
    try {
      await updateDoc(doc(db, "lessons", id), data);
      setSaved(true);
    } catch (err) {
      setSaveError("저장 중 오류가 발생했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  if (user === undefined || loading) {
    return (
      <div className="page">
        <p className="muted">불러오는 중...</p>
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="page">
        <AdminTopbar />
        {loadError && <p className="error-text">{loadError}</p>}
        <NotFoundDisplay reason="이 수업은 존재하지 않아요." />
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
    <div className="page">
      <AdminTopbar />

      <h1 style={{ marginBottom: 20 }}>수업 수정</h1>

      {saved && (
        <div className="card" style={{ marginBottom: 20, borderColor: "var(--good)" }}>
          저장되었습니다.
        </div>
      )}

      <LessonForm
        initialCategory={lesson.category || "general"}
        initialTitle={lesson.title}
        initialBodyText={lesson.bodyText}
        initialPoints={initialPoints}
        initialBlankQuestions={initialBlankQuestions}
        initialOrderQuestions={initialOrderQuestions}
        initialGrammarErrorQuestions={initialGrammarErrorQuestions}
        initialShowTransformHint={!!lesson.showTransformHint}
        initialSummaryQuestions={initialSummaryQuestions}
        initialFindWordQuestions={initialFindWordQuestions}
        initialConditionQuestions={initialConditionQuestions}
        initialEssayPassages={initialEssayPassages}
        onSave={handleSave}
        saving={saving}
        saveError={saveError}
        saveLabel="수정 저장"
      />
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import Link from "next/link";
import { auth, db } from "@/lib/firebase";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";
import LessonForm, { partsToEditable, findWordPartsToEditable } from "@/components/LessonForm";
import { orderWordsToEditable } from "@/components/OrderQuestionEditor";
import { summaryPartsToEditable } from "@/components/SummaryQuestionEditor";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import { normalizeLesson } from "@/lib/normalizeLesson";

export default function EditLesson() {
  const { id } = useParams();
  const router = useRouter();
  const [user, setUser] = useState(undefined);
  const [lesson, setLesson] = useState(undefined); // undefined = 로딩중, null = 없음
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) router.push("/admin/login");
    });
    return unsub;
  }, [router]);

  useEffect(() => {
    if (!user || !id) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "lessons", id));
        setLesson(snap.exists() ? normalizeLesson(snap.id, snap.data()) : null);
      } catch (err) {
        console.error(err);
        setLoadError("수업을 불러오지 못했습니다: " + err.message);
        setLesson(null);
      }
    })();
  }, [user, id]);

  async function handleSave(data) {
    setSaveError("");
    setSaving(true);
    try {
      await updateDoc(doc(db, "lessons", id), data);
      router.push("/admin");
    } catch (err) {
      setSaveError("저장 중 오류가 발생했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  if (user === undefined || lesson === undefined) {
    return (
      <div className="page">
        <p className="muted">불러오는 중...</p>
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="page">
        <div className="topbar">
          <div className="brand">영작 연습장 · 관리자</div>
        </div>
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
    const { sentence, tokens } = partsToEditable(q.parts || []);
    return { id: q.id || crypto.randomUUID(), sentence, tokens };
  });

  const initialOrderQuestions = (lesson.orderQuestions || []).map((q) => {
    // 구버전 데이터는 words가 문자열 배열이었어서, 객체 배열로 보정합니다.
    const words = (q.words || []).map((w) =>
      typeof w === "string" ? { answer: w, boxWord: w } : w
    );
    const { sentence, tokens } = orderWordsToEditable(words);
    return { id: q.id || crypto.randomUUID(), sentence, tokens };
  });

  const initialSummaryQuestions = (lesson.summaryQuestions || []).map((q) => {
    const { passage, summaryTemplate, blanksMeta } = summaryPartsToEditable(q.passage, q.parts || []);
    return { id: q.id || crypto.randomUUID(), passage, summaryTemplate, blanksMeta };
  });

  const initialFindWordQuestions = (lesson.findWordQuestions || []).map((q) => {
    const { passage, tokens } = findWordPartsToEditable(q.parts || []);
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
      <div className="topbar">
        <div className="brand">영작 연습장 · 관리자</div>
        <div className="actions">
          <Link href="/admin">← 목록으로</Link>
        </div>
      </div>

      <h1>수업 수정</h1>
      <LessonForm
        initialCategory={lesson.category || "general"}
        initialTitle={lesson.title}
        initialBodyText={lesson.bodyText}
        initialPoints={initialPoints}
        initialBlankQuestions={initialBlankQuestions}
        initialOrderQuestions={initialOrderQuestions}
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

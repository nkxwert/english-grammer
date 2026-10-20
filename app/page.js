"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortLessons } from "@/lib/sortByOrder";
import LoadingDots from "@/components/LoadingDots";
import SiteSettings from "@/components/SiteSettings";
import { withTimeout } from "@/lib/withTimeout";
import { EXAM_TERMS, defaultExamTab, examOf } from "@/lib/examTerm";

function questionCount(l) {
  if (l.category === "essay") {
    return (
      (l.summaryQuestions?.length ?? 0) +
      (l.findWordQuestions?.length ?? 0) +
      (l.conditionQuestions?.length ?? 0)
    );
  }
  return (
    (l.grammarPoints?.length ?? 0) +
    (l.blankQuestions?.length ?? 0) +
    (l.orderQuestions?.length ?? 0) +
    (l.grammarErrorQuestions?.length ?? 0)
  );
}

function LessonList({ lessons }) {
  if (lessons.length === 0) {
    return <p className="muted">아직 등록된 수업이 없습니다.</p>;
  }
  return (
    <div className="card">
      {lessons.map((l) => (
        <Link
          key={l.id}
          href={`/lesson/${l.id}`}
          className="lesson-list-item"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <div>
            <div style={{ fontWeight: 500 }}>{l.title}</div>
            <div className="muted">문제 {questionCount(l)}개</div>
          </div>
          <span className="btn btn-outline">시작하기</span>
        </Link>
      ))}
    </div>
  );
}


export default function Home() {
  const [lessons, setLessons] = useState(undefined); // undefined = 로딩 중
  const [activeTab, setActiveTab] = useState("general");
  const [examTab, setExamTab] = useState(null); // null = 불러온 수업을 보고 정함
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
        const snap = await readWithRecovery(() => getDocs(q));
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((l) => !l.hidden);
        list.sort(sortLessons);
        setLessons(list);
      } catch (err) {
        console.error(err);
        setLoadError("수업 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setLessons([]);
      }
    })();
  }, []);

  if (lessons === undefined) {
    return <LoadingDots full label="수업 목록을 불러오는 중" />;
  }

  const currentExam = examTab || defaultExamTab(lessons);
  const examLessons = lessons.filter((l) => examOf(l) === currentExam);
  const generalLessons = examLessons.filter((l) => (l.category || "general") === "general");
  const essayLessons = examLessons.filter((l) => l.category === "essay");
  const visibleLessons = activeTab === "essay" ? essayLessons : generalLessons;

  return (
    <div className="page fade-in">
      <div className="topbar">
        <div className="brand">영작 연습장</div>
        <div className="actions">
          <SiteSettings />
        </div>
      </div>

      <div className="section">
        <h1>고1 영어 문법 영작 연습</h1>
        <p className="muted">
          아래 수업 중 하나를 골라 들어가면 바로 시작할 수 있습니다.
        </p>
        <Link href="/analyze" className="btn btn-outline" style={{ display: "inline-block", marginTop: 8, textDecoration: "none" }}>
          🖊 지문 분석하기
        </Link>
      </div>

      <div className="seg" role="tablist" aria-label="시험">
        {EXAM_TERMS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={currentExam === t.key}
            className={currentExam === t.key ? "active" : ""}
            onClick={() => setExamTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        <button
          type="button"
          className={activeTab === "general" ? "btn btn-accent" : "btn btn-outline"}
          onClick={() => setActiveTab("general")}
        >
          일반
        </button>
        <button
          type="button"
          className={activeTab === "essay" ? "btn btn-accent" : "btn btn-outline"}
          onClick={() => setActiveTab("essay")}
        >
          학교 논술형 ver
        </button>
      </div>

      <div className="section">
        {loadError ? <p className="error-text">{loadError}</p> : <LessonList lessons={visibleLessons} />}
      </div>
    </div>
  );
}

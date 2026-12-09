"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortLessons, sortPassages } from "@/lib/sortByOrder";
import LoadingDots from "@/components/LoadingDots";
import SiteSettings from "@/components/SiteSettings";
import ExamSwitch from "@/components/ExamSwitch";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";
import { loadSiteSettings } from "@/lib/siteSettings";
import { draftHasWork, loadLessonDraft } from "@/lib/lessonDraft";
import { hasBoard, whiteboardKey } from "@/lib/whiteboardStorage";
import { trackUsage } from "@/lib/usage";
import { lightList } from "@/lib/lightRead";
import { passagePreview } from "@/lib/summary";
import FarewellNotice from "@/components/FarewellNotice";

const TABS = [
  { key: "general", label: "문법 영작", desc: "영작 · 빈칸 · 순서 · 어법" },
  { key: "essay", label: "학교 논술형", desc: "요약문 · 찾아 쓰기 · 조건 영작" },
  { key: "translate", label: "전 지문 영작", desc: "한국어 지문 보고 전체 영작" },
  { key: "analyze", label: "지문 분석", desc: "화이트보드에 필기하며 분석" },
];

function questionCount(l) {
  if (l.category === "translate") return l.translateSentences?.length ?? 0;
  if (l.category === "essay") {
    return (
      (l.summaryQuestions?.length ?? 0) +
      (l.findWordQuestions?.length ?? 0) +
      (l.conditionQuestions?.length ?? 0) +
      (l.dialogueQuestions?.length ?? 0)
    );
  }
  return (
    (l.grammarPoints?.length ?? 0) +
    (l.blankQuestions?.length ?? 0) +
    (l.orderQuestions?.length ?? 0) +
    (l.grammarErrorQuestions?.length ?? 0) +
    (l.underlineQuestions?.length ?? 0)
  );
}

const HOME_CACHE = "home:cache:v1";
const LESSON_FIELDS = ["title", "category", "exam", "order", "hidden", "createdAt", "questionCount"];
const PASSAGE_FIELDS = ["title", "exam", "order", "createdAt", "preview"];

function readHomeCache() {
  try {
    return JSON.parse(localStorage.getItem(HOME_CACHE));
  } catch {
    return null;
  }
}

function writeHomeCache(c) {
  try {
    localStorage.setItem(HOME_CACHE, JSON.stringify(c));
  } catch {}
}

function lightLesson(l) {
  return {
    id: l.id,
    title: l.title,
    category: l.category,
    exam: l.exam,
    order: l.order,
    createdAtMs: l.createdAt?.toMillis?.() ?? 0,
    // 저장할 때 계산해 둔 문제 수 (예전 수업은 관리자 목록을 한 번 열면 채워짐)
    count: typeof l.questionCount === "number" ? l.questionCount : "grammarPoints" in l || "translateSentences" in l ? questionCount(l) : null,
  };
}

function withCreatedAt(l) {
  return { ...l, createdAt: { toMillis: () => l.createdAtMs || 0 } };
}

function withNotes(list) {
  return list.map((p) => ({ ...p, hasNotes: hasBoard(whiteboardKey(p.id)) }));
}

function readTab() {
  const t = new URLSearchParams(window.location.search).get("tab");
  return TABS.some((x) => x.key === t) ? t : "general";
}

function LessonList({ lessons, inProgress, emptyText }) {
  if (lessons.length === 0) return <p className="home-empty">{emptyText}</p>;
  return (
    <div className="home-list">
      {lessons.map((l) => (
        <Link key={l.id} href={`/lesson/${l.id}`} className="home-item" prefetch={false}>
          <div className="home-item-main">
            <div className="home-item-title">
              {l.title}
              {inProgress.has(l.id) && <span className="home-badge">풀던 중</span>}
            </div>
            {l.count != null && <div className="home-item-sub">문제 {l.count}개</div>}
          </div>
          <span className="home-item-go">{inProgress.has(l.id) ? "이어서 풀기" : "시작하기"}</span>
        </Link>
      ))}
    </div>
  );
}

// (?)를 누르면 설명이 펼쳐짐
function HelpNote({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="home-help">
      <button
        type="button"
        className={`home-help-btn${open ? " active" : ""}`}
        aria-label="도움말"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        ?
      </button>
      {open && <p className="home-help-text">{children}</p>}
    </div>
  );
}

function PassageList({ passages, error }) {
  if (error) return <p className="error-text">{error}</p>;
  if (passages.length === 0) return <p className="home-empty">아직 분석할 수 있는 지문이 없어요.</p>;
  return (
    <div className="home-list">
      {passages.map((p) => (
        <Link key={p.id} href={`/analyze/${p.id}`} className="home-item" prefetch={false}>
          <div className="home-item-main">
            <div className="home-item-title">
              {p.title}
              {p.hasNotes && <span className="home-badge">필기 있음</span>}
            </div>
            {p.preview && <div className="home-item-sub passage-preview">{p.preview}</div>}
          </div>
          <span className="home-item-go">분석하기</span>
        </Link>
      ))}
    </div>
  );
}

const FAREWELL_KEY = "farewell:continue";

export default function Home() {
  const [showFarewell, setShowFarewell] = useState(true);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(FAREWELL_KEY)) setShowFarewell(false);
    } catch {}
  }, []);
  const [lessons, setLessons] = useState(undefined); // undefined = 로딩 중
  const [passages, setPassages] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [passageError, setPassageError] = useState("");
  const [termLabel, setTermLabel] = useState("");
  const [gamesMode, setGamesMode] = useState("battle");
  const [tab, setTab] = useState("general");
  const [inProgress, setInProgress] = useState(() => new Set());

  // 마지막으로 받은 목록을 이 기기에 기억해 두었다가 바로 보여 주고, 뒤에서 새로 받아 바꿈
  // (다시 들어올 때 기다리지 않도록). 새로 받지 못하면 기억해 둔 목록을 그대로 두고 안내만 함.
  async function load() {
    setLoadError("");
    setPassageError("");
    // 제목·개수 같은 목록에 필요한 항목만 받음 (문제·지문 내용은 들어갈 때 받음)
    const full = (q) => async () => (await readWithRecovery(() => getDocs(q))).docs.map((d) => ({ id: d.id, ...d.data() }));
    const [lessonRes, passageRes, settings] = await Promise.allSettled([
      lightList("lessons", LESSON_FIELDS, full(query(collection(db, "lessons"), orderBy("createdAt", "desc")))),
      lightList("passages", PASSAGE_FIELDS, full(collection(db, "passages"))),
      loadSiteSettings(),
    ]);
    const cache = readHomeCache() || {};
    if (settings.status === "fulfilled") {
      setTermLabel(settings.value.termLabel);
      setGamesMode(settings.value.gamesMode);
      cache.termLabel = settings.value.termLabel;
      cache.gamesMode = settings.value.gamesMode;
    }
    if (passageRes.status === "fulfilled") {
      const list = passageRes.value
        .map((p) => ({ ...p, preview: typeof p.preview === "string" ? p.preview : passagePreview(p.content) }))
        .filter((p) => !("content" in p) || String(p.content || "").trim())
        .sort(sortPassages)
        .map((p) => ({
          id: p.id,
          exam: examOf(p),
          title: p.title || "제목 없는 지문",
          preview: p.preview,
        }));
      setPassages(withNotes(list));
      cache.passages = list;
    } else {
      console.error(passageRes.reason);
      setPassageError("지문 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 불러와 주세요.");
    }
    if (lessonRes.status === "fulfilled") {
      // 화면에 필요한 것만 (문제 내용 전체는 버림 → 기억해 두기도 가벼움)
      const list = lessonRes.value
        .filter((l) => !l.hidden)
        .sort(sortLessons)
        .map(lightLesson);
      setInProgress(new Set(list.filter((l) => draftHasWork(loadLessonDraft(l.id))).map((l) => l.id)));
      setLessons(list.map(withCreatedAt));
      cache.lessons = list;
    } else {
      console.error(lessonRes.reason);
      setLoadError("수업 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 불러와 주세요.");
      setLessons((prev) => prev || []);
    }
    if (lessonRes.status === "fulfilled" || passageRes.status === "fulfilled") writeHomeCache(cache);
  }

  useEffect(() => {
    trackUsage("visit");
    setTab(readTab());
    const cache = readHomeCache();
    if (cache?.lessons) {
      setLessons(cache.lessons.map(withCreatedAt));
      setPassages(withNotes(cache.passages || []));
      if (typeof cache.termLabel === "string") setTermLabel(cache.termLabel);
      if (cache.gamesMode) setGamesMode(cache.gamesMode);
      setInProgress(new Set(cache.lessons.filter((l) => draftHasWork(loadLessonDraft(l.id))).map((l) => l.id)));
    }
    load();
  }, []);

  const [exam, setExam] = useExam(lessons ? [...lessons, ...passages] : null);
  useExamColor(lessons ? exam : null);

  function chooseTab(key) {
    setTab(key);
    const url = new URL(window.location.href);
    if (key === "general") url.searchParams.delete("tab");
    else url.searchParams.set("tab", key);
    window.history.replaceState(null, "", url);
  }

  // 시험이 끝나서: 처음 들어오면 감사 인사·GitHub 안내 (기존 사이트 이용하기를 누르면 이 창을 닫는 동안 다시 안 나옴)
  if (showFarewell) {
    return (
      <FarewellNotice
        onContinue={() => {
          try {
            sessionStorage.setItem(FAREWELL_KEY, "1");
          } catch {}
          setShowFarewell(false);
        }}
      />
    );
  }

  if (lessons === undefined) {
    return <LoadingDots full label="수업 목록을 불러오는 중" />;
  }

  const examLessons = lessons.filter((l) => examOf(l) === exam);
  const general = examLessons.filter((l) => (l.category || "general") === "general");
  const essay = examLessons.filter((l) => l.category === "essay");
  const translate = examLessons.filter((l) => l.category === "translate");
  const examPassages = passages.filter((p) => p.exam === exam);
  const counts = { general: general.length, essay: essay.length, translate: translate.length, analyze: examPassages.length };
  const examCounts = {
    final: lessons.filter((l) => examOf(l) === "final").length + passages.filter((p) => p.exam === "final").length,
    midterm: lessons.filter((l) => examOf(l) === "midterm").length + passages.filter((p) => p.exam === "midterm").length,
  };

  return (
    <div className="page fade-in">
      <div className="topbar topbar-exam">
        <div className="brand">영작 연습장</div>
        <ExamSwitch exam={exam} onChange={setExam} />
        <div className="actions">
          <SiteSettings />
        </div>
      </div>

      <header className="hero">
        <div className="hero-eyebrow">고1 영어</div>
        <h1 className="hero-title">
          {termLabel && <span className="hero-term">{termLabel} </span>}
          <span className="hero-exam">{examLabel(exam)}</span> 대비
        </h1>
        {examCounts[exam] === 0 && (
          <p className="muted">아직 {examLabel(exam)} 자료가 없어요. 위에서 다른 시험을 골라 보세요.</p>
        )}
      </header>

      <div className="big-tabs" role="tablist" aria-label="연습 종류">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`big-tab${tab === t.key ? " active" : ""}`}
            onClick={() => chooseTab(t.key)}
          >
            <span className="big-tab-label">
              {t.label}
              {/* 불러오지 못했으면 0 대신 "–" (0개로 잘못 보이지 않도록) */}
              <span className="big-tab-count">{(t.key === "analyze" ? passageError && !passages.length : loadError && !lessons.length) ? "–" : counts[t.key]}</span>
            </span>
            <span className="big-tab-desc">{t.desc}</span>
          </button>
        ))}
      </div>

      <Link href="/games" className="game-banner">
        <span className="game-banner-icon" aria-hidden="true">🎮</span>
        <span className="game-banner-main">
          <span className="game-banner-title">
            게임 <span className="game-beta">alpha</span>
          </span>
          <span className="game-banner-sub">
            {gamesMode === "all" ? "스피드 영작 · 문법 카드 · 문법 배틀 — 랭킹에 도전!" : "⚔️ 문법 배틀 — 내 레벨 골라 랭킹에 도전!"}
          </span>
        </span>
        <span className="home-item-go">하러 가기</span>
      </Link>

      <section className="section fade-in" key={`${exam}-${tab}`}>
        {loadError && (
          <div className="home-load-error" role="alert">
            <span>{lessons.length ? "최신 수업 목록을 불러오지 못해서 마지막으로 받은 목록을 보여 주고 있어요." : loadError}</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => load()}>
              다시 불러오기
            </button>
          </div>
        )}
        {loadError && !lessons.length && tab !== "analyze" ? null : tab === "general" ? (
          <LessonList lessons={general} inProgress={inProgress} emptyText={`${examLabel(exam)} 문법 영작 수업이 아직 없어요.`} />
        ) : tab === "essay" ? (
          <LessonList lessons={essay} inProgress={inProgress} emptyText={`${examLabel(exam)} 논술형 수업이 아직 없어요.`} />
        ) : tab === "translate" ? (
          <LessonList lessons={translate} inProgress={inProgress} emptyText={`${examLabel(exam)} 전 지문 영작이 아직 없어요.`} />
        ) : (
          <>
            <HelpNote>지문을 고르면 화이트보드에 지문이 떠요. 필기는 이 기기에만 저장돼요.</HelpNote>
            <PassageList passages={examPassages} error={passageError} />
          </>
        )}
      </section>
    </div>
  );
}

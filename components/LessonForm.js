"use client";

import { useState } from "react";
import { adminFetch } from "@/lib/adminFetch";
import { GenerateSkeleton } from "@/components/Skeleton";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";
import BlankQuestionEditor, { tokenizeForBlanks } from "@/components/BlankQuestionEditor";
import GrammarErrorEditor from "@/components/GrammarErrorEditor";
import PassagePicker from "@/components/PassagePicker";
import SavePassageButton from "@/components/SavePassageButton";
import OrderQuestionEditor, { tokenizeForOrder } from "@/components/OrderQuestionEditor";
import SummaryQuestionEditor, {
  extractMarkers,
  buildSummaryParts,
} from "@/components/SummaryQuestionEditor";
import FindWordQuestionEditor from "@/components/FindWordQuestionEditor";
import ConditionEssayQuestionEditor from "@/components/ConditionEssayQuestionEditor";
import UnderlineQuestionEditor, { UNDERLINE_COUNT, syncMarks } from "@/components/UnderlineQuestionEditor";
import { splitUnderline } from "@/lib/markedText";
import DialogueQuestionEditor, { syncDialogueBlanks } from "@/components/DialogueQuestionEditor";
import { DEFAULT_NEW_EXAM, EXAM_TERMS, ExamContext } from "@/lib/examTerm";

// AI 응답은 형태가 살짝 어긋나서 오는 경우가 있어서(필드 누락, 배열이어야 할
// 자리에 문자열/객체가 오는 등), undefined만 걸러주는 "|| []" 정도로는 부족했습니다.
// 여기 헬퍼들은 "값이 존재하는가"가 아니라 "정말 그 타입인가"까지 확인해서,
// 어떤 식으로 어긋나 있어도 항상 안전한 값을 돌려줍니다.
function asArray(v) {
  return Array.isArray(v) ? v : [];
}
function asString(v) {
  return typeof v === "string" ? v : "";
}
function asStringArray(v) {
  return asArray(v).filter((x) => typeof x === "string");
}

const makeEmptyPoint = () => ({
  id: crypto.randomUUID(),
  korean: "",
  modelAnswer: "",
  grammarCategory: "",
  customCategory: "",
  grammarDetail: "",
});

const makeEmptyBlankQuestion = () => ({ id: crypto.randomUUID(), sentence: "", tokens: [] });
const makeEmptyOrderQuestion = () => ({ id: crypto.randomUUID(), sentence: "", tokens: [] });
const makeEmptyGrammarErrorQuestion = () => ({
  id: crypto.randomUUID(),
  sentence: "",
  tokens: [],
  correctAnswer: "",
  explanation: "",
});
const makeEmptySummaryQuestion = () => ({
  id: crypto.randomUUID(),
  passage: "",
  passage2: "",
  layout: "paragraph",
  summaryTemplate: "",
  blanksMeta: {},
});
const makeEmptyFindWordQuestion = () => ({ id: crypto.randomUUID(), passage: "", tokens: [] });
// 대화문 길이 (AI로 만들 때). custom이면 선생님이 줄 수·빈칸 수를 직접 정함
const DIALOGUE_LENGTHS = {
  short: { minLines: 6, maxLines: 8, blanks: 2 },
  medium: { minLines: 10, maxLines: 14, blanks: 3 },
  long: { minLines: 16, maxLines: 20, blanks: 4 },
};

const makeEmptyConditionQuestion = () => ({
  id: crypto.randomUUID(),
  before: "",
  korean: "",
  wordBank: [],
  answer: "",
  conditions: [],
  after: "",
});

// 저장된 blank 문제(parts)를 다시 편집 가능한 {sentence, tokens} 형태로 되돌립니다.
export function partsToEditable(parts) {
  const sentence = parts
    .map((p) => (p.type === "text" ? p.value : p.answer + (p.trailing || "")))
    .join(" ");
  const tokens = tokenizeForBlanks(sentence).map((t, i) => {
    const part = parts[i];
    if (part && part.type === "blank") {
      return { ...t, isBlank: true, transform: part.boxWord !== part.answer, boxWord: part.boxWord };
    }
    return t;
  });
  return { sentence, tokens };
}

// "본문에서 찾아 쓰기" 저장된 parts를 편집 가능한 {passage, tokens}로 되돌립니다.
export function findWordPartsToEditable(parts) {
  const passage = parts
    .map((p) => (p.type === "text" ? p.value : p.answer + (p.trailing || "")))
    .join(" ");
  const tokens = tokenizeForBlanks(passage).map((t, i) => {
    const part = parts[i];
    if (part && part.type === "blank") return { ...t, isBlank: true };
    return t;
  });
  return { passage, tokens };
}

function buildBlankParts(tokens) {
  let blankIdx = 0;
  return tokens.map((t) => {
    if (t.isBlank) {
      const part = {
        type: "blank",
        id: `b${blankIdx}`,
        answer: t.core,
        boxWord: (t.boxWord || t.core).trim() || t.core,
        trailing: t.trailing,
      };
      blankIdx += 1;
      return part;
    }
    return { type: "text", value: t.core + t.trailing };
  });
}

function buildErrorParts(tokens) {
  return tokens.map((t) =>
    t.isBlank
      ? { type: "error", wrong: t.core, trailing: t.trailing }
      : { type: "text", value: t.core + t.trailing }
  );
}

export function errorPartsToEditable(parts) {
  const sentence = (parts || [])
    .map((p) => (p.type === "text" ? p.value : p.wrong + (p.trailing || "")))
    .join(" ");
  const tokens = tokenizeForBlanks(sentence).map((t, i) => {
    const part = (parts || [])[i];
    if (part && part.type === "error") return { ...t, isBlank: true };
    return t;
  });
  return { sentence, tokens };
}

function buildFindWordParts(tokens) {
  let blankIdx = 0;
  return tokens.map((t) => {
    if (t.isBlank) {
      const part = { type: "blank", id: `b${blankIdx}`, answer: t.core, trailing: t.trailing };
      blankIdx += 1;
      return part;
    }
    return { type: "text", value: t.core + t.trailing };
  });
}

// AI가 알려준 {word, transform, boxWord} 목록을 문장을 토큰화한 뒤 매칭해서
// isBlank/transform/boxWord를 채웁니다. 같은 단어가 여러 번 나오면 앞에서부터 매칭.
function applyAiBlanks(sentence, blanksSpec) {
  const tokens = tokenizeForBlanks(sentence);
  const claimed = new Set();
  asArray(blanksSpec).forEach((b) => {
    if (!b || typeof b !== "object") return;
    const wordLower = asString(b.word).toLowerCase();
    if (!wordLower) return;
    const match = tokens.find((t) => !claimed.has(t.key) && t.core.toLowerCase() === wordLower);
    if (match) {
      claimed.add(match.key);
      match.isBlank = true;
      match.transform = !!b.transform;
      match.boxWord = (asString(b.boxWord) || match.core).trim() || match.core;
    }
  });
  return tokens;
}

// AI가 알려준 targetWord와 같은 단어의 "마지막 등장"을 빈칸으로 표시합니다.
// (앞쪽 등장은 그대로 둬서 학생이 "찾을 단서"로 볼 수 있게)
function applyAiFindWordBlank(passage, targetWord) {
  const tokens = tokenizeForBlanks(passage);
  const wordLower = asString(targetWord).toLowerCase();
  const matches = wordLower ? tokens.filter((t) => t.core.toLowerCase() === wordLower) : [];
  if (matches.length > 0) {
    matches[matches.length - 1].isBlank = true;
  }
  return tokens;
}

// 수업 생성(app/admin/page.js)과 수업 수정(app/admin/lessons/[id]/edit/page.js)이
// 공유하는 폼입니다. 저장 동작(Firestore addDoc/updateDoc)은 부모가 onSave로 받아
// 처리하고, 이 컴포넌트는 입력값 관리 + 검증 + AI 자동 생성만 담당합니다.
export default function LessonForm({
  initialCategory = "general",
  initialExam = DEFAULT_NEW_EXAM,
  initialTitle = "",
  initialBodyText = "",
  initialPoints = null,
  initialBlankQuestions = null,
  initialOrderQuestions = null,
  initialGrammarErrorQuestions = null,
  initialShowTransformHint = false,
  initialSummaryQuestions = null,
  initialFindWordQuestions = null,
  initialConditionQuestions = null,
  initialEssayPassages = null,
  initialTranslateSentences = null,
  initialUnderlineQuestions = null,
  initialDialogueQuestions = null,
  onSave,
  saving = false,
  saveError = "",
  saveLabel = "저장",
}) {
  const [category, setCategory] = useState(initialCategory);
  const [exam, setExam] = useState(initialExam);
  const [title, setTitle] = useState(initialTitle || "");
  const [bodyText, setBodyText] = useState(initialBodyText || "");
  const [formError, setFormError] = useState("");

  // ---- 일반(문법 연습) 카테고리 상태 ----
  const [points, setPoints] = useState(
    initialPoints && initialPoints.length ? initialPoints : [makeEmptyPoint()]
  );
  const [blankQuestions, setBlankQuestions] = useState(initialBlankQuestions || []);
  const [orderQuestions, setOrderQuestions] = useState(initialOrderQuestions || []);
  const [grammarErrorQuestions, setGrammarErrorQuestions] = useState(
    initialGrammarErrorQuestions || []
  );
  const [showTransformHint, setShowTransformHint] = useState(initialShowTransformHint);

  const [translationCount, setTranslationCount] = useState(5);
  const [orderCount, setOrderCount] = useState(3);
  const [blankCount, setBlankCount] = useState(3);
  const [grammarErrorCount, setGrammarErrorCount] = useState(3);
  const [customInstruction, setCustomInstruction] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");

  // ---- 학교 논술형 ver 카테고리 상태 ----
  const [summaryQuestions, setSummaryQuestions] = useState(initialSummaryQuestions || []);
  const [findWordQuestions, setFindWordQuestions] = useState(initialFindWordQuestions || []);
  const [conditionQuestions, setConditionQuestions] = useState(initialConditionQuestions || []);
  // AI 생성용 지문 여러 개 (같은 지문 하나에서만 뽑으면 학생이 한 지문만 봐도
  // 다른 문제 답까지 유추할 수 있어서, 4~5개까지 넣어 문제를 분산시킬 수 있게 함.
  const [essayPassages, setEssayPassages] = useState(
    initialEssayPassages && initialEssayPassages.length ? initialEssayPassages : [""]
  );

  const [summaryCount, setSummaryCount] = useState(1);
  const [findWordCount, setFindWordCount] = useState(3);
  const [conditionCount, setConditionCount] = useState(2);
  const [essayCustomInstruction, setEssayCustomInstruction] = useState("");
  const [essayGenerating, setEssayGenerating] = useState(false);
  const [essayGenError, setEssayGenError] = useState("");

  // ---- 밑줄 틀린 곳 고르기 (일반) / 대화문 빈칸 (논술형) ----
  const [underlineQuestions, setUnderlineQuestions] = useState(initialUnderlineQuestions || []);
  const [underlineCount, setUnderlineCount] = useState(2);
  const [underlineTwoWrong, setUnderlineTwoWrong] = useState(0);
  const [underlineGenerating, setUnderlineGenerating] = useState(false);
  const [underlineGenError, setUnderlineGenError] = useState("");
  const [dialogueQuestions, setDialogueQuestions] = useState(initialDialogueQuestions || []);
  const [dialogueCount, setDialogueCount] = useState(1);
  const [dialogueLength, setDialogueLength] = useState("medium"); // short | medium | long | custom
  const [dialogueCustom, setDialogueCustom] = useState({ minLines: 10, maxLines: 14, blanks: 3 });
  const [dialoguePassageIndex, setDialoguePassageIndex] = useState(0);
  const [dialogueGenerating, setDialogueGenerating] = useState(false);
  const [dialogueGenError, setDialogueGenError] = useState("");

  function updateListItem(setter, id, patch) {
    setter((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }

  // AI 응답을 읽기 (실패 이유를 문구로)
  async function readGenResponse(res) {
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(`요청이 너무 오래 걸려서 응답을 받지 못했어요 (상태 코드 ${res.status}). 개수를 줄여서 다시 시도해 보세요.`);
    }
    if (!res.ok || data.error) {
      const extra = data.detail || data.raw;
      throw new Error(extra ? `${data.error} — 서버 응답: ${String(extra).slice(0, 300)}` : data.error || "만드는 중 오류가 발생했습니다.");
    }
    return data;
  }

  async function handleGenerateUnderline() {
    setUnderlineGenError("");
    if (!bodyText.trim()) {
      setUnderlineGenError("먼저 수업 본문을 넣어 주세요.");
      return;
    }
    setUnderlineGenerating(true);
    try {
      const data = await readGenResponse(
        await adminFetch("/api/generate-underline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passage: bodyText, count: underlineCount, twoWrongCount: underlineTwoWrong, customInstruction }),
        })
      );
      const made = asArray(data.questions).map((q) => {
        const text = asString(q?.text);
        return { id: crypto.randomUUID(), text, marks: syncMarks(text, asArray(q?.marks)) };
      });
      setUnderlineQuestions((prev) => [...prev, ...made]);
    } catch (err) {
      setUnderlineGenError(err.message);
    } finally {
      setUnderlineGenerating(false);
    }
  }

  async function handleGenerateDialogue() {
    setDialogueGenError("");
    const passage = (essayPassages[dialoguePassageIndex] || "").trim();
    if (!passage) {
      setDialogueGenError("먼저 위 지문 목록에 지문을 넣어 주세요.");
      return;
    }
    setDialogueGenerating(true);
    try {
      const data = await readGenResponse(
        await adminFetch("/api/generate-dialogue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passage,
            count: dialogueCount,
            customInstruction: essayCustomInstruction,
            ...(DIALOGUE_LENGTHS[dialogueLength] || dialogueCustom),
          }),
        })
      );
      const made = asArray(data.questions).map((q) => {
        const dialogue = asString(q?.dialogue);
        const qPassage = asString(q?.passage);
        const given = asArray(q?.blanks).map((b) => ({ ...b, id: crypto.randomUUID() }));
        return { id: crypto.randomUUID(), passage: qPassage, dialogue, blanks: syncDialogueBlanks(dialogue, qPassage, given) };
      });
      setDialogueQuestions((prev) => [...prev, ...made]);
    } catch (err) {
      setDialogueGenError(err.message);
    } finally {
      setDialogueGenerating(false);
    }
  }

  // ---- 전 지문 영작 카테고리 상태 ----
  // 문장마다 { id, english(원문), korean(번역) }. id는 제출 기록과 연결되므로 저장 시 유지
  const [translateSentences, setTranslateSentences] = useState(initialTranslateSentences || []);
  const [translateInstruction, setTranslateInstruction] = useState("");
  const [translateGenerating, setTranslateGenerating] = useState(false);
  const [translateGenError, setTranslateGenError] = useState("");

  function updateSentence(id, patch) {
    setTranslateSentences((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  async function handleGenerateTranslation() {
    setTranslateGenError("");
    if (!bodyText.trim()) {
      setTranslateGenError("먼저 영어 지문을 넣어 주세요.");
      return;
    }
    if (
      translateSentences.length > 0 &&
      !window.confirm("이미 만든 문장 목록이 있어요. 새로 만들면 지금 목록이 전부 바뀌어요. 계속할까요?")
    ) {
      return;
    }
    setTranslateGenerating(true);
    try {
      const res = await adminFetch("/api/generate-translation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passage: bodyText, customInstruction: translateInstruction }),
      });
      let data;
      try {
        data = await res.json();
      } catch {
        setTranslateGenError(`요청이 너무 오래 걸려서 응답을 받지 못했어요 (상태 코드 ${res.status}). 지문을 나눠서 다시 시도해 보세요.`);
        return;
      }
      if (!res.ok || data.error) {
        const extra = data.detail || data.raw;
        setTranslateGenError(extra ? `${data.error} — 서버 응답: ${String(extra).slice(0, 300)}` : data.error || "만드는 중 오류가 발생했습니다.");
        return;
      }
      setTranslateSentences(
        asArray(data.sentences).map((x) => ({ id: crypto.randomUUID(), english: asString(x?.english), korean: asString(x?.korean) }))
      );
    } catch (err) {
      setTranslateGenError("만드는 중 오류가 발생했습니다: " + err.message);
    } finally {
      setTranslateGenerating(false);
    }
  }

  // ---- 논술형 지문 목록 ----
  // 즐겨찾기에서 지문을 가져오면, 수업 제목이 비어 있을 때만 그 즐겨찾기 제목으로 채움
  function fillTitleFromPassage(passageTitle) {
    const t = String(passageTitle || "").trim();
    if (t) setTitle((cur) => (cur.trim() ? cur : t));
  }

  function updateEssayPassage(index, value) {
    setEssayPassages((prev) => prev.map((p, i) => (i === index ? value : p)));
  }
  function addEssayPassage() {
    setEssayPassages((prev) => (prev.length >= 5 ? prev : [...prev, ""]));
  }
  function removeEssayPassage(index) {
    setEssayPassages((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  // ---- 영작 문제 ----
  function updatePoint(id, field, value) {
    setPoints((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  }
  function addPoint() {
    setPoints((prev) => [...prev, makeEmptyPoint()]);
  }
  function removePoint(id) {
    setPoints((prev) => (prev.length === 1 ? prev : prev.filter((p) => p.id !== id)));
  }

  // ---- 단어 넣기 문제 ----
  function addBlankQuestion() {
    setBlankQuestions((prev) => [...prev, makeEmptyBlankQuestion()]);
  }
  function removeBlankQuestion(id) {
    setBlankQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateBlankSentence(id, sentence) {
    setBlankQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, sentence } : q)));
  }
  function updateBlankTokens(id, tokensOrUpdater) {
    setBlankQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const newTokens =
          typeof tokensOrUpdater === "function" ? tokensOrUpdater(q.tokens) : tokensOrUpdater;
        return { ...q, tokens: newTokens };
      })
    );
  }

  // ---- 순서 맞추기 문제 ----
  function addOrderQuestion() {
    setOrderQuestions((prev) => [...prev, makeEmptyOrderQuestion()]);
  }
  function removeOrderQuestion(id) {
    setOrderQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateOrderSentence(id, sentence) {
    setOrderQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, sentence } : q)));
  }
  function updateOrderTokens(id, tokensOrUpdater) {
    setOrderQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const newTokens =
          typeof tokensOrUpdater === "function" ? tokensOrUpdater(q.tokens) : tokensOrUpdater;
        return { ...q, tokens: newTokens };
      })
    );
  }

  // ---- 어법 오류 고치기 문제 ----
  function addGrammarErrorQuestion() {
    setGrammarErrorQuestions((prev) => [...prev, makeEmptyGrammarErrorQuestion()]);
  }
  function removeGrammarErrorQuestion(id) {
    setGrammarErrorQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateGrammarErrorQuestion(id, field, value) {
    setGrammarErrorQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, [field]: value } : q))
    );
  }

  // ---- 요약문 빈칸 문제 ----
  function addSummaryQuestion() {
    setSummaryQuestions((prev) => [...prev, makeEmptySummaryQuestion()]);
  }
  function removeSummaryQuestion(id) {
    setSummaryQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateSummaryField(id, field, value) {
    setSummaryQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, [field]: value } : q)));
  }

  // ---- 본문에서 찾아 쓰기 문제 ----
  function addFindWordQuestion() {
    setFindWordQuestions((prev) => [...prev, makeEmptyFindWordQuestion()]);
  }
  function removeFindWordQuestion(id) {
    setFindWordQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateFindWordPassage(id, passage) {
    setFindWordQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, passage } : q)));
  }
  function updateFindWordTokens(id, tokensOrUpdater) {
    setFindWordQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const newTokens =
          typeof tokensOrUpdater === "function" ? tokensOrUpdater(q.tokens) : tokensOrUpdater;
        return { ...q, tokens: newTokens };
      })
    );
  }

  // ---- 조건부 영작 문제 ----
  function addConditionQuestion() {
    setConditionQuestions((prev) => [...prev, makeEmptyConditionQuestion()]);
  }
  function removeConditionQuestion(id) {
    setConditionQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateConditionQuestion(id, patch) {
    setConditionQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }

  const hasAnyExistingContent =
    points.some((p) => p.korean.trim() || p.modelAnswer.trim()) ||
    blankQuestions.some((q) => q.sentence.trim()) ||
    orderQuestions.some((q) => q.sentence.trim()) ||
    grammarErrorQuestions.some((q) => q.sentence.trim());

  const hasAnyEssayContent =
    summaryQuestions.some((q) => q.passage.trim() || q.summaryTemplate.trim()) ||
    findWordQuestions.some((q) => q.passage.trim()) ||
    conditionQuestions.some((q) => q.korean.trim() || q.answer.trim());

  async function handleGenerateAll() {
    setGenError("");

    if (!bodyText.trim()) {
      setGenError("본문을 먼저 입력해야 문제를 만들 수 있습니다.");
      return;
    }

    const tCount = Number(translationCount) || 0;
    const oCount = Number(orderCount) || 0;
    const bCount = Number(blankCount) || 0;
    const geCount = Number(grammarErrorCount) || 0;

    if (tCount + oCount + bCount + geCount === 0) {
      setGenError("최소 한 유형은 1개 이상이어야 합니다.");
      return;
    }

    if (
      hasAnyExistingContent &&
      !window.confirm(
        "이미 입력된 문제가 있습니다. 자동 생성하면 개수를 지정한 유형의 목록이 전부 교체됩니다. 계속할까요?"
      )
    ) {
      return;
    }

    setGenerating(true);
    try {
      const res = await adminFetch("/api/generate-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bodyText,
          translationCount: tCount,
          orderCount: oCount,
          blankCount: bCount,
          grammarErrorCount: geCount,
          customInstruction,
        }),
      });

      let data;
      try {
        data = await res.json();
      } catch (parseErr) {
        setGenError(
          `요청이 너무 오래 걸려서 응답을 받지 못했어요 (상태 코드 ${res.status}). ` +
            "문제 개수를 줄여서 다시 시도해보세요."
        );
        return;
      }

      if (!res.ok || data.error) {
        const extra = data.detail || data.raw;
        setGenError(
          extra
            ? `${data.error} — 서버 응답: ${String(extra).slice(0, 300)}`
            : data.error || "생성 중 오류가 발생했습니다."
        );
        return;
      }

      const knownCategories = GRAMMAR_CATEGORIES.filter((c) => c !== OTHER_CATEGORY);

      if (tCount > 0 && asArray(data.translation).length > 0) {
        const items = asArray(data.translation)
          .map((it) => {
            if (!it || typeof it !== "object") return null;
            const korean = asString(it.korean);
            const modelAnswer = asString(it.englishSentence);
            if (!korean || !modelAnswer) return null;
            const isKnown = knownCategories.includes(it.grammarCategory);
            return {
              id: crypto.randomUUID(),
              korean,
              modelAnswer,
              grammarCategory: isKnown ? it.grammarCategory : OTHER_CATEGORY,
              customCategory: isKnown ? "" : asString(it.grammarCategory),
              grammarDetail: asString(it.grammarDetail),
            };
          })
          .filter(Boolean);
        if (items.length > 0) setPoints(items);
      }

      if (oCount > 0 && asArray(data.order).length > 0) {
        const items = asArray(data.order)
          .map((it) => {
            const sentence = it && typeof it === "object" ? asString(it.sentence) : "";
            if (!sentence) return null;
            return { id: crypto.randomUUID(), sentence, tokens: tokenizeForOrder(sentence) };
          })
          .filter(Boolean);
        if (items.length > 0) setOrderQuestions(items);
      }

      if (bCount > 0 && asArray(data.blank).length > 0) {
        const items = asArray(data.blank)
          .map((it) => {
            const sentence = it && typeof it === "object" ? asString(it.sentence) : "";
            if (!sentence) return null;
            return {
              id: crypto.randomUUID(),
              sentence,
              tokens: applyAiBlanks(sentence, asArray(it.blanks)),
            };
          })
          .filter(Boolean);
        if (items.length > 0) setBlankQuestions(items);
      }

      if (geCount > 0 && asArray(data.grammarError).length > 0) {
        const items = asArray(data.grammarError)
          .map((it) => {
            if (!it || typeof it !== "object") return null;
            const sentence = asString(it.sentence);
            const wrong = asString(it.wrong);
            const correct = asString(it.correct);
            if (!sentence || !wrong || !correct) return null;
            const tokens = tokenizeForBlanks(sentence).map((t) =>
              t.core === wrong ? { ...t, isBlank: true } : t
            );
            if (!tokens.some((t) => t.isBlank)) return null;
            return {
              id: crypto.randomUUID(),
              sentence,
              tokens,
              correctAnswer: correct,
              explanation: asString(it.explanation),
            };
          })
          .filter(Boolean);
        if (items.length > 0) setGrammarErrorQuestions(items);
      }

      const requestedResults = [];
      if (tCount > 0) requestedResults.push(asArray(data.translation).length > 0);
      if (oCount > 0) requestedResults.push(asArray(data.order).length > 0);
      if (bCount > 0) requestedResults.push(asArray(data.blank).length > 0);
      if (geCount > 0) requestedResults.push(asArray(data.grammarError).length > 0);

      if (requestedResults.length > 0 && !requestedResults.some(Boolean)) {
        setGenError("본문에서 문제를 뽑아내지 못했습니다. 본문을 더 길게 입력해보세요.");
      }
    } catch (err) {
      setGenError("생성 중 오류가 발생했습니다: " + err.message);
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateEssayAll() {
    setEssayGenError("");

    const cleanPassages = essayPassages.map((p) => p.trim()).filter(Boolean);

    if (cleanPassages.length === 0) {
      setEssayGenError("지문을 최소 1개 입력해야 문제를 만들 수 있습니다.");
      return;
    }

    const sCount = Number(summaryCount) || 0;
    const fCount = Number(findWordCount) || 0;
    const cCount = Number(conditionCount) || 0;

    if (sCount + fCount + cCount === 0) {
      setEssayGenError("최소 한 유형은 1개 이상이어야 합니다.");
      return;
    }

    if (
      hasAnyEssayContent &&
      !window.confirm(
        "이미 입력된 문제가 있습니다. 자동 생성하면 개수를 지정한 유형의 목록이 전부 교체됩니다. 계속할까요?"
      )
    ) {
      return;
    }

    setEssayGenerating(true);
    try {
      const res = await adminFetch("/api/generate-essay-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passages: cleanPassages,
          summaryCount: sCount,
          findWordCount: fCount,
          conditionCount: cCount,
          customInstruction: essayCustomInstruction,
        }),
      });

      let data;
      try {
        data = await res.json();
      } catch (parseErr) {
        setEssayGenError(
          `요청이 너무 오래 걸려서 응답을 받지 못했어요 (상태 코드 ${res.status}). ` +
            "지문 개수나 한 번에 요청하는 문제 개수를 줄여서 다시 시도해보세요."
        );
        return;
      }

      if (!res.ok || data.error) {
        const extra = data.detail || data.raw;
        setEssayGenError(
          extra
            ? `${data.error} — 서버 응답: ${String(extra).slice(0, 300)}`
            : data.error || "생성 중 오류가 발생했습니다."
        );
        return;
      }

      if (sCount > 0 && asArray(data.summary).length > 0) {
        const numOrEmpty = (v) => {
          const n = Math.round(Number(v));
          return Number.isFinite(n) && n > 0 ? n : "";
        };
        const items = asArray(data.summary)
          .map((it) => {
            if (!it || typeof it !== "object") return null;
            const summaryTemplate = asString(it.summary);
            const markersInText = extractMarkers(summaryTemplate);
            const blanks = asArray(it.blanks)
              .filter((b) => b && typeof b === "object" && typeof b.marker === "string" && b.marker)
              .map((b) => ({
                marker: b.marker.toUpperCase(),
                answer: asString(b.answer),
                conditions: asStringArray(b.conditions),
                wordBank: asStringArray(b.wordBank),
                wordBankRequireAll: b.wordBankRequireAll === true,
                korean: asString(b.korean),
                minWords: numOrEmpty(b.minWords),
                maxWords: numOrEmpty(b.maxWords),
                startsWith: asString(b.startsWith),
                answerLine: b.answerLine === true,
              }))
              // AI가 blanks 데이터는 만들어놓고 summary 텍스트에는 (A) 표시를
              // 안 넣는 경우가 있어서, 텍스트에 실제로 등장하는 marker만 인정합니다.
              .filter((b) => markersInText.includes(b.marker));
            if (blanks.length === 0) return null;
            return {
              id: crypto.randomUUID(),
              passage: asString(it.passage),
              passage2: "",
              layout: it.layout === "table" ? "table" : "paragraph",
              summaryTemplate,
              blanksMeta: Object.fromEntries(
                blanks.map((b) => {
                  const { marker, ...meta } = b;
                  return [marker, meta];
                })
              ),
            };
          })
          .filter(Boolean);
        if (items.length > 0) setSummaryQuestions(items);
      }

      if (fCount > 0 && asArray(data.findword).length > 0) {
        const items = asArray(data.findword)
          .map((it) => {
            if (!it || typeof it !== "object") return null;
            const passage = asString(it.passage);
            if (!passage) return null;
            return {
              id: crypto.randomUUID(),
              passage,
              tokens: applyAiFindWordBlank(passage, asString(it.targetWord)),
            };
          })
          .filter(Boolean);
        if (items.length > 0) setFindWordQuestions(items);
      }

      if (cCount > 0 && asArray(data.condition).length > 0) {
        const items = asArray(data.condition)
          .map((it) => {
            if (!it || typeof it !== "object") return null;
            const korean = asString(it.korean);
            const answer = asString(it.answer);
            if (!korean || !answer) return null;
            return {
              id: crypto.randomUUID(),
              before: asString(it.before),
              korean,
              wordBank: asStringArray(it.wordBank),
              answer,
              conditions: asStringArray(it.conditions),
              after: asString(it.after),
            };
          })
          .filter(Boolean);
        if (items.length > 0) setConditionQuestions(items);
      }

      const requestedResults = [];
      if (sCount > 0) requestedResults.push(asArray(data.summary).length > 0);
      if (fCount > 0) requestedResults.push(asArray(data.findword).length > 0);
      if (cCount > 0) requestedResults.push(asArray(data.condition).length > 0);

      if (requestedResults.length > 0 && !requestedResults.some(Boolean)) {
        setEssayGenError("본문에서 문제를 뽑아내지 못했습니다. 본문을 더 길게 입력해보세요.");
      }
    } catch (err) {
      setEssayGenError("생성 중 오류가 발생했습니다: " + err.message);
    } finally {
      setEssayGenerating(false);
    }
  }

  // 밑줄 문제 정리: 쓴 문제는 밑줄 5개·틀린 곳 1~2개·틀린 곳의 바른 표현이 있어야 함
  function cleanUnderlineList() {
    const out = [];
    for (const [i, q] of underlineQuestions.entries()) {
      const text = q.text.trim();
      if (!text) continue;
      const shown = splitUnderline(text).filter((p) => p.type === "mark").map((p) => p.value);
      const marks = syncMarks(text, q.marks).map((m, k) => {
        if (!m.wrong) return { wrong: false, wrongPart: "", fix: "", fixSentence: "", note: m.note.trim() };
        const wrongPart = m.wrongPart.trim();
        const fix = m.fix.trim();
        const auto = wrongPart && fix ? shown[k].replace(wrongPart, fix) : "";
        return { wrong: true, wrongPart, fix, fixSentence: m.fixSentence.trim() || auto, note: m.note.trim() };
      });
      const wrong = marks.filter((m) => m.wrong);
      if (marks.length !== UNDERLINE_COUNT) return { error: `밑줄 문제 ${i + 1}번: 밑줄이 ${UNDERLINE_COUNT}개여야 해요 (지금 ${marks.length}개).` };
      if (wrong.length < 1 || wrong.length > 2) return { error: `밑줄 문제 ${i + 1}번: 틀린 문장을 1~2개 골라 주세요.` };
      if (wrong.some((m) => !m.fix)) return { error: `밑줄 문제 ${i + 1}번: 틀린 문장의 바른 표현을 적어 주세요.` };
      out.push({ id: q.id, text, marks });
    }
    return { list: out };
  }

  // 대화문 문제 정리: 대화문과 빈칸이 있고, 빈칸마다 모범 답안이 있어야 함
  function cleanDialogueList() {
    const out = [];
    for (const [i, q] of dialogueQuestions.entries()) {
      const dialogue = q.dialogue.trim();
      const passage = q.passage.trim();
      if (!dialogue && !passage) continue;
      const blanks = syncDialogueBlanks(dialogue, passage, q.blanks).map((b) => ({
        id: b.id,
        marker: b.marker,
        answer: String(b.answer || "").trim(),
        source: ["dialogue", "passage"].includes(b.source) ? b.source : "none",
        allowInflection: !!b.allowInflection,
        minWords: Number(b.minWords) > 0 ? Math.round(Number(b.minWords)) : null,
        maxWords: Number(b.maxWords) > 0 ? Math.round(Number(b.maxWords)) : null,
        startsWith: String(b.startsWith || "").trim(),
        wordBank: (b.wordBank || []).map((w) => String(w).trim()).filter(Boolean),
        wordBankRequireAll: !!b.wordBankRequireAll,
        conditions: (b.conditions || []).map((c) => String(c).trim()).filter(Boolean),
      }));
      if (!dialogue) return { error: `대화문 문제 ${i + 1}번: 대화문을 적어 주세요.` };
      if (blanks.length === 0) return { error: `대화문 문제 ${i + 1}번: 대화문이나 글에 (A)처럼 빈칸을 넣어 주세요.` };
      const noAns = blanks.find((b) => !b.answer);
      if (noAns) return { error: `대화문 문제 ${i + 1}번: (${noAns.marker}) 빈칸의 모범 답안을 적어 주세요.` };
      out.push({ id: q.id, passage, dialogue, blanks });
    }
    return { list: out };
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError("");

    if (category === "translate") {
      const cleanSentences = translateSentences
        .map((x) => ({ id: x.id, english: x.english.trim(), korean: x.korean.trim() }))
        .filter((x) => x.english && x.korean);
      if (!title.trim() || cleanSentences.length === 0) {
        setFormError("제목과, 원문·번역이 모두 있는 문장이 최소 1개 필요합니다.");
        return;
      }
      onSave({
        title: title.trim(),
        bodyText: bodyText.trim(),
        category: "translate",
        exam,
        translateSentences: cleanSentences,
        underlineQuestions: [],
        dialogueQuestions: [],
        grammarPoints: [],
        blankQuestions: [],
        orderQuestions: [],
        grammarErrorQuestions: [],
        showTransformHint: false,
        summaryQuestions: [],
        findWordQuestions: [],
        conditionQuestions: [],
        essayPassages: [],
      });
      return;
    }

    if (category === "essay") {
      const cleanSummaryQuestions = summaryQuestions
        .filter((q) => q.passage.trim() && extractMarkers(q.summaryTemplate).length > 0)
        .map((q) => ({
          id: q.id,
          passage: q.passage.trim(),
          passage2: (q.passage2 || "").trim(),
          layout: q.layout === "table" ? "table" : "paragraph",
          parts: buildSummaryParts(q.summaryTemplate, q.blanksMeta),
        }));

      const cleanFindWordQuestions = findWordQuestions
        .filter((q) => q.passage.trim() && q.tokens.some((t) => t.isBlank))
        .map((q) => ({ id: q.id, parts: buildFindWordParts(q.tokens) }));

      const cleanConditionQuestions = conditionQuestions
        .filter((q) => q.korean.trim() && q.answer.trim())
        .map((q) => ({
          id: q.id,
          before: q.before.trim(),
          korean: q.korean.trim(),
          wordBank: (q.wordBank || []).map((w) => String(w).trim()).filter(Boolean),
          answer: q.answer.trim(),
          conditions: (q.conditions || []).map((c) => String(c).trim()).filter(Boolean),
          after: q.after.trim(),
        }));

      // 모범 답안이 비어 있는 빈칸이 있으면 AI 채점 기준이 없어져서 저장 전에 막습니다.
      const missingAnswer = summaryQuestions.find(
        (q) =>
          q.passage.trim() &&
          extractMarkers(q.summaryTemplate).some(
            (mk) => !String((q.blanksMeta || {})[mk]?.answer || "").trim()
          )
      );
      if (missingAnswer) {
        const mk = extractMarkers(missingAnswer.summaryTemplate).find(
          (m) => !String((missingAnswer.blanksMeta || {})[m]?.answer || "").trim()
        );
        setFormError(`요약문 빈칸 (${mk})의 모범 답안을 입력해주세요.`);
        return;
      }

      const dl = cleanDialogueList();
      if (dl.error) {
        setFormError(dl.error);
        return;
      }
      const totalEssay =
        cleanSummaryQuestions.length + cleanFindWordQuestions.length + cleanConditionQuestions.length + dl.list.length;

      if (!title.trim() || totalEssay === 0) {
        setFormError("제목과, 최소 1개의 논술형 문제가 필요합니다.");
        return;
      }

      onSave({
        title: title.trim(),
        bodyText: "",
        essayPassages: essayPassages.map((p) => p.trim()).filter(Boolean),
        category: "essay",
        exam,
        translateSentences: [],
        underlineQuestions: [],
        dialogueQuestions: dl.list,
        grammarPoints: [],
        blankQuestions: [],
        orderQuestions: [],
        grammarErrorQuestions: [],
        showTransformHint: false,
        summaryQuestions: cleanSummaryQuestions,
        findWordQuestions: cleanFindWordQuestions,
        conditionQuestions: cleanConditionQuestions,
      });
      return;
    }

    const cleanPoints = points
      .map((p) => {
        const resolvedCategory =
          p.grammarCategory === OTHER_CATEGORY ? p.customCategory.trim() : p.grammarCategory;
        return {
          id: p.id,
          korean: p.korean.trim(),
          modelAnswer: p.modelAnswer.trim(),
          grammarCategory: resolvedCategory,
          grammarDetail: p.grammarDetail.trim(),
        };
      })
      .filter((p) => p.korean && p.modelAnswer && p.grammarCategory);

    if (!title.trim() || !bodyText.trim()) {
      setFormError("제목과 본문이 필요합니다.");
      return;
    }

    const cleanBlankQuestions = blankQuestions
      .filter((q) => q.sentence.trim() && q.tokens.some((t) => t.isBlank))
      .map((q) => ({ id: q.id, parts: buildBlankParts(q.tokens) }));

    const cleanOrderQuestions = orderQuestions
      .filter((q) => q.tokens && q.tokens.length >= 2)
      .map((q) => ({
        id: q.id,
        words: q.tokens.map((t) => ({
          answer: t.word,
          boxWord: (t.boxWord || t.word).trim() || t.word,
        })),
      }));

    const cleanGrammarErrorQuestions = grammarErrorQuestions
      .filter((q) => q.sentence.trim() && q.tokens.some((t) => t.isBlank) && q.correctAnswer.trim())
      .map((q) => ({
        id: q.id,
        parts: buildErrorParts(q.tokens),
        correct: q.correctAnswer.trim(),
        explanation: q.explanation.trim(),
      }));

    const ul = cleanUnderlineList();
    if (ul.error) {
      setFormError(ul.error);
      return;
    }
    if (
      cleanPoints.length + cleanBlankQuestions.length + cleanOrderQuestions.length + cleanGrammarErrorQuestions.length + ul.list.length ===
      0
    ) {
      setFormError("문제가 최소 1개 필요합니다. (영작 문장은 문법 카테고리 선택까지 해야 저장돼요)");
      return;
    }

    onSave({
      title: title.trim(),
      bodyText: bodyText.trim(),
      category: "general",
      exam,
      translateSentences: [],
      underlineQuestions: ul.list,
      dialogueQuestions: [],
      grammarPoints: cleanPoints,
      blankQuestions: cleanBlankQuestions,
      orderQuestions: cleanOrderQuestions,
      grammarErrorQuestions: cleanGrammarErrorQuestions,
      showTransformHint,
      summaryQuestions: [],
      findWordQuestions: [],
      conditionQuestions: [],
      essayPassages: [],
    });
  }

  return (
    <ExamContext.Provider value={exam}>
    <form onSubmit={handleSubmit} className="card">
      <div className="field">
        <label htmlFor="category">수업 유형</label>
        <select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="general">일반 (문법 연습)</option>
          <option value="essay">학교 논술형 ver</option>
          <option value="translate">전 지문 영작</option>
        </select>
      </div>

      <div className="field">
        <label htmlFor="exam">시험</label>
        <select id="exam" value={exam} onChange={(e) => setExam(e.target.value)}>
          {EXAM_TERMS.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="title">수업 제목</label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: Lesson 4 - 현재완료"
        />
      </div>
      {category === "general" && (
        <div className="field">
          <label htmlFor="bodyText">수업 본문 (영어)</label>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <PassagePicker
              onSelect={(content, passageTitle) => {
                setBodyText(content);
                fillTitleFromPassage(passageTitle);
              }}
            />
            <SavePassageButton content={bodyText} />
          </div>
          <textarea
            id="bodyText"
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            rows={6}
            placeholder="교과서 본문을 붙여넣으세요."
          />
        </div>
      )}

      {category === "translate" && (
        <>
          <div className="field">
            <label htmlFor="translateBody">영어 지문 (원문)</label>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <PassagePicker
                onSelect={(content, passageTitle) => {
                  setBodyText(content);
                  fillTitleFromPassage(passageTitle);
                }}
              />
              <SavePassageButton content={bodyText} />
            </div>
            <textarea
              id="translateBody"
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={8}
              placeholder="학생이 한국어 번역을 보고 다시 영작할 영어 지문을 붙여넣으세요."
            />
          </div>

          <div className="card" style={{ marginBottom: 16, background: "var(--paper)" }}>
            <div className="field">
              <label htmlFor="translateInstruction">AI 요청사항 (선택)</label>
              <input
                id="translateInstruction"
                type="text"
                value={translateInstruction}
                onChange={(e) => setTranslateInstruction(e.target.value)}
                placeholder="예: 조금 더 직역에 가깝게, 긴 문장은 둘로 나눠 줘"
              />
            </div>
            <button type="button" className="btn btn-accent" onClick={handleGenerateTranslation} disabled={translateGenerating}>
              {translateGenerating ? "만드는 중..." : "문장 나누고 한국어 번역 만들기"}
            </button>
            <p className="muted" style={{ marginTop: 8 }}>
              AI가 지문을 문장마다 나누고 한국어로 번역해요. 학생은 한국어를 보고 문장마다 영작하고, 원문과 비교해 채점받아요.
            </p>
            {translateGenError && <p className="error-text">{translateGenError}</p>}
            {translateGenerating && <GenerateSkeleton label="AI가 문장을 나누고 번역하는 중이에요" count={2} />}
          </div>

          <div className="field">
            <label>문장 목록 ({translateSentences.length}문장)</label>
            {translateSentences.length === 0 && (
              <p className="muted">위 버튼으로 만들거나, 아래 &quot;문장 추가&quot;로 직접 넣어 주세요.</p>
            )}
            {translateSentences.map((x, i) => (
              <div key={x.id} className="card tr-edit-row">
                <div className="tr-edit-head">
                  <b>{i + 1}</b>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setTranslateSentences((prev) => prev.filter((y) => y.id !== x.id))}
                  >
                    삭제
                  </button>
                </div>
                <label>한국어 (학생에게 보임)</label>
                <textarea rows={2} value={x.korean} onChange={(e) => updateSentence(x.id, { korean: e.target.value })} />
                <label style={{ marginTop: 8 }}>영어 원문 (채점 기준)</label>
                <textarea rows={2} value={x.english} onChange={(e) => updateSentence(x.id, { english: e.target.value })} />
              </div>
            ))}
            <button
              type="button"
              className="btn btn-outline"
              style={{ marginTop: 8 }}
              onClick={() => setTranslateSentences((prev) => [...prev, { id: crypto.randomUUID(), english: "", korean: "" }])}
            >
              + 문장 추가
            </button>
          </div>
        </>
      )}

      {category === "essay" && (
        <div className="field">
          <label>지문 목록 (영어, AI 문제 생성용 — 4~5개 권장)</label>
          <p className="muted" style={{ marginBottom: 12 }}>
            지문을 여러 개 넣으면 AI가 문제를 여러 지문에 나눠서 만들어요. 지문 하나로만
            문제를 만들면 학생이 그 지문 하나만 봐도 다른 문제의 답까지 찾을 수 있어서,
            가능하면 서로 다른 지문 4~5개를 넣는 걸 권장해요.
          </p>
          {essayPassages.map((p, i) => (
            <div key={i} className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
              <div className="field">
                <label>지문 {i + 1}</label>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  <PassagePicker
                    onSelect={(content, passageTitle) => {
                      updateEssayPassage(i, content);
                      fillTitleFromPassage(passageTitle);
                    }}
                  />
                  <SavePassageButton content={p} />
                </div>
                <textarea
                  value={p}
                  onChange={(e) => updateEssayPassage(i, e.target.value)}
                  rows={5}
                  placeholder="교과서나 다른 글의 지문을 붙여넣으세요."
                />
              </div>
              {essayPassages.length > 1 && (
                <button type="button" className="btn btn-outline" onClick={() => removeEssayPassage(i)}>
                  이 지문 삭제
                </button>
              )}
            </div>
          ))}
          {essayPassages.length < 5 && (
            <button type="button" className="btn btn-outline" onClick={addEssayPassage}>
              + 지문 추가 ({essayPassages.length}/5)
            </button>
          )}
        </div>
      )}

      {category === "general" && (
        <>
          <div className="card" style={{ background: "var(--paper)", marginBottom: 20 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={showTransformHint}
                onChange={(e) => setShowTransformHint(e.target.checked)}
                style={{ width: "auto" }}
              />
              변형 포함 안내 문구 표시
            </label>
            <p className="muted" style={{ marginTop: 8 }}>
              켜면, 순서 맞추기나 단어 넣기 문제 중 "변형"이 걸린 단어가 하나라도 있는
              문제마다 "단, 변형이 포함되어 있음"이라는 문구가 학생 화면에 함께
              나타납니다. 문제 하나하나 따로 설정하는 게 아니라 이 스위치 하나로 수업
              전체에 적용돼요.
            </p>
          </div>

          <div className="card" style={{ background: "var(--paper)", marginBottom: 20 }}>
            <label style={{ marginBottom: 8 }}>AI로 문제 만들기</label>
            <p className="muted" style={{ marginBottom: 12 }}>
              본문에서 유형별로 지정한 개수만큼 문제를 자동으로 만들어줍니다. 개수를 0으로
              두면 그 유형은 생성하지 않고 기존 목록을 그대로 둡니다. 생성 후에도 자유롭게
              수정·삭제할 수 있어요.
            </p>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <label htmlFor="translationCount" style={{ marginBottom: 4 }}>영작 개수</label>
                <input
                  id="translationCount"
                  type="text"
                  inputMode="numeric"
                  value={translationCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setTranslationCount(v === "" ? "" : Math.min(20, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
              <div>
                <label htmlFor="orderCount" style={{ marginBottom: 4 }}>순서 맞추기 개수</label>
                <input
                  id="orderCount"
                  type="text"
                  inputMode="numeric"
                  value={orderCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setOrderCount(v === "" ? "" : Math.min(20, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
              <div>
                <label htmlFor="blankCount" style={{ marginBottom: 4 }}>단어 넣기 개수</label>
                <input
                  id="blankCount"
                  type="text"
                  inputMode="numeric"
                  value={blankCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setBlankCount(v === "" ? "" : Math.min(20, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
              <div>
                <label htmlFor="grammarErrorCount" style={{ marginBottom: 4 }}>어법 오류 고치기 개수</label>
                <input
                  id="grammarErrorCount"
                  type="text"
                  inputMode="numeric"
                  value={grammarErrorCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setGrammarErrorCount(v === "" ? "" : Math.min(20, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label htmlFor="customInstruction" style={{ marginBottom: 4 }}>AI에게 전달할 요청사항 (선택)</label>
              <textarea
                id="customInstruction"
                rows={3}
                maxLength={1000}
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder="예: 관계대명사 위주로 내줘 / 3~4번째 문단에서만 골라줘 / 수동태 문제를 많이 넣어줘 / 너무 쉬운 문장은 빼줘"
              />
            </div>
            <button type="button" className="btn btn-accent" onClick={handleGenerateAll} disabled={generating}>
              {generating ? "생성 중..." : "AI로 문제 만들기"}
            </button>
            {genError && <p className="error-text">{genError}</p>}
            {generating && <GenerateSkeleton label="AI가 문제를 만드는 중이에요" count={3} />}
          </div>

          <h3 style={{ marginTop: 24 }}>영작 문제</h3>
          {points.map((p, idx) => (
            <div key={p.id} className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
              <div className="field">
                <label>한국어 문장 (문제로 제시됨) #{idx + 1}</label>
                <textarea
                  value={p.korean}
                  onChange={(e) => updatePoint(p.id, "korean", e.target.value)}
                  rows={2}
                  placeholder="예: 그녀는 지난주부터 계속 아팠다."
                />
              </div>
              <div className="field">
                <label>모범 영어 답안</label>
                <textarea
                  value={p.modelAnswer}
                  onChange={(e) => updatePoint(p.id, "modelAnswer", e.target.value)}
                  rows={2}
                  placeholder="예: She has been sick since last week."
                />
              </div>
              <div className="field">
                <label>문법 카테고리 (고등학교 문법 기준)</label>
                <select
                  value={p.grammarCategory}
                  onChange={(e) => updatePoint(p.id, "grammarCategory", e.target.value)}
                >
                  <option value="">선택하세요</option>
                  {GRAMMAR_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              {p.grammarCategory === OTHER_CATEGORY && (
                <div className="field">
                  <label>카테고리 직접 입력</label>
                  <input
                    type="text"
                    value={p.customCategory}
                    onChange={(e) => updatePoint(p.id, "customCategory", e.target.value)}
                    placeholder="예: 원인/결과 접속사 (so that)"
                  />
                </div>
              )}
              <div className="field">
                <label>세부 설명 (선택)</label>
                <input
                  type="text"
                  value={p.grammarDetail}
                  onChange={(e) => updatePoint(p.id, "grammarDetail", e.target.value)}
                  placeholder="예: have/has + p.p. + since (계속 용법)"
                />
              </div>
              {points.length > 1 && (
                <button type="button" className="btn btn-outline" onClick={() => removePoint(p.id)}>
                  이 문장 삭제
                </button>
              )}
            </div>
          ))}
          <button type="button" className="btn btn-outline" onClick={addPoint}>
            + 영작 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>순서 맞추기 문제 (선택)</h3>
          {orderQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {orderQuestions.map((q) => (
            <OrderQuestionEditor
              key={q.id}
              sentence={q.sentence}
              tokens={q.tokens}
              onChangeSentence={(v) => updateOrderSentence(q.id, v)}
              onChangeTokens={(t) => updateOrderTokens(q.id, t)}
              onRemove={() => removeOrderQuestion(q.id)}
            />
          ))}
          <button type="button" className="btn btn-outline" onClick={addOrderQuestion}>
            + 순서 맞추기 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>단어 넣기 문제 (선택)</h3>
          {blankQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {blankQuestions.map((q) => (
            <BlankQuestionEditor
              key={q.id}
              sentence={q.sentence}
              tokens={q.tokens}
              onChangeSentence={(v) => updateBlankSentence(q.id, v)}
              onChangeTokens={(t) => updateBlankTokens(q.id, t)}
              onRemove={() => removeBlankQuestion(q.id)}
            />
          ))}
          <button type="button" className="btn btn-outline" onClick={addBlankQuestion}>
            + 단어 넣기 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>어법 오류 고치기 문제 (선택)</h3>
          {grammarErrorQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {grammarErrorQuestions.map((q) => (
            <GrammarErrorEditor
              key={q.id}
              sentence={q.sentence}
              tokens={q.tokens}
              correctAnswer={q.correctAnswer}
              explanation={q.explanation}
              onChangeSentence={(v) => updateGrammarErrorQuestion(q.id, "sentence", v)}
              onChangeTokens={(t) => updateGrammarErrorQuestion(q.id, "tokens", t)}
              onChangeCorrectAnswer={(v) => updateGrammarErrorQuestion(q.id, "correctAnswer", v)}
              onChangeExplanation={(v) => updateGrammarErrorQuestion(q.id, "explanation", v)}
              onRemove={() => removeGrammarErrorQuestion(q.id)}
            />
          ))}
          <button type="button" className="btn btn-outline" onClick={addGrammarErrorQuestion}>
            + 어법 오류 고치기 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>밑줄 친 문장 중 틀린 것 고르기 (선택)</h3>
          <div className="card" style={{ background: "var(--paper)", marginBottom: 12 }}>
            <p className="muted" style={{ marginBottom: 10 }}>
              수업 본문 전체에서 문장 5개에 밑줄을 긋고 그중 1~2개를 어법상 틀리게 바꾼 문제를 AI가 만들어요. 학생은 틀린 문장 번호를 고르고, AI 없이 바로 채점돼요. 직접 만들 땐 &quot;+ 밑줄 문제 추가&quot; 뒤 문장을 눌러 고르세요. 위 &quot;요청사항&quot;도 함께 반영돼요.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              <label style={{ margin: 0 }}>
                만들 개수
                <input type="number" min={1} max={5} value={underlineCount} onChange={(e) => setUnderlineCount(e.target.value)} style={{ width: 90 }} />
              </label>
              <label style={{ margin: 0 }}>
                그중 틀린 문장 2개짜리
                <input type="number" min={0} max={5} value={underlineTwoWrong} onChange={(e) => setUnderlineTwoWrong(e.target.value)} style={{ width: 90 }} />
              </label>
              <button type="button" className="btn btn-accent" onClick={handleGenerateUnderline} disabled={underlineGenerating}>
                {underlineGenerating ? "만드는 중..." : "AI로 밑줄 문제 만들기"}
              </button>
            </div>
            {underlineGenError && <p className="error-text">{underlineGenError}</p>}
            {underlineGenerating && <GenerateSkeleton label="AI가 밑줄 문제를 만드는 중이에요" count={2} />}
          </div>
          {underlineQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {underlineQuestions.map((q, i) => (
            <UnderlineQuestionEditor
              key={q.id}
              question={q}
              index={i}
              bodyText={bodyText}
              onChange={(patch) => updateListItem(setUnderlineQuestions, q.id, patch)}
              onRemove={() => setUnderlineQuestions((prev) => prev.filter((x) => x.id !== q.id))}
            />
          ))}
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setUnderlineQuestions((prev) => [...prev, { id: crypto.randomUUID(), text: bodyText, marks: [] }])}
          >
            + 밑줄 문제 추가
          </button>
        </>
      )}

      {category === "essay" && (
        <>
          <div className="card" style={{ background: "var(--paper)", marginBottom: 20 }}>
            <label style={{ marginBottom: 8 }}>AI로 문제 만들기</label>
            <p className="muted" style={{ marginBottom: 12 }}>
              위 지문 목록을 바탕으로 유형별로 지정한 개수만큼 자동으로 만들어줍니다.
              지문이 여러 개면 문제를 지문마다 고르게 나눠서 만들어요. 조건 문구는
              AI가 만든 초안이니, 생성 후 꼭 검토하고 다듬어서 쓰세요.
            </p>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <label htmlFor="summaryCount" style={{ marginBottom: 4 }}>요약문 빈칸 개수</label>
                <input
                  id="summaryCount"
                  type="text"
                  inputMode="numeric"
                  value={summaryCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setSummaryCount(v === "" ? "" : Math.min(5, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
              <div>
                <label htmlFor="findWordCount" style={{ marginBottom: 4 }}>찾아 쓰기 개수</label>
                <input
                  id="findWordCount"
                  type="text"
                  inputMode="numeric"
                  value={findWordCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setFindWordCount(v === "" ? "" : Math.min(10, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
              <div>
                <label htmlFor="conditionCount" style={{ marginBottom: 4 }}>조건부 영작 개수</label>
                <input
                  id="conditionCount"
                  type="text"
                  inputMode="numeric"
                  value={conditionCount}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    setConditionCount(v === "" ? "" : Math.min(10, Number(v)));
                  }}
                  style={{ width: 70 }}
                />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label htmlFor="essayCustomInstruction" style={{ marginBottom: 4 }}>AI에게 전달할 요청사항 (선택)</label>
              <textarea
                id="essayCustomInstruction"
                rows={3}
                maxLength={1000}
                value={essayCustomInstruction}
                onChange={(e) => setEssayCustomInstruction(e.target.value)}
                placeholder="예: 요약문은 표형으로 만들어줘 / 조건부 영작은 관계대명사를 쓰게 해줘 / 빈칸은 모두 3단어 이내로"
              />
            </div>
            <button
              type="button"
              className="btn btn-accent"
              onClick={handleGenerateEssayAll}
              disabled={essayGenerating}
            >
              {essayGenerating ? "생성 중..." : "AI로 문제 만들기"}
            </button>
            {essayGenError && <p className="error-text">{essayGenError}</p>}
            {essayGenerating && <GenerateSkeleton label="AI가 논술형 문제를 만드는 중이에요" count={3} />}
          </div>

          <h3 style={{ marginTop: 24 }}>요약문 빈칸 (선택)</h3>
          {summaryQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {summaryQuestions.map((q) => (
            <SummaryQuestionEditor
              key={q.id}
              passage={q.passage}
              passage2={q.passage2 || ""}
              layout={q.layout || "paragraph"}
              summaryTemplate={q.summaryTemplate}
              blanksMeta={q.blanksMeta}
              onChangePassage={(v) => updateSummaryField(q.id, "passage", v)}
              onChangePassage2={(v) => updateSummaryField(q.id, "passage2", v)}
              onChangeLayout={(v) => updateSummaryField(q.id, "layout", v)}
              onChangeSummaryTemplate={(v) => updateSummaryField(q.id, "summaryTemplate", v)}
              onChangeBlanksMeta={(v) => updateSummaryField(q.id, "blanksMeta", v)}
              onRemove={() => removeSummaryQuestion(q.id)}
            />
          ))}
          <button type="button" className="btn btn-outline" onClick={addSummaryQuestion}>
            + 요약문 빈칸 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>본문에서 찾아 쓰기 (선택)</h3>
          {findWordQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {findWordQuestions.map((q) => (
            <FindWordQuestionEditor
              key={q.id}
              passage={q.passage}
              tokens={q.tokens}
              onChangePassage={(v) => updateFindWordPassage(q.id, v)}
              onChangeTokens={(t) => updateFindWordTokens(q.id, t)}
              onRemove={() => removeFindWordQuestion(q.id)}
            />
          ))}
          <button type="button" className="btn btn-outline" onClick={addFindWordQuestion}>
            + 찾아 쓰기 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>조건부 영작 (선택)</h3>
          {conditionQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {conditionQuestions.map((q) => (
            <ConditionEssayQuestionEditor
              key={q.id}
              before={q.before}
              korean={q.korean}
              wordBank={q.wordBank}
              answer={q.answer}
              conditions={q.conditions}
              after={q.after}
              onChange={(patch) => updateConditionQuestion(q.id, patch)}
              onRemove={() => removeConditionQuestion(q.id)}
            />
          ))}
          <button type="button" className="btn btn-outline" onClick={addConditionQuestion}>
            + 조건부 영작 문제 추가
          </button>

          <h3 style={{ marginTop: 24 }}>지문 + 대화문 빈칸 영작 (선택)</h3>
          <div className="card" style={{ background: "var(--paper)", marginBottom: 12 }}>
            <p className="muted" style={{ marginBottom: 10 }}>
              지문 하나로 W/M 대화문을 만들고, 대화문(또는 지문) 속 빈칸을 &lt;조건&gt;에 맞게 영작하는 문제를 AI가 만들어요. 위 &quot;요청사항&quot;도 함께 반영돼요.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              <label style={{ margin: 0 }}>
                쓸 지문
                <select value={dialoguePassageIndex} onChange={(e) => setDialoguePassageIndex(Number(e.target.value))}>
                  {essayPassages.map((p, i) => (
                    <option key={i} value={i}>
                      지문 {i + 1}
                      {p.trim() ? ` — ${p.trim().slice(0, 30)}…` : " (비어 있음)"}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ margin: 0 }}>
                대화문 길이
                <select value={dialogueLength} onChange={(e) => setDialogueLength(e.target.value)}>
                  <option value="short">짧게 (6~8줄, 빈칸 2개)</option>
                  <option value="medium">보통 (10~14줄, 빈칸 3개)</option>
                  <option value="long">길게 (16~20줄, 빈칸 4개)</option>
                  <option value="custom">직접 정하기</option>
                </select>
              </label>
              {dialogueLength === "custom" && (
                <>
                  <label style={{ margin: 0 }}>
                    줄 수 (최소~최대)
                    <span style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <input
                        type="number"
                        min={2}
                        value={dialogueCustom.minLines}
                        onChange={(e) => setDialogueCustom((c) => ({ ...c, minLines: e.target.value }))}
                        style={{ width: 80 }}
                      />
                      ~
                      <input
                        type="number"
                        min={2}
                        value={dialogueCustom.maxLines}
                        onChange={(e) => setDialogueCustom((c) => ({ ...c, maxLines: e.target.value }))}
                        style={{ width: 80 }}
                      />
                    </span>
                  </label>
                  <label style={{ margin: 0 }}>
                    빈칸 수
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={dialogueCustom.blanks}
                      onChange={(e) => setDialogueCustom((c) => ({ ...c, blanks: e.target.value }))}
                      style={{ width: 80 }}
                    />
                  </label>
                </>
              )}
              <label style={{ margin: 0 }}>
                만들 개수
                <input type="number" min={1} max={3} value={dialogueCount} onChange={(e) => setDialogueCount(e.target.value)} style={{ width: 90 }} />
              </label>
              <button type="button" className="btn btn-accent" onClick={handleGenerateDialogue} disabled={dialogueGenerating}>
                {dialogueGenerating ? "만드는 중..." : "AI로 대화문 문제 만들기"}
              </button>
            </div>
            {dialogueGenError && <p className="error-text">{dialogueGenError}</p>}
            {dialogueGenerating && <GenerateSkeleton label="AI가 대화문 문제를 만드는 중이에요" count={2} />}
          </div>
          {dialogueQuestions.length === 0 && (
            <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
          )}
          {dialogueQuestions.map((q, i) => (
            <DialogueQuestionEditor
              key={q.id}
              question={q}
              index={i}
              onChange={(patch) => updateListItem(setDialogueQuestions, q.id, patch)}
              onRemove={() => setDialogueQuestions((prev) => prev.filter((x) => x.id !== q.id))}
            />
          ))}
          <button
            type="button"
            className="btn btn-outline"
            onClick={() =>
              setDialogueQuestions((prev) => [...prev, { id: crypto.randomUUID(), passage: essayPassages[0] || "", dialogue: "", blanks: [] }])
            }
          >
            + 대화문 문제 추가
          </button>
        </>
      )}

      {formError && <p className="error-text">{formError}</p>}
      {saveError && <p className="error-text">{saveError}</p>}

      <div style={{ marginTop: 20 }}>
        <button type="submit" className="btn btn-accent" disabled={saving}>
          {saving ? "저장 중..." : saveLabel}
        </button>
      </div>
    </form>
    </ExamContext.Provider>
  );
}

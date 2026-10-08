"use client";

import { useMemo } from "react";
import WordBox from "@/components/WordBox";

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 수능 영어 "주어진 단어를 배열하시오" 문제와 같은 방식: 섞인 단어를 보기
// 박스로 보여주고, 학생이 올바른 문장을 직접 입력합니다.
// question.words: [{ answer, boxWord }]
export default function OrderQuestionPlay({ question, value, onChange, disabled, result, showHint }) {
  const shuffledBoxWords = useMemo(
    () => shuffle((question.words || []).map((w) => w.boxWord || w.answer)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [question.id]
  );
  const hasTransform = (question.words || []).some((w) => w.boxWord !== w.answer);

  return (
    <div>
      {showHint && hasTransform && (
        <p className="muted" style={{ marginBottom: 4 }}>
          단, 변형이 포함되어 있음
        </p>
      )}
      <WordBox words={shuffledBoxWords} />
      <textarea
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        rows={2}
        placeholder="위 단어를 순서에 맞게 배열해서 문장을 쓰세요"
        style={{
          borderColor: result
            ? result.correctCount === result.total
              ? "var(--good)"
              : "var(--bad)"
            : "var(--line)",
        }}
      />
      {result && (
        <p className="muted" style={{ marginTop: 8 }}>
          {result.correctCount} / {result.total}개 위치가 맞았어요.
          {result.correctCount < result.total && (
            <> 정답: {question.words.map((w) => w.answer).join(" ")}</>
          )}
        </p>
      )}
    </div>
  );
}

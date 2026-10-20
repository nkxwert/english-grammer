"use client";

import { EXAM_TERMS } from "@/lib/examTerm";

// 맨 위 막대의 시험 스위치 (기말고사 / 중간고사)
export default function ExamSwitch({ exam, onChange, counts }) {
  return (
    <div className="exam-switch" role="tablist" aria-label="시험">
      {EXAM_TERMS.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          data-exam={t.key}
          aria-selected={exam === t.key}
          className={exam === t.key ? "active" : ""}
          onClick={() => onChange(t.key)}
        >
          {t.label}
          {counts && <span className="seg-count">{counts[t.key] ?? 0}</span>}
        </button>
      ))}
    </div>
  );
}

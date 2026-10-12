"use client";

import { useEffect, useRef, useState } from "react";
import { draftSummary, formatSavedAt } from "@/lib/lessonDraft";

const LEAVE_MS = 180;

// 수업에 다시 들어왔을 때 임시저장된 답을 불러올지 묻는 가운데 팝업 (뒤는 어둡게)
export default function DraftRestoreDialog({ draft, withNotes = false, onAnswer }) {
  const [leaving, setLeaving] = useState(false);
  const loadRef = useRef(null);
  const timer = useRef(0);
  const { answered, graded } = draftSummary(draft);

  useEffect(() => {
    loadRef.current?.focus();
    return () => clearTimeout(timer.current);
  }, []);

  function choose(load) {
    if (leaving) return;
    setLeaving(true);
    timer.current = setTimeout(() => onAnswer(load), LEAVE_MS);
  }

  return (
    <div className={`dlg-backdrop${leaving ? " leaving" : ""}`}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="draft-dlg-title">
        <h2 id="draft-dlg-title" className="dlg-title">이어서 풀까요?</h2>
        <p className="dlg-text">
          <b>{formatSavedAt(draft.savedAt)}</b>에 자동 저장된 답이 있어요.
        </p>
        <ul className="dlg-info">
          {draft.studentName && (
            <li>
              {draft.studentName}
              {draft.studentNumber && ` · ${draft.studentNumber}`}
            </li>
          )}
          <li>
            적은 답 {answered}개{graded > 0 && ` · 채점받은 문제 ${graded}개`}
          </li>
        </ul>
        <p className="dlg-note">처음부터를 누르면 적은 답{withNotes ? "과 필기가 모두" : "이"} 지워져요.</p>
        <div className="dlg-actions">
          <button type="button" className="btn btn-outline" onClick={() => choose(false)}>
            처음부터
          </button>
          <button type="button" className="btn" ref={loadRef} onClick={() => choose(true)}>
            불러오기
          </button>
        </div>
      </div>
    </div>
  );
}

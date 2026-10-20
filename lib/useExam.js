"use client";

import { useCallback, useEffect, useState } from "react";
import { loadSitePrefs, saveSitePrefs } from "@/lib/sitePrefs";
import { defaultExamTab } from "@/lib/examTerm";

const EVENT = "site-exam-change";

// 맨 위 시험 스위치(기말고사/중간고사)에서 고른 시험. 기기에 기억되고,
// 같은 화면의 스위치·목록이 함께 바뀌도록 이벤트로 알립니다.
// items를 주면, 아직 고른 적이 없을 때 그 목록을 보고 기본 시험을 정합니다.
export function useExam(items) {
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    const read = () => {
      const v = loadSitePrefs().exam;
      setPicked(v === "final" || v === "midterm" ? v : null);
    };
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);

  const setExam = useCallback((v) => {
    saveSitePrefs({ exam: v });
    window.dispatchEvent(new Event(EVENT));
  }, []);

  const exam = picked || (items ? defaultExamTab(items) : "final");
  return [exam, setExam];
}

// 시험에 따라 사이트 강조색을 바꿈 (기말고사 갈색, 중간고사 남색)
export function useExamColor(exam) {
  useEffect(() => {
    if (!exam) return;
    document.documentElement.dataset.exam = exam;
  }, [exam]);
}

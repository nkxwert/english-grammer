"use client";

import { useRouter } from "next/navigation";
import AdminMenu from "@/components/AdminMenu";
import { adminLogout } from "@/lib/useAdminAuth";
import ExamSwitch from "@/components/ExamSwitch";

// exam·onExamChange를 주면 시험 스위치(기말고사/중간고사)를 함께 보여 줌 (수업 목록·지문·제출 현황)
export default function AdminTopbar({ title = "영작 연습장 · 관리자", exam, onExamChange, examCounts }) {
  const router = useRouter();

  async function handleLogout() {
    await adminLogout();
    router.push("/");
  }

  return (
    <div className={`topbar${exam ? " topbar-exam" : ""}`}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <AdminMenu />
        <div className="brand">{title}</div>
      </div>
      {exam && <ExamSwitch exam={exam} onChange={onExamChange} counts={examCounts} />}
      <div className="actions">
        <button onClick={handleLogout}>로그아웃</button>
      </div>
    </div>
  );
}

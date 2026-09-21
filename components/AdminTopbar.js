"use client";

import { useRouter } from "next/navigation";
import AdminMenu from "@/components/AdminMenu";
import { adminLogout } from "@/lib/useAdminAuth";

export default function AdminTopbar({ title = "영작 연습장 · 관리자" }) {
  const router = useRouter();

  async function handleLogout() {
    await adminLogout();
    router.push("/");
  }

  return (
    <div className="topbar">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <AdminMenu />
        <div className="brand">{title}</div>
      </div>
      <div className="actions">
        <button onClick={handleLogout}>로그아웃</button>
      </div>
    </div>
  );
}

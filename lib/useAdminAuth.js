"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";

const LOGOUT_FLAG = "adminIntentionalLogout";

// 관리자 화면 어디서든 이 훅 하나로 로그인 상태를 확인합니다.
// 로그아웃 버튼(handleLogout)으로 스스로 나간 경우엔 홈으로, 세션 만료 등
// 다른 이유로 로그인이 풀린 경우엔 로그인 화면으로 보냅니다. 이 구분을
// sessionStorage 플래그로 하기 때문에, 로그아웃 버튼이 있는 화면과 그
// 상태 변화를 감지하는 화면이 달라도(공용 메뉴에서 로그아웃하는 경우 등)
// 항상 올바르게 동작합니다.
export function useAdminAuth() {
  const router = useRouter();
  const [user, setUser] = useState(undefined); // undefined = 확인 중

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) {
        const intentional = sessionStorage.getItem(LOGOUT_FLAG) === "1";
        sessionStorage.removeItem(LOGOUT_FLAG);
        router.push(intentional ? "/" : "/admin/login");
      }
    });
    return unsub;
  }, [router]);

  return user;
}

export async function adminLogout() {
  sessionStorage.setItem(LOGOUT_FLAG, "1");
  await signOut(auth);
}

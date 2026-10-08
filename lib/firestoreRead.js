import { disableNetwork, enableNetwork } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { withTimeout, isTimeoutError } from "@/lib/withTimeout";

// 휴대폰에서 다른 앱을 다녀오거나 화면을 잠깐 껐다 켜면, Firestore가 쓰던 서버
// 연결이 끊긴 줄 모르고 계속 응답을 기다리는 경우가 있습니다. 그러면 페이지를
// 이동했을 때 "불러오는 중..."에서 멈추고, 새로고침(연결을 새로 맺음)하면 됩니다.
// 그래서 첫 시도가 일정 시간 안에 안 끝나면 연결을 직접 끊었다 다시 맺은 뒤 한 번 더
// 불러옵니다. 새로고침과 같은 효과를 페이지 이동 없이 내는 것입니다.
let resetting = null;

export async function resetFirestoreConnection() {
  if (!resetting) {
    resetting = (async () => {
      try {
        await disableNetwork(db);
      } catch {}
      try {
        await enableNetwork(db);
      } catch {}
    })().finally(() => {
      resetting = null;
    });
  }
  return resetting;
}

export async function readWithRecovery(readFn, { firstTimeoutMs = 7000, retryTimeoutMs = 15000 } = {}) {
  try {
    return await withTimeout(readFn(), firstTimeoutMs);
  } catch (err) {
    if (!isTimeoutError(err)) throw err;
    await resetFirestoreConnection();
    return await withTimeout(readFn(), retryTimeoutMs);
  }
}

// 탭이 오래 숨겨져 있다가 다시 보이면 미리 연결을 새로 맺어 둡니다.
if (typeof window !== "undefined" && !window.__firestoreVisibilityHook) {
  window.__firestoreVisibilityHook = true;
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
    } else if (hiddenAt && Date.now() - hiddenAt > 30000) {
      hiddenAt = 0;
      resetFirestoreConnection();
    }
  });
}

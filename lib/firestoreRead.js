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

// 서버가 아니라 기기 안의 임시 저장 공간에서 읽힌 결과인지 (연결을 끊었다 다시 맺는 순간 등에 생김).
// 이런 결과는 비어 있는 경우가 많아서("문제 0개"처럼 보임) 믿지 않고 다시 읽습니다.
function fromCacheOnly(result) {
  return !!result?.metadata?.fromCache;
}

function offlineError() {
  const err = new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  err.code = "unavailable";
  return err;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function readWithRecovery(readFn, { firstTimeoutMs = 7000, retryTimeoutMs = 15000 } = {}) {
  let result;
  try {
    if (resetting) await resetting; // 다른 화면이 연결을 다시 맺는 중이면 끝난 뒤에 읽기
    result = await withTimeout(readFn(), firstTimeoutMs);
    if (!fromCacheOnly(result)) return result;
  } catch (err) {
    if (!isTimeoutError(err)) throw err;
    await resetFirestoreConnection();
  }
  // 두 번 더: 연결이 다시 맺어질 시간을 조금씩 주면서
  for (const delay of [300, 1500]) {
    if (resetting) await resetting;
    await wait(delay);
    result = await withTimeout(readFn(), retryTimeoutMs);
    if (!fromCacheOnly(result)) return result;
  }
  throw offlineError();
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

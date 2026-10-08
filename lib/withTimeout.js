// 네트워크/Firestore 요청이 응답 없이 멈추면 "불러오는 중..."이나 "저장 중..."에서
// 영영 안 벗어나므로, 일정 시간이 지나면 오류로 처리해서 화면이 반드시 다음
// 상태로 넘어가게 합니다. 시간 초과로 끝난 경우 err.code === "timeout" 입니다.
export function withTimeout(promise, ms = 15000, message = "timeout") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(message);
      err.code = "timeout";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function isTimeoutError(err) {
  return !!err && err.code === "timeout";
}

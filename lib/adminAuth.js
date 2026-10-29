// Firebase Authentication의 이메일/비밀번호 로그인은 형식상 이메일을 요구합니다.
// 관리자에게는 "아이디"만 보이게 하고, 내부적으로만 이 도메인을 붙여
// 이메일 형식으로 변환해서 Firebase에 보냅니다.
// Firebase 콘솔 > Authentication > Users 에서 사용자를 추가할 때도
// 이 함수가 만드는 것과 똑같은 이메일 주소를 입력해야 합니다.

export const ADMIN_EMAIL_DOMAIN = "admin.internal";

export function idToEmail(id) {
  return `${id.trim().toLowerCase()}@${ADMIN_EMAIL_DOMAIN}`;
}

// 관리자로 인정하는 계정 (Firestore 규칙 firestore.rules의 isAdmin()과 똑같이 맞춰야 함)
export const ADMIN_EMAILS = [idToEmail("seohaeadmin")];

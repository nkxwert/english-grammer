# 👋 안녕하세요! 영작 연습장 시작하기

고등학교 영어 **영작·문법 연습 웹사이트**예요. 이 문서를 처음부터 따라 하면 **내 사이트를 직접 운영**할 수 있어요.

- 학생은 로그인 없이 이름·학번만 쓰고 풀어요. AI가 바로 채점하고 설명해 줘요.
- 선생님(관리자)은 수업을 만들고, AI로 문제를 만들고, 학생 기록을 봐요.
- 수업 종류: 문법 영작(영작·빈칸·순서 배열·어법 고치기·밑줄 문장 고르기), 학교 논술형(요약문·찾아 쓰기·조건 영작·대화문 빈칸), 전 지문 영작
- 그 밖에: 지문 분석(화이트보드 필기), 게임(문법 배틀 혼자 하기·같이 하기), 시험별(기말/중간) 정리, 페이지 일시 중지, 오류 알림 메일

---

## 📌 꼭 지켜 주세요: 복사(Copy) 말고 포크(Fork)해 가세요

이 프로젝트를 가져갈 때는 **코드를 복사해서 새 저장소에 올리지 말고, GitHub의 `Fork` 버튼으로 포크**해 주세요.

1. 이 저장소 페이지 오른쪽 위의 **Fork** 버튼을 누르세요.
2. 내 계정으로 복제본(포크)이 만들어져요. 그 포크를 내 것으로 자유롭게 고쳐 쓰면 돼요.

**왜 포크인가요?**
- 원래 프로젝트와 연결이 남아서, 누가 만들었는지(출처)가 자연스럽게 보여요.
- 원본이 고쳐지면 내 포크에서 **"Sync fork"** 버튼 하나로 최신 내용을 받을 수 있어요.
- 좋은 개선을 했다면 **Pull Request**로 원본에 다시 보내 줄 수 있어요.

그리고 **`LICENSE`(MIT 라이선스) 파일과 그 안의 저작권 문구는 지우지 말고 그대로 두세요.** MIT 라이선스는 자유롭게 쓰고 고치고 배포할 수 있게 해 주는 대신, 이 문구를 함께 남기는 것을 조건으로 해요.

---

## 🧰 준비물

| 무엇 | 왜 | 비용 |
| --- | --- | --- |
| [GitHub](https://github.com) 계정 | 코드 포크·보관 | 무료 |
| [Node.js](https://nodejs.org) **20 이상** | 내 컴퓨터에서 실행·빌드 | 무료 |
| [Firebase](https://console.firebase.google.com) 프로젝트 | 데이터 저장(Firestore) + 관리자 로그인(Authentication) | 무료(Spark) 한도 안에서 무료 |
| [Vercel](https://vercel.com) 계정 | 인터넷에 사이트 올리기 | 무료(Hobby) |
| AI 키 (둘 중 하나) | 채점·문제 만들기 | 사용한 만큼 |
| ㄴ [Anthropic Claude](https://console.anthropic.com) API 키 | 기본값 (Claude Haiku 4.5) | |
| ㄴ [Google Gemini](https://aistudio.google.com) API 키 | 대신 쓸 수 있음 (gemini-2.5-flash) | 무료 한도 있음 |
| (선택) [Resend](https://resend.com) API 키 | 오류가 나면 관리자에게 메일 | 무료 한도 있음 |

---

## 1단계. 포크하고 내 컴퓨터로 받기

```bash
# 1) GitHub에서 Fork 버튼을 누른 뒤, 내 포크 주소로 받기
git clone https://github.com/<내-아이디>/english-grammer.git
cd english-grammer

# 2) 필요한 프로그램 설치
npm install
```

---

## 2단계. Firebase 프로젝트 만들기

1. [Firebase 콘솔](https://console.firebase.google.com) → **프로젝트 추가** → 이름 정하고 만들기 (Google 애널리틱스는 꺼도 돼요)
2. **Firestore Database** → **데이터베이스 만들기**
   - 위치: `asia-northeast3 (서울)` 추천
   - 모드: **프로덕션 모드**로 시작 (규칙은 4단계에서 올려요)
3. **Authentication** → **시작하기** → 로그인 방법에서 **이메일/비밀번호**를 **사용 설정**
4. 프로젝트 설정(⚙️) → **내 앱** → 웹 앱(`</>`) 추가 → 나오는 `firebaseConfig`의 값 6개를 메모해 두세요
   (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`)

---

## 3단계. 관리자 아이디 정하기 (중요!)

관리자 화면은 **정해진 아이디 하나만** 들어갈 수 있어요. 원래 아이디(`seohaeadmin`)를 **내 아이디로 바꿔야** 해요.
예: 내 아이디를 `myteacher`로 정했다면

1. **`lib/adminAuth.js`**
   ```js
   export const ADMIN_EMAILS = [idToEmail("myteacher")];
   ```
2. **`firestore.rules`** 의 `isAdmin()`
   ```
   && request.auth.token.email == 'myteacher@admin.internal';
   ```
   → 두 곳의 아이디가 **반드시 똑같아야** 해요.
3. Firebase 콘솔 → **Authentication → Users → 사용자 추가**
   - 이메일: `myteacher@admin.internal` (아이디 뒤에 `@admin.internal`을 붙여요. 진짜 메일 주소가 아니어도 돼요)
   - 비밀번호: **길고 어려운 비밀번호** (사이트 주소만 알면 누구나 로그인 화면을 볼 수 있으니까요)
4. 사이트의 관리자 로그인(`/admin/login`)에서는 **아이디만**(`myteacher`) 쓰고 비밀번호를 넣으면 돼요.

> 비밀번호는 Firebase 콘솔에서만 관리하세요. 코드나 문서에 절대 적지 마세요.

---

## 4단계. 보안 규칙 올리기

1. 3단계에서 고친 **`firestore.rules`** 파일 내용을 전부 복사
2. Firebase 콘솔 → **Firestore Database → 규칙** 탭에 붙여 넣고 **게시**

> ⚠️ `firestore.rules`를 고칠 때마다 이 화면에서 **다시 게시**해야 해요. 게시하지 않으면 저장이 막히거나, 같이 하기 게임이 시작되지 않는 등의 문제가 생겨요.

규칙 요약: 수업·지문·게임·설정은 **누구나 읽기 / 관리자만 쓰기**, 학생 제출·랭킹·같이 하기는 **정해진 항목만 쓰기**, 학생 기록은 **관리자만 읽기**.

---

## 5단계. 설정 파일(`.env.local`) 만들기

프로젝트 맨 위 폴더에 `.env.local` 파일을 만들고 아래처럼 채우세요. (이 파일은 GitHub에 올라가지 않아요)

```bash
# ── Firebase (2단계에서 메모한 값) ── 필수
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=내프로젝트.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=내프로젝트
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=내프로젝트.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...

# ── AI (둘 중 하나는 필수) ──
ANTHROPIC_API_KEY=sk-ant-...        # Claude를 쓸 때
# AI_PROVIDER=gemini                # Gemini를 기본으로 쓰려면 주석 해제
# GEMINI_API_KEY=...                # Gemini를 쓸 때
# GEMINI_MODEL=gemini-2.5-flash     # (선택) Gemini 모델

# ── 오류 알림 메일 (선택) ──
# RESEND_API_KEY=re_...
# ERROR_REPORT_EMAIL=받을주소@example.com
```

- `NEXT_PUBLIC_FIREBASE_*` 값은 원래 브라우저에 공개되는 값이라 비밀이 아니에요. (데이터는 4단계의 보안 규칙이 지켜요)
- `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`는 **비밀**이에요. 절대 GitHub에 올리거나 남에게 보여 주지 마세요.
- AI 제공자(Claude/Gemini)와 채점 방식(엄격/관대), AI 답변 글자 수 제한은 나중에 **관리자 → AI 설정**에서도 바꿀 수 있어요.
- (고급) Vercel에서 API 키 없이 Claude를 쓰는 **워크로드 아이덴티티 페더레이션**도 지원해요: `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_SERVICE_ACCOUNT_ID`, `ANTHROPIC_WORKSPACE_ID`. 설정하면 키보다 먼저 쓰고, 실패하면 `ANTHROPIC_API_KEY`로 넘어가요. 잘 모르겠으면 API 키만 쓰면 돼요.

---

## 6단계. 내 컴퓨터에서 실행해 보기

```bash
npm run dev
```

- 학생 화면: http://localhost:3000
- 관리자 화면: http://localhost:3000/admin/login (3단계의 아이디·비밀번호)

다 됐는지 확인하려면 빌드도 한 번 해 보세요.

```bash
npm run build   # 오류 없이 끝나면 OK
npm start       # 빌드한 결과로 실행 (http://localhost:3000)
```

---

## 7단계. 인터넷에 올리기 (Vercel)

1. [Vercel](https://vercel.com) → **Add New → Project** → 내 GitHub 포크(`english-grammer`)를 **Import**
2. **Environment Variables**에 5단계의 `.env.local` 내용을 똑같이 넣기
3. **Deploy** → 몇 분 뒤 `https://내프로젝트.vercel.app` 같은 주소가 생겨요
4. Firebase 콘솔 → **Authentication → 설정 → 승인된 도메인**에 그 Vercel 주소(예: `내프로젝트.vercel.app`)를 **추가**
   (안 하면 관리자 로그인이 막혀요)

이후에는 GitHub의 `main` 브랜치에 올리면(push) Vercel이 **자동으로 다시 배포**해요.

---

## 8단계. 처음 사용하기

관리자로 로그인한 뒤 왼쪽 위 메뉴(≡)에서:

| 메뉴 | 하는 일 |
| --- | --- |
| **새 수업 만들기** | 지문을 넣고 AI로 문제 만들기 → 고치기 → 저장. 저장하면 학생용 링크가 나와요 |
| **수업 목록** | 순서 바꾸기(드래그), 숨기기, 기말/중간 옮기기, 삭제 |
| **지문 즐겨찾기** | 자주 쓰는 지문 저장 (학생 "지문 분석"에도 나와요) |
| **게임 (alpha)** | 문법 배틀 만들기: 레벨(하/중/상)·종류별 개수를 정하고 AI로 문제 만들기 |
| **사용 현황** | 학생 제출 기록·사이트 사용량 그래프 |
| **AI 설정 / 사이트 설정** | AI 제공자·채점 방식·글자 수 제한, 홈 제목의 학기 이름, 학생 게임 화면, AI 연결 확인 |
| **페이지 관리** | 페이지(홈·수업·지문 분석·게임 등)를 잠시 내리고 학생에게 문구만 보여 주기 |

> 홈 첫 화면에는 원본 사이트의 **"이용해 주셔서 감사합니다" 창(GitHub 안내)**이 나와요. 내 사이트에서 필요 없으면 `app/page.js`에서 `if (showFarewell) { ... }` 부분을 지우거나, `useState(true)`를 `useState(false)`로 바꾸세요.

---

## 💰 비용·사용량 안내

- **Firestore 무료 한도**: 하루 읽기 5만 번·쓰기 2만 번. 한 반 정도는 넉넉하지만, **같이 하기(멀티플레이)**는 모든 화면이 서로 실시간으로 주고받아서 읽기가 많아요 (30명 10문제 한 판 ≈ 2만 번). 자주 쓰면 Firebase를 **종량제(Blaze) + 예산 알림**으로 바꾸는 걸 추천해요.
- **AI 요금**: 채점 한 번·문제 만들기 한 번마다 들어요. 영어가 아닌 답은 AI 없이 바로 채점해서 아껴요. Anthropic/Google 콘솔에서 **사용 한도(Spend limit)**를 꼭 정해 두세요.

---

## 🛠 문제가 생기면

| 증상 | 확인할 것 |
| --- | --- |
| 관리자 로그인이 안 돼요 | 3단계의 아이디 두 곳(`lib/adminAuth.js`, `firestore.rules`)과 Firebase 사용자 이메일이 같은지, 규칙을 게시했는지, Vercel 주소를 승인된 도메인에 넣었는지 |
| 저장이 안 돼요 / "권한" 오류 | `firestore.rules`를 **다시 게시**했는지 |
| 채점 오류가 나요 | AI 키가 맞는지, 관리자 → AI 설정 → **AI 연결 확인** |
| 같이 하기가 시작되지 않아요 | 최신 `firestore.rules`를 게시했는지 (대기실에 안내가 떠요), 2명 이상인지 |
| `npm run build`가 실패해요 | `.env.local`에 Firebase 값 6개가 다 있는지 |
| 홈에 "문제 N개"가 안 보여요 | 관리자 **수업 목록·지문 즐겨찾기·게임** 화면을 한 번 열면 자동으로 채워져요 |

---

## 📁 더 알아보기

- **`README.md`**: 버전별 변경 내역 (무엇이 언제 왜 바뀌었는지)
- **`CLAUDE.md`**: 데이터 구조·주요 파일·주의할 점 정리 (개발할 때 참고)
- 기술: Next.js 15 (App Router), React 19, Firebase (Firestore + Authentication), Vercel

## 📄 라이선스

[MIT](./LICENSE) — 자유롭게 쓰고 고치고 배포할 수 있어요. 단, **포크해서 가져가 주시고 `LICENSE`의 저작권 문구는 그대로 남겨 주세요.** 🐧

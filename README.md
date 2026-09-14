# 영작 연습장 - 설정 가이드

고1 영어 문법 영작 연습 사이트. 관리자가 수업 본문 + 문법 문장을 입력하면,
학생은 로그인 없이 링크로 접속해 한국어 문장을 영어로 작문하고 AI에게
즉시 채점(10점 만점)과 문장별 설명을 받습니다.

---

## 1. Firebase 프로젝트 만들기

1. https://console.firebase.google.com 접속 → "프로젝트 추가"
2. 프로젝트 이름 입력 (예: english-writing-app) → 계속 → Google Analytics는 꺼도 무방
3. 프로젝트가 생성되면 왼쪽 메뉴에서 **Firestore Database** 클릭
   → "데이터베이스 만들기" → 위치는 asia-northeast3(서울) 추천 → **테스트 모드**로 우선 시작
4. 왼쪽 메뉴에서 **Authentication** 클릭 → "시작하기" → 로그인 방법 탭에서
   **이메일/비밀번호** 사용 설정 → 저장
5. Authentication의 **Users** 탭 → "사용자 추가"에 아래처럼 입력:
   - 이메일: `seohaeadmin@admin.internal`
   - 비밀번호: (선생님이 정한 비밀번호)

   로그인 화면에는 "아이디"만 입력하면 되도록 만들었습니다 (`seohaeadmin`처럼).
   내부적으로 `lib/adminAuth.js`가 자동으로 `@admin.internal`을 붙여서 Firebase에
   보내기 때문에, Firebase 콘솔에는 반드시 위 형식의 이메일로 등록해야 합니다.
   아이디를 바꾸고 싶으면 Firebase 콘솔에서 새 이메일로 사용자를 새로 추가하면 됩니다.

   > ⚠️ 비밀번호는 Firebase 콘솔에만 입력하세요. 이 README나 git 저장소, 채팅
   > 로그 등 어디에도 평문으로 남겨두지 마세요. 저장소를 GitHub에 올리면(특히
   > public 저장소) 그 내용이 그대로 공개됩니다.
6. 프로젝트 개요 옆 톱니바퀴 → **프로젝트 설정** → 아래로 스크롤 → "내 앱" →
   웹 아이콘(`</>`) 클릭 → 앱 닉네임 입력(아무거나) → 앱 등록
7. 화면에 나오는 `firebaseConfig` 값을 메모해두세요. 잠시 후 `.env.local`에 넣습니다.

### Firestore 보안 규칙 적용
Firestore Database → **규칙** 탭 → 아래 내용으로 교체 후 게시:
프로젝트 폴더의 `firestore.rules` 파일 내용을 그대로 복사해서 붙여넣으면 됩니다.
(학생은 로그인 없이 수업을 읽고 제출은 할 수 있지만, 관리자만 수업을 만들고
제출 기록을 볼 수 있도록 되어 있습니다.)

---

## 2. Anthropic API 키 발급

1. https://console.anthropic.com 접속 → 로그인/가입
2. **API Keys** 메뉴 → "Create Key" → 키 값을 복사해서 안전한 곳에 보관
   (이 키는 한 번만 보여지므로 반드시 저장해두세요)
3. Billing에서 최소 결제 수단 등록 필요 (사용량 기반 과금, 학급 규모면 비용 매우 적음)

### (선택) 테스트 단계에서는 무료로 — Gemini 사용하기

돈 들이지 않고 먼저 채점 품질을 테스트해보고 싶다면, Anthropic 대신 Google
Gemini의 무료 API를 임시로 쓸 수 있게 코드를 만들어뒀습니다.

1. https://aistudio.google.com/apikey 접속 → 로그인 → "Create API key" (신용카드 불필요)
2. `.env.local`에 아래 두 줄 추가:
   ```
   AI_PROVIDER=gemini
   GEMINI_API_KEY=발급받은키
   ```
3. 서버 재시작(`npm run dev`)하면 그때부터 Gemini로 채점됩니다.

**주의할 점**
- 무료 티어는 분당/일일 요청 횟수 제한이 있어요 (모델에 따라 대략 분당
  10~15회, 하루 250~1,500회 수준 — 정확한 값은 AI Studio 콘솔에서 확인).
  실제 반 전체가 동시에 쓰기 시작하면 금방 한도에 걸릴 수 있어서, **정식
  운영은 Anthropic 권장**이고 이건 어디까지나 테스트용이에요.
- 무료 티어는 입력한 내용을 구글이 모델 개선에 활용할 수 있다는 약관이
  있어요. 학생 답안(개인정보는 아니지만) 다루는 서비스이니 참고하세요.
- `AI_PROVIDER` 줄을 지우거나 `anthropic`으로 바꾸면 바로 원래대로 돌아옵니다.
- 나중에 Vercel에 배포할 때도 이 두 환경변수를 그대로 등록하면 배포본에서도
  Gemini로 테스트할 수 있어요.

---

## 3. 로컬 환경 설정

Node.js가 없다면 먼저 설치: https://nodejs.org (LTS 버전)

터미널에서 프로젝트 폴더로 이동 후:

```bash
npm install
```

`.env.local.example` 파일을 복사해서 `.env.local` 파일을 만들고,
1번에서 메모한 Firebase 값과 2번에서 발급받은 Anthropic 키를 채워 넣으세요.

```bash
cp .env.local.example .env.local
```

`.env.local` 예시:
```
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSy...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=english-writing-app.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=english-writing-app
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=english-writing-app.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456789
NEXT_PUBLIC_FIREBASE_APP_ID=1:123456789:web:abcdef

ANTHROPIC_API_KEY=sk-ant-...
```

---

## 4. 로컬에서 실행해보기

```bash
npm run dev
```

브라우저에서 http://localhost:3000 접속 →
"선생님 로그인" → 5번에서 만든 계정으로 로그인 → 수업 생성 테스트.

수업을 만들면 `/lesson/생성된ID` 링크가 나옵니다. 이 링크를 새 탭(또는 시크릿
창)으로 열어서 학생 화면도 테스트해보세요.

---

## 5. Vercel로 배포하기

1. https://vercel.com 가입 (GitHub 계정 연동 추천)
2. 이 프로젝트 폴더를 GitHub 저장소로 올리기:
   ```bash
   git init
   git add .
   git commit -m "init"
   git remote add origin <본인의 깃허브 저장소 URL>
   git push -u origin main
   ```
3. Vercel 대시보드 → "Add New" → "Project" → 방금 만든 GitHub 저장소 선택 → Import
4. **Environment Variables** 섹션에 `.env.local`에 넣었던 값들을 하나씩 똑같이 등록
   (7개 모두: Firebase 6개 + ANTHROPIC_API_KEY 1개)
5. Deploy 클릭 → 완료되면 `https://프로젝트명.vercel.app` 주소가 생성됩니다.
6. 이제 그 주소로 접속해서 관리자 로그인 → 수업을 만들고 학생들에게
   `/lesson/...` 링크를 반별로 공유하면 됩니다.

> Vercel Drop으로 이미 배포하시던 방식과 달리, 이 프로젝트는 서버 API
> 라우트(AI 채점)가 필요해서 GitHub 연동 배포(또는 `vercel` CLI)를 사용해야
> 합니다. 정적 HTML 한 파일 드래그 앤 드롭 방식은 이 구조에선 쓸 수 없습니다.

---

## 폴더 구조 요약

```
app/
  page.js                    홈
  admin/login/page.js        관리자 로그인
  admin/page.js               수업 생성 + 목록
  admin/lessons/[id]/page.js  수업별 제출 현황
  lesson/[id]/page.js         학생용 영작 연습 화면
  api/grade/route.js          AI 채점 서버 로직 (여기서 Anthropic API 호출)
lib/firebase.js               Firebase 초기화
lib/grammarCategories.js      고등학교 영어 문법 표준 카테고리 목록 (관리자 선택 + AI 채점 기준)
firestore.rules               Firestore 보안 규칙
```

## 문법 카테고리 기능

수업에 문장을 추가할 때 자유 텍스트 대신 `lib/grammarCategories.js`에 정의된
고등학교 문법 단원 목록(현재완료, 수동태, 관계대명사 등)에서 선택하게 되어 있습니다.
AI 채점도 같은 목록을 기준으로 설명 용어를 맞춰서 사용합니다. 목록에 없는 문법이면
"기타 (직접 입력)"을 골라 직접 쓸 수 있고, 학교/교과서 단원 구성이 다르면
`lib/grammarCategories.js`의 배열만 수정하면 관리자 화면과 AI 채점에 동시에 반영됩니다.

## 학생/관리자 기능 업데이트 (v3) — 새 문제 유형 2종

기존 "영작 문제"에 더해 관리자가 직접 만들 수 있는 문제 유형이 두 가지 늘었습니다.
둘 다 AI 채점이 필요 없어서(정답이 명확) 비용/한도와 무관하게 즉시 채점됩니다.

- **순서 맞추기**: 관리자가 정답 문장을 그대로 입력하면 단어 단위로 자동으로
  섞여서 출제됩니다. 학생은 섞인 단어를 순서대로 눌러서 원래 문장을 재구성합니다.
- **단어 넣기**: 관리자가 문장을 입력하면 단어별로 태그가 생기고, 빈칸으로 만들
  단어를 누르면 지정됩니다. 각 빈칸마다 **"변형" 옵션**을 켤 수 있는데, 켜면
  박스에 보여줄 단어(예: 원형 `love`)와 실제 정답(예: `loved`)을 다르게 지정할
  수 있습니다. 학생 화면에는 참고용 단어 박스가 뜨고, 문장 안 빈칸에 직접
  타이핑해서 채웁니다.
- **AI로 문제 만들기**: 영작/순서 맞추기/단어 넣기 개수를 각각 지정하면 AI
  호출 한 번으로 세 유형을 한꺼번에 생성합니다 (개수 0인 유형은 생성 안 함).
  생성 후에도 전부 자유롭게 수정 가능합니다.
- 학생 화면은 여전히 문제 유형과 상관없이 맨 아래 **"채점하기" 버튼 하나**로
  전부 채점됩니다.

## 학생/관리자 기능 업데이트 (v2)

- **문장 자동 추천**: 관리자가 본문만 넣고 "AI로 문장 추천받기"를 누르면, 개수를
  지정한 만큼 AI가 본문에서 문법 학습 가치가 높은 문장을 뽑아 한국어 번역 +
  문법 카테고리까지 자동으로 채워줍니다. 저장 전에 자유롭게 수정 가능.
- **홈 화면에서 수업 목록**: 학생은 이제 개별 링크 없이 홈 화면(`/`)에 들어가면
  등록된 수업 목록을 보고 바로 들어갈 수 있습니다. (개별 링크 공유도 계속 가능)
- **일괄 채점**: 문제마다 따로 제출하지 않고, 모든 문제를 다 쓴 뒤 맨 아래
  "채점하기" 버튼 한 번으로 전부 채점합니다. 채점 중에는 진행 상황(N/전체)과
  경과 시간(ms)이 화면 중앙에 표시됩니다.
- **본문 잠금**: 수업 본문은 모든 문제를 채점받기 전까지 볼 수 없습니다(정답
  유출 방지). 문법 카테고리 태그도 채점 후에만 공개됩니다.
- **학번 입력**: 이름과 함께 학번도 입력받아 제출 기록에 남습니다.
- **채점 신뢰도 개선**: 한국어 문장은 관리자가 수동 입력한 참고 번역일 뿐이고,
  실제 채점 기준은 항상 모범 답안(영어) 문장의 문법 구조를 우선하도록 프롬프트를
  조정했습니다.
- **에러 복사**: 채점 중 오류가 나면 그 문제 카드에 "에러 복사하기" 버튼이 떠서
  전체 에러 메시지를 클립보드로 복사할 수 있습니다 (문의/디버깅용).
- **완료 후 이동**: 모든 문제 채점이 끝나면 "홈 화면으로" / "다시 하기" 버튼이 나타납니다.

- **AI 설정(관리자 화면)**: 관리자 페이지 상단에 "Gemini 생각(thinking) 기능
  사용" 체크박스가 생겼습니다. Firestore에 저장되기 때문에 재배포 없이 바로
  반영됩니다. ⚠️ 이 기능이 동작하려면 **Firestore 보안 규칙을 다시 등록**해야
  합니다 — Firebase 콘솔 > Firestore Database > 규칙 탭에서, 이 프로젝트의
  `firestore.rules` 파일 내용으로 다시 덮어쓰고 게시하세요 (`settings`
  컬렉션 규칙이 새로 추가됐습니다).

## 다음에 추가하면 좋은 기능
- 학생별 누적 점수/오답 통계 대시보드
- 수업 수정/삭제 기능 (현재는 생성만 가능)
- 제출 현황 CSV 내보내기

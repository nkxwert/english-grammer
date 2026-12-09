# 영작 연습장 (english-grammer) — 작업 인수인계 메모

Claude Code가 이 저장소에서 작업을 이어갈 때 읽는 파일입니다. (claude.ai 대화에서 v19까지 만든 내용을 정리)

## 프로젝트 개요
- 한국 고등학교(고1) 영어 영작/문법 연습 웹앱. 학생은 로그인 없이 이름+학번으로 풀이, 선생님은 관리자 로그인.
- 스택: Next.js 15.5 (App Router, JavaScript, 모두 클라이언트 컴포넌트 위주), Firebase (Firestore + Auth), Vercel 배포.
- AI: `lib/aiClient.js`의 `callAI(system, user, {maxTokens})`. 로그인은 `lib/anthropicAuth.js`(Vercel OIDC → WIF 페더레이션 우선, 없거나 실패하면 ANTHROPIC_API_KEY). 기본 Claude Haiku 4.5, Firestore `settings/ai`의 `provider`로 Gemini 전환 가능. 재시도/타임아웃 포함.
- 배포: https://english-grammer-zeta.vercel.app , GitHub `nkxwert/english-grammer` (main 브랜치 push → Vercel 자동 배포).
- 관리자 아이디 `seohaeadmin` → 내부적으로 `seohaeadmin@admin.internal` (비밀번호는 Firebase 콘솔에서만 관리, 코드/문서에 넣지 말 것).

## 사용자(선생님) 작업 방식
- 한국어로 대화. 비개발 용어로 짧게 설명하는 걸 선호.
- 변경 후에는 `npm run build`로 확인. (로컬 빌드 시 더미 `.env.local` 필요: NEXT_PUBLIC_FIREBASE_* 6개)
- 반영은 Termux에서 `git add . && git commit -m "..." && git push -f origin main` 또는 GitHub Desktop.
- Firestore 규칙(`firestore.rules`)을 바꾸면 Firebase 콘솔에 직접 다시 게시해야 함.

## 데이터 구조 (Firestore)
- `lessons`: `category`("general"|"essay"|"translate"), `exam`("final"|"midterm", 없으면 중간고사로 취급, 새 수업 기본 final), `title`, `bodyText`, `order`(드래그 순서, 새 수업은 `-Date.now()`로 맨 위), `hidden`, `createdAt`
  - general: `grammarPoints`(영작), `orderQuestions`, `blankQuestions`, `grammarErrorQuestions`, `showTransformHint`, `underlineQuestions`(지문 속 밑줄 문장 5개 중 틀린 것 고르기: text의 [[ ]], marks[]{wrong,wrongPart,fix,fixSentence,note})
  - translate(전 지문 영작): `bodyText`(영어 원문), `translateSentences[]`({id, english, korean})
  - essay: `dialogueQuestions`(지문+대화문 빈칸: passage, dialogue, blanks[]{id,marker,answer,source,allowInflection,minWords,maxWords,startsWith,wordBank,wordBankRequireAll,conditions}), `essayPassages[]`, `summaryQuestions`(layout paragraph|table, passage2, 빈칸 parts에 minWords/maxWords/startsWith/wordBank/wordBankRequireAll/korean/answerLine), `findWordQuestions`, `conditionQuestions`
  - 문제 id는 저장 시 유지됨(예전 gp0 형식 + 새 UUID 혼재). 제출 기록과 연결되므로 바꾸지 말 것.
- `submissions`: lessonId, studentName, studentNumber, questionType, grammarPointId(요약문/찾아쓰기는 "질문id:빈칸id"), questionLabel(제출 시점 문제 문구), studentAnswer, aiFeedback{score,isCorrect,explanation,suggestion}, submittedAt
- `settings/ai`: provider, enableThinking, gradingMode(strict|lenient), maxGradeChars(기본 1500), maxGenerateChars(기본 15000)
- `settings/site`: termLabel(홈 제목 학기 이름, 기본 "2학기"), gamesMode("battle" 기본: 학생은 문법 배틀만, 시험별로 1개면 바로 들어가고 2개 이상이면 목록 | "all": 모든 게임 목록)
- `settings/pages`: shutdown{ "주소": {reason, at} } — 페이지 일시 중지(관리자 /admin/pages). "/"는 홈만, 나머지는 그 주소와 아래 전부, /admin은 안 막힘. app/layout.js의 PageGate가 실시간 구독해서 사유만 표시 (lib/pageShutdown.js)
- 기기 설정(localStorage `site:prefs`): notesEnabled, notesPenMode, exam(맨 위 시험 스위치)
- `usageDaily/{YYYY-MM-DD}`(한국 날짜): visits, lessonOpens{수업id: 횟수}, passageOpens{지문id: 횟수} — 사용 현황 그래프용, 숫자만(lib/usage.js)
- `games`(게임 beta, 수업과 별개): title, `type`("speed"|"grammar"|"battle"), exam, `level`("easy"|"mid"|"hard", battle은 안 씀), showSeconds, answerSeconds, hidden, order, createdAt, `items[]` — speed: {id, korean, answer, alternatives[]} / grammar: {id, sentence, korean, highlight, answer, wrongs[3], explanation} / battle(문법 배틀, 혼자·문제마다 랭킹 순위 표시, `roundCount` 한 판 문제 수 3~30 기본 10, 레벨 문제 중 무작위): {id, kind("speed"|"card"|"error"|"blank"), level, sentence, korean, explanation, + speed: answer, alternatives[] / card: highlight, answer, wrongs[3] / error: sentence에 [[밑줄]], wrongIndex, fix / blank: sentence에 ___, answers[], hint}, battle 게임 필드 showSeconds·speedSeconds(스피드 영작)·answerSeconds(나머지). 새 게임은 항상 battle(모든 종류 섞기). 점수 계산은 lib/gameScoring.js(화면에서, AI 없음), battle은 레벨 배율(하1·중1.3·상1.6) 곱함
- `gameScores`: gameId, nickname, playerId(기기별 번호, localStorage `game:player`), level(battle만), score, correct, total, createdAt — 랭킹은 기기+닉네임별 최고 점수(bestPerStudent, playerTag = playerId|nickname → 닉네임을 바꾸면 다른 사람), 하나뿐(모든 레벨, battle은 배율 점수). 예전 기록은 name, numberMasked
- `rooms/{게임id}`(같이 하기 방, 게임마다 1개): status(waiting|countdown|question|reveal|finished), seq(트랜잭션 확인용), session, members[](참가자 문서 id), round, rounds, roundLimit, countdownStart/End·roundStart·revealStart·finishedAt(서버 기준 ms), updatedAt. `rooms/{게임id}/players/{playerId_닉네임}`: playerId, nickname, level, startReady, lastSeen, joinedAt, session, score, correct, lastPoints, lastCorrect, answeredKey·readyKey(session*1000+round). 같이 하기 점수는 gameScores에 저장 안 함. 같이 하기 참가자 id는 탭마다(sessionStorage `multi:tab`) + 닉네임, 방 안 같은 닉네임 금지, 2명 미만이면 시작 불가·게임 중 혼자 남으면(ALONE_MS) 일찍 끝, 5분 자리 비움이면 나가짐(IDLE_KICK_MS), 끝나면 20초 뒤 자동 다음 판 (lib/multiplayer.js, components/MultiPlay.js)
- `passages`: 지문 즐겨찾기 title, content, `exam`(수업과 같은 규칙, 없으면 중간고사), order, createdAt
- 규칙: "인증"은 관리자 이메일(isAdmin, lib/adminAuth.js ADMIN_EMAILS와 같게)만. lessons 읽기 공개/쓰기 관리자, submissions 생성 공개(항목·길이 검사)/나머지 관리자, settings 읽기 공개/쓰기 관리자, passages 읽기 공개/쓰기 관리자, games 읽기 공개/쓰기 관리자, rooms·players 읽기·생성·수정 공개(항목·범위 검사)/삭제 관리자, gameScores 읽기·생성 공개(항목·범위 검사, 점수 ≤ 문제 수×2100)/수정·삭제 관리자, usageDaily 생성·수정 공개(필드 3개만)/읽기 관리자.
- 관리자 전용 API(generate-*(generate-game 포함), suggest-base-form)는 `requireAdmin`(lib/serverAuth.js) + 화면은 `adminFetch`. 채점 API는 `rateLimit`. `callAI`의 `purpose`("grade"|"generate")로 settings/ai의 maxGradeChars/maxGenerateChars 글자 수 제한 적용.

## 주요 파일
- `components/LessonForm.js`: 수업 생성/수정 공용 폼 + AI 문제 생성(요청사항 입력란 포함). AI 응답은 `asArray/asString/asStringArray`로 타입 검사.
- `app/admin/lessons/[id]/edit/page.js`, `app/admin/new/page.js`: 저장 20초 넘으면 "timeout" 표시. 새 수업은 미리 정한 id로 setDoc(재시도해도 중복 없음).
- `app/lesson/[id]/page.js`: 학생 풀이/채점. 오류 난 문제만 재채점, AI 요청 동시 4개 제한.
- `app/api/*`: generate-questions, generate-essay-questions, generate-translation, generate-underline, generate-dialogue, grade, grade-essay(코드로 조건 사전검사: lib/blankRules.js), grade-error, grade-translation, suggest-base-form, report-error(오류 알림 메일, Resend: Vercel 환경변수 RESEND_API_KEY·ERROR_REPORT_EMAIL). 모두 `maxDuration = 60`, AI JSON은 `lib/aiJson.js`로 파싱. 채점 API는 `lib/aiGrade.js` callAIJson(JSON 아니면 한 번 더 요청), 학생 답은 quoteAnswer(<<< >>>)로 감싸고, 영어 글자 없는 답(hasEnglish false)은 AI 없이 바로 0점.
- `lib/firestoreRead.js`: 읽기 7초 무응답 시 Firestore 연결 재설정 후 재시도(모바일에서 로딩 멈춤 대응). 서버가 아닌 기기 임시 저장 공간 결과(metadata.fromCache)는 버리고 다시 읽음(빈 목록 → "문제 0개" 버그 방지).
- 홈(app/page.js)은 수업·지문 목록을 localStorage `home:cache:v1`에 기억해 바로 보여 주고 뒤에서 새로 받음. 글꼴은 app/layout.js의 next/font.
- 목록 화면(홈·/games)은 `lib/lightRead.js`(Firestore REST runQuery + select)로 필요한 항목만 읽음 → 저장 시 요약 값 함께 저장: lessons.questionCount, passages.preview, games.itemCount (`lib/summary.js`). 관리자 목록(수업·지문·게임)을 열면 빠진 값 자동 채움(backfillSummary). 새 저장 경로를 만들면 요약 값도 같이 저장할 것.
- `lib/useDragReorder.js`: 수업 목록·지문 즐겨찾기 드래그 정렬. `lib/sortByOrder.js`: 정렬 규칙.
- `lib/normalizeLesson.js`: 불러온 수업 데이터 기본값 채우기.

## 규칙/주의
- 요약문 빈칸 표시는 대문자 한 글자 `(A)`만 인정 (`a(n)` 오인 방지). 같은 표시 중복 시 두 번째는 글자로 처리.
- Firestore는 `undefined` 값을 거부 → 저장 전 `JSON.parse(JSON.stringify(data))`.
- 복합 인덱스 피하려고 정렬은 대부분 클라이언트에서.
- 처음 구동 안내는 hello.md (포크 규칙 포함). 환경 변수·관리자 아이디·규칙 게시 방법이 바뀌면 hello.md도 같이 고칠 것.
- README.md에 버전별 변경 내역(v7~v44) 정리되어 있음.

## 남은 아이디어 (요청 시)
- 제출 기록이 수천 건 넘으면 제출 현황을 "최근 30일만 불러오기"로 바꾸기 (Firestore 무료 읽기 한도 대비).

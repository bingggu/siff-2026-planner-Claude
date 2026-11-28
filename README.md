# SIFF 2026 플래너

서울독립영화제(SIFF) 상영작 정보와 CGV 잔여좌석을 한 화면에서 보고, 에브리타임처럼 내 시간표를 짜는 개인용 웹사이트입니다. (영화제 공식 서비스가 아니에요.)

| 날짜별 상영작 + 잔여좌석 | 작품 정보 + 모든 회차 | 내 영화제 시간표 |
|---|---|---|
| ![날짜별](docs/screen-day.jpg) | ![작품](docs/screen-film.jpg) | ![시간표](docs/screen-plan.jpg) |

(스크린샷은 데모용 가짜 데이터입니다.)

## 할 수 있는 것

- **날짜 고르기**: 위쪽 날짜를 누르면 달력이 펼쳐져요. 담은 회차 수와 CGV 예매가 아직 안 열린 날도 표시돼요.
- **그날 상영작 목록**: SIFF 공식 시간표를 그대로 읽어서 회차별로 보여 줘요. 단편 묶음은 프로그램 아래에 작품을 하나씩 나열해요.
- **작품 정보**: 작품을 누르면 SIFF 공식 페이지의 정보(시놉시스, 연출 의도, 감독, 스태프, 프로그램 노트, 스틸, 영상 링크)를 보여 줘요.
- **모든 회차의 잔여좌석**: 그 작품의 모든 상영 회차마다 CGV 잔여좌석과 CGV 예매 화면에 보이는 이름(예: `SIFF2026-단편경쟁1`)을 같이 보여 줘요.
- **시간표에 담기**: 담은 회차는 그날 시간표에 '극장 표' 모양 블록으로 들어가요. 시간이 겹치면 빨간 테두리, 극장을 옮겨야 하는데 여유가 짧으면 '이동 N분' 경고가 떠요.
- **내 SIFF 2026 시간표**: 영화제 기간 전체를 한 표로 봐요. 예매를 마친 회차는 '예매완료' 도장을 찍어 둘 수 있어요.
- **태블릿 가로 화면**: 가로로 들면 위에 날짜 줄, 왼쪽에 상영작 목록, 오른쪽에 그날 시간표가 함께 보이고, 작품 정보는 오른쪽 절반에 열려요. 전체 시간표는 10일이 한 화면에 들어와요.
- **다른 기기로 옮기기**: 시간표는 이 기기 브라우저에 자동 저장돼요. '링크로 보내기'로 폰↔PC 간에 옮기고, '캘린더 파일'로 휴대폰·구글 캘린더에 넣을 수 있어요.

## 묶음 단편은 어떻게 맞추나요

SIFF 사이트는 작품마다 페이지가 있지만 CGV에서는 `SIFF2026-단편경쟁3`처럼 여러 편이 한 '영화'로 묶여 있어요. 그래서 제목으로 맞추지 않고 이렇게 맞춥니다.

1. SIFF 공식 시간표에서 회차마다 **날짜 · 극장 · 시작 시각 · 상영관 · 묶인 작품 목록**을 읽어요.
2. CGV에서 같은 날 두 극장의 모든 회차를 받아요.
3. **같은 극장 + 같은 시작 시각**인 CGV 회차를 짝으로 정하고, 제목(프로그램명이나 작품명)과 상영관 번호로 한 번 더 확인해요. `단편경쟁1`과 `단편경쟁10`처럼 번호가 다르면 짝이 되지 않아요.
4. 심야 상영(익일 00:00)은 CGV의 '24시 이후' 표기와 다음 날 '00시' 표기를 모두 같은 회차로 봐요.

그래서 작품 A를 고르면 A가 들어 있는 묶음 회차의 좌석이 정확히 나와요. 확신이 낮은 짝은 '확인 권장' 표시가 붙고, 메뉴의 **진단** 화면에서 짝짓기 결과를 표로 확인할 수 있어요.

## 구성

```
siff-planner/
├── public/            화면 (HTML·CSS·자바스크립트, 빌드 과정 없음)
│   ├── index.html
│   ├── css/app.css
│   └── js/
│       ├── config.js      영화제 날짜·극장 설정 ← 내년엔 여기만 바꾸면 됨
│       ├── siff-parse.js  SIFF 시간표·작품 페이지 분석
│       ├── match.js       SIFF 회차 ↔ CGV 회차 짝짓기
│       ├── data.js        데이터 불러오기·캐시
│       ├── store.js       내 시간표 저장·공유·캘린더 파일
│       ├── grid.js        시간표 그리기
│       ├── app.js         화면 동작
│       └── demo-data.js   데모용 가짜 데이터 (?demo=1)
├── src/               Cloudflare Worker (서버 역할)
│   ├── worker.js      /api/* 길잡이
│   ├── siff.js        SIFF 페이지 중계 (허용된 주소만)
│   └── cgv.js         CGV 회차·잔여좌석 조회
├── tools/dev-server.mjs   내 컴퓨터에서 미리 보기
├── wrangler.jsonc     Cloudflare 설정 (CGV 극장 코드 포함)
└── package.json
```

## 왜 GitHub Pages가 아니라 Cloudflare인가요

| 방법 | 결과 |
|---|---|
| GitHub Pages만 | ✗ 정적 파일만 올릴 수 있어요. 브라우저는 보안 규칙(CORS) 때문에 CGV·SIFF 데이터를 직접 못 읽어요. |
| GitHub Pages + GitHub Actions로 주기적 수집 | ✗ CGV가 GitHub 서버에서 오는 요청을 403으로 막는다는 보고가 여러 건 있어요. |
| Vercel·Netlify 서버리스 함수 | △ 대부분 AWS 위에서 돌아가는데, AWS(서울 포함)도 막힌다는 보고가 있어요. |
| **GitHub(코드 보관) + Cloudflare Workers(실행)** | ✓ Cloudflare Workers에서 보낸 요청은 통과된다는 보고가 있고, 무료이며, GitHub에 올리면 자동으로 다시 배포돼요. |

정리하면 **코드는 GitHub에 두고, 사이트는 Cloudflare가 무료로 돌려 주는** 구성입니다. 서버 PC가 필요 없어요. 무료 한도(하루 요청 10만 건)는 혼자 쓰기에 넉넉해요.

## 배포하기 (처음 한 번, 20~30분)

### 1. GitHub에 올리기

1. [github.com](https://github.com)에 로그인하고 오른쪽 위 **+** → **New repository**.
2. Repository name에 `siff-planner`, 공개 범위는 **Private**(비공개)로 해도 돼요. **Create repository**.
3. 만들어진 빈 저장소 화면에서 **uploading an existing file** 링크를 눌러요.
4. 압축을 푼 `siff-planner` 폴더 **안의 내용 전부**(public, src, tools, docs 폴더와 파일들)를 끌어다 놓고 **Commit changes**.
   - `public` 폴더가 저장소 맨 위에 보여야 해요. `siff-planner/public`처럼 한 단계 더 들어가 있으면 안 돼요.

git 명령어가 익숙하면 이렇게 해도 돼요.

```bash
cd siff-planner
git init
git add .
git commit -m "SIFF 플래너"
git branch -M main
git remote add origin https://github.com/<내아이디>/siff-planner.git
git push -u origin main
```

### 2. Cloudflare에 연결하기

1. [dash.cloudflare.com](https://dash.cloudflare.com)에서 무료 가입(이메일만 있으면 돼요, 카드 등록 필요 없음).
2. 왼쪽 메뉴 **Workers & Pages** → **Create application**.
3. **Import a repository** 옆의 **Get started** → **GitHub 연결**. GitHub 화면이 뜨면 `siff-planner` 저장소에 접근을 허용해요(Only select repositories → siff-planner).
4. 저장소 목록에서 `siff-planner` 선택.
5. 설정 화면에서
   - **Project name(Worker 이름)**: `siff-planner` ← `wrangler.jsonc`의 `name`과 **반드시 같아야** 해요. 다르면 빌드가 실패해요.
   - Build command: 비워 두기
   - Deploy command: `npx wrangler deploy` (기본값 그대로)
6. **Save and Deploy** (또는 Deploy). 1~2분 뒤 `https://siff-planner.<내 서브도메인>.workers.dev` 주소가 생겨요.
   - 처음 쓰는 계정이면 workers.dev 서브도메인을 정하라는 창이 먼저 뜰 수 있어요. 아무 이름이나 정하면 돼요.

### 3. 제대로 되는지 확인

1. 주소를 열면 오늘 날짜 상영작이 떠요.
2. 위 메뉴 **진단**(휴대폰은 맨 아래 '진단' 링크)을 열어 확인해요.
   - **SIFF 시간표**: 날짜별 회차 수가 0이 아니면 정상.
   - **CGV 연결**: 두 극장 모두 '정상'이고 'CGV 극장명'이 CGV압구정 / CGV청담씨네시티로 나오면 정상.
   - **짝짓기 결과**: 회차마다 CGV 이름이 붙어 있으면 정상.

### 4. 휴대폰 홈 화면에 추가 (앱처럼 쓰기)

- 아이폰 Safari: 공유 버튼 → **홈 화면에 추가**
- 안드로이드 Chrome: ⋮ 메뉴 → **홈 화면에 추가**

### 5. 고치고 싶을 때

GitHub에서 파일을 고쳐 커밋하면 Cloudflare가 알아서 1~2분 안에 다시 배포해요.

## 내 컴퓨터에서 미리 보기 (선택)

[Node.js](https://nodejs.org) 18 이상이 있으면 추가 설치 없이 돼요.

```bash
cd siff-planner
node tools/dev-server.mjs --demo   # 가짜 데이터로 화면만 보기 → http://localhost:8787/?demo=1
node tools/dev-server.mjs          # 실제 SIFF·CGV에서 데이터 받기 → http://localhost:8787
```

배포된 사이트에서도 주소 끝에 `?demo=1`을 붙이면 데모 화면을 볼 수 있어요.

## 문제가 생기면

**CGV 좌석이 안 나와요 ('CGV 오류', 403 차단)**
CGV가 요청을 막은 경우예요. 진단 화면의 'CGV 원본 응답 필드 보기'에 차단 메시지가 보여요. 429(요청이 잦음)라면 몇 분 뒤 풀려요. 403이 계속되면 `wrangler.jsonc`에 `"placement": { "mode": "smart" }`를 한 줄 추가해 커밋해 보세요(Worker를 CGV 서버 가까운 곳에서 실행하게 하는 설정인데, 효과가 보장되지는 않아요). 그래도 안 되면 CGV 정책이 바뀐 것이라 코드 수정이 필요해요. 이때도 SIFF 작품 정보와 시간표 짜기는 그대로 쓸 수 있어요.

**CGV 극장 코드가 틀린 것 같아요**
진단 화면의 '극장 코드 찾기'에 `압구정`을 넣어 코드를 확인하고, `wrangler.jsonc`의 `CGV_SITES` 값을 고쳐서 커밋하세요. (기본값: 압구정 `0040`, 청담씨네시티 `0107`)

**SIFF 시간표가 이상해요 (회차가 0개이거나 날짜가 틀려요)**
SIFF 사이트 구조가 바뀐 경우예요. 진단 화면에서 **작품 페이지 기준으로 다시 만들기**를 누르면 작품 페이지들의 상영 일정으로 시간표를 다시 만들어요. 시간표 페이지를 못 읽으면 자동으로 이 방식으로 바꿔요.

**CGV 필드 이름이 바뀌었어요**
진단 화면의 'CGV 원본 응답 필드 보기'로 실제 필드 이름을 보고, `src/cgv.js` 위쪽의 `*_KEYS` 목록에 추가하면 돼요.

**잔여좌석 숫자가 CGV 화면과 조금 달라요**
CGV 기준으로 1~2분마다 새로 받아요(화면이 켜져 있을 때 2분마다 자동). 결제 중인 좌석은 빠진 숫자예요.

## 내년에 다시 쓰기

`public/js/config.js`의 연도·시작일·종료일과 이름만 바꾸면 돼요. SIFF 시간표 주소(`/screening/timetable/`)가 같다면 나머지는 그대로 동작해요. 저장된 시간표는 `siff2026` 이름으로 구분돼 있어서, 연도를 바꿀 때 `store.js`·`data.js`의 저장 이름도 함께 바꾸면 깔끔해요.

## 알아 둘 점

- 개인용 비공식 도구예요. 작품 정보는 SIFF 공식 사이트, 좌석은 CGV에서 그때그때 읽어 오며 이 저장소에는 담겨 있지 않아요. 주소를 여러 사람에게 퍼뜨리지 말고 혼자(또는 친구 몇 명과) 쓰세요.
- CGV 조회는 CGV 홈페이지가 쓰는 비공식 내부 주소를 이용해요. 서버 부담을 줄이려고 같은 날짜는 1분 안에 다시 묻지 않도록 캐시해요. 예매·결제는 이 사이트에서 하지 않고, 버튼을 누르면 CGV로 넘어가요.
- 내 시간표는 이 기기 브라우저에만 저장돼요. 브라우저 데이터를 지우기 전에 '백업 저장'이나 '링크로 보내기'를 해 두세요.

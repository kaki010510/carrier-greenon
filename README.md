# Carrier GreenON

Carrier GreenON은 캐리어 에어컨 사용자를 위한 모바일 우선 ESG 친환경 냉방 미션·리워드 웹앱입니다. 실제 에어컨 API 대신 가상 IoT 상태를 사용하며, 미션 성공 포인트와 리워드 구매 내역은 사용자별로 Supabase에 저장합니다.

## 주요 사용자 흐름

회원가입 또는 로그인

→ 실시간 날씨와 가상 에어컨 상태 확인

→ 오늘의 GREEN MISSION 참여

→ 에어컨 상태 및 시간 진행 시뮬레이션

→ 미션 성공과 GREEN POINT 적립

→ GREEN WALLET에서 포인트 내역 확인

→ GREEN REWARD SHOP에서 포인트로 상품 구매

→ 구매 내역과 GREEN REPORT 확인

## 주요 기능

- 모바일 우선 White + Blue 반응형 UI
- 정상 상태는 Blue, 성공 상태는 Blue 또는 Green으로 표시
- 센서 오류, 필터 점검, 미션 위반, 포인트 부족 등 비정상 상태는 Red로 표시
- Open-Meteo 기반 서울 날씨 및 날씨별 미션 선택
- 실제 장비 연결 없는 Carrier 에어컨 IoT 시뮬레이션
- Supabase 이메일 회원가입, 로그인, 로그아웃
- 사용자별 미션 기록, 포인트 원장, 리워드 구매 내역 저장
- Supabase RPC를 이용한 원자적 미션 보상 및 리워드 구매 처리
- GREEN LEVEL, GREEN WALLET, GREEN REPORT

## 기술 구성

| 구분 | 사용 기술 |
| --- | --- |
| 프런트엔드 | HTML, CSS, Vanilla JavaScript |
| 인증·데이터베이스 | Supabase Auth, Postgres, REST Data API, RPC, RLS |
| 날씨 | Open-Meteo Forecast API |
| 배포 대상 | Render Static Site |
| 프로덕션 빌드 | Node.js 20 이상, 의존성 없는 자체 빌드 스크립트 |

## 프로젝트 구조

```text
.
├─ index.html                         # 전체 화면 구조
├─ styles.css                         # 디자인 시스템과 반응형 스타일
├─ app.js                             # 앱 상태, Supabase, 날씨, 미션·리워드 로직
├─ scripts/
│  ├─ generate-supabase-config.cjs   # 공개 Supabase 설정 생성·검증
│  └─ build.cjs                      # Render용 dist 프로덕션 빌드
├─ .env.example                       # 필요한 환경변수 이름 예시
├─ package.json                       # 빌드 명령과 Node.js 버전
├─ project.md                         # 서비스 요구사항
├─ CHECKLIST.md                       # 단계별 개발 진행 상황
└─ agents.md                          # 프로젝트 작업 규칙
```

`supabase-config.js`와 `dist/`는 빌드 과정에서 생성되며 Git에 포함되지 않습니다.

## 사전 준비

- Node.js 20 이상
- 아래 데이터 구조와 RLS 정책이 준비된 Supabase 프로젝트
- 브라우저에 사용할 `sb_publishable_...` 형식의 Supabase Publishable key

현재 저장소에는 Supabase 스키마를 새 프로젝트에 재생성하는 migration SQL이 포함되어 있지 않습니다. 따라서 현재 연결된 Supabase 프로젝트를 사용하거나, 아래 테이블과 RPC를 별도로 준비해야 합니다.

### 앱이 사용하는 Supabase 데이터

- `profiles`
- `missions`
- `user_missions`
- `point_transactions`
- `rewards`
- `reward_orders`
- `aircon_status`
- 사용자 GREEN LEVEL 관련 프로필 데이터

주요 쓰기 작업은 다음 RPC를 사용합니다.

- `start_green_mission`
- `record_green_mission_progress`
- `complete_green_mission`
- `purchase_green_reward`

## 환경변수 설정

필요한 변수는 두 개뿐입니다.

```dotenv
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

이 프로젝트의 스크립트는 `.env.local`을 자동으로 읽지 않습니다. 로컬에서는 실행 중인 셸에 환경변수를 설정하세요.

PowerShell:

```powershell
$env:SUPABASE_URL="https://<project-ref>.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
npm run generate:config
```

macOS 또는 Linux 셸:

```bash
export SUPABASE_URL="https://<project-ref>.supabase.co"
export SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
npm run generate:config
```

생성된 `supabase-config.js`는 브라우저가 읽는 공개 설정입니다. 생성 후 `index.html`을 브라우저로 열어 로컬 앱을 확인할 수 있습니다.

## 프로덕션 빌드

같은 셸에 환경변수가 설정된 상태에서 실행합니다.

```bash
npm run build
```

빌드가 성공하면 Render에 게시할 `dist/` 폴더가 생성됩니다. 빌드 과정은 다음을 자동으로 검사합니다.

- Supabase URL 형식
- `sb_publishable_...` 공개 키 형식
- 필수 정적 파일 존재 여부
- Supabase 설정이 앱 스크립트보다 먼저 로드되는지 여부
- secret key, 데이터베이스 접속 문자열, 개인키, JWT 형태의 고위험 값 포함 여부

누락된 환경변수나 `sb_secret_...` 키가 입력되면 빌드는 실패합니다.

## Render 배포 설정

Render Dashboard에서 **Static Site**를 생성하고 다음 값을 사용합니다.

| 항목 | 값 |
| --- | --- |
| Branch | `main` |
| Build Command | `npm run build` |
| Publish Directory | `dist` |

Environment Variables에는 다음 두 항목을 등록합니다.

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

배포가 완료되면 Supabase Dashboard의 **Authentication → URL Configuration**에서 Render의 HTTPS 주소를 Site URL과 필요한 Redirect URL에 등록하세요. 그다음 회원가입, 로그인, 미션 성공, 포인트 적립, 리워드 구매 흐름을 순서대로 확인합니다.

## Supabase 보안 원칙

- 브라우저에는 Publishable key만 사용합니다.
- `service_role`, `sb_secret_...`, 데이터베이스 비밀번호는 소스·환경변수·Render 정적 빌드에 절대 넣지 않습니다.
- 사용자 소유 데이터는 모든 관련 테이블에서 RLS로 분리합니다.
- 인증 사용자의 행 접근 정책은 `auth.uid()`와 각 행의 `user_id`를 비교해야 합니다.
- 미션 보상과 상품 구매처럼 포인트가 바뀌는 작업은 검증된 RPC에서 한 번에 처리합니다.
- 새 Supabase 프로젝트에서는 테이블이 Data API에 자동 노출되지 않을 수 있습니다. 필요한 `anon` 또는 `authenticated` 권한을 명시적으로 부여하되 RLS도 반드시 함께 적용합니다.

Supabase의 [데이터 보안 가이드](https://supabase.com/docs/guides/database/secure-data)와 [API key 가이드](https://supabase.com/docs/guides/getting-started/api-keys)를 기준으로 운영 설정을 점검하세요.

## 데이터 저장 범위

미션, 포인트, 구매, 프로필 데이터는 Supabase가 원본입니다. 브라우저 `localStorage`에는 로그인 유지에 필요한 Supabase 세션만 저장하며, 임시 포인트나 사용자별 업무 데이터는 저장하지 않습니다.

## 배포 후 점검 순서

1. Render URL과 HTTPS 접속 확인
2. 신규 회원가입 및 이메일 인증 설정 확인
3. 로그인과 새로고침 후 세션 복원 확인
4. 날씨와 가상 에어컨 상태 확인
5. 미션 시작, 시간 진행, 성공 및 GREEN POINT 적립 확인
6. 지갑의 적립 내역 확인
7. 리워드 상품 구매와 포인트 차감 확인
8. 구매 내역 및 GREEN REPORT 확인
9. 로그아웃 후 사용자 데이터가 노출되지 않는지 확인
10. 다른 계정에서 이전 계정의 데이터에 접근할 수 없는지 확인

## 문제 해결

- **“Supabase 연결 정보를 확인해 주세요”**: `supabase-config.js`가 없거나 환경변수 형식이 잘못된 상태입니다. `npm run generate:config` 또는 `npm run build`를 다시 실행하세요.
- **`permission denied for table`**: 대상 역할의 Data API 권한과 해당 테이블의 RLS 정책을 함께 확인하세요.
- **회원가입 후 바로 로그인되지 않음**: Supabase의 이메일 확인 옵션이 켜져 있다면 받은 편지함에서 인증을 완료해야 합니다.
- **실시간 날씨를 가져오지 못함**: 앱은 서울의 샘플 날씨로 전환되며, 네트워크 연결 후 다시 시도할 수 있습니다.

## 참고 문서

- [Render Static Sites](https://render.com/docs/static-sites)
- [Render Environment Variables](https://render.com/docs/configure-environment-variables)
- [Supabase Securing Your Data](https://supabase.com/docs/guides/database/secure-data)
- [Supabase Understanding API Keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Open-Meteo API](https://open-meteo.com/en/docs)

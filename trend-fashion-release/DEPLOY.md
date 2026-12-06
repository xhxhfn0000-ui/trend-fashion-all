# 배포 안내 (Vercel + Supabase)

가입, 비밀번호, 비밀값 입력은 직접 해 주세요. 비밀값은 채팅이나 코드에 적지 않아요.

## 0. 먼저: 이 컴퓨터에서 관리자 계정 만들기

지금 쓰는 앱(main 브랜치, http://localhost:3100/setup)에서 관리자 아이디와 비밀번호를 정해요.
배포한 주소에서는 보안상 이 화면이 열리지 않아요. 만든 계정은 3단계에서 함께 옮겨져요.

## 1. Supabase (데이터베이스)

1. https://supabase.com 에서 가입하고 새 프로젝트를 만들어요. **지역은 Seoul(ap-northeast-2)** 로 골라요.
2. 만들 때 정한 DB 비밀번호를 적어 둬요. (영어·숫자만 쓰면 주소에 넣기 편해요)
3. 화면 위의 **Connect** 에서 주소 두 개를 복사해요.
   - **Transaction pooler** (포트 6543) → `DATABASE_URL`. 맨 끝에 `?pgbouncer=true&connection_limit=1` 을 붙여요.
   - **Session pooler** (포트 5432) → `DIRECT_URL`

## 2. Supabase Storage (사진)

같은 Supabase 프로젝트에서 해요. 카드 등록은 필요 없어요.

1. 왼쪽 **Storage** 에서 **New bucket** 을 눌러요. 이름: `photos`. **Public bucket은 켜지 않아요.**
2. Storage의 **S3** 설정(Settings → S3 Connection)에서
   - S3 프로토콜 연결을 켜요.
   - **Endpoint** 와 **Region** 을 복사해요.
   - **New access key** 로 키를 만들어요. Secret access key는 한 번만 보여 줘요.
3. 이 키는 모든 버킷을 읽고 쓸 수 있어요. Vercel 설정 화면과 내 컴퓨터 밖에는 넣지 마세요.

## 3. Vercel (서버)

1. https://vercel.com 에 GitHub 계정으로 가입해요.
2. **Add New → Project** 에서 `trend-fashion` 저장소를 가져와요.
3. **Environment Variables** 에 넣어요. 적용 환경(Environments)은 **Production만** 고르고 Preview·Development는 끄세요.
   미리보기 배포는 검토하기 전의 코드라서 실제 데이터와 비밀값에 닿으면 안 돼요. (그래서 미리보기에서는 로그인 같은 데이터 기능이 되지 않아요)
   시스템 환경 변수 노출(**Automatically expose System Environment Variables**)은 켜 두세요. 빌드가 운영 배포인지 확인할 때 써요.

| 이름 | 값 |
|---|---|
| `DATABASE_URL` | 1단계의 Transaction pooler 주소 |
| `DIRECT_URL` | 1단계의 Session pooler 주소 |
| `S3_ENDPOINT` | 2단계의 Endpoint (`…/storage/v1/s3` 로 끝나요) |
| `S3_REGION` | 2단계의 Region (예: `ap-northeast-2`) |
| `S3_ACCESS_KEY_ID` | 2단계 |
| `S3_SECRET_ACCESS_KEY` | 2단계 |
| `S3_BUCKET` | `photos` |
| `APP_SECRET` | 새로 만든 긴 무작위 글자 (아래 명령) |
| `CRON_SECRET` | 새로 만든 긴 무작위 글자 (위와 다른 값) |
| `GEMINI_API_KEY` | 내 제미나이 키 (관리자만 사용) |
| `YOUTUBE_API_KEY` | 내 유튜브 키 (관리자만 사용) |

무작위 글자는 이 명령을 두 번 실행해서 만들어요.

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`APP_SECRET`은 친구들의 API 키를 잠그는 열쇠예요. 바꾸면 모두가 키를 다시 넣어야 하니 따로 보관해 두세요.

4. **Deploy** 를 눌러요. 배포하면서 Supabase에 표가 자동으로 만들어져요. (표를 만들고 바꾸는 일은 운영 배포에서만 해요)
   - main에 합치기 전이라면 Vercel의 **Settings → Git → Production Branch** 를 `deploy-vercel`로 바꿔요.

## 4. 내 데이터 옮기기 (한 번만)

1. 이 코드가 있는 폴더(`D:\trend-fashion-vercel`)에 `.env.cloud` 파일을 만들고 `DIRECT_URL`과 `S3_*` 다섯 개를 넣어요.
   이 파일은 git에 올라가지 않아요.
2. 지금 앱을 끄고 실행해요.

```powershell
node --env-file=.env.cloud scripts/copy-to-cloud.mjs D:\trend-fashion\prisma\dev.db D:\trend-fashion\storage
```

- 원본(`dev.db`, `storage`)은 읽기만 해요.
- Supabase에 사용자가 이미 있으면 데이터는 복사하지 않고 멈춰요.
- 사진 올리기만 실패했으면 끝에 `--photos-only` 를 붙여 다시 실행해요.
- 복사가 끝나면 `.env.cloud`는 지워도 돼요.

## 5. 확인하고 친구 초대하기

1. Vercel이 준 주소를 열고 0단계의 계정으로 로그인해요.
2. 옷장 사진이 보이는지, 추천이 되는지 확인해요.
3. **ADMIN** 에서 초대 코드를 만들어 주소와 함께 친구에게 줘요.
4. 친구는 가입한 뒤 **SETTINGS** 에서 자기 API 키를 넣어요.

## 알아 둘 점

- **자동 확인**: 새 영상·브랜드 확인은 하루 한 번(한국 시간 오전 6시쯤)과, 누군가 앱을 열 때 해요.
- **사진 올리기**: 한 번에 4MB가 넘으면 올리기 전에 자동으로 줄여요.
- **Supabase 멈춤**: 무료 프로젝트는 일주일 동안 거의 안 쓰면 멈춰요. 데이터와 사진이 같이 멈추고, Supabase 화면에서 다시 켜요.
- **사진 용량**: 무료 저장 공간은 1GB예요.
- **내 컴퓨터에서 개발하기**: 이 브랜치부터는 SQLite 대신 PostgreSQL이 필요해요. `npx prisma dev`로 내 컴퓨터용 DB를 켤 수 있어요.
- **데이터는 한 곳에서만**: 옮긴 뒤에는 배포한 주소에서 쓰세요. 예전 로컬 앱에서 바꾼 내용은 배포한 쪽에 반영되지 않아요.

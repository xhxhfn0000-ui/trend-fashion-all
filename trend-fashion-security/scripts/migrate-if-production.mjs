// Vercel 빌드에서 DB 구조 변경(migrate deploy)은 운영 배포에서만 한다.
// 미리보기 배포는 검토하기 전의 코드라서 운영 DB를 바꾸지 않게 한다.
import { execSync } from 'node:child_process'

const env = process.env.VERCEL_ENV

if (env === 'production') {
  execSync('prisma migrate deploy', { stdio: 'inherit' })
} else if (env === 'preview' || env === 'development') {
  console.log(`[DB] ${env} 빌드라서 DB 구조는 바꾸지 않아요.`)
} else {
  // 어떤 배포인지 모르면 멈춘다. 조용히 건너뛰면 운영 DB가 옛 구조로 남는다.
  console.error('[DB] VERCEL_ENV 값이 없어요. Vercel의 Settings → Environment Variables에서 시스템 환경 변수 노출을 켜 주세요.')
  process.exit(1)
}

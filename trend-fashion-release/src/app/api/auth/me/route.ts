import { after, type NextRequest } from 'next/server'
import { needsSetup, sessionUser } from '@/lib/account'
import { keysOf } from '@/lib/apiKeys'
import { refreshIfDue } from '@/lib/channelScheduler'

export const maxDuration = 300

// 지금 로그인한 사람
export async function GET(request: NextRequest) {
  const user = await sessionUser(request)
  if (!user) return Response.json({ error: '로그인이 필요해요.', setup: await needsSetup() }, { status: 401 })
  // 누군가 앱을 열면, 확인할 때가 된 채널·브랜드를 응답을 보낸 뒤 확인한다. (Vercel은 계속 켜져 있지 않아서)
  if (process.env.VERCEL) after(() => refreshIfDue().catch((error) => console.error('[자동 확인] 실패:', (error as Error).message)))
  const keys = keysOf(user)
  return Response.json({
    id: user.id,
    name: user.name ?? user.loginId,
    admin: user.role === 'admin',
    gemini: !!keys.gemini,
    youtube: !!keys.youtube,
  })
}

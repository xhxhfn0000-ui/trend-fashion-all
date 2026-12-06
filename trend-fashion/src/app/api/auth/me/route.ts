import { type NextRequest } from 'next/server'
import { needsSetup, sessionUser } from '@/lib/account'
import { keysOf } from '@/lib/apiKeys'

// 지금 로그인한 사람
export async function GET(request: NextRequest) {
  const user = await sessionUser(request)
  if (!user) return Response.json({ error: '로그인이 필요해요.', setup: await needsSetup() }, { status: 401 })
  const keys = keysOf(user)
  return Response.json({
    id: user.id,
    name: user.name ?? user.loginId,
    admin: user.role === 'admin',
    gemini: !!keys.gemini,
    youtube: !!keys.youtube,
  })
}

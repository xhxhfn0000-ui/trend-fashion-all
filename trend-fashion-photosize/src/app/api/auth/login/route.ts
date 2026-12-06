import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { checkPassword, cleanLoginId, clearAttempts, clientIp, countAttempt, startSession, tooMany } from '@/lib/account'

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const loginId = cleanLoginId(body?.loginId)
  const password = typeof body?.password === 'string' ? body.password.slice(0, 200) : ''
  const keys = [`login:${loginId ?? ''}`, `ip:${clientIp(request)}`]
  if ((await tooMany(keys[0], 8)) || (await tooMany(keys[1], 40))) {
    return Response.json({ error: '여러 번 틀려서 잠깐 막혔어요. 10분 뒤에 다시 해 주세요.' }, { status: 429 })
  }
  await Promise.all(keys.map(countAttempt)) // 동시에 여러 번 보내도 세어지도록 확인하기 전에 센다
  const user = loginId ? await prisma.user.findUnique({ where: { loginId } }) : null
  if (!(await checkPassword(password, user?.passwordHash ?? null)) || !user) {
    return Response.json({ error: '아이디나 비밀번호가 맞지 않아요.' }, { status: 401 })
  }
  if (user.blocked) return Response.json({ error: '사용이 막힌 계정이에요. 관리자에게 문의해 주세요.' }, { status: 403 })
  await clearAttempts(keys[0])
  return startSession(request, user.id, { ok: true })
}

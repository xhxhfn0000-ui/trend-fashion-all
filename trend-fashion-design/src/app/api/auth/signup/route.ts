import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  LOGIN_ID_RULE,
  cleanInviteCode,
  cleanLoginId,
  clientIp,
  countAttempt,
  hashPassword,
  passwordProblem,
  startSession,
  tooMany,
} from '@/lib/account'

class SignupError extends Error {}

// 초대 코드가 있어야 가입할 수 있다. 코드는 한 번 쓰면 끝난다.
export async function POST(request: NextRequest) {
  const key = `signup:${clientIp(request)}`
  if (await tooMany(key, 20)) return Response.json({ error: '너무 여러 번 시도했어요. 10분 뒤에 다시 해 주세요.' }, { status: 429 })
  await countAttempt(key)

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const code = cleanInviteCode(body?.code)
  const loginId = cleanLoginId(body?.loginId)
  const name = typeof body?.name === 'string' ? body.name.replace(/\s+/g, ' ').trim().slice(0, 20) : ''
  if (!name) return Response.json({ error: '이름을 적어 주세요.' }, { status: 400 })
  if (!loginId) return Response.json({ error: LOGIN_ID_RULE }, { status: 400 })
  const problem = passwordProblem(body?.password)
  if (problem) return Response.json({ error: problem }, { status: 400 })

  const now = new Date()
  const open = { code, usedAt: null, expiresAt: { gt: now } }
  if (!(await prisma.invite.findFirst({ where: open }))) {
    return Response.json({ error: '초대 코드가 맞지 않거나 이미 썼거나 기간이 지났어요.' }, { status: 400 })
  }
  const passwordHash = await hashPassword(body?.password as string)
  try {
    const user = await prisma.$transaction(async (tx) => {
      if (await tx.user.findUnique({ where: { loginId } })) throw new SignupError('이미 있는 아이디예요. 다른 아이디로 정해 주세요.')
      // 같은 코드를 동시에 쓰면 한 사람만 성공한다.
      const { count } = await tx.invite.updateMany({ where: open, data: { usedAt: now } })
      if (count !== 1) throw new SignupError('초대 코드를 이미 썼어요.')
      const created = await tx.user.create({ data: { loginId, name, passwordHash, email: `${loginId}@account.invalid` } })
      await tx.invite.updateMany({ where: { code }, data: { usedById: created.id } })
      return created
    })
    return startSession(request, user.id, { ok: true })
  } catch (error) {
    if (error instanceof SignupError) return Response.json({ error: error.message }, { status: 409 })
    console.error('가입 실패:', (error as Error).message)
    return Response.json({ error: '가입하지 못했어요. 다시 시도해 주세요.' }, { status: 500 })
  }
}

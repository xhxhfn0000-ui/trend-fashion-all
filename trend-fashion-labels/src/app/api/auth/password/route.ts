import { prisma } from '@/lib/prisma'
import { checkPassword, countAttempt, endOtherSessions, hashPassword, passwordProblem, tooMany } from '@/lib/account'
import { withUser } from '@/lib/withUser'

// 비밀번호 바꾸기. 다른 기기는 모두 로그아웃된다.
export const POST = withUser(async (request, user) => {
  const key = `password:${user.id}`
  if (await tooMany(key, 8)) return Response.json({ error: '여러 번 틀려서 잠깐 막혔어요. 10분 뒤에 다시 해 주세요.' }, { status: 429 })
  await countAttempt(key)
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } })
  const current = typeof body?.current === 'string' ? body.current.slice(0, 200) : ''
  if (!(await checkPassword(current, row?.passwordHash ?? null))) {
    return Response.json({ error: '지금 비밀번호가 맞지 않아요.' }, { status: 400 })
  }
  const problem = passwordProblem(body?.password)
  if (problem) return Response.json({ error: problem }, { status: 400 })
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body?.password as string) } })
  await endOtherSessions(request, user.id)
  return Response.json({ ok: true })
})

import { prisma } from '@/lib/prisma'
import { hashPassword, newTempPassword } from '@/lib/account'
import { withUser } from '@/lib/withUser'

// 계정 목록. 옷장 같은 개인 데이터와 키는 관리자에게도 보여주지 않는다.
export const GET = withUser(
  async (_request, me) => {
    const rows = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, loginId: true, role: true, blocked: true, geminiKey: true, youtubeKey: true, createdAt: true },
    })
    return Response.json({
      users: rows.map(({ geminiKey, youtubeKey, ...u }) => ({ ...u, me: u.id === me.id, gemini: !!geminiKey, youtube: !!youtubeKey })),
    })
  },
  { admin: true }
)

// 막기·풀기(blocked) 또는 비밀번호 초기화(reset)
export const PATCH = withUser(
  async (request, me) => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const id = typeof body?.id === 'string' ? body.id : ''
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } })
    if (!target) return Response.json({ error: '없는 계정이에요.' }, { status: 404 })
    if (target.id === me.id || target.role === 'admin') return Response.json({ error: '관리자 계정은 여기서 바꿀 수 없어요.' }, { status: 400 })

    if (typeof body?.blocked === 'boolean') {
      await prisma.user.update({ where: { id }, data: { blocked: body.blocked } })
      if (body.blocked) await prisma.session.deleteMany({ where: { userId: id } })
      return Response.json({ ok: true })
    }
    if (body?.reset === true) {
      const password = newTempPassword()
      await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(password) } })
      await prisma.session.deleteMany({ where: { userId: id } })
      return Response.json({ password })
    }
    return Response.json({ error: '무엇을 바꿀지 알 수 없어요.' }, { status: 400 })
  },
  { admin: true }
)

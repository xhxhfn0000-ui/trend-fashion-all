import { prisma } from '@/lib/prisma'
import { INVITE_DAYS, newInviteCode } from '@/lib/account'
import { withUser } from '@/lib/withUser'

const MAX_OPEN = 20

export const GET = withUser(
  async () => {
    const rows = await prisma.invite.findMany({ where: { usedAt: null }, orderBy: { createdAt: 'desc' } })
    return Response.json({ invites: rows.map(({ id, code, memo, expiresAt }) => ({ id, code, memo, expiresAt })) })
  },
  { admin: true }
)

export const POST = withUser(
  async (request) => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const memo = typeof body?.memo === 'string' ? body.memo.trim().slice(0, 30) : ''
    if ((await prisma.invite.count({ where: { usedAt: null, expiresAt: { gt: new Date() } } })) >= MAX_OPEN) {
      return Response.json({ error: `아직 안 쓴 코드가 ${MAX_OPEN}개예요. 먼저 지워 주세요.` }, { status: 400 })
    }
    const code = newInviteCode()
    await prisma.invite.create({ data: { code, memo, expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 3600_000) } })
    return Response.json({ code })
  },
  { admin: true }
)

export const DELETE = withUser(
  async (request) => {
    const id = request.nextUrl.searchParams.get('id')
    if (!id) return Response.json({ error: 'id is required' }, { status: 400 })
    await prisma.invite.deleteMany({ where: { id, usedAt: null } })
    return Response.json({ ok: true })
  },
  { admin: true }
)

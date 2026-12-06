import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LOGIN_ID_RULE, cleanLoginId, hashPassword, isLocal, needsSetup, passwordProblem, startSession } from '@/lib/account'

// 맨 처음 한 번, 이 컴퓨터에서만 관리자 계정의 아이디와 비밀번호를 정한다. 지금까지의 데이터는 이 계정의 것이 된다.
export async function GET(request: NextRequest) {
  return Response.json({ setup: await needsSetup(), local: isLocal(request) })
}

export async function POST(request: NextRequest) {
  if (!(await needsSetup())) return Response.json({ error: '관리자 계정이 이미 있어요. 로그인해 주세요.' }, { status: 409 })
  if (!isLocal(request)) return Response.json({ error: '앱이 켜져 있는 컴퓨터에서 localhost 주소로 열어야 정할 수 있어요.' }, { status: 403 })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const loginId = cleanLoginId(body?.loginId)
  if (!loginId) return Response.json({ error: LOGIN_ID_RULE }, { status: 400 })
  const problem = passwordProblem(body?.password)
  if (problem) return Response.json({ error: problem }, { status: 400 })

  const data = { loginId, passwordHash: await hashPassword(body?.password as string), role: 'admin' }
  const first = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } })
  const user = first
    ? await prisma.user.update({ where: { id: first.id }, data })
    : await prisma.user.create({ data: { ...data, name: loginId, email: `${loginId}@account.invalid` } })
  return startSession(request, user.id, { ok: true })
}

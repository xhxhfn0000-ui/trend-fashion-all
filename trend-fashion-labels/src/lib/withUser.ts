import { type NextRequest } from 'next/server'
import { sessionUser, type SessionUser } from '@/lib/account'
import { keysOf, runWithKeys } from '@/lib/apiKeys'

type Handler = (request: NextRequest, user: SessionUser) => Promise<Response> | Response

// 요청에 적힌 userId가 로그인한 사람과 같은지. 다른 사람의 것을 요청하면 거절한다.
// (각 API도 요청의 userId는 쓰지 않고 로그인한 user.id만 쓴다)
async function isOwn(request: NextRequest, userId: string): Promise<boolean> {
  if (request.nextUrl.searchParams.getAll('userId').some((v) => v !== userId)) return false
  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) return true
  try {
    const text = await request.clone().text()
    if (!text) return true
    // 보내는 쪽이 적은 형식 표시(Content-Type)는 믿지 않는다. 내용이 JSON이면 JSON으로, 아니면 양식으로 확인한다.
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return (await request.clone().formData()).getAll('userId').every((v) => v === userId)
    }
    const given = body && typeof body === 'object' ? (body as Record<string, unknown>).userId : undefined
    return given === undefined || given === userId
  } catch {
    return false // 읽을 수 없는 요청
  }
}

// 로그인한 사람만, 자기 것만, 자기 키로만 쓰게 한다. 모든 API가 이것을 거친다.
export function withUser(handler: Handler, options: { admin?: boolean } = {}) {
  return async (request: NextRequest): Promise<Response> => {
    const user = await sessionUser(request)
    if (!user) return Response.json({ error: '로그인이 필요해요.' }, { status: 401 })
    if (options.admin && user.role !== 'admin') return Response.json({ error: '관리자만 할 수 있어요.' }, { status: 403 })
    if (!(await isOwn(request, user.id))) return Response.json({ error: '다른 사람의 것은 볼 수 없어요.' }, { status: 403 })
    return runWithKeys(keysOf(user), () => handler(request, user))
  }
}

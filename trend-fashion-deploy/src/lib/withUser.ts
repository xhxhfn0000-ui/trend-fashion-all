import { type NextRequest } from 'next/server'
import { sessionUser, type SessionUser } from '@/lib/account'
import { keysOf, runWithKeys } from '@/lib/apiKeys'

type Handler = (request: NextRequest, user: SessionUser) => Promise<Response> | Response

// 요청에 적힌 userId가 로그인한 사람과 같은지. 다른 사람의 것을 읽거나 고칠 수 없게 한다.
async function isOwn(request: NextRequest, userId: string): Promise<boolean> {
  if (request.nextUrl.searchParams.getAll('userId').some((v) => v !== userId)) return false
  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) return true
  const type = request.headers.get('content-type') ?? ''
  try {
    if (/multipart\/form-data|x-www-form-urlencoded/i.test(type)) {
      return (await request.clone().formData()).getAll('userId').every((v) => v === userId)
    }
    const text = await request.clone().text()
    if (!text) return true
    const body: unknown = JSON.parse(text)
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

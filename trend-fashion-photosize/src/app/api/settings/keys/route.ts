import { prisma } from '@/lib/prisma'
import { keyLabel, type KeyKind } from '@/lib/apiKeys'
import { seal, unseal } from '@/lib/secretBox'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

const KINDS: KeyKind[] = ['gemini', 'youtube']
const COLUMN = { gemini: 'geminiKey', youtube: 'youtubeKey' } as const

// 등록했는지와 끝 4글자만 알려준다. 키 자체는 화면으로 보내지 않는다.
export const GET = withUser((_request, user) => {
  const view = (kind: KeyKind) => {
    const key = unseal(user[COLUMN[kind]], keyLabel(user.id, kind))
    const server = kind === 'gemini' ? process.env.GEMINI_API_KEY : process.env.YOUTUBE_API_KEY
    return { last4: key ? key.slice(-4) : null, server: !key && user.role === 'admin' && !!server }
  }
  return Response.json({ gemini: view('gemini'), youtube: view('youtube') })
})

// 실제로 되는 키인지 한 번 물어본다.
async function problemWith(kind: KeyKind, key: string): Promise<string | null> {
  const url =
    kind === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1'
      : 'https://www.googleapis.com/youtube/v3/i18nLanguages?part=id&hl=ko'
  let res: Response
  try {
    res = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) })
  } catch {
    return '구글에 연결하지 못했어요. 잠시 후 다시 해 주세요.'
  }
  if (res.ok || res.status === 429) return null
  if (res.status >= 500) return '구글이 잠시 응답하지 않아요. 잠시 후 다시 해 주세요.'
  return kind === 'gemini'
    ? '쓸 수 없는 코드예요. AI Studio에서 복사한 코드를 그대로 붙여넣었는지 확인해 주세요.'
    : '쓸 수 없는 코드예요. 구글 클라우드에서 YouTube Data API v3를 켰는지 확인해 주세요.'
}

export const PUT = withUser(async (request, user) => {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const kind = KINDS.find((k) => k === body?.kind)
  const key = typeof body?.key === 'string' ? body.key.trim() : ''
  if (!kind || !/^[\w.-]{20,200}$/.test(key)) return Response.json({ error: '연결 코드를 그대로 붙여넣어 주세요.' }, { status: 400 })
  const problem = await problemWith(kind, key)
  if (problem) return Response.json({ error: problem }, { status: 400 })
  await prisma.user.update({ where: { id: user.id }, data: { [COLUMN[kind]]: seal(key, keyLabel(user.id, kind)) } })
  return Response.json({ last4: key.slice(-4) })
})

export const DELETE = withUser(async (request, user) => {
  const kind = KINDS.find((k) => k === request.nextUrl.searchParams.get('kind'))
  if (!kind) return Response.json({ error: 'kind is required' }, { status: 400 })
  await prisma.user.update({ where: { id: user.id }, data: { [COLUMN[kind]]: null } })
  return Response.json({ ok: true })
})

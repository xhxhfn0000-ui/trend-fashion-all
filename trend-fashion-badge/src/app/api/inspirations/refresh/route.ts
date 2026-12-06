import { type NextRequest } from 'next/server'
import { type SessionUser } from '@/lib/account'
import { prisma } from '@/lib/prisma'
import { refreshChannel } from '@/lib/channelRefresh'
import { GeminiError } from '@/lib/gemini'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

// 등록한 유튜브 채널 하나의 새 영상을 지금 확인한다.
async function handlePOST(request: NextRequest, user: SessionUser) {
  const body = await request.json().catch(() => ({}))
  if (typeof body.id !== 'string') return Response.json({ error: 'id is required' }, { status: 400 })

  const own = await prisma.inspiration.findFirst({ where: { id: body.id, userId: user.id }, select: { id: true } })
  if (!own) return Response.json({ error: '등록된 유튜브 채널이 아니에요.' }, { status: 404 })
  try {
    const result = await refreshChannel(body.id)
    if (!result) return Response.json({ error: '등록된 유튜브 채널이 아니에요.' }, { status: 404 })
    return Response.json(result)
  } catch (error) {
    if (error instanceof GeminiError && (error.status === 429 || error.status === 503)) {
      return Response.json(
        { error: 'AI 사용 한도에 도달했거나 서버가 혼잡해요. 잠시 후 다시 시도해 주세요.' },
        { status: error.status }
      )
    }
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }
}

export const POST = withUser(handlePOST)

import { type NextRequest } from 'next/server'
import { type SessionUser } from '@/lib/account'
import { prisma } from '@/lib/prisma'
import { fetchYoutubeChannel, readVideoLooks, summarizeChannel } from '@/lib/inspiration'
import { GeminiError } from '@/lib/gemini'
import { deletePhotos } from '@/lib/photoStorage'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return Response.json({ error: 'userId is required' }, { status: 400 })

  const inspirations = await prisma.inspiration.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  })
  return Response.json({ inspirations })
}

// 유튜브 채널 등록: 채널 주소/@핸들/채널명 → 최근 영상 분석 → 저장
async function handlePOST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const userId = body.userId as string | undefined
  const input = body.input as string | undefined
  if (!userId || !input?.trim()) {
    return Response.json({ error: 'userId와 채널 정보를 입력해 주세요.' }, { status: 400 })
  }

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) return Response.json({ error: '존재하지 않는 userId예요.' }, { status: 404 })

  try {
    const channel = await fetchYoutubeChannel(input)

    const exists = await prisma.inspiration.findFirst({
      where: { userId, kind: 'youtube', sourceUrl: channel.url },
    })
    if (exists) {
      return Response.json({ error: `"${channel.title}" 채널은 이미 등록돼 있어요.` }, { status: 409 })
    }

    channel.videos = await readVideoLooks(channel.videos, new Set(channel.videos.map((v) => v.id)))
    const { summary, keywords } = await summarizeChannel(channel)
    const saved = await prisma.inspiration.create({
      data: {
        userId,
        kind: 'youtube',
        name: channel.title,
        sourceUrl: channel.url,
        summary,
        keywords: keywords.join(','),
        videos: JSON.stringify(channel.videos),
        checkedAt: new Date(),
      },
    })
    return Response.json({ inspiration: saved })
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

async function handleDELETE(request: NextRequest, user: SessionUser) {
  const id = request.nextUrl.searchParams.get('id')
  if (!id) return Response.json({ error: 'id is required' }, { status: 400 })
  const row = await prisma.inspiration.findFirst({ where: { id, userId: user.id }, select: { id: true } })
  if (row) {
    await prisma.inspiration.deleteMany({ where: { id: row.id } })
    await deletePhotos(row.id)
  }
  return Response.json({ ok: true })
}

export const GET = withUser(handleGET)
export const POST = withUser(handlePOST)
export const DELETE = withUser(handleDELETE)

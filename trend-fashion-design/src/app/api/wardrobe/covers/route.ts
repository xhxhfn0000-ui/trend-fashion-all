import { type NextRequest } from 'next/server'
import { type SessionUser } from '@/lib/account'
import { prisma } from '@/lib/prisma'
import { makeMissingCovers, readCover, remakeCover } from '@/lib/coreCovers'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

// CORE 표지 그림. (주소의 v는 표지가 바뀌었을 때 새로 받게 하는 용도)
async function handleGET(request: NextRequest, user: SessionUser) {
  const id = request.nextUrl.searchParams.get('id')
  if (!id) return Response.json({ error: 'id is required' }, { status: 400 })
  const row = await prisma.inspiration.findFirst({ where: { id, userId: user.id }, select: { id: true, cover: true } })
  if (!row?.cover) return Response.json({ error: '표지가 없어요.' }, { status: 404 })
  try {
    return new Response(new Uint8Array(await readCover(row.id, row.cover)), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return Response.json({ error: '표지가 없어요.' }, { status: 404 })
  }
}

// id가 있으면 그 CORE의 표지를 다른 그림으로 바꾸고, 없으면 표지가 없는 CORE의 표지를 모두 만든다.
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = body?.userId
  if (typeof userId !== 'string') return Response.json({ error: 'userId is required' }, { status: 400 })
  if (typeof body?.id === 'string') {
    const done = await remakeCover(userId, body.id)
    return done ? Response.json({ changed: true }) : Response.json({ error: '없는 CORE예요.' }, { status: 404 })
  }
  return Response.json({ changed: await makeMissingCovers(userId) })
}

export const GET = withUser(handleGET)
export const POST = withUser(handlePOST)

import { type NextRequest } from 'next/server'
import { type SessionUser } from '@/lib/account'
import { prisma } from '@/lib/prisma'
import { parseList, type OutfitItem } from '@/lib/outfitTypes'
import { photoMediaType, readPhoto } from '@/lib/photoStorage'
import { withUser } from '@/lib/withUser'

// 저장한 코디 사진 한 장(n), 또는 거기서 잘라낸 옷 사진(item). 파일 이름은 DB에 기록된 것만 쓴다.
async function handleGET(request: NextRequest, user: SessionUser) {
  const id = request.nextUrl.searchParams.get('id')
  const index = Number(request.nextUrl.searchParams.get('n') ?? 0)
  if (!id) return Response.json({ error: 'id is required' }, { status: 400 })

  const row = await prisma.inspiration.findFirst({ where: { id, userId: user.id }, select: { id: true, photos: true, items: true } })
  const item = request.nextUrl.searchParams.get('item')
  const file =
    item !== null
      ? parseList<OutfitItem>(row?.items)[Number(item)]?.crop
      : parseList<string>(row?.photos)[index]
  if (!row || !file) return Response.json({ error: '사진이 없어요.' }, { status: 404 })

  try {
    const data = await readPhoto(row.id, file)
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': photoMediaType(file),
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return Response.json({ error: '사진이 없어요.' }, { status: 404 })
  }
}

export const GET = withUser(handleGET)

import { type NextRequest } from 'next/server'
import { type SessionUser } from '@/lib/account'
import { prisma } from '@/lib/prisma'
import { readPurchasePhoto } from '@/lib/purchasePhoto'
import { withUser } from '@/lib/withUser'

// 구매한 옷 사진 한 장. 파일 이름은 DB에 기록된 것만 쓴다. (주소의 v는 사진이 바뀌었을 때 새로 받게 하는 용도)
async function handleGET(request: NextRequest, user: SessionUser) {
  const id = request.nextUrl.searchParams.get('id')
  if (!id) return Response.json({ error: 'id is required' }, { status: 400 })

  const row = await prisma.purchaseItem.findFirst({
    where: { id, userId: user.id },
    select: { id: true, photo: true, linkPhoto: true },
  })
  const file = row?.linkPhoto ?? row?.photo
  if (!row || !file) return Response.json({ error: '사진이 없어요.' }, { status: 404 })

  try {
    const data = await readPurchasePhoto(row.id, file)
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return Response.json({ error: '사진이 없어요.' }, { status: 404 })
  }
}

export const GET = withUser(handleGET)

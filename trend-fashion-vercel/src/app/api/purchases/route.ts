import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { fetchLinkPhoto, findUrl } from '@/lib/linkPhoto'
import { purchaseView } from '@/lib/productLink'
import { MAX_NOTE_LENGTH } from '@/lib/outfitTypes'
import { deletePurchasePhoto, deletePurchasePhotos, savePurchasePhoto } from '@/lib/purchasePhoto'
import { withUser } from '@/lib/withUser'

// 저장된 구매내역 목록 (최신순)
async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return Response.json({ error: 'userId is required' }, { status: 400 })

  const rows = await prisma.purchaseItem.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      brandName: true,
      productName: true,
      category: true,
      color: true,
      price: true,
      source: true,
      photo: true,
      linkPhoto: true,
      productUrl: true,
      note: true,
      inWardrobe: true,
      createdAt: true,
    },
  })
  const items = rows.map(({ photo, linkPhoto, ...row }) => ({
    ...row,
    ...purchaseView({ ...row, photo, linkPhoto }),
  }))
  return Response.json({ items })
}

// 옷에 쓴 글(note) 또는 상품 주소(productUrl) 저장. 빈 값이면 지운다.
// 상품 주소는 쇼핑몰이 허용하면 대표 사진도 가져온다.
async function handlePATCH(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const { id, userId, productUrl, note } = (body ?? {}) as Record<string, unknown>
  if (typeof id !== 'string' || typeof userId !== 'string') {
    return Response.json({ error: 'id, userId are required' }, { status: 400 })
  }
  const row = await prisma.purchaseItem.findFirst({ where: { id, userId } })
  if (!row) return Response.json({ error: '저장된 구매내역이 아니에요.' }, { status: 404 })

  if (typeof note === 'string') {
    const text = note.trim()
    if (text.length > MAX_NOTE_LENGTH) {
      return Response.json({ error: `글은 ${MAX_NOTE_LENGTH}자까지 쓸 수 있어요.` }, { status: 400 })
    }
    await prisma.purchaseItem.updateMany({ where: { id, userId }, data: { note: text || null } })
    return Response.json({ note: text || null })
  }
  if (typeof productUrl !== 'string') {
    return Response.json({ error: 'note 또는 productUrl이 필요해요.' }, { status: 400 })
  }

  const url = productUrl.trim() ? findUrl(productUrl) : null
  if (productUrl.trim() && !url) {
    return Response.json({ error: 'https://로 시작하는 상품 주소를 넣어 주세요.' }, { status: 400 })
  }

  const image = url ? await fetchLinkPhoto(url) : null
  const linkPhoto = image ? await savePurchasePhoto(row.id, 'link', image) : null
  const saved = await prisma.purchaseItem.update({ where: { id: row.id }, data: { productUrl: url, linkPhoto } })
  if (row.linkPhoto !== linkPhoto) await deletePurchasePhoto(row.id, row.linkPhoto)

  return Response.json({ photoFound: !!linkPhoto, ...purchaseView(saved) })
}

// 저장된 옷 삭제 (사진 포함)
async function handleDELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id')
  const userId = request.nextUrl.searchParams.get('userId')
  if (!id || !userId) return Response.json({ error: 'id, userId are required' }, { status: 400 })

  // 이 사용자의 옷일 때만 지운다. 사진 폴더 이름(id)도 DB에 있는 값만 쓴다.
  const row = await prisma.purchaseItem.findFirst({ where: { id, userId }, select: { id: true } })
  if (!row) return Response.json({ error: '이미 삭제된 옷이에요.' }, { status: 404 })
  await prisma.purchaseItem.deleteMany({ where: { id: row.id, userId } })
  try {
    await deletePurchasePhotos(row.id)
  } catch (error) {
    console.error('옷 사진 삭제 실패', (error as Error).message)
  }
  return Response.json({ ok: true })
}

export const GET = withUser(handleGET)
export const PATCH = withUser(handlePATCH)
export const DELETE = withUser(handleDELETE)

import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { extractPurchaseItems } from '@/lib/extractPurchase'
import { RECOMMEND_SOURCE, UNKNOWN_SOURCE } from '@/lib/sources'
import { GeminiError } from '@/lib/gemini'
import { isSamePurchase } from '@/lib/purchaseMatch'
import { cropPhoto, deletePurchasePhoto, savePurchasePhoto } from '@/lib/purchasePhoto'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

async function handlePOST(request: NextRequest) {
  const formData = await request.formData()
  const file = formData.get('image')
  const userId = formData.get('userId')

  if (!(file instanceof File) || typeof userId !== 'string') {
    return Response.json({ error: 'image, userId are required' }, { status: 400 })
  }

  const SUPPORTED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
  const mediaType = SUPPORTED.find((t) => t === (file.type || 'image/png'))
  if (!mediaType) {
    return Response.json({ error: 'jpg, png, gif, webp 이미지만 올릴 수 있어요.' }, { status: 400 })
  }
  if (file.size > 10 * 1024 * 1024) {
    return Response.json({ error: '이미지는 10MB 이하여야 해요.' }, { status: 413 })
  }

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    return Response.json({ error: '존재하지 않는 userId예요.' }, { status: 404 })
  }

  const image = Buffer.from(await file.arrayBuffer())
  const base64 = image.toString('base64')

  let items, source
  try {
    ;({ items, source } = await extractPurchaseItems({ imageBase64: base64, mediaType }))
  } catch (error) {
    if (error instanceof GeminiError && error.status === 429) {
      return Response.json(
        { error: '무료 사용 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' },
        { status: 429 }
      )
    }
    if (error instanceof GeminiError && error.status === 503) {
      return Response.json(
        { error: 'AI 서버가 지금 혼잡해요. 잠시 후 다시 시도해 주세요.' },
        { status: 503 }
      )
    }
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }

  // 이미 저장한 옷을 다시 올린 것이면 새로 만들지 않고, 비어 있는 값과 사진만 채운다.
  const known = await prisma.purchaseItem.findMany({ where: { userId } })
  const saved = new Set<(typeof known)[number]>()
  const newIds: string[] = []
  let photoCount = 0
  for (const item of items) {
    const data = {
      brandName: item.brandName || UNKNOWN_SOURCE,
      productName: item.productName || UNKNOWN_SOURCE,
      category: item.category || null,
      color: item.color || null,
      price: item.price ?? null,
      source,
    }
    let row = known.find((k) => isSamePurchase(k, data))
    if (!row) {
      row = await prisma.purchaseItem.create({ data: { userId, ...data } })
      known.push(row)
      newIds.push(row.id)
    }
    saved.add(row)

    const missing = {
      category: row.category ?? data.category,
      color: row.color ?? data.color,
      price: row.price ?? data.price,
      // "샀어요"로 담은 옷이 캡처에서 확인되면 구매내역이 된다. ("샀어요"를 꺼도 지우지 않는다)
      ...(row.source === RECOMMEND_SOURCE && { source: data.source }),
    }
    Object.assign(row, await prisma.purchaseItem.update({ where: { id: row.id }, data: missing }))

    // 사진은 덤이라 실패해도 구매내역 저장은 그대로 둔다.
    if (!item.photoBox) continue
    try {
      const photo = await cropPhoto(image, item.photoBox)
      if (!photo) continue
      const oldPhoto = row.photo
      row.photo = await savePurchasePhoto(row.id, 'crop', photo)
      await prisma.purchaseItem.update({ where: { id: row.id }, data: { photo: row.photo } })
      photoCount++
      if (oldPhoto !== row.photo) await deletePurchasePhoto(row.id, oldPhoto)
    } catch (error) {
      console.error('옷 사진 저장 실패', (error as Error).message)
    }
  }

  return Response.json({
    savedCount: newIds.length,
    updatedCount: saved.size - newIds.length,
    newIds,
    photoCount,
    source,
    items: [...saved].map(({ id, brandName, productName }) => ({ id, brandName, productName })),
  })
}

export const POST = withUser(handlePOST)

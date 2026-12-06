import { after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { fetchLinkPhoto } from '@/lib/linkPhoto'
import { isListLink } from '@/lib/productLink'
import { isSamePurchase } from '@/lib/purchaseMatch'
import { deletePurchasePhoto, deletePurchasePhotos, savePurchasePhoto } from '@/lib/purchasePhoto'
import { RECOMMEND_SOURCE, UNKNOWN_SOURCE } from '@/lib/sources'

// 추천 상품에 "샀어요"를 누르면 내 옷장에 넣고, 다시 눌러 끄면 이 버튼으로 만든 옷만 지운다.

export type BoughtProduct = {
  brand: string
  name: string
  price: number | null
  color: string | null
  category: string | null // 아우터·상의·하의 …
  url: string // 상품 주소 (없으면 빈 글자)
}

// 상품 하나를 가리키는 주소만 옷에 남긴다. 검색 결과나 브랜드 모음 주소는 "상품 보기"로 쓸 수 없다.
function productPage(url: string): string | null {
  try {
    const page = new URL(url)
    if (!/^https?:$/.test(page.protocol) || url.length > 2000) return null
    return isListLink(page.href) || /\/search(\/|$)/i.test(page.pathname) ? null : page.href
  } catch {
    return null
  }
}

// 대표 사진은 덤이라 응답을 보낸 뒤에 가져온다. 못 가져와도 옷은 남는다.
async function attachPhoto(id: string, url: string) {
  try {
    const image = await fetchLinkPhoto(url)
    if (!image) return
    const file = await savePurchasePhoto(id, 'link', image)
    // 가져오는 사이 옷이 지워졌거나 사진이 생겼으면 방금 저장한 것은 버린다.
    const { count } = await prisma.purchaseItem.updateMany({ where: { id, linkPhoto: null }, data: { linkPhoto: file } })
    if (count === 0) await deletePurchasePhoto(id, file)
  } catch (error) {
    console.error('산 옷의 사진 저장 실패', (error as Error).message)
  }
}

// 이미 있는 옷이면 새로 만들지 않고 옷장에만 넣는다.
export async function addBought(userId: string, product: BoughtProduct): Promise<'added' | 'existing'> {
  const wanted = { brandName: product.brand, productName: product.name, color: product.color, source: UNKNOWN_SOURCE }
  const known = await prisma.purchaseItem.findMany({
    where: { userId },
    select: { id: true, brandName: true, productName: true, color: true, source: true },
  })
  const same = known.find((k) => isSamePurchase(k, wanted))
  if (same) {
    await prisma.purchaseItem.updateMany({ where: { id: same.id, userId }, data: { inWardrobe: true } })
    return 'existing'
  }
  const productUrl = productPage(product.url)
  const row = await prisma.purchaseItem.create({
    data: {
      userId,
      brandName: product.brand,
      productName: product.name,
      category: product.category,
      color: product.color,
      price: product.price,
      source: RECOMMEND_SOURCE,
      productUrl,
      inWardrobe: true,
    },
    select: { id: true },
  })
  if (productUrl) after(() => attachPhoto(row.id, productUrl))
  return 'added'
}

// "샀어요"로 만든 옷만 지운다. 캡처로 올렸던 옷은 그대로 둔다.
export async function removeBought(userId: string, product: BoughtProduct): Promise<boolean> {
  const where = { userId, source: RECOMMEND_SOURCE, brandName: product.brand, productName: product.name }
  const rows = await prisma.purchaseItem.findMany({ where, select: { id: true } })
  for (const { id } of rows) {
    await prisma.purchaseItem.deleteMany({ where: { id, userId } })
    await deletePurchasePhotos(id).catch((error) => console.error('옷 사진 삭제 실패', (error as Error).message))
  }
  return rows.length > 0
}

import { prisma } from '@/lib/prisma'
import { parseList, photoLabel, type OutfitItem } from '@/lib/outfitTypes'
import { purchaseView, searchLink, searchQuery } from '@/lib/productLink'
import { guessSlot, toSlot, type OutfitSet, type WardrobeCloth } from '@/lib/wardrobeTypes'

// 옷장에서 고른 옷으로만 된 코디가 "내가 입는 세트"다. (캡처로 올린 코디와 구분)
export const isSet = (items: OutfitItem[]) => items.length > 0 && items.every((i) => i.clothKey)

// 사용자의 옷장: "내 옷장에 넣기"를 누른 구매내역 + 올린 코디 중 "가지고 있는 옷", 그리고 저장한 세트
// allPurchases: 옷장에 넣지 않은 구매내역까지
export async function loadWardrobe(userId: string, options: { allPurchases?: boolean } = {}) {
  const purchases = await prisma.purchaseItem.findMany({
    where: { userId, ...(!options.allPurchases && { inWardrobe: true }) },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
  const rows = await prisma.inspiration.findMany({
    where: { userId, kind: 'outfit' },
    orderBy: [{ favorite: 'desc' }, { createdAt: 'desc' }],
  })
  const all = rows.map((o) => ({ ...o, items: parseList<OutfitItem>(o.items) }))
  const uploaded = all.filter((o) => !isSet(o.items))

  const clothes: WardrobeCloth[] = [
    ...purchases.map((p) => ({
      key: `p:${p.id}`,
      brand: p.brandName,
      name: p.alias ?? p.productName,
      original: p.productName,
      category: p.category,
      slot: toSlot(p.slot) ?? guessSlot(p.category, p.productName),
      color: p.color,
      price: p.price,
      note: p.note,
      ...purchaseView(p),
    })),
    ...uploaded.flatMap((o) =>
      o.items.flatMap((i, n) => {
        if (!i.owned) return []
        const photo = parseList<string>(o.photos).findIndex((_, at) => photoLabel(at) === i.photo)
        return [
          {
            key: `o:${o.id}:${n}`,
            brand: i.brand,
            name: i.alias ?? i.description,
            original: i.description,
            category: i.slot,
            slot: toSlot(i.slot) ?? guessSlot(i.slot, i.description),
            color: null,
            price: null,
            note: null, // 코디 설명은 코디와 함께 따로 쓴다
            photoUrl: i.crop
              ? `/api/inspirations/photo?id=${o.id}&item=${n}&v=${encodeURIComponent(i.crop)}`
              : photo >= 0
                ? `/api/inspirations/photo?id=${o.id}&n=${photo}`
                : null,
            link: searchLink(searchQuery(i.brand, i.description)),
          },
        ]
      })
    ),
  ]

  const byKey = new Map(clothes.map((c) => [c.key, c]))
  const sets: OutfitSet[] = all
    .filter((o) => isSet(o.items))
    .map((o) => ({
      id: o.id,
      coreNo: o.coreNo ?? 0,
      coverUrl: o.cover ? `/api/wardrobe/covers?id=${o.id}&v=${encodeURIComponent(o.cover)}` : null,
      name: o.name,
      summary: o.summary,
      note: o.note,
      favorite: o.favorite,
      disliked: o.disliked,
      items: o.items.map((i) => {
        const key = i.clothKey ?? ''
        const cloth = byKey.get(key)
        return {
          key,
          // 옷을 다른 칸으로 옮겼으면 세트에도 바로 반영한다.
          slot: cloth?.slot ?? i.slot,
          name: cloth?.name ?? i.description,
          brand: cloth?.brand ?? i.brand,
          gone: !cloth, // 옷장에서 삭제됨
          photoUrl: cloth?.photoUrl ?? null,
        }
      }),
    }))

  return { clothes, uploaded, sets }
}

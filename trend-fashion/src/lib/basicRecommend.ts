import { isKream, musinsaLink, searchLink } from '@/lib/productLink'
import type { Cloth, Gender, NeedView, OutfitView, ProductPick } from '@/lib/outfitView'
import type { MatchItem } from '@/lib/productMatch'
import type { BannedOutfit } from '@/lib/taste'
import { findColors, findFits, productKey } from '@/lib/tasteTypes'
import { coreLabel, fullName, sameKeys, type OutfitSet, type WardrobeCloth, type WardrobeSlot } from '@/lib/wardrobeTypes'

// AI 없이 정해 둔 규칙으로 추천한다. (API 키와 사용 한도가 필요 없다)
// 옷장의 옷을 계절·색·내 취향 점수·저장한 CORE를 보고 조합하고, 새 제품은 모아 둔 목록에서 고른다.
// DB나 인터넷을 부르지 않는다. 필요한 것은 모두 받아서 쓴다.

export type BasicInput = {
  wardrobe: WardrobeCloth[] // 코디에 쓸 내 옷. 비어 있으면 새 제품만으로 만든다
  explicit: Set<string> // 사용자가 직접 고른 옷 (계절에 안 맞아 보여도 쓴다)
  picked: OutfitSet[] // 고른 CORE
  sets: OutfitSet[] // 저장한 코디 전체 (싫어하는 것도 포함)
  season: string
  gender: Gender
  catalog: MatchItem[] // 모아 둔 새 제품
  brandItems: MatchItem[] // 고른 브랜드의 제품
  brandNames: string[]
  channels: string[] // 고른 유튜버
  ownedBrands: string[]
  taste: {
    hiddenProducts: Set<string>
    bannedOutfits: BannedOutfit[]
    productScore: (p: { brand: string; name: string; price: number | null }) => number
  } | null
  random?: () => number
}

export type BasicResult = {
  summary: string
  keywords: string[]
  outfits: OutfitView[]
  gaps: (NeedView & { reason: string; pairsWith: string[] })[]
}

const LOOKS = 4
const PER_SLOT = 12 // 조합이 너무 많아지지 않게 칸마다 이만큼만 쓴다
const PICKS = 3

type Slot = '상의' | '하의' | '신발' | '아우터' | '원피스'

// ---- 계절

const OFF_SEASON: Record<string, RegExp> = {
  summer: /패딩|기모|코트|플리스|무스탕|머플러|장갑|비니|후드|니트|맨투맨|스웨터|스웨트|부츠(?!\s*컷)|가디건|카디건|캐시미어|(?<![가-힣])울(?![가-힣])|\b(wool|cashmere|cardigan|padded|fleece|coat|hoodie|knit|sweater|sweat\w*|boots(?!\s*cut))\b/i,
  winter: /반바지|쇼츠|숏\s*팬츠|반팔|샌들|슬리퍼|린넨|\b(shorts|sandals?|linen)\b/i,
  spring: /패딩|기모|무스탕|반바지|반팔|샌들|\bpadded\b/i,
  fall: /패딩|반바지|반팔|샌들|린넨|\bpadded\b/i,
}
// 여름용이라고 적힌 옷은 여름에 쓴다. (반팔 니트, 반팔 후드 같은 것)
const SUMMER_OK = /반팔|반소매|숏\s*슬리브|short\s*sleeve|린넨|\blinen\b/i
const inSeason = (name: string, season: string) => (season === 'summer' && SUMMER_OK.test(name)) || !OFF_SEASON[season]?.test(name)
const wantsOuter = (season: string) => season !== 'summer'

// ---- 색

// 어느 색과도 무난한 색
const NEUTRAL = new Set(['블랙', '화이트', '아이보리', '그레이', '차콜', '네이비', '베이지', '인디고'])
// 특히 잘 어울리는 짝
const PAIRS = [
  ['네이비', '베이지'],
  ['네이비', '화이트'],
  ['블랙', '그레이'],
  ['블랙', '화이트'],
  ['브라운', '아이보리'],
  ['브라운', '인디고'],
  ['브라운', '베이지'],
  ['카키', '블랙'],
  ['카키', '아이보리'],
  ['블루', '화이트'],
  ['인디고', '화이트'],
  ['그레이', '네이비'],
  ['버건디', '그레이'],
]
const pairs = (a: string, b: string) => PAIRS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))

const colorsOf = (c: WardrobeCloth) => {
  const given = findColors(c.color)
  return given.length ? given : findColors(fullName(c))
}
const mainColor = (c: WardrobeCloth) => colorsOf(c)[0] ?? null

// 색 조합 점수와 그 이유
function colorScore(colors: string[]): { score: number; note: string } {
  const unique = [...new Set(colors)]
  if (unique.length === 0) return { score: 0, note: '색 정보가 적어 옷의 종류를 맞춰 골랐어요.' }
  const points = unique.filter((c) => !NEUTRAL.has(c))
  let score = points.length === 0 ? 2 : points.length === 1 ? 2.5 : -2 * (points.length - 1)
  let pair = ''
  for (let a = 0; a < unique.length; a++) {
    for (let b = a + 1; b < unique.length; b++) {
      if (!pairs(unique[a], unique[b])) continue
      score += 1
      pair ||= `${unique[a]}·${unique[b]}`
    }
  }
  if (unique.length > 3) score -= unique.length - 3
  const note =
    unique.length === 1
      ? `${unique[0]} 한 가지 색으로 맞췄어요.`
      : pair
        ? `${pair}처럼 잘 어울리는 색을 함께 썼어요.`
        : points.length === 1
          ? `무난한 색에 포인트 색(${points[0]})을 하나 뒀어요.`
          : points.length === 0
            ? `${unique.join('·')}의 차분한 색끼리 맞췄어요.`
            : `${unique.join('·')} 색을 섞은 조합이에요.`
  return { score, note }
}

// 이 색들에 더하기 좋은 색
function colorsToAdd(colors: string[]): string[] {
  const hasPoint = colors.some((c) => !NEUTRAL.has(c))
  const partners = colors.flatMap((c) => PAIRS.flatMap(([a, b]) => (a === c ? [b] : b === c ? [a] : [])))
  return [...new Set([...partners.filter((c) => !hasPoint || NEUTRAL.has(c)), '블랙', '그레이'])]
}

// ---- 새 제품

type Wanted = { category: string; colors: string[]; outfitColors: string[] }

function productFits(p: MatchItem, w: Wanted): number | null {
  const named = findColors(p.name)
  if (named.length === 0) return 0 // 색을 모르면 맞는지 알 수 없다
  const { score } = colorScore([...w.outfitColors, named[0]])
  if (w.outfitColors.length > 0 && score < 0) return null
  return w.colors.includes(named[0]) ? 3 : score > 0 ? 1 : 0
}

function chooser(input: BasicInput, random: () => number) {
  const used = new Set<string>() // 한 번 보여준 제품은 다른 자리에 다시 쓰지 않는다
  const owned = new Set(input.ownedBrands.map((b) => b.toLowerCase()))

  function pickFrom(list: MatchItem[], w: Wanted, max: number, mine: boolean): ProductPick[] {
    const ranked = list
      .filter((p) => p.category === w.category && !used.has(productKey(p)) && !input.taste?.hiddenProducts.has(productKey(p)) && inSeason(p.name, input.season))
      .flatMap((p) => {
        const fit = productFits(p, w)
        if (fit === null) return []
        const taste = Math.max(-6, Math.min(6, (input.taste?.productScore(p) ?? 0) / 2))
        const channel = input.channels.includes(p.video.channelTitle) ? 4 : 0
        const fresh = owned.has(p.brand.toLowerCase()) ? 0 : 0.5
        return [{ p, score: fit + taste + channel + fresh + random() * 2 }]
      })
      .sort((a, b) => b.score - a.score)

    const out: ProductPick[] = []
    const brands = new Set<string>()
    for (const { p } of ranked) {
      if (out.length >= max) break
      if (!mine && brands.has(p.brand.toLowerCase())) continue
      brands.add(p.brand.toLowerCase())
      used.add(productKey(p))
      const color = findColors(p.name)[0]
      out.push({
        id: p.id,
        brand: p.brand,
        name: p.name,
        price: p.price,
        url: p.url,
        brandUrl: searchLink(p.brand, /(^|\.)musinsa\.com\//.test(p.url) ? 'musinsa' : undefined).url,
        newBrand: !owned.has(p.brand.toLowerCase()),
        ...(mine && { mine: true }),
        ...(!mine && isKream(p.url) && { kream: true }),
        why:
          (input.channels.includes(p.video.channelTitle) ? `고른 유튜버 ${p.video.channelTitle}가 소개한 제품이에요. ` : '') +
          (color ? `상품명의 ${color} 색을 보고 골랐어요.` : '상품명만으로는 색을 알 수 없어요. 상품 화면에서 확인해 주세요.'),
        video: {
          title: p.video.title,
          channel: p.video.channelTitle,
          url: p.site ?? `https://www.youtube.com/watch?v=${p.video.id}`,
        },
      })
    }
    return out
  }

  return (w: Wanted): NeedView => {
    const mine = input.brandNames.length > 0 ? pickFrom(input.brandItems, w, 2, true) : []
    const mineNames = new Set(input.brandItems.map((p) => p.brand.toLowerCase()))
    const others = pickFrom(
      input.catalog.filter((p) => !mineNames.has(p.brand.toLowerCase())),
      w,
      input.brandNames.length > 0 ? 2 : PICKS,
      false
    )
    const products = [...mine, ...others]
    // 보여주는 제품의 색에 맞춰 이름을 붙인다. 첫 제품의 색을 모르면 색을 붙이지 않는다.
    const color = products.length > 0 ? findColors(products[0].name)[0] : w.colors[0]
    return {
      item: `${color ? `${color} ` : ''}${w.category}`,
      category: w.category,
      ...(color && { color }),
      products,
      ...(input.brandNames.length > 0 && { myBrands: input.brandNames }),
      link: musinsaLink(`${color ?? ''} ${w.category}`.trim(), input.gender),
    }
  }
}

// ---- 코디 만들기

type Combo = {
  clothes: WardrobeCloth[]
  missing: Slot[] // 새 제품으로 채울 자리
  score: number
  base?: string
}

const cloth = ({ key, brand, name, photoUrl, link }: WardrobeCloth): Cloth => ({ key, brand, name, photoUrl, link })

export function basicRecommend(input: BasicInput): BasicResult {
  const random = input.random ?? Math.random
  const choose = chooser(input, random)

  const usable = input.wardrobe.filter((c) => input.explicit.has(c.key) || inSeason(fullName(c), input.season))
  const liveKeys = (s: OutfitSet) => s.items.filter((i) => !i.gone).map((i) => i.key)
  const good = input.sets.filter((s) => !s.disliked)
  const disliked = input.sets.filter((s) => s.disliked)
  const together = new Map<string, number>() // 저장한 CORE에서 함께 입은 옷
  for (const s of good) {
    const keys = liveKeys(s).sort()
    for (let a = 0; a < keys.length; a++) {
      for (let b = a + 1; b < keys.length; b++) {
        const k = `${keys[a]}|${keys[b]}`
        together.set(k, (together.get(k) ?? 0) + (s.favorite ? 2 : 1))
      }
    }
  }
  const tasteOf = (c: WardrobeCloth) =>
    Math.max(-5, Math.min(5, (input.taste?.productScore({ brand: c.brand ?? '', name: fullName(c), price: c.price }) ?? 0) / 3))

  function score(clothes: WardrobeCloth[]): number {
    const colors = clothes.flatMap((c) => mainColor(c) ?? [])
    let total = colorScore(colors).score + clothes.reduce((sum, c) => sum + tasteOf(c), 0) / Math.max(1, clothes.length)
    const keys = clothes.map((c) => c.key).sort()
    for (let a = 0; a < keys.length; a++) {
      for (let b = a + 1; b < keys.length; b++) total += Math.min(3, together.get(`${keys[a]}|${keys[b]}`) ?? 0) * 0.7
    }
    // 위아래 중 한쪽만 크거나 짧으면 균형이 잡힌다.
    const fits = clothes.flatMap((c) => findFits(fullName(c)))
    if (fits.includes('크롭') && fits.includes('와이드')) total += 1
    return total
  }

  const banned = (clothes: WardrobeCloth[]) => {
    const keys = clothes.map((c) => c.key)
    return (
      disliked.some((s) => sameKeys(liveKeys(s), keys)) ||
      (input.taste?.bannedOutfits.some((b) => b.adds.length === 0 && b.items.length > 0 && sameKeys(b.items, keys)) ?? false)
    )
  }

  const of = (slot: WardrobeSlot) =>
    usable
      .filter((c) => c.slot === slot)
      .map((c) => ({ c, s: tasteOf(c) + random() }))
      .sort((a, b) => b.s - a.s)
      .slice(0, PER_SLOT)
      .map(({ c }) => c)

  // 내 옷으로 만들 수 있는 조합
  const combos: Combo[] = []
  const slots: Slot[] = ['상의', '하의', '신발', ...(wantsOuter(input.season) ? (['아우터'] as Slot[]) : [])]
  if (usable.length > 0) {
    const bases: { clothes: WardrobeCloth[]; missing: Slot[] }[] = []
    const or = (list: WardrobeCloth[]) => (list.length ? list : [null])
    for (const top of or(of('상의'))) {
      for (const bottom of or(of('하의'))) {
        bases.push({
          clothes: [top, bottom].flatMap((c) => c ?? []),
          missing: [...(top ? [] : (['상의'] as Slot[])), ...(bottom ? [] : (['하의'] as Slot[]))],
        })
      }
    }
    for (const dress of of('원피스')) bases.push({ clothes: [dress], missing: [] })
    for (const base of bases) {
      for (const shoes of or(of('신발'))) {
        for (const outer of wantsOuter(input.season) ? or(of('아우터')) : [null]) {
          const clothes = [outer, ...base.clothes, shoes].flatMap((c) => c ?? [])
          if (clothes.length === 0 || banned(clothes)) continue
          const missing: Slot[] = [
            ...base.missing,
            ...(shoes ? [] : (['신발'] as Slot[])),
            ...(wantsOuter(input.season) && !outer && input.season !== 'spring' ? (['아우터'] as Slot[]) : []),
          ]
          combos.push({ clothes, missing, score: score(clothes) - missing.length * 1.5 })
        }
      }
    }
  }

  // 고른 CORE: 그대로 한 번, 그리고 한 자리를 새 제품으로 바꿔 본다.
  const fromCore: Combo[] = []
  const byKey = new Map(input.wardrobe.map((c) => [c.key, c]))
  for (const set of input.picked) {
    const clothes = liveKeys(set).flatMap((k) => byKey.get(k) ?? [])
    if (clothes.length === 0) continue
    fromCore.push({ clothes, missing: [], score: 100 + random() })
    for (const slot of slots) {
      if (!clothes.some((c) => c.slot === slot)) continue
      const kept = clothes.filter((c) => c.slot !== slot)
      if (kept.length === 0) continue
      fromCore.push({ clothes: kept, missing: [slot], score: score(kept) + random() * 2, base: `${coreLabel(set.coreNo)} · ${slot} 바꿈` })
    }
  }

  // 점수가 높은 것부터, 같은 옷이 반복되지 않게 고른다.
  function select(pool: Combo[], count: number, chosen: Combo[] = []): Combo[] {
    const left = [...pool]
    while (chosen.length < count && left.length > 0) {
      let best = 0
      let bestScore = -Infinity
      for (let i = 0; i < left.length; i++) {
        const c = left[i]
        // 이미 여러 번 나온 옷일수록 크게 깎는다.
        const overlap = c.clothes.reduce((sum, x) => {
          const times = chosen.filter((o) => o.clothes.some((y) => y.key === x.key)).length
          return sum + times * (times + 1)
        }, 0)
        const s = c.score - overlap * 1.2 + random()
        if (s > bestScore) {
          best = i
          bestScore = s
        }
      }
      const [next] = left.splice(best, 1)
      const keys = next.clothes.map((c) => c.key)
      const dup = chosen.some((o) => sameKeys(o.clothes.map((c) => c.key), keys) && o.missing.join() === next.missing.join())
      if (!dup) chosen.push(next)
    }
    return chosen
  }

  let chosen: Combo[]
  if (fromCore.length > 0) {
    const originals = fromCore.filter((c) => !c.base)
    chosen = select(fromCore.filter((c) => c.base), Math.max(LOOKS, input.picked.length + 1), originals.slice(0, LOOKS))
    // 고른 옷이 CORE 밖에도 있으면 새 조합도 하나 보여준다.
    const mixed = combos.filter((c) => c.clothes.some((x) => input.explicit.has(x.key)))
    if (mixed.length > 0) chosen = select(mixed, chosen.length + 1, chosen)
  } else if (combos.length > 0) {
    chosen = select(combos, LOOKS)
  } else {
    // 내 옷이 없으면 새 제품만으로 만든다.
    chosen = Array.from({ length: LOOKS - 1 }, () => ({ clothes: [], missing: slots, score: 0 }))
  }

  const outfits = chosen.flatMap((combo): OutfitView[] => {
    const colors = combo.clothes.flatMap((c) => mainColor(c) ?? [])
    const adds: NeedView[] = []
    for (const slot of combo.missing) {
      const have = [...colors, ...adds.flatMap((a) => a.color ?? [])]
      const need = choose({ category: slot, colors: colorsToAdd(have), outfitColors: have })
      adds.push(need)
    }
    if (combo.clothes.length === 0 && adds.every((a) => a.products.length === 0)) return []
    const all = [...colors, ...adds.flatMap((a) => a.color ?? [])]
    const accCategory = random() < 0.5 ? '가방' : '액세서리'
    const acc = choose({ category: accCategory, colors: colorsToAdd(all), outfitColors: all })
    const names = [...combo.clothes.map((c) => c.name), ...adds.map((a) => a.products[0]?.name ?? a.item)]
    const main = combo.clothes.find((c) => c.slot === '상의' || c.slot === '원피스') ?? combo.clothes[0]
    const lead = main?.name ?? adds[0]?.products[0]?.name ?? '새 조합'
    const short = lead.length > 22 ? `${lead.slice(0, 22)}…` : lead
    const same = good.find((s) => sameKeys(liveKeys(s), combo.clothes.map((c) => c.key)))
    return [
      {
        title: `${[...new Set(all)].slice(0, 3).join('·') || '기본'} 코디 · ${short}`,
        tip: `${colorScore(all).note} 구성: ${names.join(' + ')}`,
        items: combo.clothes.map(cloth),
        adds,
        accs: acc.products.length ? [acc] : [],
        ...(same && adds.length === 0 && { core: coreLabel(same.coreNo) }),
        ...(combo.base && { base: combo.base }),
        styles: [],
      },
    ]
  })

  // 옷장에 부족한 것: 아예 없거나 하나뿐인 종류
  const gaps: BasicResult['gaps'] = []
  if (input.wardrobe.length > 0) {
    const kinds = [...slots, '가방' as const].map((slot) => ({ slot, have: input.wardrobe.filter((c) => c.slot === slot).length }))
    for (const { slot, have } of kinds.filter((k) => k.have < 2).sort((a, b) => a.have - b.have)) {
      if (gaps.length >= 2) break
      const colors = input.wardrobe.flatMap((c) => mainColor(c) ?? [])
      const need = choose({ category: slot, colors: colorsToAdd(colors), outfitColors: [] })
      if (need.products.length === 0) continue
      gaps.push({
        ...need,
        reason: have === 0 ? `이번에 본 옷에는 ${slot} 종류가 없어요.` : `이번에 본 옷에는 ${slot} 종류가 하나뿐이에요.`,
        pairsWith: input.wardrobe.filter((c) => c.slot !== slot).slice(0, 3).map((c) => c.name),
      })
    }
  }

  const count = new Map<string, number>()
  for (const c of input.wardrobe) for (const color of colorsOf(c).slice(0, 1)) count.set(color, (count.get(color) ?? 0) + 1)
  const keywords = [...count].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c]) => c)
  const summary =
    (input.wardrobe.length > 0
      ? `AI 없이 규칙으로 조합했어요. 옷 ${input.wardrobe.length}벌의 계절·색, 저장한 CORE, 좋아요·싫어요 점수를 봤어요.` +
        (keywords.length ? ` 많이 가진 색: ${keywords.join(', ')}.` : '')
      : 'AI 없이 규칙으로 골랐어요. 내 옷이 없어 모아 둔 새 제품의 색과 취향 점수만 보고 조합했어요.')

  return { summary, keywords, outfits, gaps }
}

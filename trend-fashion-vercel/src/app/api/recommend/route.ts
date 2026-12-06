import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { analyzeStyle, type AddItem } from '@/lib/styleAnalysis'
import { loadWardrobe } from '@/lib/wardrobe'
import { MAX_PICKED_ACCOUNTS, MAX_PICKED_CLOTHES, MAX_PICKED_SETS, coreLabel, missingSlots, sameKeys } from '@/lib/wardrobeTypes'
import { getWornStyle } from '@/lib/wornStyle'
import { loadTaste } from '@/lib/taste'
import { applyComment } from '@/lib/brandComment'
import { brandProducts } from '@/lib/brands'
import { MAX_PICKED_BRANDS, brandKey } from '@/lib/brandTypes'
import { kreamIdeas } from '@/lib/kreamIdeas'
import { basicRecommend } from '@/lib/basicRecommend'
import { isKream, musinsaLink } from '@/lib/productLink'
import { ACC, getCatalog, type CatalogItem } from '@/lib/productCatalog'
import { matchProducts, type MatchItem } from '@/lib/productMatch'
import { GENDERS, seasonLabel, type Cloth, type Gender, type NeedView, type OutfitView, type ProductPick } from '@/lib/outfitView'
import { searchTrendVideos } from '@/lib/youtube'
import { GeminiError } from '@/lib/gemini'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

const MAX_SETS = 20
const MAX_UPLOADS = 12
const MAX_ACCOUNTS = 10
const BRAND_EXAMPLES = 14 // AI에게 보여줄 고른 브랜드의 제품 예 (종류마다)

// sets(고른 코디)·accounts(고른 유튜브·인스타)·brands(고른 브랜드)의 id와 clothes(고른 옷)의 key를 콤마로 받는다.
// 고른 것만 보고 추천한다. 계정이나 브랜드만 골랐으면 새 제품만으로 만들고, 아무것도 안 골랐으면 등록한 것을 전부 본다.
// → 코디와 새 아이템(Gemini) → 실제 제품 → 참고 영상
// 종류마다 브랜드가 골고루 섞이게 몇 개씩
function brandExamples(items: MatchItem[]): MatchItem[] {
  const kinds = new Map<string, MatchItem[]>()
  for (const i of items) kinds.set(i.category, [...(kinds.get(i.category) ?? []), i])
  return [...kinds.values()].flatMap((list) => {
    const step = Math.max(1, list.length / BRAND_EXAMPLES)
    return Array.from({ length: Math.min(list.length, BRAND_EXAMPLES) }, (_, n) => list[Math.floor(n * step)])
  })
}

async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  const season = request.nextUrl.searchParams.get('season') ?? 'winter'
  const gender: Gender = request.nextUrl.searchParams.get('gender') === 'women' ? 'women' : 'men'

  if (!userId) {
    return Response.json({ error: 'userId query param is required' }, { status: 400 })
  }
  // mode=basic: AI를 부르지 않고 정해 둔 규칙으로 추천한다.
  const basic = request.nextUrl.searchParams.get('mode') === 'basic'

  const idsOf = (name: string) => [...new Set((request.nextUrl.searchParams.get(name) ?? '').split(',').filter(Boolean))]
  const pickedIds = idsOf('sets')
  const accountIds = idsOf('accounts')
  const clothKeys = idsOf('clothes')
  const brandIds = idsOf('brands')
  const { clothes: closet, sets } = await loadWardrobe(userId)
  const { clothes: everything, uploaded } = await loadWardrobe(userId, { allPurchases: true })
  const wornSets = sets.filter((s) => !s.disliked && s.items.some((i) => !i.gone))
  const picked = pickedIds.flatMap((id) => wornSets.find((s) => s.id === id) ?? [])

  if (pickedIds.length > MAX_PICKED_SETS) {
    return Response.json({ error: `코디는 한 번에 ${MAX_PICKED_SETS}세트까지 고를 수 있어요.` }, { status: 400 })
  }
  if (picked.length !== pickedIds.length) {
    return Response.json({ error: '고른 코디 중에 삭제된 것이 있어요. 다시 골라 주세요.' }, { status: 400 })
  }
  if (accountIds.length > MAX_PICKED_ACCOUNTS) {
    return Response.json({ error: `유튜브·인스타는 한 번에 ${MAX_PICKED_ACCOUNTS}개까지 고를 수 있어요.` }, { status: 400 })
  }
  const pickedAccounts = await prisma.inspiration.findMany({
    where: { userId, kind: { not: 'outfit' }, id: { in: accountIds } },
    select: { kind: true, name: true, summary: true },
  })
  if (pickedAccounts.length !== accountIds.length) {
    return Response.json({ error: '고른 유튜브·인스타 중에 삭제된 것이 있어요. 다시 골라 주세요.' }, { status: 400 })
  }
  if (clothKeys.length > MAX_PICKED_CLOTHES) {
    return Response.json({ error: `옷은 한 번에 ${MAX_PICKED_CLOTHES}벌까지 고를 수 있어요.` }, { status: 400 })
  }
  if (!clothKeys.every((k) => closet.some((c) => c.key === k))) {
    return Response.json({ error: '고른 옷 중에 옷장에서 빠진 것이 있어요. 다시 골라 주세요.' }, { status: 400 })
  }
  if (brandIds.length > MAX_PICKED_BRANDS) {
    return Response.json({ error: `브랜드는 한 번에 ${MAX_PICKED_BRANDS}개까지 고를 수 있어요.` }, { status: 400 })
  }
  const pickedBrands = await prisma.brand.findMany({
    where: { id: { in: brandIds }, savedBy: { some: { userId } } },
    select: { id: true, name: true, savedBy: { where: { userId }, select: { comment: true } } },
  })
  const brandComments = pickedBrands.flatMap((b) => {
    const comment = b.savedBy[0]?.comment
    return comment ? [{ name: b.name, comment }] : []
  })
  if (pickedBrands.length !== brandIds.length) {
    return Response.json({ error: '고른 브랜드 중에 삭제된 것이 있어요. 다시 골라 주세요.' }, { status: 400 })
  }
  const all = picked.length === 0 && pickedAccounts.length === 0 && clothKeys.length === 0 && pickedBrands.length === 0
  const usedSets = all ? wornSets.slice(0, MAX_SETS) : picked
  const pickedKeys = new Set([...picked.flatMap((s) => s.items.map((i) => i.key)), ...clothKeys])
  const wardrobe = all ? everything : closet.filter((c) => pickedKeys.has(c.key))
  const allBrandItems = pickedBrands.length > 0 ? await brandProducts(pickedBrands, gender) : []
  // 코멘트를 쓴 브랜드는 코멘트에 맞는 제품만 남긴다.
  const brandItems = (
    await Promise.all(
      pickedBrands.map((b) => {
        const items = allBrandItems.filter((i) => brandKey(i.brand) === brandKey(b.name))
        const comment = brandComments.find((c) => c.name === b.name)?.comment
        return comment && !basic ? applyComment(b.name, comment, items) : items
      })
    )
  ).flat()
  if (wardrobe.length === 0 && pickedAccounts.length === 0 && pickedBrands.length > 0 && brandItems.length === 0) {
    if (allBrandItems.length > 0) {
      return Response.json({ error: '고른 브랜드에서 코멘트에 맞는 제품을 찾지 못했어요. 코멘트를 바꿔 보세요.' }, { status: 400 })
    }
    return Response.json(
      { error: '고른 브랜드의 제품을 아직 모으지 못했어요. REFERENCE의 BRAND에서 홈페이지 주소를 넣거나 다시 모아 주세요.' },
      { status: 400 }
    )
  }
  if (wardrobe.length === 0 && pickedAccounts.length === 0 && pickedBrands.length === 0) {
    return Response.json(
      { error: '가진 옷이 아직 없어요. 구매내역을 올리거나, 올린 코디에서 "내 옷장에 넣기"를 눌러 주세요.' },
      { status: 400 }
    )
  }

  try {
    if (basic) {
      // 모아 둔 제품만 읽는다. 새로 모으려면 AI가 필요해서 여기서는 모으지 않는다.
      const rows = await prisma.catalogProduct.findMany({
        where: { video: { gender } },
        include: { video: true },
        orderBy: { video: { publishedAt: 'desc' } },
      })
      const seasonal = rows.filter((r) => r.video.season === season || r.video.season === ACC)
      const catalog = seasonal.length >= 100 ? seasonal : rows // 그 계절 목록이 거의 없으면 전부에서 고른다
      const taste = await loadTaste(userId).catch((error) => {
        console.error('취향 불러오기 실패:', (error as Error).message)
        return null
      })
      const made = basicRecommend({
        wardrobe,
        explicit: pickedKeys,
        picked,
        sets,
        season,
        gender,
        catalog,
        brandItems,
        brandNames: pickedBrands.map((b) => b.name),
        channels: pickedAccounts.filter((a) => a.kind === 'youtube').map((a) => a.name),
        ownedBrands: [...new Set(everything.flatMap((w) => w.brand ?? []))],
        taste,
      })
      if (made.outfits.length === 0) {
        return Response.json({ error: '조합할 옷이나 모아 둔 제품이 부족해요. 옷장에 옷을 더 넣거나 AI 추천을 받아 주세요.' }, { status: 400 })
      }
      const run = await prisma.recommendRun.create({ data: { userId, outfits: made.outfits.length }, select: { id: true } })
      const notes = [
        brandComments.length > 0 && '브랜드에 쓴 코멘트',
        pickedAccounts.length > 0 && '고른 유튜버·인스타의 분위기',
      ].filter(Boolean)
      return Response.json({
        style: { ...made, outfits: made.outfits.map((o) => ({ ...o, runId: run.id })), queries: [] },
        groups: [],
        catalogCount: catalog.length,
        productNotice: notes.length ? `AI 없이 추천할 때 반영하지 못하는 것: ${notes.join(', ')}` : null,
        basis: {
          basic: true,
          mode: all ? 'all' : 'picked',
          setNames: usedSets.map((s) => s.name),
          youtube: 0,
          instagram: 0,
          uploads: 0,
          accountNames: pickedAccounts.filter((a) => a.kind === 'youtube').map((a) => a.name),
          clothes: clothKeys.length,
          brandNames: pickedBrands.map((b) => b.name),
          reactions: taste?.text ? taste.count : 0,
        },
        items: wardrobe.map((i) => ({ id: i.key, brandName: i.brand, productName: i.name, category: i.category, color: i.color })),
      })
    }

    // 새로 추천할 실제 제품 목록. 실패해도 취향 분석은 보여준다.
    const ready = (list: string) =>
      getCatalog(gender, list).catch((error): CatalogItem[] => {
        console.error('제품 목록을 준비하지 못했어요:', (error as Error).message)
        return []
      })
    const catalogJob = ready(season).then(async (clothes) => {
      const ids = new Set(clothes.map((c) => c.id))
      return [...clothes, ...(await ready(ACC)).filter((c) => !ids.has(c.id))]
    })

    const accounts = all
      ? await prisma.inspiration.findMany({
          where: { userId, kind: { not: 'outfit' } },
          orderBy: { createdAt: 'desc' },
          take: MAX_ACCOUNTS,
          select: { kind: true, name: true, summary: true },
        })
      : pickedAccounts
    // 저장한 세트로 정리한 평소 스타일. 실패해도 세트 자체는 넘긴다.
    const wornStyle = all
      ? await getWornStyle(userId, sets, closet).catch((error) => {
          console.error('입는 스타일 정리 실패:', (error as Error).message)
          return null
        })
      : null
    const uploads = all ? uploaded.slice(0, MAX_UPLOADS) : []

    // 추천에 누른 반응으로 쌓인 취향. 실패해도 추천은 계속한다.
    const taste = await loadTaste(userId).catch((error) => {
      console.error('취향 불러오기 실패:', (error as Error).message)
      return null
    })

    const analysis = await analyzeStyle(wardrobe, {
      season,
      gender: GENDERS.find((g) => g.key === gender)?.label ?? '',
      sets: [...usedSets, ...sets.filter((s) => s.disliked)],
      missing: missingSlots(usedSets),
      owned: everything,
      picked: all ? undefined : pickedAccounts,
      taste: taste ?? undefined,
      brands: pickedBrands.length > 0 ? { names: pickedBrands.map((b) => b.name), products: brandExamples(brandItems), comments: brandComments } : undefined,
      all: all ? { wornStyle, accounts, uploads } : undefined,
    })

    // 코디마다 더할 새 아이템 + 옷장에 부족한 아이템에 맞는 실제 제품을 찾는다.
    const catalog = await catalogJob
    const needs = [
      ...analysis.outfits.flatMap((o) =>
        [...o.adds, ...o.accs].map((a) => ({
          ...a,
          forWhat: `"${o.title}" 코디에서 ${
            [...o.items.map((n) => wardrobe[n].name), ...(o.items.length ? [] : o.adds.filter((x) => x !== a).map((x) => x.item))].join(', ')
          }와 함께 입기`,
        }))
      ),
      ...analysis.gaps.map((g) => ({ ...g, forWhat: g.reason })),
    ]
    const mineKeys = new Set(pickedBrands.map((b) => brandKey(b.name)))
    let mine: ProductPick[][] = []
    let found: ProductPick[][] = []
    let kream: ProductPick[][] = []
    let productNotice: string | null = catalog.length === 0 ? '새 제품 목록을 불러오지 못했어요. 잠시 후 다시 추천을 받아 주세요.' : null
    {
      const options = {
        taste:
          `${analysis.summary} (${analysis.keywords.join(', ')})` +
          (wornStyle ? `\n평소 입는 스타일: ${wornStyle.summary} ${wornStyle.habits.join(' ')}` : '') +
          pickedAccounts.map((a) => `\n고른 ${a.kind === 'youtube' ? '유튜버' : '인스타'} ${a.name}의 스타일: ${a.summary}`).join('') +
          (taste?.text ? `\n추천에 누른 반응으로 알게 된 취향:\n${taste.text}` : ''),
        ownedBrands: [...new Set(everything.flatMap((w) => w.brand ?? []))],
        season: seasonLabel(season),
        hidden: taste?.hiddenProducts,
        score: taste?.productScore,
        channels: pickedAccounts.filter((a) => a.kind === 'youtube').map((a) => a.name),
      }
      // 고른 브랜드 안에서 찾기와 그 밖에서 찾기를 나눠서 한다. 하나가 실패해도 나머지는 보여준다.
      const [inBrand, outside, ideas] = await Promise.allSettled([
        mineKeys.size > 0 ? matchProducts(needs, brandItems, { ...options, max: 2, inBrand: true }) : Promise.resolve([]),
        matchProducts(needs, catalog.filter((c) => !mineKeys.has(brandKey(c.brand))), { ...options, max: mineKeys.size > 0 ? 2 : 3 }),
        kreamIdeas(needs, { ...options, gender: GENDERS.find((g) => g.key === gender)?.label ?? '' }),
      ])
      if (ideas.status === 'fulfilled') kream = ideas.value
      else console.error('크림 후보 고르기 실패:', (ideas.reason as Error).message)
      if (inBrand.status === 'fulfilled') mine = inBrand.value
      if (outside.status === 'fulfilled') found = outside.value
      for (const job of [inBrand, outside]) {
        if (job.status === 'fulfilled') continue
        console.error('제품 고르기 실패:', (job.reason as Error).message)
        productNotice = `AI 사용 한도나 혼잡 때문에 ${mineKeys.size === 0 ? '새' : job === inBrand ? '고른 브랜드의' : '다른 브랜드의'} 제품을 고르지 못했어요. 1분쯤 뒤에 다시 추천을 받아 주세요.`
      }
    }
    let at = 0
    const productsAt = (n: number) => [...(mine[n] ?? []).map((p) => ({ ...p, mine: true })), ...(found[n] ?? []).map((p) => (isKream(p.url) ? { ...p, kream: true } : p)), ...(kream[n] ?? [])]
    const needView = (n: AddItem): NeedView => ({
      item: n.item,
      category: n.category,
      ...(n.color && { color: n.color }),
      ...(n.fit && { fit: n.fit }),
      products: productsAt(at++), // needs와 같은 순서로 부른다
      ...(pickedBrands.length > 0 && { myBrands: pickedBrands.map((b) => b.name) }),
      link: musinsaLink(n.search, gender),
    })
    const pick = (n: number): Cloth => {
      const { key, brand, name, photoUrl, link } = wardrobe[n]
      return { key, brand, name, photoUrl, link }
    }
    // 저장한 CORE와 옷 구성이 같으면 그 번호를 붙인다.
    const coreOf = (items: number[]) => {
      const keys = items.map((n) => wardrobe[n].key)
      const same = wornSets.find((s) => sameKeys(s.items.filter((i) => !i.gone).map((i) => i.key), keys))
      return same && coreLabel(same.coreNo)
    }
    // 고른 CORE에서 무엇을 바꿨는지: "CORE:04 · 하의 바꿈". 절반 넘게 바뀌었거나 다른 옷과 섞였으면 새 조합이다.
    const baseOf = (o: { items: number[]; adds: AddItem[] }) => {
      const keys = o.items.map((n) => wardrobe[n].key)
      for (const s of picked) {
        const live = s.items.filter((i) => !i.gone)
        const kept = live.filter((i) => keys.includes(i.key))
        if (!keys.every((k) => live.some((i) => i.key === k)) || kept.length * 2 < live.length) continue
        const gone = [...new Set(live.filter((i) => !keys.includes(i.key)).map((i) => i.slot))]
        const added = [...new Set(o.adds.map((a) => a.category))]
        const list = (slots: string[], label: string) => (slots.length ? [`${slots.join('·')} ${label}`] : [])
        const changes = [
          ...list(gone.filter((x) => added.includes(x)), '바꿈'),
          ...list(added.filter((x) => !gone.includes(x)), '더함'),
          ...list(gone.filter((x) => !added.includes(x)), '뺌'),
        ]
        if (changes.length > 0) return `${coreLabel(s.coreNo)} · ${changes.join(', ')}`
      }
    }
    const run = await prisma.recommendRun.create({
      data: { userId, outfits: analysis.outfits.length },
      select: { id: true },
    })
    const outfits: OutfitView[] = analysis.outfits.map((o) => ({
      title: o.title,
      tip: o.tip,
      items: o.items.map(pick),
      adds: o.adds.map(needView),
      accs: o.accs.map(needView), // needs와 같은 순서 (adds 다음 accs)
      // 고른 것으로 짠 코디에 새 옷을 더했으면 CORE 그대로가 아니다.
      core: !all && o.adds.length > 0 ? undefined : coreOf(o.items),
      base: baseOf(o),
      styles: o.styles,
      ...(o.isTry && { isTry: true }),
      runId: run.id,
    }))
    const gaps = analysis.gaps.map((g) => ({
      ...needView(g),
      reason: g.reason,
      pairsWith: g.pairsWith.map((n) => wardrobe[n].name),
    }))
    const style = { ...analysis, outfits, gaps }

    // 영상은 참고용이라 실패해도 분석 결과는 보여준다.
    const seen = new Set<string>()
    const groups = []
    for (const query of analysis.queries) {
      let videos: Awaited<ReturnType<typeof searchTrendVideos>> = []
      try {
        videos = await searchTrendVideos(query, 4)
      } catch (err) {
        console.error('YouTube search failed', (err as Error).message)
      }
      const fresh = videos.filter((v) => !seen.has(v.id))
      fresh.forEach((v) => seen.add(v.id))
      groups.push({
        query,
        videos: fresh.map((v) => ({
          id: v.id,
          title: v.title,
          channelTitle: v.channelTitle,
          thumbnailUrl: v.thumbnailUrl,
          url: `https://www.youtube.com/watch?v=${v.id}`,
        })),
      })
    }

    return Response.json({
      style,
      groups,
      catalogCount: catalog.length,
      productNotice,
      basis: {
        mode: all ? 'all' : 'picked',
        setNames: usedSets.map((s) => s.name),
        youtube: accounts.filter((a) => a.kind === 'youtube').length,
        instagram: accounts.filter((a) => a.kind === 'instagram').length,
        uploads: uploads.length,
        accountNames: pickedAccounts.map((a) => a.name),
        clothes: clothKeys.length,
        brandNames: pickedBrands.map((b) => b.name),
        reactions: taste?.text ? taste.count : 0,
      },
      items: wardrobe.map((i) => ({ id: i.key, brandName: i.brand, productName: i.name, category: i.category, color: i.color })),
    })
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

export const GET = withUser(handleGET)

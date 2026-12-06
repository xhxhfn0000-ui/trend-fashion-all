import { currentUserId } from '@/lib/apiKeys'
import { prisma } from '@/lib/prisma'
import { geminiGenerateJson, parseJsonList } from '@/lib/gemini'
import { fetchVideoDetails, searchTrendVideos } from '@/lib/youtube'
import { seasonLabel, type Gender } from '@/lib/outfitView'
import { parseList } from '@/lib/outfitTypes'

// 유튜브 패션 영상 설명란에는 소개한 제품의 브랜드·상품명·구매 링크가 적혀 있다.
// 그 목록을 모아 두고, 새 제품과 새 브랜드를 추천할 때 쓴다. (쇼핑몰을 긁어오지 않는다)

export const CATEGORIES = ['아우터', '상의', '하의', '신발', '가방', '액세서리']

const SYNC_HOURS = 24
const DAY = 24 * 3600_000
const MAX_AGE_DAYS = 120 // 이보다 오래된 영상의 제품은 품절이 많다
const ACC_MAX_AGE_DAYS = 365 // 액세서리는 계절을 덜 타고 소개 영상도 적다
export const ACC = 'acc' // 계절과 상관없이 모으는 액세서리 목록 (season 자리에 쓴다)
const BRAND = 'brand' // 저장한 브랜드 이름으로 찾은 영상 (season 자리에 쓴다)
const MAX_BRAND_VIDEOS = 4
const maxAge = (season: string) => (season === ACC || season === BRAND ? ACC_MAX_AGE_DAYS : MAX_AGE_DAYS) * DAY
const KEEP_DAYS = 30 // 유튜브에서 받은 정보는 30일마다 새로 확인해야 한다
const MAX_VIDEOS = 10 // 한 번에 AI로 읽는 영상 수 (무료 한도가 모델마다 분당 15번)
const MAX_PER_CHANNEL = 2
const MIN_LINKS = 3 // 제품 목록이 있는 영상으로 볼 최소 링크 수

const NOT_SHOP =
  /(^|\.)(youtube\.com|youtu\.be|instagram\.com|facebook\.com|tiktok\.com|twitter\.com|x\.com|threads\.net|threads\.com|forms\.gle|google\.com|kakao\.com|linktr\.ee|litt\.ly|blog\.naver\.com|cafe\.naver\.com|discord\.gg|spotify\.com|epidemicsound\.com|artlist\.io)$/i

export type ShopLink = { start: number; end: number; url: string }

// 설명란의 구매 링크들. SNS·신청서 주소는 뺀다.
export function shopLinks(description: string): ShopLink[] {
  return [...description.matchAll(/https?:\/\/[^\s<>"'()[\]]+/g)].flatMap((m) => {
    const raw = m[0].replace(/[.,!?]+$/, '')
    try {
      const url = new URL(raw)
      if (NOT_SHOP.test(url.hostname)) return []
      return [{ start: m.index, end: m.index + raw.length, url: url.href }]
    } catch {
      return []
    }
  })
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

type Extracted = { brand: string; name: string; category: string; price: number | null; url: string }

// 설명란에서 제품을 읽는다. 링크는 번호로만 주고받아 AI가 주소를 지어낼 수 없고,
// 브랜드·상품명은 설명란에 실제로 적힌 것만 남긴다.
async function extractProducts(title: string, description: string): Promise<Extracted[]> {
  const links = shopLinks(description)
  let body = ''
  let at = 0
  links.forEach((l, i) => {
    body += `${description.slice(at, l.start)}[링크${i + 1}]`
    at = l.end
  })
  body += description.slice(at)

  const answer = await geminiGenerateJson(
    [
      {
        text:
          '아래는 한국 패션 유튜브 영상의 설명란입니다. 구매 링크가 걸린 옷·신발·가방·액세서리를 찾아 JSON으로만 답하세요.\n' +
          '{"products": [{"link": 1, "brand": "...", "name": "...", "category": "...", "price": null}]}\n' +
          '- link: 그 상품의 [링크N] 번호. 링크가 없는 상품, 기획전·쇼핑몰 전체·할인 페이지·모음 링크는 빼세요.\n' +
          '- brand: 설명란에 적힌 브랜드 이름 그대로. 소제목으로 한 번만 적혀 있으면 그 아래 상품에 모두 적용하세요. 없으면 빼세요.\n' +
          '- name: 설명란에 적힌 상품명 그대로, 브랜드와 가격은 빼고. 글자를 바꾸거나 지어내지 마세요. ' +
          '상품명 대신 소개 문장만 있으면 그 문장에서 종류를 나타내는 부분만 쓰세요. (예: "감성을 잘 살린 덱자켓" → "덱자켓")\n' +
          `- category: 다음 중 하나: ${CATEGORIES.join(', ')} (모자·주얼리·벨트·머플러·안경·시계·양말은 액세서리)\n` +
          '- price: 설명란에 적힌 최종(할인) 가격 숫자. 없으면 null.\n\n' +
          `[제목] ${title}\n[설명란]\n${body}`,
      },
    ],
    { timeoutMs: 40_000 }
  )
  const rows = parseJsonList(answer, 'products')

  const source = norm(`${title}\n${description}`)
  const seen = new Set<string>()
  const products: Extracted[] = []
  for (const row of rows) {
    const url = links[Number(row?.link) - 1]?.url
    const brand = str(row?.brand)
    const name = str(row?.name)
    const category = str(row?.category)
    if (norm(brand) === norm(name)) continue // 어떤 상품인지 알 수 없다
    if (!url || seen.has(url) || !norm(brand) || !norm(name) || !CATEGORIES.includes(category)) continue
    if (!source.includes(norm(brand)) || !source.includes(norm(name))) continue
    seen.add(url)
    const price = typeof row.price === 'number' && row.price > 1000 && row.price < 100_000_000 ? row.price : null
    products.push({ brand, name, category, price: price && Math.round(price), url })
  }
  return products
}

function searchQueries(gender: Gender, season: string): string[] {
  const g = gender === 'women' ? '여자' : '남자'
  if (season === ACC) {
    return [
      `${g} 악세사리 추천`,
      `${g} 목걸이 반지 팔찌 추천`,
      `${g} 볼캡 모자 추천`,
      `${g} 비니 추천 코디`,
      `${g} 가방 추천`,
      `${g} 벨트 시계 안경 추천`,
    ]
  }
  const s = seasonLabel(season)
  return [
    `${g} ${s} 아우터 추천`,
    `${g} ${s} 코디 필수템 추천`,
    `${g} 바지 추천 ${s}`,
    `${g} ${s} 신발 추천`,
    `${g} ${s} 상의 니트 추천`,
    `${g} 패션 브랜드 추천`,
  ]
}

type VideoInfo = { id: string; title: string; channelTitle: string; publishedAt: string; description: string }

async function findVideos(gender: Gender, season: string): Promise<VideoInfo[]> {
  const after = new Date(Date.now() - maxAge(season)).toISOString()
  const found = new Map<string, Omit<VideoInfo, 'description'>>()
  const topic = new Map<string, number>() // 어느 검색어로 찾은 영상인지
  let searched = 0
  for (const [n, query] of searchQueries(gender, season).entries()) {
    try {
      for (const v of await searchTrendVideos(query, 20, after)) {
        found.set(v.id, v)
        if (!topic.has(v.id)) topic.set(v.id, n)
      }
      searched++
    } catch (error) {
      console.error('[제품 수집] 검색 실패:', (error as Error).message.slice(0, 200))
    }
  }
  if (searched === 0) throw new Error('유튜브 검색을 할 수 없어요.')
  // 사용자가 즐겨 보는 채널의 새 영상도 함께 본다.
  const favorites = new Set<string>()
  const channels = await prisma.inspiration.findMany({
    where: { kind: 'youtube', userId: currentUserId() ?? '' },
    select: { name: true, videos: true },
  })
  for (const c of channels) {
    for (const v of parseList<{ id: string; title: string; publishedAt: string }>(c.videos)) {
      if (v.publishedAt < after) continue
      favorites.add(v.id)
      found.set(v.id, { id: v.id, title: v.title, channelTitle: c.name, publishedAt: v.publishedAt })
    }
  }

  const known = new Set((await prisma.catalogVideo.findMany({ select: { id: true } })).map((v) => v.id))
  const fresh = [...found.values()].filter((v) => !known.has(v.id))
  const details = await fetchVideoDetails(fresh.map((v) => v.id))
  const perChannel = new Map<string, number>()
  const ranked = fresh
    .flatMap((v) => {
      const d = details.get(v.id)
      const links = d ? shopLinks(d.description).length : 0
      return d && links >= MIN_LINKS ? [{ ...v, title: d.title, description: d.description, links }] : []
    })
    .sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)) || b.links - a.links)
    .filter((v) => {
      const n = perChannel.get(v.channelTitle) ?? 0
      perChannel.set(v.channelTitle, n + 1)
      return n < MAX_PER_CHANNEL
    })
  // 한 종류(가방 등)가 다 차지하지 않게, 검색어마다 하나씩 돌아가며 고른다.
  const turn = new Map<number, number>()
  return ranked
    .map((v) => {
      const at = topic.get(v.id) ?? -1 // 즐겨 보는 채널의 영상
      const round = turn.get(at) ?? 0
      turn.set(at, round + 1)
      return { v, round }
    })
    .sort((a, b) => a.round - b.round)
    .map(({ v }) => v)
    .slice(0, MAX_VIDEOS)
}

async function syncCatalog(gender: Gender, season: string): Promise<void> {
  await prisma.catalogVideo.deleteMany({
    where: {
      OR: [
        { fetchedAt: { lt: new Date(Date.now() - KEEP_DAYS * DAY) } },
        { season: { notIn: [ACC, BRAND] }, publishedAt: { lt: new Date(Date.now() - maxAge('')) } },
        { season: { in: [ACC, BRAND] }, publishedAt: { lt: new Date(Date.now() - maxAge(ACC)) } },
      ],
    },
  })
  const { saved, failed } = await readVideos(await findVideos(gender, season), gender, season)
  console.log(`[제품 수집] ${gender}-${season}: 제품 ${saved}개, 실패한 영상 ${failed}개`)
  // 하나도 못 모았으면 다음에 다시 시도한다.
  if (saved > 0 || failed === 0) {
    const key = `${gender}-${season}`
    const syncedAt = new Date()
    await prisma.catalogSync.upsert({ where: { key }, create: { key, syncedAt }, update: { syncedAt } })
  }
}

// 영상 설명란의 제품을 읽어 저장한다.
async function readVideos(queue: VideoInfo[], gender: Gender, season: string) {
  let saved = 0
  let failed = 0
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const v = next
      try {
        // AI 답이 깨져서 오는 일이 가끔 있어 한 번 더 해 본다.
        const read = () => extractProducts(v.title, v.description)
        const products = await read().catch(read)
        await prisma.catalogVideo.create({
          data: {
            id: v.id,
            title: v.title,
            channelTitle: v.channelTitle,
            publishedAt: new Date(v.publishedAt),
            gender,
            season,
            products: { create: products },
          },
        })
        saved += products.length
      } catch (error) {
        failed++
        console.error(`[제품 수집] ${v.id} 실패:`, (error as Error).message)
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return { saved, failed }
}

// 브랜드 이름으로 영상을 찾아 제품을 더 모은다. (유튜브 검색 1번) 그 브랜드의 제품이 몇 개 늘었는지 돌려준다.
export async function collectBrandVideos(brand: string, gender: Gender): Promise<number> {
  const after = new Date(Date.now() - maxAge(BRAND)).toISOString()
  const videos = await searchTrendVideos(`${brand} 브랜드 추천 코디`, 20, after)
  const known = new Set((await prisma.catalogVideo.findMany({ select: { id: true } })).map((v) => v.id))
  const fresh = videos.filter((v) => !known.has(v.id))
  const details = await fetchVideoDetails(fresh.map((v) => v.id))
  const name = norm(brand)
  const queue = fresh.flatMap((v) => {
    const d = details.get(v.id)
    const hit = d && norm(d.description).includes(name) && shopLinks(d.description).length > 0
    return hit ? [{ ...v, title: d.title, description: d.description }] : []
  })
  const count = async () => (await prisma.catalogProduct.findMany({ select: { brand: true } })).filter((p) => norm(p.brand).includes(name)).length
  const before = await count()
  await readVideos(queue.slice(0, MAX_BRAND_VIDEOS), gender, BRAND)
  return (await count()) - before
}

const globalState = globalThis as unknown as { catalogSyncs?: Map<string, Promise<void>> }

// 같은 목록을 동시에 두 번 모으지 않는다.
function startSync(gender: Gender, season: string): Promise<void> {
  const running = (globalState.catalogSyncs ??= new Map())
  const key = `${gender}-${season}`
  let job = running.get(key)
  if (!job) {
    job = syncCatalog(gender, season).finally(() => running.delete(key))
    running.set(key, job)
  }
  return job
}

async function isStale(gender: Gender, season: string): Promise<boolean> {
  const row = await prisma.catalogSync.findUnique({ where: { key: `${gender}-${season}` } })
  return !row || row.syncedAt.getTime() < Date.now() - SYNC_HOURS * 3600_000
}

const query = (gender: Gender, season: string) =>
  prisma.catalogProduct.findMany({
    where: { video: { gender, season } },
    include: { video: true },
    orderBy: { video: { publishedAt: 'desc' } },
  })

export type CatalogItem = Awaited<ReturnType<typeof query>>[number]

// 추천에 쓸 제품 목록. 처음이면 모을 때까지 기다리고, 오래됐으면 지금 있는 것을 쓰면서 뒤에서 새로 모은다.
export async function getCatalog(gender: Gender, season: string): Promise<CatalogItem[]> {
  let rows = await query(gender, season)
  if (await isStale(gender, season)) {
    const job = startSync(gender, season)
    if (rows.length === 0) {
      await job
      rows = await query(gender, season)
    } else {
      job.catch((error) => console.error('[제품 수집] 실패:', (error as Error).message))
    }
  }
  // 여러 영상에 나온 같은 제품은 가장 최근 것만 남긴다.
  const seen = new Set<string>()
  return rows.filter((r) => {
    const key = norm(r.brand) + norm(r.name)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

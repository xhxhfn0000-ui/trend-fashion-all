import { runAsUser } from '@/lib/apiKeys'
import { prisma } from '@/lib/prisma'
import { GeminiError } from '@/lib/gemini'
import { collectBrandVideos } from '@/lib/productCatalog'
import type { MatchItem } from '@/lib/productMatch'
import { isMarket, readBrandSite } from '@/lib/siteProducts'
import { FEW_PRODUCTS, brandKey, type BrandsView, type KnownBrand } from '@/lib/brandTypes'

const REFRESH_DAYS = 7 // 공식 홈페이지는 일주일마다 다시 읽는다

const loadCatalog = (gender?: string) =>
  prisma.catalogProduct.findMany({
    where: gender ? { video: { gender } } : {},
    include: { video: true },
    orderBy: { video: { publishedAt: 'desc' } },
  })

// 상품명. 괄호 안의 색이 다르면 다른 제품이다.
const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// 공식 홈페이지로 보이는 주소 (여러 브랜드를 파는 쇼핑몰과 줄인 주소는 뺀다)
function ownSite(url: string): string | null {
  try {
    const u = new URL(url)
    return isMarket(u.hostname) ? null : `https://${u.hostname}/`
  } catch {
    return null
  }
}

// 주소 칸에 붙여넣은 글을 홈페이지 주소로 바꾼다.
export function toWebsite(input: string): string {
  const text = input.trim()
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    throw new Error('홈페이지 주소를 알아볼 수 없어요. 예: afterpray.com')
  }
  if (!url.hostname.includes('.')) throw new Error('홈페이지 주소를 알아볼 수 없어요. 예: afterpray.com')
  if (isMarket(url.hostname)) {
    throw new Error('무신사·29CM처럼 여러 브랜드를 파는 곳은 읽지 않아요. 브랜드 공식 홈페이지 주소를 넣거나 비워 주세요.')
  }
  return `https://${url.hostname}/`
}

export async function loadBrands(userId: string): Promise<BrandsView> {
  const [saved, catalog] = await Promise.all([
    prisma.savedBrand.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { brand: { include: { products: { select: { name: true } } } } },
    }),
    loadCatalog(),
  ])
  const names = new Map<string, { label: Map<string, number>; names: Set<string>; sites: Map<string, number> }>()
  for (const p of catalog) {
    const key = brandKey(p.brand)
    const b = names.get(key) ?? { label: new Map(), names: new Set<string>(), sites: new Map() }
    b.label.set(p.brand, (b.label.get(p.brand) ?? 0) + 1)
    b.names.add(nameKey(p.name))
    const site = ownSite(p.url)
    if (site) b.sites.set(site, (b.sites.get(site) ?? 0) + 1)
    names.set(key, b)
  }
  const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0]
  const known: KnownBrand[] = [...names.values()]
    .map((b) => ({ name: top(b.label) ?? '', count: b.names.size, websiteUrl: top(b.sites) ?? null }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'))
  return {
    saved: saved.map(({ brand, comment }) => {
      const all = new Set(names.get(brandKey(brand.name))?.names)
      for (const p of brand.products) all.add(nameKey(p.name))
      return {
        id: brand.id,
        name: brand.name,
        websiteUrl: brand.websiteUrl,
        count: all.size,
        siteCount: brand.products.length,
        note: brand.note,
        comment,
        syncedAt: brand.lastSyncedAt?.toISOString() ?? null,
      }
    }),
    known,
  }
}

// 고른 브랜드의 제품: 공식 홈페이지에서 읽은 것 + 유튜브에서 모은 것
export async function brandProducts(brands: { id: string; name: string }[], gender: string): Promise<MatchItem[]> {
  const keys = new Set(brands.map((b) => brandKey(b.name)))
  const [site, catalog] = await Promise.all([
    prisma.brandProduct.findMany({ where: { brandId: { in: brands.map((b) => b.id) } }, include: { brand: true } }),
    loadCatalog(gender),
  ])
  const items: MatchItem[] = [
    ...site.map((p) => ({
      id: p.id,
      brand: p.brand.name,
      name: p.name,
      category: p.category,
      price: p.price,
      url: p.url,
      video: { id: '', title: `${p.brand.name} 공식 홈페이지`, channelTitle: '공식 홈페이지' },
      site: p.brand.websiteUrl ?? p.url,
    })),
    ...catalog.filter((c) => keys.has(brandKey(c.brand))),
  ]
  const seen = new Set<string>()
  return items.filter((i) => {
    const key = `${brandKey(i.brand)}|${nameKey(i.name)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const globalState = globalThis as unknown as { brandSyncs?: Map<string, Promise<void>> }

// 브랜드의 제품을 모은다. 같은 브랜드를 동시에 두 번 모으지 않는다.
export function syncBrand(id: string, options: { youtube: boolean; gender: 'men' | 'women' }): Promise<void> {
  const running = (globalState.brandSyncs ??= new Map())
  let job = running.get(id)
  if (!job) {
    job = runSync(id, options).finally(() => running.delete(id))
    running.set(id, job)
  }
  return job
}

const why = (error: unknown) =>
  error instanceof GeminiError ? 'AI 사용 한도나 혼잡 때문에 정리하지 못했어요. 잠시 후 다시 모아 주세요.' : (error as Error).message

async function runSync(id: string, { youtube, gender }: { youtube: boolean; gender: 'men' | 'women' }): Promise<void> {
  const brand = await prisma.brand.findUnique({ where: { id } })
  if (!brand) return
  const notes: string[] = []

  if (brand.websiteUrl) {
    try {
      const products = await readBrandSite(brand.websiteUrl, brand.name, gender)
      if (products.length > 0) {
        await prisma.$transaction([
          prisma.brandProduct.deleteMany({ where: { brandId: id } }),
          prisma.brandProduct.createMany({ data: products.map((p) => ({ ...p, brandId: id })) }),
        ])
        notes.push(`공식 홈페이지에서 ${products.length}개를 읽었어요.`)
      } else {
        notes.push('공식 홈페이지에서 상품 목록을 찾지 못했어요.')
      }
    } catch (error) {
      notes.push(`공식 홈페이지를 읽지 못했어요: ${why(error)}`)
    }
  }

  if (youtube && (await brandProducts([brand], gender)).length < FEW_PRODUCTS) {
    try {
      const count = await collectBrandVideos(brand.name, gender)
      notes.push(count > 0 ? `유튜브에서 ${count}개를 더 찾았어요.` : '유튜브에서는 더 찾지 못했어요.')
    } catch (error) {
      notes.push(`유튜브에서 더 찾지 못했어요: ${why(error)}`)
    }
  }
  // 모으는 사이 사용자가 지웠을 수 있어 updateMany를 쓴다.
  await prisma.brand.updateMany({ where: { id }, data: { note: notes.join(' ') || null, lastSyncedAt: new Date() } })
}

// 앱이 켜져 있는 동안 오래된 공식 홈페이지 목록을 다시 읽는다. (유튜브 검색 한도는 쓰지 않는다)
export async function refreshDueBrands(): Promise<void> {
  const due = new Date(Date.now() - REFRESH_DAYS * 24 * 3600_000)
  const rows = await prisma.brand.findMany({
    where: { websiteUrl: { not: null }, lastSyncedAt: { lt: due }, savedBy: { some: {} } },
    select: { id: true, savedBy: { select: { userId: true }, orderBy: { createdAt: 'asc' } } },
  })
  for (const { id, savedBy } of rows) {
    // 저장한 사람의 키로 읽는다.
    for (const { userId } of savedBy) {
      const done = await runAsUser(userId, ['gemini'], async () => {
        await syncBrand(id, { youtube: false, gender: 'men' })
        return true
      })
      if (done) break
    }
  }
}

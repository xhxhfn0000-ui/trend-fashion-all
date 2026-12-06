import { geminiGenerateJson, parseJsonList } from '@/lib/gemini'
import { fetchPublicPage } from '@/lib/linkPhoto'

// 브랜드 공식 홈페이지에서 상품 목록을 읽는다. 자동 접속을 막아 둔 곳은 읽지 않는다.

export type SiteProduct = { name: string; category: string; price: number | null; url: string }

const CATEGORIES = ['아우터', '상의', '하의', '신발', '가방', '액세서리']
const MAX_LISTS = 9 // 첫 화면 말고 더 열어 보는 목록 수
const MAX_PRODUCTS = 180
const BATCH = 60 // 한 번에 AI로 정리하는 상품 수
const DELAY_MS = 500 // 홈페이지에 부담을 주지 않게 쉬면서 읽는다

// 여러 브랜드를 파는 곳. 여기를 읽으면 고른 브랜드가 아닌 제품이 섞인다.
const MARKETS =
  /(^|\.)(musinsa\.com|29cm\.co\.kr|kream\.co\.kr|naver\.com|coupang\.com|ssg\.com|ssfshop\.com|wconcept\.co\.kr|zigzag\.kr|a-bly\.com|eqlstore\.com|lotteon\.com|gmarket\.co\.kr|11st\.co\.kr|auction\.co\.kr|farfetch\.com|instagram\.com|youtube\.com|bit\.ly|vo\.la|buly\.kr|myip\.kr|onelink\.me|8division\.com|kasina\.co\.kr|barbershop\.co\.kr|onthespot\.co\.kr)$/i

export const isMarket = (hostname: string) => MARKETS.test(hostname)

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const host = (u: URL) => u.hostname.replace(/^(www|m)\./, '')

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }
const decode = (s: string) =>
  s
    .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, e: string) => ENTITIES[e])
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
const textOf = (html: string) => decode(html.replace(/<[^>]*>?/g, ' ')).replace(/\s+/g, ' ').trim()
const clean = (html: string) => html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, '')

type Link = { url: URL; at: number; end: number }
function links(html: string, base: URL): Link[] {
  return [...html.matchAll(/<a\b[^>]*?href\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi)].flatMap((m) => {
    try {
      const url = new URL(decode(m[1] ?? m[2]), base)
      if (url.protocol === 'http:') url.protocol = 'https:'
      return url.protocol === 'https:' && host(url) === host(base) ? [{ url, at: m.index, end: m.index + m[0].length }] : []
    } catch {
      return []
    }
  })
}

// 상품 하나를 가리키는 주소면 그 상품을 알아보는 값
function productId(url: URL): string | null {
  const no = url.searchParams.get('product_no') ?? url.searchParams.get('goodsNo') ?? url.searchParams.get('idx')
  if (no && /product|goods|shop_view/i.test(url.pathname) && !/lookbook|vision|board/i.test(url.pathname)) return no
  const cafe24 = url.pathname.match(/^\/product\/.+?\/(\d+)\//)
  if (cafe24) return cafe24[1]
  const shopify = url.pathname.match(/\/products\/([^/?#]+)$/)
  return shopify ? shopify[1] : null
}

// 목록 화면에서 상품마다 주소와 그 둘레의 글자(이름·가격)를 모은다.
function readList(html: string, base: URL, found: Map<string, { url: string; text: string }>) {
  const body = clean(html)
  const items = links(body, base).flatMap((l) => {
    const id = productId(l.url)
    return id ? [{ ...l, id }] : []
  })
  items.forEach((l, i) => {
    const next = items.slice(i + 1).find((x) => x.id !== l.id)?.at ?? l.end + 3000
    const part = body.slice(l.end, Math.min(next, l.end + 4000))
    const alt = part.match(/\balt\s*=\s*"([^"]{3,80})"/i)?.[1]
    const text = `${textOf(part).slice(0, 150)}${alt && !/관심상품|장바구니/.test(alt) ? ` / ${decode(alt)}` : ''}`
    const now = found.get(l.id)
    if (now && now.text.length >= text.length) return
    const url = new URL(l.url)
    url.hash = ''
    for (const key of ['icid', 'cate_no', 'display_group']) url.searchParams.delete(key)
    found.set(l.id, { url: url.href, text })
  })
}

const LIST_WORDS =
  /아우터|자켓|재킷|코트|패딩|점퍼|상의|티셔츠|셔츠|니트|스웨|스웻|후드|가디건|하의|팬츠|바지|트라우저|데님|슈즈|신발|가방|액세서리|악세|악세서리|모자|주얼리|목걸이|반지|팔찌|벨트|전체|모두|신상|베스트|인기|outer|jacket|coat|padding|top|tee|shirt|knit|sweat|hood|cardigan|bottom|pants|trouser|denim|shoe|boot|bag|acc|cap|hat|jewel|necklace|ring|bracelet|belt|all\b|new\b|best\b|shop\b/i
const NOT_LIST = /lookbook|룩북|archive|아카이브|editorial|board|notice|review|about|story|journal|login|cart|order|kids|event|vision|member/i

function listPages(html: string, base: URL, gender: string): URL[] {
  const body = clean(html)
  const seen = new Set<string>()
  return links(body, base).flatMap((l) => {
    if (productId(l.url) || !/cate_no=|\/category\/|\/collections\/|list\.html|\/shop\b/i.test(l.url.href)) return []
    const close = body.indexOf('</a', l.end)
    const label = textOf(body.slice(l.end, close > 0 ? Math.min(close, l.end + 400) : l.end + 200))
    const about = `${label} ${decodeURIComponent(l.url.pathname)}`
    if (NOT_LIST.test(about) || !LIST_WORDS.test(about)) return []
    if (gender === 'men' ? /여성|women|ladies/i.test(about) : /남성|(^|[^o])men\b/i.test(about)) return []
    const key = l.url.searchParams.get('cate_no') ?? l.url.pathname
    if (seen.has(key)) return []
    seen.add(key)
    return [l.url]
  })
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    products: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          n: { type: 'INTEGER' },
          name: { type: 'STRING' },
          category: { type: 'STRING' },
          price: { type: 'INTEGER', nullable: true },
        },
        required: ['n', 'name', 'category'],
      },
    },
  },
  required: ['products'],
}

// 목록에서 긁힌 글자를 상품명·종류·가격으로 정리한다. 이름과 가격은 글자에 실제로 있는 것만 남긴다.
async function tidy(rows: { url: string; text: string }[], brand: string, gender: string): Promise<SiteProduct[]> {
  const answer = await geminiGenerateJson(
    [
      {
        text:
          `아래는 패션 브랜드 "${brand}" 공식 홈페이지의 상품 목록에서 읽은 글자입니다. 상품마다 정리해 JSON으로만 답하세요.\n` +
          '{"products": [{"n": 1, "name": "...", "category": "...", "price": 59000}]}\n' +
          '- name: 글자에 적힌 상품명 그대로. 가격·할인율·"판매가"·"Sold Out" 같은 안내는 빼고, 색 이름은 남기세요. 바꾸거나 지어내지 마세요.\n' +
          `- category: ${CATEGORIES.join(', ')} 중 하나 (모자·주얼리·벨트·머플러·안경·양말은 액세서리)\n` +
          '- price: 지금 파는 가격(할인가가 있으면 할인가) 숫자. 없으면 null.\n' +
          `- 패션 상품이 아닌 것, 배송비·상품권·룩북, ${gender === 'women' ? '남성' : '여성'} 전용이나 아동용 상품은 빼세요.\n\n` +
          rows.map((r, i) => `[${i + 1}] ${r.text}`).join('\n'),
      },
    ],
    { timeoutMs: 60_000, schema: SCHEMA }
  )
  return parseJsonList(answer, 'products').flatMap((p) => {
    const row = rows[Number(p.n) - 1]
    const name = typeof p.name === 'string' ? p.name.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    const category = CATEGORIES.find((c) => c === p.category)
    if (!row || !category || norm(name).length < 2 || !norm(row.text).includes(norm(name))) return []
    const price = typeof p.price === 'number' && p.price > 1000 && norm(row.text).includes(String(p.price)) ? p.price : null
    return [{ name, category, price, url: row.url }]
  })
}

type ShopifyProduct = { title?: string; handle?: string; product_type?: string; variants?: { price?: string }[] }

export async function readBrandSite(website: string, brand: string, gender: string): Promise<SiteProduct[]> {
  const home = await fetchPublicPage(new URL(website))
  const found = new Map<string, { url: string; text: string }>()

  // Shopify로 만든 곳은 상품 목록을 따로 공개한다.
  if (/cdn\.shopify\.com/.test(home.text)) {
    try {
      const page = await fetchPublicPage(new URL('/products.json?limit=150', home.url), 'application/json')
      for (const p of (JSON.parse(page.text) as { products?: ShopifyProduct[] }).products ?? []) {
        if (!p.handle || !p.title) continue
        const price = Math.round(Number(p.variants?.[0]?.price))
        found.set(p.handle, {
          url: new URL(`/products/${p.handle}`, home.url).href,
          text: `${p.title} | ${p.product_type ?? ''}${price > 0 ? ` | ${price}` : ''}`,
        })
      }
    } catch {
      // 목록을 공개하지 않았으면 화면에서 읽는다.
    }
  }

  if (found.size === 0) {
    const lists = listPages(home.text, home.url, gender).slice(0, MAX_LISTS)
    const pages: Map<string, { url: string; text: string }>[] = []
    for (const url of lists) {
      await wait(DELAY_MS)
      try {
        const page = await fetchPublicPage(url)
        const rows = new Map<string, { url: string; text: string }>()
        readList(page.text, page.url, rows)
        pages.push(rows)
      } catch (error) {
        console.warn(`[브랜드] ${url.href} 읽기 실패:`, (error as Error).message)
      }
    }
    const first = new Map<string, { url: string; text: string }>()
    readList(home.text, home.url, first)
    pages.push(first)
    // 한 목록이 자리를 다 차지하지 않게, 목록마다 하나씩 돌아가며 담는다.
    const queues = pages.map((p) => [...p])
    while (found.size < MAX_PRODUCTS && queues.some((q) => q.length > 0)) {
      for (const q of queues) {
        const next = q.shift()
        if (!next) continue
        const now = found.get(next[0])
        if (!now || now.text.length < next[1].text.length) found.set(next[0], next[1])
      }
    }
  }

  const rows = [...found.values()].filter((r) => norm(r.text).length >= 3).slice(0, MAX_PRODUCTS)
  const products: SiteProduct[] = []
  let failed: unknown = null
  for (let i = 0; i < rows.length; i += BATCH) {
    try {
      products.push(...(await tidy(rows.slice(i, i + BATCH), brand, gender)))
    } catch (error) {
      failed = error
    }
  }
  if (products.length === 0 && failed) throw failed
  const seen = new Set<string>()
  return products.filter((p) => !seen.has(norm(p.name)) && seen.add(norm(p.name)))
}

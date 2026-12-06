// 추천 화면과 저장한 코디 화면이 함께 쓰는 값. 서버 전용 코드를 넣지 않는다.
import type { ProductLink } from '@/lib/productLink'
import { COLORS, FITS, STYLES } from '@/lib/tasteTypes'

export const GENDERS = [
  { key: 'men', label: '남성' },
  { key: 'women', label: '여성' },
] as const
export type Gender = (typeof GENDERS)[number]['key']

export const SEASONS = [
  { key: 'spring', label: '봄' },
  { key: 'summer', label: '여름' },
  { key: 'fall', label: '가을' },
  { key: 'winter', label: '겨울' },
] as const
export const seasonLabel = (key: string) => SEASONS.find((s) => s.key === key)?.label ?? key

// 내가 가진 옷
export type Cloth = {
  key: string
  brand: string | null
  name: string
  photoUrl: string | null
  link: ProductLink
}

// 새로 찾은 실제 제품
export type ProductPick = {
  id: string
  brand: string
  name: string
  price: number | null
  url: string
  brandUrl: string // 그 브랜드의 다른 제품 검색
  newBrand: boolean // 내가 사 본 적 없는 브랜드
  why: string
  mine?: boolean // 고른 브랜드 안에서 찾은 제품
  kream?: boolean // 크림 상품이나 크림에서 찾아볼 만한 것
  unsure?: boolean // 브랜드 코멘트에 맞는지 확인할 수 없는 것
  video: { title: string; channel: string; url: string }
}

// 코디에 더하면 좋은 새 아이템 하나와, 그에 맞는 실제 제품들
// category·color·fit은 예전 추천에는 없다.
export type NeedView = {
  item: string
  products: ProductPick[]
  link: ProductLink
  category?: string
  color?: string
  fit?: string
  myBrands?: string[] // 추천받을 때 고른 브랜드
}

// accs(액세서리), core(CORE 그대로인 코디의 번호), base(고른 CORE에서 무엇을 바꿨는지), styles(분위기), isTry(취향 밖의 새로운 시도), runId(어느 추천인지)는
// 예전에 저장한 추천에는 없다.
export type OutfitView = {
  title: string
  tip: string
  items: Cloth[]
  adds: NeedView[]
  accs?: NeedView[]
  core?: string
  base?: string
  styles?: string[]
  isTry?: boolean
  runId?: string
}

// ---- 저장할 때 들어온 값 확인: 정해진 모양만 남기고, 위험한 주소(javascript: 등)는 버린다.

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '')
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).map(obj) : [])
const webUrl = (v: unknown) => (/^https?:\/\//i.test(text(v, 2000)) ? text(v, 2000) : '')
const photo = (v: unknown) => (/^\/api\/(purchases|inspirations)\/photo\?/.test(text(v)) ? text(v) : null)
const oneOf = (v: unknown, values: string[]) => values.find((x) => x === v)
const link = (v: unknown): ProductLink => ({
  url: webUrl(obj(v).url),
  label: text(obj(v).label, 80),
  exact: obj(v).exact === true,
})

const need = (n: Obj): NeedView => ({
  item: text(n.item),
  link: link(n.link),
  products: list(n.products, 12)
    .map((p) => ({
      id: text(p.id, 80),
      brand: text(p.brand),
      name: text(p.name),
      price: typeof p.price === 'number' && Number.isFinite(p.price) ? p.price : null,
      url: webUrl(p.url),
      brandUrl: webUrl(p.brandUrl),
      newBrand: p.newBrand === true,
      why: text(p.why, 500),
      ...(p.mine === true && { mine: true }),
      ...(p.kream === true && { kream: true }),
      ...(p.unsure === true && { unsure: true }),
      video: {
        title: text(obj(p.video).title),
        channel: text(obj(p.video).channel),
        url: webUrl(obj(p.video).url),
      },
    }))
    .filter((p) => p.name && p.url),
  ...(Array.isArray(n.myBrands) && { myBrands: n.myBrands.map((b) => text(b, 60)).filter(Boolean).slice(0, 10) }),
  ...(text(n.category, 20) && { category: text(n.category, 20) }),
  ...(oneOf(n.color, COLORS) && { color: oneOf(n.color, COLORS) }),
  ...(oneOf(n.fit, FITS) && { fit: oneOf(n.fit, FITS) }),
})

export function cleanOutfit(v: unknown): OutfitView | null {
  const o = obj(v)
  const outfit: OutfitView = {
    title: text(o.title, 100),
    tip: text(o.tip, 1000),
    items: list(o.items, 10).map((c) => ({
      key: text(c.key, 80),
      brand: text(c.brand) || null,
      name: text(c.name),
      photoUrl: photo(c.photoUrl),
      link: link(c.link),
    })),
    adds: list(o.adds, 6).map(need),
    accs: list(o.accs, 4).map(need),
    ...(text(o.core, 20) && { core: text(o.core, 20) }),
    ...(text(o.base, 60) && { base: text(o.base, 60) }),
    styles: STYLES.filter((s) => Array.isArray(o.styles) && o.styles.includes(s)),
    ...(o.isTry === true && { isTry: true }),
    ...(text(o.runId, 60) && { runId: text(o.runId, 60) }),
  }
  return outfit.title && outfit.items.length + outfit.adds.length > 0 ? outfit : null
}

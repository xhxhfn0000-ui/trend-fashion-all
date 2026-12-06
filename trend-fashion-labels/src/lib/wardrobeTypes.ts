// 내 옷장에서 화면과 서버가 함께 쓰는 값. 서버 전용 코드를 넣지 않는다.
import type { PurchaseView } from '@/lib/productLink'

export const WARDROBE_SLOTS = ['아우터', '상의', '하의', '원피스', '신발', '모자', '가방', '액세서리', '기타'] as const
export type WardrobeSlot = (typeof WARDROBE_SLOTS)[number]

export const MAX_NAME = 60

// AI에게는 직접 붙인 이름과 원래 이름을 함께 알려준다. ("최애 자켓"만으로는 어떤 옷인지 알 수 없다)
export const fullName = (c: { name: string; original: string }) =>
  c.name === c.original ? c.name : `${c.name} (${c.original})`

export const MAX_SET_ITEMS = 8

// 저장한 코디 세트의 이름: CORE:01, CORE:02, …
export const coreLabel = (no: number) => `CORE:${String(no).padStart(2, '0')}`
export const MAX_PICKED_ACCOUNTS = 5 // 추천받을 때 한 번에 고를 수 있는 유튜브·인스타
export const MAX_PICKED_CLOTHES = 40 // 추천받을 때 한 번에 고를 수 있는 옷장 속 옷
export const MAX_PICKED_SETS = 5 // 추천받을 때 한 번에 고를 수 있는 세트

// 옷장 속 옷 한 벌. key: 구매내역은 "p:<id>", 올린 코디 속 옷은 "o:<코디 id>:<순서>"
export type WardrobeCloth = PurchaseView & {
  key: string
  brand: string | null
  name: string // 보여줄 이름 (직접 붙인 이름이 있으면 그것)
  original: string // 원래 상품명·설명
  category: string | null
  slot: WardrobeSlot
  color: string | null
  price: number | null
  note: string | null
}

export type SetItem = { key: string; slot: string; name: string; brand: string | null; gone: boolean; photoUrl: string | null }

// 내가 입는 코디 한 세트
export type OutfitSet = {
  id: string
  coreNo: number
  coverUrl: string | null
  name: string
  summary: string
  note: string | null
  favorite: boolean
  disliked: boolean
  items: SetItem[]
}

// 저장한 세트들에서 정리한 "내가 입는 스타일"
export type WornStyle = { summary: string; habits: string[]; keywords: string[] }

// 세트에 자주 빠지는 종류
export type MissingSlot = { slot: WardrobeSlot; missing: number; total: number }

// 위에서부터 먼저 맞는 것을 쓴다. ("데님 재킷"은 하의가 아니라 아우터)
const RULES: [WardrobeSlot, RegExp][] = [
  ['모자', /모자|볼캡|캡모자|비니|버킷햇|베레모|바라클라바|\b(cap|hat|beanie)\b/i],
  ['신발', /신발|스니커즈|운동화|슈즈|로퍼|부츠(?!컷)|구두|더비|샌들|슬리퍼|워커|러닝화|첼시|\b(shoes|sneakers|boots(?!\s*cut)|loafers?)\b/i],
  ['가방', /가방|백팩|토트|크로스백|숄더백|메신저백|더플백|에코백|클러치|파우치|\b(bag|backpack)\b/i],
  [
    '액세서리',
    /액세서리|악세사리|악세서리|주얼리|목걸이|반지|팔찌|귀걸이|벨트|시계|머플러|스카프|장갑|글러브|양말|안경|선글라스|넥타이|지갑|\b(necklace|ring|bracelet|belt|watch|muffler|scarf|gloves?|socks)\b/i,
  ],
  [
    '아우터',
    /아우터|자켓|재킷|점퍼|잠바|코트|패딩|블루종|바람막이|윈드브레이커|파카|무스탕|야상|아노락|트러커|플리스|후드\s*집업|\b(jacket|coat|jumper|parka|blouson|fleece)\b/i,
  ],
  ['원피스', /원피스|드레스|점프수트|\b(dress|jumpsuit)\b/i],
  ['하의', /하의|팬츠|바지|슬랙스|스커트|치마|쇼츠|반바지|레깅스|조거|청바지|치노|카고(?!\s*(셔츠|자켓))|\b(pants|trousers|slacks|shorts|skirt|jeans)\b/i],
  [
    '상의',
    /상의|티셔츠|셔츠|니트|스웨터|맨투맨|스웨트|후드|가디건|카디건|블라우스|폴로|베스트|조끼|탑|슬리브|\b(shirt|tee|t-shirt|knit|sweater|hoodie|cardigan|sweatshirt|top)\b/i,
  ],
  ['하의', /데님|(^|\s)진(\s|$)|\b(denim|jean)\b/i],
]

// 쇼핑몰마다 다르게 적힌 종류를 옷장 칸으로 바꾼다. 종류를 먼저 보고, 모르면 상품명을 본다.
export function guessSlot(category: string | null, name: string): WardrobeSlot {
  for (const text of [category, name]) {
    const hit = text && RULES.find(([, rule]) => rule.test(text))
    if (hit) return hit[0]
  }
  return '기타'
}

export const toSlot = (v: unknown): WardrobeSlot | null => WARDROBE_SLOTS.find((s) => s === v) ?? null

// 옷 구성이 같은 세트인지 (순서는 상관없음)
export const sameKeys = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')

const CORE: WardrobeSlot[] = ['아우터', '상의', '하의', '신발']

// 세트 절반 넘게 빠져 있는 기본 종류
export function missingSlots(sets: { disliked: boolean; items: { slot: string; gone: boolean }[] }[]): MissingSlot[] {
  const worn = sets.filter((s) => !s.disliked)
  return CORE.map((slot) => ({
    slot,
    total: worn.length,
    missing: worn.filter((s) => {
      const slots = s.items.filter((i) => !i.gone).map((i) => i.slot)
      const covered = slots.includes(slot) || ((slot === '상의' || slot === '하의') && slots.includes('원피스'))
      return !covered
    }).length,
  })).filter((m) => m.missing * 2 > m.total)
}

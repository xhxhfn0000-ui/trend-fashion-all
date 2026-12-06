// 추천에 대한 반응과 취향 점수에서 화면과 서버가 함께 쓰는 값. 서버 전용 코드를 넣지 않는다.

export const ACTIONS = ['like', 'dislike', 'bought', 'worn', 'open'] as const
export type ReactionAction = (typeof ACTIONS)[number]

// 반응마다 얼마나 믿을지. 같은 대상에 여러 번 반응하면 가장 강한 것 하나만 센다.
export const WEIGHT: Record<ReactionAction | 'save', number> = {
  worn: 5,
  bought: 5,
  like: 3,
  save: 3,
  open: 0.5,
  dislike: -5,
}

// 싫은 이유. 고른 이유에 해당하는 취향만 깎는다.
export const REASONS = [
  { key: 'color', label: '색' },
  { key: 'fit', label: '핏' },
  { key: 'price', label: '가격' },
  { key: 'style', label: '내 스타일 아님' },
] as const
export type Reason = (typeof REASONS)[number]['key']
export const MAX_DISLIKE_NOTE = 200 // 직접 쓴 싫은 이유의 길이
export const toReasons = (v: unknown): Reason[] =>
  Array.isArray(v) ? REASONS.map((r) => r.key).filter((k) => v.includes(k)) : []

export const TRAIT_TYPES = [
  { key: 'color', label: '색' },
  { key: 'fit', label: '핏' },
  { key: 'style', label: '분위기' },
  { key: 'brand', label: '브랜드' },
  { key: 'price', label: '가격대' },
] as const
export type TraitType = (typeof TRAIT_TYPES)[number]['key']
export type Traits = Record<TraitType, string[]>
export const noTraits = (): Traits => ({ color: [], fit: [], style: [], brand: [], price: [] })

const COLOR_RULES: [string, RegExp][] = [
  ['블랙', /블랙|검정|검은|\bblack\b/i],
  ['화이트', /화이트|흰색|하얀|\bwhite\b/i],
  ['아이보리', /아이보리|크림색|크림\s|에크루|\b(ivory|cream|ecru)\b/i],
  ['그레이', /그레이|회색|\b(grey|gray)\b/i],
  ['차콜', /차콜|\bcharcoal\b/i],
  ['네이비', /네이비|남색|\bnavy\b/i],
  ['블루', /블루(?!종|투)|파란|파랑|청색|\bblue\b/i],
  ['인디고', /인디고|생지|진청|\bindigo\b/i],
  ['브라운', /브라운|갈색|모카|\b(brown|mocha)\b/i],
  ['베이지', /베이지|샌드|\b(beige|sand)\b/i],
  ['카키', /카키|올리브|\b(khaki|olive)\b/i],
  ['그린', /그린|초록|녹색|\bgreen\b/i],
  ['버건디', /버건디|와인색|\bburgundy\b/i],
  ['레드', /레드|빨강|빨간|\bred\b/i],
  ['핑크', /핑크|분홍|\bpink\b/i],
  ['퍼플', /퍼플|보라|\bpurple\b/i],
  ['옐로우', /옐로우|노랑|노란|머스타드|\byellow\b/i],
  ['오렌지', /오렌지|주황|\borange\b/i],
  ['실버', /실버|은색|\bsilver\b/i],
  ['골드', /골드|금색|\bgold\b/i],
]
const FIT_RULES: [string, RegExp][] = [
  ['와이드', /와이드|\bwide\b/i],
  ['오버핏', /오버\s*핏|오버\s*사이즈|루즈\s*핏|\bover\s*(fit|sized?)\b/i],
  ['릴렉스', /릴렉스|릴랙스|여유로운|\brelaxed\b/i],
  ['레귤러', /레귤러|정핏|스탠다드\s*핏|\bregular\b/i],
  ['스트레이트', /스트레이트|일자|\bstraight\b/i],
  ['슬림', /슬림|스키니|\b(slim|skinny)\b/i],
  ['테이퍼드', /테이퍼드|\btapered\b/i],
  ['부츠컷', /부츠컷|플레어|\b(boot\s*cut|flared?)\b/i],
  ['크롭', /크롭|\bcrop(ped)?\b/i],
]
export const COLORS = COLOR_RULES.map(([name]) => name)
export const FITS = FIT_RULES.map(([name]) => name)
export const STYLES = [
  '미니멀', '캐주얼', '스트릿', '아메카지', '워크웨어', '고프코어', '댄디', '포멀', '빈티지', '스포티', '프레피', '시티보이', '밀리터리',
]

const find = (rules: [string, RegExp][], text: string | null | undefined) =>
  text ? rules.filter(([, rule]) => rule.test(text)).map(([name]) => name) : []
export const findColors = (text: string | null | undefined) => find(COLOR_RULES, text)
export const findFits = (text: string | null | undefined) => find(FIT_RULES, text)

const BANDS: [number, string][] = [
  [30_000, '3만원 미만'],
  [50_000, '3~5만원'],
  [100_000, '5~10만원'],
  [200_000, '10~20만원'],
  [Infinity, '20만원 이상'],
]
export const priceBand = (price: number | null | undefined): string[] =>
  typeof price === 'number' && price > 0 ? [BANDS.find(([max]) => price < max)![1]] : []

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// "카시오(CASIO)"와 "카시오"를 같은 브랜드로 본다.
export const brandName = (brand: string) => brand.replace(/\([^)]*\)/g, '').trim() || brand

// 같은 제품이 다른 영상에 또 나와도 같은 것으로 본다. (링크는 영상마다 다르다)
export const productKey = (p: { brand: string; name: string }) => `${norm(brandName(p.brand))}|${norm(p.name)}`
export const outfitKey = (o: { title: string; tip: string }) => `${o.title}\n${o.tip}`
export const coreKey = (setId: string) => `core:${setId}`

// 화면의 버튼 상태
export type TargetState = {
  like?: boolean
  dislike?: Reason[] // 싫어요를 눌렀으면 있다 (이유를 안 골랐으면 빈 목록)
  note?: string // 직접 쓴 싫은 이유
  bought?: boolean
  worn?: number // 입은 날 수
  wornToday?: boolean
}
export type ReactionStates = { outfits: Record<string, TargetState>; products: Record<string, TargetState> }

// MY TASTE 화면
export type TraitScore = { type: TraitType; value: string; score: number; count: number; strong: boolean }
export type TasteView = {
  traits: TraitScore[]
  muted: { type: TraitType; value: string }[]
  total: number // 반응한 코디·제품 수 (상품 보기만 한 것은 빼고)
  opened: number // 상품 보기만 한 제품 수
  recent: { id: string; label: string; kind: string; action: string; reasons: Reason[]; note: string; at: string }[]
  runs: number
  rates: { from: number; to: number; liked: number; rated: number; shown: number }[] // 추천 10번마다
}

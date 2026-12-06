// 같은 옷을 다시 캡처해서 올렸을 때, 새로 저장하지 않고 기존 기록을 찾기 위한 비교.
import { RECOMMEND_SOURCE, UNKNOWN_SOURCE } from '@/lib/sources'

type Comparable = { brandName: string; productName: string; color: string | null; source: string }

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// AI가 같은 색을 다르게 적어도 같은 색으로 본다.
const COLORS: string[][] = [
  ['블랙', '검정', '검은색', '검정색', 'black', 'bk'],
  ['화이트', '흰색', '하양', 'white', 'wh'],
  ['그레이', '회색', 'gray', 'grey'],
  ['블루', '파랑', '파란색', 'blue'],
  ['네이비', '남색', 'navy'],
  ['베이지', 'beige'],
  ['브라운', '갈색', 'brown'],
  ['그린', '초록', '초록색', 'green'],
  ['레드', '빨강', '빨간색', 'red'],
  ['핑크', '분홍', '분홍색', 'pink'],
  ['아이보리', 'ivory'],
  ['크림', 'cream'],
  ['카키', 'khaki'],
  ['인디고', 'indigo'],
  ['차콜', 'charcoal'],
]

const colorKey = (word: string) => COLORS.find((group) => group.includes(word))?.[0] ?? word

// 상품명 끝의 색("- 그레이")은 읽을 때마다 붙기도 빠지기도 해서, 이름과 색을 나눠서 비교한다.
function split(item: Comparable): { name: string; color: string } {
  const words = item.productName.split(/[^\p{L}\p{N}]+/u).map(norm).filter(Boolean)
  const own = norm(item.color ?? '')
  const isColor = (w: string) => w === own || COLORS.some((group) => group.includes(w))
  const rest = words.filter((w) => !isColor(w))
  return {
    name: (rest.length > 0 ? rest : words).join(''),
    color: colorKey(own || (words.filter(isColor).at(-1) ?? '')),
  }
}

// 글자 두 개씩 묶어 비교한 비슷한 정도 (0~1). 한두 글자를 잘못 읽은 것까지 같은 이름으로 본다.
function similarity(a: string, b: string): number {
  if (a === b) return 1
  const pairs = (s: string) => Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2))
  const left = pairs(a)
  const right = pairs(b)
  if (left.length === 0 || right.length === 0) return 0
  const total = left.length + right.length
  let same = 0
  for (const p of left) {
    const i = right.indexOf(p)
    if (i >= 0) {
      same++
      right.splice(i, 1)
    }
  }
  return (2 * same) / total
}

export function isSamePurchase(a: Comparable, b: Comparable): boolean {
  // 쇼핑몰을 모르는 기록(추천에서 담은 것 포함)은 어느 쇼핑몰의 것과도 비교한다.
  const anyStore = (s: string) => s === UNKNOWN_SOURCE || s === RECOMMEND_SOURCE
  if (a.source !== b.source && !anyStore(a.source) && !anyStore(b.source)) return false
  const { name: nameA, color: colorA } = split(a)
  const { name: nameB, color: colorB } = split(b)
  if (colorA && colorB && colorA !== colorB) return false

  // 이름을 못 읽은 것끼리는 같은 옷이라고 볼 근거가 없다.
  if (nameA === norm(UNKNOWN_SOURCE) || nameB === norm(UNKNOWN_SOURCE)) return false
  const brandA = norm(a.brandName)
  const brandB = norm(b.brandName)
  if (nameA === nameB && brandA === brandB) return true

  // 숫자가 다르면(모델 번호 등) 다른 상품이다.
  const digits = (s: string) => s.replace(/\D/g, '')
  if (digits(nameA) !== digits(nameB)) return false
  return similarity(brandA, brandB) >= 0.6 && similarity(nameA, nameB) >= 0.9
}

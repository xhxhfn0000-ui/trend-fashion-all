import { geminiGenerateJson, parseJsonList } from '@/lib/gemini'
import { searchLink } from '@/lib/productLink'
import type { ProductPick } from '@/lib/outfitView'
import { productKey } from '@/lib/tasteTypes'

// 찾아야 하는 아이템 하나. forWhat: 어떤 코디에서 왜 필요한지
export type Need = { category: string; item: string; forWhat: string }

// 추천할 수 있는 실제 제품. site: 브랜드 공식 홈페이지에서 읽은 것이면 그 주소
export type MatchItem = {
  id: string
  brand: string
  name: string
  category: string
  price: number | null
  url: string
  video: { id: string; title: string; channelTitle: string }
  site?: string
  unsure?: boolean // 브랜드 코멘트에 맞는지 확인할 수 없는 것
}

const MAX_PICKS = 3
const MAX_PER_CATEGORY = 70 // 종류마다 이만큼씩 보여준다 (한 종류가 자리를 다 차지하지 않게)
const GOOD_SCORE = 5 // 취향 점수가 이 이상이면 AI에게도 알려준다
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    picks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          need: { type: 'INTEGER' },
          products: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { id: { type: 'INTEGER' }, why: { type: 'STRING' } },
              required: ['id', 'why'],
            },
          },
        },
        required: ['need', 'products'],
      },
    },
  },
  required: ['picks'],
}
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// 한 브랜드가 자리를 다 차지하지 않게 브랜드마다 하나씩 돌아가며 담는다.
function mixBrands(items: MatchItem[]): MatchItem[] {
  const turn = new Map<string, number>()
  return items
    .map((item) => {
      const round = turn.get(item.brand) ?? 0
      turn.set(item.brand, round + 1)
      return { item, round }
    })
    .sort((a, b) => a.round - b.round)
    .map(({ item }) => item)
}

// 모아 둔 실제 제품 중에서 각 아이템에 맞는 것을 고른다. 제품은 번호로만 고르게 해서 없는 제품이 나올 수 없다.
export async function matchProducts(
  needs: Need[],
  catalog: MatchItem[],
  options: {
    taste: string
    ownedBrands: string[]
    season: string
    channels?: string[] // 고른 유튜버
    max?: number // 아이템마다 고를 수
    inBrand?: boolean // 고른 브랜드 안에서 찾기: 같은 브랜드에서 여러 개 골라도 된다
    hidden?: Set<string> // 싫어하거나 이미 산 제품
    score?: (p: { brand: string; name: string; price: number | null }) => number // 쌓인 취향 점수
  }
): Promise<ProductPick[][]> {
  const empty = needs.map((): ProductPick[] => [])
  const wanted = new Set(needs.map((n) => n.category))
  const max = options.max ?? MAX_PICKS
  const isPicked = (c: MatchItem) => options.channels?.includes(c.video.channelTitle) ?? false
  const score = options.score ?? (() => 0)
  const candidates = [...wanted].flatMap((w) => {
    const list = catalog
      .filter((c) => c.category === w && !options.hidden?.has(productKey(c)))
      .sort((a, b) => Number(isPicked(b)) - Number(isPicked(a)) || Number(a.unsure ?? false) - Number(b.unsure ?? false) || score(b) - score(a)) // 고른 유튜버가 소개한 것 → 브랜드 코멘트에 맞는 것 → 취향 점수
    return (options.inBrand ? mixBrands(list) : list).slice(0, MAX_PER_CATEGORY)
  })
  if (needs.length === 0 || candidates.length === 0) return empty

  const owned = new Set(options.ownedBrands.map(norm).filter(Boolean))
  const lines = candidates.map(
    (c, i) => `[${i + 1}] ${c.category} | ${c.brand} | ${c.name}` + (c.price ? ` | ${c.price}원` : '') + (isPicked(c) ? ' | 고른 유튜버가 소개' : '') + (c.unsure ? ' | 조건 확인 안 됨' : '') + (score(c) >= GOOD_SCORE ? ' | 취향에 잘 맞음' : '')
  )
  const ask = () => geminiGenerateJson(
    [
      {
        text:
          '당신은 한국 패션 스타일리스트입니다. 사용자의 코디에 필요한 아이템마다, 아래 제품 목록에서 어울리는 실제 제품을 고르세요.\n\n' +
          `[사용자 취향]\n${options.taste}\n\n` +
          `[사용자가 이미 산 브랜드]\n${options.ownedBrands.join(', ') || '(없음)'}\n\n` +
          `[필요한 아이템]\n${needs.map((n, i) => `${i + 1}. ${n.category} | ${n.item} | ${n.forWhat}`).join('\n')}\n\n` +
          `[제품 목록] ([번호] 종류 | 브랜드 | 상품명 | 가격)\n${lines.join('\n')}\n\n` +
          '아래 JSON 형식으로만 답하세요:\n' +
          '{"picks": [{"need": 1, "products": [{"id": 12, "why": "..."}]}]}\n\n' +
          '규칙:\n' +
          (options.inBrand
            ? `- 사용자가 좋아하는 브랜드의 제품 목록입니다. 아이템마다 잘 맞는 것을 가능하면 ${max}개 고르고, 종류나 색이 맞는 것이 없으면 비우세요. 같은 브랜드에서 여러 개 골라도 됩니다. 같은 제품을 여러 아이템에 쓰지 마세요.\n`
            : `- 아이템마다 가능하면 ${max}개(최소 2개), 서로 다른 브랜드로 고르세요. 같은 제품을 여러 아이템에 쓰지 마세요.\n`) +
          '- 같은 종류 안에서만 고르고, 옷의 종류·핏·분위기가 맞는 것을 고르세요. 반지 자리에 장갑, 목걸이 자리에 머플러처럼 쓰임이 다른 것은 안 됩니다. ' +
          '상품명에 색이 적혀 있으면 필요한 색과 어울리는 것만 고르고, 적혀 있지 않으면 괜찮습니다. ' +
          '맞는 것이 정말 없으면 products를 비우세요.\n' +
          (candidates.some((c) => c.unsure)
            ? '- "조건 확인 안 됨"은 사용자가 원하는 조건에 맞는지 모르는 것입니다. 표시가 없는 것에서 먼저 고르고, 맞는 것이 없을 때만 고르세요.\n'
            : '') +
          `- ${options.season}에 입을 수 있는 것만 고르세요.\n` +
          (candidates.some(isPicked)
            ? '- "고른 유튜버가 소개"라고 적힌 제품이 맞으면 먼저 고르세요. 맞지 않으면 억지로 고르지 마세요.\n'
            : '') +
          (candidates.some((c) => score(c) >= GOOD_SCORE)
            ? '- "취향에 잘 맞음"은 사용자의 반응으로 계산한 것입니다. 조건이 비슷하면 먼저 고르세요.\n'
            : '') +
          (options.inBrand ? '' : '- 새 브랜드를 발견하는 것이 목적입니다. 조건이 비슷하면 사용자가 산 적 없는 브랜드를 고르고, 한 브랜드에 몰리지 않게 하세요.\n') +
          '- why: 이 제품이 왜 어울리는지 한국어 한 문장. 상품명에 없는 소재·기능·로고·무늬를 지어내지 말고, 번호는 쓰지 마세요.',
      },
    ],
    { timeoutMs: 40_000, schema: SCHEMA }
  )
  // AI 답이 깨져서 오는 일이 가끔 있어 그때만 한 번 더 물어본다.
  let picks: Record<string, unknown>[]
  const answer = await ask()
  try {
    picks = parseJsonList(answer, 'picks')
  } catch {
    picks = parseJsonList(await ask(), 'picks')
  }

  const used = new Set<number>()
  for (const pick of picks) {
    const n = Number(pick?.need) - 1
    const need = needs[n]
    if (!need || !Array.isArray(pick.products)) continue
    const brands = new Set(empty[n].map((p) => norm(p.brand)))
    for (const p of pick.products as Record<string, unknown>[]) {
      const index = Number(p?.id) - 1
      const c = candidates[index]
      if (!c || used.has(index) || c.category !== need.category || (!options.inBrand && brands.has(norm(c.brand)))) continue
      if (empty[n].length >= max) break
      used.add(index)
      brands.add(norm(c.brand))
      empty[n].push({
        id: c.id,
        brand: c.brand,
        name: c.name,
        price: c.price,
        url: c.url,
        brandUrl: searchLink(c.brand, /(^|\.)musinsa\.com$/.test(new URL(c.url).hostname) ? 'musinsa' : undefined).url,
        newBrand: !owned.has(norm(c.brand)),
        ...(c.unsure && { unsure: true }),
        why: typeof p.why === 'string' ? p.why : '',
        video: {
          title: c.video.title,
          channel: c.video.channelTitle,
          url: c.site ?? `https://www.youtube.com/watch?v=${c.video.id}`,
        },
      })
    }
  }
  // 취향 점수가 높은 것을 앞에 놓는다.
  return empty.map((list) => [...list].sort((a, b) => Number(a.unsure ?? false) - Number(b.unsure ?? false) || score(b) - score(a)))
}

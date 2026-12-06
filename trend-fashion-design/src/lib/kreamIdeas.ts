import { geminiGenerateJson, parseJsonList } from '@/lib/gemini'
import { kreamLink } from '@/lib/productLink'
import type { ProductPick } from '@/lib/outfitView'
import type { Need } from '@/lib/productMatch'
import { findColors, findFits, productKey } from '@/lib/tasteTypes'

// 크림에서 찾아볼 만한 상품을 AI가 아는 것 안에서 고른다. 크림을 읽는 것이 아니라 사용자가 크림 검색을 직접 연다.
// 실제 상품인지 앱이 확인한 것이 아니므로, 화면에서 "AI 제안"이라고 알려준다.

const MAX_PER_NEED = 3
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    ideas: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          need: { type: 'INTEGER' },
          brand: { type: 'STRING' },
          name: { type: 'STRING' },
          why: { type: 'STRING' },
        },
        required: ['need', 'brand', 'name', 'why'],
      },
    },
  },
  required: ['ideas'],
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
// 크림 검색은 말이 길면 결과가 없다. 색·핏 같은 꾸밈말을 뺀다.
const shortName = (name: string) => {
  const words = name.split(' ')
  const kept = words.filter((w) => findColors(w).length === 0 && findFits(w).length === 0)
  return (kept.length > 0 ? kept : words).slice(0, 3).join(' ')
}
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export async function kreamIdeas(
  needs: Need[],
  options: { taste: string; ownedBrands: string[]; season: string; gender: string; hidden?: Set<string> }
): Promise<ProductPick[][]> {
  const result = needs.map((): ProductPick[] => [])
  if (needs.length === 0) return result
  const answer = await geminiGenerateJson(
    [
      {
        text:
          '당신은 한국의 한정판·패션 거래 앱 크림(KREAM)을 잘 아는 스타일리스트입니다. 사용자의 코디에 필요한 아이템마다, 크림에서 검색해 볼 만한 상품을 고르세요.\n\n' +
          `[사용자 취향]\n${options.taste}\n\n` +
          `[필요한 아이템]\n${needs.map((n, i) => `${i + 1}. ${n.category} | ${n.item} | ${n.forWhat}`).join('\n')}\n\n` +
          'JSON으로만 답하세요: {"ideas": [{"need": 1, "brand": "...", "name": "...", "why": "..."}]}\n' +
          `- 아이템마다 2~${MAX_PER_NEED}개, 서로 다른 브랜드로. 여러 아이템에 같은 상품을 쓰지 마세요.\n` +
          '- brand: 크림에서 실제로 거래되는 브랜드의 이름. 한국어로 널리 쓰는 이름이면 한국어로 쓰세요. (예: 스투시, 아식스, 아크테릭스)\n' +
          '- name: 크림 검색창에 브랜드 이름 뒤에 넣을 상품 이름. 오래 팔린 잘 알려진 제품 이름을 확실히 알 때만 쓰고(예: 젤 카야노 14), 확실하지 않으면 종류를 한 단어로만 쓰세요(예: 맨투맨, 코트, 목걸이). ' +
          '말이 길면 검색 결과가 없으니 3단어를 넘기지 말고, 오버사이즈·와이드·기본 같은 꾸밈말과 색은 빼세요. 지어낸 제품 이름·품번·연도는 쓰지 마세요. 브랜드 이름은 되풀이하지 마세요.\n' +
          '- 스니커즈만이 아니라 의류·가방·액세서리도 아이템의 종류에 맞게 고르세요. 사용자가 좋아하는 분위기에 맞는 여러 브랜드를 폭넓게 고르세요.\n' +
          `- ${options.gender}이 ${options.season}에 쓸 수 있는 것으로, 취향에서 싫다고 한 것은 피하세요.\n` +
          '- why: 이 코디에 왜 어울리는지 한국어 한 문장. 가격이나 재고는 쓰지 마세요.',
      },
    ],
    { timeoutMs: 20_000, maxModels: 2, schema: SCHEMA }
  )

  const owned = new Set(options.ownedBrands.map(norm).filter(Boolean))
  const used = new Set<string>()
  for (const idea of parseJsonList(answer, 'ideas')) {
    const at = Number(idea.need) - 1
    const brand = text(idea.brand, 40)
    const name = shortName(text(idea.name, 60))
    if (!result[at] || result[at].length >= MAX_PER_NEED || !norm(brand) || !norm(name)) continue
    const key = productKey({ brand, name })
    if (used.has(key) || options.hidden?.has(key) || result[at].some((p) => norm(p.brand) === norm(brand))) continue
    used.add(key)
    result[at].push({
      id: `kream:${key}`,
      brand,
      name,
      price: null,
      url: kreamLink(`${brand} ${name}`),
      brandUrl: kreamLink(brand),
      newBrand: !owned.has(norm(brand)),
      why: text(idea.why, 300),
      kream: true,
      video: { title: '크림에서 검색', channel: 'AI 제안', url: kreamLink(`${brand} ${name}`) },
    })
  }
  return result
}

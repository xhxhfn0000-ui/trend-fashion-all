import { createHash } from 'node:crypto'
import { geminiGenerateJson } from '@/lib/gemini'
import type { MatchItem } from '@/lib/productMatch'

// 브랜드에 쓴 코멘트로 그 브랜드의 제품을 거른다.
// 앱이 아는 것은 이름·종류·가격뿐이라, 그것만으로 알 수 없는 것은 맞다고 하지 않고 "확인 안 됨"으로 남긴다.

const MAX_ITEMS = 220
const MAX_CACHE = 60
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    yes: { type: 'ARRAY', items: { type: 'INTEGER' } },
    unknown: { type: 'ARRAY', items: { type: 'INTEGER' } },
  },
  required: ['yes', 'unknown'],
}

type Verdict = { yes: string[]; unknown: string[] } // 제품 id
const cache = new Map<string, Verdict>() // 코멘트와 제품이 그대로면 다시 묻지 않는다

async function judge(name: string, comment: string, items: MatchItem[]): Promise<Verdict> {
  const lines = items.map((p, i) => `[${i + 1}] ${p.category} | ${p.name} | ${p.price ? `${p.price}원` : '가격 모름'}`).join('\n')
  const key = createHash('sha1').update(`${name}\n${comment}\n${items.map((p) => p.id).join()}\n${lines}`).digest('hex')
  const cached = cache.get(key)
  if (cached) return cached

  const answer = await geminiGenerateJson(
    [
      {
        text:
          `아래는 패션 브랜드 "${name}"의 제품 목록입니다 ([번호] 종류 | 상품명 | 가격). 사용자가 이 브랜드에 코멘트를 남겼습니다.\n\n` +
          `[코멘트] "${comment}"\n\n[제품]\n${lines}\n\n` +
          '제품마다 코멘트의 조건에 맞는지 나눠 JSON으로만 답하세요: {"yes": [번호], "unknown": [번호]}\n' +
          '- yes: 상품명·종류·가격에 적힌 것만으로 코멘트에 맞는다고 확실히 말할 수 있는 것. (예: "바지만" → 종류가 하의인 것 모두, "10만원 이하" → 가격이 100000 이하)\n' +
          '- unknown: 상품명·종류·가격만으로는 알 수 없는 것. 로고·마크의 크기, 무늬, 핏, 디테일은 상품명에 적혀 있지 않으면 unknown입니다. ' +
          '브랜드에 대한 짐작이나 기억으로 yes라고 하지 마세요.\n' +
          '- 조건에 맞지 않는 것은 어디에도 넣지 마세요. 코멘트가 옷에 대한 것이면 가방·액세서리·신발은 빼세요.\n' +
          '- 조건이 여러 개면 모두 맞아야 yes이고, 하나라도 어긋나면 빼세요.',
      },
    ],
    { timeoutMs: 25_000, maxModels: 3, schema: SCHEMA }
  )
  const parsed = JSON.parse(answer ?? '{}') as { yes?: unknown; unknown?: unknown }
  const ids = (v: unknown) =>
    Array.isArray(v) ? [...new Set(v.map(Number))].flatMap((n) => items[n - 1]?.id ?? []) : []
  const yes = ids(parsed.yes)
  const verdict = { yes, unknown: ids(parsed.unknown).filter((id) => !yes.includes(id)) }
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value ?? '')
  cache.set(key, verdict)
  return verdict
}

// 어긋나는 것은 빼고, 맞는 것을 먼저, 알 수 없는 것은 "확인 안 됨"으로 뒤에 남긴다.
export async function applyComment(name: string, comment: string, items: MatchItem[]): Promise<MatchItem[]> {
  const list = items.slice(0, MAX_ITEMS)
  if (list.length === 0) return []
  try {
    const { yes, unknown } = await judge(name, comment, list)
    return [
      ...list.filter((p) => yes.includes(p.id)),
      ...list.filter((p) => unknown.includes(p.id)).map((p) => ({ ...p, unsure: true })),
    ]
  } catch (error) {
    console.error(`[브랜드 코멘트] ${name} 확인 실패:`, (error as Error).message)
    return list.map((p) => ({ ...p, unsure: true }))
  }
}

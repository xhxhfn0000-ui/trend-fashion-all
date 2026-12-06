import { createHash } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { geminiGenerateJson } from '@/lib/gemini'
import { fullName, type OutfitSet, type WardrobeCloth, type WornStyle } from '@/lib/wardrobeTypes'

export const MIN_SETS = 1 // 추천이 이 스타일만 보므로 한 세트부터 정리한다

type Stored = { hash: string; style: WornStyle }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, max) : [])

function describe(sets: OutfitSet[], clothes: WardrobeCloth[]): string {
  const byKey = new Map(clothes.map((c) => [c.key, c]))
  return sets
    .map((s) => {
      const mark = s.disliked ? '(싫어함) ' : s.favorite ? '★ ' : ''
      const items = s.items
        .filter((i) => !i.gone)
        .map((i) => {
          const c = byKey.get(i.key)
          return `${i.slot}: ${c ? fullName(c) : i.name}` + (c?.color ? ` (${c.color})` : '') + (c?.note ? ` / 옷에 쓴 글: "${c.note}"` : '')
        })
      return `- ${mark}${items.join(' + ')}` + (s.note ? ` / 세트에 쓴 글: "${s.note.replace(/\s+/g, ' ')}"` : '')
    })
    .join('\n')
}

// 저장한 세트들을 보고 평소 입는 스타일을 정리한다. 세트가 바뀌지 않았으면 저장해 둔 것을 그대로 쓴다.
export async function getWornStyle(
  userId: string,
  sets: OutfitSet[],
  clothes: WardrobeCloth[]
): Promise<WornStyle | null> {
  const usable = sets.filter((s) => s.items.some((i) => !i.gone))
  if (usable.filter((s) => !s.disliked).length < MIN_SETS) return null

  const text = describe(usable, clothes)
  const hash = createHash('sha1').update(text).digest('hex')
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { wornStyle: true } })
  try {
    const stored = JSON.parse(user?.wornStyle ?? 'null') as Stored | null
    if (stored?.hash === hash && stored.style.summary) return stored.style
  } catch {
    // 깨진 값이면 새로 정리한다.
  }

  const answer = await geminiGenerateJson(
    [
      {
        text:
          '한 사용자가 자기 옷장에서 실제로 입는 코디를 세트로 저장했습니다. (★는 정말 좋아하는 세트)\n' +
          `${text}\n\n` +
          '이 세트들을 보고 이 사람이 평소 어떤 옷을 어떤 스타일로 입는지 아래 JSON 형식으로만 답하세요:\n' +
          '{"summary": "...", "habits": ["..."], "keywords": ["..."]}\n' +
          '- summary: 평소 스타일 한국어 2~3문장. 여러 세트에 공통으로 나타나는 것을 중심으로.\n' +
          '- habits: 입는 습관 2~5개. 색 조합, 핏, 레이어드, 자주 쓰는 옷처럼 세트에서 확인되는 것만. (예: "데님을 거의 모든 코디에 입어요")\n' +
          '- 싫어하는 세트는 피하는 조합으로만 참고하세요. 세트와 글에 없는 내용은 지어내지 말고, 세트가 1~2개뿐이면 "자주", "항상", "통일" 같은 말을 쓰지 말고 짧게 쓰세요.\n' +
          '- keywords: 스타일 키워드 2~5개.',
      },
    ],
    { timeoutMs: 30_000 }
  )
  const value: unknown = JSON.parse((answer ?? '').replace(/^\s*```(?:json)?|```\s*$/g, '').trim())
  const parsed = ((Array.isArray(value) ? value[0] : value) ?? {}) as Record<string, unknown>
  const style: WornStyle = {
    summary: str(parsed.summary),
    habits: strings(parsed.habits, 5),
    keywords: strings(parsed.keywords, 5),
  }
  if (!style.summary) throw new Error('스타일을 정리하지 못했어요.')
  const stored: Stored = { hash, style }
  await prisma.user.update({ where: { id: userId }, data: { wornStyle: JSON.stringify(stored) } })
  return style
}

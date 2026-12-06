import { geminiGenerateJson, type GeminiPart } from '@/lib/gemini'
import { photoLabel, type OutfitItem } from '@/lib/outfitTypes'

export type OutfitAnalysis = {
  title: string
  summary: string
  keywords: string[]
  items: OutfitItem[]
  favorite: boolean // 설명에서 특별히 좋아한다고 강조했는지
  disliked: boolean // 설명이 싫어한다는 뜻인지
}

const SLOTS = ['상의', '하의', '아우터', '원피스', '신발', '모자', '가방', '액세서리']

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

// 캡처한 사진들과 사용자의 설명을 함께 읽어서 코디 하나로 정리한다.
// photos[i].owned: 그 사진의 옷을 이미 가지고 있는지 (사용자가 고른 값)
export async function analyzeOutfit(
  photos: { base64: string; mediaType: string; owned: boolean }[],
  note: string
): Promise<OutfitAnalysis> {
  const labels = photos.map((_, i) => photoLabel(i))

  const parts: GeminiPart[] = photos.flatMap((photo, i) => [
    { text: `[사진 ${labels[i]}]` },
    { inline_data: { mime_type: photo.mediaType, data: photo.base64 } },
  ])
  parts.push({
    text:
      '위 사진들은 한 사용자가 옷이나 코디를 캡처한 것입니다. ' +
      '쇼핑몰 상품 화면, 인스타 게시물, 전신 코디 사진일 수 있습니다.\n\n' +
      `[사용자 설명]\n${note || '(설명 없음)'}\n\n` +
      '사진과 설명을 함께 읽고 아래 JSON 형식으로만 답하세요:\n' +
      '{"title": "...", "summary": "...", "keywords": ["..."], ' +
      '"items": [{"photo": "A", "slot": "상의", "description": "...", "brand": null}], ' +
      '"favorite": false, "disliked": false}\n\n' +
      '규칙:\n' +
      `- 사진은 순서대로 ${labels.join(', ')}입니다. 설명의 a, b나 첫 번째, 두 번째도 이 순서를 뜻합니다.\n` +
      '- 설명이 어떤 사진의 어떤 옷을 어디에 입는지 정했다면 반드시 그대로 따르고, 그 옷만 items에 넣으세요. ' +
      '같은 사진의 다른 옷(모델이 함께 입은 옷, 추천 상품)은 빼세요.\n' +
      '- 설명이 없거나 전체 코디라고 하면 사진에 보이는 코디 전체를 items에 넣으세요.\n' +
      `- slot은 다음 중 하나: ${SLOTS.join(', ')}\n` +
      '- description: 색, 핏, 소재, 종류를 짧게. 보이지 않는 것은 추측하지 마세요.\n' +
      '- brand: 사진이나 설명에 글자로 적힌 경우만. 없으면 null.\n' +
      '- title: 코디를 한눈에 알 수 있는 짧은 이름.\n' +
      '- summary: 이 코디를 어떻게 조합하는지, 사용자가 무엇을 좋아하거나 싫어하는지 한국어 2~3문장. ' +
      '설명의 의도를 바꾸거나 과장하지 마세요.\n' +
      '- keywords: 스타일 키워드 3~6개.\n' +
      '- favorite: 설명에서 "정말", "최고" 등으로 특별히 좋아한다고 강조했을 때만 true.\n' +
      '- disliked: 설명이 이 코디를 싫어한다는 뜻일 때만 true.',
  })

  const text = await geminiGenerateJson(parts, { timeoutMs: 30_000 })
  let parsed: Record<string, unknown> = {}
  try {
    parsed = JSON.parse(text?.match(/\{[\s\S]*\}/)?.[0] ?? '{}')
  } catch {
    // 아래의 빈 결과 검사에서 안내한다.
  }

  const rawItems: unknown[] = Array.isArray(parsed.items) ? parsed.items : []
  const items = rawItems
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => {
      const photo = str(x.photo).toUpperCase()
      return {
        photo,
        slot: str(x.slot),
        description: str(x.description),
        brand: str(x.brand) || null,
        owned: photos[labels.indexOf(photo)]?.owned ?? false,
      }
    })
    .filter((x) => labels.includes(x.photo) && SLOTS.includes(x.slot) && x.description)

  const rawKeywords: unknown[] = Array.isArray(parsed.keywords) ? parsed.keywords : []
  const keywords = rawKeywords
    .map((k) => str(k).replace(/,/g, ' '))
    .filter(Boolean)
    .slice(0, 6)

  const summary = str(parsed.summary)
  if (!summary || items.length === 0) {
    throw new Error('사진에서 옷을 읽지 못했어요. 옷이 잘 보이는 사진으로 다시 시도해 주세요.')
  }
  const disliked = parsed.disliked === true
  return {
    title: str(parsed.title) || '내가 올린 코디',
    summary,
    keywords,
    items,
    favorite: parsed.favorite === true && !disliked,
    disliked,
  }
}

export type SetAnalysis = Omit<OutfitAnalysis, 'items'>

// 옷장에서 고른 옷들과 사용자의 글을 읽어서, 세트 이름과 글의 뜻(좋아함·싫어함)을 정리한다.
export async function analyzeSet(
  clothes: { slot: string; brand: string | null; name: string; color: string | null; note: string | null }[],
  note: string
): Promise<SetAnalysis> {
  const lines = clothes.map(
    (c) =>
      `- ${c.slot}: ${c.brand ?? ''} ${c.name}` +
      (c.color ? ` (${c.color})` : '') +
      (c.note ? ` / 이 옷에 써 둔 글: "${c.note.replace(/\s+/g, ' ')}"` : '')
  )
  const text = await geminiGenerateJson(
    [
      {
        text:
          '한 사용자가 가지고 있는 옷 중에서 아래 옷들을 골라 코디 한 세트로 저장했습니다.\n' +
          `${lines.join('\n')}\n\n[사용자 글]\n${note || '(글 없음)'}\n\n` +
          '아래 JSON 형식으로만 답하세요:\n' +
          '{"title": "...", "summary": "...", "keywords": ["..."], "favorite": false, "disliked": false}\n\n' +
          '규칙:\n' +
          '- title: 한눈에 알 수 있는 짧은 세트 이름. (15자 안팎)\n' +
          '- summary: 어떤 옷을 어떻게 입는 코디인지 한국어 1~2문장. 글이 있으면 그 뜻을 담고, 글에 없는 감정이나 옷에 없는 특징은 지어내지 마세요.\n' +
          '- keywords: 스타일 키워드 2~5개.\n' +
          '- favorite: 글에서 "정말", "최고" 등으로 이 코디를 특별히 좋아한다고 강조했을 때만 true.\n' +
          '- disliked: 글이 이 코디를 싫어한다는 뜻일 때만 true. 글이 없으면 둘 다 false.',
      },
    ],
    { timeoutMs: 15_000, maxModels: 3 }
  )
  const value: unknown = JSON.parse((text ?? '').replace(/^\s*```(?:json)?|```\s*$/g, '').trim())
  const parsed = ((Array.isArray(value) ? value[0] : value) ?? {}) as Record<string, unknown>
  const title = str(parsed.title)
  if (!title) throw new Error('세트를 분석하지 못했어요.')

  const rawKeywords: unknown[] = Array.isArray(parsed.keywords) ? parsed.keywords : []
  const disliked = parsed.disliked === true
  return {
    title,
    summary: str(parsed.summary),
    keywords: rawKeywords
      .map((k) => str(k).replace(/,/g, ' '))
      .filter(Boolean)
      .slice(0, 5),
    favorite: parsed.favorite === true && !disliked,
    disliked,
  }
}

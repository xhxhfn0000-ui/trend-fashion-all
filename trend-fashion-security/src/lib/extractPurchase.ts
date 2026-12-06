import { PURCHASE_PROMPT } from '@/lib/sourcePrompts'
import { normalizeSource } from '@/lib/sources'
import { geminiGenerateJson } from '@/lib/gemini'
import { toPhotoBox, type PhotoBox } from '@/lib/purchasePhoto'

export type ExtractedItem = {
  brandName: string
  productName: string
  category: string | null
  color: string | null
  price: number | null
  photoBox: PhotoBox | null // 캡처 안에서 이 상품의 사진이 있는 위치
}

type SupportedMediaType = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'

export type ExtractedPurchase = { source: string; items: ExtractedItem[] }

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

// "73,940원"처럼 글자로 와도 숫자로 바꾼다.
function toPrice(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(text(v).replace(/[^\d]/g, '') || NaN)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

// 스크린샷에서 쇼핑몰과 구매 항목을 뽑아낸다. 쇼핑몰은 사용자가 고르지 않고 AI가 화면을 보고 알아낸다.
export async function extractPurchaseItems(options: {
  imageBase64: string
  mediaType: SupportedMediaType
}): Promise<ExtractedPurchase> {
  const answer = await geminiGenerateJson([
    { inline_data: { mime_type: options.mediaType, data: options.imageBase64 } },
    {
      text:
        `${PURCHASE_PROMPT}\n\n` +
        '결과는 다른 설명 없이 아래 JSON 형식으로만 답하세요:\n' +
        '{"store": "쇼핑몰 이름", "items": [{"brandName": "...", "productName": "...", "category": "...", "color": "...", "price": 12345, "photoBox": [ymin, xmin, ymax, xmax]}]}\n' +
        '- store: 로고, 화면 문구, 주소 등 화면에 근거가 있을 때만. 알 수 없으면 null.\n' +
        '- photoBox: 그 상품의 사진(썸네일)이 있는 위치. 이미지 왼쪽 위를 0, 오른쪽 아래를 1000으로 한 정수 좌표. ' +
        '글자나 버튼은 넣지 말고 사진의 테두리에 꼭 맞추세요. 그 상품의 사진이 화면에 없으면 null.\n' +
        '- 항목이 없으면 items를 빈 배열로, 알 수 없는 값은 null로 두세요. 화면에 없는 내용을 추측하지 마세요.',
    },
  ], { timeoutMs: 30_000 })

  // 읽지 못한 것을 "0건 저장"으로 보여주지 않도록 오류로 알린다.
  const unreadable = new Error('캡처를 읽지 못했어요. 다시 시도해 주세요.')
  let parsed: { store?: unknown; items?: unknown }
  try {
    const value: unknown = JSON.parse((answer ?? '').replace(/^\s*```(?:json)?|```\s*$/g, '').trim())
    // AI가 {"items": [...]} 대신 [{"items": [...]}]나 [상품, ...]만 보내는 일이 있다.
    const first = (Array.isArray(value) ? value[0] : value) as { store?: unknown; items?: unknown } | null
    parsed = Array.isArray(value) && !Array.isArray(first?.items) ? { items: value } : (first ?? {})
  } catch {
    throw unreadable
  }
  if (!Array.isArray(parsed.items)) throw unreadable

  const items = (parsed.items as unknown[])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      brandName: text(x.brandName),
      productName: text(x.productName),
      category: text(x.category) || null,
      color: text(x.color) || null,
      price: toPrice(x.price),
      photoBox: toPhotoBox(x.photoBox),
    }))
    .filter((x) => x.brandName || x.productName)
  return { source: normalizeSource(parsed.store), items }
}

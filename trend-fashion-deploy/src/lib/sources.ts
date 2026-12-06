export const UNKNOWN_SOURCE = '알 수 없음'
export const RECOMMEND_SOURCE = '추천에서 담음' // 추천 상품에 "샀어요"를 눌러 넣은 옷

// 기존 데이터와 맞추기 위해 무신사는 'musinsa'로 저장한다. 다른 쇼핑몰은 알아낸 이름을 그대로 쓴다.
export function normalizeSource(name: unknown): string {
  const text = typeof name === 'string' ? name.trim().slice(0, 40) : ''
  if (!text) return UNKNOWN_SOURCE
  return /^(무신사|musinsa)$/i.test(text) ? 'musinsa' : text
}

export const sourceLabel = (source: string) => (source === 'musinsa' ? '무신사' : source)

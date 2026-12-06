// 카테고리는 "상위 → 하위" 구조. 하위 태그가 붙으면 상위도 함께 저장해서
// 구매내역의 "아우터"와 영상의 "코트"가 서로 만날 수 있게 한다.
export const CATEGORY_TREE: Record<string, string[]> = {
  상의: ['니트', '티셔츠', '셔츠', '후드티', '맨투맨', '가디건', '블라우스', '조끼'],
  하의: ['바지', '청바지', '슬랙스', '스커트'],
  아우터: ['코트', '패딩', '재킷', '퍼재킷', '무스탕', '플리스'],
  원피스: [],
  신발: ['부츠', '스니커즈', '로퍼'],
  가방: [],
  액세서리: ['머플러', '모자', '벨트', '장갑'],
}

// 같은 뜻의 다른 표기 → 대표 표기
const CATEGORY_SYNONYMS: Record<string, string> = {
  자켓: '재킷',
  퍼자켓: '퍼재킷',
  '퍼 재킷': '퍼재킷',
  '퍼 자켓': '퍼재킷',
  '퍼 코트': '퍼재킷',
  데님: '청바지',
  '데님 팬츠': '청바지',
  '데님 재킷': '재킷',
  '데님 자켓': '재킷',
  팬츠: '바지',
  치마: '스커트',
  후디: '후드티',
  카디건: '가디건',
  스웨터: '니트',
  드레스: '원피스',
  운동화: '스니커즈',
  스카프: '머플러',
  목도리: '머플러',
  악세사리: '액세서리',
  악세서리: '액세서리',
}

export const CATEGORIES = Object.entries(CATEGORY_TREE).flatMap(([parent, kids]) => [parent, ...kids])

export const STYLES = [
  '미니멀', '스트릿', '캐주얼', '빈티지', '러블리', '모던', '클래식',
  '유니섹스', '오피스룩', '데일리', '하이틴', '고프코어', '워크웨어',
  '페미닌', '시크', '프레피', '스포티', '보헤미안', '올드머니', '아메카지',
]

export const BRANDS = [
  '무신사스탠다드', '마르디메크르디', '디스이즈네버댓', '커버낫', '앤더슨벨',
  '인사일런스', '마크곤잘레스', '널디', '엠엘비', '폴로', '자라',
  '유니클로', '코닥', '내셔널지오그래픽', '예일', '오드스튜디오', '파르티멘토',
]

const PARENT_OF = new Map(
  Object.entries(CATEGORY_TREE).flatMap(([parent, kids]) => kids.map((k) => [k, parent] as const))
)

// 단순 포함 검사로는 오탐이 나는 단어. ("세상의", "지하의", "모자라다", "시크릿", "스포티파이")
// AI 태깅에서만 쓰고 키워드 폴백에서는 제외한다.
const UNSAFE_FOR_KEYWORD = new Set(['상의', '하의', '모자', '시크', '스포티'])

// 대표 표기로 바꾸고 상위 카테고리를 붙인다. 사전에 없는 값은 버린다.
export function normalizeCategories(values: string[]): string[] {
  const out = new Set<string>()
  for (const value of values) {
    const raw = value.trim()
    const name = CATEGORY_SYNONYMS[raw] ?? raw
    if (!CATEGORIES.includes(name)) continue
    const parent = PARENT_OF.get(name)
    if (parent) out.add(parent)
    out.add(name)
  }
  return [...out]
}

// AI가 추측으로 붙인 카테고리를 거른다. 대표 표기나 동의어가 글에 실제로 나온 것만 남기고,
// 상위 카테고리는 글에 직접 나왔거나 남은 하위가 있을 때만 유지한다.
export function groundCategories(values: string[], text: string): string[] {
  const squeezed = text.replace(/\s/g, '')
  const mentioned = (name: string) =>
    [name, ...Object.keys(CATEGORY_SYNONYMS).filter((k) => CATEGORY_SYNONYMS[k] === name)].some((form) =>
      squeezed.includes(form.replace(/\s/g, ''))
    )
  return normalizeCategories(normalizeCategories(values).filter(mentioned))
}

export function normalizeStyles(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()))].filter((v) => STYLES.includes(v))
}

// 긴 단어부터 찾고 찾은 자리는 지운다. ("청바지"가 "바지"로도 잡히지 않게)
function findWords(text: string, words: string[]): string[] {
  let rest = text
  const found: string[] = []
  for (const word of [...words].sort((a, b) => b.length - a.length)) {
    if (UNSAFE_FOR_KEYWORD.has(word) || !rest.includes(word)) continue
    found.push(word)
    rest = rest.split(word).join(' ')
  }
  return found
}

// 두 글자 브랜드는 "자라는"처럼 일반 단어에 섞이므로 앞뒤에 한글이 없을 때만 인정한다.
function hasBrand(text: string, brand: string): boolean {
  if (brand.length > 2) return text.replace(/\s/g, '').includes(brand)
  return new RegExp(`(?<![가-힣])${brand}(?![가-힣])`).test(text)
}

export type TrendTags = { categories: string[]; styles: string[]; brands: string[] }

// AI를 못 쓸 때의 폴백 태깅
export function tagByKeywords(text: string): TrendTags {
  return {
    categories: normalizeCategories(findWords(text, [...CATEGORIES, ...Object.keys(CATEGORY_SYNONYMS)])),
    styles: normalizeStyles(findWords(text, STYLES)),
    brands: BRANDS.filter((b) => hasBrand(text, b)),
  }
}

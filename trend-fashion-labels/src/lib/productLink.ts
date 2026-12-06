import { RECOMMEND_SOURCE, UNKNOWN_SOURCE, sourceLabel } from '@/lib/sources'

// 화면에 보여줄 상품 링크. exact: 사용자가 붙여넣은 정확한 주소인지 (아니면 검색 결과)
export type ProductLink = { url: string; label: string; exact: boolean }

export type PurchaseView = { photoUrl: string | null; link: ProductLink }

const NAVER = 'https://search.naver.com/search.naver?query='

// 주소 형식을 확인한 쇼핑몰만 그 쇼핑몰 안에서 검색한다. 나머지는 네이버 통합검색으로 연다.
const STORE_SEARCH: Record<string, string> = {
  musinsa: 'https://www.musinsa.com/search/goods?keyword=',
}

// 상품명에 붙은 [옵션], (옵션), "- 색상"은 검색을 방해해서 뺀다.
export function searchQuery(brand: string | null, name: string): string {
  const clean = name
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s[-–—_/]\s.*$/, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const brandText = brand && brand !== UNKNOWN_SOURCE ? brand : ''
  return `${brandText} ${clean || name}`.trim().slice(0, 80)
}

export function searchLink(query: string, source?: string): ProductLink {
  const store = source ? STORE_SEARCH[source] : undefined
  if (source && store) {
    return { url: store + encodeURIComponent(query), label: `${sourceLabel(source)}에서 검색`, exact: false }
  }
  // 쇼핑몰 이름이 아닌 값은 검색어에 넣지 않는다.
  const prefix = source && source !== UNKNOWN_SOURCE && source !== RECOMMEND_SOURCE ? `${sourceLabel(source)} ` : ''
  return { url: NAVER + encodeURIComponent(prefix + query), label: '네이버에서 검색', exact: false }
}

// 크림 검색 화면. (앱이 읽는 것이 아니라 사용자가 직접 연다)
export const kreamLink = (query: string) => `https://kream.co.kr/search?keyword=${encodeURIComponent(query.slice(0, 80))}`

export function isKream(url: string): boolean {
  try {
    return /(^|\.)kream\.co\.kr$/i.test(new URL(url).hostname)
  } catch {
    return false
  }
}

// 상품 하나가 아니라 브랜드·모음·카테고리·쇼핑몰 홈으로 가는 주소인지 (유튜버가 모음 링크를 적어 둔 경우)
export function isListLink(url: string): boolean {
  try {
    const path = new URL(url).pathname
    if (path === '/') return true
    return /\/(shops?|brands?|category|categories|collections?|exhibitions?|events?|promotions?)(\/|$)/i.test(path) && !/\/(products?|goods)\//i.test(path)
  } catch {
    return false
  }
}

// 무신사 전체에서 그 종류의 상품을 성별에 맞게 찾아보는 링크. (앱이 읽는 것이 아니라 사용자가 직접 연다)
export function musinsaLink(query: string, gender: 'men' | 'women'): ProductLink {
  const url = `${STORE_SEARCH.musinsa}${encodeURIComponent(query)}&gf=${gender === 'women' ? 'F' : 'M'}`
  return { url, label: `무신사에서 “${query}” 전체 보기`, exact: false }
}

// 구매내역 한 건의 사진과 링크
export function purchaseView(p: {
  id: string
  brandName: string
  productName: string
  source: string
  photo: string | null
  linkPhoto: string | null
  productUrl: string | null
}): PurchaseView {
  const file = p.linkPhoto ?? p.photo
  return {
    photoUrl: file ? `/api/purchases/photo?id=${p.id}&v=${encodeURIComponent(file)}` : null,
    link: p.productUrl
      ? { url: p.productUrl, label: '상품 보기', exact: true }
      : searchLink(searchQuery(p.brandName, p.productName), p.source),
  }
}

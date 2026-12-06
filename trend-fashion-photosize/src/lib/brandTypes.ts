// 좋아하는 브랜드에서 화면과 서버가 함께 쓰는 값. 서버 전용 코드를 넣지 않는다.
import { brandName } from '@/lib/tasteTypes'

export const MAX_PICKED_BRANDS = 10 // 추천받을 때 한 번에 고를 수 있는 브랜드
export const MAX_BRAND_COMMENT = 200
export const FEW_PRODUCTS = 10 // 이보다 적으면 유튜브에서 더 찾아본다

// "아트 이프 액츠"와 "아트이프액츠", "카시오(CASIO)"와 "카시오"를 같은 브랜드로 본다.
export const brandKey = (name: string) => brandName(name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export type SavedBrandView = {
  id: string
  name: string
  websiteUrl: string | null
  count: number // 모아 둔 제품 수
  siteCount: number // 그중 공식 홈페이지에서 읽은 것
  note: string | null // 마지막으로 모은 결과
  comment: string | null // 이 브랜드에서 어떤 것을 추천받고 싶은지 쓴 글
  syncedAt: string | null
}

// 유튜브에서 모은 제품에 나온 브랜드
export type KnownBrand = { name: string; count: number; websiteUrl: string | null }

export type BrandsView = { saved: SavedBrandView[]; known: KnownBrand[] }

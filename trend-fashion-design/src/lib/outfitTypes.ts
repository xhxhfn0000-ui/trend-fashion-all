// 화면(클라이언트)과 서버가 함께 쓰는 코디 관련 값. 서버 전용 코드를 넣지 않는다.

export const MAX_OUTFIT_PHOTOS = 6
export const MAX_NOTE_LENGTH = 500

// 사진 순서대로 A, B, C… 사용자가 설명에서 "A는 상의로"처럼 부를 수 있게 한다.
export const photoLabel = (index: number) => String.fromCharCode(65 + index)

export type OutfitItem = {
  photo: string // 이 옷이 나온 사진 (A, B, …)
  slot: string // 상의, 하의, 아우터, …
  description: string
  brand: string | null
  owned: boolean // 이미 가진 옷인지 (아니면 갖고 싶은 옷)
  alias?: string | null // 사용자가 직접 붙인 이름
  crop?: string | null // 캡처에서 이 옷만 잘라낸 사진 파일 (null이면 자를 것이 없음, 없으면 아직 안 함)
  clothKey?: string // 내 옷장에서 고른 옷이면 그 key (wardrobeTypes 참고)
}

// DB에 JSON 문자열로 저장한 목록을 읽는다. 값이 없거나 깨졌으면 빈 목록.
export function parseList<T>(json: string | null | undefined): T[] {
  if (!json) return []
  try {
    const value: unknown = JSON.parse(json)
    return Array.isArray(value) ? (value as T[]) : []
  } catch {
    return []
  }
}

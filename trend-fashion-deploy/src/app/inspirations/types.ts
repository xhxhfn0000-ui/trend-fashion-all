// 등록한 코디·유튜브·인스타 한 건
export type Inspiration = {
  id: string
  kind: string
  name: string
  sourceUrl: string | null
  summary: string
  keywords: string
  note: string | null
  items: string | null
  photos: string | null
  favorite: boolean
  disliked: boolean
  videos: string | null
  checkedAt: string | null
}

export type ChannelVideo = { id: string; title: string; publishedAt: string; look?: string }

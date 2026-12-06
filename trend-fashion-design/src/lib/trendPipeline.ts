import { prisma } from '@/lib/prisma'
import { fetchVideoDetails, searchTrendVideos, type YoutubeVideoDetail } from '@/lib/youtube'
import { tagVideos, type TaggableVideo, type TaggedVideo } from '@/lib/trendTagger'

export const SEASON_QUERY_TEMPLATES: Record<string, (year: number) => string[]> = {
  spring: (year) => [`${year} 봄 코디 트렌드`, `${year} 봄 패션 트렌드`],
  summer: (year) => [`${year} 여름 코디 트렌드`, `${year} 여름 패션 트렌드`],
  fall: (year) => [`${year} 가을 코디 트렌드`, `${year} 가을 패션 트렌드`],
  winter: (year) => [`${year} 겨울 코디 트렌드`, `${year} 겨울 패션 트렌드`],
}

export type SyncResult = {
  savedCount: number
  skippedCount: number
  aiTaggedCount: number // 저장한 것 중 AI로 태깅된 수 (나머지는 키워드 폴백)
  queries: string[]
}

const WATCH_URL = 'https://www.youtube.com/watch?v='

const tagColumns = (tags: TaggedVideo) => ({
  styleTags: tags.styles.join(','),
  categoryTags: tags.categories.join(','),
  brandMentions: tags.brands.join(','),
})

// 시즌별 검색어로 유튜브를 검색해서 트렌드 코디 영상을 DB에 저장한다.
// 이미 저장된 영상(sourceUrl 동일)은 건너뛴다.
export async function syncTrendVideos(options: {
  season: string
  year: number
  queries?: string[]
}): Promise<SyncResult> {
  const { season, year } = options
  const queries = options.queries ?? SEASON_QUERY_TEMPLATES[season]?.(year) ?? []

  let savedCount = 0
  let skippedCount = 0
  let aiTaggedCount = 0

  for (const query of queries) {
    const videos = await searchTrendVideos(query)

    const stored = await prisma.trendCoordi.findMany({
      where: { sourceUrl: { in: videos.map((v) => WATCH_URL + v.id) } },
      select: { sourceUrl: true },
    })
    const storedUrls = new Set(stored.map((s) => s.sourceUrl))
    const fresh = videos.filter((v) => !storedUrls.has(WATCH_URL + v.id))
    skippedCount += videos.length - fresh.length
    if (fresh.length === 0) continue

    // 전체 설명을 못 가져와도 검색 결과만으로 저장은 계속한다.
    let details = new Map<string, YoutubeVideoDetail>()
    try {
      details = await fetchVideoDetails(fresh.map((v) => v.id))
    } catch (error) {
      console.error('영상 상세 조회 실패, 검색 결과로 대체', (error as Error).message)
    }

    const taggable = fresh.map((v) => ({ ...v, ...details.get(v.id) }))
    const tagged = await tagVideos(taggable)

    for (const video of taggable) {
      const tags = tagged.get(video.id)
      if (!tags) continue
      await prisma.trendCoordi.create({
        data: {
          season,
          year,
          title: video.title,
          description: video.description,
          sourceType: 'youtube',
          sourceUrl: WATCH_URL + video.id,
          thumbnailUrl: video.thumbnailUrl || null,
          ...tagColumns(tags),
        },
      })
      savedCount++
      if (tags.taggedBy === 'ai') aiTaggedCount++
    }
  }

  return { savedCount, skippedCount, aiTaggedCount, queries }
}

export type RetagResult = { targetCount: number; updatedCount: number }

// 이미 저장된 영상의 제목·설명을 새로 받아 다시 태깅한다.
// 삭제된 영상이거나 AI 태깅에 실패한 영상은 기존 값을 그대로 둔다.
export async function retagTrendVideos(options: {
  season: string
  year: number
}): Promise<RetagResult> {
  const { season, year } = options
  const rows = await prisma.trendCoordi.findMany({
    where: { season, year, sourceType: 'youtube', sourceUrl: { startsWith: WATCH_URL } },
    select: { id: true, sourceUrl: true },
  })
  const targets = rows.map((r) => ({ rowId: r.id, videoId: r.sourceUrl.slice(WATCH_URL.length) }))

  const details = await fetchVideoDetails(targets.map((t) => t.videoId))
  const taggable: TaggableVideo[] = [...details].map(([id, detail]) => ({ id, ...detail }))
  const tagged = await tagVideos(taggable)

  let updatedCount = 0
  for (const { rowId, videoId } of targets) {
    const detail = details.get(videoId)
    const tags = tagged.get(videoId)
    if (!detail || tags?.taggedBy !== 'ai') continue
    await prisma.trendCoordi.update({
      where: { id: rowId },
      data: { title: detail.title, description: detail.description, ...tagColumns(tags) },
    })
    updatedCount++
  }
  return { targetCount: targets.length, updatedCount }
}

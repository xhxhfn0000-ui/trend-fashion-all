import { youtubeGet } from '@/lib/youtubeError'

export type YoutubeVideo = {
  id: string
  title: string
  description: string
  channelTitle: string
  publishedAt: string
  thumbnailUrl: string
}

export async function searchTrendVideos(
  query: string,
  maxResults = 12,
  publishedAfter?: string // ISO 시각. 이후에 올라온 영상만
): Promise<YoutubeVideo[]> {
  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.searchParams.set('part', 'snippet')
  url.searchParams.set('type', 'video')
  url.searchParams.set('order', 'relevance')
  url.searchParams.set('maxResults', String(maxResults))
  url.searchParams.set('q', query)
  if (publishedAfter) url.searchParams.set('publishedAfter', publishedAfter)

  const data = await youtubeGet<{
    items?: {
      id: { videoId: string }
      snippet: {
        title: string
        description: string
        channelTitle: string
        publishedAt: string
        thumbnails?: { medium?: { url?: string } }
      }
    }[]
  }>(url)

  return (data.items ?? []).map((item) => ({
    id: item.id.videoId,
    title: item.snippet.title,
    description: item.snippet.description,
    channelTitle: item.snippet.channelTitle,
    publishedAt: item.snippet.publishedAt,
    thumbnailUrl: item.snippet.thumbnails?.medium?.url ?? '',
  }))
}

export type YoutubeVideoDetail = { title: string; description: string; tags: string[] }

// 검색 결과의 설명은 앞부분만 잘려 오므로, 영상 ID로 전체 설명과 태그를 따로 가져온다.
// 검색과 달리 한 번에 50개까지 1 unit이라 할당량 부담이 거의 없다.
export async function fetchVideoDetails(ids: string[]): Promise<Map<string, YoutubeVideoDetail>> {
  const details = new Map<string, YoutubeVideoDetail>()
  for (let i = 0; i < ids.length; i += 50) {
    const url = new URL('https://www.googleapis.com/youtube/v3/videos')
    url.searchParams.set('part', 'snippet')
    url.searchParams.set('id', ids.slice(i, i + 50).join(','))

    const data = await youtubeGet<{
      items?: { id: string; snippet: { title: string; description: string; tags?: string[] } }[]
    }>(url)
    for (const item of data.items ?? []) {
      details.set(item.id, {
        title: item.snippet.title,
        description: item.snippet.description,
        tags: item.snippet.tags ?? [],
      })
    }
  }
  return details
}

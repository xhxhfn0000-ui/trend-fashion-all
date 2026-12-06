import { geminiGenerateJson, type GeminiPart } from '@/lib/gemini'
import { youtubeGet } from '@/lib/youtubeError'

const YT = 'https://www.googleapis.com/youtube/v3'

async function ytGet<T>(path: string, params: Record<string, string>, hint?: string): Promise<T> {
  const url = new URL(`${YT}/${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return youtubeGet<T>(url, hint)
}

type ChannelItem = {
  id: string
  snippet: { title: string; description: string }
  contentDetails: { relatedPlaylists: { uploads: string } }
}

export type ChannelVideo = {
  id: string
  title: string
  description: string
  publishedAt: string
  look?: string // 영상 화면을 직접 보고 읽은 코디 (없으면 아직 안 봤거나 실패)
}

export type ChannelInfo = {
  channelId: string
  title: string
  description: string
  url: string
  videos: ChannelVideo[]
}

// 입력(채널 주소, @핸들, 채널명)으로 채널을 찾고 최근 영상 제목·설명을 가져온다.
// 주소·@핸들·채널ID는 비용이 거의 없는 조회로 찾고, 채널명만 하루 100번인 검색을 쓴다.
export async function fetchYoutubeChannel(input: string): Promise<ChannelInfo> {
  const text = input.trim()
  const parts = 'snippet,contentDetails'

  const handle = text.match(/youtube\.com\/(@[^/?#\s]+)/)?.[1] ?? (text.startsWith('@') ? text : null)
  const channelIdFromUrl = text.match(/youtube\.com\/channel\/(UC[\w-]+)/)?.[1] ?? (/^UC[\w-]{20,}$/.test(text) ? text : null)

  let channel: ChannelItem | undefined
  if (handle) {
    channel = (await ytGet<{ items?: ChannelItem[] }>('channels', { part: parts, forHandle: handle })).items?.[0]
  } else if (channelIdFromUrl) {
    channel = (await ytGet<{ items?: ChannelItem[] }>('channels', { part: parts, id: channelIdFromUrl })).items?.[0]
  } else {
    const found = await ytGet<{ items?: { id: { channelId: string } }[] }>(
      'search',
      { part: 'snippet', type: 'channel', q: text, maxResults: '1' },
      '채널 이름 대신 채널 주소나 @핸들(채널 이름 아래에 @로 시작하는 글자)을 넣으면 지금도 등록할 수 있어요.'
    )
    const id = found.items?.[0]?.id.channelId
    if (id) channel = (await ytGet<{ items?: ChannelItem[] }>('channels', { part: parts, id })).items?.[0]
  }
  if (!channel) throw new Error('채널을 찾지 못했어요. 채널 주소나 @핸들로 다시 입력해 보세요.')

  const uploads = await ytGet<{
    items?: {
      snippet: { title: string; description: string; publishedAt: string; resourceId: { videoId: string } }
    }[]
  }>(
    'playlistItems',
    { part: 'snippet', playlistId: channel.contentDetails.relatedPlaylists.uploads, maxResults: '20' }
  )

  return {
    channelId: channel.id,
    title: channel.snippet.title,
    description: channel.snippet.description,
    url: `https://www.youtube.com/channel/${channel.id}`,
    videos: (uploads.items ?? []).map((i) => ({
      id: i.snippet.resourceId.videoId,
      title: i.snippet.title,
      description: i.snippet.description.slice(0, 200),
      publishedAt: i.snippet.publishedAt,
    })),
  }
}

const MAX_LOOKS = 2 // 한 번 확인할 때 화면까지 보는 영상 수 (무료 한도를 아끼려고 적게)

async function readVideoLook(video: ChannelVideo): Promise<string | undefined> {
  const text = await geminiGenerateJson(
    [
      {
        fileData: { fileUri: `https://www.youtube.com/watch?v=${video.id}`, mimeType: 'video/*' },
        videoMetadata: { endOffset: '300s', fps: 0.5 }, // 앞 5분, 2초에 한 장
      },
      {
        text:
          '이 영상 화면에 나오는 패션 코디를 보고 아래 JSON 형식으로만 답하세요:\n' +
          '{"look": "..."}\n' +
          '- look: 화면에 보이는 옷의 종류, 색, 핏, 조합을 한국어 2~3문장으로. ' +
          '화면에 보이지 않는 것은 쓰지 말고, 패션과 무관한 영상이면 빈 문자열로 두세요.',
      },
    ],
    { timeoutMs: 60_000, maxModels: 2 }
  )
  const look: unknown = JSON.parse(text?.match(/\{[\s\S]*\}/)?.[0] ?? '{}').look
  return typeof look === 'string' && look.trim() ? look.trim() : undefined
}

// 새 영상 중 최신 몇 개의 화면을 직접 본다. 실패해도 제목·설명만으로 분석을 계속한다.
export async function readVideoLooks(videos: ChannelVideo[], newIds: Set<string>): Promise<ChannelVideo[]> {
  const targets = new Set(videos.filter((v) => newIds.has(v.id)).slice(0, MAX_LOOKS))
  return Promise.all(
    videos.map(async (video) => {
      if (!targets.has(video)) return video
      try {
        return { ...video, look: await readVideoLook(video) }
      } catch (error) {
        console.warn(`영상 화면 분석 실패 (${video.id}):`, (error as Error).message)
        return video
      }
    })
  )
}

export type InspirationSummary = { summary: string; keywords: string[] }

async function summarize(parts: GeminiPart[]): Promise<InspirationSummary> {
  const text = await geminiGenerateJson(parts)
  const parsed = JSON.parse(text?.match(/\{[\s\S]*\}/)?.[0] ?? '{}')
  const keywords: string[] = Array.isArray(parsed.keywords)
    ? parsed.keywords.filter((k: unknown): k is string => typeof k === 'string' && k.trim() !== '')
    : []
  const summary = typeof parsed.summary === 'string' ? parsed.summary : ''
  if (!summary) throw new Error('스타일을 분석하지 못했어요. 다시 시도해 주세요.')
  return { summary, keywords: keywords.slice(0, 6) }
}

const FORMAT =
  '아래 JSON 형식으로만 답하세요:\n' +
  '{"summary": "...", "keywords": ["..."]}\n' +
  '- summary: 이 출처가 보여주는 패션 스타일(핏, 색감, 분위기, 즐겨 쓰는 아이템)을 한국어 2~3문장으로. ' +
  '일반론 대신 구체적인 아이템과 색을 언급하세요. 패션과 무관한 내용은 무시하세요.\n' +
  '- keywords: 스타일 키워드 4~6개.'

// 유튜브 채널의 최근 영상 제목·설명으로 스타일을 요약한다.
export async function summarizeChannel(channel: ChannelInfo): Promise<InspirationSummary> {
  const videos = channel.videos
    .map((v) => `- ${v.title} :: ${v.description}` + (v.look ? `\n  (화면에서 본 코디) ${v.look}` : ''))
    .join('\n')
  return summarize([
    {
      text:
        `다음은 유튜브 채널 "${channel.title}"의 최근 영상 제목과 설명입니다.\n\n` +
        `[채널 소개]\n${channel.description.slice(0, 300)}\n\n[최근 영상]\n${videos}\n\n` +
        `이 채널이 다루는 패션 스타일을 분석하세요. ${FORMAT}`,
    },
  ])
}

// 인스타 게시물·피드 스크린샷으로 스타일을 요약한다.
export async function summarizeImages(
  name: string,
  images: { base64: string; mediaType: string }[]
): Promise<InspirationSummary> {
  return summarize([
    ...images.map((i) => ({ inline_data: { mime_type: i.mediaType, data: i.base64 } })),
    {
      text:
        `위 이미지들은 인스타그램 계정 "${name}"의 게시물/피드 캡처입니다. ` +
        `사진 속 코디에서 드러나는 패션 스타일을 분석하세요. ${FORMAT}`,
    },
  ])
}

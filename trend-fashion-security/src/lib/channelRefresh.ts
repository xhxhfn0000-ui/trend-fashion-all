import { runAsUser } from '@/lib/apiKeys'
import { prisma } from '@/lib/prisma'
import { fetchYoutubeChannel, readVideoLooks, summarizeChannel, type ChannelVideo } from '@/lib/inspiration'
import { parseList } from '@/lib/outfitTypes'

export const REFRESH_HOURS = 6

export type RefreshResult = { newCount: number; newTitles: string[] }

// 채널의 최근 영상을 다시 읽고, 새 영상이 있으면 스타일 요약을 갱신한다.
// 새 영상이 없으면 AI를 부르지 않고 확인 시각만 남긴다.
export async function refreshChannel(id: string): Promise<RefreshResult | null> {
  const row = await prisma.inspiration.findUnique({ where: { id } })
  if (!row || row.kind !== 'youtube' || !row.sourceUrl) return null

  const channel = await fetchYoutubeChannel(row.sourceUrl)
  const before = parseList<ChannelVideo>(row.videos)
  const known = new Map(before.map((v) => [v.id, v]))
  // 채널이 영상을 지우면 오래된 영상이 목록에 다시 올라오므로, 마지막으로 본 것보다 나중에 올라온 것만 새 영상이다.
  // (예전에 등록해서 영상 목록이 없는 채널은 처음 한 번 전체를 새로 읽는다)
  const latest = before.reduce((max, v) => (v.publishedAt > max ? v.publishedAt : max), '')
  const added = channel.videos.filter((v) => !known.has(v.id) && v.publishedAt > latest)

  if (added.length === 0) {
    await prisma.inspiration.updateMany({ where: { id }, data: { checkedAt: new Date() } })
    return { newCount: 0, newTitles: [] }
  }

  channel.videos = await readVideoLooks(
    channel.videos.map((v) => ({ ...v, look: known.get(v.id)?.look })),
    new Set(added.map((v) => v.id))
  )
  const { summary, keywords } = await summarizeChannel(channel)

  // 확인하는 사이 사용자가 삭제했을 수 있어 updateMany를 쓴다.
  await prisma.inspiration.updateMany({
    where: { id },
    data: {
      name: channel.title,
      summary,
      keywords: keywords.join(','),
      videos: JSON.stringify(channel.videos),
      checkedAt: new Date(),
    },
  })
  return { newCount: added.length, newTitles: added.map((v) => v.title) }
}

// 확인한 지 오래된 채널들을 차례로 확인한다. 하나가 실패해도 나머지는 계속한다.
export async function refreshDueChannels(): Promise<void> {
  const due = new Date(Date.now() - REFRESH_HOURS * 3600_000)
  const rows = await prisma.inspiration.findMany({
    where: { kind: 'youtube', OR: [{ checkedAt: null }, { checkedAt: { lt: due } }] },
    select: { id: true, name: true, userId: true },
  })
  for (const row of rows) {
    try {
      // 등록한 사람의 키로 확인한다. 키가 없으면 확인하지 않는다.
      const result = await runAsUser(row.userId, ['gemini', 'youtube'], () => refreshChannel(row.id))
      if (result?.newCount) console.log(`[채널 확인] ${row.name}: 새 영상 ${result.newCount}개`)
    } catch (error) {
      console.error(`[채널 확인] ${row.name} 실패:`, (error as Error).message)
    }
  }
}

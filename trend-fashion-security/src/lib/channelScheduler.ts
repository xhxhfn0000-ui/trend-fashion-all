import { prisma } from '@/lib/prisma'
import { refreshDueBrands } from '@/lib/brands'
import { refreshDueChannels } from '@/lib/channelRefresh'

// 유튜브 채널의 새 영상과 저장한 브랜드의 새 제품을 확인한다.
// - 이 컴퓨터에서 켜 두면 30분마다 확인한다.
// - Vercel에서는 하루 한 번 예약 실행(/api/cron/refresh)과, 누군가 앱을 열 때 확인한다.
// 서버가 여러 대여도 한 번만 돌도록 DB에 "확인 중" 표시를 남긴다.

const FIRST_DELAY_MS = 30_000 // 서버가 켜진 직후
const TICK_MS = 30 * 60_000
const GAP_MINUTES = 25 // 이 시간 안에 이미 확인했으면 건너뛴다
const LOCK_KEY = 'job:refresh'

const globalState = globalThis as unknown as { channelSchedulerStarted?: boolean }

async function claim(): Promise<boolean> {
  const now = new Date()
  const before = new Date(now.getTime() - GAP_MINUTES * 60_000)
  const { count } = await prisma.catalogSync.updateMany({ where: { key: LOCK_KEY, syncedAt: { lt: before } }, data: { syncedAt: now } })
  if (count > 0) return true
  try {
    await prisma.catalogSync.create({ data: { key: LOCK_KEY, syncedAt: now } })
    return true
  } catch {
    return false // 이미 있고 최근에 확인했다
  }
}

// 확인할 때가 됐으면 확인한다. 확인했으면 true.
export async function refreshIfDue(): Promise<boolean> {
  if (!(await claim())) return false
  try {
    await refreshDueChannels()
  } catch (error) {
    console.error('[채널 확인] 실패:', (error as Error).message)
  }
  try {
    await refreshDueBrands()
  } catch (error) {
    console.error('[브랜드] 실패:', (error as Error).message)
  }
  return true
}

const tick = () => refreshIfDue().catch((error) => console.error('[자동 확인] 실패:', (error as Error).message))

export function startChannelScheduler() {
  if (globalState.channelSchedulerStarted || process.env.VERCEL) return // Vercel은 계속 켜져 있지 않다
  globalState.channelSchedulerStarted = true
  setTimeout(tick, FIRST_DELAY_MS).unref()
  setInterval(tick, TICK_MS).unref()
}

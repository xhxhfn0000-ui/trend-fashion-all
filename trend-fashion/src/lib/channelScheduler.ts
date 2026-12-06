import { refreshDueBrands } from '@/lib/brands'
import { refreshDueChannels } from '@/lib/channelRefresh'

const FIRST_DELAY_MS = 30_000 // 서버가 켜진 직후
const TICK_MS = 30 * 60_000 // 30분마다 "확인할 때가 된 채널"이 있는지 본다

const globalState = globalThis as unknown as { channelSchedulerStarted?: boolean; channelRefreshing?: boolean }

async function tick() {
  if (globalState.channelRefreshing) return // 이전 확인이 아직 안 끝났으면 건너뛴다
  globalState.channelRefreshing = true
  try {
    await refreshDueChannels()
  } catch (error) {
    console.error('[채널 확인] 실패:', (error as Error).message)
  }
  try {
    await refreshDueBrands()
  } catch (error) {
    console.error('[브랜드] 실패:', (error as Error).message)
  } finally {
    globalState.channelRefreshing = false
  }
}

export function startChannelScheduler() {
  if (globalState.channelSchedulerStarted) return
  globalState.channelSchedulerStarted = true
  setTimeout(tick, FIRST_DELAY_MS).unref()
  setInterval(tick, TICK_MS).unref()
}

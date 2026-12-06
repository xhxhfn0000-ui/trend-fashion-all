import { apiKey } from '@/lib/apiKeys'

// 유튜브 요청과, 실패했을 때 사용자가 알아들을 수 있는 안내

const KOREA = 'Asia/Seoul'

// 유튜브 하루 한도는 미국 태평양 시간 자정에 초기화된다. 한국 시간으로 "오늘 오후 5시"처럼 알려준다.
function resetText(now = new Date()): string {
  const pacific = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now)
  const part = (type: string) => Number(pacific.find((p) => p.type === type)?.value ?? 0)
  const left = 24 * 60 - (part('hour') * 60 + part('minute'))
  const reset = new Date(now.getTime() + left * 60_000)
  const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: KOREA })
  const time = reset.toLocaleTimeString('ko-KR', { timeZone: KOREA, hour: 'numeric' })
  return `${day(reset) === day(now) ? '오늘' : '내일'} ${time}`
}

// hint: 한도를 다 썼을 때 대신 할 수 있는 일
async function errorText(res: Response, hint: string): Promise<string> {
  const body = await res.text().catch(() => '')
  console.error(`YouTube API error (${res.status}):`, body.slice(0, 600))
  const daily = /PerDay|quotaExceeded|dailyLimitExceeded/i.test(body)
  if (daily && (res.status === 429 || res.status === 403)) {
    return `오늘 쓸 수 있는 유튜브 한도를 다 썼어요. ${resetText()} 이후에 다시 해 주세요.${hint && ` ${hint}`}`
  }
  if (res.status === 429) return '유튜브에 요청이 잠깐 몰렸어요. 1분쯤 뒤에 다시 해 주세요.'
  if (res.status >= 500) return '유튜브가 잠시 응답하지 않아요. 잠시 후 다시 해 주세요.'
  if (res.status === 404) return '유튜브에서 찾지 못했어요. 채널이나 영상이 지워졌거나 비공개일 수 있어요.'
  if (res.status === 403 || (res.status === 400 && /API[ _]key/i.test(body))) {
    return '유튜브에서 이 앱의 요청을 거절했어요. 메뉴 아래 톱니바퀴(설정)에서 유튜브 연결 코드를 확인해 주세요.'
  }
  return `유튜브에서 정보를 가져오지 못했어요. 잠시 후 다시 해 주세요. (오류 ${res.status})`
}

export async function youtubeGet<T>(url: URL, hint = ''): Promise<T> {
  const key = apiKey('youtube') // 지금 요청한 사람의 키. 주소에 넣지 않아 기록에 남지 않는다
  let res: Response
  try {
    res = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(15_000) })
  } catch {
    throw new Error('유튜브에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.')
  }
  if (!res.ok) throw new Error(await errorText(res, hint))
  return res.json()
}

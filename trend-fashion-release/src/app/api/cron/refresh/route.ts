import { type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { refreshIfDue } from '@/lib/channelScheduler'

export const maxDuration = 300

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

// Vercel 예약 실행이 하루에 한 번 부른다. CRON_SECRET을 아는 쪽만 부를 수 있다.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET ?? ''
  if (secret.length < 16 || !same(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return Response.json({ error: '허용되지 않는 요청이에요.' }, { status: 401 })
  }
  return Response.json({ ran: await refreshIfDue() })
}

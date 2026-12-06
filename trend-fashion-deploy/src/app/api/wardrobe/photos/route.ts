import { type NextRequest } from 'next/server'
import { cropPending } from '@/lib/outfitCrop'
import { withUser } from '@/lib/withUser'

const running = new Map<string, Promise<boolean>>()

// 옷장 사진 다듬기: 캡처에서 옷 부분만 자른다. 다듬을 것이 없으면 AI를 부르지 않는다.
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = body?.userId
  if (typeof userId !== 'string') return Response.json({ error: 'userId is required' }, { status: 400 })

  // 두 화면에서 동시에 열면 한 번만 자르고, 둘 다 끝날 때까지 기다린다.
  let job = running.get(userId)
  if (!job) {
    job = cropPending(userId).finally(() => running.delete(userId))
    running.set(userId, job)
  }
  return Response.json({ changed: await job })
}

export const POST = withUser(handlePOST)

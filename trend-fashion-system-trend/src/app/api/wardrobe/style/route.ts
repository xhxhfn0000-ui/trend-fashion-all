import { type NextRequest } from 'next/server'
import { GeminiError } from '@/lib/gemini'
import { loadWardrobe } from '@/lib/wardrobe'
import { MIN_SETS, getWornStyle } from '@/lib/wornStyle'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

// 저장한 세트로 본 "내가 입는 스타일". 세트가 바뀌었을 때만 AI를 부른다.
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = body?.userId
  if (typeof userId !== 'string') return Response.json({ error: 'userId is required' }, { status: 400 })
  const { clothes, sets } = await loadWardrobe(userId)
  try {
    return Response.json({ style: await getWornStyle(userId, sets, clothes), minSets: MIN_SETS })
  } catch (error) {
    const busy = error instanceof GeminiError && (error.status === 429 || error.status === 503)
    console.error('입는 스타일 정리 실패:', (error as Error).message)
    return Response.json(
      { error: busy ? 'AI가 혼잡해서 스타일을 정리하지 못했어요. 세트는 저장돼 있어요.' : '스타일을 정리하지 못했어요.' },
      { status: busy ? 503 : 500 }
    )
  }
}

export const POST = withUser(handlePOST)

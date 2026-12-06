import { type NextRequest } from 'next/server'
import { retagTrendVideos, syncTrendVideos } from '@/lib/trendPipeline'
import { withUser } from '@/lib/withUser'

async function handlePOST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const season = body.season as string | undefined
  const year = body.year as number | undefined

  if (!season || !year) {
    return Response.json({ error: 'season and year are required' }, { status: 400 })
  }

  try {
    // retag: 새로 검색하지 않고, 저장된 영상만 다시 태깅한다.
    if (body.retag === true) {
      return Response.json(await retagTrendVideos({ season, year }))
    }
    const result = await syncTrendVideos({ season, year, queries: body.queries })
    return Response.json(result)
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }
}

export const POST = withUser(handlePOST)

import { type NextRequest } from 'next/server'
import { searchTrendVideos } from '@/lib/youtube'
import { withUser } from '@/lib/withUser'

async function handleGET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q') ?? '2026 가을 코디 트렌드'

  try {
    const videos = await searchTrendVideos(query)
    return Response.json({ query, videos })
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }
}

export const GET = withUser(handleGET)

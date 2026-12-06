import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withUser } from '@/lib/withUser'

async function handleGET(request: NextRequest) {
  const season = request.nextUrl.searchParams.get('season') ?? 'winter'
  const yearParam = request.nextUrl.searchParams.get('year')

  const coordis = await prisma.trendCoordi.findMany({
    where: { season, ...(yearParam ? { year: Number(yearParam) } : {}) },
    orderBy: { fetchedAt: 'desc' },
    take: 60,
  })

  return Response.json({ season, coordis })
}

export const GET = withUser(handleGET)

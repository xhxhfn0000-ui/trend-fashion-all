import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { cleanOutfit } from '@/lib/outfitView'
import { withUser } from '@/lib/withUser'

// 저장한 코디 목록 (최신순)
async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return Response.json({ error: 'userId is required' }, { status: 400 })

  const rows = await prisma.savedOutfit.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } })
  const outfits = rows.flatMap((r) => {
    const outfit = cleanOutfit(JSON.parse(r.data))
    return outfit ? [{ id: r.id, season: r.season, createdAt: r.createdAt, outfit }] : []
  })
  return Response.json({ outfits })
}

// 저장 마크를 누름
async function handlePOST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const { userId, season } = (body ?? {}) as Record<string, unknown>
  const outfit = cleanOutfit(body?.outfit)
  if (typeof userId !== 'string' || typeof season !== 'string' || !outfit) {
    return Response.json({ error: 'userId, season, outfit are required' }, { status: 400 })
  }
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) return Response.json({ error: '존재하지 않는 userId예요.' }, { status: 404 })

  const saved = await prisma.savedOutfit.create({
    data: { userId, season: season.slice(0, 20), data: JSON.stringify(outfit) },
    select: { id: true },
  })
  return Response.json(saved)
}

// 저장 마크를 다시 눌러 해제
async function handleDELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id')
  const userId = request.nextUrl.searchParams.get('userId')
  if (!id || !userId) return Response.json({ error: 'id, userId are required' }, { status: 400 })
  await prisma.savedOutfit.deleteMany({ where: { id, userId } })
  return Response.json({ ok: true })
}

export const GET = withUser(handleGET)
export const POST = withUser(handlePOST)
export const DELETE = withUser(handleDELETE)

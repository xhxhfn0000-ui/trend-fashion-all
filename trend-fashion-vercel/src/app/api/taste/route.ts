import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { loadTasteView } from '@/lib/taste'
import { TRAIT_TYPES } from '@/lib/tasteTypes'
import { withUser } from '@/lib/withUser'

// 앱이 아는 내 취향
async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return Response.json({ error: 'userId is required' }, { status: 400 })
  return Response.json(await loadTasteView(userId))
}

// 잘못 쌓인 취향을 지우거나(muted) 되돌린다.
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const { userId, type, value, muted } = body ?? {}
  if (
    typeof userId !== 'string' ||
    typeof value !== 'string' ||
    !value.trim() ||
    typeof muted !== 'boolean' ||
    !TRAIT_TYPES.some((t) => t.key === type)
  ) {
    return Response.json({ error: 'userId, type, value, muted are required' }, { status: 400 })
  }
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
    return Response.json({ error: '존재하지 않는 userId예요.' }, { status: 404 })
  }
  const trait = `${type}:${value.slice(0, 200)}`
  if (muted) {
    const mutedAt = new Date()
    await prisma.tasteMute.upsert({
      where: { userId_trait: { userId, trait } },
      create: { userId, trait, mutedAt },
      update: { mutedAt },
    })
  } else {
    await prisma.tasteMute.deleteMany({ where: { userId, trait } })
  }
  return Response.json({ ok: true })
}

export const GET = withUser(handleGET)
export const POST = withUser(handlePOST)

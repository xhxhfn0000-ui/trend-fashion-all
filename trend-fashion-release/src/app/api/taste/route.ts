import { type NextRequest } from 'next/server'
import { type SessionUser } from '@/lib/account'
import { prisma } from '@/lib/prisma'
import { loadTasteView } from '@/lib/taste'
import { TRAIT_TYPES } from '@/lib/tasteTypes'
import { withUser } from '@/lib/withUser'

// 앱이 아는 내 취향
async function handleGET(request: NextRequest, user: SessionUser) {
  return Response.json(await loadTasteView(user.id))
}

// 잘못 쌓인 취향을 지우거나(muted) 되돌린다.
async function handlePOST(request: NextRequest, user: SessionUser) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const { type, value, muted } = body ?? {}
  const userId = user.id
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    typeof muted !== 'boolean' ||
    !TRAIT_TYPES.some((t) => t.key === type)
  ) {
    return Response.json({ error: 'type, value, muted are required' }, { status: 400 })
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

import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseList, type OutfitItem } from '@/lib/outfitTypes'
import { loadWardrobe } from '@/lib/wardrobe'
import { MAX_NAME, missingSlots, toSlot } from '@/lib/wardrobeTypes'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

// 내 옷장: 종류별 옷 + 저장한 세트
async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return Response.json({ error: 'userId is required' }, { status: 400 })
  const { clothes, sets } = await loadWardrobe(userId)
  return Response.json({ clothes, sets, missing: missingSlots(sets) })
}

// 옷을 다른 칸(상의·하의…)으로 옮기거나(slot), 구매내역·올린 코디의 옷을 옷장에 넣고 빼거나(owned), 이름을 바꾼다(name).
// 이름을 비우면 원래 이름으로 돌아간다.
async function handlePATCH(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = body?.userId
  const slot = toSlot(body?.slot)
  const owned = typeof body?.owned === 'boolean' ? body.owned : null
  const name = typeof body?.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : null
  if (typeof userId !== 'string' || typeof body?.key !== 'string' || (!slot && owned === null && name === null)) {
    return Response.json({ error: 'userId, key와 slot·owned·name 중 하나가 필요해요.' }, { status: 400 })
  }
  if (name !== null && name.length > MAX_NAME) {
    return Response.json({ error: `이름은 ${MAX_NAME}자까지 쓸 수 있어요.` }, { status: 400 })
  }

  const [kind, id, index] = body.key.split(':')
  if (kind === 'p') {
    const row = await prisma.purchaseItem.findFirst({ where: { id, userId }, select: { productName: true } })
    const alias = name && name !== row?.productName ? name : null
    const data = { ...(slot && { slot }), ...(owned !== null && { inWardrobe: owned }), ...(name !== null && { alias }) }
    const { count } = await prisma.purchaseItem.updateMany({ where: { id, userId }, data })
    if (count > 0) return Response.json({ ok: true })
  }
  if (kind === 'o') {
    const row = await prisma.inspiration.findFirst({ where: { id, userId, kind: 'outfit' } })
    const items = parseList<OutfitItem>(row?.items)
    const n = Number(index)
    // 옷장에서 만든 세트의 옷은 여기서 바꾸지 않는다.
    if (row && items[n] && !items[n].clothKey) {
      const alias = name && name !== items[n].description ? name : null
      const change = { ...(slot && { slot }), ...(owned !== null && { owned }), ...(name !== null && { alias }) }
      const next = items.map((item, i) => (i === n ? { ...item, ...change } : item))
      await prisma.inspiration.update({ where: { id: row.id }, data: { items: JSON.stringify(next) } })
      return Response.json({ ok: true })
    }
  }
  return Response.json({ error: '옷장에 없는 옷이에요.' }, { status: 404 })
}

export const GET = withUser(handleGET)
export const PATCH = withUser(handlePATCH)

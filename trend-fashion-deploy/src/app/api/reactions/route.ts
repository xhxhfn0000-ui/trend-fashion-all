import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { addBought, removeBought, type BoughtProduct } from '@/lib/boughtCloset'
import { toSlot } from '@/lib/wardrobeTypes'
import { cleanOutfit } from '@/lib/outfitView'
import { coreData, loadClosetMap, outfitData, productTraits, type ReactionData } from '@/lib/taste'
import {
  ACTIONS,
  COLORS,
  FITS,
  MAX_DISLIKE_NOTE,
  coreKey,
  findColors,
  outfitKey,
  productKey,
  toReasons,
  type ReactionStates,
  type TargetState,
} from '@/lib/tasteTypes'
import { withUser } from '@/lib/withUser'

const today = () => new Date().toLocaleDateString('sv-SE') // 이 컴퓨터의 날짜 (YYYY-MM-DD)
const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const oneOf = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : null)
function noteOf(data: string): string {
  try {
    return text((JSON.parse(data) as { note?: unknown }).note, MAX_DISLIKE_NOTE)
  } catch {
    return ''
  }
}
const bad = (error: string, status = 400) => Response.json({ error }, { status })

// 버튼 상태
async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return bad('userId is required')
  const rows = await prisma.reaction.findMany({
    where: { userId, action: { not: 'open' } },
    select: { kind: true, targetKey: true, action: true, day: true, reasons: true, data: true },
  })
  const states: ReactionStates = { outfits: {}, products: {} }
  for (const r of rows) {
    const t: TargetState = ((r.kind === 'product' ? states.products : states.outfits)[r.targetKey] ??= {})
    if (r.action === 'like') t.like = true
    if (r.action === 'bought') t.bought = true
    if (r.action === 'dislike') {
      t.dislike = toReasons(r.reasons.split(','))
      t.note = noteOf(r.data)
    }
    if (r.action === 'worn') {
      t.worn = (t.worn ?? 0) + 1
      if (r.day === today()) t.wornToday = true
    }
  }
  return Response.json(states)
}

// 반응을 켜거나(on) 끈다. outfit·product·setId 중 하나를 보낸다.
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = text(body?.userId)
  const action = ACTIONS.find((a) => a === body?.action)
  if (!body || !userId || !action) return bad('userId, action are required')
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
    return bad('존재하지 않는 userId예요.', 404)
  }

  let kind: 'outfit' | 'product'
  let targetKey: string
  let makeData: () => Promise<ReactionData | null>
  let runId = text(body.runId, 60) || null
  let bought: BoughtProduct | null = null // 상품 반응이면 옷장에 넣을 때 쓸 값
  const outfit = cleanOutfit(body.outfit)
  if (outfit) {
    kind = 'outfit'
    targetKey = outfitKey(outfit)
    runId = outfit.runId ?? null
    makeData = async () => outfitData(outfit, (await loadClosetMap(userId)).closet)
  } else if (body.product && typeof body.product === 'object') {
    const p = body.product as Record<string, unknown>
    const product = {
      brand: text(p.brand),
      name: text(p.name),
      price: typeof p.price === 'number' && Number.isFinite(p.price) ? p.price : null,
      color: oneOf(p.color, COLORS),
      fit: oneOf(p.fit, FITS),
    }
    if (!product.brand || !product.name) return bad('어떤 제품인지 알 수 없어요.')
    kind = 'product'
    targetKey = productKey(product)
    bought = {
      brand: product.brand,
      name: product.name,
      price: product.price === null ? null : Math.min(Math.max(Math.round(product.price), 0), 100_000_000),
      // 상품명에 색이 있으면 그 색을 쓴다. (color는 추천이 찾던 색이라 상품과 다를 수 있다)
      color: findColors(product.name)[0] ?? product.color,
      category: toSlot(p.category),
      url: text(p.url, 2001),
    }
    makeData = async () => ({ label: `${product.brand} ${product.name}`, traits: productTraits(product) })
  } else if (text(body.setId)) {
    const setId = text(body.setId)
    kind = 'outfit'
    targetKey = coreKey(setId)
    makeData = async () => {
      const { closet, sets } = await loadClosetMap(userId)
      const set = sets.find((s) => s.id === setId)
      return set ? coreData(set.name, set.items.flatMap((i) => (i.gone ? [] : (closet.get(i.key) ?? [])))) : null
    }
  } else {
    return bad('outfit, product, setId 중 하나가 필요해요.')
  }

  const allowed = kind === 'outfit' ? ['like', 'dislike', 'worn'] : ['like', 'dislike', 'bought', 'open']
  if (!allowed.includes(action)) return bad('여기에는 할 수 없는 반응이에요.')

  const day = action === 'worn' ? today() : ''
  const target = { userId, kind, targetKey }
  // "샀어요"는 내 옷장에도 반영한다. 실패해도 반응은 남기고 화면에 알린다.
  const closet = async (change: (product: BoughtProduct) => Promise<'added' | 'existing' | 'removed' | null>) => {
    if (action !== 'bought' || !bought) return null
    try {
      return await change(bought)
    } catch (error) {
      console.error('옷장 반영 실패', (error as Error).message)
      return 'failed' as const
    }
  }
  if (body.on === false) {
    await prisma.reaction.deleteMany({ where: { ...target, action, day } })
    const result = await closet(async (product) => ((await removeBought(userId, product)) ? 'removed' : null))
    return Response.json({ ok: true, closet: result })
  }

  const made = await makeData()
  const note = action === 'dislike' ? text(body.note, MAX_DISLIKE_NOTE).replace(/\s+/g, ' ') : ''
  const data = made && JSON.stringify(note ? { ...made, note } : made)
  if (!data) return bad('코디를 찾을 수 없어요.', 404)
  const reasons = action === 'dislike' ? toReasons(body.reasons).join(',') : ''
  // 좋아요와 싫어요는 하나만 남긴다.
  if (action === 'like' || action === 'dislike') {
    await prisma.reaction.deleteMany({ where: { ...target, action: action === 'like' ? 'dislike' : 'like' } })
  }
  await prisma.reaction.upsert({
    where: { userId_kind_targetKey_action_day: { ...target, action, day } },
    create: { ...target, action, day, reasons, data, runId },
    update: action === 'dislike' ? { reasons, data } : {},
  })
  return Response.json({ ok: true, closet: await closet((product) => addBought(userId, product)) })
}

// MY TASTE에서 반응 하나를 지운다.
async function handleDELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id')
  const userId = request.nextUrl.searchParams.get('userId')
  if (!id || !userId) return bad('id, userId are required')
  await prisma.reaction.deleteMany({ where: { id, userId } })
  return Response.json({ ok: true })
}

export const GET = withUser(handleGET)
export const POST = withUser(handlePOST)
export const DELETE = withUser(handleDELETE)

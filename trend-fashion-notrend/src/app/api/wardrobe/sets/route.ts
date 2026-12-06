import { after, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { analyzeSet } from '@/lib/outfit'
import { MAX_NOTE_LENGTH, type OutfitItem } from '@/lib/outfitTypes'
import { deleteCovers, makeMissingCovers } from '@/lib/coreCovers'
import { loadWardrobe } from '@/lib/wardrobe'
import { MAX_NAME, MAX_SET_ITEMS, fullName, sameKeys } from '@/lib/wardrobeTypes'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

// 옷장에서 고른 옷 + 글 + 강조 → 내가 입는 코디 한 세트로 저장
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = body?.userId
  const note = typeof body?.note === 'string' ? body.note.trim() : ''
  const favorite = body?.favorite === true
  const disliked = body?.disliked === true
  const keys = Array.isArray(body?.keys)
    ? [...new Set(body.keys.filter((x): x is string => typeof x === 'string'))]
    : []

  if (typeof userId !== 'string' || keys.length === 0) {
    return Response.json({ error: '옷을 한 벌 이상 골라 주세요.' }, { status: 400 })
  }
  if (keys.length > MAX_SET_ITEMS) {
    return Response.json({ error: `한 세트에 ${MAX_SET_ITEMS}벌까지 고를 수 있어요.` }, { status: 400 })
  }
  if (note.length > MAX_NOTE_LENGTH) {
    return Response.json({ error: `글은 ${MAX_NOTE_LENGTH}자까지 쓸 수 있어요.` }, { status: 400 })
  }

  const { clothes, sets } = await loadWardrobe(userId)
  const picked = keys.flatMap((key) => clothes.find((c) => c.key === key) ?? [])
  if (picked.length !== keys.length) {
    return Response.json({ error: '삭제된 옷이 들어 있어요. 다시 골라 주세요.' }, { status: 404 })
  }
  const same = sets.find((s) => sameKeys(s.items.map((i) => i.key), keys))
  if (same) return Response.json({ error: `같은 옷으로 만든 세트 “${same.name}”이 이미 있어요.` }, { status: 409 })

  // AI가 혼잡해도 세트는 저장한다. 글은 그대로 남아 추천할 때 다시 읽는다.
  const result = await analyzeSet(picked.map((c) => ({ ...c, name: fullName(c) })), note).catch((error) => {
    console.error('세트 분석 실패:', (error as Error).message)
    return null
  })
  const isDisliked = disliked || (!!result?.disliked && !favorite)
  const items: OutfitItem[] = picked.map((c) => ({
    photo: '',
    slot: c.slot,
    description: c.original,
    brand: c.brand,
    owned: true,
    clothKey: c.key,
  }))
  const last = await prisma.inspiration.aggregate({ where: { userId }, _max: { coreNo: true } })
  const saved = await prisma.inspiration.create({
    data: {
      userId,
      kind: 'outfit',
      name: result?.title ?? picked.map((c) => c.name).join(' + ').slice(0, 80),
      summary: result?.summary ?? '',
      keywords: (result?.keywords ?? []).join(','),
      note: note || null,
      items: JSON.stringify(items),
      favorite: !isDisliked && (favorite || !!result?.favorite),
      disliked: isDisliked,
      coreNo: (last._max.coreNo ?? 0) + 1,
    },
    select: { id: true, name: true, coreNo: true },
  })
  // 표지는 저장이 끝난 뒤 뒤에서 그린다.
  // (after: Vercel에서도 응답을 보낸 뒤 끝까지 그린다)
  after(() => makeMissingCovers(userId).catch((error) => console.error('표지 만들기 실패:', (error as Error).message)))
  return Response.json({ set: saved, analyzed: !!result })
}

// 코디 이름 바꾸기 (저장한 CORE, 올린 코디)
async function handlePATCH(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const { id, userId, name } = body ?? {}
  if (typeof id !== 'string' || typeof userId !== 'string' || typeof name !== 'string') {
    return Response.json({ error: 'id, userId, name are required' }, { status: 400 })
  }
  const text = name.replace(/\s+/g, ' ').trim()
  if (!text || text.length > MAX_NAME) {
    return Response.json({ error: `이름은 1~${MAX_NAME}자로 적어 주세요.` }, { status: 400 })
  }
  const { count } = await prisma.inspiration.updateMany({
    where: { id, userId, kind: 'outfit' },
    data: { name: text },
  })
  return count > 0 ? Response.json({ name: text }) : Response.json({ error: '없는 코디예요.' }, { status: 404 })
}

async function handleDELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id')
  const userId = request.nextUrl.searchParams.get('userId')
  if (!id || !userId) return Response.json({ error: 'id, userId are required' }, { status: 400 })
  // 세트만 지운다. (캡처로 올린 코디는 사진까지 지워야 해서 다른 곳에서 지운다)
  const { sets } = await loadWardrobe(userId)
  if (!sets.some((s) => s.id === id)) return Response.json({ error: '이미 삭제된 세트예요.' }, { status: 404 })
  await prisma.inspiration.deleteMany({ where: { id, userId } })
  await deleteCovers(id).catch((error) => console.error('표지 삭제 실패:', (error as Error).message)) // id는 위에서 확인했다
  return Response.json({ ok: true })
}

export const POST = withUser(handlePOST)
export const PATCH = withUser(handlePATCH)
export const DELETE = withUser(handleDELETE)

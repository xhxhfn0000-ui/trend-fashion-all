import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { analyzeOutfit } from '@/lib/outfit'
import { cropPending } from '@/lib/outfitCrop'
import { MAX_NOTE_LENGTH, MAX_OUTFIT_PHOTOS } from '@/lib/outfitTypes'
import { PHOTO_TYPES, deletePhotos, savePhotos } from '@/lib/photoStorage'
import { GeminiError } from '@/lib/gemini'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

const MAX_TOTAL_BYTES = 14 * 1024 * 1024 // Gemini에 한 번에 보낼 수 있는 크기(20MB, base64 기준)를 넘지 않게

// 코디 등록: 캡처 사진 여러 장 + 설명 + 강조 → 분석 → 저장
async function handlePOST(request: NextRequest) {
  const form = await request.formData()
  const userId = form.get('userId')
  const note = String(form.get('note') ?? '').trim()
  const favorite = form.get('favorite') === '1'
  const disliked = form.get('disliked') === '1'
  const files = form.getAll('images').filter((f): f is File => f instanceof File)
  const owned = form.getAll('owned').map((v) => v === '1') // images와 같은 순서

  if (typeof userId !== 'string' || files.length === 0) {
    return Response.json({ error: '사진을 한 장 이상 올려 주세요.' }, { status: 400 })
  }
  if (files.length > MAX_OUTFIT_PHOTOS) {
    return Response.json({ error: `사진은 한 번에 ${MAX_OUTFIT_PHOTOS}장까지 올릴 수 있어요.` }, { status: 400 })
  }
  if (note.length > MAX_NOTE_LENGTH) {
    return Response.json({ error: `설명은 ${MAX_NOTE_LENGTH}자까지 쓸 수 있어요.` }, { status: 400 })
  }
  if (files.some((f) => !PHOTO_TYPES.includes(f.type))) {
    return Response.json({ error: 'jpg, png, gif, webp 이미지만 올릴 수 있어요.' }, { status: 400 })
  }
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_BYTES) {
    return Response.json({ error: '사진 크기를 모두 합쳐 14MB 이하로 올려 주세요.' }, { status: 413 })
  }

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) return Response.json({ error: '존재하지 않는 userId예요.' }, { status: 404 })

  try {
    const photos = await Promise.all(
      files.map(async (f, i) => ({
        data: Buffer.from(await f.arrayBuffer()),
        mediaType: f.type,
        owned: owned[i] ?? false,
      }))
    )
    const result = await analyzeOutfit(
      photos.map((p) => ({ base64: p.data.toString('base64'), mediaType: p.mediaType, owned: p.owned })),
      note
    )

    // 버튼으로 고른 값이 있으면 그 값을 우선하고, 없으면 설명에서 읽은 값을 쓴다.
    const isDisliked = disliked || (result.disliked && !favorite)
    const isFavorite = !isDisliked && (favorite || result.favorite)

    const created = await prisma.inspiration.create({
      data: {
        userId,
        kind: 'outfit',
        name: result.title,
        summary: result.summary,
        keywords: result.keywords.join(','),
        note: note || null,
        items: JSON.stringify(result.items),
        favorite: isFavorite,
        disliked: isDisliked,
      },
    })
    try {
      const saved = await prisma.inspiration.update({
        where: { id: created.id },
        data: { photos: JSON.stringify(await savePhotos(created.id, photos)) },
      })
      // 캡처에서 옷 사진만 잘라 둔다. 실패해도 등록은 된 것이고, 화면을 열 때 다시 해 본다.
      await cropPending(userId, saved.id).catch((error) => console.warn('옷 사진 다듬기 실패:', (error as Error).message))
      return Response.json({ inspiration: saved })
    } catch (error) {
      // 사진을 저장하지 못했으면 반쪽짜리 기록을 남기지 않는다.
      await prisma.inspiration.deleteMany({ where: { id: created.id } })
      await deletePhotos(created.id)
      throw error
    }
  } catch (error) {
    if (error instanceof GeminiError && (error.status === 429 || error.status === 503)) {
      return Response.json(
        { error: 'AI 사용 한도에 도달했거나 서버가 혼잡해요. 잠시 후 다시 시도해 주세요.' },
        { status: error.status }
      )
    }
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }
}

export const POST = withUser(handlePOST)

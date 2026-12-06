import { prisma } from '@/lib/prisma'
import { geminiGenerateJson, parseJsonList } from '@/lib/gemini'
import { parseList, photoLabel, type OutfitItem } from '@/lib/outfitTypes'
import { photoMediaType, readPhoto, saveCrop } from '@/lib/photoStorage'
import { cropPhoto, toPhotoBox } from '@/lib/purchasePhoto'

const MAX_PER_CALL = 6 // 한 번에 다듬는 옷 (무료 한도를 아끼려고)

const isPending = (i: OutfitItem) => !i.clothKey && i.crop === undefined

// 올린 캡처(쇼핑몰 화면 전체)에서 그 옷이 나온 사진 부분만 찾는다. 자를 필요가 없거나 못 찾으면 null.
async function findBox(photo: Buffer, mediaType: string, item: OutfitItem) {
  const answer = await geminiGenerateJson(
    [
      { inline_data: { mime_type: mediaType, data: photo.toString('base64') } },
      {
        text:
          `이 이미지에서 "${item.brand ?? ''} ${item.description}" (${item.slot})이(가) 가장 크게 나온 사진의 위치를 찾아 JSON으로만 답하세요.\n` +
          '{"boxes": [{"box": [ymin, xmin, ymax, xmax]}]}\n' +
          '- 쇼핑몰 화면 캡처라면 가장 큰 상품 사진(모델 착용 사진 포함) 하나의 테두리에 꼭 맞추세요. 작은 썸네일, 글자, 버튼, 메뉴는 넣지 마세요.\n' +
          '- 상품 사진의 테두리가 안 보이고 흰 바탕에 옷만 있으면, 그 옷이 빠짐없이 들어가게 옷에 맞추세요.\n' +
          '- 좌표는 이미지 왼쪽 위를 0, 오른쪽 아래를 1000으로 한 정수입니다.\n' +
          '- 쇼핑몰 화면이 아니라 사진 자체이거나, 찾을 수 없으면 boxes를 비우세요.',
      },
    ],
    { timeoutMs: 25_000 }
  )
  // AI가 {"box": [...]} 대신 좌표만 보내는 일이 있다.
  const first = parseJsonList(answer, 'boxes')[0]
  return toPhotoBox(Array.isArray(first) ? first : (first?.box ?? first?.box_2d))
}

// 올린 코디의 옷 중 아직 다듬지 않은 사진을 자른다. (id가 있으면 그 코디만) 결과가 하나라도 바뀌면 true.
export async function cropPending(userId: string, id?: string): Promise<boolean> {
  const rows = await prisma.inspiration.findMany({
    where: { userId, kind: 'outfit', photos: { not: null }, ...(id && { id }) },
    select: { id: true, items: true, photos: true },
  })
  let left = MAX_PER_CALL
  let changed = false
  for (const row of rows) {
    const photos = parseList<string>(row.photos)
    const crops = new Map<number, string | null>()
    for (const [n, item] of parseList<OutfitItem>(row.items).entries()) {
      if (left <= 0 || !isPending(item)) continue
      left--
      try {
        const file = photos.find((_, at) => photoLabel(at) === item.photo)
        if (!file) {
          crops.set(n, null)
          continue
        }
        const photo = await readPhoto(row.id, file)
        const box = await findBox(photo, photoMediaType(file), item)
        const crop = box && (await cropPhoto(photo, box))
        crops.set(n, crop ? await saveCrop(row.id, n, crop) : null)
      } catch (error) {
        console.warn('옷 사진 다듬기 실패:', (error as Error).message) // 다음에 다시 해 본다
      }
    }
    if (crops.size === 0) continue
    // 자르는 사이 사용자가 옮기거나 뺀 것을 덮어쓰지 않게 다시 읽는다.
    const latest = await prisma.inspiration.findUnique({ where: { id: row.id }, select: { items: true } })
    if (!latest) continue
    const items = parseList<OutfitItem>(latest.items).map((i, n) => (crops.has(n) ? { ...i, crop: crops.get(n) } : i))
    await prisma.inspiration.updateMany({ where: { id: row.id }, data: { items: JSON.stringify(items) } })
    changed = true
  }
  return changed
}

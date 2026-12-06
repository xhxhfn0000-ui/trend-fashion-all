import { deleteFolder, getFile, putFile } from '@/lib/fileStore'

// 코디 사진은 개인 사진이라 공개하지 않고 API로만 보여준다. (저장 위치는 fileStore)
const ROOT = 'outfits'

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
}

export const PHOTO_TYPES = Object.keys(EXT)

export function photoMediaType(file: string): string {
  const ext = file.split('.').pop()
  return PHOTO_TYPES.find((t) => EXT[t] === ext) ?? 'application/octet-stream'
}

// id는 항상 DB에서 나온 값만 넘긴다. (요청 값을 그대로 경로에 쓰지 않는다)
export async function savePhotos(id: string, photos: { data: Buffer; mediaType: string }[]): Promise<string[]> {
  return Promise.all(
    photos.map(async (p, i) => {
      const file = `${i}.${EXT[p.mediaType]}`
      await putFile(`${ROOT}/${id}/${file}`, p.data, p.mediaType)
      return file
    })
  )
}

// 캡처에서 잘라낸 옷 사진. n: 코디 속 옷의 순서
export async function saveCrop(id: string, n: number, data: Buffer): Promise<string> {
  const file = `crop-${n}-${Date.now()}.jpg`
  await putFile(`${ROOT}/${id}/${file}`, data, 'image/jpeg')
  return file
}

export const readPhoto = (id: string, file: string) => getFile(`${ROOT}/${id}/${file}`)

export const deletePhotos = (id: string) => deleteFolder(`${ROOT}/${id}`)

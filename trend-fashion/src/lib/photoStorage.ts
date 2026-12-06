import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

// 코디 사진은 개인 사진이라 public이 아닌 storage 폴더에 두고 API로만 보여준다.
// STORAGE_DIR로 저장 위치를 바꿀 수 있다. (시험할 때 실제 사진과 섞이지 않게)
const ROOT = path.join(process.env.STORAGE_DIR ?? path.join(process.cwd(), 'storage'), 'outfits')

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
  const dir = path.join(ROOT, id)
  await mkdir(dir, { recursive: true })
  return Promise.all(
    photos.map(async (p, i) => {
      const file = `${i}.${EXT[p.mediaType]}`
      await writeFile(path.join(dir, file), p.data)
      return file
    })
  )
}

// 캡처에서 잘라낸 옷 사진. n: 코디 속 옷의 순서
export async function saveCrop(id: string, n: number, data: Buffer): Promise<string> {
  const file = `crop-${n}-${Date.now()}.jpg`
  await writeFile(path.join(ROOT, id, file), data)
  return file
}

export const readPhoto = (id: string, file: string) => readFile(path.join(ROOT, id, file))

export const deletePhotos = (id: string) => rm(path.join(ROOT, id), { recursive: true, force: true })

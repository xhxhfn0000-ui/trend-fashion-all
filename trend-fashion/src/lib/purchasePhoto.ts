import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp, { type Sharp } from 'sharp'

// 구매한 옷 사진. 개인 사진이라 public이 아닌 storage 폴더에 두고 API로만 보여준다.
// id와 파일 이름은 항상 DB에서 나온 값만 넘긴다. (요청 값을 그대로 경로에 쓰지 않는다)
// STORAGE_DIR로 저장 위치를 바꿀 수 있다. (시험할 때 실제 사진과 섞이지 않게)
const ROOT = path.join(process.env.STORAGE_DIR ?? path.join(process.cwd(), 'storage'), 'purchases')
const MAX_SIDE = 600

// 이미지 안의 위치 [위, 왼쪽, 아래, 오른쪽]. 이미지 크기와 상관없이 0~1000으로 나타낸다.
export type PhotoBox = [number, number, number, number]

export function toPhotoBox(v: unknown): PhotoBox | null {
  if (!Array.isArray(v) || v.length !== 4) return null
  const n = v.map(Number)
  if (n.some((x) => !Number.isFinite(x) || x < 0 || x > 1000)) return null
  const [top, left, bottom, right] = n
  return bottom > top && right > left ? [top, left, bottom, right] : null
}

const toJpeg = (s: Sharp) =>
  s
    .flatten({ background: 'white' })
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer()

// 캡처에서 옷 사진 부분만 잘라낸다. 사진으로 보기 어려운 위치(너무 작거나, 길쭉하거나, 화면 거의 전체)면 null.
export async function cropPhoto(image: Buffer, box: PhotoBox): Promise<Buffer | null> {
  const { width, height } = await sharp(image).metadata()
  if (!width || !height) return null
  const top = Math.round((box[0] / 1000) * height)
  const left = Math.round((box[1] / 1000) * width)
  const w = Math.round((box[3] / 1000) * width) - left
  const h = Math.round((box[2] / 1000) * height) - top
  const ratio = w / h
  if (w < 40 || h < 40 || ratio < 0.4 || ratio > 2.5 || (w * h) / (width * height) > 0.7) return null
  return toJpeg(sharp(image).extract({ left, top, width: w, height: h }))
}

// 인터넷에서 받은 이미지를 확인하고 작은 jpg로 바꾼다. 이미지가 아니면 null.
export async function normalizePhoto(image: Buffer): Promise<Buffer | null> {
  try {
    const { format, width = 0, height = 0 } = await sharp(image).metadata()
    if (!['jpeg', 'png', 'webp', 'gif', 'heif'].includes(format ?? '') || width < 100 || height < 100) return null
    return await toJpeg(sharp(image).rotate())
  } catch {
    return null
  }
}

export async function savePurchasePhoto(id: string, kind: 'crop' | 'link', data: Buffer): Promise<string> {
  const dir = path.join(ROOT, id)
  await mkdir(dir, { recursive: true })
  const file = `${kind}-${Date.now()}.jpg` // 바뀔 때마다 이름을 바꿔 브라우저가 옛 사진을 쓰지 않게
  await writeFile(path.join(dir, file), data)
  return file
}

export const readPurchasePhoto = (id: string, file: string) => readFile(path.join(ROOT, id, file))

// 옷을 삭제할 때 그 옷의 사진 폴더를 통째로 지운다.
export const deletePurchasePhotos = (id: string) => rm(path.join(ROOT, id), { recursive: true, force: true })

export async function deletePurchasePhoto(id: string, file: string | null) {
  if (file) await rm(path.join(ROOT, id, file), { force: true })
}

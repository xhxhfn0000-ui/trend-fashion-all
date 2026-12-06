import { randomInt } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { prisma } from '@/lib/prisma'
import { drawCover, tintOf } from '@/lib/coverArt'
import { loadWardrobe } from '@/lib/wardrobe'
import { fullName, type OutfitSet } from '@/lib/wardrobeTypes'

// 파일 이름과 폴더 이름(id)은 항상 DB에서 나온 값만 쓴다. (요청 값을 그대로 경로에 쓰지 않는다)
const ROOT = path.join(process.env.STORAGE_DIR ?? path.join(process.cwd(), 'storage'), 'covers')
const ORDER = ['아우터', '상의', '원피스', '하의', '신발']

export const readCover = (id: string, file: string) => readFile(path.join(ROOT, id, file))
export const deleteCovers = (id: string) => rm(path.join(ROOT, id), { recursive: true, force: true })

// 겉옷부터 차례로 보고, 처음으로 색을 알 수 있는 옷의 색을 쓴다.
async function setTint(set: OutfitSet, userId: string) {
  const { clothes } = await loadWardrobe(userId)
  for (const slot of ORDER) {
    for (const item of set.items.filter((i) => i.slot === slot)) {
      const cloth = clothes.find((c) => c.key === item.key)
      const tint = tintOf(`${cloth?.color ?? ''} ${cloth ? fullName(cloth) : item.name}`)
      if (tint) return tint
    }
  }
  return null
}

// 표지를 새로 그려서 바꾼다.
async function makeCover(set: OutfitSet, userId: string): Promise<void> {
  const image = await drawCover(randomInt(2 ** 31), await setTint(set, userId))
  const before = await prisma.inspiration.findUnique({ where: { id: set.id }, select: { cover: true } })
  if (!before) return // 그리는 사이 삭제됨
  const file = `${Date.now()}.jpg`
  await mkdir(path.join(ROOT, set.id), { recursive: true })
  await writeFile(path.join(ROOT, set.id, file), image)
  const { count } = await prisma.inspiration.updateMany({ where: { id: set.id }, data: { cover: file } })
  if (count === 0) await deleteCovers(set.id)
  else if (before.cover) await rm(path.join(ROOT, set.id, before.cover), { force: true })
}

const globalState = globalThis as unknown as { coverJobs?: Map<string, Promise<boolean>> }

// 아직 표지가 없는 CORE의 표지를 만든다. 하나라도 만들었으면 true. 동시에 불러도 한 번만 그린다.
export function makeMissingCovers(userId: string): Promise<boolean> {
  const jobs = (globalState.coverJobs ??= new Map())
  let job = jobs.get(userId)
  if (!job) {
    job = (async () => {
      const { sets } = await loadWardrobe(userId)
      const missing = sets.filter((s) => !s.coverUrl)
      for (const set of missing) await makeCover(set, userId)
      return missing.length > 0
    })().finally(() => jobs.delete(userId))
    jobs.set(userId, job)
  }
  return job
}

// 표지를 다른 그림으로 다시 만든다.
export async function remakeCover(userId: string, id: string): Promise<boolean> {
  const { sets } = await loadWardrobe(userId)
  const set = sets.find((s) => s.id === id)
  if (!set) return false
  await makeCover(set, userId)
  return true
}

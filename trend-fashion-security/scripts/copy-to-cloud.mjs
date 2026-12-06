// 이 컴퓨터의 데이터(prisma/dev.db)와 사진(storage/)을 Supabase(DB와 사진 저장소)로 한 번 복사한다.
// 원본은 읽기만 하고 바꾸지 않는다.
//
// 쓰는 법 (값은 .env.cloud 같은 파일에 넣어 두고):
//   node --env-file=.env.cloud scripts/copy-to-cloud.mjs [dev.db 경로] [storage 폴더 경로] [--no-photos | --photos-only]
//
// 필요한 값: DATABASE_URL(또는 DIRECT_URL), S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET
// 먼저 `npx prisma migrate deploy`로 Supabase에 표를 만들어 둬야 한다.

import { DatabaseSync } from 'node:sqlite'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { AwsClient } from 'aws4fetch'
import { Prisma, PrismaClient } from '@prisma/client'

const args = process.argv.slice(2)
const noPhotos = args.includes('--no-photos')
const photosOnly = args.includes('--photos-only') // 사진만 다시 올릴 때
const [dbPath = 'prisma/dev.db', storageDir = 'storage'] = args.filter((a) => !a.startsWith('--'))

// 로그인 상태와 틀린 횟수는 옮기지 않는다. (옮긴 뒤 다시 로그인한다)
const ORDER = [
  'User', 'Brand', 'TrendCoordi', 'CatalogVideo',
  'Inspiration', 'PurchaseItem', 'BrandProduct', 'SavedBrand', 'SavedCoordi', 'SavedOutfit',
  'CatalogProduct', 'CatalogSync', 'Reaction', 'RecommendRun', 'TasteMute', 'Invite',
]

const lower = (s) => s[0].toLowerCase() + s.slice(1)

function convert(model, row) {
  const out = {}
  for (const f of model.fields) {
    if (f.kind !== 'scalar' || !(f.name in row)) continue
    const v = row[f.name]
    if (v === null || v === undefined) out[f.name] = null
    else if (f.type === 'DateTime') out[f.name] = new Date(typeof v === 'number' || /^\d+$/.test(v) ? Number(v) : String(v).replace(' ', 'T') + (/[zZ+]/.test(String(v)) ? '' : 'Z'))
    else if (f.type === 'Boolean') out[f.name] = v === 1 || v === true || v === '1' || v === 'true'
    else if (f.type === 'Int') out[f.name] = Number(v)
    else out[f.name] = typeof v === 'bigint' ? String(v) : v
  }
  return out
}

async function copyData() {
  const source = new DatabaseSync(dbPath, { readOnly: true })
  const prisma = new PrismaClient(process.env.DIRECT_URL ? { datasourceUrl: process.env.DIRECT_URL } : undefined)
  try {
    if ((await prisma.user.count()) > 0) {
      throw new Error('Supabase에 이미 사용자가 있어요. 두 번 복사하지 않도록 멈췄어요. (다시 하려면 Supabase 표를 비워 주세요)')
    }
    const admin = source.prepare(`select count(*) n from "User" where role = 'admin' and passwordHash is not null`).get()
    if (!admin.n) throw new Error('관리자 비밀번호가 아직 없어요. 먼저 이 컴퓨터에서 /setup으로 관리자 계정을 정해 주세요.')

    const models = Object.fromEntries(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]))
    // 중간에 실패하면 아무것도 남지 않게 한 번에 넣는다.
    await prisma.$transaction(
      async (tx) => {
        for (const name of ORDER) {
          const rows = source.prepare(`select * from "${name}"`).all().map((r) => convert(models[name], r))
          for (let i = 0; i < rows.length; i += 500) {
            await tx[lower(name)].createMany({ data: rows.slice(i, i + 500) })
          }
          console.log(`${name}: ${rows.length}줄`)
        }
      },
      { timeout: 300_000, maxWait: 30_000 }
    )
    const sealed = source.prepare(`select count(*) n from "User" where geminiKey is not null or youtubeKey is not null`).get()
    if (sealed.n) console.log(`\n계정에 저장한 API 키가 ${sealed.n}명 있어요. Vercel의 APP_SECRET이 storage/app-secret과 다르면 그 사람들은 SETTINGS에서 키를 다시 넣어야 해요.`)
  } finally {
    source.close()
    await prisma.$disconnect()
  }
}

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }

async function copyPhotos() {
  const { S3_ENDPOINT: endpoint, S3_REGION: region, S3_ACCESS_KEY_ID: id, S3_SECRET_ACCESS_KEY: secret, S3_BUCKET: bucket } = process.env
  if (!endpoint || !region || !id || !secret || !bucket) {
    throw new Error('S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET 값을 넣어 주세요.')
  }
  const client = new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: 's3', region })
  const base = `${endpoint.replace(/\/+$/, '')}/${encodeURIComponent(bucket)}`
  let count = 0
  for (const folder of ['outfits', 'purchases', 'covers']) {
    const entries = await readdir(path.join(storageDir, folder), { recursive: true, withFileTypes: true }).catch(() => [])
    for (const e of entries.filter((d) => d.isFile())) {
      const full = path.join(e.parentPath, e.name)
      const key = path.relative(storageDir, full).split(path.sep).join('/')
      const type = TYPES[e.name.split('.').pop().toLowerCase()]
      if (!type) continue
      const res = await client.fetch(`${base}/${key}`, { method: 'PUT', body: await readFile(full), headers: { 'content-type': type } })
      if (!res.ok) throw new Error(`사진을 올리지 못했어요 (${res.status}): ${key}`)
      count++
    }
  }
  console.log(`사진: ${count}장`)
  if (count === 0) console.log(`(${path.resolve(storageDir)} 폴더에 사진이 없어요. 경로가 맞는지 확인해 주세요)`)
}

try {
  if (!photosOnly) await copyData()
  if (!noPhotos) await copyPhotos()
  console.log('\n복사를 마쳤어요.')
} catch (error) {
  console.error('\n멈췄어요:', error.message)
  process.exitCode = 1
}

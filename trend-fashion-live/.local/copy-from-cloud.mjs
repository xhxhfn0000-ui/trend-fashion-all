// 배포 사이트의 데이터(Supabase DB와 사진)를 이 컴퓨터의 시험용 DB(tflive)로 내려받는다.
// 배포 쪽은 읽기만 하고 아무것도 바꾸지 않는다. 이 컴퓨터의 사본은 새로 받은 것으로 갈아끼운다.
//
//   node --env-file=<.env.cloud 경로> D:/trend-fashion-live/.local/copy-from-cloud.mjs

import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AwsClient } from 'aws4fetch'
import { PrismaClient } from '@prisma/client'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

// 부모 먼저. 로그인 상태와 틀린 횟수는 옮기지 않는다.
const ORDER = [
  'user', 'brand', 'trendCoordi', 'catalogVideo',
  'inspiration', 'purchaseItem', 'brandProduct', 'savedBrand', 'savedCoordi', 'savedOutfit',
  'catalogProduct', 'catalogSync', 'reaction', 'recommendRun', 'tasteMute', 'invite',
]

async function main() {
  const from = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!from) throw new Error('DIRECT_URL이 없어요. --env-file에 .env.cloud를 넣어 주세요.')
  const found = spawnSync(process.execPath, [path.join(here, 'start.mjs'), 'url'], { encoding: 'utf8' }).stdout.trim()
  const to = process.env.LOCAL_URL || found
  if (!to || !['localhost', '127.0.0.1'].includes(new URL(to).hostname)) throw new Error('받을 곳이 이 컴퓨터의 DB가 아니라서 멈췄어요.')
  if (new URL(from).host === new URL(to).host) throw new Error('보내는 곳과 받는 곳이 같아서 멈췄어요.')

  const source = new PrismaClient({ datasourceUrl: from })
  const target = new PrismaClient({ datasourceUrl: `${to}&pgbouncer=true` })
  try {
    const data = {}
    for (const name of ORDER) data[name] = await source[name].findMany()
    if (data.user.length === 0) throw new Error('배포 DB에서 사용자를 찾지 못해 멈췄어요.')
    await target.$transaction(
      async (tx) => {
        await tx.session.deleteMany()
        await tx.loginAttempt.deleteMany()
        for (const name of [...ORDER].reverse()) await tx[name].deleteMany()
        for (const name of ORDER) {
          for (let i = 0; i < data[name].length; i += 500) await tx[name].createMany({ data: data[name].slice(i, i + 500) })
          console.log(`${name}: ${data[name].length}줄`)
        }
      },
      { timeout: 300_000, maxWait: 30_000 }
    )
  } finally {
    await source.$disconnect()
    await target.$disconnect()
  }
}

async function photos() {
  const { S3_ENDPOINT: endpoint, S3_REGION: region, S3_ACCESS_KEY_ID: id, S3_SECRET_ACCESS_KEY: secret, S3_BUCKET: bucket } = process.env
  if (!endpoint || !region || !id || !secret || !bucket) throw new Error('S3_* 값이 없어 사진은 받지 못했어요.')
  const client = new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: 's3', region })
  const base = `${endpoint.replace(/\/+$/, '')}/${encodeURIComponent(bucket)}`
  const get = async (url) => {
    const res = await client.fetch(url) // 읽기(GET)만 한다
    if (!res.ok) throw new Error(`사진을 받지 못했어요 (${res.status})`)
    return res
  }
  let count = 0
  for (const folder of ['outfits', 'purchases', 'covers']) {
    let token = ''
    do {
      const url = new URL(base)
      url.searchParams.set('list-type', '2')
      url.searchParams.set('prefix', `${folder}/`)
      if (token) url.searchParams.set('continuation-token', token)
      const xml = await (await get(url.toString())).text()
      for (const [, key] of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) {
        if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(key) || key.split('/').includes('..')) continue
        const file = path.join(root, 'storage', ...key.split('/'))
        await mkdir(path.dirname(file), { recursive: true })
        await writeFile(file, Buffer.from(await (await get(`${base}/${key}`)).arrayBuffer()))
        count++
      }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? '') : ''
    } while (token)
  }
  console.log(`사진: ${count}장`)
}

try {
  await main()
  await photos()
  console.log('\n내려받기를 마쳤어요. localhost:3200을 새로고침하고 다시 로그인해 주세요.')
} catch (error) {
  console.error('\n멈췄어요:', error.message)
  process.exitCode = 1
}

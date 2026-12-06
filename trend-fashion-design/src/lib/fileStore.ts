import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { AwsClient } from 'aws4fetch'

// 사진 파일을 넣고 꺼내는 곳.
// S3_* 값이 있으면 인터넷 저장소(Supabase Storage의 비공개 버킷)에, 없으면 이 컴퓨터의 storage 폴더에 둔다.
// S3 방식이라 Cloudflare R2처럼 같은 방식을 쓰는 다른 저장소도 값만 바꾸면 된다.
// key는 "outfits/<id>/0.jpg"처럼 쓰고, 항상 DB에서 나온 값으로만 만든다. (요청 값을 그대로 쓰지 않는다)

const LOCAL_ROOT = process.env.STORAGE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), 'storage')

type Remote = { client: AwsClient; base: string }
let store: Remote | null | undefined

function remote(): Remote | null {
  if (store !== undefined) return store
  const {
    S3_ENDPOINT: endpoint,
    S3_REGION: region,
    S3_ACCESS_KEY_ID: id,
    S3_SECRET_ACCESS_KEY: secret,
    S3_BUCKET: bucket,
  } = process.env
  if (!endpoint || !region || !id || !secret || !bucket) {
    if (process.env.VERCEL) throw new Error('사진 저장소 설정이 없어요. Vercel 환경 변수에 S3_* 값을 넣어 주세요.')
    return (store = null)
  }
  store = {
    client: new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: 's3', region }),
    base: `${endpoint.replace(/\/+$/, '')}/${encodeURIComponent(bucket)}`,
  }
  return store
}

const SAFE = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/
function check(key: string): string {
  if (!SAFE.test(key) || key.split('/').some((s) => s === '.' || s === '..')) throw new Error(`잘못된 파일 이름: ${key}`)
  return key
}

const local = (key: string) => path.join(/*turbopackIgnore: true*/ LOCAL_ROOT, ...check(key).split('/'))

async function call(r: Remote, method: string, url: string, init: RequestInit = {}) {
  const res = await r.client.fetch(url, { method, ...init })
  if (res.ok) return res
  // 저장소에 따라 없는 파일을 404 대신 400 + NoSuchKey로 알려 준다.
  const missing = res.status === 404 || (await res.text().catch(() => '')).includes('NoSuchKey')
  if (method === 'DELETE' && missing) return res
  const error = new Error(`사진 저장소 오류 (${res.status})`) as Error & { code?: string }
  if (missing) error.code = 'ENOENT' // 파일이 없을 때 storage 폴더와 같은 오류로 알린다
  throw error
}

export async function putFile(key: string, data: Buffer, contentType: string): Promise<void> {
  const r = remote()
  if (!r) {
    await mkdir(path.dirname(local(key)), { recursive: true })
    await writeFile(local(key), data)
    return
  }
  await call(r, 'PUT', `${r.base}/${check(key)}`, { body: new Uint8Array(data), headers: { 'content-type': contentType } })
}

// 없는 파일이면 오류를 낸다.
export async function getFile(key: string): Promise<Buffer> {
  const r = remote()
  if (!r) return readFile(local(key))
  const res = await call(r, 'GET', `${r.base}/${check(key)}`)
  return Buffer.from(await res.arrayBuffer())
}

export async function deleteFile(key: string): Promise<void> {
  const r = remote()
  if (!r) return rm(local(key), { force: true })
  await call(r, 'DELETE', `${r.base}/${check(key)}`)
}

// "outfits/<id>" 아래 파일을 모두 지운다.
export async function deleteFolder(folder: string): Promise<void> {
  const r = remote()
  if (!r) return rm(local(folder), { recursive: true, force: true })
  const keys = await listFiles(folder)
  for (const key of keys) await call(r, 'DELETE', `${r.base}/${key}`)
}

// 폴더 아래 파일의 key 목록
export async function listFiles(folder: string): Promise<string[]> {
  const r = remote()
  const prefix = `${check(folder)}/`
  if (!r) {
    const names = await readdir(local(folder), { recursive: true, withFileTypes: true }).catch(() => [])
    return names
      .filter((d) => d.isFile())
      .map((d) => path.relative(LOCAL_ROOT, path.join(d.parentPath, d.name)).split(path.sep).join('/'))
  }
  const keys: string[] = []
  let token = ''
  do {
    const url = new URL(r.base)
    url.searchParams.set('list-type', '2')
    url.searchParams.set('prefix', prefix)
    if (token) url.searchParams.set('continuation-token', token)
    const xml = await (await call(r, 'GET', url.toString())).text()
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1].replace(/&amp;/g, '&'))
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? '') : ''
  } while (token)
  return keys
}

export const usingRemoteStore = () => remote() !== null

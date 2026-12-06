import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// 계정에 저장하는 API 키를 암호화한다. 푸는 열쇠는 DB가 아니라 APP_SECRET(배포)이나 storage/app-secret(이 컴퓨터)에 둔다.
// (DB 백업만 새어 나가서는 키를 볼 수 없다)

const FILE = path.join(process.env.STORAGE_DIR ?? path.join(process.cwd(), 'storage'), 'app-secret')
let cached: Buffer | null = null

function secret(): Buffer {
  if (cached) return cached
  let text = process.env.APP_SECRET ?? ''
  // Vercel은 파일이 남지 않아서 열쇠를 꼭 환경 변수로 넣어야 한다. (매번 새로 만들면 저장한 키를 못 푼다)
  if (!text && process.env.VERCEL) throw new Error('APP_SECRET이 없어요. Vercel 환경 변수에 넣어 주세요.')
  if (!text) {
    try {
      text = readFileSync(FILE, 'utf8').trim()
    } catch {
      mkdirSync(path.dirname(FILE), { recursive: true })
      try {
        writeFileSync(FILE, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
      } catch {
        // 동시에 만들어졌으면 먼저 만든 것을 읽는다.
      }
      text = readFileSync(FILE, 'utf8').trim()
    }
  }
  if (text.length < 32) throw new Error('APP_SECRET이 너무 짧아요. (32자 이상)')
  cached = createHash('sha256').update(text).digest()
  return cached
}

// userId와 종류를 함께 묶어서, 다른 사람의 암호문을 가져다 붙여도 풀리지 않게 한다.
export function seal(text: string, label: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv).setAAD(Buffer.from(label))
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}

export function unseal(sealed: string | null, label: string): string | null {
  if (!sealed) return null
  try {
    const raw = Buffer.from(sealed, 'base64')
    const decipher = createDecipheriv('aes-256-gcm', secret(), raw.subarray(0, 12)).setAAD(Buffer.from(label))
    decipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    return null // 열쇠가 바뀌었으면 다시 등록해야 한다
  }
}

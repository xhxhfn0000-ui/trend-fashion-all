import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { type NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { SESSION_COOKIE } from '@/lib/sessionCookie'

const SESSION_DAYS = 30
const DAY = 24 * 3600_000
export const MIN_PASSWORD = 8
export const MAX_PASSWORD = 100
export const INVITE_DAYS = 7

// ---- 비밀번호: 되돌릴 수 없게 바꿔서 저장한다.

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key)
    )
  )

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('hex')}$${(await derive(password, salt)).toString('hex')}`
}

const DUMMY = `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`

// 없는 계정이어도 같은 시간이 걸리게 해서, 아이디가 있는지 알아낼 수 없게 한다.
export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  const [, salt, hash] = (stored ?? DUMMY).split('$')
  const expected = Buffer.from(hash ?? '', 'hex')
  const actual = await derive(password, Buffer.from(salt ?? '', 'hex'))
  return expected.length === actual.length && timingSafeEqual(expected, actual) && stored !== null
}

export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `비밀번호는 ${MIN_PASSWORD}자 이상으로 정해 주세요.`
  if (password.length > MAX_PASSWORD) return `비밀번호는 ${MAX_PASSWORD}자까지 쓸 수 있어요.`
  return null
}

export function cleanLoginId(v: unknown): string | null {
  const id = typeof v === 'string' ? v.trim().toLowerCase() : ''
  return /^[a-z0-9_]{3,20}$/.test(id) ? id : null
}
export const LOGIN_ID_RULE = '아이디는 영어 소문자·숫자·밑줄(_)로 3~20자예요.'

// 헷갈리는 글자(0·O·1·I)를 뺀 무작위 글자
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const randomText = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('')
export const newInviteCode = () => `${randomText(5)}-${randomText(5)}`
export const newTempPassword = () => `${randomText(6)}-${randomText(6)}`
export const cleanInviteCode = (v: unknown) =>
  typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{5})(.{5})$/, '$1-$2') : ''

// ---- 로그인 상태

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export type SessionUser = {
  id: string
  name: string | null
  loginId: string | null
  role: string
  blocked: boolean
  geminiKey: string | null
  youtubeKey: string | null
}

export async function sessionUser(request: NextRequest): Promise<SessionUser | null> {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (!token) return null
  const row = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        select: { id: true, name: true, loginId: true, role: true, blocked: true, geminiKey: true, youtubeKey: true },
      },
    },
  })
  if (!row || row.expiresAt < new Date() || row.user.blocked) return null
  return row.user
}

const isHttps = (request: NextRequest) =>
  request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https' || request.nextUrl.protocol === 'https:'

export async function startSession(request: NextRequest, userId: string, body: object): Promise<NextResponse> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY)
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  await prisma.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } })
  const res = NextResponse.json(body)
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isHttps(request), path: '/', expires: expiresAt })
  return res
}

export async function endSession(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } })
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}

// 지금 기기만 빼고 모두 로그아웃시킨다.
export async function endOtherSessions(request: NextRequest, userId: string) {
  const token = request.cookies.get(SESSION_COOKIE)?.value ?? ''
  await prisma.session.deleteMany({ where: { userId, tokenHash: { not: hashToken(token) } } })
}

// ---- 여러 번 틀리면 잠깐 막는다.
// 서버가 여러 대로 나뉘어 켜질 수 있어서(Vercel) 메모리가 아니라 DB에 센다.

const WINDOW_MS = 10 * 60_000

export async function tooMany(key: string, limit: number): Promise<boolean> {
  const row = await prisma.loginAttempt.findUnique({ where: { key } })
  return !!row && row.until.getTime() > Date.now() && row.count >= limit
}

export async function countAttempt(key: string) {
  const now = new Date()
  const until = new Date(now.getTime() + WINDOW_MS)
  // 시간이 지난 기록은 새로 센다. 동시에 여러 번 와도 한 줄에서 함께 센다.
  const { count } = await prisma.loginAttempt.updateMany({ where: { key, until: { gt: now } }, data: { count: { increment: 1 } } })
  if (count > 0) return
  try {
    await prisma.loginAttempt.upsert({ where: { key }, create: { key, count: 1, until }, update: { count: 1, until } })
  } catch {
    // 다른 요청이 같은 순간에 먼저 만들었으면 거기에 더한다.
    await prisma.loginAttempt.updateMany({ where: { key }, data: { count: { increment: 1 } } })
  }
  if (Math.random() < 0.05) await prisma.loginAttempt.deleteMany({ where: { until: { lt: now } } })
}

export const clearAttempts = async (key: string) => void (await prisma.loginAttempt.deleteMany({ where: { key } }))

// Vercel에서는 Vercel이 직접 넣는 값만 믿는다. (cf-connecting-ip는 보내는 쪽이 지어낼 수 있다)
export const clientIp = (request: NextRequest) =>
  (process.env.VERCEL ? request.headers.get('x-real-ip') : request.headers.get('cf-connecting-ip')) ??
  request.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
  'local'

// 이 컴퓨터에서 직접 연 것인지 (관리자 비밀번호를 처음 정할 때만 쓴다)
export function isLocal(request: NextRequest): boolean {
  const host = (request.headers.get('host') ?? '').replace(/:\d+$/, '')
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()) ?? []
  const loop = (ip: string) => ip === '::1' || ip === '::ffff:127.0.0.1' || ip.startsWith('127.')
  return ['localhost', '127.0.0.1', '[::1]'].includes(host) && forwarded.every(loop) && !request.headers.get('cf-connecting-ip')
}

export const needsSetup = async () =>
  (await prisma.user.count({ where: { role: 'admin', passwordHash: { not: null } } })) === 0

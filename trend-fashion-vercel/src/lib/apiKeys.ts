import { AsyncLocalStorage } from 'node:async_hooks'
import { prisma } from '@/lib/prisma'
import { unseal } from '@/lib/secretBox'

// 지금 처리하는 요청이 누구의 API 키를 쓰는지. 정해지지 않았으면 어떤 키도 쓰지 않는다.
// 서버(.env)의 키는 관리자 계정만 쓴다. 다른 계정은 자기가 등록한 키가 없으면 쓸 수 없다.

export type KeyKind = 'gemini' | 'youtube'
export type Keys = { userId: string; gemini: string | null; youtube: string | null }

const store = new AsyncLocalStorage<Keys>()

export class KeyMissingError extends Error {
  constructor(public kind: KeyKind) {
    super(`${kind === 'gemini' ? 'Gemini' : '유튜브'} API 키를 먼저 등록해 주세요. 메뉴의 SETTINGS에서 넣을 수 있어요.`)
  }
}

export const keyLabel = (userId: string, kind: KeyKind) => `${userId}:${kind}`

type KeyOwner = { id: string; role: string; blocked: boolean; geminiKey: string | null; youtubeKey: string | null }

export function keysOf(user: KeyOwner): Keys {
  if (user.blocked) return { userId: user.id, gemini: null, youtube: null }
  const own = { gemini: unseal(user.geminiKey, keyLabel(user.id, 'gemini')), youtube: unseal(user.youtubeKey, keyLabel(user.id, 'youtube')) }
  if (user.role !== 'admin') return { userId: user.id, ...own }
  return {
    userId: user.id,
    gemini: own.gemini ?? process.env.GEMINI_API_KEY ?? null,
    youtube: own.youtube ?? process.env.YOUTUBE_API_KEY ?? null,
  }
}

export const runWithKeys = <T>(keys: Keys, job: () => T): T => store.run(keys, job)

// 화면 요청이 아니라 뒤에서 도는 일을 그 사람의 키로 한다. 키가 없으면 하지 않는다.
export async function runAsUser<T>(userId: string, need: KeyKind[], job: () => Promise<T>): Promise<T | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, blocked: true, geminiKey: true, youtubeKey: true },
  })
  if (!user) return null
  const keys = keysOf(user)
  return need.every((k) => keys[k]) ? runWithKeys(keys, job) : null
}

export function apiKey(kind: KeyKind): string {
  const key = store.getStore()?.[kind]
  if (!key) throw new KeyMissingError(kind)
  return key
}

export const currentUserId = () => store.getStore()?.userId ?? null

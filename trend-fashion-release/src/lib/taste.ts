import { prisma } from '@/lib/prisma'
import { cleanOutfit, type NeedView, type OutfitView } from '@/lib/outfitView'
import { loadWardrobe } from '@/lib/wardrobe'
import { fullName, type WardrobeCloth } from '@/lib/wardrobeTypes'
import {
  STYLES,
  TRAIT_TYPES,
  WEIGHT,
  brandName,
  findColors,
  findFits,
  noTraits,
  outfitKey,
  priceBand,
  toReasons,
  type ReactionAction,
  type Reason,
  type TasteView,
  type Traits,
  type TraitScore,
  type TraitType,
} from '@/lib/tasteTypes'

const DAY = 24 * 3600_000
const HALF_LIFE_DAYS = 60 // 두 달이 지나면 절반만 센다. 최근 반응을 더 믿어 취향이 바뀌어도 따라간다.
const STRONG_COUNT = 2 // 한 번의 반응으로 색이나 브랜드 전체를 판단하지 않는다
const STRONG_SCORE = 4
const MAX_PER_TYPE = 6
const MAX_EXAMPLES = 5
const RUNS_PER_GROUP = 10

export type ReactionData = {
  label: string
  traits: Traits
  note?: string // 직접 쓴 싫은 이유
  fresh?: { color: string[]; fit: string[] } // (코디) 새로 더한 것만의 색·핏
  items?: string[] // (코디) 내 옷의 key
  adds?: { category: string; color: string | null; item: string }[] // (코디) 더한 새 아이템
}

const union = (...lists: string[][]) => [...new Set(lists.flat())]

// ---- 코디·제품의 특징

const needColors = (n: NeedView) => (n.color ? [n.color] : findColors(n.item))
const needFits = (n: NeedView) => (n.fit ? [n.fit] : findFits(n.item))
const clothColors = (c: WardrobeCloth) => (findColors(c.color).length ? findColors(c.color) : findColors(fullName(c)))

export function outfitData(outfit: OutfitView, closet: Map<string, WardrobeCloth>): ReactionData {
  const needs = [...outfit.adds, ...(outfit.accs ?? [])]
  const mine = outfit.items.flatMap((i) => closet.get(i.key) ?? [])
  return {
    label: outfit.title,
    traits: {
      ...noTraits(),
      color: union(...mine.map(clothColors), ...needs.map(needColors)),
      fit: union(...mine.map((c) => findFits(fullName(c))), ...outfit.adds.map(needFits)),
      style: (outfit.styles ?? []).filter((s) => STYLES.includes(s)),
      price: union(...needs.flatMap((n) => n.products.map((p) => priceBand(p.price)))), // 가격 때문에 싫을 때만 쓴다
    },
    fresh: { color: union(...needs.map(needColors)), fit: union(...outfit.adds.map(needFits)) },
    items: outfit.items.map((i) => i.key),
    adds: outfit.adds.map((n) => ({ category: n.category ?? '', color: needColors(n)[0] ?? null, item: n.item })),
  }
}

export function coreData(name: string, clothes: WardrobeCloth[]): ReactionData {
  return {
    label: name,
    traits: {
      ...noTraits(),
      color: union(...clothes.map(clothColors)),
      fit: union(...clothes.map((c) => findFits(fullName(c)))),
    },
    items: clothes.map((c) => c.key),
    adds: [],
  }
}

export type ReactedProduct = { brand: string; name: string; price: number | null; color: string | null; fit: string | null }

export function productTraits(p: ReactedProduct): Traits {
  const named = findColors(p.name)
  const fits = findFits(p.name)
  return {
    ...noTraits(),
    color: named.length ? named : p.color ? [p.color] : [],
    fit: fits.length ? fits : p.fit ? [p.fit] : [],
    brand: [brandName(p.brand)],
    price: priceBand(p.price),
  }
}

// ---- 점수 계산

type Signal = {
  kind: string
  targetKey: string
  action: ReactionAction | 'save'
  reasons: Reason[]
  data: ReactionData
  at: Date
}

// 코디의 색·핏이 싫다는 것은 가진 옷이 아니라 새로 더한 것이 싫다는 뜻으로 본다.
function valuesOf(s: Signal, type: TraitType): string[] {
  if (s.action === 'dislike' && s.data.fresh && (type === 'color' || type === 'fit')) return s.data.fresh[type]
  return s.data.traits[type] ?? []
}

// 이 반응이 올리거나 내리는 취향의 종류
function affected(s: Signal): TraitType[] {
  if (s.action !== 'dislike') return s.kind === 'outfit' ? ['color', 'fit', 'style'] : ['color', 'fit', 'brand', 'price']
  return s.reasons.map((r): TraitType => (r === 'style' && s.kind === 'product' ? 'brand' : r))
}

// 대상마다 가장 강한 반응 하나만 남긴다. 세기가 같으면 나중 것.
function strongest(signals: Signal[]): Signal[] {
  const best = new Map<string, Signal>()
  for (const s of signals) {
    const key = `${s.kind}:${s.targetKey}`
    const now = best.get(key)
    const diff = now ? Math.abs(WEIGHT[s.action]) - Math.abs(WEIGHT[now.action]) : 1
    if (!now || diff > 0 || (diff === 0 && s.at > now.at)) best.set(key, s)
  }
  return [...best.values()].sort((a, b) => b.at.getTime() - a.at.getTime())
}

function scoreTraits(signals: Signal[], mutedAt: Map<string, Date>, now: number): TraitScore[] {
  const scores = new Map<string, TraitScore>()
  for (const s of signals) {
    const weight = WEIGHT[s.action] * 0.5 ** (Math.max(0, now - s.at.getTime()) / DAY / HALF_LIFE_DAYS)
    for (const type of affected(s)) {
      for (const value of valuesOf(s, type)) {
        const key = `${type}:${value}`
        const muted = mutedAt.get(key)
        if (muted && s.at <= muted) continue // 사용자가 지운 취향. 그 뒤의 반응부터 다시 쌓는다.
        const t = scores.get(key) ?? { type, value, score: 0, count: 0, strong: false }
        t.score += weight
        if (s.action !== 'open') t.count++
        scores.set(key, t)
      }
    }
  }
  return [...scores.values()]
    .map((t) => ({
      ...t,
      score: Math.round(t.score * 10) / 10,
      strong: t.count >= STRONG_COUNT && Math.abs(t.score) >= STRONG_SCORE,
    }))
    .filter((t) => t.score !== 0)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
}

const emptyData = (): ReactionData => ({ label: '', traits: noTraits() })
function readData(json: string): ReactionData {
  try {
    const v = JSON.parse(json) as Partial<ReactionData>
    return { ...emptyData(), ...v, traits: { ...noTraits(), ...v.traits } }
  } catch {
    return emptyData()
  }
}
const parse = (json: string): unknown => {
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

export async function loadClosetMap(userId: string) {
  const { clothes, sets } = await loadWardrobe(userId, { allPurchases: true })
  return { closet: new Map(clothes.map((c) => [c.key, c])), sets }
}

async function loadSignals(userId: string) {
  const [rows, saved, mutes, { closet }] = await Promise.all([
    prisma.reaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.savedOutfit.findMany({ where: { userId } }),
    prisma.tasteMute.findMany({ where: { userId } }),
    loadClosetMap(userId),
  ])
  const savedOutfits = saved.flatMap((row) => {
    const outfit = cleanOutfit(parse(row.data))
    return outfit ? [{ row, outfit }] : []
  })
  const signals: Signal[] = [
    ...rows.map((r) => ({
      kind: r.kind,
      targetKey: r.targetKey,
      action: r.action as ReactionAction,
      reasons: toReasons(r.reasons.split(',')),
      data: readData(r.data),
      at: r.createdAt,
    })),
    ...savedOutfits.map(({ row, outfit }) => ({
      kind: 'outfit',
      targetKey: outfitKey(outfit),
      action: 'save' as const,
      reasons: [],
      data: outfitData(outfit, closet),
      at: row.createdAt,
    })),
  ]
  return { rows, savedOutfits, mutes, signals, best: strongest(signals) }
}

// ---- 추천에 쓰기

export type BannedOutfit = { items: string[]; adds: { category: string; color: string | null }[] }
export type Taste = {
  count: number // 반영한 반응 수
  text: string // AI에게 알려줄 취향 (없으면 빈 글)
  hasStrong: boolean
  hiddenProducts: Set<string> // 싫어하거나 이미 산 제품
  bannedOutfits: BannedOutfit[]
  productScore: (p: { brand: string; name: string; price: number | null }) => number
}

const NAMES = Object.fromEntries(TRAIT_TYPES.map((t) => [t.key, t.label])) as Record<TraitType, string>
const REASON_TEXT: Record<Reason, string> = { color: '색', fit: '핏', price: '가격', style: '스타일' }

export async function loadTaste(userId: string): Promise<Taste> {
  const { mutes, best } = await loadSignals(userId)
  const traits = scoreTraits(best, new Map(mutes.map((m) => [m.trait, m.mutedAt])), Date.now())
  const strong = traits.filter((t) => t.strong)

  const lines = (positive: boolean) =>
    TRAIT_TYPES.flatMap(({ key }) => {
      const values = strong.filter((t) => t.type === key && t.score > 0 === positive).slice(0, MAX_PER_TYPE)
      return values.length ? [`- ${positive ? '좋아하는' : '싫어하는'} ${NAMES[key]}: ${values.map((t) => t.value).join(', ')}`] : []
    })
  const isOutfit = (s: Signal) => s.kind === 'outfit'
  const describe = (s: Signal) =>
    `"${s.data.label}"` + (s.data.adds?.length ? ` (더한 것: ${s.data.adds.map((a) => a.item).join(', ')})` : '')
  const reasonText = (s: Signal, r: Reason) => {
    const values = r === 'price' ? [] : valuesOf(s, r)
    return REASON_TEXT[r] + (values.length ? `(${values.join('·')})` : '')
  }
  const whyText = (s: Signal) => {
    const parts = [...s.reasons.map((r) => reasonText(s, r)), ...(s.data.note ? [`직접 쓴 이유 "${s.data.note}"`] : [])]
    return parts.length ? ` / 이유: ${parts.join(', ')}` : ''
  }
  const ACTION_TEXT: Partial<Record<Signal['action'], string>> = { worn: '실제로 입음', like: '좋아함', save: '저장함' }
  const liked = best.filter((s) => isOutfit(s) && WEIGHT[s.action] > 0).slice(0, MAX_EXAMPLES)
  const disliked = best.filter((s) => isOutfit(s) && s.action === 'dislike')
  const text = [
    ...lines(true),
    ...lines(false),
    ...liked.map((s) => `- ${ACTION_TEXT[s.action] ?? '좋아함'}: ${describe(s)}`),
    ...disliked
      .slice(0, MAX_EXAMPLES)
      .map((s) => `- 싫어함: ${describe(s)}${whyText(s)}`),
    // 제품은 이유를 직접 쓴 것만 알려준다. (싫어한 제품 자체는 추천에서 빠진다)
    ...best
      .filter((s) => s.kind === 'product' && s.action === 'dislike' && s.data.note)
      .slice(0, MAX_EXAMPLES)
      .map((s) => `- 싫어한 제품: "${s.data.label}"${whyText(s)}`),
  ].join('\n')

  const scoreOf = new Map(traits.map((t) => [`${t.type}:${t.value}`, Math.max(-10, Math.min(10, t.score))]))
  const products = best.filter((s) => s.kind === 'product')
  return {
    count: best.filter((s) => s.action !== 'open').length,
    text,
    hasStrong: strong.length > 0,
    hiddenProducts: new Set(products.filter((s) => s.action === 'dislike' || s.action === 'bought').map((s) => s.targetKey)),
    // 가격만 싫었던 코디는 조합 자체를 피할 이유가 없다.
    bannedOutfits: disliked
      .filter((s) => s.reasons.join() !== 'price' && (s.data.items ?? []).length + (s.data.adds ?? []).length > 0)
      .map((s) => ({ items: s.data.items ?? [], adds: s.data.adds ?? [] })),
    productScore: (p) => {
      const t = productTraits({ ...p, color: null, fit: null })
      return TRAIT_TYPES.reduce((sum, { key }) => sum + t[key].reduce((a, v) => a + (scoreOf.get(`${key}:${v}`) ?? 0), 0), 0)
    },
  }
}

// ---- MY TASTE 화면

export async function loadTasteView(userId: string): Promise<TasteView> {
  const [{ rows, savedOutfits, mutes, signals, best }, runs] = await Promise.all([
    loadSignals(userId),
    prisma.recommendRun.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
  ])
  const mutedAt = new Map(mutes.map((m) => [m.trait, m.mutedAt]))

  // 코디마다 어느 추천에서 나왔는지
  const runOf = new Map<string, string>()
  for (const r of rows) if (r.kind === 'outfit' && r.runId) runOf.set(r.targetKey, r.runId)
  for (const { outfit } of savedOutfits) if (outfit.runId) runOf.set(outfitKey(outfit), outfit.runId)
  const verdicts = strongest(signals.filter((s) => s.kind === 'outfit' && runOf.has(s.targetKey)))
  const rates = []
  for (let i = 0; i < runs.length; i += RUNS_PER_GROUP) {
    const group = runs.slice(i, i + RUNS_PER_GROUP)
    const ids = new Set(group.map((r) => r.id))
    const mine = verdicts.filter((s) => ids.has(runOf.get(s.targetKey) ?? ''))
    rates.push({
      from: i + 1,
      to: i + group.length,
      liked: mine.filter((s) => WEIGHT[s.action] > 0).length,
      rated: mine.length,
      shown: group.reduce((sum, r) => sum + r.outfits, 0),
    })
  }

  return {
    traits: scoreTraits(best, mutedAt, Date.now()),
    muted: mutes.flatMap((m) => {
      const at = m.trait.indexOf(':')
      const type = TRAIT_TYPES.find((t) => t.key === m.trait.slice(0, at))?.key
      return type ? [{ type, value: m.trait.slice(at + 1) }] : []
    }),
    total: best.filter((s) => s.action !== 'open').length,
    opened: best.filter((s) => s.action === 'open').length,
    recent: [
      ...rows
        .filter((r) => r.action !== 'open')
        .map((r) => ({
          id: r.id,
          label: readData(r.data).label,
          kind: r.kind,
          action: r.action,
          reasons: toReasons(r.reasons.split(',')),
          note: readData(r.data).note ?? '',
          at: r.createdAt.toISOString(),
        })),
      ...savedOutfits.map(({ row, outfit }) => ({
        id: '', // 저장은 SAVED에서 해제한다
        label: outfit.title,
        kind: 'outfit',
        action: 'save',
        reasons: [],
        note: '',
        at: row.createdAt.toISOString(),
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 40),
    runs: runs.length,
    rates,
  }
}

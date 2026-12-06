import { GeminiError, ShownError, geminiGenerateJson } from '@/lib/gemini'
import { seasonLabel as labelOf } from '@/lib/outfitView'
import type { BannedOutfit } from '@/lib/taste'
import { COLORS, FITS, STYLES, findColors, findFits } from '@/lib/tasteTypes'
import { fullName, guessSlot, sameKeys, type MissingSlot, type OutfitSet, type WornStyle } from '@/lib/wardrobeTypes'

// 내가 가진 옷 한 벌. AI는 목록의 번호로 옷을 고른다.
export type WardrobeLine = {
  key: string
  brand: string | null
  name: string
  original: string
  category: string | null
  color: string | null
  price: number | null
  note: string | null // 사용자가 이 옷에 직접 쓴 글
}

// 새로 사면 좋은 아이템
export type AddItem = {
  category: string // 아우터, 상의, 하의, 신발, 가방, 액세서리
  item: string // 색·핏까지 구체적으로
  search: string // 쇼핑 검색어
  color: string | null
  fit: string | null
}

export type Outfit = {
  title: string
  items: number[] // 옷장 목록에서의 위치 (0부터)
  adds: AddItem[] // 이 코디를 완성할 새 아이템
  accs: AddItem[] // 이 코디에 더할 액세서리
  tip: string // 입는 법·포인트
  styles: string[] // 분위기
  isTry: boolean // 취향 밖의 새로운 시도
}

export type GapItem = AddItem & {
  reason: string // 내 옷장 기준 이유
  pairsWith: number[] // 함께 입을 수 있는 내 옷의 위치
}

export type StyleAnalysis = {
  summary: string
  keywords: string[]
  outfits: Outfit[] // 내 옷으로 만드는 코디
  gaps: GapItem[] // 옷장에 부족한 아이템
  queries: string[] // 참고 영상용 검색어
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []

const ADD_CATEGORIES = ['아우터', '상의', '하의', '신발', '가방', '액세서리']
const FIT_CATEGORIES = ['아우터', '상의', '하의'] // 핏을 따지는 종류
const ACC_CATEGORIES = ['액세서리', '가방']

// AI 답의 모양. 정해 주면 깨진 JSON이 덜 온다.
const TEXT = { type: 'STRING' }
const TEXTS = { type: 'ARRAY', items: TEXT }
const NUMBERS = { type: 'ARRAY', items: { type: 'INTEGER' } }
const objects = (properties: Record<string, object>, required = Object.keys(properties)) => ({
  type: 'ARRAY',
  items: { type: 'OBJECT', properties, required },
})
const ITEM = { category: TEXT, item: TEXT, search: TEXT, color: TEXT, fit: { type: 'STRING', nullable: true } }
const ITEM_REQUIRED = ['category', 'item', 'search']
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: TEXT,
    keywords: TEXTS,
    outfits: objects(
      {
        title: TEXT,
        items: NUMBERS,
        add: objects(ITEM, ITEM_REQUIRED),
        acc: objects(ITEM, ITEM_REQUIRED),
        tip: TEXT,
        styles: TEXTS,
        try: { type: 'BOOLEAN' },
      },
      ['title', 'items', 'add', 'acc', 'tip', 'styles']
    ),
    gaps: objects({ ...ITEM, reason: TEXT, pairsWith: NUMBERS }, [...ITEM_REQUIRED, 'reason', 'pairsWith']),
    queries: TEXTS,
  },
  required: ['summary', 'keywords', 'outfits', 'gaps', 'queries'],
}

const ASK_TIMEOUT_MS = 40_000 // 모델 하나를 기다리는 시간
const RETRY_BEFORE_MS = 60_000 // 처음 답이 이보다 늦게 왔으면 다시 묻지 않는다. (화면 요청은 300초까지)
const RETRY_MODELS = 2

// 읽을 수 없는 답이면 null
function parseStyle(text: string | undefined): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text?.match(/\{[\s\S]*\}/)?.[0] ?? '') as Record<string, unknown> | null
    if (Array.isArray(value?.outfits)) return value
    console.error('취향 분석 답에 코디 목록이 없어요.')
  } catch (error) {
    console.error('취향 분석 답을 읽지 못했어요:', (error as Error).message)
  }
  return null
}

// AI에게 묻고 답을 읽는다. 답이 깨졌으면 한 번 더 묻는다.
async function askStyle(prompt: string): Promise<Record<string, unknown>> {
  const ask = async (maxModels?: number) => {
    const options = { timeoutMs: ASK_TIMEOUT_MS, maxModels }
    try {
      return await geminiGenerateJson([{ text: prompt }], { ...options, schema: SCHEMA })
    } catch (error) {
      if (!(error instanceof GeminiError && error.status === 400)) throw error
      // 답의 모양 지정을 받지 않으면 지정 없이 묻는다.
      console.warn('답의 모양을 지정한 요청이 거절돼 지정 없이 다시 물어요.')
      return geminiGenerateJson([{ text: prompt }], options)
    }
  }
  const started = Date.now()
  const first = parseStyle(await ask())
  if (first) return first
  const second = Date.now() - started < RETRY_BEFORE_MS ? parseStyle(await ask(RETRY_MODELS)) : null
  if (second) return second
  throw new ShownError('추천 결과를 읽지 못했어요. 다시 눌러 주세요.')
}

function toAdd(v: Record<string, unknown>): AddItem[] {
  const item = str(v.item)
    .replace(/\s*\([^)]*(?:색|핏|color|fit)\s*:[^)]*\)/gi, '') // AI가 color·fit을 이름에 되풀이하는 일이 있다
    .trim()
  if (!item) return []
  // AI가 "상하의"처럼 없는 종류를 쓰면 이름으로 짐작한다.
  const named = str(v.category).trim()
  const guess = guessSlot(null, item)
  const category = ADD_CATEGORIES.includes(named) ? named : guess === '모자' ? '액세서리' : guess
  const color = COLORS.find((c) => c === v.color) ?? findColors(item)[0] ?? null
  const fit = FIT_CATEGORIES.includes(category) ? (FITS.find((f) => f === v.fit) ?? findFits(item)[0] ?? null) : null
  // 이름에 색이 빠졌으면 붙인다.
  const name = color && findColors(item).length === 0 ? `${color} ${item}` : item
  return [{ item: name, category, search: str(v.search).trim() || name, color, fit }]
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// AI가 고른 옷을 옷장 위치로 바꾼다. 번호 대신 이름을 썼으면 이름으로 찾고, 옷장에 없으면 버린다.
function pickItems(v: unknown, wardrobe: WardrobeLine[]): number[] {
  if (!Array.isArray(v)) return []
  const picked = v.map((x) => {
    const text = String(x).trim()
    const number = text.match(/^\[?(\d{1,3})\]?$/)?.[1]
    if (number) return Number(number) - 1
    return wardrobe.findIndex((w) => norm(w.name) !== '' && norm(w.name) === norm(text))
  })
  return [...new Set(picked)].filter((i) => i >= 0 && i < wardrobe.length)
}

// 이미 가진 옷과 같은 것(색과 종류가 모두 맞는 것)을 새로 사라고 추천하지 않게 한다.
function alreadyOwned(add: AddItem, wardrobe: WardrobeLine[]): boolean {
  const words = add.search.split(/\s+/).map(norm).filter(Boolean)
  if (words.length < 2) return false
  return wardrobe.some((w) => {
    const text = norm(`${w.color ?? ''} ${fullName(w)} ${w.category ?? ''}`)
    return words.every((word) => text.includes(word))
  })
}

const keysOf = (o: Outfit, wardrobe: WardrobeLine[]) => o.items.map((n) => wardrobe[n].key)
const liveKeys = (s: OutfitSet) => s.items.filter((i) => !i.gone).map((i) => i.key)

// 추천에서 싫어요를 누른 코디와 사실상 같은 코디인지: 내 옷이 같고, 더한 것도 종류와 색이 모두 겹친다.
function isBanned(o: Outfit, wardrobe: WardrobeLine[], banned: BannedOutfit[]): boolean {
  return banned.some(
    (b) =>
      sameKeys(b.items, keysOf(o, wardrobe)) &&
      (b.adds.length > 0 || o.adds.length === 0) &&
      b.adds.every((x) => o.adds.some((a) => a.category === x.category && a.color === x.color))
  )
}

// 새로운 시도인 코디 하나를 마지막에 남긴다. 자리가 하나뿐이면 취향에 맞는 코디를 먼저 쓴다.
function withTry(outfits: Outfit[], max: number): Outfit[] {
  const attempt = outfits.find((o) => o.isTry)
  const others = [...outfits.filter((o) => !o.isTry), ...outfits.filter((o) => o.isTry && o !== attempt)]
  if (!attempt) return others.slice(0, max)
  return max < 2 ? [...others, attempt].slice(0, max) : [...others.slice(0, max - 1), attempt]
}

// 싫다고 한 조합이 든 코디는 뺀다.
function dropDisliked(outfits: Outfit[], wardrobe: WardrobeLine[], sets: OutfitSet[]): Outfit[] {
  const disliked = sets.filter((s) => s.disliked).map(liveKeys)
  return outfits.filter((o) => {
    const keys = keysOf(o, wardrobe)
    return !disliked.some((d) => d.length > 0 && d.every((k) => keys.includes(k)))
  })
}

// 전체 추천: 저장된 세트를 그대로 되풀이한 코디는 첫 번째 말고는 뒤로 미룬다.
function pickFromAll(outfits: Outfit[], wardrobe: WardrobeLine[], sets: OutfitSet[], max: number): Outfit[] {
  const worn = sets.filter((s) => !s.disliked).map(liveKeys)
  const repeats = (o: Outfit, n: number) => n > 0 && worn.some((w) => sameKeys(w, keysOf(o, wardrobe)))
  return withTry([...outfits.filter((o, n) => !repeats(o, n)), ...outfits.filter(repeats)], max)
}

// 이 코디가 출발한 세트 (같은 옷이 가장 많은 것)
function baseSet(o: { items: number[] }, wardrobe: WardrobeLine[], picked: OutfitSet[]): OutfitSet {
  const keys = o.items.map((n) => wardrobe[n].key)
  const shared = (s: OutfitSet) => liveKeys(s).filter((k) => keys.includes(k)).length
  return picked.reduce((best, s) => (shared(s) > shared(best) ? s : best))
}

// 바꾸지 않았는데 AI가 빠뜨린 자리는 원래 세트의 옷으로 채운다. 새 조합이면 상의·하의·신발만 채운다.
function refill(o: Outfit, wardrobe: WardrobeLine[], picked: OutfitSet[]): Outfit {
  const base = baseSet(o, wardrobe, picked)
  const live = base.items.filter((i) => !i.gone)
  const keys = keysOf(o, wardrobe)
  const kept = live.filter((i) => keys.includes(i.key)).length
  const same = kept * 2 >= live.length && keys.every((k) => live.some((i) => i.key === k))
  const slots = new Set([...o.items.map((n) => guessSlot(wardrobe[n].category, wardrobe[n].original) as string), ...o.adds.map((a) => a.category)])
  for (const i of live) if (keys.includes(i.key)) slots.add(i.slot)
  const back = live.filter((i) => !slots.has(i.slot) && (same || ['상의', '하의', '신발'].includes(i.slot)))
  const numbers = back.map((i) => wardrobe.findIndex((w) => w.key === i.key)).filter((n) => n >= 0)
  return { ...o, items: [...o.items, ...numbers] }
}

// 고른 세트 추천: 세트를 그대로 되풀이하지 않고, 새 옷이 들어간 코디만 보여준다.
// 세트마다 적어도 하나씩, 바꾸는 자리(상의·하의·신발…)는 골고루.
function pickFromSets(outfits: Outfit[], wardrobe: WardrobeLine[], picked: OutfitSet[]): Outfit[] {
  const max = lookCount(picked.length)
  const fresh = outfits.filter((o) => o.adds.length > 0)
  const pool = fresh.length > 0 ? fresh : outfits
  const baseOf = (o: Outfit) => baseSet(o, wardrobe, picked)
  const change = (o: Outfit) => o.adds.map((a) => a.category).sort().join('+')

  const chosen: Outfit[] = []
  for (const s of picked) {
    const own = pool.filter((o) => !o.isTry && !chosen.includes(o) && baseOf(o) === s)
    const first = own.find((o) => !chosen.some((c) => change(c) === change(o))) ?? own[0]
    if (first) chosen.push(first)
  }
  while (chosen.length < pool.length) {
    const left = pool.filter((o) => !chosen.includes(o))
    chosen.push(left.find((o) => !chosen.some((c) => change(c) === change(o))) ?? left[0])
  }
  return withTry(chosen, max)
}

// 고른 세트 수에 따라 보여줄 코디 수
const lookCount = (sets: number) => Math.max(4, sets + 1)

const ALL_OUTFITS = 3
const SPARE = 3 // 걸러질 것을 생각해 더 받아 두는 코디

// 유튜브 채널·인스타 계정의 스타일
export type AccountStyle = { kind: string; name: string; summary: string }

// 아무것도 고르지 않았을 때 함께 보는 것
export type AllSources = {
  wornStyle: WornStyle | null // 세트들에서 정리한 평소 스타일
  accounts: AccountStyle[]
  uploads: {
    name: string
    summary: string
    note: string | null
    favorite: boolean
    disliked: boolean
    items: { slot: string; description: string; owned: boolean }[]
  }[] // 올린 코디
}

// 고른 것이 있으면(all이 없으면) 고른 것만, 아무것도 고르지 않았으면 등록한 것을 전부 보고 제안을 만든다. 트렌드는 보지 않는다.
// wardrobe: 코디에 쓸 내 옷. 고른 세트에 든 옷과 고른 옷, 아무것도 안 골랐으면 가진 옷 전부.
// 비어 있으면(유튜브·인스타만 골랐으면) 새 제품만으로 코디를 만든다.
export async function analyzeStyle(
  wardrobe: WardrobeLine[],
  options: {
    season: string
    gender: string // 새 아이템의 성별 (남성·여성)
    sets: OutfitSet[] // 실제로 입는 코디 (싫어하는 것도 포함)
    missing: MissingSlot[] // 세트에 자주 빠지는 종류
    owned: WardrobeLine[] // 가진 옷 전체. 이미 가진 것을 사라고 하지 않도록 거르는 데만 쓴다
    picked?: AccountStyle[] // 고른 유튜브·인스타
    all?: AllSources
    brands?: { names: string[]; products: { category: string; brand: string; name: string }[]; comments: { name: string; comment: string }[] } // 고른 브랜드와 그 제품 예
    taste?: { text: string; hasStrong: boolean; bannedOutfits: BannedOutfit[] } // 추천에 누른 반응으로 쌓인 취향
  }
): Promise<StyleAnalysis> {
  const seasonLabel = labelOf(options.season)
  const newOnly = wardrobe.length === 0
  const source = newOnly && !options.picked?.length ? '고른 브랜드' : '고른 유튜버·인스타' // 새 제품만으로 만들 때 따를 스타일

  const wardrobeText = wardrobe
    .map(
      (w, n) =>
        `[${n + 1}] ${w.brand ?? '?'} | ${fullName(w)} | ${w.category ?? '?'} | ${w.color ?? '?'}` +
        (w.price != null ? ` | ${w.price}원` : '') +
        (w.note ? ` | 사용자 글: "${w.note.replace(/\s+/g, ' ')}"` : '')
    )
    .join('\n')

  const numberOf = new Map(wardrobe.map((w, n) => [w.key, n + 1]))
  const setLine = (s: OutfitSet) =>
    `- ${s.favorite ? '★ ' : ''}${s.name}: ` +
    s.items
      .filter((i) => !i.gone)
      .map((i) => `${numberOf.has(i.key) ? `[${numberOf.get(i.key)}] ` : ''}${i.slot} ${i.name}`)
      .join(' + ') +
    (s.note ? ` / 사용자 글: "${s.note.replace(/\s+/g, ' ')}"` : '')
  const sets = options.sets.filter((s) => s.items.some((i) => !i.gone))
  const setSection = (title: string, list: OutfitSet[]) =>
    list.length ? `[${title}]\n${list.map(setLine).join('\n')}\n\n` : ''
  const worn = sets.filter((s) => !s.disliked)
  const style = options.all?.wornStyle
  const setText =
    (style
      ? `[이 사람이 평소 입는 스타일]\n${style.summary}\n${style.habits.map((h) => `- ${h}`).join('\n')}\n\n`
      : '') +
    setSection(
      `이 사람이 실제로 입는 코디 세트${options.all ? '' : ' 중 이번에 고른 것'} (숫자는 옷 번호, ★는 정말 좋아하는 것)`,
      worn
    ) +
    (newOnly ? '' : setSection('이 사람이 싫다고 한 조합', sets.filter((s) => s.disliked))) +
    (worn.length > 0 && options.missing.length
      ? `[세트에 자주 빠지는 종류] ${options.missing.map((m) => m.slot).join(', ')}\n\n`
      : '')

  const oneLine = (s: string) => s.replace(/\s+/g, ' ')
  const uploadLine = (o: AllSources['uploads'][number]) =>
    `- ${o.favorite ? '★ ' : ''}${o.name}: ${o.summary}` +
    (o.note ? ` / 사용자 글: "${oneLine(o.note)}"` : '') +
    o.items.map((i) => `\n  · ${i.slot}: ${i.description} (${i.owned ? '가지고 있음' : '갖고 싶음'})`).join('')
  const uploadSection = (title: string, list: AllSources['uploads']) =>
    list.length ? `[${title}]\n${list.map(uploadLine).join('\n')}\n\n` : ''
  const uploads = options.all?.uploads ?? []
  const pickedAccounts = options.picked ?? []
  const accounts = options.all?.accounts ?? pickedAccounts
  const sourceText =
    (accounts.length
      ? `[이 사람이 ${options.all ? '즐겨 보는' : '이번에 고른'} 유튜버·인스타의 스타일]\n` +
        accounts.map((a) => `- ${a.kind === 'youtube' ? '유튜브' : '인스타'} ${a.name}: ${a.summary}`).join('\n') +
        '\n\n'
      : '') +
    uploadSection('이 사람이 올린 좋아하는 코디 (★는 정말 좋아하는 것)', uploads.filter((o) => !o.disliked)) +
    uploadSection('이 사람이 올린 싫어하는 코디', uploads.filter((o) => o.disliked))

  // 코디를 몇 개, 어떻게 만들지
  const accountRule =
    pickedAccounts.length === 0
      ? newOnly
        ? '- summary에는 고른 브랜드들의 제품에서 보이는 스타일을 정리하고, 이 사람이 가진 옷이나 평소 스타일은 언급하지 마세요.\n'
        : ''
      : worn.length > 0
        ? '- 고른 유튜버·인스타의 스타일(색, 핏, 레이어드, 자주 쓰는 아이템)을 모든 코디의 add, acc, gaps에 분명하게 반영하세요. ' +
          'tip에 누구의 어떤 점을 반영했는지 쓰고, summary에는 내 코디와 그 스타일의 공통점과 차이를 짚으세요.\n'
        : newOnly
          ? `- tip에 누구의 어떤 점을 반영했는지 쓰고, summary에는 ${source}의 스타일을 정리하세요. ` +
            '이 사람이 가진 옷이나 평소 스타일은 언급하지 마세요. ' +
            'gaps는 그 스타일의 핵심 아이템으로 고르세요.\n'
          : '- tip에 누구의 어떤 점을 반영했는지 쓰고, summary에는 고른 유튜버·인스타의 스타일과, 고른 옷이 그것과 얼마나 가깝고 무엇이 부족한지 쓰세요. ' +
            'gaps는 그 스타일에 가까워지기 위해 부족한 것 위주로 고르세요.\n'
  const styleCount = Math.max(ALL_OUTFITS, pickedAccounts.length)
  // 고른 세트 없이 고른 옷만 있으면, 빈 자리를 새 아이템으로 더 채운다.
  const free = !options.all && worn.length === 0
  const maxAdds = newOnly ? 4 : options.all ? 2 : 3
  const extra = !options.all && worn.length > 0 && wardrobe.some((w) => !worn.some((s) => liveKeys(s).includes(w.key)))
  const outfitRule = newOnly
    ? `- outfits: ${styleCount + SPARE}개. ${source}의 스타일대로, 처음부터 끝까지 새 제품으로만 만드세요. items는 모두 빈 배열 []입니다. ` +
      'add에는 상의, 하의, 신발을 하나씩 꼭 넣고, 어울리면 아우터도 넣으세요. ' +
      (pickedAccounts.length > 0 ? '고른 계정마다 적어도 하나씩, ' : '') +
      '서로 겹치지 않게 만드세요.\n'
    : free
    ? `- outfits: ${styleCount + SPARE}개. 고른 옷을 코디마다 1벌 이상 쓰고, 빈 자리는 add의 새 아이템으로 채워서, 합치면 상의·하의·신발이 모두 있게 하세요. 고른 옷이 되도록 빠짐없이 한 번은 나오게 하세요. ` +
      (pickedAccounts.length > 0
        ? '고른 유튜버·인스타의 스타일에 최대한 가깝게, 고른 계정마다 적어도 하나씩, 서로 겹치지 않게 만드세요.\n'
        : '고른 옷의 색·핏·분위기에 맞게, 서로 겹치지 않게 만드세요.\n')
    : options.all
    ? `- outfits: ${ALL_OUTFITS + 1}개. ` +
      (worn.length
        ? '첫 번째는 "실제로 입는 코디 세트" 중 하나(★ 먼저)의 번호를 빠짐없이 그대로 쓰고, add에 하나만 더하면 좋은 새 아이템을 넣으세요. tip에 어떤 세트인지 쓰세요. ' +
          '나머지는 저장된 세트와 번호 구성이 똑같으면 안 됩니다. 평소 입는 스타일을 지키면서 다른 옷이나 다른 조합으로 새로 만드세요.\n'
        : '가진 옷을 조합해서 이 사람의 취향에 맞게, 서로 겹치지 않게 만드세요.\n') +
      '- 중요한 순서: 실제로 입는 세트와 평소 입는 스타일 → 옷에 쓴 글 → 올린 코디(★ 먼저) → 즐겨 보는 유튜버·인스타. ' +
      '즐겨 보는 스타일은 나머지 코디의 분위기와 add, gaps를 고를 때 참고하고, summary에 평소 입는 것과 좋아하는 것의 공통점과 차이를 짚으세요.\n' +
      '- "갖고 싶음"인 옷은 아직 없는 옷이므로 items에 넣지 마세요. 어울리면 add나 gaps에 먼저 넣으세요. 싫어하는 코디와 비슷한 것은 피하세요.\n'
    : `- outfits: ${lookCount(worn.length) + SPARE}개. 고른 세트를 그대로 되풀이하지 말고, 세트에서 출발해 더 예쁜 코디로 바꾸세요. ` +
      '방법은 자유입니다: 상의만, 하의만, 신발만, 아우터만 바꾸기 / 두 자리 바꾸기 / ' +
      (worn.length > 1 ? '세트끼리 섞기 / ' : '') +
      '마음에 드는 한 벌만 남기고 새 조합 만들기. 절반 이상은 한 자리만 바꾸고(상의만, 하의만, 신발만을 각각 하나 이상), 나머지는 자유롭게 하세요. 남는 옷과 색·핏·분위기가 실제로 잘 어울리는 것만 만드세요. ' +
      (worn.length > 1 ? '세트마다 적어도 하나씩 만드세요. ' : '') +
      '모든 코디의 add에 새 옷이나 신발을 1~3개 넣고, 세트의 옷을 1벌 이상 남기고, 합치면 상의·하의·신발이 모두 있게 하세요. ' +
      '바꾼 자리의 원래 옷 번호는 items에서 빼고, 바꾸지 않은 자리의 옷 번호는 items에 모두 남기고, tip에 무엇을 왜 바꿨는지 쓰세요.\n' +
      (extra ? '- 세트에 없는 번호의 옷도 이번에 고른 것이니, 코디에 꼭 활용하세요.\n' : '')

  // 고른 세트 밖의 옷도 알려줘야 이미 가진 것과 비슷한 제품을 제안하지 않는다.
  const others = options.owned.filter((w) => !numberOf.has(w.key))
  const othersText = others.length
    ? '[이미 가진 다른 옷 (items에 쓰지 말고, 종류와 색이 비슷한 것을 add·acc·gaps에 넣지 마세요)]\n' +
      others.map((w) => `- ${w.category ?? '?'} | ${w.color ?? '?'} | ${fullName(w)}`).join('\n') +
      '\n\n'
    : ''
  const comments = options.brands?.comments ?? []
  const brandText = options.brands?.products.length
    ? `[이 사람이 고른 브랜드: ${options.brands.names.join(', ')}] 그 브랜드들이 파는 제품 예 (종류 | 브랜드 | 상품명)\n` +
      options.brands.products.map((p) => `- ${p.category} | ${p.brand} | ${p.name}`).join('\n') +
      (comments.length ? `\n[이 사람이 브랜드마다 쓴 코멘트]\n${comments.map((c) => `- ${c.name}: "${c.comment}"`).join('\n')}` : '') +
      '\n\n'
    : ''
  const brandRule = brandText
    ? '- add, acc, gaps는 되도록 고른 브랜드의 제품 예에 실제로 있는 종류와 색으로 고르세요. 상품명을 그대로 베끼지 말고 일반적인 아이템 이름으로 쓰세요.\n' +
      (comments.length ? '- 브랜드 코멘트가 있으면 add, acc, gaps를 그 코멘트에 맞는 제품을 찾을 수 있는 아이템으로 고르고, 코멘트를 쓴 브랜드마다 적어도 코디 두 벌의 add에 그 브랜드의 제품 예에 있는 종류를 넣으세요.\n' : '')
    : ''
  const tasteText = options.taste?.text ? `[추천에 누른 반응으로 알게 된 이 사람의 취향]\n${options.taste.text}\n\n` : ''
  const askTry = !!options.taste?.hasStrong && !newOnly // 새 제품만으로 만들 때는 고른 스타일에서 벗어나지 않는다
  const tasteRule = !tasteText
    ? ''
    : '- "반응으로 알게 된 취향"은 본인이 직접 누른 것이므로 새 코디, add, acc, gaps를 고를 때 중요하게 반영하세요. ' +
      (worn.length > 0 ? '단, 실제로 입는 세트의 스타일이 먼저입니다. ' : '') +
      '싫어하는 색·핏·분위기와 싫어한 코디와 비슷한 것은 피하고, 좋아한 코디를 그대로 되풀이하지 말고 그 장점만 이어가세요.\n' +
      (askTry
        ? '- 취향이 한쪽으로 굳지 않도록, 세트를 그대로 쓴 코디가 아닌 새 코디 중 정확히 하나는 "try": true로 쓰고 그 취향과 다른 색이나 분위기를 하나만 시도하세요. ' +
          'tip에 무엇을 새로 시도했는지 쓰고, 싫어하는 것은 쓰지 마세요. 나머지는 모두 "try": false입니다.\n'
        : '')

  const prompt =
    `당신은 한국 패션 스타일리스트입니다. 아래는 한 사용자가 ${options.all ? '가진 옷과 등록한 취향' : newOnly ? `${source}의 스타일` : worn.length ? '고른 코디 세트와 고른 옷' : '고른 옷'}입니다` +
    (newOnly ? '.\n\n' : ` ([번호] 브랜드 | 상품명 | 카테고리 | 색상 | 가격).\n\n[${options.all ? '가진 옷' : '고른 옷'}]\n${wardrobeText}\n\n`) +
    setText +
    othersText +
    sourceText +
    brandText +
    tasteText +
    '유행이나 일반론이 아니라 오직 위 내용만 근거로, 구체적인 아이템을 언급해서 ' +
    '아래 JSON 형식으로만 답하세요:\n' +
    '{\n' +
    `  "summary": "${newOnly ? `${source}의 스타일` : options.all || worn.length ? '이 사람이 평소 어떻게 입는지' : '고른 옷이 어떤 스타일인지'} 2~3문장 (색감·핏·조합·습관)",\n` +
    '  "keywords": ["스타일 키워드 4~6개"],\n' +
    '  "outfits": [{"title": "코디 이름", "items": [옷 번호], "add": [{"category": "신발", "item": "새로 더할 아이템(색·핏까지 구체적으로)", "search": "쇼핑 검색어"}], "acc": [{"category": "액세서리", "item": "액세서리(색·소재까지 구체적으로)", "search": "쇼핑 검색어"}], "tip": "입는 법·포인트 1~2문장", "styles": ["분위기 1~2개"]' +
    (askTry ? ', "try": false' : '') +
    '}],\n' +
    '  "gaps": [{"category": "아우터", "item": "추가하면 좋은 아이템(색·핏·소재까지 구체적으로)", "reason": "평소 입는 스타일에서 왜 필요한지", "pairsWith": [함께 입을 옷 번호], "search": "쇼핑 검색어"}],\n' +
    '  "queries": ["참고 영상용 YouTube 검색어, 코디로 끝남"]\n' +
    '}\n\n' +
    '규칙:\n' +
    outfitRule +
    accountRule +
    brandRule +
    tasteRule +
    `- styles: ${STYLES.join(', ')} 중에서만 고르세요. add, acc, gaps에는 "color"(${COLORS.join(', ')} 중 하나)와 "fit"(${FITS.join(', ')} 중 하나, 옷이 아니면 null)도 함께 쓰세요. item 뒤에 괄호로 덧붙이지는 마세요.\n` +
    '- items는 위 옷의 번호(숫자)로만 쓰세요. 같은 자리(하의 등)의 옷을 두 벌 겹치지 마세요. (저장된 세트와 레이어드 습관은 예외) 위에 없는 옷을 가지고 있다고 하지 마세요. ' +
    `${seasonLabel}에 입을 수 있는 조합만 고르세요.\n` +
    `- add: 코디마다 ${newOnly ? '3~4' : `1~${maxAdds}`}개. ` +
    '그 코디의 items에 없는 자리를 채워 완성하는, 새로 살 아이템입니다. 뺀 옷의 자리(하의를 뺐으면 하의)는 반드시 채우세요. 쇼핑몰에서 흔히 찾을 수 있는 종류로 쓰세요. ' +
    '코디마다 서로 다른 아이템을 제안해서 새로운 브랜드를 발견할 수 있게 하고, tip에서 내 옷과 어떻게 어울리는지 설명하세요.\n' +
    '- 액세서리와 가방은 add가 아니라 acc에 넣으세요. acc: 코디마다 2개, 반드시 넣으세요. 목걸이·반지·팔찌·벨트·볼캡·비니·머플러·안경·시계·가방 중에서 ' +
    '그 코디의 분위기에 맞게 서로 다른 종류로 고르고, 코디끼리도 종류가 겹치지 않게 하세요. category는 가방이면 가방, 나머지는 모두 액세서리입니다.\n' +
    `- category(add, gaps): ${ADD_CATEGORIES.join(', ')} 중 하나. search: 쇼핑몰 검색창에 넣을 검색어. 색 하나 + 쇼핑몰 카테고리 이름으로 2단어만 쓰세요. 벌키·청키·볼드·빈티지·워싱 같은 꾸밈말은 검색 결과가 없어지니 빼세요. (예: 블랙 스니커즈, 브라운 패딩)\n` +
    `- add와 gaps는 ${options.gender} 상품에서 찾을 수 있는 것으로, 평소 입는 스타일의 색·핏·레이어드 습관에 맞게 고르고, 세트에 자주 빠지는 종류를 먼저 채우세요.\n` +
    '- 위 옷과 종류와 색이 비슷한 아이템은 add, acc, gaps에 넣지 말고, 어울리면 그 옷의 번호를 items에 쓰세요.\n' +
    '- 싫다고 한 조합은 다시 만들지 말고, 옷 한 벌이면 그 옷을 outfits에 쓰지 마세요.\n' +
    '- 옷이나 세트에 "사용자 글"이 있으면 본인의 생각이므로 중요하게 반영하세요. 자주 입거나 좋아한다는 옷은 outfits에 먼저 쓰고, ' +
    '안 입거나 마음에 들지 않는다는 옷은 outfits에서 빼고, 아쉽다고 한 점은 새 아이템을 고를 때 보완하세요. summary에도 반영하세요.\n' +
    '- gaps: 3개. 비어 있는 자리나 위 코디를 살려줄 아이템을 제안하세요. ' +
    'pairsWith에는 위 옷의 번호를 쓰고, add·acc와 겹치지 않는 옷이나 신발을 고르세요.\n' +
    '- queries: 3개. 이 사람의 실제 아이템·색상을 구체적으로 섞어서, 브랜드명은 넣지 마세요.\n' +
    '- summary, tip, reason 문장에는 번호를 쓰지 말고 옷 이름으로 부르세요.\n' +
    '- 모든 문장은 한국어로, 간결하게 쓰세요.'

  const parsed = await askStyle(prompt)

  // 이미 가진 것은 뺀다.
  const newItems = (v: unknown) =>
    list(v)
      .flatMap(toAdd)
      .filter((a) => !alreadyOwned(a, options.owned))
  // 고른 것으로 짠 코디는 이미 가진 것과 비슷하다고 하나를 빼면 한 벌이 안 된다. 빼지 않고, 그런 코디를 뒤로 미룬다.
  const addsOf = (v: unknown) => {
    const clothes = (adds: AddItem[]) => adds.filter((a) => !ACC_CATEGORIES.includes(a.category))
    const kept = clothes(newItems(v))
    const raw = clothes(list(v).flatMap(toAdd))
    return (options.all ? kept : raw).slice(0, maxAdds)
  }
  const complete = (o: { items: number[]; adds: AddItem[] }) => {
    const slots = [...o.items.map((n) => guessSlot(wardrobe[n].category, wardrobe[n].original)), ...o.adds.map((a) => a.category)]
    return ['상의', '하의', '신발'].every((c) => slots.includes(c) || (c !== '신발' && slots.includes('원피스')))
  }
  const rank = (o: { items: number[]; adds: AddItem[] }) =>
    (complete(o) ? 0 : 2) + (o.adds.some((a) => alreadyOwned(a, options.owned)) ? 1 : 0)
  const swapping = !options.all && worn.length > 0
  const drafts = list(parsed.outfits)
    .map((o) => ({
      title: str(o.title),
      items: pickItems(o.items, wardrobe),
      adds: addsOf(o.add),
      // AI가 액세서리를 add에 넣었으면 acc로 옮긴다.
      accs: [...newItems(o.acc), ...newItems(o.add).filter((a) => ACC_CATEGORIES.includes(a.category))]
        .map((a) => ({ ...a, category: a.category === '가방' ? '가방' : '액세서리' }))
        .slice(0, worn.length > 3 || (newOnly && styleCount > 3) ? 1 : 2),
      tip: str(o.tip),
      styles: STYLES.filter((s) => strings(o.styles).includes(s)),
      isTry: askTry && o.try === true,
    }))
    .filter((o) => o.title && (newOnly ? complete(o) : o.items.length > 0))
    .map((o) => (swapping ? refill(o, wardrobe, worn) : o))
  if (!options.all) drafts.sort((a, b) => rank(a) - rank(b)) // 한 벌이 다 갖춰지고 가진 것과 겹치지 않는 코디 먼저
  const allowed = dropDisliked(drafts, wardrobe, sets).filter((o) => !isBanned(o, wardrobe, options.taste?.bannedOutfits ?? []))
  const outfits =
    options.all || worn.length === 0
      ? pickFromAll(allowed, wardrobe, sets, options.all ? ALL_OUTFITS : styleCount)
      : pickFromSets(allowed, wardrobe, worn)

  const analysis: StyleAnalysis = {
    summary: str(parsed.summary),
    keywords: strings(parsed.keywords),
    outfits,
    gaps: list(parsed.gaps)
      .flatMap((g) => toAdd(g).filter((a) => !alreadyOwned(a, options.owned)).map((a) => ({ ...a, reason: str(g.reason), pairsWith: pickItems(g.pairsWith, wardrobe) })))
      .slice(0, 3),
    queries: strings(parsed.queries).slice(0, 3),
  }
  if (!analysis.summary && analysis.outfits.length === 0) {
    throw new ShownError('추천 결과를 읽지 못했어요. 다시 눌러 주세요.')
  }
  return analysis
}

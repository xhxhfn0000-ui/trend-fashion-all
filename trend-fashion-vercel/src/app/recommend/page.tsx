"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useMe } from "../Account"
import OutfitCard, { NeedProducts, lookNo } from "../OutfitCard"
import { ReactionsProvider } from "../Reactions"
import AccountPicker, { type Account } from "./AccountPicker"
import BrandPicker from "./BrandPicker"
import ClosetPicker from "./ClosetPicker"
import SetPicker from "./SetPicker"
import { requestCovers } from "../autoPhotos"
import { MAX_PICKED_BRANDS, type BrandsView, type SavedBrandView } from "@/lib/brandTypes"
import { outfitKey } from "@/lib/tasteTypes"
import { MAX_PICKED_ACCOUNTS, MAX_PICKED_CLOTHES, MAX_PICKED_SETS, type OutfitSet, type WardrobeCloth } from "@/lib/wardrobeTypes"
import { GENDERS, SEASONS, seasonLabel, type NeedView, type OutfitView } from "@/lib/outfitView"

type UserOption = { id: string; email: string; name: string | null }

type Video = {
  id: string
  title: string
  channelTitle: string
  thumbnailUrl: string
  url: string
}

type Basis = {
  mode?: "all" | "picked"
  setNames: string[]
  accountNames?: string[] // 고른 유튜브·인스타
  clothes?: number // 고른 옷 수 (예전 추천에는 없다)
  brandNames?: string[] // 고른 브랜드
  youtube: number
  instagram: number
  uploads: number
  reactions?: number // 반영한 좋아요·싫어요 등의 수
  basic?: boolean // AI 없이 규칙으로 만든 추천
}

type Result = {
  style: {
    summary: string
    keywords: string[]
    outfits: OutfitView[]
    gaps: (NeedView & { reason: string; pairsWith: string[] })[]
    queries: string[]
  }
  basis?: Basis // 예전 방식의 추천에는 없거나 모양이 다르다
  catalogCount: number
  productNotice: string | null // 새 제품을 찾지 못한 이유
  shownFor: { userId: string; season: string; gender: string; at: string } // 결과를 받은 조건과 시각
  groups: { query: string; videos: Video[] }[]
  items: { id: string; brandName: string | null; productName: string; category: string | null; color: string | null }[]
}

// 마지막 추천 결과를 이 브라우저에 보관한다. 링크를 열고 돌아오거나 새로고침해도 다음 추천을 받기 전까지 남는다.
const resultKey = (userId: string) => `recommend:v1:${userId}`
const pickedKey = (userId: string) => `recommend:picked:${userId}` // 고른 코디
const accountsKey = (userId: string) => `recommend:accounts:${userId}` // 고른 유튜브·인스타
const clothesKey = (userId: string) => `recommend:clothes:${userId}` // 고른 옷
const brandsKey = (userId: string) => `recommend:brands:${userId}` // 고른 브랜드
const SCROLL_KEY = "recommend:scroll"

function readResult(userId: string): Result | null {
  try {
    const value = JSON.parse(localStorage.getItem(resultKey(userId)) ?? "null")
    return Array.isArray(value?.style?.outfits) && value.shownFor?.userId === userId ? value : null
  } catch {
    return null
  }
}

function writeResult(result: Result) {
  try {
    localStorage.setItem(resultKey(result.shownFor.userId), JSON.stringify(result))
  } catch {
    // 저장 공간을 쓸 수 없으면 이번 화면에서만 보여준다.
  }
}

function readIds(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]")
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

function writeIds(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // 저장 공간을 쓸 수 없으면 이번 화면에서만 기억한다.
  }
}

// 고를 수 있는 옷과 코디. 싫어하는 코디와 옷이 모두 없어진 코디는 뺀다. (★ 먼저)
async function fetchCloset(userId: string): Promise<{ sets: OutfitSet[]; clothes: WardrobeCloth[] }> {
  try {
    const res = await fetch(`/api/wardrobe?userId=${userId}`)
    const data: { sets?: OutfitSet[]; clothes?: WardrobeCloth[] } = await res.json()
    return {
      sets: (data.sets ?? []).filter((s) => !s.disliked && s.items.some((i) => !i.gone)),
      clothes: data.clothes ?? [],
    }
  } catch {
    return { sets: [], clothes: [] }
  }
}

async function fetchBrands(userId: string): Promise<SavedBrandView[]> {
  try {
    const res = await fetch(`/api/brands?userId=${userId}`)
    const data: Partial<BrandsView> = await res.json()
    return data.saved ?? []
  } catch {
    return []
  }
}

async function fetchAccounts(userId: string): Promise<Account[]> {
  try {
    const res = await fetch(`/api/inspirations?userId=${userId}`)
    const data: { inspirations?: Account[] } = await res.json()
    return (data.inspirations ?? []).filter((a) => a.kind === "youtube" || a.kind === "instagram")
  } catch {
    return []
  }
}

function basisText(basis: Basis | undefined, clothes: number): string {
  const text = basis?.basic ? `AI 없이 규칙으로 추천했어요 (내 옷 ${clothes}벌)` : sourceText(basis, clothes)
  return basis?.reactions ? `${text} · 내 반응 ${basis.reactions}개 반영` : text
}

function sourceText(basis: Basis | undefined, clothes: number): string {
  if (!basis?.mode) return `${clothes}벌을 보고 분석했어요 (예전 방식의 추천)`
  if (basis.mode === "picked") {
    const names = basis.accountNames ?? []
    const by = names.length > 0 ? `${names.join(", ")}의 스타일` : ""
    if (basis.clothes !== undefined) {
      const more = basis.setNames.length - 1
      const parts = [
        more >= 0 && `고른 코디 “${basis.setNames[0]}”${more > 0 ? ` 외 ${more}개` : ""}`,
        basis.clothes > 0 && `고른 옷 ${basis.clothes}벌`,
        by,
        basis.brandNames?.length && `브랜드(${basis.brandNames.join(", ")})`,
      ].filter(Boolean)
      return `${parts.join(", ")}${basis.brandNames?.length ? "를" : "만"} 보고 ${clothes === 0 ? "새 제품으로만 " : ""}추천했어요`
    }
    if (basis.setNames.length === 0) return `가진 옷 ${clothes}벌과 ${by}을 보고 분석했어요`
    const more = basis.setNames.length - 1
    return `고른 코디 “${basis.setNames[0]}”${more > 0 ? ` 외 ${more}개` : ""}의 옷 ${clothes}벌${by ? `과 ${by}을` : "만"} 보고 분석했어요`
  }
  const parts = [
    `가진 옷 ${clothes}벌`,
    basis.setNames.length > 0 && `코디 세트 ${basis.setNames.length}개`,
    basis.uploads > 0 && `올린 코디 ${basis.uploads}개`,
    basis.youtube > 0 && `유튜브 ${basis.youtube}개`,
    basis.instagram > 0 && `인스타 ${basis.instagram}개`,
  ].filter(Boolean)
  return `등록한 것 전부(${parts.join(", ")})를 보고 분석했어요`
}

// 이미 저장한 코디: 코디 → 저장 기록 id
async function fetchSavedIds(userId: string): Promise<Record<string, string>> {
  try {
    const res = await fetch(`/api/saved-outfits?userId=${userId}`)
    const data: { outfits?: { id: string; outfit: OutfitView }[] } = await res.json()
    return Object.fromEntries((data.outfits ?? []).map((s) => [outfitKey(s.outfit), s.id]))
  } catch {
    return {}
  }
}

export default function RecommendPage() {
  const { me } = useMe()
  const noKey = me?.gemini === false // Gemini 키가 없으면 AI 없는 추천을 앞에 둔다
  const resultRef = useRef<HTMLElement>(null)
  const [arrived, setArrived] = useState(0) // 새 추천을 받은 횟수. 늘면 결과로 옮겨 간다.
  const [users, setUsers] = useState<UserOption[]>([])
  const [userId, setUserId] = useState("")
  const [season, setSeason] = useState("winter")
  const [gender, setGender] = useState("men")
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [basicRun, setBasicRun] = useState(false) // 지금 받는 중인 것이 AI 없는 추천인지
  const [savedIds, setSavedIds] = useState<Record<string, string>>({})
  const [sets, setSets] = useState<OutfitSet[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [clothes, setClothes] = useState<WardrobeCloth[]>([])
  const [pickedClothes, setPickedClothes] = useState<string[]>([])
  const [brands, setBrands] = useState<SavedBrandView[]>([])
  const [pickedBrands, setPickedBrands] = useState<string[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [pickedAccounts, setPickedAccounts] = useState<string[]>([])

  // 사용자를 고르면 그 사용자가 마지막으로 받은 추천을 다시 보여준다.
  async function showUser(id: string) {
    setUserId(id)
    setError(null)
    const last = readResult(id)
    const [ids, closet, found, saved] = await Promise.all([
      last ? fetchSavedIds(id) : {}, // 저장 마크도 지금 상태로
      fetchCloset(id),
      fetchAccounts(id),
      fetchBrands(id),
    ])
    setBrands(saved)
    setPickedBrands(readIds(brandsKey(id)).filter((b) => saved.some((s) => s.id === b)).slice(0, MAX_PICKED_BRANDS))
    const list = closet.sets
    setClothes(closet.clothes)
    setPickedClothes(readIds(clothesKey(id)).filter((k) => closet.clothes.some((c) => c.key === k)).slice(0, MAX_PICKED_CLOTHES))
    setAccounts(found)
    setPickedAccounts(readIds(accountsKey(id)).filter((p) => found.some((a) => a.id === p)).slice(0, MAX_PICKED_ACCOUNTS))
    setSets(list)
    requestCovers(id).then(async (changed) => {
      if (changed) setSets((await fetchCloset(id)).sets)
    })
    setPicked(readIds(pickedKey(id)).filter((p) => list.some((s) => s.id === p)).slice(0, MAX_PICKED_SETS))
    setSavedIds(ids)
    setResult(last)
    if (last) {
      setSeason(last.shownFor.season)
      setGender(last.shownFor.gender)
    }
  }

  useEffect(() => {
    fetch("/api/users")
      .then((res) => res.json())
      .then(async (data) => {
        setUsers(data.users ?? [])
        if (!data.users?.[0]) return
        await showUser(data.users[0].id)
        // 링크를 열기 전에 보던 위치로 돌아간다.
        const y = Number(sessionStorage.getItem(SCROLL_KEY) ?? 0)
        sessionStorage.removeItem(SCROLL_KEY)
        if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y))
      })
      .catch((err) => setError((err as Error).message))

    const saveScroll = () => sessionStorage.setItem(SCROLL_KEY, String(window.scrollY))
    window.addEventListener("pagehide", saveScroll)
    return () => window.removeEventListener("pagehide", saveScroll)
  }, [])

  // 연달아 눌러도 빠지지 않게 바로 앞의 선택을 기준으로 바꾼다.
  function changePicked(change: (prev: string[]) => string[]) {
    setPicked((prev) => {
      const next = change(prev).slice(0, MAX_PICKED_SETS)
      writeIds(pickedKey(userId), next)
      return next
    })
  }

  function changeAccounts(change: (prev: string[]) => string[]) {
    setPickedAccounts((prev) => {
      const next = change(prev).slice(0, MAX_PICKED_ACCOUNTS)
      writeIds(accountsKey(userId), next)
      return next
    })
  }

  function changeClothes(change: (prev: string[]) => string[]) {
    setPickedClothes((prev) => {
      const next = change(prev).slice(0, MAX_PICKED_CLOTHES)
      writeIds(clothesKey(userId), next)
      return next
    })
  }

  function changeBrands(change: (prev: string[]) => string[]) {
    setPickedBrands((prev) => {
      const next = change(prev).slice(0, MAX_PICKED_BRANDS)
      writeIds(brandsKey(userId), next)
      return next
    })
  }

  async function handleRecommend(basic = false) {
    if (!userId) return
    setBasicRun(basic)
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(
        `/api/recommend?userId=${userId}&season=${season}&gender=${gender}&sets=${picked.join(",")}&accounts=${pickedAccounts.join(",")}&brands=${pickedBrands.join(",")}&clothes=${encodeURIComponent(pickedClothes.join(","))}${basic ? "&mode=basic" : ""}`
      )
      const data = await res.json()
      if (data.error) setError(data.error)
      else {
        const next: Result = { ...data, shownFor: { userId, season, gender, at: new Date().toISOString() } }
        writeResult(next)
        setSavedIds({})
        setResult(next)
        setArrived((n) => n + 1)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (arrived > 0) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [arrived])

  const youtube = accounts.filter((a) => a.kind === "youtube" && pickedAccounts.includes(a.id)).length
  const instagram = pickedAccounts.length - youtube
  const chosen = [
    picked.length > 0 && `코디 ${picked.length}개`,
    pickedClothes.length > 0 && `옷 ${pickedClothes.length}벌`,
    youtube > 0 && `유튜브 ${youtube}개`,
    instagram > 0 && `인스타 ${instagram}개`,
    pickedBrands.length > 0 && `브랜드 ${pickedBrands.length}개`,
  ].filter(Boolean)
  const buttonText = chosen.length > 0 ? `고른 ${chosen.join(" + ")}${pickedBrands.length > 0 ? "로" : "만 보고"} 추천 받기` : "전부 보고 추천 받기"

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-xs">
        RECOMMEND <span className="ml-2 text-neutral-500">추천 받기</span>
      </h1>
      <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">
        <b className="font-semibold text-black">고른 것만 보고 추천해요.</b> 여러 칸에서 함께 골라도 돼요. 아무것도 고르지 않으면
        옷장·구매내역·코디·유튜브·인스타를 전부 봐요.
      </p>
      <SetPicker
        sets={sets}
        picked={picked}
        disabled={loading}
        onToggle={(id) => changePicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))}
        onClear={() => changePicked(() => [])}
      />
      <ClosetPicker
        clothes={clothes}
        picked={pickedClothes}
        disabled={loading}
        onToggle={(key) => changeClothes((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))}
        onAll={() => changeClothes(() => clothes.map((c) => c.key))}
        onClear={() => changeClothes(() => [])}
      />
      <AccountPicker
        accounts={accounts}
        picked={pickedAccounts}
        disabled={loading}
        onToggle={(id) => changeAccounts((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))}
        onClear={() => changeAccounts(() => [])}
      />
      <BrandPicker
        brands={brands}
        picked={pickedBrands}
        disabled={loading}
        onToggle={(id) => changeBrands((prev) => (prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]))}
        onClear={() => changeBrands(() => [])}
      />

      <p className="text-xs leading-relaxed text-neutral-500">
        AI 없이 추천은 API 키와 사용 한도가 필요 없어요. 계절·색·내 반응을 보고 조합해서 AI 추천보다 단순해요.
      </p>

      {/* 고를 것이 많아도 바로 누를 수 있게 화면 아래에 붙여 둔다. 진행 상황과 오류도 여기에서 보인다. */}
      <div className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 border-t border-black bg-white px-5 py-3 lg:-mx-10 lg:px-10 lg:py-4">
        <div className="flex flex-wrap items-end gap-2 lg:gap-3">
          {users.length > 1 && (
            <div className="flex flex-col gap-1">
              <label className="sr-only text-xs text-neutral-500 lg:not-sr-only">사용자</label>
              <select
                value={userId}
                disabled={loading}
                onChange={(e) => showUser(e.target.value)}
                aria-label="사용자"
                className="border border-neutral-300 px-2 py-1.5 text-sm"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name ?? u.email}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label className="sr-only text-xs text-neutral-500 lg:not-sr-only">시즌</label>
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              aria-label="시즌"
              className="border border-neutral-300 px-2 py-1.5 text-sm"
            >
              {SEASONS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="sr-only text-xs text-neutral-500 lg:not-sr-only">새 제품</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              aria-label="새 제품"
              className="border border-neutral-300 px-2 py-1.5 text-sm"
            >
              {GENDERS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          {!noKey && (
            <button
              onClick={() => handleRecommend()}
              disabled={!userId || loading}
              className="grow bg-black px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50 sm:grow-0"
            >
              {loading && !basicRun ? "취향 분석 중..." : buttonText}
            </button>
          )}
          <button
            onClick={() => handleRecommend(true)}
            disabled={!userId || loading}
            className={`grow border border-black px-4 py-2 text-sm font-medium disabled:opacity-50 sm:grow-0 ${
              noKey ? "bg-black text-white hover:bg-neutral-700" : "hover:bg-neutral-100"
            }`}
          >
            {loading && basicRun ? "조합하는 중..." : "AI 없이 추천 받기"}
          </button>
          {noKey && (
            <p className="w-full text-center text-xs text-neutral-500 sm:w-auto sm:self-center">
              AI 추천은 Gemini 키가 필요해요.{" "}
              <Link href="/settings" className="inline-block border-b border-black text-black pointer-coarse:py-1">
                등록하기
              </Link>
            </p>
          )}
        </div>

        {loading && !basicRun && (
          <p className="text-xs leading-relaxed text-neutral-500">
            실제 제품까지 찾느라 시간이 걸려요. 코디를 많이 고르거나 계절을 처음 고른 날은 1~2분 걸릴 수 있어요.
            {result && " 새 추천이 나올 때까지 이전 추천을 그대로 보여드려요."}
          </p>
        )}
        {error && <p className="text-sm text-red-600">오류: {error}</p>}
        {error && !basicRun && /API|AI/.test(error) && (
          <p className="text-xs text-neutral-600">
            지금 AI를 쓸 수 없으면 <b className="font-semibold text-black">AI 없이 추천 받기</b>를 눌러 보세요.
          </p>
        )}
      </div>

      {result && (
        <ReactionsProvider userId={result.shownFor.userId}>
          <section ref={resultRef} className="flex scroll-mt-20 flex-col gap-4 bg-neutral-100 p-6 md:p-8">
            {result.productNotice && <p className="border-b border-neutral-300 pb-3 text-sm text-neutral-600">{result.productNotice}</p>}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold tracking-wide">STYLE</h2>
              <span className="text-xs text-neutral-500">
                {seasonLabel(result.shownFor.season)} · {new Date(result.shownFor.at).toLocaleString("ko-KR")}에 받은 추천
              </span>
            </div>
            <p className="max-w-3xl text-[15px] leading-relaxed">{result.style.summary}</p>
            <div className="flex flex-wrap gap-2">
              {result.style.keywords.map((k) => (
                <span key={k} className="border border-black px-3 py-1 text-xs">
                  {k}
                </span>
              ))}
            </div>
            <details className="text-xs text-neutral-500">
              <summary className="cursor-pointer">{basisText(result.basis, result.items.length)}</summary>
              {result.items.length === 0 && <p className="mt-2">내 옷은 쓰지 않았어요.</p>}
              <ul className="mt-2 flex flex-col gap-0.5">
                {result.items.map((i) => (
                  <li key={i.id}>
                    {i.brandName && `${i.brandName} · `}
                    {i.productName}
                    {i.category && ` · ${i.category}`}
                    {i.color && ` · ${i.color}`}
                  </li>
                ))}
              </ul>
            </details>
          </section>

          {result.style.outfits.length > 0 && (
            <section className="flex flex-col gap-5 pt-6">
              <h2 className="text-2xl font-semibold tracking-wide">
                LOOKS<sup className="ml-1 text-xs font-normal">{result.style.outfits.length}</sup>
              </h2>
              <nav aria-label="코디 바로 가기" className="flex flex-col gap-1.5 text-sm">
                {result.style.outfits.map((o, n) => (
                  <a key={n} href={`#look-${n + 1}`} className="group flex gap-4">
                    <span className="w-20 shrink-0 font-semibold">{lookNo(n)}</span>
                    <span className="text-neutral-600 group-hover:text-black group-hover:underline">
                      {(o.core ?? o.base) && `[${o.core ?? o.base}] `}
                      {o.title}
                    </span>
                  </a>
                ))}
              </nav>
              <p className="text-xs leading-relaxed text-neutral-500">
                좋아요·싫어요·저장을 누를수록 다음 추천이 내 취향에 맞춰져요. 저장한 코디는 SAVED에 보관돼요. 새 제품은 유튜브 영상 {result.catalogCount > 0 ? `속 제품 ${result.catalogCount}개` : "목록"}
                에서 골랐고, 영상 제작자의 수익 링크나 광고일 수 있어요. 가격과 재고는 상품 화면에서 확인해 주세요.
              </p>
              <ul className="mt-6 flex flex-col gap-14 lg:gap-24">
                {result.style.outfits.map((o, n) => (
                  <OutfitCard
                    key={`${result.shownFor.at}-${o.title}-${savedIds[outfitKey(o)] ?? ""}`}
                    outfit={o}
                    index={n}
                    userId={result.shownFor.userId}
                    season={result.shownFor.season}
                    initialSavedId={savedIds[outfitKey(o)] ?? null}
                  />
                ))}
              </ul>
            </section>
          )}

          {result.style.gaps.length > 0 && (
            <section className="flex flex-col gap-5 border-t-4 border-black pt-5">
              <h2 className="text-2xl font-semibold tracking-wide">
                ADD TO CLOSET<sup className="ml-1 text-xs font-normal">{result.style.gaps.length}</sup>
              </h2>
              <p className="text-xs text-neutral-500">내 코디에 추가하면 좋은 아이템</p>
              <ul className="flex flex-col">
                {result.style.gaps.map((g) => (
                  <li key={g.item} className="flex flex-col gap-2 border-t border-neutral-300 py-7">
                    <h3 className="text-[17px] font-semibold">{g.item}</h3>
                    <p className="max-w-3xl text-sm leading-relaxed text-neutral-700">{g.reason}</p>
                    {g.pairsWith.length > 0 && (
                      <p className="text-xs text-neutral-500">함께 입기: {g.pairsWith.join(", ")}</p>
                    )}
                    <NeedProducts need={g} hideTitle />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {result.groups.some((g) => g.videos.length > 0) && (
            <h2 className="border-t-4 border-black pt-5 text-2xl font-semibold tracking-wide">REFERENCE VIDEO</h2>
          )}
          {result.groups.map((g) => (
            <section key={g.query} className="flex flex-col gap-3">
              <h3 className="text-sm text-neutral-500">“{g.query}”</h3>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {g.videos.map((v) => (
                  <li key={v.id} className="overflow-hidden border border-neutral-200 bg-white">
                    <a href={v.url} target="_blank" rel="noopener noreferrer" className="block">
                      {v.thumbnailUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={v.thumbnailUrl} alt={v.title} className="aspect-video w-full object-cover" />
                      )}
                      <div className="flex flex-col gap-1 p-3">
                        <span className="line-clamp-2 text-sm font-medium">{v.title}</span>
                        <span className="text-xs text-neutral-500">{v.channelTitle}</span>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </ReactionsProvider>
      )}
    </div>
  )
}

"use client"

import { useCallback, useEffect, useState } from "react"
import ClothPhoto from "../ClothPhoto"
import EditableName from "../EditableName"
import FeelingButtons, { type Feeling } from "../FeelingButtons"
import { requestCovers, requestCrops } from "../autoPhotos"
import CoreSection from "./CoreSection"
import { MAX_NOTE_LENGTH } from "@/lib/outfitTypes"
import {
  MAX_SET_ITEMS,
  WARDROBE_SLOTS,
  coreLabel,
  type MissingSlot,
  type OutfitSet,
  type WardrobeCloth,
  type WardrobeSlot,
} from "@/lib/wardrobeTypes"

type Data = { userId: string; clothes: WardrobeCloth[]; sets: OutfitSet[]; missing: MissingSlot[] }

const SLOT_EN: Record<WardrobeSlot, string> = {
  아우터: "OUTER",
  상의: "TOP",
  하의: "BOTTOM",
  원피스: "DRESS",
  신발: "SHOES",
  모자: "HEADWEAR",
  가방: "BAG",
  액세서리: "ACC",
  기타: "ETC",
}
// 빈 칸이어도 보여줄 기본 종류
const ALWAYS: WardrobeSlot[] = ["아우터", "상의", "하의", "신발", "모자", "가방", "액세서리"]

// 옷 사진 크기: 한 줄에 몇 벌을 놓을지로 정한다. '보통'은 쇼핑몰 목록과 비슷한 크기.
const SIZES = [
  { key: "small", label: "작게", grid: "grid-cols-3 gap-x-2 gap-y-6 sm:grid-cols-5 lg:grid-cols-6 2xl:grid-cols-8" },
  { key: "medium", label: "보통", grid: "grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6" },
  { key: "large", label: "크게", grid: "grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 xl:grid-cols-3 xl:gap-x-8 2xl:grid-cols-4" },
] as const
type Size = (typeof SIZES)[number]["key"]
const SIZE_KEY = "closet:photoSize" // 이 브라우저에서 고른 크기

const errorText = async (res: Response) => {
  const data = await res.json().catch(() => ({}))
  return (data.error as string | undefined) ?? "처리하지 못했어요. 다시 시도해 주세요."
}

// 내 옷장: 가진 옷을 종류별로 보고, 골라서 내가 입는 코디를 CORE로 저장한다.
export default function Wardrobe({ userId }: { userId: string }) {
  const [data, setData] = useState<Data | null>(null)
  const [filter, setFilter] = useState<WardrobeSlot | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [feeling, setFeeling] = useState<Feeling>("like")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [size, setSize] = useState<Size>("medium")

  useEffect(() => {
    try {
      const saved = SIZES.find((s) => s.key === localStorage.getItem(SIZE_KEY))
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setSize(saved.key)
    } catch {
      // 저장 공간을 쓸 수 없으면 보통 크기로 보여준다.
    }
  }, [])

  function changeSize(next: Size) {
    setSize(next)
    try {
      localStorage.setItem(SIZE_KEY, next)
    } catch {
      // 저장할 수 없으면 이번 화면에서만 바꾼다.
    }
  }

  const load = useCallback(async () => {
    if (!userId) return
    try {
      const res = await fetch(`/api/wardrobe?userId=${userId}`)
      if (!res.ok) throw new Error(await errorText(res))
      setData({ userId, ...(await res.json()) })
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true })
    }
  }, [userId])

  useEffect(() => {
    if (!userId) return
    let ignore = false
    // 옷장을 먼저 보여주고, 다듬지 않은 캡처는 옷 부분만 자르고 표지가 없는 CORE는 표지를 만든다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
    for (const job of [requestCovers(userId), requestCrops(userId)]) {
      job.then((changed) => {
        if (!ignore && changed) load()
      })
    }
    return () => {
      ignore = true
    }
  }, [load, userId])

  const mine = data?.userId === userId ? data : null
  const clothes = mine?.clothes ?? []
  const pickedClothes = picked.flatMap((key) => clothes.find((c) => c.key === key) ?? [])
  const nextNo = Math.max(0, ...(mine?.sets ?? []).map((s) => s.coreNo)) + 1
  const slots = WARDROBE_SLOTS.filter((s) => ALWAYS.includes(s) || clothes.some((c) => c.slot === s))
  const shown = filter ? clothes.filter((c) => c.slot === filter) : clothes

  function toggle(key: string) {
    setMessage(null)
    setPicked((prev) => {
      const alive = prev.filter((p) => clothes.some((c) => c.key === p))
      if (alive.includes(key)) return alive.filter((p) => p !== key)
      return alive.length < MAX_SET_ITEMS ? [...alive, key] : alive
    })
  }

  async function run(
    request: () => Promise<Response>,
    done: (body: { set?: { name: string; coreNo: number } }) => string | null,
    showCore = false // 끝나면 맨 위의 CORE 칸으로 옮겨 간다
  ) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await request()
      if (!res.ok) throw new Error(await errorText(res))
      const text = done(await res.json())
      if (text) setMessage({ text, error: false })
      await load()
      if (showCore) {
        requestAnimationFrame(() => document.getElementById("core")?.scrollIntoView({ behavior: "smooth", block: "start" }))
        // 새 CORE의 표지를 만들고, 되면 다시 읽는다.
        requestCovers(userId).then((changed) => {
          if (changed) load()
        })
      }
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const saveSet = () =>
    run(
      () =>
        fetch("/api/wardrobe/sets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId,
            keys: pickedClothes.map((c) => c.key),
            note,
            favorite: feeling === "favorite",
            disliked: feeling === "dislike",
          }),
        }),
      (body) => {
        setPicked([])
        setNote("")
        setFeeling("like")
        return body.set ? `${coreLabel(body.set.coreNo)} “${body.set.name}”을 저장했어요.` : null
      },
      true
    )

  const move = (key: string, slot: string) =>
    run(
      () =>
        fetch("/api/wardrobe", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, key, slot }),
        }),
      () => null
    )

  async function rename(key: string, name: string) {
    const res = await fetch("/api/wardrobe", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, key, name }),
    })
    if (!res.ok) throw new Error(await errorText(res))
    await load()
  }

  // 옷장에서만 뺀다. 구매내역·코디 기록과 사진은 남아서 다시 넣을 수 있다.
  async function remove(cloth: WardrobeCloth) {
    setMessage(null)
    const res = await fetch("/api/wardrobe", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, key: cloth.key, owned: false }),
    })
    if (!res.ok) throw new Error(await errorText(res))
    setPicked((prev) => prev.filter((p) => p !== cloth.key))
    await load()
    setMessage({ text: `“${cloth.name}”을(를) 옷장에서 뺐어요.`, error: false })
  }

  return (
    <div className="flex flex-col gap-8">
      {mine && (clothes.length > 0 || mine.sets.length > 0) && <CoreSection userId={userId} sets={mine.sets} onChanged={load} />}
      {message && !message.error && (
        <p role="status" className="border-y border-black py-2.5 text-sm">
          {message.text}
        </p>
      )}

      <h2 className="border-t border-neutral-200 pt-6 text-sm font-semibold tracking-wide">
        CLOTHES<span className="ml-3 text-xs font-normal text-neutral-500">내 옷</span>
      </h2>

      {mine && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs" role="group" aria-label="종류">
          {[null, ...slots].map((s) => {
            const count = s ? clothes.filter((c) => c.slot === s).length : clothes.length
            return (
              <button
                key={s ?? "all"}
                onClick={() => setFilter(s)}
                aria-pressed={filter === s}
                title={s ?? "전체"}
                className={`tracking-wide pointer-coarse:min-h-10 pointer-coarse:min-w-10 ${
                  filter === s ? "text-black" : count === 0 ? "text-neutral-500" : "text-neutral-700 hover:text-black"
                }`}
              >
                <span className={`pb-0.5 ${filter === s ? "border-b border-black" : ""}`}>
                  {s ? SLOT_EN[s] : "ALL"}({count})
                </span>
              </button>
            )
          })}
        </div>
      )}

      {shown.length > 0 && (
        <div className="-my-3 flex items-center justify-end gap-2 text-xs" role="group" aria-label="사진 크기">
          <span className="text-neutral-500">사진 크기</span>
          <div className="flex">
            {SIZES.map((s) => (
              <button
                key={s.key}
                onClick={() => changeSize(s.key)}
                aria-pressed={size === s.key}
                className={`-ml-px border px-3 py-1.5 pointer-coarse:min-h-10 ${
                  size === s.key ? "relative border-black bg-black text-white" : "border-neutral-300 hover:text-black"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {mine && shown.length === 0 && (
        <p className="py-10 text-sm text-neutral-500">{filter ? `${filter}가 아직 없어요.` : "옷장이 비어 있어요."}</p>
      )}
      <ul className={`grid ${SIZES.find((s) => s.key === size)!.grid}`}>
        {shown.map((c) => (
          <ClothCard
            key={c.key}
            cloth={c}
            picked={pickedClothes.some((p) => p.key === c.key)}
            disabled={busy}
            onToggle={() => toggle(c.key)}
            onMove={(to) => move(c.key, to)}
            onRename={(name) => rename(c.key, name)}
            coreCount={(mine?.sets ?? []).filter((s) => s.items.some((i) => i.key === c.key)).length}
            onRemove={() => remove(c)}
          />
        ))}
      </ul>

      {mine && mine.missing.length > 0 && (
        <p className="text-xs text-neutral-500">
          CORE에 자주 빠지는 종류: {mine.missing.map((m) => `${m.slot} (${m.total}개 중 ${m.missing}개)`).join(", ")}
        </p>
      )}

      {message?.error && <p className="text-sm text-red-600">{message.text}</p>}

      {pickedClothes.length > 0 && (
        <div className="sticky bottom-0 -mx-5 flex flex-col gap-3 border-t border-black bg-white px-5 py-5 lg:mx-0 lg:px-0">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold tracking-wide">{coreLabel(nextNo)}</h2>
            <button onClick={() => setPicked([])} disabled={busy} className="text-xs text-neutral-500 hover:text-black">
              모두 취소
            </button>
          </div>
          <p className="text-xs text-neutral-500">{pickedClothes.map((c) => c.name).join(" + ")}</p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_NOTE_LENGTH}
            rows={2}
            disabled={busy}
            aria-label="코디에 쓰는 글"
            placeholder="글을 써도 돼요. 예) 주말에 자주 입어, 정말 좋아하는 코디야"
            className="border-b border-neutral-300 py-1.5 text-sm outline-none focus:border-black"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FeelingButtons value={feeling} onChange={setFeeling} />
            <button
              onClick={saveSet}
              disabled={busy}
              className="ml-auto bg-black px-8 py-3 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              {busy ? "저장 중..." : "코디 저장"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function ClothCard({
  cloth,
  picked,
  disabled,
  onToggle,
  onMove,
  onRename,
  coreCount,
  onRemove,
}: {
  cloth: WardrobeCloth
  picked: boolean
  disabled: boolean
  onToggle: () => void
  onMove: (slot: string) => void
  onRename: (name: string) => Promise<void>
  coreCount: number // 이 옷이 들어 있는 CORE 수
  onRemove: () => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const from = cloth.key.startsWith("p:") ? "PURCHASE" : "LOOK" // 다시 넣을 수 있는 곳

  async function confirm() {
    setRemoving(true)
    setError(null)
    try {
      await onRemove()
    } catch (err) {
      setError((err as Error).message)
      setRemoving(false)
    }
  }

  return (
    <li className="flex flex-col gap-2">
      <button
        onClick={onToggle}
        disabled={disabled}
        aria-pressed={picked}
        aria-label={`${cloth.name} 고르기`}
        className={`relative block w-full outline-offset-2 ${picked ? "outline-2 outline-black" : ""}`}
      >
        <ClothPhoto url={cloth.photoUrl} name={cloth.name} />
        {picked && (
          <span className="absolute left-2 top-2 bg-black px-2 py-0.5 text-[10px] text-white">SELECTED</span>
        )}
      </button>
      <div className="flex flex-col gap-0.5 text-xs">
        {cloth.brand && <span className="text-neutral-500">{cloth.brand}</span>}
        <EditableName name={cloth.name} original={cloth.original} className="line-clamp-2" onSave={onRename} />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <select
            value={cloth.slot}
            onChange={(e) => onMove(e.target.value)}
            disabled={disabled || removing}
            aria-label={`${cloth.name} 종류 바꾸기`}
            className="border border-neutral-300 bg-white px-2 py-1 text-[11px] text-neutral-600 pointer-coarse:min-h-10"
          >
            {WARDROBE_SLOTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {!confirming && (
            <button
              onClick={() => setConfirming(true)}
              disabled={disabled}
              aria-label={`${cloth.name} 옷장에서 빼기`}
              className="text-[11px] text-neutral-500 hover:text-red-600 disabled:opacity-50 pointer-coarse:min-h-10"
            >
              옷장에서 빼기
            </button>
          )}
        </div>
        {confirming && (
          <div role="group" aria-label={`${cloth.name} 빼기 확인`} className="mt-1 flex flex-col gap-2 bg-neutral-100 p-3">
            <p className="font-semibold">옷장에서 뺄까요?</p>
            <p className="text-[11px] leading-relaxed text-neutral-600">
              {from}에서 다시 넣을 수 있어요.
              {coreCount > 0 && ` 이 옷이 든 CORE ${coreCount}개에는 ‘지금은 없음’으로 표시돼요.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={confirm}
                disabled={disabled || removing}
                className="grow bg-black px-3 py-1.5 text-white hover:bg-neutral-700 disabled:opacity-50 pointer-coarse:min-h-10"
              >
                {removing ? "빼는 중..." : "빼기"}
              </button>
              <button
                onClick={() => {
                  setConfirming(false)
                  setError(null)
                }}
                disabled={removing}
                className="grow border border-neutral-400 bg-white px-3 py-1.5 hover:border-black pointer-coarse:min-h-10"
              >
                취소
              </button>
            </div>
            {error && <p className="text-[11px] text-red-600">{error}</p>}
          </div>
        )}
      </div>
    </li>
  )
}

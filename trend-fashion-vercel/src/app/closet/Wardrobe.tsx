"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import ClothPhoto from "../ClothPhoto"
import EditableName from "../EditableName"
import FeelingButtons, { type Feeling } from "../FeelingButtons"
import { requestCrops } from "../autoPhotos"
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
    // 옷장을 먼저 보여주고, 아직 다듬지 않은 캡처가 있으면 옷 부분만 잘라서 바꾼다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
    requestCrops(userId).then((changed) => {
      if (!ignore && changed) load()
    })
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
    done: (body: { set?: { name: string; coreNo: number } }) => string | null
  ) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await request()
      if (!res.ok) throw new Error(await errorText(res))
      const text = done(await res.json())
      if (text) setMessage({ text, error: false })
      await load()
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
      }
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

  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-xl text-xs leading-relaxed text-neutral-500">
        옷을 눌러 고르면 아래에서 {coreLabel(nextNo)}로 저장할 수 있어요. 겹쳐 입는 옷은 여러 벌 고를 수 있어요. (최대{" "}
        {MAX_SET_ITEMS}벌) 옷은{" "}
        REFERENCE의{" "}
        <Link href="/inspirations?tab=purchase" className="border-b border-neutral-400">
          PURCHASE
        </Link>
        나{" "}
        <Link href="/inspirations?tab=outfit" className="border-b border-neutral-400">
          LOOK
        </Link>
        에서 내 옷장에 넣기로 추가해요.
      </p>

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

      {mine && shown.length === 0 && (
        <p className="py-10 text-sm text-neutral-500">{filter ? `${filter}가 아직 없어요.` : "옷장이 비어 있어요."}</p>
      )}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 xl:grid-cols-4 xl:gap-x-8">
        {shown.map((c) => (
          <ClothCard
            key={c.key}
            cloth={c}
            picked={pickedClothes.some((p) => p.key === c.key)}
            disabled={busy}
            onToggle={() => toggle(c.key)}
            onMove={(to) => move(c.key, to)}
            onRename={(name) => rename(c.key, name)}
          />
        ))}
      </ul>

      {mine && mine.missing.length > 0 && (
        <p className="text-xs text-neutral-500">
          CORE에 자주 빠지는 종류: {mine.missing.map((m) => `${m.slot} (${m.total}개 중 ${m.missing}개)`).join(", ")}
        </p>
      )}

      {message && (
        <p className={`text-sm ${message.error ? "text-red-600" : ""}`}>
          {message.text}{" "}
          {!message.error && (
            <Link href="/" className="border-b border-black">
              CORE 보기
            </Link>
          )}
        </p>
      )}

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
}: {
  cloth: WardrobeCloth
  picked: boolean
  disabled: boolean
  onToggle: () => void
  onMove: (slot: string) => void
  onRename: (name: string) => Promise<void>
}) {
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
        <select
          value={cloth.slot}
          onChange={(e) => onMove(e.target.value)}
          disabled={disabled}
          aria-label={`${cloth.name} 종류 바꾸기`}
          className="mt-1 self-start border border-neutral-300 bg-white px-2 py-1 text-[11px] text-neutral-600 pointer-coarse:min-h-10"
        >
          {WARDROBE_SLOTS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
    </li>
  )
}

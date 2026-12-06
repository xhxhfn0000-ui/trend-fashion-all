"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import CoreTile from "./CoreTile"
import EditableName from "./EditableName"
import { ReactionsProvider, WornButton } from "./Reactions"
import { requestCovers, requestCrops } from "./autoPhotos"
import UserSelect from "./UserSelect"
import { useMe } from "./Account"
import { useUsers } from "./useUsers"
import { coreLabel, type OutfitSet, type WornStyle } from "@/lib/wardrobeTypes"

type Style = { style: WornStyle | null; error: string | null }

// 첫 화면: 내가 저장한 코디를 CORE 번호로 보여주는 룩북
export default function CorePage() {
  const { users, userId, setUserId } = useUsers()
  const { me } = useMe()
  const [data, setData] = useState<{ userId: string; sets: OutfitSet[] } | null>(null)
  const [style, setStyle] = useState<Style | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    try {
      const res = await fetch(`/api/wardrobe?userId=${userId}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      setData({ userId, sets: body.sets ?? [] })
    } catch (err) {
      setError((err as Error).message)
      return
    }
    const res = await fetch("/api/wardrobe/style", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setStyle({ style: body.style ?? null, error: res?.ok ? null : (body.error ?? "스타일을 정리하지 못했어요.") })
  }, [userId])

  useEffect(() => {
    if (!userId) return
    let ignore = false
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

  async function rename(id: string, name: string) {
    const res = await fetch("/api/wardrobe/sets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, userId, name }),
    })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "이름을 바꾸지 못했어요.")
    await load()
  }

  const sets = data?.userId === userId ? [...data.sets].sort((a, b) => b.coreNo - a.coreNo) : null
  const opened = sets?.find((s) => s.id === openId) ?? null

  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xs">CORE</h1>
        <UserSelect users={users} value={userId} onChange={setUserId} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {sets?.length === 0 && (
        <div className="flex flex-col items-start gap-4 py-16 text-sm">
          <p>아직 저장한 코디가 없어요. 옷장에서 옷을 골라 CORE:01을 만들어 보세요.</p>
          <Link href="/closet" className="border-b border-black">
            CLOSET으로 가기
          </Link>
        </div>
      )}

      {sets && sets.length > 0 && (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-10 md:gap-y-16 xl:gap-x-16">
          {sets.map((s) => (
            <li key={s.id}>
              <button onClick={() => setOpenId(s.id)} aria-label={`${coreLabel(s.coreNo)} 크게 보기`} className="group block w-full text-left">
                <CoreTile set={s} />
              </button>
              <div className="mt-3 flex gap-1 text-xs">
                {s.favorite && <span>★</span>}
                <EditableName name={s.name} className="line-clamp-2" onSave={(name) => rename(s.id, name)} />
              </div>
              {s.disliked && <span className="text-[11px] text-neutral-500">싫어하는 조합</span>}
            </li>
          ))}
        </ul>
      )}

      {sets && sets.length > 0 && (
        <section className="grid gap-4 border-t border-black pt-6 text-sm md:grid-cols-[10rem_1fr]">
          <h2 className="text-xs">MY STYLE</h2>
          {!style ? (
            <p className="text-neutral-500">스타일을 정리하는 중...</p>
          ) : style.error && me?.gemini === false ? (
            <p className="text-neutral-600">
              Gemini API 키를 등록하면 내가 입는 스타일을 정리해요.{" "}
              <Link href="/settings" className="border-b border-black text-black">
                등록하기
              </Link>
            </p>
          ) : style.error ? (
            <p className="text-red-600">{style.error}</p>
          ) : style.style ? (
            <div className="flex max-w-2xl flex-col gap-4">
              <p className="leading-relaxed">{style.style.summary}</p>
              <ul className="flex flex-col gap-1 text-xs text-neutral-500">
                {style.style.habits.map((h) => (
                  <li key={h}>— {h}</li>
                ))}
              </ul>
              <p className="text-xs">{style.style.keywords.join(" / ")}</p>
            </div>
          ) : (
            <p className="text-neutral-500">좋아하는 코디를 저장하면 내가 입는 스타일을 정리해요.</p>
          )}
        </section>
      )}

      {opened && (
        <CoreDialog
          key={opened.id}
          set={opened}
          userId={userId}
          onClose={() => setOpenId(null)}
          onRemoved={() => {
            setOpenId(null)
            load()
          }}
          onChanged={load}
          onRename={(name) => rename(opened.id, name)}
        />
      )}
    </div>
  )
}

// CORE 하나를 크게 보기
function CoreDialog({
  set,
  userId,
  onClose,
  onRemoved,
  onChanged,
  onRename,
}: {
  set: OutfitSet
  userId: string
  onClose: () => void
  onRemoved: () => void
  onChanged: () => Promise<void>
  onRename: (name: string) => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  // 표지를 다른 그림으로 바꾼다.
  async function redraw() {
    setDrawing(true)
    setError(null)
    try {
      const res = await fetch("/api/wardrobe/covers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, id: set.id }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "표지를 만들지 못했어요.")
      await onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setDrawing(false)
    }
  }

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/wardrobe/sets?id=${set.id}&userId=${userId}`, { method: "DELETE" })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "삭제하지 못했어요.")
      onRemoved()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
      aria-label={coreLabel(set.coreNo)}
      className="m-auto max-h-[92vh] w-[min(64rem,94vw)] overflow-y-auto bg-white p-0 text-black backdrop:bg-black/60"
    >
      <div className="grid md:grid-cols-2">
        <div className="relative">
          <CoreTile set={set} />
          <button
            onClick={redraw}
            disabled={drawing}
            className="absolute bottom-3 left-3 bg-white px-3 py-1.5 text-[11px] hover:bg-neutral-200 disabled:opacity-70"
          >
            {drawing ? "표지 그리는 중..." : "표지 다시 만들기"}
          </button>
        </div>
        <div className="flex flex-col gap-6 p-6 md:p-10">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-2xl font-semibold tracking-wide">{coreLabel(set.coreNo)}</h2>
              <div className="flex gap-1 text-sm">
                {set.favorite && <span>★</span>}
                <EditableName name={set.name} onSave={onRename} />
              </div>
            </div>
            <button onClick={() => ref.current?.close()} className="text-xs">
              CLOSE
            </button>
          </div>
          {set.note && <p className="whitespace-pre-wrap text-sm">“{set.note}”</p>}
          {set.summary && <p className="text-sm leading-relaxed text-neutral-600">{set.summary}</p>}
          <ul className="flex flex-col border-t border-neutral-200 text-xs">
            {set.items.map((i) => (
              <li
                key={i.key}
                className={`grid grid-cols-[3rem_3.5rem_1fr] items-center gap-3 border-b border-neutral-200 py-2.5 ${i.gone ? "text-neutral-500" : ""}`}
              >
                <span className="block aspect-[3/4] overflow-hidden bg-neutral-100">
                  {i.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.photoUrl} alt="" className="h-full w-full object-cover" />
                  )}
                </span>
                <span>{i.slot}</span>
                <span>
                  {i.brand && <span className="block text-neutral-500">{i.brand}</span>}
                  {i.name}
                  {i.gone && " (지금은 없음)"}
                </span>
              </li>
            ))}
          </ul>
          {!set.disliked && set.items.some((i) => !i.gone) && (
            <ReactionsProvider userId={userId}>
              <WornButton setId={set.id} />
            </ReactionsProvider>
          )}
          {!set.disliked && set.items.some((i) => !i.gone) && (
            <Link
              href="/recommend"
              onClick={() => {
                try {
                  localStorage.setItem(`recommend:picked:${userId}`, JSON.stringify([set.id]))
                  // 이 코디만 보도록 전에 고른 옷과 유튜브·인스타는 푼다.
                  localStorage.setItem(`recommend:clothes:${userId}`, "[]")
                  localStorage.setItem(`recommend:accounts:${userId}`, "[]")
                  localStorage.setItem(`recommend:brands:${userId}`, "[]")
                } catch {
                  // 저장할 수 없으면 추천 화면에서 직접 고른다.
                }
              }}
              className="bg-black px-6 py-3.5 text-center text-xs font-medium tracking-wide text-white hover:bg-neutral-700"
            >
              이 코디로 추천 받기
            </Link>
          )}
          <div className="flex items-center gap-4 text-xs text-neutral-500">
            {confirming ? (
              <>
                <span className="text-black">이 코디를 삭제할까요?</span>
                <button onClick={remove} disabled={busy} className="text-red-600">
                  {busy ? "삭제 중..." : "삭제"}
                </button>
                <button onClick={() => setConfirming(false)} disabled={busy}>
                  취소
                </button>
              </>
            ) : (
              <button onClick={() => setConfirming(true)} className="hover:text-red-600">
                코디 삭제
              </button>
            )}
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      </div>
    </dialog>
  )
}

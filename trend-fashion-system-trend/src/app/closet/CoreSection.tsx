"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useMe } from "../Account"
import CoreTile from "../CoreTile"
import EditableName from "../EditableName"
import { ReactionsProvider, WornButton } from "../Reactions"
import { coreLabel, type OutfitSet, type WornStyle } from "@/lib/wardrobeTypes"

type Style = { userId: string; style: WornStyle | null; error: string | null }

// 옷장 맨 위: 내가 저장한 코디(CORE)를 옆으로 넘겨 보고, 그 코디들로 정리한 내 스타일을 펼쳐 본다.
export default function CoreSection({
  userId,
  sets: unsorted,
  onChanged,
}: {
  userId: string
  sets: OutfitSet[]
  onChanged: () => Promise<void>
}) {
  const { me } = useMe()
  const [style, setStyle] = useState<Style | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const sets = [...unsorted].sort((a, b) => b.coreNo - a.coreNo)
  const opened = sets.find((s) => s.id === openId) ?? null
  // 코디가 늘거나 빠지거나 좋아함이 바뀌면 스타일을 다시 묻는다.
  const signature = sets.map((s) => `${s.id}:${s.favorite}:${s.disliked}`).join()

  useEffect(() => {
    if (!userId || !signature) return
    let ignore = false
    async function ask() {
      const res = await fetch("/api/wardrobe/style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      }).catch(() => null)
      const body = res ? await res.json().catch(() => ({})) : {}
      if (!ignore) {
        setStyle({ userId, style: body.style ?? null, error: res?.ok ? null : (body.error ?? "스타일을 정리하지 못했어요.") })
      }
    }
    ask()
    return () => {
      ignore = true
    }
  }, [userId, signature])

  async function rename(id: string, name: string) {
    const res = await fetch("/api/wardrobe/sets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, userId, name }),
    })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "이름을 바꾸지 못했어요.")
    await onChanged()
  }

  const mine = style?.userId === userId ? style : null

  return (
    <section id="core" className="flex scroll-mt-20 flex-col gap-4">
      <h2 className="text-sm font-semibold tracking-wide">
        CORE<sup className="ml-1 text-[11px] font-normal">{sets.length}</sup>
        <span className="ml-3 text-xs font-normal text-neutral-500">내 코디</span>
      </h2>

      {sets.length === 0 ? (
        <p className="text-sm text-neutral-500">아직 저장한 코디가 없어요. 아래에서 옷을 골라 CORE:01을 만들어 보세요.</p>
      ) : (
        <>
          <ul className="flex snap-x gap-4 overflow-x-auto p-1 pb-3">
            {sets.map((s) => (
              <li key={s.id} className="w-36 shrink-0 snap-start sm:w-44 xl:w-52">
                <button onClick={() => setOpenId(s.id)} aria-label={`${coreLabel(s.coreNo)} 크게 보기`} className="group block w-full text-left">
                  <CoreTile set={s} />
                </button>
                <div className="mt-2 flex gap-1 text-xs">
                  {s.favorite && <span>★</span>}
                  <EditableName name={s.name} className="line-clamp-2" onSave={(name) => rename(s.id, name)} />
                </div>
                {s.disliked && <span className="text-[11px] text-neutral-500">싫어하는 조합</span>}
              </li>
            ))}
          </ul>

          <details className="text-sm">
            <summary className="py-1 text-xs font-semibold tracking-wide pointer-coarse:py-3">
              MY STYLE <span className="ml-2 font-normal text-neutral-500">내가 입는 스타일</span>
            </summary>
            <div className="pt-3">
              {!mine ? (
                <p className="text-neutral-500">스타일을 정리하는 중...</p>
              ) : mine.error && me?.gemini === false ? (
                <p className="text-neutral-600">
                  AI를 연결하면 내가 입는 스타일을 정리해요.{" "}
                  <Link href="/settings" className="border-b border-black text-black">
                    연결하기
                  </Link>
                </p>
              ) : mine.error ? (
                <p className="text-red-600">{mine.error}</p>
              ) : mine.style ? (
                <div className="flex max-w-2xl flex-col gap-4">
                  <p className="leading-relaxed">{mine.style.summary}</p>
                  <ul className="flex flex-col gap-1 text-xs text-neutral-500">
                    {mine.style.habits.map((h) => (
                      <li key={h}>— {h}</li>
                    ))}
                  </ul>
                  <p className="text-xs">{mine.style.keywords.join(" / ")}</p>
                </div>
              ) : (
                <p className="text-neutral-500">좋아하는 코디를 저장하면 내가 입는 스타일을 정리해요.</p>
              )}
            </div>
          </details>
        </>
      )}

      {opened && (
        <CoreDialog
          key={opened.id}
          set={opened}
          userId={userId}
          onClose={() => setOpenId(null)}
          onRemoved={() => {
            setOpenId(null)
            onChanged()
          }}
          onChanged={onChanged}
          onRename={(name) => rename(opened.id, name)}
        />
      )}
    </section>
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

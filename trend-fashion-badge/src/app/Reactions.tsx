"use client"

import Link from "next/link"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { BrandsProvider } from "./BrandSave"
import type { NeedView, OutfitView, ProductPick } from "@/lib/outfitView"
import {
  MAX_DISLIKE_NOTE,
  REASONS,
  coreKey,
  outfitKey,
  productKey,
  type ReactionAction,
  type ReactionStates,
  type TargetState,
} from "@/lib/tasteTypes"

type Target = { kind: "outfits" | "products"; key: string; body: Record<string, unknown> }
type Api = {
  stateOf: (t: Target) => TargetState
  react: (t: Target, action: ReactionAction, on: boolean, next: TargetState) => Promise<void>
  error: { key: string; text: string } | null
  closet: Record<string, ClosetResult> // "샀어요"를 옷장에 반영한 결과 (제품마다)
}
// pending: 반영하는 중. 나머지는 서버가 알려주는 값이다.
type ClosetResult = "pending" | "added" | "existing" | "removed" | "failed"

const Context = createContext<Api | null>(null)

// 안에 있는 좋아요·싫어요 버튼들이 같은 상태를 보게 한다.
export function ReactionsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [states, setStates] = useState<ReactionStates>({ outfits: {}, products: {} })
  const [error, setError] = useState<Api["error"]>(null)
  const queue = useRef<Promise<void>>(Promise.resolve()) // 연달아 눌러도 누른 순서대로 저장한다
  const [closet, setCloset] = useState<Api["closet"]>({})

  // 결과가 없으면(null) 안내를 지운다.
  const showCloset = (key: string, result: ClosetResult | null) =>
    setCloset((prev) => {
      const next = { ...prev }
      if (result) next[key] = result
      else delete next[key]
      return next
    })

  const load = useCallback(async () => {
    if (!userId) return
    const res = await fetch(`/api/reactions?userId=${userId}`).catch(() => null)
    if (res?.ok) setStates(await res.json())
  }, [userId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const send = async (t: Target, action: ReactionAction, on: boolean, next: TargetState) => {
    try {
      const res = await fetch("/api/reactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action, on, ...(action === "dislike" && { reasons: next.dislike, note: next.note }), ...t.body }),
        keepalive: action === "open", // 상품 화면으로 넘어가도 끊기지 않게
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error)
      if (action === "bought") showCloset(t.key, body.closet ?? null)
    } catch (err) {
      if (action === "open") return
      if (action === "bought") showCloset(t.key, null)
      setError({ key: t.key, text: (err as Error).message || "저장하지 못했어요." })
      await load()
    }
  }

  const react: Api["react"] = (t, action, on, next) => {
    if (action === "open") return send(t, action, on, next)
    // 누르자마자 바뀌어 보이게 하고, 저장하지 못하면 되돌린다.
    setError(null)
    if (action === "bought") showCloset(t.key, on ? "pending" : null)
    setStates((prev) => ({ ...prev, [t.kind]: { ...prev[t.kind], [t.key]: next } }))
    queue.current = queue.current.then(() => send(t, action, on, next))
    return queue.current
  }

  const stateOf = (t: Target) => states[t.kind][t.key] ?? {}
  return (
    <Context.Provider value={{ stateOf, react, error, closet }}>
      <BrandsProvider key={userId} userId={userId}>
        {children}
      </BrandsProvider>
    </Context.Provider>
  )
}

const outfitTarget = (outfit: OutfitView): Target => ({ kind: "outfits", key: outfitKey(outfit), body: { outfit } })
const coreTarget = (setId: string): Target => ({ kind: "outfits", key: coreKey(setId), body: { setId } })
const productTarget = (p: ProductPick, need: NeedView): Target => ({
  kind: "products",
  key: productKey(p),
  // category·url: "샀어요"를 누르면 옷장에 넣을 때 쓴다.
  body: { product: { brand: p.brand, name: p.name, price: p.price, color: need.color, fit: need.fit, category: need.category, url: p.url } },
})

function Toggle({ on, onClick, children, small }: { on: boolean; onClick: () => void; children: ReactNode; small?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`border px-2.5 ${small ? "py-1 text-[11px]" : "py-2 text-xs"} ${
        on ? "border-black bg-black text-white" : "border-neutral-400 hover:border-black"
      }`}
    >
      {children}
    </button>
  )
}

// 좋아요·싫어요. 싫어요를 누르면 이유를 고를 수 있다.
function LikeDislike({ target, small, extra }: { target: Target; small?: boolean; extra?: ReactNode }) {
  const api = useContext(Context)
  if (!api) return null
  const state = api.stateOf(target)
  const disliked = state.dislike !== undefined

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Toggle
          small={small}
          on={!!state.like}
          onClick={() => api.react(target, "like", !state.like, { ...state, like: !state.like, dislike: undefined, note: undefined })}
        >
          좋아요
        </Toggle>
        <Toggle
          small={small}
          on={disliked}
          onClick={() => api.react(target, "dislike", !disliked, { ...state, like: false, dislike: disliked ? undefined : [], note: undefined })}
        >
          싫어요
        </Toggle>
        {extra}
      </div>
      {disliked && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="싫은 이유">
          <span className="text-[11px] text-neutral-500">왜 싫었나요?</span>
          {REASONS.map((r) => {
            const now = state.dislike ?? []
            const on = now.includes(r.key)
            const next = on ? now.filter((k) => k !== r.key) : [...now, r.key]
            return (
              <Toggle key={r.key} small on={on} onClick={() => api.react(target, "dislike", true, { ...state, dislike: next })}>
                {r.label}
              </Toggle>
            )
          })}
          <DislikeNote
            key={state.note ?? ""}
            saved={state.note ?? ""}
            onSave={(note) => api.react(target, "dislike", true, { ...state, dislike: state.dislike ?? [], note })}
          />
        </div>
      )}
      {api.error?.key === target.key && <p className="text-xs text-red-600">오류: {api.error.text}</p>}
    </div>
  )
}

// 싫은 이유를 직접 쓰는 칸
function DislikeNote({ saved, onSave }: { saved: string; onSave: (note: string) => void }) {
  const [text, setText] = useState(saved)
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <Toggle small on={saved !== ""} onClick={() => setOpen(true)}>
        {saved ? `“${saved}” 고치기` : "직접 쓰기"}
      </Toggle>
    )
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setOpen(false)
        if (text.trim() !== saved) onSave(text.trim())
      }}
      className="flex w-full max-w-md gap-1.5"
    >
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_DISLIKE_NOTE}
        aria-label="싫은 이유 직접 쓰기"
        placeholder={saved ? "비우면 지워져요" : "예: 기장이 너무 길어요"}
        className="min-w-0 flex-1 border border-neutral-400 bg-white px-2 py-1 text-xs outline-none focus:border-black"
      />
      <button type="submit" className="shrink-0 bg-black px-3 py-1 text-[11px] text-white hover:bg-neutral-700">
        저장
      </button>
      <button
        type="button"
        onClick={() => {
          setText(saved)
          setOpen(false)
        }}
        className="shrink-0 px-1 text-[11px] text-neutral-500 hover:text-black"
      >
        취소
      </button>
    </form>
  )
}

export function OutfitReactions({ outfit }: { outfit: OutfitView }) {
  return <LikeDislike target={outfitTarget(outfit)} />
}

export function ProductReactions({ product, need }: { product: ProductPick; need: NeedView }) {
  const api = useContext(Context)
  if (!api) return null
  const target = productTarget(product, need)
  const state = api.stateOf(target)
  return (
    <div className="flex flex-col gap-2">
      <LikeDislike
        target={target}
        small
        extra={
          <Toggle small on={!!state.bought} onClick={() => api.react(target, "bought", !state.bought, { ...state, bought: !state.bought })}>
            샀어요
          </Toggle>
        }
      />
      <ClosetNotice result={api.closet[target.key]} idea={product.id.startsWith("kream:")} />
    </div>
  )
}

// "샀어요"를 누른 뒤 옷장에 어떻게 됐는지. idea: AI가 떠올린 크림 후보
function ClosetNotice({ result, idea }: { result: ClosetResult | undefined; idea: boolean }) {
  const inCloset = result === "added" || result === "existing"
  return (
    // 읽어 주는 프로그램이 바뀐 내용을 알 수 있게 칸은 항상 둔다.
    <p role="status" className={`text-[11px] leading-snug empty:hidden ${result === "failed" ? "text-red-600" : "text-neutral-600"}`}>
      {result === "pending" && "옷장에 반영하는 중..."}
      {result === "added" && "옷장에 넣었어요. 사진은 잠시 뒤에 보여요."}
      {result === "existing" && "이미 있는 옷이라 옷장에 담았어요."}
      {result === "removed" && "옷장에서 지웠어요."}
      {result === "failed" && "옷장에 넣지 못했어요. ‘샀어요’를 껐다가 다시 눌러 주세요."}
      {inCloset && idea && " 상품명이 정확한지 확인해 주세요."}
      {inCloset && (
        <>
          {" "}
          <Link href="/closet" className="inline-block border-b border-black text-black pointer-coarse:py-2">
            CLOSET 보기
          </Link>
        </>
      )}
    </p>
  )
}

// 상품 보기를 눌렀다는 것만 남긴다.
export function useOpened() {
  const api = useContext(Context)
  return (product: ProductPick, need: NeedView) => {
    if (api) void api.react(productTarget(product, need), "open", true, {})
  }
}

// 오늘 실제로 입었어요 (하루에 한 번)
export function WornButton(props: { outfit: OutfitView } | { setId: string }) {
  const api = useContext(Context)
  if (!api) return null
  const target = "outfit" in props ? outfitTarget(props.outfit) : coreTarget(props.setId)
  const state = api.stateOf(target)
  const on = !!state.wornToday
  const worn = state.worn ?? 0
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <Toggle on={on} onClick={() => api.react(target, "worn", !on, { ...state, wornToday: !on, worn: worn + (on ? -1 : 1) })}>
          {on ? "✓ 오늘 입었어요" : "오늘 입었어요"}
        </Toggle>
        {worn > 0 && <span className="text-xs text-neutral-500">입은 날 {worn}일</span>}
      </div>
      {api.error?.key === target.key && <p className="text-xs text-red-600">오류: {api.error.text}</p>}
    </div>
  )
}

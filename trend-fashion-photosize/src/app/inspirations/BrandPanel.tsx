"use client"

import { useCallback, useEffect, useState } from "react"
import DeleteButton from "./DeleteButton"
import { MAX_BRAND_COMMENT, brandKey, type BrandsView, type SavedBrandView } from "@/lib/brandTypes"

const INPUT =
  "w-full border-b border-neutral-300 py-2 text-sm outline-none placeholder:text-neutral-500 focus:border-black"
const SUBMIT =
  "w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"
const MAX_SUGGEST = 8

// REFERENCE의 BRAND 칸: 좋아하는 브랜드를 찾아 저장한다.
export default function BrandPanel({ userId, onCount }: { userId: string; onCount: (count: number) => void }) {
  const [data, setData] = useState<{ userId: string; view: BrandsView } | null>(null)
  const [name, setName] = useState("")
  const [website, setWebsite] = useState("")
  const [busy, setBusy] = useState<string | null>(null) // "new" 또는 브랜드 id
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    const res = await fetch(`/api/brands?userId=${userId}`).catch(() => null)
    if (!res?.ok) return
    const view: BrandsView = await res.json()
    setData({ userId, view })
    onCount(view.saved.length)
  }, [userId, onCount])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  async function send(key: string, url: string, init: RequestInit, done?: () => void) {
    setBusy(key)
    setMessage(null)
    try {
      const res = await fetch(url, init)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? "처리하지 못했어요. 다시 시도해 주세요.")
      done?.()
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true })
    } finally {
      await load()
      setBusy(null)
    }
  }
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

  const view = data?.userId === userId ? data.view : null
  const savedKeys = new Set(view?.saved.map((b) => brandKey(b.name)))
  const typed = brandKey(name)
  const exact = view?.known.find((b) => brandKey(b.name) === typed)
  const suggestions = (view?.known ?? [])
    .filter((b) => !savedKeys.has(brandKey(b.name)) && brandKey(b.name).includes(typed) && b !== exact)
    .slice(0, MAX_SUGGEST)

  return (
    <div className="grid gap-12 lg:grid-cols-[20rem_1fr] xl:gap-20">
      <div className="flex flex-col gap-5 lg:sticky lg:top-10 lg:self-start">
        <p className="text-xs leading-relaxed text-neutral-500">
          좋아하는 브랜드를 저장하면, 추천받을 때 골라서 그 브랜드 안의 제품을 따로 볼 수 있어요. 공식 홈페이지 주소를 넣으면
          그곳의 제품도 읽어요. (자동 접속을 막아 둔 곳은 읽지 않아요)
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send("new", "/api/brands", json("POST", { userId, name, websiteUrl: website }), () => {
              setName("")
              setWebsite("")
              setMessage({ text: "브랜드를 저장했어요.", error: false })
            })
          }}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="브랜드 이름"
              placeholder="브랜드 이름"
              maxLength={40}
              className={INPUT}
            />
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="브랜드 찾기">
                {suggestions.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => {
                      setName(b.name)
                      setWebsite(b.websiteUrl?.replace(/^https:\/\/|\/$/g, "") ?? "")
                    }}
                    className="border border-neutral-300 px-2.5 py-1 text-[11px] hover:border-black"
                  >
                    {b.name} <span className="text-neutral-500">{b.count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            aria-label="공식 홈페이지 주소"
            placeholder="공식 홈페이지 주소 (선택)"
            className={INPUT}
          />
          <button type="submit" disabled={!typed || !userId || busy !== null} className={SUBMIT}>
            {busy === "new" ? "저장하고 제품 모으는 중..." : "브랜드 저장"}
          </button>
          {busy === "new" && <p className="text-xs text-neutral-500">홈페이지를 읽으면 1분쯤 걸릴 수 있어요.</p>}
        </form>
        {message && <p className={`text-xs ${message.error ? "text-red-600" : ""}`}>{message.text}</p>}
      </div>

      <div>
        {view?.saved.length === 0 && <p className="text-sm text-neutral-500">아직 저장한 브랜드가 없어요.</p>}
        <ul className="flex flex-col">
          {view?.saved.map((b) => (
            <BrandRow
              key={b.id}
              brand={b}
              busy={busy === b.id}
              disabled={busy !== null}
              onSync={() => send(b.id, "/api/brands", json("PATCH", { userId, id: b.id }))}
              onWebsite={(websiteUrl) => send(b.id, "/api/brands", json("PATCH", { userId, id: b.id, websiteUrl }))}
              onComment={(comment) => send(b.id, "/api/brands", json("PATCH", { userId, id: b.id, comment }))}
              onDelete={() => send(b.id, `/api/brands?userId=${userId}&id=${b.id}`, { method: "DELETE" })}
            />
          ))}
        </ul>
      </div>
    </div>
  )
}

function BrandRow({
  brand,
  busy,
  disabled,
  onSync,
  onWebsite,
  onComment,
  onDelete,
}: {
  brand: SavedBrandView
  busy: boolean
  disabled: boolean
  onSync: () => void
  onWebsite: (url: string) => void
  onComment: (comment: string) => void
  onDelete: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState("")

  return (
    <li className="flex flex-col gap-2 border-t border-neutral-200 py-5">
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-lg font-semibold leading-tight">
          {brand.name}
          <span className="ml-3 text-xs font-normal text-neutral-500">
            제품 {brand.count}개{brand.siteCount > 0 && ` · 홈페이지 ${brand.siteCount}개`}
          </span>
        </h3>
        <DeleteButton label={`${brand.name} 삭제`} onDelete={onDelete} />
      </div>
      {busy ? (
        <p className="text-xs text-neutral-500">제품을 모으는 중... 1분쯤 걸릴 수 있어요.</p>
      ) : (
        brand.note && <p className="text-xs leading-relaxed text-neutral-500">{brand.note}</p>
      )}
      <BrandComment key={brand.comment ?? ""} brand={brand} disabled={disabled} onSave={onComment} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {brand.websiteUrl && (
          <a href={brand.websiteUrl} target="_blank" rel="noopener noreferrer" className="border-b border-black">
            {new URL(brand.websiteUrl).hostname} ↗
          </a>
        )}
        <button onClick={onSync} disabled={disabled} className="text-neutral-500 hover:text-black disabled:opacity-50">
          다시 모으기
        </button>
        <button
          onClick={() => {
            setUrl(brand.websiteUrl ?? "")
            setEditing(!editing)
          }}
          disabled={disabled}
          className="text-neutral-500 hover:text-black disabled:opacity-50"
        >
          {editing ? "닫기" : brand.websiteUrl ? "홈페이지 주소 바꾸기" : "홈페이지 주소 넣기"}
        </button>
        {brand.syncedAt && <span className="text-neutral-500">{new Date(brand.syncedAt).toLocaleDateString("ko-KR")}에 모음</span>}
      </div>
      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setEditing(false)
            onWebsite(url)
          }}
          className="flex gap-2"
        >
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label={`${brand.name} 홈페이지 주소`}
            placeholder="공식 홈페이지 주소 (비우면 지워요)"
            className="min-w-0 flex-1 border border-neutral-300 px-2 py-1 text-xs"
          />
          <button type="submit" disabled={disabled} className="shrink-0 bg-black px-3 py-1 text-xs text-white disabled:opacity-50">
            저장
          </button>
        </form>
      )}
    </li>
  )
}

// 이 브랜드에서 어떤 것을 추천받고 싶은지 쓰는 칸
function BrandComment({
  brand,
  disabled,
  onSave,
}: {
  brand: SavedBrandView
  disabled: boolean
  onSave: (comment: string) => void
}) {
  const saved = brand.comment ?? ""
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(saved)

  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        disabled={disabled}
        className={`max-w-full self-start border px-3 py-2 text-left text-sm [overflow-wrap:anywhere] disabled:opacity-50 ${
          saved ? "border-black" : "border-neutral-300 text-neutral-500 hover:border-black hover:text-black"
        }`}
      >
        {saved ? `“${saved}”` : "코멘트 쓰기"}
        {saved && <span className="ml-3 text-xs text-neutral-500">고치기</span>}
      </button>
    )
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setEditing(false)
        if (text.trim() !== saved) onSave(text.trim())
      }}
      className="flex flex-col gap-2"
    >
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_BRAND_COMMENT}
        rows={2}
        aria-label={`${brand.name} 코멘트`}
        placeholder={saved ? "비우면 지워져요" : "예: 마크가 큰 옷들만 추천해줘"}
        className="w-full max-w-xl resize-y border border-neutral-400 p-2 text-sm outline-none placeholder:text-neutral-500 focus:border-black"
      />
      <div className="flex gap-3 text-xs">
        <button type="submit" className="bg-black px-4 py-1.5 text-white hover:bg-neutral-700">
          저장
        </button>
        <button
          type="button"
          onClick={() => {
            setText(saved)
            setEditing(false)
          }}
          className="text-neutral-500 hover:text-black"
        >
          취소
        </button>
      </div>
    </form>
  )
}

"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import type { PurchaseView } from "@/lib/productLink"
import { sourceLabel } from "@/lib/sources"
import PurchaseNote from "./PurchaseNote"

type Purchase = PurchaseView & {
  id: string
  brandName: string
  productName: string
  category: string | null
  color: string | null
  price: number | null
  source: string
  productUrl: string | null
  note: string | null
  inWardrobe: boolean
  createdAt: string
}

const REFRESH_MS = 3_000

// 저장된 구매내역 목록. 화면을 보고 있는 동안 자동으로 새로고침해서, 다른 창에서 올린 것도 바로 보인다.
// refreshKey가 바뀌면(업로드 직후) 기다리지 않고 바로 다시 읽는다.
export default function PurchaseList({
  userId,
  refreshKey,
  newIds,
  onCount,
}: {
  userId: string
  refreshKey: number
  newIds: string[]
  onCount?: (count: number) => void // 목록을 읽을 때마다 개수를 알린다
}) {
  const [loaded, setLoaded] = useState<{ userId: string; items: Purchase[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [savedCount, setSavedCount] = useState(0) // 링크·글을 저장하거나 삭제하면 바로 다시 읽는다
  const [busyIds, setBusyIds] = useState<string[]>([]) // 옷장에 넣거나 빼는 중인 옷
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    let ignore = false
    async function load() {
      try {
        const res = await fetch(`/api/purchases?userId=${userId}`)
        if (!res.ok) throw new Error(String(res.status))
        const data = await res.json()
        if (ignore) return
        setLoaded({ userId, items: data.items })
        onCount?.(data.items.length)
        setFailed(false)
      } catch {
        if (!ignore) setFailed(true)
      }
    }
    const loadIfVisible = () => {
      if (document.visibilityState === "visible") load()
    }
    load()
    const timer = setInterval(loadIfVisible, REFRESH_MS)
    document.addEventListener("visibilitychange", loadIfVisible)
    return () => {
      ignore = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", loadIfVisible)
    }
  }, [userId, refreshKey, savedCount, onCount])

  // 사용자를 바꾼 직후에는 이전 사용자의 목록을 보여주지 않는다.
  const items = loaded?.userId === userId ? loaded.items : null
  const outside = items?.filter((i) => !i.inWardrobe) ?? []

  // 옷을 내 옷장에 넣거나 뺀다.
  async function setInWardrobe(ids: string[], owned: boolean) {
    setBusyIds(ids)
    setError(null)
    try {
      for (const id of ids) {
        const res = await fetch("/api/wardrobe", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, key: `p:${id}`, owned }),
        })
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "처리하지 못했어요. 다시 시도해 주세요.")
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyIds([])
      setSavedCount((n) => n + 1)
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">저장된 구매내역{items && ` ${items.length}개`}</h2>
        <span className={`text-xs ${failed ? "text-red-600" : "text-neutral-500"}`}>
          {failed ? "연결이 끊겼어요. 다시 시도하는 중..." : "실시간 업데이트 중"}
        </span>
      </div>

      {items?.length === 0 && <p className="text-sm text-neutral-500">아직 저장된 구매내역이 없어요.</p>}
      {items?.some((i) => !i.photoUrl) && (
        <p className="text-xs text-neutral-500">
          사진이 없는 옷은 구매내역 캡처를 다시 올리면 사진이 붙어요. 같은 옷은 두 번 저장되지 않아요.
        </p>
      )}

      {items && items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
          <p>
            <b>내 옷장에 넣기</b>를 누른 옷만{" "}
            <Link href="/closet" className="underline">
              내 옷장
            </Link>
            에 들어가고, CORE로 저장할 수 있어요.
          </p>
          {outside.length > 1 && (
            <button
              onClick={() => setInWardrobe(outside.map((i) => i.id), true)}
              disabled={busyIds.length > 0}
              className="border border-black px-3 py-1 text-black hover:bg-black hover:text-white disabled:opacity-50 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
            >
              안 넣은 옷 {outside.length}벌 모두 넣기
            </button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-600">오류: {error}</p>}

      {items && items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex gap-3 border-t border-neutral-200 py-5 text-sm">
              {item.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.photoUrl}
                  alt={item.productName}
                  className="size-20 shrink-0 bg-neutral-50 object-contain"
                />
              ) : (
                <div className="flex size-20 shrink-0 items-center justify-center bg-neutral-100 text-xs text-neutral-500">
                  사진 없음
                </div>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {newIds.includes(item.id) && (
                      <span className="mr-2 bg-amber-100 px-2 py-0.5 text-xs text-amber-700">방금 추가</span>
                    )}
                    <span className="font-medium">{item.brandName}</span> · {item.productName}
                  </div>
                  <button
                    onClick={() => setInWardrobe([item.id], !item.inWardrobe)}
                    disabled={busyIds.length > 0}
                    aria-label={`${item.productName} ${item.inWardrobe ? "내 옷장에서 빼기" : "내 옷장에 넣기"}`}
                    className={`shrink-0 border px-3 py-1 text-xs disabled:opacity-50 pointer-coarse:min-h-10 pointer-coarse:min-w-10 ${
                      item.inWardrobe
                        ? "border-neutral-300 text-neutral-500 hover:border-red-600 hover:text-red-600"
                        : "border-black bg-black text-white hover:bg-neutral-700"
                    }`}
                  >
                    {busyIds.includes(item.id) ? "처리 중..." : item.inWardrobe ? "내 옷장에서 빼기" : "내 옷장에 넣기"}
                  </button>
                </div>
                <div className="text-xs text-neutral-500">
                  {[
                    item.category,
                    item.color,
                    item.price != null ? `${item.price.toLocaleString()}원` : null,
                    sourceLabel(item.source),
                    `${new Date(item.createdAt).toLocaleString("ko-KR")} 저장`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <LinkEditor item={item} userId={userId} onSaved={() => setSavedCount((n) => n + 1)} />
                <PurchaseNote item={item} userId={userId} onChanged={() => setSavedCount((n) => n + 1)} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// 상품 링크와, 정확한 상품 주소를 붙여넣는 칸
function LinkEditor({ item, userId, onSaved }: { item: Purchase; userId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)

  async function save(productUrl: string) {
    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch("/api/purchases", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, userId, productUrl }),
      })
      const data = await res.json()
      if (data.error) {
        setNotice({ text: data.error, error: true })
        return
      }
      setOpen(false)
      setText("")
      if (productUrl) {
        setNotice({
          text: data.photoFound
            ? "링크와 대표 사진을 저장했어요."
            : "링크를 저장했어요. 이 쇼핑몰의 대표 사진은 가져오지 못했어요.",
          error: false,
        })
      }
      onSaved()
    } catch (err) {
      setNotice({ text: (err as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <a href={item.link.url} target="_blank" rel="noopener noreferrer" className="border-b border-black">
          {item.link.label} ↗
        </a>
        <button onClick={() => setOpen(!open)} disabled={busy} className="text-neutral-500 hover:text-black pointer-coarse:min-h-10 pointer-coarse:min-w-10">
          {open ? "닫기" : item.productUrl ? "주소 바꾸기" : "상품 주소 넣기"}
        </button>
        {item.productUrl && (
          <button onClick={() => save("")} disabled={busy} className="text-neutral-500 hover:text-red-600 pointer-coarse:min-h-10 pointer-coarse:min-w-10">
            주소 지우기
          </button>
        )}
      </div>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (text.trim()) save(text)
          }}
          className="flex gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="상품 주소"
            placeholder="상품 페이지 주소를 붙여넣으세요"
            className="min-w-0 flex-1 border border-neutral-300 px-2 py-1"
          />
          <button
            type="submit"
            disabled={!text.trim() || busy}
            className="shrink-0 bg-black px-3 py-1 text-white disabled:opacity-50"
          >
            {busy ? "저장 중..." : "저장"}
          </button>
        </form>
      )}
      {notice && <p className={notice.error ? "text-red-600" : "text-neutral-500"}>{notice.text}</p>}
    </div>
  )
}

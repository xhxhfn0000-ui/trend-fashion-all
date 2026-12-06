"use client"

import { useState } from "react"
import DropZone from "../inspirations/DropZone"
import { shrinkImages } from "../shrinkImages"
import { UNKNOWN_SOURCE, sourceLabel } from "@/lib/sources"

const MAX_FILES = 6

export const PURCHASE_HINT =
  "어느 쇼핑몰이든 구매내역 화면을 캡처해서 올리면, 쇼핑몰과 브랜드·상품명·옷 사진을 읽어서 저장해요. 같은 옷은 두 번 저장되지 않아요."

// 구매내역 캡처를 올리는 칸. PURCHASE와 REFERENCE 화면이 함께 쓴다.
export default function PurchaseForm({ userId, onSaved }: { userId: string; onSaved: (newIds: string[]) => void }) {
  const [files, setFiles] = useState<File[]>([])
  const [progress, setProgress] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = progress !== null

  // 한 장씩 차례로 읽는다. 실패한 캡처는 다시 올릴 수 있게 남겨 둔다.
  async function upload() {
    if (files.length === 0 || !userId) return
    setError(null)
    setMessage(null)
    const left: File[] = []
    const newIds: string[] = []
    const stores = new Set<string>()
    const total = { saved: 0, updated: 0, photos: 0 }
    let failure: string | null = null
    for (const [n, file] of files.entries()) {
      setProgress(files.length > 1 ? `분석 중... (${n + 1}/${files.length})` : "분석 중...")
      try {
        const form = new FormData()
        form.append("image", (await shrinkImages([file]))[0])
        form.append("userId", userId)
        const res = await fetch("/api/purchases/upload", { method: "POST", body: form })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.error) throw new Error(data.error ?? "캡처를 읽지 못했어요. 다시 시도해 주세요.")
        newIds.push(...(data.newIds ?? []))
        total.saved += data.savedCount ?? 0
        total.updated += data.updatedCount ?? 0
        total.photos += data.photoCount ?? 0
        if (data.savedCount + data.updatedCount > 0) {
          stores.add(data.source === UNKNOWN_SOURCE ? "알 수 없음" : sourceLabel(data.source))
        }
      } catch (err) {
        left.push(file)
        failure = (err as Error).message
      }
    }
    setFiles(left)
    setProgress(null)
    if (failure) setError(files.length > 1 ? `${left.length}장을 읽지 못했어요. ${failure}` : failure)
    if (left.length < files.length) {
      const found = total.saved + total.updated
      const parts = [
        total.saved > 0 && `${total.saved}개를 저장했어요.`,
        total.updated > 0 && `이미 저장한 옷 ${total.updated}개는 새로 만들지 않았어요.`,
        total.photos > 0
          ? `옷 사진 ${total.photos}장을 붙였어요.`
          : found > 0 && "옷 사진은 찾지 못했어요. 같은 캡처를 다시 올리면 붙을 수 있어요.",
      ].filter(Boolean)
      setMessage(
        found > 0
          ? `${parts.join(" ")} (쇼핑몰: ${[...stores].join(", ")}) 잘못 읽은 것이 없으면 목록에서 내 옷장에 넣어 주세요.`
          : "캡처에서 구매한 상품을 찾지 못했어요."
      )
      onSaved(newIds)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        upload()
      }}
      className="flex flex-col gap-5"
    >
      <DropZone
        label={files.length > 0 ? `${files.length}장 고름 · 더 올리기` : "구매내역 캡처 올리기"}
        dragHint="끌어다 놓기"
        hint={`최대 ${MAX_FILES}장`}
        disabled={busy}
        compact={files.length > 0}
        onFiles={(picked) => {
          const next = [...files, ...picked]
          setError(next.length > MAX_FILES ? `캡처는 한 번에 ${MAX_FILES}장까지 올릴 수 있어요.` : null)
          setMessage(null)
          setFiles(next.slice(0, MAX_FILES))
        }}
      />
      {files.length > 0 && (
        <ul className="flex flex-col text-xs">
          {files.map((f, n) => (
            <li key={n} className="flex justify-between gap-3 border-b border-neutral-200 py-1.5">
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, i) => i !== n))}
                disabled={busy}
                aria-label={`${f.name} 빼기`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="submit"
        disabled={files.length === 0 || !userId || busy}
        className="w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"
      >
        {progress ?? "구매내역 등록"}
      </button>
      {error && <p className="text-xs text-red-600">오류: {error}</p>}
      {message && <p className="text-xs leading-relaxed">{message}</p>}
    </form>
  )
}

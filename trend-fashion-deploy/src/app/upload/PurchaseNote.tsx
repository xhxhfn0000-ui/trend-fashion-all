"use client"

import { useState } from "react"
import { MAX_NOTE_LENGTH } from "@/lib/outfitTypes"

type Item = { id: string; productName: string; note: string | null }

// 저장된 옷에 글을 쓰고 고치고 지우는 칸, 그리고 옷 삭제
export default function PurchaseNote({
  item,
  userId,
  onChanged,
}: {
  item: Item
  userId: string
  onChanged: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState("")
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(request: () => Promise<Response>, done: () => void) {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? "처리하지 못했어요. 다시 시도해 주세요.")
      done()
      onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    run(
      () =>
        fetch("/api/purchases", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, userId, note: text }),
        }),
      () => setEditing(false)
    )

  const remove = () =>
    run(
      () => fetch(`/api/purchases?id=${item.id}&userId=${userId}`, { method: "DELETE" }),
      () => setConfirming(false)
    )

  return (
    <div className="flex flex-col gap-2 text-xs">
      {item.note && !editing && (
        <p className="whitespace-pre-wrap break-words bg-neutral-50 p-2 text-sm text-neutral-700">{item.note}</p>
      )}

      {editing && (
        <div className="flex flex-col gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_NOTE_LENGTH}
            rows={3}
            aria-label={`${item.productName}에 쓰는 글`}
            placeholder={"예) 핏이 커서 자주 입어\n예) 색은 좋은데 길이가 짧아서 아쉬워"}
            className="border border-neutral-300 px-2 py-1.5 text-sm"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={save}
              disabled={busy}
              className="bg-black px-3 py-1 text-white disabled:opacity-50"
            >
              {busy ? "저장 중..." : "글 저장"}
            </button>
            <button
              onClick={() => setEditing(false)}
              disabled={busy}
              className="text-neutral-500 hover:text-black"
            >
              취소
            </button>
            <span className="ml-auto text-neutral-500">
              {text.length}/{MAX_NOTE_LENGTH}
            </span>
          </div>
        </div>
      )}

      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 bg-red-50 p-2">
          <span className="text-red-700">이 옷과 사진, 글을 삭제할까요? 되돌릴 수 없어요.</span>
          <button onClick={remove} disabled={busy} className="bg-red-600 px-3 py-1 text-white disabled:opacity-50 pointer-coarse:min-h-10 pointer-coarse:min-w-10">
            {busy ? "삭제 중..." : "삭제"}
          </button>
          <button
            onClick={() => setConfirming(false)}
            disabled={busy}
            className="text-neutral-600 hover:text-black pointer-coarse:min-h-10 pointer-coarse:min-w-10"
          >
            취소
          </button>
        </div>
      ) : (
        <div className="flex gap-6">
          {!editing && (
            <button
              onClick={() => {
                setText(item.note ?? "")
                setError(null)
                setEditing(true)
              }}
              className="text-neutral-500 hover:text-black pointer-coarse:min-h-10 pointer-coarse:min-w-10"
            >
              {item.note ? "글 고치기" : "글 쓰기"}
            </button>
          )}
          <button
            onClick={() => {
              setError(null)
              setConfirming(true)
            }}
            aria-label={`${item.productName} 삭제`}
            className="text-neutral-500 hover:text-red-600 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
          >
            삭제
          </button>
        </div>
      )}
      {error && <p className="text-red-600">오류: {error}</p>}
    </div>
  )
}

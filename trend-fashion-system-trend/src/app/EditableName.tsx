"use client"

import { useState } from "react"

const MAX_NAME = 60

// 이름을 누르면 그 자리에서 고치고 Enter로 저장, Esc로 취소한다.
// original: 비우고 저장하면 돌아갈 원래 이름 (없으면 비울 수 없다)
export default function EditableName({
  name,
  original,
  className = "",
  onSave,
}: {
  name: string
  original?: string
  className?: string
  onSave: (name: string) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const next = text.trim()
    if (!next && original === undefined) return setError("이름을 적어 주세요.")
    if (next === name) return setEditing(false)
    setBusy(true)
    setError(null)
    try {
      await onSave(next)
      setEditing(false)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setText(name)
          setError(null)
          setEditing(true)
        }}
        title="눌러서 이름 수정"
        aria-label={`${name} 이름 수정`}
        className={`cursor-text text-left decoration-neutral-400 underline-offset-4 hover:underline ${className}`}
      >
        {name}
      </button>
    )
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      className="flex w-full flex-col gap-1.5 text-xs font-normal"
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault() // 열려 있는 창까지 닫히지 않게
            e.stopPropagation()
            setEditing(false)
          }
        }}
        maxLength={MAX_NAME}
        disabled={busy}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        aria-label="이름"
        placeholder={original}
        className="w-full border-b border-black bg-white py-1 text-sm outline-none"
      />
      <span className="flex flex-wrap gap-x-3 gap-y-1">
        <button type="submit" disabled={busy} className="border-b border-black">
          {busy ? "저장 중..." : "저장"}
        </button>
        <button type="button" onClick={() => setEditing(false)} disabled={busy} className="text-neutral-500">
          취소
        </button>
        {original !== undefined && original !== name && (
          <button type="button" onClick={() => setText("")} disabled={busy} className="text-neutral-500">
            비우면 원래 이름
          </button>
        )}
      </span>
      {error && <span className="text-red-600">{error}</span>}
    </form>
  )
}

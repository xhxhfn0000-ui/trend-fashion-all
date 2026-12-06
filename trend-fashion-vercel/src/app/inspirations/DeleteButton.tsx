"use client"

import { useState } from "react"

// 잘못 눌러 지워지지 않게 한 번 더 묻는 삭제 버튼
export default function DeleteButton({
  label,
  warning,
  onDelete,
}: {
  label: string
  warning?: string
  onDelete: () => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        aria-label={label}
        className="shrink-0 self-start text-xs text-neutral-500 hover:text-red-600 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
      >
        삭제
      </button>
    )
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span>{warning ?? "삭제할까요?"}</span>
      <button
        onClick={async () => {
          setBusy(true)
          await onDelete()
          setBusy(false)
        }}
        disabled={busy}
        className="text-red-600 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
      >
        {busy ? "삭제 중..." : "삭제"}
      </button>
      <button onClick={() => setConfirming(false)} disabled={busy} className="text-neutral-500 pointer-coarse:min-h-10 pointer-coarse:min-w-10">
        취소
      </button>
    </span>
  )
}

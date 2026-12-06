"use client"

import { useState } from "react"

// 사진을 끌어다 놓거나 눌러서 고르는 칸
export default function DropZone({
  label,
  hint,
  dragHint,
  disabled,
  compact = false,
  onFiles,
}: {
  label: string
  hint: string
  dragHint?: string // 마우스가 있는 컴퓨터에서만 보여줄 안내
  disabled: boolean
  compact?: boolean
  onFiles: (files: File[]) => void
}) {
  const [over, setOver] = useState(false)
  const pick = (files: FileList | null) => onFiles(Array.from(files ?? []).filter((f) => f.type.startsWith("image/")))

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (!disabled) pick(e.dataTransfer.files)
      }}
      className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2 px-4 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-black ${
        compact ? "py-8" : "py-10 lg:aspect-[4/3] lg:py-0"
      } ${over ? "bg-black text-white" : "bg-neutral-100 hover:bg-neutral-200"} ${disabled ? "pointer-events-none opacity-50" : ""}`}
    >
      <input
        type="file"
        accept="image/*"
        multiple
        aria-label={label}
        disabled={disabled}
        onChange={(e) => {
          pick(e.target.files)
          e.target.value = ""
        }}
        className="sr-only"
      />
      <span className="text-2xl font-light leading-none">+</span>
      <span className="text-xs">{label}</span>
      <span className={`text-[11px] ${over ? "text-neutral-300" : "text-neutral-500"}`}>
        {dragHint && <span className="pointer-coarse:hidden">{dragHint} · </span>}
        {hint}
      </span>
    </label>
  )
}

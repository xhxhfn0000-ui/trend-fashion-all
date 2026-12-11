"use client"

import Link from "next/link"
import { MAX_PICKED_ACCOUNTS } from "@/lib/wardrobeTypes"

export type Account = { id: string; kind: string; name: string; summary: string; keywords: string }

const KINDS = [
  { key: "youtube", label: "YOUTUBE", ko: "유튜브" },
  { key: "instagram", label: "INSTAGRAM", ko: "인스타" },
]

// 추천에 참고할 유튜브 채널·인스타 계정 고르기
export default function AccountPicker({
  accounts,
  picked,
  disabled,
  onToggle,
  onClear,
}: {
  accounts: Account[]
  picked: string[]
  disabled: boolean
  onToggle: (id: string) => void
  onClear: () => void
}) {
  const full = picked.length >= MAX_PICKED_ACCOUNTS

  return (
    <section className="flex flex-col gap-5 border-t border-neutral-200 pt-6">
      {accounts.length === 0 ? (
        <>
          <h2 className="text-sm font-semibold tracking-wide">
            YOUTUBE<sup className="ml-1 text-[11px] font-normal">0</sup>
          </h2>
          <p className="text-xs text-neutral-500">
            등록한 채널이 없어요.{" "}
            <Link href="/inspirations?tab=youtube" className="border-b border-neutral-400">
              REFERENCE에서 등록하기
            </Link>
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-end gap-2 text-xs">
            {picked.length > 0 && (
              <button onClick={onClear} disabled={disabled} className="hover:text-neutral-500">
                모두 해제 ({picked.length})
              </button>
            )}
          </div>

          {KINDS.filter((kind) => accounts.some((a) => a.kind === kind.key)).map((kind) => {
            const list = accounts.filter((a) => a.kind === kind.key)
            return (
              <div key={kind.key} className="grid gap-3 md:grid-cols-[8.5rem_1fr]">
                <h2 className="text-sm font-semibold tracking-wide">
                  {kind.label}
                  <sup className="ml-1 text-[11px] font-normal">{list.length}</sup>
                </h2>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map((a) => {
                    const on = picked.includes(a.id)
                    return (
                      <li key={a.id}>
                        <button
                          onClick={() => onToggle(a.id)}
                          disabled={disabled || (!on && full)}
                          aria-pressed={on}
                          aria-label={`${a.name} 고르기`}
                          title={a.summary}
                          className={`flex h-full w-full flex-col gap-1 border px-4 py-3 text-left disabled:opacity-40 ${
                            on ? "border-black bg-black text-white" : "border-neutral-300 hover:border-black"
                          }`}
                        >
                          <span className="text-sm font-semibold">
                            {on && "✓ "}
                            {a.name}
                          </span>
                          <span className={`line-clamp-1 text-[11px] ${on ? "text-neutral-300" : "text-neutral-500"}`}>
                            {a.keywords.split(",").filter(Boolean).join(" / ")}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </>
      )}
    </section>
  )
}

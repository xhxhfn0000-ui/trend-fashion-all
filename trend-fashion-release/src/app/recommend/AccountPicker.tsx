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
        <p className="text-xs leading-relaxed text-neutral-500">
          유튜브·인스타를 등록하면 그 스타일도 참고해요.{" "}
          <Link href="/inspirations?tab=youtube" className="border-b border-neutral-400">
            REFERENCE에서 등록하기
          </Link>
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <p className="max-w-xl leading-relaxed text-neutral-500">
              유튜브·인스타 · 최대 {MAX_PICKED_ACCOUNTS}개. CORE나 CLOSET과 함께 고르면 내 옷에 그 스타일을 더하고, 이것만 고르면
              새 제품으로만 코디를 짜요.
            </p>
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

"use client"

import Link from "next/link"
import CoreTile from "../CoreTile"
import { MAX_PICKED_SETS, coreLabel, type OutfitSet } from "@/lib/wardrobeTypes"

// 추천받을 코디 고르기
export default function SetPicker({
  sets,
  picked,
  disabled,
  onToggle,
  onClear,
}: {
  sets: OutfitSet[]
  picked: string[]
  disabled: boolean
  onToggle: (id: string) => void
  onClear: () => void
}) {
  const full = picked.length >= MAX_PICKED_SETS

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <h2 className="text-sm font-semibold tracking-wide">
          CORE<sup className="ml-1 text-[11px] font-normal">{sets.length}</sup>
          <span className="ml-3 text-xs font-normal text-neutral-500">내 코디 · 최대 {MAX_PICKED_SETS}개</span>
        </h2>
        {picked.length > 0 && (
          <button onClick={onClear} disabled={disabled} className="hover:text-neutral-500">
            모두 해제 ({picked.length})
          </button>
        )}
      </div>

      {sets.length === 0 ? (
        <p className="text-sm text-neutral-500">
          아직 저장한 코디가 없어요.{" "}
          <Link href="/closet" className="border-b border-black">
            CLOSET에서 만들기
          </Link>
        </p>
      ) : (
        <ul className="flex snap-x gap-4 overflow-x-auto p-1 pb-3">
          {sets.map((s) => {
            const on = picked.includes(s.id)
            return (
              <li key={s.id} className="w-28 shrink-0 snap-start sm:w-36">
                <button
                  onClick={() => onToggle(s.id)}
                  disabled={disabled || (!on && full)}
                  aria-pressed={on}
                  aria-label={`${coreLabel(s.coreNo)} 고르기`}
                  className="group flex w-full flex-col gap-2 text-left disabled:opacity-40"
                >
                  <span className={`block w-full outline-offset-2 ${on ? "outline-2 outline-black" : ""}`}>
                    <CoreTile set={s} small />
                  </span>
                  <span className={`truncate text-[11px] ${on ? "font-semibold" : "text-neutral-500"}`} title={s.name}>
                    {on ? "✓ " : s.favorite ? "★ " : ""}
                    {s.name}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

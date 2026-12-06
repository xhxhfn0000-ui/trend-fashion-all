"use client"

import Link from "next/link"
import ClothPhoto from "../ClothPhoto"
import { MAX_PICKED_CLOTHES, type WardrobeCloth } from "@/lib/wardrobeTypes"

// 추천에 쓸 내 옷 고르기
export default function ClosetPicker({
  clothes,
  picked,
  disabled,
  onToggle,
  onAll,
  onClear,
}: {
  clothes: WardrobeCloth[]
  picked: string[]
  disabled: boolean
  onToggle: (key: string) => void
  onAll: () => void
  onClear: () => void
}) {
  const full = picked.length >= MAX_PICKED_CLOTHES
  const allPicked = picked.length === Math.min(clothes.length, MAX_PICKED_CLOTHES)

  return (
    <section className="flex flex-col gap-4 border-t border-neutral-200 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <h2 className="text-sm font-semibold tracking-wide">
          CLOSET<sup className="ml-1 text-[11px] font-normal">{clothes.length}</sup>
          <span className="ml-3 text-xs font-normal text-neutral-500">내 옷장 · 고른 옷으로 코디를 짜요</span>
        </h2>
        <div className="flex gap-4">
          {clothes.length > 0 && !allPicked && (
            <button onClick={onAll} disabled={disabled} className="hover:text-neutral-500">
              전체 선택
            </button>
          )}
          {picked.length > 0 && (
            <button onClick={onClear} disabled={disabled} className="hover:text-neutral-500">
              모두 해제 ({picked.length})
            </button>
          )}
        </div>
      </div>

      {clothes.length === 0 ? (
        <p className="text-sm text-neutral-500">
          옷장에 넣은 옷이 없어요.{" "}
          <Link href="/inspirations?tab=purchase" className="border-b border-black">
            구매내역에서 넣기
          </Link>
        </p>
      ) : (
        <ul className="flex snap-x gap-4 overflow-x-auto p-1 pb-3">
          {clothes.map((c) => {
            const on = picked.includes(c.key)
            return (
              <li key={c.key} className="w-24 shrink-0 snap-start sm:w-28">
                <button
                  onClick={() => onToggle(c.key)}
                  disabled={disabled || (!on && full)}
                  aria-pressed={on}
                  aria-label={`${c.name} 고르기`}
                  title={c.name}
                  className="flex w-full flex-col gap-2 text-left disabled:opacity-40"
                >
                  <span className={`block w-full outline-offset-2 ${on ? "outline-2 outline-black" : ""}`}>
                    <ClothPhoto url={c.photoUrl} name={c.name} />
                  </span>
                  <span className={`line-clamp-2 text-[11px] leading-snug ${on ? "font-semibold" : "text-neutral-500"}`}>
                    {on && "✓ "}
                    {c.slot} · {c.name}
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

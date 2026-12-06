"use client"

import Link from "next/link"
import { FEW_PRODUCTS, MAX_PICKED_BRANDS, type SavedBrandView } from "@/lib/brandTypes"

// 추천에서 따로 볼 좋아하는 브랜드 고르기
export default function BrandPicker({
  brands,
  picked,
  disabled,
  onToggle,
  onClear,
}: {
  brands: SavedBrandView[]
  picked: string[]
  disabled: boolean
  onToggle: (id: string) => void
  onClear: () => void
}) {
  const full = picked.length >= MAX_PICKED_BRANDS

  return (
    <section className="flex flex-col gap-4 border-t border-neutral-200 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <h2 className="text-sm font-semibold tracking-wide">
          BRAND<sup className="ml-1 text-[11px] font-normal">{brands.length}</sup>
          <span className="ml-3 text-xs font-normal text-neutral-500">
            좋아하는 브랜드 · 최대 {MAX_PICKED_BRANDS}개 · 고르면 그 안의 제품과 다른 브랜드 제품을 나눠 보여줘요
          </span>
        </h2>
        {picked.length > 0 && (
          <button onClick={onClear} disabled={disabled} className="hover:text-neutral-500">
            모두 해제 ({picked.length})
          </button>
        )}
      </div>
      {brands.length === 0 ? (
        <p className="text-xs text-neutral-500">
          저장한 브랜드가 없어요.{" "}
          <Link href="/inspirations?tab=brand" className="border-b border-neutral-400">
            REFERENCE에서 저장하기
          </Link>
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {brands.map((b) => {
            const on = picked.includes(b.id)
            return (
              <li key={b.id}>
                <button
                  onClick={() => onToggle(b.id)}
                  disabled={disabled || (!on && full)}
                  aria-pressed={on}
                  aria-label={`${b.name} 고르기`}
                  title={b.count < FEW_PRODUCTS ? "모아 둔 제품이 적어서 맞는 것이 없을 수 있어요." : undefined}
                  className={`border px-4 py-2.5 text-sm disabled:opacity-40 ${
                    on ? "border-black bg-black text-white" : "border-neutral-300 hover:border-black"
                  }`}
                >
                  {on && "✓ "}
                  <span className="font-semibold">{b.name}</span>
                  <span className={`ml-2 text-[11px] ${on ? "text-neutral-300" : "text-neutral-500"}`}>제품 {b.count}개</span>
                  {b.comment && (
                    <span className={`block max-w-64 truncate text-left text-[11px] ${on ? "text-neutral-300" : "text-neutral-500"}`}>
                      “{b.comment}”
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

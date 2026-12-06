"use client"

import { useState } from "react"
import { coreLabel, type OutfitSet } from "@/lib/wardrobeTypes"

const ORDER = ["아우터", "상의", "원피스", "하의", "신발", "모자", "가방", "액세서리", "기타"]

// CORE 한 벌의 표지. 자동으로 그린 표지를 쓰고, 아직 없으면 옷 사진을 위에서 아래로 이어 붙인다.
export default function CoreTile({ set, small = false }: { set: OutfitSet; small?: boolean }) {
  const [broken, setBroken] = useState<string[]>([])
  const cover = set.coverUrl && !broken.includes(set.coverUrl) ? set.coverUrl : null
  const photos = set.items
    .filter((i) => !i.gone && i.photoUrl && !broken.includes(i.key))
    .sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot))
    .slice(0, 4)
  const layout =
    photos.length <= 1 ? "grid-cols-1" : photos.length === 2 ? "grid-cols-1 grid-rows-2" : "grid-cols-2 grid-rows-2"

  return (
    <div className="relative aspect-[2/3] w-full overflow-hidden bg-neutral-900">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover}
          alt={`${coreLabel(set.coreNo)} 표지`}
          onError={() => setBroken((prev) => [...prev, cover])}
          className="h-full w-full object-cover"
        />
      ) : photos.length > 0 ? (
        <div className={`grid h-full w-full ${layout}`}>
          {photos.map((i, n) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i.key}
              src={i.photoUrl ?? ""}
              alt={i.name}
              onError={() => setBroken((prev) => [...prev, i.key])}
              className={`h-full min-h-0 w-full min-w-0 object-cover ${photos.length === 3 && n === 0 ? "col-span-2" : ""}`}
            />
          ))}
        </div>
      ) : (
        <ul className="flex h-full flex-col justify-end gap-1 p-5 text-[11px] text-neutral-500">
          {set.items.map((i) => (
            <li key={i.key} className="truncate">
              {i.name}
            </li>
          ))}
        </ul>
      )}
      <div
        className={`absolute inset-0 transition-colors ${cover ? "bg-black/10 group-hover:bg-black/35" : "bg-black/25 group-hover:bg-black/45"}`}
      />
      <span
        className={`absolute inset-0 flex items-center justify-center font-semibold tracking-wide text-white [text-shadow:0_0_14px_rgb(0_0_0/0.45)] ${small ? "text-sm" : "text-xl"}`}
      >
        {coreLabel(set.coreNo)}
      </span>
    </div>
  )
}

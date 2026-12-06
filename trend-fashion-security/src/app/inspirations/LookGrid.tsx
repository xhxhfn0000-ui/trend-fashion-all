"use client"

import { useEffect, useRef, useState } from "react"
import DeleteButton from "./DeleteButton"
import ClothPhoto from "../ClothPhoto"
import EditableName from "../EditableName"
import type { Inspiration } from "./types"
import { parseList, type OutfitItem } from "@/lib/outfitTypes"

// 다듬은 옷 사진이 있으면 그것을, 없으면 올린 캡처를 대표 그림으로 쓴다.
function cover(look: Inspiration): string | null {
  const crop = parseList<OutfitItem>(look.items).findIndex((i) => i.crop)
  if (crop >= 0) return `/api/inspirations/photo?id=${look.id}&item=${crop}&v=${parseList<OutfitItem>(look.items)[crop].crop}`
  return parseList<string>(look.photos).length > 0 ? `/api/inspirations/photo?id=${look.id}&n=0` : null
}

const badge = (look: Inspiration) => {
  const items = parseList<OutfitItem>(look.items)
  const owned = items.filter((i) => i.owned).length
  return owned === 0 ? "WANT" : owned === items.length ? "IN CLOSET" : `IN CLOSET ${owned}/${items.length}`
}

// 등록한 코디를 룩북처럼 보여준다.
export default function LookGrid({
  looks,
  busyKey,
  error,
  onOwned,
  onRename,
  onDelete,
}: {
  looks: Inspiration[]
  busyKey: string | null
  error: string | null
  onOwned: (key: string, owned: boolean) => void
  onRename: (id: string, name: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const opened = looks.find((l) => l.id === openId) ?? null

  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 xl:grid-cols-3 xl:gap-x-8">
        {looks.map((look) => {
          const src = cover(look)
          return (
            <li key={look.id}>
              <button onClick={() => setOpenId(look.id)} aria-label={`${look.name} 크게 보기`} className="group block w-full text-left">
                <span className="relative block w-full">
                  <ClothPhoto key={src} url={src} name={look.name} />
                  <span className="absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/15" />
                  <span className="absolute left-2 top-2 bg-white px-1.5 py-0.5 text-[10px] tracking-wide">
                    {badge(look)}
                  </span>
                </span>
              </button>
              <div className="mt-2.5 flex gap-1 text-xs">
                {look.favorite && <span>★</span>}
                <EditableName name={look.name} className="line-clamp-2" onSave={(name) => onRename(look.id, name)} />
              </div>
              {look.disliked && <span className="text-[11px] text-neutral-500">싫어하는 코디</span>}
            </li>
          )
        })}
      </ul>
      {opened && (
        <LookDialog
          key={opened.id}
          look={opened}
          busyKey={busyKey}
          error={error}
          onOwned={onOwned}
          onRename={(name) => onRename(opened.id, name)}
          onClose={() => setOpenId(null)}
          onDelete={async () => {
            await onDelete(opened.id)
            setOpenId(null)
          }}
        />
      )}
    </>
  )
}

function LookDialog({
  look,
  busyKey,
  error,
  onOwned,
  onRename,
  onClose,
  onDelete,
}: {
  look: Inspiration
  busyKey: string | null
  error: string | null
  onOwned: (key: string, owned: boolean) => void
  onRename: (name: string) => Promise<void>
  onClose: () => void
  onDelete: () => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const photos = parseList<string>(look.photos)
  const items = parseList<OutfitItem>(look.items)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
      aria-label={look.name}
      className="m-auto max-h-[92vh] w-[min(64rem,94vw)] overflow-y-auto bg-white p-0 text-black backdrop:bg-black/60"
    >
      <div className="grid md:grid-cols-2">
        <div className="flex flex-col gap-px bg-neutral-100">
          {items.map(
            (item, n) =>
              item.crop && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={n}
                  src={`/api/inspirations/photo?id=${look.id}&item=${n}`}
                  alt={item.description}
                  className="w-full object-contain"
                />
              )
          )}
          {photos.length > 0 && (
            <details open={!items.some((i) => i.crop)} className="text-xs">
              <summary className="px-4 py-3 text-neutral-500">올린 캡처 보기</summary>
              {photos.map((file, n) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={file}
                  src={`/api/inspirations/photo?id=${look.id}&n=${n}`}
                  alt={`${look.name} 사진 ${n + 1}`}
                  className="w-full object-contain"
                />
              ))}
            </details>
          )}
        </div>
        <div className="flex flex-col gap-6 p-6 md:p-10">
          <div className="flex items-start justify-between gap-4">
            <h2 className="flex min-w-0 flex-1 gap-1 text-lg font-semibold">
              {look.favorite && <span>★</span>}
              <EditableName name={look.name} onSave={onRename} />
            </h2>
            <button onClick={() => ref.current?.close()} className="text-xs">
              CLOSE
            </button>
          </div>
          {look.note && <p className="whitespace-pre-wrap text-sm">“{look.note}”</p>}
          <p className="text-sm leading-relaxed text-neutral-600">{look.summary}</p>

          <ul className="flex flex-col border-t border-neutral-200 text-xs">
            {items.map((item, n) => {
              const key = `o:${look.id}:${n}`
              return (
                <li key={n} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 border-b border-neutral-200 py-3">
                  <span>{item.slot}</span>
                  <span>
                    {item.brand && <span className="block text-neutral-500">{item.brand}</span>}
                    {item.alias ?? item.description}
                  </span>
                  <button
                    onClick={() => onOwned(key, !item.owned)}
                    disabled={busyKey !== null}
                    aria-label={`${item.description} ${item.owned ? "내 옷장에서 빼기" : "내 옷장에 넣기"}`}
                    className={`border px-3 py-1.5 disabled:opacity-50 ${
                      item.owned
                        ? "border-neutral-300 text-neutral-500 hover:border-red-600 hover:text-red-600"
                        : "border-black bg-black text-white hover:bg-neutral-700"
                    }`}
                  >
                    {busyKey === key ? "처리 중..." : item.owned ? "내 옷장에서 빼기" : "내 옷장에 넣기"}
                  </button>
                </li>
              )
            })}
          </ul>
          {error && <p className="text-xs text-red-600">{error}</p>}

          <p className="text-[11px] text-neutral-500">{look.keywords.split(",").filter(Boolean).join(" / ")}</p>
          <DeleteButton
            label={`${look.name} 삭제`}
            warning={items.some((i) => i.owned) ? "삭제하면 옷장에 넣은 옷도 사라져요. 삭제할까요?" : undefined}
            onDelete={onDelete}
          />
        </div>
      </div>
    </dialog>
  )
}

"use client"

import { useEffect, useState, type ReactNode } from "react"
import { BrandSaveButton } from "./BrandSave"
import ClothPhoto from "./ClothPhoto"
import { OutfitReactions, ProductReactions, WornButton, useOpened } from "./Reactions"
import { isKream, isListLink, kreamLink, searchLink, searchQuery } from "@/lib/productLink"
import type { Cloth, NeedView, OutfitView, ProductPick } from "@/lib/outfitView"

export const lookNo = (n: number) => `LOOK ${String(n + 1).padStart(2, "0")}`

// 코디 한 벌: 내 옷 → 새 제품 → 액세서리를 칸을 나눠 보여준다.
// index: 추천 화면에서의 순서, initialSavedId: 이미 저장된 코디면 저장 기록의 id
export default function OutfitCard({
  outfit,
  userId,
  season,
  index,
  initialSavedId = null,
  note,
}: {
  outfit: OutfitView
  userId: string
  season: string
  index?: number
  initialSavedId?: string | null
  note?: string
}) {
  const [savedId, setSavedId] = useState(initialSavedId)
  const [busy, setBusy] = useState(false)
  // 휴대폰에서는 첫 코디만 펼쳐 두고 나머지는 접어 둔다. 넓은 화면(lg)에서는 항상 펼쳐 보인다.
  const [open, setOpen] = useState(index === 0)
  // 위쪽 코디 목록에서 이 코디를 누르면 접혀 있어도 펼친다.
  useEffect(() => {
    if (index === undefined) return
    const openIfMine = () => {
      if (window.location.hash === `#look-${index + 1}`) setOpen(true)
    }
    window.addEventListener("hashchange", openIfMine)
    return () => window.removeEventListener("hashchange", openIfMine)
  }, [index])
  const [error, setError] = useState<string | null>(null)
  const accs = outfit.accs ?? []

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      if (savedId) {
        const res = await fetch(`/api/saved-outfits?id=${savedId}&userId=${userId}`, { method: "DELETE" })
        if (!res.ok) throw new Error("저장을 해제하지 못했어요.")
        setSavedId(null)
      } else {
        const res = await fetch("/api/saved-outfits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, season, outfit }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? "저장하지 못했어요.")
        setSavedId(data.id)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li id={index !== undefined ? `look-${index + 1}` : undefined} className="scroll-mt-20 border-t-4 border-black pt-5">
      <div className="flex items-start justify-between gap-6">
        <div className="flex flex-col gap-2">
          <p className="flex flex-wrap items-center gap-3 text-sm font-semibold tracking-wide">
            {index !== undefined && lookNo(index)}
            {outfit.accs && ( // 예전에 받은 추천은 어느 쪽인지 알 수 없다
              <span
                className={`px-2 py-0.5 text-[11px] font-normal ${outfit.core ? "bg-black text-white" : "border border-black"}`}
              >
                {outfit.core ? `${outfit.core} 그대로` : (outfit.base ?? "새 조합")}
              </span>
            )}
            {outfit.isTry && <span className="border border-black px-2 py-0.5 text-[11px] font-normal">새로운 시도</span>}
          </p>
          <h3 className="text-xl font-semibold leading-tight md:text-3xl lg:text-3xl">
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              className="flex items-start gap-2 text-left lg:pointer-events-none"
            >
              <span>{outfit.title}</span>
              <svg viewBox="0 0 24 24" className={`mt-1.5 size-4 shrink-0 transition-transform lg:hidden ${open ? "rotate-180" : ""}`} fill="none" aria-hidden="true">
                <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </button>
          </h3>
          {!open && outfit.items.length > 0 && (
            <ul className="mt-1 flex gap-1.5 lg:hidden" aria-hidden="true">
              {outfit.items.slice(0, 5).map((c) => (
                <li key={c.key} className="w-12">
                  <ClothPhoto url={c.photoUrl} name={c.name} />
                </li>
              ))}
            </ul>
          )}
          {note && <span className="text-xs text-neutral-500">{note}</span>}
        </div>
        <button
          onClick={toggle}
          disabled={busy}
          aria-pressed={savedId !== null}
          aria-label={`${outfit.title} ${savedId ? "저장 해제" : "저장"}`}
          className={`flex shrink-0 items-center gap-1.5 border border-black px-3 py-2 text-xs disabled:opacity-50 ${
            savedId ? "bg-black text-white" : "hover:bg-neutral-100"
          }`}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill={savedId ? "currentColor" : "none"} aria-hidden="true">
            <path d="M6 3h12v18l-6-4.5L6 21V3z" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          {savedId ? "저장됨" : "저장"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">오류: {error}</p>}
      <div className={open ? "" : "hidden lg:block"}>
      <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-neutral-800">{outfit.tip}</p>
      <div className="mt-4">
        {/* 입었는지는 나중에 다시 보는 SAVED에서 묻는다. */}
        {index !== undefined ? <OutfitReactions outfit={outfit} /> : <WornButton outfit={outfit} />}
      </div>

      <div className="mt-6 flex flex-col lg:mt-8">
        {outfit.items.length > 0 && (
          <Row label="MY ITEMS" count={outfit.items.length}>
            <ul className="grid grid-cols-3 gap-2 sm:gap-4 xl:grid-cols-5">
              {outfit.items.map((c) => (
                <ClothCard key={c.key} cloth={c} />
              ))}
            </ul>
          </Row>
        )}
        {outfit.adds.length > 0 && (
          <Row label="NEW" count={outfit.adds.length}>
            <div className="flex flex-col gap-8">
              {outfit.adds.map((need) => (
                <NeedProducts key={need.item} need={need} />
              ))}
            </div>
          </Row>
        )}
        {accs.length > 0 && (
          <Row label="ACC" count={accs.length}>
            <div className="flex flex-col gap-8">
              {accs.map((need) => (
                <NeedProducts key={need.item} need={need} />
              ))}
            </div>
          </Row>
        )}
      </div>
      </div>
    </li>
  )
}

// 왼쪽에 이름, 오른쪽에 내용이 있는 한 칸
function Row({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-neutral-300 py-5 lg:py-7 lg:grid-cols-[8.5rem_1fr]">
      <div className="flex items-baseline gap-2 lg:flex-col lg:gap-1">
        <h4 className="text-base font-semibold tracking-wide">
          {label}
          <sup className="ml-1 text-[11px] font-normal">{count}</sup>
        </h4>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

// 새로 사면 좋은 아이템 하나와 실제 제품들
export function NeedProducts({ need, hideTitle = false }: { need: NeedView; hideTitle?: boolean }) {
  // 브랜드를 골라 받은 추천이면 고른 브랜드 안의 제품과 그 밖의 제품을 나눈다.
  const mineNames = need.myBrands ?? []
  const kream = need.products.filter((p) => (p.kream || isKream(p.url)) && !p.mine)
  const rest = need.products.filter((p) => !p.kream && !isKream(p.url) && !p.mine)
  const groups: { label: string | null; products: ProductPick[] }[] = [
    ...(mineNames.length > 0
      ? [{ label: "MY BRAND", products: need.products.filter((p) => p.mine) }]
      : []),
    mineNames.length > 0 || kream.length > 0
      ? { label: "OTHER", products: rest }
      : { label: null, products: rest },
    ...(kream.length > 0 ? [{ label: "KREAM", products: kream }] : []),
  ]
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {!hideTitle && <h5 className="text-[15px] font-semibold">{need.item}</h5>}
        {need.link.url && (
          <a
            href={need.link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="border-b border-neutral-400 text-xs text-neutral-600 hover:border-black hover:text-black"
          >
            {need.link.label} →
          </a>
        )}
      </div>
      {groups.map((g) => (
        <div key={g.label ?? "all"} className="flex flex-col gap-2">
          {g.label && (
            <p className="text-[11px] font-semibold tracking-wide">
              {g.label}
            </p>
          )}
          {g.products.length > 0 ? (
            <ul className="flex flex-col gap-2 sm:grid sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">
              {g.products.map((p) => (
                <ProductCard key={p.id} product={p} need={need} />
              ))}
            </ul>
          ) : g.label === "MY BRAND" ? (
            <p className="bg-neutral-100 p-5 text-[13px] leading-relaxed text-neutral-500">
              고른 브랜드(코멘트를 썼으면 그에 맞는 것)에서는 딱 맞는 것을 못 찾았어요. 직접 찾아보기:{" "}
              {mineNames.map((b, n) => (
                <span key={b}>
                  {n > 0 && ", "}
                  <a
                    href={searchLink(`${b} ${need.item}`).url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border-b border-neutral-400 text-black hover:border-black"
                  >
                    {b}
                  </a>
                </span>
              ))}
            </p>
          ) : (
            <p className="bg-neutral-100 p-5 text-[13px] text-neutral-500">
              영상에서 모은 제품 중에는 딱 맞는 것이 없어요. 위의 무신사 링크에서 찾아보세요.
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

// 실제 제품 하나
function ProductCard({ product: p, need }: { product: ProductPick; need: NeedView }) {
  const opened = useOpened()
  const idea = p.id.startsWith("kream:") // AI가 떠올린 크림 후보
  const kream = p.kream || isKream(p.url) // 크림 제품은 검색도 크림에서 한다
  return (
    <li className="flex flex-col bg-neutral-100 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-lg font-semibold leading-tight">{p.brand}</span>
          <BrandSaveButton brand={p.brand} />
        </div>
        {p.newBrand && (
          <span className="shrink-0 bg-black px-1.5 py-0.5 text-[10px] tracking-wide text-white">NEW BRAND</span>
        )}
      </div>
      <span className="mt-1.5 text-sm leading-snug">{p.name}</span>
      {p.price !== null && (
        <span className="mt-2 text-sm font-semibold">
          {p.price.toLocaleString()}원 <span className="text-[11px] font-normal text-neutral-500">{p.video.channel === "공식 홈페이지" ? "홈페이지 가격" : "영상에 적힌 가격"}</span>
        </span>
      )}
      {p.unsure && (
        <p className="mt-2 text-[11px] leading-snug text-neutral-500">상품명만으로는 내 코멘트에 맞는지 알 수 없어요. 사진을 확인해 주세요.</p>
      )}
      {p.why && <p className="mt-1.5 line-clamp-1 text-[13px] leading-relaxed text-neutral-600 sm:mt-3 sm:line-clamp-none">{p.why}</p>}
      <div className="mt-auto flex flex-col gap-2 pt-3 sm:pt-4">
        <a
          href={p.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => opened(p, need)}
          className="bg-black py-2 text-center text-xs font-medium text-white hover:bg-neutral-700 sm:py-2.5"
        >
          {idea ? "크림에서 찾기" : isListLink(p.url) ? "브랜드·모음 보기" : "상품 보기"}
        </a>
        {idea && (
          <p className="text-[11px] leading-snug text-neutral-500">
            AI가 떠올린 후보예요. 실제 상품과 시세는 크림에서 확인해 주세요.
          </p>
        )}
        {!idea && isListLink(p.url) && (
          <p className="text-[11px] leading-snug text-neutral-500">
            유튜버가 상품 하나가 아니라 모음 링크를 걸어 둔 제품이에요. 상품명으로 찾아보세요.
          </p>
        )}
        <ProductReactions product={p} need={need} />
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[11px] text-neutral-500">
          {!idea && (
            <a
              href={kream ? kreamLink(searchQuery(p.brand, p.name)) : searchLink(searchQuery(p.brand, p.name)).url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full border-b border-neutral-300 pb-1.5 text-black hover:border-black pointer-coarse:py-2"
            >
              {kream ? "크림에서 상품명으로 찾기" : "상품명으로 찾기"} →
            </a>
          )}
          <a href={kream ? kreamLink(p.brand) : p.brandUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 hover:text-black">
            이 브랜드 더 보기
          </a>
          <a
            href={p.video.url}
            target="_blank"
            rel="noopener noreferrer"
            title={p.video.title}
            className="truncate hover:text-black"
          >
            {idea ? p.video.channel : `출처 ${p.video.channel}`}
          </a>
        </div>
      </div>
    </li>
  )
}

// 내 옷 한 벌: 사진 + 이름 + 링크
function ClothCard({ cloth }: { cloth: Cloth }) {
  return (
    <li className="flex flex-col gap-2 text-xs">
      <ClothPhoto url={cloth.photoUrl} name={cloth.name} />
      <div className="flex flex-col gap-0.5">
        {cloth.brand && <span className="text-neutral-500">{cloth.brand}</span>}
        <span className="line-clamp-2 text-[13px] leading-snug" title={cloth.name}>
          {cloth.name}
        </span>
        <a
          href={cloth.link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start text-[11px] text-neutral-500 hover:text-black"
        >
          {cloth.link.label}
        </a>
      </div>
    </li>
  )
}

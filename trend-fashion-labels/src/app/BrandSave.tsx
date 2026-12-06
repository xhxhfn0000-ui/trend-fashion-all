"use client"

import Link from "next/link"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { brandKey, type BrandsView } from "@/lib/brandTypes"

type Api = {
  saved: Set<string> | null // 저장한 브랜드. 아직 읽는 중이면 null
  load: () => void
  save: (name: string) => Promise<void>
}

const Context = createContext<Api | null>(null)

// 안에 있는 '브랜드 저장' 버튼들이 같은 목록을 보게 한다. 버튼이 하나라도 있을 때만 목록을 읽는다.
export function BrandsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [saved, setSaved] = useState<Set<string> | null>(null)
  const asked = useRef(false)

  const load = useCallback(async () => {
    if (!userId || asked.current) return
    asked.current = true
    const res = await fetch(`/api/brands?userId=${userId}`).catch(() => null)
    const data: Partial<BrandsView> = res?.ok ? await res.json().catch(() => ({})) : {}
    // 읽지 못해도 버튼은 보여준다. 이미 저장한 브랜드면 저장할 때 서버가 알려준다.
    setSaved((prev) => new Set([...(prev ?? []), ...(data.saved ?? []).map((b) => brandKey(b.name))]))
  }, [userId])

  async function save(name: string) {
    const res = await fetch("/api/brands", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, name, collect: false }), // 저장만 한다. 제품은 REFERENCE에서 모은다.
    })
    // 409: 이미 저장한 브랜드
    if (!res.ok && res.status !== 409) {
      throw new Error((await res.json().catch(() => ({}))).error ?? "저장하지 못했어요.")
    }
    setSaved((prev) => new Set([...(prev ?? []), brandKey(name)]))
  }

  return <Context.Provider value={{ saved, load, save }}>{children}</Context.Provider>
}

// 보이는 크기는 글자만큼 작게 두고, 보이지 않는 여백을 덧대어 손가락으로 누르기 쉽게 한다.
const TAP = "relative inline-block text-[11px] leading-5 after:absolute after:-inset-x-1.5 after:-inset-y-2.5 after:content-['']"

export function BrandSaveButton({ brand }: { brand: string }) {
  const api = useContext(Context)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = api?.load

  useEffect(() => {
    load?.()
  }, [load])

  if (!api?.saved || !brandKey(brand)) return null

  if (api.saved.has(brandKey(brand))) {
    return (
      <Link
        href="/inspirations?tab=brand"
        title="REFERENCE의 BRAND에서 보기"
        aria-label={`${brand} 저장됨. 저장한 브랜드 보기`}
        className={`${TAP} text-neutral-600 hover:text-black`}
      >
        ✓ 저장됨
      </Link>
    )
  }

  async function click() {
    setBusy(true)
    setError(null)
    try {
      await api!.save(brand)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        onClick={click}
        disabled={busy}
        aria-label={`${brand} 브랜드 저장`}
        className={`${TAP} border border-neutral-400 bg-white px-1.5 hover:border-black disabled:opacity-50`}
      >
        {busy ? "저장 중..." : "+ 브랜드 저장"}
      </button>
      {error && <p className="w-full text-[11px] text-red-600">{error}</p>}
    </>
  )
}

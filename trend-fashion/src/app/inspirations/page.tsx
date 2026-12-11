"use client"

import { useCallback, useEffect, useState } from "react"
import AccountList from "./AccountList"
import BrandPanel from "./BrandPanel"
import LookGrid from "./LookGrid"
import OutfitForm from "./OutfitForm"
import type { Inspiration } from "./types"
import PurchaseForm, { PURCHASE_HINT } from "../upload/PurchaseForm"
import PurchaseList from "../upload/PurchaseList"
import UserSelect from "../UserSelect"
import { useUsers } from "../useUsers"
import { requestCrops } from "../autoPhotos"
import { parseList, type OutfitItem } from "@/lib/outfitTypes"

type Tab = "outfit" | "youtube" | "brand" | "purchase"

const TABS: { key: Tab; label: string; ko: string; hint: string }[] = [
  {
    key: "outfit",
    label: "LOOK",
    ko: "코디",
    hint: "",
  },
  {
    key: "youtube",
    label: "YOUTUBE",
    ko: "유튜브",
    hint: "",
  },
  { key: "brand", label: "BRAND", ko: "브랜드", hint: "" },
  { key: "purchase", label: "PURCHASE", ko: "구매내역", hint: PURCHASE_HINT },
]

const SUBMIT =
  "w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"
const INPUT =
  "w-full border-b border-neutral-300 py-2 text-sm outline-none placeholder:text-neutral-500 focus:border-black"

export default function ReferencePage() {
  const { users, userId, setUserId } = useUsers()
  const [loaded, setLoaded] = useState<{ userId: string; list: Inspiration[] } | null>(null)
  const [tab, setTabState] = useState<Tab>("outfit")
  const [lastUpload, setLastUpload] = useState<"outfit" | "purchase">("outfit") // UPLOAD 탭을 다시 누르면 마지막에 보던 쪽으로
  const setTab = (next: Tab) => {
    if (next === "outfit" || next === "purchase") setLastUpload(next)
    setTabState(next)
  }

  const [brandCount, setBrandCount] = useState<number | null>(null)
  const [purchaseCount, setPurchaseCount] = useState<number | null>(null)
  const [newPurchases, setNewPurchases] = useState<string[]>([]) // 방금 올린 구매내역
  const [purchaseKey, setPurchaseKey] = useState(0)

  const [channelInput, setChannelInput] = useState("")

  const [busy, setBusy] = useState<"youtube" | null>(null)
  const [refreshing, setRefreshing] = useState<string | null>(null)
  const [owning, setOwning] = useState<string | null>(null) // 옷장에 넣거나 빼는 중인 옷
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  const fail = (err: unknown) => setMessage({ text: (err as Error).message, error: true })

  const reload = useCallback(async () => {
    if (!userId) return
    const res = await fetch(`/api/inspirations?userId=${userId}`)
    const data = await res.json()
    // 옷장에서 만든 세트는 CLOSET 화면 맨 위의 CORE에서 보여준다.
    const list = (data.inspirations ?? []).filter((i: Inspiration) => {
      const items = parseList<OutfitItem>(i.items)
      return items.length === 0 || !items.every((x) => x.clothKey)
    })
    setLoaded({ userId, list })
  }, [userId])

  useEffect(() => {
    // 사용자가 바뀌면 목록을 다시 불러온다.
    if (!userId) return
    let ignore = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload()
    // 아직 다듬지 않은 캡처가 있으면 옷 부분만 잘라서 바꾼다.
    requestCrops(userId).then((changed) => {
      if (!ignore && changed) reload()
    })
    return () => {
      ignore = true
    }
  }, [reload, userId])

  // 구매내역 탭을 열기 전에도 개수를 보여준다.
  useEffect(() => {
    if (!userId) return
    let ignore = false
    fetch(`/api/purchases?userId=${userId}`)
      .then((res) => res.json())
      .then((data) => {
        if (!ignore) setPurchaseCount(data.items?.length ?? null)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [userId, purchaseKey])

  // 다른 화면의 링크가 고른 칸을 연다. (/inspirations?tab=purchase)
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab")
    const found = TABS.find((t) => t.key === wanted)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (found) setTab(found.key)
  }, [])

  // 좁은 화면에서 고른 탭이 가려지지 않게 탭 줄만 옆으로 옮긴다. (개수가 붙으면 너비가 달라진다)
  useEffect(() => {
    const button = document.getElementById(`tab-${tab === "outfit" || tab === "purchase" ? "upload" : tab}`)
    const row = button?.parentElement
    if (!button || !row) return
    const offset = button.getBoundingClientRect().left - row.getBoundingClientRect().left
    row.scrollLeft += offset - (row.clientWidth - button.offsetWidth) / 2
  }, [tab, loaded, brandCount, purchaseCount])

  // 요청을 보내고, 실패하면 안내를, 성공하면 목록을 새로 보여준다.
  async function send(url: string, init: RequestInit) {
    setMessage(null)
    const res = await fetch(url, init)
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.error) throw new Error(data.error ?? "처리하지 못했어요. 다시 시도해 주세요.")
    await reload()
    return data
  }
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

  async function addYoutube() {
    if (!channelInput.trim() || !userId) return
    setBusy("youtube")
    try {
      await send("/api/inspirations", json("POST", { userId, input: channelInput }))
      setChannelInput("")
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  async function refreshNow(id: string) {
    setRefreshing(id)
    try {
      const data = await send("/api/inspirations/refresh", json("POST", { id }))
      setMessage({ text: data.newCount > 0 ? `새 영상 ${data.newCount}개를 반영했어요.` : "새 영상이 없어요.", error: false })
    } catch (err) {
      fail(err)
    } finally {
      setRefreshing(null)
    }
  }

  // 올린 코디 속 옷을 내 옷장에 넣거나 뺀다.
  async function setOwned(key: string, owned: boolean) {
    setOwning(key)
    try {
      await send("/api/wardrobe", json("PATCH", { userId, key, owned }))
      setMessage({ text: owned ? "내 옷장에 넣었어요. CLOSET에서 볼 수 있어요." : "내 옷장에서 뺐어요.", error: false })
    } catch (err) {
      fail(err)
    } finally {
      setOwning(null)
    }
  }

  async function rename(id: string, name: string) {
    await send("/api/wardrobe/sets", json("PATCH", { id, userId, name }))
  }

  async function remove(id: string) {
    try {
      await send(`/api/inspirations?id=${id}`, { method: "DELETE" })
    } catch (err) {
      fail(err)
    }
  }

  const list = loaded?.userId === userId ? loaded.list : []
  const shown = list.filter((i) => i.kind === tab)
  const current = TABS.find((t) => t.key === tab)!
  const isUpload = tab === "outfit" || tab === "purchase"

  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="font-logo text-xl leading-none lg:text-2xl">
          REFERENCE
        </h1>
        <UserSelect users={users} value={userId} onChange={setUserId} />
      </div>

      <div
        className="-mx-5 flex gap-x-7 overflow-x-auto whitespace-nowrap px-5 py-1 text-lg [scrollbar-width:none] md:mx-0 md:flex-wrap md:gap-x-8 md:gap-y-2 md:px-0 md:text-2xl"
        role="group"
        aria-label="종류"
      >
        {[
          { id: "upload", label: "UPLOAD", ko: "올리기", go: lastUpload, on: isUpload, count: null as number | null },
          { id: "youtube", label: "YOUTUBE", ko: "유튜브", go: "youtube" as Tab, on: tab === "youtube", count: list.filter((i) => i.kind === "youtube").length },
          { id: "brand", label: "BRAND", ko: "브랜드", go: "brand" as Tab, on: tab === "brand", count: brandCount },
        ].map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            onClick={() => {
              setTab(t.go)
              setMessage(null)
            }}
            aria-pressed={t.on}
            title={t.ko}
            className={`shrink-0 border-b-2 pb-0.5 font-semibold tracking-wide ${
              t.on ? "border-black" : "border-transparent text-neutral-500 hover:text-black"
            }`}
          >
            {t.label}
            {t.count !== null && <sup className="ml-1 text-[11px] font-normal">{t.count}</sup>}
          </button>
        ))}
      </div>

      {/* 다른 탭에 다녀와도 쓰던 글과 모으는 중인 상태가 남도록 숨기기만 한다. */}
      <div className={tab === "brand" ? "" : "hidden"}>{userId && <BrandPanel userId={userId} onCount={setBrandCount} />}</div>

      <div className={`grid gap-12 lg:grid-cols-[20rem_1fr] xl:gap-20 ${tab === "brand" ? "hidden" : ""}`}>
        <div className="flex flex-col gap-5 lg:sticky lg:top-10 lg:self-start">
          {isUpload && (
            <div className="flex gap-6 text-sm" role="group" aria-label="올릴 것">
              {(["outfit", "purchase"] as const).map((k) => {
                const t = TABS.find((x) => x.key === k)!
                return (
                  <button
                    key={k}
                    onClick={() => {
                      setTab(k)
                      setMessage(null)
                    }}
                    aria-pressed={tab === k}
                    title={t.ko}
                    className={`font-semibold tracking-wide ${tab === k ? "" : "text-neutral-500 hover:text-black"}`}
                  >
                    <span className={`pb-0.5 ${tab === k ? "border-b border-black" : ""}`}>{t.label}</span>
                    <sup className="ml-1 text-[10px] font-normal">
                      {k === "purchase" ? purchaseCount : list.filter((i) => i.kind === "outfit").length}
                    </sup>
                  </button>
                )
              })}
            </div>
          )}

          {current.hint && <p className="text-xs leading-relaxed text-neutral-500">{current.hint}</p>}

          {/* 다른 탭에 다녀와도 고른 사진과 글이 남도록 숨기기만 한다. */}
          <div className={tab === "outfit" ? "" : "hidden"}>
            <OutfitForm userId={userId} onSaved={reload} />
          </div>

          <div className={tab === "purchase" ? "" : "hidden"}>
            <PurchaseForm
              userId={userId}
              onSaved={(ids) => {
                setNewPurchases(ids)
                setPurchaseKey((k) => k + 1)
              }}
            />
          </div>

          {tab === "youtube" && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                addYoutube()
              }}
              className="flex flex-col gap-5"
            >
              <input
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                aria-label="유튜브 채널"
                placeholder="채널 입력"
                className={INPUT}
              />
              <button type="submit" disabled={!channelInput.trim() || !userId || busy !== null} className={SUBMIT}>
                {busy === "youtube" ? "분석 중..." : "채널 등록"}
              </button>
            </form>
          )}

          {tab !== "purchase" && message && <p className={`text-xs ${message.error ? "text-red-600" : ""}`}>{message.text}</p>}
        </div>

        <div>
          {tab !== "purchase" && loaded?.userId === userId && shown.length === 0 && (
            <p className="text-sm text-neutral-500">아직 등록한 {current.ko}가 없어요.</p>
          )}
          {tab === "outfit" ? (
            <LookGrid looks={shown} busyKey={owning}
              error={message?.error ? message.text : null}
              onOwned={setOwned}
              onRename={rename} onDelete={remove} />
          ) : tab === "purchase" ? (
            userId && (
              <div className="max-w-3xl">
                <PurchaseList userId={userId} refreshKey={purchaseKey} newIds={newPurchases} onCount={setPurchaseCount} />
              </div>
            )
          ) : (
            <AccountList accounts={shown} refreshing={refreshing} onRefresh={refreshNow} onDelete={remove} />
          )}
        </div>
      </div>
    </div>
  )
}

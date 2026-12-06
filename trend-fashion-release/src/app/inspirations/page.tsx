"use client"

import { useCallback, useEffect, useState } from "react"
import AccountList from "./AccountList"
import BrandPanel from "./BrandPanel"
import DropZone from "./DropZone"
import LookGrid from "./LookGrid"
import OutfitForm from "./OutfitForm"
import type { Inspiration } from "./types"
import PurchaseForm, { PURCHASE_HINT } from "../upload/PurchaseForm"
import PurchaseList from "../upload/PurchaseList"
import UserSelect from "../UserSelect"
import { useUsers } from "../useUsers"
import { requestCrops } from "../autoPhotos"
import { parseList, type OutfitItem } from "@/lib/outfitTypes"
import { shrinkImages } from "../shrinkImages"

type Tab = "outfit" | "youtube" | "instagram" | "brand" | "purchase"

const TABS: { key: Tab; label: string; ko: string; hint: string }[] = [
  {
    key: "outfit",
    label: "LOOK",
    ko: "코디",
    hint: "인스타 게시물이나 쇼핑몰 상품을 캡처해서 올리고, 어떤 점이 좋은지 적어 주세요. 사진은 순서대로 A, B, C가 돼요.",
  },
  {
    key: "youtube",
    label: "YOUTUBE",
    ko: "유튜브",
    hint: "최근 영상 20개를 읽고 최신 2개는 화면까지 봐요. 앱이 켜져 있는 동안 6시간마다 새 영상을 확인해요.",
  },
  {
    key: "instagram",
    label: "INSTAGRAM",
    ko: "인스타",
    hint: "인스타는 외부에서 읽을 수 없어서, 그 계정의 게시물이나 피드를 캡처해서 올려 주세요.",
  },
  { key: "brand", label: "BRAND", ko: "브랜드", hint: "" },
  { key: "purchase", label: "PURCHASE", ko: "구매내역", hint: PURCHASE_HINT },
]
const MAX_IG_PHOTOS = 6

const SUBMIT =
  "w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"
const INPUT =
  "w-full border-b border-neutral-300 py-2 text-sm outline-none placeholder:text-neutral-500 focus:border-black"

export default function ReferencePage() {
  const { users, userId, setUserId } = useUsers()
  const [loaded, setLoaded] = useState<{ userId: string; list: Inspiration[] } | null>(null)
  const [tab, setTab] = useState<Tab>("outfit")

  const [brandCount, setBrandCount] = useState<number | null>(null)
  const [purchaseCount, setPurchaseCount] = useState<number | null>(null)
  const [newPurchases, setNewPurchases] = useState<string[]>([]) // 방금 올린 구매내역
  const [purchaseKey, setPurchaseKey] = useState(0)

  const [channelInput, setChannelInput] = useState("")
  const [igName, setIgName] = useState("")
  const [igFiles, setIgFiles] = useState<File[]>([])

  const [busy, setBusy] = useState<"youtube" | "instagram" | null>(null)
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
    const button = document.getElementById(`tab-${tab}`)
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

  async function addInstagram() {
    if (!igName.trim() || igFiles.length === 0 || !userId) return
    setBusy("instagram")
    try {
      const form = new FormData()
      form.append("userId", userId)
      form.append("name", igName)
      ;(await shrinkImages(igFiles)).forEach((f) => form.append("images", f))
      await send("/api/inspirations/instagram", { method: "POST", body: form })
      setIgName("")
      setIgFiles([])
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

  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xs">
          REFERENCE <span className="ml-2 text-neutral-500">코디·유튜브·인스타·브랜드·구매내역</span>
        </h1>
        <UserSelect users={users} value={userId} onChange={setUserId} />
      </div>

      <div
        className="-mx-5 flex gap-x-7 overflow-x-auto whitespace-nowrap px-5 py-1 text-lg [scrollbar-width:none] md:mx-0 md:flex-wrap md:gap-x-8 md:gap-y-2 md:px-0 md:text-2xl"
        role="group"
        aria-label="종류"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            id={`tab-${t.key}`}
            onClick={() => {
              setTab(t.key)
              setMessage(null)
            }}
            aria-pressed={tab === t.key}
            title={t.ko}
            className={`shrink-0 border-b-2 pb-0.5 font-semibold tracking-wide ${
              tab === t.key ? "border-black" : "border-transparent text-neutral-500 hover:text-black"
            }`}
          >
            {t.label}
            <sup className="ml-1 text-[11px] font-normal">
              {t.key === "purchase" ? purchaseCount : t.key === "brand" ? brandCount : list.filter((i) => i.kind === t.key).length}
            </sup>
          </button>
        ))}
      </div>

      {/* 다른 탭에 다녀와도 쓰던 글과 모으는 중인 상태가 남도록 숨기기만 한다. */}
      <div className={tab === "brand" ? "" : "hidden"}>{userId && <BrandPanel userId={userId} onCount={setBrandCount} />}</div>

      <div className={`grid gap-12 lg:grid-cols-[20rem_1fr] xl:gap-20 ${tab === "brand" ? "hidden" : ""}`}>
        <div className="flex flex-col gap-5 lg:sticky lg:top-10 lg:self-start">
          <p className="text-xs leading-relaxed text-neutral-500">{current.hint}</p>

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
                placeholder="@핸들 또는 채널 주소"
                className={INPUT}
              />
              <button type="submit" disabled={!channelInput.trim() || !userId || busy !== null} className={SUBMIT}>
                {busy === "youtube" ? "분석 중..." : "채널 등록"}
              </button>
            </form>
          )}

          {tab === "instagram" && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                addInstagram()
              }}
              className="flex flex-col gap-5"
            >
              <input
                value={igName}
                onChange={(e) => setIgName(e.target.value)}
                aria-label="인스타 계정 이름"
                placeholder="@계정 이름"
                className={INPUT}
              />
              <DropZone
                label={igFiles.length > 0 ? `${igFiles.length}장 고름 · 더 올리기` : "게시물·피드 캡처 올리기"}
                dragHint="끌어다 놓기"
                hint={`최대 ${MAX_IG_PHOTOS}장`}
                disabled={busy !== null}
                compact={igFiles.length > 0}
                onFiles={(files) => {
                  const next = [...igFiles, ...files]
                  if (next.length > MAX_IG_PHOTOS) {
                    setMessage({ text: `캡처는 ${MAX_IG_PHOTOS}장까지 올릴 수 있어요.`, error: true })
                  }
                  setIgFiles(next.slice(0, MAX_IG_PHOTOS))
                }}
              />
              {igFiles.length > 0 && (
                <ul className="flex flex-col text-xs">
                  {igFiles.map((f, n) => (
                    <li key={n} className="flex justify-between gap-3 border-b border-neutral-200 py-1.5">
                      <span className="truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setIgFiles(igFiles.filter((_, i) => i !== n))}
                        disabled={busy !== null}
                        aria-label={`${f.name} 빼기`}
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="submit"
                disabled={!igName.trim() || igFiles.length === 0 || !userId || busy !== null}
                className={SUBMIT}
              >
                {busy === "instagram" ? "분석 중..." : "계정 등록"}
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

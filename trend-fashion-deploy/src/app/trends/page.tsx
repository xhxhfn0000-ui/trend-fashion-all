"use client"

import { useEffect, useState } from "react"

type TrendCoordi = {
  id: string
  title: string
  description: string | null
  season: string
  year: number
  sourceUrl: string
  thumbnailUrl: string | null
  styleTags: string
  categoryTags: string | null
  brandMentions: string | null
}

const SEASONS: { key: string; label: string }[] = [
  { key: "spring", label: "봄" },
  { key: "summer", label: "여름" },
  { key: "fall", label: "가을" },
  { key: "winter", label: "겨울" },
]

const YEAR = 2026

export default function TrendsPage() {
  const [season, setSeason] = useState("winter")
  const [coordis, setCoordis] = useState<TrendCoordi[]>([])
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  // 시즌 변경 및 동기화 후 새로고침 모두 이 effect로 처리 — setState는 fetch의 .then
  // 콜백(effect 본문과는 별개로 지연 실행되는 비동기 경계) 안에서만 호출한다.
  useEffect(() => {
    let ignore = false
    fetch(`/api/trends?season=${season}&year=${YEAR}`)
      .then((res) => res.json())
      .then((data) => {
        if (!ignore) setCoordis(data.coordis ?? [])
      })
    return () => {
      ignore = true
    }
  }, [season, refreshKey])

  async function handleSync() {
    setSyncing(true)
    setSyncMessage(null)
    try {
      const res = await fetch("/api/trends/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ season, year: YEAR }),
      })
      const data = await res.json()
      if (data.error) {
        setSyncMessage(`오류: ${data.error}`)
      } else {
        setSyncMessage(`새로 ${data.savedCount}건 저장, ${data.skippedCount}건 중복 생략`)
        setRefreshKey((k) => k + 1)
      }
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xs">
          TREND <span className="ml-2 text-neutral-500">트렌드</span>
        </h1>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="bg-black px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {syncing ? "가져오는 중..." : "최신 정보 가져오기"}
        </button>
      </div>

      {syncMessage && <p className="text-sm text-neutral-600">{syncMessage}</p>}

      <div className="flex gap-2">
        {SEASONS.map((s) => (
          <button
            key={s.key}
            onClick={() => setSeason(s.key)}
            className={`px-4 py-1.5 text-sm font-medium ${
              season === s.key
                ? "bg-black text-white"
                : "bg-white text-neutral-600 border border-neutral-300"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {coordis.length === 0 ? (
        <p className="text-neutral-500">
          아직 데이터가 없어요. &quot;최신 정보 가져오기&quot;를 눌러보세요.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {coordis.map((c) => (
            <li key={c.id} className="flex gap-4 border-t border-neutral-200 py-6">
              {c.thumbnailUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={c.thumbnailUrl}
                  alt={c.title}
                  className="h-20 w-28 flex-shrink-0 object-cover"
                />
              )}
              <div className="flex flex-col gap-1">
                <a
                  href={c.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium hover:underline"
                >
                  {c.title}
                </a>
                <div className="flex flex-wrap gap-1 text-xs text-neutral-500">
                  {[...(c.categoryTags?.split(",") ?? []), ...(c.styleTags?.split(",") ?? [])]
                    .filter(Boolean)
                    .map((tag) => (
                      <span key={tag} className="bg-neutral-100 px-2 py-0.5">
                        #{tag}
                      </span>
                    ))}
                  {c.brandMentions &&
                    c.brandMentions.split(",").filter(Boolean).map((b) => (
                      <span key={b} className="bg-amber-100 px-2 py-0.5 text-amber-700">
                        {b}
                      </span>
                    ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

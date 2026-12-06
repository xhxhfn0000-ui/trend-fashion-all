"use client"

import { useEffect, useState } from "react"
import OutfitCard from "../OutfitCard"
import { ReactionsProvider } from "../Reactions"
import { seasonLabel, type OutfitView } from "@/lib/outfitView"

type UserOption = { id: string; email: string; name: string | null }
type Saved = { id: string; season: string; createdAt: string; outfit: OutfitView }

export default function SavedPage() {
  const [users, setUsers] = useState<UserOption[]>([])
  const [userId, setUserId] = useState("")
  const [loaded, setLoaded] = useState<{ userId: string; outfits: Saved[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/users")
      .then((res) => res.json())
      .then((data) => {
        setUsers(data.users ?? [])
        if (data.users?.[0]) setUserId(data.users[0].id)
      })
      .catch((err) => setError((err as Error).message))
  }, [])

  useEffect(() => {
    if (!userId) return
    let ignore = false
    fetch(`/api/saved-outfits?userId=${userId}`)
      .then((res) => res.json())
      .then((data) => {
        if (!ignore) setLoaded({ userId, outfits: data.outfits ?? [] })
      })
      .catch((err) => {
        if (!ignore) setError((err as Error).message)
      })
    return () => {
      ignore = true
    }
  }, [userId])

  const outfits = loaded?.userId === userId ? loaded.outfits : null

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xs">
        SAVED <span className="ml-2 text-neutral-500">저장한 추천</span>
      </h1>
      {users.length > 1 && (
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          aria-label="사용자"
          className="self-start border border-neutral-300 px-2 py-1.5 text-sm"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name ?? u.email}
            </option>
          ))}
        </select>
      )}
      {error && <p className="text-sm text-red-600">오류: {error}</p>}
      {outfits?.length === 0 && (
        <p className="text-sm text-neutral-500">
          아직 저장한 코디가 없어요. 추천받은 코디의 저장 마크를 누르면 여기에 모여요.
        </p>
      )}
      {outfits && outfits.length > 0 && (
        <ReactionsProvider userId={userId}>
          <ul className="flex flex-col gap-14 lg:gap-24">
            {outfits.map((s) => (
              <OutfitCard
                key={s.id}
                outfit={s.outfit}
                userId={userId}
                season={s.season}
                initialSavedId={s.id}
                note={`${seasonLabel(s.season)} · ${new Date(s.createdAt).toLocaleDateString("ko-KR")} 저장`}
              />
            ))}
          </ul>
        </ReactionsProvider>
      )}
    </div>
  )
}

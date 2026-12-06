"use client"

import DeleteButton from "./DeleteButton"
import type { ChannelVideo, Inspiration } from "./types"
import { parseList } from "@/lib/outfitTypes"

// 등록한 유튜브 채널·인스타 계정
export default function AccountList({
  accounts,
  refreshing,
  onRefresh,
  onDelete,
}: {
  accounts: Inspiration[]
  refreshing: string | null
  onRefresh: (id: string) => void
  onDelete: (id: string) => Promise<void>
}) {
  return (
    <ul className="flex flex-col">
      {accounts.map((a) => {
        const videos = parseList<ChannelVideo>(a.videos).slice(0, 5)
        return (
          <li key={a.id} className="flex flex-col gap-4 border-t border-black py-6 last:border-b">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-xl font-semibold">
                {a.sourceUrl ? (
                  <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {a.name}
                  </a>
                ) : (
                  a.name
                )}
              </h3>
              <DeleteButton label={`${a.name} 삭제`} onDelete={() => onDelete(a.id)} />
            </div>
            <p className="text-sm leading-relaxed text-neutral-600">{a.summary}</p>
            <p className="text-xs">{a.keywords.split(",").filter(Boolean).join(" / ")}</p>

            {a.kind === "youtube" && (
              <div className="flex flex-col gap-3 text-xs text-neutral-500">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    마지막 확인 {a.checkedAt ? new Date(a.checkedAt).toLocaleString("ko-KR") : "아직 없음"}
                  </span>
                  <button
                    onClick={() => onRefresh(a.id)}
                    disabled={refreshing !== null}
                    className="border-b border-black text-black disabled:opacity-50"
                  >
                    {refreshing === a.id ? "확인 중..." : "새 영상 확인"}
                  </button>
                </div>
                {videos.length > 0 && (
                  <details>
                    <summary>최근 영상 {videos.length}</summary>
                    <ul className="mt-3 flex flex-col gap-3">
                      {videos.map((v) => (
                        <li key={v.id}>
                          <a
                            href={`https://www.youtube.com/watch?v=${v.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-black hover:underline"
                          >
                            {v.title}
                          </a>
                          {v.look && <p className="text-neutral-500">{v.look}</p>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

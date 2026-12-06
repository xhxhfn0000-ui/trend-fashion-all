"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import UserSelect from "../UserSelect"
import { useUsers } from "../useUsers"
import { REASONS, TRAIT_TYPES, type TasteView, type TraitScore, type TraitType } from "@/lib/tasteTypes"

const ACTION_LABEL: Record<string, string> = {
  like: "좋아요",
  dislike: "싫어요",
  save: "저장",
  bought: "샀어요",
  worn: "입었어요",
}
const typeLabel = (type: TraitType) => TRAIT_TYPES.find((t) => t.key === type)?.label ?? type

// 앱이 아는 내 취향: 반응으로 쌓인 점수를 보고 고치는 화면
export default function TastePage() {
  const { users, userId, setUserId } = useUsers()
  const [data, setData] = useState<{ userId: string; view: TasteView } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    try {
      const res = await fetch(`/api/taste?userId=${userId}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      setData({ userId, view: body })
    } catch (err) {
      setError((err as Error).message || "취향을 불러오지 못했어요.")
    }
  }, [userId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  async function change(request: () => Promise<Response>) {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "바꾸지 못했어요.")
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const mute = (type: TraitType, value: string, muted: boolean) =>
    change(() =>
      fetch("/api/taste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, type, value, muted }),
      })
    )
  const removeReaction = (id: string) => change(() => fetch(`/api/reactions?id=${id}&userId=${userId}`, { method: "DELETE" }))

  const view = data?.userId === userId ? data.view : null

  return (
    <div className="flex flex-col gap-12">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xs">
          MY TASTE <span className="ml-2 text-neutral-500">앱이 아는 내 취향</span>
        </h1>
        <UserSelect users={users} value={userId} onChange={setUserId} />
      </div>
      {error && <p className="text-sm text-red-600">오류: {error}</p>}

      {view && (
        <>
          <section className="flex flex-col gap-3 bg-neutral-100 p-6 md:p-8">
            <p className="text-2xl font-semibold">반응한 코디·제품 {view.total}개</p>
            <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">
              {view.total === 0 ? (
                <>
                  아직 쌓인 취향이 없어요.{" "}
                  <Link href="/recommend" className="border-b border-black text-black">
                    추천을 받고
                  </Link>{" "}
                  좋아요·싫어요를 눌러 주세요.
                </>
              ) : (
                "누를수록 다음 추천에 더 반영돼요. 같은 취향이 두 번 넘게 쌓이면 AI에게 알려주고, 싫어요를 누른 제품은 바로 빼요. 두 달이 지난 반응은 절반만 세요."
              )}
              {view.opened > 0 && ` 상품 보기만 누른 제품 ${view.opened}개도 조금 반영해요.`}
            </p>
          </section>

          {(["좋아하는 것", "싫어하는 것"] as const).map((title, n) => {
            const positive = n === 0
            const list = view.traits.filter((t) => t.score > 0 === positive)
            return (
              <section key={title} className="flex flex-col gap-2 border-t-4 border-black pt-5">
                <h2 className="text-2xl font-semibold tracking-wide">
                  {positive ? "LIKE" : "DISLIKE"}
                  <span className="ml-3 text-sm font-normal text-neutral-500">{title}</span>
                </h2>
                {list.length === 0 ? (
                  <p className="py-4 text-sm text-neutral-500">아직 없어요.</p>
                ) : (
                  TRAIT_TYPES.map((type) => (
                    <TraitRow
                      key={type.key}
                      label={type.label}
                      traits={list.filter((t) => t.type === type.key).slice(0, 10)}
                      disabled={busy}
                      onRemove={(t) => mute(t.type, t.value, true)}
                    />
                  ))
                )}
              </section>
            )
          })}

          {view.muted.length > 0 && (
            <section className="flex flex-col gap-3 border-t border-neutral-300 pt-5">
              <h2 className="text-sm font-semibold">지운 취향</h2>
              <p className="text-xs text-neutral-500">지운 뒤에 누른 반응부터 다시 쌓여요.</p>
              <ul className="flex flex-wrap gap-2">
                {view.muted.map((m) => (
                  <li key={`${m.type}:${m.value}`} className="flex items-center gap-2 border border-neutral-300 px-3 py-1.5 text-xs">
                    <span className="text-neutral-500">{typeLabel(m.type)}</span> {m.value}
                    <button onClick={() => mute(m.type, m.value, false)} disabled={busy} className="border-b border-black disabled:opacity-50 pointer-coarse:py-2">
                      되돌리기
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="flex flex-col gap-4 border-t-4 border-black pt-5">
            <h2 className="text-2xl font-semibold tracking-wide">
              HIT RATE<span className="ml-3 text-sm font-normal text-neutral-500">좋아요 비율</span>
            </h2>
            {view.rates.length === 0 ? (
              <p className="text-sm text-neutral-500">추천을 받고 코디에 반응하면 10번마다 좋아요 비율을 보여드려요.</p>
            ) : (
              <>
                <ul className="flex flex-col gap-3">
                  {view.rates.map((r) => {
                    const percent = r.rated > 0 ? Math.round((r.liked / r.rated) * 100) : null
                    return (
                      <li key={r.from} className="grid grid-cols-[6.5rem_1fr] items-center gap-4 text-sm sm:grid-cols-[6.5rem_1fr_16rem]">
                        <span>
                          추천 {r.from}
                          {r.to > r.from && `~${r.to}`}번째
                        </span>
                        <span className="block h-3 bg-neutral-200">
                          <span className="block h-full bg-black" style={{ width: `${percent ?? 0}%` }} />
                        </span>
                        <span className="col-span-2 text-xs text-neutral-500 sm:col-span-1">
                          {percent === null
                            ? `보여준 코디 ${r.shown}개 중 아직 반응 없음`
                            : `${percent}% — 반응한 ${r.rated}개 중 좋아요·저장·입음 ${r.liked}개 (보여준 코디 ${r.shown}개)`}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                <p className="text-xs text-neutral-500">
                  반응한 코디가 적으면 비율이 크게 흔들려요. 새로운 시도로 넣은 코디도 함께 세요.
                </p>
              </>
            )}
          </section>

          {view.recent.length > 0 && (
            <section className="flex flex-col gap-3 border-t-4 border-black pt-5">
              <h2 className="text-2xl font-semibold tracking-wide">
                HISTORY<span className="ml-3 text-sm font-normal text-neutral-500">최근 반응</span>
              </h2>
              <ul className="flex flex-col">
                {view.recent.map((r, n) => (
                  <li key={r.id || `save-${n}`} className="grid grid-cols-[4.5rem_1fr_auto] items-baseline gap-4 border-t border-neutral-200 py-2.5 text-sm">
                    <span className={r.action === "dislike" ? "text-neutral-500" : ""}>{ACTION_LABEL[r.action] ?? r.action}</span>
                    <span>
                      {r.label}
                      <span className="ml-2 text-xs text-neutral-500">
                        {r.reasons.length > 0 && `${REASONS.filter((x) => r.reasons.includes(x.key)).map((x) => x.label).join(", ")} · `}
                        {r.note && `“${r.note}” · `}
                        {new Date(r.at).toLocaleDateString("ko-KR")}
                      </span>
                    </span>
                    {r.id ? (
                      <button
                        onClick={() => removeReaction(r.id)}
                        disabled={busy}
                        aria-label={`${r.label} ${ACTION_LABEL[r.action] ?? ""} 지우기`}
                        className="text-xs text-neutral-500 hover:text-red-600 disabled:opacity-50 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
                      >
                        지우기
                      </button>
                    ) : (
                      <Link href="/saved" className="text-xs text-neutral-500 hover:text-black">
                        SAVED
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function TraitRow({
  label,
  traits,
  disabled,
  onRemove,
}: {
  label: string
  traits: TraitScore[]
  disabled: boolean
  onRemove: (t: TraitScore) => void
}) {
  if (traits.length === 0) return null
  return (
    <div className="grid gap-3 border-t border-neutral-200 py-4 md:grid-cols-[8.5rem_1fr]">
      <h3 className="text-sm text-neutral-500">{label}</h3>
      <ul className="flex flex-wrap gap-2">
        {traits.map((t) => (
          <li
            key={t.value}
            title={t.strong ? "추천할 때 AI에게 알려주는 취향" : "아직 확실하지 않은 취향 (더 쌓이면 AI에게 알려줘요)"}
            className={`flex items-center gap-2 border px-3 py-1.5 text-sm ${t.strong ? "border-black font-semibold" : "border-neutral-300 text-neutral-500"}`}
          >
            {t.value}
            <span className="text-xs font-normal text-neutral-500">
              {t.score > 0 && "+"}
              {t.score}
            </span>
            <button
              onClick={() => onRemove(t)}
              disabled={disabled}
              aria-label={`${label} ${t.value} 지우기`}
              className="text-neutral-500 hover:text-red-600 disabled:opacity-50 pointer-coarse:-my-1.5 pointer-coarse:-mr-3 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

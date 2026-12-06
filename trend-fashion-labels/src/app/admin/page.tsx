"use client"

import { useCallback, useEffect, useState } from "react"
import { useMe } from "../Account"
import { FIELD } from "../AccountForm"

type Invite = { id: string; code: string; memo: string; expiresAt: string }
type Account = {
  id: string
  name: string | null
  loginId: string | null
  role: string
  blocked: boolean
  me: boolean
  gemini: boolean
  youtube: boolean
  createdAt: string
}

// 관리자: 초대 코드 만들기, 친구 계정 막기·비밀번호 초기화
export default function AdminPage() {
  const { me } = useMe()
  const [invites, setInvites] = useState<Invite[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [memo, setMemo] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reset, setReset] = useState<{ name: string; password: string } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const admin = me?.admin ?? false

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/admin/invites"), fetch("/api/admin/users")])
    if (a.ok) setInvites((await a.json()).invites)
    if (b.ok) setAccounts((await b.json()).users)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (admin) load().catch(() => setError("불러오지 못했어요."))
  }, [admin, load])

  async function send(request: () => Promise<Response>, done?: (body: Record<string, string>) => void) {
    setBusy(true)
    setError(null)
    try {
      const res = await request()
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? "처리하지 못했어요.")
      done?.(body)
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

  if (!me) return null
  if (!admin) return <p className="text-sm text-neutral-500">관리자만 볼 수 있어요.</p>

  return (
    <div className="flex max-w-3xl flex-col gap-12">
      <h1 className="text-xs">
        ADMIN <span className="ml-2 text-neutral-500">친구 관리</span>
      </h1>
      {error && <p className="text-sm text-red-600">오류: {error}</p>}

      <section className="flex flex-col gap-5 border-t-4 border-black pt-5">
        <h2 className="text-2xl font-semibold tracking-wide">
          INVITE<span className="ml-3 text-sm font-normal text-neutral-500">초대 코드</span>
        </h2>
        <p className="text-xs leading-relaxed text-neutral-500">
          코드 하나로 한 명만 가입할 수 있고, 7일 동안 쓸 수 있어요. 앱 주소와 코드를 함께 보내 주세요.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(() => fetch("/api/admin/invites", json("POST", { memo })), () => setMemo(""))
          }}
          className="flex max-w-md gap-2"
        >
          <input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={30} aria-label="누구에게 줄지" placeholder="누구에게 줄지 메모 (선택)" className={`${FIELD} flex-1`} />
          <button type="submit" disabled={busy} className="shrink-0 bg-black px-4 py-2 text-xs text-white hover:bg-neutral-700 disabled:opacity-50">
            초대 코드 만들기
          </button>
        </form>
        <ul className="flex flex-col">
          {invites.map((i) => {
            const over = new Date(i.expiresAt) < new Date()
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-neutral-200 py-3 text-sm">
                <span className={`font-mono text-base tracking-wider ${over ? "text-neutral-500 line-through" : ""}`}>{i.code}</span>
                <span className="text-neutral-500">{i.memo}</span>
                <span className="text-xs text-neutral-500">
                  {over ? "기간 지남" : `${new Date(i.expiresAt).toLocaleDateString("ko-KR")}까지`}
                </span>
                <span className="ml-auto flex gap-4 text-xs">
                  {!over && (
                    <button
                      onClick={() =>
                        navigator.clipboard
                          .writeText(i.code)
                          .then(() => setCopied(i.id))
                          .catch(() => setError("복사하지 못했어요. 직접 적어 주세요."))
                      }
                      className="border-b border-black"
                    >
                      {copied === i.id ? "복사됨" : "복사"}
                    </button>
                  )}
                  <button
                    onClick={() => send(() => fetch(`/api/admin/invites?id=${i.id}`, { method: "DELETE" }))}
                    disabled={busy}
                    className="text-neutral-500 hover:text-red-600"
                  >
                    지우기
                  </button>
                </span>
              </li>
            )
          })}
          {invites.length === 0 && <li className="text-sm text-neutral-500">아직 안 쓴 코드가 없어요.</li>}
        </ul>
      </section>

      <section className="flex flex-col gap-5 border-t-4 border-black pt-5">
        <h2 className="text-2xl font-semibold tracking-wide">
          ACCOUNT<sup className="ml-1 text-xs font-normal">{accounts.length}</sup>
        </h2>
        {reset && (
          <p className="border border-black px-4 py-3 text-sm">
            {reset.name}의 임시 비밀번호: <b className="font-mono">{reset.password}</b>
            <span className="ml-2 text-xs text-neutral-500">지금만 보여요. 친구에게 보내고 설정(메뉴 아래 톱니바퀴)에서 바꾸게 해 주세요.</span>
          </p>
        )}
        <ul className="flex flex-col">
          {accounts.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-neutral-200 py-3 text-sm">
              <span className={`font-semibold ${u.blocked ? "text-neutral-500 line-through" : ""}`}>{u.name ?? u.loginId}</span>
              <span className="text-neutral-500">{u.loginId}</span>
              <span className="text-xs text-neutral-500">
                {u.role === "admin" ? "관리자" : `AI ${u.gemini ? "연결됨" : "연결 안 함"} · 유튜브 ${u.youtube ? "연결됨" : "연결 안 함"}`}
                {" · "}
                {new Date(u.createdAt).toLocaleDateString("ko-KR")} 가입
              </span>
              {!u.me && u.role !== "admin" && (
                <span className="ml-auto flex gap-4 text-xs">
                  <button
                    onClick={() =>
                      send(
                        () => fetch("/api/admin/users", json("PATCH", { id: u.id, reset: true })),
                        (body) => setReset({ name: u.name ?? u.loginId ?? "", password: body.password })
                      )
                    }
                    disabled={busy}
                    className="text-neutral-500 hover:text-black"
                  >
                    비밀번호 초기화
                  </button>
                  <button
                    onClick={() => send(() => fetch("/api/admin/users", json("PATCH", { id: u.id, blocked: !u.blocked })))}
                    disabled={busy}
                    className={u.blocked ? "border-b border-black" : "text-neutral-500 hover:text-red-600"}
                  >
                    {u.blocked ? "차단 풀기" : "차단"}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

"use client"

import { useCallback, useEffect, useState } from "react"
import { logout, useMe } from "../Account"
import { FIELD, SUBMIT } from "../AccountForm"

type KeyView = { last4: string | null; server: boolean }
type Keys = { gemini: KeyView; youtube: KeyView }

export default function SettingsPage() {
  const { me, reload } = useMe()
  const [keys, setKeys] = useState<Keys | null>(null)

  const load = useCallback(async () => {
    const res = await fetch("/api/settings/keys").catch(() => null)
    if (res?.ok) setKeys(await res.json())
    await reload()
  }, [reload])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  return (
    <div className="flex max-w-2xl flex-col gap-12">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xs">
          SETTINGS <span className="ml-2 text-neutral-400">{me?.name}</span>
        </h1>
        <button onClick={logout} className="border-b border-black text-xs">
          로그아웃
        </button>
      </div>

      {keys && (
        <section className="flex flex-col gap-8 border-t-4 border-black pt-5">
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold tracking-wide">API KEY</h2>
            <p className="text-sm leading-relaxed text-neutral-600">
              내 키를 등록해야 쓸 수 있고, 내 사용량으로 돌아가요. 키는 암호화해서 보관하고 화면에는 끝 4글자만 보여요. 무료 키만
              쓰고 결제는 연결하지 않는 것을 권해요.
            </p>
          </div>
          <KeyBox
            kind="gemini"
            title="Gemini API 키"
            need="추천, 캡처 읽기, 코디 정리에 꼭 필요해요."
            view={keys.gemini}
            onChanged={load}
            how={
              <>
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="border-b border-black">
                  AI Studio
                </a>
                에 구글 계정으로 들어가 API 키를 만들고 그대로 붙여넣어 주세요.
              </>
            }
          />
          <KeyBox
            kind="youtube"
            title="유튜브 API 키"
            need="유튜브 채널 등록, 추천의 참고 영상, 새 제품 모으기에 필요해요. 없어도 추천은 돼요."
            view={keys.youtube}
            onChanged={load}
            how={
              <>
                <a
                  href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border-b border-black"
                >
                  구글 클라우드
                </a>
                에서 YouTube Data API v3를 사용 설정하고, 사용자 인증 정보에서 API 키를 만들어 붙여넣어 주세요.
              </>
            }
          />
        </section>
      )}

      <PasswordBox />
    </div>
  )
}

function KeyBox({
  kind,
  title,
  need,
  how,
  view,
  onChanged,
}: {
  kind: "gemini" | "youtube"
  title: string
  need: string
  how: React.ReactNode
  view: KeyView
  onChanged: () => Promise<void>
}) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  async function send(request: () => Promise<Response>, done: string) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await request()
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? "처리하지 못했어요.")
      setText("")
      setMessage({ text: done, error: false })
      await onChanged()
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-neutral-200 pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <span className={`text-xs ${view.last4 || view.server ? "" : "text-red-600"}`}>
          {view.last4 ? `등록됨 · 끝 글자 ${view.last4}` : view.server ? "서버에 있는 관리자 키를 쓰는 중" : "등록하지 않음"}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-neutral-500">
        {need} {how}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(
            () =>
              fetch("/api/settings/keys", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kind, key: text }),
              }),
            "확인하고 저장했어요."
          )
        }}
        className="flex gap-2"
      >
        <input
          type="password"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={title}
          placeholder={view.last4 ? "새 키로 바꾸기" : "API 키 붙여넣기"}
          className={`${FIELD} min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={!text.trim() || busy}
          className="shrink-0 bg-black px-4 text-xs text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"
        >
          {busy ? "확인 중..." : "저장"}
        </button>
      </form>
      {view.last4 && (
        <button
          onClick={() => send(() => fetch(`/api/settings/keys?kind=${kind}`, { method: "DELETE" }), "키를 지웠어요.")}
          disabled={busy}
          className="self-start text-xs text-neutral-400 hover:text-red-600"
        >
          키 지우기
        </button>
      )}
      {message && <p className={`text-xs ${message.error ? "text-red-600" : ""}`}>{message.text}</p>}
    </div>
  )
}

function PasswordBox() {
  const [current, setCurrent] = useState("")
  const [password, setPassword] = useState("")
  const [again, setAgain] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  async function submit() {
    if (password !== again) {
      setMessage({ text: "새 비밀번호가 서로 달라요.", error: true })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current, password }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? "바꾸지 못했어요.")
      setCurrent("")
      setPassword("")
      setAgain("")
      setMessage({ text: "비밀번호를 바꿨어요. 다른 기기는 로그아웃됐어요.", error: false })
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-5 border-t-4 border-black pt-5">
      <h2 className="text-2xl font-semibold tracking-wide">PASSWORD</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="flex max-w-sm flex-col gap-4"
      >
        <input type="password" autoComplete="current-password" aria-label="지금 비밀번호" placeholder="지금 비밀번호" value={current} onChange={(e) => setCurrent(e.target.value)} className={FIELD} />
        <input type="password" autoComplete="new-password" aria-label="새 비밀번호" placeholder="새 비밀번호 (8자 이상)" value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} />
        <input type="password" autoComplete="new-password" aria-label="새 비밀번호 한 번 더" placeholder="새 비밀번호 한 번 더" value={again} onChange={(e) => setAgain(e.target.value)} className={FIELD} />
        <button type="submit" disabled={busy || !current || !password || !again} className={SUBMIT}>
          {busy ? "바꾸는 중..." : "비밀번호 바꾸기"}
        </button>
      </form>
      {message && <p className={`text-xs ${message.error ? "text-red-600" : ""}`}>{message.text}</p>}
    </section>
  )
}

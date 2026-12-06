"use client"

import Link from "next/link"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { logout, useMe } from "../Account"
import { FIELD, SUBMIT } from "../AccountForm"

type KeyView = { last4: string | null; server: boolean }
type Keys = { gemini: KeyView; youtube: KeyView }

const KEY_SHAPE = /^[\w.-]{20,200}$/ // 서버가 받는 모양과 같다
// 복사할 때 섞여 온 공백·줄바꿈과 앞뒤 따옴표를 지운다.
const cleanKey = (text: string) => text.replace(/\s+/g, "").replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "")

export default function SettingsPage() {
  const { me, reload } = useMe()
  const [keys, setKeys] = useState<Keys | null>(null)
  const [youtubeOpen, setYoutubeOpen] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch("/api/settings/keys").catch(() => null)
    if (res?.ok) {
      const next: Keys = await res.json()
      setKeys(next)
      if (next.youtube.last4) setYoutubeOpen(true) // 등록한 키는 펼쳐서 보여준다
    }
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
          SETTINGS <span className="ml-2 text-neutral-500">{me?.name}</span>
        </h1>
        <button onClick={logout} className="text-xs pointer-coarse:min-h-10">
          <span className="border-b border-black">로그아웃</span>
        </button>
      </div>

      {keys && (
        <section className="flex flex-col gap-6 border-t-4 border-black pt-5">
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold tracking-wide">AI 연결</h2>
            <p className="text-sm leading-relaxed text-neutral-600">구글에서 무료로 받은 ‘AI 연결 코드’를 한 번만 넣으면 AI 추천과 캡처 읽기를 쓸 수 있어요.</p>
          </div>

          <KeyBox kind="gemini" title="AI 연결 코드" view={keys.gemini} onChanged={load} />

          <p className="text-xs leading-relaxed text-neutral-500">
            내 코드는 내 사용량으로 돌아가요. 암호화해서 보관하고 화면에는 끝 4글자만 보여요. 무료로만 쓰고 결제는 연결하지 않는 것을
            권해요.
          </p>

          {/* 유튜브 키는 없어도 추천이 되므로 접어 둔다. */}
          <details
            className="border-t border-neutral-200 pt-4"
            open={youtubeOpen}
            onToggle={(e) => setYoutubeOpen(e.currentTarget.open)}
          >
            <summary className="py-1 text-sm font-semibold pointer-coarse:py-2.5">
              유튜브 연결 코드 <span className="font-normal text-neutral-500">(선택)</span>
            </summary>
            <div className="pt-3">
              <KeyBox kind="youtube" title="유튜브 연결 코드" view={keys.youtube} onChanged={load} />
            </div>
          </details>
        </section>
      )}

      <PasswordBox />
    </div>
  )
}

function KeyBox({
  kind,
  title,
  view,
  onChanged,
}: {
  kind: "gemini" | "youtube"
  title: string
  view: KeyView
  onChanged: () => Promise<void>
}) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const gemini = kind === "gemini"
  const connected = !!view.last4 || view.server
  const guide = gemini && !connected // 처음 등록하는 사람에게는 순서를 보여준다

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

  function save(value: string) {
    const key = cleanKey(value)
    setText(key)
    send(
      () =>
        fetch("/api/settings/keys", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, key }),
        }),
      "확인하고 저장했어요."
    )
  }

  const field = (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy) save(text)
      }}
      className="flex gap-2"
    >
      <input
        type="password"
        autoComplete="off"
        value={text}
        readOnly={busy}
        onChange={(e) => setText(e.target.value)}
        // 키 모양의 글을 붙여넣으면 저장 버튼을 누르지 않아도 바로 확인한다.
        onPaste={(e) => {
          const key = cleanKey(e.clipboardData.getData("text"))
          if (busy || !KEY_SHAPE.test(key)) return
          e.preventDefault()
          save(key)
        }}
        aria-label={title}
        placeholder={connected ? "새 코드로 바꾸려면 붙여넣기" : "여기에 붙여넣기"}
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
  )

  return (
    <div className="flex flex-col gap-3">
      {connected && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">✓ {gemini ? "AI" : "유튜브"} 연결됨</h3>
          <span className="text-xs text-neutral-500">{view.last4 ? `끝 글자 ${view.last4}` : "서버에 있는 관리자 코드를 쓰는 중"}</span>
        </div>
      )}
      {gemini && connected && (
        <Link href="/recommend" className={`${SUBMIT} text-center`}>
          AI 추천 받으러 가기 →
        </Link>
      )}

      {guide ? (
        <ol className="flex flex-col gap-5">
          <Step no={1} label="코드 받는 페이지를 열고 구글 계정으로 로그인해요.">
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className={`${SUBMIT} text-center`}>
              코드 받는 페이지 열기 ↗
            </a>
          </Step>
          <Step no={2} label="코드를 복사해요.">
            <p className="text-xs leading-relaxed text-neutral-500">
              구글 화면에서는 ‘API 키’라고 불러요. 없으면 ‘Create API key’를 눌러 만들어요.
            </p>
          </Step>
          <Step no={3} label="이 화면으로 돌아와 붙여넣으면 바로 확인하고 저장해요.">
            {field}
          </Step>
        </ol>
      ) : (
        <>
          {!gemini && (
            <p className="text-xs leading-relaxed text-neutral-500">
              유튜브 채널 등록, 추천의 참고 영상, 새 제품 모으기에 필요해요. 없어도 추천은 돼요.{" "}
              <a
                href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                target="_blank"
                rel="noopener noreferrer"
                className="border-b border-black"
              >
                구글 클라우드
              </a>
              에서 YouTube Data API v3를 사용 설정하고, 사용자 인증 정보에서 API 키(연결 코드)를 만들어 붙여넣어 주세요.
            </p>
          )}
          {field}
        </>
      )}

      {view.last4 && (
        <button
          onClick={() => send(() => fetch(`/api/settings/keys?kind=${kind}`, { method: "DELETE" }), "코드를 지웠어요.")}
          disabled={busy}
          className="self-start text-xs text-neutral-500 hover:text-red-600 pointer-coarse:min-h-10"
        >
          연결 코드 지우기
        </button>
      )}
      {message && (
        <p role="status" className={`text-xs ${message.error ? "text-red-600" : ""}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}

// 키 등록 순서 한 칸
function Step({ no, label, children }: { no: number; label: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center bg-black text-xs text-white" aria-hidden="true">
        {no}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm leading-6">{label}</p>
        {children}
      </div>
    </li>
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

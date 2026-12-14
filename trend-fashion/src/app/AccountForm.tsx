"use client"

import { useState, type ReactNode } from "react"

export const FIELD =
  "w-full border-b border-neutral-300 bg-white py-2 text-sm outline-none placeholder:text-neutral-500 focus:border-black"
export const SUBMIT =
  "w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"

const FIELD_DARK =
  "w-full border-b border-[#ece4d6]/40 bg-transparent py-2 text-sm text-[#ece4d6] outline-none placeholder:text-[#ece4d6]/50 focus:border-[#ece4d6] " +
  // 브라우저 자동완성이 칸을 노랗게 칠하는 것을 막는다(배경색 바뀜을 아주 늦춰서 안 보이게).
  "[&:-webkit-autofill]:[transition:background-color_100000s_ease-out] [&:-webkit-autofill]:[-webkit-text-fill-color:#ece4d6] [&:-webkit-autofill]:[caret-color:#ece4d6]"
const SUBMIT_DARK =
  "w-full bg-[#ece4d6] py-3.5 text-xs font-medium tracking-wide text-[#171717] hover:bg-white disabled:bg-[#ece4d6]/20 disabled:text-[#ece4d6]/40"

type Field = { name: string; label: string; type?: string; autoComplete: string; placeholder?: string }

// 로그인·가입·관리자 정하기 화면이 함께 쓰는 칸
export default function AccountForm({
  title,
  intro,
  fields,
  button,
  url,
  children,
  dark = false,
}: {
  title: string
  intro: ReactNode
  fields: Field[]
  button: string
  url: string
  children?: ReactNode
  dark?: boolean // 로그인 화면: 시작 화면과 같은 어두운 바탕 + 크림색
}) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (fields.some((f) => f.name === "again") && values.again !== values.password) {
      setError("비밀번호가 서로 달라요.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? "처리하지 못했어요. 다시 시도해 주세요.")
      // 화면에 남은 이전 사람의 정보가 없게 처음부터 다시 연다.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/"
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const body = (
    <div className={`mx-auto flex max-w-sm flex-col gap-8 ${dark ? "relative px-5 pb-16 pt-[34dvh] text-[#ece4d6]" : "py-16"}`}>
      {dark && (
        <>
          {/* 시작 화면과 같은 사진을 위에 깔고 아래로 갈수록 바탕색에 녹인다(사진은 AI 생성: 상업 이용 약관 확인 필요) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[-1.25rem] top-0 h-[52dvh] sm:inset-x-0"
            style={{
              background: "linear-gradient(to bottom, rgba(23,23,23,.15) 0%, rgba(23,23,23,.35) 45%, #171717 100%), url(/intro-bg2.webp) 50% 18% / cover no-repeat",
            }}
          />
          <p aria-hidden="true" className="absolute left-5 top-[calc(34dvh-6.4rem)] select-none whitespace-nowrap text-[5.6rem] leading-[0.95] text-[#ece4d6]" style={{ fontFamily: "var(--font-anton), sans-serif", transform: "scaleX(0.8)", transformOrigin: "left" }}>
            STEP IN
          </p>
        </>
      )}
      <p className={`font-logo leading-none ${dark ? "absolute left-5 top-6 text-xl" : "text-3xl"}`}>TREND FASHION</p>
      <div className="relative flex flex-col gap-2">
        <h1 className={`font-semibold ${dark ? "relative text-lg" : "text-xl"}`}>{title}</h1>
        {intro && <p className={`text-sm leading-relaxed ${dark ? "text-[#ece4d6]/70" : "text-neutral-500"}`}>{intro}</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="relative flex flex-col gap-5"
      >
        {fields.map((f) => (
          <label key={f.name} className={`flex flex-col gap-1 text-xs ${dark ? "text-[#ece4d6]/70" : "text-neutral-500"}`}>
            {f.label}
            <input
              name={f.name}
              type={f.type ?? "text"}
              autoComplete={f.autoComplete}
              autoCapitalize="none"
              placeholder={f.placeholder}
              value={values[f.name] ?? ""}
              onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
              className={dark ? FIELD_DARK : `${FIELD} text-black`}
            />
          </label>
        ))}
        <button type="submit" disabled={busy || fields.some((f) => !values[f.name]?.trim())} className={dark ? SUBMIT_DARK : SUBMIT}>
          {busy ? "잠시만요..." : button}
        </button>
        {error && <p className={`text-xs ${dark ? "text-red-400" : "text-red-600"}`}>{error}</p>}
      </form>
      {dark ? <div className="relative">{children}</div> : children}
    </div>
  )
  if (!dark) return body
  // 화면 전체를 어둡게 덮는다(공용 바탕·메뉴 자리는 건드리지 않는다). 시작 화면(z-100) 바로 아래.
  return (
    <div className="fixed inset-0 z-[90] overflow-y-auto" style={{ background: "#171717" }}>
      {body}
    </div>
  )
}

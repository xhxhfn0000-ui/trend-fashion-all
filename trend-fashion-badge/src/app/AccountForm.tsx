"use client"

import { useState, type ReactNode } from "react"

export const FIELD =
  "w-full border-b border-neutral-300 bg-white py-2 text-sm outline-none placeholder:text-neutral-500 focus:border-black"
export const SUBMIT =
  "w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"

type Field = { name: string; label: string; type?: string; autoComplete: string; placeholder?: string }

// 로그인·가입·관리자 정하기 화면이 함께 쓰는 칸
export default function AccountForm({
  title,
  intro,
  fields,
  button,
  url,
  children,
}: {
  title: string
  intro: ReactNode
  fields: Field[]
  button: string
  url: string
  children?: ReactNode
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

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-8 py-16">
      <p className="font-logo text-3xl leading-none">TREND FASHION</p>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm leading-relaxed text-neutral-500">{intro}</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="flex flex-col gap-5"
      >
        {fields.map((f) => (
          <label key={f.name} className="flex flex-col gap-1 text-xs text-neutral-500">
            {f.label}
            <input
              name={f.name}
              type={f.type ?? "text"}
              autoComplete={f.autoComplete}
              autoCapitalize="none"
              placeholder={f.placeholder}
              value={values[f.name] ?? ""}
              onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
              className={`${FIELD} text-black`}
            />
          </label>
        ))}
        <button type="submit" disabled={busy || fields.some((f) => !values[f.name]?.trim())} className={SUBMIT}>
          {busy ? "잠시만요..." : button}
        </button>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </form>
      {children}
    </div>
  )
}

"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { PUBLIC_PAGES } from "@/lib/sessionCookie"

export type Me = { id: string; name: string; admin: boolean; gemini: boolean; youtube: boolean }

const Context = createContext<{ me: Me | null; reload: () => Promise<void> }>({ me: null, reload: async () => {} })
export const useMe = () => useContext(Context)

// 로그인한 사람을 확인하고, 로그인이 풀렸으면 로그인 화면으로 보낸다.
export function AccountProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const isPublic = PUBLIC_PAGES.includes(pathname)
  const [me, setMe] = useState<Me | null>(null)

  const reload = useCallback(async () => {
    const res = await fetch("/api/auth/me").catch(() => null)
    if (!res) return
    if (res.ok) {
      setMe(await res.json())
      return
    }
    if (res.status !== 401) return
    setMe(null)
    const body = await res.json().catch(() => ({}))
    router.replace(body.setup ? "/setup" : "/login")
  }, [router])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!isPublic) reload()
  }, [isPublic, pathname, reload])

  return <Context.Provider value={{ me: isPublic ? null : me, reload }}>{children}</Context.Provider>
}

// 로그아웃할 때 이 브라우저에 남은 추천 결과와 고른 것도 지운다. (같은 컴퓨터를 다른 사람이 써도 보이지 않게)
export async function logout() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => null)
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("recommend:")) localStorage.removeItem(key)
  } catch {
    // 지울 수 없으면 그대로 둔다.
  }
  // 화면에 남은 이전 사람의 정보가 없게 처음부터 다시 연다.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = "/login"
}

// 키를 등록하지 않은 계정에 보여주는 안내
export function KeyNotice() {
  const { me } = useMe()
  const pathname = usePathname()
  if (!me || me.gemini || pathname === "/settings") return null
  return (
    <p className="mb-8 border border-black px-4 py-3 text-sm">
      추천과 캡처 읽기를 쓰려면 내 Gemini API 키가 필요해요.{" "}
      <Link href="/settings" className="border-b border-black font-semibold">
        SETTINGS에서 등록하기
      </Link>
    </p>
  )
}

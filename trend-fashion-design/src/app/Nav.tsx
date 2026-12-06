"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import { useMe } from "./Account"
import { PUBLIC_PAGES } from "@/lib/sessionCookie"

const MENU = [
  { href: "/trends", label: "TREND", ko: "트렌드" },
  { href: "/closet", label: "CLOSET", ko: "내 옷장·코디" },
  { href: "/recommend", label: "RECOMMEND", ko: "추천 받기" },
  { href: "/saved", label: "SAVED", ko: "저장한 추천" },
  { href: "/inspirations", label: "REFERENCE", ko: "코디·유튜브·인스타·브랜드·구매내역" },
  { href: "/taste", label: "MY TASTE", ko: "앱이 아는 내 취향" },
]
const ADMIN = { href: "/admin", label: "ADMIN", ko: "친구 관리" }

// 왼쪽에 고정된 메뉴. 좁은 화면에서는 위쪽 막대와 펼치는 메뉴가 된다.
export default function Nav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const { me } = useMe()
  if (PUBLIC_PAGES.includes(pathname)) return null
  const menu = me?.admin ? [...MENU, ADMIN] : MENU

  return (
    <>
      <header className="sticky top-0 z-20 flex items-center justify-between bg-white px-5 py-4 lg:hidden">
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="menu"
          className="w-16 text-left text-xs tracking-wide"
        >
          {open ? "CLOSE" : "MENU"}
        </button>
        <Link href="/closet" onClick={() => setOpen(false)} className="font-logo text-xl leading-none">
          TREND FASHION
        </Link>
        <span className="w-16" />
      </header>

      <nav
        id="menu"
        aria-label="메뉴"
        className={`${open ? "fixed inset-x-0 bottom-0 top-13 z-20 flex" : "hidden"} flex-col gap-10 overflow-y-auto bg-white px-5 py-8 lg:fixed lg:inset-y-0 lg:left-0 lg:top-0 lg:flex lg:w-52 lg:px-8 lg:py-8`}
      >
        <Link href="/closet" className="hidden font-logo text-2xl leading-none lg:block">
          TREND
          <br />
          FASHION
        </Link>
        <ul className="flex flex-col gap-4 lg:gap-2.5">
          {menu.map((m) => {
            const on = pathname === m.href
            return (
              <li key={m.href}>
                <Link
                  href={m.href}
                  onClick={() => setOpen(false)}
                  aria-current={on ? "page" : undefined}
                  className="group inline-flex items-baseline gap-2 text-base lg:text-[13px]"
                >
                  <span className={`font-medium tracking-wide ${on ? "border-b border-black" : "group-hover:border-b group-hover:border-black"}`}>
                    {m.label}
                  </span>
                  <span className="text-[11px] text-neutral-500 lg:hidden lg:group-hover:inline">{m.ko}</span>
                </Link>
              </li>
            )
          })}
        </ul>
        <Link
          href="/settings"
          onClick={() => setOpen(false)}
          aria-label="설정"
          aria-current={pathname === "/settings" ? "page" : undefined}
          title="설정 · AI 연결·비밀번호"
          className={`-ml-2.5 mt-auto flex size-11 shrink-0 items-center justify-center border ${
            pathname === "/settings" ? "border-black bg-black text-white" : "border-transparent hover:border-black"
          }`}
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </Link>
      </nav>
    </>
  )
}

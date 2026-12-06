"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import AccountForm from "../AccountForm"

// 맨 처음 한 번, 관리자 아이디와 비밀번호를 정하는 화면
export default function SetupPage() {
  const [state, setState] = useState<{ setup: boolean; local: boolean } | null>(null)

  useEffect(() => {
    fetch("/api/auth/setup")
      .then((res) => res.json())
      .then(setState)
      .catch(() => {})
  }, [])

  if (!state) return null
  if (!state.setup || !state.local) {
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-4 py-16 text-sm">
        <p>
          {state.setup
            ? "관리자 비밀번호는 앱이 켜져 있는 컴퓨터에서 localhost 주소로 열어야 정할 수 있어요."
            : "관리자 계정이 이미 있어요."}
        </p>
        <Link href="/login" className="self-start border-b border-black">
          로그인
        </Link>
      </div>
    )
  }
  return (
    <AccountForm
      title="관리자 계정 정하기"
      intro="처음 한 번만 정해요. 지금까지의 옷장·구매내역·추천은 모두 이 계정의 것이 돼요."
      fields={[
        { name: "loginId", label: "아이디 (영어 소문자·숫자·_ 3~20자)", autoComplete: "username" },
        { name: "password", label: "비밀번호 (8자 이상)", type: "password", autoComplete: "new-password" },
        { name: "again", label: "비밀번호 한 번 더", type: "password", autoComplete: "new-password" },
      ]}
      button="정하고 들어가기"
      url="/api/auth/setup"
    />
  )
}

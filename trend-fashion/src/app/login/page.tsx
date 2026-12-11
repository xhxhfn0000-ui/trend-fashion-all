"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect } from "react"
import AccountForm from "../AccountForm"
import Intro from "../Intro"

export default function LoginPage() {
  const router = useRouter()

  // 관리자 계정을 아직 안 정했으면 그 화면부터 연다.
  useEffect(() => {
    let ignore = false
    fetch("/api/auth/setup")
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data.setup && data.local) router.replace("/setup")
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [router])

  return (
    <>
    <Intro />
    <AccountForm
      title="로그인"
      intro="아이디와 비밀번호를 넣으면 내 옷장과 추천을 이어서 볼 수 있어요."
      fields={[
        { name: "loginId", label: "아이디", autoComplete: "username" },
        { name: "password", label: "비밀번호", type: "password", autoComplete: "current-password" },
      ]}
      button="로그인"
      url="/api/auth/login"
      dark
    >
      <p className="text-xs text-[#ece4d6]/70">
        초대 코드를 받았나요?{" "}
        <Link href="/signup" className="border-b border-[#ece4d6] text-[#ece4d6]">
          가입하기
        </Link>
      </p>
    </AccountForm>
    </>
  )
}

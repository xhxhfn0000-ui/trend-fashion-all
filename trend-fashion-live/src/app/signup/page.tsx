"use client"

import Link from "next/link"
import AccountForm from "../AccountForm"

export default function SignupPage() {
  return (
    <AccountForm
      title="가입"
      intro="초대 코드가 있어야 가입할 수 있어요. 코드는 한 번만 쓸 수 있어요."
      fields={[
        { name: "code", label: "초대 코드", autoComplete: "off", placeholder: "XXXXX-XXXXX" },
        { name: "name", label: "이름", autoComplete: "nickname" },
        { name: "loginId", label: "아이디 (영어 소문자·숫자·_ 3~20자)", autoComplete: "username" },
        { name: "password", label: "비밀번호 (8자 이상)", type: "password", autoComplete: "new-password" },
        { name: "again", label: "비밀번호 한 번 더", type: "password", autoComplete: "new-password" },
      ]}
      button="가입하기"
      url="/api/auth/signup"
    >
      <p className="text-xs leading-relaxed text-neutral-500">
        올린 캡처와 옷 정보는 분석할 때 구글 AI(Gemini)로 보내져요. AI를 무료로 쓰면 보낸 내용을 구글이 서비스 개선에 쓸 수 있으니,
        주소·전화번호는 가리고 올려 주세요. 비밀번호를 잊으면 초대한 사람에게 초기화를 부탁해 주세요.
      </p>
      <p className="text-xs text-neutral-500">
        이미 계정이 있나요?{" "}
        <Link href="/login" className="border-b border-black text-black">
          로그인
        </Link>
      </p>
    </AccountForm>
  )
}

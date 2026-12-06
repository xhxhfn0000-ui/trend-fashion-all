import { redirect } from "next/navigation"

// 첫 화면은 옷장이에요. 저장한 코디(CORE)는 옷장 맨 위에 있어요.
export default function HomePage() {
  redirect("/closet")
}

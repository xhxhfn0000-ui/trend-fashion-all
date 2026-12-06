import { redirect } from "next/navigation"

// 구매내역은 REFERENCE의 PURCHASE 칸으로 옮겼다. 예전 주소로 와도 그곳으로 보낸다.
export default function UploadPage() {
  redirect("/inspirations?tab=purchase")
}

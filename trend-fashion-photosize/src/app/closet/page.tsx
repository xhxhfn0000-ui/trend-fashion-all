"use client"

import UserSelect from "../UserSelect"
import { useUsers } from "../useUsers"
import Wardrobe from "./Wardrobe"

export default function ClosetPage() {
  const { users, userId, setUserId } = useUsers()
  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xs">
          CLOSET <span className="ml-2 text-neutral-500">내 옷장</span>
        </h1>
        <UserSelect users={users} value={userId} onChange={setUserId} />
      </div>
      <Wardrobe userId={userId} />
    </div>
  )
}

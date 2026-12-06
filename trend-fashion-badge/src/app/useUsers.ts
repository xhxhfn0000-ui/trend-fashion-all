"use client"

import { useEffect, useState } from "react"

export type UserOption = { id: string; email: string; name: string | null }

// 사용자 목록. 처음에는 첫 번째 사용자를 고른다.
export function useUsers() {
  const [users, setUsers] = useState<UserOption[]>([])
  const [userId, setUserId] = useState("")
  useEffect(() => {
    let ignore = false
    fetch("/api/users")
      .then((res) => res.json())
      .then((data) => {
        if (ignore) return
        setUsers(data.users ?? [])
        if (data.users?.[0]) setUserId(data.users[0].id)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [])
  return { users, userId, setUserId }
}

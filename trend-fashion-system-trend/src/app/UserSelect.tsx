"use client"

import type { UserOption } from "./useUsers"

// 사용자가 한 명이면 고를 것이 없으므로 보여주지 않는다.
export default function UserSelect({
  users,
  value,
  onChange,
}: {
  users: UserOption[]
  value: string
  onChange: (id: string) => void
}) {
  if (users.length < 2) return null
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="사용자"
      className="self-start border-b border-neutral-300 bg-white py-1 text-xs"
    >
      {users.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name ?? u.email}
        </option>
      ))}
    </select>
  )
}

"use client"

import { useState } from "react"

// 옷 사진 한 칸(3:4). 가로나 세로로 긴 사진(신발·바지 등)은 잘리지 않게 전체를 보여주고, 사진이 없으면 이름을 보여준다.
export default function ClothPhoto({ url, name }: { url: string | null; name: string }) {
  const [whole, setWhole] = useState(false)
  const [missing, setMissing] = useState(false) // 삭제한 옷이면 사진이 없다
  return (
    <span className="block aspect-[3/4] w-full overflow-hidden bg-neutral-100">
      {url && !missing ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={name}
          onLoad={(e) => {
            const ratio = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight
            setWhole(ratio > 0.95 || ratio < 0.66)
          }}
          onError={() => setMissing(true)}
          className={`h-full w-full ${whole ? "object-contain p-[6%] mix-blend-multiply" : "object-cover"}`}
        />
      ) : (
        <span className="flex h-full items-center justify-center px-5 text-center text-[11px] leading-relaxed text-neutral-500">
          {name}
        </span>
      )}
    </span>
  )
}

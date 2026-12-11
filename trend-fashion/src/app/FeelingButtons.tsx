"use client"

export type Feeling = "like" | "favorite" | "dislike"

const FEELINGS: { key: Feeling; label: string }[] = [
  { key: "favorite", label: "★ 정말 좋아해요" },
  { key: "like", label: "보통" },
  { key: "dislike", label: "싫어해요" },
]

// withDislike=false 이면 '싫어해요'를 숨긴다(옷장 저장 막대처럼 좁은 곳).
export default function FeelingButtons({ value, onChange, withDislike = true }: { value: Feeling; onChange: (v: Feeling) => void; withDislike?: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {FEELINGS.filter((f) => withDislike || f.key !== "dislike").map((f) => (
        <button
          key={f.key}
          onClick={() => onChange(f.key)}
          aria-pressed={value === f.key}
          className={`text-xs pointer-coarse:min-h-10 pointer-coarse:min-w-10 ${
            value === f.key ? "font-semibold" : "text-neutral-500 hover:text-black"
          }`}
        >
          <span className={`pb-0.5 ${value === f.key ? "border-b border-black" : ""}`}>{f.label}</span>
        </button>
      ))}
    </div>
  )
}

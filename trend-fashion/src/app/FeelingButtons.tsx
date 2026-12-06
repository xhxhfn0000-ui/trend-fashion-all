"use client"

export type Feeling = "like" | "favorite" | "dislike"

const FEELINGS: { key: Feeling; label: string }[] = [
  { key: "like", label: "좋아해요" },
  { key: "favorite", label: "★ 정말 좋아해요" },
  { key: "dislike", label: "싫어해요" },
]

export default function FeelingButtons({ value, onChange }: { value: Feeling; onChange: (v: Feeling) => void }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {FEELINGS.map((f) => (
        <button
          key={f.key}
          onClick={() => onChange(f.key)}
          aria-pressed={value === f.key}
          className={`pb-0.5 text-xs ${
            value === f.key ? "border-b border-black font-semibold" : "text-neutral-400 hover:text-black"
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  )
}

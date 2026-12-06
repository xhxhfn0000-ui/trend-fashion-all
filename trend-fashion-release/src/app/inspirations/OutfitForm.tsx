"use client"

import { useEffect, useRef, useState } from "react"
import DropZone from "./DropZone"
import FeelingButtons, { type Feeling } from "../FeelingButtons"
import { MAX_NOTE_LENGTH, MAX_OUTFIT_PHOTOS, photoLabel } from "@/lib/outfitTypes"
import { shrinkImages } from "../shrinkImages"

type Photo = { key: number; file: File; url: string; owned: boolean }

// 캡처한 사진 + 설명으로 코디를 등록하는 칸. 사진에는 순서대로 A, B, C… 이름이 붙는다.
export default function OutfitForm({ userId, onSaved }: { userId: string; onSaved: () => Promise<void> }) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [note, setNote] = useState("")
  const [feeling, setFeeling] = useState<Feeling>("like")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextKey = useRef(0)
  const photosRef = useRef<Photo[]>([])

  useEffect(() => {
    photosRef.current = photos
  }, [photos])
  // 화면을 떠날 때 미리보기 주소를 정리한다.
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  function addFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"))
    if (images.length === 0) return
    const room = MAX_OUTFIT_PHOTOS - photos.length
    setError(images.length > room ? `사진은 ${MAX_OUTFIT_PHOTOS}장까지 올릴 수 있어요.` : null)
    const added = images.slice(0, room).map((file) => ({
      key: nextKey.current++,
      file,
      url: URL.createObjectURL(file),
      owned: false,
    }))
    setPhotos([...photos, ...added])
  }

  function removePhoto(photo: Photo) {
    URL.revokeObjectURL(photo.url)
    setPhotos(photos.filter((p) => p !== photo))
  }

  async function submit() {
    if (photos.length === 0 || !userId) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append("userId", userId)
      form.append("note", note)
      form.append("favorite", feeling === "favorite" ? "1" : "0")
      form.append("disliked", feeling === "dislike" ? "1" : "0")
      const images = await shrinkImages(photos.map((p) => p.file))
      photos.forEach((p, i) => {
        form.append("images", images[i])
        form.append("owned", p.owned ? "1" : "0")
      })
      const res = await fetch("/api/inspirations/outfit", { method: "POST", body: form })
      const data = await res.json()
      if (data.error) {
        setError(data.error)
        return
      }
      photos.forEach((p) => URL.revokeObjectURL(p.url))
      setPhotos([])
      setNote("")
      setFeeling("like")
      await onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      onPaste={(e) => {
        const files = Array.from(e.clipboardData.files)
        if (files.length > 0) {
          e.preventDefault()
          addFiles(files)
        }
      }}
      className="flex flex-col gap-5"
    >
      {photos.length < MAX_OUTFIT_PHOTOS && (
        <DropZone
          label="코디 캡처 올리기"
          dragHint="끌어다 놓기 · 글 칸에 Ctrl+V"
          hint={`최대 ${MAX_OUTFIT_PHOTOS}장`}
          disabled={busy}
          compact={photos.length > 0}
          onFiles={addFiles}
        />
      )}

      {photos.length > 0 && (
        <ul className="grid grid-cols-3 gap-3">
          {photos.map((p, i) => (
            <li key={p.key} className="flex flex-col gap-1.5">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={`사진 ${photoLabel(i)}`} className="aspect-[3/4] w-full bg-neutral-100 object-cover" />
                <span className="absolute left-1.5 top-1.5 bg-black px-1.5 py-0.5 text-[10px] text-white">
                  {photoLabel(i)}
                </span>
                <button
                  onClick={() => removePhoto(p)}
                  disabled={busy}
                  aria-label={`사진 ${photoLabel(i)} 빼기`}
                  className="absolute right-0 top-0 bg-white/80 px-2 py-0.5 text-xs hover:bg-white"
                >
                  ✕
                </button>
              </div>
              <button
                onClick={() => setPhotos(photos.map((x) => (x === p ? { ...x, owned: !x.owned } : x)))}
                disabled={busy}
                aria-pressed={p.owned}
                className={`self-start text-[11px] ${p.owned ? "border-b border-black" : "text-neutral-500 hover:text-black"}`}
              >
                {p.owned ? "가지고 있는 옷" : "갖고 싶은 옷"}
              </button>
            </li>
          ))}
        </ul>
      )}

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={MAX_NOTE_LENGTH}
        rows={3}
        aria-label="코디 설명"
        placeholder={"A를 상의로, B를 하의로 입는 코디를 좋아해\n정말 좋아하는 코디야"}
        className="border-b border-neutral-300 py-1.5 text-sm outline-none placeholder:text-neutral-500 focus:border-black"
      />
      <FeelingButtons value={feeling} onChange={setFeeling} />
      <button
        onClick={submit}
        disabled={photos.length === 0 || !userId || busy}
        className="w-full bg-black py-3.5 text-xs font-medium tracking-wide text-white hover:bg-neutral-700 disabled:bg-neutral-200 disabled:text-neutral-400"
      >
        {busy ? "분석 중..." : photos.length === 0 ? "사진을 먼저 올려 주세요" : "등록"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </section>
  )
}

// 올리기 전에 사진 크기를 줄인다.
// 배포한 서버(Vercel)는 한 번에 4.5MB까지만 받는다. 작은 사진은 그대로 보낸다.

const LIMIT = 4 * 1024 * 1024 // 글 칸 등을 위해 조금 남겨 둔다

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))

async function shrinkOne(file: File, budget: number): Promise<File> {
  if (file.size <= budget) return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  try {
    const canvas = document.createElement("canvas")
    // 캡처의 글자를 읽을 수 있도록, 화질을 먼저 조금 낮추고 그래도 크면 크기를 줄인다.
    for (let scale = 1; scale > 0.15; scale *= 0.8) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext("2d")
      if (!context) return file
      context.fillStyle = "white"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await toJpeg(canvas, 0.88)
      if (blob && blob.size <= budget) return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" })
    }
    return file
  } finally {
    bitmap.close()
  }
}

// 함께 보내는 사진들의 합이 한도를 넘지 않게 줄인다.
export async function shrinkImages(files: File[]): Promise<File[]> {
  if (files.reduce((sum, f) => sum + f.size, 0) <= LIMIT) return files
  const budget = Math.floor(LIMIT / files.length)
  return Promise.all(files.map((f) => shrinkOne(f, budget)))
}

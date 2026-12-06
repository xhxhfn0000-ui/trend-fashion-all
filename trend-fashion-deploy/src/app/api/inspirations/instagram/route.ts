import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { summarizeImages } from '@/lib/inspiration'
import { GeminiError } from '@/lib/gemini'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

const SUPPORTED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const MAX_IMAGES = 6
const MAX_BYTES = 10 * 1024 * 1024

// 인스타 계정 등록: 계정 이름 + 게시물/피드 스크린샷 여러 장 → 스타일 분석 → 저장
async function handlePOST(request: NextRequest) {
  const form = await request.formData()
  const userId = form.get('userId')
  const name = form.get('name')
  const files = form.getAll('images').filter((f): f is File => f instanceof File)

  if (typeof userId !== 'string' || typeof name !== 'string' || !name.trim() || files.length === 0) {
    return Response.json({ error: '계정 이름과 스크린샷을 입력해 주세요.' }, { status: 400 })
  }
  if (files.length > MAX_IMAGES) {
    return Response.json({ error: `스크린샷은 한 번에 ${MAX_IMAGES}장까지 올릴 수 있어요.` }, { status: 400 })
  }
  for (const f of files) {
    if (!SUPPORTED.includes(f.type)) {
      return Response.json({ error: 'jpg, png, gif, webp 이미지만 올릴 수 있어요.' }, { status: 400 })
    }
    if (f.size > MAX_BYTES) {
      return Response.json({ error: '이미지는 한 장당 10MB 이하여야 해요.' }, { status: 413 })
    }
  }

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) return Response.json({ error: '존재하지 않는 userId예요.' }, { status: 404 })

  try {
    const images = await Promise.all(
      files.map(async (f) => ({
        base64: Buffer.from(await f.arrayBuffer()).toString('base64'),
        mediaType: f.type,
      }))
    )
    const { summary, keywords } = await summarizeImages(name.trim(), images)
    const saved = await prisma.inspiration.create({
      data: {
        userId,
        kind: 'instagram',
        name: name.trim(),
        summary,
        keywords: keywords.join(','),
      },
    })
    return Response.json({ inspiration: saved })
  } catch (error) {
    if (error instanceof GeminiError && (error.status === 429 || error.status === 503)) {
      return Response.json(
        { error: 'AI 사용 한도에 도달했거나 서버가 혼잡해요. 잠시 후 다시 시도해 주세요.' },
        { status: error.status }
      )
    }
    return Response.json({ error: (error as Error).message }, { status: 500 })
  }
}

export const POST = withUser(handlePOST)

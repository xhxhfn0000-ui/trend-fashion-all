import { type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { loadBrands, syncBrand, toWebsite } from '@/lib/brands'
import { MAX_BRAND_COMMENT, brandKey } from '@/lib/brandTypes'
import { withUser } from '@/lib/withUser'

// AI나 다른 사이트를 부르는 일이 오래 걸릴 수 있다. (Vercel 무료 요금제 최대 300초)
export const maxDuration = 300

const MAX_NAME = 40
const bad = (error: string, status = 400) => Response.json({ error }, { status })
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

// 저장한 브랜드와, 유튜브에서 모은 제품에 나온 브랜드
async function handleGET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return bad('userId is required')
  return Response.json(await loadBrands(userId))
}

// 브랜드를 저장하고 제품을 모은다.
async function handlePOST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = text(body?.userId)
  const name = text(body?.name)
  if (!userId || !brandKey(name)) return bad('브랜드 이름을 입력해 주세요.')
  if (name.length > MAX_NAME) return bad(`브랜드 이름은 ${MAX_NAME}자까지 쓸 수 있어요.`)
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) return bad('존재하지 않는 userId예요.', 404)
  let websiteUrl: string | null = null
  try {
    if (text(body?.websiteUrl)) websiteUrl = toWebsite(text(body?.websiteUrl))
  } catch (error) {
    return bad((error as Error).message)
  }

  const all = await prisma.brand.findMany({ include: { savedBy: { where: { userId } } } })
  const same = all.find((b) => brandKey(b.name) === brandKey(name))
  if (same && same.savedBy.length > 0) return bad(`이미 저장한 브랜드예요: ${same.name}`, 409)
  const brand = same
    ? await prisma.brand.update({ where: { id: same.id }, data: websiteUrl && !same.websiteUrl ? { websiteUrl } : {} })
    : await prisma.brand.create({ data: { name, styleTags: '', websiteUrl } })
  await prisma.savedBrand.create({ data: { userId, brandId: brand.id } })
  // collect: false면 저장만 한다. (추천 상품에서 바로 저장할 때. 제품은 REFERENCE에서 다시 모을 수 있다)
  if (body?.collect !== false) await syncBrand(brand.id, { youtube: true, gender: body?.gender === 'women' ? 'women' : 'men' })
  return Response.json({ id: brand.id })
}

// 코멘트를 쓰거나(comment), 홈페이지 주소를 바꾸거나(websiteUrl), 제품을 다시 모은다.
async function handlePATCH(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const userId = text(body?.userId)
  const id = text(body?.id)
  const saved = await prisma.savedBrand.findFirst({ where: { userId, brandId: id } })
  if (!saved) return bad('저장한 브랜드가 아니에요.', 404)
  if (typeof body?.comment === 'string') {
    const comment = text(body.comment).slice(0, MAX_BRAND_COMMENT) || null
    await prisma.savedBrand.update({ where: { id: saved.id }, data: { comment } })
    return Response.json({ id })
  }
  if (typeof body?.websiteUrl === 'string') {
    if ((await prisma.savedBrand.count({ where: { brandId: id } })) > 1) {
      return bad('다른 사람도 저장한 브랜드라 홈페이지 주소를 바꿀 수 없어요.', 409)
    }
    let websiteUrl: string | null = null
    try {
      if (text(body.websiteUrl)) websiteUrl = toWebsite(text(body.websiteUrl))
    } catch (error) {
      return bad((error as Error).message)
    }
    await prisma.$transaction([
      prisma.brandProduct.deleteMany({ where: { brandId: id } }),
      prisma.brand.update({ where: { id }, data: { websiteUrl } }),
    ])
  }
  await syncBrand(id, { youtube: true, gender: body?.gender === 'women' ? 'women' : 'men' })
  return Response.json({ id })
}

async function handleDELETE(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  const id = request.nextUrl.searchParams.get('id')
  if (!userId || !id) return bad('userId, id are required')
  await prisma.savedBrand.deleteMany({ where: { userId, brandId: id } })
  // 아무도 저장하지 않은 브랜드는 읽어 둔 제품과 함께 지운다.
  await prisma.brand.deleteMany({ where: { id, savedBy: { none: {} } } })
  return Response.json({ ok: true })
}

export const GET = withUser(handleGET)
export const POST = withUser(handlePOST)
export const PATCH = withUser(handlePATCH)
export const DELETE = withUser(handleDELETE)

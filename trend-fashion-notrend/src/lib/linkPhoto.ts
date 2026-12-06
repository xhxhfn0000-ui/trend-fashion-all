import dns from 'node:dns'
import https from 'node:https'
import net from 'node:net'
import { normalizePhoto } from '@/lib/purchasePhoto'
import { robotsAllow } from '@/lib/robots'

const TIMEOUT_MS = 8_000
const MAX_REDIRECTS = 4
const MAX_ROBOTS = 500 * 1024
const MAX_HTML = 2 * 1024 * 1024
const MAX_IMAGE = 8 * 1024 * 1024

// 붙여넣은 글에서 첫 번째 주소를 찾는다. (앱의 "공유하기"는 상품명과 주소를 함께 복사한다)
export function findUrl(text: string): string | null {
  const found = text.match(/https?:\/\/[^\s<>"']+/i)?.[0]
  if (!found || found.length > 2000) return null
  try {
    return new URL(found).href
  } catch {
    return null
  }
}

const privateNets = new net.BlockList()
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  privateNets.addSubnet(ip, bits, 'ipv4')
}

// 주소가 내 컴퓨터나 집 안 네트워크를 가리키면 연결하지 않는다. IPv4 공개 주소만 쓴다.
const publicLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { family: 4 }, (err, address) => {
    if (!err && privateNets.check(address, 'ipv4')) err = new Error('허용되지 않는 주소예요.')
    if (err) return callback(err, '', 4)
    if (options.all) callback(null, [{ address, family: 4 }])
    else callback(null, address, 4)
  })
}

const robotsCache = new Map<string, { text: string; at: number }>() // 한 곳을 여러 번 읽을 때 규칙을 다시 받지 않는다
const ROBOTS_MS = 10 * 60_000

class HttpError extends Error {
  constructor(public status: number) {
    super(`응답 ${status}`)
  }
}

// 쇼핑몰이 프로그램의 접근을 막아 두었으면(robots.txt) 읽지 않는다. 확인할 수 없을 때도 읽지 않는다.
async function checkAllowed(url: URL): Promise<void> {
  let robots: string
  const cached = robotsCache.get(url.host)
  if (cached && Date.now() - cached.at < ROBOTS_MS) robots = cached.text
  else try {
    const { data } = await download(new URL('/robots.txt', url), MAX_ROBOTS, {
      accept: 'text/plain',
      truncate: true,
      skipRobots: true,
    })
    robots = data.toString('utf8')
    robotsCache.set(url.host, { text: robots, at: Date.now() })
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 410)) {
      robotsCache.set(url.host, { text: '', at: Date.now() })
      return // 규칙이 없는 곳
    }
    throw new Error('접근 규칙을 확인하지 못했어요.')
  }
  if (!robotsAllow(robots, url.pathname + url.search)) throw new Error('쇼핑몰이 자동 접근을 막아 두었어요.')
}

async function download(
  url: URL,
  maxBytes: number,
  options: { accept: string; truncate?: boolean; redirects?: number; skipRobots?: boolean }
): Promise<{ data: Buffer; url: URL }> {
  const { accept, truncate = false, redirects = MAX_REDIRECTS } = options
  if (url.protocol !== 'https:' || net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) {
    throw new Error('허용되지 않는 주소예요.')
  }
  // 다른 쇼핑몰로 넘어갈 때마다 그곳의 규칙을 다시 확인한다.
  if (!options.skipRobots) await checkAllowed(url)
  const result = await new Promise<{ data: Buffer } | { location: string }>((resolve, reject) => {
    const req = https.get(
      url,
      {
        lookup: publicLookup,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-preview)', Accept: accept, 'Accept-Encoding': 'identity' },
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy()
          return resolve({ location: res.headers.location })
        }
        if (status !== 200) {
          res.destroy()
          return reject(new HttpError(status))
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size <= maxBytes) return void chunks.push(chunk)
          if (truncate) resolve({ data: Buffer.concat(chunks) })
          else reject(new Error('파일이 너무 커요.'))
          res.destroy()
        })
        res.on('end', () => resolve({ data: Buffer.concat(chunks) }))
        res.on('error', reject)
      }
    )
    req.on('error', reject)
  })
  if ('data' in result) return { data: result.data, url }
  if (redirects === 0) throw new Error('주소가 너무 여러 번 바뀌어요.')
  return download(new URL(result.location, url), maxBytes, { ...options, redirects: redirects - 1 })
}

// 누구나 볼 수 있는 화면 하나를 읽는다. 자동 접속을 막아 둔 곳이면 오류.
export async function fetchPublicPage(page: URL, accept = 'text/html'): Promise<{ text: string; url: URL }> {
  const { data, url } = await download(page, MAX_HTML, { accept, truncate: true })
  return { text: data.toString('utf8'), url }
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x2F;/gi, '/').replace(/&#39;/g, "'")

// <meta property="og:image" content="..."> 속성 순서가 바뀌어 있어도 찾는다.
function findOgImage(html: string): string | null {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/(?:property|name)\s*=\s*["']og:image(?::secure_url|:url)?["']/i.test(tag)) continue
    const content = tag.match(/content\s*=\s*(?:"([^"]+)"|'([^']+)')/i)
    if (content) return decode(content[1] ?? content[2])
  }
  return null
}

async function fetchOgImage(page: URL): Promise<string | null> {
  const { data, url } = await download(page, MAX_HTML, { accept: 'text/html', truncate: true })
  const image = findOgImage(data.toString('utf8'))
  return image ? new URL(image, url).href : null
}

// 상품 페이지가 공유용으로 내놓은 대표 사진(og:image)을 가져온다. 막아둔 쇼핑몰이면 null.
export async function fetchLinkPhoto(productUrl: string): Promise<Buffer | null> {
  try {
    const page = new URL(productUrl)
    const [image, shopImage] = await Promise.all([
      fetchOgImage(page),
      fetchOgImage(new URL('/', page)).catch(() => null),
    ])
    // 첫 화면과 똑같은 그림이면 상품 사진이 아니라 쇼핑몰 로고다. (예: 29CM)
    if (!image || image === shopImage) return null
    const imageUrl = new URL(image)
    if (imageUrl.protocol === 'http:') imageUrl.protocol = 'https:'
    const { data } = await download(imageUrl, MAX_IMAGE, { accept: 'image/*' })
    return await normalizePhoto(data)
  } catch (error) {
    console.warn('상품 대표 사진을 가져오지 못했어요:', (error as Error).message)
    return null
  }
}

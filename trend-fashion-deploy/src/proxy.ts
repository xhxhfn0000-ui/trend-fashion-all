import { NextResponse, type NextRequest } from 'next/server'
import { PUBLIC_PAGES, SESSION_COOKIE } from '@/lib/sessionCookie'

// 로그인하지 않은 사람을 로그인 화면으로 보낸다. 진짜 확인은 API마다 withUser가 한다.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith('/api/')

  // 다른 사이트가 몰래 보낸 요청을 막는다.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const origin = request.headers.get('origin')
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
    let same = true
    if (origin) {
      try {
        same = new URL(origin).host === host
      } catch {
        same = false
      }
    }
    if (!same) return NextResponse.json({ error: '허용되지 않는 요청이에요.' }, { status: 403 })
  }

  const signedIn = request.cookies.has(SESSION_COOKIE)
  if (!signedIn && !pathname.startsWith('/api/auth/') && !pathname.startsWith('/api/cron/') && !PUBLIC_PAGES.includes(pathname)) {
    return isApi
      ? NextResponse.json({ error: '로그인이 필요해요.' }, { status: 401 })
      : NextResponse.redirect(new URL('/login', request.url))
  }

  const res = NextResponse.next()
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (isApi && !res.headers.has('Cache-Control') && !/\/(photo|covers)$/.test(pathname)) res.headers.set('Cache-Control', 'no-store')
  return res
}

export const config = { matcher: ['/((?!_next/|favicon.ico).*)'] }

import { type NextRequest } from 'next/server'
import { endSession } from '@/lib/account'

export async function POST(request: NextRequest) {
  return endSession(request)
}

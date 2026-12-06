import { apiKey as keyFor } from '@/lib/apiKeys'

// Gemini 공용 호출. 모델이 혼잡(503)하거나 한도를 넘었거나(429) 없어졌으면(404) 다음 모델로 넘어간다.
// 앞에서부터 시도한다. 새 flash 모델은 수요가 몰려 응답이 불안정한 경우가 많아 lite를 먼저 쓴다.
// GEMINI_MODEL 환경변수로 맨 앞 모델을 바꿀 수 있다.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'
const FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
]

const failedAt = new Map<string, number>() // 모델별 마지막 실패 시각

// 호출 실패. 429(무료 한도 초과)·503(혼잡)은 호출자가 따로 안내할 수 있게 status를 보존한다.
export class GeminiError extends Error {
  constructor(public status: number) {
    super(`Gemini API error ${status}`)
  }
}

// 화면에 그대로 보여줘도 되는 안내. 그 밖의 오류 문장은 로그에만 남긴다.
export class ShownError extends Error {}

export type GeminiPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }
  // 공개 유튜브 영상 주소. 앞부분만, 낮은 프레임으로 보게 해서 사용량을 줄인다.
  | {
      fileData: { fileUri: string; mimeType: string }
      videoMetadata?: { startOffset?: string; endOffset?: string; fps?: number }
    }

// AI 답에서 목록을 꺼낸다. {"키": [...]} 대신 [...]만 보내는 경우도 받아 준다. 읽을 수 없으면 오류.
export function parseJsonList(answer: string | undefined, key: string): Record<string, unknown>[] {
  const text = (answer ?? '').replace(/^\s*```(?:json)?|```\s*$/g, '').trim()
  const parsed: unknown = JSON.parse(text)
  const rows = Array.isArray(parsed) ? parsed : (parsed as Record<string, unknown> | null)?.[key]
  if (!Array.isArray(rows)) throw new Error('AI 답에 목록이 없어요.')
  return rows.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
}

// parts를 보내고 JSON 문자열(응답 텍스트)을 돌려준다.
export async function geminiGenerateJson(
  parts: GeminiPart[],
  options: { timeoutMs?: number; maxModels?: number; schema?: object } = {} // schema: 답의 모양을 정해 깨진 JSON이 오지 않게 한다
): Promise<string | undefined> {
  const { timeoutMs = 12_000, maxModels = Infinity } = options
  const apiKey = keyFor('gemini') // 지금 요청한 사람의 키

  const primary = process.env.GEMINI_MODEL || DEFAULT_MODEL
  const body = JSON.stringify({
    contents: [{ parts }],
    generationConfig: { responseMimeType: 'application/json', ...(options.schema && { responseSchema: options.schema }) },
  })

  // 최근 5분 안에 실패한 모델은 뒤로 미뤄서, 혼잡한 모델을 매번 기다리지 않게 한다.
  const now = Date.now()
  const candidates = [primary, ...FALLBACK_MODELS.filter((m) => m !== primary)]
  const isCooling = (m: string) => now - (failedAt.get(m) ?? 0) < 5 * 60_000
  const ordered = [...candidates.filter((m) => !isCooling(m)), ...candidates.filter(isCooling)]

  let res!: Response
  for (const model of ordered.slice(0, maxModels)) {
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body,
          signal: AbortSignal.timeout(timeoutMs), // 응답이 안 오면 다음 모델로
        }
      )
    } catch {
      console.warn(`Gemini ${model} -> 시간 초과, 다음 모델 시도`)
      failedAt.set(model, Date.now())
      res = new Response(null, { status: 503 })
      continue
    }
    // 429(분당 한도)는 모델마다 따로 세므로 다음 모델로 넘어간다.
    if (![503, 404, 429].includes(res.status)) break
    failedAt.set(model, Date.now())
    console.warn(`Gemini ${model} -> ${res.status}, 다음 모델 시도`)
  }

  if (!res.ok) {
    const detail = await res.text()
    console.error('Gemini API error', res.status, detail.slice(0, 500))
    if (res.status === 403 || (res.status === 400 && /API[ _]?key/i.test(detail))) {
      throw new ShownError('AI 연결 코드를 쓸 수 없어요. 메뉴 아래 톱니바퀴(설정)에서 확인해 주세요.')
    }
    throw new GeminiError(res.status)
  }

  const data = await res.json()
  return data?.candidates?.[0]?.content?.parts?.[0]?.text
}

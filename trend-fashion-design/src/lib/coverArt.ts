import sharp from 'sharp'

// CORE 표지: 천을 뒤집어쓴 사람이 스튜디오에 서 있는 사진 같은 그림을 컴퓨터로 직접 그린다.
// (AI나 다른 사람의 사진을 쓰지 않는다) 같은 seed면 같은 그림, seed가 다르면 자세·빛·주름·배경이 모두 달라진다.

type RGB = [number, number, number]

const WIDTH = 600
const HEIGHT = 900
const SCALE = 1.2 // 크게 그린 뒤 줄여서 가장자리를 부드럽게
const ROWS_PER_TURN = 6 // 그리는 동안 다른 요청이 멈추지 않게 나눠서 그린다

function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

type Vec = [number, number, number]

function capsule(x: number, y: number, z: number, a: Vec, b: Vec, ra: number, rb: number) {
  const bx = b[0] - a[0]
  const by = b[1] - a[1]
  const bz = b[2] - a[2]
  const px = x - a[0]
  const py = y - a[1]
  const pz = z - a[2]
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)))
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t)
}

function ellipsoid(x: number, y: number, z: number, a: number, b: number, c: number) {
  const k0 = Math.hypot(x / a, y / b, z / c)
  const k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c))
  return k1 === 0 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1
}

const normalize = (v: Vec): Vec => {
  const n = Math.hypot(...v)
  return [v[0] / n, v[1] / n, v[2] / n]
}

// 배경·천·빛의 분위기
const MOODS: { bg: RGB; cloth: RGB; key: number; rim: number; satin: number }[] = [
  { bg: [0.008, 0.008, 0.01], cloth: [0.8, 0.78, 0.73], key: 1.2, rim: 0.5, satin: 0.5 },
  { bg: [0.07, 0.07, 0.078], cloth: [0.045, 0.045, 0.05], key: 1.5, rim: 1.2, satin: 0.35 },
  { bg: [0.62, 0.62, 0.61], cloth: [0.02, 0.02, 0.022], key: 1.3, rim: 0.5, satin: 0.25 },
  { bg: [0.3, 0.3, 0.31], cloth: [0.5, 0.5, 0.5], key: 1.15, rim: 0.4, satin: 0.3 },
  { bg: [0.006, 0.006, 0.008], cloth: [0.07, 0.07, 0.08], key: 2.1, rim: 1.8, satin: 0.9 },
  { bg: [0.15, 0.15, 0.16], cloth: [0.28, 0.28, 0.285], key: 1.3, rim: 0.8, satin: 0.3 },
]

// tint: 코디의 겉옷 색. 절반쯤은 이 색의 천으로 그린다.
export async function drawCover(seed: number, tint: RGB | null): Promise<Buffer> {
  const rand = random(seed)
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)]
  const between = (a: number, b: number) => a + (b - a) * rand()

  const P = new Float32Array(4096)
  for (let i = 0; i < P.length; i++) P[i] = rand()
  const hash = (x: number, y: number, z: number) =>
    P[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 4095]
  const noise = (x: number, y: number, z: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const zi = Math.floor(z)
    const fade = (t: number) => t * t * (3 - 2 * t)
    const u = fade(x - xi)
    const v = fade(y - yi)
    const w = fade(z - zi)
    const mix = (a: number, b: number, t: number) => a + (b - a) * t
    const layer = (k: number) =>
      mix(
        mix(hash(xi, yi, k), hash(xi + 1, yi, k), u),
        mix(hash(xi, yi + 1, k), hash(xi + 1, yi + 1, k), u),
        v
      )
    return mix(layer(zi), layer(zi + 1), w)
  }

  const pose = pick(['veil', 'hood', 'lean'])
  const mood = pick(MOODS)
  const cloth: RGB = tint && rand() < 0.55 ? tint : mood.cloth
  const yaw = between(-1.1, 1.1)
  const headX = between(-0.1, 0.1)
  const headZ = between(0.02, 0.2)
  const lean = pose === 'lean' ? between(-0.35, 0.35) : between(-0.08, 0.08)
  const foldCount = between(5, 10)
  const foldY = between(0.4, 1)
  const foldDepth = between(0.05, 0.085)
  const warp = between(0.35, 0.9)
  const twist = between(-1.3, 1.3)
  const arm = between(0.1, 0.5)
  const side = rand() < 0.5 ? -1 : 1
  const hem = (pose === 'hood' ? 0.3 : pose === 'lean' ? 0.36 : 0.5) + 0.12
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const shot = pick(['bust', 'half', 'half', 'long'])
  const zoom = shot === 'bust' ? 0.31 : shot === 'half' ? 0.42 : 0.54
  const camX = between(-0.1, 0.1)
  const camY = shot === 'bust' ? 0.42 : shot === 'half' ? 0.2 : 0
  const camZ = 3.1
  const light = normalize([side * 0.75, between(0.45, 0.85), between(0.35, 0.7)])
  const rimLight = normalize([-side * 0.8, 0.3, -0.5])

  // 천 아래 사람의 모양까지의 거리
  const body = (x0: number, y: number, z0: number) => {
    const lx = x0 - lean * (y + 0.6) * 0.6
    const x = lx * cos + z0 * sin
    const z = -lx * sin + z0 * cos
    let d = ellipsoid(x - headX, y - 0.66, z - headZ, 0.155, 0.205, 0.185)
    d = smin(d, capsule(x, y, z, [headX, 0.55, headZ * 0.7], [0, 0.28, 0], 0.09, 0.12), 0.12)
    d = smin(d, capsule(x, y, z, [-0.25, 0.26, 0], [0.25, 0.26, 0], 0.115, 0.115), 0.16)
    d = smin(d, capsule(x, y, z, [0, 0.2, 0], [0, -2.6, 0], 0.22, hem), 0.22)
    d = smin(d, capsule(x, y, z, [-0.3, 0.22, 0], [-0.35, -0.42, arm * 0.5], 0.105, 0.1), 0.18)
    return smin(d, capsule(x, y, z, [0.3, 0.22, 0], [0.32, -0.4, arm], 0.105, 0.1), 0.18)
  }
  // 천의 주름
  const folds = (x0: number, y: number, z0: number) => {
    const lx = x0 - lean * (y + 0.6) * 0.6
    const x = lx * cos + z0 * sin
    const z = -lx * sin + z0 * cos
    const wx = noise(x * 2.1 + 7, y * 1.6, z * 2.1) - 0.5
    const wy = noise(x * 1.7, y * 1.3 + 11, z * 1.7) - 0.5
    const around = Math.atan2(x, z + 0.0001)
    const strength = Math.min(1, Math.max(0.12, (0.98 - y) * 1.1))
    const u = around * foldCount * 0.5 + twist * y + wx * warp * 5
    const n1 = noise(u * 1.1, y * foldY + wy * 2.2, 3.1)
    const n2 = noise(u * 2.3 + 9, y * foldY * 1.7 + wx * 3, 8.7)
    const r1 = 1 - Math.sqrt((2 * n1 - 1) ** 2 + 0.012)
    const r2 = 1 - Math.sqrt((2 * n2 - 1) ** 2 + 0.03)
    return (r1 * r1 * 1.1 + r2 * 0.45 + noise(x * 9, y * 5, z * 9) * 0.12) * foldDepth * strength
  }
  const map = (x: number, y: number, z: number) => {
    const d = body(x, y, z)
    return d > 0.22 ? d - 0.1 : d - folds(x, y, z)
  }

  const w = Math.round(WIDTH * SCALE)
  const h = Math.round(HEIGHT * SCALE)
  const out = Buffer.alloc(w * h * 3)
  for (let j = 0; j < h; j++) {
    if (j % ROWS_PER_TURN === 0) await new Promise((resolve) => setImmediate(resolve))
    for (let i = 0; i < w; i++) {
      const u = ((i + 0.5) / w - 0.5) * 2 * (w / h)
      const v = -((j + 0.5) / h - 0.5) * 2
      const len = Math.hypot(u * zoom, v * zoom, 1)
      const dx = (u * zoom) / len
      const dy = (v * zoom) / len
      const dz = -1 / len

      let t = 2
      let hit = false
      for (let s = 0; s < 110 && t < 4.6; s++) {
        const d = map(camX + dx * t, camY + dy * t, camZ + dz * t)
        if (d < 0.0018) {
          hit = true
          break
        }
        t += d * 0.55
      }

      // 배경: 한쪽이 밝은 스튜디오 벽
      const glow = Math.exp(-((u - side * 0.25) ** 2 * 1.6 + (v - 0.15) ** 2 * 0.9))
      let color: RGB = [0, 1, 2].map((k) => mood.bg[k] * (0.45 + 0.95 * glow)) as RGB

      if (hit) {
        const x = camX + dx * t
        const y = camY + dy * t
        const z = camZ + dz * t
        const e = 0.004
        const [nx, ny, nz] = normalize([
          map(x + e, y, z) - map(x - e, y, z),
          map(x, y + e, z) - map(x, y - e, z),
          map(x, y, z + e) - map(x, y, z - e) || 1e-9,
        ])
        let shadow = 1
        for (let s = 0, q = 0.03; s < 14 && q < 0.9 && shadow > 0.02; s++) {
          const d = map(x + light[0] * q, y + light[1] * q, z + light[2] * q)
          shadow = Math.min(shadow, (9 * d) / q)
          q += Math.max(0.03, d)
        }
        shadow = Math.max(0, Math.min(1, shadow))
        shadow = shadow * shadow * (3 - 2 * shadow)
        let closed = 0
        for (let s = 1; s <= 4; s++) {
          const q = 0.035 * s
          closed += (q - map(x + nx * q, y + ny * q, z + nz * q)) / 1.6 ** s
        }
        const open = Math.max(0.12, Math.min(1, 1 - 4.2 * closed))
        const lit = Math.max(0, (nx * light[0] + ny * light[1] + nz * light[2] + 0.12) / 1.12)
        const rim = Math.max(0, nx * rimLight[0] + ny * rimLight[1] + nz * rimLight[2]) ** 1.4
        const half = normalize([light[0] - dx, light[1] - dy, light[2] - dz])
        const shine = Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]) ** 26 * mood.satin
        const edge = (1 - Math.max(0, -(nx * dx + ny * dy + nz * dz))) ** 3
        const weave = 0.94 + 0.12 * noise(x * 160, y * 160, z * 160)
        const fade = 1 - Math.max(0, Math.min(1, -0.3 - v)) * 0.45 // 아래로 갈수록 어둡게
        color = cloth.map(
          (c, k) =>
            (c * weave * (lit * shadow * mood.key + 0.16 * open + rim * mood.rim * 0.35 * open) +
              shine * shadow * 0.35 +
              edge * 0.1 * mood.rim * (mood.bg[k] + 0.2)) *
            (0.35 + 0.65 * open) *
            fade
        ) as RGB
      }

      const vignette = 1 - 0.32 * (Math.hypot(u * 1.25, v) / 1.3) ** 2.2
      const grain = (P[(i * 7919 + j * 104729) & 4095] - 0.5) * 0.03
      for (let k = 0; k < 3; k++) {
        const c = Math.max(0, color[k] * vignette)
        const tone = Math.min(1, (c / (c + 0.72)) * 1.45) ** (1 / 2.1) + grain
        out[(j * w + i) * 3 + k] = Math.max(0, Math.min(255, tone * 255))
      }
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .resize(WIDTH, HEIGHT)
    .jpeg({ quality: 88 })
    .toBuffer()
}

// 옷 이름·색에 적힌 색을 천 색으로 바꾼다.
const TINTS: [RegExp, RGB][] = [
  [/카키|올리브|khaki|olive/i, [0.065, 0.058, 0.03]],
  [/브라운|갈색|brown/i, [0.07, 0.038, 0.024]],
  [/베이지|크림|아이보리|beige|cream|ivory/i, [0.42, 0.34, 0.24]],
  [/네이비|남색|navy/i, [0.016, 0.022, 0.045]],
  [/블루|파랑|인디고|blue|indigo/i, [0.045, 0.075, 0.13]],
  [/그린|초록|green/i, [0.03, 0.06, 0.04]],
  [/레드|빨강|버건디|red|burgundy/i, [0.13, 0.016, 0.016]],
  [/블랙|검정|black/i, [0.02, 0.02, 0.022]],
  [/화이트|흰|white/i, [0.72, 0.71, 0.68]],
  [/그레이|회색|차콜|gr[ae]y|charcoal/i, [0.17, 0.17, 0.175]],
]

export const tintOf = (text: string): RGB | null => TINTS.find(([rule]) => rule.test(text))?.[1] ?? null

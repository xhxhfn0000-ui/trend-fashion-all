"use client"

import { type CSSProperties, useEffect, useRef, useState } from "react"

// 로그인 화면 앞의 첫 페이지. 사진 3장이 저절로 차례로 바뀌는 로딩 화면처럼 보이다가 로그인 화면이 나온다.
const TOTAL = 2200 //전체 길이(ms)
const FLY = 0 // 글씨가 옆으로 날아가는 거리(0이면 날아가지 않고 흐려지기만 한다)
const GONE_AT = 0.2 // 이만큼 지나면 첫 사진 글씨가 사라진다
// 글씨가 사라진 뒤 남은 구간에서 사진이 바뀐다: [시작, 끝] 지점(밀린 정도 0~1)
const LOOKS = ["/intro-bg2.webp", "/intro-look1.webp", "/intro-look2.webp"]
const SWAPS: [number, number][] = [
  [0.25, 0.42],
  [0.6, 0.77],
]
const BLUR = 4 // 바뀌는 순간 살짝 흐려지는 정도(px)
// 사진마다 나오는 큰 글씨. 모두 같은 폰트·크기·자리라 바뀌어도 똑같은 모양이다
const WORDS: [string, string][] = [
  ["WEAR IT", "YOUR WAY"],
  ["MIX IT", "YOUR WAY"],
  ["OWN IT", "YOUR WAY"],
]
// 처음 시안 그림의 글씨와 같은 크기·자리·폭이 되도록 잰 값(cqw = 그림 너비의 1%)
// Anton 폰트를 가로로 좁혀 원래 글씨처럼 길쭉하게 만든다(윗줄이 조금 더 좁다)
const SQUEEZE = [0.775, 0.804]

// 글씨 속 무늬: 사진마다 배경에 맞춘다(글꼴·크기는 같고 글자 안쪽만 다르다)
const grain = (freq: number, rgb: string, a: number, b: number) =>
  `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${rgb}  0 0 0 0 ${rgb}  0 0 0 0 ${rgb}  0 0 0 ${a} ${b}'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`
const FILL: CSSProperties[] = [
  // 1. 콘크리트 벽: 크림색 위에 잔 구멍 같은 점과 옅은 얼룩
  { backgroundImage: `${grain(0.85, "0.4", 3.4, -2.1)}, ${grain(0.06, "0.55", 1.2, -0.62)}`, backgroundColor: "#ece4d6" },
  // 2. 헤링본 코트: 따뜻한 크림색에 아주 잔 V자 짜임
  {
    backgroundImage:
      "linear-gradient(135deg, rgba(110,80,55,.1) 25%, transparent 25%), linear-gradient(225deg, rgba(110,80,55,.1) 25%, transparent 25%), linear-gradient(315deg, rgba(110,80,55,.1) 25%, transparent 25%), linear-gradient(45deg, rgba(110,80,55,.1) 25%, transparent 25%)",
    backgroundSize: "8px 8px",
    backgroundPosition: "-4px 0, -4px 0, 0 0, 0 0",
    backgroundColor: "#ecdcc6",
  },
  // 3. 스튜디오 조명: 왼쪽 위에서 빛이 들어오는 크림색 위에 잔 망점
  {
    backgroundImage: "radial-gradient(rgba(60,52,44,.16) 0.8px, transparent 1.2px), linear-gradient(160deg, #f7f1e7 10%, #d9cfbf 90%)",
    backgroundSize: "5px 5px, 100% 100%",
  },
]
const clip: CSSProperties = { WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a))
  return k * k * (3 - 2 * k)
}

export default function Intro() {
  const [leaving, setLeaving] = useState(false)
  const [gone, setGone] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const closing = useRef(false)
  const looks = useRef<(HTMLDivElement | null)[]>([])
  const words = useRef<(HTMLDivElement | null)[]>([]) // 사진마다 [윗줄, 아랫줄]
  const count = useRef<HTMLDivElement>(null)
  function paint(x: number, max: number) {
    if (bar.current) bar.current.style.transform = `scaleX(${x / max})`
    // 사진 바꾸기: 새 사진이 위에서 먼저 나타나고, 아래 사진은 새 사진이 거의 다 보일 때 빠진다(화면이 어두워지지 않게).
    // 바뀌는 동안 둘 다 살짝 흐려지고 크기가 아주 조금 변해서 겹침이 눈에 띄지 않는다.
    const p = x / max
    const ts = SWAPS.map(([a, b]) => clamp((p - a) / (b - a)))
    looks.current.forEach((el, i) => {
      if (!el) return
      const tin = i > 0 ? ts[i - 1] : 1 // 들어오는 정도
      const tout = i < ts.length ? ts[i] : 0 // 나가는 정도
      const op = (i > 0 ? smooth(0, 0.85, tin) : 1) * (1 - smooth(0.5, 1, tout))
      const bl = BLUR * Math.max(i > 0 ? 1 - smooth(0, 1, tin) : 0, smooth(0, 1, tout))
      const sc = 1 + 0.03 * (i > 0 ? 1 - smooth(0, 1, tin) : 0) + 0.03 * smooth(0, 1, tout)
      el.style.opacity = String(op)
      el.style.filter = bl > 0.05 ? `blur(${bl}px)` : "none"
      el.style.transform = `scale(${sc})`
    })
    // 큰 글씨: 윗줄은 왼쪽, 아랫줄은 오른쪽으로 날아간다.
    // 첫 사진 글씨는 GONE_AT 지점에서 사라지고, 2·3번째 사진 글씨는 사진이 들어올 때 양옆에서 들어온다.
    WORDS.forEach((_, i) => {
      let off: number
      let op: number
      if (i === 0) {
        const k = clamp(p / GONE_AT)
        off = 1 - (1 - k) * (1 - k)
        op = 1 - k
      } else {
        const kin = smooth(0.3, 1, ts[i - 1])
        const kout = i < ts.length ? smooth(0, 0.5, ts[i]) : 0
        off = 1 - kin + kout // 0이면 제자리
        op = kin * (1 - kout)
      }
      const a = words.current[i * 2]
      const b = words.current[i * 2 + 1]
      if (a) { a.style.transform = `translate3d(${-FLY * off}vw,0,0) scaleX(${SQUEEZE[0]})`; a.style.opacity = String(op) }
      if (b) { b.style.transform = `translate3d(${FLY * off}vw,0,0) scaleX(${SQUEEZE[1]})`; b.style.opacity = String(op) }
    })
    // 01 / 03 숫자가 사진 바뀌는 만큼 위로 굴러간다
    if (count.current) count.current.style.transform = `translateY(${-(smooth(0.2, 0.8, ts[0]) + smooth(0.2, 0.8, ts[1]))}em)`
  }

  function close() {
    if (closing.current) return
    closing.current = true
    setLeaving(true)
    setTimeout(() => setGone(true), 850)
  }

  // 시작하자마자 저절로 흘러간다. 끝나면 로그인 화면이 나온다.
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / TOTAL)
      paint(p, 1)
      if (p < 1) raf = requestAnimationFrame(step)
      else close()
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (gone) return null

  return (
    <div
      aria-label="시작 화면. 누르면 바로 로그인 화면이 나와요"
      onClick={close}
      style={{ background: "#171717" }}
      className={`fixed inset-x-0 top-0 z-[100] flex h-dvh flex-col justify-center overflow-hidden transition-opacity duration-[850ms] ease-out ${
        leaving ? "pointer-events-none opacity-0" : ""
      }`}
    >
      <div
        className="relative mx-auto w-full"
        style={{
          containerType: "inline-size", // 글씨 크기를 그림 너비(cqw)에 맞춘다
          aspectRatio: "941 / 1670",
          maxWidth: "calc(100dvh * 941 / 1670)", // 키가 작은 폰에서는 그림을 줄여서 통째로 보이게
        }}
      >
        {/* 사진 한 장 = 배경 + 큰 글씨 + (첫 사진만) 글씨 앞을 가리는 모델 조각. 사진이 바뀔 때 통째로 바뀐다 */}
        {LOOKS.map((src, i) => (
          <div
            key={src}
            ref={(el) => {
              looks.current[i] = el
            }}
            className="absolute inset-0 will-change-[opacity,transform]"
            style={{ opacity: i === 0 ? 1 : 0 }}
          >
            <div className="absolute inset-0" style={{ background: `url(${src}) 50% 0 / 100% 100% no-repeat` }} />
            <div aria-hidden="true">
              <div
                ref={(el) => {
                  words.current[i * 2] = el
                }}
                className="absolute whitespace-nowrap text-[#ece4d6] will-change-transform"
                style={{ left: "4.9cqw", top: "46.06cqw", fontSize: "18.9cqw", lineHeight: 1, transformOrigin: "left", transform: `scaleX(${SQUEEZE[0]})`, opacity: i === 0 ? 1 : 0, fontFamily: "var(--font-anton), sans-serif", ...FILL[i], ...clip }}
              >
                {WORDS[i][0]}
              </div>
              <div
                ref={(el) => {
                  words.current[i * 2 + 1] = el
                }}
                className="absolute whitespace-nowrap text-[#ece4d6] will-change-transform"
                style={{ right: "10.85cqw", top: "78.25cqw", fontSize: "23.97cqw", lineHeight: 1, transformOrigin: "right", transform: `scaleX(${SQUEEZE[1]})`, opacity: i === 0 ? 1 : 0, fontFamily: "var(--font-anton), sans-serif", ...FILL[i], ...clip }}
              >
                {WORDS[i][1]}
              </div>
            </div>
            {/* 첫 사진: 모델 어깨와 손을 글씨 위에 한 번 더 얹어서, 글씨가 모델 뒤에 있는 것처럼 보이게 한다 */}
            {i === 0 && <div className="absolute inset-0" style={{ background: "url(/intro-front.webp) 50% 0 / 100% 100% no-repeat" }} />}
          </div>
        ))}
        {/* 로고는 사진마다 따로 들어 있지 않고 위에 고정해 둬서, 사진이 바뀌어도 그대로 있다 */}
        <div className="absolute" style={{ left: "6.695%", top: "3.593%", width: "35.17%", height: "7.126%", background: "url(/intro-logo.webp) 0 0 / 100% 100% no-repeat" }} />
        {/* 순서 표시: 01 / 03 */}
        <div
          className="absolute flex items-center gap-[0.5em] text-[#e4ded2]"
          style={{ right: "6.7%", top: "5.4%", fontSize: "3.4cqw", letterSpacing: "0.2em", lineHeight: 1 }}
          aria-hidden="true"
        >
          <div className="h-[1em] overflow-hidden">
            <div ref={count} className="flex flex-col will-change-transform">
              <span className="h-[1em]">01</span>
              <span className="h-[1em]">02</span>
              <span className="h-[1em]">03</span>
            </div>
          </div>
          <span className="opacity-50">/ 03</span>
        </div>
        {/* 아래 진행 막대 */}
        <div className="absolute left-[7.6%] right-[7.6%] top-[93.6%] h-px bg-[#e4ded2]/25" aria-hidden="true">
          <div ref={bar} className="h-full origin-left bg-[#e4ded2]" style={{ transform: "scaleX(0)" }} />
        </div>
      </div>
    </div>
  )
}

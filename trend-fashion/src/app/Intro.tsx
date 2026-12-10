"use client"

import { useEffect, useRef, useState } from "react"

// 로그인 화면 앞의 첫 페이지. 동그란 버튼을 오른쪽으로 밀면 로그인 화면이 나온다.
const KNOB = 48 // 동그란 버튼 크기(px)
const PAD = 0 // 줄 안쪽 여백(px)
const DONE = 0.7 // 이만큼 이상 밀고 놓으면 열린다
const FLICK = 0.6 // 이 속도(px/ms) 이상으로 튕기면 조금만 밀어도 열린다
const SOFT = 55 // 클수록 버튼이 손가락을 느긋하게 따라온다(ms)
const GONE_AT = 0.2 // 이만큼(2/10) 밀면 큰 글씨가 완전히 사라진다
const FLY = 16 // 글씨가 날아가는 거리(화면 너비 대비 %)

export default function Intro() {
  const [leaving, setLeaving] = useState(false)
  const [gone, setGone] = useState(false)
  const track = useRef<HTMLDivElement>(null)
  const knob = useRef<HTMLButtonElement>(null)
  const arrows = useRef<HTMLDivElement>(null)
  const wear = useRef<HTMLDivElement>(null)
  const your = useRef<HTMLDivElement>(null)
  const s = useRef({ target: 0, cur: 0, from: 0, max: 1, active: false, raf: 0, last: 0, pts: [] as { x: number; t: number }[] })

  const room = () => Math.max(1, (track.current?.clientWidth ?? 300) - (knob.current?.offsetWidth ?? 120) - PAD * 2)

  function paint(x: number, max: number) {
    if (knob.current) knob.current.style.transform = `translate3d(${x}px,0,0)`
    if (arrows.current) arrows.current.style.opacity = String(Math.max(0, 1 - (x / max) * 1.3))
    // 큰 글씨: WEAR IT은 왼쪽, YOUR WAY는 오른쪽으로 날아가며 GONE_AT 지점에서 사라진다
    const k = Math.min(1, Math.max(0, x / max / GONE_AT))
    const e = 1 - (1 - k) * (1 - k)
    if (wear.current) { wear.current.style.transform = `translate3d(${-FLY * e}vw,0,0)`; wear.current.style.opacity = String(1 - k) }
    if (your.current) { your.current.style.transform = `translate3d(${FLY * e}vw,0,0)`; your.current.style.opacity = String(1 - k) }
  }

  function tick(now: number) {
    const st = s.current
    const dt = Math.min(50, now - st.last)
    st.last = now
    st.cur += (st.target - st.cur) * (1 - Math.exp(-dt / SOFT)) // 손가락보다 살짝 늦게 부드럽게 따라온다
    paint(st.cur, st.max)
    st.raf = st.active || Math.abs(st.target - st.cur) > 0.3 ? requestAnimationFrame(tick) : 0
  }

  function setTransition(ms: number, curve: string) {
    if (knob.current) knob.current.style.transition = ms ? `transform ${ms}ms ${curve}` : "none"
    if (arrows.current) arrows.current.style.transition = ms ? `opacity ${ms}ms ease-out` : "none"
    const tx = ms ? `transform ${ms}ms ${curve}, opacity ${ms}ms ease-out` : "none"
    if (wear.current) wear.current.style.transition = tx
    if (your.current) your.current.style.transition = tx
  }

  function glide(x: number, ms: number, curve: string) {
    const st = s.current
    cancelAnimationFrame(st.raf)
    st.raf = 0
    st.cur = st.target = x
    setTransition(ms, curve)
    paint(x, st.max)
  }

  function open() {
    s.current.max = room()
    glide(s.current.max, 450, "cubic-bezier(0.22, 1, 0.36, 1)")
    setLeaving(true)
    setTimeout(() => setGone(true), 850)
  }

  useEffect(() => {
    const st = s.current
    return () => cancelAnimationFrame(st.raf)
  }, [])

  if (gone) return null

  return (
    <div
      aria-label="시작 화면"
      style={{ background: "#171717" }}
      className={`fixed inset-x-0 top-0 z-[100] flex h-dvh flex-col justify-center overflow-hidden transition-[opacity,transform] duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        leaving ? "pointer-events-none -translate-x-[12%] opacity-0" : ""
      }`}
    >
      <div
        className="relative mx-auto w-full"
        style={{
          aspectRatio: "941 / 1670",
          maxWidth: "calc(100dvh * 941 / 1670)", // 키가 작은 폰에서는 그림을 줄여서 통째로 보이게
        }}
      >
        <div className="absolute inset-0" style={{ background: "url(/intro-bg2.webp) 50% 0 / 100% 100% no-repeat" }} />
        {/* 큰 글씨는 따로 떼어낸 그림이라 슬라이드에 맞춰 움직인다 */}
        <div ref={wear} className="absolute will-change-transform" style={{ left: "3.19%", top: "25.75%", width: "45.7%", height: "11.08%", background: "url(/intro-wear.webp) 0 0 / 100% 100% no-repeat" }} />
        <div ref={your} className="absolute will-change-transform" style={{ left: "15.94%", top: "44.01%", width: "74.4%", height: "13.17%", background: "url(/intro-your.webp) 0 0 / 100% 100% no-repeat" }} />
        <div ref={arrows} className="absolute inset-x-0 top-[90.4%] -translate-y-1/2 text-center text-[11px] tracking-[0.32em] text-[#e4ded2]" aria-hidden="true">
          SWIPE TO ENTER
        </div>
        <div ref={track} className="absolute left-[7.6%] right-[7.6%] top-[93.6%] h-12 -translate-y-1/2 select-none">
          <div className="absolute left-6 right-[3px] top-1/2 h-px -translate-y-1/2 bg-[#e4ded2]/90" />
          <div className="absolute right-0 top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full bg-[#e4ded2]" />
          <button
            ref={knob}
            type="button"
            aria-label="시작하기. 오른쪽으로 밀면 로그인 화면이 나와요"
            className="absolute left-0 top-0 flex h-12 w-12 touch-none items-center justify-center rounded-full border border-[#e4ded2]/60 bg-[#171717] text-[#e4ded2] will-change-transform"
            style={{ width: KNOB }}
            onPointerDown={(e) => {
              const st = s.current
              e.currentTarget.setPointerCapture(e.pointerId)
              cancelAnimationFrame(st.raf)
              st.max = room()
              st.from = e.clientX - st.cur
              st.active = true
              st.pts = [{ x: e.clientX, t: performance.now() }]
              st.last = performance.now()
              setTransition(0, "")
              st.raf = requestAnimationFrame(tick)
            }}
            onPointerMove={(e) => {
              const st = s.current
              if (!st.active) return
              st.target = Math.min(st.max, Math.max(0, e.clientX - st.from))
              st.pts = [...st.pts.slice(-4), { x: e.clientX, t: performance.now() }]
            }}
            onPointerUp={() => {
              const st = s.current
              if (!st.active) return
              st.active = false
              const a = st.pts[0]
              const b = st.pts[st.pts.length - 1]
              const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0
              const far = st.target >= st.max * DONE
              if (far || (v > FLICK && st.target > st.max * 0.2)) open()
              else glide(0, 600, "cubic-bezier(0.34, 1.4, 0.64, 1)") // 살짝 튕기며 제자리로
            }}
            onPointerCancel={() => {
              s.current.active = false
              glide(0, 600, "cubic-bezier(0.34, 1.4, 0.64, 1)")
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                open()
              }
            }}
          >
            <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 7h17M12 1l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

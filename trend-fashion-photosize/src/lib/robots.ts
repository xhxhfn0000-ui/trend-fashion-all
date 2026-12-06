// robots.txt에서 "모든 프로그램(*)"에 적용되는 규칙으로 이 경로를 읽어도 되는지 본다.
// 가장 길게 맞는 규칙이 이기고, 길이가 같으면 허용이 이긴다. (RFC 9309)
export function robotsAllow(robots: string, path: string): boolean {
  const rules: { allow: boolean; pattern: string }[] = []
  let agents: string[] = []
  let inRules = false
  for (const line of robots.split(/\r?\n/)) {
    const m = line.replace(/#.*$/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i)
    if (!m) continue
    const key = m[1].toLowerCase()
    if (key === 'user-agent') {
      if (inRules) agents = []
      inRules = false
      agents.push(m[2])
    } else if (key === 'allow' || key === 'disallow') {
      inRules = true
      if (agents.includes('*') && m[2]) rules.push({ allow: key === 'allow', pattern: m[2] })
    }
  }
  let best = { allow: true, length: -1 }
  for (const { allow, pattern } of rules) {
    const source = pattern
      .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
      .replace(/\*+/g, '.*')
      .replace(/\$(?!$)/g, '\\$')
    if (!new RegExp(`^${source}`).test(path)) continue
    if (pattern.length > best.length || (pattern.length === best.length && allow)) {
      best = { allow, length: pattern.length }
    }
  }
  return best.allow
}

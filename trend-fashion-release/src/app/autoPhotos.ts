async function ask(url: string, userId: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    })
    return res.ok && (await res.json()).changed === true
  } catch {
    return false
  }
}

// 아직 다듬지 않은 캡처가 있으면 옷 부분만 자르게 한다. 바뀐 것이 있으면 true.
export const requestCrops = (userId: string) => ask("/api/wardrobe/photos", userId)

// 표지가 없는 CORE가 있으면 표지를 만들게 한다. 만든 것이 있으면 true.
export const requestCovers = (userId: string) => ask("/api/wardrobe/covers", userId)

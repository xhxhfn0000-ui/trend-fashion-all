// 서버가 켜질 때 한 번 실행된다. 앱이 켜져 있는 동안 유튜브 채널의 새 영상을 자동으로 확인한다.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startChannelScheduler } = await import('./lib/channelScheduler')
    startChannelScheduler()
  }
}

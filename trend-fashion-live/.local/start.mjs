// 배포 사이트와 같은 코드를 이 컴퓨터에서 켠다. (데이터는 이 컴퓨터의 사본)
// 로컬 DB(prisma dev "tflive")를 켜고, 개발 서버를 포트 3200에서 실행한다.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const prisma = path.join(root, 'node_modules', 'prisma', 'build', 'index.js')
const run = (args) => spawnSync(process.execPath, [prisma, ...args], { cwd: root, encoding: 'utf8', timeout: 90_000 })

run(['dev', 'start', 'tflive'])
const list = run(['dev', 'ls']).stdout ?? ''
// 목록에서 tflive 아래에 처음 나오는 postgres 주소
const after = list.slice(list.indexOf('tflive'))
const port = after.match(/postgres:\/\/postgres:postgres@localhost:(\d+)/)?.[1]
if (!port) {
  console.error('로컬 DB(tflive)를 켜지 못했어요.')
  process.exit(1)
}
const base = `postgres://postgres:postgres@localhost:${port}/template1?sslmode=disable&connection_limit=1`
if (process.argv[2] === 'url') {
  console.log(base)
  process.exit(0)
}
const env = {
  ...process.env,
  DATABASE_URL: `${base}&pgbouncer=true`,
  DIRECT_URL: base,
  STORAGE_DIR: path.join(root, 'storage'), // 사진 사본
  S3_ENDPOINT: '', // 인터넷 사진 저장소에는 연결하지 않는다
}
const next = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next')
const server = spawn(process.execPath, [next, 'dev', '-p', '3200'], { cwd: root, env, stdio: 'inherit' })
server.on('exit', (code) => process.exit(code ?? 0))

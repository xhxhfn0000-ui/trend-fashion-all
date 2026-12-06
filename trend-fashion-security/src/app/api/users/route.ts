import { withUser } from '@/lib/withUser'

// 로그인한 사람만 돌려준다. 다른 사람의 이름이나 이메일은 보이지 않는다.
export const GET = withUser((_request, user) =>
  Response.json({ users: [{ id: user.id, name: user.name ?? user.loginId, email: '' }] })
)

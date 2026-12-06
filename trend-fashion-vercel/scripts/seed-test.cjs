const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const user = await prisma.user.upsert({
    where: { email: 'test@example.com' },
    update: {},
    create: { email: 'test@example.com' },
  })

  await prisma.purchaseItem.createMany({
    data: [
      { userId: user.id, brandName: '무신사스탠다드', productName: '오버핏 니트', category: '상의', color: '베이지', source: 'musinsa' },
      { userId: user.id, brandName: '마르디메크르디', productName: '체크 코트', category: '아우터', color: '브라운', source: 'musinsa' },
      { userId: user.id, brandName: '무신사스탠다드', productName: '와이드 팬츠', category: '하의', color: '베이지', source: 'musinsa' },
    ],
  })

  await prisma.trendCoordi.createMany({
    data: [
      {
        season: 'winter', year: 2026,
        title: '2026 겨울 베이지 톤 코디',
        sourceType: 'youtube', sourceUrl: 'https://youtube.com/watch?v=dRSS_1apNSg',
        styleTags: 'minimal,beige', categoryTags: '아우터,상의', brandMentions: '무신사스탠다드,마르디메크르디',
      },
      {
        season: 'winter', year: 2026,
        title: '스트릿 블랙 레이어드룩',
        sourceType: 'youtube', sourceUrl: 'https://youtube.com/watch?v=xxxx',
        styleTags: 'street,black', categoryTags: '아우터', brandMentions: '디스이즈네버댓',
      },
    ],
  })

  console.log('seeded user:', user.id)
}

main().finally(() => prisma.$disconnect())

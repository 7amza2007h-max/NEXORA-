require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const db = new PrismaClient();

async function upsertDemoUser({ username, email, password, role }) {
  const passwordHash = await bcrypt.hash(password, 12);
  return db.user.upsert({
    where: { email },
    create: {
      username, email, passwordHash, role,
      profile: { create: { bio: 'Welcome to NEXORA Gaming Hub.' } },
      levels: { create: {} },
      ...(role === 'CREATOR' ? { creatorProfile: { create: { displayName: username, status: 'ACTIVE' } } } : {})
    },
    update: { role }
  });
}

async function main() {
  const games = [
    ['PUBG Mobile','pubg-mobile'], ['Valorant','valorant'], ['Fortnite','fortnite'],
    ['Minecraft','minecraft'], ['Call of Duty','call-of-duty'], ['Apex Legends','apex-legends'],
    ['League of Legends','league-of-legends'], ['Rocket League','rocket-league']
  ];
  for (const [name,slug] of games) {
    await db.game.upsert({ where: { slug }, create: { name, slug }, update: { name } });
  }

  const { OWNER_EMAIL, OWNER_PASSWORD } = process.env;
  if (!OWNER_EMAIL || !OWNER_PASSWORD || OWNER_PASSWORD.length < 12) {
    console.log('Games seeded. Set OWNER_EMAIL and OWNER_PASSWORD (12+ chars) to create the owner.');
    return;
  }
  await upsertDemoUser({ username: 'nexora_owner', email: OWNER_EMAIL.toLowerCase(), password: OWNER_PASSWORD, role: 'OWNER' });
  return;
  const creator = await upsertDemoUser({
    username: 'nexora_streamer', email: 'streamer@nexora.local',
    password: 'NexoraStreamer!2026', role: 'CREATOR'
  });
  await db.creatorProfile.upsert({
    where: { userId: creator.id },
    create: { userId: creator.id, displayName: 'NEXORA Streamer', status: 'ACTIVE' },
    update: { status: 'ACTIVE' }
  });
  const player = await upsertDemoUser({
    username: 'nexora_player', email: 'player@nexora.local',
    password: 'NexoraPlayer!2026', role: 'USER'
  });

  const pubg = await db.game.findUnique({ where: { slug: 'pubg-mobile' } });
  const valorant = await db.game.findUnique({ where: { slug: 'valorant' } });
  if (pubg) {
    for (const user of [creator, player]) {
      await db.userGame.upsert({
        where: { userId_gameId: { userId: user.id, gameId: pubg.id } },
        create: { userId: user.id, gameId: pubg.id, playerId: `${user.username}_pubg`, platform: 'Mobile', region: 'MENA', rank: 'Gold', role: 'Squad' },
        update: { region: 'MENA', rank: 'Gold' }
      });
    }
    const squad = await db.squadPost.findFirst({ where: { userId: player.id, gameId: pubg.id, title: 'Looking for PUBG teammates' } });
    if (!squad) {
      await db.squadPost.create({
        data: { userId: player.id, gameId: pubg.id, title: 'Looking for PUBG teammates', description: 'Demo LFG post for local testing. Casual ranked sessions.', region: 'MENA', rank: 'Gold', micRequired: false }
      });
    }
    const cup = await db.tournament.findFirst({ where: { title: 'NEXORA Founders Cup' } });
    if (!cup) {
      await db.tournament.create({
        data: {
          title: 'NEXORA Founders Cup',
          description: 'Demo tournament seeded for local testing. Replace its details before a real event.',
          gameId: pubg.id, createdById: owner.id, organizerId: owner.id,
          status: 'APPROVED', approvalStatus: 'APPROVED', maxTeams: 16,
          startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }
      });
    }
  }
  if (valorant) {
    await db.userGame.upsert({
      where: { userId_gameId: { userId: creator.id, gameId: valorant.id } },
      create: { userId: creator.id, gameId: valorant.id, playerId: 'NEXORA#MENA', platform: 'PC', region: 'MENA', rank: 'Platinum', role: 'Duelist' },
      update: { region: 'MENA', rank: 'Platinum', role: 'Duelist' }
    });
  }

  const communities = [
    { name: 'PUBG Mobile Squad', slug: 'pubg-mobile-squad', description: 'Find teammates and share tactics.' },
    { name: 'Valorant Tactics', slug: 'valorant-tactics', description: 'Build your team and improve together.' }
  ];
  for (const community of communities) {
    await db.community.upsert({
      where: { slug: community.slug },
      create: { ...community, createdById: owner.id, members: { create: { userId: owner.id } } },
      update: {}
    });
  }
  console.log('NEXORA demo data seeded.');
  console.log('Owner: owner@nexora.local / NexoraOwner!2026');
  console.log('Streamer: streamer@nexora.local / NexoraStreamer!2026');
  console.log('Player: player@nexora.local / NexoraPlayer!2026');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => db.$disconnect());

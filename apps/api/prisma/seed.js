require('dotenv').config();

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const db = new PrismaClient();

async function main() {
  // Add the default games
  const games = [
    ['PUBG Mobile', 'pubg-mobile'],
    ['Valorant', 'valorant'],
    ['Fortnite', 'fortnite'],
    ['Minecraft', 'minecraft'],
    ['Call of Duty', 'call-of-duty'],
    ['Apex Legends', 'apex-legends'],
    ['League of Legends', 'league-of-legends'],
    ['Rocket League', 'rocket-league']
  ];

  for (const [name, slug] of games) {
    await db.game.upsert({
      where: { slug },
      create: { name, slug },
      update: { name }
    });
  }

  const email = String(process.env.OWNER_EMAIL || '')
    .trim()
    .toLowerCase();

  const password = String(process.env.OWNER_PASSWORD || '');

  if (!email || password.length < 12) {
    console.log(
      'Games seeded. Set OWNER_EMAIL and OWNER_PASSWORD (at least 12 chars) to provision the Owner account.'
    );
    return;
  }

  let username = String(
    process.env.OWNER_USERNAME ||
    `owner_${crypto
      .createHash('sha256')
      .update(email)
      .digest('hex')
      .slice(0, 8)}`
  )
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);

  if (username.length < 3) {
    username = `owner_${crypto
      .createHash('sha256')
      .update(email)
      .digest('hex')
      .slice(0, 8)}`;
  }

  const existingEmail = await db.user.findUnique({
    where: { email }
  });

  if (!existingEmail) {
    const usernameOwner = await db.user.findUnique({
      where: { username }
    });

    if (usernameOwner) {
      username = `owner_${crypto.randomBytes(4).toString('hex')}`;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await db.user.create({
      data: {
        email,
        username,
        passwordHash,
        role: 'OWNER',
        emailVerifiedAt: new Date(),
        profile: { create: {} },
        levels: { create: {} }
      }
    });

    console.log(`Owner account created for ${email}.`);
  } else {
    const updateData = {
      role: 'OWNER',
      isActive: true
    };

    const resetExistingOwnerPassword =
      process.env.OWNER_RESET_PASSWORD === 'true';

    if (resetExistingOwnerPassword) {
      updateData.passwordHash = await bcrypt.hash(password, 12);
    }

    await db.user.update({
      where: { email },
      data: updateData
    });

    if (resetExistingOwnerPassword) {
      console.log(
        `Existing account ${email} elevated to OWNER and password reset successfully.`
      );
    } else {
      console.log(
        `Existing account ${email} elevated to OWNER. Password was not changed by seed.`
      );
    }
  }

  console.log(
    'NEXORA production seed completed. No demo users were created.'
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });

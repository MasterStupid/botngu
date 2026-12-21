'use strict';

const {
  db,
  saveDb,
  getUser,
  fmtNum,
  formatDuration,
  checkCooldown,
  setCooldown,
  awardXp,
  parseAmount,
  findUserByQuery,
  progressBar,
  randInt,
  pickRandom,
} = require('./store');
const { ANIMALS, ANIMAL_BY_ID, TIERS } = require('./hunt');
const { trackQuest } = require('./quests');
const { consumeActiveGem, getActiveGem } = require('./gems');
const { getEquippedWeapon } = require('./weapons');
const { getPrayLuck } = require('./autohunt');

const MAX_PVP_BET = 1000000000;

const TIER_STATS = {
  common:   { hp: 60,  atk: 15, def: 4,  spd: 10, rank: 1, skill: null },
  uncommon: { hp: 85,  atk: 21, def: 7,  spd: 13, rank: 2, skill: null },
  rare:     { hp: 120, atk: 30, def: 11, spd: 16, rank: 3, skill: { name: 'Vồ Mồi',          type: 'burst', mult: 1.35 } },
  epic:     { hp: 165, atk: 42, def: 16, spd: 20, rank: 4, skill: { name: 'Hồi Sinh',        type: 'heal',  pct: 0.18 } },
  mythical: { hp: 230, atk: 58, def: 23, spd: 25, rank: 5, skill: { name: 'Hơi Thở Rồng',      type: 'pierce', mult: 1.50 } },
  fabled:   { hp: 310, atk: 78, def: 32, spd: 32, rank: 6, skill: { name: 'Lôi Đình Vũ Trụ',   type: 'drain',  mult: 1.65 } },
  special:  { hp: 380, atk: 96, def: 40, spd: 38, rank: 7, skill: { name: 'Thiên Phạt Tinh Tú', type: 'omni',   mult: 1.80 } },
};

const WILD_NAMES = [
  'Bầy Sói Rừng Sâu',
  'Đội Lính Gác Cổ Đại',
  'Băng Cướp Đêm Trăng',
  'Đàn Thú Hoang Đột Biến',
  'Hộ Vệ Đền Thờ Bị Lãng Quên',
];

const BOSS_TEMPLATES = [
  { name: '👹 BOSS HẮC LONG VƯƠNG', emoji: '🐉', tier: 'mythical' },
  { name: '👹 BOSS KRAKEN ĐẠI DƯƠNG', emoji: '🐙', tier: 'epic' },
  { name: '👹 BOSS BẠCH HỔ CHIẾN THẦN', emoji: '🐯', tier: 'mythical' },
  { name: '👹 BOSS PHƯỢNG HOÀNG BÓNG TỐI', emoji: '🐦‍🔥', tier: 'fabled' },
  { name: '🌟 BOSS THANH LONG HỖN ĐỘN',   emoji: '🐲',   tier: 'special' },
];

function ensureBattleFields(user) {
  if (!user.pets || typeof user.pets !== 'object') user.pets = {};
  if (!Array.isArray(user.team)) user.team = [];
  if (!user.battle || typeof user.battle !== 'object') {
    user.battle = { wins: 0, losses: 0, streak: 0, bestStreak: 0, pvpWins: 0 };
  }
}

function getPetInfo(user, animalId) {
  ensureBattleFields(user);
  if (!user.pets[animalId]) user.pets[animalId] = { lv: 1, xp: 0 };
  const p = user.pets[animalId];
  if (typeof p.lv !== 'number' || p.lv < 1) p.lv = 1;
  if (typeof p.xp !== 'number' || p.xp < 0) p.xp = 0;
  return p;
}

function petXpNeeded(lv) {
  return lv * 40;
}

function computeFighter(animal, count = 1, petLv = 1, weapon = null) {
  const base = TIER_STATS[animal.tier] || TIER_STATS.common;
  const countBonus = 1 + Math.min(Math.max(0, count - 1) * 0.04, 0.60); // tối đa +60% từ số lượng
  const lvBonus = 1 + (petLv - 1) * 0.08; // +8% mỗi cấp thú
  const mult = countBonus * lvBonus;

  const maxHp = Math.round(base.hp * mult) + (weapon ? weapon.hp : 0);
  const atk = Math.round(base.atk * mult) + (weapon ? weapon.atk : 0);
  const def = Math.round(base.def * (1 + (petLv - 1) * 0.06)) + (weapon ? weapon.def : 0);
  const spd = Math.round(base.spd + Math.floor((petLv - 1) * 0.6)) + (weapon ? weapon.spd : 0);
  const cp = Math.round(maxHp * 0.7 + atk * 3.2 + def * 2.1 + spd * 1.5);

  return {
    id: animal.id,
    emoji: animal.emoji,
    name: animal.name,
    tier: animal.tier,
    lv: petLv,
    maxHp,
    hp: maxHp,
    atk,
    def,
    spd,
    cp,
    skill: base.skill,
    weapon: weapon ? { uid: weapon.uid, shortLabel: weapon.shortLabel, passive: weapon.passive || {} } : null,
  };
}

function getBestTeamIds(user) {
  const owned = Object.entries(user.zoo || {})
    .filter(([id, qty]) => qty > 0 && ANIMAL_BY_ID[id])
    .map(([id, qty]) => {
      const animal = ANIMAL_BY_ID[id];
      const pet = getPetInfo(user, id);
      const weapon = getEquippedWeapon(user, id);
      const f = computeFighter(animal, qty, pet.lv, weapon);
      return { id, cp: f.cp };
    })
    .sort((a, b) => b.cp - a.cp);
  return owned.slice(0, 3).map((x) => x.id);
}

function resolveUserTeam(user) {
  ensureBattleFields(user);
  // Lọc các thú trong đội hình vẫn còn sở hữu trong zoo
  let ids = user.team.filter((id) => ANIMAL_BY_ID[id] && (user.zoo[id] || 0) > 0).slice(0, 3);
  if (!ids.length) {
    ids = getBestTeamIds(user);
    if (ids.length) user.team = [...ids];
  }
  return ids.map((id) => {
    const a = ANIMAL_BY_ID[id];
    const pet = getPetInfo(user, id);
    const weapon = getEquippedWeapon(user, id);
    return computeFighter(a, user.zoo[id] || 1, pet.lv, weapon);
  });
}

function getTeamPower(user) {
  const team = resolveUserTeam(user);
  return team.reduce((s, f) => s + f.cp, 0);
}

function buildEnemyTeam(playerTeam, isBoss) {
  const avgCp = playerTeam.reduce((s, f) => s + f.cp, 0) / Math.max(1, playerTeam.length);
  const scale = isBoss ? 1.12 : 0.92 + Math.random() * 0.16;

  if (isBoss) {
    const bossT = pickRandom(BOSS_TEMPLATES);
    const totalPlayerHp = playerTeam.reduce((s, f) => s + f.maxHp, 0);
    const avgAtk = playerTeam.reduce((s, f) => s + f.atk, 0) / playerTeam.length;
    const avgDef = playerTeam.reduce((s, f) => s + f.def, 0) / playerTeam.length;
    const boss = {
      id: 'boss',
      emoji: bossT.emoji,
      name: bossT.name,
      tier: bossT.tier,
      lv: Math.max(3, Math.round(playerTeam[0].lv + 2)),
      maxHp: Math.round(totalPlayerHp * 1.05),
      hp: Math.round(totalPlayerHp * 1.05),
      atk: Math.round(avgAtk * 1.25),
      def: Math.round(avgDef * 1.05),
      spd: Math.round(playerTeam[0].spd + 2),
      cp: Math.round(avgCp * playerTeam.length * scale),
      skill: TIER_STATS[bossT.tier].skill,
    };
    return { teamName: bossT.name, fighters: [boss], isBoss: true };
  }

  const count = playerTeam.length;
  const fighters = [];
  for (let i = 0; i < count; i++) {
    const ref = playerTeam[i];
    const base = pickRandom(ANIMALS);
    const f = {
      id: `wild_${i}`,
      emoji: base.emoji,
      name: `${base.name} Hoang`,
      tier: base.tier,
      lv: Math.max(1, ref.lv + randInt(-1, 1)),
      maxHp: Math.max(40, Math.round(ref.maxHp * scale * (0.9 + Math.random() * 0.2))),
      hp: 0,
      atk: Math.max(10, Math.round(ref.atk * scale * (0.88 + Math.random() * 0.22))),
      def: Math.max(2, Math.round(ref.def * scale)),
      spd: Math.max(8, ref.spd + randInt(-3, 3)),
      cp: 0,
      skill: TIER_STATS[base.tier].skill,
    };
    f.hp = f.maxHp;
    f.cp = Math.round(f.maxHp * 0.7 + f.atk * 3.2 + f.def * 2.1 + f.spd * 1.5);
    fighters.push(f);
  }
  return { teamName: pickRandom(WILD_NAMES), fighters, isBoss: false };
}

/**
 * Mô phỏng chiến đấu theo lượt thật (tối đa 14 hiệp), trả về người thắng & log highlight ngắn gọn.
 */
function simulateBattle(teamA, teamB, opts = {}) {
  const sideA = teamA.map((f) => ({ ...f, side: 'A', hp: f.maxHp }));
  const sideB = teamB.map((f) => ({ ...f, side: 'B', hp: f.maxHp }));
  const highlights = [];
  const prayCritBonusA = Math.max(0, Math.min(0.12, (opts.prayPctA || 0) / 500));
  let rounds = 0;

  while (sideA.some((f) => f.hp > 0) && sideB.some((f) => f.hp > 0) && rounds < 14) {
    rounds += 1;
    const order = [...sideA, ...sideB]
      .filter((f) => f.hp > 0)
      .sort((a, b) => (b.spd + Math.random() * 4) - (a.spd + Math.random() * 4));

    for (const actor of order) {
      if (actor.hp <= 0) continue;
      const enemies = (actor.side === 'A' ? sideB : sideA).filter((f) => f.hp > 0);
      if (!enemies.length) break;

      const wp = actor.weapon?.passive || {};
      if (wp.regenPct && actor.hp < actor.maxHp) {
        actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(4, Math.round(actor.maxHp * wp.regenPct)));
      }

      const target = pickRandom(enemies);
      const tWp = target.weapon?.passive || {};

      // Né đòn 8% + Cung Tốc Độ
      if (Math.random() < 0.08 + (tWp.dodgeChance || 0)) {
        if (highlights.length < 4) {
          highlights.push(`• Hiệp ${rounds}: ${target.emoji} ${target.name} né gọn đòn của ${actor.emoji}! 💨`);
        }
        continue;
      }

      let rawDmg = actor.atk * (0.88 + Math.random() * 0.24);
      let effDef = target.def;
      let tag = '';

      // Kích hoạt kỹ năng (28% + Trượng Phép)
      if (actor.skill && Math.random() < 0.28 + (wp.skillBonus || 0)) {
        if (actor.skill.type === 'heal') {
          const heal = Math.max(10, Math.round(actor.maxHp * actor.skill.pct));
          actor.hp = Math.min(actor.maxHp, actor.hp + heal);
          if (highlights.length < 4) {
            highlights.push(`• Hiệp ${rounds}: ${actor.emoji} dùng [${actor.skill.name}] hồi +${heal} HP! 💚`);
          }
        } else if (actor.skill.type === 'burst') {
          rawDmg *= actor.skill.mult;
          tag = ` [${actor.skill.name} ⚡]`;
        } else if (actor.skill.type === 'pierce') {
          rawDmg *= actor.skill.mult;
          effDef = Math.round(effDef * 0.4);
          tag = ` [${actor.skill.name} 🔥]`;
        } else if (actor.skill.type === 'drain') {
          rawDmg *= actor.skill.mult;
          const drain = Math.round(rawDmg * 0.25);
          actor.hp = Math.min(actor.maxHp, actor.hp + drain);
          tag = ` [${actor.skill.name} 🌌 +${drain}HP]`;
        } else if (actor.skill.type === 'omni') {
          rawDmg *= actor.skill.mult;
          effDef = Math.round(effDef * 0.5);
          const drain = Math.round(rawDmg * 0.25);
          actor.hp = Math.min(actor.maxHp, actor.hp + drain);
          tag = ` [${actor.skill.name} 🌟 +${drain}HP]`;
        }
      }

      // Chí mạng 16% + Kiếm Chiến + Pray
      const crit = Math.random() < 0.16 + (wp.critBonus || 0) + (actor.side === 'A' ? prayCritBonusA : 0);
      if (crit) rawDmg *= 1.5;

      let dmg = Math.max(5, Math.round(rawDmg - effDef * 0.55));
      if (tWp.dmgReduce) dmg = Math.max(4, Math.round(dmg * (1 - tWp.dmgReduce)));
      target.hp = Math.max(0, target.hp - dmg);

      // Nhẫn Hút Máu
      if (wp.lifesteal && dmg > 0) {
        actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(3, Math.round(dmg * wp.lifesteal)));
      }

      if ((crit || tag || target.hp === 0) && highlights.length < 4) {
        const ko = target.hp === 0 ? ' → HẠ GỤC! 💀' : '';
        highlights.push(`• Hiệp ${rounds}: ${actor.emoji} đánh ${target.emoji} -${dmg} HP${crit ? ' 💥' : ''}${tag}${ko}`);
      }
    }
  }

  const hpA = sideA.reduce((s, f) => s + f.hp, 0);
  const hpB = sideB.reduce((s, f) => s + f.hp, 0);
  const aWon = hpA > 0 && (hpB === 0 || hpA >= hpB);

  return { aWon, rounds, sideA, sideB, highlights };
}

function awardPetXp(user, team, xpGain) {
  const leveledUp = [];
  for (const f of team) {
    const pet = getPetInfo(user, f.id);
    pet.xp += xpGain;
    while (pet.xp >= petXpNeeded(pet.lv)) {
      pet.xp -= petXpNeeded(pet.lv);
      pet.lv += 1;
      leveledUp.push(`${f.emoji} ${f.name} → Lv.${pet.lv}`);
    }
  }
  return leveledUp;
}

function fmtTeamShort(team) {
  return team.map((f) => `${f.emoji} ${f.name} (Lv.${f.lv})`).join(' · ');
}

function fmtHpSummary(team) {
  return team.map((f) => `${f.emoji} ${f.hp}/${f.maxHp}`).join(' | ');
}

function renderTeam(user) {
  const team = resolveUserTeam(user);
  if (!team.length) {
    return '🐾 Bạn chưa có con thú nào trong vườn thú! Gõ `hunt` để đi săn rồi quay lại lập đội nhé.';
  }
  const totalCp = team.reduce((s, f) => s + f.cp, 0);
  const activeBatGem = getActiveGem(user, 'battle');
  const lines = [
    `⚔️ ĐỘI HÌNH CHIẾN ĐẤU CỦA ${user.name} (Tổng lực chiến: ${fmtNum(totalCp)} CP)`,
    '',
  ];
  team.forEach((f, i) => {
    const pet = getPetInfo(user, f.id);
    const need = petXpNeeded(pet.lv);
    const sk = f.skill ? ` | ⚡ ${f.skill.name}` : '';
    const wp = f.weapon ? ` | [${f.weapon.uid}] ${f.weapon.shortLabel}` : '';
    lines.push(`${i + 1}. ${f.emoji} ${f.name} (${TIERS[f.tier].label}) — Lv.${f.lv} (${pet.xp}/${need} XP)${wp}`);
    lines.push(`   ❤️ HP ${f.maxHp} · 🗡️ ATK ${f.atk} · 🛡️ DEF ${f.def} · 💨 SPD ${f.spd}${sk}`);
  });
  if (activeBatGem) {
    lines.push(`⚡ Ngọc Chiến Thần: ${activeBatGem.tierObj.emoji}⚔️ C${activeBatGem.tier} (còn ${activeBatGem.uses} trận PvE)`);
  }
  lines.push('');
  lines.push(`🏆 Thành tích: ${user.battle.wins} thắng / ${user.battle.losses} thua (Chuỗi: ${user.battle.streak} 🔥 · Kỷ lục: ${user.battle.bestStreak})`);
  lines.push('👉 `team auto` | `team set <thú1> <thú2> <thú3>` | `equip auto` (lắp trang bị) | `b` (chiến ngay!)');
  return lines.join('\n');
}

function runPvpMatch(challenger, defender, bet) {
  const teamA = resolveUserTeam(challenger);
  const teamB = resolveUserTeam(defender);
  if (!teamA.length) return `🐾 ${challenger.name} chưa có thú nào để đấu (gõ hunt trước)!`;
  if (!teamB.length) return `🐾 ${defender.name} chưa có thú nào trong vườn thú (bảo ${defender.name} gõ hunt trước)!`;

  if (bet > 0) {
    if (challenger.coins < bet) return `❌ ${challenger.name} không đủ ${fmtNum(bet)} xu để cược!`;
    if (defender.coins < bet) return `❌ ${defender.name} không đủ ${fmtNum(bet)} xu để nhận kèo!`;
  }

  const cpA = teamA.reduce((s, f) => s + f.cp, 0);
  const cpB = teamB.reduce((s, f) => s + f.cp, 0);
  const sim = simulateBattle(teamA, teamB);
  const winner = sim.aWon ? challenger : defender;
  const loser = sim.aWon ? defender : challenger;

  ensureBattleFields(challenger);
  ensureBattleFields(defender);
  winner.battle.wins += 1;
  winner.battle.pvpWins = (winner.battle.pvpWins || 0) + 1;
  winner.battle.streak += 1;
  if (winner.battle.streak > winner.battle.bestStreak) winner.battle.bestStreak = winner.battle.streak;
  loser.battle.losses += 1;
  loser.battle.streak = 0;

  if (bet > 0) {
    winner.coins += bet;
    loser.coins -= bet;
  }
  const petUpsW = awardPetXp(winner, sim.aWon ? teamA : teamB, 25);
  const petUpsL = awardPetXp(loser, sim.aWon ? teamB : teamA, 10);
  const lvUp = awardXp(winner, 20);
  const qMsg = trackQuest(challenger, 'battle', 1);
  saveDb();

  const first = [
    `⚔️ ĐẠI CHIẾN PVP${bet > 0 ? ` — CƯỢC ${fmtNum(bet)} XU` : ' (GIAO HỮU)'}!`,
    `🔵 ${challenger.name} (${fmtNum(cpA)} CP): ${fmtTeamShort(teamA)}`,
    `🔴 ${defender.name} (${fmtNum(cpB)} CP): ${fmtTeamShort(teamB)}`,
    '💥 Hai đội thú lao vào giao tranh ác liệt...',
  ].join('\n');

  const lines = [
    `🏆 KẾT QUẢ PVP (sau ${sim.rounds} hiệp): ${winner.name} CHIẾN THẮNG!`,
    ...(sim.highlights.length ? ['', ...sim.highlights] : []),
    '',
    `🔵 ${challenger.name}: ${fmtHpSummary(sim.sideA)}`,
    `🔴 ${defender.name}: ${fmtHpSummary(sim.sideB)}`,
    bet > 0
      ? `💰 ${winner.name} thắng +${fmtNum(bet)} xu (Ví: ${fmtNum(winner.coins)}) | ${loser.name} -${fmtNum(bet)} xu`
      : `✨ Trận giao hữu vui vẻ! (+25 Pet XP cho đội thắng, +10 Pet XP cho đội bạn)`,
  ];
  if (petUpsW.length) lines.push(`⬆️ Thú ${winner.name} lên cấp: ${petUpsW.join(', ')}`);
  if (petUpsL.length) lines.push(`⬆️ Thú ${loser.name} lên cấp: ${petUpsL.join(', ')}`);
  if (lvUp) lines.push(lvUp);

  return { first, delayMs: 2000, second: lines.join('\n') + qMsg };
}

function handleBattle(cmd, arg, user, meta = {}) {
  ensureBattleFields(user);

  // ── 1. Quản lý đội hình: team / tm / team auto / team set <id1> <id2> <id3> ──
  if (cmd === '/team' || cmd === '/doi' || cmd === '/tm') {
    const parts = arg.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return renderTeam(user);

    if (parts[0] === 'auto' || parts[0] === 'a') {
      const best = getBestTeamIds(user);
      if (!best.length) return '🐾 Bạn chưa có thú nào! Gõ hunt trước nhé.';
      user.team = best;
      saveDb();
      return `✨ Đã tự động xếp 3 thú mạnh nhất vào đội hình!\n\n${renderTeam(user)}`;
    }

    if (parts[0] === 'set') {
      const picks = parts.slice(1, 4);
      if (!picks.length) {
        return 'Cách dùng: team set <mã thú 1> [thú 2] [thú 3]\nVí dụ: team set rong kylan sutu (xem mã thú hoặc tên ở zoo)';
      }
      const chosen = [];
      for (const q of picks) {
        const found = ANIMALS.find((a) => a.id === q || a.name.toLowerCase() === q || a.name.toLowerCase().includes(q));
        if (!found) return `❌ Không tìm thấy thú "${q}".`;
        if ((user.zoo[found.id] || 0) <= 0) return `❌ Bạn chưa sở hữu ${found.emoji} ${found.name} trong vườn thú (zoo).`;
        if (!chosen.includes(found.id)) chosen.push(found.id);
      }
      user.team = chosen;
      saveDb();
      return `✅ Đã cập nhật đội hình!\n\n${renderTeam(user)}`;
    }
    return 'Cách dùng: team | team auto | team set <thú1> [thú2] [thú3]';
  }

  // ── 2. Nhận / Từ chối kèo PvP có cược xu ──
  if (cmd === '/acceptbattle' || cmd === '/nhan') {
    const ch = db.pvpChallenges && db.pvpChallenges[user.id];
    if (!ch) return '⚔️ Hiện không có lời thách đấu PvP nào gửi tới bạn.';
    delete db.pvpChallenges[user.id];
    if (Date.now() - ch.ts > 5 * 60 * 1000) {
      saveDb();
      return '⏳ Lời thách đấu đã hết hạn (quá 5 phút).';
    }
    const challenger = db.users[ch.fromId];
    if (!challenger) {
      saveDb();
      return '❌ Không tìm thấy người thách đấu.';
    }
    return runPvpMatch(challenger, user, ch.bet);
  }

  if (cmd === '/rejectbattle' || cmd === '/huykeo') {
    const ch = db.pvpChallenges && db.pvpChallenges[user.id];
    if (!ch) return '⚔️ Không có kèo thách đấu nào đang chờ.';
    delete db.pvpChallenges[user.id];
    saveDb();
    return `🏳️ ${user.name} đã từ chối kèo thách đấu của ${ch.fromName}.`;
  }

  // ── 3. Lệnh chính: battle / b / bt / pvp ──
  if (cmd === '/battle' || cmd === '/b' || cmd === '/bt' || cmd === '/bat' || cmd === '/pvp' || cmd === '/danh') {
    const trimmed = arg.trim();

    // 3A. Nếu có đối số → PvP với người chơi khác (vd: "battle Bob", "battle @Bob 500k", "pvp Minh Khoi 100k")
    if (trimmed) {
      const parts = trimmed.split(/\s+/).filter(Boolean);
      let bet = 0;
      let targetQuery = trimmed;

      const lastToken = parts[parts.length - 1];
      const parsedLast = parts.length >= 2 ? parseAmount(lastToken, user.coins, { maxCap: MAX_PVP_BET }) : null;
      if (parsedLast !== null && parsedLast > 0) {
        bet = parsedLast;
        targetQuery = parts.slice(0, -1).join(' ');
      }

      let target = null;
      if (meta && meta.mentionedUser && meta.mentionedUser.id) {
        if (String(meta.mentionedUser.id) === String(user.id)) return '❌ Không thể tự thách đấu chính mình!';
        target = getUser(meta.mentionedUser.id, meta.mentionedUser.name || targetQuery.replace(/^@+/, ''));
      } else {
        target = findUserByQuery(targetQuery, user.id);
      }

      if (!target) {
        return `❌ Không tìm thấy người chơi "${targetQuery}" (xem tên trong top, hoặc gõ battle trống để đấu với quái!).`;
      }

      const myTeam = resolveUserTeam(user);
      if (!myTeam.length) return '🐾 Bạn chưa có thú nào để đi đánh! Gõ hunt trước nhé.';
      const oppTeam = resolveUserTeam(target);
      if (!oppTeam.length) return `🐾 ${target.name} chưa có con thú nào trong vườn thú (bảo ${target.name} gõ hunt trước)!`;

      if (bet > 0) {
        if (bet > user.coins) return `❌ Ví bạn chỉ có ${fmtNum(user.coins)} xu.`;
        if (bet > target.coins) return `❌ Ví của ${target.name} chỉ có ${fmtNum(target.coins)} xu (không đủ kèo).`;
        if (!db.pvpChallenges) db.pvpChallenges = {};
        db.pvpChallenges[target.id] = { fromId: user.id, fromName: user.name, bet, ts: Date.now() };
        saveDb();
        return `⚔️ THÁCH ĐẤU PVP!\n${user.name} thách đấu đội thú của ${target.name} — cược ${fmtNum(bet)} xu!\n👉 ${target.name} nhắn: nhan (nhận kèo) hoặc huykeo (từ chối) trong 5 phút!`;
      }

      // Đấu giao hữu không cược → vào trận ngay 2 tin nhắn!
      return runPvpMatch(user, target, 0);
    }

    // 3B. Không có đối số → Đấu PvE với Quái / Boss hoang dã (chuẩn OwO b!)
    const cd = checkCooldown(user, 'battle', 15 * 1000);
    if (cd > 0) return `⏳ Đội thú đang hồi sức! Chờ ${formatDuration(cd)} nữa rồi battle tiếp nhé.`;

    const myTeam = resolveUserTeam(user);
    if (!myTeam.length) {
      return '🐾 Bạn chưa có thú nào để ra trận!\n👉 Gõ hunt để bắt vài con thú đầu tiên rồi gõ battle (hoặc b) nhé!';
    }

    setCooldown(user, 'battle');
    const usedBatGem = consumeActiveGem(user, 'battle');
    const prayInfo = getPrayLuck(user);
    const isBoss = Math.random() < 0.15;
    const enemy = buildEnemyTeam(myTeam, isBoss);

    const battleTeam = usedBatGem
      ? myTeam.map((f) => {
          const m = 1 + usedBatGem.tierObj.battleStat;
          const maxHp = Math.round(f.maxHp * m);
          const atk = Math.round(f.atk * m);
          const def = Math.round(f.def * m);
          const cp = Math.round(maxHp * 0.7 + atk * 3.2 + def * 2.1 + f.spd * 1.5);
          return { ...f, maxHp, hp: maxHp, atk, def, cp };
        })
      : myTeam;

    const myCp = battleTeam.reduce((s, f) => s + f.cp, 0);
    const enemyCp = enemy.fighters.reduce((s, f) => s + f.cp, 0);
    const sim = simulateBattle(battleTeam, enemy.fighters, { prayPctA: prayInfo.pct });

    const rewardLines = [];
    let petUps = [];
    let lvUp = '';

    if (sim.aWon) {
      user.battle.wins += 1;
      user.battle.streak += 1;
      if (user.battle.streak > user.battle.bestStreak) user.battle.bestStreak = user.battle.streak;

      const baseXu = randInt(75, 165) + Math.min(user.battle.streak * 12, 180) + Math.round(myCp / 25);
      let gainXu = isBoss ? Math.round(baseXu * 2.4) : baseXu;
      if (user.vip) gainXu = Math.round(gainXu * 1.2);
      let petXp = isBoss ? 45 : 22;
      if (usedBatGem) {
        gainXu = Math.round(gainXu * (1 + usedBatGem.tierObj.battleReward));
        petXp = Math.round(petXp * (1 + usedBatGem.tierObj.battleReward));
      }

      user.coins += gainXu;
      lvUp = awardXp(user, isBoss ? 30 : 15);
      petUps = awardPetXp(user, myTeam, petXp);
      rewardLines.push(`🎁 Thưởng: +${fmtNum(gainXu)} xu · +${petXp} Pet XP`);

      const dropRoll = Math.random();
      const luckDropBoost = Math.max(0, prayInfo.pct / 400);
      if (isBoss && dropRoll < 0.30 + luckDropBoost) {
        user.inv.wbox = (user.inv.wbox || 0) + 1;
        rewardLines.push('🧰 BOSS RƠI ĐỒ: +1 Hòm Trang Bị! (`open wbox`)');
      } else if (isBoss && dropRoll < 0.65 + luckDropBoost) {
        user.inv.crate = (user.inv.crate || 0) + 1;
        rewardLines.push('📦 BOSS RƠI ĐỒ: +1 Hòm Ngọc! (`open crate`)');
      } else if (dropRoll < 0.14 + luckDropBoost) {
        user.inv.lootbox = (user.inv.lootbox || 0) + 1;
        rewardLines.push('🎁 Nhặt được +1 Hòm Quà! (`open lootbox`)');
      }
    } else {
      user.battle.losses += 1;
      user.battle.streak = 0;
      const consolationXp = 8;
      petUps = awardPetXp(user, myTeam, consolationXp);
      rewardLines.push(`💪 Đội thú rút kinh nghiệm nhận +${consolationXp} Pet XP (lắp trang bị \`equip auto\` hoặc đeo Ngọc Chiến Thần \`use ngoc\`!)`);
    }

    const qMsg = trackQuest(user, 'battle', 1);
    saveDb();

    const gemLineFirst = usedBatGem
      ? `\n⚡ ${usedBatGem.tierObj.emoji}⚔️ Ngọc Chiến Thần C${usedBatGem.tier} kích hoạt (+${Math.round(usedBatGem.tierObj.battleStat * 100)}% sức mạnh PvE)!`
      : '';
    const first = [
      `⚔️ ${user.name} (${fmtNum(myCp)} CP) chạm trán ${enemy.teamName} (${fmtNum(enemyCp)} CP)!`,
      `🔵 Đội bạn: ${fmtTeamShort(battleTeam)}`,
      `🔴 Đối thủ: ${fmtTeamShort(enemy.fighters)}`,
      `💥 Trận chiến đang diễn ra kịch tính...${gemLineFirst}`,
    ].join('\n');

    const gemLineSecond = usedBatGem
      ? (usedBatGem.depleted
          ? `\n💥 Ngọc Chiến Thần C${usedBatGem.tier} vừa hết lượt!`
          : `\n⚡ Ngọc Chiến Thần C${usedBatGem.tier} còn ${usedBatGem.left} trận`)
      : '';
    const secondLines = [
      sim.aWon
        ? `🏆 CHIẾN THẮNG${isBoss ? ' BOSS' : ''}! (sau ${sim.rounds} hiệp)`
        : `💀 THẤT BẠI! (sau ${sim.rounds} hiệp)`,
      ...(sim.highlights.length ? ['', ...sim.highlights] : []),
      '',
      `🔵 Máu còn lại: ${fmtHpSummary(sim.sideA)}`,
      `🔴 Đối thủ: ${fmtHpSummary(sim.sideB)}`,
      ...rewardLines,
      `💰 Ví: ${fmtNum(user.coins)} xu | 🔥 Chuỗi thắng: ${user.battle.streak} (Kỷ lục: ${user.battle.bestStreak})${gemLineSecond}`,
    ];
    if (petUps.length) secondLines.push(`⬆️ Thú lên cấp: ${petUps.join(', ')}`);
    if (lvUp) secondLines.push(lvUp);

    return { first, delayMs: 2000, second: secondLines.join('\n') + qMsg };
  }

  return null;
}

module.exports = { handleBattle, getTeamPower, resolveUserTeam };

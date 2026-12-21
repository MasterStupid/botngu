'use strict';

const { saveDb, fmtNum, parseAmount, pickRandom, randInt } = require('./store');

// 6 bậc độ hiếm Trang bị cho thú (đồng bộ với bảng độ hiếm thú)
const WEAPON_TIERS = {
  common:   { rank: 1, emoji: '⚪', label: 'Thường',      weight: 420, mult: 1.0, sell: 150 },
  uncommon: { rank: 2, emoji: '🟢', label: 'Khá',         weight: 270, mult: 1.4, sell: 350 },
  rare:     { rank: 3, emoji: '🔵', label: 'Hiếm',        weight: 170, mult: 1.9, sell: 800 },
  epic:     { rank: 4, emoji: '🟣', label: 'Sử thi',      weight: 90,  mult: 2.6, sell: 1800 },
  mythical: { rank: 5, emoji: '🟠', label: 'Huyền thoại', weight: 38,  mult: 3.5, sell: 4200 },
  fabled:   { rank: 6, emoji: '🔴', label: 'Bí ẩn',       weight: 12,  mult: 4.8, sell: 10000 },
  special:  { rank: 7, emoji: '🌟', label: 'Đặc biệt',    weight: 4,   mult: 6.2, sell: 25000 },
};

const WEAPON_TIER_ALIAS = {
  common: 'common', thuong: 'common', c: 'common',
  uncommon: 'uncommon', kha: 'uncommon', u: 'uncommon',
  rare: 'rare', hiem: 'rare', r: 'rare',
  epic: 'epic', suthi: 'epic', e: 'epic',
  mythical: 'mythical', huyenthoai: 'mythical', m: 'mythical',
  fabled: 'fabled', bian: 'fabled', f: 'fabled',
  special: 'special', dacbiet: 'special', sp: 'special',
};

// 6 loại Trang bị chuẩn OwO/RPG cho thú chiến đấu
const WEAPON_KINDS = {
  sword: {
    id: 'sword',
    emoji: '⚔️',
    name: 'Kiếm Chiến',
    stats: { hp: 10, atk: 18, def: 2, spd: 3 },
    passive: { critBonus: 0.12 },
    passiveText: '+12% chí mạng',
  },
  shield: {
    id: 'shield',
    emoji: '🛡️',
    name: 'Khiên Thần',
    stats: { hp: 55, atk: 4, def: 14, spd: 0 },
    passive: { dmgReduce: 0.12 },
    passiveText: 'giảm 12% sát thương nhận',
  },
  staff: {
    id: 'staff',
    emoji: '🪄',
    name: 'Trượng Phép',
    stats: { hp: 20, atk: 14, def: 4, spd: 4 },
    passive: { skillBonus: 0.18 },
    passiveText: '+18% tỉ lệ tung kỹ năng',
  },
  bow: {
    id: 'bow',
    emoji: '🏹',
    name: 'Cung Tốc Độ',
    stats: { hp: 12, atk: 13, def: 2, spd: 12 },
    passive: { dodgeChance: 0.14 },
    passiveText: '+14% né đòn',
  },
  ring: {
    id: 'ring',
    emoji: '💍',
    name: 'Nhẫn Hút Máu',
    stats: { hp: 25, atk: 12, def: 4, spd: 4 },
    passive: { lifesteal: 0.18 },
    passiveText: 'hút 18% máu theo sát thương',
  },
  crown: {
    id: 'crown',
    emoji: '👑',
    name: 'Vương Miện Hồi Sinh',
    stats: { hp: 38, atk: 11, def: 9, spd: 5 },
    passive: { regenPct: 0.06 },
    passiveText: 'hồi 6% HP mỗi hiệp',
  },
};

const WEAPON_KIND_LIST = Object.values(WEAPON_KINDS);
const MAX_WEAPON_LV = 10;

function stripAccents(str) {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function ensureWeaponData(user) {
  if (!Array.isArray(user.weapons)) user.weapons = [];
  if (typeof user.nextWeaponSeq !== 'number' || user.nextWeaponSeq < 1) {
    let maxNum = 0;
    for (const w of user.weapons) {
      const m = String(w.uid || '').match(/^w(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    user.nextWeaponSeq = maxNum + 1;
  }
  return user.weapons;
}

function computeWeaponStats(w) {
  const kind = WEAPON_KINDS[w.kind] || WEAPON_KINDS.sword;
  const tier = WEAPON_TIERS[w.tier] || WEAPON_TIERS.common;
  const lv = Math.max(1, Math.min(MAX_WEAPON_LV, w.lv || 1));
  const lvMult = 1 + (lv - 1) * 0.15;
  const mult = tier.mult * lvMult;
  const hp = Math.round(kind.stats.hp * mult);
  const atk = Math.round(kind.stats.atk * mult);
  const def = Math.round(kind.stats.def * mult);
  const spd = Math.round(kind.stats.spd * (1 + (tier.rank - 1) * 0.25 + (lv - 1) * 0.08));
  const power = Math.round(hp * 0.7 + atk * 3.2 + def * 2.1 + spd * 1.5);
  return {
    hp,
    atk,
    def,
    spd,
    power,
    passive: kind.passive,
    passiveText: kind.passiveText,
    label: `${tier.emoji}${kind.emoji} ${kind.name}${lv > 1 ? ` +${lv - 1}` : ''} (${tier.label})`,
    shortLabel: `${tier.emoji}${kind.emoji} ${kind.name}${lv > 1 ? `+${lv - 1}` : ''}`,
    sellValue: Math.round(tier.sell * (1 + (lv - 1) * 0.25)),
    upgradeCost: Math.round(250 * tier.rank * lv),
  };
}

function rollWeaponTier(prayLuckMult = 1) {
  const entries = Object.entries(WEAPON_TIERS);
  const weighted = entries.map(([key, t]) => {
    let w = t.weight;
    if (prayLuckMult > 1) {
      if (key === 'common') w = Math.max(150, Math.round(w / Math.sqrt(prayLuckMult)));
      else if (key === 'rare') w = Math.round(w * (1 + (prayLuckMult - 1) * 0.5));
      else if (key === 'epic') w = Math.round(w * (1 + (prayLuckMult - 1) * 0.8));
      else if (key === 'mythical' || key === 'fabled' || key === 'special') w = Math.round(w * prayLuckMult);
    }
    return [key, w];
  });
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [key, w] of weighted) {
    r -= w;
    if (r <= 0) return key;
  }
  return 'common';
}

function createWeaponForUser(user, { tier = null, kind = null, prayLuckMult = 1 } = {}) {
  ensureWeaponData(user);
  const chosenTier = tier && WEAPON_TIERS[tier] ? tier : rollWeaponTier(prayLuckMult);
  const chosenKind = kind && WEAPON_KINDS[kind] ? kind : pickRandom(WEAPON_KIND_LIST).id;
  const uid = `w${user.nextWeaponSeq++}`;
  const weapon = {
    uid,
    kind: chosenKind,
    tier: chosenTier,
    lv: 1,
    petId: null,
  };
  user.weapons.push(weapon);
  return weapon;
}

function getEquippedWeapon(user, animalId) {
  ensureWeaponData(user);
  const w = user.weapons.find((x) => x.petId === animalId);
  if (!w) return null;
  return { ...w, ...computeWeaponStats(w) };
}

function findAnimalByQuery(query, ANIMALS) {
  const q = stripAccents(query).trim();
  if (!q) return null;
  return (
    ANIMALS.find((a) => a.id === q) ||
    ANIMALS.find((a) => stripAccents(a.name) === q) ||
    ANIMALS.find((a) => stripAccents(a.name).includes(q) || a.id.includes(q)) ||
    null
  );
}

function renderWeapons(user, ANIMAL_BY_ID) {
  ensureWeaponData(user);
  if (!user.weapons.length) {
    return [
      `🧰 KHO TRANG BỊ THÚ CỦA ${user.name}: (Trống)`,
      '• Mua Hòm Trang Bị bằng `buy wbox` (1,200 xu) rồi mở `open wbox`!',
      '• Hoặc săn **Boss Battle** (`b`) và hoàn thành **Weekly Quest** (`quest`) để rơi Hòm Trang Bị miễn phí!',
    ].join('\n');
  }

  const sorted = [...user.weapons].sort((a, b) => computeWeaponStats(b).power - computeWeaponStats(a).power);
  const shown = sorted.slice(0, 15);
  const lines = [`🧰 KHO TRANG BỊ THÚ CỦA ${user.name} (${user.weapons.length} món)`];
  for (const w of shown) {
    const st = computeWeaponStats(w);
    const pet = w.petId && ANIMAL_BY_ID[w.petId] ? ANIMAL_BY_ID[w.petId] : null;
    const ownerTag = pet ? ` → đang đeo: ${pet.emoji} ${pet.name}` : '';
    lines.push(`• [${w.uid}] ${st.label} (${fmtNum(st.power)} CP)${ownerTag}`);
    lines.push(`   +${st.hp}HP +${st.atk}ATK +${st.def}DEF +${st.spd}SPD | ${st.passiveText}`);
  }
  if (sorted.length > shown.length) {
    lines.push(`... và ${sorted.length - shown.length} trang bị khác (dùng \`equip sell thuong\` để bán bớt).`);
  }
  lines.push('');
  lines.push('👉 Lệnh nhanh:');
  lines.push('• `equip auto` — Tự lắp trang bị mạnh nhất cho 3 thú trong đội hình');
  lines.push('• `equip <mã> <tên thú>` — Lắp cho thú (vd: `equip w1 rong`)');
  lines.push('• `unequip <tên thú|mã>` — Tháo trang bị');
  lines.push('• `equip upgrade <mã>` — Cường hóa trang bị (+15% chỉ số/cấp)');
  lines.push('• `equip sell <mã|thuong|kha|hiem|all>` — Bán trang bị chưa đeo lấy xu');
  return lines.join('\n');
}

function handleWeapons(cmd, arg, user, { ANIMALS, ANIMAL_BY_ID, resolveUserTeam, trackQuest }) {
  ensureWeaponData(user);

  if (cmd === '/unequip' || cmd === '/thao' || cmd === '/ueq') {
    const q = arg.trim();
    if (!q) return 'Cách dùng: `unequip <mã trang bị hoặc tên thú>` (vd: `unequip w1` hoặc `unequip rong`)';
    const byUid = user.weapons.find((w) => w.uid.toLowerCase() === q.toLowerCase());
    if (byUid) {
      if (!byUid.petId) return `🧰 Trang bị [${byUid.uid}] hiện không gắn trên thú nào.`;
      const pet = ANIMAL_BY_ID[byUid.petId];
      byUid.petId = null;
      saveDb();
      return `✅ Đã tháo [${byUid.uid}] ${computeWeaponStats(byUid).shortLabel} khỏi ${pet ? `${pet.emoji} ${pet.name}` : 'thú'}.`;
    }
    const animal = findAnimalByQuery(q, ANIMALS);
    if (!animal) return `❌ Không tìm thấy thú hoặc trang bị "${q}".`;
    const w = user.weapons.find((x) => x.petId === animal.id);
    if (!w) return `🐾 ${animal.emoji} ${animal.name} hiện không đeo trang bị nào.`;
    w.petId = null;
    saveDb();
    return `✅ Đã tháo [${w.uid}] ${computeWeaponStats(w).shortLabel} khỏi ${animal.emoji} ${animal.name}.`;
  }

  if (cmd === '/equip' || cmd === '/trangbi' || cmd === '/weapon' || cmd === '/wp' || cmd === '/weapons' || cmd === '/eq' || cmd === '/tb') {
    const trimmed = arg.trim();
    if (!trimmed) return renderWeapons(user, ANIMAL_BY_ID);

    const parts = trimmed.split(/\s+/).filter(Boolean);
    const sub = parts[0].toLowerCase();

    // 1. Tự động trang bị mạnh nhất cho đội hình 3 thú
    if (sub === 'auto' || sub === 'a') {
      const team = resolveUserTeam(user);
      if (!team.length) return '🐾 Bạn chưa có thú nào trong đội hình! Gõ `hunt` trước nhé.';
      if (!user.weapons.length) return '🧰 Bạn chưa có trang bị nào! Mua `buy wbox` rồi `open wbox` nhé.';
      // Tháo các trang bị hiện đang gắn vào team trước để sắp lại tối ưu
      for (const w of user.weapons) {
        if (team.some((f) => f.id === w.petId)) w.petId = null;
      }
      const avail = user.weapons
        .filter((w) => !w.petId)
        .sort((a, b) => computeWeaponStats(b).power - computeWeaponStats(a).power);
      const assigned = [];
      for (const fighter of team) {
        const best = avail.shift();
        if (!best) break;
        best.petId = fighter.id;
        assigned.push(`• ${fighter.emoji} ${fighter.name} ← [${best.uid}] ${computeWeaponStats(best).label}`);
      }
      if (!assigned.length) return '🧰 Không còn trang bị trống nào để lắp (hãy `unequip` từ thú khác trước).';
      const qMsg = trackQuest ? trackQuest(user, 'equip', 1) : '';
      saveDb();
      return `✨ ĐÃ TỰ ĐỘNG LẮP TRANG BỊ MẠNH NHẤT CHO ĐỘI HÌNH:\n${assigned.join('\n')}${qMsg}`;
    }

    // 2. Cường hóa trang bị: equip upgrade <uid> [times]
    if (['upgrade', 'nangcap', 'up', 'cuonghoa'].includes(sub)) {
      const uid = (parts[1] || '').toLowerCase();
      const w = user.weapons.find((x) => x.uid.toLowerCase() === uid);
      if (!w) return 'Cách dùng: `equip upgrade <mã>` (vd: `equip upgrade w1` — xem mã trong `trangbi`).';
      if (w.lv >= MAX_WEAPON_LV) return `✨ [${w.uid}] đã đạt cường hóa tối đa (+${MAX_WEAPON_LV - 1})!`;
      const stBefore = computeWeaponStats(w);
      if (user.coins < stBefore.upgradeCost) {
        return `❌ Cần ${fmtNum(stBefore.upgradeCost)} xu để cường hóa [${w.uid}] lên +${w.lv} (ví hiện có ${fmtNum(user.coins)} xu).`;
      }
      user.coins -= stBefore.upgradeCost;
      w.lv += 1;
      const stAfter = computeWeaponStats(w);
      saveDb();
      return [
        `🔨 CƯỜNG HÓA THÀNH CÔNG! (-${fmtNum(stBefore.upgradeCost)} xu)`,
        `• [${w.uid}] ${stAfter.label}`,
        `• Lực chiến: ${fmtNum(stBefore.power)} → ${fmtNum(stAfter.power)} CP`,
        `• Chỉ số: +${stAfter.hp}HP +${stAfter.atk}ATK +${stAfter.def}DEF +${stAfter.spd}SPD`,
        `💰 Ví còn: ${fmtNum(user.coins)} xu`,
      ].join('\n');
    }

    // 3. Bán / phân rã trang bị chưa đeo: equip sell <uid | tier | all>
    if (['sell', 'sl', 'ban', 'scrap', 'xoa'].includes(sub)) {
      const target = (parts[1] || '').toLowerCase();
      if (!target) return 'Cách dùng: `equip sell <mã | thuong | kha | hiem | all>` (chỉ bán trang bị chưa đeo).';
      const byUid = user.weapons.find((x) => x.uid.toLowerCase() === target);
      if (byUid) {
        if (byUid.petId) return `⚠️ [${byUid.uid}] đang được thú đeo! Gõ \`unequip ${byUid.uid}\` trước khi bán.`;
        const st = computeWeaponStats(byUid);
        user.weapons = user.weapons.filter((x) => x.uid !== byUid.uid);
        user.coins += st.sellValue;
        saveDb();
        return `💰 Đã bán [${byUid.uid}] ${st.shortLabel} nhận +${fmtNum(st.sellValue)} xu!\n💳 Ví: ${fmtNum(user.coins)} xu`;
      }
      const tierFilter = WEAPON_TIER_ALIAS[target] || null;
      const sellAll = ['all', 'het', 'hết'].includes(target);
      if (!tierFilter && !sellAll) return `❌ Không tìm thấy mã trang bị hoặc bậc "${target}".`;

      const toSell = user.weapons.filter((w) => !w.petId && (sellAll ? ['common', 'uncommon', 'rare'].includes(w.tier) : w.tier === tierFilter));
      if (!toSell.length) return '🧰 Không có trang bị chưa đeo nào khớp điều kiện để bán.';
      const sellSet = new Set(toSell.map((w) => w.uid));
      let gain = 0;
      for (const w of toSell) gain += computeWeaponStats(w).sellValue;
      user.weapons = user.weapons.filter((w) => !sellSet.has(w.uid));
      user.coins += gain;
      saveDb();
      return `💰 Đã bán ${fmtNum(toSell.length)} trang bị dư thu về +${fmtNum(gain)} xu!\n💳 Ví hiện tại: ${fmtNum(user.coins)} xu`;
    }

    // 4. Lắp trang bị cho thú: equip <uid> <tên/mã thú>
    const w = user.weapons.find((x) => x.uid.toLowerCase() === sub);
    if (!w) {
      return `❌ Không tìm thấy trang bị "${parts[0]}". Gõ \`trangbi\` để xem danh sách mã (w1, w2...) hoặc gõ \`equip auto\`.`;
    }
    const petQuery = parts.slice(1).join(' ');
    if (!petQuery) return `Cách dùng: \`equip ${w.uid} <tên hoặc mã thú>\` (vd: \`equip ${w.uid} rong\`).`;

    const animal = findAnimalByQuery(petQuery, ANIMALS);
    if (!animal) return `❌ Không tìm thấy thú "${petQuery}".`;
    if ((user.zoo[animal.id] || 0) <= 0) return `❌ Bạn chưa sở hữu ${animal.emoji} ${animal.name} trong vườn thú (zoo).`;

    // Tháo trang bị cũ trên thú đó (nếu có)
    for (const other of user.weapons) {
      if (other.petId === animal.id && other.uid !== w.uid) other.petId = null;
    }
    w.petId = animal.id;
    const st = computeWeaponStats(w);
    const qMsg = trackQuest ? trackQuest(user, 'equip', 1) : '';
    saveDb();
    return [
      `✅ Đã lắp [${w.uid}] ${st.label} cho ${animal.emoji} ${animal.name}!`,
      `• Cộng thêm: +${st.hp}HP +${st.atk}ATK +${st.def}DEF +${st.spd}SPD (+${fmtNum(st.power)} CP)`,
      `• Nội tại: ${st.passiveText}`,
      '👉 Gõ `team` xem đội hình hoặc `b` để ra trận ngay!',
    ].join('\n') + qMsg;
  }

  return null;
}

module.exports = {
  WEAPON_TIERS,
  WEAPON_KINDS,
  ensureWeaponData,
  computeWeaponStats,
  createWeaponForUser,
  getEquippedWeapon,
  handleWeapons,
};

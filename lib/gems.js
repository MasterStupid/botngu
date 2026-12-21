'use strict';

const { saveDb, fmtNum, parseAmount, pickRandom } = require('./store');

// 7 cấp bậc Ngọc chuẩn OwO (C1 Thường -> C7 Bí ẩn)
const GEM_TIERS = [
  { level: 1, key: 'common',    short: 'c', emoji: '⚪', label: 'Thường',        weight: 380, huntAdd: 1, luckMult: 1.3,  battleStat: 0.10, battleReward: 0.20, uses: 10 },
  { level: 2, key: 'uncommon',  short: 'u', emoji: '🟢', label: 'Khá',           weight: 270, huntAdd: 2, luckMult: 1.7,  battleStat: 0.18, battleReward: 0.35, uses: 15 },
  { level: 3, key: 'rare',      short: 'r', emoji: '🔵', label: 'Hiếm',          weight: 180, huntAdd: 3, luckMult: 2.3,  battleStat: 0.28, battleReward: 0.55, uses: 20 },
  { level: 4, key: 'epic',      short: 'e', emoji: '🟣', label: 'Sử thi',        weight: 100, huntAdd: 4, luckMult: 3.2,  battleStat: 0.40, battleReward: 0.80, uses: 25 },
  { level: 5, key: 'mythical',  short: 'm', emoji: '🟠', label: 'Huyền thoại',   weight: 45,  huntAdd: 5, luckMult: 4.5,  battleStat: 0.52, battleReward: 1.05, uses: 35 },
  { level: 6, key: 'legendary', short: 'l', emoji: '🟡', label: 'Truyền thuyết', weight: 20,  huntAdd: 6, luckMult: 6.5,  battleStat: 0.65, battleReward: 1.30, uses: 45 },
  { level: 7, key: 'fabled',    short: 'f', emoji: '🔴', label: 'Bí ẩn',         weight: 5,   huntAdd: 8, luckMult: 10.0, battleStat: 0.80, battleReward: 1.60, uses: 60 },
];

const GEM_TIER_BY_LEVEL = Object.fromEntries(GEM_TIERS.map((t) => [t.level, t]));

// 3 loại Ngọc (tương ứng 3 ô đeo độc lập)
const GEM_TYPES = {
  hg: {
    prefix: 'hg',
    slot: 'hunt',
    icon: '💎',
    name: 'Ngọc Săn Thú',
    shortName: 'Săn',
    aliases: ['hg', 'huntgem', 'hunt', 'san', 'ngocsan'],
    effectText: (t) => `+${t.huntAdd} thú/lần săn (${t.uses} lượt)`,
  },
  lg: {
    prefix: 'lg',
    slot: 'luck',
    icon: '✨',
    name: 'Ngọc May Mắn',
    shortName: 'May Mắn',
    aliases: ['lg', 'luckgem', 'luck', 'may', 'mayman', 'ngocmay'],
    effectText: (t) => `x${t.luckMult} tỉ lệ thú hiếm+ (${t.uses} lượt)`,
  },
  bg: {
    prefix: 'bg',
    slot: 'battle',
    icon: '⚔️',
    name: 'Ngọc Chiến Thần',
    shortName: 'Chiến Thần',
    aliases: ['bg', 'battlegem', 'battle', 'chien', 'ngocchien', 'empower'],
    effectText: (t) => `+${Math.round(t.battleStat * 100)}% lực PvE, +${Math.round(t.battleReward * 100)}% xu & Pet XP (${t.uses} trận)`,
  },
};

const GEM_TYPE_LIST = [GEM_TYPES.hg, GEM_TYPES.lg, GEM_TYPES.bg];

// Bản đồ đầy đủ 21 mã ngọc: hg1..hg7, lg1..lg7, bg1..bg7
const GEM_ITEMS = {};
for (const type of GEM_TYPE_LIST) {
  for (const tier of GEM_TIERS) {
    const id = `${type.prefix}${tier.level}`;
    GEM_ITEMS[id] = {
      id,
      prefix: type.prefix,
      slot: type.slot,
      level: tier.level,
      tier,
      type,
      name: `${tier.emoji}${type.icon} ${type.name} C${tier.level} (${tier.label})`,
      shortLabel: `${tier.emoji}${type.icon} ${type.shortName} C${tier.level}`,
    };
  }
}

function isGemId(key) {
  return Boolean(GEM_ITEMS[String(key || '').toLowerCase()]);
}

function getGemMeta(key) {
  return GEM_ITEMS[String(key || '').toLowerCase()] || null;
}

/**
 * Chuẩn hóa & di cư dữ liệu ngọc cũ (user.inv.huntgem -> hg1, user.buffs.huntGemUses -> buffs.gems.hunt)
 * Đảm bảo người chơi cũ trên VPS không mất 1 viên ngọc hay 1 lượt buff nào.
 */
function ensureGemData(user) {
  if (!user.inv || typeof user.inv !== 'object') user.inv = {};
  if (!user.buffs || typeof user.buffs !== 'object') user.buffs = { luckyUses: 0, huntGemUses: 0 };
  if (!user.buffs.gems || typeof user.buffs.gems !== 'object') user.buffs.gems = {};

  // Di cư kho huntgem cũ -> hg1 (Ngọc Săn Thú C1)
  if (typeof user.inv.huntgem === 'number' && user.inv.huntgem > 0) {
    user.inv.hg1 = (user.inv.hg1 || 0) + user.inv.huntgem;
    delete user.inv.huntgem;
  }
  // Di cư buff huntGemUses cũ -> gems.hunt (C1)
  if (typeof user.buffs.huntGemUses === 'number' && user.buffs.huntGemUses > 0) {
    if (!user.buffs.gems.hunt || user.buffs.gems.hunt.uses <= 0) {
      user.buffs.gems.hunt = { tier: 1, uses: user.buffs.huntGemUses };
    } else {
      user.buffs.gems.hunt.uses += user.buffs.huntGemUses;
    }
    user.buffs.huntGemUses = 0;
  }

  for (const slot of ['hunt', 'luck', 'battle']) {
    const g = user.buffs.gems[slot];
    if (g && (typeof g.uses !== 'number' || g.uses <= 0 || !GEM_TIER_BY_LEVEL[g.tier])) {
      delete user.buffs.gems[slot];
    }
  }
  return user.buffs.gems;
}

function getActiveGem(user, slot) {
  const gems = ensureGemData(user);
  const active = gems[slot];
  if (!active || active.uses <= 0) return null;
  const tier = GEM_TIER_BY_LEVEL[active.tier] || GEM_TIERS[0];
  return { ...active, tierObj: tier };
}

function consumeActiveGem(user, slot) {
  const gems = ensureGemData(user);
  const active = gems[slot];
  if (!active || active.uses <= 0) return null;
  const tier = GEM_TIER_BY_LEVEL[active.tier] || GEM_TIERS[0];
  active.uses -= 1;
  const left = active.uses;
  const depleted = left <= 0;
  if (depleted) delete gems[slot];
  return { tier: active.tier, tierObj: tier, left: Math.max(0, left), depleted };
}

function rollGemTier() {
  const total = GEM_TIERS.reduce((s, t) => s + t.weight, 0);
  let r = Math.random() * total;
  for (const t of GEM_TIERS) {
    r -= t.weight;
    if (r <= 0) return t;
  }
  return GEM_TIERS[0];
}

function rollCrateGem() {
  const type = pickRandom(GEM_TYPE_LIST);
  const tier = rollGemTier();
  return GEM_ITEMS[`${type.prefix}${tier.level}`];
}

/**
 * Tìm mã ngọc từ đầu vào linh hoạt của người dùng:
 * - "hg3", "lg5", "bg7"
 * - "huntgem3", "luckgem2", "battlegem4"
 * - "hg_rare", "hunt_epic", "lg_fabled"
 * - "huntgem" / "hg" / "lg" / "bg" (tự lấy viên cấp cao nhất người chơi đang sở hữu, hoặc C1 nếu không có)
 */
function resolveGemToken(rawToken, user) {
  const tok = String(rawToken || '').toLowerCase().trim();
  if (!tok) return null;
  if (GEM_ITEMS[tok]) return GEM_ITEMS[tok];

  // Dạng <type><level> hoặc <type>_<tier> (vd: huntgem4, lg_mythical, bg_c, hg7)
  const mNum = tok.match(/^([a-z]+)[_-]?([1-7])$/);
  if (mNum) {
    const [, rawType, lvStr] = mNum;
    const type = GEM_TYPE_LIST.find((t) => t.aliases.includes(rawType));
    if (type) return GEM_ITEMS[`${type.prefix}${lvStr}`];
  }
  const mTier = tok.match(/^([a-z]+)[_-]([a-z]+)$/);
  if (mTier) {
    const [, rawType, rawTier] = mTier;
    const type = GEM_TYPE_LIST.find((t) => t.aliases.includes(rawType));
    const tier = GEM_TIERS.find((x) => x.key === rawTier || x.short === rawTier);
    if (type && tier) return GEM_ITEMS[`${type.prefix}${tier.level}`];
  }

  // Chỉ gõ tên loại ("huntgem", "hg", "luckgem", "lg", "battlegem", "bg") -> chọn viên cấp cao nhất có trong kho
  const type = GEM_TYPE_LIST.find((t) => t.aliases.includes(tok));
  if (type) {
    if (user) {
      ensureGemData(user);
      for (let lv = 7; lv >= 1; lv--) {
        const id = `${type.prefix}${lv}`;
        if ((user.inv[id] || 0) > 0) return GEM_ITEMS[id];
      }
    }
    return GEM_ITEMS[`${type.prefix}1`];
  }
  return null;
}

function equipGem(user, gemMeta, qty = 1, { force = false } = {}) {
  ensureGemData(user);
  const owned = user.inv[gemMeta.id] || 0;
  if (owned <= 0) {
    return { ok: false, msg: `❌ Bạn không có ${gemMeta.name} [${gemMeta.id}] trong kho.` };
  }
  const actual = Math.min(Math.max(1, qty), owned);
  const slot = gemMeta.slot;
  const cur = user.buffs.gems[slot];

  if (cur && cur.uses > 0) {
    if (cur.tier === gemMeta.level) {
      user.inv[gemMeta.id] -= actual;
      if (user.inv[gemMeta.id] <= 0) delete user.inv[gemMeta.id];
      const addUses = actual * gemMeta.tier.uses;
      cur.uses += addUses;
      return {
        ok: true,
        msg: `${gemMeta.name}: đã nạp thêm ${fmtNum(actual)} viên (+${fmtNum(addUses)} lượt → tổng ${fmtNum(cur.uses)} lượt)!`,
      };
    }
    if (cur.tier > gemMeta.level && !force) {
      const curMeta = GEM_ITEMS[`${gemMeta.prefix}${cur.tier}`];
      return {
        ok: false,
        msg: `⚠️ Ô ${gemMeta.type.name} đang đeo ${curMeta.shortLabel} (còn ${fmtNum(cur.uses)} lượt) mạnh hơn C${gemMeta.level}! Dùng hết rồi lắp viên thấp hơn hoặc gõ \`use ${gemMeta.id} force\` để ghi đè.`,
      };
    }
    // Lắp ngọc cấp cao hơn (hoặc force ghi đè)
    const oldMeta = GEM_ITEMS[`${gemMeta.prefix}${cur.tier}`];
    user.inv[gemMeta.id] -= actual;
    if (user.inv[gemMeta.id] <= 0) delete user.inv[gemMeta.id];
    const totalUses = actual * gemMeta.tier.uses;
    user.buffs.gems[slot] = { tier: gemMeta.level, uses: totalUses };
    return {
      ok: true,
      msg: `${gemMeta.name} (thay thế ${oldMeta.shortLabel}): ${gemMeta.type.effectText(gemMeta.tier)} — tổng ${fmtNum(totalUses)} lượt!`,
    };
  }

  user.inv[gemMeta.id] -= actual;
  if (user.inv[gemMeta.id] <= 0) delete user.inv[gemMeta.id];
  const totalUses = actual * gemMeta.tier.uses;
  user.buffs.gems[slot] = { tier: gemMeta.level, uses: totalUses };
  return {
    ok: true,
    msg: `${gemMeta.name}: ${gemMeta.type.effectText(gemMeta.tier)} — tổng ${fmtNum(totalUses)} lượt!`,
  };
}

function autoEquipBestGems(user) {
  ensureGemData(user);
  const applied = [];
  const skipped = [];
  for (const type of GEM_TYPE_LIST) {
    let bestId = null;
    for (let lv = 7; lv >= 1; lv--) {
      const id = `${type.prefix}${lv}`;
      if ((user.inv[id] || 0) > 0) {
        bestId = id;
        break;
      }
    }
    if (!bestId) continue;
    const best = GEM_ITEMS[bestId];
    const cur = user.buffs.gems[type.slot];
    if (cur && cur.uses > 0 && cur.tier >= best.level) {
      skipped.push(`${type.icon} ${type.shortName} C${cur.tier} (còn ${cur.uses} lượt)`);
      continue;
    }
    const res = equipGem(user, best, 1);
    if (res.ok) applied.push(`• ${res.msg}`);
  }
  if (!applied.length) {
    if (skipped.length) {
      return `⚡ Các ô ngọc của bạn đều đã đeo ngọc tốt rồi:\n• ${skipped.join('\n• ')}\n👉 Gõ \`gems\` để xem kho ngọc hoặc \`use <mã> [số]\` để nạp thêm lượt.`;
    }
    return '💎 Bạn chưa có viên ngọc nào trong kho! Mở `open crate` hoặc mua `buy huntgem` ở `shop` nhé.';
  }
  saveDb();
  return `⚡ ĐÃ TRANG BỊ NGỌC MẠNH NHẤT:\n${applied.join('\n')}${skipped.length ? `\n(Giữ nguyên: ${skipped.join(', ')})` : ''}`;
}

function formatActiveGemsCompact(user) {
  ensureGemData(user);
  const parts = [];
  for (const type of GEM_TYPE_LIST) {
    const active = user.buffs.gems[type.slot];
    if (!active || active.uses <= 0) continue;
    const t = GEM_TIER_BY_LEVEL[active.tier] || GEM_TIERS[0];
    parts.push(`${t.emoji}${type.icon} ${type.shortName} C${t.level} (${fmtNum(active.uses)})`);
  }
  return parts;
}

function formatActiveGemsDetailed(user) {
  ensureGemData(user);
  const lines = [];
  for (const type of GEM_TYPE_LIST) {
    const active = user.buffs.gems[type.slot];
    if (!active || active.uses <= 0) {
      lines.push(`• ${type.icon} ${type.name}: (Trống)`);
    } else {
      const t = GEM_TIER_BY_LEVEL[active.tier] || GEM_TIERS[0];
      lines.push(`• ${t.emoji}${type.icon} ${type.name} C${t.level} (${t.label}) — còn ${fmtNum(active.uses)} lượt (${type.effectText(t).replace(/\s*\(\d+.*?\)$/, '')})`);
    }
  }
  return lines;
}

function formatGemInventoryLines(user) {
  ensureGemData(user);
  const lines = [];
  for (const type of GEM_TYPE_LIST) {
    const row = [];
    for (const tier of GEM_TIERS) {
      const id = `${type.prefix}${tier.level}`;
      const qty = user.inv[id] || 0;
      if (qty > 0) row.push(`${tier.emoji}C${tier.level}[${id}]×${fmtNum(qty)}`);
    }
    if (row.length) lines.push(`• ${type.icon} ${type.name}: ${row.join('  ')}`);
  }
  return lines;
}

function renderGemsMenu(user) {
  ensureGemData(user);
  const invLines = formatGemInventoryLines(user);
  const lines = [
    `💎 BẢNG NGỌC CỦA ${user.name}`,
    '',
    '⚡ 3 Ô NGỌC ĐANG ĐEO:',
    ...formatActiveGemsDetailed(user),
    '',
    '🎒 NGỌC TRONG KHO (C1 ⚪→ C2 🟢→ C3 🔵→ C4 🟣→ C5 🟠→ C6 🟡→ C7 🔴):',
    ...(invLines.length ? invLines : ['• (Trống — mở `open crate` hoặc mua `buy huntgem` ở `shop`!)']),
    '',
    '👉 Lệnh nhanh:',
    '• `use ngoc` — Tự đeo ngọc cấp cao nhất vào ô trống',
    '• `use hg3 lg4 bg2` — Đeo cùng lúc nhiều ngọc (cùng cấp tự cộng lượt!)',
    '• `fuse hg1` / `fuse all` — Ghép 3 viên cấp thấp → 1 viên cấp cao hơn!',
  ];
  return lines.join('\n');
}

function handleFuse(arg, user) {
  ensureGemData(user);
  const tokens = arg.toLowerCase().trim().split(/\s+/).filter(Boolean);

  if (!tokens.length) {
    const fuseable = [];
    for (const type of GEM_TYPE_LIST) {
      for (let lv = 1; lv <= 6; lv++) {
        const id = `${type.prefix}${lv}`;
        const qty = user.inv[id] || 0;
        if (qty >= 3) {
          fuseable.push(`${GEM_ITEMS[id].shortLabel} [${id}] ×${fmtNum(qty)} → ghép được ${fmtNum(Math.floor(qty / 3))}× C${lv + 1}`);
        }
      }
    }
    return [
      '🔮 GHÉP NGỌC LÊN CẤP (3 viên Cấp N → 1 viên Cấp N+1, tối đa C7 🔴 Bí ẩn)',
      '• `fuse <mã ngọc> [số lần | all]` — vd: `fuse hg1`, `fuse lg2 all`',
      '• `fuse all` — Tự ghép dây chuyền toàn bộ ngọc đủ 3 viên từ C1 → C7!',
      '',
      fuseable.length
        ? `✅ Đang đủ điều kiện ghép:\n• ${fuseable.join('\n• ')}`
        : '📦 Hiện chưa có loại ngọc nào đủ 3 viên để ghép (mở thêm `open crate` nhé!).',
    ].join('\n');
  }

  // fuse all -> ghép dây chuyền toàn bộ từ C1 -> C6
  if (['all', 'het', 'hết', 'max', 'tatca'].includes(tokens[0])) {
    const summary = [];
    let totalFuses = 0;
    for (const type of GEM_TYPE_LIST) {
      let typeMade = 0;
      let highestLv = 0;
      for (let lv = 1; lv <= 6; lv++) {
        const id = `${type.prefix}${lv}`;
        const nextId = `${type.prefix}${lv + 1}`;
        const qty = user.inv[id] || 0;
        const times = Math.floor(qty / 3);
        if (times > 0) {
          user.inv[id] -= times * 3;
          if (user.inv[id] <= 0) delete user.inv[id];
          user.inv[nextId] = (user.inv[nextId] || 0) + times;
          totalFuses += times;
          typeMade += times;
          highestLv = lv + 1;
        }
      }
      if (typeMade > 0) {
        const topGem = GEM_ITEMS[`${type.prefix}${highestLv}`];
        summary.push(`• ${type.icon} ${type.name}: ${fmtNum(typeMade)} lượt ghép (lên tới ${topGem.tier.emoji} C${highestLv} ${topGem.tier.label} ×${fmtNum(user.inv[topGem.id])})`);
      }
    }
    if (!totalFuses) return '📦 Chưa có loại ngọc nào đủ 3 viên giống nhau để ghép!';
    saveDb();
    return `🔮 GHÉP NGỌC DÂY CHUYỀN THÀNH CÔNG (${fmtNum(totalFuses)} lượt ghép)!\n${summary.join('\n')}\n👉 Gõ \`gems\` để xem kho ngọc mới hoặc \`use ngoc\` để đeo ngay!`;
  }

  // fuse <id> [times|all]
  let gem = null;
  const bareType = GEM_TYPE_LIST.find((t) => t.aliases.includes(tokens[0]));
  if (bareType) {
    for (let lv = 1; lv <= 6; lv++) {
      const id = `${bareType.prefix}${lv}`;
      if ((user.inv[id] || 0) >= 3) {
        gem = GEM_ITEMS[id];
        break;
      }
    }
  }
  if (!gem) gem = resolveGemToken(tokens[0], user);
  if (!gem) return `❌ Không tìm thấy mã ngọc "${tokens[0]}". Xem mã ngọc trong \`gems\` (vd: hg1, lg2, bg3).`;
  if (gem.level >= 7) return `🔴 ${gem.name} đã đạt cấp tối đa (C7 Bí ẩn), không thể ghép thêm!`;

  const owned = user.inv[gem.id] || 0;
  const maxTimes = Math.floor(owned / 3);
  if (maxTimes <= 0) {
    return `❌ Cần ít nhất 3× ${gem.shortLabel} [${gem.id}] để ghép lên C${gem.level + 1} (bạn đang có ${fmtNum(owned)}).`;
  }

  const qtyRaw = tokens[1] || '1';
  const times = ['all', 'max', 'het', 'hết'].includes(qtyRaw)
    ? maxTimes
    : Math.min(maxTimes, Math.max(1, parseAmount(qtyRaw, maxTimes, { maxCap: 10000, defaultVal: 1 }) || 1));

  const nextGem = GEM_ITEMS[`${gem.prefix}${gem.level + 1}`];
  user.inv[gem.id] -= times * 3;
  if (user.inv[gem.id] <= 0) delete user.inv[gem.id];
  user.inv[nextGem.id] = (user.inv[nextGem.id] || 0) + times;
  saveDb();

  return [
    '🔮 GHÉP NGỌC THÀNH CÔNG!',
    `• Tiêu hao: ${fmtNum(times * 3)}× ${gem.shortLabel} [${gem.id}]`,
    `• Nhận được: +${fmtNum(times)}× ${nextGem.name} [${nextGem.id}]`,
    `• Hiệu lực mới: ${nextGem.type.effectText(nextGem.tier)}`,
    `👉 Đeo ngay: \`use ${nextGem.id}\``,
  ].join('\n');
}

module.exports = {
  GEM_TIERS,
  GEM_TIER_BY_LEVEL,
  GEM_TYPES,
  GEM_TYPE_LIST,
  GEM_ITEMS,
  isGemId,
  getGemMeta,
  ensureGemData,
  getActiveGem,
  consumeActiveGem,
  rollCrateGem,
  resolveGemToken,
  equipGem,
  autoEquipBestGems,
  formatActiveGemsCompact,
  formatActiveGemsDetailed,
  formatGemInventoryLines,
  renderGemsMenu,
  handleFuse,
};

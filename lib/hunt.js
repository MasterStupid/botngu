'use strict';

const {
  saveDb,
  fmtNum,
  formatDuration,
  checkCooldown,
  setCooldown,
  awardXp,
  parseAmount,
  randInt,
  pickRandom,
} = require('./store');
const { trackQuest } = require('./quests');
const {
  GEM_ITEMS,
  isGemId,
  ensureGemData,
  consumeActiveGem,
  rollCrateGem,
  resolveGemToken,
  equipGem,
  autoEquipBestGems,
  formatActiveGemsDetailed,
  formatGemInventoryLines,
  renderGemsMenu,
  handleFuse,
} = require('./gems');
const {
  WEAPON_TIERS,
  ensureWeaponData,
  computeWeaponStats,
  createWeaponForUser,
} = require('./weapons');
const { getPrayLuck, consumePrayPoint } = require('./autohunt');

const TIERS = {
  common:   { label: '⚪ Thường',      weight: 540, gemWeight: 320, sell: 15,    pts: 1 },
  uncommon: { label: '🟢 Khá',         weight: 260, gemWeight: 280, sell: 45,    pts: 5 },
  rare:     { label: '🔵 Hiếm',        weight: 120, gemWeight: 210, sell: 140,   pts: 20 },
  epic:     { label: '🟣 Sử thi',      weight: 55,  gemWeight: 125, sell: 450,   pts: 80 },
  mythical: { label: '🟠 Huyền thoại', weight: 20,  gemWeight: 50,  sell: 1800,  pts: 300 },
  fabled:   { label: '🔴 Bí ẩn',       weight: 5,   gemWeight: 15,  sell: 6500,  pts: 1000 },
  special:  { label: '🌟 Đặc biệt',    weight: 2,   gemWeight: 8,   sell: 15000, pts: 3000 },
};

const TIER_SELL_ALIAS = {
  common: 'common', thuong: 'common', c: 'common',
  uncommon: 'uncommon', kha: 'uncommon', u: 'uncommon',
  rare: 'rare', hiem: 'rare', r: 'rare',
  epic: 'epic', suthi: 'epic', e: 'epic',
  mythical: 'mythical', huyenthoai: 'mythical', m: 'mythical',
  fabled: 'fabled', bian: 'fabled', f: 'fabled',
  special: 'special', dacbiet: 'special', sp: 'special',
};

const ANIMALS = [
  // Common
  { id: 'chuot',   emoji: '🐭', name: 'Chuột',            tier: 'common' },
  { id: 'ga',      emoji: '🐔', name: 'Gà',               tier: 'common' },
  { id: 'ech',     emoji: '🐸', name: 'Ếch',              tier: 'common' },
  { id: 'ca',      emoji: '🐟', name: 'Cá',               tier: 'common' },
  { id: 'ocsen',   emoji: '🐌', name: 'Ốc sên',           tier: 'common' },
  // Uncommon
  { id: 'meo',     emoji: '🐱', name: 'Mèo',              tier: 'uncommon' },
  { id: 'cho',     emoji: '🐶', name: 'Chó',              tier: 'uncommon' },
  { id: 'tho',     emoji: '🐰', name: 'Thỏ',              tier: 'uncommon' },
  { id: 'cao',     emoji: '🦊', name: 'Cáo',              tier: 'uncommon' },
  { id: 'gautruc', emoji: '🐼', name: 'Gấu trúc',         tier: 'uncommon' },
  // Rare
  { id: 'soi',     emoji: '🐺', name: 'Sói',              tier: 'rare' },
  { id: 'sutu',    emoji: '🦁', name: 'Sư tử',            tier: 'rare' },
  { id: 'ho',      emoji: '🐯', name: 'Hổ',               tier: 'rare' },
  { id: 'daibang', emoji: '🦅', name: 'Đại bàng',         tier: 'rare' },
  { id: 'camap',   emoji: '🦈', name: 'Cá mập',           tier: 'rare' },
  // Epic
  { id: 'kylan',   emoji: '🦄', name: 'Kỳ lân',           tier: 'epic' },
  { id: 'khunglong', emoji: '🦖', name: 'Khủng long',     tier: 'epic' },
  { id: 'bachtuoc', emoji: '🐙', name: 'Bạch tuộc lớn',   tier: 'epic' },
  { id: 'khongtuoc', emoji: '🦚', name: 'Khổng tước',     tier: 'epic' },
  // Mythical
  { id: 'rong',    emoji: '🐉', name: 'Rồng Lửa',         tier: 'mythical' },
  { id: 'phuonghoang', emoji: '🐦‍🔥', name: 'Phượng Hoàng', tier: 'mythical' },
  { id: 'cavoi',   emoji: '🐳', name: 'Cá Voi Thần',      tier: 'mythical' },
  // Fabled
  { id: 'vutru',      emoji: '👾', name: 'Rồng Vũ Trụ',          tier: 'fabled' },
  { id: 'hoangkim',   emoji: '👑', name: 'Linh Thú Hoàng Kim',   tier: 'fabled' },
  // Special (Siêu hiếm chuẩn OwO & Thần thú sự kiện!)
  { id: 'thanhlong',  emoji: '🐲', name: 'Thanh Long Đế Vương',  tier: 'special' },
  { id: 'thanloc',    emoji: '🦌', name: 'Thần Lộc Giáng Sinh',  tier: 'special' },
  { id: 'nguoituyet', emoji: '☃️', name: 'Người Tuyết Băng Đế',  tier: 'special' },
  { id: 'bingo',      emoji: '🎃', name: 'Ma Bí Ngô Halloween',  tier: 'special' },
  { id: 'honma',      emoji: '👻', name: 'U Linh Bóng Đêm',      tier: 'special' },
  { id: 'hodiep',     emoji: '🦋', name: 'Hồ Điệp Tinh Linh',    tier: 'special' },
  { id: 'thiennga',   emoji: '🦢', name: 'Thiên Nga Bạch Kim',   tier: 'special' },
  { id: 'saobang',    emoji: '🌠', name: 'Tinh Linh Sao Băng',   tier: 'special' },
];

const ANIMAL_BY_ID = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

const SHOP_ITEMS = {
  padlock:  { name: '🔒 Ổ Khóa',        alias: 'pl',      price: 300,  desc: 'Tự động chặn 1 lần bị /rob và phạt ngược kẻ trộm 200 xu.' },
  lucky:    { name: '🍀 Cỏ 4 Lá',       alias: 'lk',      price: 500,  desc: 'Dùng (`u lk`) tăng may mắn cho 5 lượt /cf hoặc /slot.' },
  huntgem:  { name: '⚪💎 Ngọc Săn C1', alias: 'hg',      price: 800,  desc: 'Ngọc Săn Thú C1 Thường [hg1] (+1 thú/lần săn, 10 lượt). Ghép (`fs`) hoặc mở Hòm Ngọc lên C1→C7!' },
  banknote: { name: '🏦 Sổ Tiết Kiệm',  alias: 'bn',      price: 600,  desc: 'Dùng (`u bn all`) tăng hạn mức Ngân hàng thêm +5,000 xu vĩnh viễn.' },
  lootbox:  { name: '🎁 Hòm Quà Bí Ẩn', alias: 'lb',      price: 450,  desc: 'Mở (`lb all`) nhận ngẫu nhiên xu khủng hoặc vật phẩm hiếm.' },
  crate:    { name: '📦 Hòm Ngọc',      alias: 'cr / gc', price: 700,  desc: 'Mở (`cr all` / `gc all`) nhận Ngọc Săn / May Mắn / Chiến Thần 7 cấp (C1→C7)!' },
  wbox:     { name: '🧰 Hòm Trang Bị',  alias: 'wb / wc', price: 1200, desc: 'Mở (`wb all` / `wc all`) nhận Trang bị cho thú (Kiếm, Khiên, Trượng, Cung, Nhẫn, Vương Miện)!' },
  vip:      { name: '👑 Danh Hiệu VIP', alias: '',        price: 5000, desc: 'Huy hiệu 👑, +20% thưởng daily/work/battle, miễn phí khung Avatar ≤ 2,500 xu!' },
};

const SHOP_ITEM_ALIAS = {
  padlock: 'padlock', pl: 'padlock', khoa: 'padlock',
  lucky: 'lucky', lk: 'lucky', co: 'lucky',
  huntgem: 'huntgem', hg: 'huntgem', hg1: 'huntgem',
  banknote: 'banknote', bn: 'banknote', so: 'banknote',
  lootbox: 'lootbox', lb: 'lootbox', qua: 'lootbox',
  crate: 'crate', cr: 'crate', gc: 'crate', ngoc: 'crate',
  wbox: 'wbox', wb: 'wbox', wc: 'wbox', weaponbox: 'wbox', trangbi: 'wbox',
  vip: 'vip',
};

function stripAccents(str) {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function rollTier(opts = false) {
  let luckMult = 1;
  if (typeof opts === 'boolean') {
    luckMult = opts ? 2.0 : 1;
  } else if (opts && typeof opts === 'object') {
    luckMult = Math.max(0.8, Number(opts.luckMult) || 1);
  }

  const entries = Object.entries(TIERS);
  const weighted = entries.map(([key, t]) => {
    let w = t.weight;
    if (luckMult > 1) {
      if (key === 'common') w = Math.max(70, Math.round(t.weight / Math.sqrt(luckMult)));
      else if (key === 'uncommon') w = t.weight;
      else if (key === 'rare') w = Math.round(t.weight * (1 + (luckMult - 1) * 0.55));
      else if (key === 'epic') w = Math.round(t.weight * (1 + (luckMult - 1) * 0.85));
      else if (key === 'mythical') w = Math.round(t.weight * luckMult);
      else if (key === 'fabled') w = Math.round(t.weight * luckMult * 1.15);
      else if (key === 'special') w = Math.round(t.weight * luckMult * 1.25);
    } else if (luckMult < 1) {
      if (key === 'common') w = Math.round(t.weight * (2 - luckMult));
      else if (['epic', 'mythical', 'fabled', 'special'].includes(key)) w = Math.max(1, Math.round(t.weight * luckMult));
    }
    return [key, w];
  });

  const total = weighted.reduce((acc, [, w]) => acc + w, 0);
  let r = Math.random() * total;
  for (const [key, w] of weighted) {
    r -= w;
    if (r <= 0) return key;
  }
  return 'common';
}

function getZooStats(user) {
  let count = 0;
  let score = 0;
  let value = 0;
  for (const [id, qty] of Object.entries(user.zoo || {})) {
    if (!qty || qty <= 0) continue;
    const a = ANIMAL_BY_ID[id];
    if (!a) continue;
    const t = TIERS[a.tier];
    count += qty;
    score += qty * t.pts;
    value += qty * t.sell;
  }
  return { count, score, value };
}

function handleHuntAndShop(cmd, arg, user) {
  ensureGemData(user);

  // ── 0. /gems (/gem, /ngoc, /gm) & /fuse (/ghep, /upgrade, /fs, /fg) ──
  if (cmd === '/gems' || cmd === '/gem' || cmd === '/ngoc' || cmd === '/gm') {
    return renderGemsMenu(user);
  }
  if (cmd === '/fuse' || cmd === '/ghep' || cmd === '/upgrade' || cmd === '/fs' || cmd === '/fg') {
    return handleFuse(arg, user);
  }

  // ── 1. /hunt (/h) ──
  if (cmd === '/hunt' || cmd === '/h') {
    const cd = checkCooldown(user, 'hunt', 15 * 1000);
    if (cd > 0) return `⏳ Đang hồi sức sau chuyến săn! Chờ ${formatDuration(cd)} nữa nhé.`;

    setCooldown(user, 'hunt');
    const fee = user.coins >= 15 ? 15 : 0;
    user.coins -= fee;

    const usedHunt = consumeActiveGem(user, 'hunt');
    const usedLuck = consumeActiveGem(user, 'luck');
    const prayInfo = consumePrayPoint(user);

    const baseCatches = randInt(1, 2);
    const catches = usedHunt ? baseCatches + usedHunt.tierObj.huntAdd : baseCatches;
    const combinedLuckMult = (usedLuck ? usedLuck.tierObj.luckMult : 1) * prayInfo.mult;

    const caught = [];
    for (let i = 0; i < catches; i++) {
      const tier = rollTier({ luckMult: combinedLuckMult });
      const candidates = ANIMALS.filter((a) => a.tier === tier);
      const animal = pickRandom(candidates);
      user.zoo[animal.id] = (user.zoo[animal.id] || 0) + 1;
      caught.push(animal);
    }

    let dropText = '';
    const dropRoll = Math.random();
    if (dropRoll < 0.11) {
      user.inv.lootbox = (user.inv.lootbox || 0) + 1;
      dropText = '\n🎁 Nhặt thêm được 1 Hòm Quà! (`open lootbox`)';
    } else if (dropRoll < 0.18) {
      user.inv.crate = (user.inv.crate || 0) + 1;
      dropText = '\n📦 Nhặt thêm được 1 Hòm Ngọc! (`open crate`)';
    } else if (dropRoll < 0.21) {
      user.inv.wbox = (user.inv.wbox || 0) + 1;
      dropText = '\n🧰 Nhặt thêm được 1 Hòm Trang Bị! (`open wbox`)';
    }

    const lvUp = awardXp(user, 10);
    const qMsg = trackQuest(user, 'hunt', 1);
    saveDb();

    const hasSpecial = caught.some((a) => a.tier === 'special');
    const specialBanner = hasSpecial ? '\n🌟✨ SIÊU HIẾM ĐẶC BIỆT!! Bạn vừa săn trúng Linh Thú SPECIAL!' : '';
    const caughtStr = caught.map((a) => `${a.emoji} ${a.name} (${TIERS[a.tier].label})`).join('\n• ');
    const buffNotes = [];
    if (usedHunt) {
      buffNotes.push(
        usedHunt.depleted
          ? `${usedHunt.tierObj.emoji}💎 Ngọc Săn C${usedHunt.tier} (💥 vừa hết lượt!)`
          : `${usedHunt.tierObj.emoji}💎 Ngọc Săn C${usedHunt.tier} (còn ${usedHunt.left})`
      );
    }
    if (usedLuck) {
      buffNotes.push(
        usedLuck.depleted
          ? `${usedLuck.tierObj.emoji}✨ Ngọc May Mắn C${usedLuck.tier} (💥 vừa hết lượt!)`
          : `${usedLuck.tierObj.emoji}✨ Ngọc May Mắn C${usedLuck.tier} (còn ${usedLuck.left})`
      );
    }
    if (prayInfo.points !== 0) {
      buffNotes.push(`🙏 Pray ${prayInfo.pct >= 0 ? `+${prayInfo.pct}%` : `${prayInfo.pct}%`}`);
    }
    const buffLine = buffNotes.length ? `\n⚡ Buff: ${buffNotes.join(' | ')}` : '';
    return `🏹 ${user.name} đi săn${fee ? ` (-${fee} xu)` : ''} và bắt được (${caught.length} thú):${specialBanner}\n• ${caughtStr}${dropText}${buffLine}${lvUp ? `\n${lvUp}` : ''}${qMsg}`;
  }

  // ── 2. /zoo (/z) ──
  if (cmd === '/zoo' || cmd === '/z') {
    const stats = getZooStats(user);
    if (stats.count === 0) return '🐾 Vườn thú của bạn đang trống! Gõ `hunt` để đi săn thú ngay.';

    const lines = [`🦁 VƯỜN THÚ CỦA ${user.name}`];
    for (const [tierKey, tierInfo] of Object.entries(TIERS)) {
      const items = ANIMALS.filter((a) => a.tier === tierKey && (user.zoo[a.id] || 0) > 0);
      if (!items.length) continue;
      const row = items.map((a) => `${a.emoji}×${user.zoo[a.id]}`).join('  ');
      lines.push(`${tierInfo.label}: ${row}`);
    }
    lines.push('');
    lines.push(`📊 Tổng: ${fmtNum(stats.count)} thú | Điểm Zoo: ${fmtNum(stats.score)} | Giá trị bán: ~${fmtNum(stats.value)} xu`);
    lines.push('👉 Bán thú lấy tiền: `sell all` | `sell dup` (bán thú trùng) | `sell <tên thú> [số]`');
    return lines.join('\n');
  }

  // ── 3. /sell (/ban, /sl) — Bán thú lấy tiền (bảo vệ thú đang ở trong team, hỗ trợ tiếng Việt & sell dup!) ──
  if (cmd === '/sell' || cmd === '/ban' || cmd === '/sl') {
    const tokens = arg.trim().split(/\s+/).filter(Boolean);
    const lowTokens = tokens.map((t) => stripAccents(t));
    if (!lowTokens.length) {
      return [
        '💰 BÁN THÚ LẤY TIỀN:',
        '• `sell all` — Bán Thường/Khá/Hiếm (tự giữ 1 con cho mỗi thú đang trong `team` & giữ Sử thi+)',
        '• `sell dup` (hoặc `sell du`) — Bán toàn bộ thú trùng dư thừa, giữ lại ít nhất 1 con mỗi loài!',
        '• `sell all force` — Bán sạch toàn bộ vườn thú kể cả Sử thi / Huyền thoại / Bí ẩn',
        '• `sell <thuong|kha|hiem|suthi|huyenthoai|bian|special>` — Bán theo bậc độ hiếm',
        '• `sell <tên thú> [số lượng | all]` — vd: `sell meo 3`, `sell su tu all`, `sell rong 1`',
      ].join('\n');
    }

    const teamProtected = new Set(Array.isArray(user.team) ? user.team : []);
    let totalXu = 0;
    let totalCount = 0;

    // 3A. sell dup / sell du -> giữ lại 1 con mỗi loài, bán hết số dư thừa
    if (['dup', 'du', 'trung', 'extra'].includes(lowTokens[0])) {
      for (const a of ANIMALS) {
        const qty = user.zoo[a.id] || 0;
        if (qty > 1) {
          const sellQty = qty - 1;
          totalXu += sellQty * TIERS[a.tier].sell;
          totalCount += sellQty;
          user.zoo[a.id] = 1;
        }
      }
      if (!totalCount) return '🐾 Không có con thú nào trùng dư thừa để bán (mỗi loài hiện chỉ có 1 con).';
      user.coins += totalXu;
      const qMsg = trackQuest(user, 'sell', 1);
      saveDb();
      return `💰 Đã bán ${fmtNum(totalCount)} thú trùng dư thừa (giữ lại 1 con mỗi loài) thu về +${fmtNum(totalXu)} xu!\n💳 Ví hiện tại: ${fmtNum(user.coins)} xu${qMsg}`;
    }

    // 3B. sell all [force]
    if (lowTokens[0] === 'all' || lowTokens[0] === 'het' || lowTokens[0] === 'tatca') {
      const force = lowTokens[1] === 'force';
      const allowed = force ? Object.keys(TIERS) : ['common', 'uncommon', 'rare'];
      let keptTeam = 0;
      for (const a of ANIMALS) {
        if (!allowed.includes(a.tier)) continue;
        const qty = user.zoo[a.id] || 0;
        if (qty <= 0) continue;
        const keep = !force && teamProtected.has(a.id) ? 1 : 0;
        const sellQty = qty - keep;
        if (keep > 0) keptTeam += 1;
        if (sellQty > 0) {
          totalXu += sellQty * TIERS[a.tier].sell;
          totalCount += sellQty;
          if (keep > 0) user.zoo[a.id] = keep;
          else delete user.zoo[a.id];
        }
      }
      if (!totalCount) {
        return force
          ? '🐾 Bạn không có con thú nào để bán.'
          : '🐾 Không có thú Thường/Khá/Hiếm dư để bán (dùng `sell all force` nếu muốn bán sạch cả Sử thi+ và thú trong đội hình).';
      }
      user.coins += totalXu;
      const qMsg = trackQuest(user, 'sell', 1);
      saveDb();
      const note = keptTeam > 0 ? `\n🛡️ Đã tự động giữ lại ${keptTeam} thú đang ở trong đội hình (\`team\`).` : '';
      return `💰 Đã bán ${fmtNum(totalCount)} thú thu về +${fmtNum(totalXu)} xu!\n💳 Ví hiện tại: ${fmtNum(user.coins)} xu${note}${qMsg}`;
    }

    // 3C. sell <tier VN hoặc EN> (vd: sell thuong, sell hiem, sell epic)
    const tierKey = TIER_SELL_ALIAS[lowTokens[0]] || null;
    if (tierKey) {
      for (const a of ANIMALS.filter((x) => x.tier === tierKey)) {
        const qty = user.zoo[a.id] || 0;
        if (qty > 0) {
          totalXu += qty * TIERS[tierKey].sell;
          totalCount += qty;
          delete user.zoo[a.id];
        }
      }
      if (!totalCount) return `🐾 Bạn chưa có thú bậc ${TIERS[tierKey].label} nào.`;
      user.coins += totalXu;
      const qMsg = trackQuest(user, 'sell', 1);
      saveDb();
      return `💰 Đã bán ${fmtNum(totalCount)} thú ${TIERS[tierKey].label} nhận +${fmtNum(totalXu)} xu!\n💳 Ví: ${fmtNum(user.coins)} xu${qMsg}`;
    }

    // 3D. Bán theo tên thú (hỗ trợ tên 2-3 chữ có/không dấu: "sell su tu 2", "sell rong lua all")
    let qtyToken = '';
    let nameQuery = lowTokens.join(' ');
    if (lowTokens.length >= 2) {
      const last = lowTokens[lowTokens.length - 1];
      if (['all', 'het', 'max', 'half', 'nua'].includes(last) || /^\d+(?:k|m)?$/.test(last)) {
        qtyToken = last;
        nameQuery = lowTokens.slice(0, -1).join(' ');
      }
    }
    const target =
      ANIMALS.find((a) => a.id === nameQuery || stripAccents(a.name) === nameQuery) ||
      ANIMALS.find((a) => stripAccents(a.name).includes(nameQuery) || a.id.includes(nameQuery));
    if (!target) return `❌ Không tìm thấy loại thú "${nameQuery}". Xem danh sách thú của bạn trong \`zoo\`.`;
    const owned = user.zoo[target.id] || 0;
    if (owned <= 0) return `🐾 Bạn không có ${target.emoji} ${target.name} nào.`;
    const qty = !qtyToken
      ? 1
      : ['all', 'het', 'max'].includes(qtyToken)
        ? owned
        : Math.min(owned, Math.max(1, parseAmount(qtyToken, owned, { maxCap: owned, defaultVal: 1 }) || 1));
    const gain = qty * TIERS[target.tier].sell;
    user.zoo[target.id] -= qty;
    if (user.zoo[target.id] <= 0) delete user.zoo[target.id];
    user.coins += gain;
    const qMsg = trackQuest(user, 'sell', 1);
    saveDb();
    return `💰 Đã bán ${fmtNum(qty)}× ${target.emoji} ${target.name} (${TIERS[target.tier].label}) nhận +${fmtNum(gain)} xu!\n💳 Ví: ${fmtNum(user.coins)} xu${qMsg}`;
  }

  // ── 4. /shop (/sh), /buy, /inv (/i), /use (/u), /open (/op, /lb, /cr, /gc, /wb, /wc) ──
  if (cmd === '/shop' || cmd === '/cuahang' || cmd === '/sh') {
    const lines = ['🛒 CỬA HÀNG VẬT PHẨM (Mua bằng `buy <mã> [số|all]`, vd: `buy lb 10`, `buy cr all`, `buy wc 5`):', ''];
    for (const [key, item] of Object.entries(SHOP_ITEMS)) {
      const code = item.alias ? `${key} | ${item.alias}` : key;
      lines.push(`• ${item.name} [${code}] — ${fmtNum(item.price)} xu\n  ${item.desc}`);
    }
    lines.push(`\n💰 Ví của bạn: ${fmtNum(user.coins)} xu`);
    return lines.join('\n');
  }

  if (cmd === '/buy' || cmd === '/mua') {
    const [rawKey, qtyRaw] = arg.toLowerCase().split(/\s+/).filter(Boolean);
    const keyRaw = SHOP_ITEM_ALIAS[rawKey] || rawKey;
    const item = SHOP_ITEMS[keyRaw];
    if (!item) return '❌ Không có vật phẩm đó. Gõ `shop` (hoặc `sh`) để xem mã (lb, cr, wc, lk, bn, pl, hg).';
    if (keyRaw === 'vip' && user.vip) return '👑 Bạn đã sở hữu Danh Hiệu VIP rồi!';
    const MAX_BUY = 500;
    const maxAffordable = Math.floor(user.coins / item.price);
    let qty = 1;
    if (keyRaw !== 'vip' && qtyRaw) {
      if (['all', 'max', 'het', 'hết', 'full'].includes(qtyRaw)) {
        qty = Math.min(maxAffordable, MAX_BUY);
      } else {
        qty = parseAmount(qtyRaw, maxAffordable, { maxCap: MAX_BUY, defaultVal: 1 }) || 0;
      }
    }
    if (!qty || qty <= 0) {
      return `❌ Số lượng mua không hợp lệ hoặc bạn không đủ ${fmtNum(item.price)} xu (ví: ${fmtNum(user.coins)} xu).`;
    }
    const cost = item.price * qty;
    if (user.coins < cost) return `❌ Cần ${fmtNum(cost)} xu nhưng ví bạn chỉ có ${fmtNum(user.coins)} xu.`;

    user.coins -= cost;
    if (keyRaw === 'vip') {
      user.vip = true;
      saveDb();
      return `👑 Chúc mừng ${user.name} đã trở thành thành viên VIP!\nBạn nhận vĩnh viễn +20% thưởng daily, work, battle & miễn phí khung Avatar ≤ 2,500 xu!`;
    }

    const invKey = keyRaw === 'huntgem' ? 'hg1' : keyRaw;
    user.inv[invKey] = (user.inv[invKey] || 0) + qty;
    saveDb();
    const quickCmd = keyRaw === 'lootbox' ? 'lb all' : keyRaw === 'crate' ? 'cr all' : keyRaw === 'wbox' ? 'wb all' : `u ${invKey} all`;
    return `🛍️ Đã mua ${fmtNum(qty)}× ${item.name} (-${fmtNum(cost)} xu)!\n🎒 Trong kho hiện có: ${fmtNum(user.inv[invKey])} | 💰 Ví còn: ${fmtNum(user.coins)} xu\n👉 Dùng nhanh: \`${quickCmd}\``;
  }

  if (cmd === '/inv' || cmd === '/bag' || cmd === '/kho' || cmd === '/i') {
    const regularEntries = Object.entries(user.inv).filter(([k, q]) => q > 0 && !isGemId(k));
    const gemLines = formatGemInventoryLines(user);
    ensureWeaponData(user);
    const lines = [`🎒 KHO ĐỒ CỦA ${user.name}`];
    if (!regularEntries.length && !gemLines.length) {
      lines.push('(Trống — mua tại `shop` hoặc săn ở `daily`, `hunt`, `battle`)');
    } else {
      for (const [k, q] of regularEntries) {
        const meta = SHOP_ITEMS[k];
        lines.push(`• ${meta ? meta.name : k} [${k}] × ${fmtNum(q)}`);
      }
    }
    if (gemLines.length) {
      lines.push('');
      lines.push('💎 NGỌC CÁC CẤP (xem chi tiết: `gems` | ghép: `fuse all`):');
      lines.push(...gemLines);
    }
    if (user.weapons.length) {
      lines.push(`• 🧰 Trang bị thú: ${fmtNum(user.weapons.length)} món (xem: \`trangbi\`)`);
    }

    const pray = getPrayLuck(user);
    const activeGemLines = formatActiveGemsDetailed(user);
    const hasAnyActiveGem = Object.keys(user.buffs.gems || {}).length > 0;
    if (user.buffs.luckyUses > 0 || hasAnyActiveGem || pray.points !== 0) {
      lines.push('');
      lines.push('⚡ ĐANG KÍCH HOẠT:');
      if (user.buffs.luckyUses > 0) lines.push(`• 🍀 Cỏ 4 Lá: còn ${fmtNum(user.buffs.luckyUses)} lượt cược`);
      if (hasAnyActiveGem) lines.push(...activeGemLines);
      if (pray.points !== 0) lines.push(`• 🙏 Pray: ${pray.points > 0 ? `+${pray.points}` : pray.points} điểm (${pray.pct >= 0 ? `+${pray.pct}%` : `${pray.pct}%`} may mắn)`);
    }
    return lines.join('\n');
  }

  if (cmd === '/use' || cmd === '/dung' || cmd === '/u') {
    const tokens = arg.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const rawKey = tokens[0] || '';
    if (!rawKey) {
      return [
        'Cách dùng vật phẩm & ngọc (viết tắt: `u`):',
        '• `u ngoc` — Tự đeo bộ 3 Ngọc mạnh nhất vào các ô trống',
        '• `u hg3 lg4 bg2` — Đeo cùng lúc nhiều ngọc (cùng cấp tự cộng lượt!)',
        '• `u <mã ngọc> [số | all]` — vd: `u hg1 2`, `u lg5`',
        '• `u <lk | bn> [số | all]` — vd: `u lk 3`, `u bn all`',
      ].join('\n');
    }

    if (['gem', 'gems', 'ngoc', 'auto', 'g'].includes(rawKey)) {
      return autoEquipBestGems(user);
    }
    if (['lootbox', 'crate', 'wbox', 'lb', 'cr', 'gc', 'wb', 'wc'].includes(rawKey)) {
      return handleHuntAndShop('/open', arg, user);
    }

    // Kiểm tra xem có phải dùng nhiều ngọc cùng 1 lệnh chuẩn OwO: `use hg3 lg4 bg2`
    const firstGem = resolveGemToken(rawKey, user);
    if (firstGem) {
      const restTokens = tokens.slice(1);
      const isForce = restTokens.includes('force');
      const nonForceRest = restTokens.filter((t) => t !== 'force');
      const allRestAreGems = nonForceRest.length > 0 && nonForceRest.every((t) => Boolean(resolveGemToken(t, user)));

      if (allRestAreGems) {
        const results = [];
        for (const t of [rawKey, ...nonForceRest].slice(0, 3)) {
          const g = resolveGemToken(t, user);
          if (!g) continue;
          const r = equipGem(user, g, 1, { force: isForce });
          results.push(`• ${r.msg}`);
        }
        saveDb();
        return `💎 KÍCH HOẠT NGỌC:\n${results.join('\n')}`;
      }

      // 1 loại ngọc với số lượng tùy chọn: `use hg1`, `use hg1 3`, `use hg1 all`, `use hg1 force`
      const owned = user.inv[firstGem.id] || 0;
      if (owned <= 0) {
        return `❌ Bạn không có ${firstGem.name} [${firstGem.id}] trong kho (xem \`gems\`).`;
      }
      const qtyTok = nonForceRest[0] || '1';
      const qty = parseAmount(qtyTok, owned, { maxCap: 200, defaultVal: 1 });
      if (!qty || qty <= 0) return `❌ Số lượng dùng không hợp lệ (đang có ${fmtNum(owned)}).`;
      const r = equipGem(user, firstGem, qty, { force: isForce });
      if (r.ok) saveDb();
      return r.ok ? `💎 ĐÃ KÍCH HOẠT:\n• ${r.msg}` : r.msg;
    }

    const key = SHOP_ITEM_ALIAS[rawKey] || rawKey;
    const owned = user.inv[key] || 0;
    if (owned <= 0) return `❌ Bạn không có vật phẩm ${key} trong kho (\`inv\`).`;

    if (key === 'padlock') {
      return `🔒 Ổ Khóa (đang có ${fmtNum(owned)}) tự động bảo vệ bạn khi có trong kho, không cần use!`;
    }

    const qtyRaw = tokens[1] || '1';
    const qty = parseAmount(qtyRaw, owned, { maxCap: 1000, defaultVal: 1 });
    if (!qty || qty <= 0) return `❌ Số lượng dùng không hợp lệ (đang có ${fmtNum(owned)}).`;
    const actual = Math.min(qty, owned);

    if (key === 'lucky') {
      user.inv.lucky -= actual;
      if (user.inv.lucky <= 0) delete user.inv.lucky;
      user.buffs.luckyUses += actual * 5;
      saveDb();
      return `🍀 Đã dùng ${fmtNum(actual)}× Cỏ 4 Lá (+${fmtNum(actual * 5)} lượt)!\n⚡ Tổng cộng còn: ${fmtNum(user.buffs.luckyUses)} lượt may mắn cho /cf & /slot.`;
    }
    if (key === 'banknote') {
      user.inv.banknote -= actual;
      if (user.inv.banknote <= 0) delete user.inv.banknote;
      const gainLimit = actual * 5000;
      user.bankBonus += gainLimit;
      saveDb();
      return `🏦 Đã dùng ${fmtNum(actual)}× Sổ Tiết Kiệm!\n📈 Hạn mức Ngân hàng tăng thêm +${fmtNum(gainLimit)} xu vĩnh viễn!`;
    }
    return '❌ Vật phẩm này không thể kích hoạt bằng use.';
  }

  if (cmd === '/open' || cmd === '/op' || cmd === '/lb' || cmd === '/cr' || cmd === '/gc' || cmd === '/wb' || cmd === '/wc') {
    const MAX_OPEN = 1000;
    const tokens = arg.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const first = tokens[0] || '';
    const second = tokens[1] || '';

    const isAllWord = (w) => ['all', 'max', 'het', 'hết', 'tatca', 'tấtcả', 'full'].includes(w);
    const isQtyToken = (w) => isAllWord(w) || ['half', 'nua', 'nửa'].includes(w) || /^\d+(?:\.\d+)?(?:%|k|m)?$/.test(w);

    // Loại hòm mặc định theo phím tắt trực tiếp: lb -> lootbox, cr/gc -> crate, wb/wc -> wbox
    const directBox =
      cmd === '/cr' || cmd === '/gc'
        ? 'crate'
        : cmd === '/wb' || cmd === '/wc'
          ? 'wbox'
          : cmd === '/lb'
            ? 'lootbox'
            : null;

    // 1. "open all" / "op all" -> mở sạch toàn bộ lootbox + crate + wbox; "lb all" / "cr all" / "wc all" -> mở sạch đúng loại hòm đó!
    if (isAllWord(first) && !second) {
      const lb = user.inv.lootbox || 0;
      const cr = user.inv.crate || 0;
      const wb = user.inv.wbox || 0;
      if (directBox) {
        const ownedDirect = user.inv[directBox] || 0;
        if (ownedDirect > 0) {
          const cap = directBox === 'wbox' ? 50 : MAX_OPEN;
          const res = openBoxes(user, directBox, Math.min(ownedDirect, cap));
          saveDb();
          return res;
        }
        return `📦 Bạn không có ${SHOP_ITEMS[directBox].name} (${directBox}) nào!`;
      }
      if (lb + cr + wb === 0) return '📦 Bạn không có Hòm Quà (lb), Hòm Ngọc (cr) hay Hòm Trang Bị (wc) nào.';
      const out = [];
      if (lb > 0) out.push(openBoxes(user, 'lootbox', Math.min(lb, MAX_OPEN)));
      if (cr > 0) out.push(openBoxes(user, 'crate', Math.min(cr, MAX_OPEN)));
      if (wb > 0) out.push(openBoxes(user, 'wbox', Math.min(wb, 50)));
      saveDb();
      return out.join('\n\n');
    }

    // 2. Xác định loại hòm & số lượng
    let boxType = directBox || 'lootbox';
    let qtyToken = '1';
    if (!first) {
      boxType = directBox || 'lootbox';
      qtyToken = '1';
    } else if (['lootbox', 'lb', 'qua'].includes(first)) {
      boxType = 'lootbox';
      qtyToken = second || '1';
    } else if (['crate', 'cr', 'gc', 'ngoc'].includes(first)) {
      boxType = 'crate';
      qtyToken = second || '1';
    } else if (['wbox', 'wb', 'wc', 'weaponbox', 'trangbi', 'vukhi'].includes(first)) {
      boxType = 'wbox';
      qtyToken = second || '1';
    } else if (isQtyToken(first)) {
      boxType = directBox || 'lootbox';
      qtyToken = first;
    } else {
      return 'Cách dùng mở hòm (viết tắt):\n• `op all` — mở sạch tất cả hòm\n• `lb [số|all]` — mở Hòm Quà\n• `cr [số|all]` (hoặc `gc all`) — mở Hòm Ngọc C1–C7\n• `wb [số|all]` (hoặc `wc all`) — mở Hòm Trang Bị cho thú';
    }

    const owned = user.inv[boxType] || 0;
    if (owned <= 0) return `📦 Bạn không có ${SHOP_ITEMS[boxType].name} (${boxType}) nào (mua ở \`shop\` hoặc nhận từ daily, hunt, battle, quest).`;

    const cap = boxType === 'wbox' ? 50 : MAX_OPEN;
    const count = parseAmount(qtyToken, owned, { maxCap: cap, defaultVal: 1 });
    if (!count || count <= 0) return `❌ Số lượng mở không hợp lệ (bạn đang có ${fmtNum(owned)} ${boxType}).`;

    const actual = Math.min(count, owned);
    const res = openBoxes(user, boxType, actual);
    saveDb();
    return res;
  }

  return null;
}

function openBoxes(user, type, count) {
  user.inv[type] -= count;
  if (user.inv[type] <= 0) delete user.inv[type];
  const prayInfo = getPrayLuck(user);

  // Mở Hòm Trang Bị (wbox)
  if (type === 'wbox') {
    const dropped = [];
    let highCount = 0;
    for (let i = 0; i < count; i++) {
      const w = createWeaponForUser(user, { prayLuckMult: prayInfo.mult });
      if (['epic', 'mythical', 'fabled', 'special'].includes(w.tier)) highCount += 1;
      dropped.push(w);
    }
    const sorted = [...dropped].sort((a, b) => (WEAPON_TIERS[b.tier]?.rank || 0) - (WEAPON_TIERS[a.tier]?.rank || 0));
    const shown = sorted.slice(0, 10).map((w) => {
      const st = computeWeaponStats(w);
      return `[${w.uid}] ${st.label} (${fmtNum(st.power)} CP · ${st.passiveText})`;
    });
    if (sorted.length > shown.length) shown.push(`... và ${sorted.length - shown.length} trang bị khác`);
    const left = user.inv.wbox || 0;
    return [
      `🧰 Đã mở ${fmtNum(count)}× ${SHOP_ITEMS.wbox.name}${highCount > 0 ? ` (🌟 ${highCount} món Sử thi+!)` : ''}:`,
      ...shown.map((s) => `• ${s}`),
      `👉 Gõ \`equip auto\` để tự lắp mạnh nhất cho đội thú, hoặc \`trangbi\` để xem kho!${left > 0 ? ` | Còn ${fmtNum(left)} wbox` : ''}`,
    ].join('\n');
  }

  let totalCoins = 0;
  let jackpots = 0;
  const items = {};
  const gemsDropped = {};
  let ultraRareGems = 0;

  for (let i = 0; i < count; i++) {
    const r = Math.random();
    if (type === 'lootbox') {
      if (r < 0.48) totalCoins += randInt(250, 950);
      else if (r < 0.70) items.lucky = (items.lucky || 0) + 1;
      else if (r < 0.85) items.padlock = (items.padlock || 0) + 1;
      else if (r < 0.94) items.banknote = (items.banknote || 0) + 1;
      else {
        totalCoins += randInt(1500, 3200);
        jackpots += 1;
      }
    } else {
      // Hòm Ngọc (crate): 78% rơi Ngọc 7 cấp (C1→C7), 12% Cỏ 4 Lá, 10% xu
      if (r < 0.78) {
        let gem = rollCrateGem();
        // Pray dương có cơ hội nâng thêm +1 cấp ngọc vừa mở!
        if (prayInfo.points > 0 && gem.level < 7 && Math.random() < prayInfo.pct / 200) {
          gem = GEM_ITEMS[`${gem.prefix}${gem.level + 1}`];
        }
        gemsDropped[gem.id] = (gemsDropped[gem.id] || 0) + 1;
        if (gem.level >= 6) ultraRareGems += 1;
      } else if (r < 0.90) {
        items.lucky = (items.lucky || 0) + 1;
      } else {
        totalCoins += randInt(600, 1400);
      }
    }
  }

  user.coins += totalCoins;
  const rewardLines = [];
  if (totalCoins > 0) {
    rewardLines.push(`💰 +${fmtNum(totalCoins)} xu${jackpots > 0 ? ` (gồm ${jackpots}× Nổ Hòm Jackpot!)` : ''}`);
  }
  // Xếp ngọc từ cấp cao nhất (C7 -> C1)
  const gemEntries = Object.entries(gemsDropped).sort((a, b) => (GEM_ITEMS[b[0]]?.level || 0) - (GEM_ITEMS[a[0]]?.level || 0));
  for (const [gid, q] of gemEntries) {
    user.inv[gid] = (user.inv[gid] || 0) + q;
    rewardLines.push(`${GEM_ITEMS[gid].name} [${gid}] ×${fmtNum(q)}`);
  }
  for (const [k, q] of Object.entries(items)) {
    user.inv[k] = (user.inv[k] || 0) + q;
    rewardLines.push(`${SHOP_ITEMS[k].name} ×${fmtNum(q)}`);
  }

  const left = user.inv[type] || 0;
  const gemHint = gemEntries.length ? '\n👉 Gõ `gems` xem kho ngọc · `use ngoc` đeo ngay · `fuse all` ghép lên cấp!' : '';
  const ultraBanner = ultraRareGems > 0 ? `\n🌟 SIÊU PHẨM! Bạn vừa mở trúng ${ultraRareGems} viên Ngọc Truyền Thuyết / Bí Ẩn!` : '';
  const footer = `\n💳 Ví: ${fmtNum(user.coins)} xu${left > 0 ? ` | 📦 Còn lại: ${fmtNum(left)} ${type}` : ''}${gemHint}`;
  return `🎉 Đã mở ${fmtNum(count)}× ${SHOP_ITEMS[type].name} và nhận được:${ultraBanner}\n• ${rewardLines.join('\n• ')}${footer}`;
}

module.exports = { handleHuntAndShop, getZooStats, rollTier, ANIMALS, ANIMAL_BY_ID, TIERS };

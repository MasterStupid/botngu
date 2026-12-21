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

const TIERS = {
  common:   { label: '⚪ Thường',      weight: 540, gemWeight: 320, sell: 15,   pts: 1 },
  uncommon: { label: '🟢 Khá',         weight: 260, gemWeight: 280, sell: 45,   pts: 5 },
  rare:     { label: '🔵 Hiếm',        weight: 120, gemWeight: 210, sell: 140,  pts: 20 },
  epic:     { label: '🟣 Sử thi',      weight: 55,  gemWeight: 125, sell: 450,  pts: 80 },
  mythical: { label: '🟠 Huyền thoại', weight: 20,  gemWeight: 50,  sell: 1800, pts: 300 },
  fabled:   { label: '🔴 Bí ẩn',       weight: 5,   gemWeight: 15,  sell: 6500, pts: 1000 },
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
  { id: 'vutru',   emoji: '👾', name: 'Rồng Vũ Trụ',      tier: 'fabled' },
  { id: 'hoangkim', emoji: '👑', name: 'Linh Thú Hoàng Kim', tier: 'fabled' },
];

const ANIMAL_BY_ID = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

const SHOP_ITEMS = {
  padlock:  { name: '🔒 Ổ Khóa',        price: 300,  desc: 'Tự động chặn 1 lần bị /rob và phạt ngược kẻ trộm 200 xu.' },
  lucky:    { name: '🍀 Cỏ 4 Lá',       price: 500,  desc: 'Dùng (/use lucky) tăng may mắn cho 5 lượt /cf hoặc /slot.' },
  huntgem:  { name: '💎 Ngọc Săn Thú',  price: 800,  desc: 'Dùng (/use huntgem) bắt 3-4 thú/lần & tăng tỉ lệ thú hiếm trong 10 lần /hunt.' },
  banknote: { name: '🏦 Sổ Tiết Kiệm',  price: 600,  desc: 'Dùng (/use banknote) tăng hạn mức Ngân hàng thêm +5,000 xu vĩnh viễn.' },
  lootbox:  { name: '🎁 Hòm Quà Bí Ẩn', price: 450,  desc: 'Mở (/open lootbox) nhận ngẫu nhiên xu khủng hoặc vật phẩm hiếm.' },
  crate:    { name: '📦 Hòm Ngọc',      price: 700,  desc: 'Mở (/open crate) cơ hội cao ra Ngọc Săn Thú hoặc Cỏ 4 Lá.' },
  vip:      { name: '👑 Danh Hiệu VIP', price: 5000, desc: 'Gắn huy hiệu 👑 lên /rank & /top + tăng vĩnh viễn +20% thưởng /daily và /work.' },
};

function rollTier(useGem) {
  const entries = Object.entries(TIERS);
  const total = entries.reduce((acc, [, t]) => acc + (useGem ? t.gemWeight : t.weight), 0);
  let r = Math.random() * total;
  for (const [key, t] of entries) {
    r -= useGem ? t.gemWeight : t.weight;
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
  // ── 1. /hunt (/h) ──
  if (cmd === '/hunt' || cmd === '/h') {
    const cd = checkCooldown(user, 'hunt', 15 * 1000);
    if (cd > 0) return `⏳ Đang hồi sức sau chuyến săn! Chờ ${formatDuration(cd)} nữa nhé.`;

    setCooldown(user, 'hunt');
    const fee = user.coins >= 15 ? 15 : 0;
    user.coins -= fee;

    const useGem = user.buffs.huntGemUses > 0;
    if (useGem) user.buffs.huntGemUses -= 1;

    const catches = useGem ? randInt(3, 4) : randInt(1, 2);
    const caught = [];
    for (let i = 0; i < catches; i++) {
      const tier = rollTier(useGem);
      const candidates = ANIMALS.filter((a) => a.tier === tier);
      const animal = pickRandom(candidates);
      user.zoo[animal.id] = (user.zoo[animal.id] || 0) + 1;
      caught.push(animal);
    }

    let dropText = '';
    const dropRoll = Math.random();
    if (dropRoll < 0.12) {
      user.inv.lootbox = (user.inv.lootbox || 0) + 1;
      dropText = '\n🎁 Nhặt thêm được 1 Hòm Quà! (/open lootbox)';
    } else if (dropRoll < 0.18) {
      user.inv.crate = (user.inv.crate || 0) + 1;
      dropText = '\n📦 Nhặt thêm được 1 Hòm Ngọc! (/open crate)';
    }

    const lvUp = awardXp(user, 10);
    const qMsg = trackQuest(user, 'hunt', 1);
    saveDb();

    const caughtStr = caught.map((a) => `${a.emoji} ${a.name} (${TIERS[a.tier].label})`).join('\n• ');
    const gemNote = useGem ? `\n💎 Đang kích hoạt Ngọc Săn Thú (còn ${user.buffs.huntGemUses} lượt)` : '';
    return `🏹 ${user.name} đi săn${fee ? ` (-${fee} xu)` : ''} và bắt được:\n• ${caughtStr}${dropText}${gemNote}${lvUp ? `\n${lvUp}` : ''}${qMsg}`;
  }

  // ── 2. /zoo (/z) ──
  if (cmd === '/zoo' || cmd === '/z') {
    const stats = getZooStats(user);
    if (stats.count === 0) return '🐾 Vườn thú của bạn đang trống! Gõ /hunt để đi săn thú ngay.';

    const lines = [`🦁 VƯỜN THÚ CỦA ${user.name}`];
    for (const [tierKey, tierInfo] of Object.entries(TIERS)) {
      const items = ANIMALS.filter((a) => a.tier === tierKey && (user.zoo[a.id] || 0) > 0);
      if (!items.length) continue;
      const row = items.map((a) => `${a.emoji}×${user.zoo[a.id]}`).join('  ');
      lines.push(`${tierInfo.label}: ${row}`);
    }
    lines.push('');
    lines.push(`📊 Tổng: ${fmtNum(stats.count)} thú | Điểm Zoo: ${fmtNum(stats.score)} | Giá trị: ~${fmtNum(stats.value)} xu`);
    lines.push('👉 Gõ /sell all để bán thú Thường/Khá/Hiếm lấy xu.');
    return lines.join('\n');
  }

  // ── 3. /sell ──
  if (cmd === '/sell' || cmd === '/ban') {
    const tokens = arg.toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) {
      return 'Cách dùng:\n• /sell all (bán Thường/Khá/Hiếm, giữ lại Sử thi+)\n• /sell all force (bán sạch toàn bộ)\n• /sell <common|uncommon|rare|epic|mythical|fabled>\n• /sell <tên thú> [số lượng] (vd: /sell meo 2)';
    }

    let totalXu = 0;
    let totalCount = 0;

    if (tokens[0] === 'all') {
      const force = tokens[1] === 'force';
      const allowed = force ? Object.keys(TIERS) : ['common', 'uncommon', 'rare'];
      for (const a of ANIMALS) {
        if (!allowed.includes(a.tier)) continue;
        const qty = user.zoo[a.id] || 0;
        if (qty > 0) {
          totalXu += qty * TIERS[a.tier].sell;
          totalCount += qty;
          delete user.zoo[a.id];
        }
      }
      if (!totalCount) return force ? '🐾 Bạn không có con thú nào để bán.' : '🐾 Không có thú Thường/Khá/Hiếm để bán (dùng /sell all force nếu muốn bán cả thú Sử thi+).';
      user.coins += totalXu;
      saveDb();
      return `💰 Đã bán ${fmtNum(totalCount)} thú thu về +${fmtNum(totalXu)} xu!\n💳 Ví hiện tại: ${fmtNum(user.coins)} xu`;
    }

    if (TIERS[tokens[0]]) {
      const tier = tokens[0];
      for (const a of ANIMALS.filter((x) => x.tier === tier)) {
        const qty = user.zoo[a.id] || 0;
        if (qty > 0) {
          totalXu += qty * TIERS[tier].sell;
          totalCount += qty;
          delete user.zoo[a.id];
        }
      }
      if (!totalCount) return `🐾 Bạn chưa có thú bậc ${TIERS[tier].label} nào.`;
      user.coins += totalXu;
      saveDb();
      return `💰 Đã bán ${fmtNum(totalCount)} thú ${TIERS[tier].label} nhận +${fmtNum(totalXu)} xu!\n💳 Ví: ${fmtNum(user.coins)} xu`;
    }

    // Bán theo tên thú
    const target = ANIMALS.find((a) => a.id === tokens[0] || a.name.toLowerCase() === tokens[0]);
    if (!target) return `❌ Không tìm thấy loại thú "${tokens[0]}".`;
    const owned = user.zoo[target.id] || 0;
    if (owned <= 0) return `🐾 Bạn không có ${target.emoji} ${target.name} nào.`;
    const qty = tokens[1] === 'all' ? owned : Math.min(owned, Math.max(1, parseInt(tokens[1], 10) || 1));
    const gain = qty * TIERS[target.tier].sell;
    user.zoo[target.id] -= qty;
    if (user.zoo[target.id] <= 0) delete user.zoo[target.id];
    user.coins += gain;
    saveDb();
    return `💰 Đã bán ${qty}× ${target.emoji} ${target.name} nhận +${fmtNum(gain)} xu!\n💳 Ví: ${fmtNum(user.coins)} xu`;
  }

  // ── 4. /shop, /buy, /inv, /use, /open ──
  if (cmd === '/shop' || cmd === '/cuahang') {
    const lines = ['🛒 CỬA HÀNG VẬT PHẨM (Mua bằng /buy <mã> [số lượng]):', ''];
    for (const [key, item] of Object.entries(SHOP_ITEMS)) {
      lines.push(`• ${item.name} [${key}] — ${fmtNum(item.price)} xu\n  ${item.desc}`);
    }
    lines.push(`\n💰 Ví của bạn: ${fmtNum(user.coins)} xu`);
    return lines.join('\n');
  }

  if (cmd === '/buy' || cmd === '/mua') {
    const [keyRaw, qtyRaw] = arg.toLowerCase().split(/\s+/).filter(Boolean);
    const item = SHOP_ITEMS[keyRaw];
    if (!item) return '❌ Không có vật phẩm đó. Gõ shop để xem danh sách mã vật phẩm.';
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
      return `👑 Chúc mừng ${user.name} đã trở thành thành viên VIP!\nBạn nhận vĩnh viễn +20% thưởng /daily & /work!`;
    }
    user.inv[keyRaw] = (user.inv[keyRaw] || 0) + qty;
    saveDb();
    const openOrUse = ['lootbox', 'crate'].includes(keyRaw) ? `open ${keyRaw} all` : `use ${keyRaw} all`;
    return `🛍️ Đã mua ${fmtNum(qty)}× ${item.name} (-${fmtNum(cost)} xu)!\n🎒 Trong kho hiện có: ${fmtNum(user.inv[keyRaw])} | 💰 Ví còn: ${fmtNum(user.coins)} xu\n👉 Dùng nhanh: ${openOrUse}`;
  }

  if (cmd === '/inv' || cmd === '/bag' || cmd === '/kho') {
    const entries = Object.entries(user.inv).filter(([, q]) => q > 0);
    const lines = [`🎒 KHO ĐỒ CỦA ${user.name}`];
    if (!entries.length) {
      lines.push('(Trống — mua tại /shop hoặc săn ở /daily, /hunt)');
    } else {
      for (const [k, q] of entries) {
        const meta = SHOP_ITEMS[k];
        lines.push(`• ${meta ? meta.name : k} [${k}] × ${fmtNum(q)}`);
      }
    }
    if (user.buffs.luckyUses > 0 || user.buffs.huntGemUses > 0) {
      lines.push('');
      lines.push('⚡ Đang kích hoạt:');
      if (user.buffs.luckyUses > 0) lines.push(`• 🍀 Cỏ 4 Lá: còn ${fmtNum(user.buffs.luckyUses)} lượt cược`);
      if (user.buffs.huntGemUses > 0) lines.push(`• 💎 Ngọc Săn Thú: còn ${fmtNum(user.buffs.huntGemUses)} lượt /hunt`);
    }
    return lines.join('\n');
  }

  if (cmd === '/use' || cmd === '/dung') {
    const tokens = arg.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const key = tokens[0] || '';
    const qtyRaw = tokens[1] || '1';
    if (!key) return 'Cách dùng: use <lucky | huntgem | banknote> [số lượng | all] (vd: use banknote all)';
    if (key === 'lootbox' || key === 'crate') return handleHuntAndShop('/open', arg, user);
    const owned = user.inv[key] || 0;
    if (owned <= 0) return `❌ Bạn không có vật phẩm ${key} trong kho (inv).`;

    if (key === 'padlock') {
      return `🔒 Ổ Khóa (đang có ${fmtNum(owned)}) tự động bảo vệ bạn khi có trong kho, không cần use!`;
    }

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
    if (key === 'huntgem') {
      user.inv.huntgem -= actual;
      if (user.inv.huntgem <= 0) delete user.inv.huntgem;
      user.buffs.huntGemUses += actual * 10;
      saveDb();
      return `💎 Đã dùng ${fmtNum(actual)}× Ngọc Săn Thú (+${fmtNum(actual * 10)} lượt)!\n⚡ Tổng cộng còn: ${fmtNum(user.buffs.huntGemUses)} lượt bắt 3–4 thú hiếm khi /hunt.`;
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

  if (cmd === '/open' || cmd === '/lb') {
    const MAX_OPEN = 1000;
    const tokens = arg.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const first = tokens[0] || '';
    const second = tokens[1] || '';

    const isAllWord = (w) => ['all', 'max', 'het', 'hết', 'tatca', 'tấtcả', 'full'].includes(w);
    const isQtyToken = (w) => isAllWord(w) || ['half', 'nua', 'nửa'].includes(w) || /^\d+(?:\.\d+)?(?:%|k|m)?$/.test(w);

    // 1. "open all" -> mở sạch toàn bộ cả lootbox lẫn crate; "lb all" -> mở sạch lootbox (hoặc cả hai nếu không có lootbox)
    if (isAllWord(first) && !second) {
      const lb = user.inv.lootbox || 0;
      const cr = user.inv.crate || 0;
      if (cmd === '/lb' && lb > 0) {
        const count = Math.min(lb, MAX_OPEN);
        const res = openBoxes(user, 'lootbox', count);
        saveDb();
        return res;
      }
      if (lb + cr === 0) return '📦 Bạn không có Hòm Quà (lootbox) hay Hòm Ngọc (crate) nào.';
      const out = [];
      if (lb > 0) out.push(openBoxes(user, 'lootbox', Math.min(lb, MAX_OPEN)));
      if (cr > 0) out.push(openBoxes(user, 'crate', Math.min(cr, MAX_OPEN)));
      saveDb();
      return out.join('\n\n');
    }

    // 2. Hỗ trợ viết gọn: "lb 10", "open 10", "open lootbox 10", "open lootbox all", "open crate 5", "open crate all"
    let boxType = 'lootbox';
    let qtyToken = '1';
    if (!first) {
      boxType = 'lootbox';
      qtyToken = '1';
    } else if (['lootbox', 'lb', 'qua'].includes(first)) {
      boxType = 'lootbox';
      qtyToken = second || '1';
    } else if (['crate', 'ngoc', 'wc'].includes(first)) {
      boxType = 'crate';
      qtyToken = second || '1';
    } else if (isQtyToken(first)) {
      boxType = 'lootbox';
      qtyToken = first;
    } else {
      return 'Cách dùng mở hòm:\n• open all (mở sạch tất cả hòm)\n• open lootbox <số lượng | all | half> (hoặc lb 10, lb all)\n• open crate <số lượng | all | half>';
    }

    const owned = user.inv[boxType] || 0;
    if (owned <= 0) return `📦 Bạn không có ${SHOP_ITEMS[boxType].name} (${boxType}) nào (mua ở shop hoặc nhận từ daily, hunt).`;

    const count = parseAmount(qtyToken, owned, { maxCap: MAX_OPEN, defaultVal: 1 });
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
  let totalCoins = 0;
  let jackpots = 0;
  const items = {};
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    if (type === 'lootbox') {
      if (r < 0.50) totalCoins += randInt(250, 950);
      else if (r < 0.72) items.lucky = (items.lucky || 0) + 1;
      else if (r < 0.88) items.padlock = (items.padlock || 0) + 1;
      else if (r < 0.96) items.banknote = (items.banknote || 0) + 1;
      else {
        totalCoins += randInt(1500, 3000); // Jackpot!
        jackpots += 1;
      }
    } else {
      if (r < 0.50) items.huntgem = (items.huntgem || 0) + 1;
      else if (r < 0.80) items.lucky = (items.lucky || 0) + 1;
      else totalCoins += randInt(600, 1400);
    }
  }
  user.coins += totalCoins;
  const rewardLines = [];
  if (totalCoins > 0) {
    rewardLines.push(`💰 +${fmtNum(totalCoins)} xu${jackpots > 0 ? ` (gồm ${jackpots}× Nổ Hòm Jackpot!)` : ''}`);
  }
  for (const [k, q] of Object.entries(items)) {
    user.inv[k] = (user.inv[k] || 0) + q;
    rewardLines.push(`${SHOP_ITEMS[k].name} ×${fmtNum(q)}`);
  }
  const left = user.inv[type] || 0;
  const footer = `\n💳 Ví: ${fmtNum(user.coins)} xu${left > 0 ? ` | 📦 Còn lại: ${fmtNum(left)} ${type}` : ''}`;
  return `🎉 Đã mở ${fmtNum(count)}× ${SHOP_ITEMS[type].name} và nhận được:\n• ${rewardLines.join('\n• ')}${footer}`;
}

module.exports = { handleHuntAndShop, getZooStats, ANIMALS, ANIMAL_BY_ID, TIERS };

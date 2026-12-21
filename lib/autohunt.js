'use strict';

const {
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
  pickRandom,
} = require('./store');

const MAX_PRAY_POINTS = 30;  // Tối đa +30 điểm = +60% may mắn
const MIN_PRAY_POINTS = -10; // Tối thiểu -10 điểm (bị curse)

function ensurePrayAndHuntBot(user) {
  if (typeof user.prayPoints !== 'number' || !Number.isFinite(user.prayPoints)) user.prayPoints = 0;
  if (!user.huntbot || typeof user.huntbot !== 'object') {
    user.huntbot = {
      eff: 1,   // Hiệu suất: thú/giờ
      dur: 1,   // Thời lượng tối đa (giờ)
      cost: 1,  // Tiết kiệm xu/thú
      luck: 1,  // May mắn thú hiếm & hòm
      active: null,
      totalCaught: 0,
    };
  }
  const hb = user.huntbot;
  if (typeof hb.eff !== 'number' || hb.eff < 1) hb.eff = 1;
  if (typeof hb.dur !== 'number' || hb.dur < 1) hb.dur = 1;
  if (typeof hb.cost !== 'number' || hb.cost < 1) hb.cost = 1;
  if (typeof hb.luck !== 'number' || hb.luck < 1) hb.luck = 1;
  if (typeof hb.totalCaught !== 'number') hb.totalCaught = 0;
  return hb;
}

/**
 * Lấy hệ số may mắn từ điểm Pray hiện tại:
 * - Mỗi điểm dương = +2% may mắn (tối đa +60% -> mult 1.60)
 * - Điểm âm (curse) = -1.5% mỗi điểm (tối thiểu -15% -> mult 0.85)
 */
function getPrayLuck(user) {
  ensurePrayAndHuntBot(user);
  const pts = Math.max(MIN_PRAY_POINTS, Math.min(MAX_PRAY_POINTS, Math.round(user.prayPoints)));
  const pct = pts >= 0 ? pts * 2 : Math.round(pts * 1.5);
  const mult = Math.max(0.85, 1 + pct / 100);
  return { points: pts, pct, mult };
}

/**
 * Tiêu hao 1 điểm Pray (hoặc giải 1 điểm Curse) khi săn / mở hòm.
 */
function consumePrayPoint(user) {
  ensurePrayAndHuntBot(user);
  const info = getPrayLuck(user);
  if (user.prayPoints > 0) user.prayPoints -= 1;
  else if (user.prayPoints < 0) user.prayPoints += 1;
  return info;
}

function getHuntBotSpecs(hb) {
  const animalsPerHour = 24 + (hb.eff - 1) * 6;              // Lv1: 24/h -> Lv20: 138/h
  const maxHours = Math.min(12, 1 + (hb.dur - 1) * 0.5);   // Lv1: 1h -> Lv23: 12h
  const costPerAnimal = Math.max(8, 25 - (hb.cost - 1));   // Lv1: 25 xu -> Lv18: 8 xu
  const luckMult = 1 + (hb.luck - 1) * 0.15;               // Lv1: 1.0x -> Lv15: 3.1x
  const maxAnimals = Math.floor(animalsPerHour * maxHours);
  const maxSpend = maxAnimals * costPerAnimal;
  return { animalsPerHour, maxHours, costPerAnimal, luckMult, maxAnimals, maxSpend };
}

function huntBotUpgradeCost(trait, currentLv) {
  const base = { eff: 600, dur: 500, cost: 700, luck: 800 }[trait] || 600;
  return Math.round(base * Math.pow(1.45, currentLv - 1));
}

const TRAIT_META = {
  eff:  { key: 'eff',  label: '⚡ Tốc độ (eff)',     maxLv: 20, aliases: ['eff', 'efficiency', 'tocdo', 'speed'] },
  dur:  { key: 'dur',  label: '⏱️ Thời lượng (dur)', maxLv: 23, aliases: ['dur', 'duration', 'thoigian', 'time'] },
  cost: { key: 'cost', label: '💰 Tiết kiệm (cost)', maxLv: 18, aliases: ['cost', 'tietkiem', 'gia', 'save'] },
  luck: { key: 'luck', label: '🍀 May mắn (luck)',   maxLv: 15, aliases: ['luck', 'mayman', 'rare', 'hiem'] },
};

function claimHuntBot(user, { early = false, ANIMALS, TIERS, rollTier, trackQuest }) {
  const hb = ensurePrayAndHuntBot(user);
  const job = hb.active;
  if (!job) return null;

  const now = Date.now();
  const totalMs = Math.max(1000, job.finishAt - job.startedAt);
  const elapsedMs = Math.max(0, Math.min(totalMs, now - job.startedAt));
  const ratio = early ? elapsedMs / totalMs : 1;
  const caughtCount = Math.max(early ? 0 : 1, Math.floor(job.totalAnimals * ratio));
  hb.active = null;

  if (caughtCount <= 0) {
    // Trả lại 80% xu nếu vừa bấm mà hủy ngay
    const refund = Math.floor(job.spent * 0.8);
    user.coins += refund;
    saveDb();
    return `🤖 Đã dừng HuntBot sớm (chưa kịp bắt con nào) và hoàn lại ${fmtNum(refund)} xu.`;
  }

  const specs = getHuntBotSpecs(hb);
  const prayInfo = getPrayLuck(user);
  const combinedLuck = specs.luckMult * prayInfo.mult;

  const byTier = {};
  const highlights = [];
  for (let i = 0; i < caughtCount; i++) {
    const tier = rollTier({ luckMult: combinedLuck });
    const candidates = ANIMALS.filter((a) => a.tier === tier);
    const animal = pickRandom(candidates);
    user.zoo[animal.id] = (user.zoo[animal.id] || 0) + 1;
    byTier[tier] = (byTier[tier] || 0) + 1;
    if (['mythical', 'fabled', 'special'].includes(tier) && highlights.length < 6) {
      highlights.push(`${animal.emoji} ${animal.name}`);
    }
  }

  hb.totalCaught += caughtCount;
  const xpGain = Math.min(400, caughtCount * 4);
  const lvUp = awardXp(user, xpGain);

  // Tỉ lệ nhặt thêm hòm theo số thú đã săn
  const boxes = [];
  const lbDrops = Math.floor((caughtCount / 15) * (0.7 + Math.random() * 0.6));
  const crDrops = Math.floor((caughtCount / 22) * (0.6 + Math.random() * 0.7));
  if (lbDrops > 0) {
    user.inv.lootbox = (user.inv.lootbox || 0) + lbDrops;
    boxes.push(`🎁 +${lbDrops} Hòm Quà`);
  }
  if (crDrops > 0) {
    user.inv.crate = (user.inv.crate || 0) + crDrops;
    boxes.push(`📦 +${crDrops} Hòm Ngọc`);
  }
  if (caughtCount >= 20 && Math.random() < 0.25) {
    user.inv.wbox = (user.inv.wbox || 0) + 1;
    boxes.push('🧰 +1 Hòm Trang Bị');
  }

  const qMsg = trackQuest ? trackQuest(user, 'hunt', Math.min(5, Math.ceil(caughtCount / 4))) : '';
  saveDb();

  const tierLines = Object.entries(TIERS)
    .filter(([k]) => byTier[k] > 0)
    .map(([k, info]) => `${info.label}: ×${fmtNum(byTier[k])}`);

  const lines = [
    `🤖 THU HOẠCH MÁY SĂN THÚ TỰ ĐỘNG (HUNTBOT)${early ? ' (Dừng sớm)' : ''}!`,
    `🐾 Tổng bắt được: ${fmtNum(caughtCount)} thú (+${fmtNum(xpGain)} XP)`,
    `• ${tierLines.join(' | ')}`,
  ];
  if (highlights.length) lines.push(`🌟 Thú siêu hiếm bắt được: ${highlights.join(', ')}`);
  if (boxes.length) lines.push(`📦 Hòm nhặt thêm: ${boxes.join(' · ')}`);
  if (lvUp) lines.push(lvUp);
  lines.push('👉 Gõ `zoo` để xem vườn thú, `sell all` để bán thú hoặc `ah <xu>` để chạy chuyến tiếp!');
  return lines.join('\n') + qMsg;
}

function handlePrayAndAutoHunt(cmd, arg, user, meta, deps) {
  const { ANIMALS, TIERS, rollTier, trackQuest } = deps;
  ensurePrayAndHuntBot(user);

  // ── 1. PRAY / CURSE / LUCK (Tỉ lệ cầu nguyện chuẩn OwO) ──
  if (cmd === '/pray' || cmd === '/caunguyen' || cmd === '/pr' || cmd === '/luck' || cmd === '/lk') {
    const trimmed = arg.trim();
    if ((cmd === '/luck' || cmd === '/lk') && !trimmed) {
      const info = getPrayLuck(user);
      return [
        `🙏 TỈ LỆ MAY MẮN (PRAY) CỦA ${user.name}`,
        `• Điểm Pray hiện tại: ${info.points >= 0 ? `+${info.points}` : info.points} điểm (${info.pct >= 0 ? `+${info.pct}%` : `${info.pct}%`} may mắn!)`,
        '• Ảnh hưởng trực tiếp: tăng tỉ lệ thú Hiếm/Bí ẩn khi `hunt`, tăng tỉ lệ Ngọc C5–C7 khi `open crate`, tăng chí mạng & rơi Boss khi `battle`!',
        '👉 Gõ `pray` (tự cầu nguyện +3 điểm) hoặc `pray <@tên>` (chúc bạn bè +5 điểm & bạn nhận +2 điểm + 50 xu thiện nghiệp)!',
      ].join('\n');
    }

    const cd = checkCooldown(user, 'pray', 5 * 60 * 1000);
    if (cd > 0) {
      const info = getPrayLuck(user);
      return `⏳ Bạn vừa cầu nguyện rồi! Chờ ${formatDuration(cd)} nữa nhé.\n🙏 Điểm Pray hiện tại: ${info.points >= 0 ? `+${info.points}` : info.points} (${info.pct >= 0 ? `+${info.pct}%` : `${info.pct}%`} may mắn).`;
    }

    let target = null;
    if (meta && meta.mentionedUser && meta.mentionedUser.id) {
      if (String(meta.mentionedUser.id) !== String(user.id)) {
        target = getUser(meta.mentionedUser.id, meta.mentionedUser.name || trimmed.replace(/^@+/, ''));
      }
    } else if (trimmed) {
      target = findUserByQuery(trimmed, user.id);
      if (!target) {
        return `❌ Không tìm thấy người chơi "${trimmed}" để cầu nguyện (hoặc gõ \`pray\` trống để tự cầu nguyện cho mình!).`;
      }
    }

    setCooldown(user, 'pray');
    const qMsg = trackQuest ? trackQuest(user, 'pray', 1) : '';

    if (target) {
      ensurePrayAndHuntBot(target);
      target.prayPoints = Math.min(MAX_PRAY_POINTS, target.prayPoints + 5);
      user.prayPoints = Math.min(MAX_PRAY_POINTS, user.prayPoints + 2);
      user.coins += 50;
      const tInfo = getPrayLuck(target);
      const uInfo = getPrayLuck(user);
      saveDb();
      return [
        `🙏 ${user.name} đã thành tâm cầu nguyện cho ${target.name}! ✨`,
        `• ${target.name}: +5 điểm Pray → tổng ${tInfo.points} điểm (+${tInfo.pct}% may mắn)!`,
        `• ${user.name}: +2 điểm Pray (+${uInfo.pct}% may mắn) & +50 xu thiện nghiệp!`,
      ].join('\n') + qMsg;
    }

    user.prayPoints = Math.min(MAX_PRAY_POINTS, user.prayPoints + 3);
    const info = getPrayLuck(user);
    saveDb();
    return [
      `🙏 ${user.name} chắp tay cầu nguyện tới Thần May Mắn! ✨`,
      `• Nhận +3 điểm Pray → hiện có ${info.points}/${MAX_PRAY_POINTS} điểm (${info.pct >= 0 ? `+${info.pct}%` : `${info.pct}%`} tỉ lệ may mắn)!`,
      '🍀 Tác dụng lên `hunt`, `open crate/wbox` và `battle` (tiêu 1 điểm mỗi chuyến săn).',
    ].join('\n') + qMsg;
  }

  if (cmd === '/curse' || cmd === '/nguyenrua' || cmd === '/cs') {
    const trimmed = arg.trim();
    if (!trimmed) return 'Cách dùng: `curse <@tên hoặc tên>` — trêu bạn bè giảm điểm may mắn (-3 điểm Pray, hồi chiêu 5 phút)!';
    const cd = checkCooldown(user, 'pray', 5 * 60 * 1000);
    if (cd > 0) return `⏳ Phép cầu nguyện/nguyền rủa đang hồi! Chờ ${formatDuration(cd)} nữa nhé.`;

    let target = null;
    if (meta && meta.mentionedUser && meta.mentionedUser.id) {
      if (String(meta.mentionedUser.id) === String(user.id)) return '👻 Không nên tự nguyền rủa chính mình đâu!';
      target = getUser(meta.mentionedUser.id, meta.mentionedUser.name || trimmed.replace(/^@+/, ''));
    } else {
      target = findUserByQuery(trimmed, user.id);
    }
    if (!target) return `❌ Không tìm thấy người chơi "${trimmed}".`;

    setCooldown(user, 'pray');
    ensurePrayAndHuntBot(target);
    target.prayPoints = Math.max(MIN_PRAY_POINTS, target.prayPoints - 3);
    const tInfo = getPrayLuck(target);
    saveDb();
    return `👻 ${user.name} đã thả lời nguyền vui lên ${target.name}!\n• Điểm Pray của ${target.name}: -3 → còn ${tInfo.points} điểm (${tInfo.pct >= 0 ? `+${tInfo.pct}%` : `${tInfo.pct}%`} may mắn — hóa giải bằng \`pray\`!).`;
  }

  // ── 2. AUTOHUNT / HUNTBOT (Tự động bắt thú chuẩn OwO) ──
  if (cmd === '/autohunt' || cmd === '/ah' || cmd === '/huntbot' || cmd === '/hb') {
    const hb = ensurePrayAndHuntBot(user);
    const specs = getHuntBotSpecs(hb);
    const trimmed = arg.trim();
    const parts = trimmed.split(/\s+/).filter(Boolean);
    const sub = (parts[0] || '').toLowerCase();

    // Nếu đã chạy xong và user gõ `ah` / `ah claim` / `ah nhan` -> tự thu hoạch ngay!
    if (hb.active && Date.now() >= hb.active.finishAt && (!sub || ['claim', 'nhan', 'thu', 'status'].includes(sub))) {
      return claimHuntBot(user, { early: false, ANIMALS, TIERS, rollTier, trackQuest });
    }

    // Dừng sớm & thu hoạch phần đã săn được
    if (['stop', 'huy', 'cancel'].includes(sub)) {
      if (!hb.active) return '🤖 HuntBot hiện không hoạt động.';
      return claimHuntBot(user, { early: true, ANIMALS, TIERS, rollTier, trackQuest });
    }

    // Nâng cấp HuntBot: ah upgrade <tocdo|thoigian|tietkiem|mayman> [số cấp]
    if (['upgrade', 'up', 'nangcap'].includes(sub)) {
      const traitQuery = (parts[1] || '').toLowerCase();
      const metaTrait = Object.values(TRAIT_META).find((t) => t.aliases.includes(traitQuery));
      if (!metaTrait) {
        const rows = Object.values(TRAIT_META).map((t) => {
          const lv = hb[t.key];
          const costStr = lv >= t.maxLv ? 'MAX' : `${fmtNum(huntBotUpgradeCost(t.key, lv))} xu`;
          return `• ${t.label}: Lv.${lv}/${t.maxLv} — nâng tiếp: ${costStr}`;
        });
        return [
          '🔧 NÂNG CẤP MÁY SĂN THÚ TỰ ĐỘNG (HUNTBOT)',
          ...rows,
          '',
          '👉 Gõ: `ah up tocdo` | `ah up thoigian` | `ah up tietkiem` | `ah up mayman` (thêm số cấp nếu muốn nâng nhiều, vd: `ah up tocdo 3`)',
        ].join('\n');
      }

      const times = Math.max(1, Math.min(10, parseInt(parts[2], 10) || 1));
      let upgraded = 0;
      let totalCost = 0;
      while (upgraded < times && hb[metaTrait.key] < metaTrait.maxLv) {
        const nextCost = huntBotUpgradeCost(metaTrait.key, hb[metaTrait.key]);
        if (user.coins < nextCost) break;
        user.coins -= nextCost;
        hb[metaTrait.key] += 1;
        totalCost += nextCost;
        upgraded += 1;
      }
      if (!upgraded) {
        if (hb[metaTrait.key] >= metaTrait.maxLv) return `✨ ${metaTrait.label} đã đạt cấp tối đa (Lv.${metaTrait.maxLv})!`;
        const need = huntBotUpgradeCost(metaTrait.key, hb[metaTrait.key]);
        return `❌ Cần ${fmtNum(need)} xu để nâng ${metaTrait.label} lên Lv.${hb[metaTrait.key] + 1} (ví hiện có ${fmtNum(user.coins)} xu).`;
      }
      saveDb();
      const newSpecs = getHuntBotSpecs(hb);
      return [
        `🔧 Đã nâng ${metaTrait.label} thêm +${upgraded} cấp → **Lv.${hb[metaTrait.key]}/${metaTrait.maxLv}** (-${fmtNum(totalCost)} xu)!`,
        `📊 Thông số mới: ${newSpecs.animalsPerHour} thú/giờ | Tối đa ${newSpecs.maxHours}h (${newSpecs.maxAnimals} thú) | Giá ${newSpecs.costPerAnimal} xu/thú | May mắn x${newSpecs.luckMult.toFixed(2)}`,
        `💰 Ví còn: ${fmtNum(user.coins)} xu`,
      ].join('\n');
    }

    // Xem trạng thái HuntBot (không có đối số)
    if (!sub || sub === 'status') {
      if (hb.active) {
        const now = Date.now();
        const totalMs = Math.max(1000, hb.active.finishAt - hb.active.startedAt);
        const elapsedMs = Math.min(totalMs, now - hb.active.startedAt);
        const remainMs = Math.max(0, hb.active.finishAt - now);
        const bar = progressBar(elapsedMs, totalMs, 10);
        return [
          `🤖 HUNTBOT ĐANG TỰ ĐỘNG ĐI SĂN!`,
          `• Tiến độ: [${bar}]`,
          `• Còn lại: ${formatDuration(remainMs)}`,
          `• Mục tiêu chuyến này: ${fmtNum(hb.active.totalAnimals)} thú (đã nạp ${fmtNum(hb.active.spent)} xu)`,
          '👉 Hết giờ gõ `ah` để thu hoạch (hoặc `ah stop` để dừng sớm lấy phần đã bắt).',
        ].join('\n');
      }
      return [
        `🤖 MÁY SĂN THÚ TỰ ĐỘNG (HUNTBOT) — ${user.name}`,
        `• ⚡ Tốc độ (tocdo): Lv.${hb.eff} (${specs.animalsPerHour} thú/giờ)`,
        `• ⏱️ Thời lượng (thoigian): Lv.${hb.dur} (tối đa ${specs.maxHours} giờ = ${specs.maxAnimals} thú)`,
        `• 💰 Tiết kiệm (tietkiem): Lv.${hb.cost} (${specs.costPerAnimal} xu/thú)`,
        `• 🍀 May mắn (mayman): Lv.${hb.luck} (x${specs.luckMult.toFixed(2)} tỉ lệ thú hiếm)`,
        `• 📊 Đã săn tổng cộng: ${fmtNum(hb.totalCaught)} thú`,
        '',
        `👉 Bắt đầu chạy: \`ah <số xu | max>\` (tối đa ${fmtNum(specs.maxSpend)} xu cho ${specs.maxAnimals} thú)`,
        '👉 Nâng cấp: `ah up` (xem giá nâng cấp 4 chỉ số)',
      ].join('\n');
    }

    // Khởi chạy HuntBot với số xu: ah <xu | max | all | half>
    if (hb.active) {
      const remainMs = Math.max(0, hb.active.finishAt - Date.now());
      return `🤖 HuntBot đang đi săn rồi! Còn ${formatDuration(remainMs)} nữa sẽ xong (gõ \`ah\` để xem tiến độ).`;
    }
    const spendCap = Math.min(user.coins, specs.maxSpend);
    const spend = ['max', 'all', 'het', 'hết'].includes(sub)
      ? spendCap
      : parseAmount(sub, spendCap, { maxCap: specs.maxSpend });
    if (!spend || spend < specs.costPerAnimal) {
      return `❌ Cần nạp ít nhất ${fmtNum(specs.costPerAnimal)} xu để bắt 1 thú (tối đa chuyến này: ${fmtNum(specs.maxSpend)} xu | ví: ${fmtNum(user.coins)} xu).`;
    }
    if (spend > user.coins) {
      return `❌ Ví bạn chỉ có ${fmtNum(user.coins)} xu!`;
    }

    const totalAnimals = Math.min(specs.maxAnimals, Math.floor(spend / specs.costPerAnimal));
    const actualSpend = totalAnimals * specs.costPerAnimal;
    // Thời gian chạy: tối thiểu 1 phút, tỉ lệ theo animalsPerHour
    const durationMs = Math.max(60 * 1000, Math.round((totalAnimals / specs.animalsPerHour) * 3600 * 1000));
    const now = Date.now();
    user.coins -= actualSpend;
    hb.active = {
      startedAt: now,
      finishAt: now + durationMs,
      totalAnimals,
      spent: actualSpend,
    };
    saveDb();

    return [
      `🤖 ĐÃ KHỞI ĐỘNG MÁY SĂN THÚ TỰ ĐỘNG!`,
      `• Đã nạp: -${fmtNum(actualSpend)} xu (Ví còn: ${fmtNum(user.coins)} xu)`,
      `• Dự kiến săn: ${fmtNum(totalAnimals)} thú`,
      `• Thời gian hoàn thành: ${formatDuration(durationMs)}`,
      '👉 Hết giờ gõ `ah` (hoặc kiểm tra tiến độ trong `cd`) để nhận toàn bộ thú + hòm quà!',
    ].join('\n');
  }

  return null;
}

module.exports = {
  ensurePrayAndHuntBot,
  getPrayLuck,
  consumePrayPoint,
  handlePrayAndAutoHunt,
};

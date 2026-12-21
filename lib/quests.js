'use strict';

const {
  saveDb,
  getVnDayKey,
  msUntilVnMidnight,
  formatDuration,
  fmtNum,
  checkCooldown,
  progressBar,
  awardXp,
  pickRandom,
} = require('./store');

// ── 1. Nhiệm vụ Hàng Ngày (4 nhiệm vụ/ngày, reset 00:00 VN) ──
const DAILY_POOL = [
  { type: 'hunt',    label: 'Đi săn thú (/hunt)',                 target: 3, reward: 180 },
  { type: 'battle',  label: 'Đấu thú (/battle hoặc /b)',          target: 2, reward: 220 },
  { type: 'gamble',  label: 'Chơi mini-game (/cf, /slot, /bj)',   target: 3, reward: 200 },
  { type: 'pray',    label: 'Cầu nguyện may mắn (/pray)',         target: 1, reward: 160 },
  { type: 'earn',    label: 'Kiếm xu (/work hoặc /beg)',          target: 2, reward: 160 },
  { type: 'sell',    label: 'Bán thú lấy xu (/sell)',             target: 1, reward: 150 },
  { type: 'noitu',   label: 'Chơi Nối Từ (/noitu)',               target: 3, reward: 200 },
  { type: 'dem',     label: 'Đếm số chuẩn xác (/dem)',            target: 3, reward: 180 },
  { type: 'finance', label: 'Ghi sổ thu chi (/chi hoặc /thu)',    target: 1, reward: 120 },
  { type: 'social',  label: 'Tương tác (/hug, /ship, /roast)',    target: 1, reward: 120 },
];

// ── 2. Nhiệm vụ Hàng Tuần (2 nhiệm vụ lớn/tuần, reset Thứ 2 00:00 VN) ──
const WEEKLY_POOL = [
  { type: 'hunt',   label: 'Đi săn tổng cộng 20 lượt (/hunt hoặc /ah)', target: 20, reward: 1200, box: 'crate' },
  { type: 'battle', label: 'Đấu 10 trận Battle (/battle)',              target: 10, reward: 1300, box: 'crate' },
  { type: 'gamble', label: 'Chơi 15 ván Casino (/cf, /slot, /bj)',      target: 15, reward: 1100, box: 'lootbox' },
  { type: 'noitu',  label: 'Nối chuẩn 15 từ tiếng Việt (/noitu)',       target: 15, reward: 1100, box: 'lootbox' },
  { type: 'dem',    label: 'Đếm chuẩn 25 lượt (/dem)',                  target: 25, reward: 1100, box: 'crate' },
  { type: 'pray',   label: 'Cầu nguyện 5 lần (/pray)',                  target: 5,  reward: 1000, box: 'crate' },
];

// ── 3. Thành Tựu Dài Hạn (Milestones — thưởng 1 lần vĩnh viễn) ──
const MILESTONES = [
  { id: 'hunt_20',   label: 'Thợ Săn Tân Thủ (20 lượt săn)',       type: 'hunt',   target: 20,  reward: 500,  box: 'crate',   xp: 40 },
  { id: 'hunt_100',  label: 'Bậc Thầy Săn Thú (100 lượt săn)',     type: 'hunt',   target: 100, reward: 2500, box: 'wbox',    xp: 120 },
  { id: 'battle_10', label: 'Chiến Binh Đấu Trường (10 trận)',     type: 'battle', target: 10,  reward: 800,  box: 'wbox',    xp: 50 },
  { id: 'battle_50', label: 'Chiến Thần Bất Bại (50 trận)',        type: 'battle', target: 50,  reward: 3500, box: 'wbox',    xp: 150 },
  { id: 'pray_10',   label: 'Tín Đồ May Mắn (10 lần Pray)',        type: 'pray',   target: 10,  reward: 700,  box: 'crate',   xp: 40 },
  { id: 'equip_1',   label: 'Vũ Trang Đội Thú (Lắp 1 trang bị)',   type: 'equip',  target: 1,   reward: 600,  box: 'crate',   xp: 35 },
  { id: 'noitu_20',  label: 'Vua Nối Từ (Nối 20 từ chuẩn)',        type: 'noitu',  target: 20,  reward: 800,  box: 'lootbox', xp: 45 },
  { id: 'dem_30',    label: 'Thần Số Học (Đếm chuẩn 30 số)',       type: 'dem',    target: 30,  reward: 800,  box: 'lootbox', xp: 45 },
];

const BOX_LABEL = {
  lootbox: '🎁 1 Hòm Quà',
  crate: '📦 1 Hòm Ngọc',
  wbox: '🧰 1 Hòm Trang Bị',
};

function getVnWeekKey(ts = Date.now()) {
  const vnNow = new Date(ts + 7 * 3600 * 1000);
  // Lùi về Thứ 2 đầu tuần
  const dow = (vnNow.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const mon = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate() - dow));
  const y = mon.getUTCFullYear();
  const m = String(mon.getUTCMonth() + 1).padStart(2, '0');
  const d = String(mon.getUTCDate()).padStart(2, '0');
  return `${y}-W-${m}-${d}`;
}

function ensureQuestStats(user) {
  if (!user.questTotals || typeof user.questTotals !== 'object') user.questTotals = {};
  if (!Array.isArray(user.milestonesClaimed)) user.milestonesClaimed = [];
}

function ensureDailyQuests(user) {
  ensureQuestStats(user);
  const today = getVnDayKey();
  if (user.quests && user.quests.day === today && Array.isArray(user.quests.items) && user.quests.items.length >= 3) {
    if (typeof user.quests.rerollsLeft !== 'number') user.quests.rerollsLeft = 1;
    return user.quests;
  }

  // Chọn 4 nhiệm vụ đa dạng mỗi ngày (hunt + battle + 2 nhiệm vụ xoay vòng)
  const extraPool = DAILY_POOL.slice(2);
  const idSeed = [...String(user.id || '0')].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  const daySeed = Number(today.replace(/-/g, '')) + idSeed;
  const idxA = daySeed % extraPool.length;
  const idxB = (idxA + 3) % extraPool.length;
  const chosen = [DAILY_POOL[0], DAILY_POOL[1], extraPool[idxA], extraPool[idxB]];

  user.quests = {
    day: today,
    allBonusClaimed: false,
    rerollsLeft: 1,
    items: chosen.map((q) => ({
      type: q.type,
      label: q.label,
      target: q.target,
      progress: 0,
      reward: q.reward,
      done: false,
    })),
  };
  saveDb();
  return user.quests;
}

function ensureWeeklyQuests(user) {
  ensureQuestStats(user);
  const weekKey = getVnWeekKey();
  if (user.weeklyQuests && user.weeklyQuests.week === weekKey && Array.isArray(user.weeklyQuests.items)) {
    return user.weeklyQuests;
  }
  const idSeed = [...String(user.id || '0')].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  const wSeed = [...weekKey].reduce((s, ch) => s + ch.charCodeAt(0), 0) + idSeed;
  const idx1 = wSeed % WEEKLY_POOL.length;
  const idx2 = (idx1 + 2) % WEEKLY_POOL.length;
  const chosen = [WEEKLY_POOL[idx1], WEEKLY_POOL[idx2]];

  user.weeklyQuests = {
    week: weekKey,
    allBonusClaimed: false,
    items: chosen.map((q) => ({
      type: q.type,
      label: q.label,
      target: q.target,
      progress: 0,
      reward: q.reward,
      box: q.box,
      done: false,
    })),
  };
  saveDb();
  return user.weeklyQuests;
}

/**
 * Cộng tiến độ cho cả Daily Quest, Weekly Quest & Thành tựu dài hạn!
 */
function trackQuest(user, type, amount = 1) {
  const qState = ensureDailyQuests(user);
  const wState = ensureWeeklyQuests(user);
  ensureQuestStats(user);

  const notes = [];
  let changed = false;

  // 1. Tổng tích lũy cho Thành Tựu
  user.questTotals[type] = (user.questTotals[type] || 0) + amount;
  for (const ms of MILESTONES) {
    if (ms.type !== type || user.milestonesClaimed.includes(ms.id)) continue;
    if (user.questTotals[type] >= ms.target) {
      user.milestonesClaimed.push(ms.id);
      user.coins += ms.reward;
      user.inv[ms.box] = (user.inv[ms.box] || 0) + 1;
      awardXp(user, ms.xp);
      changed = true;
      notes.push(`🏅 ĐẠT THÀNH TỰU "${ms.label}": +${fmtNum(ms.reward)} xu & ${BOX_LABEL[ms.box]}!`);
    }
  }

  // 2. Daily Quest
  for (const item of qState.items) {
    if (item.type !== type || item.done) continue;
    item.progress = Math.min(item.target, item.progress + amount);
    changed = true;
    if (item.progress >= item.target) {
      item.done = true;
      user.coins += item.reward;
      awardXp(user, 20);
      notes.push(`✅ Xong NV ngày "${item.label}" (+${fmtNum(item.reward)} xu)!`);
    }
  }

  if (!qState.allBonusClaimed && qState.items.every((i) => i.done)) {
    qState.allBonusClaimed = true;
    user.coins += 500;
    user.inv.lootbox = (user.inv.lootbox || 0) + 1;
    user.inv.crate = (user.inv.crate || 0) + 1;
    awardXp(user, 60);
    changed = true;
    notes.push('🏆 HOÀN THÀNH TOÀN BỘ NHIỆM VỤ HÔM NAY! Thưởng lớn: +500 xu + 🎁 1 Hòm Quà + 📦 1 Hòm Ngọc!');
  }

  // 3. Weekly Quest
  for (const wItem of wState.items) {
    if (wItem.type !== type || wItem.done) continue;
    wItem.progress = Math.min(wItem.target, wItem.progress + amount);
    changed = true;
    if (wItem.progress >= wItem.target) {
      wItem.done = true;
      user.coins += wItem.reward;
      user.inv[wItem.box] = (user.inv[wItem.box] || 0) + 1;
      awardXp(user, 50);
      notes.push(`🌟 Xong NV tuần "${wItem.label}" (+${fmtNum(wItem.reward)} xu & ${BOX_LABEL[wItem.box]})!`);
    }
  }

  if (!wState.allBonusClaimed && wState.items.every((i) => i.done)) {
    wState.allBonusClaimed = true;
    user.coins += 2500;
    user.inv.wbox = (user.inv.wbox || 0) + 1;
    user.inv.crate = (user.inv.crate || 0) + 1;
    awardXp(user, 120);
    changed = true;
    notes.push('👑 HOÀN THÀNH NHIỆM VỤ TUẦN! Thưởng khủng: +2,500 xu + 🧰 1 Hòm Trang Bị + 📦 1 Hòm Ngọc!');
  }

  if (changed) saveDb();
  return notes.length ? `\n\n${notes.join('\n')}` : '';
}

function renderQuests(user, arg = '') {
  const sub = String(arg || '').trim().toLowerCase();
  const qState = ensureDailyQuests(user);
  const wState = ensureWeeklyQuests(user);
  ensureQuestStats(user);

  // 1. Đổi ngẫu nhiên 1 nhiệm vụ ngày chưa xong (1 lần miễn phí mỗi ngày)
  if (['reroll', 'rr', 'doi', 'roll', 'refresh'].includes(sub)) {
    if ((qState.rerollsLeft || 0) <= 0) {
      return '⏳ Bạn đã dùng hết lượt đổi nhiệm vụ ngày miễn phí hôm nay! Chờ 00:00 VN reset nhé.';
    }
    const undoneIdx = qState.items.findIndex((i) => !i.done);
    if (undoneIdx === -1) return '🏆 Bạn đã hoàn thành hết nhiệm vụ hôm nay rồi, không cần đổi nữa!';
    const curTypes = new Set(qState.items.map((i) => i.type));
    const candidates = DAILY_POOL.filter((t) => !curTypes.has(t.type));
    if (!candidates.length) return '📋 Không còn nhiệm vụ dự phòng để đổi.';
    const oldItem = qState.items[undoneIdx];
    const picked = pickRandom(candidates);
    qState.items[undoneIdx] = {
      type: picked.type,
      label: picked.label,
      target: picked.target,
      progress: 0,
      reward: picked.reward,
      done: false,
    };
    qState.rerollsLeft -= 1;
    saveDb();
    return `🔄 Đã đổi nhiệm vụ "${oldItem.label}" → **"${picked.label}"** (0/${picked.target}, thưởng ${fmtNum(picked.reward)} xu)!\n\n${renderQuests(user)}`;
  }

  // 2. Xem bảng Thành Tựu Dài Hạn (quest all / quest thanhtuu)
  if (['all', 'a', 'tt', 'thanhtuu', 'milestone', 'milestones', 'ach'].includes(sub)) {
    const lines = [`🏅 THÀNH TỰU DÀI HẠN — ${user.name} (${user.milestonesClaimed.length}/${MILESTONES.length})`, ''];
    for (const ms of MILESTONES) {
      const done = user.milestonesClaimed.includes(ms.id);
      const cur = Math.min(ms.target, user.questTotals[ms.type] || 0);
      const bar = progressBar(done ? ms.target : cur, ms.target, 6);
      lines.push(`${done ? '✅' : '⬜'} ${ms.label}`);
      lines.push(`   ${done ? ms.target : cur}/${ms.target} [${bar}] · +${fmtNum(ms.reward)} xu + ${BOX_LABEL[ms.box]}`);
    }
    return lines.join('\n');
  }

  // 3. Xem Daily + Weekly Quest mặc định
  const remain = formatDuration(msUntilVnMidnight());
  const lines = [`📋 NHIỆM VỤ HÔM NAY (${qState.day}) — reset sau ${remain}`, ''];
  for (const item of qState.items) {
    const icon = item.done ? '✅' : '⬜';
    const bar = progressBar(item.progress, item.target, 6);
    lines.push(`${icon} ${item.label}`);
    lines.push(`   ${item.progress}/${item.target} [${bar}] · +${fmtNum(item.reward)} xu`);
  }
  lines.push(
    qState.allBonusClaimed
      ? '🏆 Đã nhận đủ thưởng hoàn thành cả 4 NV hôm nay!'
      : '🎁 Xong cả 4 NV ngày: +500 xu + 🎁 1 Hòm Quà + 📦 1 Hòm Ngọc!'
  );

  lines.push('');
  lines.push(`🌟 NHIỆM VỤ TUẦN (${wState.week}):`);
  for (const wItem of wState.items) {
    const icon = wItem.done ? '✅' : '⬜';
    const bar = progressBar(wItem.progress, wItem.target, 6);
    lines.push(`${icon} ${wItem.label}`);
    lines.push(`   ${wItem.progress}/${wItem.target} [${bar}] · +${fmtNum(wItem.reward)} xu + ${BOX_LABEL[wItem.box]}`);
  }
  lines.push(
    wState.allBonusClaimed
      ? '👑 Đã nhận thưởng lớn NV Tuần!'
      : '👑 Xong cả 2 NV tuần: +2,500 xu + 🧰 1 Hòm Trang Bị + 📦 1 Hòm Ngọc!'
  );
  lines.push('');
  lines.push(`💡 Gõ \`quest reroll\` (còn ${qState.rerollsLeft} lượt đổi NV ngày) | \`quest all\` (xem ${MILESTONES.length} Thành Tựu)`);
  return lines.join('\n');
}

function renderCooldowns(user) {
  const today = getVnDayKey();
  const dailyReady = user.lastDailyDay !== today;
  const cds = [
    { label: '🎁 /daily (Điểm danh)',  remain: dailyReady ? 0 : msUntilVnMidnight() },
    { label: '🏹 /hunt (Săn thú)',     remain: checkCooldown(user, 'hunt', 15 * 1000) },
    { label: '⚔️ /battle (Đấu thú)',   remain: checkCooldown(user, 'battle', 15 * 1000) },
    { label: '🙏 /pray (Cầu nguyện)',  remain: checkCooldown(user, 'pray', 5 * 60 * 1000) },
    { label: '🙏 /beg (Xin xu)',       remain: checkCooldown(user, 'beg', 3 * 60 * 1000) },
    { label: '💼 /work (Đi làm)',      remain: checkCooldown(user, 'work', 15 * 60 * 1000) },
    { label: '🕶️ /crime (Phi vụ)',     remain: checkCooldown(user, 'crime', 20 * 60 * 1000) },
    { label: '🥷 /rob (Trộm ví)',      remain: checkCooldown(user, 'rob', 30 * 60 * 1000) },
  ];

  const lines = [`⏱️ TRẠNG THÁI HỒI CHIÊU — ${user.name}`, ''];
  for (const c of cds) {
    lines.push(c.remain === 0 ? `🟢 ${c.label}: Sẵn sàng!` : `⏳ ${c.label}: còn ${formatDuration(c.remain)}`);
  }

  // Trạng thái HuntBot (/ah)
  const hbActive = user.huntbot && user.huntbot.active;
  if (hbActive) {
    const left = hbActive.finishAt - Date.now();
    lines.push(
      left <= 0
        ? '🤖 /ah (HuntBot): ✅ ĐÃ XONG! Gõ `ah` để thu hoạch thú ngay!'
        : `🤖 /ah (HuntBot): đang tự săn (${hbActive.totalAnimals} thú), còn ${formatDuration(left)}`
    );
  } else {
    lines.push('🤖 /ah (HuntBot): 🟢 Đang rảnh (gõ `ah <xu>` để tự động bắt thú)');
  }

  const qState = ensureDailyQuests(user);
  const wState = ensureWeeklyQuests(user);
  const doneDaily = qState.items.filter((i) => i.done).length;
  const doneWeekly = wState.items.filter((i) => i.done).length;
  lines.push('');
  lines.push(`📋 Nhiệm vụ (/quest): Ngày ${doneDaily}/${qState.items.length} · Tuần ${doneWeekly}/${wState.items.length}`);

  const boxes = (user.inv.lootbox || 0) + (user.inv.crate || 0) + (user.inv.wbox || 0);
  if (boxes > 0) {
    lines.push(`📦 Hòm chưa mở: ${fmtNum(boxes)} hòm (gõ \`open all\` để mở ngay!)`);
  }
  return lines.join('\n');
}

module.exports = { ensureDailyQuests, ensureWeeklyQuests, trackQuest, renderQuests, renderCooldowns };

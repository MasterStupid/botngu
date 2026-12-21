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
} = require('./store');

const QUEST_TEMPLATES = [
  { type: 'hunt',    label: 'Đi săn thú (/hunt)',              target: 3, reward: 180 },
  { type: 'gamble',  label: 'Chơi mini-game (/cf, /slot, /bj)', target: 3, reward: 200 },
  { type: 'battle',  label: 'Đấu thú (/battle hoặc /b)',       target: 2, reward: 200 },
  { type: 'earn',    label: 'Kiếm xu (/work hoặc /beg)',       target: 2, reward: 160 },
  { type: 'finance', label: 'Ghi sổ thu chi (/chi hoặc /thu)', target: 1, reward: 120 },
  { type: 'social',  label: 'Tương tác (/hug, /ship, /roast)', target: 1, reward: 120 },
];

function ensureDailyQuests(user) {
  const today = getVnDayKey();
  if (user.quests && user.quests.day === today) return user.quests;

  // Luôn chọn 3 nhiệm vụ đa dạng mỗi ngày (hunt + gamble + 1 nhiệm vụ ngẫu nhiên)
  const extraPool = QUEST_TEMPLATES.slice(2);
  const idSeed = String(user.id || '0').charCodeAt(0) || 0;
  const daySeed = Number(today.replace(/-/g, '')) + idSeed;
  const third = extraPool[daySeed % extraPool.length];
  const chosen = [QUEST_TEMPLATES[0], QUEST_TEMPLATES[1], third];

  user.quests = {
    day: today,
    allBonusClaimed: false,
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

/**
 * Increment matching quest progress; returns celebration string if any quest completes!
 */
function trackQuest(user, type, amount = 1) {
  const qState = ensureDailyQuests(user);
  const notes = [];
  let changed = false;

  for (const item of qState.items) {
    if (item.type !== type || item.done) continue;
    item.progress = Math.min(item.target, item.progress + amount);
    changed = true;
    if (item.progress >= item.target) {
      item.done = true;
      user.coins += item.reward;
      awardXp(user, 20);
      notes.push(`✅ Xong nhiệm vụ "${item.label}" (+${fmtNum(item.reward)} xu)!`);
    }
  }

  if (!qState.allBonusClaimed && qState.items.every((i) => i.done)) {
    qState.allBonusClaimed = true;
    user.coins += 400;
    user.inv.lootbox = (user.inv.lootbox || 0) + 1;
    awardXp(user, 50);
    changed = true;
    notes.push('🏆 HOÀN THÀNH CẢ 3 NHIỆM VỤ HÔM NAY! Thưởng lớn: +400 xu + 1 Hòm Quà (/open lootbox)!');
  }

  if (changed) saveDb();
  return notes.length ? `\n\n${notes.join('\n')}` : '';
}

function renderQuests(user) {
  const qState = ensureDailyQuests(user);
  const remain = formatDuration(msUntilVnMidnight());
  const lines = [`📋 NHIỆM VỤ HÔM NAY (${qState.day}) — reset sau ${remain}`, ''];
  for (const item of qState.items) {
    const icon = item.done ? '✅' : '⬜';
    const bar = progressBar(item.progress, item.target, 6);
    lines.push(`${icon} ${item.label}`);
    lines.push(`   ${item.progress}/${item.target} [${bar}] · Thưởng ${fmtNum(item.reward)} xu`);
  }
  lines.push('');
  lines.push(
    qState.allBonusClaimed
      ? '🏆 Bạn đã nhận đủ thưởng hoàn thành cả 3 nhiệm vụ hôm nay!'
      : '🎁 Hoàn thành cả 3 nhiệm vụ: nhận thêm +400 xu & 1 Hòm Quà!'
  );
  return lines.join('\n');
}

function renderCooldowns(user) {
  const today = getVnDayKey();
  const dailyReady = user.lastDailyDay !== today;
  const cds = [
    { label: '🎁 /daily (Điểm danh)',  remain: dailyReady ? 0 : msUntilVnMidnight() },
    { label: '🏹 /hunt (Săn thú)',     remain: checkCooldown(user, 'hunt', 15 * 1000) },
    { label: '⚔️ /battle (Đấu thú)',   remain: checkCooldown(user, 'battle', 15 * 1000) },
    { label: '🙏 /beg (Xin xu)',       remain: checkCooldown(user, 'beg', 3 * 60 * 1000) },
    { label: '💼 /work (Đi làm)',      remain: checkCooldown(user, 'work', 15 * 60 * 1000) },
    { label: '🕶️ /crime (Phi vụ)',     remain: checkCooldown(user, 'crime', 20 * 60 * 1000) },
    { label: '🥷 /rob (Trộm ví)',      remain: checkCooldown(user, 'rob', 30 * 60 * 1000) },
  ];

  const lines = [`⏱️ TRẠNG THÁI HỒI CHIÊU — ${user.name}`, ''];
  for (const c of cds) {
    lines.push(c.remain === 0 ? `🟢 ${c.label}: Sẵn sàng!` : `⏳ ${c.label}: còn ${formatDuration(c.remain)}`);
  }

  const qState = ensureDailyQuests(user);
  const doneCount = qState.items.filter((i) => i.done).length;
  lines.push('');
  lines.push(`📋 Nhiệm vụ (/quest): ${doneCount}/${qState.items.length} hoàn thành`);

  const boxes = (user.inv.lootbox || 0) + (user.inv.crate || 0);
  if (boxes > 0) {
    lines.push(`📦 Hòm chưa mở: ${boxes} hòm (gõ /open all để mở ngay!)`);
  }
  return lines.join('\n');
}

module.exports = { ensureDailyQuests, trackQuest, renderQuests, renderCooldowns };

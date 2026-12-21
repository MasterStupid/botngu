'use strict';

const {
  db,
  saveDb,
  getUser,
  getBankLimit,
  getVnDayKey,
  msUntilVnMidnight,
  formatDuration,
  fmtNum,
  checkCooldown,
  setCooldown,
  awardXp,
  parseAmount,
  findUserByQuery,
  randInt,
  pickRandom,
} = require('./store');
const { trackQuest, renderQuests, renderCooldowns } = require('./quests');
const { formatActiveGemsCompact } = require('./gems');
const { getPrayLuck } = require('./autohunt');
const { formatUserBadge } = require('./avatar');
const { isAdmin } = require('./vps_ops');

const JOBS = [
  'shipper giao trà sữa khắp Hải Phòng',
  'code thuê fix bug xuyên đêm',
  'pha chế quán cà phê vỉa hè',
  'bán bánh mì pate buổi sáng',
  'chạy xe ôm công nghệ',
  'dạy gia sư toán cho học sinh',
  'cài Win dạo cho sinh viên',
  'edit video TikTok kiếm view',
  'trông tiệm net ca tối',
  'thiết kế slide PowerPoint gấp',
];

const BEG_WIN = [
  'Một người qua đường thương tình cho bạn',
  'Ông chú đi SH dừng lại nhét vào tay bạn',
  'Bà bán nước mía thối dư cho bạn',
  'Bạn cũ trả nợ bất ngờ cho bạn',
  'Nhặt được ngoài góc tường',
];

const BEG_FAIL = [
  'Người ta bảo: "Đi /work đi thanh niên ơi!"',
  'Chó sủa đuổi bạn chạy mất dép, chẳng được đồng nào.',
  'Ai cũng giả vờ nhìn điện thoại bước qua...',
  'Bạn xin nhầm trúng người còn nghèo hơn bạn 😅',
];

const CRIME_WIN = [
  'Lẻn vào kho săn được đợt sale hủy diệt bán lại lời',
  'Trúng mánh đầu cơ vé concert thu về',
  'Phá đảo giải cờ tướng vỉa hè hốt trọn',
  'Hack nhẹ máy bán nước tự động nhặt được',
];

const CRIME_FAIL = [
  'Bị bảo vệ phát hiện, nộp phạt nóng',
  'Bị công an phường mời lên uống trà, đóng phạt',
  'Vấp ngã rơi mất ví khi đang chạy, mất',
  'Phi vụ bể kèo, phải đền bù',
];

function handleEconomy(cmd, arg, user, chatId = '', meta = {}) {
  if (cmd === '/cd' || cmd === '/ready' || cmd === '/hoichieu' || cmd === '/cooldown') {
    return renderCooldowns(user);
  }
  if (cmd === '/quest' || cmd === '/quests' || cmd === '/nv' || cmd === '/q') {
    return renderQuests(user, arg);
  }
  if (cmd === '/setname' || cmd === '/doiten') {
    const clean = arg.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!clean || clean.length < 2) {
      return 'Cách dùng: /setname <tên hiển thị mới> (2–30 ký tự, vd: /setname Minh Khôi)';
    }
    user.name = clean;
    user.customName = true;
    saveDb();
    return `✨ Đã đổi tên hiển thị của bạn thành: ${user.name}!`;
  }

  if (cmd === '/daily' || cmd === '/d') {
    const todayKey = getVnDayKey();
    if (user.lastDailyDay === todayKey) {
      const remain = msUntilVnMidnight();
      return `⏳ Bạn đã điểm danh hôm nay (${todayKey}) rồi!\n🕒 Reset lúc 00:00 giờ VN (còn ${formatDuration(remain)}).`;
    }

    const yesterdayKey = getVnDayKey(Date.now() - 24 * 3600 * 1000);
    user.streak = user.lastDailyDay === yesterdayKey ? user.streak + 1 : 1;
    user.lastDailyDay = todayKey;
    user.lastDailyTs = Date.now();

    const baseReward = randInt(250, 550);
    const streakBonus = Math.min(user.streak * 40, 800);
    let total = baseReward + streakBonus;
    const extras = [];

    if (user.vip) {
      const vipBonus = Math.round(total * 0.2);
      total += vipBonus;
      extras.push(`👑 VIP +20%: +${fmtNum(vipBonus)} xu`);
    }

    // 20% cơ hội nổ Ngày May Mắn x2 thưởng
    if (Math.random() < 0.20) {
      total *= 2;
      extras.push('🌟 NGÀY MAY MẮN: Nhân đôi (x2) toàn bộ thưởng!');
    }

    // 30% cơ hội rơi thêm vật phẩm ngẫu nhiên
    const dropRoll = Math.random();
    if (dropRoll < 0.20) {
      user.inv.lootbox = (user.inv.lootbox || 0) + 1;
      extras.push('🎁 Quà rơi thêm: +1 Hòm Quà (mở bằng /open lootbox)');
    } else if (dropRoll < 0.30) {
      user.inv.crate = (user.inv.crate || 0) + 1;
      extras.push('📦 Quà rơi thêm: +1 Hòm Ngọc (mở bằng /open crate)');
    }

    user.coins += total;
    const lvUp = awardXp(user, 25);
    saveDb();

    const lines = [
      `🎁 ĐIỂM DANH HÀNG NGÀY (${todayKey})`,
      `• Ngẫu nhiên: +${fmtNum(baseReward)} xu`,
      `• Chuỗi ${user.streak} ngày 🔥: +${fmtNum(streakBonus)} xu`,
      ...extras.map((e) => `• ${e}`),
      `👉 Tổng nhận: +${fmtNum(total)} xu (+25 XP)`,
      `💰 Ví hiện tại: ${fmtNum(user.coins)} xu`,
      '💡 Tiếp theo: gõ /cd xem lệnh sẵn sàng hoặc /quest xem nhiệm vụ hôm nay!',
    ];
    return lines.join('\n') + (lvUp ? `\n\n${lvUp}` : '');
  }

  // ── Admin Economy (Minecraft / Discord style): money give @p 1b | money set @p 0 | money take @p 500k ──
  if (cmd === '/money' && arg) {
    const parts = arg.split(/\s+/).filter(Boolean);
    const sub = (parts[0] || '').toLowerCase();
    if (['give', 'add', 'set', 'take', 'remove', 'sub'].includes(sub)) {
      if (!isAdmin(chatId, user.id)) {
        return '⛔ Lệnh cấp/chỉnh xu (money give/set/take) chỉ dành cho chủ bot (ADMIN_CHAT_IDS).';
      }
      if (parts.length < 3) {
        return 'Cách dùng (Admin):\n• money give @p 1b (cộng 1 tỷ xu cho bản thân)\n• money give @a 100k (phát 100k xu cho tất cả)\n• money give <tên/ID> 50m\n• money set @p 1000 | money take @p 500k';
      }

      const amtRaw = parts[parts.length - 1];
      const targetRaw = parts.slice(1, -1).join(' ').trim();
      const targetKey = targetRaw.toLowerCase();

      // Giải mã đối tượng: @p / @s / me (chính mình), @a / @all (tất cả), hoặc tìm theo tên/ID
      let targets = [];
      if (['@p', '@s', 'me', 'self', 'toi'].includes(targetKey)) {
        targets = [user];
      } else if (['@a', '@all', 'all'].includes(targetKey)) {
        targets = Object.values(db.users);
      } else {
        const cleanQuery = targetRaw.replace(/^@/, '');
        const found = cleanQuery.toLowerCase() === user.name.toLowerCase() || cleanQuery === user.id
          ? user
          : findUserByQuery(cleanQuery);
        if (!found) return `❌ Không tìm thấy người chơi "${targetRaw}" (xem /top hoặc dùng @p cho chính bạn, @a cho tất cả).`;
        targets = [found];
      }

      const isSet = sub === 'set';
      const isTake = sub === 'take' || sub === 'remove' || sub === 'sub';
      const isZeroSet = isSet && amtRaw.trim() === '0';
      const isAllTake = isTake && ['all', 'max', 'het', 'hết'].includes(amtRaw.toLowerCase());
      const MAX_ADMIN_COINS = 1e13; // Trần 10 nghìn tỷ tránh tràn số JS

      let amt = 0;
      if (!isZeroSet && !isAllTake) {
        amt = parseAmount(amtRaw, MAX_ADMIN_COINS, { maxCap: MAX_ADMIN_COINS });
        if (!amt || amt <= 0) {
          return '❌ Số xu không hợp lệ (hỗ trợ: 500, 10k, 5m, 1b, 1t — vd: money give @p 1b).';
        }
      }

      for (const t of targets) {
        if (isSet) {
          t.coins = isZeroSet ? 0 : Math.min(MAX_ADMIN_COINS, amt);
        } else if (isTake) {
          t.coins = isAllTake ? 0 : Math.max(0, t.coins - amt);
        } else {
          t.coins = Math.min(MAX_ADMIN_COINS, t.coins + amt);
        }
      }
      saveDb();

      const actionLabel = isSet
        ? `đặt ví thành ${fmtNum(isZeroSet ? 0 : amt)} xu`
        : isTake
          ? `trừ ${isAllTake ? 'toàn bộ' : fmtNum(amt)} xu`
          : `cấp +${fmtNum(amt)} xu`;

      if (targets.length === 1) {
        const t = targets[0];
        return `👑 ADMIN: Đã ${actionLabel} cho ${t.name}!\n💰 Ví hiện tại của ${t.name}: ${fmtNum(t.coins)} xu`;
      }
      return `👑 ADMIN: Đã ${actionLabel} cho toàn bộ ${targets.length} người chơi!`;
    }
  }

  if (cmd === '/cash' || cmd === '/bal' || cmd === '/money' || cmd === '/vi' || cmd === '/c') {
    const limit = getBankLimit(user);
    const total = user.coins + user.bank;
    const buffs = [];
    if (user.buffs.luckyUses > 0) buffs.push(`🍀 Cỏ 4 lá (${user.buffs.luckyUses})`);
    buffs.push(...formatActiveGemsCompact(user));
    const pray = getPrayLuck(user);
    if (pray.points !== 0) buffs.push(`🙏 Pray ${pray.pct >= 0 ? `+${pray.pct}%` : `${pray.pct}%`}`);
    if ((user.inv.padlock || 0) > 0) buffs.push(`🔒 Ổ khóa (x${user.inv.padlock})`);

    return [
      `💳 TÀI SẢN CỦA ${formatUserBadge(user)}${user.name}`,
      `• Ví tiền: ${fmtNum(user.coins)} xu`,
      `• Ngân hàng: ${fmtNum(user.bank)} / ${fmtNum(limit)} xu`,
      `• Tổng tài sản: ${fmtNum(total)} xu`,
      `• Chuỗi daily: ${user.streak} ngày 🔥`,
      buffs.length ? `• Hiệu ứng: ${buffs.join(' | ')}` : '• Hiệu ứng: (Không có — xem `shop`, `gems`, `pray`)',
    ].join('\n');
  }

  if (cmd === '/dep' || cmd === '/deposit' || cmd === '/gui') {
    if (!arg) return 'Cách dùng: /dep <số xu | all | half | 50%> (vd: /dep all)';
    const limit = getBankLimit(user);
    const space = Math.max(0, limit - user.bank);
    if (space <= 0) {
      return `🏦 Ngân hàng đã đầy (${fmtNum(user.bank)}/${fmtNum(limit)} xu)! Mua thêm /buy banknote để mở rộng.`;
    }
    const amt = parseAmount(arg, user.coins, { maxCap: space });
    if (!amt || amt <= 0) return `❌ Số tiền gửi không hợp lệ (ví hiện có ${fmtNum(user.coins)} xu).`;
    if (amt > user.coins) return `❌ Ví chỉ còn ${fmtNum(user.coins)} xu.`;

    user.coins -= amt;
    user.bank += amt;
    saveDb();
    return `🏦 Đã gửi ${fmtNum(amt)} xu vào ngân hàng!\n• Ví: ${fmtNum(user.coins)} xu\n• Ngân hàng: ${fmtNum(user.bank)} / ${fmtNum(limit)} xu`;
  }

  if (cmd === '/with' || cmd === '/withdraw' || cmd === '/rut') {
    if (!arg) return 'Cách dùng: /with <số xu | all | half | 50%> (vd: /with all)';
    const amt = parseAmount(arg, user.bank);
    if (!amt || amt <= 0) return `❌ Số tiền rút không hợp lệ (ngân hàng có ${fmtNum(user.bank)} xu).`;
    if (amt > user.bank) return `❌ Ngân hàng chỉ có ${fmtNum(user.bank)} xu.`;

    user.bank -= amt;
    user.coins += amt;
    saveDb();
    return `💵 Đã rút ${fmtNum(amt)} xu ra ví!\n• Ví: ${fmtNum(user.coins)} xu\n• Ngân hàng: ${fmtNum(user.bank)} xu`;
  }

  if (cmd === '/give' || cmd === '/pay' || cmd === '/chuyen' || cmd === '/transfer' || cmd === '/gv') {
    const parts = arg.split(/\s+/).filter(Boolean);
    // Hỗ trợ viết tự nhiên: "give money Bob 500k", "give xu @Bob 1m", "give Bob 500k", "give 500k Bob"
    if (parts.length && ['money', 'xu', 'tien', 'tiền', 'cash'].includes(parts[0].toLowerCase())) {
      parts.shift();
    }
    if (parts.length < 2) {
      return [
        '💸 CHUYỂN XU GIỮA NGƯỜI CHƠI:',
        '• give money <tên/@tag/ID> <số xu | all | half>',
        '• give <tên/@tag/ID> <số xu> (hoặc give <số xu> <tên>)',
        'Ví dụ: give money Bob 500k | give @MinhKhoi 1m',
        '(Xem danh sách tên người chơi ở: top)',
      ].join('\n');
    }

    // Tự nhận diện số tiền đứng cuối ("give Bob 500k") hoặc đứng đầu ("give 500k Bob")
    const isAmtToken = (tok) => parseAmount(tok, Math.max(user.coins, 1), { maxCap: 1e13 }) !== null;
    let amtRaw = '';
    let targetQuery = '';
    if (isAmtToken(parts[parts.length - 1])) {
      amtRaw = parts.pop();
      targetQuery = parts.join(' ');
    } else if (isAmtToken(parts[0])) {
      amtRaw = parts.shift();
      targetQuery = parts.join(' ');
    } else {
      return '❌ Không nhận diện được số xu (ví dụ: give money Bob 500k | give Bob all).';
    }

    // Ưu tiên người được @mention trực tiếp trong nhóm Zalo (nếu có)
    let target = null;
    if (meta && meta.mentionedUser && meta.mentionedUser.id) {
      if (String(meta.mentionedUser.id) === String(user.id)) {
        return '❌ Bạn không thể tự chuyển xu cho chính mình!';
      }
      target = getUser(meta.mentionedUser.id, meta.mentionedUser.name || targetQuery.replace(/^@+/, ''));
    } else {
      const cleanQ = targetQuery.trim().replace(/^@+/, '').toLowerCase();
      if (['@p', '@s', 'me', 'self'].includes(targetQuery.trim().toLowerCase()) || cleanQ === user.name.toLowerCase() || cleanQ === user.id.toLowerCase()) {
        return '❌ Bạn không thể tự chuyển xu cho chính mình!';
      }
      target = findUserByQuery(targetQuery, user.id);
    }

    if (!target) {
      return `❌ Không tìm thấy người chơi "${targetQuery}" (xem danh sách người chơi bằng lệnh: top, hoặc @tag trực tiếp trong nhóm).`;
    }

    if (user.coins <= 0) {
      return user.bank > 0
        ? `💸 Ví bạn hết xu rồi! Bạn còn ${fmtNum(user.bank)} xu trong ngân hàng — gõ with all để rút ra trước nhé.`
        : '💸 Ví bạn hiện đang có 0 xu.';
    }

    const amt = parseAmount(amtRaw, user.coins, { maxCap: 1e13 });
    if (!amt || amt <= 0) return '❌ Số xu chuyển không hợp lệ (ví dụ: 500, 10k, 1m, all, half).';
    if (amt > user.coins) {
      return `❌ Ví bạn chỉ có ${fmtNum(user.coins)} xu${user.bank > 0 ? ` (ngân hàng còn ${fmtNum(user.bank)} xu — gõ with all để rút)` : ''}.`;
    }

    user.coins -= amt;
    target.coins += amt;
    saveDb();
    return [
      `💸 CHUYỂN XU THÀNH CÔNG!`,
      `• ${user.name} ➡️ ${target.name}: ${fmtNum(amt)} xu`,
      `• Ví ${user.name} còn: ${fmtNum(user.coins)} xu`,
      `• Ví ${target.name} hiện có: ${fmtNum(target.coins)} xu`,
    ].join('\n');
  }

  if (cmd === '/work' || cmd === '/lam' || cmd === '/w') {
    const cd = checkCooldown(user, 'work', 15 * 60 * 1000);
    if (cd > 0) return `⏳ Bạn đang mệt rồi! Nghỉ thêm ${formatDuration(cd)} rồi /work tiếp nhé.`;

    setCooldown(user, 'work');
    const job = pickRandom(JOBS);
    let pay = randInt(110, 290) + user.level * 10;
    let note = '';
    if (Math.random() < 0.15) {
      const tip = randInt(80, 200);
      pay += tip;
      note = `\n✨ Khách bo thêm +${fmtNum(tip)} xu!`;
    }
    if (user.vip) pay = Math.round(pay * 1.2);

    user.coins += pay;
    const lvUp = awardXp(user, 18);
    const qMsg = trackQuest(user, 'earn', 1);
    saveDb();
    return `💼 Bạn vừa ${job} và kiếm được +${fmtNum(pay)} xu (+18 XP)!${note}\n💰 Ví hiện tại: ${fmtNum(user.coins)} xu${lvUp ? `\n${lvUp}` : ''}${qMsg}`;
  }

  if (cmd === '/beg' || cmd === '/xin') {
    const cd = checkCooldown(user, 'beg', 3 * 60 * 1000);
    if (cd > 0) return `⏳ Mới đi xin xong mà! Chờ ${formatDuration(cd)} nữa nhé.`;

    setCooldown(user, 'beg');
    const qMsg = trackQuest(user, 'earn', 1);
    if (Math.random() < 0.70) {
      const amt = randInt(25, 115);
      user.coins += amt;
      saveDb();
      return `🙏 ${pickRandom(BEG_WIN)} ${fmtNum(amt)} xu!\n💰 Ví: ${fmtNum(user.coins)} xu${qMsg}`;
    }
    saveDb();
    return `😅 ${pickRandom(BEG_FAIL)}${qMsg}`;
  }

  if (cmd === '/crime') {
    const cd = checkCooldown(user, 'crime', 20 * 60 * 1000);
    if (cd > 0) return `⏳ Đang bị để ý! Chờ ${formatDuration(cd)} nữa hãy /crime.`;

    setCooldown(user, 'crime');
    if (Math.random() < 0.55) {
      const gain = randInt(250, 750);
      user.coins += gain;
      user.xp += 20;
      saveDb();
      return `🕶️ ${pickRandom(CRIME_WIN)} +${fmtNum(gain)} xu!\n💰 Ví: ${fmtNum(user.coins)} xu`;
    }
    const fine = Math.min(user.coins, randInt(120, 350));
    user.coins -= fine;
    saveDb();
    return `🚨 ${pickRandom(CRIME_FAIL)} ${fmtNum(fine)} xu!\n💰 Ví còn: ${fmtNum(user.coins)} xu`;
  }

  if (cmd === '/rob' || cmd === '/trom') {
    const cd = checkCooldown(user, 'rob', 30 * 60 * 1000);
    if (cd > 0) return `⏳ Bạn cần đợi ${formatDuration(cd)} nữa mới đi /rob tiếp được.`;
    if (!arg) return 'Cách dùng: /rob <tên hoặc ID người chơi> (xem /top)';

    const target = findUserByQuery(arg, user.id);
    if (!target) return `❌ Không tìm thấy người chơi "${arg}".`;
    if (target.coins < 100) return `😅 Ví của ${target.name} quá nghèo (< 100 xu), trộm không bõ công!`;

    setCooldown(user, 'rob');

    // Kiểm tra Ổ Khóa chống trộm của nạn nhân
    if ((target.inv.padlock || 0) > 0) {
      target.inv.padlock -= 1;
      const fine = Math.min(user.coins, 200);
      user.coins -= fine;
      target.coins += fine;
      saveDb();
      return `🔒 BỊ BẮT TẠI TRẬN! ${target.name} đã lắp Ổ Khóa chống trộm!\nBạn bị phạt ngược -${fmtNum(fine)} xu đền cho ${target.name}.`;
    }

    if (Math.random() < 0.45) {
      const pct = randInt(15, 35) / 100;
      const stolen = Math.max(50, Math.min(10000, Math.floor(target.coins * pct)));
      target.coins -= stolen;
      user.coins += stolen;
      saveDb();
      return `🥷 Trộm thành công ${fmtNum(stolen)} xu từ ví của ${target.name}!\n💰 Ví bạn: ${fmtNum(user.coins)} xu (mẹo: dùng /dep all để giữ tiền an toàn trong ngân hàng!)`;
    }

    const fine = Math.min(user.coins, randInt(100, 300));
    user.coins -= fine;
    saveDb();
    return `🚓 Trộm thất bại! ${target.name} phát hiện kịp, bạn bị phạt -${fmtNum(fine)} xu.\n💰 Ví còn: ${fmtNum(user.coins)} xu`;
  }

  return null;
}

module.exports = { handleEconomy };

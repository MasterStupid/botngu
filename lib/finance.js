'use strict';

const {
  db,
  saveDb,
  getVnDayKey,
  fmtNum,
  parseAmount,
  progressBar,
} = require('./store');
const { trackQuest } = require('./quests');

const BANK_ALIASES = {
  MB: 'MB', MBBANK: 'MB',
  VCB: 'VCB', VIETCOMBANK: 'VCB',
  TCB: 'TCB', TECHCOMBANK: 'TCB',
  ACB: 'ACB',
  BIDV: 'BIDV',
  VPB: 'VPBank', VPBANK: 'VPBank',
  TPB: 'TPBank', TPBANK: 'TPBank',
  VIB: 'VIB',
  CTG: 'VietinBank', VIETINBANK: 'VietinBank', ICB: 'VietinBank',
  AGRIBANK: 'Agribank', VBA: 'Agribank',
  SHB: 'SHB',
  MSB: 'MSB',
  OCB: 'OCB',
  STB: 'Sacombank', SACOMBANK: 'Sacombank',
  HDB: 'HDBank', HDBANK: 'HDBank',
  LPB: 'LPBank', LPBANK: 'LPBank',
  TIMO: 'Timo',
  CAKE: 'CAKE',
};

// NAPAS 6-digit BINs (dùng dự phòng sinh chuẩn EMVCo PNG nếu ngân hàng số chưa có trên SePay)
const BANK_BINS = {
  MB: '970422', VCB: '970436', TCB: '970407', ACB: '970416', BIDV: '970418',
  VPBank: '970432', TPBank: '970423', VIB: '970441', VietinBank: '970415',
  Agribank: '970405', SHB: '970443', MSB: '970426', OCB: '970448',
  Sacombank: '970403', HDBank: '970437', LPBank: '970449',
  CAKE: '546034', Timo: '963388',
};

function tlv(id, value) {
  const s = String(value || '');
  return `${id}${String(s.length).padStart(2, '0')}${s}`;
}

function crc16Ccitt(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function stripAsciiInfo(str) {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ._-]/g, '')
    .trim()
    .slice(0, 50);
}

function buildEmvVietQrPayload(bin, account, amount, info) {
  const merchantInfo = tlv('00', 'A000000727') +
    tlv('01', tlv('00', bin) + tlv('01', account)) +
    tlv('02', 'QRIBFTTA');
  let body = tlv('00', '01') +
    tlv('01', amount > 0 ? '12' : '11') +
    tlv('38', merchantInfo) +
    tlv('53', '704');
  if (amount > 0) body += tlv('54', String(Math.round(amount)));
  body += tlv('58', 'VN');
  const cleanInfo = stripAsciiInfo(info);
  if (cleanInfo) body += tlv('62', tlv('08', cleanInfo));
  body += '6304';
  return body + crc16Ccitt(body);
}

const CATEGORIES = [
  { key: '🍜 Ăn uống',     words: ['ăn', 'an ', 'cơm', 'com ', 'phở', 'pho', 'bún', 'bun', 'trà', 'tra ', 'cà phê', 'cafe', 'cf', 'nước', 'nuoc', 'bánh', 'banh', 'nhậu', 'lẩu', 'nướng', 'sáng', 'trưa', 'tối', 'đồ ăn', 'uống', 'milk', 'tea'] },
  { key: '⛽ Di chuyển',   words: ['xăng', 'xang', 'grab', 'be ', 'xanh', 'xe', 'bus', 'gửi xe', 'vé', 've ', 'sửa xe', 'taxi', 'đi lại'] },
  { key: '🛍️ Mua sắm',     words: ['mua', 'áo', 'ao ', 'quần', 'quan ', 'giày', 'giay', 'shopee', 'lazada', 'tiktok', 'sách', 'sach', 'đồ', 'shop', 'siêu thị'] },
  { key: '🏠 Hóa đơn',     words: ['điện', 'dien', 'mạng', 'wifi', 'phòng', 'phong', 'trọ', 'tro ', '4g', '5g', 'thẻ', 'học phí', 'tiền nhà', 'bill', 'internet'] },
  { key: '🎬 Giải trí',    words: ['phim', 'game', 'nạp', 'du lịch', 'chơi', 'bi-a', 'bida', 'net', 'karaoke', 'nhạc', 'spotify', 'netflix'] },
];

function detectCategory(note) {
  const low = ` ${String(note || '').toLowerCase()} `;
  for (const c of CATEGORIES) {
    if (c.words.some((w) => low.includes(w))) return c.key;
  }
  return '📌 Khác';
}

function getLedger(userId) {
  if (!db.finance) db.finance = {};
  if (!db.finance[userId]) db.finance[userId] = [];
  return db.finance[userId];
}

function getBankProfile(userId) {
  if (!db.banks) db.banks = {};
  return db.banks[userId] || null;
}

function buildVietQrUrl(bank, amount, info) {
  const normalizedBank = BANK_ALIASES[String(bank.bankId || '').toUpperCase()] || bank.bankId;
  // CAKE / Timo dùng EMVCo VietQR chuẩn + render PNG trực tiếp
  if (normalizedBank === 'CAKE' || normalizedBank === 'Timo') {
    const payload = buildEmvVietQrPayload(BANK_BINS[normalizedBank], bank.account, amount, info);
    return `https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=16&format=png&data=${encodeURIComponent(payload)}`;
  }
  const qs = new URLSearchParams();
  qs.set('acc', bank.account);
  qs.set('bank', normalizedBank);
  if (amount > 0) qs.set('amount', String(Math.round(amount)));
  if (info) qs.set('des', info.slice(0, 80));
  qs.set('template', 'compact');
  return `https://qr.sepay.vn/img?${qs.toString()}`;
}

async function handleFinance(cmd, arg, user, chatId, ctx) {
  // ── 1. /chi và /thu (Ghi sổ thu chi cá nhân) ──
  if (cmd === '/chi' || cmd === '/thu') {
    const isExpense = cmd === '/chi';
    const parts = arg.split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return ctx.sendMessage(
        chatId,
        isExpense
          ? 'Cách dùng: /chi <số tiền> <ghi chú>\nVí dụ: /chi 35k ăn sáng | /chi 120k đổ xăng'
          : 'Cách dùng: /thu <số tiền> <ghi chú>\nVí dụ: /thu 500k dạy thêm | /thu 5m lương'
      ).then(() => true);
    }

    const amount = parseAmount(parts[0], 0, { maxCap: 1e12 });
    if (!amount || amount <= 0) {
      await ctx.sendMessage(chatId, '❌ Số tiền không hợp lệ (ví dụ: 35k, 150000, 1.5m).');
      return true;
    }

    const note = parts.slice(1).join(' ').trim() || (isExpense ? 'Chi tiêu' : 'Thu nhập');
    const dayKey = getVnDayKey();
    const category = isExpense ? detectCategory(note) : '💵 Thu nhập';
    const ledger = getLedger(user.id);
    ledger.push({
      type: isExpense ? 'chi' : 'thu',
      amount,
      note: note.slice(0, 120),
      category,
      day: dayKey,
      month: dayKey.slice(0, 7),
      ts: Date.now(),
    });
    if (ledger.length > 500) ledger.splice(0, ledger.length - 500);
    const qMsg = trackQuest(user, 'finance', 1);
    saveDb();

    const month = dayKey.slice(0, 7);
    const monthItems = ledger.filter((x) => x.month === month);
    const totalChi = monthItems.filter((x) => x.type === 'chi').reduce((s, x) => s + x.amount, 0);
    const totalThu = monthItems.filter((x) => x.type === 'thu').reduce((s, x) => s + x.amount, 0);

    await ctx.sendMessage(
      chatId,
      [
        `${isExpense ? '💸 ĐÃ GHI CHI' : '💰 ĐÃ GHI THU'}: ${fmtNum(amount)}đ`,
        `• Nội dung: ${note} (${category})`,
        `• Tháng ${month}: Thu ${fmtNum(totalThu)}đ | Chi ${fmtNum(totalChi)}đ | Dư ${fmtNum(totalThu - totalChi)}đ`,
      ].join('\n') + qMsg
    );
    return true;
  }

  // ── 2. /thongke [homnay | thang | all | YYYY-MM] ──
  if (cmd === '/thongke' || cmd === '/sothuchi' || cmd === '/tk') {
    const ledger = getLedger(user.id);
    if (!ledger.length) {
      await ctx.sendMessage(chatId, '📒 Sổ thu chi của bạn đang trống.\nGhi nhanh bằng: /chi 35k ăn sáng hoặc /thu 500k dạy thêm.');
      return true;
    }

    const today = getVnDayKey();
    const thisMonth = today.slice(0, 7);
    const filter = (arg || 'thang').trim().toLowerCase();
    let title = `📊 THỐNG KÊ THÁNG ${thisMonth}`;
    let rows;

    if (filter === 'homnay' || filter === 'day' || filter === 'today') {
      title = `📊 THỐNG KÊ HÔM NAY (${today})`;
      rows = ledger.filter((x) => x.day === today);
    } else if (filter === 'all' || filter === 'tatca') {
      title = '📊 THỐNG KÊ TOÀN BỘ SỔ THU CHI';
      rows = ledger;
    } else if (/^\d{4}-\d{2}$/.test(filter)) {
      title = `📊 THỐNG KÊ THÁNG ${filter}`;
      rows = ledger.filter((x) => x.month === filter);
    } else {
      rows = ledger.filter((x) => x.month === thisMonth);
    }

    const totalThu = rows.filter((x) => x.type === 'thu').reduce((s, x) => s + x.amount, 0);
    const totalChi = rows.filter((x) => x.type === 'chi').reduce((s, x) => s + x.amount, 0);
    const balance = totalThu - totalChi;

    const byCat = {};
    for (const r of rows.filter((x) => x.type === 'chi')) {
      byCat[r.category] = (byCat[r.category] || 0) + r.amount;
    }
    const catLines = Object.entries(byCat)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `  ${k}: ${fmtNum(v)}đ [${progressBar(v, totalChi, 8)}]`);

    const recent = ledger.slice(-5).map((r, i) => {
      const realIdx = ledger.length - Math.min(5, ledger.length) + i + 1;
      return `  #${realIdx} [${r.day.slice(5)}] ${r.type === 'chi' ? '-' : '+'}${fmtNum(r.amount)}đ — ${r.note}`;
    });

    const lines = [
      title,
      `• Tổng thu: +${fmtNum(totalThu)}đ`,
      `• Tổng chi: -${fmtNum(totalChi)}đ`,
      `• Chênh lệch: ${balance >= 0 ? '+' : '-'}${fmtNum(Math.abs(balance))}đ`,
    ];
    if (catLines.length) {
      lines.push('', '📂 Chi theo danh mục:', ...catLines);
    }
    if (recent.length) {
      lines.push('', '🕒 5 giao dịch gần nhất (xóa bằng /xoachi <số>):', ...recent);
    }
    lines.push('', '👉 Xem thêm: /thongke homnay | /thongke all | /thongke 2026-12');
    await ctx.sendMessage(chatId, lines.join('\n'));
    return true;
  }

  // ── 3. /xoachi <số_thứ_tự> ──
  if (cmd === '/xoachi' || cmd === '/delchi') {
    const ledger = getLedger(user.id);
    const idx = parseInt(arg, 10) - 1;
    if (idx < 0 || idx >= ledger.length) {
      await ctx.sendMessage(chatId, '❌ Số giao dịch không hợp lệ (xem số # ở cuối /thongke).');
      return true;
    }
    const [removed] = ledger.splice(idx, 1);
    saveDb();
    await ctx.sendMessage(chatId, `🗑️ Đã xóa giao dịch: ${removed.type === 'chi' ? '-' : '+'}${fmtNum(removed.amount)}đ (${removed.note}).`);
    return true;
  }

  // ── 4. /setbank <mã_NH> <STK> [Tên chủ TK] ──
  if (cmd === '/setbank') {
    const parts = arg.split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      await ctx.sendMessage(
        chatId,
        'Cách dùng: /setbank <Ngân hàng> <Số TK> [Tên chủ TK]\nVí dụ: /setbank MB 0123456789 NGUYEN VAN A\nHỗ trợ: MB, VCB, TCB, ACB, BIDV, VPB, TPB, VIB, VietinBank, Agribank, SHB, MSB, OCB, Sacombank...'
      );
      return true;
    }
    const rawBank = parts[0].toUpperCase();
    const bankId = BANK_ALIASES[rawBank] || rawBank;
    const account = parts[1].replace(/[^A-Za-z0-9]/g, '');
    const accName = parts.slice(2).join(' ').trim();
    if (!account || account.length < 4) {
      await ctx.sendMessage(chatId, '❌ Số tài khoản không hợp lệ.');
      return true;
    }
    if (!db.banks) db.banks = {};
    db.banks[user.id] = { bankId, account, name: accName };
    saveDb();
    await ctx.sendMessage(
      chatId,
      `🏦 Đã lưu tài khoản VietQR cho ${user.name}:\n• Ngân hàng: ${bankId}\n• STK: ${account}${accName ? `\n• Chủ TK: ${accName}` : ''}\n👉 Dùng ngay: /vietqr 50k Tiền trà sữa hoặc /chia 480k 4 Tiền lẩu`
    );
    return true;
  }

  // ── 5. /vietqr <số_tiền> [nội_dung] ──
  if (cmd === '/vietqr' || cmd === '/qrpay') {
    const bank = getBankProfile(user.id);
    if (!bank) {
      await ctx.sendMessage(chatId, '🏦 Bạn chưa cài tài khoản ngân hàng! Chạy trước:\n/setbank MB 0123456789 TEN CUA BAN');
      return true;
    }
    const parts = arg.split(/\s+/).filter(Boolean);
    const amount = parts[0] ? parseAmount(parts[0], 0, { maxCap: 1e11 }) : 0;
    const info = amount > 0 ? parts.slice(1).join(' ').trim() : arg.trim();
    await ctx.sendTyping(chatId);
    const url = buildVietQrUrl(bank, amount || 0, info);
    const caption = [
      `💳 MÃ VIETQR — ${bank.bankId} · ${bank.account}${bank.name ? ` (${bank.name})` : ''}`,
      amount > 0 ? `💰 Số tiền: ${fmtNum(amount)}đ` : '💰 Số tiền: Người chuyển tự nhập',
      info ? `📝 Nội dung: ${info}` : '',
    ].filter(Boolean).join('\n');
    await ctx.sendPhoto(chatId, url, caption);
    return true;
  }

  // ── 6. /chia <tổng_tiền> <số_người> [nội_dung] (Chia bill + tự xuất VietQR!) ──
  if (cmd === '/chia' || cmd === '/split') {
    const parts = arg.split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      await ctx.sendMessage(chatId, 'Cách dùng: /chia <tổng tiền> <số người> [nội dung]\nVí dụ: /chia 485k 4 Tiền lẩu');
      return true;
    }
    const total = parseAmount(parts[0], 0, { maxCap: 1e11 });
    const people = parseInt(parts[1], 10);
    const info = parts.slice(2).join(' ').trim() || 'Chia tiền nhóm';
    if (!total || total <= 0 || !Number.isInteger(people) || people < 2 || people > 200) {
      await ctx.sendMessage(chatId, '❌ Tổng tiền hoặc số người (2–200) không hợp lệ.');
      return true;
    }
    const exact = total / people;
    const rounded = Math.ceil(exact / 1000) * 1000;
    const text = [
      `🧾 CHIA TIỀN NHÓM: ${info}`,
      `• Tổng bill: ${fmtNum(total)}đ ÷ ${people} người`,
      `• Chính xác: ${fmtNum(Math.round(exact))}đ / người`,
      rounded !== Math.round(exact) ? `• Làm tròn đẹp (1k): ${fmtNum(rounded)}đ / người` : '',
    ].filter(Boolean).join('\n');

    const bank = getBankProfile(user.id);
    if (bank) {
      await ctx.sendTyping(chatId);
      const url = buildVietQrUrl(bank, Math.round(exact), info);
      await ctx.sendPhoto(chatId, url, `${text}\n\n💳 Quét mã VietQR (${bank.bankId} · ${bank.account}) để chuyển ${fmtNum(Math.round(exact))}đ!`);
    } else {
      await ctx.sendMessage(chatId, `${text}\n\n💡 Mẹo: Cài /setbank để lần sau /chia tự gửi kèm ảnh mã VietQR thu tiền!`);
    }
    return true;
  }

  return false;
}

module.exports = { handleFinance };

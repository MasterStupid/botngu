'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');
if (fs.existsSync(DATA_FILE)) fs.unlinkSync(DATA_FILE);
if (fs.existsSync(DATA_FILE + '.bak')) fs.unlinkSync(DATA_FILE + '.bak');

const { handleEvent } = require('./bot');
const { db, getUser } = require('./lib/store');

const replies = [];
const mockCtx = {
  httpReq: async (method, url) => {
    if (url.includes('nekos.best')) {
      return { ok: true, status: 200, headers: {}, data: { results: [{ url: 'https://nekos.best/api/v2/hug/sample.gif' }] }, raw: '' };
    }
    if (url.includes('open.er-api.com')) {
      return { ok: true, status: 200, headers: {}, data: { rates: { VND: 25400 } }, raw: '' };
    }
    if (url.includes('api.binance.com')) {
      return { ok: true, status: 200, headers: {}, data: { lastPrice: '98500.25', priceChangePercent: '2.45' }, raw: '' };
    }
    if (url.includes('vi.wikipedia.org')) {
      return { ok: true, status: 200, headers: {}, data: { title: 'Hải Phòng', extract: 'Hải Phòng là thành phố cảng quan trọng.', content_urls: { desktop: { page: 'https://vi.wikipedia.org/wiki/Hải_Phòng' } } }, raw: '' };
    }
    if (url.includes('vnexpress.net')) {
      return { ok: true, status: 200, headers: {}, data: null, raw: '<rss><channel><item><title><![CDATA[Tin nóng thử nghiệm]]></title><link>https://vnexpress.net/test</link></item></channel></rss>' };
    }
    if (url.includes('/api/home')) {
      return { ok: true, status: 200, headers: {}, data: { series: [{ id: 's1', slug: 'nhat-ky', title: 'Nhật ký VPS', partCount: 2, partLabel: 'Kỳ' }], recentParts: [{ seriesTitle: 'Nhật ký VPS', partLabel: 'Kỳ', order: 2, title: 'Chạy bot Zalo' }] }, raw: '' };
    }
    if (url.includes('/api/auth/login')) {
      return { ok: true, status: 200, headers: { 'set-cookie': ['sotay_session=tok123; HttpOnly'] }, data: { authenticated: true }, raw: '' };
    }
    if (url.includes('/api/admin/overview')) {
      return { ok: true, status: 200, headers: {}, data: { series: [{ id: 's1', slug: 'nhat-ky', title: 'Nhật ký VPS', partLabel: 'Kỳ' }] }, raw: '' };
    }
    if (url.includes('/api/admin/parts')) {
      return { ok: true, status: 201, headers: {}, data: { part: { order: 3, slug: 'bai-moi', title: 'Bài mới' } }, raw: '' };
    }
    return { ok: true, status: 200, headers: {}, data: {}, raw: 'Hai Phong: ☀️ +28°C' };
  },
  sendTyping: async () => {},
  sendMessage: async (chatId, text) => { replies.push({ chatId, text }); },
  sendPhoto: async (chatId, url, caption) => { replies.push({ chatId, photo: url, caption }); },
  geminiKey: '',
  geminiUrl: '',
  geminiModel: '',
  delayOverrideMs: 0,
};

let seq = 1;
async function send(text, uid = 'u1', name = 'Alice', chatId = 'c1') {
  const before = replies.length;
  await handleEvent({
    event_name: 'message.text.received',
    message: { msg_id: `m${seq++}`, text, chat: { id: chatId }, from: { id: uid, display_name: name } },
  }, mockCtx);
  return replies.slice(before).map((r) => r.text || `[PHOTO] ${r.photo}`).join('\n---\n');
}

(async () => {
  // Menu
  assert.match(await send('/menu'), /ZALO SUPER BOT/);
  assert.match(await send('/menu game'), /cf all/);
  assert.match(await send('/ping'), /Pong/);

  // Daily (random + VN reset)
  const d1 = await send('/daily');
  assert.match(d1, /ĐIỂM DANH HÀNG NGÀY/);
  const d2 = await send('/daily');
  assert.match(d2, /đã điểm danh hôm nay/);

  // Cash, Dep, With
  const u1 = getUser('u1', 'Alice');
  u1.coins = 1000;
  assert.match(await send('/cash'), /Ví tiền: 1,000 xu/);
  assert.match(await send('/dep half'), /Đã gửi 500 xu/);
  assert.strictEqual(u1.coins, 500);
  assert.strictEqual(u1.bank, 500);
  assert.match(await send('/with all'), /Đã rút 500 xu/);
  assert.strictEqual(u1.coins, 1000);

  // OwO /cf all (auto Heads + all-in! Sends 2 messages: bet info, then 2s delay -> result)
  u1.coins = 500;
  const beforeCfCount = replies.length;
  const cfAll = await send('/cf all');
  assert.strictEqual(replies.length - beforeCfCount, 2, 'cf must send 2 separate messages');
  assert.match(replies[beforeCfCount].text, /ALL-IN.*đặt 500 xu vào mặt Ngửa \(Heads\)/);
  assert.match(replies[beforeCfCount].text, /xoay tít/);
  assert.match(replies[beforeCfCount + 1].text, /Kết quả: rơi ra mặt/);
  assert.match(cfAll, /ALL-IN/);
  assert.ok(u1.coins === 0 || u1.coins === 1000, 'cf all must win 1000 or lose to 0');

  // OwO /cf swapped args (/cf s 50)
  u1.coins = 500;
  const cfSwap = await send('/cf s 50');
  assert.match(cfSwap, /đặt 50 xu vào mặt Sấp \(Tails\)/);

  // Slot (2 messages: spinning -> 2s -> result), Dice, Tài Xỉu, RPS, 8ball, Pick
  u1.coins = 1000;
  const beforeSlotCount = replies.length;
  const slotOut = await send('/slot 50');
  assert.strictEqual(replies.length - beforeSlotCount, 2, 'slot must send 2 separate messages');
  assert.match(replies[beforeSlotCount].text, /quay hũ.*đặt 50 xu/);
  assert.match(replies[beforeSlotCount + 1].text, /KẾT QUẢ QUAY HŨ/);
  assert.match(slotOut, /KẾT QUẢ QUAY HŨ/);
  assert.match(await send('/tx 50 tai'), /TÀI XỈU/);
  assert.match(await send('/dice 50 6'), /đoán số/);
  assert.match(await send('/rps bua 50'), /Búa/);
  assert.match(await send('/8ball Hôm nay đẹp trời không?'), /🎱/);
  assert.match(await send('/pick Phở | Bún bò'), /Bot chọn/);

  // Blackjack interactive flow
  u1.coins = 1000;
  const bj = await send('/bj 100');
  assert.match(bj, /BLACKJACK|XÌ DÁCH/);
  if (db.blackjack.u1) {
    const st = await send('/stand');
    assert.match(st, /BLACKJACK.*KẾT QUẢ/);
  }

  // Work, Beg, Crime, Rob + Padlock
  const u2 = getUser('u2', 'Bob');
  u2.coins = 1000;
  u2.inv.padlock = 1;
  assert.match(await send('/work'), /kiếm được/);
  assert.match(await send('/beg'), /xu|work|Chó|điện thoại|nghèo/);
  assert.match(await send('/crime'), /xu/);
  u1.coins = 500;
  assert.match(await send('/rob Bob'), /Ổ Khóa chống trộm/);
  assert.strictEqual(u2.inv.padlock, 0);

  // Hunt, Zoo, Shop, Buy, Use, Open, Sell
  u1.coins = 5000;
  assert.match(await send('/shop'), /CỬA HÀNG/);
  assert.match(await send('/buy huntgem 1'), /Đã mua/);
  assert.match(await send('/use huntgem'), /Ngọc Săn Thú/);
  assert.match(await send('/hunt'), /đi săn/);
  assert.match(await send('/zoo'), /VƯỜN THÚ/);
  u1.coins = 50000;
  u1.inv.lootbox = 0;
  u1.inv.crate = 0;
  u1.inv.banknote = 0;
  assert.match(await send('/buy lootbox 15'), /Đã mua 15/);
  assert.match(await send('open lootbox 5'), /Đã mở 5/);
  assert.match(await send('lb all'), /Đã mở 10/);
  assert.match(await send('buy crate 5'), /Đã mua 5/);
  assert.match(await send('open all'), /Đã mở 5× 📦 Hòm Ngọc/);
  u1.inv.banknote = 0;
  assert.match(await send('buy banknote 3'), /Đã mua 3/);
  assert.match(await send('use banknote all'), /Đã dùng 3× Sổ Tiết Kiệm/);

  // Battle & Team (PvE 2-step, team set/auto, PvP friendly & wager, top battle)
  u1.zoo.rong = 2;
  u1.zoo.sutu = 1;
  u2.zoo.meo = 2;
  u2.zoo.ho = 1;
  assert.match(await send('team auto'), /ĐỘI HÌNH CHIẾN ĐẤU/);
  assert.match(await send('team set rong sutu'), /Rồng Lửa/);
  const beforeBat = replies.length;
  await send('b');
  assert.strictEqual(replies.length - beforeBat, 2, 'battle PvE must send 2 messages');
  assert.match(replies[beforeBat].text, /chạm trán/);
  assert.match(replies[beforeBat + 1].text, /CHIẾN THẮNG|THẤT BẠI/);
  const beforePvp = replies.length;
  await send('battle Bob');
  assert.strictEqual(replies.length - beforePvp, 2, 'friendly PvP must send 2 messages');
  assert.match(replies[beforePvp].text, /ĐẠI CHIẾN PVP/);
  u1.coins = 50000;
  u2.coins = 50000;
  u1.xp = 0;
  u2.xp = 0;
  u1.cooldowns.xp = Date.now();
  u2.cooldowns.xp = Date.now();
  assert.match(await send('battle Bob 10k'), /THÁCH ĐẤU PVP.*10,000 xu/s);
  const beforeWager = replies.length;
  await send('nhan', 'u2', 'Bob');
  assert.strictEqual(replies.length - beforeWager, 2, 'accepted wager PvP must send 2 messages');
  const wagerResultText = replies[beforeWager + 1].text;
  assert.match(wagerResultText, /KẾT QUẢ PVP/);
  assert.match(wagerResultText, /thắng \+10,000 xu.*-10,000 xu/);
  const aliceWonWager = wagerResultText.includes('Alice CHIẾN THẮNG');
  if (aliceWonWager) {
    assert.ok(u1.coins >= 60000 && u2.coins === 40000, `expected Alice>=60000 Bob=40000, got ${u1.coins}/${u2.coins}`);
  } else {
    assert.ok(u2.coins === 60000 && u1.coins >= 40000 && u1.coins <= 41000, `expected Bob=60000 Alice~40000, got ${u1.coins}/${u2.coins}`);
  }
  assert.match(await send('top battle'), /TOP 10 CHIẾN THẦN/);

  assert.match(await send('/sell all force'), /Đã bán/);

  // Rank & 3 Top modes
  assert.match(await send('/rank'), /HỒ SƠ/);
  assert.match(await send('/top xu'), /TOP 10 ĐẠI GIA/);
  assert.match(await send('/top level'), /TOP 10 CẤP ĐỘ/);
  assert.match(await send('/top zoo'), /TOP 10 VƯỜN THÚ/);

  // Utilities: Reminder, Note, Todo, Poll, Calc, QR
  assert.match(await send('/nhac 15m Hop nhom'), /Đã đặt lịch nhắc/);
  assert.match(await send('/nhac list'), /Hop nhom/);
  assert.match(await send('/nhac del 1'), /Đã hủy/);
  assert.match(await send('/note add Mua sua'), /Đã lưu/);
  assert.match(await send('/note list'), /Mua sua/);
  assert.match(await send('/todo add Lam bai'), /Đã thêm việc/);
  assert.match(await send('/todo done 1'), /Đã hoàn thành/);
  assert.match(await send('/poll Ăn gì? | Phở | Cơm'), /BÌNH CHỌN/);
  assert.match(await send('/vote 1'), /1 phiếu/);
  assert.match(await send('/poll end'), /KẾT THÚC BÌNH CHỌN/);
  assert.match(await send('/calc (125000*3)/4'), /93,750/);
  assert.match(await send('/qr https://hocvu.app'), /\[PHOTO\]/);

  // VPS Ops: Fail-closed when ADMIN_CHAT_IDS is unset, allowlisted when set
  delete process.env.ADMIN_CHAT_IDS;
  assert.match(await send('/myid'), /Chat ID: c1/);
  assert.match(await send('/vps'), /Chưa bật quyền quản trị VPS/);
  process.env.ADMIN_CHAT_IDS = 'c1';
  assert.match(await send('/vps', 'u2', 'Bob', 'c2'), /chỉ dành cho chủ sở hữu/);
  assert.match(await send('/menu vps'), /ĐIỀU KHIỂN & GIÁM SÁT VPS/);
  assert.match(await send('/vps'), /CHI TIẾT VPS/);
  assert.match(await send('/restart tunnel'), /Không hỗ trợ restart từ xa/);
  assert.match(await send('/restart cloudflared'), /Không hỗ trợ restart từ xa/);
  assert.match(await send('/stop tunnel'), /Không cho phép tắt/);
  assert.match(await send('/monitor'), /GIÁM SÁT VPS TỰ ĐỘNG/);
  assert.match(await send('/monitor off'), /Đã TẮT cảnh báo/);
  assert.match(await send('/monitor on'), /Đã BẬT chế độ tự động/);
  assert.match(await send('/monitor check'), /Kiểm tra nhanh hoàn tất/);
  process.env.VPS_MANAGER = 'systemd';
  const vpsAws = await send('/vps');
  assert.match(vpsAws, /CHI TIẾT VPS AWS.*systemd/);
  assert.match(vpsAws, /CHI TIẾT TỪNG DỊCH VỤ/);
  assert.match(vpsAws, /Ứng dụng:.*Hệ thống OS:/);
  delete process.env.VPS_MANAGER;

  // Group chat tests: @mention with spaces, entities mention, reply without @, and plain @mention
  const beforeGrp = replies.length;
  await handleEvent({
    event_name: 'message.text.received',
    message: {
      message_id: 'grp1',
      text: '@Bot Super VIP /menu',
      chat: { id: 'zgr-test123', chat_type: 'GROUP' },
      from: { id: 'u1', display_name: 'Alice' },
    },
  }, mockCtx);
  assert.match(replies.slice(beforeGrp).map((r) => r.text).join('\n'), /ZALO SUPER BOT/);

  const beforeGrp2 = replies.length;
  u1.coins = 200;
  await handleEvent({
    event_name: 'message.text.received',
    message: {
      message_id: 'grp2',
      text: '@BotSuper /cf all',
      chat: { id: 'zgr-test123', chat_type: 'GROUP' },
      from: { id: 'u1', display_name: 'Alice' },
      entities: [{ type: 'mention', offset: 0, length: 9 }],
    },
  }, mockCtx);
  assert.match(replies.slice(beforeGrp2).map((r) => r.text).join('\n'), /ALL-IN/);

  const beforeGrp3 = replies.length;
  await handleEvent({
    event_name: 'message.text.received',
    message: {
      message_id: 'grp3',
      text: '@Bot Super chào bot',
      chat: { id: 'zgr-test123', chat_type: 'GROUP' },
      from: { id: 'u1', display_name: 'Alice' },
    },
  }, mockCtx);
  assert.match(replies.slice(beforeGrp3).map((r) => r.text).join('\n'), /Mình đang nghe đây/);

  // Finance & VietQR tests
  assert.match(await send('/menu fin'), /VIETQR/);
  assert.match(await send('/chi 35k ăn sáng phở'), /Ăn uống/);
  assert.match(await send('/thu 500k dạy thêm'), /ĐÃ GHI THU: 500,000đ/);
  assert.match(await send('/thongke'), /Tổng thu: \+500,000đ/);
  assert.match(await send('/xoachi 1'), /Đã xóa giao dịch/);
  assert.match(await send('/setbank MB 0123456789 NGUYEN VAN A'), /Đã lưu tài khoản VietQR/);
  assert.match(await send('/vietqr 150k Tiền trà sữa'), /\[PHOTO\].*qr\.sepay\.vn\/img\?acc=0123456789&bank=MB&amount=150000/);
  assert.match(await send('/chia 480k 4 Tiền lẩu'), /\[PHOTO\].*amount=120000/);
  assert.match(await send('/setbank CAKE 0987654321 NGUYEN VAN A'), /Đã lưu tài khoản VietQR/);
  assert.match(await send('/vietqr 50k Cafe'), /\[PHOTO\].*api\.qrserver\.com.*format=png/);

  // Social / Roleplay tests
  assert.match(await send('/menu social'), /HÀNH ĐỘNG TƯƠNG TÁC/);
  assert.match(await send('/hug Bob'), /\[PHOTO\].*nekos\.best/);
  assert.match(await send('/bonk Bob'), /\[PHOTO\].*nekos\.best/);
  assert.match(await send('/ship Alice | Bob'), /MÁY ĐO ĐỘ HỢP ĐÔI/);
  assert.match(await send('/marry Bob'), /cầu hôn Bob/);
  assert.match(await send('/accept', 'u2', 'Bob'), /CHÚC MỪNG HÔN LỄ/);
  assert.match(await send('/rank'), /Kết hôn: Bob/);
  assert.match(await send('/divorce'), /ly hôn/);
  assert.match(await send('/roast Bob'), /🔥/);
  assert.match(await send('/khen Bob'), /🌟/);

  // Live Lookup & Blog Sổ Tay tests
  assert.match(await send('/menu live'), /TRA CỨU SỐNG/);
  assert.match(await send('/tygia 100 USD'), /2,540,000 VND/);
  assert.match(await send('/crypto btc'), /98,500\.25/);
  assert.match(await send('/wiki Hải Phòng'), /WIKIPEDIA: Hải Phòng/);
  assert.match(await send('/tin'), /Tin nóng thử nghiệm/);
  assert.match(await send('/posts'), /Nhật ký VPS/);
  process.env.SOTAY_ADMIN_PASSWORD = 'secret';
  assert.match(await send('/post Bài mới | Nội dung bài viết'), /ĐÃ ĐĂNG BÀI LÊN BLOG/);
  assert.match(await send('/draft Nháp | Đang viết dở'), /ĐÃ LƯU BẢN NHÁP/);

  // v3 UX optimizations: onboarding, prefix-less commands, VN natural amounts, quests, cooldowns, fuzzy typo, clock reminder, /tim, /setname, /aichat
  assert.match(await send('xin chào bot ơi', 'u_new', 'Newbie', 'c_new'), /Chào mừng Newbie/);
  assert.match(await send('cd', 'u_new', 'Newbie', 'c_new'), /TRẠNG THÁI HỒI CHIÊU/);
  assert.match(await send('quest', 'u_new', 'Newbie', 'c_new'), /NHIỆM VỤ HÔM NAY/);
  assert.match(await send('setname Minh Khôi', 'u_new', 'Newbie', 'c_new'), /Minh Khôi/);
  assert.match(await send('chi 1.5tr tiền phòng', 'u_new', 'Newbie', 'c_new'), /1,500,000đ/);
  assert.match(await send('cf het', 'u_new', 'Newbie', 'c_new'), /ALL-IN/);
  assert.match(await send('tim qr'), /vietqr/);
  assert.match(await send('/daly'), /Có phải ý bạn là:.*\/daily/);
  assert.match(await send('nhac 21:30 Uống thuốc'), /lúc 21:30/);
  assert.match(await send('nhac 1h30p Họp nhóm'), /1 giờ 30 phút/);
  assert.match(await send('aichat on'), /Đã BẬT chế độ Chat AI tự do/);
  assert.match(await send('aichat off'), /Đã TẮT chế độ Chat AI tự do/);

  // Admin economy command: money give @p 1b, money set, money take, money give @a, and non-admin block
  assert.match(await send('money give @p 1b', 'u2', 'Bob', 'c2'), /chỉ dành cho chủ bot/);
  assert.match(await send('money give @p 1b'), /1,000,000,000 xu/);
  assert.ok(u1.coins >= 1e9, 'u1 should have >= 1b coins');
  assert.match(await send('money set @p 500k'), /đặt ví thành 500,000 xu/);
  assert.strictEqual(u1.coins, 500000);
  assert.match(await send('money take @p 100k'), /trừ 100,000 xu/);
  assert.strictEqual(u1.coins, 400000);
  assert.match(await send('money give @a 10k'), /toàn bộ/);

  // Player-to-player give money (normal, reversed, accent-free, self-block, group @mention)
  u1.coins = 500000;
  const bobBefore = u2.coins;
  assert.match(await send('give money Bob 100k'), /CHUYỂN XU THÀNH CÔNG.*100,000 xu/s);
  assert.strictEqual(u1.coins, 400000);
  assert.strictEqual(u2.coins, bobBefore + 100000);
  assert.match(await send('give 50k @Bob'), /50,000 xu/);
  assert.match(await send('give money Minh Khoi 10k'), /Minh Khôi.*10,000 xu/);
  assert.match(await send('give money Alice 10k'), /không thể tự chuyển/);
  const beforeGrpGive = replies.length;
  await handleEvent({
    event_name: 'message.text.received',
    message: {
      message_id: 'grp_give1',
      text: '@Bot give money @NewFriend 25k',
      chat: { id: 'zgr-test123', chat_type: 'GROUP' },
      from: { id: 'u1', display_name: 'Alice' },
      entities: [
        { type: 'mention', offset: 0, length: 4 },
        { type: 'mention', offset: 16, length: 10, user: { id: 'u_friend', display_name: 'NewFriend' } },
      ],
    },
  }, mockCtx);
  assert.match(replies.slice(beforeGrpGive).map((r) => r.text).join('\n'), /NewFriend: 25,000 xu/);
  assert.strictEqual(getUser('u_friend').coins, 25200); // 200 starter + 25k received

  // Group @mention WITHOUT slash prefix
  const beforeGrpBare = replies.length;
  await handleEvent({
    event_name: 'message.text.received',
    message: {
      message_id: 'grp_bare1',
      text: '@Bot Super VIP daily',
      chat: { id: 'zgr-test123', chat_type: 'GROUP' },
      from: { id: 'u_new', display_name: 'Minh Khôi' },
    },
  }, mockCtx);
  assert.match(replies.slice(beforeGrpBare).map((r) => r.text).join('\n'), /ĐIỂM DANH HÀNG NGÀY/);

  // Contextual Blackjack & Marriage Vietnamese bare shortcuts
  u1.coins = 1000;
  await send('bj 100');
  if (db.blackjack.u1) {
    assert.match(await send('dan'), /BLACKJACK.*KẾT QUẢ/);
  }
  await send('marry Bob');
  assert.match(await send('dong y', 'u2', 'Bob'), /CHÚC MỪNG HÔN LỄ/);

  // Legacy v1 user migration test (missing id, inv, zoo, buffs, cooldowns, bank!)
  db.users.legacy_u1 = { name: 'OldUser', xp: 50, level: 2, coins: 300, msgs: 10, streak: 1, lastDaily: 0, lastXp: 0, inv: { huntgem: 3 }, buffs: { luckyUses: 0, huntGemUses: 5 } };
  assert.match(await send('/hunt', 'legacy_u1', 'OldUser', 'c_legacy'), /Ngọc Săn C1/);
  assert.match(await send('cd', 'legacy_u1', 'OldUser', 'c_legacy'), /TRẠNG THÁI HỒI CHIÊU/);
  assert.match(await send('quest', 'legacy_u1', 'OldUser', 'c_legacy'), /NHIỆM VỤ HÔM NAY.*NHIỆM VỤ TUẦN/s);

  // ── NEW 9 FEATURES COMPREHENSIVE TESTS ──
  // 1. Tiered Gems (7 levels C1..C7, 3 slots, multi-use, auto-equip, fuse, fuse all)
  for (const k of Object.keys(u1.inv)) if (/^[hlb]g\d$/.test(k)) delete u1.inv[k];
  u1.buffs.gems = {};
  u1.inv.hg1 = 6;
  u1.inv.lg2 = 3;
  u1.inv.bg3 = 2;
  assert.match(await send('gems'), /BẢNG NGỌC/);
  assert.match(await send('fuse hg1'), /GHÉP NGỌC THÀNH CÔNG.*hg2/s);
  assert.strictEqual(u1.inv.hg1, 3);
  assert.strictEqual(u1.inv.hg2, 1);
  assert.match(await send('fuse all'), /GHÉP NGỌC DÂY CHUYỀN/);
  assert.match(await send('use hg2 lg3 bg3'), /KÍCH HOẠT NGỌC/);
  assert.strictEqual(u1.buffs.gems.hunt.tier, 2);
  assert.strictEqual(u1.buffs.gems.luck.tier, 3);
  assert.strictEqual(u1.buffs.gems.battle.tier, 3);
  u1.inv.hg5 = 1;
  assert.match(await send('use ngoc'), /TRANG BỊ NGỌC MẠNH NHẤT.*C5/s);
  u1.cooldowns.hunt = 0;
  assert.match(await send('h'), /Ngọc Săn C5.*Ngọc May Mắn C3/);

  // 2. Upgraded Sell (sell dup, sell Vietnamese tier, sell multi-word animal, team protection)
  u1.zoo = { chuot: 4, sutu: 3, rong: 2 };
  u1.team = ['rong', 'sutu'];
  assert.match(await send('sell dup'), /thú trùng dư thừa/);
  assert.strictEqual(u1.zoo.chuot, 1);
  assert.strictEqual(u1.zoo.sutu, 1);
  assert.strictEqual(u1.zoo.rong, 1);
  u1.zoo.chuot = 2;
  assert.match(await send('sell all'), /giữ lại 1 thú đang ở trong đội hình/);
  assert.strictEqual(u1.zoo.sutu, 1); // protected because in team!
  u1.zoo.sutu = 2;
  assert.match(await send('sell su tu 1'), /Sư tử/);
  assert.strictEqual(u1.zoo.sutu, 1);

  // 3. Pray & Curse
  u1.cooldowns.pray = 0;
  u2.cooldowns.pray = 0;
  assert.match(await send('pray'), /\+3 điểm Pray/);
  assert.match(await send('luck'), /TỈ LỆ MAY MẮN/);
  assert.match(await send('pray Alice', 'u2', 'Bob', 'c2'), /cầu nguyện cho Alice/);
  u1.cooldowns.pray = 0;
  assert.match(await send('curse Bob'), /thả lời nguyền vui/);

  // 4. AutoHunt / HuntBot
  u1.coins = 20000;
  assert.match(await send('ah'), /MÁY SĂN THÚ TỰ ĐỘNG/);
  assert.match(await send('ah up tocdo'), /Lv\.2/);
  assert.match(await send('ah 500'), /KHỞI ĐỘNG MÁY SĂN THÚ TỰ ĐỘNG/);
  assert.match(await send('ah'), /ĐANG TỰ ĐỘNG ĐI SĂN/);
  u1.huntbot.active.finishAt = Date.now() - 1000;
  assert.match(await send('ah'), /THU HOẠCH MÁY SĂN THÚ TỰ ĐỘNG/);

  // 5. Pet Weapons (wbox, trangbi, equip auto, upgrade, battle integration, unequip, sell)
  u1.coins = 50000;
  u1.zoo.rong = 2;
  u1.zoo.sutu = 1;
  u1.team = ['rong', 'sutu'];
  assert.match(await send('buy wbox 3'), /Đã mua 3× 🧰 Hòm Trang Bị/);
  assert.match(await send('open wbox all'), /Đã mở 3× 🧰 Hòm Trang Bị/);
  assert.match(await send('trangbi'), /KHO TRANG BỊ THÚ/);
  assert.match(await send('equip auto'), /TỰ ĐỘNG LẮP TRANG BỊ/);
  assert.match(await send('team'), /\[w\d+\]/);
  assert.match(await send('equip upgrade w1'), /CƯỜNG HÓA THÀNH CÔNG/);
  u1.cooldowns.battle = 0;
  const beforeBatGem = replies.length;
  await send('b');
  assert.match(replies[beforeBatGem].text, /Ngọc Chiến Thần C3/);
  assert.match(await send('unequip rong'), /Đã tháo/);
  if (u1.weapons.find((w) => w.uid === 'w1' && w.petId)) {
    assert.match(await send('equip sell w1'), /đang được thú đeo/);
    assert.match(await send('unequip w1'), /Đã tháo/);
  }
  assert.match(await send('equip sell w1'), /Đã bán \[w1\]/);

  // 6. Custom Avatar (photo send, style, emoji, frame, bio, rank card)
  assert.match(await send('avatar'), /\[PHOTO\] https:\/\/api\.dicebear\.com\/.*\/png/);
  assert.match(replies[replies.length - 1].caption, /AVATAR CỦA/);
  assert.match(await send('avatar style pixel Hero'), /\[PHOTO\].*pixel-art\/png\?seed=Hero/);
  assert.match(replies[replies.length - 1].caption, /Pixel Art/);
  assert.match(await send('avatar emoji 🐉'), /biểu tượng Avatar thành 🐉/);
  assert.match(await send('avatar frame lua'), /Hỏa Ngục/);
  assert.match(await send('avatar bio Chiến thần săn rồng'), /chữ ký hồ sơ/);
  assert.match(await send('rank card'), /\[PHOTO\]/);
  assert.match(replies[replies.length - 1].caption, /Chiến thần săn rồng/);

  // 7. Word Chain (Nối Từ — start, passive 2-word answer, hint, top, stop)
  assert.match(await send('noitu'), /BẮT ĐẦU TRÒ CHƠI NỐI TỪ/);
  const nextSyl = db.wordChains.c1.nextSyllable;
  const passiveWordReply = await send(`${nextSyl} mới`);
  assert.match(passiveWordReply, /Bot nối:|Bot đã BÍ TỪ/);
  if (db.wordChains.c1 && db.wordChains.c1.active) {
    assert.match(await send('noitu goiy'), /GỢI Ý|Từ điển của Bot/);
    assert.match(await send('noitu stop'), /kết thúc ván Nối Từ/);
  }
  assert.match(await send('noitu top'), /TOP 10 VUA NỐI TỪ/);

  // 8. Counting 1 -> Infinity (start, bare numbers, math expression, save shield, wrong reset, top, stop)
  assert.match(await send('dem start'), /ĐẾM TỪ 1 ĐẾN VÔ CỰC/);
  assert.match(await send('1'), /\*\*1\*\* — chuẩn xác/);
  assert.match(await send('1+1'), /\*\*2\*\* — chuẩn xác/);
  assert.match(await send('3'), /\*\*3\*\* — chuẩn xác/);
  assert.match(await send('dem save'), /Khiên Cứu Chuỗi/);
  assert.match(await send('99'), /Đã dùng 1 Khiên Cứu Chuỗi/); // saved by shield!
  assert.strictEqual(db.counting.c1.current, 3);
  assert.match(await send('99'), /TOANG RỒI/); // now resets to 0
  assert.strictEqual(db.counting.c1.current, 0);
  assert.match(await send('dem top'), /TOP 10 CAO THỦ ĐẾM SỐ/);
  assert.match(await send('dem stop'), /Đã TẮT chế độ tự bắt số/);

  // 9. Upgraded Quests (Daily + Weekly + Reroll + Milestones)
  assert.match(await send('quest'), /NHIỆM VỤ TUẦN/);
  assert.match(await send('quest reroll'), /Đã đổi nhiệm vụ|đã hoàn thành hết/);
  assert.match(await send('quest all'), /THÀNH TỰU DÀI HẠN/);

  // 10. Short Aliases / Abbreviations (lb, cr, gc, wb, wc, op, u, i, c, q, gm, fs, eq, tb, ueq, sl, pr, lk, hb, tm, av, rk, cnt, tat)
  u1.coins = 500000;
  u1.inv.lootbox = 0;
  u1.inv.crate = 0;
  u1.inv.wbox = 0;
  u1.inv.banknote = 0;
  u1.inv.lucky = 0;
  assert.match(await send('tat'), /BẢNG VIẾT TẮT NHANH/);
  assert.match(await send('sh'), /CỬA HÀNG/);
  assert.match(await send('i'), /KHO ĐỒ/);
  assert.match(await send('c'), /TÀI SẢN CỦA/);
  assert.match(await send('q'), /NHIỆM VỤ HÔM NAY/);
  assert.match(await send('q tt'), /THÀNH TỰU DÀI HẠN/);
  assert.match(await send('buy lb 3'), /Đã mua 3× 🎁 Hòm Quà/);
  assert.match(await send('lb all'), /Đã mở 3× 🎁 Hòm Quà/);
  assert.match(await send('buy cr 3'), /Đã mua 3× 📦 Hòm Ngọc/);
  assert.match(await send('cr all'), /Đã mở 3× 📦 Hòm Ngọc/);
  assert.match(await send('buy gc 2'), /Đã mua 2× 📦 Hòm Ngọc/);
  assert.match(await send('gc all'), /Đã mở 2× 📦 Hòm Ngọc/);
  assert.match(await send('buy wc 2'), /Đã mua 2× 🧰 Hòm Trang Bị/);
  assert.match(await send('wc all'), /Đã mở 2× 🧰 Hòm Trang Bị/);
  assert.match(await send('buy wb 2'), /Đã mua 2× 🧰 Hòm Trang Bị/);
  assert.match(await send('wb all'), /Đã mở 2× 🧰 Hòm Trang Bị/);
  assert.match(await send('buy bn 2'), /Đã mua 2× 🏦 Sổ Tiết Kiệm/);
  assert.match(await send('u bn all'), /Đã dùng \d+× Sổ Tiết Kiệm/);
  assert.match(await send('buy lk 2'), /Đã mua 2× 🍀 Cỏ 4 Lá/);
  assert.match(await send('u lk all'), /Đã dùng \d+× Cỏ 4 Lá/);
  assert.match(await send('gm'), /BẢNG NGỌC/);
  assert.match(await send('fs'), /GHÉP NGỌC LÊN CẤP/);
  assert.match(await send('tb'), /KHO TRANG BỊ THÚ/);
  assert.match(await send('eq a'), /TỰ ĐỘNG LẮP TRANG BỊ/);
  assert.match(await send('tm a'), /ĐỘI HÌNH CHIẾN ĐẤU/);
  assert.match(await send('lk'), /TỈ LỆ MAY MẮN/);
  assert.match(await send('hb'), /MÁY SĂN THÚ TỰ ĐỘNG/);
  assert.match(await send('rk'), /HỒ SƠ/);
  assert.match(await send('av e 🦊'), /biểu tượng Avatar thành 🦊/);
  assert.match(await send('cnt 1'), /\*\*1\*\* — chuẩn xác/);
  assert.match(await send('cnt off'), /Đã TẮT chế độ tự bắt số/);
  // Safety check: normal Vietnamese starting with 'u' or 'tb' must NOT misfire!
  const beforeSafe = replies.length;
  await send('u ơi hôm nay đi ăn gì');
  await send('tb mọi người tối nay họp nhé');
  assert.strictEqual(replies.length, beforeSafe, 'normal VN text starting with u/tb must not trigger commands');

  // 11. Special Tier animals (zoo display, team/battle skill, sell protection + sell special)
  u1.zoo.thanhlong = 2;
  u1.zoo.bingo = 1;
  assert.match(await send('z'), /🌟 Đặc biệt.*🐲×2/);
  assert.match(await send('tm set thanhlong bingo'), /Thanh Long Đế Vương.*Thiên Phạt Tinh Tú/s);
  u1.cooldowns.battle = 0;
  const beforeSpBat = replies.length;
  await send('b');
  assert.strictEqual(replies.length - beforeSpBat, 2);
  assert.match(replies[beforeSpBat].text, /Thanh Long Đế Vương/);
  assert.match(await send('sl special'), /Đã bán 3 thú 🌟 Đặc biệt nhận \+45,000 xu/);

  // 12. Watchdog must NOT auto-restart manually stopped services!
  const { runMonitorCheck, isServicePaused, setServicePaused } = require('./lib/vps_ops');
  const pauseTmp = path.join(__dirname, '.test-paused.json');
  process.env.VPS_PAUSE_FILE = pauseTmp;
  if (fs.existsSync(pauseTmp)) fs.unlinkSync(pauseTmp);
  assert.match(await send('monitor pause hocvu'), /tạm dừng Watchdog.*HocVu AI/);
  assert.strictEqual(isServicePaused('hocvu'), true);
  const watchdogAlerts = [];
  const failingCtx = {
    httpReq: async (_m, url) => (url.includes(':8000') ? { ok: false, status: 502 } : { ok: true, status: 200 }),
    sendMessage: async (_id, text) => watchdogAlerts.push(text),
  };
  await runMonitorCheck(failingCtx, { manual: false });
  await runMonitorCheck(failingCtx, { manual: false });
  await runMonitorCheck(failingCtx, { manual: false });
  assert.strictEqual(watchdogAlerts.length, 0, 'paused service must never trigger watchdog alert or auto-restart');
  const manualRes = await runMonitorCheck(failingCtx, { manual: true, notifyChatId: 'c1' });
  assert.match(manualRes, /Đang tắt chủ động.*HocVu AI/);
  assert.match(await send('monitor resume hocvu'), /bật lại Watchdog.*HocVu AI/);
  assert.strictEqual(isServicePaused('hocvu'), false);
  setServicePaused('hocvu', false);
  if (fs.existsSync(pauseTmp)) fs.unlinkSync(pauseTmp);
  delete process.env.VPS_PAUSE_FILE;

  // 13. Detailed Deploy commands (deploy help, deploy status, deploy log)
  const histTmp = path.join(__dirname, '.test-deploy-history.log');
  process.env.DEPLOY_HISTORY_FILE = histTmp;
  fs.writeFileSync(histTmp, '[2026-12-31 19:30:00 VN]\n🚀 TỰ ĐỘNG DEPLOY: 📦 HocVu AI\n• Phiên bản: aaa1111 → bbb2222 (+2 commit)\n---\n', 'utf8');
  assert.match(await send('deploy log'), /LỊCH SỬ 1 LẦN DEPLOY.*aaa1111 → bbb2222/s);
  assert.match(await send('deploy help'), /CÁCH DÙNG LỆNH DEPLOY CHI TIẾT/);
  assert.match(await send('deploy status'), /TRẠNG THÁI PHIÊN BẢN & DEPLOY/);
  if (fs.existsSync(histTmp)) fs.unlinkSync(histTmp);
  delete process.env.DEPLOY_HISTORY_FILE;

  // Backup file (.bak) verified
  assert.ok(fs.existsSync(DATA_FILE + '.bak'), 'data.json.bak should exist for crash recovery');

  // Cleanup test db
  if (fs.existsSync(DATA_FILE)) fs.unlinkSync(DATA_FILE);
  if (fs.existsSync(DATA_FILE + '.bak')) fs.unlinkSync(DATA_FILE + '.bak');
  console.log('ALL 100+ COMMAND & UX TESTS PASSED!');
})().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

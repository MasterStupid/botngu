'use strict';

const os = require('os');
const {
  db,
  saveDb,
  getBankLimit,
  formatDuration,
  formatVnClock,
  fmtNum,
  xpForLevel,
  progressBar,
  parseReminderTime,
} = require('./store');
const { getZooStats } = require('./hunt');
const { getTeamPower } = require('./battle');
const { ensureAvatar, getAvatarImageUrl, getAvatarFrame, formatUserBadge } = require('./avatar');
const { getPrayLuck } = require('./autohunt');

const aiHistory = new Map();

// Danh mục tìm kiếm nhanh cho /tim <từ khóa>
const COMMAND_INDEX = [
  { cmd: '/daily',    desc: 'Điểm danh nhận xu + chuỗi ngày + hòm quà',        tags: 'diem danh qua xu moi ngay' },
  { cmd: '/cd',       desc: 'Xem tất cả lệnh đã hồi chiêu / sẵn sàng',         tags: 'hoi chieu cooldown ready thoi gian' },
  { cmd: '/quest',    desc: 'Nhiệm vụ Ngày (4 NV), Tuần (2 NV), Thành Tựu & reroll', tags: 'nhiem vu nv hang ngay tuan thanh tuu reroll' },
  { cmd: '/cash',     desc: 'Xem ví tiền, ngân hàng & hiệu ứng',               tags: 'vi tien bal money tai san' },
  { cmd: '/dep',      desc: 'Gửi xu vào ngân hàng chống trộm (all/half)',      tags: 'gui ngan hang bank' },
  { cmd: '/with',     desc: 'Rút xu từ ngân hàng ra ví (all/half)',            tags: 'rut ngan hang bank' },
  { cmd: '/give',     desc: 'Chuyển xu cho người chơi khác',                   tags: 'chuyen tien pay tang' },
  { cmd: '/work',     desc: 'Đi làm kiếm xu (15 phút/lần)',                    tags: 'lam viec kiem tien' },
  { cmd: '/beg',      desc: 'Đi xin xu vui (3 phút/lần)',                      tags: 'xin tien' },
  { cmd: '/crime',    desc: 'Phi vụ mạo hiểm ăn đậm hoặc nộp phạt',            tags: 'phi vu mao hiem' },
  { cmd: '/rob',      desc: 'Trộm ví người khác (bị chặn bởi Ổ Khóa)',         tags: 'trom cuop tien' },
  { cmd: '/cf',       desc: 'Tung đồng xu chuẩn OwO (/cf all = Ngửa all-in)',  tags: 'coinflip tung xu sap ngua all in' },
  { cmd: '/slot',     desc: 'Quay hũ 3 ô (777 nổ hũ x10)',                     tags: 'quay hu casino no hu' },
  { cmd: '/bj',       desc: 'Blackjack 21 điểm (rut / dan / x2)',              tags: 'xi dach bai 21 blackjack' },
  { cmd: '/tx',       desc: 'Tài Xỉu 3 xúc xắc',                               tags: 'tai xiu xuc xac' },
  { cmd: '/dice',     desc: 'Tung xúc xắc hoặc đoán số x5',                    tags: 'xuc xac doan so' },
  { cmd: '/rps',      desc: 'Oẳn tù tì đấu bot có cược xu',                    tags: 'oan tu ti keo bua bao' },
  { cmd: '/8ball',    desc: 'Quả cầu tiên tri trả lời câu hỏi',                tags: 'tien tri boi toan' },
  { cmd: '/pick',     desc: 'Bốc thăm chọn ngẫu nhiên (A | B | C)',            tags: 'chon ngau nhien random' },
  { cmd: '/hunt',     desc: 'Đi săn thú 6 bậc độ hiếm + rơi hòm quà/ngọc/trang bị', tags: 'san thu owo bat thu' },
  { cmd: '/autohunt', desc: 'Máy tự động bắt thú HuntBot (/ah <xu>, /ah up)',  tags: 'tu dong bat thu autohunt ah huntbot' },
  { cmd: '/pray',     desc: 'Cầu nguyện tăng tỉ lệ may mắn (+60%) & /curse',   tags: 'pray cau nguyen may man luck curse' },
  { cmd: '/gems',     desc: 'Bảng Ngọc 7 cấp (C1→C7) & /fuse ghép ngọc lên cấp', tags: 'ngoc gem cap ngoc fuse ghep ngoc' },
  { cmd: '/fuse',     desc: 'Ghép 3 viên ngọc cùng cấp lên cấp cao hơn (C1→C7)', tags: 'ghep ngoc fuse nang cap ngoc' },
  { cmd: '/equip',    desc: 'Trang bị vũ khí cho thú (/trangbi, /equip auto)', tags: 'trang bi vu khi thu equip weapon wp thao' },
  { cmd: '/battle',   desc: 'Đấu thú PvE/Boss hoặc PvP cược xu (battle / b)',  tags: 'battle b pvp dau thu boss danh nhau owo' },
  { cmd: '/team',     desc: 'Xem & xếp đội hình 3 thú chiến đấu (team auto)',  tags: 'doi hinh team thu cp luc chien' },
  { cmd: '/zoo',      desc: 'Xem vườn thú & điểm Zoo',                         tags: 'vuon thu suu tap' },
  { cmd: '/sell',     desc: 'Bán thú lấy tiền (/sell all, /sell dup, /sell <thú>)', tags: 'ban thu sell tien dup' },
  { cmd: '/noitu',    desc: 'Trò chơi Nối Từ Tiếng Việt đấu Bot hoặc nhóm (/nt)', tags: 'noi tu noitu nt chuoi tu tieng viet game' },
  { cmd: '/dem',      desc: 'Trò chơi Đếm Từ 1 Đến Vô Cực + Khiên Cứu Chuỗi',  tags: 'dem so count counting 1 den vo cuc game' },
  { cmd: '/avatar',   desc: 'Tùy chỉnh ảnh Avatar, khung, emoji & chữ ký (/avt)', tags: 'avatar avt anh dai dien khung bio profile' },
  { cmd: '/shop',     desc: 'Cửa hàng vật phẩm (Ổ Khóa, Cỏ 4 Lá, Ngọc, VIP)',  tags: 'cua hang mua do' },
  { cmd: '/buy',      desc: 'Mua vật phẩm trong cửa hàng',                     tags: 'mua do shop' },
  { cmd: '/inv',      desc: 'Xem kho đồ & hiệu ứng đang bật',                  tags: 'kho do tui bag' },
  { cmd: '/use',      desc: 'Kích hoạt vật phẩm (lucky, huntgem, banknote)',   tags: 'dung vat pham kich hoat' },
  { cmd: '/open',     desc: 'Mở hòm nhanh: lb (Quà), cr/gc (Ngọc), wb/wc (Trang bị), op all', tags: 'mo hom qua lootbox crate wbox lb cr gc wb wc op' },
  { cmd: '/tat',      desc: 'Bảng tổng hợp toàn bộ lệnh viết tắt (lb, cr, wc, u, fs, eq...)', tags: 'viet tat alias shortcut tat nhanh' },
  { cmd: '/chi',      desc: 'Ghi chi tiêu cá nhân (/chi 35k ăn sáng)',         tags: 'chi tieu tien thu chi so' },
  { cmd: '/thu',      desc: 'Ghi thu nhập cá nhân (/thu 500k dạy thêm)',       tags: 'thu nhap tien thu chi so' },
  { cmd: '/thongke',  desc: 'Thống kê thu chi tháng/ngày + biểu đồ danh mục',  tags: 'thong ke bao cao thu chi' },
  { cmd: '/setbank',  desc: 'Lưu ngân hàng & STK để tạo mã VietQR',            tags: 'ngan hang stk vietqr qr chuyen khoan' },
  { cmd: '/vietqr',   desc: 'Tạo ảnh mã VietQR chuyển khoản tức thì',          tags: 'qr chuyen khoan ngan hang vietqr' },
  { cmd: '/chia',     desc: 'Chia tiền nhóm + tự gửi kèm mã VietQR',           tags: 'chia tien bill nhom an uong vietqr' },
  { cmd: '/hug',      desc: 'Ôm kèm ảnh anime (và /pat /slap /bonk /kiss...)', tags: 'om hanh dong anime owo action' },
  { cmd: '/ship',     desc: 'Đo % độ hợp đôi giữa 2 người',                    tags: 'ghep doi tinh yeu hop doi' },
  { cmd: '/marry',    desc: 'Cầu hôn / kết hôn ảo (/accept /reject /divorce)', tags: 'ket hon cuoi cau hon vo chong' },
  { cmd: '/roast',    desc: 'Cà khịa hài hước (và /khen để khen ngợi)',        tags: 'ca khia hai huoc khen' },
  { cmd: '/tygia',    desc: 'Đổi tỷ giá tiền tệ realtime (USD, JPY, EUR...)',  tags: 'ty gia tien te doi tien usd vnd' },
  { cmd: '/crypto',   desc: 'Xem giá BTC, ETH, SOL realtime từ Binance',       tags: 'gia coin bitcoin crypto usdt' },
  { cmd: '/wiki',     desc: 'Tra cứu nhanh Wikipedia tiếng Việt',              tags: 'wikipedia tra cuu kien thuc' },
  { cmd: '/tin',      desc: 'Đọc 5 tin nóng VnExpress mới nhất',               tags: 'tin tuc bao moi vnexpress news' },
  { cmd: '/posts',    desc: 'Xem bài mới trên Blog Sổ Tay Nhiều Kỳ',           tags: 'blog bai viet so tay' },
  { cmd: '/post',     desc: 'Đăng bài lên Blog Sổ Tay (và /draft lưu nháp)',   tags: 'dang bai blog so tay admin' },
  { cmd: '/nhac',     desc: 'Hẹn giờ nhắc việc (/nhac 21:30 hoặc /nhac 15m)',  tags: 'nhac viec hen gio bao thuc lich' },
  { cmd: '/note',     desc: 'Sổ ghi chú cá nhân (add / list / del)',           tags: 'ghi chu note luu' },
  { cmd: '/todo',     desc: 'Danh sách việc cần làm có tick ✅/⬜',            tags: 'viec can lam checklist todo' },
  { cmd: '/poll',     desc: 'Tạo bình chọn nhóm (/vote <số>, /poll end)',      tags: 'binh chon khao sat vote nhom' },
  { cmd: '/calc',     desc: 'Máy tính nhanh biểu thức toán học',               tags: 'may tinh tinh toan' },
  { cmd: '/weather',  desc: 'Xem thời tiết theo tỉnh/thành phố',               tags: 'thoi tiet mua nang nhiet do' },
  { cmd: '/qr',       desc: 'Tạo ảnh mã QR cho link hoặc chữ bất kỳ',          tags: 'ma qr link anh' },
  { cmd: '/ai',       desc: 'Chat AI Gemini có nhớ ngữ cảnh (/ai reset)',      tags: 'tri tue nhan tao gemini hoi dap' },
  { cmd: '/aichat',   desc: 'Bật/tắt chế độ chat AI tự do không cần gõ /ai',   tags: 'chat ai tu do khong can lenh' },
  { cmd: '/dich',     desc: 'Dịch nhanh Anh ↔ Việt bằng AI',                   tags: 'dich thuat tieng anh translate' },
  { cmd: '/tomtat',   desc: 'Tóm tắt văn bản dài thành 3-5 ý chính',           tags: 'tom tat van ban' },
  { cmd: '/setname',  desc: 'Đổi tên hiển thị của bạn trên bảng xếp hạng',     tags: 'doi ten biet danh profile' },
  { cmd: '/rank',     desc: 'Xem Level, XP, Zoo, kết hôn & tài sản',           tags: 'ho so cap do level profile' },
  { cmd: '/top',      desc: 'Bảng xếp hạng (/top xu | level | zoo)',           tags: 'xep hang top dai gia' },
  { cmd: '/vps',      desc: 'Xem RAM, bộ nhớ, pin & trạng thái 7 dịch vụ VPS', tags: 'vps server dien thoai ram pin admin' },
  { cmd: '/restart',  desc: 'Khởi động lại dịch vụ VPS (và /stop để tắt tạm)', tags: 'khoi dong lai restart stop vps admin' },
  { cmd: '/logs',     desc: 'Xem log dịch vụ VPS trực tiếp trên Zalo',         tags: 'log nhat ky loi vps admin' },
  { cmd: '/deploy',   desc: 'Kéo code GitHub & tự khởi động lại web',          tags: 'cap nhat code github deploy vps admin' },
  { cmd: '/backup',   desc: 'Sao lưu toàn bộ dữ liệu VPS vào ~/backups/',      tags: 'sao luu backup du lieu vps admin' },
  { cmd: '/monitor',  desc: 'Cài đặt tự động giám sát & cảnh báo 24/7',        tags: 'giam sat canh bao auto heal vps admin' },
  { cmd: '/money give', desc: 'Cấp/đặt/trừ xu Admin (vd: money give @p 1b)',     tags: 'money give set take cap xu admin cheat 1b' },
];

function stripAccents(str) {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function buildMenu(section = '') {
  const s = section.trim().toLowerCase();
  if (s === 'eco' || s === 'tien') {
    return [
      '💰 NHÓM KINH TẾ & NHIỆM VỤ (OwO / Dank Memer)',
      '• daily (hoặc d) — Điểm danh 250-550 xu + chuỗi + rơi hòm quà (reset 00:00 VN)',
      '• cd (hoặc ready) — Xem toàn bộ lệnh đã hồi chiêu & hòm chưa mở',
      '• quest (hoặc nv) — 3 nhiệm vụ hàng ngày thưởng thêm +400 xu & Hòm Quà',
      '• cash (hoặc bal, vi) — Xem ví, ngân hàng & hiệu ứng',
      '• dep <all|half|50%> / with <all|half> — Gửi/rút ngân hàng chống trộm',
      '• give [money] <@tên/ID> <xu|all> — Chuyển xu cho người chơi khác',
      '• work (w) | beg | crime | rob <tên> — Kiếm xu & phi vụ',
      '• setname <tên mới> — Đổi biệt danh hiển thị trên /rank & /top',
    ].join('\n');
  }
  if (s === 'game' || s === 'casino') {
    return [
      '🎲 NHÓM MINI-GAME, CASINO, NỐI TỪ & ĐẾM SỐ',
      '• cf [xu|all|het|half|5k] [n|s] — Tung đồng xu (cf all tự chọn Ngửa + all-in!)',
      '• slot [xu|all|half] — Quay hũ 3 ô (777 nổ hũ x10!)',
      '• bj [xu|all] — Blackjack 21 (gõ nhanh: rut | dan | x2)',
      '• tx <xu|all> <tai|xiu> — Tài Xỉu 3 xúc xắc',
      '• dice [xu] [1-6] | rps <keo|bua|bao> [xu] | 8ball | pick A | B',
      '• noitu [group|goiy|stop|top] (hoặc nt <từ>) — Nối Từ Tiếng Việt đấu Bot / nhóm!',
      '• dem [start|1|save|top|stop] (hoặc count) — Đếm từ 1 đến vô cực + Khiên cứu chuỗi!',
    ].join('\n');
  }
  if (s === 'hunt' || s === 'shop' || s === 'zoo' || s === 'battle' || s === 'pvp' || s === 'gem' || s === 'gems') {
    return [
      '🏹 NHÓM SĂN THÚ, NGỌC 7 CẤP, TRANG BỊ, HUNTBOT & BATTLE (OwO)',
      '• hunt (h) — Săn thú 7 bậc độ hiếm (gồm 🌟 Special siêu hiếm) + rơi hòm quà/ngọc/trang bị',
      '• ah [xu|max|up|stop] (autohunt) — Máy tự động bắt thú + nâng cấp 4 chỉ số',
      '• pray [@tên] | curse <@tên> | luck — Cầu nguyện tăng tỉ lệ may mắn (tới +60%!)',
      '• gems (ngoc) | fuse <mã|all> | use ngoc — Ngọc 7 cấp (C1→C7) & ghép ngọc lên cấp',
      '• trangbi (equip) | equip auto | equip <w1> <thú> | equip upgrade <w1> — Trang bị cho thú',
      '• battle (b) | battle <@tên> [xu] | team [auto|set] — Đấu quái/Boss & PvP cược xu',
      '• zoo (z) | sell <all|dup|all force|tier|tên thú> — Vườn thú & bán thú lấy tiền',
      '• shop | buy <mã> [số|all] | inv | open <lootbox|crate|wbox|all>',
    ].join('\n');
  }
  if (s === 'fin' || s === 'taichinh' || s === 'qr') {
    return [
      '💳 NHÓM TÀI CHÍNH CÁ NHÂN & VIETQR',
      '• chi <tiền> <ghi chú> — Ghi chi tiêu (vd: chi 35k ăn sáng, chi 1.5tr tiền phòng)',
      '• thu <tiền> <ghi chú> — Ghi thu nhập (vd: thu 500k dạy thêm)',
      '• thongke [homnay|thang|all|YYYY-MM] — Báo cáo thu chi & biểu đồ danh mục',
      '• xoachi <số> — Xóa giao dịch nhập nhầm',
      '• setbank <NH> <STK> [Tên] — Lưu tài khoản VietQR',
      '• vietqr <tiền> [nội dung] — Tạo ảnh mã VietQR chuyển khoản ngay',
      '• chia <tổng tiền> <số người> [nội dung] — Chia bill nhóm + tự gửi VietQR',
    ].join('\n');
  }
  if (s === 'social' || s === 'action' || s === 'roleplay') {
    return [
      '💞 NHÓM HÀNH ĐỘNG TƯƠNG TÁC (OwO / Mudae)',
      '• hug, pat, slap, bonk, poke, kiss [tên] — Hành động kèm ảnh anime thật',
      '• cry, dance, smile, blush — Biểu cảm kèm ảnh anime',
      '• ship <Tên A> | <Tên B> — Đo % độ hợp đôi & thanh trái tim',
      '• marry <tên> — Cầu hôn / kết hôn ảo (gõ nhanh: dong y / tu choi / divorce)',
      '• roast [tên] | khen [tên] — Cà khịa hài hước / khen ngợi',
    ].join('\n');
  }
  if (s === 'live' || s === 'blog' || s === 'tin') {
    return [
      '🌐 NHÓM TRA CỨU SỐNG & BLOG SỔ TAY',
      '• tygia [số] <mã tiền> [sang mã] — Đổi tiền tệ realtime (vd: tygia 100 usd)',
      '• crypto [mã coin] — Giá BTC/ETH/SOL/BNB realtime từ Binance',
      '• wiki <từ khóa> — Tra cứu nhanh Wikipedia tiếng Việt',
      '• tin [congnghe|kinhdoanh|thethao|thegioi|giaoduc] — 5 tin nóng VnExpress',
      '• posts — Xem chuỗi bài & bài mới trên Blog Sổ Tay Nhiều Kỳ',
      '• post / draft [số chuỗi |] <Tiêu đề> | <Nội dung> — Đăng/lưu nháp Blog (Admin)',
    ].join('\n');
  }
  if (s === 'util' || s === 'tienich') {
    return [
      '🛠️ NHÓM TIỆN ÍCH & NHÓM (Skeddy / Rose / Carl-bot)',
      '• nhac <giờ hoặc thời lượng> <việc> — Hẹn giờ (vd: nhac 21:30 Uống thuốc, nhac 1h30p Họp, nhac 15m Test)',
      '• nhac list | nhac del <số> — Xem/hủy lịch nhắc',
      '• note add|list|del — Ghi chú nhanh',
      '• todo add|list|done|del — Danh sách việc cần làm có ✅/⬜',
      '• poll Câu hỏi | PA1 | PA2 — Bình chọn (vote <số>, poll end)',
      '• calc <phép tính> | weather [thành phố] | qr <link hoặc chữ>',
    ].join('\n');
  }
  if (s === 'ai' || s === 'media') {
    return [
      '✨ NHÓM AI & GIẢI TRÍ',
      '• ai <câu hỏi> — Chat Gemini AI có nhớ ngữ cảnh (ai reset để làm mới)',
      '• aichat on|off — Bật chat AI tự do trong tin nhắn riêng (không cần gõ /ai!)',
      '• dich <văn bản> — Dịch nhanh Anh ↔ Việt',
      '• tomtat <đoạn văn> — Tóm tắt ý chính nhanh',
      '• cat | dog | meme — Gửi ảnh mèo / chó / meme ngẫu nhiên',
      '• avatar (avt) — Tùy chỉnh ảnh Avatar PNG, khung, emoji & chữ ký',
      '• rank [card] | top [xu|level|zoo|battle|noitu|dem] | ping',
    ].join('\n');
  }
  if (s === 'vps' || s === 'ops' || s === 'admin') {
    return [
      '📱 NHÓM ĐIỀU KHIỂN & GIÁM SÁT VPS (Chỉ chủ bot - ADMIN_CHAT_IDS)',
      '• myid — Xem Chat ID Zalo của bạn để cấp quyền admin',
      '• vps (hoặc sys) — Xem RAM, bộ nhớ, pin/nhiệt độ & trạng thái dịch vụ',
      '• restart <hocvu|sotay|zalobot|ollama|autoupdate|all> — Khởi động lại',
      '• stop <tên dịch vụ> — Tắt tạm (vd: stop ollama để tiết kiệm RAM)',
      '• logs <tên dịch vụ> [số dòng] — Xem log trực tiếp trên Zalo',
      '• deploy [hocvu|sotay|bot2|all] — Kéo code GitHub & khởi động lại',
      '• backup — Sao lưu toàn bộ dữ liệu vào ~/backups/ (giữ 5 bản gần nhất)',
      '• monitor [check|on|off|heal on|heal off] — Giám sát & tự hồi phục 24/7',
      '• money give|set|take <@p|@a|tên> <xu> — Cấp/chỉnh xu Admin (vd: money give @p 1b)',
    ].join('\n');
  }

  if (s === 'tat' || s === 'alias' || s === 'shortcut' || s === 'nhanh') {
    return [
      '⚡ BẢNG VIẾT TẮT NHANH (KHÔNG CẦN DẤU /):',
      '',
      '📦 Hòm & Cửa hàng:',
      '• `lb [số|all]` — mở Hòm Quà (`buy lb 10`)',
      '• `cr [số|all]` / `gc` — mở Hòm Ngọc (`buy cr 10`)',
      '• `wb [số|all]` / `wc` — mở Hòm Trang Bị (`buy wc 5`)',
      '• `op all` — mở sạch tất cả hòm | `sh` — shop | `i` — kho đồ',
      '• `buy`: `lb`, `cr`/`gc`, `wb`/`wc`, `lk` (Cỏ 4 lá), `bn` (Sổ bank), `pl` (Ổ khóa), `hg` (Ngọc C1)',
      '• `u <đồ>`: `u ngoc`, `u hg3 lg4 bg2`, `u lk 3`, `u bn all`',
      '',
      '🏹 Săn thú, Ngọc, Trang bị & Đấu thú:',
      '• `h` (hunt) | `z` (zoo) | `sl all` / `sl dup` (sell thú)',
      '• `ah` / `hb` (autohunt) | `pr` (pray) | `cs` (curse) | `lk` (luck)',
      '• `gm` (gems) | `fs` / `fg all` (fuse ghép ngọc)',
      '• `eq` / `tb` / `wp` (trang bị) | `eq a` (auto) | `eq up w1` | `eq sl w1` | `ueq` (tháo)',
      '• `b` / `bt` (battle) | `tm` / `tm a` (team auto)',
      '',
      '💰 Kinh tế, Game, Avatar & Hồ sơ:',
      '• `d` (daily) | `c` (cash) | `w` (work) | `gv` (give xu) | `q` / `q rr` / `q all` (quest) | `cd`',
      '• `cf all` | `s all` (slot) | `bj` | `tx` | `nt` (nối từ) | `cnt` (đếm số)',
      '• `av` (avatar) | `av s` (style) | `av e` (emoji) | `av f` (frame) | `av b` (bio)',
      '• `rk` / `pf` (rank/profile) | `top`',
    ].join('\n');
  }

  return [
    '🤖 ZALO SUPER BOT — HƯỚNG DẪN NHANH',
    '✨ Mẹo hay: Không cần gõ dấu / & gõ viết tắt cực nhanh (gõ `tat` xem toàn bộ viết tắt: `lb`, `cr`, `wc`, `gm`, `fs`, `eq`, `q`, `pr`, `ah`)!',
    '',
    'Gõ menu <nhóm> để xem chi tiết:',
    '• menu vps — 📱 Điều khiển & giám sát VPS',
    '• menu fin — 💳 Sổ thu chi & VietQR chia tiền',
    '• menu social — 💞 Hành động OwO (/hug, /ship, /marry, /roast)',
    '• menu live — 🌐 Tỷ giá, Crypto, Wiki, VnExpress & Blog',
    '• menu eco — 💰 Kinh tế, /cd hồi chiêu & /quest nhiệm vụ ngày',
    '• menu game — 🎲 Casino (/cf all, /slot, /bj, /tx, /rps)',
    '• menu hunt — 🏹 Săn thú, Đấu thú (/battle, /team), Vườn thú & Shop',
    '• menu util — 🛠️ Nhắc lịch (21:30 / 15m), Todo, Poll, Calc, QR',
    '• menu ai — ✨ Gemini AI (/ai, /aichat on, /dich, /tomtat, /cat)',
    '',
    '🔎 Quên lệnh? Gõ: tim <từ khóa> (vd: tim qr, tim nhac, tim tien)',
    '👥 Trong nhóm Zalo: tag @TênBot trước lệnh hoặc Reply tin của bot!',
  ].join('\n');
}

async function callGemini(ctx, chatId, prompt, systemText, keepHistory = true) {
  if (!ctx.geminiKey) return 'Chưa có GEMINI_API_KEY trong .env.';
  const hist = keepHistory ? (aiHistory.get(chatId) || []) : [];
  const contents = [...hist, { role: 'user', parts: [{ text: prompt }] }];
  const res = await ctx.httpReq(
    'POST',
    `${ctx.geminiUrl}/models/${encodeURIComponent(ctx.geminiModel)}:generateContent`,
    {
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: { maxOutputTokens: 700, temperature: 0.7 },
    },
    { 'x-goog-api-key': ctx.geminiKey },
    35000
  );
  if (!res.ok) return `Lỗi Gemini (${res.status}): không gọi được AI lúc này.`;
  const reply = res.data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (!reply) return 'AI không trả về nội dung.';
  if (keepHistory) {
    aiHistory.set(chatId, [...contents, { role: 'model', parts: [{ text: reply }] }].slice(-12));
  }
  return reply;
}

async function handleUtilsAndAi(cmd, arg, user, chatId, t0, ctx) {
  if (cmd === '/start' || cmd === '/help' || cmd === '/menu') {
    await ctx.sendMessage(chatId, buildMenu(arg));
    return true;
  }

  if (cmd === '/tat' || cmd === '/alias' || cmd === '/shortcuts') {
    await ctx.sendMessage(chatId, buildMenu('tat'));
    return true;
  }

  if (cmd === '/tim' || cmd === '/search') {
    const q = stripAccents(arg).trim();
    if (!q) {
      await ctx.sendMessage(chatId, 'Cách dùng: /tim <từ khóa> (vd: /tim qr, /tim tien, /tim nhac, /tim vps)');
      return true;
    }
    const matches = COMMAND_INDEX.filter((item) => {
      const hay = stripAccents(`${item.cmd} ${item.desc} ${item.tags}`);
      return hay.includes(q);
    }).slice(0, 10);
    if (!matches.length) {
      await ctx.sendMessage(chatId, `🔎 Không tìm thấy lệnh nào khớp với "${arg}". Gõ /menu để xem toàn bộ danh mục.`);
      return true;
    }
    const lines = matches.map((m) => `• ${m.cmd} — ${m.desc}`);
    await ctx.sendMessage(chatId, `🔎 KẾT QUẢ TÌM LỆNH "${arg}":\n${lines.join('\n')}`);
    return true;
  }

  if (cmd === '/aichat') {
    const sub = arg.trim().toLowerCase();
    if (sub === 'on' || sub === 'bat' || sub === '1') {
      user.aiChatMode = true;
      saveDb();
      await ctx.sendMessage(chatId, '🤖 Đã BẬT chế độ Chat AI tự do!\nTừ giờ trong tin nhắn riêng, bạn cứ nhắn câu hỏi bình thường (không cần gõ /ai), các lệnh vẫn hoạt động bình thường. Tắt bằng: aichat off');
      return true;
    }
    if (sub === 'off' || sub === 'tat' || sub === '0') {
      user.aiChatMode = false;
      saveDb();
      await ctx.sendMessage(chatId, '⚪ Đã TẮT chế độ Chat AI tự do (dùng lại /ai <câu hỏi> khi cần).');
      return true;
    }
    await ctx.sendMessage(chatId, `🤖 Chế độ Chat AI tự do hiện đang: ${user.aiChatMode ? '🟢 BẬT' : '⚪ TẮT'}\n👉 Đổi bằng: aichat on | aichat off`);
    return true;
  }

  if (cmd === '/ping') {
    const freeMB = Math.round(os.freemem() / 1024 / 1024);
    const totalMB = Math.round(os.totalmem() / 1024 / 1024);
    await ctx.sendMessage(chatId, `🏓 Pong! (${Date.now() - t0} ms)\n📱 RAM trống: ${freeMB}/${totalMB} MB | Tổng người chơi: ${Object.keys(db.users).length}`);
    return true;
  }

  // ── MEE6 Rank & Custom Avatar Profile + Leaderboards ──
  if (cmd === '/rank' || cmd === '/profile' || cmd === '/me' || cmd === '/rk' || cmd === '/pf') {
    const prevReq = user.level > 1 ? xpForLevel(user.level - 1) : 0;
    const nextReq = xpForLevel(user.level);
    const bar = progressBar(user.xp - prevReq, nextReq - prevReq, 10);
    const zoo = getZooStats(user);
    const limit = getBankLimit(user);
    const av = ensureAvatar(user);
    const frame = getAvatarFrame(user);
    const pray = getPrayLuck(user);
    const wpCount = Array.isArray(user.weapons) ? user.weapons.length : 0;

    const textBody = [
      frame.top,
      `${frame.icon} HỒ SƠ: ${formatUserBadge(user)}${user.name}`,
      ...(av.bio ? [`💬 "${av.bio}"`] : []),
      `⭐ Level ${user.level} — ${fmtNum(user.xp)}/${fmtNum(nextReq)} XP`,
      `   [${bar}]`,
      `💰 Ví: ${fmtNum(user.coins)} xu | 🏦 Bank: ${fmtNum(user.bank)}/${fmtNum(limit)}`,
      `🐾 Zoo: ${fmtNum(zoo.count)} thú (${fmtNum(zoo.score)} điểm) | ⚔️ Lực chiến: ${fmtNum(getTeamPower(user))} CP (${user.battle?.wins || 0}W/${user.battle?.losses || 0}L)`,
      `🧰 Trang bị: ${wpCount} món | 🙏 Pray: ${pray.points >= 0 ? `+${pray.points}` : pray.points} (${pray.pct >= 0 ? `+${pray.pct}%` : `${pray.pct}%`})`,
      user.marriedTo ? `💍 Kết hôn: ${user.marriedTo.name} (từ ${user.marriedTo.date})` : '💍 Tình trạng: Độc thân (/marry)',
      `🔥 Chuỗi daily: ${user.streak} ngày | Kỷ lục /cf: ${user.bestCfStreak || 0} thắng`,
      frame.top,
      '💡 Tùy chỉnh: `avatar` (ảnh/khung/emoji) | `rank card` (xem kèm ảnh) | `setname <tên>`',
    ].join('\n');

    const sub = arg.trim().toLowerCase();
    if (['card', 'anh', 'img', 'photo', 'avatar'].includes(sub)) {
      await ctx.sendPhoto(chatId, getAvatarImageUrl(user), textBody);
    } else {
      await ctx.sendMessage(chatId, textBody);
    }
    return true;
  }

  if (cmd === '/top' || cmd === '/leaderboard') {
    const mode = (arg || 'xu').trim().toLowerCase();
    const all = Object.values(db.users);
    if (!all.length) {
      await ctx.sendMessage(chatId, '🏆 Chưa có dữ liệu xếp hạng.');
      return true;
    }

    let title = '🏆 TOP 10 ĐẠI GIA (TỔNG TÀI SẢN)';
    let sorted;
    let formatRow;
    if (mode === 'level' || mode === 'lv' || mode === 'xp') {
      title = '⭐ TOP 10 CẤP ĐỘ (MEE6 RANK)';
      sorted = [...all].sort((a, b) => b.xp - a.xp).slice(0, 10);
      formatRow = (u, i) => `${i + 1}. ${formatUserBadge(u)}${u.name} — Lv.${u.level} (${fmtNum(u.xp)} XP)`;
    } else if (mode === 'zoo' || mode === 'hunt') {
      title = '🦁 TOP 10 VƯỜN THÚ (ZOO SCORE)';
      sorted = [...all].sort((a, b) => getZooStats(b).score - getZooStats(a).score).slice(0, 10);
      formatRow = (u, i) => {
        const z = getZooStats(u);
        return `${i + 1}. ${formatUserBadge(u)}${u.name} — ${fmtNum(z.score)} điểm (${fmtNum(z.count)} thú)`;
      };
    } else if (mode === 'battle' || mode === 'b' || mode === 'pvp' || mode === 'cp') {
      title = '⚔️ TOP 10 CHIẾN THẦN ĐẤU THÚ (BATTLE)';
      sorted = [...all].sort((a, b) => (b.battle?.wins || 0) - (a.battle?.wins || 0) || getTeamPower(b) - getTeamPower(a)).slice(0, 10);
      formatRow = (u, i) => `${i + 1}. ${formatUserBadge(u)}${u.name} — ${u.battle?.wins || 0} thắng · ${fmtNum(getTeamPower(u))} CP`;
    } else if (mode === 'noitu' || mode === 'nt') {
      title = '🔤 TOP 10 VUA NỐI TỪ';
      sorted = [...all].sort((a, b) => (b.wordStats?.words || 0) - (a.wordStats?.words || 0)).slice(0, 10);
      formatRow = (u, i) => `${i + 1}. ${formatUserBadge(u)}${u.name} — ${fmtNum(u.wordStats?.words || 0)} từ (Thắng Bot: ${u.wordStats?.wins || 0})`;
    } else if (mode === 'dem' || mode === 'count') {
      title = '🔢 TOP 10 CAO THỦ ĐẾM SỐ';
      sorted = [...all].sort((a, b) => (b.countStats?.correct || 0) - (a.countStats?.correct || 0)).slice(0, 10);
      formatRow = (u, i) => `${i + 1}. ${formatUserBadge(u)}${u.name} — ${fmtNum(u.countStats?.correct || 0)} lượt chuẩn (Max: ${fmtNum(u.countStats?.bestNum || 0)})`;
    } else {
      sorted = [...all].sort((a, b) => (b.coins + b.bank) - (a.coins + a.bank)).slice(0, 10);
      formatRow = (u, i) => `${i + 1}. ${formatUserBadge(u)}${u.name} — ${fmtNum(u.coins + u.bank)} xu (Lv.${u.level})`;
    }

    await ctx.sendMessage(chatId, `${title}\n${sorted.map(formatRow).join('\n')}\n\n👉 Xem thêm: top xu | top level | top zoo | top battle | top noitu | top dem`);
    return true;
  }

  // ── Reminders (/nhac 21:30 / 1h30p / 15m / list / del) ──
  if (cmd === '/nhac' || cmd === '/remind') {
    const low = arg.toLowerCase();
    if (!arg || low === 'list') {
      const mine = db.reminders.filter((r) => r.chatId === chatId);
      if (!mine.length) {
        await ctx.sendMessage(
          chatId,
          '⏰ Chưa có lịch nhắc nào.\nĐặt lịch rất dễ:\n• Theo giờ: nhac 21:30 Uống thuốc\n• Theo khoảng thời gian: nhac 15m Họp nhóm | nhac 1h30p Nộp bài | nhac 30s Test'
        );
        return true;
      }
      const lines = mine.map((r, i) => `${i + 1}. "${r.text}" — lúc ${formatVnClock(r.dueAt)} (còn ${formatDuration(r.dueAt - Date.now())})`);
      await ctx.sendMessage(chatId, `⏰ LỊCH NHẮC ĐANG CHỜ:\n${lines.join('\n')}\n\n👉 Hủy bằng: nhac del <số>`);
      return true;
    }
    if (low.startsWith('del ')) {
      const idx = parseInt(arg.slice(4).trim(), 10) - 1;
      const mine = db.reminders.filter((r) => r.chatId === chatId);
      if (idx < 0 || idx >= mine.length) {
        await ctx.sendMessage(chatId, '❌ Số thứ tự lịch nhắc không hợp lệ.');
        return true;
      }
      const target = mine[idx];
      db.reminders = db.reminders.filter((r) => r !== target);
      saveDb();
      await ctx.sendMessage(chatId, `🗑️ Đã hủy lịch nhắc: "${target.text}"`);
      return true;
    }
    const m = arg.match(/^(\S+)\s+([\s\S]+)$/);
    const parsed = m ? parseReminderTime(m[1]) : null;
    if (!parsed || parsed.ms > 30 * 24 * 3600 * 1000) {
      await ctx.sendMessage(
        chatId,
        'Cách dùng (tối đa 30 ngày):\n• Theo giờ VN: nhac 21:30 Uống thuốc\n• Theo thời lượng: nhac 15m Họp nhóm | nhac 1h30p Nộp bài | nhac 1d Báo cáo'
      );
      return true;
    }
    db.reminders.push({ chatId, text: m[2].trim(), dueAt: parsed.dueAt });
    saveDb();
    await ctx.sendMessage(
      chatId,
      `⏰ Đã đặt lịch nhắc lúc ${formatVnClock(parsed.dueAt)} (còn ${formatDuration(parsed.ms)}):\n"${m[2].trim()}"`
    );
    return true;
  }

  // ── Notes & Todo Checklist ──
  if (cmd === '/note') {
    const list = db.notes[user.id] || [];
    const [sub, ...rest] = arg.split(/\s+/);
    const body = rest.join(' ').trim();
    if (sub === 'add' && body) {
      list.push(body);
      db.notes[user.id] = list.slice(-30);
      saveDb();
      await ctx.sendMessage(chatId, `📝 Đã lưu ghi chú #${db.notes[user.id].length}: ${body}`);
      return true;
    }
    if (sub === 'del') {
      const idx = parseInt(body, 10) - 1;
      if (idx < 0 || idx >= list.length) {
        await ctx.sendMessage(chatId, '❌ Không tìm thấy ghi chú số đó.');
        return true;
      }
      const [removed] = list.splice(idx, 1);
      db.notes[user.id] = list;
      saveDb();
      await ctx.sendMessage(chatId, `🗑️ Đã xóa ghi chú: ${removed}`);
      return true;
    }
    if (!list.length) {
      await ctx.sendMessage(chatId, '📒 Chưa có ghi chú nào. Thêm bằng: note add <nội dung>');
      return true;
    }
    await ctx.sendMessage(chatId, `📒 GHI CHÚ CỦA BẠN:\n${list.map((n, i) => `${i + 1}. ${n}`).join('\n')}\n\n👉 Thêm: note add <chữ> | Xóa: note del <số>`);
    return true;
  }

  if (cmd === '/todo') {
    const list = db.todos[user.id] || [];
    const [sub, ...rest] = arg.split(/\s+/);
    const body = rest.join(' ').trim();
    if (sub === 'add' && body) {
      list.push({ text: body, done: false });
      db.todos[user.id] = list.slice(-30);
      saveDb();
      await ctx.sendMessage(chatId, `⬜ Đã thêm việc #${db.todos[user.id].length}: ${body}`);
      return true;
    }
    if (sub === 'done') {
      const idx = parseInt(body, 10) - 1;
      if (idx < 0 || idx >= list.length) {
        await ctx.sendMessage(chatId, '❌ Không tìm thấy mục số đó.');
        return true;
      }
      list[idx].done = !list[idx].done;
      saveDb();
      await ctx.sendMessage(chatId, `${list[idx].done ? '✅ Đã hoàn thành' : '⬜ Đã mở lại'}: ${list[idx].text}`);
      return true;
    }
    if (sub === 'del') {
      const idx = parseInt(body, 10) - 1;
      if (idx < 0 || idx >= list.length) {
        await ctx.sendMessage(chatId, '❌ Không tìm thấy mục số đó.');
        return true;
      }
      const [removed] = list.splice(idx, 1);
      db.todos[user.id] = list;
      saveDb();
      await ctx.sendMessage(chatId, `🗑️ Đã xóa việc: ${removed.text}`);
      return true;
    }
    if (!list.length) {
      await ctx.sendMessage(chatId, '📋 Danh sách việc trống. Thêm bằng: todo add <việc cần làm>');
      return true;
    }
    const lines = list.map((t, i) => `${i + 1}. ${t.done ? '✅' : '⬜'} ${t.text}`);
    await ctx.sendMessage(chatId, `📋 DANH SÁCH VIỆC CẦN LÀM:\n${lines.join('\n')}\n\n👉 todo done <số> | todo del <số>`);
    return true;
  }

  // ── Poll & Vote ──
  if (cmd === '/poll') {
    if (arg.toLowerCase() === 'end') {
      const poll = db.polls[chatId];
      if (!poll) {
        await ctx.sendMessage(chatId, 'Hiện không có cuộc bình chọn nào đang mở.');
        return true;
      }
      const counts = poll.options.map((_, i) => Object.values(poll.votes).filter((v) => v === i).length);
      const total = counts.reduce((a, b) => a + b, 0);
      const lines = poll.options.map((o, i) => `${i + 1}. ${o} — ${counts[i]} phiếu (${total ? Math.round((counts[i] * 100) / total) : 0}%)`);
      delete db.polls[chatId];
      saveDb();
      await ctx.sendMessage(chatId, `🏁 KẾT THÚC BÌNH CHỌN: ${poll.question}\n${lines.join('\n')}\nTổng: ${total} phiếu.`);
      return true;
    }
    const parts = arg.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) {
      await ctx.sendMessage(chatId, 'Cách dùng: poll Câu hỏi | Phương án 1 | Phương án 2\n(Đóng bình chọn: poll end)');
      return true;
    }
    const [question, ...options] = parts;
    db.polls[chatId] = { question, options: options.slice(0, 8), votes: {} };
    saveDb();
    const lines = db.polls[chatId].options.map((o, i) => `${i + 1}. ${o} (0 phiếu)`);
    await ctx.sendMessage(chatId, `📊 BÌNH CHỌN: ${question}\n${lines.join('\n')}\n\n👉 Nhắn vote <số> để bình chọn | poll end để chốt!`);
    return true;
  }

  if (cmd === '/vote') {
    const poll = db.polls[chatId];
    if (!poll) {
      await ctx.sendMessage(chatId, 'Chưa có cuộc bình chọn nào. Tạo bằng: poll Câu hỏi | A | B');
      return true;
    }
    const idx = parseInt(arg, 10) - 1;
    if (idx < 0 || idx >= poll.options.length) {
      await ctx.sendMessage(chatId, `Chọn số từ 1 đến ${poll.options.length}.`);
      return true;
    }
    poll.votes[user.id] = idx;
    saveDb();
    const counts = poll.options.map((_, i) => Object.values(poll.votes).filter((v) => v === i).length);
    const total = counts.reduce((a, b) => a + b, 0);
    const lines = poll.options.map((o, i) => `${i + 1}. ${o} — ${counts[i]} phiếu (${total ? Math.round((counts[i] * 100) / total) : 0}%)`);
    await ctx.sendMessage(chatId, `📊 ${poll.question}\n${lines.join('\n')}`);
    return true;
  }

  // ── Calc, Weather, QR ──
  if (cmd === '/calc') {
    const expr = arg.replace(/\s+/g, '').replace(/,/g, '.');
    if (!expr || expr.length > 80 || !/^[0-9+\-*/().%^]+$/.test(expr)) {
      await ctx.sendMessage(chatId, 'Cách dùng: calc (125000*3)/4');
      return true;
    }
    try {
      const val = Function(`"use strict"; return (${expr.replace(/\^/g, '**')});`)();
      if (typeof val !== 'number' || !Number.isFinite(val)) throw new Error('NaN');
      const formatted = Number.isInteger(val) ? fmtNum(val) : Number(val.toFixed(6));
      await ctx.sendMessage(chatId, `🧮 ${arg} = ${formatted}`);
    } catch {
      await ctx.sendMessage(chatId, '❌ Biểu thức toán học không hợp lệ.');
    }
    return true;
  }

  if (cmd === '/weather') {
    await ctx.sendTyping(chatId);
    const city = arg || 'Hai Phong';
    try {
      const res = await ctx.httpReq('GET', `https://wttr.in/${encodeURIComponent(city)}?format=%l:+%c+%t+(cảm+giác+%f)+💧+%h+💨+%w&lang=vi`, null, { 'User-Agent': 'curl/8.0' }, 10000);
      await ctx.sendMessage(chatId, res.ok && res.raw.trim() ? `🌤️ ${res.raw.trim()}` : 'Không tra được thời tiết lúc này.');
    } catch {
      await ctx.sendMessage(chatId, 'Lỗi mạng khi tra thời tiết.');
    }
    return true;
  }

  if (cmd === '/qr') {
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng: qr https://hocvu.app');
      return true;
    }
    await ctx.sendTyping(chatId);
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=450x450&margin=16&format=png&data=${encodeURIComponent(arg)}`;
    await ctx.sendPhoto(chatId, qrUrl, `Mã QR cho: ${arg.slice(0, 120)}`);
    return true;
  }

  // ── Fun Media ──
  if (cmd === '/cat') {
    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', 'https://api.thecatapi.com/v1/images/search', null, {}, 10000);
      const url = res.data?.[0]?.url;
      if (url) { await ctx.sendPhoto(chatId, url, '🐱 Meow!'); return true; }
    } catch {}
    await ctx.sendMessage(chatId, 'Không tải được ảnh mèo lúc này.');
    return true;
  }

  if (cmd === '/dog') {
    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', 'https://dog.ceo/api/breeds/image/random', null, {}, 10000);
      const url = res.data?.message;
      if (url) { await ctx.sendPhoto(chatId, url, '🐶 Gâu gâu!'); return true; }
    } catch {}
    await ctx.sendMessage(chatId, 'Không tải được ảnh chó lúc này.');
    return true;
  }

  if (cmd === '/meme') {
    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', 'https://meme-api.com/gimme', null, {}, 10000);
      if (res.data?.url && !res.data.nsfw) {
        await ctx.sendPhoto(chatId, res.data.url, `😂 ${res.data.title || 'Meme'}`);
        return true;
      }
    } catch {}
    await ctx.sendMessage(chatId, 'Không tải được meme lúc này, thử lại nhé!');
    return true;
  }

  // ── Gemini AI Commands ──
  if (cmd === '/ai') {
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng: ai <câu hỏi> (hoặc ai reset để xóa nhớ | aichat on để chat tự do)');
      return true;
    }
    if (arg.toLowerCase() === 'reset') {
      aiHistory.delete(chatId);
      await ctx.sendMessage(chatId, '🔄 Đã xóa bộ nhớ trò chuyện AI.');
      return true;
    }
    await ctx.sendTyping(chatId);
    const ans = await callGemini(ctx, chatId, arg, 'Bạn là trợ lý Zalo thân thiện, trả lời ngắn gọn, súc tích, đúng trọng tâm bằng tiếng Việt.');
    await ctx.sendMessage(chatId, ans);
    return true;
  }

  if (cmd === '/dich') {
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng: dich <đoạn văn Anh hoặc Việt>');
      return true;
    }
    await ctx.sendTyping(chatId);
    const ans = await callGemini(
      ctx,
      chatId,
      arg,
      'Nếu văn bản là tiếng Việt hãy dịch tự nhiên sang tiếng Anh; nếu là ngôn ngữ khác hãy dịch tự nhiên sang tiếng Việt. Chỉ trả về bản dịch.',
      false
    );
    await ctx.sendMessage(chatId, `🌐 ${ans}`);
    return true;
  }

  if (cmd === '/tomtat') {
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng: tomtat <đoạn văn dài cần tóm tắt>');
      return true;
    }
    await ctx.sendTyping(chatId);
    const ans = await callGemini(
      ctx,
      chatId,
      arg,
      'Tóm tắt văn bản sau thành 3-5 gạch đầu dòng ngắn gọn, dễ hiểu bằng tiếng Việt.',
      false
    );
    await ctx.sendMessage(chatId, `📌 TÓM TẮT:\n${ans}`);
    return true;
  }

  return false;
}

module.exports = { handleUtilsAndAi, callGemini, COMMAND_INDEX };

'use strict';

const { db, saveDb, fmtNum, awardXp, pickRandom } = require('./store');
const { trackQuest } = require('./quests');

// Từ điển Nối Từ Tiếng Việt 2 tiếng sạch, giàu liên kết để Bot đấu chuỗi dài không bí từ
const WORD_LIST = [
  'con mèo', 'mèo con', 'mèo mướp', 'con chó', 'chó mực', 'con cá', 'cá vàng', 'cá mập', 'cá heo', 'cá voi',
  'vàng bạc', 'bạc trắng', 'trắng tinh', 'tinh khôi', 'tinh thần', 'thần tiên', 'tiên nữ', 'nữ sinh', 'sinh viên',
  'viên mãn', 'viên ngọc', 'ngọc trai', 'ngọc bích', 'trai gái', 'gái đẹp', 'đẹp đẽ', 'đẹp trời', 'trời xanh',
  'xanh biếc', 'xanh lá', 'lá cây', 'lá vàng', 'cây xanh', 'cây cối', 'cây đa', 'đa dạng', 'dạng hình', 'hình ảnh',
  'ảnh đẹp', 'ảnh hưởng', 'hưởng thụ', 'hưởng ứng', 'ứng dụng', 'ứng cử', 'dụng cụ', 'cụ thể', 'thể thao', 'thể dục',
  'thao tác', 'tác phẩm', 'tác dụng', 'phẩm chất', 'chất lượng', 'lượng tử', 'tử tế', 'tế bào', 'bào chữa', 'chữa bệnh',
  'bệnh viện', 'viện trưởng', 'trưởng thành', 'thành công', 'thành phố', 'phố cổ', 'phố xá', 'cổ tích', 'cổ điển',
  'tích cực', 'cực kỳ', 'kỳ diệu', 'kỳ nghỉ', 'kỳ lân', 'diệu kỳ', 'nghỉ ngơi', 'nghỉ hè', 'hè thu', 'thu hoạch',
  'thu nhập', 'nhập học', 'nhập khẩu', 'học sinh', 'học tập', 'học bổng', 'học vụ', 'tập trung', 'tập thể',
  'trung thực', 'trung tâm', 'trung học', 'thực tế', 'thực phẩm', 'thực hành', 'tâm lý', 'tâm huyết', 'lý tưởng',
  'lý thuyết', 'tưởng tượng', 'tượng đài', 'đài hoa', 'đài truyền', 'hoa hồng', 'hoa sen', 'hoa đào', 'hoa mai',
  'hồng hào', 'hồng cầu', 'sen hồng', 'đào tạo', 'tạo hóa', 'tạo nên', 'hóa học', 'hóa đơn', 'đơn giản', 'đơn vị',
  'giản dị', 'dị biệt', 'biệt thự', 'biệt danh', 'danh hiệu', 'danh tiếng', 'danh dự', 'hiệu quả', 'hiệu trưởng',
  'quả ngọt', 'quả cam', 'quả táo', 'quả bóng', 'ngọt ngào', 'ngào ngạt', 'cam quýt', 'cam kết', 'kết quả', 'kết bạn',
  'kết hôn', 'kết thúc', 'bạn bè', 'bạn thân', 'bạn học', 'thân thiện', 'thân thiết', 'thiện chí', 'thiện nguyện',
  'chí hướng', 'hướng dẫn', 'hướng dương', 'dẫn đầu', 'dẫn đường', 'đầu tiên', 'đầu bếp', 'đầu tư', 'tiên phong',
  'phong cảnh', 'phong phú', 'phong trào', 'cảnh đẹp', 'cảnh sát', 'cảnh báo', 'báo chí', 'báo cáo', 'báo thức',
  'thức ăn', 'thức dậy', 'thức khuya', 'ăn uống', 'ăn sáng', 'ăn trưa', 'ăn tối', 'uống nước', 'nước ngọt', 'nước biển',
  'nước mắt', 'nước nhà', 'biển cả', 'biển xanh', 'cả nhà', 'nhà cửa', 'nhà nước', 'nhà trường', 'nhà hàng',
  'cửa hàng', 'cửa sổ', 'hàng hóa', 'hàng ngày', 'ngày mai', 'ngày đêm', 'ngày hội', 'mai mối', 'mai sau', 'đêm khuya',
  'đêm trắng', 'hội nghị', 'hội trường', 'trường học', 'trường lớp', 'lớp học', 'lớp trưởng', 'mặt trời', 'mặt trăng',
  'mặt đất', 'trăng tròn', 'trăng sáng', 'tròn trịa', 'sáng tạo', 'sáng sớm', 'sáng suốt', 'sớm mai', 'đất nước',
  'đất đai', 'đại dương', 'đại học', 'đại gia', 'dương cầm', 'gia đình', 'gia vị', 'gia tài', 'đình làng', 'làng quê',
  'quê hương', 'hương vị', 'hương thơm', 'thơm ngon', 'ngon miệng', 'miệng cười', 'cười tươi', 'tươi sáng', 'tươi vui',
  'vui vẻ', 'vui chơi', 'vui mừng', 'chơi đùa', 'chơi game', 'mừng rỡ', 'tình bạn', 'tình yêu', 'tình cảm', 'yêu thương',
  'yêu đời', 'thương hiệu', 'thương mại', 'thương yêu', 'đời sống', 'sống động', 'sống còn', 'động lực', 'động vật',
  'lực lượng', 'lực sĩ', 'vật lý', 'vật chất', 'vật phẩm', 'công nghệ', 'công việc', 'công ty', 'công bằng', 'nghệ thuật',
  'nghệ sĩ', 'thuật toán', 'toán học', 'việc làm', 'làm việc', 'làm giàu', 'làm quen', 'giàu có', 'giàu sang', 'sang trọng',
  'trọng tâm', 'trọng lượng', 'quen thuộc', 'thuộc tính', 'tính toán', 'tính cách', 'cách mạng', 'cách làm', 'mạng lưới',
  'lưới điện', 'điện thoại', 'điện tử', 'điện ảnh', 'thoại kịch', 'kịch tính', 'kịch bản', 'bản đồ', 'bản nhạc',
  'bản lĩnh', 'đồ chơi', 'đồ ăn', 'đồ dùng', 'nhạc sĩ', 'nhạc trẻ', 'nhạc cụ', 'trẻ trung', 'trẻ em', 'em bé', 'bé nhỏ',
  'nhỏ bé', 'nhỏ nhắn', 'nhắn tin', 'tin tức', 'tin nhắn', 'tin tưởng', 'tức giận', 'giận dỗi', 'dỗi hờn', 'thời gian',
  'thời tiết', 'thời trang', 'gian nan', 'tiết kiệm', 'tiết học', 'kiệm lời', 'lời nói', 'lời khuyên', 'lời hứa',
  'nói chuyện', 'nói dối', 'chuyện trò', 'chuyện cười', 'khuyên bảo', 'bảo vệ', 'bảo tàng', 'bảo hiểm', 'vệ sinh',
  'vệ tinh', 'tinh tú', 'tinh tế', 'tinh bột', 'hiểm nguy', 'nguy hiểm', 'nguy cơ', 'cơ hội', 'cơ bản', 'cơ khí',
  'khí hậu', 'khí quyển', 'hậu quả', 'hậu cần', 'cần thiết', 'cần cù', 'thiết kế', 'thiết bị', 'kế hoạch', 'kế toán',
  'hoạch định', 'định hướng', 'định mệnh', 'mệnh lệnh', 'lệnh bài', 'bài học', 'bài hát', 'bài viết', 'bài tập',
  'hát múa', 'hát hò', 'múa lân', 'viết lách', 'sách vở', 'sách báo', 'vở kịch', 'bút chì', 'bút bi', 'chì màu',
  'màu sắc', 'màu xanh', 'màu đỏ', 'sắc đẹp', 'sắc màu', 'đỏ rực', 'đỏ tươi', 'rực rỡ', 'ánh sáng', 'ánh nắng',
  'ánh trăng', 'nắng nóng', 'nắng vàng', 'nóng nực', 'nóng bức', 'mưa rào', 'mưa phùn', 'mưa gió', 'gió mát', 'gió mùa',
  'mát mẻ', 'mùa xuân', 'mùa hạ', 'mùa thu', 'mùa đông', 'xuân sang', 'đông đảo', 'đông lạnh', 'lạnh giá', 'giá trị',
  'giá cả', 'trị giá', 'an toàn', 'an tâm', 'an ninh', 'toàn cầu', 'toàn bộ', 'cầu vồng', 'cầu hôn', 'cầu thủ',
  'vồng cung', 'cung điện', 'cung tên', 'tên lửa', 'tên tuổi', 'lửa trại', 'trại hè', 'tuổi trẻ', 'tuổi thơ', 'thơ ca',
  'thơ mộng', 'ca sĩ', 'ca nhạc', 'mộng mơ', 'mơ ước', 'mơ mộng', 'ước mơ', 'ước muốn', 'muốn ăn', 'khát vọng',
  'vọng cổ', 'hy vọng', 'niềm vui', 'niềm tin', 'hạnh phúc', 'phúc lợi', 'phúc đức', 'lợi ích', 'lợi nhuận', 'ích lợi',
  'đức tính', 'tài năng', 'tài chính', 'tài sản', 'năng lượng', 'năng động', 'chính xác', 'chính sách', 'sản phẩm',
  'sản xuất', 'xuất sắc', 'xuất phát', 'phát triển', 'phát minh', 'triển lãm', 'minh bạch', 'minh họa', 'bạch tuộc',
  'họa sĩ', 'chiến thắng', 'chiến đấu', 'chiến thần', 'thắng lợi', 'đấu trường', 'đấu trí', 'trí tuệ', 'trí nhớ',
  'tuệ nhãn', 'nhớ nhung', 'anh hùng', 'anh em', 'hùng mạnh', 'hùng vĩ', 'mạnh mẽ', 'mạnh khỏe', 'khỏe mạnh', 'sức khỏe',
  'sức mạnh', 'siêu nhân', 'siêu thị', 'nhân dân', 'nhân viên', 'nhân loại', 'dân tộc', 'dân ca', 'thị trường',
  'tộc trưởng', 'loài người', 'người yêu', 'người thân', 'người lớn', 'lớn lao', 'lớn mạnh', 'lao động', 'tự do',
  'tự tin', 'tự hào', 'doanh nghiệp', 'doanh nhân', 'nghiệp vụ', 'hào hứng', 'hứng thú', 'thú vị', 'thú cưng',
  'vị trí', 'vị ngọt', 'cưng chiều', 'chiều tối', 'tối giản', 'tối ưu', 'ưu tiên', 'ưu điểm', 'điểm số', 'điểm danh',
  'số phận', 'số học', 'số lượng', 'phận sự', 'sự kiện', 'sự thật', 'sự nghiệp', 'kiện toàn', 'thật thà', 'thật lòng',
  'lòng tốt', 'lòng tin', 'tốt bụng', 'tốt đẹp', 'bụng dạ', 'du lịch', 'lịch sự', 'lịch trình', 'trình độ', 'trình diễn',
  'độ ẩm', 'độ cao', 'diễn viên', 'diễn đàn', 'cao cấp', 'cao nguyên', 'cấp độ', 'cấp bách', 'nguyên tố', 'nguyên tắc',
  'tắc đường', 'đường phố', 'đường thẳng', 'đường sắt', 'thẳng thắn', 'sắt thép', 'thép không', 'bánh mì', 'bánh chưng',
  'bánh kem', 'mì gói', 'mì tôm', 'gói quà', 'quà tặng', 'tặng phẩm', 'tôm hùm', 'kem tươi', 'trà sữa', 'trà xanh',
  'sữa chua', 'sữa tươi', 'chua ngọt', 'cà phê', 'phê bình', 'bình yên', 'bình minh', 'bình đẳng', 'yên bình', 'yên tĩnh',
  'tĩnh lặng', 'lặng lẽ', 'hải phòng', 'hải sản', 'phòng học', 'phòng ngủ', 'ngủ ngon', 'ngủ trưa', 'trưa nắng',
  'bóng đá', 'bóng rổ', 'bóng bàn', 'đá quý', 'quý giá', 'quý báu', 'bàn học', 'bàn ghế', 'ghế đá', 'xe máy', 'xe đạp',
  'xe buýt', 'xe lửa', 'máy tính', 'máy bay', 'máy ảnh', 'bay lượn', 'bay bổng', 'rồng lửa', 'rồng vàng', 'phượng hoàng',
  'hoàng hôn', 'hoàng kim', 'hoàng tử', 'hôn nhân', 'kim cương', 'kim loại', 'cương quyết', 'quyết tâm', 'quyết định',
  'kỳ quan', 'quan tâm', 'quan trọng', 'quan điểm', 'vườn thú', 'vườn hoa', 'thú rừng', 'rừng xanh', 'rừng rậm',
];

function stripAccents(str) {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function normWord(w) {
  return String(w || '')
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}]/g, '')
    .replace(/\s+/g, ' ');
}

function splitSyllables(phrase) {
  const clean = normWord(phrase);
  if (!clean) return [];
  const parts = clean.split(' ');
  if (parts.length !== 2) return [];
  // Chỉ chấp nhận chữ cái tiếng Việt
  if (!parts.every((p) => /^[\p{L}]+$/u.test(p))) return [];
  return parts;
}

// Xây dựng chỉ mục theo tiếng đầu (cả có dấu & không dấu)
const BY_FIRST_EXACT = new Map();
const BY_FIRST_ASCII = new Map();
const DICT_SET = new Set();

for (const raw of WORD_LIST) {
  const clean = normWord(raw);
  const syl = splitSyllables(clean);
  if (syl.length !== 2 || DICT_SET.has(clean)) continue;
  DICT_SET.add(clean);
  if (!BY_FIRST_EXACT.has(syl[0])) BY_FIRST_EXACT.set(syl[0], []);
  BY_FIRST_EXACT.get(syl[0]).push(clean);
  const ascii0 = stripAccents(syl[0]);
  if (!BY_FIRST_ASCII.has(ascii0)) BY_FIRST_ASCII.set(ascii0, []);
  BY_FIRST_ASCII.get(ascii0).push(clean);
}

function ensureWordCountDb() {
  if (!db.wordChains || typeof db.wordChains !== 'object') db.wordChains = {};
  if (!db.counting || typeof db.counting !== 'object') db.counting = {};
}

function ensureWordCountUser(user) {
  if (!user.wordStats || typeof user.wordStats !== 'object') {
    user.wordStats = { words: 0, wins: 0, bestChain: 0 };
  }
  if (!user.countStats || typeof user.countStats !== 'object') {
    user.countStats = { correct: 0, fails: 0, bestNum: 0 };
  }
}

function findBotReplyWord(requiredSyllable, usedSet) {
  const exactPool = (BY_FIRST_EXACT.get(requiredSyllable) || []).filter((w) => !usedSet.has(w));
  if (exactPool.length) {
    // Ưu tiên từ có thể nối tiếp (tiếng cuối cũng tồn tại trong từ điển) để ván chơi hấp dẫn
    const continuable = exactPool.filter((w) => {
      const last = w.split(' ')[1];
      return (BY_FIRST_EXACT.get(last) || []).some((n) => !usedSet.has(n) && n !== w);
    });
    return pickRandom(continuable.length ? continuable : exactPool);
  }
  const asciiPool = (BY_FIRST_ASCII.get(stripAccents(requiredSyllable)) || []).filter((w) => !usedSet.has(w));
  if (asciiPool.length) return pickRandom(asciiPool);
  return null;
}

function pickStarterWord() {
  const good = WORD_LIST.filter((w) => {
    const [, last] = w.split(' ');
    return (BY_FIRST_EXACT.get(last) || []).length >= 2;
  });
  return pickRandom(good.length ? good : WORD_LIST);
}

function evaluateCountExpression(raw) {
  const clean = String(raw || '').trim();
  if (!clean || clean.length > 32) return null;
  if (/^\d+$/.test(clean)) return parseInt(clean, 10);
  // Hỗ trợ biểu thức toán học vui chuẩn Discord Counting Bot (vd: "1+1", "2*5", "(10+2)/3")
  if (!/^[\d\s+\-*/()]+$/.test(clean)) return null;
  if (!/[+\-*/]/.test(clean)) return null;
  try {
    const val = Function(`"use strict"; return (${clean});`)();
    if (typeof val === 'number' && Number.isFinite(val) && Number.isInteger(val) && val > 0 && val <= 1e12) {
      return val;
    }
  } catch {}
  return null;
}

function processWordPlay(chatId, user, rawPhrase, isGroup) {
  ensureWordCountDb();
  ensureWordCountUser(user);
  const game = db.wordChains[chatId];
  if (!game || !game.active) return '🔤 Phòng này chưa mở ván Nối Từ! Gõ `noitu` để bắt đầu ngay.';

  const phrase = normWord(rawPhrase);
  const syl = splitSyllables(phrase);
  if (syl.length !== 2) {
    return `❌ Từ nối phải gồm đúng **2 tiếng** tiếng Việt (vd: \`${game.nextSyllable} ...\`).`;
  }

  if (game.mode === 'group' && isGroup && game.lastUserId === user.id) {
    return `⏳ ${user.name} vừa nối lượt trước rồi! Hãy để người khác nối từ bắt đầu bằng **"${game.nextSyllable}"** nhé!`;
  }

  // Kiểm tra tiếng đầu khớp tiếng cuối từ trước (cho phép không dấu nếu người chơi gõ nhanh không dấu)
  const typedHasAccents = stripAccents(syl[0]) !== syl[0];
  const exactMatch = syl[0] === game.nextSyllable;
  const asciiMatch = stripAccents(syl[0]) === stripAccents(game.nextSyllable);
  if (typedHasAccents ? !exactMatch : !asciiMatch) {
    return `❌ Sai luật nối từ! Từ **"${phrase}"** phải bắt đầu bằng tiếng **"${game.nextSyllable}"** (từ trước: _${game.lastWord}_).`;
  }

  const usedSet = new Set(game.used);
  if (usedSet.has(phrase)) {
    return `❌ Từ **"${phrase}"** đã được dùng trong ván này rồi! Chọn từ khác bắt đầu bằng **"${game.nextSyllable}"** nhé.`;
  }

  // Hợp lệ!
  game.used.push(phrase);
  usedSet.add(phrase);
  game.chain += 1;
  game.lastWord = phrase;
  game.nextSyllable = syl[1];
  game.lastUserId = user.id;
  game.lastUserName = user.name;

  const coinReward = 25 + Math.min(game.chain * 3, 75);
  user.coins += coinReward;
  user.wordStats.words += 1;
  if (game.chain > user.wordStats.bestChain) user.wordStats.bestChain = game.chain;
  awardXp(user, 6);
  const qMsg = trackQuest(user, 'noitu', 1);

  // Chế độ Nhóm: chờ người tiếp theo
  if (game.mode === 'group') {
    saveDb();
    return `✅ **${phrase}** (+${fmtNum(coinReward)} xu | Chuỗi: ${game.chain})\n👉 Tiếp theo: nối từ bắt đầu bằng **"${game.nextSyllable}"** (gõ \`nt ${game.nextSyllable} ...\` hoặc nhắn thẳng 2 tiếng)!${qMsg}`;
  }

  // Chế độ Đấu Bot: Bot nối lại ngay!
  const botWord = findBotReplyWord(game.nextSyllable, usedSet);
  if (!botWord) {
    const winBonus = 250 + Math.min(game.chain * 15, 500);
    user.coins += winBonus;
    user.wordStats.wins += 1;
    const finalChain = game.chain;
    delete db.wordChains[chatId];
    saveDb();
    return [
      `🏆 CHÚC MỪNG ${user.name}! Bot đã BÍ TỪ sau **"${phrase}"** (không tìm được từ bắt đầu bằng "${syl[1]}")!`,
      `🔥 Chuỗi ván này: ${finalChain} từ`,
      `🎁 Thưởng thắng Bot: +${fmtNum(coinReward + winBonus)} xu!`,
      '👉 Gõ `noitu` để chơi ván mới!',
    ].join('\n') + qMsg;
  }

  const botSyl = botWord.split(' ');
  game.used.push(botWord);
  game.chain += 1;
  game.lastWord = botWord;
  game.nextSyllable = botSyl[1];
  game.lastUserId = 'BOT';
  game.lastUserName = 'Bot';
  if (game.chain > user.wordStats.bestChain) user.wordStats.bestChain = game.chain;
  saveDb();

  return [
    `✅ ${user.name}: **${phrase}** (+${fmtNum(coinReward)} xu)`,
    `🤖 Bot nối: **${botWord}** (Chuỗi: ${game.chain})`,
    `👉 Lượt bạn: nối từ bắt đầu bằng **"${game.nextSyllable}"**! (gõ \`noitu goiy\` nếu bí hoặc \`noitu stop\` để dừng)`,
  ].join('\n') + qMsg;
}

function processCountAttempt(chatId, user, num, isGroup) {
  ensureWordCountDb();
  ensureWordCountUser(user);
  if (!db.counting[chatId]) {
    db.counting[chatId] = {
      enabled: true,
      current: 0,
      highScore: 0,
      lastUserId: '',
      lastUserName: '',
      saves: 0,
      totalCorrect: 0,
    };
  }
  const st = db.counting[chatId];
  st.enabled = true;
  const expected = st.current + 1;

  // Chống đếm 2 lần liên tiếp trong nhóm (chat riêng cho phép 1 mình đếm thoải mái!)
  if (isGroup && st.current > 0 && st.lastUserId === user.id) {
    if (st.saves > 0) {
      st.saves -= 1;
      saveDb();
      return `🛡️ ${user.name} lỡ đếm 2 lần liên tiếp! Đã dùng 1 Khiên Cứu Chuỗi (còn ${st.saves} 🛡️).\n👉 Chuỗi vẫn giữ ở **${fmtNum(st.current)}** — nhờ người khác đếm **${fmtNum(expected)}** nhé!`;
    }
    const lost = st.current;
    st.current = 0;
    st.lastUserId = '';
    st.lastUserName = '';
    user.countStats.fails += 1;
    saveDb();
    return `💥 TOANG! ${user.name} đếm 2 lần liên tiếp trong nhóm ở mốc **${fmtNum(lost)}**!\n🔄 Chuỗi bị reset về **0** (Kỷ lục phòng: ${fmtNum(st.highScore)}). Bắt đầu lại từ **1** nhé!`;
  }

  // Đếm SAI số
  if (num !== expected) {
    if (st.current > 0 && st.saves > 0) {
      st.saves -= 1;
      saveDb();
      return `🛡️ ${user.name} gõ nhầm **${fmtNum(num)}** (đúng phải là **${fmtNum(expected)}**)! Đã dùng 1 Khiên Cứu Chuỗi (còn ${st.saves} 🛡️).\n👉 Chuỗi vẫn giữ ở **${fmtNum(st.current)}** — đếm tiếp **${fmtNum(expected)}** nhé!`;
    }
    const lost = st.current;
    st.current = 0;
    st.lastUserId = '';
    st.lastUserName = '';
    user.countStats.fails += 1;
    saveDb();
    return `💥 TOANG RỒI! ${user.name} đếm **${fmtNum(num)}** trong khi số đúng là **${fmtNum(expected)}**!${lost > 0 ? `\n📉 Chuỗi ${fmtNum(lost)} bị reset về **0** (Kỷ lục phòng: ${fmtNum(st.highScore)}).` : ''}\n👉 Bắt đầu lại từ **1** nhé! (Mua khiên bảo vệ bằng \`dem save\`)`;
  }

  // Đếm ĐÚNG!
  st.current = expected;
  st.totalCorrect += 1;
  st.lastUserId = user.id;
  st.lastUserName = user.name;
  let newRecord = false;
  if (st.current > st.highScore) {
    st.highScore = st.current;
    newRecord = true;
  }

  user.countStats.correct += 1;
  if (st.current > user.countStats.bestNum) user.countStats.bestNum = st.current;

  let reward = 10;
  const extras = [];
  const SPECIAL_NUMS = new Set([10, 25, 50, 69, 100, 111, 200, 222, 300, 333, 420, 500, 666, 777, 888, 999]);
  if (SPECIAL_NUMS.has(expected) || (expected >= 1000 && expected % 100 === 0)) {
    const bonus = Math.min(2000, expected * 5);
    reward += bonus;
    extras.push(`🎉 MỐC ĐẶC BIỆT #${fmtNum(expected)}: thưởng thêm +${fmtNum(bonus)} xu!`);
    if (expected % 50 === 0) {
      st.saves = Math.min(5, (st.saves || 0) + 1);
      user.inv.lootbox = (user.inv.lootbox || 0) + 1;
      extras.push(`🛡️ +1 Khiên Cứu Chuỗi cho phòng (hiện có ${st.saves}) & 🎁 +1 Hòm Quà!`);
    }
  }

  user.coins += reward;
  awardXp(user, 3);
  const qMsg = trackQuest(user, 'dem', 1);
  saveDb();

  const icon = newRecord && expected >= 10 ? '🏆' : '✅';
  const lines = [
    `${icon} **${fmtNum(expected)}** — chuẩn xác! (+${fmtNum(reward)} xu)${newRecord && expected >= 10 ? ' 🔥 KỶ LỤC MỚI!' : ''}`,
    ...extras,
    `👉 Số tiếp theo: **${fmtNum(expected + 1)}**`,
  ];
  return lines.join('\n') + qMsg;
}

function handleWordAndCountCommands(cmd, arg, user, chatId, isGroup) {
  ensureWordCountDb();
  ensureWordCountUser(user);

  // ── 1. NỐI TỪ (noitu / nt) ──
  if (cmd === '/noitu' || cmd === '/nt') {
    const trimmed = arg.trim();
    const low = trimmed.toLowerCase();

    if (cmd === '/nt' && trimmed && !['start', 'solo', 'group', 'nhom', 'stop', 'end', 'goiy', 'hint', 'top'].includes(low)) {
      return processWordPlay(chatId, user, trimmed, isGroup);
    }

    if (low === 'top' || low === 'bxh') {
      const players = Object.values(db.users)
        .filter((u) => (u.wordStats?.words || 0) > 0)
        .sort((a, b) => (b.wordStats.words || 0) - (a.wordStats.words || 0))
        .slice(0, 10);
      if (!players.length) return '🔤 Chưa có ai chơi Nối Từ! Gõ `noitu` để mở màn ngay.';
      const rows = players.map((u, i) => `${i + 1}. ${u.name} — ${fmtNum(u.wordStats.words)} từ (Thắng Bot: ${u.wordStats.wins || 0} | Chuỗi max: ${u.wordStats.bestChain || 0})`);
      return `🔤 TOP 10 VUA NỐI TỪ\n${rows.join('\n')}`;
    }

    if (low === 'stop' || low === 'end' || low === 'dung') {
      const game = db.wordChains[chatId];
      if (!game || !game.active) return '🔤 Hiện không có ván Nối Từ nào đang chạy.';
      const chain = game.chain;
      delete db.wordChains[chatId];
      saveDb();
      return `🏁 Đã kết thúc ván Nối Từ! Tổng chuỗi đạt được: **${chain} từ**.\n👉 Gõ \`noitu\` để bắt đầu ván mới bất cứ lúc nào!`;
    }

    if (low === 'goiy' || low === 'hint') {
      const game = db.wordChains[chatId];
      if (!game || !game.active) return '🔤 Chưa có ván Nối Từ nào đang mở! Gõ `noitu` trước nhé.';
      if (user.coins < 50) return '❌ Cần 50 xu để dùng Gợi Ý!';
      const hint = findBotReplyWord(game.nextSyllable, new Set(game.used));
      if (!hint) return `🤔 Từ điển của Bot cũng chưa có từ nào bắt đầu bằng **"${game.nextSyllable}"** — thử tự nghĩ 1 từ tiếng Việt hợp lệ nhé!`;
      user.coins -= 50;
      saveDb();
      return `💡 GỢI Ý (-50 xu): Bạn có thể nối từ **"${hint}"**!`;
    }

    // Nếu đã có ván mở và user gõ `noitu <từ 2 tiếng>`
    if (trimmed && !['start', 'solo', 'bot', 'group', 'nhom'].includes(low)) {
      return processWordPlay(chatId, user, trimmed, isGroup);
    }

    // Mở ván mới (solo đấu Bot hoặc group chơi nhóm)
    const mode = ['group', 'nhom'].includes(low) ? 'group' : 'solo';
    const starter = pickStarterWord();
    const syl = starter.split(' ');
    db.wordChains[chatId] = {
      active: true,
      mode,
      used: [starter],
      chain: 1,
      lastWord: starter,
      nextSyllable: syl[1],
      lastUserId: 'BOT',
      lastUserName: 'Bot',
      startedAt: Date.now(),
    };
    saveDb();

    return [
      `🔤 BẮT ĐẦU TRÒ CHƠI NỐI TỪ (${mode === 'group' ? 'CHƠI NHÓM' : 'ĐẤU VỚI BOT'})!`,
      `🎯 Từ mở đầu: **${starter}**`,
      `👉 Hãy nối 1 từ 2 tiếng bắt đầu bằng **"${syl[1]}"**!`,
      `💡 Cách nhắn: gõ thẳng 2 tiếng (vd: \`${syl[1]} ...\`) hoặc \`nt ${syl[1]} ...\``,
      '• Gõ `noitu goiy` (gợi ý -50 xu) | `noitu stop` (dừng) | `noitu top` (BXH)',
    ].join('\n');
  }

  // ── 2. ĐẾM TỪ 1 ĐẾN VÔ CỰC (dem / count / counting / cnt) ──
  if (cmd === '/dem' || cmd === '/count' || cmd === '/counting' || cmd === '/cnt') {
    const trimmed = arg.trim();
    const low = trimmed.toLowerCase();

    if (low === 'top' || low === 'bxh') {
      const players = Object.values(db.users)
        .filter((u) => (u.countStats?.correct || 0) > 0)
        .sort((a, b) => (b.countStats.correct || 0) - (a.countStats.correct || 0))
        .slice(0, 10);
      if (!players.length) return '🔢 Chưa có ai tham gia Đếm Số! Gõ `dem 1` để bắt đầu ngay.';
      const rows = players.map((u, i) => `${i + 1}. ${u.name} — ${fmtNum(u.countStats.correct)} lượt chuẩn (Mốc max: ${fmtNum(u.countStats.bestNum || 0)})`);
      return `🔢 TOP 10 CAO THỦ ĐẾM SỐ (1 → ∞)\n${rows.join('\n')}`;
    }

    if (low === 'stop' || low === 'off' || low === 'tat') {
      if (!db.counting[chatId]) return '🔢 Chế độ Đếm Số chưa được bật ở phòng này.';
      db.counting[chatId].enabled = false;
      saveDb();
      return `⚪ Đã TẮT chế độ tự bắt số ở phòng này (chuỗi hiện tại **${fmtNum(db.counting[chatId].current)}** vẫn được bảo lưu — gõ \`dem start\` để bật lại).`;
    }

    if (low === 'save' || low === 'khien' || low === 'shield') {
      if (!db.counting[chatId]) {
        db.counting[chatId] = { enabled: true, current: 0, highScore: 0, lastUserId: '', lastUserName: '', saves: 0, totalCorrect: 0 };
      }
      const st = db.counting[chatId];
      if ((st.saves || 0) >= 5) return '🛡️ Phòng này đã đạt tối đa 5 Khiên Cứu Chuỗi!';
      if (user.coins < 500) return `❌ Cần 500 xu để mua 1 🛡️ Khiên Cứu Chuỗi (ví hiện có ${fmtNum(user.coins)} xu).`;
      user.coins -= 500;
      st.saves = (st.saves || 0) + 1;
      saveDb();
      return `🛡️ ${user.name} đã mua +1 Khiên Cứu Chuỗi cho phòng (-500 xu)!\n• Tổng Khiên phòng hiện có: ${st.saves}/5 🛡️ (tự cứu 1 lần đếm nhầm!)`;
    }

    if (low === 'start' || low === 'on' || low === 'bat') {
      if (!db.counting[chatId]) {
        db.counting[chatId] = { enabled: true, current: 0, highScore: 0, lastUserId: '', lastUserName: '', saves: 0, totalCorrect: 0 };
      } else {
        db.counting[chatId].enabled = true;
      }
      const st = db.counting[chatId];
      saveDb();
      return [
        '🔢 ĐÃ BẬT TRÒ CHƠI ĐẾM TỪ 1 ĐẾN VÔ CỰC (1 → ∞)!',
        `• Số hiện tại: **${fmtNum(st.current)}** | Kỷ lục phòng: **${fmtNum(st.highScore)}** | Khiên cứu: ${st.saves || 0} 🛡️`,
        `👉 Hãy nhắn ngay số **${fmtNum(st.current + 1)}** (gõ thẳng số hoặc phép tính như \`${st.current}+1\`, hoặc \`dem ${st.current + 1}\`)!`,
        '• Mốc 10, 25, 50, 100... thưởng xu lớn + Khiên cứu chuỗi + Hòm Quà!',
      ].join('\n');
    }

    // Nếu người dùng truyền số hoặc phép tính: dem 1 | dem 2+3
    if (trimmed && low !== 'status') {
      const val = evaluateCountExpression(trimmed);
      if (val === null) return '❌ Nhập số nguyên dương hợp lệ (vd: `dem 1`, `dem 2+3`) hoặc gõ `dem start`, `dem save`, `dem top`, `dem stop`.';
      return processCountAttempt(chatId, user, val, isGroup);
    }

    // Xem trạng thái (dem / dem status)
    const st = db.counting[chatId];
    if (!st) {
      return [
        '🔢 TRÒ CHƠI ĐẾM TỪ 1 ĐẾN VÔ CỰC (1 → ∞)',
        '• Gõ `dem start` (hoặc gõ thẳng `dem 1`) để bắt đầu đếm từ 1!',
        '• Khi bật, chỉ cần nhắn thẳng số (1, 2, 3...) hoặc phép tính (`1+1`, `2*5`)!',
        '• Trong nhóm: không đếm 2 lần liên tiếp cùng 1 người; đếm sai sẽ reset về 0 (trừ khi có 🛡️ Khiên cứu `dem save`).',
      ].join('\n');
    }
    return [
      `🔢 TRẠNG THÁI ĐẾM SỐ (${st.enabled ? '🟢 ĐANG BẬT' : '⚪ ĐANG TẮT'})`,
      `• Số hiện tại: **${fmtNum(st.current)}** → Tiếp theo: **${fmtNum(st.current + 1)}**`,
      `• Kỷ lục cao nhất phòng: **${fmtNum(st.highScore)}**`,
      `• Người đếm gần nhất: ${st.lastUserName || '(chưa có)'}`,
      `• Khiên Cứu Chuỗi: ${st.saves || 0}/5 🛡️ (mua thêm: \`dem save\`)`,
      '👉 Gõ `dem top` xem BXH hoặc `dem stop` để tắt.',
    ].join('\n');
  }

  return null;
}

/**
 * Xử lý tin nhắn không có lệnh khi phòng đang bật Đếm Số hoặc đang mở ván Nối Từ!
 * Trả về chuỗi phản hồi nếu khớp trò chơi, hoặc null nếu là tin nhắn bình thường.
 */
function handlePassiveWordOrCount(text, user, chatId, isGroup) {
  ensureWordCountDb();
  const clean = String(text || '').trim();
  if (!clean) return null;

  // 1. Nếu phòng đang bật Đếm Số và tin nhắn là 1 con số nguyên dương hoặc phép tính ngắn
  const countRoom = db.counting[chatId];
  if (countRoom && countRoom.enabled) {
    const val = evaluateCountExpression(clean);
    if (val !== null) {
      return processCountAttempt(chatId, user, val, isGroup);
    }
  }

  // 2. Nếu phòng đang mở ván Nối Từ và tin nhắn là đúng 2 tiếng tiếng Việt bắt đầu bằng nextSyllable
  const wordGame = db.wordChains[chatId];
  if (wordGame && wordGame.active) {
    const syl = splitSyllables(clean);
    if (syl.length === 2) {
      // Để tránh chặn câu chat thường ("chào bạn", "ok nhé"), tự động bắt khi tiếng đầu khớp tiếng cần nối
      if (syl[0] === wordGame.nextSyllable || stripAccents(syl[0]) === stripAccents(wordGame.nextSyllable)) {
        return processWordPlay(chatId, user, clean, isGroup);
      }
    }
  }

  return null;
}

module.exports = {
  handleWordAndCountCommands,
  handlePassiveWordOrCount,
  WORD_LIST,
};

'use strict';

const crypto = require('crypto');
const {
  db,
  saveDb,
  getVnDayKey,
  findUserByQuery,
  pickRandom,
} = require('./store');
const { trackQuest } = require('./quests');

// Danh sách hành động chuẩn OwO / Nekobot (SFW 100% từ nekos.best)
const ACTIONS = {
  '/hug':   { api: 'hug',   verb: 'ôm thật chặt',       self: 'tự ôm bản thân an ủi 🫂', emoji: '🫂' },
  '/pat':   { api: 'pat',   verb: 'xoa đầu nhẹ nhàng',  self: 'tự xoa đầu mình khen ngoan 👋', emoji: '👋' },
  '/slap':  { api: 'slap',  verb: 'tát nhẹ tỉnh ngủ',   self: 'tự vỗ má lấy lại tinh thần 🖐️', emoji: '🖐️' },
  '/bonk':  { api: 'bonk',  verb: 'gõ đầu BONK',        self: 'tự bonk bản thân 🔨', emoji: '🔨' },
  '/poke':  { api: 'poke',  verb: 'chọc nhẹ vai',       self: 'ngồi chọc không khí 👉', emoji: '👉' },
  '/kiss':  { api: 'kiss',  verb: 'hôn má một cái',     self: 'gửi nụ hôn gió 😘', emoji: '😘' },
  '/cry':   { api: 'cry',   verb: 'khóc lóc bên cạnh',  self: 'đang khóc huhu 😭', emoji: '😭' },
  '/dance': { api: 'dance', verb: 'nhảy múa tưng bừng cùng', self: 'đang nhảy múa cực sung 💃', emoji: '💃' },
  '/smile': { api: 'smile', verb: 'cười tươi với',      self: 'đang cười tươi rạng rỡ 😊', emoji: '😊' },
  '/blush': { api: 'blush', verb: 'đỏ mặt ngại ngùng trước', self: 'đang đỏ mặt ngại ngùng 😳', emoji: '😳' },
};

const ROAST_FALLBACK = [
  'Bạn thông minh lắm, chỉ tiếc là trí thông minh hay đi chơi quên về nhà thôi 😆',
  'Não bạn chạy mượt thật, mượt đến mức suy nghĩ trượt qua không đọng lại chút nào!',
  'Nếu ngủ gật là môn Olympic thì bạn chắc chắn giành huy chương vàng 🥇',
  'Trời ban cho bạn đủ thứ, chỉ quên chưa cài nút đúng giờ thôi!',
  'Độ tập trung của bạn giống Wi-Fi quán cà phê giờ cao điểm vậy — lúc có lúc không 📶',
];

const KHEN_FALLBACK = [
  'Hôm nay bạn tỏa sáng đến mức đèn đường cũng phải xin nghỉ sớm ✨',
  'Năng lượng tích cực của bạn đủ sạc đầy pin cho cả chiếc VPS điện thoại này luôn 🔋',
  'Thông minh, duyên dáng lại còn chăm chỉ — 10 điểm không có nhưng! 🌟',
  'Gặp bạn là tự nhiên thấy ngày hôm nay đẹp hơn hẳn 200% 💐',
];

function shipScore(a, b) {
  const pair = [a.trim().toLowerCase(), b.trim().toLowerCase()].sort().join('::');
  const h = crypto.createHash('sha256').update(pair).digest();
  return h.readUInt16BE(0) % 101; // 0..100 ổn định cho cùng 1 cặp
}

function shipComment(pct) {
  if (pct >= 95) return '💍 Trời sinh một cặp! Cưới ngay kẻo lỡ!';
  if (pct >= 80) return '🔥 Hợp nhau như trà sữa với trân châu!';
  if (pct >= 60) return '💕 Rất có triển vọng, chịu khó nhắn tin thêm nhé!';
  if (pct >= 40) return '🙂 Trên tình bạn, dưới tình yêu — cần thêm chút duyên.';
  if (pct >= 20) return '😅 Khá trái dấu, nhưng trái dấu hay hút nhau lắm!';
  return '🧊 Lạnh như băng Bắc Cực... thôi làm bạn bè chí cốt nha!';
}

function heartBar(pct) {
  const full = Math.round(pct / 10);
  return '❤️'.repeat(full) + '🤍'.repeat(10 - full);
}

async function handleSocial(cmd, arg, user, chatId, ctx) {
  // ── 1. Các lệnh hành động kèm ảnh Anime SFW (nekos.best) ──
  if (ACTIONS[cmd]) {
    const act = ACTIONS[cmd];
    const target = arg.trim();
    const caption = target
      ? `${act.emoji} ${user.name} vừa ${act.verb} ${target}!`
      : `${act.emoji} ${user.name} ${act.self}`;

    const qMsg = trackQuest(user, 'social', 1);
    const finalCaption = caption + qMsg;
    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', `https://nekos.best/api/v2/${act.api}`, null, {}, 8000);
      const url = res.data?.results?.[0]?.url;
      if (url) {
        await ctx.sendPhoto(chatId, url, finalCaption);
        return true;
      }
    } catch {}
    await ctx.sendMessage(chatId, finalCaption);
    return true;
  }

  // ── 2. /ship A | B (hoặc /ship B để ghép với chính mình) ──
  if (cmd === '/ship' || cmd === '/ghepdoi') {
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng:\n• /ship Tên A | Tên B\n• /ship Tên Crush (tự ghép với bạn)');
      return true;
    }
    const parts = arg.split('|').map((s) => s.trim()).filter(Boolean);
    const a = parts.length >= 2 ? parts[0] : user.name;
    const b = parts.length >= 2 ? parts[1] : parts[0];
    const pct = shipScore(a, b);
    const qMsg = trackQuest(user, 'social', 1);
    await ctx.sendMessage(
      chatId,
      [
        `💘 MÁY ĐO ĐỘ HỢP ĐÔI`,
        `${a} 💞 ${b}`,
        `${heartBar(pct)} ${pct}%`,
        shipComment(pct),
      ].join('\n') + qMsg
    );
    return true;
  }

  // ── 3. /marry, /accept, /reject, /divorce (Kết hôn ảo kiểu OwO/Mudae) ──
  if (cmd === '/marry' || cmd === '/cauhon') {
    if (user.marriedTo) {
      await ctx.sendMessage(chatId, `💍 Bạn đang kết hôn với ${user.marriedTo.name} từ ngày ${user.marriedTo.date} rồi! (Muốn chia tay dùng /divorce).`);
      return true;
    }
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng: /marry <tên người chơi hoặc tên bất kỳ>');
      return true;
    }
    const targetUser = findUserByQuery(arg, user.id);
    if (targetUser) {
      if (targetUser.marriedTo) {
        await ctx.sendMessage(chatId, `💔 ${targetUser.name} đã kết hôn với ${targetUser.marriedTo.name} rồi!`);
        return true;
      }
      if (!db.proposals) db.proposals = {};
      db.proposals[targetUser.id] = { fromId: user.id, fromName: user.name, ts: Date.now() };
      saveDb();
      await ctx.sendMessage(
        chatId,
        `💍 ${user.name} đang quỳ gối cầu hôn ${targetUser.name}!\n👉 ${targetUser.name} hãy nhắn /accept để đồng ý hoặc /reject để từ chối!`
      );
      return true;
    }

    // Nếu là tên nhân vật / crush chưa có tài khoản trong bot → kết hôn ảo trực tiếp
    const date = getVnDayKey();
    user.marriedTo = { id: null, name: arg.slice(0, 40), date };
    saveDb();
    await ctx.sendMessage(chatId, `💍 Chúc mừng ${user.name} đã chính thức kết hôn ảo với ${user.marriedTo.name} (${date})! 🎉`);
    return true;
  }

  if (cmd === '/accept') {
    const prop = db.proposals && db.proposals[user.id];
    if (!prop) {
      await ctx.sendMessage(chatId, '💌 Hiện chưa có ai cầu hôn bạn.');
      return true;
    }
    const proposer = db.users[prop.fromId];
    delete db.proposals[user.id];
    if (!proposer || proposer.marriedTo || user.marriedTo) {
      saveDb();
      await ctx.sendMessage(chatId, '💔 Lời cầu hôn đã hết hiệu lực.');
      return true;
    }
    const date = getVnDayKey();
    user.marriedTo = { id: proposer.id, name: proposer.name, date };
    proposer.marriedTo = { id: user.id, name: user.name, date };
    saveDb();
    await ctx.sendMessage(chatId, `🎊 CHÚC MỪNG HÔN LỄ! 💍\n${proposer.name} ❤️ ${user.name} chính thức thành vợ chồng (${date})!`);
    return true;
  }

  if (cmd === '/reject') {
    const prop = db.proposals && db.proposals[user.id];
    if (!prop) {
      await ctx.sendMessage(chatId, '💌 Không có lời cầu hôn nào đang chờ.');
      return true;
    }
    delete db.proposals[user.id];
    saveDb();
    await ctx.sendMessage(chatId, `💔 ${user.name} đã từ chối lời cầu hôn của ${prop.fromName}.`);
    return true;
  }

  if (cmd === '/divorce' || cmd === '/lyhon') {
    if (!user.marriedTo) {
      await ctx.sendMessage(chatId, 'Bạn đang độc thân vui tính mà!');
      return true;
    }
    const exName = user.marriedTo.name;
    if (user.marriedTo.id && db.users[user.marriedTo.id]) {
      delete db.users[user.marriedTo.id].marriedTo;
    }
    delete user.marriedTo;
    saveDb();
    await ctx.sendMessage(chatId, `💔 ${user.name} đã chính thức ly hôn với ${exName}. Trở lại hội độc thân!`);
    return true;
  }

  // ── 4. /roast (Cà khịa vui văn minh) & /khen ──
  if (cmd === '/roast' || cmd === '/cakhia' || cmd === '/khen') {
    const isRoast = cmd !== '/khen';
    const target = arg.trim() || user.name;
    const qMsg = trackQuest(user, 'social', 1);
    if (ctx.geminiKey) {
      await ctx.sendTyping(chatId);
      const sys = isRoast
        ? 'Viết đúng 1 câu cà khịa hài hước, duyên dáng, hoàn toàn thân thiện và KHÔNG xúc phạm nặng hay tục tĩu bằng tiếng Việt.'
        : 'Viết đúng 1 câu khen ngợi thật duyên dáng, tích cực và hài hước bằng tiếng Việt.';
      try {
        const res = await ctx.httpReq(
          'POST',
          `${ctx.geminiUrl}/models/${encodeURIComponent(ctx.geminiModel)}:generateContent`,
          {
            systemInstruction: { parts: [{ text: sys }] },
            contents: [{ role: 'user', parts: [{ text: `Đối tượng: ${target}` }] }],
            generationConfig: { maxOutputTokens: 160, temperature: 0.9 },
          },
          { 'x-goog-api-key': ctx.geminiKey },
          15000
        );
        const reply = res.data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
        if (reply) {
          await ctx.sendMessage(chatId, `${isRoast ? '🔥' : '🌟'} ${reply}${qMsg}`);
          return true;
        }
      } catch {}
    }
    const line = pickRandom(isRoast ? ROAST_FALLBACK : KHEN_FALLBACK);
    await ctx.sendMessage(chatId, `${isRoast ? '🔥' : '🌟'} ${target}: ${line}${qMsg}`);
    return true;
  }

  return false;
}

module.exports = { handleSocial };

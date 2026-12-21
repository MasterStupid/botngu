'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const http = require('http');
const https = require('https');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

loadEnvFile(path.join(__dirname, '.env'));
loadEnvFile(path.join(os.homedir(), 'hocvu', '.env'));
loadEnvFile(path.join(os.homedir(), 'so-tay-nhieu-ky', '.env'));

const {
  db,
  saveDb,
  getUser,
  awardXp,
  checkCooldown,
  setCooldown,
  parseReminderTime,
  suggestCommands,
  randInt,
} = require('./lib/store');
const { handleEconomy } = require('./lib/economy');
const { handleGames } = require('./lib/games');
const { handleHuntAndShop, ANIMALS, ANIMAL_BY_ID, TIERS, rollTier } = require('./lib/hunt');
const { handleBattle, resolveUserTeam } = require('./lib/battle');
const { trackQuest } = require('./lib/quests');
const { handleWeapons } = require('./lib/weapons');
const { handlePrayAndAutoHunt } = require('./lib/autohunt');
const { handleWordAndCountCommands, handlePassiveWordOrCount } = require('./lib/word_count_games');
const { handleAvatar } = require('./lib/avatar');
const { handleUtilsAndAi, callGemini, COMMAND_INDEX } = require('./lib/utils_ai');
const { handleVpsOps, startWatchdog } = require('./lib/vps_ops');
const { handleFinance } = require('./lib/finance');
const { handleSocial } = require('./lib/social');
const { handleLiveAndBlog } = require('./lib/live_blog');

const BOT_TOKEN = process.env.ZALO_BOT_TOKEN;
const WEBHOOK_URL = process.env.WEBHOOK_URL || 'https://bot.masterstupid.com/webhook';
const WEBHOOK_PORT = Number(process.env.WEBHOOK_PORT) || 3002;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_URL = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';

const API = BOT_TOKEN ? `https://bot-api.zaloplatforms.com/bot${BOT_TOKEN}` : '';
const PUBLIC_BASE_URL = (() => {
  try {
    return new URL(WEBHOOK_URL).origin;
  } catch {
    return 'https://bot.masterstupid.com';
  }
})();
const seenIds = new Set();
const userQueues = new Map(); // Chống double-tap / xử lý đồng thời lệch số dư cùng 1 user
const mediaCache = new Map(); // Cache tạm ảnh PNG/JPG (<3 phút, tối đa 20 ảnh) cho đường dẫn sạch /media/<id>.png

// Lệnh cho phép gõ KHÔNG CẦN dấu '/' (đã loại các từ tiếng Việt dễ trùng câu chuyện thường như "xin", "vi", "ban", "lam", "dung")
const BARE_COMMANDS = new Set([
  'start', 'help', 'menu', 'tat', 'alias', 'shortcuts', 'tim', 'search', 'ping', 'myid', 'id',
  'daily', 'd', 'cd', 'ready', 'hoichieu', 'cooldown', 'quest', 'quests', 'nv', 'q', 'setname', 'doiten',
  'cash', 'bal', 'money', 'c', 'b', 'dep', 'deposit', 'with', 'withdraw', 'give', 'pay', 'chuyen', 'transfer', 'gv',
  'work', 'w', 'beg', 'crime', 'rob', 'trom',
  'cf', 'coinflip', 'slot', 's', 'bj', 'blackjack', 'hit', 'stand', 'dan', 'double', 'x2',
  'dice', 'tx', 'rps', 'ott', '8ball', 'pick', 'choose',
  'hunt', 'h', 'zoo', 'z', 'sell', 'sl', 'shop', 'cuahang', 'sh', 'buy', 'inv', 'bag', 'i', 'use', 'u',
  'open', 'op', 'lb', 'cr', 'gc', 'wb', 'wc',
  'gems', 'gem', 'ngoc', 'gm', 'fuse', 'ghep', 'upgrade', 'fs', 'fg',
  'equip', 'trangbi', 'weapon', 'wp', 'weapons', 'eq', 'tb', 'unequip', 'thao', 'ueq',
  'pray', 'caunguyen', 'pr', 'curse', 'nguyenrua', 'cs', 'luck', 'lk',
  'autohunt', 'ah', 'huntbot', 'hb',
  'noitu', 'nt', 'dem', 'count', 'counting', 'cnt',
  'avatar', 'avt', 'av', 'setavatar',
  'battle', 'bt', 'bat', 'pvp', 'danh', 'team', 'doi', 'tm', 'nhan', 'huykeo', 'acceptbattle', 'rejectbattle',
  'chi', 'thu', 'thongke', 'sothuchi', 'tk', 'xoachi', 'delchi', 'setbank', 'vietqr', 'qrpay', 'chia', 'split',
  'hug', 'pat', 'slap', 'bonk', 'poke', 'kiss', 'cry', 'dance', 'smile', 'blush',
  'ship', 'ghepdoi', 'marry', 'cauhon', 'accept', 'reject', 'divorce', 'lyhon', 'roast', 'cakhia', 'khen',
  'tygia', 'fx', 'rate', 'crypto', 'coin', 'wiki', 'tin', 'news', 'posts', 'blog', 'post', 'draft',
  'nhac', 'remind', 'note', 'todo', 'poll', 'vote', 'calc', 'weather', 'qr',
  'cat', 'dog', 'meme', 'ai', 'aichat', 'dich', 'tomtat', 'rank', 'profile', 'me', 'rk', 'pf', 'top', 'leaderboard',
  'vps', 'sys', 'restart', 'stop', 'logs', 'deploy', 'backup', 'monitor',
]);

const CANONICAL_COMMANDS = COMMAND_INDEX.map((c) => c.cmd);

function httpReq(method, urlStr, payload, headers = {}, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const body = payload === undefined || payload === null ? '' : JSON.stringify(payload);
    const lib = u.protocol === 'https:' ? https : http;
    const reqHeaders = { ...headers };
    if (method !== 'GET' && body) {
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(body);
    }
    const req = lib.request(
      u,
      { method, family: 4, agent: false, timeout: timeoutMs, headers: reqHeaders },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try { data = raw ? JSON.parse(raw) : null; } catch {}
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, headers: res.headers, data, raw });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
    if (body && method !== 'GET') req.write(body);
    req.end();
  });
}

function sendTyping(chatId) {
  if (!API) return Promise.resolve();
  return httpReq('POST', `${API}/sendChatAction`, { chat_id: String(chatId), action: 'typing' }, {}, 5000).catch(() => {});
}

async function sendMessage(chatId, text) {
  const clean = String(text || '').trim() || '(Không có nội dung)';
  if (!API) return;
  for (let i = 0; i < clean.length; i += 1900) {
    const chunk = clean.slice(i, i + 1900);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await httpReq('POST', `${API}/sendMessage`, { chat_id: String(chatId), text: chunk }, {}, 15000);
        if (res.ok && res.data?.ok !== false) break;
        console.error(`sendMessage lan ${attempt} loi:`, res.status, res.raw);
      } catch (err) {
        console.error(`sendMessage lan ${attempt} loi mang:`, err.message);
      }
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

function detectRasterImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

function downloadBinary(urlStr, timeoutMs = 15000, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      u,
      { method: 'GET', family: 4, agent: false, timeout: timeoutMs, headers: { 'User-Agent': 'ZaloSuperBot/3.1' } },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          downloadBinary(nextUrl, timeoutMs, maxRedirects - 1).then(resolve, reject);
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        let total = 0;
        const MAX_BYTES = 9 * 1024 * 1024;
        res.on('data', (c) => {
          total += c.length;
          if (total > MAX_BYTES) {
            req.destroy(new Error('Image too large'));
            return;
          }
          chunks.push(c);
        });
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('timeout', () => req.destroy(new Error('Download timeout')));
    req.on('error', reject);
    req.end();
  });
}

function postMultipartPhoto(urlStr, { chatId, caption, buffer, mime, ext }, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const boundary = `----ZaloBotForm${crypto.randomBytes(12).toString('hex')}`;
    const parts = [];
    const addField = (name, value) => {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, 'utf8'));
    };
    addField('chat_id', String(chatId));
    if (caption) addField('caption', String(caption).slice(0, 1900));
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="image.${ext}"\r\nContent-Type: ${mime}\r\n\r\n`,
      'utf8'
    ));
    parts.push(buffer);
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
    const body = Buffer.concat(parts);

    const u = new URL(urlStr);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      u,
      {
        method: 'POST',
        family: 4,
        agent: false,
        timeout: timeoutMs,
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try { data = raw ? JSON.parse(raw) : null; } catch {}
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, data, raw });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Upload timeout')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function cacheTempMedia(buffer, mime, ext) {
  const now = Date.now();
  for (const [k, item] of mediaCache.entries()) {
    if (item.expiresAt <= now) mediaCache.delete(k);
  }
  while (mediaCache.size >= 20) {
    mediaCache.delete(mediaCache.keys().next().value);
  }
  const filename = `${crypto.randomBytes(10).toString('hex')}.${ext}`;
  mediaCache.set(filename, { buffer, mime, expiresAt: now + 3 * 60 * 1000 });
  return `${PUBLIC_BASE_URL}/media/${filename}`;
}

async function sendPhoto(chatId, photoUrl, caption = '') {
  if (!API) return;
  const cleanCaption = String(caption || '').trim().slice(0, 1900);

  // 1. Tải trực tiếp ảnh về server AWS và kiểm tra định dạng PNG/JPEG/WebP chuẩn Zalo
  let imgBuf = null;
  let imgInfo = null;
  try {
    imgBuf = await downloadBinary(photoUrl, 15000);
    imgInfo = detectRasterImage(imgBuf);
  } catch (err) {
    console.error('downloadBinary loi:', err.message);
  }

  // 2. Cách ưu tiên #1: Upload trực tiếp file nhị phân (multipart/form-data) — không phụ thuộc URL ngoài hay query string
  if (imgBuf && imgInfo) {
    try {
      const res = await postMultipartPhoto(`${API}/sendPhoto`, {
        chatId,
        caption: cleanCaption,
        buffer: imgBuf,
        mime: imgInfo.mime,
        ext: imgInfo.ext,
      });
      if (res.ok && res.data?.ok !== false) return;
      console.error('sendPhoto multipart loi:', res.status, res.raw);
    } catch (err) {
      console.error('sendPhoto multipart loi mang:', err.message);
    }

    // 3. Cách dự phòng #2: Dùng URL HTTPS đuôi .png/.jpg sạch lưu tạm ngay trên bot.masterstupid.com/media/<id>.png
    try {
      const hostedUrl = cacheTempMedia(imgBuf, imgInfo.mime, imgInfo.ext);
      const res = await httpReq(
        'POST',
        `${API}/sendPhoto`,
        { chat_id: String(chatId), photo: hostedUrl, ...(cleanCaption ? { caption: cleanCaption } : {}) },
        {},
        20000
      );
      if (res.ok && res.data?.ok !== false) return;
      console.error('sendPhoto hostedUrl loi:', res.status, res.raw);
    } catch (err) {
      console.error('sendPhoto hostedUrl loi mang:', err.message);
    }
  }

  // 4. Cách dự phòng #3: Thử gửi trực tiếp URL gốc (cho các định dạng ngoài hoặc URL công khai có sẵn đuôi ảnh)
  try {
    const res = await httpReq(
      'POST',
      `${API}/sendPhoto`,
      { chat_id: String(chatId), photo: photoUrl, ...(cleanCaption ? { caption: cleanCaption } : {}) },
      {},
      20000
    );
    if (res.ok && res.data?.ok !== false) return;
    console.error('sendPhoto rawUrl loi:', res.status, res.raw);
  } catch (err) {
    console.error('sendPhoto rawUrl loi mang:', err.message);
  }

  // 5. Cuối cùng mới rơi về gửi text kèm link
  await sendMessage(chatId, `${cleanCaption ? cleanCaption + '\n' : ''}${photoUrl}`);
}

const defaultCtx = {
  httpReq,
  sendTyping,
  sendMessage,
  sendPhoto,
  geminiKey: GEMINI_KEY,
  geminiUrl: GEMINI_URL,
  geminiModel: GEMINI_MODEL,
};

function stripLeadingMention(rawText, msg) {
  let clean = String(rawText || '').trim();
  if (Array.isArray(msg?.entities) && msg.entities.length) {
    const leading = msg.entities
      .filter((e) => e && e.type === 'mention' && e.offset === 0 && typeof e.length === 'number')
      .sort((a, b) => b.length - a.length)[0];
    if (leading) {
      return clean.slice(leading.length).trim();
    }
  }
  if (clean.startsWith('@')) {
    // Ưu tiên tìm lệnh có prefix (/ ! .) sau @Tên Bot nhiều chữ
    const prefixedIdx = clean.search(/(?:^|\s)[/!.][a-zA-Z0-9_]+/);
    if (prefixedIdx !== -1) {
      return clean.slice(prefixedIdx).trim();
    }
    // Tìm từ khóa lệnh không cần '/' sau @Tên Bot (ví dụ "@Bot Super cf all")
    const words = clean.split(/\s+/);
    for (let i = 1; i < words.length; i++) {
      if (BARE_COMMANDS.has(words[i].toLowerCase())) {
        return words.slice(i).join(' ').trim();
      }
    }
    return clean.replace(/^@\S+\s*/, '').trim();
  }
  return clean;
}

/**
 * Parse command cleanly:
 * - Hỗ trợ prefix '/', '!', '.'
 * - Hỗ trợ gõ KHÔNG CẦN prefix cho mọi lệnh trong BARE_COMMANDS (vd: "cf all", "daily", "chi 35k ăn sáng")
 * - Hỗ trợ từ khóa ngữ cảnh thông minh khi đang chơi Blackjack hoặc đang có lời cầu hôn
 */
function parseCommand(text, user, chatId = '') {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  const low = trimmed.toLowerCase();

  // 0. Nếu phòng đang mở ván Nối Từ và tin nhắn không có dấu prefix, ưu tiên cho Nối Từ khi 2 tiếng khớp tiếng cần nối
  const activeWordGame = chatId && db.wordChains && db.wordChains[chatId];
  if (activeWordGame && activeWordGame.active && !/^[/!.]/.test(trimmed)) {
    const wcParts = low.replace(/[.,!?;:'"()[\]{}]/g, '').trim().split(/\s+/);
    if (wcParts.length === 2 && !['noitu', 'nt'].includes(wcParts[0])) {
      const stripVn = (s) => s.replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (wcParts[0] === activeWordGame.nextSyllable || stripVn(wcParts[0]) === stripVn(activeWordGame.nextSyllable)) {
        return null;
      }
    }
  }

  // 1. Lối tắt theo ngữ cảnh Blackjack (đang trong ván -> ưu tiên rut/dan/x2/h/s/d)
  if (db.blackjack && db.blackjack[user.id]) {
    const bare = low.replace(/^[/!.]/, '');
    if (['h', 'hit', 'rut', 'rút'].includes(bare)) return { cmd: '/hit', arg: '', explicit: false };
    if (['s', 'stand', 'dan', 'dằn'].includes(bare)) return { cmd: '/stand', arg: '', explicit: false };
    if (['d', 'x2', 'double'].includes(bare)) return { cmd: '/double', arg: '', explicit: false };
  }

  // 2. Lối tắt theo ngữ cảnh cầu hôn (/marry) hoặc thách đấu PvP (/battle)
  if (db.proposals && db.proposals[user.id]) {
    if (['dong y', 'đồng ý', 'ok', 'yes', 'accept'].includes(low)) return { cmd: '/accept', arg: '', explicit: false };
    if (['tu choi', 'từ chối', 'no', 'reject'].includes(low)) return { cmd: '/reject', arg: '', explicit: false };
  }
  if (db.pvpChallenges && db.pvpChallenges[user.id]) {
    if (['nhan', 'nhận', 'dong y', 'đồng ý', 'ok', 'yes', 'accept'].includes(low)) return { cmd: '/acceptbattle', arg: '', explicit: false };
    if (['huykeo', 'tu choi', 'từ chối', 'no', 'reject'].includes(low)) return { cmd: '/rejectbattle', arg: '', explicit: false };
  }

  // 3. Lệnh có prefix tường minh: /, !, .
  if (/^[/!.][a-zA-Z0-9_]+/.test(trimmed)) {
    const sp = trimmed.indexOf(' ');
    const head = (sp === -1 ? trimmed : trimmed.slice(0, sp)).slice(1).toLowerCase().replace(/@\S+$/, '');
    const arg = sp === -1 ? '' : trimmed.slice(sp + 1).trim();
    return { cmd: `/${head}`, arg, explicit: true };
  }

  // 4. Lệnh KHÔNG CẦN dấu '/' (chỉ khớp đúng các lệnh trong BARE_COMMANDS)
  const sp = trimmed.indexOf(' ');
  const firstWord = (sp === -1 ? trimmed : trimmed.slice(0, sp)).toLowerCase();
  const arg = sp === -1 ? '' : trimmed.slice(sp + 1).trim();
  if (BARE_COMMANDS.has(firstWord)) {
    const firstArg = arg.split(/\s+/)[0] || '';
    const firstArgLow = firstArg.toLowerCase();

    // Bảo vệ các phím tắt 1 chữ khỏi nhận nhầm câu tiếng Việt bình thường
    if (firstWord === 'u') {
      // 'u' (use) chỉ khớp khi theo sau là mã ngọc / vật phẩm hợp lệ (vd: "u ngoc", "u hg3", "u bn all", "u lk 2")
      const validUseHead =
        /^(gem|gems|ngoc|auto|g|lucky|lk|co|banknote|bn|so|padlock|pl|khoa|huntgem|luckgem|battlegem|lootbox|lb|crate|cr|gc|wbox|wb|wc|[hlb]g[1-7]?)$/i;
      if (!firstArgLow || !validUseHead.test(firstArgLow)) return null;
    } else if (firstWord === 'q') {
      // 'q' (quest) chỉ khớp khi đứng 1 mình hoặc theo sau là rr/reroll/doi/all/a/tt/thanhtuu
      if (arg && !['rr', 'reroll', 'doi', 'roll', 'all', 'a', 'tt', 'thanhtuu', 'milestone'].includes(firstArgLow)) return null;
    } else if (firstWord === 'i' || firstWord === 'c') {
      // 'i' (inv) và 'c' (cash) chỉ khớp khi đứng 1 mình
      if (arg) return null;
    } else if (firstWord === 'b') {
      if (arg && arg.split(/\s+/).length > 4) return null;
    } else if (firstWord.length === 1 && arg && !/^(all|max|half|het|nua|\d)/i.test(arg)) {
      // 'h', 'z', 's', 'd', 'w': đứng 1 mình hoặc theo sau là số/all/half
      return null;
    }

    // Chống nhận nhầm câu tiếng Việt bình thường ("chi ơi...", "nhac hay quá", "tin tôi đi", "tb mọi người...")
    if (firstWord === 'tb' && arg && !/^(auto|a|up|upgrade|nangcap|sell|sl|ban|w\d+)$/i.test(firstArgLow)) {
      return null;
    }
    if ((firstWord === 'chi' || firstWord === 'thu') && (!firstArg || !/^\d/.test(firstArg))) {
      return null;
    }
    if (firstWord === 'nhac' && arg && !['list', 'del'].includes(firstArgLow) && !parseReminderTime(firstArg)) {
      return null;
    }
    if (firstWord === 'tin' && arg && !['moi', 'congnghe', 'kinhdoanh', 'thegioi', 'thethao', 'giaoduc'].includes(arg.toLowerCase())) {
      return null;
    }
    return { cmd: `/${firstWord}`, arg, explicit: false };
  }

  return null;
}

async function processEvent(ev, ctx) {
  if (!ev || ev.event_name !== 'message.text.received') return;
  const msg = ev.message;
  const chatId = msg?.chat?.id;
  const chatType = String(msg?.chat?.chat_type || msg?.chat?.type || 'PRIVATE').toUpperCase();
  const isGroup = chatType === 'GROUP';
  const senderId = msg?.from?.id || chatId;
  const senderName = msg?.from?.display_name || msg?.from?.name || '';
  const rawText = (msg?.text || '').trim();
  const text = stripLeadingMention(rawText, msg);
  const msgId = msg?.message_id || msg?.msg_id;
  if (!chatId || !rawText) return;

  if (msgId) {
    if (seenIds.has(msgId)) return;
    seenIds.add(msgId);
    if (seenIds.size > 500) seenIds.delete(seenIds.values().next().value);
  }

  const t0 = Date.now();
  console.log(`[SuperBot][${chatType}] chat=${chatId} from=${senderId}: ${rawText}`);

  const user = getUser(senderId, senderName);
  user.msgs += 1;

  // Chào đón tân thủ 1 lần duy nhất
  const isBrandNew = !user.welcomed;
  if (isBrandNew) {
    user.welcomed = true;
  }

  // MEE6-style passive XP (15s cooldown)
  let passiveLvUp = '';
  if (checkCooldown(user, 'xp', 15000) === 0) {
    setCooldown(user, 'xp');
    passiveLvUp = awardXp(user, randInt(8, 15));
  }
  saveDb();

  const parsed = parseCommand(text, user, chatId);
  if (!parsed) {
    // Kiểm tra trò chơi Nối Từ / Đếm Số (cho phép gõ thẳng số 1, 2, 3 hoặc từ 2 tiếng khi phòng đang mở game!)
    const wcPassive = handlePassiveWordOrCount(text, user, chatId, isGroup);
    if (wcPassive !== null) {
      await ctx.sendMessage(chatId, wcPassive + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      return;
    }

    if (passiveLvUp) await ctx.sendMessage(chatId, passiveLvUp);

    // Nếu người dùng bật chế độ Chat AI tự do (aichat on) trong tin nhắn riêng
    if (!isGroup && user.aiChatMode && text) {
      await ctx.sendTyping(chatId);
      const ans = await callGemini(ctx, chatId, text, 'Bạn là trợ lý Zalo thân thiện, trả lời ngắn gọn, súc tích bằng tiếng Việt.');
      await ctx.sendMessage(chatId, ans);
      return;
    }

    if (isGroup) {
      await ctx.sendMessage(
        chatId,
        '👋 Mình đang nghe đây! Trong nhóm chỉ cần gõ @TênBot menu (hoặc @TênBot cf all, @TênBot daily — không cần dấu /) hoặc Reply tin này nhé!'
      );
      return;
    }

    if (isBrandNew) {
      await ctx.sendMessage(
        chatId,
        `🎉 Chào mừng ${user.name} đến với Zalo Super Bot!\n🎁 Quà tân thủ: +200 xu & 1 Hòm Quà miễn phí (gõ open lootbox để mở).\n👉 Thử nhanh (không cần dấu /): daily | hunt | cf all | menu`
      );
    }
    return;
  }

  const { cmd, arg, explicit } = parsed;

  // Lấy người chơi được @mention trong nhóm (bỏ qua @TênBot ở đầu offset 0)
  let mentionedUser = null;
  if (Array.isArray(msg?.entities)) {
    const m = msg.entities.find((e) => e && e.type === 'mention' && e.offset > 0 && e.user && e.user.id);
    if (m) {
      mentionedUser = {
        id: String(m.user.id),
        name: m.user.display_name || m.user.name || '',
      };
    }
  }

  try {
    // Route command across all modules
    const ecoReply = handleEconomy(cmd, arg, user, chatId, { mentionedUser });
    if (ecoReply !== null) {
      await ctx.sendMessage(chatId, ecoReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      return;
    }

    const gameReply = handleGames(cmd, arg, user);
    if (gameReply !== null) {
      if (typeof gameReply === 'object' && gameReply.first && gameReply.second) {
        await ctx.sendMessage(chatId, gameReply.first);
        const waitMs = typeof ctx.delayOverrideMs === 'number' ? ctx.delayOverrideMs : (gameReply.delayMs || 2000);
        if (waitMs > 0) {
          await ctx.sendTyping(chatId);
          await new Promise((r) => setTimeout(r, waitMs));
        }
        await ctx.sendMessage(chatId, gameReply.second + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      } else {
        await ctx.sendMessage(chatId, gameReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      }
      return;
    }

    const battleReply = handleBattle(cmd, arg, user, { mentionedUser });
    if (battleReply !== null) {
      if (typeof battleReply === 'object' && battleReply.first && battleReply.second) {
        await ctx.sendMessage(chatId, battleReply.first);
        const waitMs = typeof ctx.delayOverrideMs === 'number' ? ctx.delayOverrideMs : (battleReply.delayMs || 2000);
        if (waitMs > 0) {
          await ctx.sendTyping(chatId);
          await new Promise((r) => setTimeout(r, waitMs));
        }
        await ctx.sendMessage(chatId, battleReply.second + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      } else {
        await ctx.sendMessage(chatId, battleReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      }
      return;
    }

    const huntReply = handleHuntAndShop(cmd, arg, user);
    if (huntReply !== null) {
      await ctx.sendMessage(chatId, huntReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      return;
    }

    const weaponReply = handleWeapons(cmd, arg, user, { ANIMALS, ANIMAL_BY_ID, resolveUserTeam, trackQuest });
    if (weaponReply !== null) {
      await ctx.sendMessage(chatId, weaponReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      return;
    }

    const prayAhReply = handlePrayAndAutoHunt(cmd, arg, user, { mentionedUser }, { ANIMALS, TIERS, rollTier, trackQuest });
    if (prayAhReply !== null) {
      await ctx.sendMessage(chatId, prayAhReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      return;
    }

    const wcReply = handleWordAndCountCommands(cmd, arg, user, chatId, isGroup);
    if (wcReply !== null) {
      await ctx.sendMessage(chatId, wcReply + (passiveLvUp ? `\n\n${passiveLvUp}` : ''));
      return;
    }

    if (await handleAvatar(cmd, arg, user, chatId, ctx)) return;

    if (await handleVpsOps(cmd, arg, user, chatId, ctx)) return;
    if (await handleFinance(cmd, arg, user, chatId, ctx)) return;
    if (await handleSocial(cmd, arg, user, chatId, ctx)) return;
    if (await handleLiveAndBlog(cmd, arg, user, chatId, ctx)) return;
    if (await handleUtilsAndAi(cmd, arg, user, chatId, t0, ctx)) return;

    // Không khớp lệnh nào (chỉ phản hồi khi người dùng chủ động gõ prefix /, !, .)
    if (explicit) {
      const hints = suggestCommands(cmd, CANONICAL_COMMANDS, 3);
      const tip = hints.length
        ? `Có phải ý bạn là: ${hints.join(', ')}?`
        : 'Gõ menu hoặc tim <từ khóa> để tìm lệnh nhé!';
      await ctx.sendMessage(chatId, `❓ Không có lệnh ${cmd}.\n💡 ${tip}`);
    }
  } catch (err) {
    console.error(`[SuperBot] Loi xu ly lenh ${cmd}:`, err);
    await ctx.sendMessage(chatId, `⚠️ Lệnh ${cmd} gặp lỗi tạm thời (${err.message}). Đã ghi vào /logs zalobot2.`);
  }
}

// Xếp hàng tuần tự theo từng user để chống double-tap làm sai lệch xu/tài sản
function handleEvent(ev, ctx = defaultCtx) {
  const key = String(ev?.message?.from?.id || ev?.message?.chat?.id || 'global');
  const prev = userQueues.get(key) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => processEvent(ev, ctx))
    .finally(() => {
      if (userQueues.get(key) === next) userQueues.delete(key);
    });
  userQueues.set(key, next);
  return next;
}

function startServer() {
  if (!BOT_TOKEN) {
    console.error('Thieu ZALO_BOT_TOKEN trong ~/zalo-bot2/.env');
    process.exit(1);
  }

  // Reminder loop (mỗi 5 giây)
  setInterval(() => {
    const now = Date.now();
    const due = db.reminders.filter((r) => r.dueAt <= now);
    if (!due.length) return;
    db.reminders = db.reminders.filter((r) => r.dueAt > now);
    saveDb();
    for (const r of due) {
      sendMessage(r.chatId, `⏰ NHẮC VIỆC: ${r.text}`).catch(() => {});
    }
  }, 5000);

  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        bot: 'zalo-superbot-v3',
        users: Object.keys(db.users).length,
        reminders: db.reminders.length,
        uptimeSec: Math.round(process.uptime()),
      }));
      return;
    }
    if (req.method === 'GET' && req.url && req.url.startsWith('/media/')) {
      const filename = req.url.slice('/media/'.length).split('?')[0];
      const item = mediaCache.get(filename);
      if (!item || item.expiresAt <= Date.now()) {
        mediaCache.delete(filename);
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': item.mime,
        'Content-Length': item.buffer.length,
        'Cache-Control': 'public, max-age=180',
      });
      res.end(item.buffer);
      return;
    }
    if (req.method === 'POST' && req.url === '/webhook') {
      if (WEBHOOK_SECRET && String(req.headers['x-bot-api-secret-token'] || '') !== WEBHOOK_SECRET) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end('{"error":"Forbidden"}');
        return;
      }
      const chunks = [];
      let size = 0;
      req.on('data', (c) => { size += c.length; if (size <= 1024 * 1024) chunks.push(c); });
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          handleEvent(payload?.result || payload).catch((e) => console.error('handleEvent loi:', e.message));
        } catch (e) {
          console.error('Webhook JSON loi:', e.message);
        }
      });
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  async function registerWebhook() {
    for (let i = 1; i <= 3; i++) {
      try {
        const res = await httpReq('POST', `${API}/setWebhook`, { url: WEBHOOK_URL, secret_token: WEBHOOK_SECRET }, {}, 15000);
        if (res.ok && res.data?.ok) {
          console.log('Dang ky Webhook thanh cong:', WEBHOOK_URL);
          return;
        }
        console.error(`setWebhook lan ${i} that bai:`, res.status, res.raw);
      } catch (e) {
        console.error(`setWebhook lan ${i} loi:`, e.message);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  server.listen(WEBHOOK_PORT, '127.0.0.1', () => {
    const adminCount = (process.env.ADMIN_CHAT_IDS || '').split(',').filter((s) => s.trim()).length;
    console.log(`Zalo Super Bot v3 dang nghe tai 127.0.0.1:${WEBHOOK_PORT}`);
    console.log(`Du lieu: ${Object.keys(db.users).length} nguoi choi | ${db.reminders.length} lich nhac | Admin: ${adminCount} | Gemini: ${GEMINI_KEY ? 'OK' : 'OFF'}`);
    registerWebhook();
    startWatchdog(defaultCtx);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { handleEvent, parseCommand, stripLeadingMention };

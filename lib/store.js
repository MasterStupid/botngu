'use strict';

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data.json');
const DATA_BAK = `${DATA_FILE}.bak`;
const VN_OFFSET_MS = 7 * 3600 * 1000;

function createDefaultDb() {
  return {
    users: {},
    notes: {},
    todos: {},
    reminders: [],
    polls: {},
    blackjack: {},
    finance: {},
    banks: {},
    proposals: {},
    pvpChallenges: {},
    wordChains: {},
    counting: {},
    monitor: { enabled: true, autoHeal: true, intervalMin: 3 },
  };
}

function tryReadJson(file) {
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, 'utf8');
  if (!raw.trim()) return null;
  return JSON.parse(raw);
}

function loadDb() {
  try {
    const primary = tryReadJson(DATA_FILE);
    if (primary) return { ...createDefaultDb(), ...primary };
  } catch (err) {
    console.error('loadDb primary loi, thu phuc hoi tu .bak:', err.message);
  }
  try {
    const backup = tryReadJson(DATA_BAK);
    if (backup) {
      console.log('Da phuc hoi du lieu tu data.json.bak!');
      return { ...createDefaultDb(), ...backup };
    }
  } catch (err) {
    console.error('loadDb backup loi:', err.message);
  }
  return createDefaultDb();
}

const db = loadDb();

function saveDb() {
  try {
    const payload = JSON.stringify(db, null, 2);
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, payload, 'utf8');
    if (fs.existsSync(DATA_FILE)) {
      try { fs.copyFileSync(DATA_FILE, DATA_BAK); } catch {}
    }
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
    } catch (e2) {
      console.error('saveDb loi:', e2.message);
    }
  }
}

function getVnDayKey(ts = Date.now()) {
  const d = new Date(ts + VN_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function msUntilVnMidnight(ts = Date.now()) {
  const vnNow = ts + VN_OFFSET_MS;
  const dayMs = 24 * 3600 * 1000;
  const nextMidnightVn = (Math.floor(vnNow / dayMs) + 1) * dayMs;
  return Math.max(0, nextMidnightVn - vnNow);
}

function formatDuration(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (d) parts.push(`${d} ngày`);
  if (h) parts.push(`${h} giờ`);
  if (m) parts.push(`${m} phút`);
  if (s && !h && !d) parts.push(`${s} giây`);
  return parts.join(' ') || '1 giây';
}

function formatVnClock(ts) {
  const d = new Date(ts + VN_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} (${dd}/${mo})`;
}

function fmtNum(n) {
  return Math.floor(Number(n) || 0).toLocaleString('en-US');
}

function xpForLevel(level) {
  return level * level * 35;
}

function calcLevel(xp) {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 35)) + 1;
}

function progressBar(current, total, width = 10) {
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 1;
  const filled = Math.round(ratio * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled) + ` ${Math.round(ratio * 100)}%`;
}

function getUser(id, displayName = '') {
  const key = String(id);
  let isNew = false;
  if (!db.users[key]) {
    isNew = true;
    db.users[key] = {
      id: key,
      name: displayName || `User-${key.slice(-6)}`,
      customName: false,
      welcomed: false,
      aiChatMode: false,
      xp: 0,
      level: 1,
      coins: 200,
      bank: 0,
      bankBonus: 0,
      msgs: 0,
      streak: 0,
      lastDailyDay: '',
      lastDailyTs: 0,
      cfStreak: 0,
      bestCfStreak: 0,
      vip: false,
      inv: { lootbox: 1 }, // Quà tân thủ: 1 Hòm Quà miễn phí!
      zoo: {},
      buffs: {
        luckyUses: 0,
        huntGemUses: 0,
        gems: {},
      },
      quests: null,
      cooldowns: {},
    };
  }
  const u = db.users[key];
  if (!u.id) u.id = key;
  if (!u.name) u.name = displayName || `User-${key.slice(-6)}`;
  if (!u.customName && displayName && displayName.trim() && displayName !== u.name) {
    u.name = displayName.trim();
  }
  if (typeof u.xp !== 'number' || !Number.isFinite(u.xp)) u.xp = 0;
  if (typeof u.level !== 'number' || u.level < 1) u.level = calcLevel(u.xp);
  if (typeof u.coins !== 'number' || !Number.isFinite(u.coins)) u.coins = 0;
  if (typeof u.bank !== 'number' || !Number.isFinite(u.bank)) u.bank = 0;
  if (typeof u.bankBonus !== 'number' || !Number.isFinite(u.bankBonus)) u.bankBonus = 0;
  if (typeof u.msgs !== 'number') u.msgs = 0;
  if (typeof u.streak !== 'number') u.streak = 0;
  if (typeof u.lastDailyDay !== 'string') u.lastDailyDay = '';
  if (typeof u.cfStreak !== 'number') u.cfStreak = 0;
  if (typeof u.bestCfStreak !== 'number') u.bestCfStreak = 0;
  if (!u.inv || typeof u.inv !== 'object') u.inv = {};
  if (!u.zoo || typeof u.zoo !== 'object') u.zoo = {};
  if (!u.buffs || typeof u.buffs !== 'object') u.buffs = { luckyUses: 0, huntGemUses: 0, gems: {} };
  if (!u.buffs.gems || typeof u.buffs.gems !== 'object') u.buffs.gems = {};
  if (typeof u.buffs.luckyUses !== 'number') u.buffs.luckyUses = 0;
  if (typeof u.buffs.huntGemUses !== 'number') u.buffs.huntGemUses = 0;
  if (!u.cooldowns || typeof u.cooldowns !== 'object') u.cooldowns = {};
  if (typeof u.aiChatMode !== 'boolean') u.aiChatMode = false;
  u._justCreated = isNew;
  return u;
}

function getBankLimit(user) {
  return 2000 + user.level * 1000 + (user.bankBonus || 0);
}

function checkCooldown(user, key, durationMs) {
  const last = user.cooldowns[key] || 0;
  const remain = durationMs - (Date.now() - last);
  if (remain > 0) return remain;
  return 0;
}

function setCooldown(user, key) {
  user.cooldowns[key] = Date.now();
}

/**
 * Award XP safely and return level-up notification if user leveled up.
 */
function awardXp(user, amount) {
  if (!amount || amount <= 0) return '';
  user.xp += amount;
  const newLevel = calcLevel(user.xp);
  if (newLevel > user.level) {
    user.level = newLevel;
    const bonus = newLevel * 75;
    user.coins += bonus;
    return `🎉 LÊN CẤP! ${user.vip ? '👑 ' : ''}${user.name} đạt Level ${newLevel} (+${fmtNum(bonus)} xu & +1,000 hạn mức Ngân hàng)!`;
  }
  return '';
}

/**
 * Parse natural Vietnamese + OwO/Dank Memer amounts:
 *   "all", "max", "het", "tatca", "half", "nua", "50%", "1.5k", "35nghin", "2tr", "1.5m", "500đ", "1,000"
 */
function parseAmount(raw, available, { maxCap = Infinity, defaultVal = null } = {}) {
  if (!raw || !String(raw).trim()) return defaultVal;
  const s = String(raw)
    .trim()
    .toLowerCase()
    .replace(/[,_đ₫]/g, '')
    .replace(/nghìn|nghin|ngàn|ngan/g, 'k')
    .replace(/triệu|trieu|tr/g, 'm')
    .replace(/tỷ|ty/g, 'b');
  const avail = Math.max(0, Math.floor(available || 0));

  if (['all', 'max', 'het', 'hết', 'tatca', 'tấtcả', 'full'].includes(s)) {
    return Math.min(avail, maxCap);
  }
  if (['half', 'nua', 'nửa', '1/2'].includes(s)) {
    return Math.min(Math.floor(avail / 2), maxCap);
  }
  const pct = s.match(/^(\d+(?:\.\d+)?)%$/);
  if (pct) {
    const p = Number(pct[1]);
    if (!Number.isFinite(p) || p <= 0 || p > 100) return null;
    return Math.min(Math.floor((avail * p) / 100), maxCap);
  }
  const suf = s.match(/^(\d+(?:\.\d+)?)(k|m|b|t)?$/);
  if (suf) {
    let val = Number(suf[1]);
    if (suf[2] === 'k') val *= 1e3;
    else if (suf[2] === 'm') val *= 1e6;
    else if (suf[2] === 'b') val *= 1e9;
    else if (suf[2] === 't') val *= 1e12;
    val = Math.floor(val);
    if (!Number.isFinite(val) || val <= 0) return null;
    return Math.min(val, maxCap);
  }
  return null;
}

/**
 * Parse flexible Vietnamese duration or VN clock time:
 * - Relative: "30s", "15", "15p", "15m", "2h", "1h30p", "1h30", "1d", "2ngay"
 * - Absolute VN clock: "21:30", "07:05", "8h15", "20h" -> next occurrence in UTC+7!
 */
function parseReminderTime(token, now = Date.now()) {
  const s = String(token || '').trim().toLowerCase();
  if (!s) return null;

  // 1. Giờ đồng hồ cụ thể: 21:30 hoặc 7:05
  const clock = s.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) {
    const hh = parseInt(clock[1], 10);
    const mm = parseInt(clock[2], 10);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const vnNow = new Date(now + VN_OFFSET_MS);
      const targetVn = Date.UTC(
        vnNow.getUTCFullYear(),
        vnNow.getUTCMonth(),
        vnNow.getUTCDate(),
        hh,
        mm,
        0
      );
      let dueAt = targetVn - VN_OFFSET_MS;
      if (dueAt <= now + 5000) dueAt += 24 * 3600 * 1000; // Nếu đã qua giờ hôm nay -> ngày mai
      return { dueAt, ms: dueAt - now, isClock: true };
    }
    return null;
  }

  // 2. Kết hợp giờ + phút: 1h30p, 2h15m, 1h30
  const combo = s.match(/^(\d+)h(\d{1,2})(?:m|p|phut|phút)?$/);
  if (combo) {
    const h = parseInt(combo[1], 10);
    const m = parseInt(combo[2], 10);
    if (h >= 0 && m >= 0 && (h > 0 || m > 0)) {
      const ms = (h * 60 + m) * 60 * 1000;
      return { dueAt: now + ms, ms, isClock: false };
    }
  }

  // 3. Thời lượng đơn: 30s, 15, 15p, 2h, 1d, 2ngay
  const norm = s
    .replace(/giây|giay/g, 's')
    .replace(/phút|phut/g, 'm')
    .replace(/tiếng|tieng|giờ|gio/g, 'h')
    .replace(/ngày|ngay/g, 'd');
  const simple = norm.match(/^(\d+(?:\.\d+)?)(s|m|p|h|d)?$/);
  if (!simple) return null;
  const n = Number(simple[1]);
  const unit = simple[2] || 'm';
  if (!Number.isFinite(n) || n <= 0) return null;
  let ms = n * 60 * 1000;
  if (unit === 's') ms = n * 1000;
  else if (unit === 'h') ms = n * 3600 * 1000;
  else if (unit === 'd') ms = n * 24 * 3600 * 1000;
  ms = Math.round(ms);
  return { dueAt: now + ms, ms, isClock: false };
}

function foldVi(str) {
  return String(str || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function findUserByQuery(query, excludeId = '') {
  const q = String(query || '').trim().replace(/^@+/, '').toLowerCase();
  if (!q) return null;
  const qFold = foldVi(q);
  const all = Object.values(db.users).filter((u) => u.id !== excludeId);
  return (
    all.find((u) => u.id.toLowerCase() === q) ||
    all.find((u) => u.id.toLowerCase().endsWith(q)) ||
    all.find((u) => u.name.toLowerCase() === q) ||
    all.find((u) => foldVi(u.name) === qFold) ||
    all.find((u) => u.name.toLowerCase().includes(q)) ||
    all.find((u) => foldVi(u.name).includes(qFold)) ||
    null
  );
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function suggestCommands(inputCmd, allCommands, maxResults = 3) {
  const clean = String(inputCmd || '').replace(/^\//, '').toLowerCase();
  if (!clean || clean.length < 2) return [];
  const scored = [];
  for (const cmd of allCommands) {
    const bare = cmd.replace(/^\//, '');
    const dist = levenshtein(clean, bare);
    const maxDist = bare.length <= 3 ? 1 : 2;
    if (dist <= maxDist || bare.startsWith(clean)) {
      scored.push({ cmd, dist: bare.startsWith(clean) ? 0.5 : dist });
    }
  }
  return scored
    .sort((a, b) => a.dist - b.dist || a.cmd.length - b.cmd.length)
    .slice(0, maxResults)
    .map((x) => x.cmd);
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

module.exports = {
  db,
  saveDb,
  getUser,
  getBankLimit,
  getVnDayKey,
  msUntilVnMidnight,
  formatDuration,
  formatVnClock,
  fmtNum,
  xpForLevel,
  calcLevel,
  progressBar,
  checkCooldown,
  setCooldown,
  awardXp,
  parseAmount,
  parseReminderTime,
  findUserByQuery,
  suggestCommands,
  randInt,
  pickRandom,
};

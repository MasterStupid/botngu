'use strict';

const {
  db,
  saveDb,
  fmtNum,
  parseAmount,
  randInt,
  pickRandom,
} = require('./store');
const { trackQuest } = require('./quests');

const MAX_BET_CF = 500000;
const MAX_BET_SLOT = 250000;
const MAX_BET_BJ = 250000;

const EIGHT_BALL = [
  'Chắc chắn 100%!',
  'Khả năng cực kỳ cao luôn.',
  'Triển ngay đi, đừng chần chừ!',
  'Vũ trụ gật đầu cái rụp ✨',
  'Hơi hên xui, cân nhắc thêm nhé.',
  'Hỏi lại sau vài phút nữa đi.',
  'Có vẻ khó đấy bạn ơi...',
  'Đừng nên làm hôm nay!',
  'Không có cửa đâu 😅',
  'Tỉ lệ thành công: 99.9%!',
];

function parseCoinSide(token) {
  const s = String(token || '').trim().toLowerCase();
  if (['h', 'head', 'heads', 'n', 'ngua', 'ngửa'].includes(s)) return 'heads';
  if (['t', 'tail', 'tails', 's', 'sap', 'sấp'].includes(s)) return 'tails';
  return null;
}

// ── Blackjack Helpers ──
const SUITS = ['♠️', '♥️', '♦️', '♣️'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function drawCard() {
  return { rank: pickRandom(RANKS), suit: pickRandom(SUITS) };
}

function handValue(cards) {
  let sum = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 'A') {
      sum += 11;
      aces += 1;
    } else if (['J', 'Q', 'K'].includes(c.rank)) {
      sum += 10;
    } else {
      sum += Number(c.rank);
    }
  }
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }
  return sum;
}

function fmtHand(cards, hideSecond = false) {
  if (hideSecond && cards.length >= 2) {
    return `${cards[0].rank}${cards[0].suit} [🂠 ?]`;
  }
  return cards.map((c) => `${c.rank}${c.suit}`).join(' ');
}

function finishBlackjack(user, game, doubled = false) {
  const pVal = handValue(game.player);
  let dVal = handValue(game.dealer);
  while (pVal <= 21 && dVal < 17) {
    game.dealer.push(drawCard());
    dVal = handValue(game.dealer);
  }
  delete db.blackjack[user.id];

  let verdict = '';
  let payout = 0;
  if (pVal > 21) {
    verdict = `💥 QUẮC (${pVal} điểm)! Bạn thua -${fmtNum(game.bet)} xu.`;
  } else if (dVal > 21) {
    payout = game.bet * 2;
    verdict = `🎉 Nhà cái quắc (${dVal} điểm)! Bạn thắng +${fmtNum(game.bet)} xu!`;
  } else if (pVal > dVal) {
    payout = game.bet * 2;
    verdict = `✅ Bạn thắng (${pVal} > ${dVal})! Nhận +${fmtNum(game.bet)} xu!`;
  } else if (pVal < dVal) {
    verdict = `❌ Nhà cái thắng (${dVal} > ${pVal}). Bạn thua -${fmtNum(game.bet)} xu.`;
  } else {
    payout = game.bet;
    verdict = `🤝 HÒA (${pVal} điểm)! Hoàn lại ${fmtNum(game.bet)} xu.`;
  }

  user.coins += payout;
  const qMsg = trackQuest(user, 'gamble', 1);
  saveDb();

  return [
    `🃏 BLACKJACK${doubled ? ' (GẤP ĐÔI)' : ''} — KẾT QUẢ`,
    `• Bài bạn (${pVal}): ${fmtHand(game.player)}`,
    `• Nhà cái (${dVal}): ${fmtHand(game.dealer)}`,
    verdict,
    `💰 Ví còn: ${fmtNum(user.coins)} xu`,
  ].join('\n') + qMsg;
}

function handleGames(cmd, arg, user) {
  // ── 1. /cf chuẩn OwO Bot (tự nhận Ngửa, /cf all, /cf all s, /cf s 500...) ──
  if (cmd === '/cf' || cmd === '/coinflip') {
    const tokens = arg.split(/\s+/).filter(Boolean);
    let side = 'heads'; // OwO mặc định luôn là Ngửa (heads)
    let betToken = '';

    if (tokens.length === 1) {
      const maybeSide = parseCoinSide(tokens[0]);
      if (maybeSide) {
        side = maybeSide;
        betToken = '10';
      } else {
        betToken = tokens[0];
      }
    } else if (tokens.length >= 2) {
      const s0 = parseCoinSide(tokens[0]);
      const s1 = parseCoinSide(tokens[1]);
      if (s0 && !s1) {
        side = s0;
        betToken = tokens[1];
      } else if (s1) {
        betToken = tokens[0];
        side = s1;
      } else {
        return 'Cách dùng chuẩn OwO:\n• /cf all (all-in mặt Ngửa)\n• /cf all s (all-in mặt Sấp)\n• /cf 500 hoặc /cf 500 n | /cf 50% s';
      }
    } else {
      betToken = '10';
    }

    if (user.coins <= 0) {
      return user.bank > 0
        ? `💸 Ví hết xu rồi! Bạn còn ${fmtNum(user.bank)} xu trong ngân hàng — gõ /with all để rút ra nhé.`
        : '💸 Ví bạn hết sạch xu rồi! Dùng /daily, /work hoặc /beg để kiếm xu ngay.';
    }

    const isAllIn = ['all', 'max', 'het', 'hết', 'tatca', 'tấtcả', 'full'].includes(betToken.toLowerCase());
    const bet = parseAmount(betToken, user.coins, { maxCap: MAX_BET_CF, defaultVal: 10 });
    if (!bet || bet <= 0) {
      return '❌ Số xu cược không hợp lệ (ví dụ: /cf 100, /cf 5k, /cf half, /cf all).';
    }
    if (bet > user.coins) {
      return `❌ Bạn chỉ có ${fmtNum(user.coins)} xu trong ví!`;
    }

    let winRate = 0.50;
    let luckyUsed = false;
    if (user.buffs.luckyUses > 0) {
      user.buffs.luckyUses -= 1;
      winRate = 0.55;
      luckyUsed = true;
    }

    const win = Math.random() < winRate;
    const resultSide = win ? side : side === 'heads' ? 'tails' : 'heads';
    const sideLabel = side === 'heads' ? 'Ngửa (Heads)' : 'Sấp (Tails)';
    const resLabel = resultSide === 'heads' ? 'Ngửa (Heads)' : 'Sấp (Tails)';

    if (win) {
      user.coins += bet;
      user.cfStreak = (user.cfStreak || 0) + 1;
      if (user.cfStreak > (user.bestCfStreak || 0)) user.bestCfStreak = user.cfStreak;
    } else {
      user.coins -= bet;
      user.cfStreak = 0;
    }
    const qMsg = trackQuest(user, 'gamble', 1);
    saveDb();

    const capNote = isAllIn && user.coins + bet > MAX_BET_CF ? ` (trần cược ${fmtNum(MAX_BET_CF)})` : '';
    const streakLine = win && user.cfStreak >= 2 ? `\n🔥 Chuỗi thắng liên tiếp: ${user.cfStreak} (kỷ lục: ${user.bestCfStreak})` : '';
    const luckyLine = luckyUsed ? `\n🍀 Đã dùng Cỏ 4 Lá (+5% may mắn, còn ${user.buffs.luckyUses} lượt)` : '';

    const first = [
      `🪙 ${user.name} tung đồng xu${isAllIn ? ' ALL-IN' : ''}${capNote} — đặt ${fmtNum(bet)} xu vào mặt ${sideLabel}`,
      '💫 Đồng xu đang xoay tít trên không...',
    ].join('\n');

    const second = [
      `🪙 Kết quả: rơi ra mặt ${resLabel}!`,
      win ? `✅ THẮNG LỚN! Nhận +${fmtNum(bet)} xu!` : `❌ THUA RỒI! Mất -${fmtNum(bet)} xu.`,
      `💰 Ví hiện tại: ${fmtNum(user.coins)} xu${streakLine}${luckyLine}`,
    ].join('\n') + qMsg;

    return { first, delayMs: 2000, second };
  }

  // ── 2. /slot (/s) [bet|all|half|k] — 2 tin nhắn (quay hũ 2s rồi báo kết quả) ──
  if (cmd === '/slot' || cmd === '/s') {
    if (user.coins <= 0) {
      return user.bank > 0
        ? `💸 Ví hết xu rồi! Bạn còn ${fmtNum(user.bank)} xu trong ngân hàng — gõ with all để rút ra nhé.`
        : '💸 Ví bạn hết xu rồi! Dùng daily hoặc work trước nhé.';
    }
    const rawBet = (arg || '20').trim().split(/\s+/)[0];
    const isAllIn = ['all', 'max', 'het', 'hết', 'tatca', 'tấtcả', 'full'].includes(rawBet.toLowerCase());
    const bet = parseAmount(rawBet, user.coins, { maxCap: MAX_BET_SLOT, defaultVal: 20 });
    if (!bet || bet <= 0) return 'Cách dùng: s <số xu | all | half | 5k> (mặc định 20 xu)';
    if (bet > user.coins) return `❌ Bạn chỉ có ${fmtNum(user.coins)} xu.`;

    // Trọng số thật: 🍒 🍋 🍇 hay ra nhất, 💎 và 7️⃣ hiếm hơn
    const pool = [
      '🍒', '🍒', '🍒', '🍒',
      '🍋', '🍋', '🍋', '🍋',
      '🍇', '🍇', '🍇',
      '🍉', '🍉', '🍉',
      '🔔', '🔔',
      '💎', '💎',
      '7️⃣',
    ];
    let r = [pickRandom(pool), pickRandom(pool), pickRandom(pool)];
    let luckyUsed = false;
    if (user.buffs.luckyUses > 0) {
      user.buffs.luckyUses -= 1;
      luckyUsed = true;
      // Cỏ 4 lá: nếu trượt hoàn toàn, có 18% cơ hội kéo ô 2 khớp ô 1
      if (r[0] !== r[1] && r[1] !== r[2] && r[0] !== r[2] && Math.random() < 0.18) {
        r[1] = r[0];
      }
    }

    let mult = 0;
    let label = `❌ Trượt rồi! Mất -${fmtNum(bet)} xu.`;
    if (r[0] === r[1] && r[1] === r[2]) {
      if (r[0] === '7️⃣') {
        mult = 10;
        label = `🔥 JACKPOT 777 (x10)! Nổ hũ +${fmtNum(bet * 9)} xu!`;
      } else if (r[0] === '💎') {
        mult = 6;
        label = `💎 KIM CƯƠNG x6! Thắng +${fmtNum(bet * 5)} xu!`;
      } else {
        mult = 4;
        label = `🎰 TRÚNG 3 Ô (x4)! Thắng +${fmtNum(bet * 3)} xu!`;
      }
    } else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) {
      mult = 1.5;
      label = `✨ Trúng 2 ô (x1.5)! Lời +${fmtNum(Math.floor(bet * 0.5))} xu!`;
    }

    const capNote = isAllIn && user.coins > MAX_BET_SLOT ? ` (trần cược ${fmtNum(MAX_BET_SLOT)})` : '';
    const net = mult > 0 ? Math.floor(bet * mult) - bet : -bet;
    user.coins += net;
    const qMsg = trackQuest(user, 'gamble', 1);
    saveDb();

    const first = [
      `🎰 ${user.name} quay hũ${isAllIn ? ' ALL-IN' : ''}${capNote} — đặt ${fmtNum(bet)} xu!`,
      '┌───────────┐',
      '│ 🌀 │ 🌀 │ 🌀 │',
      '└───────────┘',
      '💫 Các cuộn hũ đang quay tít...',
    ].join('\n');

    const second = [
      `🎰 KẾT QUẢ QUAY HŨ (Cược ${fmtNum(bet)} xu)`,
      '┌───────────┐',
      `│ ${r[0]} │ ${r[1]} │ ${r[2]} │`,
      '└───────────┘',
      label,
      `💰 Ví hiện tại: ${fmtNum(user.coins)} xu${luckyUsed ? ` (🍀 còn ${user.buffs.luckyUses} lượt)` : ''}`,
    ].join('\n') + qMsg;

    return { first, delayMs: 2000, second };
  }

  // ── 3. Blackjack (/bj, /hit, /stand, /double) ──
  if (cmd === '/bj' || cmd === '/blackjack') {
    if (db.blackjack[user.id]) {
      const g = db.blackjack[user.id];
      return `🃏 Bạn đang có ván Blackjack dở (cược ${fmtNum(g.bet)} xu)!\n• Bài bạn (${handValue(g.player)}): ${fmtHand(g.player)}\n• Nhà cái: ${fmtHand(g.dealer, true)}\n👉 Nhắn /hit (rút), /stand (dằn) hoặc /double (gấp đôi).`;
    }
    if (user.coins <= 0) return '💸 Ví bạn hết xu rồi!';
    const bet = parseAmount(arg || '50', user.coins, { maxCap: MAX_BET_BJ, defaultVal: 50 });
    if (!bet || bet <= 0) return 'Cách dùng: /bj <số xu | all | half> (vd: /bj 100)';
    if (bet > user.coins) return `❌ Bạn chỉ có ${fmtNum(user.coins)} xu.`;

    user.coins -= bet;
    const player = [drawCard(), drawCard()];
    const dealer = [drawCard(), drawCard()];
    const pVal = handValue(player);
    const dVal = handValue(dealer);

    if (pVal === 21) {
      const bonus = dVal === 21 ? bet : Math.floor(bet * 2.5);
      user.coins += bonus;
      saveDb();
      return [
        `🃏 XÌ DÁCH (BLACKJACK 21)!`,
        `• Bài bạn (21): ${fmtHand(player)}`,
        `• Nhà cái (${dVal}): ${fmtHand(dealer)}`,
        dVal === 21 ? `🤝 Cả hai đều 21! Hoàn lại ${fmtNum(bet)} xu.` : `🎉 Thắng lớn x1.5! Nhận +${fmtNum(Math.floor(bet * 1.5))} xu!`,
        `💰 Ví hiện tại: ${fmtNum(user.coins)} xu`,
      ].join('\n');
    }

    db.blackjack[user.id] = { bet, player, dealer, startedAt: Date.now() };
    saveDb();
    return [
      `🃏 BLACKJACK — Cược ${fmtNum(bet)} xu`,
      `• Bài bạn (${pVal}): ${fmtHand(player)}`,
      `• Nhà cái: ${fmtHand(dealer, true)}`,
      `👉 Gõ nhanh: rut (rút thêm) | dan (dằn bài) | x2 (cược gấp đôi)`,
    ].join('\n');
  }

  if (cmd === '/hit' || cmd === '/rut') {
    const game = db.blackjack[user.id];
    if (!game) return 'Bạn chưa mở ván Blackjack nào. Dùng /bj <xu> để bắt đầu!';
    game.player.push(drawCard());
    const pVal = handValue(game.player);
    if (pVal >= 21) return finishBlackjack(user, game);
    saveDb();
    return [
      `🃏 Bạn vừa rút thêm 1 lá!`,
      `• Bài bạn (${pVal}): ${fmtHand(game.player)}`,
      `• Nhà cái: ${fmtHand(game.dealer, true)}`,
      `👉 Nhắn /hit để rút tiếp hoặc /stand để dằn bài.`,
    ].join('\n');
  }

  if (cmd === '/stand' || cmd === '/dan') {
    const game = db.blackjack[user.id];
    if (!game) return 'Bạn chưa mở ván Blackjack nào. Dùng /bj <xu> để bắt đầu!';
    return finishBlackjack(user, game);
  }

  if (cmd === '/double' || cmd === '/x2') {
    const game = db.blackjack[user.id];
    if (!game) return 'Bạn chưa mở ván Blackjack nào. Dùng /bj <xu> để bắt đầu!';
    if (game.player.length !== 2) return '❌ Chỉ được /double ngay ở lượt đầu tiên (2 lá)!';
    if (user.coins < game.bet) return `❌ Cần thêm ${fmtNum(game.bet)} xu trong ví để gấp đôi.`;
    user.coins -= game.bet;
    game.bet *= 2;
    game.player.push(drawCard());
    return finishBlackjack(user, game, true);
  }

  // ── 4. /dice (tung xúc xắc, đoán số x5, hoặc Tài/Xỉu 3 xúc xắc) ──
  if (cmd === '/dice' || cmd === '/tx') {
    const tokens = arg.split(/\s+/).filter(Boolean);
    if (!tokens.length && cmd === '/dice') {
      return `🎲 Xúc xắc ra số: ${randInt(1, 6)}`;
    }
    if (tokens.length < 2) {
      return 'Cách dùng:\n• /dice (tung vui 1-6)\n• /tx <xu|all> <tai|xiu> (Tài Xỉu 3 xúc xắc)\n• /dice <xu|all> <1-6> (đoán trúng số x5!)';
    }
    const bet = parseAmount(tokens[0], user.coins, { maxCap: MAX_BET_SLOT });
    const guess = tokens[1].toLowerCase();
    if (!bet || bet <= 0 || bet > user.coins) return `❌ Cược không hợp lệ (ví: ${fmtNum(user.coins)} xu).`;

    if (['tai', 'tài', 't', 'xiu', 'xỉu', 'x'].includes(guess)) {
      const pickTai = guess.startsWith('t');
      const d = [randInt(1, 6), randInt(1, 6), randInt(1, 6)];
      const sum = d[0] + d[1] + d[2];
      const triple = d[0] === d[1] && d[1] === d[2];
      const isTai = sum >= 11;
      const win = !triple && (pickTai ? isTai : !isTai);
      user.coins += win ? bet : -bet;
      saveDb();
      return [
        `🎲 TÀI XỈU — Bạn đặt ${fmtNum(bet)} xu vào ${pickTai ? 'TÀI' : 'XỈU'}`,
        `Kết quả: [ ${d.join(' + ')} ] = ${sum} (${triple ? 'BÃO 3 CON!' : isTai ? 'TÀI' : 'XỈU'})`,
        win ? `✅ THẮNG +${fmtNum(bet)} xu!` : `❌ THUA -${fmtNum(bet)} xu.`,
        `💰 Ví hiện tại: ${fmtNum(user.coins)} xu`,
      ].join('\n');
    }

    const num = parseInt(guess, 10);
    if (num >= 1 && num <= 6) {
      const rolled = randInt(1, 6);
      const win = rolled === num;
      const delta = win ? bet * 4 : -bet;
      user.coins += delta;
      saveDb();
      return [
        `🎲 Bạn đoán số ${num} (cược ${fmtNum(bet)} xu) → Xúc xắc ra ${rolled}!`,
        win ? `🎉 TRÚNG ĐỘC ĐẮC x5! Nhận +${fmtNum(bet * 4)} xu!` : `❌ Trượt rồi! Mất -${fmtNum(bet)} xu.`,
        `💰 Ví hiện tại: ${fmtNum(user.coins)} xu`,
      ].join('\n');
    }
    return '❌ Chọn tai, xiu hoặc số từ 1 đến 6.';
  }

  // ── 5. /rps (Oẳn tù tì đấu bot, có cược xu!) ──
  if (cmd === '/rps' || cmd === '/ott') {
    const tokens = arg.split(/\s+/).filter(Boolean);
    const mapChoice = (s) => {
      const v = (s || '').toLowerCase();
      if (['keo', 'kéo', 'k', 'scissors'].includes(v)) return 'keo';
      if (['bua', 'búa', 'b', 'rock'].includes(v)) return 'bua';
      if (['bao', 'paper', 'p'].includes(v)) return 'bao';
      return null;
    };
    const choice = mapChoice(tokens[0]);
    if (!choice) return 'Cách dùng: /rps <keo|bua|bao> [số xu | all] (vd: /rps bua 100)';
    let bet = 0;
    if (tokens[1]) {
      bet = parseAmount(tokens[1], user.coins, { maxCap: MAX_BET_SLOT }) || 0;
      if (bet <= 0 || bet > user.coins) return `❌ Số xu cược không hợp lệ (ví: ${fmtNum(user.coins)} xu).`;
    }
    const labels = { keo: '✌️ Kéo', bua: '✊ Búa', bao: '✋ Bao' };
    const botChoice = pickRandom(['keo', 'bua', 'bao']);
    let outcome = 'draw';
    if (
      (choice === 'keo' && botChoice === 'bao') ||
      (choice === 'bua' && botChoice === 'keo') ||
      (choice === 'bao' && botChoice === 'bua')
    ) {
      outcome = 'win';
    } else if (choice !== botChoice) {
      outcome = 'lose';
    }

    let msg = `Bạn: ${labels[choice]} vs Bot: ${labels[botChoice]}\n`;
    if (outcome === 'draw') {
      msg += '🤝 HÒA!' + (bet ? ` (Hoàn lại ${fmtNum(bet)} xu)` : '');
    } else if (outcome === 'win') {
      if (bet) { user.coins += bet; saveDb(); }
      msg += '✅ BẠN THẮNG!' + (bet ? ` (+${fmtNum(bet)} xu | Ví: ${fmtNum(user.coins)} xu)` : '');
    } else {
      if (bet) { user.coins -= bet; saveDb(); }
      msg += '❌ BẠN THUA!' + (bet ? ` (-${fmtNum(bet)} xu | Ví: ${fmtNum(user.coins)} xu)` : '');
    }
    return msg;
  }

  if (cmd === '/8ball') {
    if (!arg) return 'Cách dùng: /8ball <câu hỏi> (vd: /8ball Hôm nay có trúng đậm không?)';
    return `🎱 Hỏi: ${arg}\n👉 ${pickRandom(EIGHT_BALL)}`;
  }

  if (cmd === '/pick' || cmd === '/choose') {
    const items = arg.split('|').map((s) => s.trim()).filter(Boolean);
    if (items.length < 2) return 'Cách dùng: /pick Phở | Bún bò | Cơm tấm';
    return `🎯 Bot chọn: ${pickRandom(items)}`;
  }

  return null;
}

module.exports = { handleGames };

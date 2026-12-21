'use strict';

const { fmtNum } = require('./store');
const { isAdmin } = require('./vps_ops');

const SOTAY_URL = (process.env.SOTAY_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

const RSS_FEEDS = {
  moi:       { label: 'Tin mới nhất',  url: 'https://vnexpress.net/rss/tin-moi-nhat.rss' },
  congnghe:  { label: 'Công nghệ',     url: 'https://vnexpress.net/rss/so-hoa.rss' },
  kinhdoanh: { label: 'Kinh doanh',    url: 'https://vnexpress.net/rss/kinh-doanh.rss' },
  thegioi:   { label: 'Thế giới',      url: 'https://vnexpress.net/rss/the-gioi.rss' },
  thethao:   { label: 'Thể thao',      url: 'https://vnexpress.net/rss/the-thao.rss' },
  giaoduc:   { label: 'Giáo dục',      url: 'https://vnexpress.net/rss/giao-duc.rss' },
};

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function parseRssItems(xml, limit = 5) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) && items.length < limit) {
    const block = m[1];
    const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
    const link = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1]);
    if (title) items.push({ title, link });
  }
  return items;
}

async function loginSoTay(ctx) {
  const password = process.env.SOTAY_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || '';
  if (!password) return { ok: false, error: 'Chưa tìm thấy mật khẩu Sổ Tay (đặt SOTAY_ADMIN_PASSWORD trong ~/zalo-bot2/.env).' };
  const res = await ctx.httpReq('POST', `${SOTAY_URL}/api/auth/login`, { password }, {}, 8000);
  if (!res.ok) {
    return { ok: false, error: `Đăng nhập Sổ Tay thất bại (${res.status}). Nếu bạn đã đổi mật khẩu trên web /admin, hãy thêm SOTAY_ADMIN_PASSWORD=<mật khẩu mới> vào ~/zalo-bot2/.env.` };
  }
  const setCookie = res.headers?.['set-cookie'];
  const rawCookie = Array.isArray(setCookie) ? setCookie[0] : setCookie || '';
  const cookiePair = rawCookie.split(';')[0];
  if (!cookiePair) return { ok: false, error: 'Không nhận được phiên đăng nhập từ Sổ Tay.' };
  return { ok: true, cookie: cookiePair };
}

async function handleLiveAndBlog(cmd, arg, user, chatId, ctx) {
  // ── 1. /tygia [số tiền] <mã tiền> [sang mã] ──
  if (cmd === '/tygia' || cmd === '/fx' || cmd === '/rate') {
    const parts = arg.toUpperCase().split(/\s+/).filter(Boolean);
    let amount = 1;
    let from = 'USD';
    let to = 'VND';

    if (parts.length === 1) {
      if (/^\d/.test(parts[0])) amount = Number(parts[0]) || 1;
      else from = parts[0];
    } else if (parts.length === 2) {
      if (/^\d/.test(parts[0])) {
        amount = Number(parts[0].replace(/,/g, '')) || 1;
        from = parts[1];
      } else {
        from = parts[0];
        to = parts[1];
      }
    } else if (parts.length >= 3) {
      amount = Number(parts[0].replace(/,/g, '')) || 1;
      from = parts[1];
      to = parts[2];
    }

    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
      await ctx.sendMessage(chatId, 'Cách dùng: /tygia 100 USD | /tygia 10000 JPY | /tygia 50 EUR VND');
      return true;
    }

    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', `https://open.er-api.com/v6/latest/${from}`, null, {}, 10000);
      const rate = res.data?.rates?.[to];
      if (!rate) {
        await ctx.sendMessage(chatId, `❌ Không tìm thấy tỷ giá ${from} → ${to}.`);
        return true;
      }
      const converted = amount * rate;
      const fmtOut = converted >= 100 ? fmtNum(Math.round(converted)) : converted.toFixed(4);
      const fmtRate = rate >= 100 ? fmtNum(Math.round(rate)) : rate.toFixed(4);
      await ctx.sendMessage(
        chatId,
        `💱 TỶ GIÁ TIỀN TỆ\n• ${amount.toLocaleString('en-US')} ${from} = ${fmtOut} ${to}\n• Tỷ giá: 1 ${from} = ${fmtRate} ${to}`
      );
    } catch {
      await ctx.sendMessage(chatId, '❌ Lỗi mạng khi tra tỷ giá.');
    }
    return true;
  }

  // ── 2. /crypto [mã_coin] (Binance Realtime) ──
  if (cmd === '/crypto' || cmd === '/coin') {
    await ctx.sendTyping(chatId);
    const coin = arg.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const list = coin ? [coin] : ['BTC', 'ETH', 'SOL', 'BNB'];
    try {
      const lines = ['📈 GIÁ CRYPTO (Binance USDT):'];
      for (const sym of list) {
        const pair = sym.endsWith('USDT') ? sym : `${sym}USDT`;
        const res = await ctx.httpReq('GET', `https://api.binance.com/api/v3/ticker/24hr?symbol=${pair}`, null, {}, 8000);
        if (!res.ok || !res.data?.lastPrice) {
          lines.push(`• ${sym}: Không tìm thấy cặp ${pair}`);
          continue;
        }
        const price = Number(res.data.lastPrice);
        const pct = Number(res.data.priceChangePercent);
        const icon = pct >= 0 ? '🟢' : '🔴';
        const priceStr = price >= 10 ? price.toLocaleString('en-US', { maximumFractionDigits: 2 }) : price.toPrecision(4);
        lines.push(`${icon} ${sym}: $${priceStr} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% / 24h)`);
      }
      await ctx.sendMessage(chatId, lines.join('\n'));
    } catch {
      await ctx.sendMessage(chatId, '❌ Không lấy được giá crypto lúc này.');
    }
    return true;
  }

  // ── 3. /wiki <từ_khóa> (Wikipedia tiếng Việt) ──
  if (cmd === '/wiki') {
    if (!arg) {
      await ctx.sendMessage(chatId, 'Cách dùng: /wiki <từ khóa> (vd: /wiki Hải Phòng)');
      return true;
    }
    await ctx.sendTyping(chatId);
    try {
      let title = arg.trim();
      let res = await ctx.httpReq(
        'GET',
        `https://vi.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
        null,
        { 'User-Agent': 'ZaloSuperBot/2.0' },
        10000
      );
      if (!res.ok || res.data?.type === 'disambiguation' || !res.data?.extract) {
        const search = await ctx.httpReq(
          'GET',
          `https://vi.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(title)}&limit=1&format=json`,
          null,
          { 'User-Agent': 'ZaloSuperBot/2.0' },
          10000
        );
        const foundTitle = Array.isArray(search.data?.[1]) ? search.data[1][0] : '';
        if (foundTitle) {
          res = await ctx.httpReq(
            'GET',
            `https://vi.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(foundTitle)}`,
            null,
            { 'User-Agent': 'ZaloSuperBot/2.0' },
            10000
          );
        }
      }
      if (!res.ok || !res.data?.extract) {
        await ctx.sendMessage(chatId, `❌ Không tìm thấy bài Wikipedia cho "${arg}".`);
        return true;
      }
      const extract = res.data.extract.slice(0, 900);
      const pageUrl = res.data.content_urls?.desktop?.page || '';
      await ctx.sendMessage(chatId, `📚 WIKIPEDIA: ${res.data.title}\n\n${extract}${pageUrl ? `\n\n🔗 ${pageUrl}` : ''}`);
    } catch {
      await ctx.sendMessage(chatId, '❌ Lỗi mạng khi tra Wikipedia.');
    }
    return true;
  }

  // ── 4. /tin [congnghe | kinhdoanh | thegioi | thethao | giaoduc] ──
  if (cmd === '/tin' || cmd === '/news') {
    const key = (arg || 'moi').trim().toLowerCase();
    const feed = RSS_FEEDS[key] || RSS_FEEDS.moi;
    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', feed.url, null, { 'User-Agent': 'ZaloSuperBot/2.0' }, 10000);
      const items = parseRssItems(res.raw, 5);
      if (!items.length) {
        await ctx.sendMessage(chatId, '❌ Chưa tải được bản tin lúc này.');
        return true;
      }
      const lines = items.map((it, i) => `${i + 1}. ${it.title}\n   ${it.link}`);
      await ctx.sendMessage(
        chatId,
        `📰 VNEXPRESS — ${feed.label.toUpperCase()}\n\n${lines.join('\n\n')}\n\n👉 Chủ đề khác: /tin congnghe | /tin kinhdoanh | /tin thethao | /tin thegioi | /tin giaoduc`
      );
    } catch {
      await ctx.sendMessage(chatId, '❌ Lỗi mạng khi đọc tin tức.');
    }
    return true;
  }

  // ── 5. /posts (Xem bài mới trên Blog Sổ Tay Nhiều Kỳ) ──
  if (cmd === '/posts' || cmd === '/blog') {
    await ctx.sendTyping(chatId);
    try {
      const res = await ctx.httpReq('GET', `${SOTAY_URL}/api/home`, null, {}, 8000);
      if (!res.ok || !res.data) {
        await ctx.sendMessage(chatId, '❌ Không kết nối được Sổ Tay Nhiều Kỳ (127.0.0.1:3000).');
        return true;
      }
      const series = res.data.series || [];
      const recent = (res.data.recentParts || []).slice(0, 5);
      const lines = ['📖 BLOG SỔ TAY NHIỀU KỲ'];
      if (series.length) {
        lines.push('', '📚 Các chuỗi bài:');
        series.slice(0, 8).forEach((s, i) => {
          lines.push(`  ${i + 1}. ${s.title} (${s.partCount || 0} ${s.partLabel || 'Phần'})`);
        });
      }
      if (recent.length) {
        lines.push('', '🆕 Bài viết mới nhất:');
        recent.forEach((p, i) => {
          lines.push(`  ${i + 1}. [${p.seriesTitle}] ${p.partLabel || 'Phần'} ${p.order}: ${p.title}`);
        });
      }
      lines.push('', '👉 Đăng bài từ Zalo (Admin): /post Tiêu đề | Nội dung hoặc /draft Tiêu đề | Nội dung');
      await ctx.sendMessage(chatId, lines.join('\n'));
    } catch {
      await ctx.sendMessage(chatId, '❌ Blog Sổ Tay đang không chạy (thử /restart sotay).');
    }
    return true;
  }

  // ── 6. /post & /draft (Đăng bài trực tiếp lên Sổ Tay Nhiều Kỳ — chỉ Admin) ──
  if (cmd === '/post' || cmd === '/draft') {
    if (!isAdmin(chatId, user.id)) {
      await ctx.sendMessage(chatId, '⛔ Chỉ chủ blog (ADMIN_CHAT_IDS) mới được đăng bài từ Zalo.');
      return true;
    }
    const parts = arg.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) {
      await ctx.sendMessage(
        chatId,
        'Cách dùng:\n• /post Tiêu đề bài | Nội dung bài viết\n• /post <số chuỗi> | Tiêu đề bài | Nội dung\n• /draft Tiêu đề | Nội dung (lưu bản nháp)\n(Xem số chuỗi ở /posts)'
      );
      return true;
    }

    let seriesIdx = 0;
    let title = '';
    let content = '';
    if (parts.length >= 3 && /^\d+$/.test(parts[0])) {
      seriesIdx = Math.max(0, parseInt(parts[0], 10) - 1);
      title = parts[1];
      content = parts.slice(2).join(' | ');
    } else {
      title = parts[0];
      content = parts.slice(1).join(' | ');
    }

    await ctx.sendTyping(chatId);
    const auth = await loginSoTay(ctx);
    if (!auth.ok) {
      await ctx.sendMessage(chatId, `❌ ${auth.error}`);
      return true;
    }

    const overview = await ctx.httpReq('GET', `${SOTAY_URL}/api/admin/overview`, null, { Cookie: auth.cookie }, 8000);
    const allSeries = overview.data?.series || [];
    if (!allSeries.length) {
      await ctx.sendMessage(chatId, '❌ Blog chưa có chuỗi bài nào! Hãy tạo ít nhất 1 chuỗi bài trong /admin trước.');
      return true;
    }
    const targetSeries = allSeries[seriesIdx] || allSeries[0];
    const status = cmd === '/draft' ? 'draft' : 'published';
    const created = await ctx.httpReq(
      'POST',
      `${SOTAY_URL}/api/admin/parts`,
      { seriesId: targetSeries.id, title, content, status },
      { Cookie: auth.cookie },
      10000
    );
    if (!created.ok) {
      await ctx.sendMessage(chatId, `❌ Đăng bài thất bại (${created.status}): ${created.data?.error || created.raw}`);
      return true;
    }
    const p = created.data?.part || {};
    await ctx.sendMessage(
      chatId,
      `${status === 'draft' ? '📝 ĐÃ LƯU BẢN NHÁP' : '✅ ĐÃ ĐĂNG BÀI LÊN BLOG'}!\n• Chuỗi: ${targetSeries.title}\n• ${targetSeries.partLabel || 'Phần'} ${p.order || ''}: ${p.title || title}\n• Đường dẫn: /series/${targetSeries.slug}/${p.slug || ''}`
    );
    return true;
  }

  return false;
}

module.exports = { handleLiveAndBlog };

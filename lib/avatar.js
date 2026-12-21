'use strict';

const { saveDb, fmtNum } = require('./store');

// 8 phong cách tạo ảnh Avatar PNG tự động (DiceBear v9 trả PNG chuẩn cho Zalo sendPhoto)
const AVATAR_STYLES = {
  pixel:      { api: 'pixel-art',     label: '👾 Pixel Art' },
  bottts:     { api: 'bottts',        label: '🤖 Robot' },
  avataaars:  { api: 'avataaars',     label: '🧑 Hoạt hình' },
  adventurer: { api: 'adventurer',    label: '🗡️ Thám hiểm' },
  lorelei:    { api: 'lorelei',       label: '🎨 Anime nét mảnh' },
  fun:        { api: 'fun-emoji',     label: '😎 Emoji vui' },
  notionists: { api: 'notionists',    label: '✏️ Phác thảo' },
  thumbs:     { api: 'thumbs',        label: '👍 Dễ thương' },
};

// 7 khung trang trí hồ sơ (mua 1 lần, đổi tự do)
const AVATAR_FRAMES = {
  macdinh: { id: 'macdinh', name: 'Mặc định',       price: 0,    top: '━━━━━━━━━━━━━━', icon: '👤' },
  lua:     { id: 'lua',     name: '🔥 Hỏa Ngục',    price: 800,  top: '🔥━━━━━━━━━━🔥', icon: '🔥' },
  bang:    { id: 'bang',    name: '❄️ Băng Giá',    price: 800,  top: '❄️━━━━━━━━━━❄️', icon: '❄️' },
  hoa:     { id: 'hoa',     name: '🌸 Anh Đào',     price: 1000, top: '🌸━━━━━━━━━━🌸', icon: '🌸' },
  rong:    { id: 'rong',    name: '🐉 Long Vương',  price: 2500, top: '🐉═══⚔️═══🐉', icon: '🐉' },
  vang:    { id: 'vang',    name: '✨ Hoàng Kim',   price: 3500, top: '✨👑══════👑✨', icon: '👑' },
  vutru:   { id: 'vutru',   name: '🌌 Vũ Trụ',      price: 5000, top: '🌌⭐══════⭐🌌', icon: '🌌' },
};

function ensureAvatar(user) {
  if (!user.avatar || typeof user.avatar !== 'object') {
    user.avatar = {
      url: '',
      style: 'adventurer',
      seed: '',
      emoji: '',
      frame: 'macdinh',
      ownedFrames: ['macdinh'],
      bio: '',
    };
  }
  const av = user.avatar;
  if (typeof av.url !== 'string') av.url = '';
  if (!AVATAR_STYLES[av.style]) av.style = 'adventurer';
  if (typeof av.seed !== 'string') av.seed = '';
  if (typeof av.emoji !== 'string') av.emoji = '';
  if (!AVATAR_FRAMES[av.frame]) av.frame = 'macdinh';
  if (!Array.isArray(av.ownedFrames)) av.ownedFrames = ['macdinh'];
  if (!av.ownedFrames.includes('macdinh')) av.ownedFrames.push('macdinh');
  if (typeof av.bio !== 'string') av.bio = '';
  return av;
}

function getAvatarImageUrl(user) {
  const av = ensureAvatar(user);
  if (av.url && /^https?:\/\//i.test(av.url)) return av.url;
  const styleObj = AVATAR_STYLES[av.style] || AVATAR_STYLES.adventurer;
  const seed = encodeURIComponent(av.seed || user.name || user.id || 'player');
  return `https://api.dicebear.com/9.x/${styleObj.api}/png?seed=${seed}&size=512`;
}

function getAvatarFrame(user) {
  const av = ensureAvatar(user);
  return AVATAR_FRAMES[av.frame] || AVATAR_FRAMES.macdinh;
}

function formatUserBadge(user) {
  const av = ensureAvatar(user);
  const parts = [];
  if (user.vip) parts.push('👑');
  if (av.emoji) parts.push(av.emoji);
  return parts.length ? `${parts.join('')} ` : '';
}

async function handleAvatar(cmd, arg, user, chatId, ctx) {
  if (cmd !== '/avatar' && cmd !== '/avt' && cmd !== '/av' && cmd !== '/setavatar') return false;
  const av = ensureAvatar(user);
  const trimmed = arg.trim();

  // 1. Xem avatar hiện tại (gửi kèm ảnh PNG/JPG thật!)
  if (!trimmed) {
    const frame = getAvatarFrame(user);
    const imgUrl = getAvatarImageUrl(user);
    const caption = [
      frame.top,
      `${frame.icon} AVATAR CỦA ${formatUserBadge(user)}${user.name}`,
      `• Khung: ${frame.name} | Biểu tượng: ${av.emoji || '(chưa đặt)'}`,
      `• Phong cách: ${av.url ? 'Link ảnh riêng' : `${AVATAR_STYLES[av.style].label} (seed: ${av.seed || user.name})`}`,
      av.bio ? `• Chữ ký: "${av.bio}"` : '• Chữ ký: (chưa đặt — `avatar bio <chữ ký>`)',
      frame.top,
      '👉 Tùy chỉnh:',
      '• `avatar <link ảnh https://...>` — Đặt ảnh riêng',
      '• `avatar style <pixel|bottts|avataaars|adventurer|lorelei|fun|notionists|thumbs> [từ khóa]`',
      '• `avatar emoji <emoji>` — Đặt icon cạnh tên (vd: `avatar emoji 🐉`)',
      '• `avatar frame [tên]` — Xem/mua/đổi khung hồ sơ',
      '• `avatar bio <nội dung>` — Đặt chữ ký hồ sơ',
      '• `avatar reset` — Về mặc định',
    ].join('\n');
    await ctx.sendPhoto(chatId, imgUrl, caption);
    return true;
  }

  // 2. Đặt trực tiếp bằng URL ảnh: avatar https://...
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    av.url = trimmed;
    saveDb();
    await ctx.sendPhoto(chatId, av.url, `✅ Đã cập nhật ảnh Avatar riêng cho ${user.name}!\n👉 Gõ \`rank\` để xem hồ sơ mới.`);
    return true;
  }

  const parts = trimmed.split(/\s+/).filter(Boolean);
  const sub = parts[0].toLowerCase();
  const rest = parts.slice(1).join(' ').trim();

  if (sub === 'reset' || sub === 'rs' || sub === 'mac-dinh' || sub === 'default') {
    av.url = '';
    av.style = 'adventurer';
    av.seed = '';
    av.emoji = '';
    av.frame = 'macdinh';
    av.bio = '';
    saveDb();
    await ctx.sendMessage(chatId, '🔄 Đã đặt lại Avatar, khung và chữ ký về mặc định.');
    return true;
  }

  // 3. Đổi phong cách tạo ảnh DiceBear PNG: avatar style <ten> [seed]
  if (sub === 'style' || sub === 's' || sub === 'kieu') {
    const styleKey = (parts[1] || '').toLowerCase();
    if (!AVATAR_STYLES[styleKey]) {
      const list = Object.entries(AVATAR_STYLES).map(([k, v]) => `• \`${k}\` — ${v.label}`).join('\n');
      await ctx.sendMessage(chatId, `🎨 CHỌN PHONG CÁCH AVATAR:\n${list}\n\n👉 Ví dụ: \`avatar style lorelei MinhKhoi\``);
      return true;
    }
    av.url = '';
    av.style = styleKey;
    if (parts.length >= 3) av.seed = parts.slice(2).join(' ').slice(0, 40);
    saveDb();
    const imgUrl = getAvatarImageUrl(user);
    await ctx.sendPhoto(chatId, imgUrl, `🎨 Đã đổi Avatar sang phong cách ${AVATAR_STYLES[styleKey].label}!`);
    return true;
  }

  // 4. Đặt icon/emoji hiển thị cạnh tên: avatar emoji 🐉
  if (sub === 'emoji' || sub === 'e' || sub === 'icon') {
    if (!rest) {
      await ctx.sendMessage(chatId, 'Cách dùng: `avatar emoji <biểu tượng>` (vd: `avatar emoji 🐉`, hoặc `avatar emoji off` để gỡ).');
      return true;
    }
    if (['off', 'none', 'xoa', 'clear'].includes(rest.toLowerCase())) {
      av.emoji = '';
      saveDb();
      await ctx.sendMessage(chatId, '✅ Đã gỡ biểu tượng cạnh tên.');
      return true;
    }
    av.emoji = [...rest].slice(0, 4).join('');
    saveDb();
    await ctx.sendMessage(chatId, `✅ Đã đặt biểu tượng Avatar thành ${av.emoji}!\n👉 Hiển thị mới: ${formatUserBadge(user)}${user.name}`);
    return true;
  }

  // 5. Đặt tiểu sử / chữ ký: avatar bio <nội dung>
  if (sub === 'bio' || sub === 'b' || sub === 'chuky' || sub === 'mota') {
    if (!rest) {
      await ctx.sendMessage(chatId, 'Cách dùng: `avatar bio <chữ ký ngắn dưới 80 ký tự>` (vd: `avatar bio Chiến thần săn rồng`).');
      return true;
    }
    av.bio = rest.slice(0, 80);
    saveDb();
    await ctx.sendMessage(chatId, `✅ Đã lưu chữ ký hồ sơ:\n"${av.bio}"`);
    return true;
  }

  // 6. Xem / mua / đổi khung: avatar frame [id]
  if (sub === 'frame' || sub === 'f' || sub === 'khung') {
    const key = (parts[1] || '').toLowerCase();
    if (!key) {
      const rows = Object.values(AVATAR_FRAMES).map((f) => {
        const owned = av.ownedFrames.includes(f.id) || (user.vip && f.price <= 2500);
        const equipped = av.frame === f.id ? ' [Đang dùng]' : '';
        const status = owned ? '✅ Đã sở hữu' : `${fmtNum(f.price)} xu`;
        return `• ${f.name} [\`${f.id}\`] — ${status}${equipped}`;
      });
      await ctx.sendMessage(
        chatId,
        `🖼️ CỬA HÀNG KHUNG AVATAR (VIP miễn phí khung ≤ 2,500 xu!):\n${rows.join('\n')}\n\n👉 Đổi/mua bằng: \`avatar frame <mã>\` (vd: \`avatar frame rong\`)`
      );
      return true;
    }
    const target = AVATAR_FRAMES[key];
    if (!target) {
      await ctx.sendMessage(chatId, `❌ Không có khung "${key}". Gõ \`avatar frame\` để xem danh sách.`);
      return true;
    }
    const alreadyOwned = av.ownedFrames.includes(target.id) || (user.vip && target.price <= 2500);
    if (!alreadyOwned) {
      if (user.coins < target.price) {
        await ctx.sendMessage(chatId, `❌ Khung ${target.name} giá ${fmtNum(target.price)} xu nhưng ví bạn chỉ có ${fmtNum(user.coins)} xu.`);
        return true;
      }
      user.coins -= target.price;
      av.ownedFrames.push(target.id);
    } else if (!av.ownedFrames.includes(target.id)) {
      av.ownedFrames.push(target.id);
    }
    av.frame = target.id;
    saveDb();
    await ctx.sendMessage(
      chatId,
      `${target.top}\n✅ Đã trang bị khung ${target.name} cho hồ sơ của ${user.name}!${alreadyOwned ? '' : ` (-${fmtNum(target.price)} xu)`}\n${target.top}`
    );
    return true;
  }

  // Nếu người dùng gõ thẳng `avatar 🐉` (chỉ 1 emoji ngắn không phải subcommand) -> đặt emoji luôn!
  if ([...trimmed].length <= 4 && !/^[a-z0-9]+$/i.test(trimmed)) {
    av.emoji = trimmed;
    saveDb();
    await ctx.sendMessage(chatId, `✅ Đã đặt biểu tượng Avatar thành ${av.emoji}!\n👉 Hiển thị mới: ${formatUserBadge(user)}${user.name}`);
    return true;
  }

  await ctx.sendMessage(
    chatId,
    'Cách dùng Custom Avatar:\n• `avatar` — Xem ảnh & hồ sơ avatar\n• `avatar <https://...>` — Đặt ảnh riêng\n• `avatar style <pixel|bottts|lorelei|adventurer|...> [từ khóa]`\n• `avatar emoji 🐉` — Đặt icon cạnh tên\n• `avatar frame [ten]` — Xem/mua/đổi khung\n• `avatar bio <chữ ký>` — Đặt chữ ký\n• `avatar reset` — Đặt lại mặc định'
  );
  return true;
}

module.exports = {
  AVATAR_STYLES,
  AVATAR_FRAMES,
  ensureAvatar,
  getAvatarImageUrl,
  getAvatarFrame,
  formatUserBadge,
  handleAvatar,
};

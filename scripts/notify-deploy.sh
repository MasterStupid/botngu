#!/usr/bin/env bash
# Save detailed deploy summary to ~/deploy-history.log and notify Zalo Admin DM (ADMIN_CHAT_IDS)
set -euo pipefail

MSG="${1:-}"
[ -n "$MSG" ] || exit 0

HIST_FILE="${DEPLOY_HISTORY_FILE:-$HOME/deploy-history.log}"
VN_TS="$(TZ=Asia/Ho_Chi_Minh date '+%Y-%m-%d %H:%M:%S VN')"

node - "$HIST_FILE" "$VN_TS" "$MSG" <<'NODE_EOF'
const fs = require('fs');
const https = require('https');
const path = require('path');

const [histFile, vnTs, msg] = process.argv.slice(2);

// 1. Lưu tối đa 40 lần deploy gần nhất vào ~/deploy-history.log
try {
  const block = `[${vnTs}]\n${msg.trim()}\n---\n`;
  const existing = fs.existsSync(histFile) ? fs.readFileSync(histFile, 'utf8') : '';
  const blocks = (existing + block).split(/\n---\n/).filter((b) => b.trim());
  fs.writeFileSync(histFile, blocks.slice(-40).join('\n---\n') + '\n---\n', 'utf8');
} catch {}

// 2. Gửi thông báo deploy chi tiết về Zalo Admin (ADMIN_CHAT_IDS trong ~/zalo-bot2/.env)
const envPath = path.join(process.env.HOME || '/home/ubuntu', 'zalo-bot2', '.env');
if (!fs.existsSync(envPath)) process.exit(0);
const env = {};
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = line.trim().match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}
const token = env.ZALO_BOT_TOKEN || '';
const admins = (env.ADMIN_CHAT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
if (!token || !admins.length) process.exit(0);

const text = `${msg.trim()}\n🕒 ${vnTs}`.slice(0, 1950);
Promise.all(
  admins.map((chatId) => new Promise((resolve) => {
    const body = JSON.stringify({ chat_id: chatId, text });
    const req = https.request(
      `https://bot-api.zaloplatforms.com/bot${token}/sendMessage`,
      {
        method: 'POST',
        family: 4,
        timeout: 8000,
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      },
      (res) => { res.resume(); res.on('end', resolve); }
    );
    req.on('error', resolve);
    req.on('timeout', () => { req.destroy(); resolve(); });
    req.write(body);
    req.end();
  }))
).finally(() => process.exit(0));
NODE_EOF

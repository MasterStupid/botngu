#!/usr/bin/env bash
# Auto-update Zalo Super Bot (~/zalo-bot2) from GitHub without touching .env or data.json
set -euo pipefail

REPO_DIR="${HOME}/zalo-bot2"
cd "$REPO_DIR"

OLD_HASH="$(git rev-parse HEAD)"
git fetch -q origin main
NEW_HASH="$(git rev-parse origin/main)"

if [ "$OLD_HASH" = "$NEW_HASH" ]; then
  exit 0
fi

echo "[$(date '+%F %T')] Updating zalo-bot2: ${OLD_HASH:0:7} -> ${NEW_HASH:0:7}"
git reset --hard origin/main
chmod +x "$REPO_DIR/scripts/auto-update.sh" 2>/dev/null || true

if [ -d /run/systemd/system ]; then
  sudo -n /usr/bin/systemctl restart zalobot2 || /usr/bin/systemctl restart zalobot2
else
  tmux kill-session -t zalobot2 2>/dev/null || true
  tmux new -d -s zalobot2 "node $REPO_DIR/bot.js"
fi
echo "[$(date '+%F %T')] zalo-bot2 restarted cleanly."

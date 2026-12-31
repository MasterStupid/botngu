#!/usr/bin/env bash
# Auto-update Zalo Super Bot (~/zalo-bot2) from GitHub with detailed deploy report & notification
set -euo pipefail

T0="$(date +%s)"
REPO_DIR="${HOME}/zalo-bot2"
SERVICE_NAME="zalobot2"
BRANCH="main"
cd "$REPO_DIR"

OLD_HASH="$(git rev-parse HEAD)"
git fetch -q origin "$BRANCH"
NEW_HASH="$(git rev-parse "origin/$BRANCH")"

if [ "$OLD_HASH" = "$NEW_HASH" ]; then
  exit 0
fi

OLD_SHORT="${OLD_HASH:0:7}"
NEW_SHORT="${NEW_HASH:0:7}"
COMMIT_COUNT="$(git rev-list --count "${OLD_HASH}..${NEW_HASH}" || echo 1)"
COMMITS="$(git log -n 5 --format='  - %h %s (%an)' "${OLD_HASH}..${NEW_HASH}" || true)"
SHORTSTAT="$(git diff --shortstat "${OLD_HASH}..${NEW_HASH}" | sed 's/^ *//' || true)"
CHANGED_FILES="$(git diff --name-status "${OLD_HASH}..${NEW_HASH}" | head -n 6 | tr '\t' ' ' | paste -sd ', ' - || true)"
TOTAL_FILES="$(git diff --name-only "${OLD_HASH}..${NEW_HASH}" | wc -l | tr -d ' ')"
PKG_CHANGED="$(git diff --name-only "${OLD_HASH}..${NEW_HASH}" -- package.json package-lock.json || true)"

git reset --hard "origin/$BRANCH" >/dev/null
chmod +x "$REPO_DIR/scripts/auto-update.sh" 2>/dev/null || true

DEP_NOTE="Không đổi"
if [ -n "$PKG_CHANGED" ]; then
  npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 && DEP_NOTE="✅ Đã cài npm" || DEP_NOTE="⚠️ npm lỗi"
fi

RESTART_NOTE="🟢 Đã khởi động lại"
if [ -d /run/systemd/system ]; then
  sudo -n /usr/bin/systemctl restart "$SERVICE_NAME" || /usr/bin/systemctl restart "$SERVICE_NAME"
  sleep 2
  STATE="$(systemctl is-active "$SERVICE_NAME" 2>/dev/null || echo unknown)"
  MEM_BYTES="$(systemctl show "$SERVICE_NAME" -p MemoryCurrent --value 2>/dev/null || echo 0)"
  MEM_MB=$(( ${MEM_BYTES:-0} / 1024 / 1024 ))
  HTTP_CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:3002/health || echo 000)"
  RESTART_NOTE="🟢 ${STATE} · HTTP ${HTTP_CODE} · RAM ${MEM_MB} MB"
else
  tmux kill-session -t "$SERVICE_NAME" 2>/dev/null || true
  tmux new -d -s "$SERVICE_NAME" "node $REPO_DIR/bot.js"
fi

ELAPSED="$(( $(date +%s) - T0 ))"
REPORT="🚀 TỰ ĐỘNG DEPLOY: 🤖 Zalo Super Bot [zalobot2]
• Phiên bản: ${OLD_SHORT} → ${NEW_SHORT} (+${COMMIT_COUNT} commit)
• Nội dung:
${COMMITS}
• Thay đổi: ${SHORTSTAT:-N/A}
• Tệp sửa (${TOTAL_FILES}): ${CHANGED_FILES}
• Thư viện: ${DEP_NOTE}
• Trạng thái: ${RESTART_NOTE} · ⏱️ ${ELAPSED}s"

echo "$REPORT"
if [ -f "$REPO_DIR/scripts/notify-deploy.sh" ]; then
  /bin/bash "$REPO_DIR/scripts/notify-deploy.sh" "$REPORT" || true
elif [ -x "$HOME/notify-deploy.sh" ]; then
  "$HOME/notify-deploy.sh" "$REPORT" || true
fi

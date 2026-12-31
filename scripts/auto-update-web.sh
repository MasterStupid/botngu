#!/usr/bin/env bash
# Auto-deploy HocVu AI & So Tay Nhieu Ky with detailed commit/diff/deps/health/RAM report & Zalo notification
set -euo pipefail

TARGET="${1:-all}"
PAUSE_FILE="$HOME/.vps-paused-services.json"
NOTIFY_SCRIPT="$HOME/zalo-bot2/scripts/notify-deploy.sh"

is_paused() {
  local svc="$1"
  [ -f "$PAUSE_FILE" ] && grep -q "\"$svc\"" "$PAUSE_FILE"
}

update_repo() {
  local dir="$1"
  local svc="$2"
  local label="$3"
  local kind="$4"
  local health_url="$5"

  [ -d "$dir/.git" ] || return 0
  cd "$dir"

  local t0 old_hash new_hash
  t0="$(date +%s)"
  old_hash="$(git rev-parse HEAD)"
  git fetch -q origin main || return 0
  new_hash="$(git rev-parse origin/main)"

  if [ "$old_hash" = "$new_hash" ]; then
    return 0
  fi

  local old_short="${old_hash:0:7}"
  local new_short="${new_hash:0:7}"
  local commit_count commits shortstat changed_files total_files dep_changed
  commit_count="$(git rev-list --count "${old_hash}..${new_hash}" || echo 1)"
  commits="$(git log -n 5 --format='  - %h %s (%an)' "${old_hash}..${new_hash}" || true)"
  shortstat="$(git diff --shortstat "${old_hash}..${new_hash}" | sed 's/^ *//' || true)"
  changed_files="$(git diff --name-status "${old_hash}..${new_hash}" | head -n 6 | tr '\t' ' ' | paste -sd ', ' - || true)"
  total_files="$(git diff --name-only "${old_hash}..${new_hash}" | wc -l | tr -d ' ')"

  dep_changed=""
  if [ "$kind" = "python" ]; then
    dep_changed="$(git diff --name-only "$old_hash" "$new_hash" -- requirements.txt || true)"
  elif [ "$kind" = "node" ]; then
    dep_changed="$(git diff --name-only "$old_hash" "$new_hash" -- package.json package-lock.json || true)"
  fi

  git reset --hard origin/main >/dev/null

  local dep_note="Không đổi"
  if [ -n "$dep_changed" ]; then
    if [ "$kind" = "python" ] && [ -x "$dir/.venv/bin/pip" ]; then
      "$dir/.venv/bin/pip" install -q -r requirements.txt && dep_note="✅ Đã cài pip" || dep_note="⚠️ pip lỗi"
    elif [ "$kind" = "node" ]; then
      npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 && dep_note="✅ Đã cài npm" || dep_note="⚠️ npm lỗi"
    fi
  fi

  local restart_note
  if is_paused "$svc"; then
    restart_note="⏸️ Đang tắt chủ động (/stop) — chỉ kéo code, không tự bật"
  else
    sudo /usr/bin/systemctl restart "$svc"
    sleep 2
    local state mem_bytes mem_mb http_code
    state="$(systemctl is-active "$svc" 2>/dev/null || echo unknown)"
    mem_bytes="$(systemctl show "$svc" -p MemoryCurrent --value 2>/dev/null || echo 0)"
    mem_mb=$(( ${mem_bytes:-0} / 1024 / 1024 ))
    if [ -n "$health_url" ]; then
      http_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 4 "$health_url" || echo 000)"
      restart_note="🟢 ${state} · HTTP ${http_code} · RAM ${mem_mb} MB"
    else
      restart_note="🟢 ${state} · RAM ${mem_mb} MB"
    fi
  fi

  local elapsed="$(( $(date +%s) - t0 ))"
  local report
  report="🚀 TỰ ĐỘNG DEPLOY: ${label} [${svc}]
• Phiên bản: ${old_short} → ${new_short} (+${commit_count} commit)
• Nội dung:
${commits}
• Thay đổi: ${shortstat:-N/A}
• Tệp sửa (${total_files}): ${changed_files}
• Thư viện: ${dep_note}
• Trạng thái: ${restart_note} · ⏱️ ${elapsed}s"

  echo "$report"
  if [ -f "$NOTIFY_SCRIPT" ]; then
    /bin/bash "$NOTIFY_SCRIPT" "$report" || true
  fi
}

if [ "$TARGET" = "all" ] || [ "$TARGET" = "hocvu" ]; then
  update_repo "$HOME/hocvu" "hocvu" "📦 HocVu AI" "python" "http://127.0.0.1:8000/api/health"
fi

if [ "$TARGET" = "all" ] || [ "$TARGET" = "sotay" ]; then
  update_repo "$HOME/so-tay-nhieu-ky" "sotay" "📝 Sổ Tay Nhiều Kỳ" "node" "http://127.0.0.1:3000/api/health"
fi

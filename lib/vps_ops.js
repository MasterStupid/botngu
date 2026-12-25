'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { db, saveDb, fmtNum, formatDuration, progressBar } = require('./store');

const HOME = os.homedir();

// Chỉ cho phép thao tác trên các dịch vụ đã khai báo sẵn (không chạy lệnh shell tùy ý)
const SERVICES = {
  hocvu: {
    label: 'HocVu AI',
    port: 8000,
    unit: 'hocvu',
    tmux: 'hocvu',
    dir: 'hocvu',
    cmd: 'cd ~/hocvu && python manage.py serve --host 127.0.0.1 --port 8000',
    healthUrl: 'http://127.0.0.1:8000/api/health',
    watch: true,
    allowRestart: true,
  },
  sotay: {
    label: 'Sổ Tay Nhiều Kỳ',
    port: 3000,
    unit: 'sotay',
    tmux: 'sotay',
    dir: 'so-tay-nhieu-ky',
    cmd: 'cd ~/so-tay-nhieu-ky && node server.js',
    healthUrl: 'http://127.0.0.1:3000/api/health',
    watch: true,
    allowRestart: true,
  },
  zalobot: {
    label: 'Zalo Bot 1 (HocVu)',
    port: 3001,
    unit: 'zalobot',
    tmux: 'zalobot',
    dir: 'zalo-bot',
    cmd: 'node ~/zalo-bot/bot.js',
    healthUrl: 'http://127.0.0.1:3001/health',
    watch: true,
    allowRestart: true,
  },
  zalobot2: {
    label: 'Zalo Super Bot',
    port: 3002,
    unit: 'zalobot2',
    tmux: 'zalobot2',
    dir: 'zalo-bot2',
    cmd: null,
    healthUrl: 'http://127.0.0.1:3002/health',
    watch: false,
    allowRestart: false,
  },
  cloudflared: {
    label: 'Cloudflare Tunnel',
    port: null,
    unit: 'cloudflared',
    tmux: 'tunnel',
    dir: null,
    cmd: null, // Không tự kill tunnel từ xa kẻo mất luôn Webhook
    healthUrl: null,
    watch: false,
    allowRestart: false,
  },
  ollama: {
    label: 'Ollama Local LLM',
    port: 11434,
    unit: 'ollama',
    tmux: 'ollama',
    dir: null,
    cmd: 'ollama serve',
    healthUrl: 'http://127.0.0.1:11434/api/tags',
    watch: false,
    allowRestart: true,
  },
};

const SERVICE_ALIASES = {
  tunnel: 'cloudflared',
  cf: 'cloudflared',
  bot1: 'zalobot',
  bot2: 'zalobot2',
};

function resolveServiceKey(raw) {
  const k = String(raw || '').toLowerCase().trim();
  return SERVICE_ALIASES[k] || k;
}

function getManagerMode() {
  const envMode = (process.env.VPS_MANAGER || '').toLowerCase().trim();
  if (envMode === 'systemd' || envMode === 'tmux') return envMode;
  try {
    if (process.platform === 'linux' && fs.existsSync('/run/systemd/system')) {
      return 'systemd';
    }
  } catch {}
  return 'tmux';
}

function runCmd(file, args, timeoutMs = 15000) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err && typeof err.code === 'number' ? err.code : err ? 1 : 0,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim(),
        error: err ? err.message : '',
      });
    });
  });
}

function getAdminIds() {
  const raw = process.env.ADMIN_CHAT_IDS || '';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isAdmin(chatId, senderId) {
  const admins = getAdminIds();
  if (!admins.length) return false;
  return admins.includes(String(chatId)) || admins.includes(String(senderId));
}

function redactSecrets(text) {
  return String(text || '')
    .replace(/eyJh[A-Za-z0-9._-]{20,}/g, '[REDACTED_TOKEN]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/\b\d{10,}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED_BOT_TOKEN]');
}

/**
 * Đọc RAM khả dụng thực tế (MemAvailable), Cache & Swap từ /proc/meminfo trên Linux.
 */
function getMemoryStats() {
  const totalMB = Math.round(os.totalmem() / 1024 / 1024);
  let availMB = Math.round(os.freemem() / 1024 / 1024);
  let freeRawMB = availMB;
  let cacheMB = 0;
  let swapTotalMB = 0;
  let swapUsedMB = 0;

  try {
    if (process.platform === 'linux' && fs.existsSync('/proc/meminfo')) {
      const raw = fs.readFileSync('/proc/meminfo', 'utf8');
      const getKb = (key) => {
        const m = raw.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'));
        return m ? parseInt(m[1], 10) : null;
      };
      const ma = getKb('MemAvailable');
      const mf = getKb('MemFree');
      const buf = getKb('Buffers') || 0;
      const cached = getKb('Cached') || 0;
      const srecl = getKb('SReclaimable') || 0;
      if (ma !== null) availMB = Math.round(ma / 1024);
      if (mf !== null) freeRawMB = Math.round(mf / 1024);
      cacheMB = Math.round((buf + cached + srecl) / 1024);
      const st = getKb('SwapTotal');
      const sf = getKb('SwapFree');
      if (st !== null && st > 0) {
        swapTotalMB = Math.round(st / 1024);
        swapUsedMB = Math.max(0, Math.round((st - (sf || 0)) / 1024));
      }
    }
  } catch {}

  const usedMB = Math.max(0, totalMB - availMB);
  return { totalMB, availMB, usedMB, freeRawMB, cacheMB, swapTotalMB, swapUsedMB };
}

async function listTmuxSessions() {
  const res = await runCmd('tmux', ['list-sessions', '-F', '#{session_name}'], 5000);
  if (!res.ok) return new Set();
  return new Set(res.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
}

async function getProcessStats(pid) {
  if (!pid || pid <= 0) return { rssMB: null, cpuPct: null, uptimeMs: null };
  const res = await runCmd('ps', ['-o', 'rss=,pcpu=,etimes=', '-p', String(pid)], 3000);
  if (!res.ok || !res.stdout) return { rssMB: null, cpuPct: null, uptimeMs: null };
  const parts = res.stdout.trim().split(/\s+/);
  if (parts.length < 3) return { rssMB: null, cpuPct: null, uptimeMs: null };
  const rssKb = parseInt(parts[0], 10);
  const cpuPct = parseFloat(parts[1]);
  const etimes = parseInt(parts[2], 10);
  return {
    rssMB: Number.isFinite(rssKb) ? Math.round((rssKb / 1024) * 10) / 10 : null,
    cpuPct: Number.isFinite(cpuPct) ? cpuPct.toFixed(1) : null,
    uptimeMs: Number.isFinite(etimes) && etimes >= 0 ? etimes * 1000 : null,
  };
}

async function getSystemdUnitDetails(unit) {
  const res = await runCmd(
    'systemctl',
    ['show', unit, '-p', 'ActiveState,SubState,MainPID,MemoryCurrent,MemoryMax,ActiveEnterTimestamp'],
    4000
  );
  if (!res.ok || !res.stdout) {
    return { running: false, state: 'unknown', pid: 0, memMB: null, memMaxMB: null, cpuPct: null, uptimeMs: null };
  }
  const props = {};
  for (const line of res.stdout.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx !== -1) props[line.slice(0, idx)] = line.slice(idx + 1).trim();
  }

  const state = props.ActiveState || 'inactive';
  const running = state === 'active';
  const pid = parseInt(props.MainPID || '0', 10) || 0;

  let memMB = null;
  if (running && /^\d+$/.test(props.MemoryCurrent || '')) {
    const b = Number(props.MemoryCurrent);
    if (Number.isFinite(b) && b > 0 && b < 1e14) {
      memMB = Math.round((b / 1024 / 1024) * 10) / 10;
    }
  }

  let memMaxMB = null;
  if (/^\d+$/.test(props.MemoryMax || '')) {
    const b = Number(props.MemoryMax);
    if (Number.isFinite(b) && b > 0 && b < 1e13) {
      memMaxMB = Math.round(b / 1024 / 1024);
    }
  }

  let cpuPct = null;
  let uptimeMs = null;
  if (running && pid > 0) {
    const p = await getProcessStats(pid);
    if (memMB === null && p.rssMB !== null) memMB = p.rssMB;
    cpuPct = p.cpuPct;
    uptimeMs = p.uptimeMs;
  }
  if (running && uptimeMs === null && props.ActiveEnterTimestamp) {
    const parsedTs = Date.parse(props.ActiveEnterTimestamp);
    if (Number.isFinite(parsedTs) && parsedTs > 0) {
      uptimeMs = Math.max(0, Date.now() - parsedTs);
    }
  }

  return { running, state, pid, memMB, memMaxMB, cpuPct, uptimeMs };
}

async function getTmuxSessionDetails(sessionName) {
  const pidRes = await runCmd('tmux', ['list-panes', '-t', sessionName, '-F', '#{pane_pid}'], 3000);
  if (!pidRes.ok || !pidRes.stdout) return { memMB: null, cpuPct: null, uptimeMs: null };
  const panePid = parseInt(pidRes.stdout.split(/\r?\n/)[0], 10);
  if (!panePid) return { memMB: null, cpuPct: null, uptimeMs: null };
  const childRes = await runCmd('pgrep', ['-P', String(panePid)], 2000);
  const targetPid = (childRes.ok && parseInt(childRes.stdout.split(/\r?\n/)[0], 10)) || panePid;
  const p = await getProcessStats(targetPid);
  return { memMB: p.rssMB, cpuPct: p.cpuPct, uptimeMs: p.uptimeMs };
}

async function getFolderSizes() {
  const dirs = ['hocvu', 'so-tay-nhieu-ky', 'zalo-bot', 'zalo-bot2', 'backups']
    .map((d) => ({ name: d, full: path.join(HOME, d) }))
    .filter((d) => fs.existsSync(d.full));
  if (!dirs.length) return [];

  const res = await runCmd('du', ['-sh', ...dirs.map((d) => d.full)], 6000);
  if (!res.ok || !res.stdout) return [];

  const out = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    const m = line.trim().match(/^(\S+)\s+(.+)$/);
    if (!m) continue;
    const size = m[1];
    const base = path.basename(m[2].trim());
    out.push({ name: base, size });
  }
  return out;
}

async function checkHttpHealth(url, httpReq) {
  if (!url) return null;
  const t0 = Date.now();
  try {
    const res = await httpReq('GET', url, null, {}, 4000);
    return { ok: res.ok, status: res.status, ms: Date.now() - t0 };
  } catch (err) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: err.message };
  }
}

async function getBatteryInfo() {
  if (getManagerMode() === 'systemd') return null;
  const res = await runCmd('termux-battery-status', [], 3000);
  if (!res.ok || !res.stdout) return null;
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

async function getDiskInfo() {
  const target = getManagerMode() === 'systemd' ? '/' : HOME;
  const res = await runCmd('df', ['-h', target], 4000);
  if (!res.ok || !res.stdout) return null;
  const lines = res.stdout.split(/\r?\n/);
  if (lines.length < 2) return null;
  const cols = lines[lines.length - 1].trim().split(/\s+/);
  if (cols.length >= 5) {
    return { size: cols[1], used: cols[2], avail: cols[3], pct: cols[4] };
  }
  return null;
}

async function runSystemctl(action, unit) {
  const bin = fs.existsSync('/usr/bin/systemctl') ? '/usr/bin/systemctl' : 'systemctl';
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  if (isRoot) {
    return runCmd(bin, [action, unit], 15000);
  }
  const res = await runCmd('sudo', ['-n', bin, action, unit], 15000);
  if (!res.ok && /password is required|a password|not allowed/i.test(res.stderr + res.error)) {
    return {
      ...res,
      needsSudoers: true,
    };
  }
  return res;
}

async function restartService(rawName, ctx) {
  const name = resolveServiceKey(rawName);
  const svc = SERVICES[name];
  if (!svc) return { ok: false, message: `❌ Không có dịch vụ "${rawName}".` };
  if (!svc.allowRestart) {
    return { ok: false, message: `⚠️ Không hỗ trợ restart từ xa "${name}" (để tránh tự ngắt kết nối Bot/Tunnel).` };
  }

  // Gỡ cờ tạm dừng chủ động để Watchdog tiếp tục giám sát dịch vụ này
  setServicePaused(name, false);

  const mode = getManagerMode();
  if (mode === 'systemd') {
    const res = await runSystemctl('restart', svc.unit);
    if (!res.ok) {
      if (res.needsSudoers) {
        return {
          ok: false,
          message: `🔒 Bot chưa được cấp quyền sudo không mật khẩu cho systemctl.\nChạy 1 lần trên AWS:\necho 'ubuntu ALL=(root) NOPASSWD: /usr/bin/systemctl restart hocvu, /usr/bin/systemctl restart sotay, /usr/bin/systemctl restart zalobot, /usr/bin/systemctl restart ollama, /usr/bin/systemctl stop hocvu, /usr/bin/systemctl stop sotay, /usr/bin/systemctl stop zalobot, /usr/bin/systemctl stop ollama' | sudo tee /etc/sudoers.d/zalobot2`,
        };
      }
      return { ok: false, message: `🔴 Lỗi restart ${svc.label}: ${res.stderr || res.error}` };
    }
  } else {
    if (!svc.cmd) return { ok: false, message: `⚠️ Dịch vụ "${name}" chưa cấu hình lệnh tmux.` };
    await runCmd('tmux', ['kill-session', '-t', svc.tmux], 5000);
    const started = await runCmd('tmux', ['new', '-d', '-s', svc.tmux, svc.cmd], 5000);
    if (!started.ok) {
      return { ok: false, message: `🔴 Lỗi khởi động lại ${svc.label}: ${started.stderr || started.error}` };
    }
  }

  if (svc.healthUrl) {
    await new Promise((r) => setTimeout(r, 2500));
    const h = await checkHttpHealth(svc.healthUrl, ctx.httpReq);
    if (h && h.ok) {
      return { ok: true, message: `🟢 Đã khởi động lại ${svc.label} (HTTP ${h.status} · ${h.ms} ms)` };
    }
    return { ok: false, message: `🟡 Đã restart "${svc.unit}" nhưng health check chưa lên (gõ logs ${name} để xem chi tiết).` };
  }
  return { ok: true, message: `🟢 Đã khởi động lại ${svc.label}.` };
}

async function stopService(rawName) {
  const name = resolveServiceKey(rawName);
  const svc = SERVICES[name];
  if (!svc) return `❌ Không có dịch vụ "${rawName}".`;
  if (!svc.allowRestart) return `⚠️ Không cho phép tắt "${name}" từ xa kẻo mất luôn Bot/Tunnel.`;

  if (getManagerMode() === 'systemd') {
    const res = await runSystemctl('stop', svc.unit);
    if (!res.ok) {
      if (res.needsSudoers) {
        return '🔒 Chưa cấp quyền sudoers cho zalobot2 (xem hướng dẫn khi chạy restart).';
      }
      return `🔴 Lỗi tắt ${svc.label}: ${res.stderr || res.error}`;
    }
    setServicePaused(name, true);
    return `🛑 Đã tắt tạm ${svc.label} và tạm dừng Watchdog tự bật lại (khi cần bật lại gõ: restart ${name}).`;
  }

  const res = await runCmd('tmux', ['kill-session', '-t', svc.tmux], 5000);
  setServicePaused(name, true);
  if (!res.ok) return `⏸️ Dịch vụ ${svc.label} vốn đang tắt rồi (đã đánh dấu tạm dừng Watchdog — bật lại bằng: restart ${name}).`;
  return `🛑 Đã tắt tạm ${svc.label} và tạm dừng Watchdog tự bật lại (khi cần bật lại gõ: restart ${name}).`;
}

async function readServiceLogs(rawName, count = 20) {
  const name = resolveServiceKey(rawName);
  const svc = SERVICES[name];
  if (!svc) {
    return 'Cách dùng: logs <hocvu | sotay | zalobot | zalobot2 | cloudflared | ollama> [số dòng]';
  }
  const lines = Math.max(5, Math.min(40, parseInt(count, 10) || 20));

  if (getManagerMode() === 'systemd') {
    let res = await runCmd('journalctl', ['-u', svc.unit, '-n', String(lines), '--no-pager', '--output=short-iso'], 6000);
    if (!res.ok || !res.stdout) {
      res = await runCmd('sudo', ['-n', 'journalctl', '-u', svc.unit, '-n', String(lines), '--no-pager', '--output=short-iso'], 6000);
    }
    if (!res.ok) {
      return `❌ Không đọc được log ${svc.label}. (Mẹo trên AWS: chạy sudo usermod -aG systemd-journal ubuntu && sudo systemctl restart zalobot2).`;
    }
    const clean = redactSecrets(res.stdout).slice(-1600) || '(Log trống)';
    return `📜 LOG ${svc.label} (${lines} dòng cuối):\n\n${clean}`;
  }

  const res = await runCmd('tmux', ['capture-pane', '-t', svc.tmux, '-p', '-S', `-${lines}`], 5000);
  if (!res.ok) return `❌ Không đọc được log của ${svc.label} (có thể đang tắt).`;
  const clean = redactSecrets(res.stdout).slice(-1600) || '(Log trống)';
  return `📜 LOG ${svc.label} (${lines} dòng cuối):\n\n${clean}`;
}

async function buildVpsReport(ctx) {
  const mode = getManagerMode();
  const mem = getMemoryStats();
  const cpus = os.cpus ? os.cpus().length : 1;
  const loads = os.loadavg ? os.loadavg().map((n) => n.toFixed(2)) : ['0.00', '0.00', '0.00'];

  const [disk, battery, folders, tmuxSessions] = await Promise.all([
    getDiskInfo(),
    getBatteryInfo(),
    getFolderSizes(),
    mode === 'tmux' ? listTmuxSessions() : Promise.resolve(new Set()),
  ]);

  // Kiểm tra chi tiết tất cả dịch vụ song song cho nhanh
  const entries = Object.entries(SERVICES);
  const detailResults = await Promise.all(
    entries.map(async ([key, svc]) => {
      let running = false;
      let state = 'inactive';
      let memMB = null;
      let memMaxMB = null;
      let cpuPct = null;
      let uptimeMs = null;

      if (mode === 'systemd') {
        const st = await getSystemdUnitDetails(svc.unit);
        running = st.running;
        state = st.state;
        memMB = st.memMB;
        memMaxMB = st.memMaxMB;
        cpuPct = st.cpuPct;
        uptimeMs = st.uptimeMs;
      } else {
        running = tmuxSessions.has(svc.tmux);
        state = running ? 'active' : 'inactive';
        if (running) {
          const td = await getTmuxSessionDetails(svc.tmux);
          memMB = td.memMB;
          cpuPct = td.cpuPct;
          uptimeMs = td.uptimeMs;
        }
      }

      const health = svc.healthUrl && (running || svc.watch)
        ? await checkHttpHealth(svc.healthUrl, ctx.httpReq)
        : null;

      return { key, svc, running, state, memMB, memMaxMB, cpuPct, uptimeMs, health };
    })
  );

  let svcTotalMemMB = 0;
  let activeCount = 0;
  const svcLines = [];

  for (const item of detailResults) {
    const { key, svc, running, state, memMB, memMaxMB, cpuPct, uptimeMs, health } = item;
    if (running) activeCount += 1;
    if (running && memMB !== null) svcTotalMemMB += memMB;

    const paused = isServicePaused(key);
    const icon = running ? '🟢' : paused ? '⏸️' : key === 'ollama' ? '⚪' : '🔴';
    const portTag = svc.port ? ` :${svc.port}` : '';
    const title = `${icon} ${svc.label} [${key}${portTag}]`;

    if (!running) {
      const reason = paused
        ? 'Đang tắt chủ động (Watchdog tạm dừng)'
        : state === 'inactive'
          ? 'Đang tắt'
          : state;
      svcLines.push(`${title}\n   Trạng thái: ${reason}`);
      continue;
    }

    const metrics = [];
    if (memMB !== null) {
      const memStr = memMaxMB ? `${memMB}/${memMaxMB} MB` : `${memMB} MB`;
      metrics.push(`RAM ${memStr}`);
    }
    if (cpuPct !== null) metrics.push(`CPU ${cpuPct}%`);
    if (uptimeMs !== null) metrics.push(`Chạy ${formatDuration(uptimeMs)}`);
    if (health) {
      metrics.push(health.ok ? `HTTP ${health.status} (${health.ms}ms)` : '⚠️ HTTP lỗi');
    }
    svcLines.push(`${title}\n   ${metrics.join(' · ') || 'Đang hoạt động'}`);
  }

  const osMemMB = Math.max(0, Math.round(mem.usedMB - svcTotalMemMB));
  const monEnabled = db.monitor?.enabled !== false;
  const header = mode === 'systemd'
    ? `☁️ CHI TIẾT VPS AWS (${os.hostname()} · systemd)`
    : '📱 CHI TIẾT VPS ĐIỆN THOẠI (tmux)';

  const lines = [
    header,
    `• CPU: ${cpus} vCPU (${os.arch()}) · Load: ${loads[0]} / ${loads[1]} / ${loads[2]}`,
    `• Uptime: ${formatDuration(os.uptime() * 1000)}`,
    `• RAM tổng: ${fmtNum(mem.usedMB)}/${fmtNum(mem.totalMB)} MB (còn trống ${fmtNum(mem.availMB)} MB)`,
    `  [${progressBar(mem.usedMB, mem.totalMB, 10)}]`,
    `  ↳ Ứng dụng: ~${Math.round(svcTotalMemMB)} MB · Hệ thống OS: ~${osMemMB} MB · Cache: ${fmtNum(mem.cacheMB)} MB`,
  ];

  if (mem.swapTotalMB > 0) {
    lines.push(`• Swap: ${fmtNum(mem.swapUsedMB)}/${fmtNum(mem.swapTotalMB)} MB [${progressBar(mem.swapUsedMB, mem.swapTotalMB, 6)}]`);
  } else if (mode === 'systemd') {
    lines.push('• Swap: ⚠️ Chưa bật');
  }

  if (disk) {
    lines.push(`• Ổ đĩa (/): ${disk.used}/${disk.size} (còn ${disk.avail} · ${disk.pct})`);
  }
  if (folders.length) {
    lines.push(`  ↳ ${folders.map((f) => `${f.name}: ${f.size}`).join(' | ')}`);
  }
  if (battery) {
    const temp = typeof battery.temperature === 'number' ? ` · ${battery.temperature.toFixed(1)}°C` : '';
    lines.push(`• Pin: ${battery.percentage}% (${battery.status || 'unknown'}${temp})`);
  }

  lines.push(`• Watchdog: ${monEnabled ? '🟢 Bật' : '⚪ Tắt'} · Đang chạy: ${activeCount}/${detailResults.length} dịch vụ`);
  lines.push('');
  lines.push('⚙️ CHI TIẾT TỪNG DỊCH VỤ:');
  lines.push(...svcLines);
  lines.push('');
  lines.push('👉 restart <tên> | stop <tên> | logs <tên> | deploy | backup');
  return lines.join('\n');
}

async function runDeploy(target, ctx) {
  const t = (target || 'hocvu').toLowerCase().trim();
  const mode = getManagerMode();
  const outputs = [];

  if (t === 'hocvu' || t === 'all') {
    const repoDir = path.join(HOME, 'hocvu');
    const legacyScript = path.join(HOME, 'update-hocvu.sh');
    if (mode === 'tmux' && fs.existsSync(legacyScript)) {
      const r = await runCmd('bash', [legacyScript], 60000);
      outputs.push(`📦 HocVu AI:\n${r.ok ? (r.stdout || 'Đã chạy update-hocvu.sh') : `❌ Lỗi: ${r.stderr || r.error}`}`);
    } else if (!fs.existsSync(path.join(repoDir, '.git'))) {
      outputs.push('📦 HocVu AI: ❌ Không tìm thấy git repo tại ~/hocvu');
    } else {
      const f = await runCmd('git', ['-C', repoDir, 'fetch', 'origin', 'main'], 30000);
      if (!f.ok) {
        outputs.push(`📦 HocVu AI: ❌ git fetch thất bại (${f.stderr || f.error})`);
      } else {
        const r = await runCmd('git', ['-C', repoDir, 'reset', '--hard', 'origin/main'], 15000);
        const rs = await restartService('hocvu', ctx);
        outputs.push(`📦 HocVu AI: ${r.ok ? 'Đã kéo bản mới nhất từ GitHub' : 'Lỗi reset'}\n${rs.message}`);
      }
    }
  }

  if (t === 'sotay' || t === 'all') {
    const repoDir = path.join(HOME, 'so-tay-nhieu-ky');
    if (!fs.existsSync(path.join(repoDir, '.git'))) {
      outputs.push('📝 Sổ Tay: ❌ Không tìm thấy git repo tại ~/so-tay-nhieu-ky');
    } else {
      const f = await runCmd('git', ['-C', repoDir, 'fetch', 'origin', 'main'], 30000);
      if (!f.ok) {
        outputs.push(`📝 Sổ Tay: ❌ git fetch lỗi (${f.stderr || f.error})`);
      } else {
        const r = await runCmd('git', ['-C', repoDir, 'reset', '--hard', 'origin/main'], 15000);
        const rs = await restartService('sotay', ctx);
        outputs.push(`📝 Sổ Tay: ${r.ok ? 'Đã kéo bản mới nhất từ GitHub' : 'Lỗi reset'}\n${rs.message}`);
      }
    }
  }

  if (t === 'bot2' || t === 'zalobot2' || t === 'all') {
    const repoDir = path.join(HOME, 'zalo-bot2');
    if (!fs.existsSync(path.join(repoDir, '.git'))) {
      outputs.push('🤖 Zalo Super Bot: ❌ Chưa gắn git repo tại ~/zalo-bot2.');
    } else {
      const oldH = (await runCmd('git', ['-C', repoDir, 'rev-parse', '--short', 'HEAD'], 5000)).stdout;
      const f = await runCmd('git', ['-C', repoDir, 'fetch', 'origin', 'main'], 30000);
      if (!f.ok) {
        outputs.push(`🤖 Zalo Super Bot: ❌ git fetch lỗi (${f.stderr || f.error})`);
      } else {
        const newH = (await runCmd('git', ['-C', repoDir, 'rev-parse', '--short', 'origin/main'], 5000)).stdout;
        if (oldH && newH && oldH === newH) {
          outputs.push(`🤖 Zalo Super Bot: Đã ở bản mới nhất (${newH}).`);
        } else {
          const r = await runCmd('git', ['-C', repoDir, 'reset', '--hard', 'origin/main'], 15000);
          if (!r.ok) {
            outputs.push(`🤖 Zalo Super Bot: ❌ Lỗi reset (${r.stderr || r.error})`);
          } else {
            outputs.push(`🤖 Zalo Super Bot: ✅ Đã cập nhật ${oldH || '?'} → ${newH}. Tự khởi động lại sau 2 giây...`);
            if (mode === 'systemd') {
              setTimeout(() => { runSystemctl('restart', 'zalobot2').catch(() => {}); }, 1500);
            }
          }
        }
      }
    }
  }

  if (!outputs.length) {
    return 'Cách dùng: deploy hocvu | deploy sotay | deploy bot2 | deploy all';
  }
  return outputs.join('\n\n');
}

async function runBackup() {
  const backupDir = path.join(HOME, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const stamp = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
    '-',
    String(now.getUTCHours()).padStart(2, '0'),
    String(now.getUTCMinutes()).padStart(2, '0'),
  ].join('');
  const outFile = path.join(backupDir, `vps-backup-${stamp}.tar.gz`);

  const sources = [];
  if (fs.existsSync(path.join(HOME, 'hocvu', 'data'))) sources.push('hocvu/data');
  if (fs.existsSync(path.join(HOME, 'so-tay-nhieu-ky', 'data'))) sources.push('so-tay-nhieu-ky/data');
  if (fs.existsSync(path.join(HOME, 'zalo-bot2', 'data.json'))) sources.push('zalo-bot2/data.json');
  if (!sources.length) return '❌ Không tìm thấy thư mục dữ liệu nào để sao lưu.';

  const args = [
    '-czf',
    outFile,
    '-C',
    HOME,
    '--exclude=hocvu/data/models',
    '--exclude=hocvu/data/audio/*.mp3',
    ...sources,
  ];
  const res = await runCmd('tar', args, 60000);
  if (!res.ok) return `❌ Sao lưu thất bại: ${res.stderr || res.error}`;

  const all = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('vps-backup-') && f.endsWith('.tar.gz'))
    .sort();
  while (all.length > 5) {
    const oldest = all.shift();
    try { fs.unlinkSync(path.join(backupDir, oldest)); } catch {}
  }

  const sizeKB = Math.round(fs.statSync(outFile).size / 1024);
  return `💾 SAO LƯU THÀNH CÔNG!\n• Tệp: ~/backups/${path.basename(outFile)}\n• Dung lượng: ${fmtNum(sizeKB)} KB\n• Đã bao gồm: ${sources.join(', ')}\n• Lưu tối đa 5 bản gần nhất (hiện có ${all.length} bản).`;
}

// ── Watchdog: Tự động giám sát & cảnh báo 24/7 ──
const monitorState = {
  failCounts: {},
  lastAlertAt: {},
  downFlags: {},
};

function getPauseFilePath() {
  return process.env.VPS_PAUSE_FILE || path.join(HOME, '.vps-paused-services.json');
}

function readPausedServicesSet() {
  const file = getPauseFilePath();
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) {
        return new Set(parsed.map((x) => String(x)));
      }
    }
  } catch {}
  return new Set(Array.isArray(db.monitor?.pausedServices) ? db.monitor.pausedServices : []);
}

function isServicePaused(key) {
  return readPausedServicesSet().has(String(key));
}

function setServicePaused(key, paused) {
  if (!db.monitor || typeof db.monitor !== 'object') {
    db.monitor = { enabled: true, autoHeal: true, intervalMin: 3, pausedServices: [] };
  }
  const set = readPausedServicesSet();
  if (paused) set.add(String(key));
  else set.delete(String(key));
  const arr = [...set];
  db.monitor.pausedServices = arr;
  saveDb();
  try {
    fs.writeFileSync(getPauseFilePath(), JSON.stringify(arr, null, 2), 'utf8');
  } catch {}
  monitorState.failCounts[key] = 0;
  monitorState.downFlags[key] = false;
  delete monitorState.lastAlertAt[key];
}

async function runMonitorCheck(ctx, { manual = false, notifyChatId = null } = {}) {
  const admins = notifyChatId ? [String(notifyChatId)] : getAdminIds();
  if (!admins.length) return 'Chưa cấu hình ADMIN_CHAT_IDS trong .env.';

  const alerts = [];
  const recoveries = [];
  const pausedNotes = [];
  const now = Date.now();
  const ALERT_COOLDOWN_MS = 15 * 60 * 1000;

  for (const [key, svc] of Object.entries(SERVICES)) {
    if (!svc.watch || !svc.healthUrl) continue;
    // Bỏ qua hoàn toàn các dịch vụ người dùng đã chủ động tắt bằng /stop
    if (isServicePaused(key)) {
      monitorState.failCounts[key] = 0;
      monitorState.downFlags[key] = false;
      if (manual) pausedNotes.push(`${svc.label} [${key}]`);
      continue;
    }

    const h = await checkHttpHealth(svc.healthUrl, ctx.httpReq);
    if (h && h.ok) {
      if (monitorState.downFlags[key]) {
        monitorState.downFlags[key] = false;
        monitorState.failCounts[key] = 0;
        recoveries.push(`✅ ${svc.label} đã hoạt động bình thường trở lại (${h.ms} ms).`);
      } else {
        monitorState.failCounts[key] = 0;
      }
      continue;
    }

    monitorState.failCounts[key] = (monitorState.failCounts[key] || 0) + 1;
    if (manual || monitorState.failCounts[key] >= 2) {
      if (isServicePaused(key)) continue;
      monitorState.downFlags[key] = true;
      const last = monitorState.lastAlertAt[key] || 0;
      if (manual || now - last >= ALERT_COOLDOWN_MS) {
        monitorState.lastAlertAt[key] = now;
        const autoHeal = db.monitor?.autoHeal !== false;
        let line = `🚨 CẢNH BÁO: ${svc.label} KHÔNG PHẢN HỒI!`;
        if (autoHeal && svc.allowRestart && !isServicePaused(key)) {
          const rs = await restartService(key, ctx);
          line += `\n↪️ Tự khôi phục: ${rs.message}`;
          if (rs.ok) {
            monitorState.downFlags[key] = false;
            monitorState.failCounts[key] = 0;
          }
        }
        alerts.push(line);
      }
    }
  }

  const mem = getMemoryStats();
  if (mem.availMB < 220) {
    const last = monitorState.lastAlertAt.ram || 0;
    if (manual || now - last >= ALERT_COOLDOWN_MS) {
      monitorState.lastAlertAt.ram = now;
      alerts.push(`⚠️ CẢNH BÁO RAM THẤP: Chỉ còn khả dụng ${mem.availMB}/${mem.totalMB} MB!`);
    }
  }

  const battery = await getBatteryInfo();
  if (battery && typeof battery.temperature === 'number' && battery.temperature >= 45) {
    const last = monitorState.lastAlertAt.temp || 0;
    if (manual || now - last >= ALERT_COOLDOWN_MS) {
      monitorState.lastAlertAt.temp = now;
      alerts.push(`🔥 CẢNH BÁO NÓNG MÁY: Pin đang ở ${battery.temperature.toFixed(1)}°C (${battery.percentage}%)!`);
    }
  }

  const messages = [...alerts, ...recoveries];
  if (messages.length && !manual) {
    const body = messages.join('\n\n');
    for (const adminId of admins) {
      await ctx.sendMessage(adminId, body).catch(() => {});
    }
  }

  if (manual) {
    const pauseFooter = pausedNotes.length ? `\n⏸️ Đang tắt chủ động (Watchdog bỏ qua): ${pausedNotes.join(', ')}` : '';
    return messages.length
      ? messages.join('\n\n') + pauseFooter
      : `🟢 Kiểm tra nhanh hoàn tất (${getManagerMode()}): Tất cả dịch vụ đang theo dõi đều khỏe mạnh (RAM khả dụng: ${mem.availMB}/${mem.totalMB} MB).${pauseFooter}`;
  }
  return '';
}

function startWatchdog(ctx) {
  if (!db.monitor) {
    db.monitor = { enabled: true, autoHeal: true, intervalMin: 3 };
    saveDb();
  }
  const intervalMs = Math.max(1, Number(db.monitor.intervalMin) || 3) * 60 * 1000;
  return setInterval(() => {
    if (db.monitor?.enabled === false) return;
    if (!getAdminIds().length) return;
    runMonitorCheck(ctx, { manual: false }).catch((err) => {
      console.error('Watchdog loi:', err.message);
    });
  }, intervalMs);
}

async function handleVpsOps(cmd, arg, user, chatId, ctx) {
  if (cmd === '/myid' || cmd === '/id') {
    await ctx.sendMessage(
      chatId,
      `🆔 Thông tin ID Zalo của bạn:\n• Chat ID: ${chatId}\n• User ID: ${user.id}\n\n👉 Nếu bạn là chủ VPS, thêm dòng sau vào ~/zalo-bot2/.env rồi khởi động lại bot:\nADMIN_CHAT_IDS=${chatId}`
    );
    return true;
  }

  const vpsCmds = ['/vps', '/sys', '/restart', '/stop', '/logs', '/deploy', '/backup', '/monitor'];
  if (!vpsCmds.includes(cmd)) return false;

  if (!isAdmin(chatId, user.id)) {
    const hasAdmins = getAdminIds().length > 0;
    await ctx.sendMessage(
      chatId,
      hasAdmins
        ? '⛔ Lệnh quản trị VPS chỉ dành cho chủ sở hữu bot (ADMIN_CHAT_IDS).'
        : `🔒 Chưa bật quyền quản trị VPS!\nHãy gõ myid để lấy ID, thêm ADMIN_CHAT_IDS=${chatId} vào ~/zalo-bot2/.env rồi khởi động lại zalobot2.`
    );
    return true;
  }

  if (cmd === '/vps' || cmd === '/sys') {
    await ctx.sendTyping(chatId);
    await ctx.sendMessage(chatId, await buildVpsReport(ctx));
    return true;
  }

  if (cmd === '/restart') {
    const target = arg.toLowerCase().trim();
    if (!target) {
      await ctx.sendMessage(chatId, 'Cách dùng: restart <hocvu | sotay | zalobot | ollama | all>');
      return true;
    }
    await ctx.sendTyping(chatId);
    if (target === 'all') {
      const results = [];
      for (const name of ['hocvu', 'sotay', 'zalobot']) {
        const r = await restartService(name, ctx);
        results.push(r.message);
      }
      await ctx.sendMessage(chatId, results.join('\n'));
      return true;
    }
    const r = await restartService(target, ctx);
    await ctx.sendMessage(chatId, r.message);
    return true;
  }

  if (cmd === '/stop') {
    const target = arg.toLowerCase().trim();
    if (!target) {
      await ctx.sendMessage(chatId, 'Cách dùng: stop <hocvu | sotay | zalobot | ollama>');
      return true;
    }
    await ctx.sendMessage(chatId, await stopService(target));
    return true;
  }

  if (cmd === '/logs') {
    const [nameRaw, linesRaw] = arg.toLowerCase().split(/\s+/).filter(Boolean);
    await ctx.sendTyping(chatId);
    await ctx.sendMessage(chatId, await readServiceLogs(nameRaw, linesRaw));
    return true;
  }

  if (cmd === '/deploy') {
    await ctx.sendTyping(chatId);
    await ctx.sendMessage(chatId, '🚀 Đang kéo code từ GitHub và cập nhật, chờ vài giây...');
    const report = await runDeploy(arg || 'hocvu', ctx);
    await ctx.sendMessage(chatId, report);
    return true;
  }

  if (cmd === '/backup') {
    await ctx.sendTyping(chatId);
    await ctx.sendMessage(chatId, await runBackup());
    return true;
  }

  if (cmd === '/monitor') {
    if (!db.monitor) db.monitor = { enabled: true, autoHeal: true, intervalMin: 3 };
    const sub = arg.toLowerCase().trim();
    if (sub === 'on') {
      db.monitor.enabled = true;
      saveDb();
      await ctx.sendMessage(chatId, '🟢 Đã BẬT chế độ tự động giám sát & cảnh báo VPS (mỗi 3 phút).');
    } else if (sub === 'off') {
      db.monitor.enabled = false;
      saveDb();
      await ctx.sendMessage(chatId, '⚪ Đã TẮT cảnh báo tự động.');
    } else if (sub === 'heal on') {
      db.monitor.autoHeal = true;
      saveDb();
      await ctx.sendMessage(chatId, '🛠️ Đã BẬT tự động khởi động lại khi web sập.');
    } else if (sub === 'heal off') {
      db.monitor.autoHeal = false;
      saveDb();
      await ctx.sendMessage(chatId, '🛠️ Đã TẮT tự khởi động lại (chỉ gửi cảnh báo).');
    } else if (sub === 'check') {
      await ctx.sendTyping(chatId);
      await ctx.sendMessage(chatId, await runMonitorCheck(ctx, { manual: true, notifyChatId: chatId }));
    } else if (sub.startsWith('pause ') || sub.startsWith('resume ')) {
      const [act, rawSvc] = sub.split(/\s+/);
      const svcKey = resolveServiceKey(rawSvc);
      if (!SERVICES[svcKey]) {
        await ctx.sendMessage(chatId, `❌ Không tìm thấy dịch vụ "${rawSvc || ''}".`);
      } else {
        setServicePaused(svcKey, act === 'pause');
        await ctx.sendMessage(
          chatId,
          act === 'pause'
            ? `⏸️ Đã tạm dừng Watchdog cho ${SERVICES[svcKey].label} [${svcKey}] (sẽ không tự khởi động lại).`
            : `▶️ Đã bật lại Watchdog theo dõi ${SERVICES[svcKey].label} [${svcKey}].`
        );
      }
    } else {
      const pausedList = [...readPausedServicesSet()];
      await ctx.sendMessage(
        chatId,
        [
          `🛡️ GIÁM SÁT VPS TỰ ĐỘNG (${getManagerMode()})`,
          `• Trạng thái: ${db.monitor.enabled ? '🟢 Đang bật' : '⚪ Đang tắt'} (chu kỳ ${db.monitor.intervalMin || 3} phút)`,
          `• Tự hồi phục (Auto-heal): ${db.monitor.autoHeal !== false ? '🟢 Đang bật' : '⚪ Đang tắt'}`,
          `• Theo dõi: hocvu (8000), sotay (3000), zalobot (3001), RAM khả dụng < 220 MB`,
          ...(pausedList.length ? [`• ⏸️ Đang tắt chủ động (bỏ qua): ${pausedList.join(', ')}`] : []),
          '',
          '👉 Lệnh: monitor check | monitor on | monitor off | monitor heal on/off | monitor pause/resume <dịch vụ>',
        ].join('\n')
      );
    }
    return true;
  }

  return false;
}

module.exports = { handleVpsOps, startWatchdog, runMonitorCheck, isAdmin, getManagerMode, isServicePaused, setServicePaused };

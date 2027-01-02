/* 保守型自动同步（autosync）
 * 规则（与用户确认口径一致）：
 *  1. 本机保存后延时 10 秒自动「上传」到云端（连续改动会重新计时）。
 *  2. App 启动时比对云端 updated_at 与本机保存时间：
 *     - 云端更新、且本机自上次同步后没改动 → 自动「下载」并刷新页面；
 *     - 本机有改动、云端没动 → 走第 1 条自动上传；
 *     - 两边都改过 → 弹出询问条，不自动决定。
 *  3. 覆盖本机前自动留一版快照，可回滚。
 * 依赖：YHCore（core.js）里的 Cloud / normalizeDB / STORAGE_KEY；不修改 app.js。
 */
(function () {
  const C = window.YHCore;
  if (!C || !C.Cloud) return;

  const BASE_KEY = 'yh_auto_sync_v1';        // { localAt, cloudAt, at }
  const NOTICE_KEY = 'yh_auto_notice';
  const SNAP_KEY = 'yh_device_registry_snapshots';
  const SNAP_MAX = 12;
  const PUSH_DELAY = 10000;                  // 保存后延时 10 秒
  const POLL_MS = 1500;

  let pushing = false;
  let pendingTimer = null;
  let lastSeenRaw = null;
  let booted = false;

  const t = s => { const n = Date.parse(s || ''); return Number.isFinite(n) ? n : 0; };

  function rawLocal() { try { return localStorage.getItem(C.STORAGE_KEY); } catch (e) { return null; } }
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 忽略 */ } }

  function localState() {
    const raw = rawLocal();
    if (!raw) return { raw: null, db: null, at: '' };
    let db = null;
    try { db = JSON.parse(raw); } catch (e) { return { raw, db: null, at: '' }; }
    return { raw, db, at: (db && db.meta && db.meta.updatedAt) || '' };
  }

  function saveBaseline(localAt, cloudAt) {
    writeJSON(BASE_KEY, { localAt: localAt || '', cloudAt: cloudAt || '', at: new Date().toISOString() });
  }
  function baseline() { return readJSON(BASE_KEY); }

  /* ---------- 轻提示 ---------- */
  let bar = null;
  function hideBar() { if (bar) { bar.remove(); bar = null; } }
  function flash(text, kind, ms) {
    hideBar();
    bar = document.createElement('div');
    const warn = kind === 'warn';
    bar.style.cssText = [
      'position:fixed', 'left:12px', 'right:12px', 'bottom:84px', 'z-index:80',
      'padding:10px 14px', 'border-radius:12px', 'font-size:13px', 'line-height:1.5',
      'display:flex', 'gap:10px', 'align-items:center', 'justify-content:space-between',
      'box-shadow:0 6px 24px rgba(15,23,42,.18)',
      'background:' + (warn ? '#fff1f2' : '#ecfdf5'),
      'color:' + (warn ? '#9f1239' : '#065f46'),
      'border:1px solid ' + (warn ? '#fecdd3' : '#a7f3d0')
    ].join(';');
    bar.innerHTML = '<span>' + text + '</span>';
    const close = document.createElement('button');
    close.textContent = '×';
    close.style.cssText = 'border:0;background:transparent;font-size:18px;line-height:1;color:inherit;padding:0 2px';
    close.onclick = hideBar;
    bar.appendChild(close);
    document.body.appendChild(bar);
    setTimeout(() => { if (bar) hideBar(); }, ms || 3200);
  }

  /* ---------- 云端读取（不产生副作用，不写 Cy 的 lastSync） ---------- */
  async function fetchCloud() {
    if (!C.Cloud.enabled()) return null;
    const c = C.Cloud.cfg() || {};
    if (C.Cloud.provider() === 'supabase') {
      const rowId = String(c.rowId || 'main');
      const url = C.Cloud._supaUrl('') + '?id=eq.' + encodeURIComponent(rowId) + '&select=payload,updated_at';
      const res = await fetch(url, { headers: C.Cloud._supaHeaders(), cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rows = await res.json();
      if (!Array.isArray(rows) || !rows.length) return { empty: true, cloudAt: '', db: null };
      const row = rows[0] || {};
      const payload = row.payload || {};
      return { empty: false, cloudAt: row.updated_at || payload.savedAt || '', db: C.normalizeDB(payload.data || payload) };
    }
    const res = await fetch(c.url, { headers: c.token ? { Authorization: 'Bearer ' + c.token } : {}, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    return { empty: false, cloudAt: j.savedAt || '', db: C.normalizeDB(j.data || j) };
  }

  /* ---------- 覆盖前留快照 ---------- */
  function addSnapshot(prevRaw) {
    if (!prevRaw) return;
    try {
      let arr = readJSON(SNAP_KEY);
      if (!Array.isArray(arr)) arr = [];
      let devices = 0;
      try { devices = (JSON.parse(prevRaw).devices || []).length; } catch (e) { devices = 0; }
      arr.push({ at: new Date().toISOString(), json: prevRaw, devices, size: String(prevRaw).length });
      while (arr.length > SNAP_MAX) arr.shift();
      localStorage.setItem(SNAP_KEY, JSON.stringify(arr));
    } catch (e) { /* 空间不足就放弃留档，但流程继续 */ }
  }

  /* ---------- 上传 ---------- */
  function off() { return window.YH_AUTOSYNC_OFF === true; }

  function schedule(delay) {
    if (off()) return;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pendingTimer = null; pushNow(); }, delay == null ? PUSH_DELAY : delay);
  }

  async function pushNow() {
    if (off()) return;
    if (pushing || !C.Cloud.enabled()) return;
    const ls = localState();
    if (!ls.db) return;
    pushing = true;
    try {
      const db = C.normalizeDB(ls.db);
      const out = await C.Cloud.push(db);
      lastSeenRaw = rawLocal();
      let cloudAt = (out && out.savedAt) || '';
      try { const cl = await fetchCloud(); if (cl && cl.cloudAt) cloudAt = cl.cloudAt; } catch (e) { /* 用 push 返回的时间兜底 */ }
      saveBaseline(ls.at, cloudAt);
      flash('已自动上传到云端');
    } catch (e) {
      flash('自动上传失败：' + e.message + '，稍后重试', 'warn', 5000);
      schedule(30000);
    } finally {
      pushing = false;
    }
  }

  /* ---------- 下载并覆盖本机 ---------- */
  function applyCloud(cloud) {
    const ls = localState();
    addSnapshot(ls.raw);
    try {
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(cloud.db));
    } catch (e) {
      flash('写入本机失败：' + e.message, 'warn', 5000);
      return;
    }
    saveBaseline((cloud.db.meta && cloud.db.meta.updatedAt) || '', cloud.cloudAt || '');
    localStorage.setItem(NOTICE_KEY, JSON.stringify({ text: '已从云端更新', kind: 'ok' }));
    location.reload();
  }

  /* ---------- 冲突询问条 ---------- */
  function conflict(localAt, cloudAt) {
    hideBar();
    bar = document.createElement('div');
    bar.style.cssText = [
      'position:fixed', 'left:12px', 'right:12px', 'bottom:84px', 'z-index:80',
      'padding:12px 14px', 'border-radius:14px', 'font-size:13px', 'line-height:1.6',
      'background:#fffbeb', 'color:#78350f', 'border:1px solid #fde68a',
      'box-shadow:0 6px 24px rgba(15,23,42,.18)'
    ].join(';');
    const fmt = s => (t(s) ? new Date(t(s)).toLocaleString('zh-CN') : '未知');
    bar.innerHTML = '<div style="margin-bottom:8px"><b>云端有更新，本机也改过</b><br>'
      + '本机最后保存：' + fmt(localAt) + '<br>云端最后保存：' + fmt(cloudAt)
      + '<br>要用哪一份？（自动同步不会替你决定）</div>';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';

    const b1 = document.createElement('button');
    b1.textContent = '用云端覆盖本机';
    b1.style.cssText = 'flex:1;min-width:120px;padding:9px 12px;border-radius:10px;border:1px solid #0d9488;background:#0d9488;color:#fff;font-size:13px';
    b1.onclick = async () => {
      hideBar();
      try { const cl = await fetchCloud(); if (cl && !cl.empty) applyCloud(cl); else flash('云端数据读取失败', 'warn'); }
      catch (e) { flash('下载失败：' + e.message, 'warn', 5000); }
    };

    const b2 = document.createElement('button');
    b2.textContent = '保留本机并上传';
    b2.style.cssText = 'flex:1;min-width:120px;padding:9px 12px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:13px';
    b2.onclick = () => { hideBar(); pushNow(); };

    const b3 = document.createElement('button');
    b3.textContent = '先不处理';
    b3.style.cssText = 'padding:9px 12px;border-radius:10px;border:1px solid #e2e8f0;background:#fff;color:#64748b;font-size:13px';
    b3.onclick = hideBar;

    row.appendChild(b1); row.appendChild(b2); row.appendChild(b3);
    bar.appendChild(row);
    document.body.appendChild(bar);
  }

  /* ---------- 手动同步后对齐基线（避免把刚下载的版本又推回去） ---------- */
  /**
   * 手动「下载云端数据」或「上传本机数据」成功后调用：
   * - 取消已经在排队中的自动上传
   * - 把 lastSeenRaw 与基线（localAt / cloudAt）对齐到这一刻的两份数据
   * 效果：手动下载后不会紧接着自动回传；下次只有本机真的改了数据才上传。
   */
  function markSynced(localAt, cloudAt) {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    lastSeenRaw = rawLocal();
    saveBaseline(localAt || '', cloudAt || '');
  }

  /* ---------- 启动检查 ---------- */
  async function bootstrap() {
    if (off()) return;
    if (!C.Cloud.enabled()) return;
    if (pendingTimer || pushing) return;          // 本机有待上传改动，先不做下载判断
    const ls = localState();
    let cloud;
    try { cloud = await fetchCloud(); } catch (e) { return; }   // 网络问题不打扰
    if (!cloud || cloud.empty) { if (ls.db) schedule(2000); return; }

    const base = baseline();
    const cloudT = t(cloud.cloudAt);
    const localT = t(ls.at);

    if (!base) {
      const hasLocal = !!(ls.db && (ls.db.devices || []).length);
      if (!hasLocal) return applyCloud(cloud);                    // 本机空的，直接接收云端
      if (cloudT && localT && cloudT > localT) return conflict(ls.at, cloud.cloudAt);
      saveBaseline(ls.at, cloud.cloudAt);
      if (!cloudT) return schedule(2000);                         // 云端没有时间戳，按本机为准上传
      return;
    }

    const localChanged = (ls.at || '') !== (base.localAt || '');
    const cloudChanged = (cloud.cloudAt || '') !== (base.cloudAt || '');

    if (cloudChanged && !localChanged) return applyCloud(cloud);
    if (localChanged && !cloudChanged) return schedule(2000);
    if (cloudChanged && localChanged) return conflict(ls.at, cloud.cloudAt);
  }

  /* ---------- 轮询本机改动 ---------- */
  function startPoll() {
    lastSeenRaw = rawLocal();
    setInterval(() => {
      const raw = rawLocal();
      if (raw === lastSeenRaw) return;
      lastSeenRaw = raw;
      if (!C.Cloud.enabled()) return;
      if (!raw) return;
      schedule();                                   // 保存后延时 10 秒上传
    }, POLL_MS);
  }

  function showNotice() {
    try {
      const n = readJSON(NOTICE_KEY);
      if (!n || !n.text) return;
      localStorage.removeItem(NOTICE_KEY);
      setTimeout(() => flash(n.text, n.kind === 'warn' ? 'warn' : 'ok'), 600);
    } catch (e) { /* 忽略 */ }
  }

  function init() {
    if (booted) return;
    // ?nosync=1：自动化测试/调试时彻底关掉自动同步，避免写脏真实云端
    if (/[?&]nosync=1/.test(location.search)) { window.YH_AUTOSYNC_OFF = true; return; }
    booted = true;
    showNotice();
    startPoll();
    bootstrap();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (pendingTimer || pushing) return;
      bootstrap();
    });
    window.addEventListener('online', () => { if (!pendingTimer) bootstrap(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.YHAutoSync = {
    version: '1.1',
    pushNow,
    schedule,
    check: bootstrap,
    baseline,
    markSynced,
    _flash: flash
  };
})();

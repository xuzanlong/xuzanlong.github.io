/* 设备出货登记系统 — 核心逻辑层（无 DOM 依赖，可单独测试）
 * 规则依据：项目内《设备登记系统基本需求.docx》《游戏设备信息登记系统方案.docx》
 */
(function (root) {
  'use strict';

  // ---------------- 日期与数字 ----------------
  const pad2 = n => String(n).padStart(2, '0');

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseD(s) {
    if (!s) return null;
    const m = String(s).trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }

  function fmtD(s) {
    if (!s) return '—';
    const m = String(s).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : String(s);
  }

  function ds(d) {
    if (!d) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function addDays(d, n) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }

  /** 加自然月；遇到目标月没有该日（如 1/31 + 1 月）取当月最后一天 */
  function addMonthsClamp(d, n) {
    const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    const first = new Date(y, m + n, 1);
    const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return new Date(first.getFullYear(), first.getMonth(), Math.min(day, lastDay));
  }

  /** 授权到期日 = 起始日 + 授权时长（天）− 1 天（到期日含当天；20 天 = 起 1 号到 20 号） */
  function authEndFrom(startStr, days) {
    const s = parseD(startStr);
    const n = Math.round(Number(days) || 0);
    if (!s || n <= 0) return '';
    return ds(addDays(s, n - 1));
  }

  /** b − a 的天数（按自然日） */
  function daysBetween(aStr, bStr) {
    const a = parseD(aStr), b = parseD(bStr);
    if (!a || !b) return null;
    return Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) -
      new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }

  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

  function money(n) {
    const v = round2(n);
    const s = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
    return (v < 0 ? '-' : '') + '¥' + s;
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /** 授权时长：1~30 天，不填用默认（20 天） */
  function clampDays(v, dft) {
    const n = Math.round(Number(v));
    const base = Math.round(Number(dft) || 20);
    if (!(n > 0)) return Math.min(30, Math.max(1, base));
    return Math.min(30, Math.max(1, n));
  }

  /** 提醒周期：1~10 天，不填用默认（2 天） */
  function clampRemind(v, dft) {
    const n = Math.round(Number(v));
    const base = Math.round(Number(dft) || 2);
    if (!(n > 0)) return Math.min(10, Math.max(1, base));
    return Math.min(10, Math.max(1, n));
  }

  // ---------------- 数据仓库 ----------------
  const STORAGE_KEY = 'yh_device_registry_v2';
  const CLOUD_KEY = 'yh_device_registry_cloud';

  const STATUS = { NORMAL: '正常', DUE: '待收款', CALC: '待寄授权计算器', DONE: '已结清', RETURNED: '已退货' };
  const MODE = { INST: '货款分期', SHARE: '合作分成' };

  function blankDB() {
    return {
      schema: 2,
      meta: {
        company: '广州赢和动漫科技有限公司',
        defaultAuthDays: 20,
        defaultRemindDays: 2,
        updatedAt: new Date().toISOString()
      },
      devices: [],
      payments: []
    };
  }

  function normalizeDB(raw) {
    const db = Object.assign(blankDB(), raw || {});
    db.meta = Object.assign(blankDB().meta, raw && raw.meta ? raw.meta : {});
    db.meta.defaultAuthDays = Math.min(30, Math.max(1, Math.round(Number(db.meta.defaultAuthDays) || 20)));
    db.meta.defaultRemindDays = Math.min(10, Math.max(1, Math.round(Number(db.meta.defaultRemindDays) || 2)));
    delete db.meta.defaultMonths;
    db.devices = Array.isArray(db.devices) ? db.devices : [];
    db.payments = Array.isArray(db.payments) ? db.payments : [];
    db.devices.forEach(d => {
      d.mode = d.mode === MODE.SHARE || d.mode === 'share' ? MODE.SHARE : MODE.INST;
      d.received = Number(d.received) || 0;
      d.totalAmount = Number(d.totalAmount) || 0;
      d.downPayment = Number(d.downPayment) || 0;
      // 收款比例：合同约定的「每期按营收百分比」，只作记录，不参与任何金额计算
      d.collectRate = Number(d.collectRate != null ? d.collectRate : d.shareRate) || 0;
      // 币值：出厂记录时确认的「本场地币值」，非必填、自由填写，只作记录
      d.coinValue = String(d.coinValue == null ? '' : d.coinValue).trim().slice(0, 40);
      // 出货人：谁发的这台机器，非必填、只作记录（也用于台账筛选）
      d.shipper = String(d.shipper == null ? '' : d.shipper).trim().slice(0, 20);
      // 设备押金：仅合作分成模式使用，只作记录，不参与待收/实收计算
      d.deposit = Number(d.deposit) || 0;
      // 授权时长单位为「天」，1~30 天；老数据按原到期日反推等价天数，保证到期日不变
      if (d.authDays == null || !(Number(d.authDays) > 0)) {
        const span = d.authStart && d.authEnd ? daysBetween(d.authStart, d.authEnd) : null;
        const legacy = d.authMonths ? Math.round(Number(d.authMonths) * 30) : null;
        d.authDays = span != null && span > 0 ? span + 1 : (legacy || Number(db.meta.defaultAuthDays) || 20);
      }
      d.authDays = Math.min(30, Math.max(1, Math.round(Number(d.authDays) || 20)));
      delete d.authMonths;
      d.remindDays = Math.min(10, Math.max(1, Number(d.remindDays == null ? db.meta.defaultRemindDays : d.remindDays) || 2));
      d.qty = Number(d.qty) || 1;
      d.pieceIndex = Number(d.pieceIndex) || 1;
      d.returned = !!d.returned;
      d.calculatorSent = !!d.calculatorSent;
      // 「只授权、未收款」标记：本次打了码但钱还没到，余款一直挂在待收款里，直到结算
      d.authOnlyPending = !!d.authOnlyPending;
      d.lastAuthDate = d.lastAuthDate || '';
      delete d.nextDueDate; // 收款节点由授权到期控制，不再单独存「约定收款日」
    });
    return db;
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return blankDB();
      return normalizeDB(JSON.parse(raw));
    } catch (e) {
      console.warn('读取本地数据失败', e);
      return blankDB();
    }
  }

  // ---------------- 本地快照 / 备份状态 ----------------
  const SNAP_KEY = 'yh_device_registry_snapshots';
  const BACKUP_KEY = 'yh_device_registry_last_backup';
  const SNAP_MAX = 12;

  function readSnaps() {
    try {
      const raw = localStorage.getItem(SNAP_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function writeSnaps(arr) {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(arr)); return true; }
    catch (e) { console.warn('快照写入失败', e); return false; }
  }

  /** 存进 localStorage；空间不足时先丢最老的快照再试一次 */
  function safeSet(key, val) {
    try { localStorage.setItem(key, val); return true; }
    catch (e) {
      const arr = readSnaps();
      if (arr.length) { writeSnaps(arr.slice(-1)); }
      try { localStorage.setItem(key, val); return true; }
      catch (e2) { throw new Error('浏览器存储空间不足，请先导出备份并清理快照'); }
    }
  }

  function snapMeta(json) {
    let devices = 0;
    try { devices = (JSON.parse(json).devices || []).length; } catch (e) { devices = 0; }
    return { devices, size: String(json || '').length };
  }

  /**
   * 保存数据。默认在写入前把「上一版」留成一条快照，改动可以回滚。
   * opts.snapshot === false 时不留快照（例如恢复快照本身）。
   */
  function saveDB(db, opts) {
    opts = opts || {};
    db.meta.updatedAt = new Date().toISOString();
    const next = JSON.stringify(db);
    const prev = localStorage.getItem(STORAGE_KEY);
    if (opts.snapshot !== false && prev && prev !== next) {
      const arr = readSnaps();
      arr.push(Object.assign({ at: new Date().toISOString(), json: prev }, snapMeta(prev)));
      while (arr.length > SNAP_MAX) arr.shift();
      writeSnaps(arr);
    }
    safeSet(STORAGE_KEY, next);
    return db;
  }

  /** 快照列表（新的在后）：只返回摘要，不带全文 */
  function listSnapshots() {
    return readSnaps().map((s, i) => ({
      index: i,
      at: s.at || '',
      devices: Number(s.devices) || 0,
      size: Number(s.size) || 0,
      payments: (() => { try { return (JSON.parse(s.json).payments || []).length; } catch (e) { return 0; } })()
    }));
  }

  /** 回滚到某个快照：当前数据也会先留一版，万一回滚错了还能再回来 */
  function restoreSnapshot(index) {
    const arr = readSnaps();
    const snap = arr[Number(index)];
    if (!snap || !snap.json) throw new Error('快照不存在或已过期');
    const prev = localStorage.getItem(STORAGE_KEY);
    if (prev) {
      const keep = readSnaps();
      keep.push(Object.assign({ at: new Date().toISOString(), json: prev }, snapMeta(prev)));
      while (keep.length > SNAP_MAX) keep.shift();
      writeSnaps(keep);
    }
    safeSet(STORAGE_KEY, snap.json);
    return loadDB();
  }

  function clearSnapshots() { writeSnaps([]); }

  /** 记录一次成功导出备份（JSON / Excel 都算） */
  function markBackup() {
    try { localStorage.setItem(BACKUP_KEY, new Date().toISOString()); } catch (e) { /* 忽略 */ }
  }

  function lastBackupAt() {
    try { return localStorage.getItem(BACKUP_KEY) || ''; } catch (e) { return ''; }
  }

  /** 距上次导出备份多少天；从未备份返回 null */
  function backupAgeDays(today) {
    const at = lastBackupAt();
    if (!at) return null;
    const d = daysBetween(String(at).slice(0, 10), today || todayStr());
    return d == null ? null : d;
  }

  // ---------------- 业务计算 ----------------
  /** 待收余款：合作分成模式无收款总额限制，视为 0 */
  function remaining(dev) {
    if (dev.mode === MODE.SHARE) return 0;
    return Math.max(0, round2((Number(dev.totalAmount) || 0) - (Number(dev.received) || 0)));
  }

  function statusOf(dev) {
    if (dev.returned) return STATUS.RETURNED;
    if (dev.mode === MODE.SHARE) return STATUS.NORMAL;
    const rem = remaining(dev);
    if (rem > 0) return STATUS.DUE;
    if (!dev.calculatorSent) return STATUS.CALC;
    return STATUS.DONE;
  }

  /** 授权剩余天数（相对 today；已到期为负） */
  function daysLeft(dev, today) {
    if (!dev.authEnd) return null;
    return daysBetween(today || todayStr(), dev.authEnd);
  }

  function remindDate(dev) {
    if (!dev.authEnd) return '';
    return ds(addDays(parseD(dev.authEnd), -(Number(dev.remindDays) || 0)));
  }

  /** 单台设备的提醒条目 */
  function remindersOf(dev, today) {
    today = today || todayStr();
    const out = [];
    if (dev.returned) return out;
    const st = statusOf(dev);
    if (st === STATUS.DONE) return out; // 已结清后不再提醒（需求：确认寄出后不再提醒）

    // 1) 授权到期提醒
    if (dev.authEnd) {
      const left = daysLeft(dev, today);
      const trigger = remindDate(dev);
      if (trigger && daysBetween(trigger, today) >= 0) {
        out.push({
          type: 'auth',
          level: left < 0 ? 'danger' : (left <= 3 ? 'danger' : 'warn'),
          title: left < 0 ? '授权已过期' : '授权即将到期',
          detail: left < 0 ? `已过期 ${Math.abs(left)} 天（到期日 ${fmtD(dev.authEnd)}）`
            : `剩 ${left} 天（到期日 ${fmtD(dev.authEnd)}）`
        });
      }
    }
    // 2) 待收提醒：收款节点就是授权到期（到期要打码，打码即收这一期的钱），
    //    所以这里和授权提醒同一个触发窗口，不另设「约定收款日」。
    //    已「只授权、未收款」的设备，钱欠着就一直挂着，直到结算（含 0 元结算）为止。
    const isShare = dev.mode === MODE.SHARE;
    const gate = dev.authEnd ? remindDate(dev) : '';
    const inWindow = !gate || daysBetween(gate, today) >= 0;
    const left = daysLeft(dev, today);
    const authDay = fmtD(dev.lastAuthDate || dev.authStart);

    if (dev.mode === MODE.INST) {
      const rem = remaining(dev);
      if (rem > 0) {
        if (dev.authOnlyPending) {
          out.push({
            type: 'money', level: 'danger', title: '已授权未收款',
            detail: `待收 ${money(rem)}（${authDay} 已打码，待结算）`
          });
        } else if (inWindow) {
          out.push({
            type: 'money',
            level: left != null && left < 0 ? 'danger' : 'warn',
            title: '待收余款',
            detail: `待收 ${money(rem)}` + (dev.authEnd ? `（授权到期 ${fmtD(dev.authEnd)}）` : '')
          });
        }
      } else if (!dev.calculatorSent) {
        // 3) 货款收齐 → 待寄授权计算器
        out.push({
          type: 'calc',
          level: 'info',
          title: '货款已收齐',
          detail: '待确认寄出授权计算器'
        });
      }
    } else if (dev.authOnlyPending) {
      // 合作分成：分成金额由老板按营收人工核定，系统只负责提醒"这一期还没结算"
      out.push({
        type: 'money', level: 'danger', title: '已授权未结算',
        detail: `本期分成待结算（${authDay} 已打码，金额按营收自行核定）`
      });
    } else if (inWindow) {
      out.push({
        type: 'money', level: 'warn', title: '本期分成待结算',
        detail: '按营收核定本期分成后登记实收（没收就按 0 元结算）'
      });
    }
    return out;
  }

  function buildReminderList(db, today) {
    today = today || todayStr();
    const list = [];
    db.devices.forEach(dev => {
      const items = remindersOf(dev, today);
      if (!items.length) return;
      list.push({ dev, items, priority: Math.min.apply(null, items.map(i => ({ danger: 0, warn: 1, info: 2 }[i.level]))) });
    });
    list.sort((a, b) => a.priority - b.priority || String(a.dev.authEnd).localeCompare(String(b.dev.authEnd)));
    return list;
  }

  // ---------------- 出库单号 ----------------
  function nextOrderNo(db, shipDate) {
    const d = parseD(shipDate) || new Date();
    const prefix = 'YH-' + String(d.getFullYear()).slice(2) + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-';
    let max = 0;
    (db.devices || []).forEach(dev => {
      const no = String(dev.orderNo || '');
      if (no.indexOf(prefix) === 0) {
        const tail = no.slice(prefix.length).match(/^(\d+)/);
        if (tail) max = Math.max(max, Number(tail[1]));
      }
    });
    return prefix + pad2(max + 1);
  }

  // ---------------- 建档 ----------------
  /**
   * 由表单数据创建设备记录。
   * 同单多台：机器编号可填多个（换行/逗号分隔），每台一条记录，共用单号，件数自动记录。
   */
  function createDevices(db, form) {
    const machineNos = splitMachines(form.machineNo);
    const n = Math.max(1, machineNos.length);
    const shipDate = form.shipDate || todayStr();
    const orderNo = (form.orderNo || nextOrderNo(db, shipDate)).trim();
    const authDays = clampDays(form.authDays, db.meta.defaultAuthDays);
    const remindDays = clampRemind(form.remindDays, db.meta.defaultRemindDays);
    const isShare = form.mode === MODE.SHARE;
    const total = isShare ? 0 : round2(form.totalAmount);
    const down = isShare ? 0 : round2(form.downPayment);
    const now = new Date().toISOString();
    const created = [];

    let downLeft = down, totalLeft = total;
    for (let i = 0; i < n; i++) {
      const totalPart = i === n - 1 ? totalLeft : round2(total / n);
      const downPart = i === n - 1 ? downLeft : round2(down / n);
      totalLeft = round2(totalLeft - totalPart);
      downLeft = round2(downLeft - downPart);

      const dev = {
        id: uid(),
        orderNo,
        shipDate,
        customer: (form.customer || '').trim(),
        contact: (form.contact || '').trim(),
        phone: (form.phone || '').trim(),
        machineName: (form.machineName || '').trim(),
        machineNo: machineNos[i] || '',
        qty: n,
        pieceIndex: i + 1,
        destProvince: (form.destProvince || '').trim(),
        destCity: (form.destCity || '').trim(),
        destAddr: (form.destAddr || '').trim(),
        carrier: (form.carrier || '').trim(),
        note: (form.note || '').trim(),
        mode: isShare ? MODE.SHARE : MODE.INST,
        totalAmount: totalPart,
        downPayment: downPart,
        collectRate: Number(form.collectRate != null ? form.collectRate : form.shareRate) || 0,
        coinValue: String(form.coinValue == null ? '' : form.coinValue).trim().slice(0, 40),
        shipper: String(form.shipper == null ? '' : form.shipper).trim().slice(0, 20),
        deposit: isShare ? (Number(form.deposit) || 0) : 0,
        received: isShare ? 0 : downPart,
        authDays,
        authStart: shipDate,
        authEnd: authEndFrom(shipDate, authDays),
        remindDays,
        calculatorSent: false,
        calculatorSentDate: '',
        calculatorTrackingNo: '',
        authOnlyPending: false,
        lastAuthDate: shipDate,
        returned: false,
        returnedAt: '',
        createdAt: now,
        updatedAt: now
      };
      db.devices.push(dev);
      created.push(dev);

      if (!isShare && downPart > 0) {
        db.payments.push({
          id: uid(),
          deviceId: dev.id,
          machineNo: dev.machineNo,
          customer: dev.customer,
          date: shipDate,
          type: '首付款',
          amount: downPart,
          receivedAfter: downPart,
          remainingAfter: remaining(dev),
          authStart: dev.authStart,
          authEnd: dev.authEnd,
          note: '建档时登记首付款',
          createdAt: now
        });
      }
    }
    return created;
  }

  function splitMachines(str) {
    return String(str || '')
      .split(/[\n,，、;；]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  /**
   * 结算：登记本次实际收款。
   * - 没点过「授权」时，结算本身就是「授权 + 收款」：授权按结算日重新计时（不叠加）
   * - 已经点过「授权」时，这一期的授权期已从授权日起算，结算只记钱，不再重算授权
   * 实际回款按「首付款 + 各期实际收款」累计，与合同约定的收款比例无关（比例只作记录）。
   * 合作分成没有设备总款，因此不设待收上限，也不产生「收齐」状态。
   * @returns {{payment:object, dev:object}}
   */
  function settle(db, dev, input) {
    const date = input.date || todayStr();
    // 授权起始日可与结算日不同：补录时结算日按真实收款日记、授权按当时实际授权日记
    const authStart = input.authStart || date;
    const isShare = dev.mode === MODE.SHARE;
    const amount = Math.max(0, round2(input.amount));
    const remBefore = remaining(dev);

    if (!isShare && amount > remBefore) {
      throw new Error('本次收款不能大于待收余款 ' + money(remBefore));
    }

    // 之前已经点过「授权」：这一期的码已经给了，授权期从那天起算，
    // 结算只记钱、不再重算授权（否则等于一天给两次授权、白送一个周期）。
    const alreadyAuthorized = !!dev.authOnlyPending;

    dev.received = round2((Number(dev.received) || 0) + amount);
    if (!alreadyAuthorized) {
      dev.authStart = authStart;
      dev.authEnd = authEndFrom(authStart, dev.authDays);
      dev.lastAuthDate = authStart;
    }
    // 结算即完成本期的「授权 + 收款」，未收款标记清掉
    dev.authOnlyPending = false;
    dev.updatedAt = new Date().toISOString();

    const pay = {
      id: uid(),
      deviceId: dev.id,
      machineNo: dev.machineNo,
      customer: dev.customer,
      date,
      type: amount > 0 ? (isShare ? '分成收款' : '收款')
        : (remBefore > 0 || isShare ? '结算（本期未收款）' : '授权续期'),
      amount,
      receivedAfter: dev.received,
      remainingAfter: remaining(dev),
      authStart: dev.authStart,
      authEnd: dev.authEnd,
      note: input.note || '',
      createdAt: new Date().toISOString()
    };
    db.payments.push(pay);
    return { payment: pay, dev };
  }

  /**
   * 只授权、不结算：本次已经打码（客户拿到授权），但钱还没收到。
   * - 授权按「授权日」重新计时（不叠加），和结算一样重新给一个完整周期
   * - 不登记收款、不改已收/余款，因此「本次结算」并没有完成
   * - 打上 authOnlyPending 标记，余款在提醒页的待收款里一直挂着，直到结算
   * @returns {{payment:object, dev:object}}
   */
  function authorize(db, dev, input) {
    input = input || {};
    const date = input.date || todayStr();
    dev.authStart = date;
    dev.authEnd = authEndFrom(date, dev.authDays);
    dev.lastAuthDate = date;
    dev.authOnlyPending = dev.mode === MODE.SHARE ? true : remaining(dev) > 0; // 余款已收齐的分期设备授权不算「未收款」
    dev.updatedAt = new Date().toISOString();

    const pay = {
      id: uid(),
      deviceId: dev.id,
      machineNo: dev.machineNo,
      customer: dev.customer,
      date,
      type: '授权（未收款）',
      amount: 0,
      receivedAfter: dev.received,
      remainingAfter: remaining(dev),
      authStart: dev.authStart,
      authEnd: dev.authEnd,
      note: input.note || '本次已授权，款项未收，待在提醒页结算',
      createdAt: new Date().toISOString()
    };
    db.payments.push(pay);
    return { payment: pay, dev };
  }

  /** 确认寄出授权计算器 → 已结清，此后不再提醒 */
  function confirmCalculatorSent(db, dev, input) {
    input = input || {};
    const date = input.date || todayStr();
    dev.calculatorSent = true;
    dev.calculatorSentDate = date;
    dev.calculatorTrackingNo = (input.trackingNo || '').trim();
    dev.updatedAt = new Date().toISOString();
    const pay = {
      id: uid(),
      deviceId: dev.id,
      machineNo: dev.machineNo,
      customer: dev.customer,
      date,
      type: '寄出授权计算器',
      amount: 0,
      receivedAfter: dev.received,
      remainingAfter: remaining(dev),
      authStart: dev.authStart,
      authEnd: dev.authEnd,
      note: (input.trackingNo ? '快递单号 ' + input.trackingNo : '') + (input.note ? ' ' + input.note : ''),
      createdAt: new Date().toISOString()
    };
    db.payments.push(pay);
    return pay;
  }

  /** 退货：从在售里摘出（保留记录留痕，不再提醒，不可编辑） */
  function markReturned(db, dev, reason) {
    dev.returned = true;
    dev.returnedAt = todayStr();
    dev.returnReason = reason || '';
    dev.updatedAt = new Date().toISOString();
    return dev;
  }

  /** 误标退货时恢复在售 */
  function unmarkReturned(db, dev) {
    dev.returned = false;
    dev.returnedAt = '';
    dev.returnReason = '';
    dev.updatedAt = new Date().toISOString();
    return dev;
  }

  // ---------------- 查询 ----------------
  /**
   * 默认只在「在售设备」里查：已退货的记录不会混进来，避免误点误改。
   * 要看退货留痕时把 scope 设为 'returned'（对应的仍是同一套机器号/客户筛选条件）。
   */
  function queryDevices(db, q) {
    q = q || {};
    const kw = String(q.keyword || '').trim().toLowerCase();
    const from = q.dateFrom || '', to = q.dateTo || '';
    const wantReturned = q.scope === 'returned';
    return db.devices.filter(dev => {
      if (wantReturned) {
        if (!dev.returned) return false;
      } else {
        if (dev.returned) return false;
        if (q.status && q.status !== '全部' && statusOf(dev) !== q.status) return false;
      }
      if (q.machineName && dev.machineName !== q.machineName) return false;
      if (q.machineNo && String(dev.machineNo).toLowerCase().indexOf(String(q.machineNo).toLowerCase()) < 0) return false;
      if (q.customer && String(dev.customer).toLowerCase().indexOf(String(q.customer).toLowerCase()) < 0) return false;
      if (q.shipper && String(dev.shipper || '').toLowerCase().indexOf(String(q.shipper).toLowerCase()) < 0) return false;
      if (from && dev.shipDate < from) return false;
      if (to && dev.shipDate > to) return false;
      if (q.mode && q.mode !== '全部' && dev.mode !== q.mode) return false;
      if (!wantReturned && q.payState && q.payState !== '全部') {
        if (dev.mode !== MODE.INST) return false;
        const rem = remaining(dev);
        if (q.payState === '已收齐' && rem > 0) return false;
        if (q.payState === '未收齐' && rem <= 0) return false;
      }
      if (kw) {
        const hay = [dev.customer, dev.machineName, dev.machineNo, dev.orderNo, dev.contact, dev.phone, dev.carrier, dev.note, dev.shipper]
          .join(' ').toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      return true;
    }).sort((a, b) => (b.shipDate || '').localeCompare(a.shipDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  function stats(db, today) {
    today = today || todayStr();
    const live = db.devices.filter(d => !d.returned);
    const inst = live.filter(d => d.mode === MODE.INST);
    const totalAll = inst.reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);
    const receivedAll = inst.reduce((s, d) => s + (Number(d.received) || 0), 0);
    const receivedShare = live.filter(d => d.mode === MODE.SHARE)
      .reduce((s, d) => s + (Number(d.received) || 0), 0);
    const remainAll = inst.reduce((s, d) => s + remaining(d), 0);
    let expiring = 0, expired = 0;
    live.forEach(d => {
      if (statusOf(d) === STATUS.DONE) return;
      const left = daysLeft(d, today);
      if (left == null) return;
      if (left < 0) expired++;
      else if (left <= 30) expiring++;
    });
    const month = today.slice(0, 7);
    return {
      total: db.devices.length,
      live: live.length,
      returned: db.devices.filter(d => d.returned).length,
      dueCount: inst.filter(d => remaining(d) > 0).length,
      calcCount: live.filter(d => statusOf(d) === STATUS.CALC).length,
      totalAll: round2(totalAll),
      receivedAll: round2(receivedAll),
      receivedShare: round2(receivedShare),
      remainAll: round2(remainAll),
      expiring, expired,
      thisMonth: live.filter(d => String(d.shipDate).slice(0, 7) === month).length
    };
  }

  // ---------------- 云端同步（Supabase REST / 自建小接口） ----------------
  const CLOUD_LAST_KEY = 'yh_device_registry_cloud_last';
  // 内置默认云端（publishable key 本来就是可公开的低权限钥匙，靠 RLS 兜底）
  // 想关掉云同步：把设置页的项目地址清空后保存即可。
  const CLOUD_DEFAULT = {
    baseUrl: 'https://xgumsqjfuwiebfbkaffe.supabase.co',
    anonKey: 'sb_publishable_4jLHiJ1X2ucUpL3SPwRkqw_b10fOYLo',
    table: 'registry',
    rowId: 'main'
  };

  const Cloud = {
    cfg() {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(CLOUD_KEY) || '{}') || {}; } catch (e) { saved = {}; }
      const c = Object.assign({}, CLOUD_DEFAULT, saved);
      c.baseUrl = String(c.baseUrl || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
      c.table = String(c.table || 'registry').trim() || 'registry';
      c.rowId = String(c.rowId || 'main').trim() || 'main';
      return c;
    },
    setCfg(c) {
      localStorage.setItem(CLOUD_KEY, JSON.stringify(c || {}));
    },
    provider() {
      const c = this.cfg();
      if (c.provider === 'supabase' || (c.baseUrl && !c.url)) return 'supabase';
      return 'generic';
    },
    enabled() {
      const c = this.cfg();
      return this.provider() === 'supabase' ? !!(c.baseUrl && c.table) : !!(c.url && String(c.url).trim());
    },
    _supaUrl(pathAndQuery) {
      const c = this.cfg();
      const base = String(c.baseUrl || '').replace(/\/+$/, '');
      const table = String(c.table || 'registry');
      return `${base}/rest/v1/${table}${pathAndQuery}`;
    },
    _supaHeaders() {
      const c = this.cfg();
      const key = String(c.anonKey || '').trim();
      const h = { apikey: key, 'Content-Type': 'application/json' };
      // 新版 publishable / secret key（sb_ 开头）不是 JWT，只能放 apikey 头；
      // 旧版 anon（eyJ 开头的 JWT）还要带 Authorization。
      if (!/^sb_/.test(key)) h.Authorization = 'Bearer ' + key;
      return h;
    },
    /** 上传整份数据（覆盖同名行） */
    async push(db) {
      const c = this.cfg();
      if (!this.enabled()) throw new Error('未配置云端地址');
      const savedAt = new Date().toISOString();
      const payload = { schema: 2, savedAt, data: db };
      let res;
      if (this.provider() === 'supabase') {
        const rowId = String(c.rowId || 'main');
        res = await fetch(this._supaUrl(`?on_conflict=id`), {
          method: 'POST',
          headers: Object.assign(this._supaHeaders(), { Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify([{ id: rowId, payload, updated_at: savedAt }])
        });
      } else {
        res = await fetch(c.url, {
          method: 'PUT',
          headers: Object.assign({ 'Content-Type': 'application/json' }, c.token ? { Authorization: 'Bearer ' + c.token } : {}),
          body: JSON.stringify(payload)
        });
      }
      if (!res.ok) throw new Error('上传失败 HTTP ' + res.status + ' ' + (await res.text().catch(() => '')).slice(0, 120));
      this.markSynced('push', savedAt);
      return { savedAt };
    },
    /** 下载云端数据 */
    async pull() {
      const c = this.cfg();
      if (!this.enabled()) throw new Error('未配置云端地址');
      let json;
      if (this.provider() === 'supabase') {
        const rowId = String(c.rowId || 'main');
        const res = await fetch(this._supaUrl(`?id=eq.${encodeURIComponent(rowId)}&select=payload,updated_at`), {
          method: 'GET', headers: this._supaHeaders()
        });
        if (!res.ok) throw new Error('下载失败 HTTP ' + res.status + ' ' + (await res.text().catch(() => '')).slice(0, 120));
        const rows = await res.json();
        if (!Array.isArray(rows) || !rows.length) throw new Error('云端还没有数据（先点一次"上传本机数据"）');
        json = rows[0].payload || {};
        json.__updatedAt = rows[0].updated_at || '';
      } else {
        const res = await fetch(c.url, {
          method: 'GET',
          headers: Object.assign({}, c.token ? { Authorization: 'Bearer ' + c.token } : {})
        });
        if (!res.ok) throw new Error('下载失败 HTTP ' + res.status);
        json = await res.json();
      }
      const db = normalizeDB(json.data || json);
      this.markSynced('pull', new Date().toISOString(), json.savedAt || json.__updatedAt || '');
      return db;
    },
    markSynced(mode, at, cloudSavedAt) {
      try {
        localStorage.setItem(CLOUD_LAST_KEY, JSON.stringify({ mode, at, cloudSavedAt: cloudSavedAt || at }));
      } catch (e) { /* 忽略 */ }
    },
    lastSync() {
      try { return JSON.parse(localStorage.getItem(CLOUD_LAST_KEY) || '{}'); } catch (e) { return {}; }
    }
  };

  root.YHCore = {
    pad2, todayStr, parseD, fmtD, ds, addDays, addMonthsClamp, authEndFrom, daysBetween, round2, money, uid,
    clampDays, clampRemind,
    STATUS, MODE, STORAGE_KEY, CLOUD_KEY,
    blankDB, normalizeDB, loadDB, saveDB,
    listSnapshots, restoreSnapshot, clearSnapshots,
    markBackup, lastBackupAt, backupAgeDays,
    remaining, statusOf, daysLeft, remindDate, remindersOf, buildReminderList,
    nextOrderNo, createDevices, splitMachines, settle, authorize, confirmCalculatorSent, markReturned, unmarkReturned,
    queryDevices, stats, Cloud
  };
})(typeof window !== 'undefined' ? window : globalThis);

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

  /** 授权到期日 = 起始日 + 时长（月）− 1 天（到期日含当天） */
  function authEndFrom(startStr, months) {
    const s = parseD(startStr);
    const m = Number(months) || 0;
    if (!s || m <= 0) return '';
    const e = addMonthsClamp(s, m);
    e.setDate(e.getDate() - 1);
    return ds(e);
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
        defaultMonths: 12,
        defaultRemindDays: 15,
        updatedAt: new Date().toISOString()
      },
      devices: [],
      payments: []
    };
  }

  function normalizeDB(raw) {
    const db = Object.assign(blankDB(), raw || {});
    db.meta = Object.assign(blankDB().meta, raw && raw.meta ? raw.meta : {});
    db.devices = Array.isArray(db.devices) ? db.devices : [];
    db.payments = Array.isArray(db.payments) ? db.payments : [];
    db.devices.forEach(d => {
      d.mode = d.mode === MODE.SHARE || d.mode === 'share' ? MODE.SHARE : MODE.INST;
      d.received = Number(d.received) || 0;
      d.totalAmount = Number(d.totalAmount) || 0;
      d.downPayment = Number(d.downPayment) || 0;
      d.authMonths = Number(d.authMonths) || 12;
      d.remindDays = Number(d.remindDays == null ? db.meta.defaultRemindDays : d.remindDays);
      d.qty = Number(d.qty) || 1;
      d.pieceIndex = Number(d.pieceIndex) || 1;
      d.returned = !!d.returned;
      d.calculatorSent = !!d.calculatorSent;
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

  function saveDB(db) {
    db.meta.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return db;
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
    // 2) 待收余款提醒
    if (dev.mode === MODE.INST) {
      const rem = remaining(dev);
      if (rem > 0) {
        const due = dev.nextDueDate || '';
        const passed = !due || daysBetween(due, today) >= 0;
        if (passed) {
          out.push({
            type: 'money',
            level: 'warn',
            title: '待收余款',
            detail: `待收 ${money(rem)}` + (due ? `（约定 ${fmtD(due)}）` : '')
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
    const authMonths = Number(form.authMonths) || db.meta.defaultMonths || 12;
    const remindDays = Number(form.remindDays == null ? db.meta.defaultRemindDays : form.remindDays);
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
        shareRate: isShare ? Number(form.shareRate) || 0 : 0,
        received: isShare ? 0 : downPart,
        authMonths,
        authStart: shipDate,
        authEnd: authEndFrom(shipDate, authMonths),
        remindDays,
        nextDueDate: '',
        calculatorSent: false,
        calculatorSentDate: '',
        calculatorTrackingNo: '',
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
   * 结算：记录本次收款 + 授权按结算日重新计时（不叠加）
   */
  function settle(db, dev, input) {
    const date = input.date || todayStr();
    const amount = dev.mode === MODE.SHARE ? 0 : Math.max(0, round2(input.amount));
    const remBefore = remaining(dev);

    if (dev.mode === MODE.INST && amount > remBefore) {
      throw new Error('本次收款不能大于待收余款 ' + money(remBefore));
    }

    dev.received = dev.mode === MODE.SHARE ? 0 : round2(dev.received + amount);
    dev.authStart = date;
    dev.authEnd = authEndFrom(date, dev.authMonths);
    dev.nextDueDate = input.nextDueDate || '';
    dev.updatedAt = new Date().toISOString();

    const pay = {
      id: uid(),
      deviceId: dev.id,
      machineNo: dev.machineNo,
      customer: dev.customer,
      date,
      type: amount > 0 ? '收款' : '授权续期',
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

  /** 退货：删除本设备（保留记录可查，标记为已退货，不再提醒） */
  function markReturned(db, dev, reason) {
    dev.returned = true;
    dev.returnedAt = todayStr();
    dev.returnReason = reason || '';
    dev.updatedAt = new Date().toISOString();
    return dev;
  }

  // ---------------- 查询 ----------------
  function queryDevices(db, q) {
    q = q || {};
    const kw = String(q.keyword || '').trim().toLowerCase();
    const from = q.dateFrom || '', to = q.dateTo || '';
    return db.devices.filter(dev => {
      if (q.status && q.status !== '全部' && statusOf(dev) !== q.status) return false;
      if (q.machineName && dev.machineName !== q.machineName) return false;
      if (q.machineNo && String(dev.machineNo).toLowerCase().indexOf(String(q.machineNo).toLowerCase()) < 0) return false;
      if (q.customer && String(dev.customer).toLowerCase().indexOf(String(q.customer).toLowerCase()) < 0) return false;
      if (from && dev.shipDate < from) return false;
      if (to && dev.shipDate > to) return false;
      if (q.mode && q.mode !== '全部' && dev.mode !== q.mode) return false;
      if (q.payState && q.payState !== '全部') {
        if (dev.mode !== MODE.INST) return false;
        const rem = remaining(dev);
        if (q.payState === '已收齐' && rem > 0) return false;
        if (q.payState === '未收齐' && rem <= 0) return false;
      }
      if (kw) {
        const hay = [dev.customer, dev.machineName, dev.machineNo, dev.orderNo, dev.contact, dev.phone, dev.carrier, dev.note]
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
      remainAll: round2(remainAll),
      expiring, expired,
      thisMonth: live.filter(d => String(d.shipDate).slice(0, 7) === month).length
    };
  }

  // ---------------- 云端同步（预留接口） ----------------
  const Cloud = {
    cfg() {
      try { return JSON.parse(localStorage.getItem(CLOUD_KEY) || '{}'); } catch (e) { return {}; }
    },
    setCfg(c) {
      localStorage.setItem(CLOUD_KEY, JSON.stringify(c || {}));
    },
    enabled() {
      const c = this.cfg();
      return !!(c.url && String(c.url).trim());
    },
    async push(db) {
      const c = this.cfg();
      if (!c.url) throw new Error('未配置云端地址');
      const res = await fetch(c.url, {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, c.token ? { Authorization: 'Bearer ' + c.token } : {}),
        body: JSON.stringify({ schema: 2, savedAt: new Date().toISOString(), data: db })
      });
      if (!res.ok) throw new Error('上传失败 HTTP ' + res.status);
      return res.json().catch(() => ({}));
    },
    async pull() {
      const c = this.cfg();
      if (!c.url) throw new Error('未配置云端地址');
      const res = await fetch(c.url, {
        method: 'GET',
        headers: Object.assign({}, c.token ? { Authorization: 'Bearer ' + c.token } : {})
      });
      if (!res.ok) throw new Error('下载失败 HTTP ' + res.status);
      const json = await res.json();
      return normalizeDB(json.data || json);
    }
  };

  root.YHCore = {
    pad2, todayStr, parseD, fmtD, ds, addDays, addMonthsClamp, authEndFrom, daysBetween, round2, money, uid,
    STATUS, MODE, STORAGE_KEY, CLOUD_KEY,
    blankDB, normalizeDB, loadDB, saveDB,
    remaining, statusOf, daysLeft, remindDate, remindersOf, buildReminderList,
    nextOrderNo, createDevices, splitMachines, settle, confirmCalculatorSent, markReturned,
    queryDevices, stats, Cloud
  };
})(typeof window !== 'undefined' ? window : globalThis);

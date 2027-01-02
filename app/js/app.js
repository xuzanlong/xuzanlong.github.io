/* 设备出货登记系统 — 界面层 */
(function () {
  'use strict';
  const C = window.YHCore;
  const { money, esc } = { money: C.money, esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) };

  const S = {
    view: 'home',
    db: C.loadDB(),
    ledger: { scope: 'live', keyword: '', status: '全部', machineName: '', machineNo: '', customer: '', dateFrom: '', dateTo: '', mode: '', payState: '全部' },
    remindFilter: '全部'
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const today = () => C.todayStr();

  // ---------------- 通用 UI ----------------
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('#toastRoot').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; }, 1900);
    setTimeout(() => el.remove(), 2200);
  }

  function statusChip(dev) {
    const st = C.statusOf(dev);
    const map = { '正常': 'ok', '待收款': 'warn', '待寄授权计算器': 'info', '已结清': 'gray', '已退货': 'gray' };
    return `<span class="chip ${map[st] || 'gray'}">${st}</span>`;
  }

  function closeModal() {
    const m = $('#modalRoot');
    if (m) m.innerHTML = '';
    document.body.style.overflow = '';
  }

  function modal(opts) {
    const root = $('#modalRoot');
    root.innerHTML = `
      <div class="modal-mask" data-close="1">
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h3>${esc(opts.title || '')}</h3>
            <button class="x" data-close="1" aria-label="关闭">✕</button>
          </div>
          <div class="modal-body">${opts.body || ''}</div>
          ${opts.foot ? `<div class="modal-foot">${opts.foot}</div>` : ''}
        </div>
      </div>`;
    document.body.style.overflow = 'hidden';
    const mask = $('.modal-mask', root);
    mask.addEventListener('click', e => {
      if (e.target.getAttribute('data-close') === '1') closeModal();
    });
    if (opts.onMount) opts.onMount($('.modal', root));
    return $('.modal', root);
  }

  function confirmBox(title, message, okText, danger, onOk) {
    modal({
      title,
      body: `<p style="font-size:14.5px;line-height:1.7;color:#334155">${message}</p>`,
      foot: `<button class="btn soft" data-close="1">取消</button>
             <button class="btn ${danger ? 'danger-solid' : 'primary'}" id="cfmOk">${esc(okText || '确定')}</button>`,
      onMount(m) {
        $('#cfmOk', m).addEventListener('click', () => { closeModal(); onOk(); });
      }
    });
  }

  // ---------------- 出库单 ----------------
  const ICONS = {
    fragile: `<svg viewBox="0 0 24 24"><rect x="8.5" y="3.5" width="7" height="7.5" rx=".8"/><path d="M6 13.5c-1.6.6-2.6 2.4-2.6 4.5 0 1.6.9 2.4 2 2.4 1 0 1.6-.6 2.2-1.6"/><path d="M18 13.5c1.6.6 2.6 2.4 2.6 4.5 0 1.6-.9 2.4-2 2.4-1 0-1.6-.6-2.2-1.6"/></svg>`,
    up: `<svg viewBox="0 0 24 24"><path d="M9 21V4.5M9 4.5 6 8M9 4.5 12 8"/><path d="M15 21V4.5M15 4.5 12 8M15 4.5 18 8"/></svg>`,
    kick: `<svg viewBox="0 0 24 24"><rect x="13" y="5" width="7" height="8" rx=".8"/><path d="M3 15.5h4.5l2.5 3h3"/><path d="M3 19.5h7"/><path d="M10 12.5 12 15.5"/></svg>`,
    wet: `<svg viewBox="0 0 24 24"><path d="M12 3.2c-4.2 0-7.4 3-7.4 6.3h14.8c0-3.3-3.2-6.3-7.4-6.3z"/><path d="M12 9.5v8.2a2 2 0 0 0 4 0"/></svg>`
  };

  function sheetHTML(dev, copyTag) {
    const addr = [dev.destProvince, dev.destCity].filter(Boolean).join(' ');
    const piece = dev.qty > 1 ? `（${dev.qty}-${dev.pieceIndex}）` : '';
    return `
    <div class="sheet">
      <h1>出 库 单</h1>
      <div class="srow"><span class="k">出库单号：</span><span class="v">${esc(dev.orderNo)}</span></div>
      <div class="srow"><span class="k">客户名称：</span><span class="v">${esc(dev.customer)}</span></div>
      <div class="srow"><span class="k">目的地址：</span><span class="v">${esc(addr || dev.destAddr || '')}</span></div>
      <div class="srow"><span class="k">机器名称：</span><span class="v">${esc(dev.machineName)}</span></div>
      <div class="srow"><span class="k">机器编号：</span><span class="v">${esc(dev.machineNo)}</span></div>
      <div class="srow"><span class="k">总&nbsp;数&nbsp;量：</span><span class="v">${dev.qty} 件 ${piece}</span></div>
      <div class="srow"><span class="k">日&nbsp;&nbsp;&nbsp;&nbsp;期：</span><span class="v">${esc(C.fmtD(dev.shipDate))}</span></div>
      <div class="srow"><span class="k">送货地址：</span><span class="v">${esc(dev.carrier)}</span></div>
      ${dev.note ? `<div class="srow"><span class="k">备&nbsp;&nbsp;&nbsp;&nbsp;注：</span><span class="v">${esc(dev.note)}</span></div>` : ''}
      <div class="icons">
        <div class="ic">${ICONS.fragile}<span>小心轻放</span></div>
        <div class="ic">${ICONS.up}<span>向　上</span></div>
        <div class="ic">${ICONS.kick}<span>请勿脚踢</span></div>
        <div class="ic">${ICONS.wet}<span>防潮防湿</span></div>
      </div>
      <div class="company">${esc(S.db.meta.company || '')}</div>
      <div class="copy-tag">${esc(copyTag || '')}</div>
    </div>`;
  }

  function printDevices(devs) {
    const root = $('#printRoot');
    root.innerHTML = devs.map(d => sheetHTML(d, '贴箱联') + sheetHTML(d, '存档联')).join('');
    setTimeout(() => window.print(), 120);
  }

  // ---------------- 出库单导出 PDF ----------------
  const PDF_OK = () => typeof html2canvas === 'function' && !!(window.jspdf && window.jspdf.jsPDF);

  /**
   * 把出库单按 100mm 宽出 PDF，每台两页（贴箱联 + 存档联），与打印版式一致。
   * 版式用 canvas 光栅化后嵌入，所以中文、四个警示图标、落款都能原样带进 PDF。
   */
  async function exportSheetPDF(devs) {
    devs = (devs || []).filter(Boolean);
    if (!devs.length) return;
    if (!PDF_OK()) {
      toast('缺少 PDF 组件，改用打印对话框里的「另存为 PDF」');
      printDevices(devs);
      return;
    }
    const jsPDFCtor = window.jspdf.jsPDF;
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:378px;background:#fff;';
    document.body.appendChild(holder);
    let pdf = null;
    try {
      for (const dev of devs) {
        for (const tag of ['贴箱联', '存档联']) {
          holder.innerHTML = sheetHTML(dev, tag);
          await new Promise(r => setTimeout(r, 40));
          const canvas = await html2canvas(holder.firstElementChild, {
            scale: 3, backgroundColor: '#ffffff', logging: false, useCORS: true
          });
          const w = 100;                                            // 100mm 宽，与箱体贴单一致
          const h = Math.round((canvas.height * w / canvas.width) * 10) / 10;
          const page = [w, h];
          const orient = h >= w ? 'portrait' : 'landscape';
          if (!pdf) pdf = new jsPDFCtor({ unit: 'mm', format: page, orientation: orient });
          else pdf.addPage(page, orient);
          pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
        }
      }
      const name = devs.length > 1
        ? `出库单_${devs[0].orderNo}_共${devs.length}台.pdf`
        : `出库单_${devs[0].machineNo || devs[0].orderNo}.pdf`;
      pdf.save(name.replace(/[\\/:*?"<>|]/g, '_'));
      toast('PDF 已导出（每台 贴箱联 + 存档联 两页）');
    } catch (e) {
      console.error(e);
      toast('导出 PDF 失败：' + e.message + '，可改用打印另存为 PDF');
    } finally {
      holder.remove();
    }
  }

  function openPrint(dev) {
    const sameOrder = S.db.devices.filter(d => d.orderNo === dev.orderNo && !d.returned);
    const multi = sameOrder.length > 1;
    const box = $('.modal-body', modal({
      title: '出库单 · ' + dev.orderNo,
      body: `<div class="sheet-wrap">${sheetHTML(dev, '')}</div>
             <p class="note mt12">尺寸按箱体贴单设计（打印后约 100mm 宽）。打印和导出 PDF 都输出"贴箱联 + 存档联"两页。${multi ? '<br>本单共 ' + sameOrder.length + ' 台，可一次输出全部件。' : ''}</p>`,
      foot: `<button class="btn soft" data-close="1">关闭</button>
             ${multi ? `<button class="btn ghost" id="printAll">打印整单</button><button class="btn ghost" id="pdfAll">导出整单 PDF</button>` : ''}
             <button class="btn soft" id="doPdf">导出 PDF</button>
             <button class="btn primary" id="doPrint">打印</button>`,
      onMount(m) {
        $('#doPrint', m).addEventListener('click', () => printDevices([dev]));
        $('#doPdf', m).addEventListener('click', () => exportSheetPDF([dev]));
        const pa = $('#printAll', m);
        if (pa) pa.addEventListener('click', () => printDevices(sameOrder.slice().sort((a, b) => a.pieceIndex - b.pieceIndex)));
        const pp = $('#pdfAll', m);
        if (pp) pp.addEventListener('click', () => exportSheetPDF(sameOrder.slice().sort((a, b) => a.pieceIndex - b.pieceIndex)));
      }
    }));
    return box;
  }

  // ---------------- 建档 / 编辑表单 ----------------
  function lastShipperName() {
    const list = (S.db.devices || []).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const hit = list.find(x => String(x.shipper || '').trim());
    return hit ? hit.shipper : '';
  }

  function openForm(dev) {
    const isEdit = !!dev;
    const lastShipper = lastShipperName();
    const d = dev || {
      shipDate: today(), orderNo: C.nextOrderNo(S.db, today()),
      mode: C.MODE.INST, authDays: S.db.meta.defaultAuthDays, remindDays: S.db.meta.defaultRemindDays
    };
    const body = `
      <div class="form-grid">
        <div class="field"><label>出货日期 <i class="req">*</i></label><input class="input" type="date" id="f_shipDate" value="${esc(d.shipDate)}"></div>
        <div class="field"><label>出库单号 <i class="req">*</i></label><input class="input mono" id="f_orderNo" value="${esc(d.orderNo)}"></div>
        <div class="field span2"><label>客户名称 <i class="req">*</i></label><input class="input" id="f_customer" value="${esc(d.customer || '')}" placeholder="与出库单一致，不写简称"></div>
        <div class="field"><label>联系人 <i class="req">*</i></label><input class="input" id="f_contact" value="${esc(d.contact || '')}"></div>
        <div class="field"><label>联系电话</label><input class="input" type="tel" id="f_phone" value="${esc(d.phone || '')}"></div>
        <div class="field"><label>机器名称 <i class="req">*</i></label><input class="input" id="f_machineName" value="${esc(d.machineName || '')}" placeholder="与型号铭牌一致"></div>
        <div class="field"><label>机器编号 <i class="req">*</i></label>
          ${isEdit
            ? `<input class="input mono" id="f_machineNo" value="${esc(d.machineNo)}">`
            : `<textarea class="input" id="f_machineNo" rows="1" style="min-height:44px;height:44px" placeholder="多台用换行或逗号分隔"></textarea>`}
        </div>
        <div class="field"><label>目的地址（省 / 市） <i class="req">*</i></label><input class="input" id="f_dest" value="${esc([d.destProvince, d.destCity].filter(Boolean).join(' '))}" placeholder="如：湖北 武汉"></div>
        <div class="field"><label>详细地址</label><input class="input" id="f_destAddr" value="${esc(d.destAddr || '')}" placeholder="可只写到市"></div>
        <div class="field"><label>送货方式与承运 <i class="req">*</i></label><input class="input" id="f_carrier" value="${esc(d.carrier || '')}" placeholder="自送 / 客户自提 / 物流公司名"></div>
        <div class="field"><label>出货人 <i class="req">*</i></label><input class="input" id="f_shipper" maxlength="20" value="${esc(d.shipper || lastShipper)}" placeholder="谁发的这台机器"></div>
        <div class="field span2"><label>分成模式 <i class="req">*</i></label>
          <div class="seg" id="f_mode">
            <button type="button" data-v="${C.MODE.INST}" class="${d.mode !== C.MODE.SHARE ? 'on' : ''}">货款分期</button>
            <button type="button" data-v="${C.MODE.SHARE}" class="${d.mode === C.MODE.SHARE ? 'on' : ''}">合作分成</button>
          </div>
        </div>
        <div class="field grp-inst"><label>设备总款（元） <i class="req">*</i></label><input class="input" type="number" inputmode="decimal" id="f_total" value="${d.totalAmount != null ? d.totalAmount : ''}"></div>
        <div class="field grp-inst"><label>首付款（元） <i class="req">*</i></label><input class="input" type="number" inputmode="decimal" id="f_down" value="${d.downPayment != null ? d.downPayment : ''}" ${isEdit ? 'disabled' : ''}></div>
        <div class="field grp-share"><label>设备押金（元） <i class="req">*</i></label><input class="input" type="number" inputmode="decimal" id="f_deposit" value="${d.deposit != null ? d.deposit : ''}" placeholder="合作分成时收的押金"></div>
        <div class="field"><label>收款比例（占营收 %） <i class="req">*</i></label><input class="input" type="number" inputmode="decimal" id="f_collectRate" value="${d.collectRate || ''}" placeholder="合同约定，仅记录"></div>
        <div class="field"><label>币值（本场地） <i class="req" id="coinReq" style="display:none">*</i></label><input class="input" id="f_coinValue" maxlength="40" value="${esc(d.coinValue || '')}" placeholder="如：1币=1元 / 1000分"></div>
        <div class="field"><label>授权时长（天 1-30） <i class="req">*</i></label><input class="input" type="number" inputmode="numeric" min="1" max="30" id="f_authDays" value="${d.authDays || S.db.meta.defaultAuthDays}"></div>
        <div class="field"><label>提醒周期（提前天数 1-10） <i class="req">*</i></label><input class="input" type="number" inputmode="numeric" min="1" max="10" id="f_remindDays" value="${d.remindDays || S.db.meta.defaultRemindDays}"></div>
        <div class="field span2"><label>备注</label><textarea class="input" id="f_note" placeholder="只写影响履约的内容：赠品、改装、维保">${esc(d.note || '')}</textarea></div>
      </div>
      <p class="hintline mt12" id="f_preview"></p>
      <p class="note mt8">"收款比例"是合同约定的每期按营收百分比，只作记录：实际回款按"首付款 + 各期实际收款"累计，比例与实际不符时以实际收款为准。</p>
      <p class="note mt8">合作分成的"设备押金"只作记录，不进累计实收、不冲抵任何款项；退场退押时按实际另行处理。</p>
      <p class="note mt8">授权时长既是设备可运行的天数，也是一个收款周期：到期要打码，打码就收这一期的钱。所以不再单独设"下次收款日"，收款节点跟着授权到期走。</p>
      <div class="err-box mt8" id="f_err"></div>
      ${isEdit ? `<p class="note mt12">已收金额 ${money(d.received)}、待收 ${money(C.remaining(d))} 只能通过"结算"变更，避免对不上账。</p>` : ''}
    `;

    modal({
      title: isEdit ? '编辑设备' : '新建建档',
      body,
      foot: `<button class="btn soft" data-close="1">取消</button>
             <button class="btn primary" id="f_save">${isEdit ? '保存' : '建档并生成单号'}</button>`,
      onMount(m) {
        let mode = d.mode || C.MODE.INST;
        const seg = $('#f_mode', m);
        const syncMode = () => {
          $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.v === mode));
          const isShare = mode === C.MODE.SHARE;
          $$('.grp-inst', m).forEach(el => el.style.display = isShare ? 'none' : '');
          $$('.grp-share', m).forEach(el => el.style.display = isShare ? '' : 'none');
          const req = $('#coinReq', m);
          if (req) req.style.display = isShare ? '' : 'none';
          const cv = $('#f_coinValue', m);
          if (cv) cv.placeholder = isShare ? '合作分成必填：如 1币=1元' : '选填：如 1币=1元 / 1000分';
        };
        seg.addEventListener('click', e => {
          const b = e.target.closest('button[data-v]');
          if (!b) return;
          mode = b.dataset.v;
          syncMode();
          preview();
        });
        syncMode();

        const preview = () => {
          const start = $('#f_shipDate', m).value || today();
          const days = Number($('#f_authDays', m).value) || 0;
          const end = C.authEndFrom(start, days);
          const rd = Number($('#f_remindDays', m).value) || 0;
          const remind = end ? C.ds(C.addDays(C.parseD(end), -rd)) : '';
          let t = end
            ? `授权到期日：${end}（${start} 起 ${days} 天，到期含当天）｜ 从 ${remind} 起进入提醒`
            : '请填写授权时长（1-30 天）';
          if (days > 30) t += '｜授权时长最长 30 天';
          if (rd > 10) t += '｜提醒周期最长 10 天';
          const total = Number($('#f_total', m) ? $('#f_total', m).value : 0) || 0;
          const down = Number($('#f_down', m) ? $('#f_down', m).value : 0) || 0;
          if (mode === C.MODE.INST && total > 0) {
            t += `｜首付后待收 ${money(total - down)}`;
          }
          const rateEl = $('#f_collectRate', m);
          const rate = Number(rateEl ? rateEl.value : 0) || 0;
          if (rate > 0) t += `｜合同约定收款比例 ${rate}%（占营收，仅记录）`;
          $('#f_preview', m).textContent = t;
        };
        $('#f_authDays', m).addEventListener('input', preview);
        $('#f_remindDays', m).addEventListener('input', preview);
        ['#f_total', '#f_down', '#f_collectRate'].forEach(sel => { const el = $(sel, m); if (el) el.addEventListener('input', preview); });
        $('#f_shipDate', m).addEventListener('change', () => {
          if (!isEdit) $('#f_orderNo', m).value = C.nextOrderNo(S.db, $('#f_shipDate', m).value || today());
          preview();
        });
        preview();

        $('#f_save', m).addEventListener('click', () => {
          const err = (t) => { const b = $('#f_err', m); b.textContent = t; b.classList.add('on'); b.scrollIntoView({ block: 'nearest' }); };
          const val = id => ($(id, m) ? $(id, m).value : '').trim();
          const destParts = (val('#f_dest') || '').split(/\s+/);
          const form = {
            shipDate: val('#f_shipDate') || today(),
            orderNo: val('#f_orderNo'),
            customer: val('#f_customer'),
            contact: val('#f_contact'),
            phone: val('#f_phone'),
            machineName: val('#f_machineName'),
            machineNo: val('#f_machineNo'),
            destProvince: destParts[0] || '',
            destCity: destParts.slice(1).join(' ') || '',
            destAddr: val('#f_destAddr'),
            carrier: val('#f_carrier'),
            shipper: val('#f_shipper'),
            note: val('#f_note'),
            mode,
            totalAmount: Number(val('#f_total')) || 0,
            downPayment: Number(val('#f_down')) || 0,
            downRaw: val('#f_down'),
            deposit: Number(val('#f_deposit')) || 0,
            depositRaw: val('#f_deposit'),
            shareRate: 0,
            collectRate: Number(val('#f_collectRate')) || 0,
            collectRateRaw: val('#f_collectRate'),
            coinValue: val('#f_coinValue'),
            authDays: Number(val('#f_authDays')),
            remindDays: Number(val('#f_remindDays'))
          };
          if (!form.customer) return err('请填写客户名称');
          if (!form.machineName) return err('请填写机器名称');
          if (!C.splitMachines(form.machineNo).length) return err('请填写机器编号');
          if (!form.contact) return err('请填写联系人');
          if (!form.destProvince && !form.destCity) return err('请填写目的地址（省 / 市）');
          if (!form.carrier) return err('请填写送货方式与承运');
          if (!form.shipper) return err('请填写出货人');
          if (!(form.authDays >= 1 && form.authDays <= 30)) return err('授权时长只能填 1-30 天');
          if (!form.remindDays) return err('请填写提醒周期（1-10 天）');
          if (!(form.remindDays >= 1 && form.remindDays <= 10)) return err('提醒周期只能填 1-10 天');
          if (!form.collectRateRaw) return err('请填写收款比例（占营收 %）');
          if (!(form.collectRate >= 0 && form.collectRate <= 100)) return err('收款比例只能填 0-100');
          if (mode === C.MODE.INST) {
            if (!isEdit && form.totalAmount <= 0) return err('货款分期必须填写设备总款');
            if (isEdit && form.totalAmount < dev.received) return err('设备总款不能小于已收金额');
            if (form.downRaw === '' && !isEdit) return err('请填写首付款（没有可填 0）');
            if (form.downPayment > form.totalAmount) return err('首付款不能大于设备总款');
          }
          if (mode === C.MODE.SHARE) {
            if (form.depositRaw === '') return err('请填写设备押金（没有可填 0）');
            if (!form.coinValue) return err('合作分成必须填写币值（本场地）');
          }

          if (isEdit) {
            if (form.machineNo !== dev.machineNo) {
              const dup = S.db.devices.some(x => x.id !== dev.id && String(x.machineNo).toLowerCase() === form.machineNo.toLowerCase());
              if (dup) return err('机器编号已存在，不能重复');
            }
            if (mode === C.MODE.INST && form.totalAmount < dev.received) return err('设备总款不能小于已收金额');
            dev.shipDate = form.shipDate;            dev.orderNo = form.orderNo || dev.orderNo;
            dev.customer = form.customer;
            dev.contact = form.contact;
            dev.phone = form.phone;
            dev.machineName = form.machineName;
            dev.machineNo = form.machineNo;
            dev.destProvince = form.destProvince;
            dev.destCity = form.destCity;
            dev.destAddr = form.destAddr;
            dev.carrier = form.carrier;
            dev.shipper = form.shipper;
            dev.note = form.note;
            dev.mode = mode;
            dev.totalAmount = mode === C.MODE.INST ? form.totalAmount : 0;
            dev.deposit = mode === C.MODE.SHARE ? form.deposit : 0;
            dev.collectRate = form.collectRate;
            dev.coinValue = form.coinValue;
            dev.authDays = form.authDays;
            dev.authEnd = C.authEndFrom(dev.authStart || form.shipDate, form.authDays);
            dev.remindDays = form.remindDays;
            dev.updatedAt = new Date().toISOString();
            C.saveDB(S.db);
            closeModal(); toast('已保存'); render();
            return;
          }

          const nos = C.splitMachines(form.machineNo);
          const dupNo = nos.find(n => S.db.devices.some(x => String(x.machineNo).toLowerCase() === n.toLowerCase()));
          if (dupNo) return err('机器编号 ' + dupNo + ' 已存在');
          const created = C.createDevices(S.db, form);
          C.saveDB(S.db);
          closeModal();
          render();
          toast(nos.length > 1 ? `已建档 ${created.length} 台（单号 ${created[0].orderNo}）` : '建档完成：' + created[0].machineNo);
          openPrint(created[0]);
        });
      }
    });
  }

  // ---------------- 结算 / 寄出确认 ----------------
  function openSettle(dev) {
    const rem = C.remaining(dev);
    const isShare = dev.mode === C.MODE.SHARE;
    const alreadyAuth = !!dev.authOnlyPending;
    modal({
      title: '结算 · ' + (dev.customer || ''),
      body: `
        <div class="info-list">
          <div class="ir"><span>机器</span><span>${esc(dev.machineName)} · ${esc(dev.machineNo)}</span></div>
          <div class="ir"><span>出库单号</span><span class="mono">${esc(dev.orderNo)}</span></div>
          ${isShare ? `<div class="ir"><span>分成模式</span><span>合作分成（无收款总额）</span></div>
               ${dev.collectRate > 0 ? `<div class="ir"><span>合同收款比例</span><span>${dev.collectRate}%（占营收，仅记录）</span></div>` : ''}
               <div class="ir"><span>累计实收</span><span>${money(dev.received)}</span></div>`
        : `<div class="ir"><span>设备总款</span><span>${money(dev.totalAmount)}</span></div>
               ${dev.collectRate > 0 ? `<div class="ir"><span>合同收款比例</span><span>${dev.collectRate}%（占营收，仅记录）</span></div>` : ''}
               <div class="ir"><span>已收金额</span><span>${money(dev.received)}</span></div>
               <div class="ir"><span>待收余款</span><span style="color:#dc2626;font-weight:600">${money(rem)}</span></div>`}
          <div class="ir"><span>当前授权</span><span>${esc(C.fmtD(dev.authStart))} 至 ${esc(C.fmtD(dev.authEnd))}</span></div>
          <div class="ir"><span>本次授权</span><span>${alreadyAuth
            ? `<b style="color:#dc2626">已授权（${esc(C.fmtD(dev.lastAuthDate || dev.authStart))} 打码，本期不再重算）</b>`
            : '尚未授权——结算会一并授权，按下面填的授权起始日重新计时'}</span></div>
        </div>
        <div class="form-grid mt12">
          <div class="field"><label>结算日期（收款记账日）</label><input class="input" type="date" id="s_date" value="${today()}"></div>
          ${alreadyAuth ? '' : `<div class="field"><label>授权起始日 <i class="req">*</i></label><input class="input" type="date" id="s_authStart" value="${today()}"></div>`}
          <div class="field"><label>${isShare ? '本次实际到账（元）' : '本次收款（元）'}</label><input class="input" type="number" inputmode="decimal" id="s_amount" value="" placeholder="留空不算结算，请填金额"></div>
          <div class="field"><label>备注</label><input class="input" id="s_note" placeholder="如：微信转账"></div>
        </div>
        ${alreadyAuth ? '' : `<p class="note mt8">授权起始日默认今天；<b>补录以前发出去的授权</b>时，把它改成当时实际授权的那天，到期日按起始日＋${dev.authDays}天−1 推算，与结算日期互不影响。</p>`}
        <p class="hintline mt12" id="s_preview"></p>
        <div class="err-box mt8" id="s_err"></div>
        <div class="btn-row mt12">
          ${isShare ? '' : `<button class="btn sm soft" id="s_full">按待收余款全额收款</button>`}
          <button class="btn sm soft" id="s_zero">本期未收到（按 0 元结算）</button>
        </div>
        <p class="note mt8">0 元结算＝这一期确实没收钱：本期账目结清、不再挂"已授权未收款"，但余款不会消失，下个周期照常提醒。</p>
      `,
      foot: `<button class="btn soft" data-close="1">取消</button>
             <button class="btn primary" id="s_ok">确认结算</button>`,
      onMount(m) {
        const amountEl = $('#s_amount', m);
        const startEl = $('#s_authStart', m);
        const preview = () => {
          const dt = $('#s_date', m).value || today();
          const as = (startEl && startEl.value) || dt;
          const rawAmt = amountEl ? String(amountEl.value).trim() : '';
          const amt = Math.max(0, Number(rawAmt) || 0);
          const receivedAfter = C.round2(dev.received + amt);
          const remAfter = isShare ? 0 : Math.max(0, C.round2(dev.totalAmount - receivedAfter));
          const newEnd = C.authEndFrom(as, dev.authDays);
          let t = alreadyAuth
            ? `本次已授权，授权期不变：${C.fmtD(dev.authStart)} 至 ${C.fmtD(dev.authEnd)}（结算只记收款，不再重算）`
            : `结算后授权：${as} 至 ${newEnd}（按授权起始日重新计时 ${dev.authDays} 天，不叠加）`;
          if (!alreadyAuth && as !== today()) t += `｜补录：起始日非今天，到期日已按 ${as} 推算`;
          if (rawAmt === '') {
            t += isShare
              ? '｜请填写本次实际到账金额（确实为 0 请点下方"按 0 元结算"）'
              : `｜请填写本次收款金额；待收 ${money(rem)}，确实没收钱请点下方"按 0 元结算"`;
          } else if (isShare) t += `｜本次到账 ${money(amt)}，累计实收 ${money(receivedAfter)}`;
          else t += `｜本次收款 ${money(amt)}，累计已收 ${money(receivedAfter)}，待收 ${money(remAfter)}`;
          if (rawAmt !== '' && amt === 0) t += `｜本期按 0 元结算，余款保留`;
          if (!isShare && rawAmt !== '' && remAfter === 0 && !dev.calculatorSent) t += `｜货款收齐，转入"待寄授权计算器"`;
          $('#s_preview', m).textContent = t;
        };
        if (amountEl) amountEl.addEventListener('input', preview);
        $('#s_date', m).addEventListener('change', preview);
        if (startEl) startEl.addEventListener('change', preview);
        const full = $('#s_full', m);
        if (full) full.addEventListener('click', () => { amountEl.value = rem; preview(); });
        const zero = $('#s_zero', m);
        if (zero) zero.addEventListener('click', () => { amountEl.value = '0'; preview(); });
        preview();

        $('#s_ok', m).addEventListener('click', () => {
          const err = t => { const b = $('#s_err', m); b.textContent = t; b.classList.add('on'); };
          const dt = $('#s_date', m).value || today();
          const as = (startEl && startEl.value) || dt;
          if (!alreadyAuth && startEl && !startEl.value) return err('请填写授权起始日');
          if (amountEl && String(amountEl.value).trim() === '') {
            return err('请填写本次' + (isShare ? '实际到账' : '收款') + '金额；确实没收钱，请点"本期未收到（按 0 元结算）"');
          }
          const amt = amountEl ? Number(amountEl.value) || 0 : 0;
          if (amt < 0) return err('收款金额不能为负');
          if (!isShare && amt > rem) return err('本次收款不能超过待收余款 ' + money(rem));
          try {
            C.settle(S.db, dev, { date: dt, authStart: as, amount: amt, note: $('#s_note', m).value });
          } catch (e) { return err(e.message); }
          C.saveDB(S.db);
          closeModal(); render();
          const after = C.statusOf(dev);
          toast(after === '待寄授权计算器' ? '已结算：货款收齐，请安排寄出授权计算器'
            : (alreadyAuth ? '结算完成（本期已授权，授权期不变至 ' + C.fmtD(dev.authEnd) + '）'
              : '结算完成，授权已续到 ' + C.fmtD(dev.authEnd)));
        });
      }
    });
  }

  // ---------------- 只授权、不结算 ----------------
  /**
   * 场景：到期了，码已经打给客户，但钱还没收到。
   * 授权照常重新计时（客户机器能继续跑），但本次结算不算完成：余款仍挂在提醒页的待收款里。
   */
  function openAuth(dev) {
    const rem = C.remaining(dev);
    const isShare = dev.mode === C.MODE.SHARE;
    const nextStart = C.ds(C.addDays(C.parseD(dev.authEnd) || C.parseD(today()), 1));
    modal({
      title: '授权 · ' + (dev.customer || ''),
      body: `
        <div class="info-list">
          <div class="ir"><span>机器</span><span>${esc(dev.machineName)} · ${esc(dev.machineNo)}</span></div>
          ${isShare ? `<div class="ir"><span>累计实收</span><span>${money(dev.received)}</span></div>`
        : `<div class="ir"><span>已收金额</span><span>${money(dev.received)}</span></div>
               <div class="ir"><span>待收余款</span><span style="color:#dc2626;font-weight:600">${money(rem)}</span></div>`}
          <div class="ir"><span>当前授权</span><span>${esc(C.fmtD(dev.authStart))} 至 ${esc(C.fmtD(dev.authEnd))}</span></div>
          <div class="ir"><span>授权时长</span><span>${dev.authDays} 天（提前 ${dev.remindDays} 天提醒）</span></div>
        </div>
        <div class="form-grid mt12">
          <div class="field"><label>授权起始日 <i class="req">*</i></label><input class="input" type="date" id="a_date" value="${today()}"></div>
          <div class="field"><label>备注（可选）</label><input class="input" id="a_note" placeholder="如：已打码，客户下周转款"></div>
        </div>
        <div class="btn-row mt8">
          <button class="btn sm soft" id="a_today">按今天起算</button>
          <button class="btn sm soft" id="a_next">接上次到期（${esc(nextStart)}）</button>
        </div>
        <p class="hintline mt12" id="a_preview"></p>
        <div class="err-box mt8" id="a_err"></div>
        <p class="note mt8">授权起始日默认今天；<b>补录以前发出去的授权</b>时改成当时实际授权的那天（连着的可以点"接上次到期"），授权期按 起始日＋${dev.authDays}天−1 推算。只延授权、<b>不登记收款</b>：本次结算不算完成，余款会一直挂在"提醒 → 待收款"里。之后真正收到钱点"结算"<b>只登记收款，不会再重算授权期</b>（一个周期不会白给两次授权）。</p>
      `,
      foot: `<button class="btn soft" data-close="1">取消</button>
             <button class="btn primary" id="a_ok">确认授权</button>`,
      onMount(m) {
        const dateEl = $('#a_date', m);
        const preview = () => {
          const dt = dateEl.value || today();
          const end = C.authEndFrom(dt, dev.authDays);
          let t = `授权后：${dt} 至 ${end}（重新计时 ${dev.authDays} 天，不叠加）`;
          if (dt !== today()) t += `｜补录：到期日已按 ${dt} 推算`;
          if (!isShare && rem > 0) t += `｜待收 ${money(rem)} 仍保留，收到钱再点结算`;
          $('#a_preview', m).textContent = t;
        };
        dateEl.addEventListener('change', preview);
        $('#a_today', m).addEventListener('click', () => { dateEl.value = today(); preview(); });
        $('#a_next', m).addEventListener('click', () => { dateEl.value = nextStart; preview(); });
        preview();
        $('#a_ok', m).addEventListener('click', () => {
          const errBox = $('#a_err', m);
          if (!dateEl.value) {
            errBox.textContent = '请填写授权起始日';
            errBox.classList.add('on');
            return;
          }
          const dt = dateEl.value;
          C.authorize(S.db, dev, { date: dt, note: $('#a_note', m).value });
          C.saveDB(S.db);
          closeModal(); render();
          toast(rem > 0 && !isShare
            ? '已授权至 ' + C.fmtD(dev.authEnd) + '，待收 ' + money(rem) + ' 仍挂在提醒里'
            : '授权已续到 ' + C.fmtD(dev.authEnd));
        });
      }
    });
  }

  function openCalcSent(dev) {    modal({
      title: '确认寄出授权计算器',
      body: `
        <div class="info-list">
          <div class="ir"><span>客户</span><span>${esc(dev.customer)}</span></div>
          <div class="ir"><span>机器</span><span>${esc(dev.machineName)} · ${esc(dev.machineNo)}</span></div>
          <div class="ir"><span>货款</span><span>已收齐 ${money(dev.received)}</span></div>
        </div>
        <p class="note mt12">货款已收齐，这一步提醒的是<b>把授权计算器寄给客户</b>。确认后本设备不再提醒，仍可在台账里随时查到。</p>
        <div class="form-grid mt12">
          <div class="field"><label>寄出日期</label><input class="input" type="date" id="c_date" value="${today()}"></div>
          <div class="field"><label>快递单号（可选）</label><input class="input" id="c_track" placeholder="如：顺丰 SF1234567890"></div>
          <div class="field span2"><label>备注</label><input class="input" id="c_note"></div>
        </div>`,
      foot: `<button class="btn soft" data-close="1">取消</button>
             <button class="btn primary" id="c_ok">确认已寄出</button>`,
      onMount(m) {
        $('#c_ok', m).addEventListener('click', () => {
          C.confirmCalculatorSent(S.db, dev, {
            date: $('#c_date', m).value || today(),
            trackingNo: $('#c_track', m).value,
            note: $('#c_note', m).value
          });
          C.saveDB(S.db);
          closeModal(); render();
          toast('已确认寄出，该设备不再提醒（状态：已结清）');
        });
      }
    });
  }

  function askReturn(dev) {
    confirmBox('确认退货？',
      `将把 <b>${esc(dev.customer)} · ${esc(dev.machineNo)}</b> 标记为已退货，并从所有提醒中移除。<br><br>
       记录不会删除：它会从在售台账移出，只在「台账 → 已退货」这一栏里可查（只读，不能编辑或结算），用于留痕。`,
      '确认退货', true, () => {
        C.markReturned(S.db, dev, '');
        C.saveDB(S.db); render(); toast('已标记退货');
      });
  }

  // ---------------- 设备详情 ----------------
  function openDetail(dev) {
    const pays = S.db.payments.filter(p => p.deviceId === dev.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const rem = C.remaining(dev);
    const left = C.daysLeft(dev, today());
    const leftTxt = left == null ? '—' : (left < 0 ? `已过期 ${Math.abs(left)} 天` : `剩 ${left} 天`);
    modal({
      title: '设备详情',
      body: `
        <div class="flex" style="justify-content:space-between">
          <div>
            <div style="font-size:17px;font-weight:650">${esc(dev.customer)}</div>
            <div class="note">${esc(dev.machineName)} · <span class="mono">${esc(dev.machineNo)}</span></div>
          </div>
          <div>${statusChip(dev)}</div>
        </div>
        <div class="info-list mt12">
          <div class="ir"><span>出库单号</span><span class="mono">${esc(dev.orderNo)}</span></div>
          <div class="ir"><span>出货日期</span><span>${esc(C.fmtD(dev.shipDate))}</span></div>
          ${dev.shipper ? `<div class="ir"><span>出货人</span><span>${esc(dev.shipper)}</span></div>` : ''}
          ${dev.qty > 1 ? `<div class="ir"><span>件数</span><span>共 ${dev.qty} 件，第 ${dev.pieceIndex} 件</span></div>` : ''}
          <div class="ir"><span>联系人</span><span>${esc(dev.contact || '—')} ${esc(dev.phone || '')}</span></div>
          <div class="ir"><span>目的地址</span><span>${esc([dev.destProvince, dev.destCity, dev.destAddr].filter(Boolean).join(' ') || '—')}</span></div>
          <div class="ir"><span>送货承运</span><span>${esc(dev.carrier || '—')}</span></div>
          <div class="ir"><span>分成模式</span><span>${dev.mode}</span></div>
          ${dev.collectRate > 0 ? `<div class="ir"><span>收款比例</span><span>合同约定 ${dev.collectRate}%（占营收，仅记录）</span></div>` : ''}
          ${dev.coinValue ? `<div class="ir"><span>币值</span><span>${esc(dev.coinValue)}<span class="note">（本场地，出厂记录时确认）</span></span></div>` : ''}
          ${dev.mode === C.MODE.INST ? `
          <div class="ir"><span>设备总款</span><span>${money(dev.totalAmount)}</span></div>
          <div class="ir"><span>首付款</span><span>${money(dev.downPayment)}</span></div>
          <div class="ir"><span>已收金额</span><span>${money(dev.received)}</span></div>
          <div class="ir"><span>待收余款</span><span style="${rem > 0 ? 'color:#dc2626;font-weight:600' : 'color:#16a34a'}">${money(rem)}</span></div>` : `
          <div class="ir"><span>累计实收</span><span>${money(dev.received)}</span></div>
          ${dev.deposit > 0 ? `<div class="ir"><span>设备押金</span><span>${money(dev.deposit)}<span class="note">（仅记录，退场退还）</span></span></div>` : ''}`}
          <div class="ir"><span>授权起止</span><span>${esc(C.fmtD(dev.authStart))} 至 ${esc(C.fmtD(dev.authEnd))}</span></div>
          <div class="ir"><span>授权剩余</span><span>${leftTxt}（提前 ${dev.remindDays} 天提醒）</span></div>
          ${dev.mode === C.MODE.INST ? `<div class="ir"><span>本次结算</span><span>${dev.authOnlyPending
            ? `<b style="color:#dc2626">已授权，款未收</b>（${esc(C.fmtD(dev.lastAuthDate || dev.authStart))} 打的码，待结算）`
            : (rem > 0 ? '未完成' : '已完成')}</span></div>`
          : `<div class="ir"><span>本次结算</span><span>${dev.authOnlyPending
            ? `<b style="color:#dc2626">已授权，本期未结算</b>（${esc(C.fmtD(dev.lastAuthDate || dev.authStart))} 打的码）`
            : '按营收核定后登记实收'}</span></div>`}
          ${dev.calculatorSent ? `<div class="ir"><span>计算器已寄</span><span>${esc(C.fmtD(dev.calculatorSentDate))} ${esc(dev.calculatorTrackingNo || '')}</span></div>` : ''}
          ${dev.note ? `<div class="ir"><span>备注</span><span>${esc(dev.note)}</span></div>` : ''}
        </div>

        <div class="section-title"><h3>收款与结算记录</h3></div>
        ${pays.length ? `<div class="timeline">${pays.map(p => `
          <div class="tl-item">
            <i class="tl-dot ${p.amount > 0 ? '' : 'gray'}"></i>
            <div class="tl-body">
              <h5>${esc(p.type)}${p.amount > 0 ? ' · ' + money(p.amount) : ''}</h5>
              <div class="t">${esc(C.fmtD(p.date))}　${dev.mode === C.MODE.INST
                ? `累计已收 ${money(p.receivedAfter)}　待收 ${money(p.remainingAfter)}`
                : `本次实收 ${money(p.amount)}　累计实收 ${money(p.receivedAfter)}`}${p.authEnd ? '　授权至 ' + esc(C.fmtD(p.authEnd)) : ''}</div>
              ${p.note ? `<div class="t">${esc(p.note)}</div>` : ''}
            </div>
          </div>`).join('')}</div>` : `<p class="note">暂无收款记录。</p>`}
        ${dev.returned ? `<p class="note mt12">该设备已标记退货（${esc(C.fmtD(dev.returnedAt)) || '—'}），记录只读留痕：不参与提醒、不出现在在售台账，不能编辑或结算。若属误标，可点下方"恢复在售"。</p>` : ''}
      `,
      foot: dev.returned
        ? `<button class="btn soft" data-close="1">关闭</button>
           <button class="btn ghost sm" id="d_unreturn">恢复在售</button>`
        : `<button class="btn danger sm" id="d_return">退货</button>
           <button class="btn soft sm" id="d_print">出库单</button>
           <button class="btn soft sm" id="d_edit">编辑</button>
           ${(dev.mode === C.MODE.SHARE || rem > 0) ? `<button class="btn soft sm" id="d_auth">授权</button>` : ''}
           <button class="btn primary" id="d_settle">结算</button>`,
      onMount(m) {
        const on = (id, fn) => { const el = $(id, m); if (el) el.addEventListener('click', fn); };
        on('#d_auth', () => { closeModal(); openAuth(dev); });
        on('#d_settle', () => {
          if (C.statusOf(dev) === C.STATUS.CALC) { closeModal(); openCalcSent(dev); }
          else { closeModal(); openSettle(dev); }
        });
        on('#d_edit', () => { closeModal(); openForm(dev); });
        on('#d_print', () => { closeModal(); openPrint(dev); });
        on('#d_return', () => { closeModal(); askReturn(dev); });
        on('#d_unreturn', () => {
          confirmBox('恢复在售？',
            `将把 <b>${esc(dev.customer)} · ${esc(dev.machineNo)}</b> 恢复为在售设备，重新进入台账与提醒判断。`,
            '恢复在售', false, () => {
              C.unmarkReturned(S.db, dev);
              C.saveDB(S.db); closeModal(); render(); toast('已恢复在售');
            });
        });
      }
    });
  }

  // ---------------- 视图：首页 ----------------
  /** 备份提醒：从没备份过、或已超过 7 天没导份 → 顶一条提醒 */
  function backupBanner(bAge) {
    if (bAge != null && bAge < 7) return '';
    const head = bAge == null ? '还没导出过备份' : `距上次备份已经 ${bAge} 天`;
    return `<div class="card mt12" style="border-left:4px solid #dc2626">
      <div style="padding:12px 14px;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap">
        <div style="flex:1;min-width:160px"><b style="color:#dc2626">${head}</b>
          <div class="note">数据只存在这台电脑的浏览器里，清缓存、换浏览器、换电脑都会没了。导一份 JSON 放到固定文件夹最稳。</div></div>
        <button class="btn sm primary" data-act="backup">立即备份</button>
      </div>
    </div>`;
  }

  function renderHome() {
    const t = today();
    const m = C.stats(S.db, t);
    const bAge = C.backupAgeDays(t);
    const remList = C.buildReminderList(S.db, t);
    const due = remList.filter(r => r.items.some(i => i.type === 'money'));
    const dueSum = S.db.devices.reduce((s, d) => s + (d.returned ? 0 : C.remaining(d)), 0);
    const recent = S.db.devices.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5);

    return `
      <div class="hero">
        <h2>待收货款</h2>
        <div class="big">${money(dueSum)}</div>
        <div class="sub">${due.length} 台设备有待收款　·　${remList.length} 条待办提醒</div>
        <div class="hero-grid">
          <div><b>${m.live}</b><span>在册设备</span></div>
          <div><b>${m.expiring}</b><span>30 天内到期</span></div>
          <div><b>${m.expired}</b><span>已过期</span></div>
        </div>
      </div>

      <div class="btn-row mt12">
        <button class="btn primary grow" data-act="new">＋ 新建建档</button>
        <button class="btn grow" data-act="remind">待办提醒${remList.length ? ' · ' + remList.length : ''}</button>
      </div>

      ${backupBanner(bAge)}

      ${C.Cloud.enabled() ? `<div class="card mt12"><div style="padding:12px 14px;display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap">
        <div><b>云同步</b><div class="note">${C.Cloud.lastSync().at ? '上次' + (C.Cloud.lastSync().mode === 'push' ? '上传' : '下载') + '：' + esc(new Date(C.Cloud.lastSync().at).toLocaleString('zh-CN')) : '还没同步过'}</div></div>
        <div class="btn-row"><button class="btn sm soft" data-act="cloudUp">上传</button><button class="btn sm soft" data-act="cloudDown">下载</button></div>
      </div></div>` : ''}

      <div class="section-title"><h3>今日待办</h3><button class="more" data-act="remind">全部 ›</button></div>
      ${remList.length ? `<div class="card"><div class="rows">${remList.slice(0, 5).map(remindRow).join('')}</div></div>`
        : `<div class="card"><div class="empty">
             <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M20 6 9 17l-5-5"/></svg>
             <p>今天没有需要处理的提醒</p><div class="hint">出货建档后，授权到期与待收款会自动进入这里</div>
           </div></div>`}

      <div class="section-title"><h3>最近建档</h3><button class="more" data-act="ledger">台账 ›</button></div>
      ${recent.length ? `<div class="card"><div class="rows">${recent.map(deviceRow).join('')}</div></div>`
        : `<div class="card"><div class="empty"><p>还没有设备记录</p><div class="hint">点"新建建档"，填出货日期、客户、机器编号即可</div></div></div>`}

      <p class="note mt16">数据保存在本机浏览器（离线可用）。换设备时用「设置 → 导出备份」再导入；配置云端地址后可一键同步。</p>
    `;
  }

  function remindRow(r) {
    const dev = r.dev;
    return `<button class="row" data-dev="${dev.id}">
      <div class="row-main">
        <div class="row-title">
          <b>${esc(dev.customer || '未填客户')}</b>
          ${r.items.map(i => `<span class="chip ${i.level}">${i.title}</span>`).join('')}
        </div>
        <div class="row-meta">
          <span>${esc(dev.machineName)} · ${esc(dev.machineNo)}</span>
          ${r.items.map(i => `<span>${esc(i.detail)}</span>`).join('')}
        </div>
      </div>
      <div class="row-right"><small>点开处理 ›</small></div>
    </button>`;
  }

  function deviceRow(dev) {
    const rem = C.remaining(dev);
    const left = C.daysLeft(dev, today());
    const leftTxt = left == null ? '' : (left < 0 ? `已过期${Math.abs(left)}天` : `剩${left}天`);
    return `<button class="row" data-dev="${dev.id}">
      <div class="row-main">
        <div class="row-title"><b>${esc(dev.customer || '未填客户')}</b>${statusChip(dev)}</div>
        <div class="row-meta">
          <span>${esc(dev.machineName)} · <span class="mono">${esc(dev.machineNo)}</span></span>
          <span>${esc(C.fmtD(dev.shipDate))}</span>
          ${dev.shipper ? `<span>出货人 ${esc(dev.shipper)}</span>` : ''}
          ${leftTxt ? `<span>${leftTxt}</span>` : ''}
        </div>
      </div>
      <div class="row-right">
        ${dev.mode === C.MODE.INST ? `<div class="row-amount ${rem > 0 ? '' : 'zero'}">${money(rem)}</div><small>待收</small>`
        : `<div class="row-amount ${dev.received > 0 ? '' : 'zero'}">${money(dev.received)}</div><small>累计实收${dev.collectRate ? ' · 约定' + dev.collectRate + '%' : ''}</small>`}
      </div>
    </button>`;
  }

  // ---------------- 视图：台账 ----------------
  function renderLedger() {
    const q = Object.assign({}, S.ledger);
    const scope = q.scope === 'returned' ? 'returned' : 'live';
    const list = C.queryDevices(S.db, q);
    const names = Array.from(new Set(S.db.devices.map(d => d.machineName).filter(Boolean)));
    const chips = ['全部', '待收款', '待寄授权计算器', '已结清'];
    const liveCount = S.db.devices.filter(d => !d.returned).length;
    const retCount = S.db.devices.filter(d => d.returned).length;
    const activeAdv = ['machineName', 'machineNo', 'customer', 'shipper', 'dateFrom', 'dateTo', 'mode', 'payState'].filter(k => q[k] && q[k] !== '全部').length;

    return `
      <div class="toolbar">
        <label class="search">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input id="ledgerSearch" placeholder="搜客户 / 机器 / 编号 / 单号 / 出货人" value="${esc(q.keyword)}">
        </label>
        <button class="btn" data-act="filter">筛选${activeAdv ? ' ·' + activeAdv : ''}</button>
      </div>
      <div class="seg scope-seg" id="ledgerScope">
        <button type="button" data-scope="live" class="${scope === 'live' ? 'on' : ''}">在售 ${liveCount}</button>
        <button type="button" data-scope="returned" class="${scope === 'returned' ? 'on' : ''}">已退货 ${retCount}</button>
      </div>
      ${scope === 'live' ? `<div class="filterbar">
        ${chips.map(c => `<button class="fchip ${q.status === c ? 'on' : ''}" data-status="${c}">${c}</button>`).join('')}
      </div>` : `<p class="note mt8">已退货记录只读留痕：不参与提醒，不能编辑或结算；需要改动请先"恢复在售"。</p>`}
      <div class="flex" style="justify-content:space-between;padding:0 2px 8px">
        <span class="note">共 ${list.length} 台${scope === 'live' && q.status !== '全部' ? '（' + q.status + '）' : ''}${scope === 'returned' ? '（已退货）' : ''}</span>
        <button class="btn sm ghost" data-act="export">导出 Excel</button>
      </div>
      ${list.length ? `<div class="card"><div class="rows">${list.map(deviceRow).join('')}</div></div>`
        : `<div class="card"><div class="empty">
            <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <p>没有符合条件的设备</p><div class="hint">换个关键词，或点"筛选"调整条件</div>
          </div></div>`}
      ${activeAdv ? `<p class="note mt12">已应用 ${activeAdv} 个筛选条件。<button class="more" data-act="filterReset" style="color:#0d9488;background:none;border:0">全部清除</button></p>` : ''}
      ${names.length ? `<p class="note mt12">机器型号：${names.map(n => `<span class="chip gray" style="margin:2px 4px 2px 0">${esc(n)}</span>`).join('')}</p>` : ''}
    `;
  }

  function openFilter() {
    const q = S.ledger;
    const names = Array.from(new Set(S.db.devices.map(d => d.machineName).filter(Boolean)));
    const shippers = Array.from(new Set(S.db.devices.map(d => String(d.shipper || '').trim()).filter(Boolean))).sort();
    modal({
      title: '筛选查询',
      body: `
        <div class="form-grid">
          <div class="field"><label>机器名称</label>
            <select class="input" id="q_machineName"><option value="">全部</option>
              ${names.map(n => `<option value="${esc(n)}" ${q.machineName === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
            </select></div>
          <div class="field"><label>机器编号</label><input class="input" id="q_machineNo" value="${esc(q.machineNo)}" placeholder="可只输入片段"></div>
          <div class="field"><label>客户名</label><input class="input" id="q_customer" value="${esc(q.customer)}" placeholder="可只输入片段"></div>
          <div class="field"><label>出货人</label>
            <select class="input" id="q_shipper"><option value="">全部</option>
              ${shippers.map(n => `<option value="${esc(n)}" ${q.shipper === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
            </select></div>
          <div class="field"><label>出货日期（从）</label><input class="input" type="date" id="q_dateFrom" value="${esc(q.dateFrom)}"></div>
          <div class="field"><label>出货日期（至）</label><input class="input" type="date" id="q_dateTo" value="${esc(q.dateTo)}"></div>
          <div class="field"><label>分成模式</label>
            <select class="input" id="q_mode">
              <option value="">全部</option>
              <option value="${C.MODE.INST}" ${q.mode === C.MODE.INST ? 'selected' : ''}>${C.MODE.INST}</option>
              <option value="${C.MODE.SHARE}" ${q.mode === C.MODE.SHARE ? 'selected' : ''}>${C.MODE.SHARE}</option>
            </select></div>
          <div class="field"><label>回款情况（仅货款分期）</label>
            <select class="input" id="q_payState">
              <option value="全部" ${q.payState === '全部' || !q.payState ? 'selected' : ''}>全部</option>
              <option value="已收齐" ${q.payState === '已收齐' ? 'selected' : ''}>已收齐</option>
              <option value="未收齐" ${q.payState === '未收齐' ? 'selected' : ''}>未收齐</option>
            </select></div>
        </div>
        <p class="hintline mt12">"回款情况"只对货款分期模式生效，合作分成没有收款总额。</p>`,
      foot: `<button class="btn soft" id="q_reset">重置</button><button class="btn primary" id="q_apply">应用</button>`,
      onMount(m) {
        $('#q_apply', m).addEventListener('click', () => {
          Object.assign(S.ledger, {
            machineName: $('#q_machineName', m).value,
            machineNo: $('#q_machineNo', m).value.trim(),
            customer: $('#q_customer', m).value.trim(),
            shipper: $('#q_shipper', m).value,
            dateFrom: $('#q_dateFrom', m).value,
            dateTo: $('#q_dateTo', m).value,
            mode: $('#q_mode', m).value,
            payState: $('#q_payState', m).value
          });
          closeModal(); render();
        });
        $('#q_reset', m).addEventListener('click', () => {
          Object.assign(S.ledger, { machineName: '', machineNo: '', customer: '', shipper: '', dateFrom: '', dateTo: '', mode: '', payState: '全部' });
          closeModal(); render();
        });
      }
    });
  }

  // ---------------- 视图：提醒 ----------------
  function renderRemind() {
    const t = today();
    const all = C.buildReminderList(S.db, t);
    const groups = [
      { key: 'auth', label: '授权到期' },
      { key: 'money', label: '待收余款' },
      { key: 'calc', label: '待寄授权计算器' }
    ];
    const active = S.remindFilter;
    const list = active === '全部' ? all : all.filter(r => r.items.some(i => i.type === active));
    const counts = {
      auth: all.filter(r => r.items.some(i => i.type === 'auth')).length,
      money: all.filter(r => r.items.some(i => i.type === 'money')).length,
      calc: all.filter(r => r.items.some(i => i.type === 'calc')).length
    };

    return `
      <div class="card card-pad" style="background:#fff">
        <div class="flex" style="justify-content:space-between">
          <div><b style="font-size:16px">待处理 ${all.length} 条</b>
            <div class="note">提醒不会被"划掉"，只有结算或退货才能清除</div></div>
        </div>
      </div>
      <div class="filterbar mt12">
        <button class="fchip ${active === '全部' ? 'on' : ''}" data-rfilter="全部">全部 ${all.length}</button>
        ${groups.map(g => `<button class="fchip ${active === g.key ? 'on' : ''}" data-rfilter="${g.key}">${g.label} ${counts[g.key]}</button>`).join('')}
      </div>

      ${list.length ? list.map(r => {
        const dev = r.dev;
        return `<div class="card mt12">
          <div class="row" data-dev="${dev.id}" style="border-bottom:1px solid var(--line)">
            <div class="row-main">
              <div class="row-title"><b>${esc(dev.customer)}</b>${r.items.map(i => `<span class="chip ${i.level}">${i.title}</span>`).join('')}</div>
              <div class="row-meta">
                <span>${esc(dev.machineName)} · <span class="mono">${esc(dev.machineNo)}</span></span>
                ${dev.mode === C.MODE.INST ? `<span>待收 ${money(C.remaining(dev))}</span>` : `<span>累计实收 ${money(dev.received)}${dev.collectRate ? ' · 约定' + dev.collectRate + '%' : ''}</span>`}
              </div>
              ${r.items.map(i => `<div class="note" style="margin-top:4px">${esc(i.detail)}</div>`).join('')}
            </div>
          </div>
          <div style="padding:10px 12px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary sm" data-settle="${dev.id}">${r.items.some(i => i.type === 'calc') ? '确认寄出' : '结算'}</button>
            ${(dev.mode === C.MODE.SHARE || C.remaining(dev) > 0) && !r.items.some(i => i.type === 'calc')
              ? `<button class="btn sm soft" data-auth="${dev.id}">仅授权（${dev.mode === C.MODE.SHARE ? '未结算' : '未收款'}）</button>` : ''}
            <button class="btn sm soft" data-detail="${dev.id}">详情</button>
            <button class="btn sm soft" data-return="${dev.id}">退货</button>
          </div>
        </div>`;
      }).join('') : `<div class="card mt12"><div class="empty">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M20 6 9 17l-5-5"/></svg>
          <p>${active === '全部' ? '没有待处理提醒' : '这一类没有待处理项'}</p>
          <div class="hint">授权到期前 ${S.db.meta.defaultRemindDays} 天起自动出现（到期即收这一期）</div>
        </div></div>`}
    `;
  }

  // ---------------- 视图：统计 ----------------
  function renderStats() {
    const m = C.stats(S.db, today());
    const byCustomer = {};
    S.db.devices.filter(d => !d.returned).forEach(d => {
      const k = d.customer || '未填客户';
      byCustomer[k] = byCustomer[k] || { n: 0, total: 0, received: 0, remain: 0 };
      byCustomer[k].n++;
      if (d.mode === C.MODE.INST) {
        byCustomer[k].total += d.totalAmount;
        byCustomer[k].received += d.received;
        byCustomer[k].remain += C.remaining(d);
      }
    });
    const custRows = Object.entries(byCustomer).sort((a, b) => b[1].remain - a[1].remain);
    const byMonth = {};
    S.db.devices.filter(d => !d.returned).forEach(d => {
      const k = String(d.shipDate || '').slice(0, 7) || '未知';
      byMonth[k] = (byMonth[k] || 0) + 1;
    });
    const monthRows = Object.entries(byMonth).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8);

    return `
      <div class="kpi-grid">
        <div class="kpi"><div class="k">在册设备</div><div class="v">${m.live}<small>台</small></div></div>
        <div class="kpi"><div class="k">本月出货</div><div class="v">${m.thisMonth}<small>台</small></div></div>
        <div class="kpi"><div class="k">30 天内到期</div><div class="v">${m.expiring}<small>台</small></div></div>
        <div class="kpi"><div class="k">已过期</div><div class="v" style="color:#dc2626">${m.expired}<small>台</small></div></div>
      </div>
      <div class="card mt12 card-pad">
        <div class="flex" style="justify-content:space-between"><span class="note">设备总款（仅货款分期）</span><b>${money(m.totalAll)}</b></div>
        <div class="flex mt8" style="justify-content:space-between"><span class="note">已收金额</span><b style="color:#16a34a">${money(m.receivedAll)}</b></div>
        <div class="flex mt8" style="justify-content:space-between"><span class="note">待收余款</span><b style="color:#dc2626">${money(m.remainAll)}</b></div>
        <div class="flex mt8" style="justify-content:space-between"><span class="note">合作分成累计实收</span><b style="color:#16a34a">${money(m.receivedShare)}</b></div>
        <div class="sep"></div>
        <div class="flex" style="justify-content:space-between"><span class="note">待寄授权计算器</span><span class="chip info">${m.calcCount} 台</span></div>
        <div class="flex mt8" style="justify-content:space-between"><span class="note">已退货（留痕）</span><span class="chip gray">${m.returned} 台</span></div>
      </div>

      <div class="section-title"><h3>按客户汇总</h3></div>
      <div class="card"><div style="overflow-x:auto">
        <table class="tbl"><thead><tr><th>客户</th><th class="num">台数</th><th class="num">总款</th><th class="num">已收</th><th class="num">待收</th></tr></thead>
        <tbody>${custRows.length ? custRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.n}</td><td class="num">${money(v.total)}</td><td class="num">${money(v.received)}</td><td class="num" style="color:#dc2626">${money(v.remain)}</td></tr>`).join('')
        : `<tr><td colspan="5" class="note">暂无数据</td></tr>`}</tbody></table>
      </div></div>

      <div class="section-title"><h3>按出货月份</h3></div>
      <div class="card"><div style="overflow-x:auto">
        <table class="tbl"><thead><tr><th>月份</th><th class="num">出货台数</th></tr></thead>
        <tbody>${monthRows.length ? monthRows.map(([k, v]) => `<tr><td class="mono">${esc(k)}</td><td class="num">${v}</td></tr>`).join('')
        : `<tr><td colspan="2" class="note">暂无数据</td></tr>`}</tbody></table>
      </div></div>
      <p class="note mt12">统计口径：应收 / 待收只算货款分期设备；合作分成没有收款总额，只统计"累计实收"与台数。收款比例是合同约定值，仅记录，不参与这些金额的计算。</p>
    `;
  }

  // ---------------- 视图：设置 ----------------
  function renderSettings() {
    const cloud = C.Cloud.cfg();
    const snaps = C.listSnapshots().reverse();
    const lastSync = C.Cloud.lastSync();
    const bAge = C.backupAgeDays(today());
    const bTxt = bAge == null ? '还没导出过备份' : (bAge === 0 ? '今天已备份' : `距上次备份 ${bAge} 天`);
    return `
      <div class="card">
        <div class="card-pad" style="border-bottom:1px solid var(--line)"><b>基本信息</b></div>
        <div style="padding:12px 14px">
          <div class="field"><label>公司 / 落款名称（印在出库单底部）</label>
            <input class="input" id="set_company" value="${esc(S.db.meta.company)}"></div>
          <div class="form-grid mt12">
            <div class="field"><label>默认授权时长（天 1-30）</label><input class="input" type="number" inputmode="numeric" min="1" max="30" id="set_authDays" value="${S.db.meta.defaultAuthDays}"></div>
            <div class="field"><label>默认提醒周期（提前天数 1-10）</label><input class="input" type="number" inputmode="numeric" min="1" max="10" id="set_days" value="${S.db.meta.defaultRemindDays}"></div>
          </div>
          <button class="btn primary block mt12" data-act="saveMeta">保存设置</button>
        </div>
      </div>

      <div class="card">
        <div class="card-pad" style="border-bottom:1px solid var(--line)"><b>数据</b></div>
        <div class="setting-item"><div><div class="si-t">导出 Excel</div><div class="si-d">台账 / 收款记录 / 提醒清单 / 汇总 四个工作表</div></div>
          <div class="si-right"><button class="btn sm ghost" data-act="export">导出</button></div></div>
        <div class="setting-item"><div><div class="si-t">导入 Excel</div><div class="si-d">按"机器编号"匹配，已有则更新、没有则新增</div></div>
          <div class="si-right"><label class="btn sm soft" style="cursor:pointer">选择文件<input type="file" id="impFile" accept=".xlsx,.xls,.csv" hidden></label></div></div>
        <div class="setting-item"><div><div class="si-t">导出备份（JSON）</div><div class="si-d">换手机 / 换电脑时整份搬走　·　${esc(bTxt)}</div></div>
          <div class="si-right"><button class="btn sm soft" data-act="backup">备份</button></div></div>
        <div class="setting-item"><div><div class="si-t">从备份恢复</div><div class="si-d">会覆盖当前全部数据</div></div>
          <div class="si-right"><label class="btn sm soft" style="cursor:pointer">恢复<input type="file" id="resFile" accept=".json" hidden></label></div></div>
        <div class="setting-item"><div><div class="si-t">清空全部数据</div><div class="si-d">不可恢复，建议先导出备份</div></div>
          <div class="si-right"><button class="btn sm danger" data-act="clearAll">清空</button></div></div>
      </div>

      <div class="card">
        <div class="card-pad" style="border-bottom:1px solid var(--line)"><b>本地快照 · 误操作回滚</b>
          <div class="note">每次保存前自动留一版（最多 12 版），改错了可以退回去。</div></div>
        ${snaps.length ? `<div class="rows">${snaps.map(s => `
          <div class="setting-item">
            <div><div class="si-t">${esc(new Date(s.at).toLocaleString('zh-CN'))}</div>
              <div class="si-d">设备 ${s.devices} 台 · 收款 ${s.payments} 条 · ${(s.size / 1024).toFixed(1)} KB</div></div>
            <div class="si-right"><button class="btn sm soft" data-snap="${s.index}">恢复这一版</button></div>
          </div>`).join('')}</div>`
        : `<div class="empty"><p>还没有快照</p><div class="hint">建档、结算、退货等保存动作后会自动生成</div></div>`}
        ${snaps.length ? `<div style="padding:0 14px 14px"><button class="btn sm ghost block" data-act="clearSnaps">清空全部快照</button></div>` : ''}
      </div>

      <div class="card">
        <div class="card-pad" style="border-bottom:1px solid var(--line)"><b>云同步</b></div>
        <div style="padding:12px 14px">
          <p class="note">已内置云端（${esc((cloud.baseUrl || '').replace(/^https?:\/\//, '').replace(/\.supabase\.co$/, '')) || '未配置'}）——电脑和手机共用同一份数据，不需要再填任何东西。<br>
          自动同步：本机保存后 10 秒自动上传；打开时若云端更新、且本机自上次同步后没改动，就自动下载。两边都改过会先问你用哪一份。</p>
          <div class="btn-row mt12">
            <button class="btn soft grow" data-act="cloudUp">上传本机数据</button>
            <button class="btn grow" data-act="cloudDown">下载云端数据</button>
          </div>
          <p class="note mt8">${lastSync.at
            ? `上次${lastSync.mode === 'push' ? '上传' : '下载'}：${esc(new Date(lastSync.at).toLocaleString('zh-CN'))}`
            : '尚未同步过'}</p>

          <details class="mt12"><summary class="note">高级设置（地址 / key / 表结构 · 一般不需要动）</summary>
            <p class="note mt8">key 用 Settings → API Keys 里的 <b>Publishable key</b>（<span class="mono">sb_publishable_…</span>，可公开，低权限）；老项目也可以填旧版 <span class="mono">anon</span>（<span class="mono">eyJ</span> 开头）。两种都支持。<br>
            表结构（SQL，在 Supabase SQL Editor 里执行一次）：<br>
            <span class="mono" style="word-break:break-all">create table if not exists registry (id text primary key, payload jsonb not null, updated_at timestamptz default now());<br>
            alter table registry enable row level security;<br>
            create policy "registry anon all" on registry for all using (true) with check (true);<br>
            grant usage on schema public to anon;<br>
            grant select, insert, update, delete on public.registry to anon;</span></p>
            <div class="field mt12"><label>项目地址（Project URL）</label>
              <input class="input" id="cloud_base" value="${esc(cloud.baseUrl || '')}" placeholder="https://xxxx.supabase.co"></div>
            <div class="field mt12"><label>API key（Publishable key，或旧版 anon）</label>
              <input class="input" id="cloud_key" value="${esc(cloud.anonKey || '')}" placeholder="sb_publishable_... 或 eyJhbGciOi..."></div>
            <div class="form-grid mt12">
              <div class="field"><label>表名</label><input class="input" id="cloud_table" value="${esc(cloud.table || 'registry')}" placeholder="registry"></div>
              <div class="field"><label>行 id</label><input class="input" id="cloud_row" value="${esc(cloud.rowId || 'main')}" placeholder="main"></div>
            </div>
            <div class="btn-row mt12">
              <button class="btn soft grow" data-act="cloudSave">保存配置</button>
              <button class="btn soft grow" data-act="cloudReset">恢复内置默认云端</button>
              <button class="btn soft grow" data-act="cloudClear">清空并停用云同步</button>
            </div>
            <details class="mt8"><summary class="note">用自建小接口（不用 Supabase）</summary>
              <div class="field mt12"><label>同步地址（URL）</label>
                <input class="input" id="cloud_url" value="${esc(cloud.url || '')}" placeholder="https://你的域名/api/device-data"></div>
              <div class="field mt12"><label>访问令牌（可选，Bearer）</label>
                <input class="input" id="cloud_token" value="${esc(cloud.token || '')}" placeholder="留空则不发送"></div>
              <p class="note mt8">接口约定：GET 返回 <span class="mono">{ "data": {…} }</span>，PUT 接收同样结构并覆盖保存。填了这个地址就按自建接口走，不填则走上面的 Supabase。</p>
            </details>
          </details>
        </div>
      </div>

      <div class="card card-pad">
        <b>关于</b>
        <p class="note mt8">设备出货登记系统 v1.1　·　字段与规则依据《游戏设备信息登记系统方案 V1.0》：<br>
        待收余款 = 设备总款 − 已收金额；授权到期日 = 起始日 + 授权时长（天）− 1 天；先授权后结算时，结算只记收款、不重算授权。<br>
        提醒一旦触发，只有"结算"或"退货"能清除。</p>
      </div>
      <p class="note mt12">数据行数：设备 ${S.db.devices.length}，收款记录 ${S.db.payments.length}。最后保存：${esc(new Date(S.db.meta.updatedAt).toLocaleString('zh-CN'))}</p>
    `;
  }

  // ---------------- 主渲染 ----------------
  const VIEWS = { home: renderHome, ledger: renderLedger, remind: renderRemind, stats: renderStats, settings: renderSettings };

  function render() {
    $$('.view').forEach(v => v.classList.toggle('active', v.dataset.view === S.view));
    const el = $('.view[data-view="' + S.view + '"]');
    if (el) el.innerHTML = VIEWS[S.view]();

    const badge = $('#tabBadge');
    const n = C.buildReminderList(S.db, today()).length;
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : n;
    $('#brandCompany').textContent = S.db.meta.company;
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === S.view));
    window.scrollTo({ top: 0 });
  }

  function go(view) { S.view = view; render(); }

  // ---------------- 事件 ----------------
  document.addEventListener('click', e => {
    const tab = e.target.closest('.tab');
    if (tab) { go(tab.dataset.view); return; }

    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'new') return openForm(null);
      if (a === 'remind') return go('remind');
      if (a === 'ledger') return go('ledger');
      if (a === 'filter') return openFilter();
      if (a === 'filterReset') {
        Object.assign(S.ledger, { machineName: '', machineNo: '', customer: '', dateFrom: '', dateTo: '', mode: '', payState: '全部' });
        return render();
      }
      if (a === 'export') return exportExcel();
      if (a === 'backup') return backupJSON();
      if (a === 'saveMeta') return saveMeta();
      if (a === 'clearAll') return clearAll();
      if (a === 'cloudSave') return cloudSave();
      if (a === 'cloudReset') return cloudReset();
      if (a === 'cloudClear') return cloudClear();
      if (a === 'cloudUp') return cloudUp();
      if (a === 'cloudDown') return cloudDown();
      if (a === 'clearSnaps') return clearSnaps();
    }

    const snap = e.target.closest('[data-snap]');
    if (snap) return restoreSnap(Number(snap.dataset.snap));

    const st = e.target.closest('[data-status]');
    if (st) { S.ledger.status = st.dataset.status; return render(); }

    const sc = e.target.closest('[data-scope]');
    if (sc) {
      S.ledger.scope = sc.dataset.scope;
      S.ledger.status = '全部';
      return render();
    }

    const rf = e.target.closest('[data-rfilter]');
    if (rf) { S.remindFilter = rf.dataset.rfilter; return render(); }

    const settle = e.target.closest('[data-settle]');
    if (settle) {
      const dev = S.db.devices.find(d => d.id === settle.dataset.settle);
      if (!dev) return;
      return C.statusOf(dev) === C.STATUS.CALC ? openCalcSent(dev) : openSettle(dev);
    }
    const det = e.target.closest('[data-detail]');
    if (det) { const dev = S.db.devices.find(d => d.id === det.dataset.detail); if (dev) openDetail(dev); return; }
    const auth = e.target.closest('[data-auth]');
    if (auth) { const dev = S.db.devices.find(d => d.id === auth.dataset.auth); if (dev) openAuth(dev); return; }
    const ret = e.target.closest('[data-return]');
    if (ret) { const dev = S.db.devices.find(d => d.id === ret.dataset.return); if (dev) askReturn(dev); return; }

    const row = e.target.closest('[data-dev]');
    if (row) {
      const dev = S.db.devices.find(d => d.id === row.dataset.dev);
      if (dev) openDetail(dev);
      return;
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'ledgerSearch') {
      S.ledger.keyword = e.target.value;
      const el = $('.view[data-view="ledger"]');
      if (el) {
        const active = document.activeElement === e.target;
        el.innerHTML = renderLedger();
        if (active) { const s = $('#ledgerSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
      }
    }
  });

  document.addEventListener('change', e => {
    if (e.target.id === 'impFile') importExcel(e.target.files[0]);
    if (e.target.id === 'resFile') restoreJSON(e.target.files[0]);
  });

  $('#btnQuickNew').addEventListener('click', () => openForm(null));
  $('#btnQuickExport').addEventListener('click', () => exportExcel());

  // ---------------- Excel 导出 ----------------
  const XLSX_OK = () => typeof XLSX !== 'undefined';

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  const LEDGER_HEADERS = ['出库单号', '出货日期', '客户名称', '联系人', '联系电话', '机器名称', '机器编号', '币值', '数量（件）', '件号',
    '目的地址（省）', '目的地址（市）', '详细地址', '送货方式与承运', '出货人', '分成模式', '设备总款', '首付款', '设备押金', '已收金额', '待收余款',
    '收款比例（%）', '授权时长（天）', '授权起始日', '授权到期日', '提醒周期（天）', '下次提醒日', '状态',
    '本次结算', '最近授权日', '计算器寄出日期', '备注'];

  function ledgerRow(d) {
    const rem = C.remaining(d);
    return [d.orderNo, d.shipDate, d.customer, d.contact, d.phone, d.machineName, d.machineNo, d.coinValue || '', d.qty, d.pieceIndex,
      d.destProvince, d.destCity, d.destAddr, d.carrier, d.shipper || '', d.mode, d.mode === C.MODE.INST ? d.totalAmount : '',
      d.mode === C.MODE.INST ? d.downPayment : '', d.mode === C.MODE.SHARE ? (d.deposit || 0) : '', d.received, d.mode === C.MODE.INST ? rem : '',
      d.collectRate || '', d.authDays, d.authStart, d.authEnd, d.remindDays, C.remindDate(d),
      C.statusOf(d),
      d.authOnlyPending ? '已授权未收款' : (d.mode === C.MODE.INST ? (rem > 0 ? '未完成' : '已完成') : ''),
      d.lastAuthDate || '', d.calculatorSentDate || '', d.note];
  }

  function exportExcel() {
    if (!S.db.devices.length) { toast('还没有数据可以导出'); return; }
    if (!XLSX_OK()) { exportCSV(); return; }
    const t = today();
    const wb = XLSX.utils.book_new();

    const ledger = [LEDGER_HEADERS].concat(S.db.devices.map(ledgerRow));
    const ws1 = XLSX.utils.aoa_to_sheet(ledger);
    ws1['!cols'] = LEDGER_HEADERS.map((h, i) => ({ wch: Math.max(9, Math.min(22, h.length * 2 + 4)) }));
    XLSX.utils.book_append_sheet(wb, ws1, '设备台账');

    const payH = ['结算日期', '出库单号', '客户名称', '机器编号', '类型', '本次收款', '累计已收', '待收余款', '授权到期日', '备注'];
    const payRows = S.db.payments.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).map(p => {
      const dev = S.db.devices.find(d => d.id === p.deviceId) || {};
      return [p.date, dev.orderNo || '', p.customer, p.machineNo, p.type, p.amount, p.receivedAfter, p.remainingAfter, p.authEnd, p.note];
    });
    const ws2 = XLSX.utils.aoa_to_sheet([payH].concat(payRows));
    ws2['!cols'] = payH.map(h => ({ wch: Math.max(10, h.length * 2 + 4) }));
    XLSX.utils.book_append_sheet(wb, ws2, '收款记录');

    const remH = ['提醒类型', '客户名称', '机器名称', '机器编号', '出库单号', '内容', '授权到期日', '待收余款'];
    const remRows = [];
    C.buildReminderList(S.db, t).forEach(r => r.items.forEach(i => remRows.push([
      i.title, r.dev.customer, r.dev.machineName, r.dev.machineNo, r.dev.orderNo, i.detail, r.dev.authEnd,
      r.dev.mode === C.MODE.INST ? C.remaining(r.dev) : ''
    ])));
    const ws3 = XLSX.utils.aoa_to_sheet([remH].concat(remRows));
    ws3['!cols'] = remH.map(h => ({ wch: Math.max(12, h.length * 2 + 6) }));
    XLSX.utils.book_append_sheet(wb, ws3, '提醒清单');

    const m = C.stats(S.db, t);
    const ws4 = XLSX.utils.aoa_to_sheet([
      ['统计项', '数值', '导出日期', t],
      ['在册设备（台）', m.live],
      ['本月出货（台）', m.thisMonth],
      ['30 天内到期（台）', m.expiring],
      ['已过期（台）', m.expired],
      ['设备总款（货款分期）', m.totalAll],
      ['已收金额', m.receivedAll],
      ['待收余款', m.remainAll],
      ['合作分成累计实收', m.receivedShare],
      ['待寄授权计算器（台）', m.calcCount],
      ['已退货（台）', m.returned]
    ]);
    ws4['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws4, '汇总');

    XLSX.writeFile(wb, `设备登记_${t}.xlsx`);
    toast('已导出 Excel');
  }

  function exportCSV() {
    const lines = [LEDGER_HEADERS.join(',')].concat(
      S.db.devices.map(d => ledgerRow(d).map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(','))
    );
    download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `设备登记_${today()}.csv`);
    toast('已导出 CSV（可用 Excel 打开）');
  }

  // ---------------- Excel 导入 ----------------
  function importExcel(file) {
    if (!file) return;
    if (!XLSX_OK()) { toast('缺少 Excel 解析库，请改用 JSON 备份恢复'); return; }
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        const name = wb.SheetNames.indexOf('设备台账') >= 0 ? '设备台账' : wb.SheetNames[0];
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' });
        if (!rows.length) { toast('文件里没有数据'); return; }
        const header = rows[0].map(s => String(s).trim());
        const idx = h => header.indexOf(h);
        const need = ['客户名称', '机器名称', '机器编号'];
        if (need.some(n => idx(n) < 0)) { toast('表头不匹配，需要至少包含：客户名称 / 机器名称 / 机器编号'); return; }
        let added = 0, updated = 0, skipped = 0;
        const get = (r, h) => { const i = idx(h); return i < 0 ? '' : String(r[i] == null ? '' : r[i]).trim(); };
        const num = (r, h) => { const v = get(r, h).replace(/[,¥\s]/g, ''); const n = Number(v); return isNaN(n) ? 0 : n; };

        rows.slice(1).forEach(r => {
          const machineNo = get(r, '机器编号');
          if (!machineNo) { skipped++; return; }
          const existing = S.db.devices.find(d => String(d.machineNo).toLowerCase() === machineNo.toLowerCase());
          const shipDate = (get(r, '出货日期') || '').replace(/[./]/g, '-').slice(0, 10) || today();
          const authDays = C.clampDays(num(r, '授权时长（天）') || num(r, '授权时长（月）'), S.db.meta.defaultAuthDays);
          const base = {
            orderNo: get(r, '出库单号') || C.nextOrderNo(S.db, shipDate),
            shipDate, customer: get(r, '客户名称'), contact: get(r, '联系人'), phone: get(r, '联系电话'),
            machineName: get(r, '机器名称'), machineNo, coinValue: get(r, '币值'), qty: num(r, '数量（件）') || 1, pieceIndex: num(r, '件号') || 1,
            destProvince: get(r, '目的地址（省）'), destCity: get(r, '目的地址（市）'), destAddr: get(r, '详细地址'),
            carrier: get(r, '送货方式与承运'), shipper: get(r, '出货人'), note: get(r, '备注'),
            mode: get(r, '分成模式') === C.MODE.SHARE ? C.MODE.SHARE : C.MODE.INST,
            totalAmount: num(r, '设备总款'), downPayment: num(r, '首付款'), deposit: num(r, '设备押金'),
            collectRate: num(r, '收款比例（%）') || num(r, '分成比例（%）'), authDays,
            authStart: (get(r, '授权起始日') || shipDate).replace(/[./]/g, '-').slice(0, 10),
            authEnd: (get(r, '授权到期日') || '').replace(/[./]/g, '-').slice(0, 10),
            remindDays: C.clampRemind(num(r, '提醒周期（天）'), S.db.meta.defaultRemindDays)
          };
          if (!base.authEnd) base.authEnd = C.authEndFrom(base.authStart, authDays);
          if (existing) {
            Object.assign(existing, base, { updatedAt: new Date().toISOString() });
            const st = get(r, '状态');
            if (st === C.STATUS.RETURNED) { existing.returned = true; existing.returnedAt = existing.returnedAt || today(); }
            if (st === C.STATUS.DONE) { existing.calculatorSent = true; existing.calculatorSentDate = get(r, '计算器寄出日期') || today(); }
            updated++;
          } else {
            const dev = Object.assign({
              id: C.uid(), received: base.downPayment,
              calculatorSent: false, calculatorSentDate: '', calculatorTrackingNo: '',
              authOnlyPending: false, lastAuthDate: base.authStart || '',
              returned: false, returnedAt: '', createdAt: new Date().toISOString()
            }, base);
            S.db.devices.push(dev);
            added++;
          }
        });
        C.saveDB(S.db); render();
        toast(`导入完成：新增 ${added}，更新 ${updated}${skipped ? '，跳过 ' + skipped : ''}`);
      } catch (err) {
        console.error(err);
        toast('导入失败：' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  // ---------------- 备份 / 恢复 ----------------
  function backupJSON() {
    const data = JSON.stringify({ schema: 2, exportedAt: new Date().toISOString(), data: S.db }, null, 2);
    download(new Blob([data], { type: 'application/json' }), `设备登记备份_${today()}.json`);
    C.markBackup();
    toast('备份已导出');
    render();
  }

  function restoreJSON(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const json = JSON.parse(ev.target.result);
        const db = C.normalizeDB(json.data || json);
        confirmBox('从备份恢复？', `备份内共 ${db.devices.length} 台设备、${db.payments.length} 条收款记录。<br>恢复会覆盖当前全部数据，建议先导出当前备份。`, '覆盖恢复', true, () => {
          S.db = db; C.saveDB(S.db); render(); toast('已恢复');
        });
      } catch (err) { toast('文件格式不对：' + err.message); }
    };
    reader.readAsText(file);
  }

  function clearAll() {
    confirmBox('清空全部数据？', '所有设备、收款记录、提醒都会被删除，且无法恢复。', '确认清空', true, () => {
      S.db = C.blankDB(); C.saveDB(S.db); render(); toast('已清空');
    });
  }

  function saveMeta() {
    const company = $('#set_company').value.trim() || '广州赢和动漫科技有限公司';
    const authDays = Number($('#set_authDays').value) || 20;
    const days = Number($('#set_days').value) || 2;
    if (!(authDays >= 1 && authDays <= 30)) return toast('默认授权时长只能填 1-30 天');
    if (!(days >= 1 && days <= 10)) return toast('默认提醒周期只能填 1-10 天');
    S.db.meta.company = company;
    S.db.meta.defaultAuthDays = Math.round(authDays);
    S.db.meta.defaultRemindDays = Math.round(days);
    C.saveDB(S.db); render(); toast('设置已保存');
  }

  function cloudReset() {
    // 清掉本机自存的配置，回落到程序内置的默认云端
    C.Cloud.setCfg({});
    toast('已恢复内置默认云端');
    render();
  }

  function cloudClear() {
    C.Cloud.setCfg({ baseUrl: '', anonKey: '', table: 'registry', rowId: 'main' });
    toast('已停用云同步（数据只留在本机）');
    render();
  }

  function cloudSave() {
    const c = C.Cloud.cfg();
    c.baseUrl = ($('#cloud_base') ? $('#cloud_base').value : '').trim();
    c.anonKey = ($('#cloud_key') ? $('#cloud_key').value : '').trim();
    c.table = ($('#cloud_table') ? $('#cloud_table').value : '').trim() || 'registry';
    c.rowId = ($('#cloud_row') ? $('#cloud_row').value : '').trim() || 'main';
    c.url = ($('#cloud_url') ? $('#cloud_url').value : '').trim();
    c.token = ($('#cloud_token') ? $('#cloud_token').value : '').trim();
    C.Cloud.setCfg(c);
    toast('同步配置已保存');
    render();
  }

  async function cloudUp() {
    if (!C.Cloud.enabled()) { toast('请先填写 Supabase 项目地址，或自建接口地址'); return; }    toast('正在上传…');
    try {
      const out = await C.Cloud.push(S.db);
      // 手动上传后对齐自动同步基线，避免下一次打开页面又判断“本机有改动”重传一遍
      const last = C.Cloud.lastSync() || {};
      if (window.YHAutoSync && YHAutoSync.markSynced) YHAutoSync.markSynced((S.db.meta && S.db.meta.updatedAt) || '', last.cloudSavedAt || (out && out.savedAt) || '');
      toast('已上传到云端');
      render();
    } catch (e) { toast('上传失败：' + e.message); }
  }

  async function cloudDown() {
    if (!C.Cloud.enabled()) { toast('请先填写 Supabase 项目地址，或自建接口地址'); return; }
    try {
      const db = await C.Cloud.pull();
      // 记下这次下载到的云端版本时间：覆盖本机后要把自动同步基线对齐到它
      const pulledCloudAt = (C.Cloud.lastSync() || {}).cloudSavedAt || '';
      confirmBox('用云端数据覆盖本机？', `云端共 ${db.devices.length} 台设备、${db.payments.length} 条收款记录。<br>覆盖前本机数据会先留一版快照，可在"设置 → 本地快照"里退回。`, '覆盖本机', true, () => {
        S.db = db; C.saveDB(S.db);
        // 关键：手动下载等于“本来就和云端一致”，对齐基线并取消排队的自动上传，
        // 否则 10 秒后会把刚下载的这份原样推回云端（同事同时上传时还会整份覆盖掉对方）。
        if (window.YHAutoSync && YHAutoSync.markSynced) YHAutoSync.markSynced((S.db.meta && S.db.meta.updatedAt) || '', pulledCloudAt);
        render(); toast('已从云端更新');
      });
    } catch (e) { toast('下载失败：' + e.message); }
  }

  // ---------------- 快照恢复 ----------------
  function restoreSnap(index) {
    const list = C.listSnapshots();
    const s = list[index];
    if (!s) return toast('快照不存在');
    confirmBox('回滚到这一版？',
      `将回到 ${esc(new Date(s.at).toLocaleString('zh-CN'))} 保存前的数据：设备 ${s.devices} 台、收款 ${s.payments} 条。<br>当前数据会先自动留一版快照，回滚错了还能再回来。`,
      '回滚', true, () => {
        try {
          S.db = C.restoreSnapshot(index);
          render(); toast('已回滚到该版本');
        } catch (e) { toast('回滚失败：' + e.message); }
      });
  }

  function clearSnaps() {
    confirmBox('清空全部快照？', '只删除可回滚的历史版本，不影响当前数据。', '清空快照', true, () => {
      C.clearSnapshots(); render(); toast('快照已清空');
    });
  }

  // ---------------- 启动 ----------------
  render();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();

/* Hisob-kitob — shaxsiy moliya, naqd/karta nazorati va @HUMOcardbot integratsiyasi */
(function () {
  'use strict';

  var state = {
    tab: 'list',
    dateFrom: '',
    dateTo: '',
    kind: '',
    method: '',
    category: '',
    q: '',
    data: null
  };

  function fmtNum(n) {
    var val = Number(n) || 0;
    var sign = val < 0 ? '−' : '';
    var abs = Math.abs(Math.round(val));
    return sign + String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function fmtSum(n) {
    return fmtNum(n) + ' so\'m';
  }

  function uzTodayDate(offsetDays) {
    var d = new Date(Date.now() + 5 * 3600 * 1000 + (offsetDays || 0) * 86400000);
    return d.getUTCFullYear() + '-' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0');
  }

  function weekStartDate() {
    var d = new Date(Date.now() + 5 * 3600 * 1000);
    var day = d.getUTCDay();
    var diff = day === 0 ? -6 : 1 - day;
    return uzTodayDate(diff);
  }

  function monthStartDate() {
    return uzTodayDate(0).slice(0, 8) + '01';
  }

  function openTxSheet(existing, presetKind, presetMethod, onSaved, presetExtra) {
    var isEdit = !!existing;
    var isHumo = isEdit && existing.source === 'humo';
    var extra = presetExtra || {};
    var kind = isEdit ? existing.kind : (presetKind || 'expense');
    var method = isEdit ? existing.method : (presetMethod || 'cash');
    var initTransfer = isEdit ? !!existing.is_transfer : !!extra.is_transfer;
    var initCardLast4 = isEdit ? (existing.card_last4 || '') : (extra.card_last4 || '');
    var initDt = '';
    if (extra.occurred_at && extra.occurred_at.length >= 16) {
      initDt = extra.occurred_at.slice(0, 16);
    } else if (isEdit && existing.occurred_at && existing.occurred_at.length >= 16) {
      initDt = existing.occurred_at.slice(0, 16);
    }
    var cats = (state.data && state.data.categories) || {
      expense: ['Ovqat', 'Transport', 'O\'qish', 'Uy va kommunal', 'Kiyim', 'Sog\'liq', 'Texnika', 'O\'tkazma', 'Boshqa'],
      income: ['Maosh', 'Loyiha / Frilans', 'Stipendiya', 'Oila / Sovg\'a', 'Keshbek', 'Boshqa']
    };

    function catOptions(k, selected) {
      var list = (cats[k] || ['Boshqa']).slice();
      if (selected && list.indexOf(selected) < 0) list.unshift(selected);
      return list.map(function (c) {
        return '<option value="' + App.esc(c) + '"' + (c === selected ? ' selected' : '') + '>' + App.esc(c) + '</option>';
      }).join('');
    }

    var initCat = isEdit ? (existing.category || 'Boshqa') : ((cats[kind] && cats[kind][0]) || 'Boshqa');

    var html =
      (!isHumo
        ? (isEdit
            ? '<div class="seg" style="margin-bottom:10px" id="fin-sh-kind">' +
                '<button type="button" data-k="expense" class="' + (kind === 'expense' ? 'active' : '') + '">Chiqim</button>' +
                '<button type="button" data-k="income" class="' + (kind === 'income' ? 'active' : '') + '">Kirim</button>' +
              '</div>'
            : '') +
          '<div class="seg" style="margin-bottom:12px" id="fin-sh-method">' +
            '<button type="button" data-m="cash" class="' + (method === 'cash' ? 'active' : '') + '">Naqd pul</button>' +
            '<button type="button" data-m="card" class="' + (method === 'card' ? 'active' : '') + '">Karta (HUMO)</button>' +
          '</div>' +
          '<label class="field"><span>Summa (so\'m)</span>' +
            '<input class="input" id="fin-sh-amt" type="number" inputmode="numeric" min="1" placeholder="50000" value="' + (isEdit ? existing.amount : (extra.amount || '')) + '">' +
          '</label>' +
          (!isEdit
            ? '<label class="field"><span>Sana va vaqt (ixtiyoriy)</span>' +
                '<input class="input" id="fin-sh-dt" type="datetime-local" value="' + App.esc(initDt) + '">' +
              '</label>'
            : '')
        : '<div class="muted" style="font-size:12.5px;margin-bottom:12px">' +
            '@HUMOcardbot amali (<b>' + (kind === 'income' ? '+' : '−') + fmtSum(existing.amount) + '</b>) — o\'chirib bo\'lmaydi, faqat kategoriya va izohini tahrirlashingiz mumkin.' +
          '</div>') +
      '<label class="field"><span>Kategoriya</span>' +
        '<select class="input" id="fin-sh-cat">' + catOptions(kind, initCat) + '</select>' +
      '</label>' +
      '<label class="field" id="fin-sh-custom-wrap" style="display:' + (initCat === 'Boshqa' ? 'block' : 'none') + '">' +
        '<span>Yangi kategoriya nomi</span>' +
        '<input class="input" id="fin-sh-custom-cat" type="text" maxlength="60" placeholder="Masalan: Ta\'lim, Sayohat, Kitob...">' +
      '</label>' +
      '<label class="field"><span>Izoh (nimaga sarflandi / nimadan keldi)</span>' +
        '<input class="input" id="fin-sh-note" type="text" maxlength="300" placeholder="Masalan: Tushlik, taksi, loyiha to\'lovi..." value="' + App.esc(isEdit ? (existing.note || existing.merchant || '') : (extra.note || '')) + '">' +
      '</label>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-2);margin:8px 0 4px;cursor:pointer">' +
        '<input type="checkbox" id="fin-sh-tr"' + (initTransfer ? ' checked' : '') + '>' +
        '<span>O\'z hisoblarim orasida o\'tkazma (kirim/chiqimga qo\'shilmaydi)</span>' +
      '</label>' +
      '<div style="display:flex;gap:8px;margin-top:14px">' +
        '<button type="button" class="btn" id="fin-sh-save" style="flex:1;width:auto;white-space:nowrap">' + (isEdit ? 'Saqlash' : 'Qo\'shish') + '</button>' +
        (isEdit && !isHumo ? '<button type="button" class="btn sec" id="fin-sh-del" style="flex:0 0 auto;width:auto;padding:0 16px;white-space:nowrap;color:#ef4444">O\'chirish</button>' : '') +
      '</div>';

    var sh = App.sheet(html, { title: isEdit ? 'Amalni tahrirlash' : (kind === 'income' ? 'Kirim qo\'shish' : 'Chiqim qo\'shish') });
    if (!sh) return;

    var curKind = kind;
    var curMethod = method;
    var catSel = sh.querySelector('#fin-sh-cat');
    var customWrap = sh.querySelector('#fin-sh-custom-wrap');
    var customInp = sh.querySelector('#fin-sh-custom-cat');

    function syncCustomCat() {
      customWrap.style.display = catSel.value === 'Boshqa' ? 'block' : 'none';
    }
    catSel.onchange = syncCustomCat;

    sh.querySelectorAll('#fin-sh-kind button').forEach(function (b) {
      b.onclick = function () {
        curKind = b.getAttribute('data-k');
        sh.querySelectorAll('#fin-sh-kind button').forEach(function (x) { x.classList.toggle('active', x === b); });
        catSel.innerHTML = catOptions(curKind, '');
        syncCustomCat();
      };
    });
    sh.querySelectorAll('#fin-sh-method button').forEach(function (b) {
      b.onclick = function () {
        curMethod = b.getAttribute('data-m');
        sh.querySelectorAll('#fin-sh-method button').forEach(function (x) { x.classList.toggle('active', x === b); });
      };
    });

    sh.querySelector('#fin-sh-save').onclick = function () {
      var amt = isHumo ? existing.amount : Number(sh.querySelector('#fin-sh-amt').value);
      if (!amt || amt <= 0) { App.toast('Summani kiriting'); return; }
      var chosenCat = catSel.value;
      if (chosenCat === 'Boshqa' && customInp && customInp.value.trim()) {
        chosenCat = customInp.value.trim();
      }
      var trBox = sh.querySelector('#fin-sh-tr');
      var payload = {
        kind: curKind,
        method: curMethod,
        amount: amt,
        category: chosenCat,
        note: sh.querySelector('#fin-sh-note').value.trim(),
        is_transfer: !!(trBox && trBox.checked)
      };
      if (initCardLast4 && curMethod === 'card') payload.card_last4 = initCardLast4;
      var dtInp = sh.querySelector('#fin-sh-dt');
      if (!isEdit && dtInp && dtInp.value) {
        payload.occurred_at = dtInp.value + ':00+05:00';
      }
      if (isEdit) payload.id = existing.id;
      var btn = this;
      btn.disabled = true;
      App.call(isEdit ? 'finance_update' : 'finance_add', payload)
        .then(function () {
          App.closeSheet();
          App.toast(isEdit ? 'Saqlandi' : 'Qo\'shildi');
          onSaved();
        })
        .catch(function (e) {
          btn.disabled = false;
          App.toast('Xatolik: ' + (e.message || 'saqlanmadi'));
        });
    };

    var delBtn = sh.querySelector('#fin-sh-del');
    if (delBtn) {
      delBtn.onclick = function () {
        delBtn.disabled = true;
        App.call('finance_delete', { id: existing.id })
          .then(function () {
            App.closeSheet();
            App.toast('O\'chirildi');
            onSaved();
          })
          .catch(function (e) {
            delBtn.disabled = false;
            App.toast('Xatolik: ' + (e.message || 'o\'chirilmadi'));
          });
      };
    }
  }

  function openExcelSheet() {
    var today = uzTodayDate(0);
    var html =
      '<div class="fin-presets" id="fin-xl-presets">' +
        '<button type="button" class="fin-preset-btn" data-p="yesterday">Kecha</button>' +
        '<button type="button" class="fin-preset-btn" data-p="today">Bugun</button>' +
        '<button type="button" class="fin-preset-btn" data-p="week">Bu hafta</button>' +
        '<button type="button" class="fin-preset-btn active" data-p="month">Bu oy</button>' +
      '</div>' +
      '<div class="fin-date-grid">' +
        '<label class="field"><span>Boshlanish sanasi</span><input class="input" type="date" id="fin-xl-from" value="' + monthStartDate() + '"></label>' +
        '<label class="field"><span>Tugash sanasi</span><input class="input" type="date" id="fin-xl-to" value="' + today + '"></label>' +
      '</div>' +
      '<button type="button" class="btn" id="fin-xl-go" style="width:100%">Yuklab olish (.xlsx)</button>';

    var sh = App.sheet(html, { title: 'Excel hisobot yuklab olish' });
    if (!sh) return;
    var fInp = sh.querySelector('#fin-xl-from');
    var tInp = sh.querySelector('#fin-xl-to');

    sh.querySelectorAll('#fin-xl-presets button').forEach(function (b) {
      b.onclick = function () {
        sh.querySelectorAll('#fin-xl-presets button').forEach(function (x) { x.classList.toggle('active', x === b); });
        var p = b.getAttribute('data-p');
        if (p === 'today') { fInp.value = today; tInp.value = today; }
        else if (p === 'yesterday') { var y = uzTodayDate(-1); fInp.value = y; tInp.value = y; }
        else if (p === 'week') { fInp.value = weekStartDate(); tInp.value = today; }
        else { fInp.value = monthStartDate(); tInp.value = today; }
      };
    });

    sh.querySelector('#fin-xl-go').onclick = function () {
      var qs = 'action=finance_export_xlsx';
      if (fInp.value) qs += '&date_from=' + encodeURIComponent(fInp.value);
      if (tInp.value) qs += '&date_to=' + encodeURIComponent(tInp.value);
      App.closeSheet();
      window.location.href = '/api?' + qs;
    };
  }

  function openFilterSheet(onApply) {
    var today = uzTodayDate(0);
    var html =
      '<div class="fin-presets" id="fin-fl-presets">' +
        '<button type="button" class="fin-preset-btn" data-p="today">Bugun</button>' +
        '<button type="button" class="fin-preset-btn" data-p="yesterday">Kecha</button>' +
        '<button type="button" class="fin-preset-btn" data-p="d2">2 kun</button>' +
        '<button type="button" class="fin-preset-btn" data-p="d3">3 kun</button>' +
        '<button type="button" class="fin-preset-btn" data-p="d4">4 kun</button>' +
        '<button type="button" class="fin-preset-btn" data-p="week">Bu hafta</button>' +
      '</div>' +
      '<div class="fin-date-grid">' +
        '<label class="field"><span>Dan</span><input class="input" type="date" id="fin-fl-from" value="' + App.esc(state.dateFrom || monthStartDate()) + '"></label>' +
        '<label class="field"><span>Gacha</span><input class="input" type="date" id="fin-fl-to" value="' + App.esc(state.dateTo || today) + '"></label>' +
      '</div>' +
      '<div style="display:flex;gap:8px">' +
        '<button type="button" class="btn" id="fin-fl-go" style="flex:1">Ko\'rish</button>' +
        '<button type="button" class="btn sec" id="fin-fl-reset">Tozalash</button>' +
      '</div>';

    var sh = App.sheet(html, { title: 'Sana bo\'yicha filtr' });
    if (!sh) return;
    var fInp = sh.querySelector('#fin-fl-from');
    var tInp = sh.querySelector('#fin-fl-to');

    sh.querySelectorAll('#fin-fl-presets button').forEach(function (b) {
      b.onclick = function () {
        sh.querySelectorAll('#fin-fl-presets button').forEach(function (x) { x.classList.toggle('active', x === b); });
        var p = b.getAttribute('data-p');
        if (p === 'today') { fInp.value = today; tInp.value = today; }
        else if (p === 'yesterday') { var y = uzTodayDate(-1); fInp.value = y; tInp.value = y; }
        else if (p === 'd2') { fInp.value = uzTodayDate(-1); tInp.value = today; }
        else if (p === 'd3') { fInp.value = uzTodayDate(-2); tInp.value = today; }
        else if (p === 'd4') { fInp.value = uzTodayDate(-3); tInp.value = today; }
        else if (p === 'week') { fInp.value = weekStartDate(); tInp.value = today; }
      };
    });

    sh.querySelector('#fin-fl-go').onclick = function () {
      state.dateFrom = fInp.value;
      state.dateTo = tInp.value;
      App.closeSheet();
      onApply();
    };
    sh.querySelector('#fin-fl-reset').onclick = function () {
      state.dateFrom = '';
      state.dateTo = '';
      App.closeSheet();
      onApply();
    };
  }

  function renderStatsTab(summary) {
    var expCats = summary.expense_by_category || [];
    var incCats = summary.income_by_category || [];
    var daily = summary.daily || [];

    var inc = summary.month_income || 0;
    var exp = summary.month_expense || 0;
    var net = summary.month_net || 0;
    var saveRate = inc > 0 ? Math.round((net / inc) * 100) : 0;
    var activeDays = Math.max(1, summary.month_active_days || daily.length);
    var avgDailyExp = Math.round(exp / activeDays);
    var cardPct = (summary.card_balance + summary.cash_balance) > 0
      ? Math.round((Math.max(0, summary.card_balance) / Math.max(1, Math.max(0, summary.card_balance) + Math.max(0, summary.cash_balance))) * 100)
      : 100;

    // 1) Smooth SVG Area Chart (Vaqt bo'yicha kirim/chiqim)
    var areaHtml = '<div class="fin-empty">Grafik uchun kamida 1 ta amal kerak</div>';
    if (daily.length) {
      var W = 640, H = 160, padL = 8, padR = 8, padT = 14, padB = 24;
      var plotW = W - padL - padR;
      var plotH = H - padT - padB;
      var maxVal = daily.reduce(function (m, d) { return Math.max(m, d.income || 0, d.expense || 0); }, 1);
      var stepX = daily.length > 1 ? plotW / (daily.length - 1) : 0;

      function buildPath(key) {
        var pts = daily.map(function (d, i) {
          var x = daily.length > 1 ? (padL + i * stepX) : (padL + plotW / 2);
          var y = padT + plotH - ((d[key] || 0) / maxVal) * plotH;
          return [x, y];
        });
        var line = pts.map(function (p, i) {
          return (i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1);
        }).join(' ');
        var area = line +
          ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + (padT + plotH) +
          ' L' + pts[0][0].toFixed(1) + ',' + (padT + plotH) + ' Z';
        return { line: line, area: area, pts: pts };
      }

      var incP = buildPath('income');
      var expP = buildPath('expense');
      var gridYs = [0, 0.33, 0.66, 1].map(function (t) {
        var y = (padT + plotH * t).toFixed(1);
        return '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="rgba(255,255,255,0.06)" stroke-dasharray="3 4"/>';
      }).join('');

      var labels = daily.map(function (d, i) {
        if (daily.length > 8 && i % 2 === 1 && i !== daily.length - 1) return '';
        var x = daily.length > 1 ? (padL + i * stepX) : (padL + plotW / 2);
        return '<text x="' + x.toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle" fill="rgba(255,255,255,0.45)" font-size="10">' + App.esc(d.date.slice(5)) + '</text>';
      }).join('');

      var dotsExp = expP.pts.map(function (p, i) {
        var d = daily[i];
        return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="#ef4444"><title>' + App.esc(d.date) + ' | Chiqim: ' + fmtSum(d.expense) + '</title></circle>';
      }).join('');

      var dotsInc = incP.pts.map(function (p, i) {
        var d = daily[i];
        return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="#22c55e"><title>' + App.esc(d.date) + ' | Kirim: ' + fmtSum(d.income) + '</title></circle>';
      }).join('');

      areaHtml =
        '<div class="fin-area-wrap">' +
          '<svg class="fin-area-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
            '<defs>' +
              '<linearGradient id="finGradIn" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="#22c55e" stop-opacity="0.28"/>' +
                '<stop offset="100%" stop-color="#22c55e" stop-opacity="0"/>' +
              '</linearGradient>' +
              '<linearGradient id="finGradOut" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="#ef4444" stop-opacity="0.26"/>' +
                '<stop offset="100%" stop-color="#ef4444" stop-opacity="0"/>' +
              '</linearGradient>' +
            '</defs>' +
            gridYs +
            '<path d="' + incP.area + '" fill="url(#finGradIn)"/>' +
            '<path d="' + expP.area + '" fill="url(#finGradOut)"/>' +
            '<path d="' + incP.line + '" fill="none" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
            '<path d="' + expP.line + '" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
            dotsInc + dotsExp + labels +
          '</svg>' +
        '</div>';
    }

    // 2) Semi-Circle Arc Gauge (Asosiy xarajatlar — Novamint uslubi)
    var PALETTE = ['#38bdf8', '#a855f7', '#22c55e', '#f59e0b', '#ef4444', '#ec4899'];
    var gaugeHtml = '<div class="fin-empty">Chiqimlar hali yo\'q</div>';
    if (expCats.length && exp > 0) {
      var R = 82, CX = 110, CY = 104;
      var halfCirc = Math.PI * R;
      var acc = 0;
      var arcs = expCats.slice(0, 6).map(function (c, i) {
        var frac = c.amount / exp;
        var segLen = Math.max(2, frac * halfCirc - 3);
        var dashOffset = -acc;
        acc += frac * halfCirc;
        var col = PALETTE[i % PALETTE.length];
        return '<path d="M ' + (CX - R) + ' ' + CY + ' A ' + R + ' ' + R + ' 0 0 1 ' + (CX + R) + ' ' + CY + '" ' +
          'fill="none" stroke="' + col + '" stroke-width="10" stroke-linecap="round" ' +
          'stroke-dasharray="' + segLen.toFixed(1) + ' ' + (halfCirc * 2).toFixed(1) + '" ' +
          'stroke-dashoffset="' + dashOffset.toFixed(1) + '"/>';
      }).join('');

      var legend = expCats.slice(0, 6).map(function (c, i) {
        var col = PALETTE[i % PALETTE.length];
        return '<div class="fin-gauge-item">' +
          '<span class="fin-gauge-left"><span class="fin-dot" style="background:' + col + '"></span>' + App.esc(c.category) + '</span>' +
          '<span class="fin-gauge-right">' + fmtNum(c.amount) + ' <span class="muted">(' + c.pct + '%)</span></span>' +
        '</div>';
      }).join('');

      gaugeHtml =
        '<div class="fin-gauge-wrap">' +
          '<svg class="fin-gauge-svg" viewBox="0 0 220 122">' +
            '<path d="M ' + (CX - R) + ' ' + CY + ' A ' + R + ' ' + R + ' 0 0 1 ' + (CX + R) + ' ' + CY + '" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="10" stroke-linecap="round"/>' +
            arcs +
            '<text x="' + CX + '" y="' + (CY - 22) + '" text-anchor="middle" fill="rgba(255,255,255,0.5)" font-size="11">Jami chiqim</text>' +
            '<text x="' + CX + '" y="' + (CY - 2) + '" text-anchor="middle" fill="#f8fafc" font-size="17" font-weight="700">' + fmtNum(exp) + '</text>' +
          '</svg>' +
          '<div class="fin-gauge-legend">' + legend + '</div>' +
        '</div>';
    }

    // 3) Kirim manbalari
    var incHtml = incCats.length
      ? incCats.map(function (c) {
          return '<div class="fin-cat-row">' +
            '<div class="fin-cat-head"><span>' + App.esc(c.category) + '</span><span>' + fmtNum(c.amount) + ' (' + c.pct + '%)</span></div>' +
            '<div class="fin-cat-bar"><div class="fin-cat-fill is-in" style="width:' + Math.min(100, c.pct) + '%"></div></div>' +
          '</div>';
        }).join('')
      : '<div class="fin-empty">Kirimlar hali yo\'q</div>';

    // 4) Numora 100-katakli Waffle matritsa (chiqim taqsimoti)
    var waffleHtml = '<div class="fin-empty">Taqsimot uchun chiqimlar kerak</div>';
    if (expCats.length && exp > 0) {
      var cells = [];
      expCats.slice(0, 6).forEach(function (c, i) {
        var cnt = Math.round(c.pct);
        var col = PALETTE[i % PALETTE.length];
        for (var k = 0; k < cnt && cells.length < 100; k++) cells.push(col);
      });
      while (cells.length < 100) cells.push('');
      waffleHtml =
        '<div class="fin-waffle">' +
          cells.map(function (col) {
            return col ? '<i style="background:' + col + '"></i>' : '<i></i>';
          }).join('') +
        '</div>' +
        '<div class="fin-area-legend" style="flex-wrap:wrap;gap:10px">' +
          expCats.slice(0, 5).map(function (c, i) {
            return '<span><i class="fin-dot" style="background:' + PALETTE[i % PALETTE.length] + '"></i>' + App.esc(c.category) + ' ' + c.pct + '%</span>';
          }).join('') +
        '</div>';
    }

    // 5) Numora 50-chiziqli Karta vs Naqd nisbat paneli
    var cardTicks = Math.round((cardPct / 100) * 50);
    var ticksHtml = '';
    for (var ti = 0; ti < 50; ti++) {
      ticksHtml += '<i class="' + (ti < cardTicks ? 'is-card' : 'is-cash') + '"></i>';
    }

    return (
      '<div class="fin-kpi-row">' +
        '<div class="fin-kpi">' +
          '<div class="fin-kpi-top"><span>Jamg\'arma darajasi</span><span class="fin-pill ' + (saveRate >= 0 ? 'is-in' : 'is-out') + '">' + (saveRate >= 0 ? '+' : '') + saveRate + '%</span></div>' +
          '<div class="fin-kpi-val">' + (net >= 0 ? '+' : '') + fmtNum(net) + '</div>' +
          '<div class="fin-kpi-sub">Joriy oy sof qoldig\'i</div>' +
        '</div>' +
        '<div class="fin-kpi">' +
          '<div class="fin-kpi-top"><span>Kunlik o\'rtacha</span><span class="fin-pill is-neu">' + activeDays + ' kun</span></div>' +
          '<div class="fin-kpi-val">' + fmtNum(avgDailyExp) + '</div>' +
          '<div class="fin-kpi-sub">O\'rtacha kunlik xarajat</div>' +
        '</div>' +
        '<div class="fin-humo-card">' +
          '<div class="fin-humo-top"><span>HUMOCARD</span><span>*3684</span></div>' +
          '<div class="fin-humo-bal">' + fmtSum(summary.card_balance) + '</div>' +
          '<div class="fin-humo-foot"><span>Naqd: ' + fmtNum(summary.cash_balance) + '</span><span>Karta ulushi: ' + cardPct + '%</span></div>' +
        '</div>' +
      '</div>' +

      '<div class="fin-card">' +
        '<div class="fin-card-head">' +
          '<h3>Pul oqimi dinamikasi</h3>' +
          '<div class="fin-area-legend">' +
            '<span><i class="fin-dot" style="background:#22c55e"></i>Kirim</span>' +
            '<span><i class="fin-dot" style="background:#ef4444"></i>Chiqim</span>' +
          '</div>' +
        '</div>' +
        areaHtml +
      '</div>' +

      '<div class="fin-stats-grid">' +
        '<div class="fin-card"><div class="fin-card-head"><h3>Asosiy xarajatlar</h3></div>' + gaugeHtml + '</div>' +
        '<div class="fin-card">' +
          '<div class="fin-card-head"><h3>Xarajatlar matritsasi (100%)</h3></div>' +
          waffleHtml +
          '<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-soft)">' +
            '<div class="fin-ticks-head">' +
              '<div><div class="muted" style="font-size:11px">Karta</div><div class="fin-ticks-big" style="color:#38bdf8">' + cardPct + '%</div></div>' +
              '<div style="text-align:right"><div class="muted" style="font-size:11px">Naqd</div><div class="fin-ticks-big" style="color:#22c55e">' + (100 - cardPct) + '%</div></div>' +
            '</div>' +
            '<div class="fin-ticks">' + ticksHtml + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="fin-card">' +
        '<div class="fin-card-head"><h3>Kirim manbalari</h3></div>' +
        incHtml +
      '</div>'
    );
  }

  function renderListTab(items) {
    if (!items.length) {
      return '<div class="fin-list"><div class="fin-empty">Tanlangan oraliqda amallar topilmadi.</div></div>';
    }
    var todayKey = uzTodayDate(0);
    var groups = {};
    var order = [];
    items.forEach(function (it) {
      var k = it.date || 'Boshqa';
      if (!groups[k]) { groups[k] = { items: [], inc: 0, exp: 0 }; order.push(k); }
      groups[k].items.push(it);
      if (it.kind === 'income') groups[k].inc += it.amount;
      else groups[k].exp += it.amount;
    });
    return order.map(function (day) {
      var g = groups[day];
      var net = g.inc - g.exp;
      var netLabel = day === todayKey ? 'Bugun' : 'Jami';
      return '<div class="fin-day-group">' +
        '<div class="fin-day-head">' +
          '<span class="fin-day-title">' + App.esc(day) + '</span>' +
          '<span class="fin-day-totals">' +
            '<span class="is-in">+' + fmtNum(g.inc) + '</span>' +
            '<span>|</span>' +
            '<span class="is-out">−' + fmtNum(g.exp) + '</span>' +
            '<span>|</span>' +
            '<span class="is-net">' + netLabel + ': ' + (net > 0 ? '+' : '') + fmtNum(net) + '</span>' +
          '</span>' +
        '</div>' +
        '<div class="fin-list">' +
          g.items.map(function (it) {
            var isIn = it.kind === 'income';
            var sign = isIn ? '+' : '−';
            var cls = isIn ? 'is-in' : 'is-out';
            var methodTxt = it.method === 'card'
              ? ('Karta' + (it.card_last4 ? ' *' + it.card_last4 : ''))
              : 'Naqd';
            var noteTxt = it.note || it.merchant || 'Izoh qo\'shish uchun bosing';
            return '<button type="button" class="fin-row" data-tx-id="' + it.id + '">' +
              '<span class="fin-row-badge ' + cls + '">' + sign + '</span>' +
              '<div class="fin-row-main">' +
                '<div class="fin-row-top">' +
                  '<span>' + App.esc(it.category) + '</span>' +
                  '<span class="fin-tag">' + App.esc(methodTxt) + '</span>' +
                  (it.source === 'humo' ? '<span class="fin-tag is-humo">@HUMOcardbot</span>' : '') +
                  (it.is_transfer ? '<span class="fin-tag">O\'zaro</span>' : '') +
                '</div>' +
                '<div class="fin-row-note">' + App.esc(noteTxt) + '</div>' +
              '</div>' +
              '<div class="fin-row-right">' +
                '<div class="fin-row-amt ' + cls + '">' + sign + fmtSum(it.amount) + '</div>' +
                '<div class="fin-row-time">' + App.esc(it.time || '') + '</div>' +
              '</div>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</div>';
    }).join('');
  }

  App.view('finance', {
    nav: 'finance',
    render: function (page) {
      function load(append) {
        var parts = [];
        if (state.dateFrom) parts.push('date_from=' + encodeURIComponent(state.dateFrom));
        if (state.dateTo) parts.push('date_to=' + encodeURIComponent(state.dateTo));
        if (state.kind) parts.push('kind=' + encodeURIComponent(state.kind));
        if (state.method) parts.push('method=' + encodeURIComponent(state.method));
        if (state.category) parts.push('category=' + encodeURIComponent(state.category));
        if (state.q) parts.push('q=' + encodeURIComponent(state.q));
        if (append && state.data && state.data.items) {
          parts.push('offset=' + encodeURIComponent(state.data.items.length));
        }
        App.call('finance_list', null, { query: parts.join('&') })
          .then(function (res) {
            if (append && state.data && Array.isArray(state.data.items)) {
              res.items = state.data.items.concat(res.items || []);
            }
            state.data = res;
            draw();
          })
          .catch(function (e) {
            page.innerHTML = '<div class="fin-page"><div class="fin-empty">Yuklanmadi: ' + App.esc(e.message || 'xatolik') + '</div></div>';
          });
      }

      function draw() {
        var d = state.data || {
          items: [],
          summary: {
            card_balance: 0, cash_balance: 0, total_balance: 0,
            today_income: 0, today_expense: 0, today_net: 0,
            month_income: 0, month_income_card: 0, month_income_cash: 0,
            month_expense: 0, month_expense_card: 0, month_expense_cash: 0,
            month_net: 0
          }
        };
        var s = d.summary;
        var hasAnyFilter = !!(state.dateFrom || state.dateTo || state.kind || state.method || state.category);
        var todayNetCls = s.today_net > 0 ? 'is-in' : (s.today_net < 0 ? 'is-out' : '');
        var allCats = [];
        var rawCats = (d.categories) || { expense: [], income: [] };
        (rawCats.expense || []).concat(rawCats.income || []).forEach(function (c) {
          if (c && allCats.indexOf(c) < 0) allCats.push(c);
        });

        page.innerHTML =
          '<section class="fin-page">' +
            '<div class="fin-head">' +
              '<div class="fin-head-left">' +
                '<h1>Hisob-kitob</h1>' +
                '<div class="fin-tabs" id="fin-tabs">' +
                  '<button type="button" data-tab="list" class="' + (state.tab === 'list' ? 'active' : '') + '">Amallar</button>' +
                  '<button type="button" data-tab="stats" class="' + (state.tab === 'stats' ? 'active' : '') + '">Statistika</button>' +
                '</div>' +
              '</div>' +
              '<div class="fin-head-tools">' +
                '<button type="button" class="btn sec sm" id="fin-xlsx-btn"><span data-icon="download" data-icon-size="14"></span> Excel</button>' +
              '</div>' +
            '</div>' +

            '<div class="fin-summary">' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Umumiy balans</span>' +
                '<span class="fin-stat-val">' + fmtNum(s.total_balance) + '</span>' +
                '<div class="fin-stat-sub"><span>Karta: ' + fmtNum(s.card_balance) + '</span><span>Naqd: ' + fmtNum(s.cash_balance) + '</span></div>' +
              '</div>' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Bugun</span>' +
                '<span class="fin-stat-val ' + todayNetCls + '">' + (s.today_net > 0 ? '+' : '') + fmtNum(s.today_net) + '</span>' +
                '<div class="fin-stat-sub"><span>+' + fmtNum(s.today_income) + '</span><span>−' + fmtNum(s.today_expense) + '</span></div>' +
              '</div>' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Kirim</span>' +
                '<span class="fin-stat-val is-in">+' + fmtNum(s.month_income) + '</span>' +
                '<div class="fin-stat-sub"><span>Karta: ' + fmtNum(s.month_income_card) + '</span><span>Naqd: ' + fmtNum(s.month_income_cash) + '</span></div>' +
              '</div>' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Chiqim</span>' +
                '<span class="fin-stat-val is-out">−' + fmtNum(s.month_expense) + '</span>' +
                '<div class="fin-stat-sub"><span>Karta: ' + fmtNum(s.month_expense_card) + '</span><span>Naqd: ' + fmtNum(s.month_expense_cash) + '</span></div>' +
              '</div>' +
            '</div>' +

            '<div class="fin-actions">' +
              '<button type="button" class="fin-act-btn is-out" id="fin-add-exp">− Chiqim qo\'shish</button>' +
              '<button type="button" class="fin-act-btn is-in" id="fin-add-inc">+ Kirim qo\'shish</button>' +
            '</div>' +

            ((s.discrepancies && s.discrepancies.length)
              ? (function () {
                  var dismissed = [];
                  try { dismissed = JSON.parse(localStorage.getItem('fin_dismissed_disc_v1') || '[]'); } catch (_) {}
                  return s.discrepancies.map(function (disc, idx) {
                    var key = disc.date + '|' + disc.kind + '|' + disc.amount + '|' + disc.actual;
                    if (dismissed.indexOf(key) >= 0) return '';
                    var reason = disc.kind === 'income'
                      ? ('<b>' + fmtSum(disc.amount) + '</b> kirim (keshbek, qaytarish yoki bot yubormagan tushum) kiritilmagan bo\'lishi mumkin.')
                      : ('<b>' + fmtSum(disc.amount) + '</b> chiqim (komissiya yoki bot yubormagan to\'lov) kiritilmagan bo\'lishi mumkin.');
                    return '<div class="fin-alert">' +
                      '<span><b>' + App.esc(disc.date) + ':</b> Karta qoldig\'i <b>' + fmtNum(disc.expected) + '</b> bo\'lishi kerak edi, botda <b>' + fmtNum(disc.actual) + '</b> chiqdi — ' + reason + '</span>' +
                      '<div class="fin-alert-acts">' +
                        '<button type="button" class="fin-alert-btn" data-disc="' + idx + '">Kiritish</button>' +
                        '<button type="button" class="fin-alert-close" data-disc-dismiss="' + App.esc(key) + '" aria-label="Ogohlantirishni yopish">&times;</button>' +
                      '</div>' +
                    '</div>';
                  }).join('');
                })()
              : '') +

            (state.tab === 'list'
              ? '<div class="fin-bar">' +
                  '<div class="fin-filters">' +
                    '<div class="fin-filter-wrap">' +
                      '<button type="button" class="fin-filter-btn' + (hasAnyFilter ? ' active' : '') + '" id="fin-filter-btn">' +
                        '<span data-icon="sliders" data-icon-size="13"></span> Filtr' +
                      '</button>' +
                      '<div class="fin-popover" id="fin-filter-pop" hidden>' +
                        '<div class="fin-pop-sec">' +
                          '<span class="fin-pop-lbl">Turi va usuli</span>' +
                          '<div class="fin-pop-row" id="fin-fl-chips">' +
                            '<button type="button" class="fin-chip' + (!state.kind && !state.method ? ' active' : '') + '" data-f="all">Barchasi</button>' +
                            '<button type="button" class="fin-chip' + (state.kind === 'expense' ? ' active' : '') + '" data-f="expense">Chiqim</button>' +
                            '<button type="button" class="fin-chip' + (state.kind === 'income' ? ' active' : '') + '" data-f="income">Kirim</button>' +
                            '<span class="fin-pop-sep" aria-hidden="true">|</span>' +
                            '<button type="button" class="fin-chip' + (state.method === 'card' ? ' active' : '') + '" data-f="card">Karta</button>' +
                            '<button type="button" class="fin-chip' + (state.method === 'cash' ? ' active' : '') + '" data-f="cash">Naqd</button>' +
                          '</div>' +
                        '</div>' +
                        '<div class="fin-pop-sec">' +
                          '<span class="fin-pop-lbl">Kategoriya</span>' +
                          '<select class="input" id="fin-fl-cat" style="height:38px;padding:0 12px;font-size:13px;line-height:1.2">' +
                            '<option value="">Barcha kategoriyalar</option>' +
                            allCats.map(function (c) {
                              return '<option value="' + App.esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + App.esc(c) + '</option>';
                            }).join('') +
                          '</select>' +
                        '</div>' +
                        '<div class="fin-pop-sec">' +
                          '<span class="fin-pop-lbl">Tezkor davr</span>' +
                          '<div class="fin-pop-row" id="fin-fl-presets">' +
                            '<button type="button" class="fin-preset-btn" data-p="today">Bugun</button>' +
                            '<button type="button" class="fin-preset-btn" data-p="yesterday">Kecha</button>' +
                            '<button type="button" class="fin-preset-btn" data-p="d2">2 kun</button>' +
                            '<button type="button" class="fin-preset-btn" data-p="d3">3 kun</button>' +
                            '<button type="button" class="fin-preset-btn" data-p="d4">4 kun</button>' +
                            '<button type="button" class="fin-preset-btn" data-p="week">Bu hafta</button>' +
                          '</div>' +
                        '</div>' +
                        '<div class="fin-date-grid" style="margin-bottom:0">' +
                          '<label class="field"><span>Dan</span><input class="input" type="date" id="fin-fl-from" value="' + App.esc(state.dateFrom || monthStartDate()) + '"></label>' +
                          '<label class="field"><span>Gacha</span><input class="input" type="date" id="fin-fl-to" value="' + App.esc(state.dateTo || uzTodayDate(0)) + '"></label>' +
                        '</div>' +
                        '<div style="display:flex;gap:8px">' +
                          '<button type="button" class="btn sm" id="fin-fl-go" style="flex:1">Ko\'rish</button>' +
                          '<button type="button" class="btn sec sm" id="fin-fl-reset">Tozalash</button>' +
                        '</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="fin-search-wrap">' +
                      '<input type="search" class="fin-search" id="fin-q" placeholder="Izoh yoki joy qidirish..." value="' + App.esc(state.q) + '">' +
                    '</div>' +
                  '</div>' +
                '</div>'
              : '') +

            (state.tab === 'stats'
              ? renderStatsTab(s)
              : renderListTab(d.items || []) +
                (d.has_more
                  ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 4px;font-size:12.5px" class="muted">' +
                      '<span>Ko\'rsatilmoqda: ' + (d.items || []).length + ' / ' + (d.total_count || 0) + ' ta amal</span>' +
                      '<button type="button" class="btn sec sm" id="fin-more-btn">Yana yuklash</button>' +
                    '</div>'
                  : '')) +
          '</section>';

        App.icons(page);

        page.querySelector('#fin-xlsx-btn').onclick = openExcelSheet;
        page.querySelector('#fin-add-exp').onclick = function () { openTxSheet(null, 'expense', 'cash', load); };
        page.querySelector('#fin-add-inc').onclick = function () { openTxSheet(null, 'income', 'cash', load); };

        page.querySelectorAll('.fin-alert-close[data-disc-dismiss]').forEach(function (btn) {
          btn.onclick = function () {
            var key = btn.getAttribute('data-disc-dismiss');
            try {
              var list = JSON.parse(localStorage.getItem('fin_dismissed_disc_v1') || '[]');
              if (list.indexOf(key) < 0) list.push(key);
              localStorage.setItem('fin_dismissed_disc_v1', JSON.stringify(list.slice(-50)));
            } catch (_) {}
            var box = btn.closest('.fin-alert');
            if (box) box.remove();
          };
        });

        page.querySelectorAll('.fin-alert-btn[data-disc]').forEach(function (btn) {
          btn.onclick = function () {
            var disc = (s.discrepancies || [])[Number(btn.getAttribute('data-disc'))];
            if (!disc) return;
            openTxSheet(null, disc.kind, 'card', load, {
              amount: disc.amount,
              occurred_at: disc.occurred_at || (disc.date ? disc.date + 'T12:00' : ''),
              card_last4: disc.card_last4 || '',
              note: 'Bot yubormagan amal (' + disc.date + ')'
            });
          };
        });

        var moreBtn = page.querySelector('#fin-more-btn');
        if (moreBtn) {
          moreBtn.onclick = function () {
            moreBtn.disabled = true;
            moreBtn.textContent = 'Yuklanmoqda...';
            load(true);
          };
        }

        page.querySelectorAll('#fin-tabs button').forEach(function (b) {
          b.onclick = function () {
            state.tab = b.getAttribute('data-tab');
            draw();
          };
        });

        var flBtn = page.querySelector('#fin-filter-btn');
        var flPop = page.querySelector('#fin-filter-pop');
        if (flBtn && flPop) {
          var today = uzTodayDate(0);
          var fInp = flPop.querySelector('#fin-fl-from');
          var tInp = flPop.querySelector('#fin-fl-to');
          var cSel = flPop.querySelector('#fin-fl-cat');
          var draftKind = state.kind;
          var draftMethod = state.method;

          function syncChipUi() {
            flPop.querySelectorAll('#fin-fl-chips .fin-chip').forEach(function (c) {
              var f = c.getAttribute('data-f');
              var on = (f === 'all' && !draftKind && !draftMethod) ||
                       (f === draftKind) || (f === draftMethod);
              c.classList.toggle('active', on);
            });
          }

          flPop.querySelectorAll('#fin-fl-chips .fin-chip').forEach(function (c) {
            c.onclick = function () {
              var f = c.getAttribute('data-f');
              if (f === 'all') { draftKind = ''; draftMethod = ''; }
              else if (f === 'income' || f === 'expense') { draftKind = draftKind === f ? '' : f; }
              else if (f === 'card' || f === 'cash') { draftMethod = draftMethod === f ? '' : f; }
              syncChipUi();
            };
          });

          flBtn.onclick = function (e) {
            e.stopPropagation();
            flPop.hidden = !flPop.hidden;
          };
          flPop.onclick = function (e) { e.stopPropagation(); };
          document.addEventListener('click', function closePop() {
            if (!flPop.isConnected) { document.removeEventListener('click', closePop); return; }
            flPop.hidden = true;
          });
          flPop.querySelectorAll('#fin-fl-presets button').forEach(function (b) {
            b.onclick = function () {
              flPop.querySelectorAll('#fin-fl-presets button').forEach(function (x) { x.classList.toggle('active', x === b); });
              var p = b.getAttribute('data-p');
              if (p === 'today') { fInp.value = today; tInp.value = today; }
              else if (p === 'yesterday') { var y = uzTodayDate(-1); fInp.value = y; tInp.value = y; }
              else if (p === 'd2') { fInp.value = uzTodayDate(-1); tInp.value = today; }
              else if (p === 'd3') { fInp.value = uzTodayDate(-2); tInp.value = today; }
              else if (p === 'd4') { fInp.value = uzTodayDate(-3); tInp.value = today; }
              else if (p === 'week') { fInp.value = weekStartDate(); tInp.value = today; }
            };
          });
          flPop.querySelector('#fin-fl-go').onclick = function () {
            state.kind = draftKind;
            state.method = draftMethod;
            state.category = cSel ? cSel.value : '';
            state.dateFrom = fInp.value;
            state.dateTo = tInp.value;
            flPop.hidden = true;
            load();
          };
          flPop.querySelector('#fin-fl-reset').onclick = function () {
            state.dateFrom = '';
            state.dateTo = '';
            state.kind = '';
            state.method = '';
            state.category = '';
            flPop.hidden = true;
            load();
          };
        }

        var qInp = page.querySelector('#fin-q');
        if (qInp) {
          var qTimer = 0;
          qInp.oninput = function () {
            clearTimeout(qTimer);
            var val = qInp.value.trim();
            qTimer = setTimeout(function () { state.q = val; load(); }, 280);
          };
        }

        var byId = {};
        (d.items || []).forEach(function (it) { byId[String(it.id)] = it; });
        page.querySelectorAll('.fin-row[data-tx-id]').forEach(function (row) {
          row.onclick = function () {
            var tx = byId[row.getAttribute('data-tx-id')];
            if (tx) openTxSheet(tx, tx.kind, tx.method, load);
          };
        });
      }

      page.innerHTML = '<div class="load-wrap"><div class="spinner"></div></div>';
      load();
    }
  });
})();

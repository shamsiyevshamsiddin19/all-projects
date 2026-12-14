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
    data: null,
    reportMonth: '',
    reportChart: 'flow',
    reportDay: null,
    report: null,
    reportRecent: null,
    reportError: ''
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

  function formatMonth(month) {
    var names = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
      'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
    return names[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
  }

  function reportMonths(summary) {
    var current = uzTodayDate(0).slice(0, 7);
    var latest = new Date(current + '-01T00:00:00Z');
    var months = new Set((summary && summary.months) || []);
    for (var i = 0; i < 12; i++) {
      var month = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - i, 1));
      months.add(month.toISOString().slice(0, 7));
    }
    return Array.from(months).filter(function (month) {
      return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= current;
    }).sort().reverse();
  }

  function signedSum(value) {
    return (value > 0 ? '+' : '') + fmtSum(value);
  }

  function scaleStep(value) {
    var power = Math.pow(10, Math.floor(Math.log10(Math.max(1, value))));
    var normalized = value / power;
    return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * power;
  }

  function axisAmount(value) {
    var abs = Math.abs(value);
    var divisor = abs >= 1000000000 ? 1000000000 : abs >= 1000000 ? 1000000 : abs >= 1000 ? 1000 : 1;
    var unit = divisor === 1000000000 ? ' mlrd' : divisor === 1000000 ? ' mln' : divisor === 1000 ? ' ming' : '';
    return (value < 0 ? '−' : '') + String(Number((abs / divisor).toFixed(2))).replace('.', ',') + unit;
  }

  function reportSeries(daily) {
    var running = 0;
    return daily.map(function (day) {
      var net = day.income - day.expense;
      running += net;
      return {date: day.date, income: day.income, expense: day.expense, net: net, running: running};
    });
  }

  function cashflowChart(series, mode, picked) {
    var width = 520, height = 205, left = 72, right = 20, top = 13, bottom = 28;
    var plotWidth = width - left - right;
    var plotHeight = height - top - bottom;
    var slot = plotWidth / series.length;
    var isNet = mode === 'net';
    var values = isNet ? series.map(function (day) { return day.running; })
      : series.flatMap(function (day) { return [day.income, day.expense]; });
    var high = Math.max(0, ...values);
    var low = Math.min(0, ...values);
    var step = scaleStep((high - low) / 4);
    var max = high === 0 && low === 0 ? step : Math.ceil(high / step) * step;
    var min = Math.floor(low / step) * step;
    function x(index) { return left + slot * (index + .5); }
    function y(value) { return top + (max - value) * plotHeight / (max - min); }
    var zero = y(0);
    var ticks = [];
    for (var tick = min; tick <= max; tick += step) {
      ticks.push('<line x1="' + left + '" x2="' + (width - right) + '" y1="' + y(tick) +
        '" y2="' + y(tick) + '" class="fin-plot-grid' + (tick === 0 ? ' is-zero' : '') + '"/>' +
        '<text x="' + (left - 7) + '" y="' + (y(tick) + 4) + '" text-anchor="end">' +
        axisAmount(tick) + '</text>');
    }
    var labels = new Set(Array.from({length: Math.min(6, series.length)}, function (_, i) {
      return Math.round(i * (series.length - 1) / 5);
    }));
    if (series.length < 6) labels = new Set(series.map(function (_, i) { return i; }));
    var xLabels = series.map(function (day, i) {
      if (!labels.has(i)) return '';
      return '<text x="' + x(i) + '" y="' + (height - 7) + '" text-anchor="middle">' +
        App.esc(day.date.slice(-2)) + '</text>';
    }).join('');
    var barWidth = Math.min(15, slot * .34);
    var marks = isNet
      ? '<polyline points="' + series.map(function (day, i) { return x(i) + ',' + y(day.running); }).join(' ') +
        '" class="fin-plot-line"/><circle cx="' + x(picked) + '" cy="' + y(series[picked].running) +
        '" r="4" class="fin-plot-point"/>'
      : series.map(function (day, i) {
        return ['income', 'expense'].map(function (key, side) {
          if (!day[key]) return '';
          var yTop = y(day[key]);
          return '<rect x="' + (x(i) + (side ? 1 : -barWidth - 1)) + '" y="' + yTop +
            '" width="' + barWidth + '" height="' + (zero - yTop) + '" rx="2" class="fin-plot-' + key + '"/>';
        }).join('');
      }).join('');
    if (mode === 'area') {
      marks = ['income', 'expense'].map(function (kind) {
        var line = series.map(function (day, i) { return x(i) + ',' + y(day[kind]); });
        var area = [x(0) + ',' + zero].concat(line, [x(series.length - 1) + ',' + zero]);
        return '<polygon class="fin-plot-shade fin-plot-' + kind + '" points="' + area.join(' ') +
          '"/><polyline class="fin-plot-curve is-' + kind + '" points="' + line.join(' ') +
          '"/><circle class="fin-plot-' + kind + '" cx="' + x(picked) + '" cy="' +
          y(series[picked][kind]) + '" r="3.5"/>';
      }).join('');
    }
    var hitAreas = series.map(function (_, i) {
      return '<rect x="' + (left + i * slot) + '" y="' + top + '" width="' + slot +
        '" height="' + plotHeight + '" data-fin-day="' + i + '" class="fin-plot-hit"/>';
    }).join('');
    return '<svg class="fin-plot" viewBox="0 0 ' + width + ' ' + height + '" aria-hidden="true">' +
      ticks.join('') + '<rect x="' + (left + picked * slot) + '" y="' + top + '" width="' + slot +
      '" height="' + plotHeight + '" class="fin-plot-selected"/>' + marks + xLabels + hitAreas + '</svg>';
  }

  function statCard(title, body, name, action) {
    return '<section class="fin-card ' + (name || '') + '"><div class="fin-card-head"><h3>' +
      title + '</h3>' + (action || '') + '</div>' + body + '</section>';
  }

  function categoryBars(categories, total, kind) {
    if (!categories.length) return '<p class="fin-empty">Bu davrda yozuv yo‘q.</p>';
    return categories.map(function (row) {
      var ratio = total > 0 ? Math.min(100, row.amount / total * 100) : 0;
      var percent = String(Number(ratio.toFixed(1))).replace('.', ',');
      return '<div class="fin-cat-row"><div class="fin-cat-head"><span>' + App.esc(row.category) +
        '</span><b>' + fmtSum(row.amount) + ' <small>' + percent + '%</small></b></div>' +
        '<div class="fin-cat-bar" aria-hidden="true"><div class="fin-cat-fill ' + kind +
        '" style="width:' + ratio + '%"></div></div></div>';
    }).join('');
  }

  function renderReportChart(summary) {
    var daily = reportSeries(summary.daily || []);
    var picked = state.reportDay === null ? daily.length - 1 : Math.min(state.reportDay, daily.length - 1);
    var selected = daily[picked];
    var chart = '<p class="fin-empty">Bu davrda kirim yoki chiqim qayd etilmagan.</p>';
    if (selected && summary.period_count) {
      var netMode = state.reportChart === 'net';
      var chartTools = '<div class="fin-report-toggle" aria-label="Grafik turi">' +
        '<button type="button" data-fin-chart="area" aria-pressed="' + (state.reportChart === 'area') + '">Chiziqli grafik</button>' +
        '<button type="button" data-fin-chart="flow" aria-pressed="' + (state.reportChart === 'flow') + '">Kirim va chiqim</button>' +
        '<button type="button" data-fin-chart="net" aria-pressed="' + netMode + '">Yig‘ilgan sof oqim</button></div>';
      var values = '<div class="fin-plot-values"><b>' + App.esc(selected.date) + '</b>' +
        '<span class="is-in">Kirim ' + fmtSum(selected.income) + '</span>' +
        '<span class="is-out">Chiqim ' + fmtSum(selected.expense) + '</span>' +
        '<span>' + (netMode ? 'Davr boshidan ' + signedSum(selected.running) : 'Kunlik sof ' + signedSum(selected.net)) +
        '</span></div>';
      chart = chartTools + values + cashflowChart(daily, state.reportChart, picked) +
        '<div class="fin-plot-controls"><button type="button" class="btn sec sm" data-fin-step="-1"' +
        (picked === 0 ? ' disabled' : '') + '>‹ <span>Oldingi kun</span></button>' +
        '<span>' + (picked + 1) + ' / ' + daily.length + ' kun</span>' +
        '<button type="button" class="btn sec sm" data-fin-step="1"' +
        (picked === daily.length - 1 ? ' disabled' : '') + '><span>Keyingi kun</span> ›</button></div>';
    }
    return chart;
  }

  var EXPENSE_COLORS = ['var(--purple)', 'var(--teal)', 'var(--coral)', 'var(--success)', 'var(--warn)', 'var(--hint)'];

  function expenseVisuals(categories, total) {
    if (!categories.length || total <= 0) {
      var empty = '<p class="fin-empty">Bu davrda chiqimlar qayd etilmagan.</p>';
      return {gauge: empty, waffle: empty, donut: empty};
    }
    var groups = categories.slice(0, EXPENSE_COLORS.length);
    if (categories.length > EXPENSE_COLORS.length) {
      var visibleCount = EXPENSE_COLORS.length - 1;
      groups = categories.slice(0, visibleCount).concat([{
        category: 'Qolgan toifalar',
        amount: categories.slice(visibleCount).reduce(function (sum, row) { return sum + row.amount; }, 0)
      }]);
    }
    var arc = 'M28 104 A82 82 0 0 1 192 104';
    var segments = '', cells = '';
    var offset = 0;
    var slices = [];
    var legend = groups.map(function (row, index) {
      var ratio = row.amount / total * 100;
      var color = EXPENSE_COLORS[index];
      segments += '<path d="' + arc + '" pathLength="100" stroke="' + color +
        '" stroke-dasharray="' + ratio + ' 100" stroke-dashoffset="' + (-offset) + '"/>';
      // Running boundaries fill exactly 100 cells even when individual shares round up.
      var cellCount = Math.round(offset + ratio) - Math.round(offset);
      cells += ('<i style="background:' + color + '"></i>').repeat(cellCount);
      slices.push(color + ' ' + offset + '% ' + (offset + ratio) + '%');
      offset += ratio;
      return '<div class="fin-gauge-item"><span><i class="fin-dot" style="background:' + color +
        '"></i>' + App.esc(row.category) + '</span><b>' + fmtSum(row.amount) + ' <small>' +
        String(Number(ratio.toFixed(1))).replace('.', ',') + '%</small></b></div>';
    }).join('');
    var chart = '<svg class="fin-gauge-svg" viewBox="0 0 220 118" aria-hidden="true">' +
      '<path d="' + arc + '" class="fin-gauge-track"/>' + segments +
      '<text x="110" y="80" class="fin-gauge-caption">Jami chiqim</text>' +
      '<text x="110" y="101" class="fin-gauge-total">' + fmtNum(total) + '</text></svg>';
    return {
      gauge: '<div class="fin-gauge-wrap">' + chart + '<div class="fin-gauge-legend">' + legend + '</div></div>',
      donut: '<div class="fin-donut-layout"><div class="fin-donut" style="background:conic-gradient(' +
        slices.join(',') + ')"><div><strong>' + fmtNum(total) +
        '</strong><small>so‘m chiqim</small></div></div><div class="fin-gauge-legend">' + legend + '</div></div>',
      waffle: '<div class="fin-waffle" aria-hidden="true">' + cells + '</div>'
    };
  }

  function balanceShare(summary) {
    var card = summary.card_balance;
    var cash = summary.cash_balance;
    var total = card + cash;
    var details = '<div class="fin-ticks-head"><div>Karta <b>' + fmtSum(card) +
      '</b></div><div>Naqd <b>' + fmtSum(cash) + '</b></div></div>';
    if (card < 0 || cash < 0 || total <= 0) return details;
    var share = Math.round(card / total * 100);
    var ticks = Math.round(card / total * 50);
    return details + '<div class="fin-ticks-legend"><span>Karta ' + share + '%</span><span>Naqd ' +
      (100 - share) + '%</span></div><div class="fin-ticks" aria-hidden="true">' +
      '<i class="is-card"></i>'.repeat(ticks) + '<i class="is-cash"></i>'.repeat(50 - ticks) + '</div>';
  }

  function reportIcon(name, size) {
    return '<span aria-hidden="true" data-icon="' + name + '" data-icon-size="' + (size || 17) + '"></span>';
  }

  function sparkline(values) {
    if (values.length < 2 || !values.some(Boolean)) return '';
    var min = Math.min(0, ...values);
    var max = Math.max(0, ...values);
    var points = values.map(function (value, index) {
      var x = 2 + index * 236 / (values.length - 1);
      var y = 36 - (value - min) * 32 / (max - min);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    return '<svg class="fin-spark" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="2,40 ' + points.join(' ') + ' 238,40"/>' +
      '<polyline points="' + points.join(' ') + '"/></svg>';
  }

  function reportKpi(label, amount, description, icon, tone, visual, signed) {
    return '<article class="fin-kpi fin-dash-kpi ' + tone + '">' +
      '<div class="fin-kpi-heading"><span>' + label + '</span><span class="fin-metric-icon">' +
      reportIcon(icon) + '</span></div><div class="fin-dash-amount"><b>' +
      (signed && amount > 0 ? '+' : '') + fmtNum(amount) +
      '</b><span>so‘m</span></div><div class="fin-kpi-sub">' + description + '</div>' +
      (visual || '') + '</article>';
  }

  function periodChange(amount, old, count, lowerIsBetter) {
    if (!count) return 'Oldingi davrda yozuv yo‘q';
    var diff = amount - old;
    if (!diff) return 'Oldingi davr bilan teng';
    var favorable = lowerIsBetter ? diff < 0 : diff > 0;
    return '<b class="' + (favorable ? 'is-good' : 'is-caution') + '">' +
      (diff > 0 ? '↑ ' : '↓ ') + (old > 0
        ? String(Number((Math.abs(diff) / old * 100).toFixed(1))).replace('.', ',') + '%'
        : fmtSum(Math.abs(diff))) + '</b> oldingi davrga nisbatan';
  }

  function recentRows(items) {
    if (items === null) return '<p class="fin-empty" role="status">Amallar yuklanmoqda…</p>';
    if (!items.length) return '<p class="fin-empty">Tanlangan oyda amal topilmadi.</p>';
    return items.map(function (item) {
      var income = item.kind === 'income';
      var kind = item.is_transfer ? 'is-transfer' : income ? 'is-in' : 'is-out';
      return '<button type="button" class="fin-dash-tx" data-fin-recent-id="' + App.esc(String(item.id)) + '">' +
        '<span class="fin-tx-mark ' + kind + '" aria-hidden="true">' + (item.is_transfer ? '⇄' : income ? '↙' : '↗') + '</span>' +
        '<span class="fin-tx-copy"><strong>' + App.esc(item.merchant || item.note || item.category || 'Amal') +
        '</strong><small>' + App.esc([item.date, item.time].filter(Boolean).join(' · ')) + '</small></span>' +
        '<b class="' + kind + '">' + (income ? '+' : '−') + fmtNum(item.amount) + '</b></button>';
    }).join('');
  }

  function reportIndicators(summary) {
    var income = summary.month_income, expense = summary.month_expense;
    if (!summary.period_count) return '<p class="fin-empty">Tanlangan oyda kirim yoki chiqim yo‘q.</p>';
    var rate = income > 0 ? Math.round(expense / income * 100) : null;
    var total = summary.daily.length;
    function meter(label, value, detail, tone) {
      return '<div class="fin-dash-indicator"><div><span>' + label + '</span><b>' + detail + '</b></div>' +
        '<div class="fin-indicator-track" aria-hidden="true"><i class="' + tone + '" style="width:' +
        Math.max(0, Math.min(100, value)) + '%"></i></div></div>';
    }
    return meter('Kirimdan sarflandi', rate || 0, rate === null ? '—' : rate + '%', 'is-out') +
      meter('Jamg‘arma ulushi', rate === null ? 0 : 100 - rate, rate === null ? '—' : (100 - rate) + '%', 'is-in') +
      meter('Amal bo‘lgan kunlar', total ? summary.month_active_days / total * 100 : 0,
        summary.month_active_days + ' / ' + total, '');
  }

  function renderStatsTab(summary) {
    var current = uzTodayDate(0).slice(0, 7);
    var labels = reportMonths(summary || (state.data && state.data.summary));
    var toolbar = '<div class="fin-report-tools"><label for="fin-report-month">Hisobot oyi</label>' +
      '<select class="input" id="fin-report-month">' + labels.map(function (month) {
        return '<option value="' + month + '"' + (month === state.reportMonth ? ' selected' : '') +
          '>' + (month === current ? 'Joriy oy · ' : '') + App.esc(formatMonth(month)) + '</option>';
      }).join('') + '</select></div>';
    if (state.reportError) {
      return toolbar + '<div class="fin-card"><p>' + App.esc(state.reportError) + '</p>' +
        '<button type="button" class="btn sec sm" id="fin-report-retry">Qayta yuklash</button></div>';
    }
    if (!summary) return toolbar + '<div class="load-wrap" role="status" aria-label="Hisobot yuklanmoqda"><div class="spinner"></div></div>';

    var period = summary.period;
    var previous = summary.previous_period;
    var income = summary.month_income;
    var expense = summary.month_expense;
    var net = summary.month_net;
    var daily = reportSeries(summary.daily || []);
    var periodMeta = '<div class="fin-report-meta"><span>' + App.esc(period.start + ' — ' + period.end) +
      '</span><span>Taqqoslash davri ' + App.esc(period.previous_start + ' — ' + period.previous_end) + '</span></div>';
    var summaryHtml = '<div class="fin-kpi-row fin-dash-kpis">' +
      reportKpi('Jami balans', summary.total_balance, 'Hozirgi qoldiq', 'wallet', 'is-balance', balanceShare(summary)) +
      reportKpi('Kirim', income, periodChange(income, previous.income, previous.count),
        'download', 'is-in', sparkline(daily.map(function (day) { return day.income; }))) +
      reportKpi('Chiqim', expense, periodChange(expense, previous.expense, previous.count, true),
        'upload', 'is-out', sparkline(daily.map(function (day) { return day.expense; }))) +
      reportKpi('Sof pul oqimi', net, periodChange(net, previous.net, previous.count),
        'activity', net < 0 ? 'is-out' : 'is-in', sparkline(daily.map(function (day) { return day.running; })), true) +
      '</div>';
    var channels = summary.channels || {};
    var split = [
      ['qr', 'QR orqali to‘lov'], ['external_transfer', 'Tashqi o‘tkazma'],
      ['internal_transfer', 'O‘z hisoblarim orasida'], ['other', 'Qolgan amallar']
    ].map(function (row) {
      var data = channels[row[0]] || {income: 0, expense: 0, count: 0};
      return '<tr><th scope="row">' + row[1] + '<small>' + data.count + ' ta amal</small></th>' +
        '<td class="is-in">' + fmtNum(data.income) + '</td><td class="is-out">' + fmtNum(data.expense) + '</td></tr>';
    }).join('');
    var payments = '<div class="fin-report-table-wrap"><table class="fin-report-table"><thead><tr>' +
      '<th scope="col">Amal turi</th><th scope="col">Kirim · so‘m</th><th scope="col">Chiqim · so‘m</th>' +
      '</tr></thead><tbody>' + split + '</tbody></table></div>' +
      '<p class="fin-report-note">O‘z hisoblar orasidagi o‘tkazmalar sof pul oqimiga kirmaydi.</p>';
    var balance = [
      ['Jami balans', summary.total_balance], ['Karta', summary.card_balance], ['Naqd', summary.cash_balance]
    ].map(function (row) {
      return '<div><dt>' + row[0] + '</dt><dd>' + fmtSum(row[1]) + '</dd></div>';
    }).join('');
    var cards = Object.entries(summary.cards || {}).filter(function (row) { return /^\d{4}$/.test(row[0]); });
    if (cards.length) balance += cards.map(function (row) {
      return '<div><dt>Karta ••' + App.esc(row[0]) + '</dt><dd>' + fmtSum(row[1]) + '</dd></div>';
    }).join('');

    var visuals = expenseVisuals(summary.expense_by_category || [], expense);
    var rangeButton = '<button type="button" class="fin-dash-link" id="fin-period-list">Barchasi ›</button>';
    var netChart = daily.length && summary.period_count
      ? '<div class="fin-dash-amount"><b>' + (net > 0 ? '+' : '') + fmtNum(net) + '</b><span>so‘m</span></div>' +
        '<p class="fin-dash-sub">Kirim − chiqim · davr boshidan</p>' +
        sparkline(daily.map(function (day) { return day.running; }))
      : '<p class="fin-empty">Tanlangan oyda pul oqimi qayd etilmagan.</p>';
    return '<div class="fin-dashboard">' + toolbar + periodMeta + summaryHtml +
      '<div class="fin-dash-charts">' +
      statCard('Kunlar bo‘yicha pul oqimi', '<div id="fin-report-chart">' + renderReportChart(summary) + '</div>', 'fin-flow-card') +
      statCard('Chiqimlar taqsimoti', visuals.donut, 'fin-breakdown-card') + '</div>' +
      '<div class="fin-dash-secondary">' +
      statCard('So‘nggi amallar', '<div id="fin-report-recent">' + recentRows(state.reportRecent) + '</div>', '', rangeButton) +
      statCard('Yig‘ilgan sof oqim', netChart, 'fin-net-card') +
      statCard('Davr ko‘rsatkichlari', reportIndicators(summary)) + '</div>' +
      '<div class="fin-dash-charts">' +
      statCard('QR va o‘tkazmalar', payments) +
      statCard('Hisob qoldiqlari', '<dl class="fin-report-balances">' + balance + '</dl>') +
      statCard('Xarajatlar toifalari', categoryBars(summary.expense_by_category || [], expense, 'is-out')) +
      statCard('Kirim manbalari', categoryBars(summary.income_by_category || [], income, 'is-in')) + '</div>' +
      '<details class="fin-card fin-dash-detail"><summary>Xarajatlar matritsasi va diagrammasi</summary>' +
      '<div class="fin-dash-charts">' + visuals.waffle + visuals.gauge + '</div></details></div>';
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

  var financeView = 0;
  App.view('finance', {
    nav: 'finance',
    render: function (page, params) {
      if (params && params.tab === 'stats') state.tab = 'stats';
      var viewId = ++financeView;
      var listRequest = 0;
      var reportRequest = 0;
      if (!state.reportMonth) state.reportMonth = uzTodayDate(0).slice(0, 7);

      function loadReport() {
        var request = ++reportRequest;
        var month = state.reportMonth;
        state.report = null;
        state.reportRecent = null;
        state.reportError = '';
        state.reportDay = null;
        draw();
        App.call('finance_list', null, {query: 'report_month=' + encodeURIComponent(month)})
          .then(function (res) {
            if (!res.summary || !res.summary.period || res.report_month !== month) {
              throw new Error('Oylik hisobot mavjud emas.');
            }
            if (viewId !== financeView || request !== reportRequest) return;
            state.report = res.summary;
            if (state.tab === 'stats') draw();
            var period = res.summary.period;
            var hasRecent = res.summary.period_count || res.summary.channels?.internal_transfer?.count;
            if (!hasRecent) {
              state.reportRecent = [];
              var emptyPanel = page.querySelector('#fin-report-recent');
              if (emptyPanel) emptyPanel.innerHTML = recentRows([]);
              return;
            }
            var query = 'date_from=' + encodeURIComponent(period.start) +
              '&date_to=' + encodeURIComponent(period.end) + '&limit=4';
            App.call('finance_list', null, {query: query}).then(function (recent) {
              if (viewId !== financeView || request !== reportRequest) return;
              state.reportRecent = recent.items || [];
              var recentPanel = page.querySelector('#fin-report-recent');
              if (recentPanel) recentPanel.innerHTML = recentRows(state.reportRecent);
            }).catch(function () {
              if (viewId !== financeView || request !== reportRequest) return;
              var recentPanel = page.querySelector('#fin-report-recent');
              if (recentPanel) recentPanel.innerHTML = '<p class="fin-empty">So‘nggi amallar yuklanmadi.</p>';
            });
          })
          .catch(function (error) {
            if (viewId !== financeView || request !== reportRequest) return;
            state.reportError = error.message || 'Hisobot yuklanmadi.';
            if (state.tab === 'stats') draw();
          });
      }

      function reloadAfterEdit() {
        load();
        if (state.tab === 'stats') loadReport();
        else state.report = null;
      }

      function load(append) {
        var request = ++listRequest;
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
            if (viewId !== financeView || request !== listRequest) return;
            if (append && state.data && Array.isArray(state.data.items)) {
              res.items = state.data.items.concat(res.items || []);
            }
            state.data = res;
            if (state.tab === 'list') draw();
          })
          .catch(function (e) {
            if (viewId !== financeView || request !== listRequest || state.tab !== 'list') return;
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

        var actions = '<div class="fin-actions">' +
              '<button type="button" class="fin-act-btn is-out" id="fin-add-exp">− Chiqim qo\'shish</button>' +
              '<button type="button" class="fin-act-btn is-in" id="fin-add-inc">+ Kirim qo\'shish</button>' +
            '</div>';

        page.innerHTML =
          '<section class="fin-page' + (state.tab === 'stats' ? ' fin-stats-page' : '') + '">' +
            '<div class="fin-head">' +
              '<div class="fin-head-left">' +
                '<h1><span class="fin-brand-mark">' + reportIcon('wallet', 19) + '</span>Hisob-kitob</h1>' +
                '<div class="fin-tabs" id="fin-tabs">' +
                  '<button type="button" data-tab="list" class="' + (state.tab === 'list' ? 'active' : '') + '">Amallar</button>' +
                  '<button type="button" data-tab="stats" class="' + (state.tab === 'stats' ? 'active' : '') + '">Statistika</button>' +
                '</div>' +
              '</div>' +
              '<div class="fin-head-tools">' +
                '<button type="button" class="btn sec sm" id="fin-xlsx-btn"><span data-icon="download" data-icon-size="14"></span> Excel</button>' +
                (state.tab === 'stats' ? actions : '') +
              '</div>' +
            '</div>' +

            (state.tab === 'list' ? '<div class="fin-summary">' +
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
            '</div>' : '') +

            (state.tab === 'list' ? actions : '') +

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
              ? renderStatsTab(state.report)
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
        page.querySelector('#fin-add-exp').onclick = function () { openTxSheet(null, 'expense', 'cash', reloadAfterEdit); };
        page.querySelector('#fin-add-inc').onclick = function () { openTxSheet(null, 'income', 'cash', reloadAfterEdit); };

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
            openTxSheet(null, disc.kind, 'card', reloadAfterEdit, {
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
            var tab = b.getAttribute('data-tab');
            if (tab === state.tab) return;
            state.tab = tab;
            if (tab === 'stats') loadReport();
            else if (!state.data) load();
            else draw();
          };
        });

        var monthSelect = page.querySelector('#fin-report-month');
        if (monthSelect) monthSelect.onchange = function () {
          state.reportMonth = monthSelect.value;
          loadReport();
          page.querySelector('#fin-report-month').focus();
        };
        var retry = page.querySelector('#fin-report-retry');
        if (retry) retry.onclick = loadReport;
        var periodList = page.querySelector('#fin-period-list');
        if (periodList) periodList.onclick = function () {
          var period = state.report.period;
          state.dateFrom = period.start;
          state.dateTo = period.end;
          state.kind = state.method = state.category = state.q = '';
          state.tab = 'list';
          state.data = null;
          draw();
          load();
        };
        var recentPanel = page.querySelector('#fin-report-recent');
        if (recentPanel) recentPanel.onclick = function (event) {
          var button = event.target.closest('[data-fin-recent-id]');
          if (!button) return;
          var item = (state.reportRecent || []).find(function (row) { return String(row.id) === button.dataset.finRecentId; });
          if (item) openTxSheet(item, item.kind, item.method, reloadAfterEdit);
        };
        var plotCard = page.querySelector('#fin-report-chart');
        if (plotCard) {
          function redrawPlot(focusSelector) {
            // Update just the chart so selecting a day keeps the page at the same scroll position.
            plotCard.innerHTML = renderReportChart(state.report);
            if (focusSelector) (plotCard.querySelector(focusSelector + ':not(:disabled)') ||
              plotCard.querySelector('.fin-plot-controls button:not(:disabled)'))?.focus();
          }
          plotCard.onclick = function (event) {
            var toggle = event.target.closest('[data-fin-chart]');
            if (toggle) {
              state.reportChart = toggle.dataset.finChart;
              redrawPlot('[data-fin-chart="' + state.reportChart + '"]');
              return;
            }
            var day = event.target.closest('[data-fin-day]');
            if (day) {
              state.reportDay = Number(day.dataset.finDay);
              redrawPlot();
              return;
            }
            var step = event.target.closest('[data-fin-step]');
            if (step && !step.disabled) {
              var index = state.reportDay === null ? state.report.daily.length - 1 : state.reportDay;
              state.reportDay = index + Number(step.dataset.finStep);
              redrawPlot('[data-fin-step="' + step.dataset.finStep + '"]');
            }
          };
        }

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
            if (tx) openTxSheet(tx, tx.kind, tx.method, reloadAfterEdit);
          };
        });
      }

      page.innerHTML = '<div class="load-wrap"><div class="spinner"></div></div>';
      if (state.tab === 'stats') loadReport();
      else load();
    },
    leave: function () { financeView++; }
  });
})();

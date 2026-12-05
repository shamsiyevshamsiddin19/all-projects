/* Hisob-kitob — shaxsiy moliya, naqd/karta nazorati va @HUMOcardbot integratsiyasi */
(function () {
  'use strict';

  var state = {
    tab: 'list',
    month: '',
    kind: '',
    method: '',
    q: '',
    data: null
  };

  function fmtSum(n) {
    var val = Number(n) || 0;
    var sign = val < 0 ? '−' : '';
    var abs = Math.abs(Math.round(val));
    return sign + String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so\'m';
  }

  function currentMonth() {
    var d = new Date(Date.now() + 5 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  function openTxSheet(existing, presetKind, presetMethod, onSaved) {
    var isEdit = !!existing;
    var kind = isEdit ? existing.kind : (presetKind || 'expense');
    var method = isEdit ? existing.method : (presetMethod || 'cash');
    var cats = (state.data && state.data.categories) || {
      expense: ['Ovqat', 'Transport', 'O\'qish', 'Uy va kommunal', 'Kiyim', 'Sog\'liq', 'Texnika', 'O\'tkazma', 'Boshqa'],
      income: ['Maosh', 'Loyiha / Frilans', 'Stipendiya', 'Oila / Sovg\'a', 'Keshbek', 'Boshqa']
    };

    function catOptions(k, selected) {
      var list = cats[k] || ['Boshqa'];
      if (selected && list.indexOf(selected) < 0) list = [selected].concat(list);
      return list.map(function (c) {
        return '<option value="' + App.esc(c) + '"' + (c === selected ? ' selected' : '') + '>' + App.esc(c) + '</option>';
      }).join('');
    }

    var html =
      '<div class="seg" style="margin-bottom:12px" id="fin-sh-kind">' +
        '<button type="button" data-k="expense" class="' + (kind === 'expense' ? 'active' : '') + '">Chiqim</button>' +
        '<button type="button" data-k="income" class="' + (kind === 'income' ? 'active' : '') + '">Kirim</button>' +
      '</div>' +
      '<div class="seg" style="margin-bottom:12px" id="fin-sh-method">' +
        '<button type="button" data-m="cash" class="' + (method === 'cash' ? 'active' : '') + '">Naqd pul</button>' +
        '<button type="button" data-m="card" class="' + (method === 'card' ? 'active' : '') + '">Karta (HUMO)</button>' +
      '</div>' +
      '<label class="field"><span>Summa (so\'m)</span>' +
        '<input class="input" id="fin-sh-amt" type="number" inputmode="numeric" min="1" placeholder="50000" value="' + (isEdit ? existing.amount : '') + '">' +
      '</label>' +
      '<label class="field"><span>Kategoriya</span>' +
        '<select class="input" id="fin-sh-cat">' + catOptions(kind, isEdit ? existing.category : '') + '</select>' +
      '</label>' +
      '<label class="field"><span>Izoh (nimaga sarflandi / nimadan keldi)</span>' +
        '<input class="input" id="fin-sh-note" type="text" maxlength="300" placeholder="Masalan: Tushlik, taksi, loyiha to\'lovi..." value="' + App.esc(isEdit ? (existing.note || existing.merchant || '') : '') + '">' +
      '</label>' +
      '<div style="display:flex;gap:8px;margin-top:14px">' +
        '<button type="button" class="btn" id="fin-sh-save" style="flex:1">' + (isEdit ? 'Saqlash' : 'Qo\'shish') + '</button>' +
        (isEdit ? '<button type="button" class="btn sec" id="fin-sh-del" style="color:#ef4444">O\'chirish</button>' : '') +
      '</div>';

    var sh = App.sheet(html, { title: isEdit ? 'Amalni tahrirlash' : (kind === 'income' ? 'Kirim qo\'shish' : 'Chiqim qo\'shish') });
    if (!sh) return;

    var curKind = kind;
    var curMethod = method;

    sh.querySelectorAll('#fin-sh-kind button').forEach(function (b) {
      b.onclick = function () {
        curKind = b.getAttribute('data-k');
        sh.querySelectorAll('#fin-sh-kind button').forEach(function (x) { x.classList.toggle('active', x === b); });
        sh.querySelector('#fin-sh-cat').innerHTML = catOptions(curKind, '');
      };
    });
    sh.querySelectorAll('#fin-sh-method button').forEach(function (b) {
      b.onclick = function () {
        curMethod = b.getAttribute('data-m');
        sh.querySelectorAll('#fin-sh-method button').forEach(function (x) { x.classList.toggle('active', x === b); });
      };
    });

    sh.querySelector('#fin-sh-save').onclick = function () {
      var amt = Number(sh.querySelector('#fin-sh-amt').value);
      if (!amt || amt <= 0) { App.toast('Summani kiriting'); return; }
      var payload = {
        kind: curKind,
        method: curMethod,
        amount: amt,
        category: sh.querySelector('#fin-sh-cat').value,
        note: sh.querySelector('#fin-sh-note').value.trim()
      };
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

  function openHumoSheet(onSaved) {
    var html =
      '<p class="muted" style="font-size:12.5px;margin:0 0 10px;line-height:1.45">' +
        '1-akkauntdagi <b>@HUMOcardbot</b> xabarini (yoki bir nechta xabarni bo\'sh qator bilan ajratib) bu yerga joylashtiring — kirim/chiqim, summa, balans va joy nomi avtomatik ajratib olinadi.' +
      '</p>' +
      '<label class="field"><span>@HUMOcardbot xabari</span>' +
        '<textarea class="input" id="fin-humo-txt" rows="6" placeholder="🔴 To\'lov&#10;➖ 45 500.00 UZS&#10;📍 KORZINKA&#10;💳 *4821&#10;💰 1 250 000.00 UZS"></textarea>' +
      '</label>' +
      '<button type="button" class="btn" id="fin-humo-go" style="width:100%;margin-top:10px">Tahlil qilish va qo\'shish</button>';

    var sh = App.sheet(html, { title: '@HUMOcardbot import' });
    if (!sh) return;
    sh.querySelector('#fin-humo-go').onclick = function () {
      var txt = sh.querySelector('#fin-humo-txt').value.trim();
      if (!txt) { App.toast('Xabar matnini kiriting'); return; }
      var btn = this;
      btn.disabled = true;
      btn.textContent = 'Tahlil qilinmoqda...';
      App.call('finance_import_humo', { text: txt })
        .then(function (r) {
          App.closeSheet();
          App.toast('Qo\'shildi: ' + (r.imported || 0) + ' ta' + (r.skipped ? ' (o\'tkazildi: ' + r.skipped + ')' : ''));
          onSaved();
        })
        .catch(function (e) {
          btn.disabled = false;
          btn.textContent = 'Tahlil qilish va qo\'shish';
          App.toast('Xatolik: ' + (e.message || 'tahlil qilinmadi'));
        });
    };
  }

  function renderStatsTab(summary) {
    var expCats = summary.expense_by_category || [];
    var incCats = summary.income_by_category || [];
    var daily = summary.daily || [];
    var maxDaily = daily.reduce(function (m, d) { return Math.max(m, d.income || 0, d.expense || 0); }, 1);

    function catListHtml(list, cls) {
      if (!list.length) return '<div class="fin-empty">Ma\'lumot yo\'q</div>';
      return list.map(function (c) {
        return '<div class="fin-cat-row">' +
          '<div class="fin-cat-head"><span>' + App.esc(c.category) + '</span><span>' + fmtSum(c.amount) + ' (' + c.pct + '%)</span></div>' +
          '<div class="fin-cat-bar"><div class="fin-cat-fill ' + cls + '" style="width:' + Math.min(100, c.pct) + '%"></div></div>' +
        '</div>';
      }).join('');
    }

    var dailyHtml = daily.length
      ? '<div class="fin-daily-chart">' + daily.map(function (d) {
          var hIn = Math.round(((d.income || 0) / maxDaily) * 100);
          var hOut = Math.round(((d.expense || 0) / maxDaily) * 100);
          return '<div class="fin-day-col" title="' + App.esc(d.date) + ' | Kirim: ' + fmtSum(d.income) + ' | Chiqim: ' + fmtSum(d.expense) + '">' +
            '<div class="fin-day-bars">' +
              '<div class="fin-bar-in" style="height:' + hIn + '%"></div>' +
              '<div class="fin-bar-out" style="height:' + hOut + '%"></div>' +
            '</div>' +
            '<span class="fin-day-lbl">' + App.esc(d.date.slice(8, 10)) + '</span>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="fin-empty">Kunlik dinamika uchun kamida 1 ta amal kerak</div>';

    return (
      '<div class="fin-card"><h3>Kunlik kirim va chiqim (oxirgi 14 kun)</h3>' + dailyHtml + '</div>' +
      '<div class="fin-stats-grid">' +
        '<div class="fin-card"><h3>Chiqim kategoriyalari</h3>' + catListHtml(expCats, 'is-out') + '</div>' +
        '<div class="fin-card"><h3>Kirim manbalari</h3>' + catListHtml(incCats, 'is-in') + '</div>' +
      '</div>'
    );
  }

  function renderListTab(items) {
    if (!items.length) {
      return '<div class="fin-list"><div class="fin-empty">Hozircha amallar yo\'q. Naqd kirim/chiqim yoki @HUMOcardbot xabarini qo\'shing.</div></div>';
    }
    var groups = {};
    var order = [];
    items.forEach(function (it) {
      var k = it.date || 'Boshqa';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(it);
    });
    return order.map(function (day) {
      return '<div class="fin-day-group">' +
        '<div class="fin-day-title">' + App.esc(day) + '</div>' +
        '<div class="fin-list">' +
          groups[day].map(function (it) {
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
      if (!state.month) state.month = currentMonth();

      function load() {
        var qs = 'month=' + encodeURIComponent(state.month) +
          (state.kind ? '&kind=' + encodeURIComponent(state.kind) : '') +
          (state.method ? '&method=' + encodeURIComponent(state.method) : '') +
          (state.q ? '&q=' + encodeURIComponent(state.q) : '');
        App.call('finance_list', null, { query: qs })
          .then(function (res) {
            state.data = res;
            draw();
          })
          .catch(function (e) {
            page.innerHTML = '<div class="fin-page"><div class="fin-empty">Yuklanmadi: ' + App.esc(e.message || 'xatolik') + '</div></div>';
          });
      }

      function draw() {
        var d = state.data || { items: [], summary: { card_balance: 0, cash_balance: 0, total_balance: 0, month_income: 0, month_expense: 0, month_net: 0, months: [currentMonth()] } };
        var s = d.summary;
        var months = s.months && s.months.length ? s.months : [currentMonth()];

        page.innerHTML =
          '<section class="fin-page">' +
            '<div class="fin-head">' +
              '<h1>Hisob-kitob</h1>' +
              '<div class="fin-head-tools">' +
                '<select class="fin-month-sel" id="fin-month">' +
                  '<option value="all"' + (state.month === 'all' ? ' selected' : '') + '>Barcha oylar</option>' +
                  months.map(function (m) {
                    return '<option value="' + App.esc(m) + '"' + (state.month === m ? ' selected' : '') + '>' + App.esc(m) + '</option>';
                  }).join('') +
                '</select>' +
                '<button type="button" class="btn sec sm" id="fin-xlsx-btn"><span data-icon="download" data-icon-size="14"></span> Excel</button>' +
              '</div>' +
            '</div>' +

            '<div class="fin-summary">' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Umumiy balans</span>' +
                '<span class="fin-stat-val">' + fmtSum(s.total_balance) + '</span>' +
                '<div class="fin-stat-sub"><span>Karta: ' + fmtSum(s.card_balance) + '</span><span>Naqd: ' + fmtSum(s.cash_balance) + '</span></div>' +
              '</div>' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Kirim</span>' +
                '<span class="fin-stat-val is-in">+' + fmtSum(s.month_income) + '</span>' +
                '<div class="fin-stat-sub"><span>Tanlangan davr</span></div>' +
              '</div>' +
              '<div class="fin-stat">' +
                '<span class="fin-stat-label">Chiqim</span>' +
                '<span class="fin-stat-val is-out">−' + fmtSum(s.month_expense) + '</span>' +
                '<div class="fin-stat-sub"><span>Sof qoldiq: ' + fmtSum(s.month_net) + '</span></div>' +
              '</div>' +
            '</div>' +

            '<div class="fin-actions">' +
              '<button type="button" class="fin-act-btn is-out" id="fin-add-exp">− Chiqim qo\'shish</button>' +
              '<button type="button" class="fin-act-btn is-in" id="fin-add-inc">+ Kirim qo\'shish</button>' +
              '<button type="button" class="fin-act-btn is-humo" id="fin-humo-btn">@HUMOcardbot import</button>' +
            '</div>' +

            '<div class="fin-bar">' +
              '<div class="seg" id="fin-tabs">' +
                '<button type="button" data-tab="list" class="' + (state.tab === 'list' ? 'active' : '') + '">Amallar</button>' +
                '<button type="button" data-tab="stats" class="' + (state.tab === 'stats' ? 'active' : '') + '">Statistika</button>' +
              '</div>' +
              (state.tab === 'list'
                ? '<div class="fin-filters">' +
                    '<button type="button" class="fin-chip' + (!state.kind && !state.method ? ' active' : '') + '" data-f="all">Barchasi</button>' +
                    '<button type="button" class="fin-chip' + (state.kind === 'expense' ? ' active' : '') + '" data-f="expense">Chiqim</button>' +
                    '<button type="button" class="fin-chip' + (state.kind === 'income' ? ' active' : '') + '" data-f="income">Kirim</button>' +
                    '<button type="button" class="fin-chip' + (state.method === 'card' ? ' active' : '') + '" data-f="card">Karta</button>' +
                    '<button type="button" class="fin-chip' + (state.method === 'cash' ? ' active' : '') + '" data-f="cash">Naqd</button>' +
                    '<input type="search" class="fin-search" id="fin-q" placeholder="Izoh yoki joy qidirish..." value="' + App.esc(state.q) + '">' +
                  '</div>'
                : '') +
            '</div>' +

            (state.tab === 'stats' ? renderStatsTab(s) : renderListTab(d.items || [])) +
          '</section>';

        App.icons(page);

        page.querySelector('#fin-month').onchange = function () {
          state.month = this.value;
          load();
        };
        page.querySelector('#fin-xlsx-btn').onclick = function () {
          window.location.href = '/api?action=finance_export_xlsx&month=' + encodeURIComponent(state.month);
        };
        page.querySelector('#fin-add-exp').onclick = function () { openTxSheet(null, 'expense', 'cash', load); };
        page.querySelector('#fin-add-inc').onclick = function () { openTxSheet(null, 'income', 'cash', load); };
        page.querySelector('#fin-humo-btn').onclick = function () { openHumoSheet(load); };

        page.querySelectorAll('#fin-tabs button').forEach(function (b) {
          b.onclick = function () {
            state.tab = b.getAttribute('data-tab');
            draw();
          };
        });

        page.querySelectorAll('.fin-chip').forEach(function (c) {
          c.onclick = function () {
            var f = c.getAttribute('data-f');
            if (f === 'all') { state.kind = ''; state.method = ''; }
            else if (f === 'income' || f === 'expense') { state.kind = state.kind === f ? '' : f; }
            else if (f === 'card' || f === 'cash') { state.method = state.method === f ? '' : f; }
            load();
          };
        });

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

/* GPA besh ballik baholarni fan kreditlari bilan vaznlash orqali hisoblanadi. */
(function () {
  'use strict';

  var semesters = [
    [["O‘zbekistonning eng yangi tarixi",4,4],["Ingliz tili I",4,4],["Hisob (Calculus) 1",6,5],["Fizika 1 (6 kr)",6,4],["Dasturlash 1-a",6,5],["Akademik yozuv",4,4]],
    [["Dinshunoslik (M)",4,3],["Falsafa (M)",4,4],["Ingliz tili II",4,3],["Hisob (Calculus) 2",6,4],["Fizika 2 (4 kr)",4,5],["Dasturlash 2 (DI)",4,4],["Ma’lumotlar tuzilmasi va algoritmlar (4 kr)",4,4]],
    [["Chiziqli algebra (6 kr)",6,4],["Ma’lumotlar bazasi",6,4],["Elektronika va sxemalar",6,4],["Diskret tuzilmalar",6,4],["Kompyuter tarmoqlari",6,4]],
    [["Differensial tenglamalar (6 kr)",6,4],["Kiberxavfsizlik asoslari",6,4],["Sun’iy intellekt asoslari (M)",6,4],["Ehtimollar va statistika",6,5],["Hisoblash tafakkuri va dasturlashga kirish",6,5]],
    [["Algoritmlarni loyihalash",6,5],["Dasturiy injiniringga kirish",6,5],["Operatsion tizimlar",6,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["Ochiq tanlov fan",4,5]],
    [["Dasturiy ta’minot tizimlarini loyihalash",6,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["IT/Mutaxassislik tanlov fani",6,5],["IT/Mutaxassislik tanlov fani",6,5],["Ochiq tanlov fan",4,5]],
    [["Dasturiy ta’minotni testlash (4 kr)",4,5],["DT arxitekturasi (4 kr)",4,5],["IT/Mutaxassislik tanlov fani",6,5],["IT/Mutaxassislik tanlov fani",6,5],["IT/Mutaxassislik tanlov fani",6,5],["Individual loyiha (DI)",4,5]],
    Array.from({length: 6}, function () { return ["IT muhandislik fani",5,5]; })
  ];
  var storageKey = 'tools_gpa_grades_v1';
  var roman = ['I','II','III','IV','V','VI','VII','VIII'];

  function defaults() {
    return semesters.map(function (courses) { return courses.map(function (course) { return course[2]; }); });
  }

  function loadGrades() {
    var saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch (_) {}
    return defaults().map(function (grades, semester) {
      return grades.map(function (grade, index) {
        var value = saved && saved[semester] && saved[semester][index];
        return Number.isInteger(value) && value >= 2 && value <= 5 ? value : grade;
      });
    });
  }

  function calculate(grades, first, last) {
    var credits = 0, points = 0;
    semesters.slice(first, last).forEach(function (courses, offset) {
      courses.forEach(function (course, index) {
        credits += course[1];
        points += course[1] * grades[first + offset][index];
      });
    });
    return { credits: credits, value: credits ? points / credits : 0 };
  }

  App.view('tools', {
    title: 'Tools', icon: 'sliders',
    render: function (page) {
      page.innerHTML = '<div class="chat-list tools-list"><button type="button" class="chat-row" data-act="go" data-arg=\'' +
        App.arg({ v: 'gpa' }) + '\'>' +
        '<span class="chat-av"><img src="assets/img/nav/stats.svg" alt="" width="52" height="52"></span>' +
        '<span class="chat-main"><span class="chat-title">GPA kalkulyatori</span>' +
        '<span class="chat-sub">Fanlar, kreditlar va baholar bo‘yicha hisoblash</span></span>' +
        '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button></div>';
    }
  });

  App.view('gpa', {
    title: 'GPA kalkulyatori', icon: 'chart',
    render: function (page) {
      var grades = loadGrades();
      page.innerHTML = '<div class="gpa-page"><div class="gpa-toolbar"><button class="btn ghost" data-act="go" data-arg=\'' + App.arg({v:'tools'}) + '\'>Tools</button>' +
        '<button class="btn sec" id="gpa-reset">Boshlang‘ich baholar</button></div>' +
        '<div class="gpa-summary" aria-live="polite"><div><span>Umumiy GPA</span><strong id="gpa-total"></strong></div>' +
        '<div><span>I–IV semestr</span><strong id="gpa-current"></strong></div><div><span>Jami kredit</span><strong id="gpa-credits"></strong></div></div>' +
        '<p class="muted gpa-note">V–VIII semestr baholari dastlab 5. GPA = Σ(kredit × baho) ÷ jami kredit.</p>' +
        '<div class="gpa-semesters">' + semesters.map(function (courses, semester) {
          return '<section class="gpa-semester"><div class="gpa-semester-head"><h2>' + roman[semester] + ' semestr</h2><span id="gpa-sem-' + semester + '"></span></div>' +
            '<table class="gpa-table"><thead><tr><th scope="col">Fan</th><th scope="col">Kredit</th><th scope="col">Baho</th></tr></thead><tbody>' +
            courses.map(function (course, index) {
              return '<tr><td>' + App.esc(course[0]) + '</td><td>' + course[1] + '</td><td><select data-semester="' + semester + '" data-course="' + index +
                '" aria-label="' + App.esc(roman[semester] + ' semestr, ' + course[0] + ', ' + (index + 1) + '-fan bahosi') + '">' +
                [2,3,4,5].map(function (grade) { return '<option value="' + grade + '"' + (grade === grades[semester][index] ? ' selected' : '') + '>' + grade + '</option>'; }).join('') +
                '</select></td></tr>';
            }).join('') + '</tbody></table></section>';
        }).join('') + '</div><p class="muted" id="gpa-save-status" role="status"></p></div>';

      function update() {
        var total = calculate(grades, 0, semesters.length);
        page.querySelector('#gpa-total').textContent = total.value.toFixed(2);
        page.querySelector('#gpa-current').textContent = calculate(grades, 0, 4).value.toFixed(2);
        page.querySelector('#gpa-credits').textContent = total.credits;
        semesters.forEach(function (_, index) {
          page.querySelector('#gpa-sem-' + index).textContent = 'GPA ' + calculate(grades, index, index + 1).value.toFixed(2);
        });
      }
      page.querySelector('.gpa-semesters').onchange = function (event) {
        var select = event.target;
        if (!select.matches('select[data-course]')) return;
        var value = Number(select.value);
        if (!Number.isInteger(value) || value < 2 || value > 5) return;
        grades[Number(select.dataset.semester)][Number(select.dataset.course)] = value;
        update();
        try {
          localStorage.setItem(storageKey, JSON.stringify(grades));
          page.querySelector('#gpa-save-status').textContent = '';
        } catch (_) {
          page.querySelector('#gpa-save-status').textContent = 'Baholar saqlanmadi. Xotirada joy bo‘shatib, qayta urining.';
        }
      };
      page.querySelector('#gpa-reset').onclick = function () {
        App.confirm('Barcha baholar rasmdagi boshlang‘ich qiymatlariga qaytarilsinmi?', function () {
          try {
            localStorage.removeItem(storageKey);
            App.reload();
          } catch (_) { App.toast('Baholarni qaytarib bo‘lmadi. Qayta urining.'); }
        });
      };
      update();
    }
  });
})();

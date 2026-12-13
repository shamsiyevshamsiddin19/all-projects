'use strict';

const TuitLms = (() => {
  const origin = 'https://lms.tuit.uz';
  const clean = (value) => (value || '').replace(/\s+/g, ' ').trim();
  const text = (element) => clean(element?.textContent);
  const coursePath = /^\/student\/my-courses\/show\/\d+\/?$/;
  const number = '(\\d+(?:[.,]\\d+)?)';

  async function load(path) {
    const response = await fetch(origin + path, {
      credentials: 'include', redirect: 'manual', cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });
    if (response.type === 'opaqueredirect' || [401, 403, 419].includes(response.status)) {
      throw new Error('login');
    }
    if (!response.ok) throw new Error('network');
    return new DOMParser().parseFromString(await response.text(), 'text/html');
  }

  function table(document, selector, requiredHeaders) {
    const table = document.querySelector(selector);
    if (!table && (document.querySelector('input[type=password], a[href*="/login/oneid"]'))) {
      throw new Error('login');
    }
    if (!table || table.querySelectorAll('thead th').length < requiredHeaders || !table.tBodies.length) {
      throw new Error('format');
    }
    return table.tBodies[0].rows;
  }

  function parseCourses(document) {
    const rows = table(document, '#datatable', 5);
    const selected = document.querySelector('select[name="semester_id"]')?.selectedOptions[0];
    const semester = text(selected);
    const semesterId = selected?.value;
    if (!semester || !semesterId || semester.length > 80) throw new Error('format');

    const courses = new Map();
    for (const row of rows) {
      if (row.cells.length < 5) continue; // LMS bo‘sh jadval uchun bitta katak chiqaradi.
      const link = row.cells[3].querySelector('a[href*="/student/my-courses/show/"]');
      const course = text(row.cells[0]);
      if (!link || !course || course.length > 200) throw new Error('format');
      const url = new URL(link.getAttribute('href'), origin);
      if (url.origin !== origin || !coursePath.test(url.pathname)) throw new Error('format');
      courses.set(url.pathname.replace(/\/$/, ''), course);
    }
    if (courses.size > 60) throw new Error('format');
    return {semester, semesterId, courses};
  }

  function parseDate(value) {
    const parts = /^(\d{2})[.-](\d{2})[.-](\d{4})\s+(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
    if (!parts) return '';
    const [, day, month, year, hour, minute] = parts;
    const due = `${year}-${month}-${day}T${hour}:${minute}`;
    const date = new Date(due + ':00Z');
    return Number.isFinite(+date) && date.toISOString().startsWith(due + ':') ? due : '';
  }

  function normalizeScore(value) {
    return Number(value.replace(',', '.'));
  }

  async function id(parts) {
    const bytes = new TextEncoder().encode(JSON.stringify(parts));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return 'lms-' + [...new Uint8Array(digest).slice(0, 16)]
      .map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function parseActivities(document, semester, course, path) {
    const tasks = [];
    const grades = [];
    const rows = table(document, '#simple-table1', 6);
    const counts = new Map();

    for (const row of rows) {
      if (row.cells.length === 1) continue; // Mezon tafsilotlari.
      if (row.cells.length !== 6) throw new Error('format');
      const title = text(row.querySelector('.sc-activity-title'));
      const kind = text(row.cells[0]);
      if (!title || title.length > 500) throw new Error('format');
      const criteria = /^criteria-(\d+)$/.exec(row.nextElementSibling?.id || '')?.[1];
      const key = criteria ? 'criteria:' + criteria : kind + ':' + title;
      const occurrence = counts.get(key) || 0;
      counts.set(key, occurrence + 1);
      const record = {id: await id([semester, path, key, occurrence]), semester, course, title};
      const deadline = text(row.querySelector('.sc-deadline'));
      const due = parseDate(deadline);
      if (deadline && !due && !/^[-–—]+$/.test(deadline)) throw new Error('format');
      const submitted = [...row.cells[5].querySelectorAll('a[href]')].some((link) => {
        const url = new URL(link.getAttribute('href'), origin);
        return url.origin === origin && url.pathname.startsWith('/uploads/activities/');
      });
      const score = text(row.querySelector('.sc-score'));
      const ratio = new RegExp('^' + number + '\\s*/\\s*' + number + '$').exec(score);
      if (due) tasks.push({...record, due, done: submitted || Boolean(ratio), url: origin + path});
      if (ratio) {
        const earned = normalizeScore(ratio[1]);
        const max = normalizeScore(ratio[2]);
        if (max > 0 && earned <= max) grades.push({...record, score: earned, max});
      } else if (/^\d/.test(score)) {
        throw new Error('format');
      }
    }
    return {tasks, grades};
  }

  async function parseFinals(document, semester) {
    const rows = table(document, '#datatable', 6);
    const grades = [];
    const counts = new Map();
    for (const row of rows) {
      if (row.cells.length < 6) continue;
      const course = text(row.cells[0]);
      const value = text(row.cells[5]);
      const match = new RegExp('^' + number + '(?:\\s*/\\s*' + number + ')?$').exec(value);
      if (!course || course.length > 200 || !match) continue;
      const occurrence = counts.get(course) || 0;
      counts.set(course, occurrence + 1);
      const score = normalizeScore(match[1]);
      const max = match[2] ? normalizeScore(match[2]) : null;
      if (max !== null && (max <= 0 || score > max)) continue;
      grades.push({
        id: await id([semester, 'finals', course, occurrence]), semester, course,
        title: 'Yakuniy nazorat', score, max
      });
    }
    return grades;
  }

  async function collect() {
    const {semester, semesterId, courses} = parseCourses(await load('/student/my-courses'));
    const entries = [...courses];
    const tasks = [];
    const grades = [];
    for (let offset = 0; offset < entries.length; offset += 3) {
      const group = await Promise.all(entries.slice(offset, offset + 3).map(async ([path, course]) =>
        parseActivities(await load(path), semester, course, path)
      ));
      for (const item of group) {
        tasks.push(...item.tasks);
        grades.push(...item.grades);
      }
    }
    const finals = await parseFinals(
      await load('/student/finals?semester_id=' + encodeURIComponent(semesterId)), semester
    );
    grades.push(...finals);
    return {semester, tasks, grades};
  }

  return {collect, parseCourses, parseActivities, parseFinals};
})();

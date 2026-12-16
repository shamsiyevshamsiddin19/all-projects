"""Read the same TUIT LMS tables the student sees in their browser."""

import asyncio
import hashlib
import json
import re
from datetime import datetime
from urllib.parse import urlencode, urljoin, urlsplit

from bs4 import BeautifulSoup

ORIGIN = "https://lms.tuit.uz"
COURSE_PATH = re.compile(r"/student/my-courses/show/\d+/?")
NUMBER = r"(\d+(?:[.,]\d+)?)"
RATIO = re.compile(rf"{NUMBER}\s*/\s*{NUMBER}")
FINAL_GRADE = re.compile(rf"{NUMBER}(?:\s*/\s*{NUMBER})?")


class SessionExpired(Exception):
    """LMS requires its official login flow."""


class AccessBlocked(Exception):
    """LMS refused access to the server."""


class FormatChanged(Exception):
    """A required LMS page no longer follows the expected layout."""


def clean(node):
    return " ".join(node.get_text().split()) if node else ""


def table_rows(document, selector, headers):
    table = document.select_one(selector)
    if not table or len(table.select("thead th")) < headers or not table.tbody:
        if document.select_one("input[type=password], a[href*='/login/oneid']"):
            raise SessionExpired()
        raise FormatChanged()
    return table.tbody.find_all("tr", recursive=False)


def parse_courses(document):
    rows = table_rows(document, "#datatable", 5)
    selected = document.select_one("select[name=semester_id] option[selected]")
    if selected is None:
        selected = document.select_one("select[name=semester_id] option")
    semester = clean(selected)
    semester_id = selected and selected.get("value")
    if not semester or len(semester) > 80 or not semester_id:
        raise FormatChanged()

    courses = {}
    for row in rows:
        cells = row.find_all("td", recursive=False)
        if len(cells) < 5:
            continue
        link = cells[3].select_one("a[href*='/student/my-courses/show/']")
        course = clean(cells[0])
        if not link or not course or len(course) > 200:
            raise FormatChanged()
        url = urlsplit(urljoin(ORIGIN, link["href"]))
        if f"{url.scheme}://{url.netloc}" != ORIGIN or not COURSE_PATH.fullmatch(url.path):
            raise FormatChanged()
        courses[url.path.rstrip("/")] = course

    if len(courses) > 60:
        raise FormatChanged()
    return semester, semester_id, list(courses.items())


def parse_due(value):
    if not value or re.fullmatch(r"[-–—]+", value):
        return None
    if not re.fullmatch(r"\d{2}[-.]\d{2}[-.]\d{4} \d{2}:\d{2}(?::\d{2})?", value):
        raise FormatChanged()
    try:
        parsed = datetime.strptime(value.replace(".", "-")[:16], "%d-%m-%Y %H:%M")
    except ValueError as exc:
        raise FormatChanged() from exc
    return parsed.isoformat(timespec="minutes")


def record_id(*parts):
    raw = json.dumps(parts, ensure_ascii=False, separators=(",", ":")).encode()
    return "lms-" + hashlib.sha256(raw).hexdigest()[:32]


def points(value):
    return float(value.replace(",", "."))


def parse_activities(document, semester, path, course):
    tasks, grades, counts = [], [], {}
    for row in table_rows(document, "#simple-table1", 6):
        cells = row.find_all("td", recursive=False)
        if len(cells) == 1:
            continue
        if len(cells) != 6:
            raise FormatChanged()
        title = clean(row.select_one(".sc-activity-title"))
        if not title or len(title) > 500:
            raise FormatChanged()

        following = row.find_next_sibling("tr")
        criteria = re.fullmatch(r"criteria-(\d+)", (following.get("id", "") if following else ""))
        key = f"criteria:{criteria[1]}" if criteria else f"{clean(cells[0])}:{title}"
        occurrence = counts.get(key, 0)
        counts[key] = occurrence + 1
        record = {
            "id": record_id(semester, path, key, occurrence),
            "semester": semester, "course": course, "title": title,
        }

        due = parse_due(clean(row.select_one(".sc-deadline")))
        submitted = any(
            urljoin(ORIGIN, link["href"]).startswith(ORIGIN + "/uploads/activities/")
            for link in cells[5].select("a[href]")
        )
        value = clean(row.select_one(".sc-score"))
        ratio = RATIO.fullmatch(value)
        if due:
            tasks.append({**record, "due": due, "done": bool(submitted or ratio), "url": ORIGIN + path})
        if ratio:
            score, maximum = map(points, ratio.groups())
            if 0 <= score <= maximum and maximum > 0:
                grades.append({**record, "score": score, "max": maximum})
        elif re.match(r"^\d", value):
            raise FormatChanged()
    return tasks, grades


def parse_finals(document, semester):
    grades, counts = [], {}
    for row in table_rows(document, "#datatable", 6):
        cells = row.find_all("td", recursive=False)
        if len(cells) < 6:
            continue
        course = clean(cells[0])
        match = FINAL_GRADE.fullmatch(clean(cells[5]))
        if not course or len(course) > 200 or not match:
            continue
        score = points(match[1])
        maximum = points(match[2]) if match[2] else None
        if maximum is not None and (maximum <= 0 or score > maximum):
            continue
        occurrence = counts.get(course, 0)
        counts[course] = occurrence + 1
        grades.append({
            "id": record_id(semester, "finals", course, occurrence),
            "semester": semester, "course": course, "title": "Yakuniy nazorat",
            "score": score, "max": maximum,
        })
    return grades


async def load(request, path):
    response = await request.get(ORIGIN + path, timeout=12000, max_redirects=0)
    try:
        if response.status == 403:
            raise AccessBlocked()
        if response.status in (401, 419):
            raise SessionExpired()
        if 300 <= response.status < 400:
            redirect = urlsplit(urljoin(ORIGIN, response.headers.get("location", "")))
            if redirect.hostname == "lms.tuit.uz" and redirect.path in {"/auth/login", "/login/oneid"}:
                raise SessionExpired()
        if not response.ok:
            raise OSError(f"LMS returned HTTP {response.status}")
        markup = await response.body()
        if len(markup) > 8 * 1024 * 1024:
            raise FormatChanged()
        return BeautifulSoup(markup, "html.parser")
    finally:
        await response.dispose()


def parse_study_plan(document):
    semesters = []
    for idx, table in enumerate(document.find_all("table")):
        prev = table.find_previous(["h1", "h2", "h3", "h4", "h5", "div"])
        sem_name = clean(prev) if prev else f"{idx + 1}-semestr"
        if not sem_name or len(sem_name) > 80:
            sem_name = f"{idx + 1}-semestr"
        subjects = []
        for row in table.find_all("tr")[1:]:
            cells = row.find_all("td")
            if len(cells) < 3:
                continue
            name = clean(cells[0])
            if not name or len(name) > 200:
                continue
            cred_raw = clean(cells[1]).replace(",", ".")
            grade_raw = clean(cells[2]).replace(",", ".")
            try:
                credits = float(cred_raw)
                if credits.is_integer():
                    credits = int(credits)
            except ValueError:
                credits = 0
            try:
                grade = float(grade_raw)
                if grade.is_integer():
                    grade = int(grade)
            except ValueError:
                grade = None
            subjects.append({"name": name, "credits": credits, "grade": grade})
        if subjects:
            semesters.append({"semester": sem_name, "subjects": subjects})
    return semesters


def parse_course_activities_detail(document, semester, path, course_name):
    tasks, grades, activities, counts = [], [], [], {}
    table = document.select_one("#simple-table1") or document.find("table")
    if not table:
        return tasks, grades, activities
    tbody = table.tbody or table
    for row in tbody.find_all("tr", recursive=False):
        cells = row.find_all("td", recursive=False)
        if len(cells) < 5:
            continue
        kind = clean(cells[0])
        teacher = clean(cells[1])
        title_node = row.select_one(".sc-activity-title") or cells[2]
        title = clean(title_node)
        if not title or len(title) > 500:
            continue

        following = row.find_next_sibling("tr")
        criteria = re.fullmatch(r"criteria-(\d+)", (following.get("id", "") if following else ""))
        key = f"criteria:{criteria[1]}" if criteria else f"{kind}:{title}"
        occurrence = counts.get(key, 0)
        counts[key] = occurrence + 1
        rec_id = record_id(semester, path, key, occurrence)
        record = {"id": rec_id, "semester": semester, "course": course_name, "title": title}

        due_raw = clean(row.select_one(".sc-deadline") or cells[3])
        try:
            due = parse_due(due_raw)
        except FormatChanged:
            due = None

        file_cell = cells[5] if len(cells) > 5 else None
        submitted = bool(
            file_cell and any(
                urljoin(ORIGIN, link["href"]).startswith(ORIGIN + "/uploads/activities/")
                for link in file_cell.select("a[href]")
            )
        )

        score_raw = clean(row.select_one(".sc-score") or cells[4])
        ratio = RATIO.search(score_raw)
        score_val, max_val = None, None
        if ratio:
            s_v, m_v = map(points, ratio.groups())
            if m_v > 0:
                score_val = s_v
                max_val = m_v
                if 0 <= s_v <= m_v:
                    grades.append({**record, "score": s_v, "max": m_v})
        else:
            # Ba'zan "— / 5" yoki "/ 5" ko'rinishida faqat maksimal ball yoziladi
            m_only = re.search(r"/\s*" + NUMBER, score_raw)
            if m_only:
                max_val = points(m_only.group(1))

        is_done = bool(submitted or (score_val is not None and score_val > 0))
        if due:
            tasks.append({**record, "due": due, "done": is_done, "url": ORIGIN + path})

        activities.append({
            "id": rec_id,
            "kind": kind,
            "teacher": teacher,
            "title": title,
            "due": due,
            "score": score_val,
            "max": max_val,
            "submitted": submitted,
            "done": is_done,
            "url": ORIGIN + path,
        })
    return tasks, grades, activities


async def fetch_courses_ajax(request, semester_id):
    query = urlencode({"semester_id": semester_id, "draw": 1, "start": 0, "length": 60})
    response = await request.get(
        ORIGIN + "/student/my-courses/data?" + query,
        headers={"X-Requested-With": "XMLHttpRequest"},
        timeout=12000,
        max_redirects=0,
    )
    try:
        if response.status == 403:
            raise AccessBlocked()
        if response.status in (401, 419):
            raise SessionExpired()
        if not response.ok:
            return []
        payload = await response.json()
        rows = payload.get("data") if isinstance(payload, dict) else []
        out = []
        for r in (rows or []):
            if not isinstance(r, dict) or not r.get("id"):
                continue
            cid = str(r["id"])
            name = str(r.get("subject") or "").strip()
            if not name:
                continue
            teachers_raw = str(r.get("teachers") or "").split("###")
            teachers = list(dict.fromkeys(t.strip() for t in teachers_raw if t.strip()))
            try:
                att = int(r.get("attendance") or 0)
            except (TypeError, ValueError):
                att = 0
            out.append({
                "id": cid,
                "path": f"/student/my-courses/show/{cid}",
                "name": name,
                "teacher": " · ".join(teachers[:2]),
                "attendance": att,
                "failed": bool(r.get("failed")),
            })
        return out
    finally:
        await response.dispose()


async def collect(request):
    page_soup = await load(request, "/student/my-courses")
    semester, semester_id, html_courses = parse_courses(page_soup)
    ajax_courses = await fetch_courses_ajax(request, semester_id)
    if not ajax_courses and html_courses:
        ajax_courses = [
            {"id": p.rsplit("/", 1)[-1], "path": p, "name": name, "teacher": "", "attendance": 0, "failed": False}
            for p, name in html_courses
        ]

    tasks, grades, courses_out = [], [], []

    async def get_course(c):
        soup = await load(request, c["path"])
        c_tasks, c_grades, acts = parse_course_activities_detail(soup, semester, c["path"], c["name"])
        earned = round(sum(a["score"] for a in acts if isinstance(a["score"], (int, float))), 2)
        max_pts = round(sum(a["max"] for a in acts if isinstance(a["max"], (int, float))), 2)
        course_obj = {
            "id": c["id"],
            "name": c["name"],
            "teacher": c["teacher"],
            "attendance": c["attendance"],
            "failed": c["failed"],
            "url": ORIGIN + c["path"],
            "earned": earned,
            "max_points": max_pts,
            "activities": acts,
        }
        return c_tasks, c_grades, course_obj

    for offset in range(0, len(ajax_courses), 3):
        group = await asyncio.gather(*(get_course(c) for c in ajax_courses[offset:offset + 3]))
        for c_tasks, c_grades, course_obj in group:
            tasks.extend(c_tasks)
            grades.extend(c_grades)
            courses_out.append(course_obj)

    try:
        finals_query = urlencode({"semester_id": semester_id})
        grades.extend(parse_finals(await load(request, "/student/finals?" + finals_query), semester))
    except Exception:
        pass

    study_plan = []
    try:
        study_plan = parse_study_plan(await load(request, "/student/study-plan"))
    except Exception:
        study_plan = []

    return {
        "semester": semester,
        "tasks": tasks,
        "grades": grades,
        "courses": courses_out,
        "study_plan": study_plan,
    }

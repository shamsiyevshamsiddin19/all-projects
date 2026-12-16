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


async def collect(request):
    semester, semester_id, courses = parse_courses(await load(request, "/student/my-courses"))
    tasks, grades = [], []

    async def get_course(path, course):
        return parse_activities(await load(request, path), semester, path, course)

    for offset in range(0, len(courses), 3):
        group = await asyncio.gather(*(get_course(*item) for item in courses[offset:offset + 3]))
        for course_tasks, course_grades in group:
            tasks.extend(course_tasks)
            grades.extend(course_grades)
    finals_query = urlencode({"semester_id": semester_id})
    grades.extend(parse_finals(await load(request, "/student/finals?" + finals_query), semester))
    study_plan = []
    try:
        study_plan = parse_study_plan(await load(request, "/student/study-plan"))
    except Exception:
        study_plan = []
    return {"semester": semester, "tasks": tasks, "grades": grades, "study_plan": study_plan}

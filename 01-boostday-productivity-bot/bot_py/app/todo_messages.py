"""Boostday vazifalarini Telegram xabari sifatida yuborish va yangilash."""

from __future__ import annotations

import json
from html import escape

from . import tg
from .helpers import bot_signature, build_todo_text, flatten_task_groups, todo_keyboard, todo_task_label

FORMATS = {"legacy", "checkbox", "compact", "sections"}
TASK_PLAN_TYPES = {"todo", "super_todo", "daily_todo"}
TITLES = {"todo": "🗓 TO-DO", "super_todo": "⏱ Super TO-DO", "daily_todo": "Har kungi rejalar"}


def message_format(value) -> str:
    return value if isinstance(value, str) and value in FORMATS else "legacy"


def rich_html(plan: dict, groups: list, extra_html: str = "", focus_index: int | None = None) -> str:
    layout = message_format(plan.get("message_format"))
    tasks = flatten_task_groups(groups)
    done = sum(int(task.get("status") or 0) == 1 for task in tasks)
    percent = round(done * 100 / len(tasks), 1) if tasks else 0
    title = TITLES[plan["plan_type"]]
    parts = [f"<h3>{title}</h3><p>📊 Bajarildi <b>{done}/{len(tasks)} · {percent}%</b></p>"]
    if focus_index is None:
        focus_index = next((i for i, task in enumerate(tasks) if int(task.get("status") or 0) != 1), 0)

    index = 0
    for group_number, group in enumerate(groups, 1):
        group_tasks = group.get("tasks") or []
        if not group_tasks:
            continue
        name = (group.get("name") or "").strip()
        time = (group.get("time") or "").strip()
        caption = escape(" · ".join(x for x in (name or f"{group_number}-bo‘lim", time) if x))
        group_done = sum(int(task.get("status") or 0) == 1 for task in group_tasks)
        caption += f" ({group_done}/{len(group_tasks)})"
        start = index
        rows = []
        for task in group_tasks:
            status = int(task.get("status") or 0)
            mark = "✅" if status == 1 else "⏱" if status == 2 else "☐"
            label = escape(todo_task_label(task))
            action = f'type="callback_data" data="todo_toggle:{int(plan["id"])}:{index}"'
            if layout == "checkbox":
                rows.append(f'<tg-button-row align="left"><tg-button {action}>{mark} {label}</tg-button></tg-button-row>')
            else:
                rows.append(f'<tg-button {action} style="link">{index + 1}. {mark} {label}</tg-button>')
            index += 1
        body = "".join(rows) if layout == "checkbox" else "<p>" + "<br>".join(rows) + "</p>"
        if layout == "sections":
            opened = " open" if start <= focus_index < index else ""
            parts.append(f"<details{opened}><summary>{caption}</summary>{body}</details>")
        else:
            parts.append(f"<h4>{caption}</h4>{body}")

    if extra_html.strip():
        parts.append("<p>" + extra_html.strip().replace("\n", "<br>") + "</p>")
    signature = bot_signature()
    if signature:
        parts.append(f"<p>{signature}</p>")
    return "".join(parts)


def send_task_message(plan: dict, groups: list, extra_html: str = "") -> int | None:
    if message_format(plan.get("message_format")) == "legacy":
        from . import widgets
        widget_id = widgets.send(plan["channel_id"], plan, groups, caption=extra_html.strip())
        if widget_id:
            return widget_id
    else:
        result = tg.telegram("sendRichMessage", {
            "chat_id": plan["channel_id"],
            "rich_message": json.dumps({"html": rich_html(plan, groups, extra_html)}, ensure_ascii=False),
        })
        if result and result.get("ok"):
            return (result.get("result") or {}).get("message_id")
        # Tarmoq xatosidan keyin Telegram xabarni qabul qilgan bo‘lishi mumkin.
        if not result or result.get("error_code") not in (400, 404):
            return None

    result = tg.send_message(plan["channel_id"], build_todo_text(groups, TITLES[plan["plan_type"]]) + extra_html,
                             todo_keyboard(plan["id"], groups, plan["plan_type"]))
    return ((result or {}).get("result") or {}).get("message_id")


def edit_task_message(plan: dict, groups: list, extra_html: str = "", focus_index: int | None = None):
    chat, message_id = plan["channel_id"], plan["message_id"]
    if message_format(plan.get("message_format")) != "legacy":
        result = tg.telegram("editMessageText", {
            "chat_id": chat, "message_id": message_id,
            "rich_message": json.dumps({"html": rich_html(plan, groups, extra_html, focus_index)}, ensure_ascii=False),
            "reply_markup": '{"inline_keyboard":[]}',
        })
        if not result or result.get("ok") or "not modified" in str(result.get("description", "")).lower():
            return result
        if result.get("error_code") not in (400, 404):
            return result
    return tg.edit_message(chat, message_id, build_todo_text(groups, TITLES[plan["plan_type"]]) + extra_html,
                           todo_keyboard(plan["id"], groups, plan["plan_type"]))

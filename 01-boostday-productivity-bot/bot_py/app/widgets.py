"""Telegram HTML Widgets (Bot API 10.4) — TO-DO ro'yxatini xabarning O'ZIDA interaktiv qilish.

Mini App'ga yo'naltirmaydi: vazifa to'g'ridan-to'g'ri xabar ichida bosiladi.

Qanday ishlaydi:
  * HTML (vazifa matnlari) bir marta yuboriladi va keyin o'zgarmaydi;
  * holat (har vazifa uchun 0/1/2 raqami) `chat_data` da qatorma-qator turadi
    (1024 bayt limit) va `editMessageWidgetData` bilan yangilanadi;
  * vazifa bosilganda widget `request('t:<index>')` yuboradi, bot esa
    `widget_query` oladi, bazani yangilaydi va yangi holatni javobda qaytaradi.

Xavfsiz ortga qaytish: `BOOSTDAY_WIDGETS=1` bo'lmasa yoki widget yuborilmasa
(katta hajm, eski klient, xato) — hamma narsa avvalgidek matn + raqamli tugmalar.
Faqat shaxsiy chat (musbat chat_id) uchun ishlaydi.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import zlib

from . import db
from .helpers import decode_task_groups, escape_html, flatten_task_groups
from .tg import telegram

logger = logging.getLogger("boostday")

MAX_COMPRESSED = 3900          # Telegram limiti 4096 (zlib level 9)
MAX_HTML = 30000
MAX_CAPTION = 1000

TITLES = {
    "super_todo": "⏱ Super TO-DO",
    "daily_todo": "Har kungi rejalar",
    "todo": "🗓 TO-DO",
}


def enabled() -> bool:
    return os.getenv("BOOSTDAY_WIDGETS", "").strip().lower() in ("1", "true", "yes", "on")


def is_private(chat_id) -> bool:
    try:
        return int(chat_id) > 0
    except (TypeError, ValueError):
        return False


def statuses(groups: list) -> str:
    return "".join(str(min(max(int(t.get("status", 0) or 0), 0), 2)) for t in flatten_task_groups(groups))


def structure_hash(groups: list, title: str, plan_type: str) -> str:
    """Widget kodi (HTML) o'zgarmaydi: matn/bo'limlar o'zgarsa yangi widget kerak."""
    sig = [title, plan_type] + [
        [g.get("name", ""), g.get("time", ""), [str(t.get("text", "")) for t in (g.get("tasks") or [])]]
        for g in groups
    ]
    return hashlib.sha1(json.dumps(sig, ensure_ascii=False).encode()).hexdigest()[:16]


_CSS = """
:root{color-scheme:light dark;--fg:light-dark(#1c1c1e,#f2f2f7);--hint:light-dark(#6d6d72,#98989f);
--line:light-dark(#e3e3e8,#3a3a3c);--acc:#2481cc;--ok:#34c759;--wip:#ff9f0a}
body{margin:0;font-family:system-ui,sans-serif;color:var(--fg)}
.w{padding:10px 12px 12px}
h3{margin:0 0 6px;font-size:16px}
.pr{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;color:var(--hint)}
.bar{flex:1;height:6px;border-radius:3px;background:var(--line);overflow:hidden}
.bar i{display:block;height:100%;background:var(--ok);width:0;transition:width .25s}
.g{margin:10px 0 2px;font-size:12px;font-weight:600;color:var(--hint)}
.t{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;margin:3px 0;padding:9px 10px;
border:1px solid var(--line);border-radius:10px;background:transparent;color:var(--fg);font-size:14px;text-align:left}
.t:active{background:var(--line)}
.c{flex:none;width:20px;height:20px;border-radius:50%;border:2px solid var(--hint);box-sizing:border-box;
text-align:center;line-height:16px;font-size:12px;color:#fff}
.s1 .c{background:var(--ok);border-color:var(--ok)}
.s2 .c{background:var(--wip);border-color:var(--wip)}
.s1 .x{text-decoration:line-through;color:var(--hint)}
.x{flex:1}
.m{flex:none;font-size:12px;color:var(--hint)}
#e{min-height:14px;font-size:12px;color:var(--hint);margin-top:4px}
"""

_JS = """
const W=window.TelegramWidget,$=id=>document.getElementById(id);
const D=JSON.parse(document.getElementById('d').textContent);
let S=(W&&W.chatData)||D.s0;
function load(v){if(typeof v==='string'&&v.length===D.n)S=v}
function draw(){
 let done=0;for(const ch of S)if(ch==='1')done++;
 const pct=D.n?Math.round(done*100/D.n):0;
 $('pt').textContent=done+'/'+D.n+' · '+pct+'%';$('pb').style.width=pct+'%';
 const box=$('l');box.replaceChildren();
 let k=0;
 D.g.forEach(g=>{
  if(g.h){const h=document.createElement('div');h.className='g';h.textContent=g.h;box.appendChild(h)}
  g.t.forEach(it=>{
   const i=k++,s=S[i]||'0',b=document.createElement('button');
   b.className='t s'+s;
   const c=document.createElement('span');c.className='c';c.textContent=s==='1'?'✓':s==='2'?'▶':'';
   const x=document.createElement('span');x.className='x';x.textContent=it.x;
   b.append(c,x);
   if(it.m){const m=document.createElement('span');m.className='m';m.textContent=it.m;b.appendChild(m)}
   b.onclick=()=>tap(i);box.appendChild(b);
  });
 });
}
let busy=false;
function tap(i){
 if(!W||busy)return;busy=true;$('e').textContent='';
 W.request('t:'+i).then(r=>{load(r);busy=false;draw()},
  e=>{busy=false;$('e').textContent='Yuborilmadi: '+(e&&e.code||'xato')});
}
if(W){W.onEvent('chatDataChanged',()=>{load(W.chatData);draw()});}
draw();
"""


def build_html(groups: list, title: str, plan_type: str) -> tuple[str, str]:
    """(html, boshlang'ich holat qatori) qaytaradi."""
    show_headers = len(groups) > 1 or (
        len(groups) == 1 and ((groups[0].get("name") or "").strip() or (groups[0].get("time") or "").strip())
    )
    gdata = []
    for gi, g in enumerate(groups):
        tasks = g.get("tasks") or []
        if not tasks:
            continue
        head = ""
        if show_headers:
            name = (g.get("name") or "").strip()
            time_ = (g.get("time") or "").strip()
            head = f"{gi + 1}-bo'lim" + (f": {name}" if name else "") + (f" · {time_}" if time_ else "")
        items = []
        for t in tasks:
            m = ""
            if t.get("duration"):
                m = f"{t.get('duration')} daq"
            items.append({"x": str(t.get("text", "")), "m": m})
        gdata.append({"h": head, "t": items})
    s0 = statuses(groups)
    data = {"n": len(s0), "s0": s0, "g": gdata}
    # </script> ni buzmasligi uchun
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    html = (
        f"<style>{_CSS}</style><div class=w><h3>{escape_html(title)}</h3>"
        '<div class=pr><span id=pt></span><div class=bar><i id=pb></i></div></div>'
        '<div id=l></div><div id=e></div></div>'
        f'<script type="application/json" id="d">{blob}</script><script>{_JS}</script>'
    )
    return html, s0


def fits(html: str) -> bool:
    raw = html.encode("utf-8")
    return len(raw) <= MAX_HTML and len(zlib.compress(raw, 9)) <= MAX_COMPRESSED


def send(chat_id, plan: dict, groups: list, caption: str = "") -> int | None:
    """Widget yuboradi. Muvaffaqiyatda message_id, aks holda None (chaqiruvchi matnga qaytadi)."""
    if not enabled() or not is_private(chat_id):
        return None
    plan_type = plan.get("plan_type") or "todo"
    title = TITLES.get(plan_type, "TO-DO")
    flat = flatten_task_groups(groups)
    if not flat:
        return None
    try:
        html, s0 = build_html(groups, title, plan_type)
        if not fits(html) or len(s0.encode()) > 1000:
            logger.info("WIDGET_TOO_LARGE plan_id=%s -> matn rejimi", plan.get("id"))
            return None
        params = {
            "chat_id": chat_id, "html": html, "chat_data": s0, "allow_queries": "true",
            "width": 0, "height": 0,
        }
        if caption and len(caption) <= MAX_CAPTION:
            params["caption"] = caption
            params["parse_mode"] = "HTML"
        res = telegram("sendWidget", params)
        if not res or not res.get("ok"):
            return None
        mid = int(res["result"]["message_id"])
        db.run("UPDATE plans SET widget_hash = :h WHERE id = :id",
               {"h": structure_hash(groups, title, plan_type), "id": plan["id"]})
        return mid
    except Exception:  # noqa: BLE001
        logger.exception("WIDGET_SEND_ERROR plan_id=%s", plan.get("id"))
        return None


def push_state(chat_id, message_id, groups: list) -> bool:
    res = telegram("editMessageWidgetData", {
        "chat_id": chat_id, "message_id": message_id, "chat_data": statuses(groups)})
    if res and res.get("ok"):
        return True
    return bool(res and "not modified" in str(res.get("description", "")))


def is_widget_plan(plan: dict) -> bool:
    return bool(plan.get("widget_hash"))


def refresh(plan: dict, groups: list) -> bool:
    """Widget xabarini yangilaydi. True — widget xabar edi va ishlandi (matnni tahrirlash kerak emas)."""
    if not is_widget_plan(plan):
        return False
    chat_id, mid = plan["channel_id"], int(plan.get("message_id") or 0)
    plan_type = plan.get("plan_type") or "todo"
    title = TITLES.get(plan_type, "TO-DO")
    if structure_hash(groups, title, plan_type) != plan.get("widget_hash"):
        # Matn/bo'lim o'zgargan — HTML o'zgarmaydi, yangi widget yuboramiz.
        new_mid = send(chat_id, plan, groups)
        if new_mid:
            from .tg import delete_message
            delete_message(chat_id, mid)
            db.run("UPDATE plans SET message_id = :m WHERE id = :id", {"m": new_mid, "id": plan["id"]})
            return True
        return False
    push_state(chat_id, mid, groups)
    return True


def handle_query(q: dict) -> None:
    """widget_query: 't:<index>' — vazifani almashtiradi, yangi holatni javobda qaytaradi."""
    from .callbacks import toggle_task_core

    qid = q.get("id")

    def answer(data: str = "") -> None:
        params = {"widget_query_id": qid}
        if data:
            params["data"] = data
        telegram("answerWidgetQuery", params)

    try:
        data = str(q.get("data") or "")
        mid = q.get("message_id")
        chat_id = (q.get("chat") or {}).get("id")
        if not data.startswith("t:") or not mid or not chat_id:
            answer()
            return
        index = int(data[2:])
        plan = db.one(
            "SELECT * FROM plans WHERE channel_id = :c AND message_id = :m AND status = 'active' "
            "ORDER BY id DESC LIMIT 1", {"c": str(chat_id), "m": int(mid)})
        if not plan:
            answer()
            return
        # Faqat o'z rejasi: so'rovchi shu chat egasi bo'lishi shart (shaxsiy chat).
        if int((q.get("from") or {}).get("id") or 0) != int(chat_id):
            answer()
            return
        groups = toggle_task_core(int(plan["id"]), index)[0]
        answer(statuses(groups) if groups else "")
        if groups:
            push_state(chat_id, int(mid), groups)
    except Exception:  # noqa: BLE001
        logger.exception("WIDGET_QUERY_ERROR")
        answer()

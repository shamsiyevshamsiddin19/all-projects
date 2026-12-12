"""Desert xaritasi va USB orqali vizual kuzatuv."""

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import time
from uuid import uuid4

import cv2
import numpy as np

from capture import HEIGHT, WIDTH, Screen, usb_device
from tracking import Tracker

ROOT = Path(__file__).resolve().parent
DEFAULT_MAP = ROOT / "png" / "De_Dust2 Map Locations.jpeg"
WINDOW = "Desert"
CALIBRATION = "Kalibrlash"
WHITE = (239, 239, 239)
BLUE = (255, 100, 28)
FONT = cv2.FONT_HERSHEY_SIMPLEX


def read_map(path):
    data = path.read_bytes()
    picture = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if picture is None:
        raise ValueError("Xarita rasmini ochib bo‘lmadi.")
    fingerprint = hashlib.sha256(data).hexdigest()[:16]
    return picture, fingerprint


def put(image, message, position):
    cv2.putText(image, message, position, FONT, 0.55, WHITE, 1, cv2.LINE_AA)


def show_map(picture, position, status):
    canvas = cv2.copyMakeBorder(
        picture, 0, 35, 0, 0, cv2.BORDER_CONSTANT, value=(20, 20, 20),
    )
    if position is not None:
        cv2.circle(canvas, tuple(np.rint(position).astype(int)), 7, BLUE, -1, cv2.LINE_AA)
    put(canvas, status, (12, picture.shape[0] + 23))
    cv2.imshow(WINDOW, canvas)


def window_open(name):
    try:
        return cv2.getWindowProperty(name, cv2.WND_PROP_VISIBLE) > 0
    except cv2.error:
        return False


def load_references(tracker, folder):
    for path in sorted(folder.glob("*.json")):
        try:
            points = json.loads(path.read_text(encoding="utf-8"))
            frame = cv2.imread(str(path.with_suffix(".png")), cv2.IMREAD_GRAYSCALE)
            if frame is None or frame.shape != (HEIGHT, WIDTH):
                raise ValueError("Tayanch kadr yo‘q yoki o‘lchami mos kelmadi.")
            tracker.add(
                frame, points["screen"], points["map"],
                wall=points.get("wall", False), approximate=points.get("approximate", False),
                exclude=points.get("exclude"),
            )
        except (OSError, ValueError, KeyError, TypeError, cv2.error) as error:
            print(f"{path.name}: {error}")


def calibrate(frame, picture, tracker, folder, wall):
    """Devor yoki pol uchun ekran va xaritadagi tayanch nuqtalarni oladi."""
    frame_width = 710
    frame_height = round(HEIGHT * frame_width / WIDTH)
    map_height, map_width = picture.shape[:2]
    display_scale = min(420 / map_width, 500 / map_height)
    display_width = round(map_width * display_scale)
    display_height = round(map_height * display_scale)
    frame_display = cv2.cvtColor(
        cv2.resize(frame, (frame_width, frame_height)), cv2.COLOR_GRAY2BGR,
    )
    map_display = cv2.resize(picture, (display_width, display_height))
    screen_clicks, map_clicks = [], []
    top = 35
    offset = frame_width + 12
    bottom = top + max(display_height, frame_height)

    def click(event, x, y, _flags, _data):
        if event != cv2.EVENT_LBUTTONDOWN:
            return
        if x < frame_width and top <= y < top + frame_height:
            if (wall and len(screen_clicks) < 4) or (not wall and len(screen_clicks) == len(map_clicks)):
                screen_clicks.append((x, y - top))
        elif offset <= x < offset + display_width and top <= y < top + display_height:
            if (wall and len(screen_clicks) == 4 and len(map_clicks) < 2) or (
                not wall and len(screen_clicks) > len(map_clicks)
            ):
                map_clicks.append((x - offset, y - top))

    cv2.namedWindow(CALIBRATION, cv2.WINDOW_AUTOSIZE | cv2.WINDOW_GUI_NORMAL)
    cv2.setMouseCallback(CALIBRATION, click)
    try:
        while True:
            display = np.full((bottom + 50, offset + display_width, 3), 23, np.uint8)
            display[top:top + frame_height, :frame_width] = frame_display
            display[top:top + display_height, offset:] = map_display
            put(display, "1. Telefon ekrani", (12, 24))
            put(display, "2. Xarita", (offset, 24))
            for clicks, shift in ((screen_clicks, 0), (map_clicks, offset)):
                for index, (x, y) in enumerate(clicks, 1):
                    point = (x + shift, y + top)
                    cv2.circle(display, point, 5, BLUE, -1, cv2.LINE_AA)
                    put(display, str(index), (point[0] + 7, point[1] - 4))
            if wall:
                wall_steps = ("chap past", "o'ng past", "o'ng tepa", "chap tepa")
                if len(screen_clicks) < 4:
                    target = "Ekranda " + wall_steps[len(screen_clicks)]
                elif len(map_clicks) < 2:
                    target = "Xaritada " + wall_steps[len(map_clicks)]
                else:
                    target = "Devor tayyor"
                ready = len(screen_clicks) == 4 and len(map_clicks) == 2
            else:
                target = "Ekrandagi pol nuqtasi" if len(screen_clicks) == len(map_clicks) else "Xaritadagi mos nuqta"
                ready = len(map_clicks) >= 4 and len(map_clicks) == len(screen_clicks)
            put(display, f"{target}   |   Enter: saqlash   U: qaytarish   Esc: chiqish", (12, bottom + 29))
            cv2.imshow(CALIBRATION, display)
            key = cv2.waitKey(30) & 255
            if key == 27 or not window_open(CALIBRATION):
                return False
            if key in (8, 127, ord("u")):
                if wall:
                    if map_clicks:
                        map_clicks.pop()
                    elif screen_clicks:
                        screen_clicks.pop()
                elif len(screen_clicks) > len(map_clicks):
                    screen_clicks.pop()
                elif map_clicks:
                    screen_clicks.pop()
                    map_clicks.pop()
            if key in (10, 13) and ready:
                points = {
                    "wall": wall,
                    "screen": [(x * WIDTH / frame_width, y * HEIGHT / frame_height) for x, y in screen_clicks],
                    "map": [(x * map_width / display_width, y * map_height / display_height) for x, y in map_clicks],
                }
                try:
                    tracker.add(
                frame, points["screen"], points["map"],
                wall=points.get("wall", False), approximate=points.get("approximate", False),
                exclude=points.get("exclude"),
            )
                except (ValueError, cv2.error) as error:
                    print(error, flush=True)
                    cv2.setWindowTitle(CALIBRATION, f"Kalibrlash — {error}")
                    continue

                try:
                    folder.mkdir(parents=True, exist_ok=True)
                    path = folder / uuid4().hex
                    if not cv2.imwrite(str(path.with_suffix(".png")), frame):
                        raise OSError("Tayanch kadrni yozib bo‘lmadi.")
                    temporary = path.with_suffix(".tmp")
                    temporary.write_text(json.dumps(points, indent=2), encoding="utf-8")
                    temporary.replace(path.with_suffix(".json"))
                except (OSError, cv2.error):
                    tracker.references.pop()
                    raise
                return True
    finally:
        if window_open(CALIBRATION):
            cv2.destroyWindow(CALIBRATION)


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--map", type=Path, default=DEFAULT_MAP, help="xarita rasmi")
    parser.add_argument("--fov", type=float, default=90.0, help="kameraning gorizontal ko‘rish burchagi")
    args = parser.parse_args()
    for executable in ("adb", "ffmpeg"):
        if shutil.which(executable) is None:
            raise ValueError(f"{executable} o‘rnatilmagan.")
    if not 35 <= args.fov <= 145:
        raise ValueError("Gorizontal FOV 35° va 145° orasida bo‘lishi kerak.")

    cv2.setNumThreads(2)
    picture, fingerprint = read_map(args.map)
    tracker = Tracker(args.fov, picture.shape)
    references = ROOT / "kalibrlash" / f"{fingerprint}-{args.fov:g}"
    load_references(tracker, references)
    cv2.namedWindow(WINDOW, cv2.WINDOW_AUTOSIZE | cv2.WINDOW_GUI_NORMAL)

    with Screen(usb_device()) as screen:
        last_frame = 0.0
        last_draw = None
        position = None
        last_measurement = 0.0
        while True:
            latest = screen.latest
            fresh = latest is not None and time.monotonic() - latest[0] < 1.0
            if not fresh:
                position = None
                status = "USB video kutilmoqda"
            elif not tracker.references:
                status = "C: devor   P: pol"
            else:
                timestamp, frame = latest
                if timestamp > last_frame:
                    last_frame = timestamp
                    measured = tracker.locate(frame)
                    if measured is not None:
                        if position is None or timestamp - last_measurement > 0.25:
                            position = measured
                        elif np.linalg.norm(measured - position) > 1.1:
                            position = 0.32 * position + 0.68 * measured
                        last_measurement = timestamp
                measurement_age = timestamp - last_measurement
                if position is None or measurement_age > 0.75:
                    position = None
                    status = "Joy aniqlanmadi   C: devor   P: pol"
                elif measurement_age > 0:
                    status = "Oxirgi joy   C: devor   P: pol"
                elif tracker.last_approximate:
                    status = "Joy taxminiy   C: devor   P: pol"
                else:
                    status = "C: devor   P: pol"

            dot = tuple(np.rint(position).astype(int)) if position is not None else None
            if (dot, status) != last_draw:
                show_map(picture, position, status)
                last_draw = (dot, status)
            key = cv2.waitKey(15) & 255
            if key in (27, ord("q")) or not window_open(WINDOW):
                break
            if key in (ord("c"), ord("C"), ord("p"), ord("P")) and fresh:
                if calibrate(latest[1], picture, tracker, references, wall=key in (ord("c"), ord("C"))):
                    print(f"Tayanch saqlandi. Jami: {len(tracker.references)}", flush=True)
                last_frame = 0.0
                position = None
                last_draw = None


if __name__ == "__main__":
    try:
        run()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, cv2.error) as error:
        raise SystemExit(f"Xato: {error}") from None
    except KeyboardInterrupt:
        pass
    finally:
        cv2.destroyAllWindows()

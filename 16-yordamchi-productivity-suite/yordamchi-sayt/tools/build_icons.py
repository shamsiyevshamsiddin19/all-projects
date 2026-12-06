#!/usr/bin/env python3
"""Yordamchi ilovalari (Desktop, Web, Favicon, Android) uchun aniq qirrali,
sifatli fon va soyali `sh` ikonkalarini supersampling bilan yasaydi."""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SAYT = ROOT / "yordamchi-sayt"
DESK = ROOT / "yordamchi-app"
MOB = ROOT / "yordamchi-mobile"
SH_SRC = Path("/home/shamsiddin/Pictures/sh-logo/png-oq/sh-1024.png")


def _lerp(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )


def _create_badge_surface(size: int) -> Image.Image:
    """Chuqur to'q ko'k-zumrad gradientli va yumshoq yorug'likli asosiy fon."""
    base = Image.new("RGBA", (size, size), (0, 0, 0, 255))
    top_left = (28, 40, 56)      # #1C2838
    mid = (16, 24, 34)           # #101822
    bot_right = (11, 16, 24)     # #0B1018

    # Diagonal gradient ustunlik bilan chiziq-chiziq emas, silliq chiziladi
    grad = Image.new("RGB", (size, size))
    px = grad.load()
    denom = float((size - 1) * 2)
    for y in range(size):
        for x in range(size):
            t = (x + y) / denom
            if t < 0.55:
                px[x, y] = _lerp(top_left, mid, t / 0.55)
            else:
                px[x, y] = _lerp(mid, bot_right, (t - 0.55) / 0.45)

    base.paste(grad.convert("RGBA"), (0, 0))

    # Yordamchi brend rangi (#2CBB5D) — yuqori o'ng va markaz ortidan mayin nur
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse(
        [int(size * 0.14), int(size * 0.14), int(size * 0.88), int(size * 0.88)],
        fill=(44, 187, 93, 62),
    )
    gd.ellipse(
        [int(size * 0.45), int(-size * 0.10), int(size * 1.15), int(size * 0.65)],
        fill=(20, 184, 166, 48),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=int(size * 0.15)))
    base = Image.alpha_composite(base, glow)

    # Yuqori chetdan mayin oyna porlashi (qirralar qorada ham aniq ajralishi uchun)
    sheen = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.ellipse(
        [int(-size * 0.1), int(-size * 0.35), int(size * 1.1), int(size * 0.42)],
        fill=(255, 255, 255, 22),
    )
    sheen = sheen.filter(ImageFilter.GaussianBlur(radius=int(size * 0.08)))
    return Image.alpha_composite(base, sheen)


def _trim_and_fit_sh(sh_img: Image.Image, target_box: int) -> Image.Image:
    """`sh` logoni shaffof bo'shliqdan tozalab, kerakli o'lchamga optik markazlaydi."""
    bbox = sh_img.getbbox()
    cropped = sh_img.crop(bbox) if bbox else sh_img
    cw, ch = cropped.size
    scale = target_box / float(max(cw, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    return cropped.resize((nw, nh), Image.Resampling.LANCZOS)


def build_squircle_icon(canvas_size: int = 1024) -> Image.Image:
    """Taskbar, menyu, favicon va ilova yorlig'i uchun shaffof qirrali squircle ikonka."""
    ss = canvas_size * 2  # 2x supersampling
    pad = int(ss * 0.055)
    box = ss - 2 * pad
    radius = int(box * 0.235)

    out = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))

    # 1. Tashqi yumshoq soya (och fonda ham hajmli ko'rinishi uchun)
    shadow = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    shd = ImageDraw.Draw(shadow)
    shd.rounded_rectangle(
        [pad, pad + int(ss * 0.012), ss - pad, ss - pad + int(ss * 0.012)],
        radius=radius,
        fill=(4, 8, 14, 150),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=int(ss * 0.022)))
    out = Image.alpha_composite(out, shadow)

    # 2. Gradient fon plitkasi + bitta silliq ichki qirra (double-ring siz)
    surf = _create_badge_surface(ss)
    rim = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    stroke_w = max(4, int(ss * 0.004))
    rd.rounded_rectangle(
        [pad, pad, ss - pad, ss - pad],
        radius=radius,
        outline=(225, 244, 236, 95),
        width=stroke_w * 2,
    )
    # Pastki qirrani biroz yumshatib, tepa chetga yorug' aks beramiz
    rim_fade = Image.new("L", (ss, ss), 130)
    rf = ImageDraw.Draw(rim_fade)
    for y in range(pad, ss - pad):
        ratio = (y - pad) / float(max(1, box))
        alpha_val = int(230 * (1.0 - 0.55 * ratio))
        rf.line([(pad, y), (ss - pad, y)], fill=alpha_val)
    rim_a = ImageChops.multiply(rim.getchannel("A"), rim_fade)
    rim.putalpha(rim_a)
    surf = Image.alpha_composite(surf, rim)

    mask = Image.new("L", (ss, ss), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([pad, pad, ss - pad, ss - pad], radius=radius, fill=255)
    tile = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    tile.paste(surf, (0, 0), mask)
    out = Image.alpha_composite(out, tile)

    # 4. Markazlashtirilgan `sh` logosi + yumshoq soyasi
    sh_raw = Image.open(SH_SRC).convert("RGBA")
    mark = _trim_and_fit_sh(sh_raw, int(box * 0.60))
    mx = (ss - mark.width) // 2
    my = (ss - mark.height) // 2 - int(box * 0.01)

    mark_alpha = mark.getchannel("A")
    drop = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    drop_solid = Image.new("RGBA", mark.size, (5, 10, 16, 170))
    drop.paste(drop_solid, (mx, my + int(ss * 0.012)), mark_alpha)
    drop = drop.filter(ImageFilter.GaussianBlur(radius=int(ss * 0.014)))
    out = Image.alpha_composite(out, drop)

    fg_layer = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    fg_layer.paste(mark, (mx, my), mark)
    out = Image.alpha_composite(out, fg_layer)

    return out.resize((canvas_size, canvas_size), Image.Resampling.LANCZOS)


def build_fullbleed_icon(canvas_size: int = 512) -> Image.Image:
    """iOS apple-touch-icon va Android adaptive background/fallback uchun to'liq kvadrat."""
    ss = canvas_size * 2
    surf = _create_badge_surface(ss)
    sh_raw = Image.open(SH_SRC).convert("RGBA")
    mark = _trim_and_fit_sh(sh_raw, int(ss * 0.56))
    mx = (ss - mark.width) // 2
    my = (ss - mark.height) // 2
    surf.paste(mark, (mx, my), mark)
    return surf.resize((canvas_size, canvas_size), Image.Resampling.LANCZOS)


def build_adaptive_foreground(canvas_size: int = 1024) -> Image.Image:
    """Android Adaptive Icon safe-zone ichida joylashgan `sh` + zumrad nur."""
    ss = canvas_size * 2
    fg = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    glow = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse(
        [int(ss * 0.22), int(ss * 0.22), int(ss * 0.78), int(ss * 0.78)],
        fill=(44, 187, 93, 72),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=int(ss * 0.12)))
    fg = Image.alpha_composite(fg, glow)

    sh_raw = Image.open(SH_SRC).convert("RGBA")
    mark = _trim_and_fit_sh(sh_raw, int(ss * 0.46))
    mx = (ss - mark.width) // 2
    my = (ss - mark.height) // 2
    fg.paste(mark, (mx, my), mark)
    return fg.resize((canvas_size, canvas_size), Image.Resampling.LANCZOS)


def main() -> None:
    if not SH_SRC.is_file():
        raise FileNotFoundError(f"Asl logo topilmadi: {SH_SRC}")

    squircle_1024 = build_squircle_icon(1024)
    squircle_512 = squircle_1024.resize((512, 512), Image.Resampling.LANCZOS)
    squircle_192 = squircle_1024.resize((192, 192), Image.Resampling.LANCZOS)
    fullbleed_180 = build_fullbleed_icon(180)
    adaptive_fg = build_adaptive_foreground(1024)
    adaptive_bg = _create_badge_surface(1024)

    # 1. Sayt ikonkalarini yangilash
    (SAYT / "assets/icons").mkdir(parents=True, exist_ok=True)
    squircle_512.save(SAYT / "assets/icons/custom-app-icon-512.png")
    squircle_192.save(SAYT / "assets/icons/custom-app-icon-192.png")
    squircle_192.save(SAYT / "assets/icons/app-icon.png")
    fullbleed_180.save(SAYT / "assets/icons/apple-touch-icon.png")

    ico_sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    squircle_512.save(SAYT / "favicon.ico", format="ICO", sizes=[(64, 64), (48, 48), (32, 32), (16, 16)])
    squircle_512.save(SAYT / "assets/icons/favicon.ico", format="ICO", sizes=[(64, 64), (48, 48), (32, 32), (16, 16)])

    # 2. Desktop Electron ikonkalarini yangilash
    (DESK / "assets/icons").mkdir(parents=True, exist_ok=True)
    squircle_512.save(DESK / "assets/icons/app-icon.png")
    squircle_512.save(DESK / "assets/icons/app-icon.ico", format="ICO", sizes=ico_sizes)

    # 3. Mobil Flutter ikonkalarini yangilash
    (MOB / "assets/icon").mkdir(parents=True, exist_ok=True)
    squircle_1024.save(MOB / "assets/icon/app-icon.png")
    adaptive_fg.save(MOB / "assets/icon/app-icon-fg.png")
    adaptive_bg.save(MOB / "assets/icon/app-icon-bg.png")

    print("Barcha Yordamchi ikonkalar muvaffaqiyatli yaratildi.")


if __name__ == "__main__":
    main()

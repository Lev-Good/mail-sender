"""Generate the Dor Yotze app icon set from design/app-icon-source.webp.

The source artwork has a white background around a navy/gold rounded square.
This script finds the emblem, crops it, cuts transparent rounded corners and
writes PNG sizes plus the multi-resolution Windows app.ico.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "design" / "app-icon-source.webp"
WEB_ASSETS = ROOT / "web" / "assets"
APP_DIR = ROOT / "src" / "MailSender.Desktop"
DOC_ASSETS = ROOT / "docs" / "assets"

SIZES = [16, 24, 32, 48, 64, 128, 180, 192, 256, 512]
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]


def rounded_icon(src: Image.Image) -> Image.Image:
    rgb = src.convert("RGB")
    px = rgb.load()
    w, h = rgb.size
    xs, ys = [], []
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            # Navy emblem pixels are clearly dark; the white page and soft shadow are not.
            if r < 90 and g < 100 and b < 130:
                xs.append(x)
                ys.append(y)
    left, top, right, bottom = min(xs), min(ys), max(xs) + 1, max(ys) + 1
    emblem = rgb.crop((left, top, right, bottom))
    # Make the emblem square without stretching: pad the shorter side evenly.
    side = max(emblem.size)
    square = Image.new("RGB", (side, side), (255, 255, 255))
    square.paste(emblem, ((side - emblem.width) // 2, (side - emblem.height) // 2))
    # Scale to a supersampled canvas so the rounded mask is smooth.
    ss = 4
    big = square.resize((1024 * ss, 1024 * ss), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", big.size, 0)
    radius = int(235 * ss)  # ~23% of the side, matching the artwork's inner rounded frame
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big.size[0] - 1, big.size[1] - 1), radius=radius, fill=255)
    big.putalpha(mask)
    return big.resize((1024, 1024), Image.LANCZOS)


def main() -> None:
    icon = rounded_icon(Image.open(SRC))
    for d in (WEB_ASSETS, APP_DIR, DOC_ASSETS):
        d.mkdir(parents=True, exist_ok=True)
    # Canonical 1024 master for documentation.
    icon.save(DOC_ASSETS / "app-icon-1024.png", optimize=True)
    for size in SIZES:
        resized = icon.resize((size, size), Image.LANCZOS)
        if size in (256, 512, 192, 180, 64):
            resized.save(WEB_ASSETS / f"app-{size}.png", optimize=True)
        if size == 256:
            resized.save(APP_DIR / "app-256.png", optimize=True)
    # Windows icon: PNG-compressed 256px entry plus small classic sizes.
    ico_images = [icon.resize((s, s), Image.LANCZOS) for s in sorted(ICO_SIZES, reverse=True)]
    ico_images[0].save(
        APP_DIR / "app.ico",
        format="ICO",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=ico_images[1:],
    )
    # Installer artwork (NSIS requires .ico too).
    ico_images[0].save(ROOT / "scripts" / "installer-icon.ico", format="ICO", sizes=[(s, s) for s in ICO_SIZES], append_images=ico_images[1:])
    print("Icon set generated:", ", ".join(str(s) for s in SIZES))


if __name__ == "__main__":
    main()

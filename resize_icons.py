"""Resize the master icon (src/assets/icon.png) to 16/48/128 px.

Paths are resolved relative to this file so the script works from any
working directory on any OS (no hardcoded absolute paths).
"""
from pathlib import Path

from PIL import Image

ASSETS = Path(__file__).resolve().parent / "src" / "assets"


def resize_icon():
    source = ASSETS / "icon.png"
    if not source.exists():
        print(f"Error: {source} not found")
        return

    try:
        img = Image.open(source)
        for size in (16, 48, 128):
            resized = img.resize((size, size), Image.Resampling.LANCZOS)
            output = ASSETS / f"icon-{size}.png"
            resized.save(output)
            print(f"Created {output}")
    except Exception as e:
        print(f"Failed: {e}")


if __name__ == "__main__":
    resize_icon()

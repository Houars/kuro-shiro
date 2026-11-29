"""Build the public web catalog and preview sprites from the release artwork."""

import hashlib
import io
import json
import zipfile

import numpy as np
from PIL import Image

from generate import ROOT, atomic_write, bounds, drawable_path


def save_webp(path, image):
    output = io.BytesIO()
    image.save(output, format="WEBP", lossless=True, method=4)
    atomic_write(path, output.getvalue())


def build():
    docs = ROOT / "docs"
    output = ROOT / "build/iconpacks/public"
    assets = docs / "assets"
    entries = []
    with zipfile.ZipFile(ROOT / "art/icons.zip") as archive:
        rows = json.loads(archive.read("apps.json"))
        for row in sorted(rows, key=lambda entry: (entry["label"].casefold(), entry["package"])):
            package = row["package"]
            stem = hashlib.sha256(package.encode()).hexdigest()[:12]
            drawable = "ic_" + hashlib.sha256(f"package:{package}".encode()).hexdigest()[:20]
            entries.append([row["label"], package, stem])
            with Image.open(io.BytesIO(archive.read(f"glyphs/{package}.png"))) as image:
                mask = image.convert("L")
                mask = mask.crop(bounds(np.asarray(mask, dtype=np.float32) / 255))
                mask.thumbnail((120, 120), Image.Resampling.LANCZOS)
                glyph = Image.new("RGBA", mask.size, "white")
                glyph.putalpha(mask)
                target = assets / "icons" / f"{stem}.webp"
                unchanged = False
                if target.is_file():
                    with Image.open(target) as previous:
                        unchanged = (previous.size == mask.size
                                     and previous.getchannel("A").tobytes() == mask.tobytes())
                if not unchanged:
                    save_webp(target, glyph)

            sprite = Image.new("RGBA", (160, 80))
            for index, edition in enumerate(("kuro-noisy", "shiro-noisy")):
                with Image.open(drawable_path(output, edition, drawable)) as tile:
                    sprite.paste(tile.resize((80, 80), Image.Resampling.LANCZOS), (80 * index, 0))
            save_webp(assets / "noisy" / f"{stem}.webp", sprite)

        for name in ("licenses/artwork.json", "licenses/notice.txt"):
            atomic_write(docs / name, archive.read(name))

    if len({entry[2] for entry in entries}) != len(entries):
        raise ValueError("duplicate public icon id")
    catalog = "[\n" + ",\n".join(json.dumps(row, ensure_ascii=False) for row in entries) + "\n]\n"
    atomic_write(assets / "catalog.json", catalog.encode())
    print(f"Published preview assets for {len(entries)} packages.")


if __name__ == "__main__":
    build()

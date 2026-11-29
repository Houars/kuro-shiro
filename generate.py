"""Render the public packs or add icons from a local launcher export."""

import argparse
import hashlib
import io
import json
import os
import tempfile
import zipfile
from contextlib import nullcontext
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
SIZE = 512
LOGO_RATIO = 0.38
CORNER_RADIUS = 0.24
PALETTES = {
    "shiro": ("#F2EFF4", "#111111"),
    "kuro": ("#000000", "#F2EFF4"),
}
PACKS = (*PALETTES, *(f"{name}-noisy" for name in PALETTES))
GRAIN_REVISION = 2


def normalize_component(component):
    package, activity = component.split("/", 1)
    if activity.startswith("."):
        activity = package + activity
    return f"{package}/{activity}"


def export_entries(archive):
    entries = {}
    for entry in json.loads(archive.read("apps.json")):
        component = normalize_component(f"{entry['package']}/{entry['activity']}")
        entries.setdefault(component, entry)
    if not entries:
        raise ValueError("No launcher entries in export")
    return entries


def atomic_write(path, data):
    """Replace a file only when its contents change."""
    if path.is_file() and path.read_bytes() == data:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(data)
            stream.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def png_bytes(image):
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def read_image(archive, path):
    try:
        with archive.open(path) as stream:
            return Image.open(stream).convert("RGBA")
    except KeyError:
        return None


def alpha_mask(image):
    return np.asarray(image.getchannel("A"), dtype=np.float32) / 255


def bounds(mask):
    y, x = np.where(mask > 0.15)
    if len(x) <= 20 or x.max() - x.min() <= 5 or y.max() - y.min() <= 5:
        return None
    return x.min(), y.min(), x.max() + 1, y.max() + 1


def separate_color(rgb, alpha, box):
    left, top, right, bottom = box
    width, height = right - left, bottom - top
    samples = []
    for y, x in ((.19, .19), (.19, .81), (.81, .19), (.81, .81),
                 (.12, .5), (.88, .5), (.5, .12), (.5, .88)):
        yy, xx = top + int(y * height), left + int(x * width)
        radius = max(1, min(height, width) // 24)
        region = np.s_[yy-radius:yy+radius+1, xx-radius:xx+radius+1]
        samples.extend(rgb[region][alpha[region] > .85])
    if not samples:
        return None
    background = np.median(samples, axis=0)
    distance = np.sqrt(np.mean((rgb - background) ** 2, axis=2))
    opaque = alpha > .85
    if not opaque.any() or np.mean(distance[opaque] < .10) < .37:
        return None
    mask = np.clip((distance - .10) / .20, 0, 1) * alpha
    fraction = np.count_nonzero(mask > .15) / (width * height)
    if .012 < fraction < .62 and bounds(mask) is not None:
        return mask
    return None


def infer(image):
    rgba = np.asarray(image, dtype=np.float32) / 255
    alpha = rgba[:, :, 3]
    box = bounds(alpha)
    if box is None:
        return None, None
    left, top, right, bottom = box
    coverage = np.mean(alpha > .15)
    density = np.mean(alpha[top:bottom, left:right] > .15)
    if density > .60 or coverage > .56:
        contrast = separate_color(rgba[:, :, :3], alpha, box)
        if contrast is not None:
            return contrast, "color-separation"
    if coverage < .93 and density < .75:
        return alpha, "alpha"
    return None, None


def find_override(component, directory):
    package = component.split("/", 1)[0]
    digest = hashlib.sha256(component.encode()).hexdigest()[:12]
    for name in (f"{package}_{digest}.png", f"{package}.png"):
        path = directory / name
        if path.is_file():
            data = path.read_bytes()
            return path, data, hashlib.sha256(data).hexdigest()
    return None, None, None


def choose_mask(archive, entry, override_path, override_data):
    if override_data is not None:
        with Image.open(io.BytesIO(override_data)) as image:
            mask = alpha_mask(image.convert("RGBA"))
        if bounds(mask) is None or np.mean(mask > .15) > .9:
            raise ValueError(f"Invalid transparent glyph override: {override_path}")
        return mask, "override"
    key = entry["key"]
    mono = read_image(archive, f"{key}/mono.png")
    if mono is not None:
        mask = alpha_mask(mono)
        if bounds(mask) is not None and np.mean(mask > .15) < .88:
            return mask, "native-monochrome"
    for kind in ("foreground", "full"):
        image = read_image(archive, f"{key}/{kind}.png")
        if image is not None:
            mask, method = infer(image)
            if mask is not None:
                return mask, f"{kind}-{method}"
    return None, "monogram"


def compose(mask, label, background, foreground, ratio, radius):
    scaled = 2 * SIZE
    tile = Image.new("RGBA", (scaled, scaled))
    ImageDraw.Draw(tile).rounded_rectangle(
        (0, 0, scaled - 1, scaled - 1), radius=round(scaled * radius), fill=background
    )
    tile = tile.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    if mask is None:
        letter = next((char.upper() for char in label if char.isascii() and char.isalnum()), "?")
        glyph = Image.new("L", (256, 256))
        ImageDraw.Draw(glyph).text((8, 8), letter, fill=255, font=ImageFont.load_default(175))
        glyph = glyph.crop(glyph.getbbox())
    else:
        glyph = Image.fromarray(np.uint8(np.clip(mask, 0, 1) * 255)).crop(bounds(mask))
    scale = round(SIZE * ratio) / max(glyph.size)
    glyph = glyph.resize(tuple(max(1, round(dimension * scale)) for dimension in glyph.size),
                         Image.Resampling.LANCZOS)
    layer = Image.new("RGBA", glyph.size, foreground)
    layer.putalpha(glyph)
    tile.alpha_composite(layer, ((SIZE - glyph.width) // 2, (SIZE - glyph.height) // 2))
    return tile


def add_grain(tile, background, foreground, identity):
    """Give each tile its own repeatable emulsion, leaving glyph edges intact."""
    seed = int.from_bytes(hashlib.sha256(identity.encode()).digest()[:8], "big")
    rng = np.random.default_rng(seed)
    # Sample one field per icon at a resolution that retains grain on the launcher.
    # Keeping the samples at a fixed size also avoids shipping subpixel noise.
    resolution = 128

    def field(size):
        samples = rng.integers(0, 256, (size, size), dtype=np.uint8)
        return np.asarray(Image.fromarray(samples).resize((resolution, resolution), Image.Resampling.BILINEAR),
                          dtype=np.float32) / 255

    pixels = np.array(tile)
    base = int(background[1:3], 16)
    contrast = abs(int(foreground[1:3], 16) - base)
    uncovered = 1 - np.clip(np.abs(pixels[:, :, 0].astype(np.float32) - base) / contrast, 0, 1)
    variation = np.uint8(np.rint(np.maximum(0, (field(69) * .72 + field(resolution) * .28) - .18) * 26))
    variation = np.asarray(Image.fromarray(variation).resize(tile.size, Image.Resampling.NEAREST), dtype=np.int16)
    if base > 128:
        variation = -variation
    rgb = pixels[:, :, :3]
    rgb[:] = np.clip(rgb.astype(np.int16) + np.rint(variation * uncovered)[:, :, None], 0, 255)
    rgb[pixels[:, :, 3] == 0] = 0
    return Image.fromarray(pixels)


def drawable_path(output, module, drawable):
    return output / module / "res/drawable-nodpi" / f"{drawable}.png"


def save_noisy(output, edition, drawable, tile):
    target = drawable_path(output, f"{edition}-noisy", drawable)
    atomic_write(target, png_bytes(add_grain(tile, *PALETTES[edition], drawable)))


def backfill_noisy(output, drawable, revision):
    for edition in PALETTES:
        if (revision == GRAIN_REVISION
                and drawable_path(output, f"{edition}-noisy", drawable).is_file()):
            continue
        with Image.open(drawable_path(output, edition, drawable)) as tile:
            save_noisy(output, edition, drawable, tile.convert("RGBA"))


def render_icon(output, drawable, label, mask, logo, radius):
    for edition, (background, foreground) in PALETTES.items():
        tile = compose(mask, label, background, foreground, logo, radius)
        atomic_write(drawable_path(output, edition, drawable), png_bytes(tile))
        save_noisy(output, edition, drawable, tile)


def xml_bytes(root):
    ET.indent(root, space="    ")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True) + b"\n"


def catalogs(report, backlog):
    appfilter = ET.Element("resources")
    catalog = ET.Element("resources")
    ET.SubElement(catalog, "version").text = "1"
    ET.SubElement(catalog, "category", title="All apps")
    mappings = {row["component"]: row["drawable"] for row in report}
    overrides = {row["component"] for row in report if row["source"] == "override"}
    for row in backlog:
        for component in row["components"]:
            if component not in overrides:
                mappings[component] = row["drawable"]
    for component, drawable in mappings.items():
        ET.SubElement(appfilter, "item", component=f"ComponentInfo{{{component}}}",
                      drawable=drawable)
    for row in (*report, *backlog):
        ET.SubElement(catalog, "item", drawable=row["drawable"])
    return xml_bytes(appfilter), xml_bytes(catalog)


def generate_backlog(archive, output, overrides, design, previous, refresh):
    """Prepare package artwork and keep known activity aliases together."""
    old_rows = {row["package"]: row for row in previous}
    rows, changed = [], []
    seen = set()
    for entry in json.loads(archive.read("apps.json")):
        package = entry["package"]
        if package in seen:
            raise ValueError(f"Duplicate backlog package: {package}")
        seen.add(package)
        components = entry["components"].copy()
        if not components:
            # Theme Park matches by package after checking the exact activity.
            components[f"{package}/*"] = "theme-park-package-match"
        if any(not component.startswith(package + "/") for component in components):
            raise ValueError(f"Invalid backlog launch component for {package}")
        drawable = "ic_" + hashlib.sha256(f"package:{package}".encode()).hexdigest()[:20]
        override_path, data, override_sha = (find_override(f"{package}/*", overrides)
                                             if overrides is not None else (None, None, None))
        original_mask = archive.read(f"glyphs/{package}.png")
        source_sha = hashlib.sha256(original_mask).hexdigest()
        row = {
            **entry,
            "components": components,
            "drawable": drawable,
            "source": "override" if data is not None else entry["source"],
            "review": data is None and entry["review"],
            "source_sha256": source_sha,
            "override_sha256": override_sha,
            "design": design,
            "grain_revision": GRAIN_REVISION,
        }
        rows.append(row)
        old = old_rows.get(package, {})
        if (not refresh
                and all(old.get(key) == row[key] for key in ("source_sha256", "override_sha256", "design"))
                and all(drawable_path(output, module, drawable).is_file() for module in PALETTES)):
            backfill_noisy(output, drawable, old.get("grain_revision"))
            continue
        encoded_mask = original_mask
        with Image.open(io.BytesIO(data if data is not None else original_mask)) as image:
            if data is not None:
                alpha = image.convert("RGBA").getchannel("A")
                encoded_mask = png_bytes(alpha)
                mask = np.asarray(alpha, dtype=np.float32) / 255
            else:
                mask = np.asarray(image.convert("L"), dtype=np.float32) / 255
        if bounds(mask) is None or np.mean(mask > .15) > .9:
            raise ValueError(f"Invalid backlog glyph: {override_path or package}")
        changed.append((drawable, row["label"], encoded_mask))
    return rows, changed


def preview(output, module, report):
    cols, cell_width, cell_height = (12 if len(report) > 200 else 8), 140, 128
    rows = (len(report) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_width, rows * cell_height), "#303030")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    for index, row in enumerate(report):
        x = index % cols * cell_width
        y = index // cols * cell_height
        with Image.open(drawable_path(output, module, row["drawable"])) as icon:
            icon = icon.resize((82, 82), Image.Resampling.LANCZOS)
            sheet.paste(icon, (x + 29, y + 5), icon)
        label = row["label"]
        if len(label) > 20:
            label = label[:17] + "..."
        draw.text((x + 70, y + 94), label, fill="white", font=font, anchor="mt")
        if row["review"]:
            draw.text((x + 70, y + 109), "REVIEW", fill="#FFD080", font=font, anchor="mt")
    return png_bytes(sheet)


def generate(export=None, overrides=ROOT / "overrides", *, refresh=False,
             logo=LOGO_RATIO, radius=CORNER_RADIUS):
    profile = "local" if export is not None else "public"
    output = ROOT / "build/iconpacks" / profile
    if export is None:
        overrides = None
    report_path = output / "icon-report.json"
    previous = (json.loads(report_path.read_text(encoding="utf-8"))
                if export is not None and report_path.exists() else [])
    existing = {row["component"]: row for row in previous}
    report, changed = [], []
    design = {"logo": logo, "radius": radius}
    with (zipfile.ZipFile(export) if export is not None else nullcontext()) as archive:
        entries = export_entries(archive) if archive is not None else {}
        for component in sorted(existing.keys() | entries.keys()):
            entry = entries.get(component)
            old = existing.get(component)
            drawable = "ic_" + hashlib.sha256(component.encode()).hexdigest()[:20]
            label = entry.get("label", entry["package"]) if entry is not None else old["label"]
            override_path, data, digest = find_override(component, overrides)
            has_pair = all(drawable_path(output, module, drawable).is_file() for module in PALETTES)
            if old and has_pair:
                preserve = old.get("override_sha256") == digest and not refresh
                if preserve and old.get("design", design) == design:
                    backfill_noisy(output, drawable, old.get("grain_revision"))
                    report.append({**old, "label": label, "grain_revision": GRAIN_REVISION})
                    continue
                if entry is None and data is None:
                    backfill_noisy(output, drawable, old.get("grain_revision"))
                    report.append({**old, "grain_revision": GRAIN_REVISION})
                    continue
            if entry is None and data is None:
                raise ValueError(f"Connect a device with {component} to restore its missing icon")
            mask, method = choose_mask(archive, entry, override_path, data)
            changed.append((drawable, label, mask))
            report.append({
                "component": component,
                "label": label,
                "drawable": drawable,
                "source": method,
                "review": method not in ("native-monochrome", "override"),
                "override_sha256": digest,
                "design": design,
                "grain_revision": GRAIN_REVISION,
            })
    backlog_file = ROOT / "art/icons.zip"
    backlog_report_path = output / "backlog-icon-report.json"
    previous_backlog = (json.loads(backlog_report_path.read_text(encoding="utf-8"))
                        if backlog_report_path.is_file() else [])
    backlog, backlog_changes, license_files = [], [], {}
    if backlog_file.is_file():
        with zipfile.ZipFile(backlog_file) as archive:
            backlog, backlog_changes = generate_backlog(
                archive, output, overrides, design, previous_backlog, refresh
            )
            license_files = {name: archive.read(name) for name in archive.namelist()
                             if Path(name).parent == Path("licenses") and not name.endswith("/")}
    appfilter, catalog = catalogs(report, backlog)
    for drawable, label, mask in changed:
        render_icon(output, drawable, label, mask, logo, radius)
    for drawable, label, encoded_mask in backlog_changes:
        with Image.open(io.BytesIO(encoded_mask)) as image:
            mask = np.asarray(image, dtype=np.float32) / 255
        render_icon(output, drawable, label, mask, logo, radius)
    for module in PACKS:
        main = output / module
        for directory in (main / "assets", main / "res/xml"):
            atomic_write(directory / "appfilter.xml", appfilter)
            atomic_write(directory / "drawable.xml", catalog)
        for name, data in license_files.items():
            atomic_write(main / "assets" / name, data)
        preview_path = output / f"{module}-preview.png"
        if export is not None and (changed or backlog_changes or report != previous
                                   or backlog != previous_backlog or not preview_path.is_file()):
            atomic_write(preview_path, preview(output, module, [*report, *backlog]))
    atomic_write(report_path, (json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode())
    if backlog or previous_backlog:
        atomic_write(backlog_report_path, (json.dumps(backlog, ensure_ascii=False, indent=2) + "\n").encode())
    print(f"{len(entries)} launchable activities; {len(report)} retained mappings; "
          f"{len(changed)} rendered; {sum(row['review'] for row in report)} inferred or unresolved; "
          f"{sum(row['source'] == 'monogram' for row in report)} monograms.")
    if backlog:
        print(f"{len(backlog)} backlog packages; {len(backlog_changes)} rendered; "
              f"{sum(row['review'] for row in backlog)} publisher conversions to review.")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", nargs="?", type=Path,
                        help="optional launcher export for local debug packs")
    parser.add_argument("--overrides", type=Path, default=ROOT / "overrides")
    parser.add_argument("--refresh", action="store_true", help="Regenerate available existing icons")
    parser.add_argument("--logo", type=float, default=LOGO_RATIO)
    parser.add_argument("--radius", type=float, default=CORNER_RADIUS)
    args = parser.parse_args()
    if not .1 <= args.logo <= .9 or not 0 <= args.radius <= .5:
        parser.error("Invalid logo or radius ratio")
    generate(args.export, args.overrides, refresh=args.refresh, logo=args.logo, radius=args.radius)

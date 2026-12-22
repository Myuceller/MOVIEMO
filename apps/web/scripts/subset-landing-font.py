#!/usr/bin/env python3
"""Regenerate the landing, workspace or wordmark font with fonttools[woff].

The source and license remain under public/fonts. Normal builds use the checked-in
output. Pass --workspace for the app and authentication or --wordmark for the logo.
Run after changing UI copy; absent glyphs fall back to the
complete Moviemo Sans family. The derived family is renamed for OFL compliance.
"""
import argparse
import hashlib
import io
import json
import re
from pathlib import Path
from fontTools import subset, version
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
variants = parser.add_mutually_exclusive_group()
variants.add_argument("--workspace", dest="variant", action="store_const", const="workspace")
variants.add_argument("--wordmark", dest="variant", action="store_const", const="wordmark")
variant = parser.parse_args().variant or "landing"
family = f"Moviemo {variant.title()}"
postscript = family.replace(" ", "")
# Only the shared shell, login and public feed need these characters at entry.
ENTRY_SOURCES = [
    "src/app/layout.tsx",
    "src/components/appearance/appearance-picker.tsx",
    "src/components/auth/login-screen.tsx",
    "src/components/profile/settings-session.tsx",
    "src/components/moviemo/workspace-shell.tsx",
    "src/components/moviemo/workspace-navigation.ts",
    "src/components/public/public-community.tsx",
    "src/components/ui/loading-indicator.tsx",
]
WORKSPACE_SOURCES = [
    *ENTRY_SOURCES,
    "src/components/analytics/analytics-preferences.tsx",
    "src/components/moviemo/workspace-skeleton.tsx",
    "src/components/moviemo/taste-hero.tsx",
    "src/components/moviemo/figure-bubbles.tsx",
    "src/components/moviemo/glass-figure.tsx",
    "src/components/moviemo/ui.tsx",
    "src/components/moviemo/recommendation-layout.tsx",
    "src/components/moviemo/recommendation-page.tsx",
    "src/components/moviemo/print-room-frame.tsx",
    "src/components/moviemo/print-room.tsx",
    "src/components/moviemo/collection-views.tsx",
    "src/components/moviemo/film-calendar.tsx",
    "src/components/moviemo/cloud-workspace.tsx",
]
LANDING_SOURCES = [
    "src/app/page.tsx",
    "src/app/layout.tsx",
    "src/components/public/public-layout.tsx",
    "src/components/public/scene-preview.tsx",
    "src/components/public/public-community.tsx",
    "src/components/ui/loading-indicator.tsx",
    "src/components/appearance/appearance-picker.tsx",
    "src/components/analytics/analytics-preferences.tsx",
]
raw = (ROOT / "public/fonts/PretendardVariable.woff2").read_bytes()
covered = set(TTFont(io.BytesIO(raw)).getBestCmap())
if variant == "workspace":
    # Print options come from the scene model. Avoid adding its sample reviews.
    label_source = "src/lib/scene-model.ts"
    labels = re.findall(r'\blabel:\s*"([^"]+)"', (ROOT / label_source).read_text())
    sources = [*WORKSPACE_SOURCES, label_source]
    text = "".join((ROOT / path).read_text() for path in WORKSPACE_SOURCES) + "".join(labels)
elif variant == "wordmark":
    # Film pages use the brand typeface only for the text logo.
    sources = ["src/components/public/public-layout.tsx"]
    text = "무비모"
    assert text in (ROOT / sources[0]).read_text()
else:
    sources = LANDING_SOURCES
    text = "".join((ROOT / path).read_text() for path in sources)
points = {ord(char) for char in text} & covered
if variant != "wordmark":
    points.update(set(range(32, 127)) & covered)
out = ROOT / "public/fonts" / variant
out.mkdir(parents=True, exist_ok=True)

def save_subset(prefix, points):
    font = TTFont(io.BytesIO(raw), recalcTimestamp=False)
    options = subset.Options()
    options.flavor = "woff2"
    # The workspace uses default shaping and tabular figures, no stylistic sets.
    if variant == "workspace":
        options.layout_features.append("tnum")
    else:
        options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.name_languages = ["*"]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=points)
    subsetter.subset(font)
    for name in font["name"].names:
        replacements = {1: family, 3: f"{postscript}-Subset-1", 4: family,
                        6: f"{postscript}-Regular", 16: family, 25: postscript}
        if name.nameID in replacements:
            name.string = replacements[name.nameID].encode(name.getEncoding())
    font.flavor = "woff2"
    buffer = io.BytesIO()
    font.save(buffer)
    data = buffer.getvalue()
    filename = f"{prefix}-{hashlib.sha256(data).hexdigest()[:12]}.woff2"
    (out / filename).write_bytes(data)
    saved = TTFont(io.BytesIO(data))
    assert points <= set(saved.getBestCmap())
    return {"file": filename, "bytes": len(data), "codepoints": len(points)}


def font_face(filename, extra_points=None):
    unicode_range = ""
    if extra_points:
        codes = ",".join(f"U+{point:X}" for point in sorted(extra_points))
        unicode_range = f" unicode-range:{codes};"
    return (
        f'@font-face {{ font-family:"{family}"; src:url("/fonts/{variant}/{filename}") format("woff2");'
        f' font-weight:100 900; font-style:normal; font-display:swap;{unicode_range} }}\n'
    )


entry_points = points
if variant == "workspace":
    shell = "".join((ROOT / path).read_text() for path in ENTRY_SOURCES)
    entry_points = (set(map(ord, shell)) | set(range(32, 127))) & covered

entry = save_subset(variant, entry_points)
filename = entry["file"]
files = {filename}
css = "/* Generated by scripts/subset-landing-font.py. OFL: /fonts/OFL.txt. */\n"
css += font_face(filename)
manifest = {"sourceSha256": hashlib.sha256(raw).hexdigest(), "fontToolsVersion": version,
            **entry, "sourceFiles": sources}

# A tab requests the remaining glyphs only when its content uses one of them.
extra_points = points - entry_points
if extra_points:
    extra = save_subset(f"{variant}-extra", extra_points)
    files.add(extra["file"])
    manifest["extra"] = extra
    css += font_face(extra["file"], extra_points)
(out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
(ROOT / f"src/app/{variant}-font.css").write_text(css)
if variant != "wordmark":
    (ROOT / f"src/lib/{variant}-font.ts").write_text(
        f'// Generated by scripts/subset-landing-font.py.\nexport const {variant}FontUrl = "/fonts/{variant}/{filename}";\n'
    )
for path in out.glob(f"{variant}-*.woff2"):
    if path.name not in files:
        path.unlink()
print(json.dumps(manifest))

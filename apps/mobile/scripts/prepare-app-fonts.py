#!/usr/bin/env python3
"""웹 본문 글꼴을 갱신한 뒤 fonttools[woff]==4.69.1로 실행한다."""

import shutil
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

MOBILE_ROOT = Path(__file__).resolve().parents[1]
WEB_FONTS = MOBILE_ROOT.parent / "web/public/fonts"
OUTPUT = MOBILE_ROOT / "assets/fonts"
WEIGHTS = {"Regular": 400, "SemiBold": 600, "Bold": 700, "ExtraBold": 800}


def set_static_font_names(font: TTFont, style: str, source_id: str) -> None:
    # Expo가 iOS에서 서로 다른 굵기를 등록할 때 PostScript 이름이 겹치면 안 된다.
    postscript_name = f"MoviemoSans-{style}"
    full_name = f"MoviemoSans {style}"
    # 구형 글꼴 메뉴의 Regular/Bold 묶음에서 SemiBold와 ExtraBold는 별도 패밀리로 표시한다.
    names = {
        1: full_name if style in {"SemiBold", "ExtraBold"} else "MoviemoSans",
        2: "Bold" if style == "Bold" else "Regular",
        3: f"{source_id};{postscript_name}",
        4: full_name,
        6: postscript_name,
        16: "MoviemoSans",
        17: style,
    }
    name_table = font["name"]
    name_table.removeNames(nameID=25)
    for name_id, value in names.items():
        name_table.removeNames(nameID=name_id)
        name_table.setName(value, name_id, 3, 1, 0x0409)

    # OS/2와 head의 스타일 연결 비트는 레거시 이름(name ID 2)과 일치해야 한다.
    if style == "Bold":
        font["OS/2"].fsSelection = (font["OS/2"].fsSelection & ~0x40) | 0x20
        font["head"].macStyle |= 1


def main() -> None:
    source = WEB_FONTS / "PretendardVariable.woff2"
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with TTFont(source, recalcTimestamp=False) as variable_font:
        if not all(code in variable_font.getBestCmap() for code in range(0xAC00, 0xD7A4)):
            raise ValueError("앱에는 한글 완성형 전체를 포함한 글꼴이 필요합니다.")
        for style, weight in WEIGHTS.items():
            font = instantiateVariableFont(variable_font, {"wght": weight})
            font.flavor = None
            set_static_font_names(font, style, source.stem)
            font.save(OUTPUT / f"MoviemoSans-{style}.ttf")
    shutil.copyfile(WEB_FONTS / "OFL.txt", OUTPUT / "OFL.txt")


if __name__ == "__main__":
    main()

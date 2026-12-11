#!/usr/bin/env python3
"""Bundle Marchkov-Lite for the Userscripts Safari extension."""

import argparse
import json
from pathlib import Path

from build import ROOT, SAFARI_LAUNCH_URL, SAFARI_VERSION


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(f"Marchkov-Lite-Safari-{SAFARI_VERSION}.user.js"))
    args = parser.parse_args()
    license_text = (ROOT / "vendor/qrcode-generator-LICENSE.txt").read_text(encoding="utf-8")
    boundary = json.loads((ROOT / "xinyanyuan-boundary.json").read_text(encoding="utf-8"))
    sources = ("query.js", "booking.js", "ride.js", "nearest-booking.js", "location.js",
               "vendor/qrcode-generator.js", "safari-app.js")
    lines = [
        "// ==UserScript==",
        "// @name         Marchkov-Lite Safari",
        "// @namespace    https://github.com/wearry01/marchkov-lite",
        f"// @version      {SAFARI_VERSION}",
        "// @description  北大班车取码与定位预约",
        "// @match        https://wproc.pku.edu.cn/v2/site/index*",
        "// @run-at       document-end",
        "// @inject-into  content",
        "// @noframes",
        "// @grant        none",
        "// ==/UserScript==",
        "",
        "(() => {",
        '"use strict";',
        f"/*\n{license_text}\n*/",
        f"// Campus outline {boundary['attribution']} · {boundary['license']}",
        f"const XINYANYUAN_BOUNDARY = {json.dumps(boundary['vertices'])};",
        f"const SAFARI_LAUNCH_URL = {json.dumps(SAFARI_LAUNCH_URL)};",
        *((ROOT / path).read_text(encoding="utf-8") for path in sources),
        "})();",
    ]
    args.output.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

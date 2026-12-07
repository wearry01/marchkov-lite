#!/usr/bin/env python3
"""Bundle the Marchkov-Lite app for import into Scriptable."""

import argparse
import json
from pathlib import Path

from build import ROOT, SCRIPTABLE_NAME


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(f"{SCRIPTABLE_NAME}.scriptable"))
    parser.add_argument("--javascript-output", type=Path, help="Also write a plain Scriptable .js file")
    args = parser.parse_args()
    campus_files = ["query.js", "booking.js", "ride.js", "nearest-booking.js", "scriptable-page.js"]
    campus = "\n".join((ROOT / path).read_text(encoding="utf-8") for path in campus_files)
    boundary = json.loads((ROOT / "xinyanyuan-boundary.json").read_text(encoding="utf-8"))
    location = (ROOT / "location.js").read_text(encoding="utf-8")
    license_text = (ROOT / "vendor/qrcode-generator-LICENSE.txt").read_text(encoding="utf-8")
    encoder = (ROOT / "vendor/qrcode-generator.js").read_text(encoding="utf-8")
    renderer = (ROOT / "scriptable-ride.js").read_text(encoding="utf-8")
    app = (ROOT / "scriptable-app.js").read_text(encoding="utf-8")
    script = "\n".join([
        "// Variables used by Scriptable.\n// icon-color: deep-blue; icon-glyph: qrcode;",
        f"/*\n{license_text}\n*/",
        encoder,
        f"// Campus outline {boundary['attribution']} · {boundary['license']}",
        f"const XINYANYUAN_BOUNDARY = {json.dumps(boundary['vertices'])};",
        location,
        f"const CAMPUS_SCRIPT = {json.dumps(campus, ensure_ascii=False)};",
        renderer,
        app,
    ])
    data = {
        "name": SCRIPTABLE_NAME,
        "always_run_in_app": True,
        "icon": {"color": "deep-blue", "glyph": "qrcode"},
        "share_sheet_inputs": [],
        "script": script,
    }
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.javascript_output:
        args.javascript_output.write_text(script, encoding="utf-8")


if __name__ == "__main__":
    main()

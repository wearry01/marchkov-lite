#!/usr/bin/env python3
"""Build and sign the Marchkov-Lite Safari launcher."""

import argparse
import plistlib
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import NAMESPACE_OID, uuid5


ROOT = Path(__file__).resolve().parent
SAFARI_VERSION = "0.8.0"
SAFARI_LAUNCHER_NAME = f"Marchkov-Lite-Safari-{SAFARI_VERSION}"
SAFARI_LAUNCH_URL = "https://wproc.pku.edu.cn/v2/site/index#marchkov=qr"


def safari_launcher():
    url_id = str(uuid5(NAMESPACE_OID, "Marchkov-Lite:safari-url")).upper()
    return {
        "WFWorkflowName": SAFARI_LAUNCHER_NAME,
        "WFWorkflowClientVersion": "4018.0.4",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {
            "WFWorkflowIconStartColor": 463140863,
            "WFWorkflowIconGlyphNumber": 61440,
        },
        "WFWorkflowTypes": [],
        "WFQuickActionSurfaces": [],
        "WFWorkflowInputContentItemClasses": [],
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowImportQuestions": [],
        "WFWorkflowHasShortcutInputVariables": False,
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": [
            {
                "WFWorkflowActionIdentifier": "is.workflow.actions.url",
                "WFWorkflowActionParameters": {"UUID": url_id, "WFURLActionURL": SAFARI_LAUNCH_URL},
            },
            {
                "WFWorkflowActionIdentifier": "is.workflow.actions.openurl",
                "WFWorkflowActionParameters": {
                    "WFInput": {
                        "WFSerializationType": "WFTextTokenAttachment",
                        "Value": {"Type": "ActionOutput", "OutputUUID": url_id, "OutputName": "URL"},
                    },
                },
            },
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(f"{SAFARI_LAUNCHER_NAME}.shortcut"))
    parser.add_argument("--unsigned", action="store_true", help="Write the raw plist for inspection")
    args = parser.parse_args()
    output = args.output.resolve()
    if output.suffix != ".shortcut":
        parser.error("--output must end with .shortcut")

    workflow = plistlib.dumps(safari_launcher(), fmt=plistlib.FMT_BINARY)
    with TemporaryDirectory(prefix=".marchkov-", dir=output.parent) as temporary:
        unsigned_dir = Path(temporary) / "unsigned"
        unsigned_dir.mkdir()
        raw = unsigned_dir / f"{SAFARI_LAUNCHER_NAME}.shortcut"
        raw.write_bytes(workflow)
        built = raw

        if not args.unsigned:
            built = Path(temporary) / f"{SAFARI_LAUNCHER_NAME}.shortcut"
            try:
                subprocess.run(
                    ["shortcuts", "sign", "--mode", "anyone",
                     "--input", str(raw), "--output", str(built)],
                    check=True,
                )
            except FileNotFoundError:
                parser.exit(1, "Signing requires the macOS shortcuts command.\n")
            except subprocess.CalledProcessError as error:
                parser.exit(1, f"macOS Shortcuts signing failed (exit {error.returncode}).\n")
            if not built.is_file() or built.stat().st_size == 0:
                parser.exit(1, "macOS Shortcuts did not produce a signed file.\n")

        built.replace(output)

    print(output)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Build and sign the Safari share-sheet shortcut."""

import argparse
import json
import plistlib
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import NAMESPACE_OID, uuid5


ROOT = Path(__file__).resolve().parent
SHORTCUT_NAME = "Marchkov-Lite-0.4.1"
RIDE_CODE_NAME = "Marchkov-Lite-乘车码-0.4.1"
VERSION = "0.6.5"
HOME_LAUNCHER_NAME = f"Marchkov-Lite-出码-{VERSION}"
SCRIPTABLE_NAME = f"Marchkov-Lite-{VERSION}"
SAFARI_VERSION = "0.7.0"
SAFARI_LAUNCHER_NAME = f"Marchkov-Lite-Safari-{SAFARI_VERSION}"
SAFARI_LAUNCH_URL = "https://wproc.pku.edu.cn/v2/site/index#marchkov=qr"
DAY_CHOICES = ["今天", "明天", "后天", "3 天后", "4 天后", "5 天后", "6 天后"]


def workflow_uuid(name):
    return str(uuid5(NAMESPACE_OID, f"Marchkov-Lite:{name}")).upper()


def action(identifier, **parameters):
    return {
        "WFWorkflowActionIdentifier": f"is.workflow.actions.{identifier}",
        "WFWorkflowActionParameters": parameters,
    }


def action_output(key, name):
    return {"Type": "ActionOutput", "OutputUUID": workflow_uuid(key), "OutputName": name}


def variable(attachment):
    return {"WFSerializationType": "WFTextTokenAttachment", "Value": attachment}


def tokenized_text(text, attachment):
    prefix = text.partition("\ufffc")[0]
    offset = len(prefix.encode("utf-16-le")) // 2
    return {
        "WFSerializationType": "WFTextTokenString",
        "Value": {"string": text, "attachmentsByRange": {f"{{{offset}, 1}}": attachment}},
    }


def choose_from_list(source, target, prompt):
    return action(
        "choosefromlist",
        UUID=workflow_uuid(target),
        WFChooseFromListActionPrompt=prompt,
        WFChooseFromListActionSelectMultiple=False,
        WFInput=variable(source),
    )


def choose_day(prefix, prompt, include_reservations=False):
    list_key = f"{prefix}-days"
    items = [*DAY_CHOICES, "我的预约"] if include_reservations else DAY_CHOICES
    return [
        action("list", UUID=workflow_uuid(list_key), WFItems=items),
        choose_from_list(action_output(list_key, "List"), f"{prefix}-day", prompt),
    ]


def safari_script(source, call, output_key, input_ref=None):
    script = f"(() => {{\n{source}\nreturn {call}.then((result) => completion(result));\n}})();\n"
    return action(
        "runjavascriptonwebpage",
        UUID=workflow_uuid(output_key),
        WFInput=variable({"Type": "ExtensionInput"}),
        WFJavaScript=tokenized_text(script, input_ref) if input_ref else script,
    )


def dictionary_value(source, target, key):
    return action(
        "getvalueforkey",
        UUID=workflow_uuid(target),
        WFInput=variable(source),
        WFDictionaryKey=key,
        WFGetDictionaryValueType="Value",
    )


def show_result(source):
    return action("showresult", Text=tokenized_text("\ufffc", source))


def query_actions(script, day_choices):
    return [
        *choose_day("query", "查询班次或我的预约", include_reservations=True),
        safari_script(
            script, f'query("\ufffc", {day_choices})', "query-result",
            action_output("query-day", "Selected Item"),
        ),
        show_result(action_output("query-result", "JavaScript Result")),
    ]


def if_ready(prefix, ready_actions):
    plan = action_output(f"{prefix}-plan", "JavaScript Result")
    if_group = workflow_uuid(f"{prefix}-ready-if")
    return [
        dictionary_value(plan, f"{prefix}-ready", "ready"),
        action(
            "conditional",
            GroupingIdentifier=if_group,
            WFControlFlowMode=0,
            WFCondition=4,
            WFConditionalActionString={
                "WFSerializationType": "WFTextTokenString",
                "Value": {"string": "yes"},
            },
            WFInput={
                "Type": "Variable",
                "Variable": variable(action_output(f"{prefix}-ready", "Dictionary Value")),
            },
        ),
        *ready_actions,
        action("conditional", GroupingIdentifier=if_group, WFControlFlowMode=1),
        dictionary_value(plan, f"{prefix}-error", "message"),
        show_result(action_output(f"{prefix}-error", "Dictionary Value")),
        action("conditional", GroupingIdentifier=if_group, WFControlFlowMode=2),
    ]


def confirm_and_submit(prefix, script, submit_function, prompt, title, instruction):
    plan = action_output(f"{prefix}-plan", "JavaScript Result")
    selected = action_output(f"{prefix}-selection", "Selected Item")
    return if_ready(prefix, [
        dictionary_value(plan, f"{prefix}-options", "options"),
        choose_from_list(
            action_output(f"{prefix}-options", "Dictionary Value"), f"{prefix}-selection", prompt
        ),
        dictionary_value(selected, f"{prefix}-summary", "summary"),
        dictionary_value(selected, f"{prefix}-token", "token"),
        action(
            "alert",
            WFAlertActionTitle=title,
            WFAlertActionMessage=tokenized_text(
                f"\ufffc\n\n{instruction}", action_output(f"{prefix}-summary", "Dictionary Value")
            ),
            WFAlertActionCancelButtonShown=True,
        ),
        safari_script(
            script, f'{submit_function}("\ufffc")', f"{prefix}-result",
            action_output(f"{prefix}-token", "Dictionary Value"),
        ),
        show_result(action_output(f"{prefix}-result", "JavaScript Result")),
    ])


def booking_actions(script, day_choices):
    return [
        *choose_day("booking", "选择预约日期"),
        safari_script(
            script, f'prepareBooking("\ufffc", {day_choices})', "booking-plan",
            action_output("booking-day", "Selected Item"),
        ),
        *confirm_and_submit(
            "booking", script, "submitBooking", "选择班次", "确认预约", "点「完成」提交预约。"
        ),
    ]


def cancellation_actions(script):
    return [
        safari_script(script, "prepareCancellation()", "cancel-plan"),
        *confirm_and_submit(
            "cancel", script, "submitCancellation", "选择要取消的预约", "确认取消预约",
            "点「完成」取消这条预约，或点「取消」保留。",
        ),
    ]


def ride_code_actions(script):
    plan = action_output("ride-code-plan", "JavaScript Result")
    return [
        safari_script(script, "showNextRideCode()", "ride-code-plan"),
        *if_ready("ride-code", [
            dictionary_value(plan, "ride-code-text", "code"),
            action(
                "generatebarcode",
                UUID=workflow_uuid("ride-code-image"),
                WFText=tokenized_text("\ufffc", action_output("ride-code-text", "Dictionary Value")),
                WFQRErrorCorrectionLevel="Medium",
            ),
            dictionary_value(plan, "ride-code-title", "title"),
            action(
                "setitemname",
                UUID=workflow_uuid("ride-code-display"),
                WFInput=variable(action_output("ride-code-image", "QR Code")),
                WFName=tokenized_text("\ufffc", action_output("ride-code-title", "Dictionary Value")),
            ),
            action("previewdocument", WFInput=variable(action_output("ride-code-display", "Renamed Item"))),
        ]),
    ]


def main_actions(query_script, booking_script, ride_script, cancellation_script):
    day_choices = json.dumps(DAY_CHOICES, ensure_ascii=False)
    menu = workflow_uuid("main-menu")
    choices = [
        ("乘车码", ride_code_actions(query_script + "\n" + ride_script)),
        ("查询", query_actions(query_script, day_choices)),
        ("预约班次", booking_actions(query_script + "\n" + booking_script, day_choices)),
        ("取消预约", cancellation_actions("\n".join([query_script, booking_script, ride_script, cancellation_script]))),
    ]
    actions = [
        action(
            "choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=0,
            WFMenuPrompt="Marchkov-Lite", WFMenuItems=[name for name, _ in choices],
        ),
    ]
    for name, branch in choices:
        actions.append(action("choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=1, WFMenuItemTitle=name))
        actions.extend(branch)
    return [*actions, action("choosefrommenu", GroupingIdentifier=menu, WFControlFlowMode=2)]


def make_workflow(name, actions, webpage=True):
    return {
        "WFWorkflowName": name,
        "WFWorkflowClientVersion": "4018.0.4",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {
            "WFWorkflowIconStartColor": 463140863,
            "WFWorkflowIconGlyphNumber": 61440,
        },
        "WFWorkflowTypes": ["ActionExtension"] if webpage else [],
        "WFQuickActionSurfaces": [],
        "WFWorkflowInputContentItemClasses": ["WFSafariWebPageContentItem"] if webpage else [],
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowImportQuestions": [],
        "WFWorkflowHasShortcutInputVariables": webpage,
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": actions,
    }


def url_launcher(name, target, action_key):
    return make_workflow(name, [
        action("url", UUID=workflow_uuid(action_key), WFURLActionURL=target),
        action("openurl", WFInput=variable(action_output(action_key, "URL"))),
    ], webpage=False)


def home_launcher():
    target = f"scriptable:///run/{SCRIPTABLE_NAME}?mode=qr"
    return url_launcher(HOME_LAUNCHER_NAME, target, "scriptable-url")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    variant = parser.add_mutually_exclusive_group()
    variant.add_argument("--ride-code", action="store_true", help="Build the Safari boarding-code shortcut")
    variant.add_argument("--home-launcher", action="store_true", help="Build the Scriptable home-screen launcher")
    variant.add_argument("--safari-launcher", action="store_true", help="Build the Safari Userscripts launcher")
    parser.add_argument("--unsigned", action="store_true", help="Write the raw plist for inspection")
    args = parser.parse_args()
    name = SAFARI_LAUNCHER_NAME if args.safari_launcher else (
        HOME_LAUNCHER_NAME if args.home_launcher else (RIDE_CODE_NAME if args.ride_code else SHORTCUT_NAME)
    )
    output = (args.output or Path(f"{name}.shortcut")).resolve()
    if output.suffix != ".shortcut":
        parser.error("--output must end with .shortcut")

    if args.safari_launcher:
        definition = url_launcher(SAFARI_LAUNCHER_NAME, SAFARI_LAUNCH_URL, "safari-url")
    elif args.home_launcher:
        definition = home_launcher()
    else:
        query_script = (ROOT / "query.js").read_text(encoding="utf-8")
        ride_script = (ROOT / "ride.js").read_text(encoding="utf-8")
        if args.ride_code:
            actions = ride_code_actions(query_script + "\n" + ride_script)
        else:
            booking_script = (ROOT / "booking.js").read_text(encoding="utf-8")
            cancellation_script = (ROOT / "cancellation.js").read_text(encoding="utf-8")
            actions = main_actions(query_script, booking_script, ride_script, cancellation_script)
        definition = make_workflow(name, actions)
    workflow = plistlib.dumps(definition, fmt=plistlib.FMT_BINARY)
    with TemporaryDirectory(prefix=".marchkov-", dir=output.parent) as temporary:
        unsigned_dir = Path(temporary) / "unsigned"
        unsigned_dir.mkdir()
        raw = unsigned_dir / f"{name}.shortcut"
        raw.write_bytes(workflow)
        built = raw

        if not args.unsigned:
            built = Path(temporary) / f"{name}.shortcut"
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

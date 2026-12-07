const WPROC_ORIGIN = "https://wproc.pku.edu.cn";
const WPROC_PAGE = WPROC_ORIGIN + "/v2/site/index";
const IAAA_ORIGIN = "https://iaaa.pku.edu.cn";
const WPROC_LOGIN = WPROC_ORIGIN + "/api/login/main?redirect_url=" + encodeURIComponent(WPROC_PAGE);
const MENU = [
    { title: "最近一班乘车码", value: "qr" },
    { title: "定位预约最近一班", detail: "按当前位置选择乘车方向", value: "nearest" },
];

async function notify(message, title = "Marchkov-Lite") {
    const alert = new Alert();
    alert.title = title;
    alert.message = message;
    alert.addAction("好");
    await alert.presentAlert();
}

async function mainMenu() {
    const table = new UITable();
    table.showSeparators = true;
    const header = new UITableRow();
    header.isHeader = true;
    header.addText("Marchkov-Lite");
    table.addRow(header);

    let selection = null;
    for (const item of MENU) {
        const row = new UITableRow();
        row.height = item.detail ? 60 : 48;
        row.addText(item.title, item.detail ?? "");
        row.dismissOnSelect = true;
        row.onSelect = () => { selection = item.value; };
        table.addRow(row);
    }
    await table.present();
    return selection;
}

function withTimeout(task, milliseconds = 15000) {
    let timer;
    const expiry = new Promise((_, reject) => {
        timer = Timer.schedule(milliseconds, false, () => reject(new Error("web_timeout")));
    });
    return Promise.race([task, expiry]).finally(() => timer?.invalidate());
}

class WebStepError extends Error {
    constructor(step, timedOut = false) {
        super(step);
        this.step = step;
        this.code = timedOut ? `${step}_timeout` : step;
    }
}

async function webStep(step, start, timeout) {
    try {
        return await withTimeout(start(), timeout);
    } catch (error) {
        throw new WebStepError(step, error?.message === "web_timeout");
    }
}

function explainWebError(error) {
    const messages = {
        wproc_load: "Scriptable 内未能加载班车首页。",
        wproc_login_load: "Scriptable 内未能打开班车系统的登录入口。",
        wproc_auth_view: "无法显示北大班车登录页。",
        wproc_auth_pending: "关闭网页时，北大统一身份认证尚未完成。",
        wproc_auth_landing: "班车登录跳转到了意外页面。",
        web_origin: "无法确认内置网页的所在站点。",
        web_eval: "班车页面未完成脚本通讯。",
        web_result: "班车页面返回了无法解析的结果。",
    };
    const message = messages[error?.step] ?? "操作未完成，请重新运行。";
    return `${message}\n状态 ${error instanceof WebStepError ? error.code : "scriptable_error"}`;
}

function needsLogin(result) {
    return result.ready === "no" && (result.authRejected
        || /(?:^|\n)状态 (login_required|redirect|html_response|http_error · HTTP 401)\b/.test(result.message));
}

async function confirmSignIn(message, action) {
    const alert = new Alert();
    alert.title = "登录北大班车";
    alert.message = `${message}\n\n在 IAAA 完成认证，等页面跳回班车系统后再关闭。`;
    alert.addAction(action);
    alert.addCancelAction("取消");
    return (await alert.presentAlert()) === 0;
}

async function loginPageState(view) {
    const page = await webStep("web_origin", () => view.evaluateJavaScript(
        'JSON.stringify([window.location.origin, window.location.pathname === "/v2/site/index"])',
        false,
    ));
    try {
        const state = JSON.parse(page);
        if (Array.isArray(state) && typeof state[0] === "string" && typeof state[1] === "boolean") {
            return state;
        }
    } catch {
        // Report page inspection failures without including the current URL.
    }
    throw new WebStepError("web_origin");
}

class CampusSession {
    async openLoginPage(confirmPresentation) {
        // Use the same view for the official sign-in and its return to WProc.
        const view = new WebView();
        await webStep("wproc_login_load", () => view.loadURL(WPROC_LOGIN));
        let [origin, onHomePage] = await loginPageState(view);
        if (origin !== WPROC_ORIGIN && origin !== IAAA_ORIGIN) {
            throw new WebStepError("wproc_auth_landing");
        }
        if (origin !== WPROC_ORIGIN || !onHomePage) {
            if (confirmPresentation && !await confirmPresentation()) {
                return false;
            }
            try {
                await view.present();
            } catch {
                throw new WebStepError("wproc_auth_view");
            }
            [origin] = await loginPageState(view);
        }
        if (origin === IAAA_ORIGIN) {
            throw new WebStepError("wproc_auth_pending");
        }
        if (origin !== WPROC_ORIGIN) {
            throw new WebStepError("wproc_auth_landing");
        }
        this.view = view;
        return true;
    }

    async signIn() {
        this.view = null;
        // The official flow can regain the WProc session from an existing IAAA sign-in.
        let confirmPresentation = () => confirmSignIn("班车登录会话已失效。", "打开 IAAA 登录");
        for (;;) {
            let message;
            try {
                if (!await this.openLoginPage(confirmPresentation)) {
                    return false;
                }
                const status = await this.evaluate("session", null);
                if (status.ready === "yes") {
                    return true;
                }
                message = status.message;
            } catch (error) {
                message = explainWebError(error);
            }
            this.view = null;
            if (!await confirmSignIn(message, "重新打开 IAAA 登录")) {
                return false;
            }
            confirmPresentation = null;
        }
    }

    async run(operation, input = null) {
        const readOnly = operation !== "book";
        try {
            if (!this.view) {
                const view = new WebView();
                await webStep("wproc_load", () => view.loadURL(WPROC_PAGE));
                this.view = view;
            }
            const result = await this.evaluate(operation, input);
            if (!needsLogin(result)) {
                return result;
            }
            // An interrupted POST can have reached WProc. Only a definite login rejection is safe to repeat.
            const canRetry = readOnly || result.authRejected;
            if (!await this.signIn()) {
                return canRetry ? { ready: "no", cancelled: true } : result;
            }
            if (!canRetry) {
                return result;
            }
            const retry = await this.evaluate(operation, input);
            if (needsLogin(retry)) {
                this.view = null;
                return { ...retry, message: `班车系统仍未识别本次登录。\n${retry.message}` };
            }
            return retry;
        } catch (error) {
            this.view = null;
            const diagnosis = explainWebError(error);
            const message = readOnly ? diagnosis : `提交结果待确认。请先查看「我的预约」，再决定是否重试。\n${diagnosis}`;
            return { ready: "no", message };
        }
    }

    async evaluate(operation, input) {
        const origin = await webStep("web_origin", () => this.view.evaluateJavaScript("window.location.origin", false));
        if (origin !== WPROC_ORIGIN) {
            return {
                ready: "no", authRejected: origin === IAAA_ORIGIN,
                message: "当前内置网页尚未进入班车系统。\n状态 wrong_origin",
            };
        }
        const invocation = `runCampusOperation(${JSON.stringify(operation)}, ${JSON.stringify(input)})`;
        const rejected = {
            ready: "no",
            message: operation === "book"
                ? "提交结果待确认。请先到「我的预约」核对。\n状态 page_script_failed"
                : "班车页面脚本执行失败。\n状态 page_script_failed",
        };
        // A callback action should return undefined to WebKit, not a Promise.
        const source = `(() => {\n${CAMPUS_SCRIPT}\n${invocation}.then((value) => completion(JSON.stringify(value)), () => completion(JSON.stringify(${JSON.stringify(rejected)})));\n})();`;
        const timeout = operation === "nearest" ? 60000 : 15000;
        const json = await webStep("web_eval", () => this.view.evaluateJavaScript(source, true), timeout);
        try {
            const result = typeof json === "string" ? JSON.parse(json) : null;
            if (result?.ready === "yes" || result?.ready === "no") {
                return result;
            }
        } catch {
            // WebKit should pass a JSON string through the Scriptable callback.
        }
        throw new WebStepError("web_result");
    }
}

async function presentResult(result, title) {
    if (result.cancelled) {
        return;
    }
    if (result.ready === "yes" && result.code) {
        await QuickLook.present(drawBoardingCode(result), true);
    } else {
        await notify(result.message, title);
    }
}

async function showCode(session, autoBook = false) {
    const result = await session.run("qr", autoBook);
    if (autoBook && result.reason === "no_reservation") {
        await bookNearest(session, true);
    } else {
        await presentResult(result, "乘车码");
    }
}

async function chooseBookingDirection() {
    try {
        Location.setAccuracyToTenMeters();
        const direction = bookingDirection(await Location.current());
        if (direction) {
            return direction;
        }
    } catch {
        // The user can still state the intended direction if location is unavailable.
    }
    const alert = new Alert();
    alert.title = "确认预约方向";
    alert.message = "定位不可用或接近新燕园边界。请选择本次预约方向。";
    alert.addAction("预约 新燕园 → 燕园");
    alert.addAction("预约 燕园 → 新燕园");
    alert.addCancelAction("返回");
    return ["to-yanyuan", "to-xinyanyuan"][await alert.presentAlert()] ?? null;
}

async function bookNearest(session, withCode = false) {
    const direction = await chooseBookingDirection();
    if (!direction) {
        return;
    }
    const plan = await session.run("nearest", { direction, withCode });
    if (plan.ready !== "yes" || plan.code) {
        await presentResult(plan, "定位预约");
        return;
    }
    const { token, name } = plan;
    const booking = await session.run("book", token);
    if (!withCode || (booking.ready !== "yes" && !booking.unavailable)) {
        await presentResult(booking, plan.summary);
        return;
    }
    const code = await session.run("book-code", { booking, name });
    if (code.ready === "yes") {
        await presentResult(code, plan.summary);
    } else {
        const message = [booking.message, code.message].filter(Boolean);
        await notify([...new Set(message)].join("\n\n"), plan.summary);
    }
}

async function main() {
    const session = new CampusSession();
    if (args.queryParameters?.mode === "qr") {
        await showCode(session, true);
        return;
    }
    for (;;) {
        const selected = await mainMenu();
        if (selected === null) {
            return;
        }
        try {
            if (selected === "qr") {
                await showCode(session);
            } else if (selected === "nearest") {
                await bookNearest(session);
            }
        } catch (error) {
            await notify(explainWebError(error));
        }
    }
}

try {
    await main();
} catch {
    await notify("无法打开 Marchkov-Lite。请从 Scriptable 再运行一次脚本。");
}
Script.complete();

const HOME_PATH = "/v2/site/index";
const LAUNCH_KEY = "marchkov-lite.safari.launch-key";
const RESUME_KEY = "marchkov-lite.safari.resume";
const DIRECTIONS = [
    ["新燕园 → 燕园", "to-yanyuan"],
    ["燕园 → 新燕园", "to-xinyanyuan"],
];

let panel;
let job = 0;

function readStored(storage, key) {
    try {
        return window[storage].getItem(key);
    } catch {
        return null;
    }
}

function createPanel() {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
        dialog { box-sizing: border-box; width: min(92vw, 440px); max-height: 84vh;
            border: 0; border-radius: 18px; padding: 24px; background: #fff; color: #152539;
            font: 16px -apple-system, system-ui, sans-serif; text-align: center; }
        dialog::backdrop { background: #102033a6; }
        h2 { font-size: 21px; margin: 0 24px 14px; }
        p { margin: 12px 0; white-space: pre-line; overflow-wrap: anywhere; }
        button { font: inherit; cursor: pointer; border: 0; border-radius: 10px; padding: 11px 13px;
            background: #eaf2fa; color: #134676; margin: 4px; }
        .close { position: absolute; top: 8px; right: 8px; background: transparent; line-height: 1; }
        canvas { display: block; margin: 0 auto; width: min(100%, 340px); height: auto;
            image-rendering: pixelated; }
        input { box-sizing: border-box; width: 100%; padding: 8px; font: inherit; }
    `;
    const dialog = document.createElement("dialog");
    const heading = document.createElement("h2");
    heading.id = "marchkov-title";
    dialog.setAttribute("aria-labelledby", heading.id);
    const art = document.createElement("div");
    const message = document.createElement("p");
    message.setAttribute("aria-live", "polite");
    const actions = document.createElement("div");
    const close = button("关闭", () => dialog.close());
    close.className = "close";
    dialog.append(close, heading, art, message, actions);
    shadow.append(style, dialog);
    document.body.append(host);
    return { dialog, heading, art, message, actions };
}

function button(label, select) {
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = label;
    item.addEventListener("click", (event) => {
        if (event.isTrusted) {
            select();
        }
    });
    return item;
}

function current(id) {
    return id === job && panel?.dialog.open;
}

function drawCode(code) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
    const qr = qrcode(0, "M");
    qr.addData(code, "Byte");
    qr.make();
    const modules = qr.getModuleCount();
    const quiet = 4;
    const scale = 8;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = (modules + quiet * 2) * scale;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "乘车二维码");
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#000";
    for (let row = 0; row < modules; row += 1) {
        for (let column = 0; column < modules; column += 1) {
            if (qr.isDark(row, column)) {
                context.fillRect((quiet + column) * scale, (quiet + row) * scale, scale, scale);
            }
        }
    }
    return canvas;
}

function display(id, message, options = [], image = null, heading = "Marchkov-Lite") {
    if (!current(id)) {
        return;
    }
    panel.heading.textContent = heading;
    panel.message.textContent = message;
    panel.actions.replaceChildren(...options.map(([label, action]) => button(label, action)));
    panel.art.replaceChildren(...(image ? [image] : []));
}

function createPrivateEntry(id) {
    let key;
    try {
        key = readStored("localStorage", LAUNCH_KEY);
        if (!key) {
            const bytes = crypto.getRandomValues(new Uint8Array(24));
            key = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
            localStorage.setItem(LAUNCH_KEY, key);
        }
    } catch {
        display(id, "Safari 无法保存专属启动地址。你仍可以在页面上确认预约。");
        return;
    }
    const address = `${SAFARI_LAUNCH_URL}&key=${key}`;
    const field = document.createElement("input");
    field.value = address;
    field.readOnly = true;
    field.setAttribute("aria-label", "专属启动地址");
    display(id, "将此地址复制到 Safari 版快捷指令的 URL 动作。以后从该入口启动，找不到近班预约时会自动定位预约。", [
        ["复制地址", async () => {
            try {
                await navigator.clipboard.writeText(address);
                if (current(id)) panel.message.textContent = "地址已复制。请粘贴到快捷指令的 URL 动作。";
            } catch {
                field.focus();
                field.select();
            }
        }],
        ["返回出码", () => launch({ kind: "qr" })],
    ], field, "专属一键预约");
}

function requiresSignIn(result) {
    return result?.ready === "no"
        && /(?:^|\n)状态 (login_required|redirect|html_response|http_error · HTTP 401)\b/.test(result.message);
}

function resumeThroughLogin(task) {
    const home = new URL(HOME_PATH, WPROC_ORIGIN);
    const login = new URL("/api/login/main", WPROC_ORIGIN);
    login.searchParams.set("redirect_url", home.href);
    try {
        sessionStorage.setItem(RESUME_KEY, JSON.stringify({ task: { ...task, triedLogin: true }, expires: Date.now() + 600000 }));
    } catch {
        home.hash = "marchkov=qr";
        login.searchParams.set("redirect_url", home.href);
    }
    window.location.assign(login.href);
}

function finish(id, task, result, priorMessage = "") {
    if (!current(id)) return;
    if (result.code) {
        const title = result.title.replace(/^(\d{4}-\d{2}-\d{2} \d{2})-(\d{2}) /, "$1:$2 ");
        display(id, title, [["设置一键预约", () => createPrivateEntry(id)]],
            drawCode(result.code), result.temporary ? "临时乘车码" : "班车乘车码");
        return;
    }
    const message = [...new Set([priorMessage, result.message].filter(Boolean))].join("\n\n");
    if (requiresSignIn(result)) {
        if (!task.triedLogin) {
            resumeThroughLogin(task);
        } else {
            display(id, message, [["重新打开 IAAA", () => resumeThroughLogin(task)]]);
        }
        return;
    }
    display(id, message);
}

function detectDirection() {
    return new Promise((resolve) => {
        if (!navigator.geolocation) {
            resolve(null);
            return;
        }
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => resolve(bookingDirection({
                latitude: coords.latitude, longitude: coords.longitude, horizontalAccuracy: coords.accuracy,
            })),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
        );
    });
}

async function planAndBook(id, task) {
    const plan = await planNearestBooking(task.direction, true);
    if (!current(id)) return;
    if (!plan.token) {
        finish(id, task, plan);
        return;
    }
    if (!task.automatic && task.confirmed !== plan.token) {
        display(id, plan.summary, [["确认预约并出码", () => launch({ ...task, confirmed: plan.token })]],
            null, "预约最近一班");
        return;
    }

    const booking = await submitBookingResult(plan.token);
    if (!current(id)) return;
    if (booking.ready !== "yes" && !booking.unavailable) {
        if (booking.authRejected) {
            finish(id, task, booking);
        } else {
            // A redirect or timeout on POST is ambiguous. Replaying could create another booking.
            display(id, booking.message);
        }
        return;
    }
    await runTask(id, { kind: "book-code", booking, name: plan.name, triedLogin: task.triedLogin });
}

async function runTask(id, task) {
    if (task.kind === "book-code") {
        const code = await showBookingCode(task.booking, task.name);
        finish(id, task, code, task.booking.message);
        return;
    }
    if (task.kind === "plan") {
        const perform = () => current(id) && planAndBook(id, task);
        await (navigator.locks ? navigator.locks.request("marchkov-lite.safari.booking", perform) : perform());
        return;
    }
    if (task.kind === "locate") {
        const direction = await detectDirection();
        if (!current(id)) return;
        if (direction) {
            await runTask(id, { ...task, kind: "plan", direction });
        } else {
            display(id, "定位不可用或接近新燕园边界。请选择乘车方向。",
                DIRECTIONS.map(([label, route]) => [label, () => launch({ ...task, kind: "plan", direction: route })]));
        }
        return;
    }

    const nearbyOnly = task.kind === "qr";
    const result = await showNextRideCode(nearbyOnly);
    if (!current(id)) return;
    if (nearbyOnly && result.reason === "no_reservation") {
        if (task.automatic) {
            await runTask(id, { ...task, kind: "locate" });
        } else {
            display(id, "前后 10 分钟内没有查到预约。", [
                ["定位找车", () => launch({ ...task, kind: "locate" })],
                ["查看已有预约", () => launch({ ...task, kind: "reservations" })],
                ["设置一键预约", () => createPrivateEntry(id)],
            ]);
        }
        return;
    }
    finish(id, task, result);
}

function launch(task) {
    panel ??= createPanel();
    if (!panel.dialog.open) panel.dialog.showModal();
    const id = ++job;
    display(id, task.kind === "locate" ? "正在定位…" : "正在查询班车…");
    if (task.kind === "setup") {
        display(id, "绑定专属地址后，没有临近预约时会自动定位和预约。", [
            ["生成专属启动地址", () => createPrivateEntry(id)],
        ], null, "专属一键预约");
        return;
    }
    runTask(id, task).catch(() => display(id, "操作未完成。若刚提交了预约，请先到班车系统核对结果。"));
}

function launchFromAddress() {
    const address = new URL(window.location.href);
    const parameters = new URLSearchParams(address.hash.slice(1));
    const kind = parameters.get("marchkov");
    if (kind === "qr" || kind === "setup") {
        const key = parameters.get("key");
        const automatic = Boolean(key && key === readStored("localStorage", LAUNCH_KEY));
        try {
            sessionStorage.removeItem(RESUME_KEY);
        } catch {
            // The current launch can still proceed with browser storage disabled.
        }
        address.hash = "";
        history.replaceState(history.state, "", address);
        launch({ kind, automatic });
        return true;
    }
    return false;
}

function resumeFromLogin() {
    const saved = readStored("sessionStorage", RESUME_KEY);
    if (saved) {
        try {
            sessionStorage.removeItem(RESUME_KEY);
            const { task, expires } = JSON.parse(saved);
            if (task && expires > Date.now()) {
                launch(task);
                return true;
            }
        } catch {
            // A malformed or expired continuation can be discarded.
        }
    }
    return false;
}

if (window.top === window && window.location.origin === WPROC_ORIGIN && window.location.pathname === HOME_PATH) {
    window.addEventListener("hashchange", launchFromAddress);
    window.addEventListener("pageshow", (event) => {
        if (event.persisted && !launchFromAddress()) resumeFromLogin();
    });
    if (!launchFromAddress()) resumeFromLogin();
}

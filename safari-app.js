const HOME_PATH = "/v2/site/index";
const LAUNCH_KEY = "marchkov-lite.safari.launch-key";
const RESUME_KEY = "marchkov-lite.safari.resume";
const RESUME_PARAM = "marchkov_resume";
const BOOKMARK_PARAM = "marchkov";
const BOOKMARK_SETUP_STATE = "marchkovLiteBookmarkSetup";
const RESUME_LIFETIME = 10 * 60 * 1000;
const DIRECTIONS = [
    ["新燕园 → 燕园", "to-yanyuan"],
    ["燕园 → 新燕园", "to-xinyanyuan"],
];

let panel;
let job = 0;
let checkTabContinuation = true;

function readStored(storage, key) {
    try {
        return window[storage].getItem(key);
    } catch {
        return null;
    }
}

function randomKey() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

async function withSafariLock(name, callback) {
    return navigator.locks ? navigator.locks.request(`marchkov-lite.safari.${name}`, callback) : callback();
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
        dialog.fallback { position: fixed; inset: 50% auto auto 50%; margin: 0;
            transform: translate(-50%, -50%); z-index: 2147483647; box-shadow: 0 12px 40px #10203355; }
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

function showBookmarkSetup(id) {
    display(id, "现在用 Safari 的「共享」添加到主屏幕或加入书签。若看到「作为网页 App 打开」，请关闭它。保存后，点「完成设置」。", [
        ["完成设置", () => {
            const address = new URL(SAFARI_LAUNCH_URL);
            address.hash = "";
            const state = { ...history.state };
            delete state[BOOKMARK_SETUP_STATE];
            history.replaceState(state, "", address);
            panel.dialog.close();
        }],
    ], null, "添加自动预约书签");
}

function preparePrivateBookmark(id, privateUrl) {
    const address = new URL(privateUrl);
    const state = { ...history.state, [BOOKMARK_SETUP_STATE]: address.hash };
    // Update the URL Safari will save without navigating to the booking entry.
    history.replaceState(state, "", address);
    showBookmarkSetup(id);
}

function createPrivateEntry(id) {
    let key;
    try {
        key = readStored("localStorage", LAUNCH_KEY);
        if (!key) {
            key = randomKey();
            localStorage.setItem(LAUNCH_KEY, key);
        }
    } catch {
        display(id, "Safari 无法保存专属启动地址。请在普通 Safari 标签页打开设置。");
        return null;
    }
    return `${SAFARI_LAUNCH_URL}&key=${key}`;
}

async function copyPrivateEntry(id, privateUrl) {
    const address = new URL(privateUrl);
    // A query change loads a document even when Safari reuses the current tab.
    // The pairing key stays in the fragment and is never sent with that request.
    address.searchParams.set(BOOKMARK_PARAM, "qr");
    try {
        await navigator.clipboard.writeText(address.href);
        if (current(id)) panel.message.textContent = "专属地址已复制。";
    } catch {
        if (!current(id)) return;
        const field = document.createElement("input");
        field.value = address.href;
        field.readOnly = true;
        field.setAttribute("aria-label", "专属启动地址");
        panel.art.replaceChildren(field);
        panel.message.textContent = "请复制下方的专属地址。";
        field.focus();
        field.select();
    }
}

function showSetup(id) {
    display(id, "选一种方式保存专属入口。之后打开入口即可取码或自动预约。", [
        ["准备添加书签", () => {
            const address = createPrivateEntry(id);
            if (address) preparePrivateBookmark(id, address);
        }],
        ["复制专属地址", () => {
            const address = createPrivateEntry(id);
            if (address) copyPrivateEntry(id, address);
        }],
    ], null, "设置班车入口");
}

function requiresSignIn(result) {
    return result?.ready === "no"
        && /(?:^|\n)状态 (login_required|redirect|html_response|http_error · HTTP 401)\b/.test(result.message);
}

function saveContinuation(task) {
    const state = randomKey();
    const record = JSON.stringify({
        state, task: { ...task, triedLogin: true }, expires: Date.now() + RESUME_LIFETIME,
    });
    let tabRecord = record;
    try {
        localStorage.setItem(RESUME_KEY, record);
        tabRecord = state;
    } catch {
        // A tab-local continuation is enough if the official login returns in this tab.
    }
    try {
        sessionStorage.setItem(RESUME_KEY, tabRecord);
    } catch {
        return tabRecord === state ? state : null;
    }
    return state;
}

function resumeThroughLogin(id, task) {
    const state = saveContinuation(task);
    const home = new URL(HOME_PATH, WPROC_ORIGIN);
    const login = new URL("/api/login/main", WPROC_ORIGIN);
    if (state) home.searchParams.set(RESUME_PARAM, state);
    login.searchParams.set("redirect_url", home.href);
    if (!state) {
        display(id, "Safari 无法保留当前操作。完成登录后，请从主屏幕重新打开班车出码入口。", [
            ["打开 IAAA 登录", () => window.location.assign(login.href)],
        ]);
        return;
    }
    const message = task.kind === "book-code" && task.booking.ready === "yes"
        ? "预约成功，正在打开 IAAA 以继续取码…"
        : "正在打开北大统一身份认证…";
    display(id, message);
    window.location.assign(login.href);
}

function finish(id, task, result, priorMessage = "") {
    if (!current(id)) return;
    if (result.code) {
        const title = result.title.replace(/^(\d{4}-\d{2}-\d{2} \d{2})-(\d{2}) /, "$1:$2 ");
        display(id, title, [], drawCode(result.code), result.temporary ? "临时乘车码" : "班车乘车码");
        return;
    }
    const message = [...new Set([priorMessage, result.message].filter(Boolean))].join("\n\n");
    if (requiresSignIn(result)) {
        if (!task.triedLogin) {
            resumeThroughLogin(id, task);
        } else {
            display(id, message, [["重新打开 IAAA", () => resumeThroughLogin(id, task)]]);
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
    const plan = await planNearestBooking(task.direction);
    if (!current(id)) return;
    if (!plan.token) {
        finish(id, task, plan);
        return;
    }
    if (!task.automatic && task.confirmed !== plan.token) {
        display(id, "原班次已变化。请重新打开专属入口查找班车。");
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
    await runTask(id, { kind: "book-code", booking, name: plan.name });
}

async function runTask(id, task) {
    if (task.kind === "book-code") {
        const code = await showBookingCode(task.booking, task.name);
        finish(id, task, code, task.booking.message);
        return;
    }
    if (task.kind === "plan") {
        await withSafariLock("booking", () => current(id) && planAndBook(id, task));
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

    const result = await findNearbyRideCode();
    if (!current(id)) return;
    if (result.reason === "no_reservation") {
        display(id, "正在定位查找班车…");
        await runTask(id, { ...task, kind: "locate" });
        return;
    }
    finish(id, task, result);
}

function launch(task, onOpen) {
    panel ??= createPanel();
    if (!panel.dialog.open) {
        panel.dialog.className = "";
        try {
            panel.dialog.showModal();
        } catch (error) {
            if (error.name !== "InvalidStateError") throw error;
            panel.dialog.show();
            panel.dialog.className = "fallback";
        }
    }
    onOpen?.();
    const id = ++job;
    display(id, task.kind === "locate" ? "正在定位…" : "正在查询班车…");
    if (task.kind === "setup") {
        showSetup(id);
        return;
    }
    if (task.kind === "bookmark-setup") {
        showBookmarkSetup(id);
        return;
    }
    runTask(id, task).catch(() => display(id, "操作未完成。若刚提交了预约，请先到班车系统核对结果。"));
}

function launchFromAddress(address) {
    const parameters = new URLSearchParams(address.hash.slice(1));
    const kind = parameters.get(BOOKMARK_PARAM);
    const entryHash = kind === "qr" || kind === "setup";
    const entryQuery = address.searchParams.get(BOOKMARK_PARAM) === "qr";
    if (!entryHash && !entryQuery) return false;
    if (kind === "qr" && history.state?.[BOOKMARK_SETUP_STATE] === address.hash) {
        if (!panel?.dialog.open) launch({ kind: "bookmark-setup" });
        return true;
    }
    const key = kind === "qr" ? parameters.get("key") : null;
    const authorized = key && key === readStored("localStorage", LAUNCH_KEY);
    launch(authorized ? { kind: "qr", automatic: true } : { kind: "setup" }, () => {
        if (entryHash) address.hash = "";
        if (entryQuery) address.searchParams.delete(BOOKMARK_PARAM);
        history.replaceState(history.state, "", address);
        takeContinuation(null);
    });
    return true;
}

function parseContinuation(value) {
    try {
        const record = JSON.parse(value);
        return record?.task && Number.isFinite(record.expires) ? record : null;
    } catch {
        return null;
    }
}

function takeContinuation(state) {
    const tab = readStored("sessionStorage", RESUME_KEY);
    const tabRecord = parseContinuation(tab);
    const expected = state ?? tabRecord?.state ?? tab;
    const shared = parseContinuation(readStored("localStorage", RESUME_KEY));
    const matchesShared = shared && expected && shared.state === expected;
    const matchesTab = tabRecord && (state === null || tabRecord.state === state);
    const record = matchesShared ? shared : (matchesTab ? tabRecord : null);
    try {
        if (matchesShared) localStorage.removeItem(RESUME_KEY);
        if (state === null || tab === state || matchesTab) sessionStorage.removeItem(RESUME_KEY);
    } catch {
        // A continuation must be consumed before an operation is allowed to run.
        return null;
    }
    return record?.expires > Date.now() ? record.task : null;
}

function pageIsReady() {
    return document.body && document.visibilityState !== "hidden";
}

function handleEntry() {
    if (!pageIsReady()) return;
    const address = new URL(window.location.href);
    if (address.origin !== WPROC_ORIGIN || address.pathname !== HOME_PATH) return;
    const state = address.searchParams.get(RESUME_PARAM);
    if (state === null && (launchFromAddress(address)
        || !checkTabContinuation || !readStored("sessionStorage", RESUME_KEY))) {
        checkTabContinuation = false;
        return;
    }
    const entryJob = job;
    Promise.resolve(withSafariLock("resume", () => {
        if (entryJob !== job || !pageIsReady() || address.href !== window.location.href) return;
        checkTabContinuation = false;
        if (state !== null) {
            address.searchParams.delete(RESUME_PARAM);
            const kind = new URLSearchParams(address.hash.slice(1)).get(BOOKMARK_PARAM);
            if (kind === "qr" || kind === "setup") address.hash = "";
            history.replaceState(history.state, "", address);
        }
        const task = takeContinuation(state);
        if (!task) return;
        const canContinue = task.automatic || task.kind === "book-code" || (task.kind === "plan" && task.confirmed);
        launch(canContinue ? task : { kind: "setup" });
    })).catch(() => { /* a blocked lock leaves the ordinary Safari page available */ });
}

if (window.top === window && window.location.origin === WPROC_ORIGIN && window.location.pathname === HOME_PATH) {
    window.addEventListener("hashchange", handleEntry);
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) checkTabContinuation = true;
        handleEntry();
    });
    window.addEventListener("focus", handleEntry);
    document.addEventListener("visibilitychange", handleEntry);
    if (!document.body) document.addEventListener("DOMContentLoaded", handleEntry, { once: true });
    handleEntry();
}

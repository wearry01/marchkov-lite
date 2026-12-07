function dateInBeijing(daysFromToday, now = new Date()) {
    // Shanghai uses UTC+08:00 throughout the available booking window.
    const hoursFromUTC = 8;
    const millisecondsToAdd = (daysFromToday * 24 + hoursFromUTC) * 60 * 60 * 1000;
    return new Date(now.getTime() + millisecondsToAdd).toISOString().slice(0, 10);
}

function cleanText(value) {
    return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normalizedDate(value) {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cleanText(value));
    if (!match) {
        return "";
    }
    const [, year, month, day] = match;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function normalizedTime(value) {
    const match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(cleanText(value));
    if (!match || Number(match[1]) > 23) {
        return "";
    }
    return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function collectTrips(routes, date) {
    if (!Array.isArray(routes)) {
        return null;
    }

    const trips = new Map();
    let hasTables = routes.length === 0;
    for (const route of routes) {
        const table = route?.table;
        if (!table || typeof table !== "object") {
            continue;
        }
        hasTables = true;

        const name = cleanText(route.name) || "路线名称未知";
        for (const slots of Object.values(table)) {
            if (!Array.isArray(slots)) {
                continue;
            }
            for (const slot of slots) {
                if (normalizedDate(slot?.abscissa) !== date) {
                    continue;
                }
                const time = normalizedTime(slot.yaxis);
                if (!time) {
                    continue;
                }
                const key = JSON.stringify([route.id ?? name, slot.time_id ?? time, time]);
                if (trips.has(key)) {
                    continue;
                }
                const margin = nonnegativeInteger(slot.row?.margin);
                trips.set(key, { time, name, margin, resourceId: route.id, period: slot.time_id });
            }
        }
    }

    return hasTables ? [...trips.values()].sort((a, b) => a.time.localeCompare(b.time)) : null;
}

function nonnegativeInteger(value) {
    if (typeof value !== "number" && !(typeof value === "string" && /^[0-9]+$/.test(value))) {
        return null;
    }
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

const WPROC_ORIGIN = "https://wproc.pku.edu.cn";
const WRONG_ORIGIN = "请用 Safari 打开北大班车页面。\n状态 wrong_origin";

function scheduleParams(date) {
    return { hall_id: "1", time: date, p: "1", page_size: "0" };
}

function requestActiveReservations() {
    return requestWproc("my-list-time", { p: "1", page_size: "0", status: "2", sort_time: "true", sort: "asc" });
}

function businessCode(data) {
    const value = data?.e;
    return typeof value === "number" || typeof value === "string" ? String(value) : "";
}

async function requestWproc(endpoint, params, body) {
    const url = new URL(`/site/reservation/${endpoint}`, WPROC_ORIGIN);
    url.search = new URLSearchParams(params).toString();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
        const response = await fetch(url, {
            method: body ? "POST" : "GET",
            body,
            credentials: "same-origin",
            cache: "no-store",
            redirect: "manual",
            signal: controller.signal,
        });

        if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
            return { error: "redirect" };
        }

        const httpStatus = `HTTP ${response.status}`;
        if (!response.ok) {
            return { error: "http_error", httpStatus };
        }

        const text = await response.text();
        if (text.trimStart().startsWith("<")) {
            return { error: "html_response", httpStatus };
        }
        try {
            return { data: JSON.parse(text), httpStatus };
        } catch {
            return { error: "invalid_json", httpStatus };
        }
    } catch {
        return { error: controller.signal.aborted ? "timeout" : "network_error" };
    } finally {
        clearTimeout(timeout);
    }
}

function queryError(result) {
    const { error, data, httpStatus } = result;
    const details = [error, httpStatus].filter(Boolean).join(" · ");
    const code = businessCode(data);
    if (error) {
        return `查询失败。请确认官方预约页面能否正常打开。\n状态 ${details}`;
    }
    if (code === "0") {
        return "";
    }
    if (code === "10042") {
        return `班车登录会话已失效。\n状态 login_required · ${httpStatus} · e: ${code}`;
    }
    if (/^\d{1,12}$/.test(code)) {
        return `WProc 返回业务错误。\n状态 business_error · ${httpStatus} · e: ${code}`;
    }
    return `响应缺少可识别的业务码。\n状态 unexpected_response · ${httpStatus}`;
}

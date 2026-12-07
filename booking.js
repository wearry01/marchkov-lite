function upcomingDeparture(date, time) {
    return Date.parse(`${date}T${time}:00+08:00`) > Date.now();
}

function unpackBooking(token) {
    try {
        const [rawResource, date, rawPeriod, time] = JSON.parse(atob(token));
        const resource = nonnegativeInteger(rawResource);
        const period = nonnegativeInteger(rawPeriod);
        if (resource > 0 && period !== null
            && typeof date === "string" && date === normalizedDate(date)
            && typeof time === "string" && time === normalizedTime(time)
            && upcomingDeparture(date, time)) {
            return { resource, date, period, time };
        }
    } catch {
        // A missing selection or an unreadable token cannot authorize a request.
    }
    return null;
}

async function submitBookingResult(token) {
    if (window.location.origin !== WPROC_ORIGIN) {
        return { ready: "no", message: WRONG_ORIGIN };
    }
    const trip = unpackBooking(token);
    if (!trip) {
        return { ready: "no", message: "班次选择已失效。请重新查询。\n状态 invalid_selection" };
    }
    const body = new URLSearchParams({
        resource_id: String(trip.resource),
        data: JSON.stringify([{ date: trip.date, period: trip.period, sub_resource_id: 0 }]),
    });
    const result = await requestWproc("launch", undefined, body);
    const message = mutationResult(result, "预约", `${trip.date} ${trip.time}（北京时间）\n可在「我的预约」查看。`);
    if (mutationSucceeded(result)) {
        const id = nonnegativeInteger(result.data?.d?.id);
        const period = nonnegativeInteger(result.data?.d?.hall_appointment_data_id);
        return { ready: "yes", message, trip, id, period };
    }
    const code = businessCode(result.data);
    const authRejected = !result.error && code === "10042";
    const unavailable = !result.error && /^-?[0-9]{1,12}$/.test(code) && !authRejected
        && /约满|名额已满|无余座|已发车/.test(cleanText(result.data?.m));
    return { ready: "no", message, trip, unavailable, authRejected };
}

function mutationSucceeded({ data, error }) {
    const code = businessCode(data);
    return !error && (code === "0" || (code === "" && cleanText(data?.m) === "操作成功"));
}

function mutationResult(result, operation, detail = "") {
    const { data, error, httpStatus } = result;
    const code = businessCode(data);
    const message = cleanText(data?.m);
    if (mutationSucceeded(result)) {
        return [`${operation}成功。`, detail].filter(Boolean).join("\n");
    }
    if (code === "10042") {
        return "班车登录会话已失效。\n状态 login_required · e: 10042";
    }
    if (/^-?[0-9]{1,12}$/.test(code)) {
        return `${operation}未成功。${message ? "\n" + message.slice(0, 160) : ""}\n状态 business_error · e: ${code}`;
    }
    const details = [error || "unexpected_response", httpStatus].filter(Boolean).join(" · ");
    return `${operation}结果待确认。请先到「我的预约」核对，再决定是否重试。\n状态 ${details}`;
}

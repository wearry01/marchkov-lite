function upcomingDeparture(date, time) {
    return Date.parse(`${date}T${time}:00+08:00`) > Date.now();
}

async function prepareBooking(selection, dayChoices) {
    if (window.location.origin !== WPROC_ORIGIN) {
        return { ready: "no", message: WRONG_ORIGIN };
    }
    const day = dayChoices.indexOf(selection);
    if (day === -1) {
        return { ready: "no", message: "请选择预约日期。" };
    }
    const date = dateInBeijing(day);
    const result = await requestWproc("list-page", scheduleParams(date));
    const error = queryError(result);
    if (error) {
        return { ready: "no", message: error };
    }
    const trips = collectTrips(result.data.d?.list, date);
    if (!trips) {
        return { ready: "no", message: "无法读取班次列表。\n状态 unexpected_response" };
    }

    const options = {};
    for (const { time, name, margin, resourceId, period } of trips) {
        const resource = nonnegativeInteger(resourceId);
        const slot = nonnegativeInteger(period);
        if (!(margin > 0) || !(resource > 0) || slot === null || !upcomingDeparture(date, time)) {
            continue;
        }
        const label = `${time}  ${name} · 余座 ${margin}`;
        let option = label;
        for (let number = 2; Object.hasOwn(options, option); number += 1) {
            option = `${label}（班次 ${number}）`;
        }
        options[option] = {
            summary: `${date}（北京时间）\n${option}`,
            token: btoa(JSON.stringify([resource, date, slot, time])),
        };
    }
    if (Object.keys(options).length === 0) {
        return { ready: "no", message: `${date} 没有查到有余座且尚未发车的班次。` };
    }
    return { ready: "yes", options };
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

async function submitBooking(token) {
    return (await submitBookingResult(token)).message;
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
        return "登录会话已失效。请在官方页面登录后重新运行。\n状态 login_required · e: 10042";
    }
    if (/^-?[0-9]{1,12}$/.test(code)) {
        return `${operation}未成功。${message ? "\n" + message.slice(0, 160) : ""}\n状态 business_error · e: ${code}`;
    }
    const details = [error || "unexpected_response", httpStatus].filter(Boolean).join(" · ");
    return `${operation}结果待确认。请先到「我的预约」核对，再决定是否重试。\n状态 ${details}`;
}

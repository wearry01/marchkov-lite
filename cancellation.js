async function prepareCancellation() {
    const { message, trips } = await activeTrips();
    if (message) {
        return { ready: "no", message };
    }
    const now = Date.now();
    const options = {};
    for (const trip of trips.filter(({ departure }) => departure > now).sort((a, b) => a.departure - b.departure)) {
        let label = trip.title;
        for (let number = 2; Object.hasOwn(options, label); number += 1) {
            label = `${trip.title}（预约 ${number}）`;
        }
        options[label] = {
            summary: `${label}（北京时间）`,
            token: btoa(JSON.stringify([trip.id, trip.period, trip.departure])),
        };
    }
    if (Object.keys(options).length === 0) {
        return { ready: "no", message: "当前没有尚未发车的预约。" };
    }
    return { ready: "yes", options };
}

async function submitCancellation(token) {
    if (window.location.origin !== WPROC_ORIGIN) {
        return WRONG_ORIGIN;
    }
    const invalid = "预约选择已失效。请重新查询。\n状态 invalid_selection";
    let selection;
    try {
        selection = JSON.parse(atob(token));
    } catch {
        return invalid;
    }
    if (!Array.isArray(selection)) {
        return invalid;
    }
    const [id, period, departure] = selection.map(nonnegativeInteger);
    if (!(id > 0) || !(period > 0) || !(departure > Date.now())) {
        return invalid;
    }
    const body = new URLSearchParams({ appointment_id: String(id), "data_id[0]": String(period) });
    const result = await requestWproc("single-time-cancel", undefined, body);
    return mutationResult(result, "取消预约");
}

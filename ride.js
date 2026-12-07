function activeTrip(reservation) {
    const id = nonnegativeInteger(reservation?.id);
    const period = nonnegativeInteger(reservation?.hall_appointment_data_id)
        || nonnegativeInteger(reservation?.periodList?.[0]?.id);
    const parts = /^([^ T]+)[ T](\d{1,2}:\d{2}(?::\d{2})?)$/.exec(cleanText(reservation?.appointment_tim));
    if (!(id > 0) || !(period > 0) || !parts) {
        return null;
    }
    const date = normalizedDate(parts[1]);
    const time = normalizedTime(parts[2]);
    if (!date || !time) {
        return null;
    }
    const seconds = parts[2].split(":")[2] ?? "00";
    const departure = Date.parse(`${date}T${time}:${seconds}+08:00`);
    if (!Number.isFinite(departure) || dateInBeijing(0, new Date(departure)) !== date) {
        return null;
    }
    const name = cleanText(reservation?.resource_name) || "路线名称未知";
    return { id, period, departure, name, title: `${date} ${time} ${name}` };
}

async function activeTrips() {
    if (window.location.origin !== WPROC_ORIGIN) {
        return { message: WRONG_ORIGIN };
    }
    const result = await requestActiveReservations();
    const error = queryError(result);
    if (error) {
        return { message: error };
    }
    const rows = result.data.d?.data;
    if (!Array.isArray(rows)) {
        return { message: "无法读取预约列表。\n状态 unexpected_response" };
    }
    const trips = rows.map(activeTrip).filter(Boolean);
    if (rows.length && trips.length === 0) {
        return { message: "无法识别当前预约的时间或编号。\n状态 unexpected_response" };
    }
    return { trips };
}

async function showNextRideCode() {
    const { message, trips } = await activeTrips();
    if (message) {
        return { ready: "no", message };
    }
    const now = Date.now();
    const afterDepartureWindow = 30 * 60 * 1000;
    const nearest = trips.filter(({ departure }) => departure >= now - afterDepartureWindow)
        .sort((a, b) => Math.abs(a.departure - now) - Math.abs(b.departure - now) || b.departure - a.departure)[0];
    if (!nearest) {
        return { ready: "no", message: "当前没有临近或尚未发车的班车预约。" };
    }
    const result = await requestWproc("get-sign-qrcode", {
        type: "0", id: String(nearest.id), hall_appointment_data_id: String(nearest.period),
    });
    const error = queryError(result);
    if (error) {
        const reason = cleanText(result.data?.m).slice(0, 160);
        return { ready: "no", message: [nearest.title, error, reason].filter(Boolean).join("\n") };
    }
    const code = result.data.d?.code;
    if (typeof code !== "string" || !code.trim()) {
        return { ready: "no", message: `${nearest.title}\nWProc 未返回有效的乘车码。\n状态 no_ride_code` };
    }
    // Preserve the exact service payload for the native QR encoder.
    const title = nearest.title.replace(/[/:\\]/g, "-");
    return { ready: "yes", code, title };
}

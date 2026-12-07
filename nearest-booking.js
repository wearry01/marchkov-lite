function shuttleDirection(routeName) {
    const name = cleanText(routeName);
    if (/往返|双向|循环|200\s*号|十三陵|[↔⇄⇆⇌]/.test(name)) {
        return null;
    }
    // Match 新燕园 as a whole so that it does not count as 燕园 as well.
    const route = name.replace(/[（(][^()（）]*[）)]/g, "");
    const campuses = route.match(/新燕园|燕园/g);
    if (campuses?.length !== 2 || campuses[0] === campuses[1]) {
        return null;
    }
    return campuses[0] === "新燕园" ? "to-yanyuan" : "to-xinyanyuan";
}

async function planNearestBooking(direction) {
    if (direction !== "to-yanyuan" && direction !== "to-xinyanyuan") {
        return { ready: "no", message: "请选定乘车方向。" };
    }
    const active = await activeTrips();
    if (active.message) {
        return { ready: "no", message: active.message };
    }
    const now = new Date();
    const current = active.trips.filter((trip) => trip.departure > now.getTime() && shuttleDirection(trip.name) === direction)
        .sort((first, second) => first.departure - second.departure);

    // The PKU booking guide covers today and the following seven days.
    const lastDay = 7;
    for (let offset = 0; offset <= lastDay; offset += 1) {
        const date = dateInBeijing(offset, now);
        const reserved = current.find((trip) => dateInBeijing(0, new Date(trip.departure)) === date);
        if (reserved) {
            return { ready: "no", message: `当天已有同方向的班车预约。\n${reserved.title}` };
        }
        const result = await requestWproc("list-page", scheduleParams(date));
        const error = queryError(result);
        if (error) {
            return { ready: "no", message: error };
        }

        const trips = collectTrips(result.data.d?.list, date);
        if (!trips) {
            return { ready: "no", message: "无法读取班次列表。\n状态 unexpected_response" };
        }
        for (const trip of trips) {
            const resource = nonnegativeInteger(trip.resourceId);
            const slot = nonnegativeInteger(trip.period);
            if (shuttleDirection(trip.name) === direction && trip.margin > 0 && resource > 0
                && slot !== null && upcomingDeparture(date, trip.time)) {
                return {
                    ready: "yes",
                    summary: `${date} ${trip.time}（北京时间）\n${trip.name}`,
                    token: btoa(JSON.stringify([resource, date, slot, trip.time])),
                };
            }
        }
    }
    const label = direction === "to-yanyuan" ? "新燕园 → 燕园" : "燕园 → 新燕园";
    return { ready: "no", message: `预约窗口内没有查到 ${label} 方向有余座、尚未发车的班次。` };
}

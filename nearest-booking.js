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

async function planNearestBooking(direction, withCode = false) {
    if (direction !== "to-yanyuan" && direction !== "to-xinyanyuan") {
        return { ready: "no", message: "请选定乘车方向。" };
    }
    const active = await activeTrips();
    if (active.message) {
        return { ready: "no", message: active.message };
    }
    const now = Date.now();
    const today = new Date(now);
    const schedules = new Map();
    if (withCode) {
        const result = await nearbyTemporaryRide(direction, now, schedules);
        if (result) {
            return result;
        }
    }
    const current = active.trips.filter((trip) => trip.departure > now && shuttleDirection(trip.name) === direction)
        .sort((first, second) => first.departure - second.departure);

    // The PKU booking guide covers today and the following seven days.
    for (let offset = 0; offset <= 7; offset += 1) {
        const date = dateInBeijing(offset, today);
        const reserved = current.find((trip) => dateInBeijing(0, new Date(trip.departure)) === date);
        if (reserved) {
            return withCode ? reservedRideCode(reserved)
                : { ready: "no", message: `当天已有同方向的班车预约。\n${reserved.title}` };
        }
        const { trips, message } = schedules.get(date) ?? await bookingSchedule(date);
        if (message) {
            return { ready: "no", message };
        }
        const bookable = trips.find((trip) => shuttleDirection(trip.name) === direction && trip.margin > 0
            && nonnegativeInteger(trip.resourceId) > 0 && nonnegativeInteger(trip.period) !== null
            && upcomingDeparture(date, trip.time));
        if (bookable) {
            const { resourceId, time, name, period } = bookable;
            return {
                ready: "yes", name,
                summary: `${date} ${time}（北京时间）\n${name}`,
                token: btoa(JSON.stringify([Number(resourceId), date, Number(period), time])),
            };
        }
    }
    const label = direction === "to-yanyuan" ? "新燕园 → 燕园" : "燕园 → 新燕园";
    return { ready: "no", message: `预约窗口内没有查到 ${label} 方向有余座、尚未发车的班次。` };
}

async function bookingSchedule(date) {
    const result = await requestWproc("list-page", scheduleParams(date));
    const error = queryError(result);
    if (error) {
        return { message: error };
    }
    const trips = collectTrips(result.data.d?.list, date);
    return trips ? { trips } : { message: "无法读取班次列表。\n状态 unexpected_response" };
}

async function nearbyTemporaryRide(direction, now, schedules) {
    const firstDate = dateInBeijing(0, new Date(now - RIDE_WINDOW_MS));
    const lastDate = dateInBeijing(0, new Date(now + RIDE_WINDOW_MS));
    const dates = [...new Set([firstDate, lastDate])];
    const candidates = [];
    for (const date of dates) {
        const schedule = await bookingSchedule(date);
        schedules.set(date, schedule);
        for (const trip of schedule.trips ?? []) {
            const departure = Date.parse(`${date}T${trip.time}:00+08:00`);
            const resource = nonnegativeInteger(trip.resourceId);
            if (resource > 0 && shuttleDirection(trip.name) === direction
                && Math.abs(departure - now) <= RIDE_WINDOW_MS && (trip.margin === 0 || departure <= now)) {
                candidates.push({ resource, date, time: trip.time, departure, title: `${date} ${trip.time} ${trip.name}` });
            }
        }
    }
    const nearest = candidates.sort((first, second) => compareRideTimes(first, second, now))[0];
    return nearest ? temporaryRideCode(nearest) : null;
}

async function bookAndShowCode(token, name) {
    const booking = await submitBookingResult(token);
    if (!booking.trip) {
        return booking;
    }
    const { resource, date, time } = booking.trip;
    const title = `${date} ${time} ${name}`;
    const departure = Date.parse(`${date}T${time}:00+08:00`);
    if (booking.ready !== "yes") {
        if (booking.unavailable && Math.abs(departure - Date.now()) <= RIDE_WINDOW_MS) {
            return temporaryRideCode({ resource, date, time, title });
        }
        return booking;
    }
    if (booking.id > 0 && booking.period > 0) {
        const code = await reservedRideCode({ id: booking.id, period: booking.period, title });
        return code.ready === "yes" ? code : { ready: "no", message: `${booking.message}\n\n${code.message}` };
    }
    const active = await activeTrips();
    if (active.message) {
        return { ready: "no", message: `${booking.message}\n\n${active.message}` };
    }
    const matches = active.trips.filter((trip) => Math.floor(trip.departure / 60000) === departure / 60000
        && (trip.resource > 0 ? trip.resource === resource : trip.name === name));
    if (matches.length !== 1) {
        return { ready: "no", message: `${booking.message}\n\n班车系统暂未返回这班车的乘车码，请稍后使用「最近一班乘车码」。` };
    }
    const code = await reservedRideCode(matches[0]);
    return code.ready === "yes" ? code : { ready: "no", message: `${booking.message}\n\n${code.message}` };
}

// ==UserScript==
// @name         Marchkov-Lite Safari
// @namespace    https://github.com/wearry01/marchkov-lite
// @version      0.8.2
// @description  北大班车取码与定位预约
// @match        https://wproc.pku.edu.cn/v2/site/index*
// @run-at       document-end
// @inject-into  content
// @noframes
// @grant        none
// ==/UserScript==

(() => {
"use strict";
/*
MIT License

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
// Campus outline © OpenStreetMap contributors · https://www.openstreetmap.org/copyright
const XINYANYUAN_BOUNDARY = [[40.1799305, 116.1496762], [40.1795043, 116.151028], [40.1793182, 116.1525223], [40.1792833, 116.1532714], [40.17946, 116.1551083], [40.1794834, 116.155519], [40.1793953, 116.1556356], [40.1795808, 116.1579632], [40.1797652, 116.1597405], [40.1802633, 116.1622774], [40.180078, 116.1627868], [40.1781082, 116.1631142], [40.1710116, 116.1643857], [40.1710394, 116.1630519], [40.171228, 116.1623959], [40.1710559, 116.1622635], [40.1696859, 116.1614049], [40.1701538, 116.1606557], [40.1705024, 116.1599479], [40.1706409, 116.1592287], [40.1720668, 116.1589957], [40.172036, 116.1585806], [40.17331, 116.1583653], [40.1730244, 116.1569551], [40.1729534, 116.1558933], [40.174183, 116.1556155], [40.1748142, 116.1553523], [40.1753349, 116.1548812], [40.1755567, 116.1545293], [40.1755395, 116.1526632], [40.1763781, 116.1526465], [40.1763909, 116.1501592], [40.1755051, 116.1503125], [40.1755027, 116.1501184], [40.178258, 116.1497114], [40.1799677, 116.1494589]];
const SAFARI_LAUNCH_URL = "https://wproc.pku.edu.cn/v2/site/index#marchkov=qr";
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

const RIDE_WINDOW_MS = 10 * 60 * 1000;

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
    const resource = nonnegativeInteger(reservation.resource_id);
    return { id, period, resource, departure, name, title: `${date} ${time} ${name}` };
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

function compareRideTimes(a, b, now) {
    return Math.abs(a.departure - now) - Math.abs(b.departure - now) || b.departure - a.departure;
}

async function findNearbyRideCode() {
    const { message, trips } = await activeTrips();
    if (message) {
        return { ready: "no", message };
    }
    const now = Date.now();
    const nearest = trips.filter(({ departure }) => Math.abs(departure - now) <= RIDE_WINDOW_MS)
        .sort((a, b) => compareRideTimes(a, b, now))[0];
    if (!nearest) {
        return { ready: "no", reason: "no_reservation", message: "当前没有临近或尚未发车的班车预约。" };
    }
    return reservedRideCode(nearest);
}

function reservedRideCode({ id, period, title }) {
    return requestRideCode({
        type: "0", id: String(id), hall_appointment_data_id: String(period),
    }, title);
}

function temporaryRideCode({ resource, date, time, title }) {
    return requestRideCode({
        type: "1", resource_id: String(resource), text: `${date} ${time}`,
    }, title, true);
}

async function requestRideCode(params, title, temporary = false) {
    const result = await requestWproc("get-sign-qrcode", params);
    const error = queryError(result);
    if (error) {
        const reason = cleanText(result.data?.m).slice(0, 160);
        return { ready: "no", message: [title, error, reason].filter(Boolean).join("\n") };
    }
    const code = result.data.d?.code;
    if (typeof code !== "string" || !code.trim()) {
        return { ready: "no", message: `${title}\nWProc 未返回有效的乘车码。\n状态 no_ride_code` };
    }
    // Preserve the exact service payload for the native QR encoder.
    return { ready: "yes", code, title: title.replace(/[/:\\]/g, "-"), temporary };
}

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
    const now = Date.now();
    const today = new Date(now);
    const schedules = new Map();
    const temporary = await nearbyTemporaryRide(direction, now, schedules);
    if (temporary) {
        return temporary;
    }
    const current = active.trips.filter((trip) => trip.departure > now && shuttleDirection(trip.name) === direction)
        .sort((first, second) => first.departure - second.departure);

    // The PKU booking guide covers today and the following seven days.
    for (let offset = 0; offset <= 7; offset += 1) {
        const date = dateInBeijing(offset, today);
        const reserved = current.find((trip) => dateInBeijing(0, new Date(trip.departure)) === date);
        if (reserved) {
            return reservedRideCode(reserved);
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

async function showBookingCode(booking, name) {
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
        return reservedRideCode({ id: booking.id, period: booking.period, title });
    }
    const active = await activeTrips();
    if (active.message) {
        return { ready: "no", message: active.message };
    }
    const matches = active.trips.filter((trip) => Math.floor(trip.departure / 60000) === departure / 60000
        && (trip.resource > 0 ? trip.resource === resource : trip.name === name));
    if (matches.length !== 1) {
        return { ready: "no", message: "班车系统暂未返回这班车的乘车码，请到班车系统的「我的预约」查看。" };
    }
    return reservedRideCode(matches[0]);
}

// XINYANYUAN_BOUNDARY is embedded from the public OpenStreetMap campus outline.
// Coordinates from Location.current() remain in this Scriptable runtime.
function bookingDirection(position, boundary = XINYANYUAN_BOUNDARY) {
    const { latitude, longitude, horizontalAccuracy } = position ?? {};
    if (![latitude, longitude, horizontalAccuracy].every(Number.isFinite)
        || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || horizontalAccuracy < 0) {
        return null;
    }

    const latitudeScale = 111195;
    const longitudeScale = latitudeScale * Math.cos(boundary[0][0] * Math.PI / 180);
    const points = boundary.map(([lat, lon]) => [(lon - longitude) * longitudeScale, (lat - latitude) * latitudeScale]);
    let inside = false;
    let distanceSquared = Infinity;
    for (let i = 0; i < points.length; i += 1) {
        const [x, y] = points[i];
        const [nextX, nextY] = points[(i + 1) % points.length];
        const dx = nextX - x;
        const dy = nextY - y;
        if ((y > 0) !== (nextY > 0) && x - y * dx / dy > 0) {
            inside = !inside;
        }
        const lengthSquared = dx * dx + dy * dy;
        if (lengthSquared === 0) {
            continue;
        }
        const fraction = Math.min(1, Math.max(0, -(x * dx + y * dy) / lengthSquared));
        distanceSquared = Math.min(distanceSquared, (x + fraction * dx) ** 2 + (y + fraction * dy) ** 2);
    }

    if (distanceSquared <= horizontalAccuracy ** 2) {
        return null;
    }
    return inside ? "to-yanyuan" : "to-xinyanyuan";
}

//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------

var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      module.exports = factory();
  }
}(function () {
    return qrcode;
}));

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

})();

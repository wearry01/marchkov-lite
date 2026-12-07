async function runCampusOperation(operation, input) {
    if (window.location.origin !== WPROC_ORIGIN) {
        return { ready: "no", message: "当前内置网页尚未进入班车系统。\n状态 wrong_origin" };
    }
    switch (operation) {
        case "session": {
            const error = queryError(await requestActiveReservations());
            return error ? { ready: "no", message: error } : { ready: "yes", message: "北大班车登录成功。" };
        }
        case "qr":
            return showNextRideCode(input);
        case "nearest":
            return planNearestBooking(input.direction, input.withCode);
        case "book":
            return submitBookingResult(input);
        case "book-code":
            return showBookingCode(input.booking, input.name);
        default:
            return { ready: "no", message: "快捷入口不可用。" };
    }
}

async function runCampusOperation(operation, input) {
    if (window.location.origin !== WPROC_ORIGIN) {
        return { ready: "no", message: "当前内置网页尚未进入班车系统。\n状态 wrong_origin" };
    }
    switch (operation) {
        case "qr":
            return showNextRideCode();
        case "nearest":
            return planNearestBooking(input);
        case "book":
            return { ready: "yes", message: await submitBooking(input) };
        default:
            return { ready: "no", message: "快捷入口不可用。" };
    }
}

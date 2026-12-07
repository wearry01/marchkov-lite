function drawBoardingCode({ code, title, temporary }) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
    const qr = qrcode(0, "M");
    qr.addData(code, "Byte");
    qr.make();
    const modules = qr.getModuleCount();
    const width = 640;
    const quietZone = 4;
    const scale = Math.floor((width - 48) / (modules + 2 * quietZone));
    const left = Math.floor((width - modules * scale) / 2);
    const top = 146 + quietZone * scale;
    const height = top + (modules + quietZone) * scale + 24;

    const image = new DrawContext();
    image.size = new Size(width, height);
    image.opaque = true;
    image.setFillColor(Color.white());
    image.fillRect(new Rect(0, 0, width, height));
    image.setFillColor(Color.black());
    for (let row = 0; row < modules; row += 1) {
        for (let column = 0; column < modules; column += 1) {
            if (qr.isDark(row, column)) {
                image.fillRect(new Rect(left + column * scale, top + row * scale, scale, scale));
            }
        }
    }

    image.setTextColor(Color.black());
    image.setTextAlignedCenter();
    image.setFont(Font.boldSystemFont(38));
    image.drawTextInRect(temporary ? "临时乘车码" : "班车乘车码", new Rect(24, 24, width - 48, 48));
    const label = title.replace(/^(\d{4}-\d{2}-\d{2} \d{2})-(\d{2}) /, "$1:$2 ");
    image.setFont(Font.systemFont(25));
    image.drawTextInRect(label, new Rect(32, 80, width - 64, 65));
    return image.getImage();
}

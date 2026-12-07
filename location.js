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

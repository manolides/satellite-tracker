/**
 * Satellite Tracker 3D Fork - Shared State & Polar-Safe Spherical Geometry Helpers
 */

var map3D = null;
var maps3dLib = null;
var markerLib = null;

var satellites3D = [];
var _trackUpdateCounter3D = -1;
var _lastSolarUpdate3D = 0;

// Solar & Night Layers
var nightPolygon3D = null;
var solarRedPolygons3D = [];
var solarYellowPolygons3D = [];
var isSolarDateCustom3D = false;
var customSolarDate3D = null;

// Night City Lights
var nightCityData = [];
var nightCityMarkers3D = [];

// Camera Mode State ('noon' | 'rotate' | 'intercept' | 'gimbal' | 'chase' | 'director' | 'free')
var currentCameraMode = 'rotate';
var chaseTargetSatName = 'PLEIADES NEO 3';
var rotateLng = -40;
var directorTimer = null;
var directorStepIdx = 0;
var interceptTarget3D = null;
var interceptLastPickMs = 0;
var isProgrammaticCameraMove = false;

/**
 * Generates a closed spherical ring of {lat, lng, altitude} coordinates around (lat, lng).
 * Used to render compact ground-clamped EO off-nadir footprints (10/20/30 deg).
 */
function createSphericalRing3D(centerLat, centerLng, radiusMeters, steps = 36, altitude = 0) {
    const center = new google.maps.LatLng(centerLat, centerLng);
    const ring = [];
    for (let i = 0; i <= steps; i++) {
        const heading = (360 * i) / steps;
        const p = google.maps.geometry.spherical.computeOffset(center, radiusMeters, heading);
        let lng = p.lng();
        // Prevent Polygon3DElement from wrapping a ribbon around the globe when a compact ring touches ±180°
        if (Math.abs(lng - centerLng) > 180) {
            lng = centerLng >= 0 ? 179.95 : -179.95;
        }
        ring.push({ lat: p.lat(), lng: lng, altitude: altitude });
    }
    return ring;
}

/**
 * Converts (lat, lng) in degrees to a 3D unit-sphere vector {x, y, z, id}.
 */
function latLngToVec3(lat, lng, id) {
    const rad = Math.PI / 180;
    const latR = lat * rad;
    const lngR = lng * rad;
    const cosLat = Math.cos(latR);
    return {
        x: cosLat * Math.cos(lngR),
        y: cosLat * Math.sin(lngR),
        z: Math.sin(latR),
        id: id
    };
}

/**
 * Clips a 3D spherical polygon against half-space sign * coord[axis] >= 0 (axis = 'x' or 'y').
 * Canonicalizes edge direction by vertex id so shared edges across adjacent polygons get bit-identical cut points.
 */
function clipSphericalPolyAxis(pts, axis, sign) {
    const n = pts.length;
    if (n === 0) return [];
    const out = [];
    const EPS = 1e-12;

    for (let i = 0; i < n; i++) {
        const curr = pts[i];
        const next = pts[(i + 1) % n];
        const dCurr = sign * curr[axis];
        const dNext = sign * next[axis];
        const inCurr = dCurr >= -EPS;

        if (inCurr) {
            out.push(curr);
        }

        if ((dCurr > EPS && dNext < -EPS) || (dCurr < -EPS && dNext > EPS)) {
            const first = curr.id <= next.id ? curr : next;
            const second = curr.id <= next.id ? next : curr;
            const vA = first[axis];
            const vB = second[axis];
            const t = vA / (vA - vB);

            let ix = first.x + t * (second.x - first.x);
            let iy = first.y + t * (second.y - first.y);
            let iz = first.z + t * (second.z - first.z);
            if (axis === 'x') ix = 0;
            else iy = 0;

            const len = Math.hypot(ix, iy, iz) || 1;
            ix /= len;
            iy /= len;
            iz /= len;

            const cutId = (first.id * 131071 + second.id * 524287 + (axis === 'x' ? 1 : 2));
            out.push({ x: ix, y: iy, z: iz, id: cutId });
        }
    }
    return out;
}

function vec3ToQuadrantLng(v, sx, sy) {
    const alpha = Math.atan2(Math.abs(v.y), Math.abs(v.x)) * (180 / Math.PI);
    if (sx > 0 && sy > 0) return alpha;
    if (sx < 0 && sy > 0) return Math.min(179.995, 180 - alpha);
    if (sx < 0 && sy < 0) return Math.max(-179.995, -180 + alpha);
    return -alpha;
}

/**
 * Clips a 3D spherical triangle/quad into the 4 Cartesian (x, y) quadrants so NO resulting
 * Polygon3DElement ever crosses ±180 deg or folds over the North/South Pole in (lng, lat) space.
 * Used by both the 64 km Night Shadow dome and Suncatcher's huge ~2,550 km polar-crossing horizon disk.
 */
function clipSphericalPolyToSafeCoords(polyVecs, alt) {
    const QUADRANTS = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1]
    ];
    const results = [];

    for (let q = 0; q < 4; q++) {
        const sx = QUADRANTS[q][0];
        const sy = QUADRANTS[q][1];

        const clippedX = clipSphericalPolyAxis(polyVecs, 'x', sx);
        if (clippedX.length < 3) continue;
        const clippedXY = clipSphericalPolyAxis(clippedX, 'y', sy);
        if (clippedXY.length < 3) continue;

        const dedup = [];
        for (let i = 0; i < clippedXY.length; i++) {
            const p = clippedXY[i];
            const prev = dedup.length > 0 ? dedup[dedup.length - 1] : clippedXY[clippedXY.length - 1];
            const dist = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
            if (dist > 1e-7) {
                dedup.push(p);
            }
        }
        if (dedup.length < 3) continue;

        const coords = [];
        const m = dedup.length;
        for (let i = 0; i < m; i++) {
            const v = dedup[i];
            const rXY = Math.hypot(v.x, v.y);
            if (rXY < 1e-6) {
                const poleLat = v.z >= 0 ? 89.992 : -89.992;
                const prev = dedup[(i - 1 + m) % m];
                const next = dedup[(i + 1) % m];
                const prevLng = vec3ToQuadrantLng(prev, sx, sy);
                const nextLng = vec3ToQuadrantLng(next, sx, sy);
                coords.push({ lat: poleLat, lng: prevLng, altitude: alt });
                coords.push({ lat: poleLat, lng: nextLng, altitude: alt });
            } else {
                const lat = Math.asin(Math.max(-1, Math.min(1, v.z))) * (180 / Math.PI);
                const lng = vec3ToQuadrantLng(v, sx, sy);
                coords.push({ lat, lng, altitude: alt });
            }
        }

        if (coords.length < 3) continue;

        let area2 = 0;
        for (let i = 0; i < coords.length; i++) {
            const a = coords[i];
            const b = coords[(i + 1) % coords.length];
            area2 += a.lng * b.lat - b.lng * a.lat;
        }
        if (Math.abs(area2) < 1e-5) continue;

        coords.push(coords[0]);
        results.push(coords);
    }

    return results;
}

/**
 * Splits a closed spherical circle of radiusMeters around (centerLat, centerLng) into antimeridian-safe
 * Polyline3DElement coordinate arrays so large rings (like Suncatcher's 23-deg horizon circle) never wrap across ±180°.
 */
function createAntimeridianSafeCircleArcs3D(centerLat, centerLng, radiusMeters, steps = 72, altitude = 0) {
    const center = new google.maps.LatLng(centerLat, centerLng);
    const arcs = [];
    let currentArc = [];

    for (let i = 0; i <= steps; i++) {
        const heading = (360 * i) / steps;
        const p = google.maps.geometry.spherical.computeOffset(center, radiusMeters, heading);
        const pt = { lat: p.lat(), lng: p.lng(), altitude: altitude };

        if (currentArc.length > 0) {
            const prev = currentArc[currentArc.length - 1];
            if (Math.abs(pt.lng - prev.lng) > 180) {
                // Split cleanly across ±180°
                const prevPos = prev.lng >= 0;
                const bPrev = prevPos ? 179.99 : -179.99;
                const bCurr = prevPos ? -179.99 : 179.99;
                const unwrappedNext = pt.lng + (prevPos ? 360 : -360);
                const denom = unwrappedNext - prev.lng;
                const t = Math.abs(denom) > 1e-9 ? ((prevPos ? 180 : -180) - prev.lng) / denom : 0.5;
                const midLat = prev.lat + Math.max(0, Math.min(1, t)) * (pt.lat - prev.lat);

                currentArc.push({ lat: midLat, lng: bPrev, altitude: altitude });
                if (currentArc.length >= 2) arcs.push(currentArc);
                currentArc = [{ lat: midLat, lng: bCurr, altitude: altitude }];
            }
        }
        currentArc.push(pt);
    }
    if (currentArc.length >= 2) arcs.push(currentArc);
    return arcs;
}

/**
 * Creates a lightweight SVG template element for Marker3DElement.
 */
function createSvgMarkerTemplate(svgMarkup) {
    const template = document.createElement('template');
    template.innerHTML = svgMarkup.trim();
    return template;
}

/**
 * Satellite Tracker 3D Fork - Airbus, Vantor 30cm & Project Suncatcher Orbital Tracking
 *
 * Zero-Blink + Smooth-Horizon Architecture for <gmp-map-3d>:
 * - In <gmp-map-3d>, mutating .coordinates or .outerCoordinates in-place on <gmp-polyline-3d> / <gmp-polygon-3d>
 *   tears down the active WebGL mesh while a background worker re-tessellates it, causing a 1-frame blink.
 * - To eliminate blinking completely:
 *   1. Suncatcher's ~5,100 km visibility cone uses Ping-Pong Double-Buffering (Buffer A <-> Buffer B swapped
 *      after 90 ms WebGL upload) on a calm 4-second cadence, with immutable style properties set only once at creation.
 *   2. Closed 360-deg inertial orbital rings (gmstNow) shift by < 0.1 deg over 20s, so ring geometry refreshes
 *      only once every 20 seconds via Ping-Pong Double-Buffering (110 ms overlap) — zero periodic blink.
 *   3. Horizon limb extinction updates strokeColor ONLY on the active buffer's rim segments whose alpha actually changed.
 */

const UNIFIED_ORBIT_STYLE_3D = {
    bodyFill: '#00ff66',
    panelFill: '#007a33',
    rgb: '0, 255, 102',
    futureMaxAlpha: 0.95,
    pastMaxAlpha: 0.92
};

const SUNCATCHER_STYLE_3D = {
    bodyFill: '#FF7700',
    panelFill: '#E65C00',
    strokeTrim: '#FFB347',
    rgb: '255, 128, 0',
    futureMaxAlpha: 0.96,
    pastMaxAlpha: 0.94,
    losFill: 'rgba(255, 118, 0, 0.26)',
    losStroke: 'rgba(255, 136, 0, 0.96)',
    losGlowStroke: 'rgba(255, 122, 0, 0.26)',
    losRingAltMeters: 66000
};

const R_EARTH_METERS_3D = 6371000;
const PAST_DOT_COUNT_3D = 46;
const FUTURE_SEG_COUNT_3D = 28;
const FUTURE_ORBIT_FRACTION_3D = 0.60;

let _lastFadeCamVec3D = null;

function getPositionAtTime3D(satrec, date) {
    const positionAndVelocity = satellite.propagate(satrec, date);
    const positionEci = positionAndVelocity.position;
    if (!positionEci) return null;

    const velocityEci = positionAndVelocity.velocity;
    const gmst = satellite.gstime(date);
    const positionGd = satellite.eciToGeodetic(positionEci, gmst);

    let speedKmS = 7.55;
    if (velocityEci) {
        speedKmS = Math.hypot(velocityEci.x, velocityEci.y, velocityEci.z);
    }

    return {
        lat: satellite.degreesLat(positionGd.latitude),
        lng: satellite.degreesLong(positionGd.longitude),
        altitudeKm: positionGd.height,
        speedKmS: speedKmS
    };
}

function makeRingPoint3D(lat, lng, altitudeMeters) {
    const rad = Math.PI / 180;
    const latR = lat * rad;
    const lngR = lng * rad;
    const cosLat = Math.cos(latR);
    const r = 1 + altitudeMeters / R_EARTH_METERS_3D;
    return {
        lat: lat,
        lng: lng,
        altitude: altitudeMeters,
        px: r * cosLat * Math.cos(lngR),
        py: r * cosLat * Math.sin(lngR),
        pz: r * Math.sin(latR),
        r: r
    };
}

function getInertialRingPoint3D(satrec, nowMs, offsetMin, gmstNow) {
    const pv = satellite.propagate(satrec, new Date(nowMs + offsetMin * 60000));
    if (!pv || !pv.position) return null;
    const gd = satellite.eciToGeodetic(pv.position, gmstNow);
    return makeRingPoint3D(
        satellite.degreesLat(gd.latitude),
        satellite.degreesLong(gd.longitude),
        Math.max(100000, gd.height * 1000)
    );
}

function getOrbitalPeriodMinutes3D(satrec) {
    if (satrec && typeof satrec.no === 'number' && satrec.no > 0) {
        return (2 * Math.PI) / satrec.no;
    }
    return 96.0;
}

function calculateFootprintRadius3D(altitudeKm, offNadirDeg) {
    const R_EARTH = 6371;
    const alpha = offNadirDeg * (Math.PI / 180);
    let term = ((R_EARTH + altitudeKm) / R_EARTH) * sinDegSafe(alpha);
    if (term > 1) term = 1;
    const beta = Math.asin(term) - alpha;
    return R_EARTH * beta * 1000;
}

function sinDegSafe(radVal) {
    return Math.sin(radVal);
}

function calculateVisibilityRadius3D(altitudeKm) {
    if (altitudeKm <= 0) return 0;
    const R_EARTH = 6371;
    const beta = Math.acos(R_EARTH / (R_EARTH + altitudeKm));
    return R_EARTH * beta * 1000;
}

function isSuncatcherItem3D(item) {
    return item.catNr === 100902 || (item.name && item.name.toUpperCase().includes('SUNCATCHER'));
}

function isSupportedPhase1Sat3D(item) {
    if (isSuncatcherItem3D(item)) return true;
    const u = (item.name || '').toUpperCase();
    return u.includes('PLEIADES NEO') || u.includes('WORLDVIEW-3') || u.includes('LEGION');
}

function getConstellationGroup(item) {
    if (isSuncatcherItem3D(item)) return 'Suncatcher';
    const u = (item.name || '').toUpperCase();
    if (u.includes('PLEIADES')) return 'Airbus';
    return 'Vantor';
}

function createSatelliteSvg(isSuncatcher) {
    if (isSuncatcher) {
        return `
            <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="-18 -18 36 36">
                <circle cx="0" cy="0" r="13" fill="rgba(255, 120, 0, 0.24)"/>
                <rect x="-15" y="-2.8" width="8" height="5.6" rx="1" fill="${SUNCATCHER_STYLE_3D.panelFill}" stroke="${SUNCATCHER_STYLE_3D.strokeTrim}" stroke-width="1.5"/>
                <rect x="7" y="-2.8" width="8" height="5.6" rx="1" fill="${SUNCATCHER_STYLE_3D.panelFill}" stroke="${SUNCATCHER_STYLE_3D.strokeTrim}" stroke-width="1.5"/>
                <polygon points="0,-6.2 6.2,0 0,6.2 -6.2,0" fill="${SUNCATCHER_STYLE_3D.bodyFill}" stroke="#ffe0b2" stroke-width="1.6"/>
            </svg>
        `;
    }
    return `
        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="-14 -14 28 28">
            <rect x="-12" y="-3" width="8" height="6" rx="1" fill="${UNIFIED_ORBIT_STYLE_3D.panelFill}" stroke="#ffffff" stroke-width="1.2"/>
            <rect x="4" y="-3" width="8" height="6" rx="1" fill="${UNIFIED_ORBIT_STYLE_3D.panelFill}" stroke="#ffffff" stroke-width="1.2"/>
            <rect x="-4" y="-4" width="8" height="8" rx="1.5" fill="${UNIFIED_ORBIT_STYLE_3D.bodyFill}" stroke="#ffffff" stroke-width="1.4"/>
        </svg>
    `;
}

function makeEmptyOrbitBuffer3D() {
    return {
        pastDots: [],
        futureSegs: [],
        activeFutureCount: 0,
        mounted: false
    };
}

function makeEmptyLosBuffer3D() {
    return {
        fillPool: [],
        glowPool: [],
        borderPool: []
    };
}

async function fetchTLEs3D() {
    try {
        const response = await fetch('../satellites.json?v=' + Date.now());
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();

        const filtered = data.filter(item => isSupportedPhase1Sat3D(item));

        satellites3D = filtered.map(item => {
            const isSuncatcher = isSuncatcherItem3D(item);
            const group = getConstellationGroup(item);
            return {
                name: item.name,
                group: group,
                isSuncatcher: isSuncatcher,
                catNr: item.catNr,
                line1: item.line1,
                line2: item.line2,
                enabled: true,
                satrec: satellite.twoline2satrec(item.line1, item.line2),
                lastPos: null,
                marker: null,
                // Ping-Pong Double-Buffered Orbit Rings (swapped every 20s with 110 ms overlap -> zero blink)
                orbitBuffers: [makeEmptyOrbitBuffer3D(), makeEmptyOrbitBuffer3D()],
                activeOrbitBufIdx: -1,
                _orbitSwapTimer: null,
                // Ping-Pong Double-Buffered EO & Suncatcher Footprints (zero blink)
                coneBuffers: [[], []],
                activeConeBufIdx: -1,
                _coneSwapTimer: null,
                losBuffers: [makeEmptyLosBuffer3D(), makeEmptyLosBuffer3D()],
                activeLosBufIdx: -1,
                _losSwapTimer: null
            };
        });

        satellites3D.forEach(sat => {
            if (sat.enabled) createVisuals3D(sat);
        });

        setupSatelliteOptionsUI3D();
        populateChaseSelector();
    } catch (err) {
        console.error('Error loading satellites.json in 3D mode:', err);
    } finally {
        updatePositions3D(null, true);
        setInterval(updatePositions3D, 1000);
    }
}

function ensureOrbitBufferAllocated3D(sat, buf) {
    if (buf.pastDots.length > 0) return;
    const { Polyline3DElement, AltitudeMode } = maps3dLib;
    const isSun = Boolean(sat.isSuncatcher);
    const style = isSun ? SUNCATCHER_STYLE_3D : UNIFIED_ORBIT_STYLE_3D;

    for (let i = 0; i < PAST_DOT_COUNT_3D; i++) {
        const dotSeg = new Polyline3DElement({
            strokeColor: `rgba(${style.rgb}, ${style.pastMaxAlpha})`,
            strokeWidth: isSun ? 3.5 : 3.2,
            geodesic: true,
            altitudeMode: AltitudeMode.ABSOLUTE,
            drawsOccludedSegments: false
        });
        dotSeg._anchorPts = null;
        dotSeg._lastAlpha = style.pastMaxAlpha;
        buf.pastDots.push(dotSeg);
    }

    for (let i = 0; i < 32; i++) {
        const seg = new Polyline3DElement({
            strokeColor: `rgba(${style.rgb}, ${style.futureMaxAlpha})`,
            strokeWidth: isSun ? 3.7 : 3.3,
            outerColor: 'rgba(0, 0, 0, 0.85)',
            outerWidth: 0.42,
            geodesic: true,
            altitudeMode: AltitudeMode.ABSOLUTE,
            drawsOccludedSegments: false
        });
        seg._anchorPts = null;
        seg._lastAlpha = style.futureMaxAlpha;
        buf.futureSegs.push(seg);
    }
}

function detachOrbitBuffer3D(buf) {
    if (!buf) return;
    buf.pastDots.forEach(p => { if (p.isConnected) p.remove(); });
    buf.futureSegs.forEach(p => { if (p.isConnected) p.remove(); });
    buf.mounted = false;
}

function detachLosBuffer3D(buf) {
    if (!buf) return;
    buf.fillPool.forEach(p => { if (p.isConnected) p.remove(); });
    buf.glowPool.forEach(l => { if (l.isConnected) l.remove(); });
    buf.borderPool.forEach(l => { if (l.isConnected) l.remove(); });
}

function createVisuals3D(sat) {
    const { Marker3DElement, AltitudeMode } = maps3dLib;
    const isSun = Boolean(sat.isSuncatcher);

    if (!sat.marker) {
        sat.marker = new Marker3DElement({
            position: { lat: 0, lng: 0, altitude: 600000 },
            altitudeMode: AltitudeMode.ABSOLUTE,
            extruded: true,
            label: sat.name
        });
        sat.marker.append(createSvgMarkerTemplate(createSatelliteSvg(isSun)));
        map3D.append(sat.marker);
    }
}

/**
 * Ping-pong double-buffered update for EO 10/20/30 deg footprint rings so they never blink on coordinate updates.
 */
function updateEOFootprintCones3D(sat, lat, lng, altitudeKm) {
    const { Polygon3DElement, AltitudeMode } = maps3dLib;
    const coneConfigs = [
        { angle: 10, stroke: 'rgba(0, 255, 136, 0.95)', fill: 'rgba(0, 255, 136, 0.22)' },
        { angle: 20, stroke: 'rgba(255, 225, 0, 0.90)', fill: 'rgba(255, 225, 0, 0.14)' },
        { angle: 30, stroke: 'rgba(255, 68, 68, 0.88)', fill: 'rgba(255, 68, 68, 0.10)' }
    ];

    const prevIdx = sat.activeConeBufIdx;
    const nextIdx = prevIdx === 0 ? 1 : 0;
    const nextCones = sat.coneBuffers[nextIdx];

    if (sat._coneSwapTimer) {
        clearTimeout(sat._coneSwapTimer);
        sat._coneSwapTimer = null;
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < 3; i++) {
        if (!nextCones[i]) {
            nextCones[i] = new Polygon3DElement({
                strokeColor: coneConfigs[i].stroke,
                strokeWidth: 2.2,
                fillColor: coneConfigs[i].fill,
                altitudeMode: AltitudeMode.CLAMP_TO_GROUND,
                drawsOccludedSegments: false
            });
        }
        const rMeters = calculateFootprintRadius3D(altitudeKm, coneConfigs[i].angle);
        nextCones[i].outerCoordinates = createSphericalRing3D(lat, lng, rMeters, 32, 0);
        if (!nextCones[i].isConnected) frag.appendChild(nextCones[i]);
    }
    if (frag.childNodes.length > 0) map3D.append(frag);

    sat.activeConeBufIdx = nextIdx;
    if (prevIdx !== -1 && prevIdx !== nextIdx) {
        const prevCones = sat.coneBuffers[prevIdx];
        sat._coneSwapTimer = setTimeout(() => {
            sat._coneSwapTimer = null;
            if (sat.activeConeBufIdx !== prevIdx) {
                prevCones.forEach(c => { if (c && c.isConnected) c.remove(); });
            }
        }, 75);
    }
}

/**
 * Ping-pong double-buffered update for Project Suncatcher's ~5,100 km visibility cone.
 * Builds new coordinates on the inactive buffer, mounts it, waits 85 ms for WebGL tessellation upload,
 * then detaches the previous buffer — eliminating 100% of cone blinking.
 */
function updateSuncatcherVisibilityFootprint3D(sat, lat, lng, altitudeKm) {
    const { Polygon3DElement, Polyline3DElement, AltitudeMode } = maps3dLib;
    const radiusMeters = calculateVisibilityRadius3D(altitudeKm);
    if (radiusMeters <= 0) return;

    const prevIdx = sat.activeLosBufIdx;
    const nextIdx = prevIdx === 0 ? 1 : 0;
    const nextBuf = sat.losBuffers[nextIdx];

    if (sat._losSwapTimer) {
        clearTimeout(sat._losSwapTimer);
        sat._losSwapTimer = null;
    }

    const SECTORS = 32;
    const ringAlt = SUNCATCHER_STYLE_3D.losRingAltMeters;
    const centerLL = new google.maps.LatLng(lat, lng);
    let vecId = 900000;
    const centerVec = latLngToVec3(lat, lng, vecId++);
    const rimVecs = [];

    for (let s = 0; s <= SECTORS; s++) {
        if (s === SECTORS) {
            rimVecs.push(rimVecs[0]);
        } else {
            const heading = (360 * s) / SECTORS;
            const p = google.maps.geometry.spherical.computeOffset(centerLL, radiusMeters, heading);
            rimVecs.push(latLngToVec3(p.lat(), p.lng(), vecId++));
        }
    }

    const frag = document.createDocumentFragment();
    let fillIdx = 0;
    for (let s = 0; s < SECTORS; s++) {
        const safePolys = clipSphericalPolyToSafeCoords([centerVec, rimVecs[s], rimVecs[s + 1]], 0);
        for (let k = 0; k < safePolys.length; k++) {
            while (nextBuf.fillPool.length <= fillIdx) {
                const poly = new Polygon3DElement({
                    fillColor: SUNCATCHER_STYLE_3D.losFill,
                    strokeColor: 'rgba(0, 0, 0, 0)',
                    strokeWidth: 0,
                    altitudeMode: AltitudeMode.CLAMP_TO_GROUND,
                    drawsOccludedSegments: false
                });
                nextBuf.fillPool.push(poly);
            }
            const poly = nextBuf.fillPool[fillIdx++];
            poly.outerCoordinates = safePolys[k];
            if (!poly.isConnected) frag.appendChild(poly);
        }
    }
    for (let k = fillIdx; k < nextBuf.fillPool.length; k++) {
        if (nextBuf.fillPool[k].isConnected) nextBuf.fillPool[k].remove();
    }

    const innerGlowArcs = createAntimeridianSafeCircleArcs3D(lat, lng, radiusMeters * 0.985, 90, ringAlt);
    for (let a = 0; a < innerGlowArcs.length; a++) {
        while (nextBuf.glowPool.length <= a) {
            const glowLine = new Polyline3DElement({
                strokeColor: SUNCATCHER_STYLE_3D.losGlowStroke,
                strokeWidth: 7.0,
                outerWidth: 0,
                geodesic: true,
                altitudeMode: AltitudeMode.ABSOLUTE,
                drawsOccludedSegments: false
            });
            nextBuf.glowPool.push(glowLine);
        }
        const glowLine = nextBuf.glowPool[a];
        glowLine.coordinates = innerGlowArcs[a];
        if (!glowLine.isConnected) frag.appendChild(glowLine);
    }
    for (let a = innerGlowArcs.length; a < nextBuf.glowPool.length; a++) {
        if (nextBuf.glowPool[a].isConnected) nextBuf.glowPool[a].remove();
    }

    const outerArcs = createAntimeridianSafeCircleArcs3D(lat, lng, radiusMeters, 90, ringAlt);
    for (let a = 0; a < outerArcs.length; a++) {
        while (nextBuf.borderPool.length <= a) {
            const borderLine = new Polyline3DElement({
                strokeColor: SUNCATCHER_STYLE_3D.losStroke,
                strokeWidth: 3.0,
                outerColor: 'rgba(0, 0, 0, 0.80)',
                outerWidth: 0.45,
                geodesic: true,
                altitudeMode: AltitudeMode.ABSOLUTE,
                drawsOccludedSegments: false
            });
            nextBuf.borderPool.push(borderLine);
        }
        const borderLine = nextBuf.borderPool[a];
        borderLine.coordinates = outerArcs[a];
        if (!borderLine.isConnected) frag.appendChild(borderLine);
    }
    for (let a = outerArcs.length; a < nextBuf.borderPool.length; a++) {
        if (nextBuf.borderPool[a].isConnected) nextBuf.borderPool[a].remove();
    }

    if (frag.childNodes.length > 0) map3D.append(frag);

    sat.activeLosBufIdx = nextIdx;
    if (prevIdx !== -1 && prevIdx !== nextIdx) {
        const prevBuf = sat.losBuffers[prevIdx];
        sat._losSwapTimer = setTimeout(() => {
            sat._losSwapTimer = null;
            if (sat.activeLosBufIdx !== prevIdx) {
                detachLosBuffer3D(prevBuf);
            }
        }, 85);
    }
}

function removeVisuals3D(sat) {
    if (sat._orbitSwapTimer) { clearTimeout(sat._orbitSwapTimer); sat._orbitSwapTimer = null; }
    if (sat._coneSwapTimer) { clearTimeout(sat._coneSwapTimer); sat._coneSwapTimer = null; }
    if (sat._losSwapTimer) { clearTimeout(sat._losSwapTimer); sat._losSwapTimer = null; }

    if (sat.marker) {
        sat.marker.remove();
        sat.marker = null;
    }
    sat.orbitBuffers.forEach(detachOrbitBuffer3D);
    sat.activeOrbitBufIdx = -1;

    sat.coneBuffers.forEach(arr => arr.forEach(c => { if (c && c.isConnected) c.remove(); }));
    sat.activeConeBufIdx = -1;

    sat.losBuffers.forEach(detachLosBuffer3D);
    sat.activeLosBufIdx = -1;
}

function getCameraVecEarthRadii3D() {
    if (!map3D || !map3D.center) return null;
    const c = map3D.center;
    const lat = (typeof c.lat === 'number' ? c.lat : 0) * (Math.PI / 180);
    const lng = (typeof c.lng === 'number' ? c.lng : 0) * (Math.PI / 180);
    const altR = (typeof c.altitude === 'number' ? c.altitude : 0) / R_EARTH_METERS_3D;
    const rangeR = (typeof map3D.range === 'number' && map3D.range > 0 ? map3D.range : 17200000) / R_EARTH_METERS_3D;
    const tilt = (typeof map3D.tilt === 'number' ? map3D.tilt : 0) * (Math.PI / 180);
    const heading = (typeof map3D.heading === 'number' ? map3D.heading : 0) * (Math.PI / 180);

    const cosLat = Math.cos(lat), sinLat = Math.sin(lat);
    const cosLng = Math.cos(lng), sinLng = Math.sin(lng);

    const upX = cosLat * cosLng, upY = cosLat * sinLng, upZ = sinLat;
    const eastX = -sinLng, eastY = cosLng, eastZ = 0;
    const northX = -sinLat * cosLng, northY = -sinLat * sinLng, northZ = cosLat;

    const cosH = Math.cos(heading), sinH = Math.sin(heading);
    const fwdX = cosH * northX + sinH * eastX;
    const fwdY = cosH * northY + sinH * eastY;
    const fwdZ = cosH * northZ + sinH * eastZ;

    const tScale = 1 + altR;
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const cx = tScale * upX + rangeR * (cosT * upX - sinT * fwdX);
    const cy = tScale * upY + rangeR * (cosT * upY - sinT * fwdY);
    const cz = tScale * upZ + rangeR * (cosT * upZ - sinT * fwdZ);
    const mag = Math.hypot(cx, cy, cz);

    return { x: cx, y: cy, z: cz, mag: mag };
}

function computeSegmentLimbFade3D(anchorPts, camVec) {
    if (!anchorPts || anchorPts.length === 0) return 0;
    if (!camVec || camVec.mag < 1.45) return 1;

    const closeZoomBypass = camVec.mag < 1.85 ? (1.85 - camVec.mag) / 0.40 : 0;

    const D = camVec.mag;
    let minCos = 2;
    let rAvg = 0;
    for (let i = 0; i < anchorPts.length; i++) {
        const pt = anchorPts[i];
        const cosT = (pt.px * camVec.x + pt.py * camVec.y + pt.pz * camVec.z) / (pt.r * D);
        if (cosT < minCos) minCos = cosT;
        rAvg += pt.r;
    }
    rAvg /= anchorPts.length;

    const cos0 = (rAvg / D) + 0.012;
    const span = 0.34;
    const u = Math.max(0, Math.min(1, (minCos - cos0) / span));
    const smooth = u * u * (3 - 2 * u);

    return closeZoomBypass > 0 ? Math.min(1, smooth + closeZoomBypass) : smooth;
}

/**
 * Applies smoothstep limb opacity to an orbit buffer, ONLY writing strokeColor/outerColor on segments
 * whose quantized alpha actually changed (never touches untouched interior front-hemisphere segments!).
 */
function applyBufferLimbFade3D(sat, buf, camVec) {
    if (!sat.enabled || !buf) return;
    const isSun = Boolean(sat.isSuncatcher);
    const style = isSun ? SUNCATCHER_STYLE_3D : UNIFIED_ORBIT_STYLE_3D;

    for (let i = 0; i < buf.pastDots.length; i++) {
        const dotSeg = buf.pastDots[i];
        const fade = dotSeg._anchorPts ? computeSegmentLimbFade3D(dotSeg._anchorPts, camVec) : 0;
        // Quantize to 25 smooth steps (0.04) so interior segments (fade=1) and back segments (fade=0) get ZERO writes
        const qFade = Math.round(fade * 25) / 25;
        const alpha = Number((style.pastMaxAlpha * qFade).toFixed(3));
        if (alpha !== dotSeg._lastAlpha) {
            dotSeg.strokeColor = `rgba(${style.rgb}, ${alpha})`;
            dotSeg._lastAlpha = alpha;
        }
    }

    for (let i = 0; i < buf.futureSegs.length; i++) {
        const seg = buf.futureSegs[i];
        const active = (i < buf.activeFutureCount && seg._anchorPts);
        const fade = active ? computeSegmentLimbFade3D(seg._anchorPts, camVec) : 0;
        const qFade = Math.round(fade * 25) / 25;
        const alpha = Number((style.futureMaxAlpha * qFade).toFixed(3));
        if (alpha !== seg._lastAlpha) {
            const outerAlpha = Number((0.85 * qFade * qFade).toFixed(3));
            seg.strokeColor = `rgba(${style.rgb}, ${alpha})`;
            seg.outerColor = `rgba(0, 0, 0, ${outerAlpha})`;
            seg._lastAlpha = alpha;
        }
    }
}

function refreshOrbitLimbFade3D() {
    if (!map3D || satellites3D.length === 0) return;
    const camVec = getCameraVecEarthRadii3D();
    if (!camVec) return;

    if (_lastFadeCamVec3D) {
        const dx = camVec.x - _lastFadeCamVec3D.x;
        const dy = camVec.y - _lastFadeCamVec3D.y;
        const dz = camVec.z - _lastFadeCamVec3D.z;
        if (dx * dx + dy * dy + dz * dz < 0.00025) return; // ~0.3 deg shift
    }
    _lastFadeCamVec3D = camVec;

    for (let i = 0; i < satellites3D.length; i++) {
        const sat = satellites3D[i];
        if (sat.enabled && sat.activeOrbitBufIdx !== -1) {
            applyBufferLimbFade3D(sat, sat.orbitBuffers[sat.activeOrbitBufIdx], camVec);
        }
    }
}

function updatePositions3D(overrideDate = null, forceAll = false) {
    if (!map3D || !maps3dLib) return;
    const now = overrideDate || new Date();

    if (!overrideDate) {
        _trackUpdateCounter3D++;
    }

    // Marker3DElement updates at 1 Hz (uniform transform, zero blink).
    // EO cones double-buffer swap every 2s; Suncatcher's 5,100 km cone double-buffer swaps every 4s;
    // Closed 360-deg inertial orbital rings double-buffer swap every 20s!
    const shouldUpdateEOCones = forceAll || (_trackUpdateCounter3D % 2 === 0);
    const shouldUpdateSuncatcherCone = forceAll || (_trackUpdateCounter3D % 4 === 0);
    const shouldUpdateTracks = forceAll || (_trackUpdateCounter3D % 20 === 0);

    const camVec = getCameraVecEarthRadii3D();
    _lastFadeCamVec3D = camVec;

    satellites3D.forEach(sat => {
        if (!sat.enabled) return;
        const pos = getPositionAtTime3D(sat.satrec, now);
        if (!pos) return;

        sat.lastPos = pos;
        const altMeters = Math.max(100000, pos.altitudeKm * 1000);

        // In 60-FPS Chase Cam, the animation loop drives the chased spacecraft marker continuously;
        // also refresh that single chased satellite's double-buffered cones (1s) and track seam (4s) so everything stays tightly aligned!
        const isSmoothChased = (
            typeof currentCameraMode === 'string' &&
            (currentCameraMode === 'chase' || (currentCameraMode === 'director' && typeof _directorSubMode3D === 'string' && _directorSubMode3D === 'chase')) &&
            sat.name === chaseTargetSatName
        );
        if (sat.marker && !isSmoothChased) {
            sat.marker.position = { lat: pos.lat, lng: pos.lng, altitude: altMeters };
        }

        if (sat.isSuncatcher) {
            if (shouldUpdateSuncatcherCone || (isSmoothChased && (_trackUpdateCounter3D % 2 === 0))) {
                updateSuncatcherVisibilityFootprint3D(sat, pos.lat, pos.lng, pos.altitudeKm);
            }
        } else if (shouldUpdateEOCones || isSmoothChased) {
            updateEOFootprintCones3D(sat, pos.lat, pos.lng, pos.altitudeKm);
        }

        if (shouldUpdateTracks || (isSmoothChased && (_trackUpdateCounter3D % 4 === 0))) {
            updateSingleOrbitTrack3D(sat, now, camVec, isSmoothChased);
        }
    });

    if (!overrideDate) {
        const nowMs = now.getTime();
        if (nowMs - _lastSolarUpdate3D >= 60000) {
            _lastSolarUpdate3D = nowMs;
            updateNightLayer3D(now);
            updateNightCityLights3D(now);
            const toggleSolar = document.getElementById('toggleSolar');
            if (toggleSolar && toggleSolar.checked) {
                updateSolarAngleLayer3D(isSolarDateCustom3D && customSolarDate3D ? customSolarDate3D : now);
            }
        }
    }
}

function splitRingPointsAtAntimeridian3D(pts) {
    const arcs = [];
    let current = [];

    for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        if (current.length > 0) {
            const prev = current[current.length - 1];
            if (Math.abs(pt.lng - prev.lng) > 180) {
                const prevPos = prev.lng >= 0;
                const bPrev = prevPos ? 179.99 : -179.99;
                const bCurr = prevPos ? -179.99 : 179.99;
                const unwrappedNext = pt.lng + (prevPos ? 360 : -360);
                const denom = unwrappedNext - prev.lng;
                const t = Math.abs(denom) > 1e-9 ? Math.max(0, Math.min(1, ((prevPos ? 180 : -180) - prev.lng) / denom)) : 0.5;
                const midLat = prev.lat + t * (pt.lat - prev.lat);
                const midAlt = prev.altitude + t * (pt.altitude - prev.altitude);

                current.push(makeRingPoint3D(midLat, bPrev, midAlt));
                if (current.length >= 2) arcs.push(current);
                current = [makeRingPoint3D(midLat, bCurr, midAlt)];
            }
        }
        current.push(pt);
    }
    if (current.length >= 2) arcs.push(current);
    return arcs;
}

/**
 * Ping-pong double-buffered update for a satellite's closed 360-deg inertial orbital ring.
 */
function updateSingleOrbitTrack3D(sat, now, camVec, isChased = false) {
    const { Polyline3DElement, AltitudeMode } = maps3dLib;
    const nowMs = now.getTime();
    const gmstNow = satellite.gstime(now);
    const periodMin = getOrbitalPeriodMinutes3D(sat.satrec);
    const futureSpanMin = periodMin * FUTURE_ORBIT_FRACTION_3D;
    const pastSpanMin = periodMin * (1 - FUTURE_ORBIT_FRACTION_3D);
    const isSun = Boolean(sat.isSuncatcher);
    const style = isSun ? SUNCATCHER_STYLE_3D : UNIFIED_ORBIT_STYLE_3D;

    const prevIdx = sat.activeOrbitBufIdx;
    const nextIdx = prevIdx === 0 ? 1 : 0;
    const nextBuf = sat.orbitBuffers[nextIdx];
    ensureOrbitBufferAllocated3D(sat, nextBuf);

    if (sat._orbitSwapTimer) {
        clearTimeout(sat._orbitSwapTimer);
        sat._orbitSwapTimer = null;
    }

    // 1. Trailing 40% dotted arc (-pastSpanMin .. 0)
    const pitchMin = (pastSpanMin - 0.5) / PAST_DOT_COUNT_3D;
    const dotLenMin = pitchMin * 0.36;
    for (let i = 0; i < PAST_DOT_COUNT_3D; i++) {
        const endMin = -(0.45 + i * pitchMin);
        const startMin = endMin - dotLenMin;
        const p0 = getInertialRingPoint3D(sat.satrec, nowMs, startMin, gmstNow);
        const p1 = getInertialRingPoint3D(sat.satrec, nowMs, endMin, gmstNow);
        const dotSeg = nextBuf.pastDots[i];

        if (p0 && p1 && Math.abs(p1.lng - p0.lng) <= 180) {
            dotSeg._anchorPts = [p0, p1];
            dotSeg.coordinates = [
                { lat: p0.lat, lng: p0.lng, altitude: p0.altitude },
                { lat: p1.lat, lng: p1.lng, altitude: p1.altitude }
            ];
        } else {
            dotSeg._anchorPts = null;
        }
    }

    // 2. Leading 60% solid forward arc partitioned into 28 contiguous sub-arcs
    // When actively chased, start +0.033 min (+2s) ahead so across the 4s double-buffer cycle the seam stays tucked inside the spacecraft icon!
    let segOutIdx = 0;
    const leadStartMin = isChased ? 0.033 : 0;
    const subSpanMin = (futureSpanMin - leadStartMin) / FUTURE_SEG_COUNT_3D;
    const SAMPLES_PER_SEG = 4;

    for (let s = 0; s < FUTURE_SEG_COUNT_3D; s++) {
        const mStart = leadStartMin + s * subSpanMin;
        const rawPts = [];
        for (let k = 0; k <= SAMPLES_PER_SEG; k++) {
            const m = mStart + (subSpanMin * k) / SAMPLES_PER_SEG;
            const pt = getInertialRingPoint3D(sat.satrec, nowMs, m, gmstNow);
            if (pt) rawPts.push(pt);
        }
        const subArcs = splitRingPointsAtAntimeridian3D(rawPts);
        for (let a = 0; a < subArcs.length; a++) {
            const arcPts = subArcs[a];
            while (nextBuf.futureSegs.length <= segOutIdx) {
                const extra = new Polyline3DElement({
                    strokeColor: `rgba(${style.rgb}, ${style.futureMaxAlpha})`,
                    strokeWidth: isSun ? 3.7 : 3.3,
                    outerColor: 'rgba(0, 0, 0, 0.85)',
                    outerWidth: 0.42,
                    geodesic: true,
                    altitudeMode: AltitudeMode.ABSOLUTE,
                    drawsOccludedSegments: false
                });
                extra._anchorPts = null;
                extra._lastAlpha = style.futureMaxAlpha;
                nextBuf.futureSegs.push(extra);
            }
            const seg = nextBuf.futureSegs[segOutIdx++];
            seg._anchorPts = [arcPts[0], arcPts[Math.floor(arcPts.length / 2)], arcPts[arcPts.length - 1]];
            seg.coordinates = arcPts.map(p => ({ lat: p.lat, lng: p.lng, altitude: p.altitude }));
        }
    }
    nextBuf.activeFutureCount = segOutIdx;

    // Set limb fade colors on nextBuf BEFORE mounting into DOM so it enters WebGL with exact alphas
    applyBufferLimbFade3D(sat, nextBuf, camVec || getCameraVecEarthRadii3D());

    const frag = document.createDocumentFragment();
    nextBuf.pastDots.forEach(p => { if (p._anchorPts && !p.isConnected) frag.appendChild(p); });
    for (let i = 0; i < nextBuf.activeFutureCount; i++) {
        if (!nextBuf.futureSegs[i].isConnected) frag.appendChild(nextBuf.futureSegs[i]);
    }
    for (let i = nextBuf.activeFutureCount; i < nextBuf.futureSegs.length; i++) {
        if (nextBuf.futureSegs[i].isConnected) nextBuf.futureSegs[i].remove();
    }
    if (frag.childNodes.length > 0) map3D.append(frag);
    nextBuf.mounted = true;

    sat.activeOrbitBufIdx = nextIdx;
    if (prevIdx !== -1 && prevIdx !== nextIdx) {
        const prevBuf = sat.orbitBuffers[prevIdx];
        sat._orbitSwapTimer = setTimeout(() => {
            sat._orbitSwapTimer = null;
            if (sat.activeOrbitBufIdx !== prevIdx) {
                detachOrbitBuffer3D(prevBuf);
            }
        }, 110);
    }
}

function toggleSatellite3D(sat, isEnabled) {
    sat.enabled = isEnabled;
    if (isEnabled) {
        createVisuals3D(sat);
        const now = new Date();
        const pos = getPositionAtTime3D(sat.satrec, now);
        if (pos) {
            sat.lastPos = pos;
            sat.marker.position = { lat: pos.lat, lng: pos.lng, altitude: Math.max(100000, pos.altitudeKm * 1000) };
            if (sat.isSuncatcher) {
                updateSuncatcherVisibilityFootprint3D(sat, pos.lat, pos.lng, pos.altitudeKm);
            } else {
                updateEOFootprintCones3D(sat, pos.lat, pos.lng, pos.altitudeKm);
            }
            updateSingleOrbitTrack3D(sat, now, getCameraVecEarthRadii3D());
        }
    } else {
        removeVisuals3D(sat);
    }
    populateChaseSelector();
}

function populateChaseSelector() {
    const select = document.getElementById('chaseSatSelect');
    if (!select) return;
    select.innerHTML = '';
    const enabledSats = satellites3D.filter(s => s.enabled);
    enabledSats.forEach(sat => {
        const opt = document.createElement('option');
        opt.value = sat.name;
        opt.textContent = `${sat.name} (${sat.group})`;
        if (sat.name === chaseTargetSatName) opt.selected = true;
        select.appendChild(opt);
    });
    if (enabledSats.length > 0 && !enabledSats.some(s => s.name === chaseTargetSatName)) {
        chaseTargetSatName = enabledSats[0].name;
    }
}

function setupSatelliteOptionsUI3D() {
    const listContainer = document.getElementById('sat-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    const groups = {
        'Airbus (30cm)': satellites3D.filter(s => s.group === 'Airbus'),
        'Vantor (30cm)': satellites3D.filter(s => s.group === 'Vantor'),
        'Project Suncatcher': satellites3D.filter(s => s.group === 'Suncatcher')
    };

    Object.entries(groups).forEach(([groupName, groupSats]) => {
        if (groupSats.length === 0) return;

        const groupDiv = document.createElement('div');
        groupDiv.className = 'sat-group';

        const header = document.createElement('div');
        header.className = 'sat-group-title';

        const groupCb = document.createElement('input');
        groupCb.type = 'checkbox';
        groupCb.checked = groupSats.every(s => s.enabled);

        const groupLabel = document.createElement('label');
        groupLabel.textContent = `${groupName} (${groupSats.length})`;

        header.appendChild(groupCb);
        header.appendChild(groupLabel);
        groupDiv.appendChild(header);

        const childCheckboxes = [];
        groupSats.forEach(sat => {
            const item = document.createElement('div');
            item.className = 'sat-item sat-item-child';

            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = sat.enabled;
            cb.id = `sat3d-${sat.catNr}`;

            const lbl = document.createElement('label');
            lbl.htmlFor = cb.id;
            lbl.textContent = sat.name;

            cb.addEventListener('change', (e) => {
                toggleSatellite3D(sat, e.target.checked);
                groupCb.checked = groupSats.every(s => s.enabled);
            });

            childCheckboxes.push(cb);
            item.appendChild(cb);
            item.appendChild(lbl);
            groupDiv.appendChild(item);
        });

        groupCb.addEventListener('change', (e) => {
            const checked = e.target.checked;
            groupSats.forEach((sat, idx) => {
                childCheckboxes[idx].checked = checked;
                toggleSatellite3D(sat, checked);
            });
        });

        listContainer.appendChild(groupDiv);
    });
}

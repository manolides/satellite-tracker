/**
 * Satellite Tracker 3D Fork - Solar Terminator, Night City Lights & Poor Sun Angle
 * Reuses pure astronomical math from ../solar.js and renders native 3D polygons, polylines & markers.
 */

const URBAN_LIGHTS_DATA_URL = 'urban-lights-data.json?v=2';

const NIGHT_SHELL_ALT_METERS = 64000; // 64 km watertight spherical dome: 100% above orbital clouds, ~550 km below LEO
const NIGHT_AZIMUTH_SECTORS = 90;     // 4-deg azimuth steps around anti-solar point -> silky-smooth polar twilight curvature
const METERS_PER_DEG_ARC = 111195;    // Spherical Earth arc length per degree

// Build 8 umbra rings (0..80 deg) + 28 raised-cosine twilight penumbra rings (80..96 deg)
// Raised cosine has zero slope at both 80 deg and 96 deg, eliminating Mach-band stripes even at grazing polar angles.
const NIGHT_RADIAL_RINGS = (() => {
    const rings = [];
    for (let d = 0; d < 80; d += 10) {
        rings.push({ r0: d, r1: d + 10, weight: 1.0 });
    }
    const TWILIGHT_START = 80.0;
    const TWILIGHT_SPAN = 16.0; // 80..96 deg (solar elevation +6 deg golden hour down to -10 deg nautical night)
    const TWILIGHT_STEPS = 28;
    const stepDeg = TWILIGHT_SPAN / TWILIGHT_STEPS;
    for (let i = 0; i < TWILIGHT_STEPS; i++) {
        const r0 = TWILIGHT_START + i * stepDeg;
        const r1 = r0 + stepDeg;
        const mid = 0.5 * (r0 + r1);
        const u = (mid - TWILIGHT_START) / TWILIGHT_SPAN; // 0..1
        const weight = 0.5 * (1 + Math.cos(Math.PI * u));
        rings.push({
            r0: Number(r0.toFixed(4)),
            r1: Number(r1.toFixed(4)),
            weight: Number(weight.toFixed(4))
        });
    }
    return rings;
})();

let nightQuadPool3D = [];
let nightShadowVisible3D = true;
let _lastNightCamSignature3D = null;
let solarBorderLines3D = [];

/**
 * Computes the camera's 3D orthonormal screen basis (right, up, out) in ECEF unit-sphere coordinates
 * plus zoom range so our Night Shadow dome can counter-compensate Google <gmp-map-3d>'s built-in
 * camera-locked top-left directional globe shader (preventing double-stacked pitch-black night quadrants).
 */
function getNightCameraBasis3D() {
    if (!map3D || !map3D.center) return null;
    const rad = Math.PI / 180;
    const c = map3D.center;
    const lat = (typeof c.lat === 'number' ? c.lat : 0) * rad;
    const lng = (typeof c.lng === 'number' ? c.lng : 0) * rad;
    const tilt = (typeof map3D.tilt === 'number' ? map3D.tilt : 0) * rad;
    const heading = (typeof map3D.heading === 'number' ? map3D.heading : 0) * rad;
    const range = (typeof map3D.range === 'number' && map3D.range > 0) ? map3D.range : 17200000;

    const cosLat = Math.cos(lat), sinLat = Math.sin(lat);
    const cosLng = Math.cos(lng), sinLng = Math.sin(lng);

    const upX = cosLat * cosLng, upY = cosLat * sinLng, upZ = sinLat;
    const eastX = -sinLng, eastY = cosLng, eastZ = 0;
    const northX = -sinLat * cosLng, northY = -sinLat * sinLng, northZ = cosLat;

    const cosH = Math.cos(heading), sinH = Math.sin(heading);
    const fwdX = cosH * northX + sinH * eastX;
    const fwdY = cosH * northY + sinH * eastY;
    const fwdZ = cosH * northZ + sinH * eastZ;

    const rightX = cosH * eastX - sinH * northX;
    const rightY = cosH * eastY - sinH * northY;
    const rightZ = cosH * eastZ - sinH * northZ;

    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const camOutX = cosT * upX - sinT * fwdX;
    const camOutY = cosT * upY - sinT * fwdY;
    const camOutZ = cosT * upZ - sinT * fwdZ;

    const camUpX = sinT * upX + cosT * fwdX;
    const camUpY = sinT * upY + cosT * fwdY;
    const camUpZ = sinT * upZ + cosT * fwdZ;

    // Google <gmp-map-3d>'s built-in zoomed-out globe shader lights from (-0.55 right + 0.45 up + 0.70 out)
    const lx = -0.55 * rightX + 0.45 * camUpX + 0.70 * camOutX;
    const ly = -0.55 * rightY + 0.45 * camUpY + 0.70 * camOutY;
    const lz = -0.55 * rightZ + 0.45 * camUpZ + 0.70 * camOutZ;

    const shaderMix = Math.max(0, Math.min(1, (range - 4000000) / 8000000));

    return {
        camOutX, camOutY, camOutZ,
        lx, ly, lz,
        range,
        shaderMix
    };
}

function computeCounterShadedNightFill3D(nx, ny, nz, twilightWeight, basis) {
    if (!basis) {
        const a = Number((0.72 * twilightWeight).toFixed(2));
        return `rgba(2, 6, 16, ${a})`;
    }

    const dLight = nx * basis.lx + ny * basis.ly + nz * basis.lz;
    const nzCam = nx * basis.camOutX + ny * basis.camOutY + nz * basis.camOutZ;

    // g in [0..1]: 1 where Google's natural globe shader is bright (upper-left/upper-right),
    // 0 where Google's natural globe shader already darkened the globe (lower-right).
    const g = Math.max(0, Math.min(1, (dLight + 0.16) / 0.92));

    // Gate midnight airglow lift to visible front hemisphere (nzCam > 0.03) so the 64 km shell never glows past the limb
    const uFront = Math.max(0, Math.min(1, (nzCam - 0.03) / 0.16));
    const frontMask = uFront * uFront * (3 - 2 * uFront);

    // Keep alpha >= 0.44 in the Google-shaded lower-right so our midnight-navy airglow fill lifts any #000000 void evenly
    const orbAlpha = 0.44 + 0.44 * Math.pow(g, 0.58);
    const closeAlpha = 0.52;
    const umbraAlpha = closeAlpha + (orbAlpha - closeAlpha) * basis.shaderMix;

    const qAlpha = Math.round(umbraAlpha * twilightWeight * 50) / 50; // 0.02 quantization
    const darkComp = (1 - g) * frontMask * basis.shaderMix * Math.sqrt(Math.max(0, twilightWeight));

    const r = Math.round(2 + 11 * darkComp);
    const gCh = Math.round(5 + 18 * darkComp);
    const b = Math.round(13 + 33 * darkComp);

    return `rgba(${r}, ${gCh}, ${b}, ${qAlpha})`;
}

function computePolyUnitCentroid3D(coords) {
    const rad = Math.PI / 180;
    let sx = 0, sy = 0, sz = 0;
    const count = coords.length > 1 ? coords.length - 1 : coords.length;
    for (let i = 0; i < count; i++) {
        const latR = coords[i].lat * rad;
        const lngR = coords[i].lng * rad;
        const cl = Math.cos(latR);
        sx += cl * Math.cos(lngR);
        sy += cl * Math.sin(lngR);
        sz += Math.sin(latR);
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    return { nx: sx / len, ny: sy / len, nz: sz / len };
}

function initSolarLayers3D() {
    updateNightLayer3D(new Date());
}

function ensureNightQuad3D(idx, fill, weight) {
    const { Polygon3DElement, AltitudeMode } = maps3dLib;
    while (nightQuadPool3D.length <= idx) {
        const poly = new Polygon3DElement({
            fillColor: fill,
            strokeColor: 'rgba(0, 0, 0, 0)',
            strokeWidth: 0,
            altitudeMode: AltitudeMode.ABSOLUTE,
            drawsOccludedSegments: false
        });
        poly._twilightWeight = 1.0;
        poly._nx = 0;
        poly._ny = 0;
        poly._nz = 1;
        poly._lastFill = fill;
        poly._active = false;
        nightQuadPool3D.push(poly);
    }
    const target = nightQuadPool3D[idx];
    target._twilightWeight = weight;
    target._active = true;
    if (nightShadowVisible3D && !target.isConnected) {
        map3D.append(target);
    }
    return target;
}

function refreshNightShaderCompensation3D(force = false) {
    if (!map3D || nightQuadPool3D.length === 0) return;
    const basis = getNightCameraBasis3D();
    if (!basis) return;

    if (!force && _lastNightCamSignature3D) {
        const dlx = basis.lx - _lastNightCamSignature3D.lx;
        const dly = basis.ly - _lastNightCamSignature3D.ly;
        const dlz = basis.lz - _lastNightCamSignature3D.lz;
        const dr = Math.abs(basis.range - _lastNightCamSignature3D.range);
        if ((dlx * dlx + dly * dly + dlz * dlz) < 0.0018 && dr < 350000) {
            return; // < ~2.4 deg camera shift and < 350 km zoom shift
        }
    }
    _lastNightCamSignature3D = { lx: basis.lx, ly: basis.ly, lz: basis.lz, range: basis.range };

    for (let i = 0; i < nightQuadPool3D.length; i++) {
        const p = nightQuadPool3D[i];
        if (!p._active) continue;
        const nextFill = computeCounterShadedNightFill3D(p._nx, p._ny, p._nz, p._twilightWeight, basis);
        if (nextFill !== p._lastFill) {
            p.fillColor = nextFill;
            p._lastFill = nextFill;
        }
    }
}

function updateNightOpacityForRange3D() {
    refreshNightShaderCompensation3D(false);
}

/**
 * Builds a polar spherical quad mesh centered on the anti-solar point at 64 km altitude,
 * quadrant-clipped (via shared clipSphericalPolyToSafeCoords in state-3d.js) so every Polygon3DElement
 * is 100% convex and artifact-free across poles and ±180°.
 */
function updateNightLayer3D(date) {
    if (!map3D || !maps3dLib) return;
    const sunPos = getSunPosition(date);
    const antiLat = -sunPos.lat;
    let antiLng = sunPos.lng + 180;
    if (antiLng > 180) antiLng -= 360;

    const antiCenter = new google.maps.LatLng(antiLat, antiLng);
    const basis = getNightCameraBasis3D();
    if (basis) {
        _lastNightCamSignature3D = { lx: basis.lx, ly: basis.ly, lz: basis.lz, range: basis.range };
    }
    const alt = NIGHT_SHELL_ALT_METERS;

    // Precompute ring unit-sphere vertex circles [ringBoundaryIdx][sectorIdx]
    const boundaryDegs = [0, ...NIGHT_RADIAL_RINGS.map(r => r.r1)];
    let nextVecId = 1;
    const centerVec = latLngToVec3(antiLat, antiLng, nextVecId++);

    const ringVecs = boundaryDegs.map(degArc => {
        const pts = [];
        const distMeters = degArc * METERS_PER_DEG_ARC;
        for (let s = 0; s <= NIGHT_AZIMUTH_SECTORS; s++) {
            if (s === NIGHT_AZIMUTH_SECTORS) {
                pts.push(pts[0]); // Exact bit-for-bit closure at 360 deg === 0 deg
            } else if (degArc === 0) {
                pts.push(centerVec);
            } else {
                const heading = (360 * s) / NIGHT_AZIMUTH_SECTORS;
                const p = google.maps.geometry.spherical.computeOffset(antiCenter, distMeters, heading);
                pts.push(latLngToVec3(p.lat(), p.lng(), nextVecId++));
            }
        }
        return pts;
    });

    let quadIdx = 0;
    for (let r = 0; r < NIGHT_RADIAL_RINGS.length; r++) {
        const ringCfg = NIGHT_RADIAL_RINGS[r];
        const innerPts = ringVecs[r];
        const outerPts = ringVecs[r + 1];

        for (let s = 0; s < NIGHT_AZIMUTH_SECTORS; s++) {
            const rawPoly = (r === 0)
                ? [innerPts[0], outerPts[s], outerPts[s + 1]]
                : [innerPts[s], outerPts[s], outerPts[s + 1], innerPts[s + 1]];

            const safePolys = clipSphericalPolyToSafeCoords(rawPoly, alt);
            for (let pIdx = 0; pIdx < safePolys.length; pIdx++) {
                const coords = safePolys[pIdx];
                const cVec = computePolyUnitCentroid3D(coords);
                const fill = computeCounterShadedNightFill3D(cVec.nx, cVec.ny, cVec.nz, ringCfg.weight, basis);
                const q = ensureNightQuad3D(quadIdx++, fill, ringCfg.weight);
                q._nx = cVec.nx;
                q._ny = cVec.ny;
                q._nz = cVec.nz;
                if (q._lastFill !== fill) {
                    q.fillColor = fill;
                    q._lastFill = fill;
                }
                q.outerCoordinates = coords;
            }
        }
    }

    for (let k = quadIdx; k < nightQuadPool3D.length; k++) {
        nightQuadPool3D[k]._active = false;
        if (nightQuadPool3D[k].isConnected) {
            nightQuadPool3D[k].remove();
        }
    }
}

function setNightShadowVisible3D(visible) {
    nightShadowVisible3D = visible;
    nightQuadPool3D.forEach(poly => {
        if (visible && poly._active) {
            if (!poly.isConnected) map3D.append(poly);
        } else {
            poly.remove();
        }
    });
}

/**
 * Multi-layer "Earth at Night" urban illumination system:
 *  1. ~3,070 4-tier asymmetric multi-core glowing city clusters (pooled Marker3DElement billboards)
 *  2. ~2,400 feathered suburban sprawl glow clusters Halton-sampled inside real Natural Earth urban_areas polygons
 *  3. ~960 delicate overland-verified curved megalopolis highway/valley corridor filaments
 */
let urbanCorridorEntries3D = [];
let _cityTemplateCache3D = null;
let _nightLightsHighDetailLOD = false;

function getCityLightTemplates3D() {
    if (_cityTemplateCache3D) return _cityTemplateCache3D;

    const buildRotatedMegacity = (deg) => createSvgMarkerTemplate(`
        <svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 34 34">
            <g transform="rotate(${deg} 17 17)">
                <circle cx="17" cy="17" r="16.2" fill="rgba(255, 136, 24, 0.13)"/>
                <circle cx="17" cy="17" r="12.0" fill="rgba(255, 158, 38, 0.18)"/>
                <ellipse cx="17.6" cy="17" rx="10.2" ry="6.2" fill="rgba(255, 178, 50, 0.25)"/>
                <ellipse cx="16.4" cy="17.5" rx="6.0" ry="9.4" fill="rgba(255, 185, 58, 0.20)"/>
                <circle cx="17" cy="17" r="5.8" fill="rgba(255, 214, 98, 0.56)"/>
                <circle cx="11.4" cy="14.2" r="1.75" fill="rgba(255, 224, 135, 0.85)"/>
                <circle cx="22.4" cy="19.1" r="1.85" fill="rgba(255, 224, 135, 0.84)"/>
                <circle cx="14.4" cy="22.1" r="1.45" fill="rgba(255, 216, 122, 0.78)"/>
                <circle cx="20.6" cy="12.6" r="1.40" fill="rgba(255, 216, 122, 0.76)"/>
                <circle cx="17" cy="17" r="2.85" fill="#fff9e2"/>
            </g>
        </svg>
    `);

    const buildRotatedMajorMetro = (deg) => createSvgMarkerTemplate(`
        <svg xmlns="http://www.w3.org/2000/svg" width="23" height="23" viewBox="0 0 23 23">
            <g transform="rotate(${deg} 11.5 11.5)">
                <circle cx="11.5" cy="11.5" r="10.8" fill="rgba(255, 145, 30, 0.15)"/>
                <ellipse cx="11.8" cy="11.5" rx="7.2" ry="4.7" fill="rgba(255, 182, 56, 0.29)"/>
                <circle cx="11.5" cy="11.5" r="4.0" fill="rgba(255, 212, 95, 0.55)"/>
                <circle cx="7.9" cy="10.0" r="1.25" fill="rgba(255, 220, 126, 0.80)"/>
                <circle cx="15.1" cy="13.1" r="1.20" fill="rgba(255, 220, 126, 0.78)"/>
                <circle cx="11.5" cy="11.5" r="2.15" fill="#fff3c9"/>
            </g>
        </svg>
    `);

    const tier2Regional = createSvgMarkerTemplate(`
        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 13 13">
            <circle cx="6.5" cy="6.5" r="5.8" fill="rgba(255, 160, 38, 0.18)"/>
            <circle cx="6.5" cy="6.5" r="3.1" fill="rgba(255, 198, 72, 0.42)"/>
            <circle cx="6.5" cy="6.5" r="1.45" fill="#ffeba8"/>
        </svg>
    `);

    const tier1Town = createSvgMarkerTemplate(`
        <svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8">
            <circle cx="4" cy="4" r="3.4" fill="rgba(255, 168, 45, 0.21)"/>
            <circle cx="4" cy="4" r="1.05" fill="rgba(255, 224, 140, 0.88)"/>
        </svg>
    `);

    // Tier 0: Soft feathered suburban sprawl glow cloud (sampled inside real urban_areas polygons; zero hard GIS edges)
    const buildRotatedSprawlHaze = (deg) => createSvgMarkerTemplate(`
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">
            <g transform="rotate(${deg} 9 9)">
                <ellipse cx="9" cy="9" rx="8.4" ry="6.2" fill="rgba(255, 152, 34, 0.12)"/>
                <ellipse cx="9.4" cy="8.8" rx="5.0" ry="3.6" fill="rgba(255, 184, 58, 0.20)"/>
                <circle cx="6.8" cy="8.2" r="0.85" fill="rgba(255, 215, 118, 0.62)"/>
                <circle cx="11.3" cy="9.7" r="0.80" fill="rgba(255, 215, 118, 0.58)"/>
                <circle cx="9.1" cy="10.4" r="0.65" fill="rgba(255, 205, 100, 0.52)"/>
            </g>
        </svg>
    `);

    _cityTemplateCache3D = {
        4: [0, 65, 135, 215].map(buildRotatedMegacity),
        3: [15, 95, 175, 255].map(buildRotatedMajorMetro),
        2: [tier2Regional],
        1: [tier1Town],
        0: [0, 50, 110, 170].map(buildRotatedSprawlHaze)
    };
    return _cityTemplateCache3D;
}

async function loadNightCityData() {
    try {
        const resp = await fetch(URBAN_LIGHTS_DATA_URL);
        if (!resp.ok) return;
        const data = await resp.json();

        nightCityData = (data.cities || []).map((c, idx) => ({
            lat: c[0],
            lng: c[1],
            tier: c[2],
            orbitVis: c[3] === 1,
            variantIdx: idx,
            _marker: null,
            _attached: false
        }));

        urbanCorridorEntries3D = (data.corridors || []).map(c => ({
            lat: c[2],
            lng: c[3],
            coords: [
                { lat: c[0], lng: c[1], altitude: 0 },
                { lat: c[2], lng: c[3], altitude: 0 },
                { lat: c[4], lng: c[5], altitude: 0 }
            ],
            _line: null,
            _attached: false
        }));

        _nightLightsHighDetailLOD = !!(map3D && map3D.range > 0 && map3D.range < 8500000);
        updateNightCityLights3D(new Date());
    } catch (e) {
        console.warn('Could not load urban night lights dataset:', e);
    }
}

function getSolarElevationDeg(lat, lng, sunPos) {
    const rad = Math.PI / 180;
    const sinEl = Math.sin(lat * rad) * Math.sin(sunPos.lat * rad) +
        Math.cos(lat * rad) * Math.cos(sunPos.lat * rad) * Math.cos((lng - sunPos.lng) * rad);
    return Math.asin(Math.max(-1, Math.min(1, sinEl))) * (180 / Math.PI);
}

function clearNightCityLights3D() {
    nightCityData.forEach(c => {
        if (c._attached && c._marker) {
            c._marker.remove();
            c._attached = false;
        }
    });
    urbanCorridorEntries3D.forEach(c => {
        if (c._attached && c._line) {
            c._line.remove();
            c._attached = false;
        }
    });
    nightCityMarkers3D = [];
}

function updateNightCityLights3D(date) {
    const toggle = document.getElementById('toggleCityLights');
    if (!toggle || !toggle.checked || !map3D || !maps3dLib || nightCityData.length === 0) {
        clearNightCityLights3D();
        return;
    }

    const { Marker3DElement, Polyline3DElement, AltitudeMode } = maps3dLib;
    const sunPos = getSunPosition(date);
    const templates = getCityLightTemplates3D();
    const frag = document.createDocumentFragment();
    let hasAdditions = false;

    // 1. Delicate Overland Megalopolis Highway/Valley Filaments
    for (let i = 0; i < urbanCorridorEntries3D.length; i++) {
        const c = urbanCorridorEntries3D[i];
        const el = getSolarElevationDeg(c.lat, c.lng, sunPos);
        const shouldShow = el < -3.6;

        if (shouldShow && !c._attached) {
            if (!c._line) {
                c._line = new Polyline3DElement({
                    strokeColor: 'rgba(255, 175, 52, 0.30)',
                    strokeWidth: 1.1,
                    altitudeMode: AltitudeMode.CLAMP_TO_GROUND,
                    drawsOccludedSegments: false
                });
                c._line.coordinates = c.coords;
            }
            frag.appendChild(c._line);
            c._attached = true;
            hasAdditions = true;
        } else if (!shouldShow && c._attached && c._line) {
            c._line.remove();
            c._attached = false;
        }
    }

    // 2. 5-Tier Multi-Core City Clusters & Feathered Interior Urban Sprawl Clouds
    for (let i = 0; i < nightCityData.length; i++) {
        const city = nightCityData[i];
        const elThreshold = city.tier >= 3 ? -1.2 : (city.tier === 2 ? -2.5 : -3.6);
        const lodAllowed = city.orbitVis || _nightLightsHighDetailLOD;
        const shouldShow = lodAllowed && getSolarElevationDeg(city.lat, city.lng, sunPos) < elThreshold;

        if (shouldShow && !city._attached) {
            if (!city._marker) {
                const m = new Marker3DElement({
                    position: { lat: city.lat, lng: city.lng, altitude: 0 },
                    altitudeMode: AltitudeMode.CLAMP_TO_GROUND
                });
                const tierSet = templates[city.tier] || templates[1];
                const tmpl = tierSet[city.variantIdx % tierSet.length];
                m.append(tmpl.cloneNode(true));
                city._marker = m;
            }
            frag.appendChild(city._marker);
            city._attached = true;
            hasAdditions = true;
        } else if (!shouldShow && city._attached && city._marker) {
            city._marker.remove();
            city._attached = false;
        }
    }

    if (hasAdditions) {
        map3D.append(frag);
    }
}

/**
 * Dynamically reveals ~940 extra regional/suburban infill towns when zooming below 8,500 km,
 * with hysteresis at 9,300 km so orbital views stay crisp and lacy.
 */
function updateNightLightsLODForRange3D() {
    if (!map3D || nightCityData.length === 0) return;
    const r = map3D.range;
    if (!r || r <= 0) return;

    let wantHighDetail = _nightLightsHighDetailLOD;
    if (!_nightLightsHighDetailLOD && r < 8500000) {
        wantHighDetail = true;
    } else if (_nightLightsHighDetailLOD && r > 9300000) {
        wantHighDetail = false;
    }

    if (wantHighDetail !== _nightLightsHighDetailLOD) {
        _nightLightsHighDetailLOD = wantHighDetail;
        const toggle = document.getElementById('toggleCityLights');
        if (toggle && toggle.checked) {
            updateNightCityLights3D(new Date());
        }
    }
}

function setNightCityLightsVisible3D(visible) {
    if (visible) {
        updateNightCityLights3D(new Date());
    } else {
        clearNightCityLights3D();
    }
}

function clearSolarAngleLayers3D() {
    solarRedPolygons3D.forEach(p => p.remove());
    solarYellowPolygons3D.forEach(p => p.remove());
    solarBorderLines3D.forEach(l => l.remove());
    solarRedPolygons3D = [];
    solarYellowPolygons3D = [];
    solarBorderLines3D = [];
}

/**
 * Builds 4 clean 90-degree quadrant fill polygons for a latitude band [latMin, latMax] (with strokeWidth: 0
 * so no vertical meridian seam strokes ever appear at ±180°) plus crisp parallel Polyline3DElement borders.
 */
function addLatitudeBand3D(latMin, latMax, fillColor, strokeColor, targetArr) {
    if (latMax - latMin < 0.4) return;
    const { Polygon3DElement, Polyline3DElement, AltitudeMode } = maps3dLib;

    const minClamped = Math.max(-89.95, Math.min(89.95, latMin));
    const maxClamped = Math.max(-89.95, Math.min(89.95, latMax));

    // 4 safe 90-deg longitude quadrants so Earcut in (lng, lat) never spans 360 deg or crosses ±180 deg
    const lngQuadrants = [
        [-179.99, -90],
        [-90, 0],
        [0, 90],
        [90, 179.99]
    ];

    lngQuadrants.forEach(([l0, l1]) => {
        const pts = [];
        const steps = 12;
        for (let i = 0; i <= steps; i++) {
            pts.push({ lat: minClamped, lng: l0 + ((l1 - l0) * i) / steps, altitude: 0 });
        }
        for (let i = steps; i >= 0; i--) {
            pts.push({ lat: maxClamped, lng: l0 + ((l1 - l0) * i) / steps, altitude: 0 });
        }
        pts.push(pts[0]);

        const poly = new Polygon3DElement({
            fillColor,
            strokeColor: 'rgba(0, 0, 0, 0)',
            strokeWidth: 0,
            altitudeMode: AltitudeMode.CLAMP_TO_GROUND,
            drawsOccludedSegments: false
        });
        poly.outerCoordinates = pts;
        map3D.append(poly);
        targetArr.push(poly);
    });

    // Draw horizontal parallel border circles (excluding ±90 deg poles themselves)
    [minClamped, maxClamped].forEach(borderLat => {
        if (Math.abs(borderLat) >= 89.5) return;
        // Split parallel circle into East [0..179.99] and West [-179.99..0] polylines so ±180 never wraps
        [[-179.99, 0], [0, 179.99]].forEach(([lStart, lEnd]) => {
            const lineCoords = [];
            for (let i = 0; i <= 36; i++) {
                lineCoords.push({
                    lat: borderLat,
                    lng: lStart + ((lEnd - lStart) * i) / 36,
                    altitude: 0
                });
            }
            const line = new Polyline3DElement({
                strokeColor,
                strokeWidth: 2.0,
                altitudeMode: AltitudeMode.CLAMP_TO_GROUND,
                drawsOccludedSegments: false
            });
            line.coordinates = lineCoords;
            map3D.append(line);
            solarBorderLines3D.push(line);
        });
    });
}

function updateSolarAngleLayer3D(date) {
    clearSolarAngleLayers3D();
    if (!map3D || !maps3dLib) return;

    const sunPos = getSunPosition(date);
    const declination = sunPos.lat;
    const threshold = 30;
    const maxElevation = 90 - Math.abs(declination);

    if (maxElevation < threshold) {
        addLatitudeBand3D(-89.95, 89.95, 'rgba(255, 30, 30, 0.28)', 'rgba(255, 70, 70, 0.85)', solarRedPolygons3D);
        return;
    }

    const noonGoodStart = Math.max(-89.95, declination - (90 - threshold));
    const noonGoodEnd = Math.min(89.95, declination + (90 - threshold));

    if (noonGoodStart > -89.95) {
        addLatitudeBand3D(-89.95, noonGoodStart, 'rgba(255, 30, 30, 0.28)', 'rgba(255, 70, 70, 0.85)', solarRedPolygons3D);
    }
    if (noonGoodEnd < 89.95) {
        addLatitudeBand3D(noonGoodEnd, 89.95, 'rgba(255, 30, 30, 0.28)', 'rgba(255, 70, 70, 0.85)', solarRedPolygons3D);
    }

    // Marginal (~10:30 AM solar time) yellow bands
    const rad = Math.PI / 180;
    const hRad = 22.5 * rad;
    const decRad = declination * rad;
    const sin30 = 0.5;
    let minGoodLat = 90;
    let maxGoodLat = -90;

    for (let lat = -89.5; lat <= 89.5; lat += 0.5) {
        const latRad = lat * rad;
        const sinEl = Math.sin(latRad) * Math.sin(decRad) +
            Math.cos(latRad) * Math.cos(decRad) * Math.cos(hRad);
        if (sinEl >= sin30) {
            if (lat < minGoodLat) minGoodLat = lat;
            if (lat > maxGoodLat) maxGoodLat = lat;
        }
    }

    if (minGoodLat <= maxGoodLat) {
        if (minGoodLat > noonGoodStart) {
            addLatitudeBand3D(noonGoodStart, minGoodLat, 'rgba(255, 175, 0, 0.26)', 'rgba(255, 200, 0, 0.85)', solarYellowPolygons3D);
        }
        if (maxGoodLat < noonGoodEnd) {
            addLatitudeBand3D(maxGoodLat, noonGoodEnd, 'rgba(255, 175, 0, 0.26)', 'rgba(255, 200, 0, 0.85)', solarYellowPolygons3D);
        }
    }
}

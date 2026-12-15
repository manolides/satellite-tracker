/**
 * Satellite Tracker 3D Fork - Main Entry Point & Multi-Mode 3D Camera Director
 * Initializes Map3DElement, basemap/contrast controls, and 7 orbital & tasking camera modes.
 */

const ORBITAL_GLOBAL_RANGE = 17200000; // High-orbit full-Earth globe view with breathing room for 3D LEO rings on 16:9
const ORBITAL_FALLBACK_RANGE = 15800000;

// Global metros, islands & landmarks scanned continuously by "Live Intercept" & "Gimbal Lock"
const WORLD_INTERCEPT_TARGETS_3D = [
    { name: 'NEW YORK', lat: 40.71, lng: -74.01 },
    { name: 'BOSTON', lat: 42.36, lng: -71.06 },
    { name: 'CHICAGO', lat: 41.88, lng: -87.63 },
    { name: 'LOS ANGELES', lat: 34.05, lng: -118.24 },
    { name: 'SAN FRANCISCO', lat: 37.77, lng: -122.42 },
    { name: 'WASHINGTON DC', lat: 38.91, lng: -77.04 },
    { name: 'ATLANTA', lat: 33.75, lng: -84.39 },
    { name: 'DALLAS', lat: 32.78, lng: -96.80 },
    { name: 'DENVER', lat: 39.74, lng: -104.99 },
    { name: 'MIAMI', lat: 25.76, lng: -80.19 },
    { name: 'SEATTLE', lat: 47.61, lng: -122.33 },
    { name: 'HOUSTON', lat: 29.76, lng: -95.37 },
    { name: 'TORONTO', lat: 43.65, lng: -79.38 },
    { name: 'MONTREAL', lat: 45.50, lng: -73.57 },
    { name: 'VANCOUVER', lat: 49.28, lng: -123.12 },
    { name: 'ANCHORAGE', lat: 61.22, lng: -149.90 },
    { name: 'HONOLULU', lat: 21.31, lng: -157.86 },
    { name: 'HAVANA', lat: 23.11, lng: -82.37 },
    { name: 'SAN JUAN', lat: 18.47, lng: -66.11 },
    { name: 'PANAMA CITY', lat: 8.98, lng: -79.52 },
    { name: 'MEXICO CITY', lat: 19.43, lng: -99.13 },
    { name: 'MONTERREY', lat: 25.69, lng: -100.32 },
    { name: 'BOGOTA', lat: 4.71, lng: -74.07 },
    { name: 'CARACAS', lat: 10.48, lng: -66.90 },
    { name: 'QUITO', lat: -0.18, lng: -78.47 },
    { name: 'LIMA', lat: -12.05, lng: -77.04 },
    { name: 'LA PAZ', lat: -16.49, lng: -68.12 },
    { name: 'SAO PAULO', lat: -23.55, lng: -46.63 },
    { name: 'RIO DE JANEIRO', lat: -22.91, lng: -43.17 },
    { name: 'BRASILIA', lat: -15.79, lng: -47.88 },
    { name: 'RECIFE', lat: -8.05, lng: -34.88 },
    { name: 'BUENOS AIRES', lat: -34.60, lng: -58.38 },
    { name: 'SANTIAGO', lat: -33.45, lng: -70.67 },
    { name: 'USHUAIA', lat: -54.80, lng: -68.30 },
    { name: 'REYKJAVIK', lat: 64.15, lng: -21.94 },
    { name: 'NUUK', lat: 64.18, lng: -51.72 },
    { name: 'DUBLIN', lat: 53.35, lng: -6.26 },
    { name: 'EDINBURGH', lat: 55.95, lng: -3.19 },
    { name: 'LONDON', lat: 51.51, lng: -0.13 },
    { name: 'PARIS', lat: 48.86, lng: 2.35 },
    { name: 'MADRID', lat: 40.42, lng: -3.70 },
    { name: 'BARCELONA', lat: 41.39, lng: 2.17 },
    { name: 'LISBON', lat: 38.72, lng: -9.14 },
    { name: 'AMSTERDAM', lat: 52.37, lng: 4.90 },
    { name: 'BRUSSELS', lat: 50.85, lng: 4.35 },
    { name: 'BERLIN', lat: 52.52, lng: 13.40 },
    { name: 'FRANKFURT', lat: 50.11, lng: 8.68 },
    { name: 'MUNICH & ALPS', lat: 48.14, lng: 11.58 },
    { name: 'ZURICH', lat: 47.37, lng: 8.54 },
    { name: 'MILAN', lat: 45.46, lng: 9.19 },
    { name: 'ROME', lat: 41.90, lng: 12.50 },
    { name: 'NAPLES', lat: 40.85, lng: 14.27 },
    { name: 'ATHENS', lat: 37.98, lng: 23.73 },
    { name: 'VIENNA', lat: 48.21, lng: 16.37 },
    { name: 'PRAGUE', lat: 50.08, lng: 14.44 },
    { name: 'BUDAPEST', lat: 47.50, lng: 19.04 },
    { name: 'WARSAW', lat: 52.23, lng: 21.01 },
    { name: 'BUCHAREST', lat: 44.43, lng: 26.10 },
    { name: 'KYIV', lat: 50.45, lng: 30.52 },
    { name: 'COPENHAGEN', lat: 55.68, lng: 12.57 },
    { name: 'STOCKHOLM', lat: 59.33, lng: 18.07 },
    { name: 'OSLO', lat: 59.91, lng: 10.75 },
    { name: 'HELSINKI', lat: 60.17, lng: 24.94 },
    { name: 'TROMSO', lat: 69.65, lng: 18.96 },
    { name: 'ST PETERSBURG', lat: 59.93, lng: 30.34 },
    { name: 'MOSCOW', lat: 55.76, lng: 37.62 },
    { name: 'ISTANBUL', lat: 41.01, lng: 28.98 },
    { name: 'ANKARA', lat: 39.93, lng: 32.86 },
    { name: 'CAIRO', lat: 30.04, lng: 31.24 },
    { name: 'ALEXANDRIA', lat: 31.20, lng: 29.92 },
    { name: 'TEL AVIV', lat: 32.09, lng: 34.78 },
    { name: 'BEIRUT', lat: 33.89, lng: 35.50 },
    { name: 'BAGHDAD', lat: 33.31, lng: 44.36 },
    { name: 'DUBAI', lat: 25.20, lng: 55.27 },
    { name: 'DOHA', lat: 25.29, lng: 51.53 },
    { name: 'RIYADH', lat: 24.71, lng: 46.68 },
    { name: 'JEDDAH', lat: 21.49, lng: 39.19 },
    { name: 'TEHRAN', lat: 35.69, lng: 51.39 },
    { name: 'BAKU', lat: 40.41, lng: 49.87 },
    { name: 'TASHKENT', lat: 41.30, lng: 69.24 },
    { name: 'ALMATY', lat: 43.22, lng: 76.85 },
    { name: 'CASABLANCA', lat: 33.57, lng: -7.59 },
    { name: 'ALGIERS', lat: 36.75, lng: 3.06 },
    { name: 'TUNIS', lat: 36.81, lng: 10.18 },
    { name: 'DAKAR', lat: 14.72, lng: -17.47 },
    { name: 'ACCRA', lat: 5.60, lng: -0.19 },
    { name: 'LAGOS', lat: 6.52, lng: 3.38 },
    { name: 'KINSHASA', lat: -4.44, lng: 15.27 },
    { name: 'ADDIS ABABA', lat: 9.03, lng: 38.74 },
    { name: 'NAIROBI', lat: -1.29, lng: 36.82 },
    { name: 'DAR ES SALAAM', lat: -6.79, lng: 39.21 },
    { name: 'JOHANNESBURG', lat: -26.20, lng: 28.05 },
    { name: 'CAPE TOWN', lat: -33.92, lng: 18.42 },
    { name: 'KARACHI', lat: 24.86, lng: 67.00 },
    { name: 'LAHORE', lat: 31.52, lng: 74.36 },
    { name: 'DELHI', lat: 28.61, lng: 77.21 },
    { name: 'MUMBAI', lat: 19.08, lng: 72.88 },
    { name: 'HYDERABAD', lat: 17.39, lng: 78.49 },
    { name: 'BENGALURU', lat: 12.97, lng: 77.59 },
    { name: 'CHENNAI', lat: 13.08, lng: 80.27 },
    { name: 'KOLKATA', lat: 22.57, lng: 88.36 },
    { name: 'COLOMBO', lat: 6.93, lng: 79.86 },
    { name: 'DHAKA', lat: 23.81, lng: 90.41 },
    { name: 'BANGKOK', lat: 13.76, lng: 100.50 },
    { name: 'HO CHI MINH CITY', lat: 10.82, lng: 106.63 },
    { name: 'HANOI', lat: 21.03, lng: 105.85 },
    { name: 'KUALA LUMPUR', lat: 3.14, lng: 101.69 },
    { name: 'SINGAPORE', lat: 1.35, lng: 103.82 },
    { name: 'JAKARTA', lat: -6.21, lng: 106.85 },
    { name: 'SURABAYA', lat: -7.26, lng: 112.75 },
    { name: 'MANILA', lat: 14.60, lng: 120.98 },
    { name: 'HONG KONG', lat: 22.32, lng: 114.17 },
    { name: 'GUANGZHOU', lat: 23.13, lng: 113.26 },
    { name: 'TAIPEI', lat: 25.03, lng: 121.57 },
    { name: 'CHONGQING', lat: 29.56, lng: 106.55 },
    { name: 'CHENGDU', lat: 30.57, lng: 104.07 },
    { name: 'WUHAN', lat: 30.59, lng: 114.31 },
    { name: 'SHANGHAI', lat: 31.23, lng: 121.47 },
    { name: 'BEIJING', lat: 39.90, lng: 116.41 },
    { name: 'HARBIN', lat: 45.80, lng: 126.53 },
    { name: 'SEOUL', lat: 37.57, lng: 126.98 },
    { name: 'BUSAN', lat: 35.18, lng: 129.08 },
    { name: 'OSAKA', lat: 34.69, lng: 135.50 },
    { name: 'TOKYO', lat: 35.68, lng: 139.65 },
    { name: 'SAPPORO', lat: 43.06, lng: 141.35 },
    { name: 'VLADIVOSTOK', lat: 43.12, lng: 131.89 },
    { name: 'NOVOSIBIRSK', lat: 55.01, lng: 82.93 },
    { name: 'PERTH', lat: -31.95, lng: 115.86 },
    { name: 'DARWIN', lat: -12.46, lng: 130.84 },
    { name: 'BRISBANE', lat: -27.47, lng: 153.03 },
    { name: 'SYDNEY', lat: -33.87, lng: 151.21 },
    { name: 'MELBOURNE', lat: -37.81, lng: 144.96 },
    { name: 'AUCKLAND', lat: -36.85, lng: 174.76 },
    { name: 'WELLINGTON', lat: -41.29, lng: 174.78 },
    { name: 'SUVA', lat: -18.14, lng: 178.44 },
    { name: 'TAHITI', lat: -17.55, lng: -149.56 }
];

let _lastInterceptCityName3D = '';
let _gimbalTargetCity = null;
let _interceptCityMarker3D = null;
let _interceptBeamBuffers3D = [null, null];
let _activeInterceptBeamIdx3D = -1;
let _interceptBeamSwapTimer3D = null;

// High-resolution 60-FPS camera tracking state (eliminates 1Hz/2Hz stepping & flyCameraTo handoff lurch)
const _perfClockBaseEpochMs3D = Date.now() - performance.now();
let _flyMoveToken3D = 0;
let _handoffPose3D = null;
let _handoffStartPerf3D = 0;
let _smoothedHeading3D = null;
let _smoothedTilt3D = null;
let _lastAppliedRange3D = null;
let _lastAppliedTilt3D = null;
let _directorSubMode3D = null;
let _lastHudState3D = { visible: null, title: '', detail: '', reticle: null };

function getHighResNowMs3D(perfNow = performance.now()) {
    return _perfClockBaseEpochMs3D + perfNow;
}

function computeBearingDegFast3D(lat1, lng1, lat2, lng2) {
    const rad = Math.PI / 180;
    const phi1 = lat1 * rad;
    const phi2 = lat2 * rad;
    const dLam = (lng2 - lng1) * rad;
    const y = Math.sin(dLam) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
    return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
}

function sphericalOffsetFast3D(latDeg, lngDeg, arcDeg, bearingDeg) {
    const rad = Math.PI / 180;
    const phi1 = latDeg * rad;
    const lam1 = lngDeg * rad;
    const d = arcDeg * rad;
    const brng = bearingDeg * rad;

    const sinPhi1 = Math.sin(phi1), cosPhi1 = Math.cos(phi1);
    const sinD = Math.sin(d), cosD = Math.cos(d);
    const sinPhi2 = sinPhi1 * cosD + cosPhi1 * sinD * Math.cos(brng);
    const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
    const y = Math.sin(brng) * sinD * cosPhi1;
    const x = cosD - sinPhi1 * sinPhi2;
    let lng2 = (lam1 + Math.atan2(y, x)) * (180 / Math.PI);
    lng2 = ((lng2 + 540) % 360) - 180;
    return { lat: phi2 * (180 / Math.PI), lng: lng2 };
}

function lerpAngleDeg3D(fromDeg, toDeg, t) {
    const delta = ((toDeg - fromDeg + 540) % 360) - 180;
    return (fromDeg + delta * t + 360) % 360;
}

function lerpLngDeg3D(fromLng, toLng, t) {
    const delta = ((toLng - fromLng + 540) % 360) - 180;
    let out = fromLng + delta * t;
    if (out > 180) out -= 360;
    if (out < -180) out += 360;
    return out;
}

function resetTrackSmoothing3D() {
    _handoffPose3D = null;
    _handoffStartPerf3D = 0;
    _smoothedHeading3D = null;
    _smoothedTilt3D = null;
    _lastAppliedRange3D = null;
    _lastAppliedTilt3D = null;
}

function applyContinuousCameraPose3D(rawPose, perfNow, dtSec) {
    if (!map3D || !rawPose) return;
    let pose = rawPose;

    // Seamless 450ms cubic-ease blend out of flyCameraTo arrival into 60-FPS orbital velocity
    if (_handoffPose3D) {
        const elapsedMs = perfNow - _handoffStartPerf3D;
        if (elapsedMs < 450) {
            const u = Math.max(0, Math.min(1, elapsedMs / 450));
            const s = u * u * (3 - 2 * u);
            pose = {
                center: {
                    lat: _handoffPose3D.center.lat + (rawPose.center.lat - _handoffPose3D.center.lat) * s,
                    lng: lerpLngDeg3D(_handoffPose3D.center.lng, rawPose.center.lng, s),
                    altitude: (_handoffPose3D.center.altitude || 0) + ((rawPose.center.altitude || 0) - (_handoffPose3D.center.altitude || 0)) * s
                },
                range: _handoffPose3D.range + (rawPose.range - _handoffPose3D.range) * s,
                tilt: _handoffPose3D.tilt + (rawPose.tilt - _handoffPose3D.tilt) * s,
                heading: lerpAngleDeg3D(_handoffPose3D.heading, rawPose.heading, s)
            };
        } else {
            _handoffPose3D = null;
        }
    }

    const angAlpha = 1 - Math.exp(-Math.max(0.001, dtSec) * 18);
    _smoothedHeading3D = (_smoothedHeading3D === null)
        ? pose.heading
        : lerpAngleDeg3D(_smoothedHeading3D, pose.heading, angAlpha);
    _smoothedTilt3D = (_smoothedTilt3D === null)
        ? pose.tilt
        : (_smoothedTilt3D + (pose.tilt - _smoothedTilt3D) * angAlpha);

    map3D.center = pose.center;
    map3D.heading = _smoothedHeading3D;

    if (_lastAppliedRange3D === null || Math.abs(pose.range - _lastAppliedRange3D) > 8) {
        map3D.range = pose.range;
        _lastAppliedRange3D = pose.range;
    }
    if (_lastAppliedTilt3D === null || Math.abs(_smoothedTilt3D - _lastAppliedTilt3D) > 0.015) {
        map3D.tilt = _smoothedTilt3D;
        _lastAppliedTilt3D = _smoothedTilt3D;
    }
}

async function initMap3D() {
    try {
        maps3dLib = await google.maps.importLibrary('maps3d');
        markerLib = await google.maps.importLibrary('marker');
    } catch (err) {
        console.error('Failed to load Google Maps 3D library:', err);
        return;
    }

    const { Map3DElement, MapMode } = maps3dLib;
    const lightScheme = (google.maps.ColorScheme && google.maps.ColorScheme.LIGHT) || 'LIGHT';
    const sunNow = getSunPosition(new Date());
    rotateLng = ((sunNow.lng + 32 + 540) % 360) - 180;

    // Default to dim basemap on for crisp contrast across Satellite, Hybrid & 3D Roadmap
    document.body.classList.add('dim-basemap');

    map3D = new Map3DElement({
        center: { lat: 16, lng: rotateLng, altitude: 0 },
        range: ORBITAL_GLOBAL_RANGE,
        tilt: 0,
        heading: 0,
        mode: MapMode.SATELLITE,
        colorScheme: lightScheme,
        defaultUIHidden: true
    });

    const container = document.getElementById('map-3d-container');
    container.appendChild(map3D);

    const enforceHighOrbit = () => {
        if (!map3D || (currentCameraMode !== 'rotate' && currentCameraMode !== 'noon')) return;
        if (!map3D.range || map3D.range < 5000000) {
            map3D.range = ORBITAL_GLOBAL_RANGE;
            if (!map3D.range || map3D.range < 5000000) {
                map3D.range = ORBITAL_FALLBACK_RANGE;
            }
        }
    };
    setTimeout(enforceHighOrbit, 250);
    setTimeout(enforceHighOrbit, 1000);

    // Yield auto-camera immediately if user manually drags or scrolls the 3D globe
    const yieldToManual = () => {
        if (currentCameraMode !== 'free' && !isProgrammaticCameraMove) {
            setCameraMode('free', true);
        }
    };
    map3D.addEventListener('pointerdown', yieldToManual);
    map3D.addEventListener('wheel', yieldToManual, { passive: true });

    wireControlsUI();
    initSolarLayers3D();
    await loadNightCityData();
    await fetchTLEs3D();

    startCameraLoop();
}

function wireControlsUI() {
    // 1. Camera Mode Buttons
    document.querySelectorAll('#cameraModeButtons .mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            setCameraMode(btn.dataset.mode, false);
        });
    });

    // Target Satellite Selector (shared by Chase Cam and Gimbal Lock)
    const chaseSelect = document.getElementById('chaseSatSelect');
    if (chaseSelect) {
        chaseSelect.addEventListener('change', (e) => {
            chaseTargetSatName = e.target.value;
            if (currentCameraMode === 'chase') {
                updateChaseCamera(true);
            } else if (currentCameraMode === 'gimbal') {
                pickGimbalTargetCity3D();
                updateGimbalCamera3D(true);
            }
        });
    }

    // 2. 3-Way Basemap Toggle (Satellite / Hybrid / 3D Roadmap)
    const { MapMode } = maps3dLib;
    document.querySelectorAll('#basemapButtons .seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#basemapButtons .seg-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const key = btn.dataset.basemap;
            if (key === 'SATELLITE') map3D.mode = MapMode.SATELLITE;
            else if (key === 'HYBRID') map3D.mode = MapMode.HYBRID;
            else if (key === 'ROADMAP') map3D.mode = MapMode.ROADMAP || 'ROADMAP';
        });
    });

    // 3. Dim Basemap Toggle
    const dimToggle = document.getElementById('toggleDimBasemap');
    if (dimToggle) {
        dimToggle.addEventListener('change', (e) => {
            document.body.classList.toggle('dim-basemap', e.target.checked);
        });
    }

    // 4. Night Shadow & Night City Lights Toggles
    const nightToggle = document.getElementById('toggleNight');
    if (nightToggle) {
        nightToggle.addEventListener('change', (e) => {
            setNightShadowVisible3D(e.target.checked);
        });
    }

    const cityLightsToggle = document.getElementById('toggleCityLights');
    if (cityLightsToggle) {
        cityLightsToggle.addEventListener('change', (e) => {
            setNightCityLightsVisible3D(e.target.checked);
        });
    }

    // 5. Poor Sun Angle Controls
    const toggleSolar = document.getElementById('toggleSolar');
    const solarDateControls = document.getElementById('solar-date-controls');
    const solarDateInput = document.getElementById('solarDateInput');
    const solarDateReset = document.getElementById('solarDateReset');

    if (toggleSolar) {
        const todayStr = new Date().toISOString().split('T')[0];
        if (solarDateInput) solarDateInput.value = todayStr;

        toggleSolar.addEventListener('change', function () {
            const sunLegend = document.getElementById('sun-legend');
            if (sunLegend) sunLegend.style.display = this.checked ? 'block' : 'none';
            if (solarDateControls) solarDateControls.style.display = this.checked ? 'flex' : 'none';
            if (this.checked) {
                _lastSolarUpdate3D = 0;
                updateSolarAngleLayer3D(isSolarDateCustom3D && customSolarDate3D ? customSolarDate3D : new Date());
            } else {
                clearSolarAngleLayers3D();
            }
        });
    }

    if (solarDateInput) {
        solarDateInput.addEventListener('change', (e) => {
            if (e.target.value) {
                isSolarDateCustom3D = true;
                customSolarDate3D = new Date(e.target.value + 'T12:00:00Z');
                _lastSolarUpdate3D = 0;
                if (toggleSolar && toggleSolar.checked) {
                    updateSolarAngleLayer3D(customSolarDate3D);
                }
            }
        });
    }

    if (solarDateReset) {
        solarDateReset.addEventListener('click', () => {
            isSolarDateCustom3D = false;
            customSolarDate3D = null;
            if (solarDateInput) solarDateInput.value = new Date().toISOString().split('T')[0];
            _lastSolarUpdate3D = 0;
            if (toggleSolar && toggleSolar.checked) {
                updateSolarAngleLayer3D(new Date());
            }
        });
    }

    // 6. Satellite Options Popover
    const satOptionsBtn = document.getElementById('satOptionsBtn');
    const satOptionsPanel = document.getElementById('sat-options-panel');
    const closeSatOptions = document.getElementById('closeSatOptions');

    if (satOptionsBtn && satOptionsPanel) {
        satOptionsBtn.addEventListener('click', () => {
            satOptionsPanel.style.display = (satOptionsPanel.style.display === 'block') ? 'none' : 'block';
        });
    }
    if (closeSatOptions && satOptionsPanel) {
        closeSatOptions.addEventListener('click', () => {
            satOptionsPanel.style.display = 'none';
        });
    }

    // 7. Fullscreen Toggle Control (Standard + Safari/WebKit)
    const fsBtn = document.getElementById('fullscreenBtn3D');
    if (fsBtn) {
        const getFsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
        const syncFsState = () => {
            const active = Boolean(getFsEl());
            fsBtn.classList.toggle('is-fullscreen', active);
            const label = active ? 'Exit fullscreen view' : 'Toggle fullscreen view';
            fsBtn.title = label;
            fsBtn.setAttribute('aria-label', label);
        };

        fsBtn.addEventListener('click', () => {
            if (!getFsEl()) {
                const root = document.documentElement;
                if (root.requestFullscreen) {
                    root.requestFullscreen().catch(() => {});
                } else if (root.webkitRequestFullscreen) {
                    root.webkitRequestFullscreen();
                }
            } else {
                if (document.exitFullscreen) {
                    document.exitFullscreen().catch(() => {});
                } else if (document.webkitExitFullscreen) {
                    document.webkitExitFullscreen();
                }
            }
        });

        document.addEventListener('fullscreenchange', syncFsState);
        document.addEventListener('webkitfullscreenchange', syncFsState);
    }
}

function clearInterceptVisuals3D() {
    if (_interceptBeamSwapTimer3D) {
        clearTimeout(_interceptBeamSwapTimer3D);
        _interceptBeamSwapTimer3D = null;
    }
    if (_interceptCityMarker3D) {
        _interceptCityMarker3D.remove();
        _interceptCityMarker3D = null;
    }
    _interceptBeamBuffers3D.forEach((b, idx) => {
        if (b && b.isConnected) b.remove();
        _interceptBeamBuffers3D[idx] = null;
    });
    _activeInterceptBeamIdx3D = -1;
}

function clearModeTimers3D() {
    if (directorTimer) {
        clearInterval(directorTimer);
        directorTimer = null;
    }
    _flyMoveToken3D++;
    isProgrammaticCameraMove = false;
    resetTrackSmoothing3D();
    _directorSubMode3D = null;
    interceptTarget3D = null;
    clearInterceptVisuals3D();
}

function setSensorHud3D(visible, titleText = '', detailText = '', showReticle = false) {
    if (
        _lastHudState3D.visible === visible &&
        _lastHudState3D.title === titleText &&
        _lastHudState3D.detail === detailText &&
        _lastHudState3D.reticle === showReticle
    ) {
        return;
    }
    const hud = document.getElementById('sensor-hud');
    const reticle = document.getElementById('sensor-reticle');
    if (hud) {
        if (_lastHudState3D.visible !== visible) {
            hud.style.display = visible ? 'flex' : 'none';
        }
        if (visible) {
            if (_lastHudState3D.title !== titleText) {
                const tEl = document.getElementById('sensor-hud-title');
                if (tEl) tEl.textContent = titleText;
            }
            if (_lastHudState3D.detail !== detailText) {
                const dEl = document.getElementById('sensor-hud-detail');
                if (dEl) dEl.textContent = detailText;
            }
        }
    }
    if (reticle && _lastHudState3D.reticle !== showReticle) {
        reticle.style.display = showReticle ? 'block' : 'none';
    }
    _lastHudState3D = { visible, title: titleText, detail: detailText, reticle: showReticle };
}

function setCameraMode(mode, fromUserDrag = false) {
    currentCameraMode = mode;
    clearModeTimers3D();

    document.querySelectorAll('#cameraModeButtons .mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    const usesSatSelector = (mode === 'chase' || mode === 'gimbal');
    const chaseRow = document.getElementById('chaseSatRow');
    if (chaseRow) {
        chaseRow.style.display = usesSatSelector ? 'flex' : 'none';
    }

    const statusPill = document.getElementById('cameraStatusPill');
    const labels = {
        noon: 'LOCAL NOON LOCK',
        rotate: 'SLOW EARTH ROTATION',
        intercept: 'LIVE CITY INTERCEPT',
        gimbal: `GIMBAL SLEW: ${chaseTargetSatName}`,
        chase: `CHASE: ${chaseTargetSatName}`,
        director: 'AUTO-DIRECTOR',
        free: fromUserDrag ? 'MANUAL ORBIT' : 'FREE ORBIT'
    };
    if (statusPill) statusPill.textContent = labels[mode] || mode.toUpperCase();

    setSensorHud3D(false);

    if (!map3D) return;

    if (mode === 'noon') {
        flyToLocalNoon();
    } else if (mode === 'rotate') {
        const c = map3D.center;
        rotateLng = c ? c.lng : getSunPosition(new Date()).lng;
        flyToCamera({
            center: { lat: 16, lng: rotateLng, altitude: 0 },
            range: ORBITAL_GLOBAL_RANGE,
            tilt: 0,
            heading: 0
        }, 1600);
    } else if (mode === 'intercept') {
        pickAndFlyLiveIntercept3D(true);
    } else if (mode === 'gimbal') {
        pickGimbalTargetCity3D();
        updateGimbalCamera3D(true);
    } else if (mode === 'chase') {
        updateChaseCamera(true);
    } else if (mode === 'director') {
        startAutoDirector();
    }
}

function flyToCamera(endCamera, durationMillis = 2200) {
    if (!map3D || typeof map3D.flyCameraTo !== 'function') return;
    const token = ++_flyMoveToken3D;
    resetTrackSmoothing3D();
    isProgrammaticCameraMove = true;
    try {
        map3D.flyCameraTo({ endCamera, durationMillis });
    } catch (e) {
        map3D.center = endCamera.center;
        map3D.range = endCamera.range;
        map3D.tilt = endCamera.tilt;
        map3D.heading = endCamera.heading;
    }
    setTimeout(() => {
        if (token === _flyMoveToken3D) {
            isProgrammaticCameraMove = false;
        }
    }, durationMillis + 80);
}

/**
 * Predictive flyCameraTo for fast-moving 60-FPS orbital modes (Nadir POV, Chase Cam, Gimbal Lock):
 * aims at the exact pose the spacecraft will reach at t + durationMillis and hands off with zero velocity/position lurch.
 */
function flyToPredictedTrack3D(poseSolverAtMsFn, durationMillis = 1600) {
    if (!map3D) return;
    const arrivalEpochMs = getHighResNowMs3D() + durationMillis;
    const arrivalPose = poseSolverAtMsFn(arrivalEpochMs);
    if (!arrivalPose) return;

    const token = ++_flyMoveToken3D;
    resetTrackSmoothing3D();
    isProgrammaticCameraMove = true;

    try {
        map3D.flyCameraTo({ endCamera: arrivalPose, durationMillis });
    } catch (e) {
        map3D.center = arrivalPose.center;
        map3D.range = arrivalPose.range;
        map3D.tilt = arrivalPose.tilt;
        map3D.heading = arrivalPose.heading;
    }

    setTimeout(() => {
        if (token === _flyMoveToken3D) {
            _handoffPose3D = arrivalPose;
            _handoffStartPerf3D = performance.now();
            _smoothedHeading3D = arrivalPose.heading;
            _smoothedTilt3D = arrivalPose.tilt;
            _lastAppliedRange3D = arrivalPose.range;
            _lastAppliedTilt3D = arrivalPose.tilt;
            isProgrammaticCameraMove = false;
        }
    }, durationMillis);
}

function flyToLocalNoon() {
    const sunPos = getSunPosition(new Date());
    flyToCamera({
        center: { lat: Math.max(-20, Math.min(24, sunPos.lat + 18)), lng: sunPos.lng, altitude: 0 },
        range: ORBITAL_GLOBAL_RANGE,
        tilt: 0,
        heading: 0
    }, 2000);
}

function getActiveSelectedSat3D() {
    return satellites3D.find(s => s.name === chaseTargetSatName && s.enabled) ||
        satellites3D.find(s => s.enabled);
}

/**
 * Computes true 3D off-nadir angle (deg) from a satellite position to a ground (lat, lng) point.
 * Returns 999 if the ground point is beyond the satellite's geometric Earth horizon!
 */
function computeTrueOffNadirDeg3D(satPos, targetLat, targetLng) {
    const R = 6371;
    const rad = Math.PI / 180;
    const dLat = (targetLat - satPos.lat) * rad;
    const dLng = (targetLng - satPos.lng) * rad;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(satPos.lat * rad) * Math.cos(targetLat * rad) * Math.sin(dLng / 2) ** 2;
    const centralAngle = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))); // beta
    const rSat = R + Math.max(100, satPos.altitudeKm);

    // Reject targets beyond the geometric horizon (blocked by the solid Earth!)
    const maxHorizonAngle = Math.acos(R / rSat);
    if (centralAngle > maxHorizonAngle) return 999;

    // Exact off-nadir angle via atan2 (never aliases obtuse antipodal angles to acute angles!)
    const perp = R * Math.sin(centralAngle);
    const nadirProj = rSat - R * Math.cos(centralAngle);
    return Math.atan2(perp, nadirProj) * (180 / Math.PI);
}

/**
 * Live City Intercept: Scans all active satellites (-2..+28s imminent window, fallback +42s) against 136 world cities
 * to find an active or about-to-happen city overflight where BOTH the satellite (at ~600 km) and target city
 * sit inside the same 3/4 theater camera frame, complete with a labeled ground target pin and live 3D sensor sightline!
 */
function pickBestLiveIntercept3D() {
    const enabledSats = satellites3D.filter(s => s.enabled && s.satrec);
    if (enabledSats.length === 0) return null;

    const nowMs = Date.now();
    const sunPos = getSunPosition(new Date(nowMs));

    // Evaluate each (sat, city) pair across [-2s .. +36s] (plus up to ~900 urban night/day hubs if no top-136 metro is within 45 deg)
    const candidates = [];
    for (let sIdx = 0; sIdx < enabledSats.length; sIdx++) {
        const sat = enabledSats[sIdx];
        const samples = [];
        for (let tSec = -2; tSec <= 38; tSec += 4) {
            const p = getPositionAtTime3D(sat.satrec, new Date(nowMs + tSec * 1000));
            if (p) samples.push({ tSec, pos: p });
        }
        if (samples.length === 0) continue;

        for (let cIdx = 0; cIdx < WORLD_INTERCEPT_TARGETS_3D.length; cIdx++) {
            const city = WORLD_INTERCEPT_TARGETS_3D[cIdx];
            if (city.name === _lastInterceptCityName3D) continue;

            let minOff = 999;
            let bestTSec = 0;
            for (let k = 0; k < samples.length; k++) {
                const sp = samples[k];
                if (Math.abs(city.lat - sp.pos.lat) > 16) continue;
                const off = computeTrueOffNadirDeg3D(sp.pos, city.lat, city.lng);
                if (off < minOff) {
                    minOff = off;
                    bestTSec = sp.tSec;
                }
            }

            if (minOff > 54) continue;
            if (bestTSec <= -2 && samples.length >= 2) {
                const off0 = computeTrueOffNadirDeg3D(samples[0].pos, city.lat, city.lng);
                const off1 = computeTrueOffNadirDeg3D(samples[1].pos, city.lat, city.lng);
                if (off1 > off0) continue;
            }

            const sunEl = getSolarElevationDeg(city.lat, city.lng, sunPos);
            const daylightBonus = sunEl > 5 ? -3.5 : 0;
            const imminentBonus = (bestTSec >= 4 && bestTSec <= 26) ? -4.0 : 0;
            const suncatcherPenalty = sat.isSuncatcher ? 16 : 0;
            const score = minOff + daylightBonus + imminentBonus + suncatcherPenalty;

            candidates.push({
                sat: sat,
                city: city,
                tcaMs: nowMs + bestTSec * 1000,
                minOffNadir: minOff,
                score: score
            });
        }
    }

    candidates.sort((a, b) => a.score - b.score);
    let best = candidates[0] || null;

    // Fallback: closest world city right now within geometric horizon of any active EO satellite
    if (!best) {
        const eoSats = enabledSats.filter(s => !s.isSuncatcher);
        const poolSats = eoSats.length > 0 ? eoSats : enabledSats;
        let minScore = 900;
        poolSats.forEach(sat => {
            const pos = sat.lastPos || getPositionAtTime3D(sat.satrec, new Date(nowMs));
            if (!pos) return;
            WORLD_INTERCEPT_TARGETS_3D.forEach(c => {
                if (c.name === _lastInterceptCityName3D) return;
                const off = computeTrueOffNadirDeg3D(pos, c.lat, c.lng);
                if (off < minScore) {
                    minScore = off;
                    best = { sat, city: c, tcaMs: nowMs + 14000, minOffNadir: off, score: off };
                }
            });
        });
        // Ultimate open-ocean fallback if user disabled most satellites and none is within 2,600 km of a city
        if (!best) {
            const sat = poolSats[0];
            const pos = sat.lastPos || getPositionAtTime3D(sat.satrec, new Date(nowMs));
            if (pos) {
                const ahead = getPositionAtTime3D(sat.satrec, new Date(nowMs + 16000)) || pos;
                best = {
                    sat,
                    city: { name: 'SUB-ORBITAL TRACK', lat: ahead.lat, lng: ahead.lng },
                    tcaMs: nowMs + 16000,
                    minOffNadir: 0,
                    score: 0
                };
            }
        }
    }

    if (best) _lastInterceptCityName3D = best.city.name;
    return best;
}

function placeInterceptCityMarker3D(city) {
    if (!map3D || !maps3dLib) return;
    if (_interceptCityMarker3D) {
        _interceptCityMarker3D.remove();
        _interceptCityMarker3D = null;
    }

    const { Marker3DElement, AltitudeMode } = maps3dLib;
    const targetSvg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="-16 -16 32 32">
            <circle cx="0" cy="0" r="12" fill="rgba(0, 229, 255, 0.16)" stroke="#00e5ff" stroke-width="1.6" stroke-dasharray="4 2.5"/>
            <line x1="-15" y1="0" x2="-6" y2="0" stroke="#00e5ff" stroke-width="1.6"/>
            <line x1="6" y1="0" x2="15" y2="0" stroke="#00e5ff" stroke-width="1.6"/>
            <line x1="0" y1="-15" x2="0" y2="-6" stroke="#00e5ff" stroke-width="1.6"/>
            <line x1="0" y1="6" x2="0" y2="15" stroke="#00e5ff" stroke-width="1.6"/>
            <circle cx="0" cy="0" r="3.2" fill="#ffffff" stroke="#00e5ff" stroke-width="1.6"/>
        </svg>
    `;

    _interceptCityMarker3D = new Marker3DElement({
        position: { lat: city.lat, lng: city.lng, altitude: 0 },
        altitudeMode: AltitudeMode.CLAMP_TO_GROUND,
        label: `TARGET: ${city.name}`
    });
    _interceptCityMarker3D.append(createSvgMarkerTemplate(targetSvg));
    map3D.append(_interceptCityMarker3D);
}

/**
 * Updates the live 3D optical tasking sightline beam connecting the passing spacecraft (~600 km)
 * directly down to the ground target pin (double-buffered so it never blinks).
 */
function updateInterceptSightlineBeam3D(satPos, city, liveOffNadir, isSuncatcher) {
    if (!map3D || !maps3dLib || !satPos || !city) return;
    const { Polyline3DElement, AltitudeMode } = maps3dLib;

    let beamStroke = 'rgba(0, 229, 255, 0.72)'; // Approaching (> 30 deg)
    if (isSuncatcher) {
        beamStroke = 'rgba(255, 145, 20, 0.85)';
    } else if (liveOffNadir <= 10) {
        beamStroke = 'rgba(0, 255, 136, 0.96)'; // 10 deg bullseye!
    } else if (liveOffNadir <= 20) {
        beamStroke = 'rgba(255, 225, 0, 0.92)'; // 20 deg good swath
    } else if (liveOffNadir <= 30) {
        beamStroke = 'rgba(255, 82, 82, 0.90)'; // 30 deg fair swath
    }

    const prevIdx = _activeInterceptBeamIdx3D;
    const nextIdx = prevIdx === 0 ? 1 : 0;

    if (_interceptBeamSwapTimer3D) {
        clearTimeout(_interceptBeamSwapTimer3D);
        _interceptBeamSwapTimer3D = null;
    }

    if (_interceptBeamBuffers3D[nextIdx] && _interceptBeamBuffers3D[nextIdx].isConnected) {
        _interceptBeamBuffers3D[nextIdx].remove();
    }

    const beam = new Polyline3DElement({
        strokeColor: beamStroke,
        strokeWidth: liveOffNadir <= 30 ? 2.8 : 2.2,
        outerColor: 'rgba(0, 0, 0, 0.78)',
        outerWidth: 0.38,
        geodesic: true,
        altitudeMode: AltitudeMode.ABSOLUTE,
        drawsOccludedSegments: false
    });
    beam.coordinates = [
        { lat: satPos.lat, lng: satPos.lng, altitude: Math.max(100000, satPos.altitudeKm * 1000) },
        { lat: city.lat, lng: city.lng, altitude: 0 }
    ];
    map3D.append(beam);
    _interceptBeamBuffers3D[nextIdx] = beam;
    _activeInterceptBeamIdx3D = nextIdx;

    if (prevIdx !== -1 && prevIdx !== nextIdx && _interceptBeamBuffers3D[prevIdx]) {
        const oldBeam = _interceptBeamBuffers3D[prevIdx];
        _interceptBeamSwapTimer3D = setTimeout(() => {
            _interceptBeamSwapTimer3D = null;
            if (oldBeam && oldBeam.isConnected) oldBeam.remove();
        }, 65);
    }
}

function pickAndFlyLiveIntercept3D(smoothFly = true) {
    const pick = pickBestLiveIntercept3D();
    if (!pick) return;

    interceptTarget3D = pick;
    interceptLastPickMs = Date.now();

    placeInterceptCityMarker3D(pick.city);

    const now = new Date();
    const satNow = pick.sat.lastPos || getPositionAtTime3D(pick.sat.satrec, now);
    const satAhead = getPositionAtTime3D(pick.sat.satrec, new Date(now.getTime() + 15000)) || satNow;

    let camLat = pick.city.lat;
    let camLng = pick.city.lng;
    let rangeMeters = 2650000;
    let heading = 0;

    if (satNow) {
        // Compute ground distance & 3/4 oblique side-on theater angle so satellite + rings + city pin are ALL in frame!
        const cityLL = new google.maps.LatLng(pick.city.lat, pick.city.lng);
        const satLL = new google.maps.LatLng(satNow.lat, satNow.lng);
        const distMeters = google.maps.geometry.spherical.computeDistanceBetween(cityLL, satLL);

        let trackHeading = 0;
        if (satAhead) {
            trackHeading = google.maps.geometry.spherical.computeHeading(
                satLL,
                new google.maps.LatLng(satAhead.lat, satAhead.lng)
            );
        }
        // 3/4 oblique angle (+55 deg places the approaching spacecraft in the open center-right, clear of the bottom-left control panel!)
        heading = (trackHeading + 55 + 360) % 360;

        const dLng = ((satNow.lng - pick.city.lng + 540) % 360) - 180;
        camLat = pick.city.lat + 0.42 * (satNow.lat - pick.city.lat);
        camLng = pick.city.lng + 0.42 * dLng;
        if (camLng > 180) camLng -= 360;
        if (camLng < -180) camLng += 360;

        rangeMeters = pick.sat.isSuncatcher
            ? 3400000
            : Math.max(2100000, Math.min(3500000, distMeters * 1.85 + 1650000));
    }

    const statusPill = document.getElementById('cameraStatusPill');
    if (statusPill && currentCameraMode === 'intercept') {
        statusPill.textContent = `INTERCEPT: ${pick.city.name}`;
    }

    updateLiveInterceptHud3D();

    const endCam = {
        center: { lat: camLat, lng: camLng, altitude: 130000 },
        range: rangeMeters,
        tilt: 38,
        heading: heading
    };

    if (smoothFly) {
        flyToCamera(endCam, 2000);
    }
}

function updateLiveInterceptHud3D() {
    if (!interceptTarget3D || !interceptTarget3D.sat || !interceptTarget3D.sat.lastPos) return;
    const { sat, city, tcaMs } = interceptTarget3D;
    const liveOff = computeTrueOffNadirDeg3D(sat.lastPos, city.lat, city.lng);
    if (liveOff >= 900) {
        if (currentCameraMode === 'intercept') {
            pickAndFlyLiveIntercept3D(true);
        }
        return;
    }
    const dtSec = Math.round((tcaMs - Date.now()) / 1000);
    const tcaLabel = dtSec > 2 ? `TCA IN ${dtSec}s` : (dtSec >= -4 ? 'AT CLOSEST APPROACH' : `TCA +${Math.abs(dtSec)}s`);
    const ringStatus = sat.isSuncatcher
        ? 'HORIZON VISIBILITY ZONE'
        : (liveOff <= 10 ? '10° EXCELLENT COLLECT!' : (liveOff <= 20 ? '20° GOOD SWATH' : (liveOff <= 30 ? '30° FAIR SWATH' : 'APPROACHING TARGET')));

    updateInterceptSightlineBeam3D(sat.lastPos, city, liveOff, Boolean(sat.isSuncatcher));

    setSensorHud3D(
        true,
        `LIVE OVERFLIGHT // ${sat.name} → ${city.name}`,
        `OFF-NADIR ${liveOff.toFixed(1)}° (${ringStatus}) • ${tcaLabel}`,
        false
    );
}

/**
 * Off-Nadir Gimbal Slew: Locks camera center on a target city and continuously orbits camera azimuth/tilt
 * to match the passing satellite's exact 3D line-of-sight look angle.
 */
function pickGimbalTargetCity3D() {
    const sat = getActiveSelectedSat3D();
    if (!sat || !sat.lastPos) {
        _gimbalTargetCity = WORLD_INTERCEPT_TARGETS_3D[0];
        return;
    }
    let bestCity = null;
    let bestOff = 900;
    WORLD_INTERCEPT_TARGETS_3D.forEach(c => {
        const off = computeTrueOffNadirDeg3D(sat.lastPos, c.lat, c.lng);
        if (off < bestOff) {
            bestOff = off;
            bestCity = c;
        }
    });
    if (!bestCity) {
        const ahead = getPositionAtTime3D(sat.satrec, new Date(Date.now() + 18000)) || sat.lastPos;
        bestCity = { name: 'OPEN OCEAN TRACK', lat: ahead.lat, lng: ahead.lng };
    }
    _gimbalTargetCity = bestCity;
}

function computeGimbalPoseAtMs3D(sat, city, epochMs) {
    if (!sat || !sat.satrec || !city) return null;
    const pos = getPositionAtTime3D(sat.satrec, new Date(epochMs));
    if (!pos) return null;

    const offNadir = computeTrueOffNadirDeg3D(pos, city.lat, city.lng);
    const clampedOff = offNadir >= 900 ? 60 : offNadir;
    const satToCityHeading = computeBearingDegFast3D(pos.lat, pos.lng, city.lat, city.lng);
    const tilt = Math.max(18, Math.min(68, clampedOff * 1.15));

    return {
        pos,
        offNadir: clampedOff,
        satToCityHeading,
        cam: {
            center: { lat: city.lat, lng: city.lng, altitude: 0 },
            range: 1150000,
            tilt: tilt,
            heading: satToCityHeading
        }
    };
}

function updateGimbalHud3D() {
    const sat = getActiveSelectedSat3D();
    if (!sat || !sat.satrec) return;
    if (!_gimbalTargetCity) pickGimbalTargetCity3D();

    const pos = getPositionAtTime3D(sat.satrec, new Date()) || sat.lastPos;
    if (!pos) return;

    let offNadir = computeTrueOffNadirDeg3D(pos, _gimbalTargetCity.lat, _gimbalTargetCity.lng);
    if (offNadir > 62) {
        pickGimbalTargetCity3D();
        offNadir = computeTrueOffNadirDeg3D(pos, _gimbalTargetCity.lat, _gimbalTargetCity.lng);
    }

    const res = computeGimbalPoseAtMs3D(sat, _gimbalTargetCity, Date.now());
    if (!res) return;

    setSensorHud3D(
        true,
        `GIMBAL TARGET SLEW // ${sat.name} → ${_gimbalTargetCity.name}`,
        `OFF-NADIR ${res.offNadir.toFixed(1)}° • SLEW AZ ${((res.satToCityHeading + 360) % 360).toFixed(0)}°`,
        true
    );
}

function updateGimbalCamera3D(smoothFly = false, perfNow = performance.now(), dtSec = 0.0167) {
    const sat = getActiveSelectedSat3D();
    if (!sat || !sat.satrec) return;
    if (!_gimbalTargetCity) pickGimbalTargetCity3D();

    if (smoothFly) {
        updateGimbalHud3D();
        flyToPredictedTrack3D((futureMs) => {
            const res = computeGimbalPoseAtMs3D(sat, _gimbalTargetCity, futureMs);
            return res ? res.cam : null;
        }, 1600);
        return;
    }

    if (!isProgrammaticCameraMove) {
        const res = computeGimbalPoseAtMs3D(sat, _gimbalTargetCity, getHighResNowMs3D(perfNow));
        if (res) {
            applyContinuousCameraPose3D(res.cam, perfNow, dtSec);
        }
    }
}

/**
 * Over-the-Shoulder 3D Orbital Chase Camera:
 * Note: <gmp-map-3d> internally clamps high-altitude center.altitude down to near-surface pivots, which previously
 * pushed a 600 km spacecraft above the top edge of the viewport! Anchoring center on the ground (altitude: 0)
 * 5.75 deg (~640 km) ahead along track with a slight -12.8 deg over-the-shoulder offset places:
 *  - Spacecraft icon + forward orbital track dead-center (~53% X, ~44% Y)
 *  - White nadir tether + 10/20/30 deg ground footprint rings cleanly below it (~52% X, ~70% Y) clear of UI panels
 *  - Curved Earth horizon limb ahead (~25% Y)
 */
function computeChasePoseAtMs3D(sat, epochMs) {
    if (!sat || !sat.satrec) return null;
    const pos = getPositionAtTime3D(sat.satrec, new Date(epochMs));
    if (!pos) return null;
    const ahead = getPositionAtTime3D(sat.satrec, new Date(epochMs + 20000)) || pos;
    const trackHeading = computeBearingDegFast3D(pos.lat, pos.lng, ahead.lat, ahead.lng);
    const altMeters = Math.max(100000, pos.altitudeKm * 1000);

    // Scale forward ground pivot slightly with spacecraft altitude so both 530 km (Legion) and 625 km (WV-3/Pleiades/Suncatcher) stay dead-center
    const altRatio = Math.max(0.8, Math.min(1.25, pos.altitudeKm / 600));
    const pivotTarget = sphericalOffsetFast3D(pos.lat, pos.lng, 5.75 * altRatio, (trackHeading - 12.8 + 360) % 360);
    const camHeading = (trackHeading - 6.0 + 360) % 360;

    return {
        pos,
        altMeters,
        cam: {
            center: {
                lat: pivotTarget.lat,
                lng: pivotTarget.lng,
                altitude: 0
            },
            range: 3200000 * altRatio,
            tilt: 57,
            heading: camHeading
        }
    };
}

function updateChaseHud3D(sat) {
    if (!sat || !sat.satrec) return;
    const pos = getPositionAtTime3D(sat.satrec, new Date()) || sat.lastPos;
    if (!pos) return;

    const statusPill = document.getElementById('cameraStatusPill');
    if (statusPill && currentCameraMode === 'chase') {
        const nextText = `CHASE: ${sat.name}`;
        if (statusPill.textContent !== nextText) statusPill.textContent = nextText;
    }

    setSensorHud3D(
        true,
        `ORBITAL CHASE // ${sat.name}`,
        `ALT ${pos.altitudeKm.toFixed(0)} km • LAT ${pos.lat.toFixed(1)}° LNG ${pos.lng.toFixed(1)}°`,
        false
    );
}

function updateChaseCamera(smoothFly = false, perfNow = performance.now(), dtSec = 0.0167) {
    const sat = getActiveSelectedSat3D();
    if (!sat || !sat.satrec) return;

    if (smoothFly) {
        updateChaseHud3D(sat);
        if (typeof updateSingleOrbitTrack3D === 'function') {
            updateSingleOrbitTrack3D(sat, new Date(), typeof getCameraVecEarthRadii3D === 'function' ? getCameraVecEarthRadii3D() : null, true);
        }
        flyToPredictedTrack3D((futureMs) => {
            const res = computeChasePoseAtMs3D(sat, futureMs);
            return res ? res.cam : null;
        }, 1600);
        return;
    }

    const res = computeChasePoseAtMs3D(sat, getHighResNowMs3D(perfNow));
    if (!res) return;

    // Keep the chased spacecraft marker locked in 60-FPS sync with the chase camera (even during fly-in!)
    if (sat.marker && sat.marker.isConnected) {
        sat.marker.position = { lat: res.pos.lat, lng: res.pos.lng, altitude: res.altMeters };
    }

    if (!isProgrammaticCameraMove) {
        applyContinuousCameraPose3D(res.cam, perfNow, dtSec);
    }
}

function startAutoDirector() {
    const steps = [
        { label: 'DIRECTOR: LOCAL NOON', action: () => { setSensorHud3D(false); flyToLocalNoon(); } },
        { label: 'DIRECTOR: LIVE INTERCEPT', action: () => pickAndFlyLiveIntercept3D(true) },
        {
            label: 'DIRECTOR: CHASE EO SPACECRAFT',
            action: () => {
                _directorSubMode3D = 'chase';
                const eoSats = satellites3D.filter(s => !s.isSuncatcher && s.enabled);
                if (eoSats.length > 0) {
                    chaseTargetSatName = eoSats[directorStepIdx % eoSats.length].name;
                }
                updateChaseCamera(true);
            }
        },
        {
            label: 'DIRECTOR: SLOW ROTATE',
            action: () => {
                _directorSubMode3D = 'rotate';
                setSensorHud3D(false);
                const sunPos = getSunPosition(new Date());
                rotateLng = ((sunPos.lng + 105 + 540) % 360) - 180;
                flyToCamera({
                    center: { lat: 16, lng: rotateLng, altitude: 0 },
                    range: ORBITAL_GLOBAL_RANGE,
                    tilt: 0,
                    heading: 0
                }, 1800);
            }
        },
        {
            label: 'DIRECTOR: GIMBAL TARGET SLEW',
            action: () => {
                _directorSubMode3D = 'gimbal';
                const eoSats = satellites3D.filter(s => !s.isSuncatcher && s.enabled);
                if (eoSats.length > 0) {
                    chaseTargetSatName = eoSats[(directorStepIdx + 1) % eoSats.length].name;
                }
                pickGimbalTargetCity3D();
                updateGimbalCamera3D(true);
            }
        },
        {
            label: 'DIRECTOR: CHASE SUNCATCHER',
            action: () => {
                _directorSubMode3D = 'chase';
                const sunSat = satellites3D.find(s => s.isSuncatcher && s.enabled);
                chaseTargetSatName = sunSat ? sunSat.name : 'WORLDVIEW-3 (WV-3)';
                updateChaseCamera(true);
            }
        }
    ];

    directorStepIdx = 0;
    const runStep = () => {
        if (currentCameraMode !== 'director') return;
        _directorSubMode3D = null;
        interceptTarget3D = null;
        clearInterceptVisuals3D();
        const step = steps[directorStepIdx % steps.length];
        const statusPill = document.getElementById('cameraStatusPill');
        if (statusPill) statusPill.textContent = step.label;
        step.action();
        directorStepIdx++;
    };

    runStep();
    directorTimer = setInterval(runStep, 17000);
}

function startCameraLoop() {
    let lastTick = performance.now();
    const step = (now) => {
        const dtSec = Math.min((now - lastTick) / 1000, 0.2);
        lastTick = now;

        if (map3D) {
            const activeTrackMode = (currentCameraMode === 'director' && _directorSubMode3D)
                ? _directorSubMode3D
                : currentCameraMode;

            if (activeTrackMode === 'chase') {
                updateChaseCamera(false, now, dtSec);
            } else if (!isProgrammaticCameraMove) {
                if (activeTrackMode === 'gimbal') {
                    updateGimbalCamera3D(false, now, dtSec);
                } else if (activeTrackMode === 'rotate') {
                    rotateLng += 4.2 * dtSec;
                    if (rotateLng > 180) rotateLng -= 360;
                    map3D.center = { lat: 16, lng: rotateLng, altitude: 0 };
                }
            }
            if (typeof refreshOrbitLimbFade3D === 'function') {
                refreshOrbitLimbFade3D();
            }
            if (typeof refreshNightShaderCompensation3D === 'function') {
                refreshNightShaderCompensation3D(false);
            }
        }
        requestAnimationFrame(step);
    };
    requestAnimationFrame(step);

    // Sync HUD telemetry text, Live Intercept cuts, night opacity, and urban LOD every 500ms (never steps 60-FPS tracking cameras!)
    setInterval(() => {
        if (!map3D) return;
        updateNightOpacityForRange3D();
        if (typeof updateNightLightsLODForRange3D === 'function') {
            updateNightLightsLODForRange3D();
        }

        const activeTrackMode = (currentCameraMode === 'director' && _directorSubMode3D)
            ? _directorSubMode3D
            : currentCameraMode;

        if (activeTrackMode === 'chase') {
            updateChaseHud3D(getActiveSelectedSat3D());
        } else if (activeTrackMode === 'gimbal') {
            updateGimbalHud3D();
        }

        if (currentCameraMode === 'intercept' || (currentCameraMode === 'director' && interceptTarget3D)) {
            updateLiveInterceptHud3D();
        }
        if (currentCameraMode === 'intercept') {
            // Hold shot until satellite sweeps 14s past Closest Approach (with 38s safety cap), then cut to next overflight
            const nowMs = Date.now();
            if (!interceptTarget3D || (nowMs > interceptTarget3D.tcaMs + 14000) || (nowMs - interceptLastPickMs > 38000)) {
                pickAndFlyLiveIntercept3D(true);
            }
        }

        if (isProgrammaticCameraMove) return;

        if (currentCameraMode === 'noon') {
            const sunPos = getSunPosition(new Date());
            map3D.center = {
                lat: Math.max(-20, Math.min(24, sunPos.lat + 18)),
                lng: sunPos.lng,
                altitude: 0
            };
        }
    }, 500);
}

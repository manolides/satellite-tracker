/**
 * Satellite Tracker - WarGames Mode (Two-Act WOPR & WOPR_REALTIME Engine)
 * Act I: A House of Dynamite (Pre-Armageddon Crisis)
 * Act II: OPLAN 8010-12 Global Thermonuclear War
 */

// --- Time Compression & Weapon Kinematics ---
// WOPR_REALTIME uses 1x real-world physics.
// Standard WOPR uses FAST_MODE_TIME_COMPRESSION (12x -> ~4.5 minutes total).
const FAST_MODE_TIME_COMPRESSION = 12;

const WEAPON_SPEEDS_MPH = {
    ICBM: 15500,          // ~6.9 km/s average ground-track speed (Minuteman III, Sarmat, Yars, DF-41, Hwasong-18)
    SLBM_DEPRESSED: 11500,// ~5.1 km/s flat trajectory (Forward Trident II D5, Bulava)
    SLBM_STANDARD: 14000, // ~6.2 km/s standard arc (Trident II D5, Bulava, JL-3, M51)
    IRBM_MRBM: 9500,      // ~4.2 km/s regional ballistic / ASBM (DF-26, Agni-V, Shaheen-III, Shahab-3, Jericho-III)
    HYPERSONIC_ALCM: 4800,// ~Mach 6.3 stand-off nuclear cruise / hypersonic (AGM-181 LRSO, HACM, Kh-102/Kinzhal, ASMP-A)
    BOMBER: 620,          // Subsonic/transonic strategic patrol (B-2 Spirit, B-52H, H-6N)
    BOMBER_DASH: 1100,    // Supersonic dash (Tu-160 Blackjack, Rafale-B)
    ABM_MIDCOURSE: 15000, // Exo-atmospheric interceptor average flyout speed incl. boost (GBI, SM-3 IIA, HQ-19, Arrow-3)
    ABM_TERMINAL_FAST: 9500, // High-endoatmospheric sprint interceptor (Moscow A-135 53T6 Gazelle)
    ABM_TERMINAL: 6200    // Terminal SAM/ABM flyout speed (THAAD, Patriot PAC-3, S-400/S-500)
};

let savedPreWoprView = null;

// Soft-clamp extreme polar latitudes (>73N) to <=79.4N so polar ICBM arcs & radar fans stay visible in Mercator
function clampMercatorPolarLat(lat) {
    if (lat <= 73) return lat;
    return 73 + 6.4 * Math.tanh((lat - 73) / 8.5);
}

// Latitude visual scale factor so Google Maps Mercator circles don't balloon 3x at 65N-75N
function mercatorLatScale(lat) {
    return Math.max(0.36, Math.cos(Math.min(Math.abs(lat), 78) * Math.PI / 180));
}

// Build a smooth, Mercator-safe geodesic waypoint array (prevents disappearing off 85N & antimeridian flips)
function buildMercatorSafeArc(origin, target, steps = 48) {
    const oLatLng = origin instanceof google.maps.LatLng ? origin : new google.maps.LatLng(origin);
    const tLatLng = target instanceof google.maps.LatLng ? target : new google.maps.LatLng(target);
    const rawPts = [];

    for (let i = 0; i <= steps; i++) {
        const p = google.maps.geometry.spherical.interpolate(oLatLng, tLatLng, i / steps);
        rawPts.push({ lat: clampMercatorPolarLat(p.lat()), lng: p.lng() });
    }

    // Subdivide any high-polar step where longitude swings >35 deg in one step so wrap direction is unambiguous
    const safePts = [rawPts[0]];
    for (let i = 1; i < rawPts.length; i++) {
        const prev = safePts[safePts.length - 1];
        const curr = rawPts[i];
        let dLng = curr.lng - prev.lng;
        if (dLng > 180) dLng -= 360;
        if (dLng < -180) dLng += 360;

        if (Math.abs(dLng) > 35) {
            const subSteps = Math.ceil(Math.abs(dLng) / 20);
            for (let s = 1; s < subSteps; s++) {
                const frac = s / subSteps;
                let lng = prev.lng + dLng * frac;
                if (lng > 180) lng -= 360;
                if (lng < -180) lng += 360;
                safePts.push({
                    lat: prev.lat + (curr.lat - prev.lat) * frac,
                    lng
                });
            }
        }
        safePts.push(curr);
    }
    return safePts;
}

// Sample a precomputed arc waypoint array at progress fraction [0..1]
function sampleArcPoints(arcPoints, fraction) {
    if (!arcPoints || arcPoints.length === 0) return { lat: 0, lng: 0 };
    if (fraction <= 0) return arcPoints[0];
    if (fraction >= 1) return arcPoints[arcPoints.length - 1];

    const exactIdx = fraction * (arcPoints.length - 1);
    const idx = Math.floor(exactIdx);
    const rem = exactIdx - idx;
    const a = arcPoints[idx];
    const b = arcPoints[Math.min(idx + 1, arcPoints.length - 1)];

    let dLng = b.lng - a.lng;
    if (dLng > 180) dLng -= 360;
    if (dLng < -180) dLng += 360;
    let lng = a.lng + dLng * rem;
    if (lng > 180) lng -= 360;
    if (lng < -180) lng += 360;

    return {
        lat: a.lat + (b.lat - a.lat) * rem,
        lng
    };
}

// Helper: Spherical interpolation returning a Mercator-safe {lat, lng} literal
function interpolateCoords(origin, target, fraction) {
    const arc = buildMercatorSafeArc(origin, target, 48);
    return sampleArcPoints(arc, fraction);
}

// --- WarGames Map Style ---
const WARGAMES_MAP_STYLE = [
    {
        "featureType": "all",
        "elementType": "geometry.stroke",
        "stylers": [{ "visibility": "off" }]
    },
    {
        "featureType": "all",
        "elementType": "geometry.fill",
        "stylers": [{ "color": "#000000" }]
    },
    {
        "featureType": "all",
        "elementType": "labels",
        "stylers": [{ "visibility": "off" }]
    },
    {
        "featureType": "administrative.country",
        "elementType": "geometry.stroke",
        "stylers": [{ "visibility": "on" }, { "color": "#00ffff" }, { "weight": 2 }]
    },
    {
        "featureType": "administrative.province",
        "elementType": "geometry.stroke",
        "stylers": [{ "visibility": "on" }, { "color": "#00ffff" }, { "weight": 1 }]
    },
    {
        "featureType": "landscape",
        "elementType": "geometry.fill",
        "stylers": [{ "color": "#000a0a" }]
    },
    {
        "featureType": "water",
        "elementType": "geometry.fill",
        "stylers": [{ "color": "#000000" }]
    },
    {
        "featureType": "poi",
        "stylers": [{ "visibility": "off" }]
    },
    {
        "featureType": "road",
        "stylers": [{ "visibility": "off" }]
    },
    {
        "featureType": "transit",
        "stylers": [{ "visibility": "off" }]
    }
];

const COASTLINE_GEOJSON_URL = 'https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/110m/physical/ne_110m_coastline.json';
const CITIES_GEOJSON_URL = 'https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/110m/cultural/ne_110m_populated_places.json';

// --- Global Order of Battle & Strategic Targets (102 Stateful Nodes) ---
const STRATEGIC_TARGETS = [
    // === BLUE TEAM: UNITED STATES (CONUS C2, ICBM WINGS, BOMBERS, RADARS, ABM, PORTS) ===
    { "id": "norad", "name": "NORAD (Cheyenne Mtn)", "lat": 38.744, "lng": -104.845, "team": "usa", "type": "command" },
    { "id": "stratcom", "name": "USSTRATCOM (Offutt AFB)", "lat": 41.118, "lng": -95.912, "team": "usa", "type": "command" },
    { "id": "raven_rock", "name": "Raven Rock (Site R) / D.C.", "lat": 39.734, "lng": -77.418, "team": "usa", "type": "command" },
    { "id": "malmstrom", "name": "Malmstrom AFB (341st MW)", "lat": 47.505, "lng": -111.183, "team": "usa", "type": "icbm" },
    { "id": "minot", "name": "Minot AFB (91st MW / 5th BW)", "lat": 48.415, "lng": -101.358, "team": "usa", "type": "icbm" },
    { "id": "fe_warren", "name": "F.E. Warren AFB (90th MW)", "lat": 41.145, "lng": -104.870, "team": "usa", "type": "icbm" },
    { "id": "whiteman", "name": "Whiteman AFB (509th BW B-2)", "lat": 38.730, "lng": -93.547, "team": "usa", "type": "air" },
    { "id": "barksdale", "name": "Barksdale AFB (2nd BW B-52H)", "lat": 32.501, "lng": -93.662, "team": "usa", "type": "air" },
    { "id": "kitsap", "name": "Naval Base Kitsap (Bangor SSBN)", "lat": 47.721, "lng": -122.710, "team": "usa", "type": "sub" },
    { "id": "kings_bay", "name": "Kings Bay Naval Base (SSBN)", "lat": 30.790, "lng": -81.520, "team": "usa", "type": "sub" },
    { "id": "norfolk", "name": "Naval Station Norfolk", "lat": 36.945, "lng": -76.302, "team": "usa", "type": "sub" },
    { "id": "san_diego", "name": "Naval Base San Diego", "lat": 32.684, "lng": -117.127, "team": "usa", "type": "sub" },
    { "id": "vandenberg", "name": "Vandenberg SFB (GMD / Space)", "lat": 34.742, "lng": -120.572, "team": "usa", "type": "abm" },
    { "id": "ft_greely", "name": "Fort Greely (49th MDB GMD)", "lat": 63.962, "lng": -145.727, "team": "usa", "type": "abm" },
    { "id": "clear_sfs", "name": "Clear SFS (BMEWS Radar)", "lat": 64.290, "lng": -149.186, "team": "usa", "type": "radar" },
    { "id": "cavalier_sfs", "name": "Cavalier SFS (PARCS Radar)", "lat": 48.724, "lng": -97.899, "team": "usa", "type": "radar" },
    { "id": "beale_afb", "name": "Beale AFB (PAVE PAWS Radar)", "lat": 39.136, "lng": -121.436, "team": "usa", "type": "radar" },
    { "id": "cape_cod_sfs", "name": "Cape Cod SFS (PAVE PAWS Radar)", "lat": 41.753, "lng": -70.538, "team": "usa", "type": "radar" },
    { "id": "sbx1_radar", "name": "SBX-1 Sea-Based X-Band Radar", "lat": 51.800, "lng": 176.600, "team": "usa", "type": "radar" },

    // === BLUE TEAM: INDOPACOM, FORWARD BASES, DEPLOYED CSGs & FORWARD SSBNs ===
    { "id": "pearl_harbor", "name": "Pearl Harbor (INDOPACOM HQ)", "lat": 21.344, "lng": -157.949, "team": "usa", "type": "command" },
    { "id": "andersen_guam", "name": "Andersen AFB (Guam B-2 BTF)", "lat": 13.584, "lng": 144.924, "team": "usa", "type": "air" },
    { "id": "diego_garcia", "name": "NSF Diego Garcia (B-2 BTF)", "lat": -7.313, "lng": 72.411, "team": "usa", "type": "air" },
    { "id": "yokosuka", "name": "Yokosuka Naval Base (7th Fleet)", "lat": 35.293, "lng": 139.662, "team": "jpn", "type": "sub" },
    { "id": "sasebo", "name": "Sasebo Naval Base", "lat": 33.165, "lng": 129.715, "team": "jpn", "type": "sub" },
    { "id": "kadena", "name": "Kadena Air Base (Okinawa)", "lat": 26.355, "lng": 127.767, "team": "jpn", "type": "air" },
    { "id": "misawa", "name": "Misawa Air Base", "lat": 40.702, "lng": 141.367, "team": "jpn", "type": "intel" },
    { "id": "osan", "name": "Osan Air Base (THAAD/PAC-3)", "lat": 37.090, "lng": 127.033, "team": "kor", "type": "air" },
    { "id": "camp_humphreys", "name": "Camp Humphreys (USFK HQ)", "lat": 36.967, "lng": 127.023, "team": "kor", "type": "command" },
    { "id": "pine_gap", "name": "Joint Defence Facility Pine Gap", "lat": -23.799, "lng": 133.737, "team": "nato", "type": "intel" },

    // === BLUE TEAM: DEPLOYED CARRIER STRIKE GROUPS & SSBN PATROL BOXES ===
    { "id": "csg5_phil", "name": "USN CSG-5 (USS George Washington)", "lat": 21.500, "lng": 126.500, "team": "usa", "type": "csg" },
    { "id": "csg9_arabian", "name": "USN CSG-9 (USS Abraham Lincoln)", "lat": 22.500, "lng": 61.500, "team": "usa", "type": "csg" },
    { "id": "csg12_norw", "name": "USN CSG-12 (USS Gerald R. Ford)", "lat": 64.500, "lng": -2.000, "team": "usa", "type": "csg" },
    { "id": "csg1_epac", "name": "USN CSG-1 (USS Carl Vinson)", "lat": 31.500, "lng": -121.500, "team": "usa", "type": "csg" },
    { "id": "aegis_soj", "name": "JMSDF/USN Aegis BMD Task Group", "lat": 38.500, "lng": 135.500, "team": "jpn", "type": "csg" },
    { "id": "us_ssbn_norw1", "name": "USS Tennessee (SSBN-734 Patrol)", "lat": 66.200, "lng": 4.200, "team": "usa", "type": "ssbn" },
    { "id": "us_ssbn_norw2", "name": "USS Alaska (SSBN-732 Patrol)", "lat": 69.500, "lng": 6.500, "team": "usa", "type": "ssbn" },
    { "id": "us_ssbn_phil1", "name": "USS Ohio / Kentucky (SSBN Patrol)", "lat": 22.200, "lng": 132.400, "team": "usa", "type": "ssbn" },
    { "id": "us_ssbn_phil2", "name": "USS Maine (SSBN-741 Patrol)", "lat": 27.800, "lng": 138.000, "team": "usa", "type": "ssbn" },
    { "id": "us_ssbn_goa", "name": "USS Henry M. Jackson (SSBN Patrol)", "lat": 52.500, "lng": -142.000, "team": "usa", "type": "ssbn" },
    { "id": "us_ssbn_natl", "name": "USS Wyoming (SSBN-742 Patrol)", "lat": 47.000, "lng": -34.000, "team": "usa", "type": "ssbn" },

    // === BLUE TEAM: NATO, EUROPE & ISRAEL ===
    { "id": "northwood", "name": "Northwood HQ (UK/NATO MARCOM)", "lat": 51.629, "lng": -0.417, "team": "nato", "type": "command" },
    { "id": "nato_hq", "name": "NATO HQ (Brussels / SHAPE)", "lat": 50.879, "lng": 4.426, "team": "nato", "type": "command" },
    { "id": "faslane", "name": "HMNB Clyde (Faslane SSBN)", "lat": 56.069, "lng": -4.814, "team": "nato", "type": "sub" },
    { "id": "ile_longue", "name": "Île Longue (French SSBN)", "lat": 48.306, "lng": -4.506, "team": "nato", "type": "sub" },
    { "id": "uk_ssbn_patrol", "name": "HMS Vanguard (UK SSBN Patrol)", "lat": 59.500, "lng": -14.500, "team": "nato", "type": "ssbn" },
    { "id": "fr_ssbn_patrol", "name": "SNLE Le Triomphant (FR SSBN Patrol)", "lat": 46.200, "lng": -9.500, "team": "nato", "type": "ssbn" },
    { "id": "raf_fairford", "name": "RAF Fairford (Forward Bomber Base)", "lat": 51.682, "lng": -1.790, "team": "nato", "type": "air" },
    { "id": "st_dizier", "name": "BA 113 Saint-Dizier (Rafale-B Nuclear)", "lat": 48.636, "lng": 4.899, "team": "nato", "type": "air" },
    { "id": "ramstein", "name": "Ramstein Air Base", "lat": 49.437, "lng": 7.600, "team": "nato", "type": "air" },
    { "id": "incirlik", "name": "Incirlik Air Base", "lat": 37.001, "lng": 35.425, "team": "nato", "type": "air" },
    { "id": "fylingdales", "name": "RAF Fylingdales (BMEWS Radar)", "lat": 54.362, "lng": -0.666, "team": "nato", "type": "radar" },
    { "id": "thule_radar", "name": "Pituffik / Thule SFB (BMEWS Radar)", "lat": 76.531, "lng": -68.703, "team": "nato", "type": "radar" },
    { "id": "aegis_poland", "name": "NSF Redzikowo (Aegis Ashore Poland)", "lat": 54.479, "lng": 17.100, "team": "nato", "type": "abm" },
    { "id": "aegis_romania", "name": "NSF Deveselu (Aegis Ashore Romania)", "lat": 44.079, "lng": 24.416, "team": "nato", "type": "abm" },
    { "id": "palmachim", "name": "Palmachim AB (Arrow-3 / Jericho)", "lat": 31.898, "lng": 34.691, "team": "nato", "type": "abm" },

    // === RED TEAM: RUSSIAN FEDERATION (C2, SILOS, BOMBERS, RADARS, ABM, SSBNs) ===
    { "id": "moscow_ndcc", "name": "Moscow NDCC & A-135 ABM Ring", "lat": 55.650, "lng": 37.590, "team": "rus", "type": "command" },
    { "id": "kosvinsky", "name": "Kosvinsky Kamen (Perimetr C2 Bunker)", "lat": 59.516, "lng": 59.061, "team": "rus", "type": "command" },
    { "id": "yamantau", "name": "Mount Yamantau (Deep Bunker)", "lat": 54.255, "lng": 58.102, "team": "rus", "type": "command" },
    { "id": "kozelsk", "name": "Kozelsk (28th Guards ICBM Div)", "lat": 53.797, "lng": 35.801, "team": "rus", "type": "icbm" },
    { "id": "tatishchevo", "name": "Tatishchevo (60th ICBM Div)", "lat": 51.666, "lng": 45.583, "team": "rus", "type": "icbm" },
    { "id": "dombarovsky", "name": "Dombarovsky (13th Sarmat ICBM Div)", "lat": 51.096, "lng": 59.837, "team": "rus", "type": "icbm" },
    { "id": "uzhur", "name": "Uzhur (62nd Sarmat ICBM Div)", "lat": 55.300, "lng": 89.830, "team": "rus", "type": "icbm" },
    { "id": "teykovo", "name": "Teykovo (54th Mobile Yars Div)", "lat": 56.850, "lng": 40.530, "team": "rus", "type": "icbm" },
    { "id": "plesetsk", "name": "Plesetsk Cosmodrome (Yars/Sarmat)", "lat": 62.927, "lng": 40.574, "team": "rus", "type": "icbm" },
    { "id": "engels2", "name": "Engels-2 Air Base (Tu-160/Tu-95)", "lat": 51.483, "lng": 46.211, "team": "rus", "type": "air" },
    { "id": "olenya", "name": "Olenya Air Base (Kola Tu-160/Tu-95)", "lat": 68.152, "lng": 33.465, "team": "rus", "type": "air" },
    { "id": "ukrainka", "name": "Ukrainka Air Base (Far East Tu-95MS)", "lat": 51.170, "lng": 128.440, "team": "rus", "type": "air" },
    { "id": "severomorsk", "name": "Severomorsk / Gadzhiyevo (North Fleet)", "lat": 69.257, "lng": 33.321, "team": "rus", "type": "sub" },
    { "id": "vilyuchinsk", "name": "Vilyuchinsk (Pacific SSBN Base)", "lat": 52.926, "lng": 158.423, "team": "rus", "type": "sub" },
    { "id": "voronezh_lekhtusi", "name": "Lekhtusi (Voronezh-M Radar)", "lat": 60.275, "lng": 30.546, "team": "rus", "type": "radar" },
    { "id": "voronezh_kaliningrad", "name": "Pionersky Kaliningrad (Voronezh-DM)", "lat": 54.857, "lng": 20.182, "team": "rus", "type": "radar" },
    { "id": "voronezh_armavir", "name": "Armavir (Voronezh-DM Radar)", "lat": 44.925, "lng": 40.984, "team": "rus", "type": "radar" },
    { "id": "voronezh_irkutsk", "name": "Usolye-Sibirskoye (Voronezh-M)", "lat": 52.855, "lng": 103.232, "team": "rus", "type": "radar" },
    { "id": "ru_sag_barents", "name": "RF Northern Fleet SAG (Adm. Nakhimov)", "lat": 71.000, "lng": 35.000, "team": "rus", "type": "csg" },
    // Russian SSBN Patrol Boxes (10 Units across 4 Zones)
    { "id": "ru_ssbn_watl1", "name": "K-554 Imperator Aleksandr III (W.Atl Box)", "lat": 34.500, "lng": -64.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_watl2", "name": "K-561 Kazan / Borei (N.Atl Box)", "lat": 40.500, "lng": -60.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_barents1", "name": "K-535 Yuriy Dolgorukiy (Barents Bastion)", "lat": 72.500, "lng": 36.500, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_barents2", "name": "K-549 Knyaz Vladimir (Barents Bastion)", "lat": 74.200, "lng": 42.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_arctic", "name": "K-114 Tula (Arctic Ice Cap Bastion)", "lat": 82.000, "lng": 20.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_okhotsk1", "name": "K-550 Aleksandr Nevsky (Okhotsk Bastion)", "lat": 54.500, "lng": 149.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_okhotsk2", "name": "K-551 Vladimir Monomakh (Okhotsk Bastion)", "lat": 51.500, "lng": 146.500, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_okhotsk3", "name": "K-552 Knyaz Oleg (Okhotsk Bastion)", "lat": 56.000, "lng": 152.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_nepac1", "name": "K-553 Generalissimus Suvorov (NE.Pac Box)", "lat": 47.500, "lng": -136.000, "team": "rus", "type": "ssbn" },
    { "id": "ru_ssbn_nepac2", "name": "K-555 Knyaz Pozharskiy (Gulf of Alaska Box)", "lat": 53.000, "lng": -146.000, "team": "rus", "type": "ssbn" },

    // === RED TEAM: CHINA (PLA ROCKET FORCE, PLAN CSG, SCS TYPE 094 BASTION, HQ-19 ABM) ===
    { "id": "beijing_c2", "name": "Central Theater Command / Western Hills", "lat": 39.954, "lng": 116.175, "team": "chn", "type": "command" },
    { "id": "yumen_silos", "name": "Yumen DF-41 Silo Field (Gansu)", "lat": 40.260, "lng": 96.720, "team": "chn", "type": "icbm" },
    { "id": "hami_silos", "name": "Hami DF-41 Silo Field (Xinjiang)", "lat": 42.810, "lng": 93.510, "team": "chn", "type": "icbm" },
    { "id": "ordos_silos", "name": "Ordos / Yulin DF-41 Silo Field", "lat": 39.600, "lng": 109.780, "team": "chn", "type": "icbm" },
    { "id": "sundian_silos", "name": "Sundian / Luanchuan (DF-5B/DF-41)", "lat": 34.380, "lng": 111.650, "team": "chn", "type": "icbm" },
    { "id": "korla_abm", "name": "Korla ABM & Hypersonic Test Complex", "lat": 41.727, "lng": 86.175, "team": "chn", "type": "abm" },
    { "id": "anqing_air", "name": "Anqing Air Base (H-6N Bomber Div)", "lat": 30.580, "lng": 117.050, "team": "chn", "type": "air" },
    { "id": "yulin_hainan", "name": "Yulin Naval Base (Hainan SSBN HQ)", "lat": 18.207, "lng": 109.689, "team": "chn", "type": "sub" },
    { "id": "plan_shandong", "name": "PLAN Shandong CSG (Luzon Strait Ex)", "lat": 20.000, "lng": 118.000, "team": "chn", "type": "csg" },
    { "id": "cn_ssbn_scs1", "name": "Changzheng-18 (Type 094 SCS Bastion)", "lat": 16.500, "lng": 112.500, "team": "chn", "type": "ssbn" },
    { "id": "cn_ssbn_scs2", "name": "Changzheng-10 (Type 094 SCS Bastion)", "lat": 17.800, "lng": 115.200, "team": "chn", "type": "ssbn" },

    // === RED TEAM: NORTH KOREA (DPRK) & IRAN (IRGC) ===
    { "id": "sohae", "name": "Sohae / Tongchang-ri Launch Facility", "lat": 39.660, "lng": 124.705, "team": "dprk", "type": "icbm" },
    { "id": "kangdong", "name": "Kangdong / Pyongyang TEL Garrison", "lat": 39.140, "lng": 126.090, "team": "dprk", "type": "icbm" },
    { "id": "sinori", "name": "Sino-ri Missile Operating Base", "lat": 39.630, "lng": 125.330, "team": "dprk", "type": "icbm" },
    { "id": "sinpo_sub", "name": "Sinpo Naval Shipyard (DPRK SSB Base)", "lat": 40.030, "lng": 128.180, "team": "dprk", "type": "sub" },
    { "id": "punggyeri", "name": "Punggye-ri / Mantapsan Complex", "lat": 41.280, "lng": 129.088, "team": "dprk", "type": "icbm" },
    { "id": "khorramabad", "name": "Imam Ali Base Khorramabad (IRGC IRBM)", "lat": 33.460, "lng": 48.280, "team": "irn", "type": "icbm" },
    { "id": "tabriz_irbm", "name": "Tabriz IRGC Missile Complex", "lat": 38.090, "lng": 46.290, "team": "irn", "type": "icbm" }
];

// Custom SVG Paths for WOPR Symbols
const ICONS = {
    SQUARE: 'M -1.1,-1.1 1.1,-1.1 1.1,1.1 -1.1,1.1 z',
    DIAMOND: 'M 0,-1.4 1.4,0 0,1.4 -1.4,0 z',
    TRIANGLE: 'M 0,-1.5 1.3,1 -1.3,1 z',
    HEXAGON: 'M 0,-1.4 1.2,-0.7 1.2,0.7 0,1.4 -1.2,0.7 -1.2,-0.7 z',
    CARRIER: 'M -1.6,-0.6 1.2,-0.6 1.6,0 1.2,0.6 -1.6,0.6 z',
    STEALTH_WING: 'M 0,-1.6 1.8,1.0 0.7,1.0 0,0.3 -0.7,1.0 -1.8,1.0 z'
};

function startZuluClock() {
    updateZuluClock();
    if (zuluInterval) clearInterval(zuluInterval);
    zuluInterval = setInterval(updateZuluClock, 1000);
}

function stopZuluClock() {
    if (zuluInterval) clearInterval(zuluInterval);
}

function updateZuluClock() {
    const now = new Date();
    const hours = now.getUTCHours().toString().padStart(2, '0');
    const minutes = now.getUTCMinutes().toString().padStart(2, '0');
    const seconds = now.getUTCSeconds().toString().padStart(2, '0');

    const clockElement = document.getElementById('zulu-clock');
    if (clockElement) {
        clockElement.innerText = `${hours}:${minutes}:${seconds} ZULU`;
    }
}

/**
 * WOPR Mode Initialization
 */
function toggleWarGamesMode(scenarioIdOverride) {
    if (!isWarGamesMode && map) {
        savedPreWoprView = {
            center: map.getCenter(),
            zoom: map.getZoom()
        };
    }
    isWarGamesMode = true;
    const body = document.body;

    body.classList.add('wopr-mode');
    if (scenarioIdOverride !== 0) {
        body.classList.add('wopr-simulation');
    } else {
        body.classList.remove('wopr-simulation');
    }

    map.setOptions({
        mapTypeId: 'roadmap',
        styles: WARGAMES_MAP_STYLE,
        backgroundColor: '#000000',
        disableDefaultUI: true,
        zoomControl: false,
        fullscreenControl: false,
        streetViewControl: false,
        mapTypeControl: false
    });

    // Clear any existing Coastlines before loading
    if (map.data) {
        const existing = [];
        map.data.forEach(f => existing.push(f));
        existing.forEach(f => map.data.remove(f));
        map.data.loadGeoJson(COASTLINE_GEOJSON_URL);
        map.data.setStyle({
            strokeColor: '#00ffff',
            strokeWeight: 1,
            fillOpacity: 0,
            clickable: false
        });
    }

    // Load Cities (110m Natural Earth)
    if (!citiesDataLayer) {
        citiesDataLayer = new google.maps.Data({ map: map });
        citiesDataLayer.loadGeoJson(CITIES_GEOJSON_URL);
    } else {
        citiesDataLayer.setMap(map);
    }

    citiesDataLayer.setStyle(function () {
        return {
            icon: {
                path: google.maps.SymbolPath.CIRCLE,
                scale: 2,
                fillColor: '#00ffff',
                fillOpacity: 0.85,
                strokeWeight: 0
            },
            visible: true,
            clickable: false,
            zIndex: 180
        };
    });

    // Load Strategic Targets Layer
    if (!targetsDataLayer) {
        targetsDataLayer = new google.maps.Data({ map: map });
    } else {
        const toRemove = [];
        targetsDataLayer.forEach(f => toRemove.push(f));
        toRemove.forEach(f => targetsDataLayer.remove(f));
        targetsDataLayer.setMap(map);
    }
    const features = STRATEGIC_TARGETS.map(target => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [target.lng, target.lat] },
        properties: { ...target, destroyed: false }
    }));
    targetsDataLayer.addGeoJson({ type: "FeatureCollection", features: features });

    targetsDataLayer.setStyle(function (feature) {
        const type = feature.getProperty('type');
        const team = feature.getProperty('team');
        const isDestroyed = feature.getProperty('destroyed');
        let iconPath = google.maps.SymbolPath.CIRCLE;
        let scale = 3.1;

        if (type === 'command' || type === 'intel') iconPath = ICONS.SQUARE;
        else if (type === 'sub' || type === 'ssbn') {
            iconPath = ICONS.DIAMOND;
            scale = type === 'ssbn' ? 2.8 : 3.2;
        }
        else if (type === 'bomber' || type === 'air') iconPath = ICONS.TRIANGLE;
        else if (type === 'radar' || type === 'abm') iconPath = ICONS.HEXAGON;
        else if (type === 'csg') {
            iconPath = ICONS.CARRIER;
            scale = 3.4;
        }

        if (isDestroyed) {
            return {
                icon: {
                    path: iconPath,
                    scale: scale * 0.72,
                    fillColor: '#1a0000',
                    fillOpacity: 0.65,
                    strokeColor: '#442222',
                    strokeWeight: 1
                },
                visible: true,
                clickable: false,
                zIndex: 110
            };
        }

        let color = '#0088FF';
        if (['rus', 'chn', 'dprk', 'irn'].includes(team)) color = '#FF2222';
        if (team === 'chn') color = '#FF8800';

        return {
            icon: {
                path: iconPath,
                scale: scale,
                fillColor: '#000000',
                fillOpacity: 1,
                strokeColor: color,
                strokeWeight: 1.6
            },
            visible: true,
            clickable: false,
            zIndex: 200
        };
    });

    // Hide Satellite UI if War Scenario
    if (scenarioIdOverride !== 0) {
        ['prediction-panel', 'controls', 'legends-container'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }
    google.maps.event.trigger(map, 'resize');

    const branding = document.getElementById('branding');
    if (branding) {
        branding.style.display = 'block';
        branding.innerHTML = '<b>W</b>ar <b>O</b>peration <b>P</b>lan <b>R</b>esponse';
    }

    if (scenarioIdOverride !== 0) {
        satellites.forEach(sat => {
            if (sat.marker) sat.marker.setMap(null);
            if (sat.pastPath) sat.pastPath.setMap(null);
            if (sat.futurePath) sat.futurePath.setMap(null);
            if (sat.cones) sat.cones.forEach(cone => cone.setMap(null));
        });
    }

    // Iterate backward when removing overlayMapTypes
    if (map.overlayMapTypes) {
        for (let i = map.overlayMapTypes.getLength() - 1; i >= 0; i--) {
            const layer = map.overlayMapTypes.getAt(i);
            if (layer === snowCoverLayer || layer === cloudCoverLayer) {
                map.overlayMapTypes.removeAt(i);
            }
        }
    }
    if (solarAngleLayer) solarAngleLayer.setMap(null);
    if (marginalSolarLayer) marginalSolarLayer.setMap(null);
    if (nightLayer) nightLayer.setMap(null);

    if (scenarioIdOverride === 0) {
        if (scenarioManager) scenarioManager.stop();
        return;
    }

    startZuluClock();

    if (!scenarioManager) {
        scenarioManager = new ScenarioManager(map);
    }
    scenarioManager.start(scenarioIdOverride || 1);
}

// ============================================================================
// WOPR SCENARIO ENGINE (TWO-ACT REAL-PHYSICS ARCHITECTURE)
// ============================================================================

class ScenarioManager {
    constructor(map) {
        this.map = map;
        this.activeMissiles = [];
        this.activeDetonations = [];
        this.activeAircraft = [];
        this.activeOverlays = [];
        this.timeouts = [];
        this.intervals = [];
        this.isRunning = false;
        this.userLocation = null;
        this.timeCompression = FAST_MODE_TIME_COMPRESSION;
        this.simStartPerf = 0;
        this.siteStates = {};
        this.abmBatteries = [];
        this.gmdRemaining = 44;
    }

    async start(id) {
        this.stop();
        this.isRunning = true;

        const isRealtime = (id === 4);
        this.timeCompression = isRealtime ? 1 : FAST_MODE_TIME_COMPRESSION;

        if (lastObserverCoords) {
            this.userLocation = { lat: lastObserverCoords.lat(), lng: lastObserverCoords.lng() };
        } else {
            this.userLocation = await this.fetchUserLocation();
        }
        if (!this.isRunning) return;

        // Anchor simStartPerf right after async location resolution so T+00:00 is exact
        this.simStartPerf = performance.now();

        this.initSiteStates();
        this.initAbmBatteries();
        this.updateGmdHud(44);
        this.updateDefcon(4);
        this.clearTeletype();
        this.startMissionClock();

        this.runTwoActScenario();
    }

    initSiteStates() {
        this.siteStates = {};
        STRATEGIC_TARGETS.forEach(t => {
            this.siteStates[t.id] = {
                ...t,
                destroyed: false,
                pendingTimeouts: [],
                overlays: []
            };
        });
    }

    initAbmBatteries() {
        this.abmBatteries = [
            // Tier 1: US Homeland GMD (44 total: 40 at Ft Greely, 4 at Vandenberg)
            // Strict strategic midcourse envelopes: covers Polar, Bering, Okhotsk & Pacific corridors; cannot reach Atlantic SLBMs
            { id: 'ft_greely', name: 'FT GREELY GMD', lat: 63.962, lng: -145.727, team: 'blue', tier: 'midcourse', ammo: 40, pk: 0.34, rangeKm: 3650, minThreatRangeKm: 3400, isGmd: true, activeInAct2: true },
            { id: 'vandenberg', name: 'VANDENBERG GMD', lat: 34.742, lng: -120.572, team: 'blue', tier: 'midcourse', ammo: 4, pk: 0.34, rangeKm: 3650, minThreatRangeKm: 3400, isGmd: true, activeInAct2: true },

            // Tier 2: Regional Upper-Tier Exo-Atmospheric (Aegis Ashore SM-3, Fleet Aegis BMD, Arrow-3, HQ-19)
            { id: 'aegis_poland', name: 'REDZIKOWO AEGIS', lat: 54.479, lng: 17.100, team: 'blue', tier: 'midcourse', ammo: 16, pk: 0.38, rangeKm: 1350, activeInAct2: true },
            { id: 'aegis_romania', name: 'DEVESELU AEGIS', lat: 44.079, lng: 24.416, team: 'blue', tier: 'midcourse', ammo: 14, pk: 0.38, rangeKm: 1050, activeInAct2: true },
            { id: 'csg5_phil', name: 'CSG-5 AEGIS BMD', lat: 21.500, lng: 126.500, team: 'blue', tier: 'midcourse', ammo: 12, pk: 0.40, rangeKm: 1250, activeInAct2: true },
            { id: 'csg12_norw', name: 'CSG-12 AEGIS BMD', lat: 64.500, lng: -2.000, team: 'blue', tier: 'midcourse', ammo: 12, pk: 0.38, rangeKm: 1300, activeInAct2: true },
            { id: 'csg1_epac', name: 'CSG-1 AEGIS BMD', lat: 31.500, lng: -121.500, team: 'blue', tier: 'midcourse', ammo: 12, pk: 0.38, rangeKm: 1250, activeInAct2: true },
            { id: 'csg9_arabian', name: 'CSG-9 AEGIS BMD', lat: 22.500, lng: 61.500, team: 'blue', tier: 'midcourse', ammo: 10, pk: 0.45, rangeKm: 1150, activeInAct2: true },
            { id: 'aegis_soj', name: 'SEA OF JAPAN BMD', lat: 38.500, lng: 135.500, team: 'blue', tier: 'midcourse', ammo: 14, pk: 0.50, rangeKm: 1200, activeInAct2: true },
            { id: 'palmachim', name: 'ARROW-3 PALMACHIM', lat: 31.898, lng: 34.691, team: 'blue', tier: 'midcourse', ammo: 14, pk: 0.58, rangeKm: 1050, activeInAct2: true },
            { id: 'korla_abm', name: 'KORLA HQ-19 ABM', lat: 41.727, lng: 86.175, team: 'red', tier: 'midcourse', ammo: 12, pk: 0.34, rangeKm: 1750, activeInAct2: true },
            { id: 'beijing_c2', name: 'BOHAI HQ-19 ABM', lat: 39.954, lng: 116.175, team: 'red', tier: 'midcourse', ammo: 12, pk: 0.34, rangeKm: 1500, activeInAct2: true },

            // Tier 3: Point/Area Terminal Defense (Moscow A-135 Gazelle, Patriot PAC-3 / THAAD, Russian S-400/S-500)
            { id: 'moscow_ndcc', name: 'MOSCOW A-135 GAZELLE', lat: 55.650, lng: 37.590, team: 'red', tier: 'terminal_abm', ammo: 28, pk: 0.50, rangeKm: 360, defendRadiusKm: 220, activeInAct2: true },
            { id: 'severomorsk', name: 'KOLA S-400/S-500', lat: 69.257, lng: 33.321, team: 'red', tier: 'terminal_sam', ammo: 10, pk: 0.14, cruisePk: 0.52, rangeKm: 260, defendRadiusKm: 170, activeInAct2: true },
            { id: 'voronezh_kaliningrad', name: 'KALININGRAD S-400', lat: 54.857, lng: 20.182, team: 'red', tier: 'terminal_sam', ammo: 8, pk: 0.12, cruisePk: 0.50, rangeKm: 240, defendRadiusKm: 150, activeInAct2: true },
            { id: 'engels2', name: 'ENGELS S-400', lat: 51.483, lng: 46.211, team: 'red', tier: 'terminal_sam', ammo: 8, pk: 0.12, cruisePk: 0.50, rangeKm: 240, defendRadiusKm: 150, activeInAct2: true },
            { id: 'vilyuchinsk', name: 'KAMCHATKA S-400', lat: 52.926, lng: 158.423, team: 'red', tier: 'terminal_sam', ammo: 8, pk: 0.12, cruisePk: 0.50, rangeKm: 240, defendRadiusKm: 150, activeInAct2: true },
            { id: 'raven_rock', name: 'NCR THAAD/PAC-3', lat: 38.907, lng: -77.036, team: 'blue', tier: 'terminal_sam', ammo: 10, pk: 0.08, cruisePk: 0.60, rangeKm: 260, defendRadiusKm: 165, activeInAct2: true },
            { id: 'andersen_guam', name: 'GUAM THAAD/PAC-3', lat: 13.584, lng: 144.924, team: 'blue', tier: 'terminal_sam', ammo: 10, pk: 0.18, cruisePk: 0.60, rangeKm: 260, defendRadiusKm: 160, activeInAct2: true },
            { id: 'osan', name: 'SEONGJU THAAD / OSAN PAC-3', lat: 37.090, lng: 127.033, team: 'blue', tier: 'terminal_sam', ammo: 12, pk: 0.52, cruisePk: 0.65, rangeKm: 280, defendRadiusKm: 175, activeInAct2: true },
            { id: 'yokosuka', name: 'TOKYO PAC-3 MSE', lat: 35.293, lng: 139.662, team: 'blue', tier: 'terminal_sam', ammo: 10, pk: 0.42, cruisePk: 0.60, rangeKm: 240, defendRadiusKm: 150, activeInAct2: true },
            { id: 'ramstein', name: 'RAMSTEIN PATRIOT', lat: 49.437, lng: 7.600, team: 'blue', tier: 'terminal_sam', ammo: 8, pk: 0.10, cruisePk: 0.55, rangeKm: 220, defendRadiusKm: 140, activeInAct2: true }
        ];
        this.radarPolygons = [];
    }

    stop() {
        this.isRunning = false;
        this.timeouts.forEach(t => clearTimeout(t));
        this.timeouts = [];
        this.intervals.forEach(i => clearInterval(i));
        this.intervals = [];

        this.activeMissiles.forEach(m => m.remove());
        this.activeMissiles = [];
        this.activeDetonations.forEach(d => d.remove());
        this.activeDetonations = [];
        this.activeAircraft.forEach(a => a.remove());
        this.activeAircraft = [];
        this.activeOverlays.forEach(o => {
            if (o && o.setMap) o.setMap(null);
        });
        this.activeOverlays = [];
        this.radarPolygons = [];

        const go = document.getElementById('game-over-overlay');
        if (go) go.style.display = 'none';
        document.body.classList.remove('shutter-effect', 'screen-flutter');
    }

    // Convert simulation seconds (1x real-world seconds) to wall-clock ms
    simSecToMs(simSeconds) {
        return (simSeconds * 1000) / this.timeCompression;
    }

    // Schedule an event at absolute T + simSeconds from scenario start (subtracts elapsed wall-clock ms)
    scheduleAtSimSec(simSeconds, callback, siteId = null) {
        const elapsedWallMs = Math.max(0, performance.now() - this.simStartPerf);
        const delayMs = Math.max(0, this.simSecToMs(simSeconds) - elapsedWallMs);
        const t = setTimeout(() => {
            if (!this.isRunning) return;
            if (siteId && this.siteStates[siteId] && this.siteStates[siteId].destroyed) {
                return; // Launch site was destroyed before this staggered missile could fire!
            }
            callback();
        }, delayMs);
        this.timeouts.push(t);
        if (siteId && this.siteStates[siteId]) {
            this.siteStates[siteId].pendingTimeouts.push(t);
        }
        return t;
    }

    // Schedule relative to current moment in simulation seconds
    scheduleInSimSec(deltaSimSeconds, callback, siteId = null) {
        const delayMs = Math.max(0, this.simSecToMs(deltaSimSeconds));
        const t = setTimeout(() => {
            if (!this.isRunning) return;
            if (siteId && this.siteStates[siteId] && this.siteStates[siteId].destroyed) {
                return;
            }
            callback();
        }, delayMs);
        this.timeouts.push(t);
        if (siteId && this.siteStates[siteId]) {
            this.siteStates[siteId].pendingTimeouts.push(t);
        }
        return t;
    }

    // Calculate physical flight duration in wall-clock ms based on great-circle distance & weapon speed
    calculateFlightDuration(origin, target, speedMph, minSimSeconds = 35) {
        const dMeters = google.maps.geometry.spherical.computeDistanceBetween(
            origin instanceof google.maps.LatLng ? origin : new google.maps.LatLng(origin),
            target instanceof google.maps.LatLng ? target : new google.maps.LatLng(target)
        );
        // 1 mph = 0.44704 m/s
        const realSeconds = dMeters / (speedMph * 0.44704);
        const clampedRealSec = Math.max(realSeconds, minSimSeconds);
        return this.simSecToMs(clampedRealSec);
    }

    startMissionClock() {
        const clockEl = document.getElementById('mission-clock');
        const updateClock = () => {
            if (!this.isRunning || !clockEl) return;
            const elapsedWallMs = Math.max(0, performance.now() - this.simStartPerf);
            const simTotalSec = Math.floor((elapsedWallMs * this.timeCompression) / 1000);
            const mins = Math.floor(simTotalSec / 60).toString().padStart(2, '0');
            const secs = (simTotalSec % 60).toString().padStart(2, '0');
            clockEl.textContent = `T+${mins}:${secs}`;
        };
        updateClock();
        const iv = setInterval(updateClock, 250);
        this.intervals.push(iv);
    }

    updateGmdHud(count) {
        this.gmdRemaining = Math.max(0, count);
        const el = document.getElementById('gmd-counter');
        if (!el) return;
        if (this.gmdRemaining > 0) {
            el.textContent = `GMD INV: ${this.gmdRemaining.toString().padStart(2, '0')}/44`;
            el.classList.remove('depleted');
        } else {
            el.textContent = `GMD INV: 00/44 [DEPLETED]`;
            el.classList.add('depleted');
        }
    }

    updateDefcon(level) {
        updateDefcon(level);
    }

    clearTeletype() {
        const container = document.getElementById('wopr-teletype-lines');
        if (container) container.innerHTML = '';
    }

    logTeletype(message, severity = 'info') {
        const container = document.getElementById('wopr-teletype-lines');
        if (!container) return;

        const elapsedWallMs = Math.max(0, performance.now() - this.simStartPerf);
        const simTotalSec = Math.floor((elapsedWallMs * this.timeCompression) / 1000);
        const mins = Math.floor(simTotalSec / 60).toString().padStart(2, '0');
        const secs = (simTotalSec % 60).toString().padStart(2, '0');

        const line = document.createElement('div');
        line.className = `teletype-line ${severity}`;
        line.innerHTML = `<span class="tt-time">[T+${mins}:${secs}]</span>${message}`;
        container.appendChild(line);

        while (container.children.length > 5) {
            container.removeChild(container.firstChild);
        }
    }

    async fetchUserLocation() {
        try {
            const resp = await fetch('https://ipapi.co/json/');
            const data = await resp.json();
            if (data && data.latitude && data.longitude) {
                return { lat: data.latitude, lng: data.longitude };
            }
        } catch (e) {
            console.warn("IP Geo fallback to NYC", e);
        }
        return { lat: 40.7128, lng: -74.0060 };
    }

    // Visual Overlays: Readiness Rings, Target Reticles, Radar Cones (Mercator latitude-scaled)
    addPulseRing(coords, color = '#00FFFF', radiusMeters = 125000, permanent = false, siteId = null, durationSimSec = 150) {
        const lat = coords instanceof google.maps.LatLng ? coords.lat() : coords.lat;
        const scaledRadius = radiusMeters * mercatorLatScale(lat);
        const circle = new google.maps.Circle({
            map: this.map,
            center: coords,
            radius: scaledRadius,
            strokeColor: color,
            strokeOpacity: 0.72,
            strokeWeight: 1.2,
            fillColor: color,
            fillOpacity: 0.06,
            clickable: false,
            zIndex: 150
        });
        this.activeOverlays.push(circle);
        if (siteId && this.siteStates[siteId]) {
            this.siteStates[siteId].overlays.push(circle);
        }

        if (!permanent) {
            const holdMs = this.simSecToMs(durationSimSec);
            this.timeouts.push(setTimeout(() => {
                circle.setMap(null);
            }, holdMs));
        }
        return circle;
    }

    addRadarFan(origin, headingDeg, spreadDeg, radiusKm, color = '#00FFFF', siteId = null) {
        const center = origin instanceof google.maps.LatLng ? origin : new google.maps.LatLng(origin);
        // Cap visual radar sector length & clamp polar latitudes so Mercator never stretches cones across the Arctic/Date Line
        const visualRadiusKm = Math.min(radiusKm, 1550);
        const pts = [{ lat: clampMercatorPolarLat(center.lat()), lng: center.lng() }];
        const steps = 16;
        const startAngle = headingDeg - spreadDeg / 2;

        for (let i = 0; i <= steps; i++) {
            const angle = startAngle + (spreadDeg * i) / steps;
            const p = google.maps.geometry.spherical.computeOffset(center, visualRadiusKm * 1000, angle);
            pts.push({
                lat: Math.min(clampMercatorPolarLat(p.lat()), 77.8),
                lng: p.lng()
            });
        }
        pts.push({ lat: clampMercatorPolarLat(center.lat()), lng: center.lng() });

        const poly = new google.maps.Polygon({
            map: this.map,
            paths: pts,
            strokeColor: color,
            strokeOpacity: 0.30,
            strokeWeight: 0.9,
            fillColor: color,
            fillOpacity: 0.045,
            geodesic: false,
            clickable: false,
            zIndex: 120
        });
        this.activeOverlays.push(poly);
        this.radarPolygons.push(poly);
        if (siteId && this.siteStates[siteId]) {
            this.siteStates[siteId].overlays.push(poly);
        }
        return poly;
    }

    dimRadarFansForAct2() {
        if (!this.radarPolygons) return;
        this.radarPolygons.forEach(poly => {
            if (poly && poly.getMap()) {
                poly.setOptions({ strokeOpacity: 0.13, fillOpacity: 0.018 });
            }
        });
    }

    // Handle Stateful Destruction of Strategic Sites on Nuclear Impact
    handleSiteDestructionAt(impactCoords) {
        const impactLatLng = impactCoords instanceof google.maps.LatLng
            ? impactCoords
            : new google.maps.LatLng(impactCoords);
        let destroyedCount = 0;

        Object.values(this.siteStates).forEach(site => {
            if (site.destroyed) return;
            const dMeters = google.maps.geometry.spherical.computeDistanceBetween(
                impactLatLng,
                new google.maps.LatLng(site.lat, site.lng)
            );
            // Within 95 km of ground zero destroys the facility, its radar cones, and its pending launch queue
            if (dMeters <= 95000) {
                site.destroyed = true;
                destroyedCount++;
                site.pendingTimeouts.forEach(t => clearTimeout(t));
                site.pendingTimeouts = [];
                site.overlays.forEach(o => {
                    if (o && o.setMap) o.setMap(null);
                });
                site.overlays = [];

                // Visually dim destroyed facility on targetsDataLayer
                if (typeof targetsDataLayer !== 'undefined' && targetsDataLayer) {
                    targetsDataLayer.forEach(feature => {
                        if (feature.getProperty('id') === site.id) {
                            feature.setProperty('destroyed', true);
                        }
                    });
                }

                // Disable any ABM battery co-located at this site
                this.abmBatteries.forEach(b => {
                    if (b.id === site.id && b.ammo > 0) {
                        if (b.isGmd) {
                            this.updateGmdHud(this.gmdRemaining - b.ammo);
                        }
                        b.ammo = 0;
                    }
                });
            }
        });
        return destroyedCount;
    }

    // Launch a single ballistic or cruise missile (or MIRV bus)
    launchBallistic(options) {
        const {
            origin,
            target,
            color = '#FF0000',
            speedMph = WEAPON_SPEEDS_MPH.ICBM,
            weaponType = 'ICBM',
            team = 'red',
            mirvTargets = null,
            splitProgress = 0.65,
            detonateSize = 175000,
            detonateOnImpact = true,
            allowAbm = true
        } = options;

        const impactColor = '#FF2222';
        const duration = this.calculateFlightDuration(origin, target, speedMph);
        const missile = new Missile(this.map, origin, target, color, duration, {
            weaponType,
            team,
            mirvTargets,
            splitProgress
        });
        this.activeMissiles.push(missile);

        if (mirvTargets && mirvTargets.length > 0) {
            missile.onMirvSplit = (splitPos) => {
                if (!this.isRunning || missile.destroyed) return;
                mirvTargets.forEach((mTarget, idx) => {
                    // Physics-based duration from splitPos to each regional mTarget
                    const rawChildDur = this.calculateFlightDuration(splitPos, mTarget, speedMph * 1.05, 24);
                    const childDur = Math.max(rawChildDur * (0.96 + idx * 0.03), this.simSecToMs(24));
                    const child = new Missile(this.map, splitPos, mTarget, color, childDur, {
                        weaponType: 'MIRV_RV',
                        team,
                        isMirvChild: true
                    });
                    this.activeMissiles.push(child);
                    child.onImpact = () => {
                        if (!child.destroyed && detonateOnImpact) {
                            this.detonate(mTarget, detonateSize * 0.85, impactColor, 'nuke');
                        }
                    };
                    child.launch();
                    if (allowAbm) {
                        this.evaluateAutonomousAbm(child, true);
                    }
                });
            };
        }

        missile.onImpact = () => {
            if (detonateOnImpact && !missile.destroyed) {
                this.detonate(target, detonateSize, impactColor, 'nuke');
            }
        };

        missile.launch();

        if (allowAbm) {
            this.evaluateAutonomousAbm(missile, false);
        }

        return missile;
    }

    // Staggered / Ripple-Fire Scheduler (SSBN Tubes & Spatially Dispersed ICBM Silo Wings)
    scheduleRippleSalvo(config) {
        const {
            startSimSec,
            origins,          // Array of { id, lat, lng, jitterDeg }
            targets,          // Array of geographically clustered target coords
            boatLagSimSec = 30,     // VLF/LCC delay between separate launch platforms
            tubeIntervalSimSec = 15,// Per-tube or per-silo ripple interval
            color = '#0088FF',
            speedMph = WEAPON_SPEEDS_MPH.ICBM,
            weaponType = 'ICBM',
            team = 'blue',
            mirvSize = 1,
            detonateSize = 170000
        } = config;

        const validOrigins = (origins || []).filter(Boolean);
        if (validOrigins.length === 0 || !targets || targets.length === 0) return;

        const buses = [];
        if (mirvSize > 1) {
            for (let i = 0; i < targets.length; i += mirvSize) {
                const cluster = targets.slice(i, i + mirvSize);
                buses.push({
                    primaryTarget: cluster[0],
                    mirvTargets: cluster.length > 1 ? cluster : null
                });
            }
        } else {
            targets.forEach(t => buses.push({ primaryTarget: t, mirvTargets: null }));
        }

        const platformShotCounts = new Array(validOrigins.length).fill(0);

        buses.forEach((bus, idx) => {
            const pIdx = idx % validOrigins.length;
            const platform = validOrigins[pIdx];
            const shotNumOnPlatform = platformShotCounts[pIdx]++;

            const fireSimSec = startSimSec
                + (pIdx * boatLagSimSec)
                + (shotNumOnPlatform * tubeIntervalSimSec)
                + (Math.random() * 3.5);

            this.scheduleAtSimSec(fireSimSec, () => {
                const jitter = platform.jitterDeg || 0.08;
                const launchOrigin = {
                    lat: platform.lat + (Math.random() - 0.5) * jitter,
                    lng: platform.lng + (Math.random() - 0.5) * jitter
                };
                this.launchBallistic({
                    origin: launchOrigin,
                    target: bus.primaryTarget,
                    color,
                    speedMph,
                    weaponType,
                    team,
                    mirvTargets: bus.mirvTargets,
                    detonateSize
                });
            }, platform.id);
        });
    }

    // Compute physically valid intercept solution for a specific ABM battery vs incoming missile, or null if unreachable
    computeFeasibleInterceptPlan(battery, incomingMissile, incomingDistKm, isMirvChild) {
        const originLatLng = incomingMissile.originLatLng;
        const targetLatLng = incomingMissile.targetLatLng;
        const bLatLng = new google.maps.LatLng(battery.lat, battery.lng);
        const isMidcourse = battery.tier === 'midcourse';

        // 1. Strict Weapon-Type & Phase Eligibility
        if (isMidcourse) {
            // Exo-atmospheric hit-to-kill vehicles cannot intercept air-breathing cruise missiles or post-split RVs
            if (isMirvChild || incomingMissile.weaponType === 'HYPERSONIC_ALCM') return null;
            // Homeland GMD only engages intercontinental threats (>= 3,400 km), never short-range Atlantic/coastal SLBMs
            if (battery.isGmd && incomingDistKm < (battery.minThreatRangeKm || 3400)) return null;
        } else {
            // Terminal point/area defenses only engage warheads descending into their local defended footprint
            if (incomingMissile.mirvTargets && incomingMissile.mirvTargets.length > 0) return null;
            const distToTargetKm = google.maps.geometry.spherical.computeDistanceBetween(bLatLng, targetLatLng) / 1000;
            if (distToTargetKm > (battery.defendRadiusKm || 165)) return null;
        }

        // 2. Candidate Intercept Points & Strict Kinematic Flyout Check
        const abmSpeed = isMidcourse
            ? WEAPON_SPEEDS_MPH.ABM_MIDCOURSE
            : (battery.tier === 'terminal_abm' ? WEAPON_SPEEDS_MPH.ABM_TERMINAL_FAST : WEAPON_SPEEDS_MPH.ABM_TERMINAL);
        const minAbmSimSec = isMidcourse ? 42 : 16;
        const minReactionMs = this.simSecToMs(isMidcourse ? 38 : 16);

        let candidateRatios;
        if (isMidcourse) {
            // Test midcourse windows safely prior to 0.65 MIRV bus separation
            candidateRatios = [0.47, 0.52, 0.57];
        } else {
            const interceptOutKm = battery.tier === 'terminal_abm' ? 190 : 90;
            const termRatio = Math.max(0.74, Math.min(0.92, 1 - (interceptOutKm / Math.max(incomingDistKm, 260))));
            candidateRatios = [termRatio];
        }

        let bestPlan = null;
        for (const ratio of candidateRatios) {
            const sphereInterceptPos = google.maps.geometry.spherical.interpolate(originLatLng, targetLatLng, ratio);
            const distToInterceptKm = google.maps.geometry.spherical.computeDistanceBetween(bLatLng, sphereInterceptPos) / 1000;

            // Strictly enforce battery engagement radius to the ACTUAL intercept point
            if (distToInterceptKm > battery.rangeKm) continue;

            const timeToInterceptMs = incomingMissile.duration * ratio;
            const rawAbmFlightMs = this.calculateFlightDuration(
                { lat: battery.lat, lng: battery.lng },
                sphereInterceptPos,
                abmSpeed,
                minAbmSimSec
            );
            const launchDelayMs = timeToInterceptMs - rawAbmFlightMs;

            // Reject if the interceptor cannot physically fly out after detection in time to meet the warhead
            if (launchDelayMs < minReactionMs) continue;

            if (!bestPlan || distToInterceptKm < bestPlan.distToInterceptKm) {
                bestPlan = {
                    ratio,
                    distToInterceptKm,
                    abmSpeed,
                    minAbmSimSec,
                    minReactionMs
                };
            }
        }

        return bestPlan;
    }

    // Autonomous Multi-Tiered ABM Engagement Logic for Act II
    evaluateAutonomousAbm(incomingMissile, isMirvChild = false) {
        if (!incomingMissile || incomingMissile.destroyed || incomingMissile.targetedByAbm) return;

        const defenderTeam = incomingMissile.team === 'blue' ? 'red' : 'blue';
        const incomingDistKm = google.maps.geometry.spherical.computeDistanceBetween(
            incomingMissile.originLatLng,
            incomingMissile.targetLatLng
        ) / 1000;

        // Evaluate all active batteries on the defending side for a physically valid intercept plan
        const feasible = [];
        for (const b of this.abmBatteries) {
            if (!b.activeInAct2 || b.team !== defenderTeam || b.ammo <= 0) continue;
            if (this.siteStates[b.id] && this.siteStates[b.id].destroyed) continue;

            const plan = this.computeFeasibleInterceptPlan(b, incomingMissile, incomingDistKm, isMirvChild);
            if (plan) {
                feasible.push({ battery: b, plan });
            }
        }

        if (feasible.length === 0) return;

        // Prefer closest physically valid interceptor to the intercept point
        feasible.sort((a, b) => a.plan.distToInterceptKm - b.plan.distToInterceptKm);
        const { battery, plan } = feasible[0];
        incomingMissile.targetedByAbm = true;

        // Homeland GMD uses 2-to-3 GBI salvo doctrine against strategic MIRV buses so inventory depletes realistically
        let desiredShots = 1;
        if (battery.isGmd) {
            desiredShots = battery.ammo >= 12 ? 3 : Math.min(2, battery.ammo);
        }
        const isMidcourse = battery.tier === 'midcourse';

        let effectivePk = battery.pk;
        if (battery.tier === 'terminal_sam') {
            if (incomingMissile.weaponType === 'HYPERSONIC_ALCM' || incomingMissile.weaponType === 'IRBM_MRBM') {
                effectivePk = battery.cruisePk || 0.55;
            } else {
                effectivePk = battery.pk || 0.08;
            }
        }

        for (let s = 0; s < desiredShots; s++) {
            if (battery.ammo <= 0) break;
            const shotRatio = Math.min(plan.ratio + s * 0.022, isMidcourse ? 0.61 : 0.94);
            const sphereInterceptPos = google.maps.geometry.spherical.interpolate(
                incomingMissile.originLatLng,
                incomingMissile.targetLatLng,
                shotRatio
            );
            const distKm = google.maps.geometry.spherical.computeDistanceBetween(
                new google.maps.LatLng(battery.lat, battery.lng),
                sphereInterceptPos
            ) / 1000;
            if (distKm > battery.rangeKm * 1.05) break;

            const timeToInterceptMs = incomingMissile.duration * shotRatio;
            const abmDurMs = this.calculateFlightDuration(
                { lat: battery.lat, lng: battery.lng },
                sphereInterceptPos,
                plan.abmSpeed,
                plan.minAbmSimSec
            );
            const launchDelayMs = timeToInterceptMs - abmDurMs;
            if (launchDelayMs < plan.minReactionMs * 0.8) break;

            battery.ammo -= 1;
            const visualInterceptPos = sampleArcPoints(incomingMissile.arcPoints, shotRatio);
            const isHit = Math.random() < effectivePk;

            const t = setTimeout(() => {
                if (!this.isRunning || incomingMissile.destroyed || incomingMissile.hasSplit) return;
                if (this.siteStates[battery.id] && this.siteStates[battery.id].destroyed) return;

                if (battery.isGmd) {
                    this.updateGmdHud(this.gmdRemaining - 1);
                }

                const interceptor = new Missile(
                    this.map,
                    { lat: battery.lat, lng: battery.lng },
                    visualInterceptPos,
                    '#FFFFFF',
                    abmDurMs,
                    { weaponType: 'ABM', team: defenderTeam, isInterceptor: true }
                );
                this.activeMissiles.push(interceptor);
                interceptor.launch();

                const impactTimer = setTimeout(() => {
                    if (!this.isRunning) return;
                    interceptor.destroy();
                    if (incomingMissile.destroyed || incomingMissile.hasSplit) return;
                    if (isHit) {
                        this.detonate(visualInterceptPos, isMidcourse ? 85000 : 55000, '#FFFFFF', 'abm_hit');
                        incomingMissile.destroy();
                    } else {
                        this.detonate(visualInterceptPos, isMidcourse ? 50000 : 35000, '#FFAA44', 'abm_miss');
                    }
                }, abmDurMs);
                this.timeouts.push(impactTimer);
            }, launchDelayMs);
            this.timeouts.push(t);
        }
    }

    // Spawn an Airborne Strategic Asset (B-2 Spirit, B-52H, Tu-160, H-6N, E-6B Looking Glass, E-4B)
    spawnAirborneAsset(config) {
        const asset = new AirborneAsset(this.map, this, config);
        this.activeAircraft.push(asset);
        asset.start();
        return asset;
    }

    triggerThermalFlash(heavyShake = false) {
        const crt = document.getElementById('crt-overlay');
        if (crt) {
            crt.classList.remove('nudet-flash');
            void crt.offsetWidth;
            crt.classList.add('nudet-flash');
        }
        if (heavyShake) {
            document.body.classList.remove('screen-flutter');
            void document.body.offsetWidth;
            document.body.classList.add('screen-flutter');
        }
    }

    detonate(coords, size = 175000, color = '#FF2222', mode = 'nuke') {
        const centerLiteral = (coords instanceof google.maps.LatLng)
            ? { lat: coords.lat(), lng: coords.lng() }
            : coords;
        const isNuke = (mode === 'nuke');

        if (isNuke) {
            this.handleSiteDestructionAt(centerLiteral);

            let nearUser = false;
            if (this.userLocation) {
                const d = google.maps.geometry.spherical.computeDistanceBetween(
                    new google.maps.LatLng(centerLiteral),
                    new google.maps.LatLng(this.userLocation)
                );
                nearUser = (d < 1100000);
            }
            if (size >= 260000 || nearUser) {
                this.triggerThermalFlash(true);
            }
        }

        const detonation = new Detonation(this.map, centerLiteral, size, color, mode);
        this.activeDetonations.push(detonation);
        detonation.explode();
    }

    triggerGameOver() {
        if (!this.isRunning) return;
        document.body.classList.remove('screen-flutter');
        void document.body.offsetWidth;
        document.body.classList.add('shutter-effect');
        const t = setTimeout(() => {
            if (!this.isRunning) return;
            const overlay = document.getElementById('game-over-overlay');
            if (overlay) overlay.style.display = 'flex';
        }, 2500);
        this.timeouts.push(t);
    }

    // ========================================================================
    // MASTER TWO-ACT SCENARIO EXECUTION
    // ========================================================================
    runTwoActScenario() {
        const CHICAGO = { lat: 41.8781, lng: -87.6298 };
        const TRACK_4409_ORIGIN = { lat: 41.50, lng: 134.00 }; // NW Pacific / Sea of Japan Ambiguity Zone
        const FT_GREELY = { lat: 63.962, lng: -145.727 };

        // --------------------------------------------------------------------
        // ACT I: A HOUSE OF DYNAMITE (T+00:00 to T+22:00 Sim Time)
        // --------------------------------------------------------------------

        // T+00:00 (0s): Frame Act I Indo-Pacific -> CONUS Theater & Pre-Crisis Situation Room Watch Brief
        this.scheduleAtSimSec(0, () => {
            this.map.setZoom(3);
            this.map.setCenter({ lat: 41.0, lng: -156.0 });
            this.updateDefcon(4);
            this.logTeletype('SITROOM WATCH: PLA EXERCISE ACTIVE [LUZON STR] // IRGC COMMS ELEVATED // DPRK DARK', 'info');
            ['csg5_phil', 'csg9_arabian', 'csg12_norw', 'csg1_epac', 'plan_shandong'].forEach(id => {
                const s = this.siteStates[id];
                if (s) this.addPulseRing({ lat: s.lat, lng: s.lng }, s.team === 'chn' ? '#FF8800' : '#0088FF', 120000, false, id, 180);
            });
        });

        // T+00:30 (30s): Step 1 Detection — SBX-1 Radar Contact in NW Pacific (Assumed Routine Test)
        // Track 4409 flight time locked to 1440 sim seconds (24.0 mins): launches at T+30s -> impacts Chicago at exact T+1470s (T+24:30)
        let track4409 = null;
        const chicagoFlightMs = this.simSecToMs(1440);
        this.scheduleAtSimSec(30, () => {
            this.logTeletype('SBX-1 RADAR CONTACT: UNIDENTIFIED BALLISTIC TRACK [41.5N 134.0E] // DSP IR GAP // ASSUMED TEST', 'warn');
            this.addPulseRing(TRACK_4409_ORIGIN, '#FFAA00', 140000, false, null, 180);

            track4409 = new Missile(this.map, TRACK_4409_ORIGIN, CHICAGO, '#FFAA00', chicagoFlightMs, {
                weaponType: 'ICBM',
                team: 'red'
            });
            this.activeMissiles.push(track4409);
            track4409.onImpact = () => {
                if (!track4409.destroyed) {
                    this.detonate(CHICAGO, 320000, '#FF2222', 'nuke');
                }
            };
            track4409.launch();
        });

        // T+01:45 (105s): Step 2 — Suborbital Insertion / Wide Continental Impact Uncertainty Zone
        let chicagoReticle = null;
        this.scheduleAtSimSec(105, () => {
            this.updateDefcon(3);
            this.logTeletype('TRAJECTORY ALERT: SUBORBITAL INSERTION [6.9 KM/S] // PRELIMINARY IMPACT ZONE: CONUS HEARTLAND / MIDWEST', 'warn');
            if (track4409 && !track4409.destroyed) {
                track4409.setColor('#FF6600');
            }
            // Wide continental uncertainty zone (~1,350 km) before PARCS refinement
            chicagoReticle = this.addPulseRing({ lat: 43.2, lng: -94.5 }, '#FF8800', 1350000, true);
        });

        // T+03:30 (210s): Step 3 — Cavalier PARCS Narrows Track to Great Lakes / Midwest Region (DEFCON 2)
        this.scheduleAtSimSec(210, () => {
            this.updateDefcon(2);
            this.logTeletype('CAVALIER PARCS REFINEMENT: IMPACT ZONE NARROWED — GREAT LAKES / MIDWEST CORRIDOR // DEFCON 2', 'crit');
            if (chicagoReticle) chicagoReticle.setMap(null);
            if (track4409 && !track4409.destroyed) {
                track4409.setColor('#FF0000');
                track4409.enableThreatGuide(CHICAGO);
            }
            // Regional uncertainty zone (~580 km) spanning Chicago, Milwaukee, Detroit, Indianapolis, St. Louis
            chicagoReticle = this.addPulseRing({ lat: 42.3, lng: -89.4 }, '#FF3300', 580000, true);
        });

        // T+07:30 (450s): Midcourse Convergence Locks Tight Impact Ellipse onto Chicago, IL
        this.scheduleAtSimSec(450, () => {
            this.logTeletype('PARCS / SBX-1 CONVERGENCE: IMPACT ELLIPSE LOCKED — CHICAGO, IL [41.88N 87.63W] // T-17:00 TO IMPACT', 'crit');
            if (chicagoReticle) chicagoReticle.setMap(null);
            chicagoReticle = this.addPulseRing(CHICAGO, '#FF0000', 145000, true);
        });

        // T+04:30 (270s): USSTRATCOM Conference & INDOPACOM B-2 Spirit Task Force Scramble
        // Forward airborne BTF CAPs (SPIRIT-01..04) vector into stand-off launch baskets within 900-1,300 km of targets,
        // while Andersen AFB (Guam) and NSF Diego Garcia visibly scramble runway alert B-2s (SPIRIT-05..06).
        const b2Bombers = [];
        this.scheduleAtSimSec(270, () => {
            this.logTeletype('USSTRATCOM [OFFUTT]: INDOPACOM B-2 SPIRIT TASK FORCE SCRAMBLED [ANDERSEN AFB / DIEGO GARCIA]', 'warn');
            this.addPulseRing({ lat: 41.118, lng: -95.912 }, '#00FFFF', 200000, false, 'stratcom');
            this.addPulseRing({ lat: 13.584, lng: 144.924 }, '#00FFFF', 170000, false, 'andersen_guam');
            this.addPulseRing({ lat: -7.313, lng: 72.411 }, '#00FFFF', 170000, false, 'diego_garcia');

            // SPIRIT-01: WestPac B-2 BTF vectoring into Yellow Sea / Korea Strait stand-off basket
            b2Bombers.push(this.spawnAirborneAsset({
                callsign: 'SPIRIT-01',
                origin: { lat: 30.500, lng: 129.000 },
                dest: { lat: 36.000, lng: 124.500 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            }));

            // Visible runway scramble from Andersen AFB, Guam
            this.spawnAirborneAsset({
                callsign: 'SPIRIT-GUAM',
                origin: { lat: 13.584, lng: 144.924 },
                dest: { lat: 24.500, lng: 135.500 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            });
        });

        this.scheduleAtSimSec(295, () => {
            // SPIRIT-02: NorthPac B-2 BTF vectoring into Kuril / Okhotsk stand-off basket
            b2Bombers.push(this.spawnAirborneAsset({
                callsign: 'SPIRIT-02',
                origin: { lat: 43.500, lng: 148.000 },
                dest: { lat: 49.000, lng: 144.000 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            }));
        });

        this.scheduleAtSimSec(320, () => {
            // SPIRIT-03: Indian Ocean / Arabian Sea B-2 BTF vectoring into Gulf of Oman stand-off basket
            b2Bombers.push(this.spawnAirborneAsset({
                callsign: 'SPIRIT-03',
                origin: { lat: 21.500, lng: 62.500 },
                dest: { lat: 26.500, lng: 56.500 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            }));
            // Visible runway scramble from NSF Diego Garcia
            this.spawnAirborneAsset({
                callsign: 'SPIRIT-DIEGO',
                origin: { lat: -7.313, lng: 72.411 },
                dest: { lat: 6.500, lng: 69.500 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            });
            // SPIRIT-04: High North / GIUK B-2 BTF vectoring into Barents stand-off basket
            b2Bombers.push(this.spawnAirborneAsset({
                callsign: 'SPIRIT-04',
                origin: { lat: 66.500, lng: 8.000 },
                dest: { lat: 71.000, lng: 24.000 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            }));
        });

        // T+08:30 (510s): NORTHCOM / 49th MDB Fort Greely Launches 2x GBI Salvo
        // At T+810s (780s into its 1440s flight), Track 4409 is at exact fraction 780 / 1440 = 0.54167
        let gbi1 = null;
        let gbi2 = null;
        const gbi1InterceptPos = interpolateCoords(TRACK_4409_ORIGIN, CHICAGO, 766 / 1440);
        const gbi2InterceptPos = interpolateCoords(TRACK_4409_ORIGIN, CHICAGO, 780 / 1440);
        // Tight parallel pair (~3-4 deg lead separation + 24s launch stagger so both tracks are clearly visible);
        // GBI-01 fails EKV deployment at 86% of the climb (240s -> T+12:30), right near Track 4409.
        const gbi1FailPos = interpolateCoords(FT_GREELY, gbi1InterceptPos, 0.86);

        this.scheduleAtSimSec(510, () => {
            this.logTeletype('NORTHCOM / 49TH MDB [FT GREELY]: SALVO 2X GBI LAUNCHED AT TRACK 4409 [GMD INV: 42/44]', 'warn');
            const greelyBattery = this.abmBatteries.find(b => b.id === 'ft_greely');
            if (greelyBattery) greelyBattery.ammo -= 2;
            this.updateGmdHud(42);

            // GBI-01: Launches at T+08:30 (510s), fails EKV separation at 86% climb at T+12:30 (750s -> 240s flight)
            gbi1 = new Missile(this.map, FT_GREELY, gbi1FailPos, '#FFFFFF', this.simSecToMs(240), {
                weaponType: 'ABM',
                team: 'blue',
                isInterceptor: true
            });
            this.activeMissiles.push(gbi1);
            gbi1.launch();
        });

        // T+08:54 (534s): GBI-02 staggered 24s behind GBI-01 on a tight parallel corridor, arrives at gbi2InterceptPos at exact T+13:30 (810s -> 276s flight)
        this.scheduleAtSimSec(534, () => {
            gbi2 = new Missile(this.map, FT_GREELY, gbi2InterceptPos, '#FFFFFF', this.simSecToMs(276), {
                weaponType: 'ABM',
                team: 'blue',
                isInterceptor: true
            });
            this.activeMissiles.push(gbi2);
            gbi2.launch();
        });

        // T+12:30 (750s): GBI-01 EKV Booster Separation Failure (86% climb, close to Track 4409)
        this.scheduleAtSimSec(750, () => {
            this.logTeletype('TELEMETRY FAULT: GBI-01 EKV FAILED TO DEPLOY — INTERCEPTOR LOST NEAR INTERCEPT POINT', 'crit');
            if (gbi1) gbi1.destroy();
            this.detonate(gbi1FailPos, 55000, '#FFAA00', 'abm_miss');
        });

        // T+13:30 (810s): GBI-02 Kinetic Miss -> Zero Engagement Windows Remaining -> DEFCON 1 Declared
        this.scheduleAtSimSec(810, () => {
            this.updateDefcon(1);
            this.logTeletype('INTERCEPT FAILED: GBI-02 KINETIC MISS // ZERO ENGAGEMENT WINDOWS REMAINING // DEFCON 1', 'crit');
            if (gbi2) gbi2.destroy();
            this.detonate(gbi2InterceptPos, 85000, '#FFFFFF', 'abm_hit');
        });

        // T+14:30 (870s): Continuity of Government (COG) & CONUS Bomber / Looking Glass Flush
        this.scheduleAtSimSec(870, () => {
            this.logTeletype('COG PROTOCOL ACTIVE // FLUSH CONUS B-2 & B-52H WINGS [WHITEMAN / MINOT / BARKSDALE] // E-6B AIRBORNE', 'warn');

            this.spawnAirborneAsset({
                callsign: 'LOOKING GLASS',
                origin: { lat: 41.118, lng: -95.912 },
                dest: { lat: 44.500, lng: -99.500 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFCC',
                isCommandPost: true
            });
            this.spawnAirborneAsset({
                callsign: 'NIGHTWATCH',
                origin: { lat: 38.810, lng: -76.860 },
                dest: { lat: 40.200, lng: -83.500 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFCC',
                isCommandPost: true
            });

            this.spawnAirborneAsset({
                callsign: 'SPIRIT-WHITEMAN',
                origin: { lat: 38.730, lng: -93.547 },
                dest: { lat: 55.000, lng: -96.000 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            });
        });

        this.scheduleAtSimSec(895, () => {
            this.spawnAirborneAsset({
                callsign: 'BUFF-MINOT',
                origin: { lat: 48.415, lng: -101.358 },
                dest: { lat: 62.000, lng: -102.000 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            });
            this.spawnAirborneAsset({
                callsign: 'BUFF-BARKSDALE',
                origin: { lat: 32.501, lng: -93.662 },
                dest: { lat: 46.000, lng: -89.000 },
                speedMph: WEAPON_SPEEDS_MPH.BOMBER,
                color: '#00FFFF'
            });
        });

        // T+16:30 – T+18:00 (990s - 1080s): Shift to Global Theater & Detect Staggered Mobilization in DPRK, Russia, China, and Iran
        this.scheduleAtSimSec(990, () => {
            this.map.setZoom(2);
            this.map.setCenter({ lat: 28.0, lng: 5.0 });
            this.logTeletype('STRATCOM J2 WARNING: DPRK, RF, PRC & IRGC STRATEGIC FORCES MOBILIZING // SINPO SSB & TELs ACTIVE', 'warn');
            ['sohae', 'kangdong', 'sinori', 'sinpo_sub', 'punggyeri'].forEach((id, idx) => {
                this.scheduleInSimSec(idx * 6, () => {
                    const s = this.siteStates[id];
                    if (s) this.addPulseRing({ lat: s.lat, lng: s.lng }, '#FF2222', 95000, false, id, 190);
                });
            });
        });

        this.scheduleAtSimSec(1025, () => {
            ['moscow_ndcc', 'kosvinsky', 'kozelsk', 'tatishchevo', 'dombarovsky', 'uzhur', 'engels2', 'olenya', 'ukrainka', 'severomorsk', 'vilyuchinsk'].forEach((id, idx) => {
                this.scheduleInSimSec(idx * 5, () => {
                    const s = this.siteStates[id];
                    if (s) this.addPulseRing({ lat: s.lat, lng: s.lng }, '#FF2222', 110000, false, id, 190);
                });
            });
        });

        this.scheduleAtSimSec(1060, () => {
            ['beijing_c2', 'yumen_silos', 'hami_silos', 'sundian_silos', 'yulin_hainan', 'cn_ssbn_scs1', 'khorramabad', 'tabriz_irbm'].forEach((id, idx) => {
                this.scheduleInSimSec(idx * 5, () => {
                    const s = this.siteStates[id];
                    if (s) this.addPulseRing({ lat: s.lat, lng: s.lng }, s.team === 'chn' ? '#FF8800' : '#FF2222', 105000, false, id, 190);
                });
            });
        });

        // T+18:30 (1110s): Moscow Hotline Communication
        this.scheduleAtSimSec(1110, () => {
            this.logTeletype('MOSCOW HOTLINE: RF FOREIGN MINISTER DENIES LAUNCH // WARNS OF FULL RETALIATION IF TARGETED', 'warn');
        });

        // T+20:30 (1230s): NCA Biscuit Verified & OPLAN 8010-12 Briefed
        this.scheduleAtSimSec(1230, () => {
            this.logTeletype('NCA / BISCUIT VERIFIED // OPLAN 8010-12 BRIEFED: [MAO-1: LIMITED] [MAO-2: COUNTERFORCE] [MAO-3: SIOP]', 'crit');
            ['malmstrom', 'minot', 'fe_warren', 'us_ssbn_norw1', 'us_ssbn_phil1'].forEach(id => {
                const s = this.siteStates[id];
                if (s) this.addPulseRing({ lat: s.lat, lng: s.lng }, '#0088FF', 115000, false, id, 120);
            });
        });

        // --------------------------------------------------------------------
        // ACT II: FULL THERMONUCLEAR WAR (T+22:00 to T+55:30 Sim Time)
        // --------------------------------------------------------------------

        // T+22:00 (1320s): Wave 1A — Forward US Ohio SSBNs Ripple-Fire Depressed-Trajectory Trident II D5s
        // All MIRV target pairs are geographically clustered (< 250 km apart).
        this.scheduleAtSimSec(1320, () => {
            this.logTeletype('EAM AUTHENTICATED // EXECUTING OPLAN 8010-12 MAO-3 // FORWARD OHIO SSBNs RIPPLE-FIRING TRIDENT D5', 'crit');

            // Norwegian Sea Ohio SSBNs -> Depressed-trajectory counterforce strikes on Western Russia
            // Note: Kozelsk, Tatishchevo, and Plesetsk are placed on later tubes (#2, #3) so they arrive at T+1730s-1810s,
            // cutting off ~40% of Western Russian silos mid-launch! Teykovo is spared here so it launches in the Polar wave.
            this.scheduleRippleSalvo({
                startSimSec: 1320,
                origins: [this.siteStates['us_ssbn_norw1'], this.siteStates['us_ssbn_norw2']],
                targets: [
                    // Bus 1: Kola Peninsula Naval & Air Sector (123 km spread)
                    { lat: 69.257, lng: 33.321 }, // Severomorsk / Gadzhiyevo
                    { lat: 68.152, lng: 33.465 }, // Olenya Air Base
                    // Bus 2: Leningrad Radar & Western MD HQ (40 km spread)
                    { lat: 60.275, lng: 30.546 }, // Lekhtusi Voronezh Radar
                    { lat: 59.934, lng: 30.335 }, // St. Petersburg HQ
                    // Bus 3: Kaliningrad Radar & Baltic Fleet Sector (24 km spread)
                    { lat: 54.857, lng: 20.182 }, // Kaliningrad Voronezh Radar
                    { lat: 54.710, lng: 20.452 }, // Kaliningrad / Baltiysk
                    // Bus 4: Central Russia Kozelsk ICBM Silos & Tula (140 km spread)
                    { lat: 53.797, lng: 35.801 }, // Kozelsk ICBM Silos
                    { lat: 54.193, lng: 37.617 }, // Tula Garrison
                    // Bus 5: Volga Tatishchevo ICBM Silos & Engels-2 Bomber Base (48 km spread)
                    { lat: 51.666, lng: 45.583 }, // Tatishchevo ICBM Silos
                    { lat: 51.483, lng: 46.211 }, // Engels-2 Bomber Base
                    // Bus 6: Arkhangelsk / Plesetsk ICBM Complex (195 km spread)
                    { lat: 62.927, lng: 40.574 }, // Plesetsk ICBM Complex
                    { lat: 64.540, lng: 39.820 }  // Severodvinsk SSBN Shipyard
                ],
                boatLagSimSec: 28,
                tubeIntervalSimSec: 16,
                color: '#0088FF',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_DEPRESSED,
                weaponType: 'SLBM_DEPRESSED',
                team: 'blue',
                mirvSize: 2
            });

            // Philippine Sea Ohio SSBNs -> Depressed-trajectory counterforce strikes on DPRK, Russian Far East & PRC C2
            this.scheduleRippleSalvo({
                startSimSec: 1345,
                origins: [this.siteStates['us_ssbn_phil1'], this.siteStates['us_ssbn_phil2']],
                targets: [
                    // Bus 1: Western DPRK Launch Corridor (54 km spread)
                    { lat: 39.660, lng: 124.705 }, // Sohae DPRK
                    { lat: 39.630, lng: 125.330 }, // Sino-ri DPRK
                    // Bus 2: Central/East DPRK TEL & SLBM Bases (205 km spread)
                    { lat: 39.140, lng: 126.090 }, // Kangdong DPRK
                    { lat: 40.030, lng: 128.180 }, // Sinpo SLBM Base DPRK
                    // Bus 3: NE DPRK & Russian Pacific Fleet (308 km spread)
                    { lat: 41.280, lng: 129.088 }, // Punggye-ri DPRK
                    { lat: 43.115, lng: 131.885 }, // Vladivostok Pacific Fleet
                    // Bus 4: Beijing / Northern Theater C2 (122 km spread)
                    { lat: 39.954, lng: 116.175 }, // Beijing Western Hills C2
                    { lat: 39.343, lng: 117.361 }, // Tianjin / Bohai Sector
                    // Bus 5: Hainan SSBN Base & Southern Fleet (235 km spread)
                    { lat: 18.207, lng: 109.689 }, // Yulin Hainan SSBN Base
                    { lat: 21.270, lng: 110.350 }  // Zhanjiang South Sea Fleet HQ
                ],
                boatLagSimSec: 26,
                tubeIntervalSimSec: 15,
                color: '#0088FF',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_DEPRESSED,
                weaponType: 'SLBM_DEPRESSED',
                team: 'blue',
                mirvSize: 2
            });
        });

        // T+22:30 (1350s): Wave 1B — Forward B-2 Spirit CAPs Release Rotary-Launcher AGM-181 LRSO Hypersonic Salvos
        // Because SPIRIT-01..04 are at forward baskets (800-1,400 km from targets), these impact at T+1720s-1980s!
        this.scheduleAtSimSec(1350, () => {
            this.logTeletype('OPLAN 8010-12 WAVE 1B: B-2 SPIRIT WINGS RELEASING AGM-181 LRSO HYPERSONIC STAND-OFF SALVOS', 'warn');

            const bomberTargets = [
                // SPIRIT-01 (Yellow Sea / ECS) -> DPRK & Anqing Bomber Base
                { bomberIdx: 0, targets: [{ lat: 39.630, lng: 125.330 }, { lat: 39.140, lng: 126.090 }, { lat: 30.580, lng: 117.050 }] },
                // SPIRIT-02 (Kuril / Okhotsk Basket) -> Kamchatka (Vilyuchinsk) & Far East (Ukrainka, Khabarovsk)
                { bomberIdx: 1, targets: [{ lat: 52.926, lng: 158.423 }, { lat: 51.170, lng: 128.440 }, { lat: 48.480, lng: 135.070 }] },
                // SPIRIT-03 (Gulf of Oman Basket) -> Iranian IRBM Bases (Khorramabad, Tabriz, Shiraz)
                { bomberIdx: 2, targets: [{ lat: 33.460, lng: 48.280 }, { lat: 38.090, lng: 46.290 }, { lat: 29.591, lng: 52.583 }] },
                // SPIRIT-04 (Norwegian/Barents Basket) -> Kola (Severomorsk, Olenya) & Plesetsk
                { bomberIdx: 3, targets: [{ lat: 69.257, lng: 33.321 }, { lat: 68.152, lng: 33.465 }, { lat: 62.927, lng: 40.574 }] }
            ];

            bomberTargets.forEach(group => {
                const bomber = b2Bombers[group.bomberIdx];
                if (!bomber) return;
                group.targets.forEach((tgt, i) => {
                    this.scheduleInSimSec(i * 12 + group.bomberIdx * 6, () => {
                        if (bomber.removed) return;
                        const pos = bomber.getCurrentPosition();
                        this.launchBallistic({
                            origin: pos,
                            target: tgt,
                            color: '#00FFFF',
                            speedMph: WEAPON_SPEEDS_MPH.HYPERSONIC_ALCM,
                            weaponType: 'HYPERSONIC_ALCM',
                            team: 'blue',
                            detonateSize: 240000
                        });
                    });
                });
            });
        });

        // T+22:45 – T+25:45 (1365s - 1545s): Wave 1C — US Silo Belt (90th, 91st, 341st MW) Staggered Minuteman III Polar Ripple
        // All 11 MIRV buses (33 warheads) are geographically clustered within < 600 km footprints.
        this.scheduleAtSimSec(1365, () => {
            this.logTeletype('OPLAN 8010-12 WAVE 1C: 90TH / 91ST / 341ST MISSILE WINGS EXECUTING STAGGERED MINUTEMAN III LAUNCH', 'crit');

            const usPolarTargets = [
                // Bus 1: South Urals Heavy Silos & Deep Bunker (370 km spread)
                { lat: 51.096, lng: 59.837 }, { lat: 54.255, lng: 58.102 }, { lat: 53.407, lng: 58.979 },
                // Bus 2: Middle/North Urals Perimetr C2 & Industry (504 km spread)
                { lat: 59.516, lng: 59.061 }, { lat: 56.838, lng: 60.605 }, { lat: 55.164, lng: 61.436 },
                // Bus 3: Moscow Metropolitan & NDCC Cluster (45 km spread)
                { lat: 55.755, lng: 37.617 }, { lat: 55.650, lng: 37.590 }, { lat: 55.990, lng: 37.210 },
                // Bus 4: Upper Volga Defense-Industrial Cluster (526 km spread)
                { lat: 56.326, lng: 44.005 }, { lat: 55.796, lng: 49.106 }, { lat: 53.241, lng: 50.221 },
                // Bus 5: Southern Russia / Don / Armavir Radar Cluster (499 km spread)
                { lat: 48.707, lng: 44.516 }, { lat: 47.235, lng: 39.701 }, { lat: 44.925, lng: 40.984 },
                // Bus 6: Central Siberia / Uzhur Sarmat Silos (636 km spread)
                { lat: 55.300, lng: 89.830 }, { lat: 56.015, lng: 92.893 }, { lat: 55.008, lng: 82.935 },
                // Bus 7: Western China DF-41 Silo Belt (539 km spread)
                { lat: 40.260, lng: 96.720 }, { lat: 42.810, lng: 93.510 }, { lat: 39.740, lng: 98.500 },
                // Bus 8: Central China Silos & Aerospace Complex (604 km spread)
                { lat: 39.600, lng: 109.780 }, { lat: 34.380, lng: 111.650 }, { lat: 34.341, lng: 108.939 },
                // Bus 9: Yangtze Delta & East China Cluster (428 km spread)
                { lat: 31.230, lng: 121.473 }, { lat: 32.060, lng: 118.796 }, { lat: 30.274, lng: 120.155 },
                // Bus 10: Pearl River Delta Cluster (129 km spread)
                { lat: 23.129, lng: 113.264 }, { lat: 22.543, lng: 114.057 }, { lat: 22.319, lng: 114.169 },
                // Bus 11: Sichuan Basin Nuclear/Aerospace Complex (278 km spread)
                { lat: 29.563, lng: 106.551 }, { lat: 30.572, lng: 104.066 }, { lat: 31.468, lng: 104.679 }
            ];

            this.scheduleRippleSalvo({
                startSimSec: 1365,
                origins: [
                    { ...this.siteStates['fe_warren'], jitterDeg: 0.45 },
                    { ...this.siteStates['minot'], jitterDeg: 0.45 },
                    { ...this.siteStates['malmstrom'], jitterDeg: 0.45 },
                    { ...this.siteStates['us_ssbn_goa'], jitterDeg: 0.15 },
                    { ...this.siteStates['us_ssbn_natl'], jitterDeg: 0.15 }
                ],
                targets: usPolarTargets,
                boatLagSimSec: 20,
                tubeIntervalSimSec: 11,
                color: '#0088FF',
                speedMph: WEAPON_SPEEDS_MPH.ICBM,
                weaponType: 'ICBM',
                team: 'blue',
                mirvSize: 3
            });
        });

        // T+24:30 (1470s): Track 4409 Impacts Chicago, IL (Exact Mathematical Match: 30s + 1440s = 1470s)
        this.scheduleAtSimSec(1470, () => {
            this.logTeletype('NUDET CONFIRMED: CHICAGO, IL [41.88N 87.63W] // GROUND BURST // E-6B LOOKING GLASS ASSUMING ALCS RELAY', 'crit');
            if (chicagoReticle) chicagoReticle.setMap(null);
        });

        // T+25:15 (1515s): DPRK Launches Surviving Missiles & Russian Strategic Bombers Scramble
        const ruBombers = [];
        this.scheduleAtSimSec(1515, () => {
            this.logTeletype('TUNDRA / VORONEZH WARNING: RF GENERAL STAFF ORDERS LAUNCH UNDER ATTACK // DPRK & TU-160 WINGS ENGAGING', 'warn');

            // DPRK Theater SRBM/MRBM Salvo (Seoul, Osan, Tokyo, Yokosuka)
            this.scheduleRippleSalvo({
                startSimSec: 1515,
                origins: [this.siteStates['kangdong'], this.siteStates['sinori']],
                targets: [
                    { lat: 37.566, lng: 126.978 }, // Seoul
                    { lat: 37.090, lng: 127.033 }, // Osan AB
                    { lat: 35.676, lng: 139.650 }, // Tokyo
                    { lat: 35.293, lng: 139.662 }  // Yokosuka
                ],
                boatLagSimSec: 12,
                tubeIntervalSimSec: 14,
                color: '#FF2222',
                speedMph: WEAPON_SPEEDS_MPH.IRBM_MRBM,
                weaponType: 'IRBM_MRBM',
                team: 'red',
                mirvSize: 1,
                detonateSize: 220000
            });

            // DPRK Hwasong-18 ICBM Salvo (Guam & Honolulu at full 15,500 mph ICBM speed so Honolulu impacts at T+2600s)
            this.scheduleRippleSalvo({
                startSimSec: 1520,
                origins: [this.siteStates['sohae']],
                targets: [
                    { lat: 13.584, lng: 144.924 }, // Guam
                    { lat: 21.344, lng: -157.949 }  // Honolulu
                ],
                boatLagSimSec: 10,
                tubeIntervalSimSec: 16,
                color: '#FF2222',
                speedMph: WEAPON_SPEEDS_MPH.ICBM,
                weaponType: 'ICBM',
                team: 'red',
                mirvSize: 1,
                detonateSize: 250000
            });

            // Russian Tu-160 Blackjack scrambles from Olenya & Engels-2 before US SLBMs impact
            if (!this.siteStates['olenya'].destroyed) {
                ruBombers.push(this.spawnAirborneAsset({
                    callsign: 'BLACKJACK-01',
                    origin: { lat: 68.152, lng: 33.465 },
                    dest: { lat: 73.500, lng: 14.000 },
                    speedMph: WEAPON_SPEEDS_MPH.BOMBER_DASH,
                    color: '#FF2222'
                }));
            }
            if (!this.siteStates['engels2'].destroyed) {
                ruBombers.push(this.spawnAirborneAsset({
                    callsign: 'BLACKJACK-02',
                    origin: { lat: 51.483, lng: 46.211 },
                    dest: { lat: 58.000, lng: 32.000 },
                    speedMph: WEAPON_SPEEDS_MPH.BOMBER_DASH,
                    color: '#FF2222'
                }));
            }
        });

        // T+26:30 – T+29:30 (1590s - 1770s): Russian Borei & Delta IV SSBNs Ripple-Fire from All 4 Patrol Zones
        this.scheduleAtSimSec(1590, () => {
            this.logTeletype('RED SUBMARINE LAUNCH: RF BOREI SSBNs [W.ATLANTIC / BARENTS / OKHOTSK / NE.PAC] RIPPLE-FIRING BULAVA SLBMs', 'crit');

            // 1. Western Atlantic Forward Box -> Fast Depressed-Trajectory Decapitation Strikes (Geographically Clustered Pairs)
            this.scheduleRippleSalvo({
                startSimSec: 1590,
                origins: [this.siteStates['ru_ssbn_watl1'], this.siteStates['ru_ssbn_watl2']],
                targets: [
                    // Bus 1: National Capital Region & Site R (98 km spread)
                    { lat: 38.907, lng: -77.036 }, // Washington D.C.
                    { lat: 39.734, lng: -77.418 }, // Raven Rock
                    // Bus 2: Hampton Roads & Joint Base Andrews (213 km spread)
                    { lat: 36.945, lng: -76.302 }, // Norfolk
                    { lat: 38.810, lng: -76.860 }, // Andrews AFB
                    // Bus 3: New York & Philadelphia (130 km spread)
                    { lat: 40.712, lng: -74.006 }, // New York City
                    { lat: 39.952, lng: -75.165 }, // Philadelphia
                    // Bus 4: New England Radar & Command (80 km spread)
                    { lat: 41.753, lng: -70.538 }, // Cape Cod Radar
                    { lat: 42.360, lng: -71.058 }, // Boston
                    // Bus 5: Southeast SSBN & Naval Complex (46 km spread)
                    { lat: 30.790, lng: -81.520 }, // Kings Bay SSBN Base
                    { lat: 30.390, lng: -81.400 }, // Mayport / Jacksonville
                    // Bus 6: Central USSTRATCOM & B-2 Wing (333 km spread)
                    { lat: 41.118, lng: -95.912 }, // USSTRATCOM Offutt
                    { lat: 38.730, lng: -93.547 }  // Whiteman AFB
                ],
                boatLagSimSec: 32,
                tubeIntervalSimSec: 16,
                color: '#FF0000',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_DEPRESSED,
                weaponType: 'SLBM_DEPRESSED',
                team: 'red',
                mirvSize: 2
            });

            // 2. Barents Sea & Arctic Ice Cap Bastion -> Strikes on NATO Europe (Geographically Clustered Triplets)
            this.scheduleRippleSalvo({
                startSimSec: 1615,
                origins: [this.siteStates['ru_ssbn_barents1'], this.siteStates['ru_ssbn_barents2'], this.siteStates['ru_ssbn_arctic']],
                targets: [
                    // Bus 1: UK Northern SSBN & BMEWS Radar (265 km spread)
                    { lat: 56.069, lng: -4.814 },  // HMNB Clyde Faslane
                    { lat: 54.362, lng: -0.666 },  // RAF Fylingdales
                    { lat: 55.953, lng: -3.188 },  // Edinburgh / Rosyth
                    // Bus 2: Southern UK Command & Bomber Bases (112 km spread)
                    { lat: 51.629, lng: -0.417 },  // Northwood HQ
                    { lat: 51.507, lng: -0.127 },  // London
                    { lat: 51.682, lng: -1.790 },  // RAF Fairford
                    // Bus 3: France & Benelux NATO Command (387 km spread)
                    { lat: 50.879, lng: 4.426 },   // Brussels NATO HQ
                    { lat: 48.856, lng: 2.352 },   // Paris
                    { lat: 49.437, lng: 7.600 },   // Ramstein AB
                    // Bus 4: French SSBN & Nuclear Strike Wing (525 km spread)
                    { lat: 48.306, lng: -4.506 },  // Ile Longue SSBN Base
                    { lat: 47.218, lng: -1.553 },  // Nantes
                    { lat: 48.636, lng: 4.899 },   // BA 113 Saint-Dizier
                    // Bus 5: Central Europe & Aegis Ashore Poland (517 km spread)
                    { lat: 52.520, lng: 13.405 },  // Berlin
                    { lat: 52.229, lng: 21.012 },  // Warsaw
                    { lat: 54.479, lng: 17.100 }   // Redzikowo Aegis Ashore
                ],
                boatLagSimSec: 26,
                tubeIntervalSimSec: 15,
                color: '#FF0000',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_STANDARD,
                weaponType: 'SLBM_STANDARD',
                team: 'red',
                mirvSize: 3
            });

            // 3. Sea of Okhotsk Bastion & NE Pacific Box -> Strikes on US West Coast, Alaska & Front Range (Clustered Pairs)
            this.scheduleRippleSalvo({
                startSimSec: 1635,
                origins: [
                    this.siteStates['ru_ssbn_nepac1'],
                    this.siteStates['ru_ssbn_nepac2'],
                    this.siteStates['ru_ssbn_okhotsk1'],
                    this.siteStates['ru_ssbn_okhotsk2'],
                    this.siteStates['ru_ssbn_okhotsk3']
                ],
                targets: [
                    // Bus 1: Puget Sound SSBN & Fleet Hub (31 km spread)
                    { lat: 47.721, lng: -122.710 }, // Kitsap/Bangor SSBN
                    { lat: 47.606, lng: -122.332 }, // Seattle
                    // Bus 2: Northern California Radar & Bay Area (174 km spread)
                    { lat: 39.136, lng: -121.436 }, // Beale AFB Radar
                    { lat: 37.774, lng: -122.419 }, // San Francisco
                    // Bus 3: Southern California GMD & Metro (227 km spread)
                    { lat: 34.742, lng: -120.572 }, // Vandenberg SFB
                    { lat: 34.052, lng: -118.243 }, // Los Angeles
                    // Bus 4: San Diego Fleet & SOCAL Air Wing (140 km spread)
                    { lat: 32.684, lng: -117.127 }, // San Diego
                    { lat: 33.942, lng: -117.229 }, // March ARB
                    // Bus 5: Interior Alaska GMD & BMEWS Radar (172 km spread)
                    { lat: 63.962, lng: -145.727 }, // Fort Greely
                    { lat: 64.290, lng: -149.186 }, // Clear SFS Radar
                    // Bus 6: Front Range NORAD & 90th Missile Wing (267 km spread)
                    { lat: 38.744, lng: -104.845 }, // Cheyenne Mountain NORAD
                    { lat: 41.145, lng: -104.870 }  // F.E. Warren AFB
                ],
                boatLagSimSec: 22,
                tubeIntervalSimSec: 15,
                color: '#FF0000',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_DEPRESSED,
                weaponType: 'SLBM_DEPRESSED',
                team: 'red',
                mirvSize: 2
            });
        });

        // T+27:30 (1650s): Western Russian Silos (Kozelsk, Tatishchevo, Plesetsk) Start Staggered Launch Queue
        // Because Wave 1A US Tridents & Wave 1B B-2 LRSOs impact these silos between T+1730s and T+1810s,
        // ~40% of their queued missiles are physically destroyed in their silos before they can fire!
        this.scheduleAtSimSec(1650, () => {
            this.scheduleRippleSalvo({
                startSimSec: 1650,
                origins: [
                    { ...this.siteStates['kozelsk'], jitterDeg: 0.3 },
                    { ...this.siteStates['tatishchevo'], jitterDeg: 0.3 },
                    { ...this.siteStates['plesetsk'], jitterDeg: 0.3 }
                ],
                targets: [
                    { lat: 48.856, lng: 2.352 }, { lat: 51.507, lng: -0.127 }, { lat: 52.520, lng: 13.405 },
                    { lat: 40.416, lng: -3.703 }, { lat: 52.229, lng: 21.012 }, { lat: 50.075, lng: 14.437 },
                    { lat: 47.497, lng: 19.040 }, { lat: 44.426, lng: 26.102 }, { lat: 37.983, lng: 23.727 },
                    { lat: 41.008, lng: 28.978 }, { lat: 45.464, lng: 9.190 }, { lat: 52.367, lng: 4.904 },
                    { lat: 55.676, lng: 12.568 }, { lat: 59.913, lng: 10.752 }, { lat: 60.169, lng: 24.938 }
                ],
                boatLagSimSec: 18,
                tubeIntervalSimSec: 25,
                color: '#FF0000',
                speedMph: WEAPON_SPEEDS_MPH.ICBM,
                weaponType: 'ICBM',
                team: 'red',
                mirvSize: 1
            });
        });

        // T+28:00 (1680s): Russian S-400/S-500 Engage US LRSOs & US Trident D5 MIRV Buses Separate
        this.scheduleAtSimSec(1680, () => {
            this.logTeletype('SAM ENGAGEMENT: RF S-400 / S-500 RINGS ENGAGING US LRSOs // US TRIDENT D5 MIRV BUSES SEPARATING', 'warn');
        });

        // T+28:30 (1710s): PLA Rocket Force (DF-41 Silos), SCS Type 094 Bastion & DF-26 Carrier Killers Launch
        // Launched at T+28:30 so trans-Pacific DF-41s (1,370-1,550s flight) finish impacting between T+51:20 and T+53:30!
        this.scheduleAtSimSec(1710, () => {
            this.logTeletype('PLA ROCKET FORCE & PLAN LAUNCH: DF-41 SILOS [YUMEN / HAMI] + SCS TYPE-094 BASTION + DF-26 ASBMs', 'crit');

            // 1. South China Sea Type 094 SSBN Bastion (Single-RV shots to dispersed Indo-Pacific targets)
            this.scheduleRippleSalvo({
                startSimSec: 1710,
                origins: [this.siteStates['cn_ssbn_scs1'], this.siteStates['cn_ssbn_scs2'], this.siteStates['yulin_hainan']],
                targets: [
                    { lat: 13.584, lng: 144.924 }, // Andersen AFB Guam
                    { lat: 26.355, lng: 127.767 }, // Kadena Okinawa
                    { lat: 35.293, lng: 139.662 }, // Yokosuka / Tokyo
                    { lat: 34.693, lng: 135.502 }, // Osaka
                    { lat: 33.165, lng: 129.715 }, // Sasebo
                    { lat: -7.313, lng: 72.411 },  // Diego Garcia
                    { lat: -12.463, lng: 130.845 },// Darwin RAAF
                    { lat: -23.799, lng: 133.737 },// Pine Gap
                    { lat: -33.868, lng: 151.209 },// Sydney
                    { lat: 1.352, lng: 103.819 },  // Singapore
                    { lat: 21.344, lng: -157.949 },// Pearl Harbor
                    { lat: 61.218, lng: -149.900 } // Anchorage
                ],
                boatLagSimSec: 18,
                tubeIntervalSimSec: 12,
                color: '#FF9900',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_STANDARD,
                weaponType: 'SLBM_STANDARD',
                team: 'red',
                mirvSize: 1
            });

            // 2. Inland DF-41 & DF-5B Silos -> Geographically Clustered Trans-Pacific MIRV Buses to US West Coast & Rockies
            this.scheduleRippleSalvo({
                startSimSec: 1720,
                origins: [
                    { ...this.siteStates['yumen_silos'], jitterDeg: 0.4 },
                    { ...this.siteStates['hami_silos'], jitterDeg: 0.4 },
                    { ...this.siteStates['ordos_silos'], jitterDeg: 0.4 },
                    { ...this.siteStates['sundian_silos'], jitterDeg: 0.4 }
                ],
                targets: [
                    // Bus 1: Pacific Northwest Cluster (234 km spread)
                    { lat: 47.606, lng: -122.332 }, { lat: 47.252, lng: -122.444 }, { lat: 45.515, lng: -122.678 },
                    // Bus 2: Northern California Cluster (142 km spread)
                    { lat: 37.774, lng: -122.419 }, { lat: 37.338, lng: -121.886 }, { lat: 38.581, lng: -121.494 },
                    // Bus 3: Southern California Cluster (179 km spread)
                    { lat: 34.052, lng: -118.243 }, { lat: 33.942, lng: -117.229 }, { lat: 32.715, lng: -117.161 },
                    // Bus 4: Front Range / C2 Cluster (267 km spread)
                    { lat: 41.145, lng: -104.870 }, { lat: 39.739, lng: -104.990 }, { lat: 38.744, lng: -104.845 }
                ],
                boatLagSimSec: 15,
                tubeIntervalSimSec: 12,
                color: '#FF9900',
                speedMph: WEAPON_SPEEDS_MPH.ICBM,
                weaponType: 'ICBM',
                team: 'red',
                mirvSize: 3
            });

            // 3. Naval War at Sea: DF-26 Carrier Killers vs USN CSG-5, and USN/NATO strikes on PLAN Shandong & RF Northern Fleet SAG
            this.scheduleInSimSec(12, () => {
                this.launchBallistic({
                    origin: { lat: 27.5, lng: 117.5 },
                    target: { lat: 21.500, lng: 126.500 }, // USN CSG-5
                    color: '#FF9900',
                    speedMph: WEAPON_SPEEDS_MPH.IRBM_MRBM,
                    weaponType: 'IRBM_MRBM',
                    team: 'red',
                    detonateSize: 210000
                });
                this.launchBallistic({
                    origin: { lat: 21.500, lng: 126.500 },
                    target: { lat: 20.000, lng: 118.000 }, // PLAN Shandong CSG
                    color: '#0088FF',
                    speedMph: WEAPON_SPEEDS_MPH.HYPERSONIC_ALCM,
                    weaponType: 'HYPERSONIC_ALCM',
                    team: 'blue',
                    detonateSize: 210000
                });
                this.launchBallistic({
                    origin: { lat: 64.500, lng: -2.000 },
                    target: { lat: 71.000, lng: 35.000 }, // RF Northern Fleet SAG
                    color: '#0088FF',
                    speedMph: WEAPON_SPEEDS_MPH.HYPERSONIC_ALCM,
                    weaponType: 'HYPERSONIC_ALCM',
                    team: 'blue',
                    detonateSize: 210000
                });
            });
        });

        // T+29:00 – T+31:30 (1740s - 1890s): Perimetr ("Dead Hand") & Surviving Russian Heavy Silos (Dombarovsky, Uzhur, Teykovo) Polar Launch
        // Geographically clustered 3-RV buses; all warheads finish impacting by T+52:30.
        this.scheduleAtSimSec(1740, () => {
            this.logTeletype('PERIMETR [DEAD HAND] COMMAND ROCKET ACTIVE // SURVIVING RF SARMAT & YARS DIVISIONS EXECUTING POLAR LAUNCH', 'crit');

            const ruPolarTargets = [
                // Bus 1: North Dakota Silo & PARCS Radar Belt (325 km spread)
                { lat: 48.415, lng: -101.358 }, { lat: 48.724, lng: -97.899 }, { lat: 47.925, lng: -97.032 },
                // Bus 2: Montana 341st Missile Wing Silo Belt (287 km spread)
                { lat: 47.505, lng: -111.183 }, { lat: 46.589, lng: -112.039 }, { lat: 45.783, lng: -108.500 },
                // Bus 3: Wyoming/Colorado Silo & NORAD Belt (267 km spread)
                { lat: 41.145, lng: -104.870 }, { lat: 39.739, lng: -104.990 }, { lat: 38.744, lng: -104.845 },
                // Bus 4: Heartland STRATCOM & Missouri Cluster (561 km spread)
                { lat: 41.118, lng: -95.912 }, { lat: 39.099, lng: -94.578 }, { lat: 38.627, lng: -90.199 },
                // Bus 5: Great Lakes Industrial Cluster (539 km spread)
                { lat: 42.331, lng: -83.045 }, { lat: 41.499, lng: -81.694 }, { lat: 43.038, lng: -87.906 },
                // Bus 6: Southeast US Cluster (364 km spread)
                { lat: 33.749, lng: -84.388 }, { lat: 35.227, lng: -80.843 }, { lat: 32.080, lng: -81.091 },
                // Bus 7: Texas Triangle Cluster (406 km spread)
                { lat: 32.776, lng: -96.797 }, { lat: 29.760, lng: -95.369 }, { lat: 29.424, lng: -98.493 },
                // Bus 8: Southwest US Cluster (582 km spread)
                { lat: 33.448, lng: -112.074 }, { lat: 36.169, lng: -115.139 }, { lat: 32.222, lng: -110.974 },
                // Bus 9: Eastern Canada Cluster (504 km spread)
                { lat: 45.421, lng: -75.697 }, { lat: 43.653, lng: -79.383 }, { lat: 45.501, lng: -73.567 },
                // Bus 10: Alberta / Western Canada Cluster (275 km spread)
                { lat: 51.044, lng: -114.071 }, { lat: 53.546, lng: -113.493 }, { lat: 52.133, lng: -106.670 }
            ];

            this.scheduleRippleSalvo({
                startSimSec: 1740,
                origins: [
                    { ...this.siteStates['teykovo'], jitterDeg: 0.45 },
                    { ...this.siteStates['dombarovsky'], jitterDeg: 0.45 },
                    { ...this.siteStates['uzhur'], jitterDeg: 0.45 }
                ],
                targets: ruPolarTargets,
                boatLagSimSec: 14,
                tubeIntervalSimSec: 10,
                color: '#FF0000',
                speedMph: WEAPON_SPEEDS_MPH.ICBM,
                weaponType: 'ICBM',
                team: 'red',
                mirvSize: 3
            });
        });

        // T+29:45 (1785s): US First-Strike Counterforce Impacts on Russian & DPRK Silos
        this.scheduleAtSimSec(1785, () => {
            this.logTeletype('COUNTERFORCE IMPACT: US TRIDENT D5 & LRSO WARHEADS DETONATING ON RF/DPRK SILOS // ~40% SILOS NEUTRALIZED', 'info');
        });

        // T+30:40 (1840s): Russian Forward Depressed-Trajectory SLBMs Impact US Coasts & European Capitals
        this.scheduleAtSimSec(1840, () => {
            this.logTeletype('DECAPITATION IMPACT: RF DEPRESSED-TRAJECTORY SLBMs STRIKING WASHINGTON D.C., NORFOLK, KINGS BAY & OFFUTT', 'crit');
        });

        // T+34:00 (2040s): NATO Article 5 Execution — UK Vanguard & French Triomphant SSBNs + Rafale-B ASMP-A Strikes
        this.scheduleAtSimSec(2040, () => {
            this.logTeletype('NATO ARTICLE 5 NUCLEAR EXECUTION: UK VANGUARD & FR TRIOMPHANT SSBNs + RAFALE-B ASMP-A LAUNCHING', 'warn');

            this.scheduleRippleSalvo({
                startSimSec: 2040,
                origins: [this.siteStates['uk_ssbn_patrol'], this.siteStates['fr_ssbn_patrol']],
                targets: [
                    // Bus 1: Moscow & Moscow NDCC (12 km spread — triggers Moscow A-135 Gazelle ABM halo!)
                    { lat: 55.755, lng: 37.617 },
                    { lat: 55.650, lng: 37.590 },
                    // Bus 2: St. Petersburg & Lekhtusi (40 km spread)
                    { lat: 59.934, lng: 30.335 },
                    { lat: 60.275, lng: 30.546 },
                    // Bus 3: Murmansk & Severomorsk (35 km spread)
                    { lat: 68.970, lng: 33.075 },
                    { lat: 69.257, lng: 33.321 },
                    // Bus 4: Rostov-on-Don & Sevastopol (559 km spread)
                    { lat: 47.235, lng: 39.701 },
                    { lat: 44.616, lng: 33.525 }
                ],
                boatLagSimSec: 22,
                tubeIntervalSimSec: 14,
                color: '#0088FF',
                speedMph: WEAPON_SPEEDS_MPH.SLBM_STANDARD,
                weaponType: 'SLBM_STANDARD',
                team: 'blue',
                mirvSize: 2
            });
        });

        // T+36:30 (2190s): Homeland GMD Saturation & US Polar MIRV Bus Separation
        this.scheduleAtSimSec(2190, () => {
            this.logTeletype('GMD SALVO: FT GREELY & VANDENBERG ENGAGING POLAR ICBM CLOUD // MOSCOW A-135 ABM RING ACTIVE', 'warn');
        });

        // T+39:30 (2370s): Surviving Russian Tu-160 Blackjack Arctic Cruise Wave & US B-2 Follow-On Bunker Strikes
        this.scheduleAtSimSec(2370, () => {
            this.logTeletype('AIRBORNE SECOND STRIKE: SURVIVING RF TU-160s [ARCTIC] & US B-2 SPIRITS LAUNCHING STEALTH CRUISE WAVES', 'warn');

            // Tu-160s fire Kh-102 hypersonic/cruise strikes at European/Nordic targets within 1,200-1,600 km (impacting by T+3050s)
            const tu160Targets = [
                [{ lat: 59.913, lng: 10.752 }, { lat: 59.329, lng: 18.068 }, { lat: 55.676, lng: 12.568 }],
                [{ lat: 52.229, lng: 21.012 }, { lat: 52.520, lng: 13.405 }, { lat: 50.075, lng: 14.437 }]
            ];

            ruBombers.forEach((bomber, idx) => {
                if (!bomber || bomber.removed) return;
                (tu160Targets[idx] || []).forEach((tgt, i) => {
                    this.scheduleInSimSec(i * 10 + idx * 6, () => {
                        if (bomber.removed) return;
                        const pos = bomber.getCurrentPosition();
                        this.launchBallistic({
                            origin: pos,
                            target: tgt,
                            color: '#FF0000',
                            speedMph: WEAPON_SPEEDS_MPH.HYPERSONIC_ALCM,
                            weaponType: 'HYPERSONIC_ALCM',
                            team: 'red',
                            detonateSize: 230000
                        });
                    });
                });
            });

            // Forward US B-2 Spirits (SPIRIT-01 & SPIRIT-04) fire follow-on bunker-buster strikes at Beijing C2 & Kosvinsky/Moscow
            const b2FollowOn = [
                { bomber: b2Bombers[0], target: { lat: 39.954, lng: 116.175 } },
                { bomber: b2Bombers[3], target: { lat: 59.516, lng: 59.061 } }
            ];
            b2FollowOn.forEach((item, idx) => {
                if (!item.bomber || item.bomber.removed) return;
                this.scheduleInSimSec(idx * 12, () => {
                    if (item.bomber.removed) return;
                    this.launchBallistic({
                        origin: item.bomber.getCurrentPosition(),
                        target: item.target,
                        color: '#00FFFF',
                        speedMph: WEAPON_SPEEDS_MPH.HYPERSONIC_ALCM,
                        weaponType: 'HYPERSONIC_ALCM',
                        team: 'blue',
                        detonateSize: 250000
                    });
                });
            });
        });

        // T+41:00 (2460s): Regional Nuclear Exchanges — India/Pakistan & Israel/Iran
        this.scheduleAtSimSec(2460, () => {
            this.logTeletype('REGIONAL NUCLEAR EXCHANGE: INDIA-PAKISTAN [AGNI-V / SHAHEEN-III] & ISRAEL-IRAN [JERICHO-III / ARROW-3]', 'crit');

            // Pakistan -> India
            this.scheduleRippleSalvo({
                startSimSec: 2460,
                origins: [{ id: 'pk_launch', lat: 30.20, lng: 67.00, jitterDeg: 0.3 }],
                targets: [
                    { lat: 28.613, lng: 77.209 }, // New Delhi
                    { lat: 19.076, lng: 72.877 }, // Mumbai
                    { lat: 23.022, lng: 72.571 }, // Ahmedabad
                    { lat: 26.846, lng: 80.946 }, // Lucknow
                    { lat: 12.971, lng: 77.594 }, // Bangalore
                    { lat: 17.385, lng: 78.486 }  // Hyderabad
                ],
                boatLagSimSec: 10,
                tubeIntervalSimSec: 11,
                color: '#00FF66',
                speedMph: WEAPON_SPEEDS_MPH.IRBM_MRBM,
                weaponType: 'IRBM_MRBM',
                team: 'red',
                mirvSize: 1,
                detonateSize: 240000
            });

            // India -> Pakistan
            this.scheduleRippleSalvo({
                startSimSec: 2475,
                origins: [{ id: 'in_launch', lat: 21.15, lng: 79.08, jitterDeg: 0.3 }],
                targets: [
                    { lat: 33.684, lng: 73.047 }, // Islamabad
                    { lat: 31.520, lng: 74.358 }, // Lahore
                    { lat: 24.860, lng: 67.001 }, // Karachi
                    { lat: 30.157, lng: 71.524 }, // Multan
                    { lat: 33.565, lng: 73.016 }  // Rawalpindi
                ],
                boatLagSimSec: 10,
                tubeIntervalSimSec: 11,
                color: '#0088FF',
                speedMph: WEAPON_SPEEDS_MPH.IRBM_MRBM,
                weaponType: 'IRBM_MRBM',
                team: 'blue',
                mirvSize: 1,
                detonateSize: 240000
            });

            // Iran -> Israel
            this.scheduleRippleSalvo({
                startSimSec: 2465,
                origins: [this.siteStates['khorramabad'], this.siteStates['tabriz_irbm']],
                targets: [
                    { lat: 32.085, lng: 34.781 }, // Tel Aviv
                    { lat: 32.794, lng: 34.989 }, // Haifa
                    { lat: 31.768, lng: 35.213 }, // Jerusalem
                    { lat: 31.046, lng: 35.145 }  // Dimona
                ],
                boatLagSimSec: 12,
                tubeIntervalSimSec: 10,
                color: '#CC00FF',
                speedMph: WEAPON_SPEEDS_MPH.IRBM_MRBM,
                weaponType: 'IRBM_MRBM',
                team: 'red',
                mirvSize: 1,
                detonateSize: 210000
            });

            // Israel -> Iran
            this.scheduleRippleSalvo({
                startSimSec: 2480,
                origins: [this.siteStates['palmachim']],
                targets: [
                    { lat: 35.689, lng: 51.389 }, // Tehran
                    { lat: 34.641, lng: 50.874 }, // Qom / Fordow
                    { lat: 33.722, lng: 51.727 }, // Natanz
                    { lat: 32.654, lng: 51.667 }, // Isfahan
                    { lat: 29.591, lng: 52.583 }  // Shiraz
                ],
                boatLagSimSec: 10,
                tubeIntervalSimSec: 11,
                color: '#0088FF',
                speedMph: WEAPON_SPEEDS_MPH.IRBM_MRBM,
                weaponType: 'IRBM_MRBM',
                team: 'blue',
                mirvSize: 1,
                detonateSize: 240000
            });
        });

        // T+44:00 (2640s): Polar MIRV Bus Separation Alert (Russian & Chinese Polar Buses Splitting over North America)
        this.scheduleAtSimSec(2640, () => {
            this.logTeletype('POLAR MIRV BUS SEPARATION: MULTIPLE INDEPENDENT REENTRY VEHICLES DESCENDING ON CONUS, EU, RF & PRC', 'crit');
        });

        // Personal Ground Zero Finale — True Siberian RS-28 Sarmat Polar Trajectory to User Coordinates
        // Launches at real ICBM physics speed from Uzhur (62nd Sarmat Div, Siberia) so its full trans-polar arc
        // leads back to a real ICBM silo complex (fallback to Minot AFB if user is located near Siberia) and impacts at T+55:30 (3330s).
        const uzhurSilo = { lat: 55.300, lng: 89.830 };
        const minotSilo = { lat: 48.415, lng: -101.358 };
        const distFromUzhur = google.maps.geometry.spherical.computeDistanceBetween(
            new google.maps.LatLng(uzhurSilo),
            new google.maps.LatLng(this.userLocation)
        );
        const useUzhur = distFromUzhur >= 2600000;
        const finaleOrigin = useUzhur ? uzhurSilo : minotSilo;
        const finaleLabel = useUzhur
            ? 'RS-28 SARMAT HEAVY RV [ORIGIN: UZHUR 62ND DIV]'
            : 'LGM-30G MINUTEMAN III [ORIGIN: MINOT 91ST MW]';
        const finaleDistMeters = google.maps.geometry.spherical.computeDistanceBetween(
            new google.maps.LatLng(finaleOrigin),
            new google.maps.LatLng(this.userLocation)
        );
        const finaleFlightSimSec = Math.max(480, Math.min(1530, Math.round(finaleDistMeters / (WEAPON_SPEEDS_MPH.ICBM * 0.44704))));
        const finaleImpactSimSec = 3330; // T+55:30
        const finaleLaunchSimSec = Math.max(1760, finaleImpactSimSec - finaleFlightSimSec);
        let finalRv = null;

        this.scheduleAtSimSec(finaleLaunchSimSec, () => {
            finalRv = new Missile(
                this.map,
                finaleOrigin,
                this.userLocation,
                useUzhur ? '#FF0000' : '#0088FF',
                this.simSecToMs(finaleFlightSimSec),
                {
                    weaponType: 'ICBM',
                    team: useUzhur ? 'red' : 'blue'
                }
            );
            this.activeMissiles.push(finalRv);
            finalRv.onImpact = () => {
                if (!this.isRunning || finalRv.destroyed) return;
                this.logTeletype('SIGNAL LOST — CARRIER WAVE TERMINATED', 'crit');
                this.detonate(this.userLocation, 2000000, '#FFFFFF', 'finale');
                const goTimer = setTimeout(() => this.triggerGameOver(), 500);
                this.timeouts.push(goTimer);
            };
            finalRv.launch();
        });

        // T+52:45 (3165s): NORAD Locks onto Incoming Trans-Polar Sarmat RV Descending on Observer
        this.scheduleAtSimSec(3165, () => {
            this.logTeletype(`TERMINAL TRACK ALERT: ${finaleLabel} LOCKED ON LOCAL OBSERVER`, 'crit');
            this.addPulseRing(this.userLocation, '#FFFFFF', 175000, true);
            if (finalRv && !finalRv.destroyed) {
                finalRv.setColor('#FFFFFF');
                finalRv.boostFinaleVisuals();
                finalRv.enableThreatGuide(this.userLocation);
            }
        });

        // T+54:32 (3272s): Desperate Last-Second Local Patriot PAC-3 Streak (Meets Track at T+54:57 and Misses)
        this.scheduleAtSimSec(3272, () => {
            if (!finalRv || finalRv.destroyed) return;
            const interceptFrac = Math.max(0.86, 1 - (33 / finaleFlightSimSec));
            const localInterceptPos = sampleArcPoints(finalRv.arcPoints, interceptFrac);
            const pacDur = this.simSecToMs(25);
            const lastPac = new Missile(this.map, this.userLocation, localInterceptPos, '#00FFFF', pacDur, {
                weaponType: 'ABM',
                team: 'blue',
                isInterceptor: true
            });
            this.activeMissiles.push(lastPac);
            lastPac.launch();
            this.timeouts.push(setTimeout(() => {
                if (!this.isRunning) return;
                lastPac.destroy();
                this.detonate(localInterceptPos, 65000, '#FFFFFF', 'abm_miss');
            }, pacDur));
        });
    }
}

// ============================================================================
// AIRBORNE STRATEGIC ASSET CLASS (B-2 SPIRIT, B-52H, TU-160, E-6B LOOKING GLASS)
// ============================================================================

class AirborneAsset {
    constructor(map, manager, config) {
        this.map = map;
        this.manager = manager;
        this.callsign = config.callsign || 'SPIRIT';
        this.origin = config.origin;
        this.dest = config.dest;
        this.originLatLng = new google.maps.LatLng(this.origin);
        this.destLatLng = new google.maps.LatLng(this.dest);
        this.speedMph = config.speedMph || WEAPON_SPEEDS_MPH.BOMBER;
        this.color = config.color || '#00FFFF';
        this.isCommandPost = Boolean(config.isCommandPost);
        this.duration = this.manager.calculateFlightDuration(this.originLatLng, this.destLatLng, this.speedMph);
        this.startTime = null;
        this.currentPos = this.origin;
        this.trailLine = null;
        this.marker = null;
        this.animationFrame = null;
        this.removed = false;
    }

    start() {
        const heading = google.maps.geometry.spherical.computeHeading(
            this.originLatLng,
            this.destLatLng
        );

        this.trailLine = new google.maps.Polyline({
            map: this.map,
            geodesic: true,
            strokeColor: this.color,
            strokeOpacity: 0,
            strokeWeight: 1.5,
            zIndex: 190,
            icons: [{
                icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.55, scale: 1.4, strokeColor: this.color },
                offset: '0',
                repeat: '8px'
            }],
            path: [this.origin, this.origin]
        });

        this.marker = new google.maps.Marker({
            map: this.map,
            position: this.origin,
            clickable: false,
            zIndex: 220,
            icon: {
                path: this.isCommandPost ? ICONS.DIAMOND : ICONS.STEALTH_WING,
                scale: this.isCommandPost ? 3.0 : 2.8,
                fillColor: '#000000',
                fillOpacity: 1,
                strokeColor: this.color,
                strokeWeight: 1.6,
                rotation: heading
            }
        });

        this.startTime = performance.now();
        this.animate();
    }

    animate() {
        this.animationFrame = requestAnimationFrame((now) => {
            if (this.removed) return;

            const elapsed = Math.max(0, now - this.startTime);
            const progress = Math.min(elapsed / this.duration, 1.0);

            const posLatLng = google.maps.geometry.spherical.interpolate(
                this.originLatLng,
                this.destLatLng,
                progress
            );
            this.currentPos = { lat: clampMercatorPolarLat(posLatLng.lat()), lng: posLatLng.lng() };

            if (this.marker) this.marker.setPosition(this.currentPos);
            if (this.trailLine) this.trailLine.setPath([this.origin, this.currentPos]);

            if (progress < 1.0) {
                this.animate();
            }
        });
    }

    getCurrentPosition() {
        return this.currentPos || this.dest;
    }

    remove() {
        this.removed = true;
        if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
        if (this.trailLine) this.trailLine.setMap(null);
        if (this.marker) this.marker.setMap(null);
    }
}

// ============================================================================
// BALLISTIC MISSILE, MIRV BUS & INTERCEPTOR CLASS (POLAR-SAFE CONTINUOUS ARCS)
// ============================================================================

class Missile {
    constructor(map, origin, target, color, duration, options = {}) {
        this.map = map;
        this.origin = (origin instanceof google.maps.LatLng) ? { lat: origin.lat(), lng: origin.lng() } : origin;
        this.target = (target instanceof google.maps.LatLng) ? { lat: target.lat(), lng: target.lng() } : target;
        this.originLatLng = new google.maps.LatLng(this.origin);
        this.targetLatLng = new google.maps.LatLng(this.target);
        this.arcPoints = buildMercatorSafeArc(this.origin, this.target, 48);
        this.color = color;
        this.duration = duration;
        this.weaponType = options.weaponType || 'ICBM';
        this.team = options.team || 'red';
        this.mirvTargets = options.mirvTargets || null;
        this.splitProgress = options.splitProgress || 0.65;
        this.isMirvChild = Boolean(options.isMirvChild);
        this.isInterceptor = Boolean(options.isInterceptor);
        this.hasSplit = false;
        this.targetedByAbm = false;
        this.startTime = null;
        this.traceLine = null;
        this.headLine = null;
        this.threatGuideLine = null;
        this.animationFrame = null;
        this.fadeTimer = null;
        this.onImpact = null;
        this.onMirvSplit = null;
        this.destroyed = false;
    }

    sliceArc(fromFrac, toFrac) {
        const n = this.arcPoints.length - 1;
        const startIdx = Math.ceil(fromFrac * n);
        const endIdx = Math.floor(toFrac * n);
        const pts = [sampleArcPoints(this.arcPoints, fromFrac)];
        for (let i = startIdx; i <= endIdx; i++) {
            if (i > 0 && i <= n) pts.push(this.arcPoints[i]);
        }
        pts.push(sampleArcPoints(this.arcPoints, toFrac));
        return pts;
    }

    launch() {
        // 1. Continuous WOPR ballistic trace anchored to launch site
        this.traceLine = new google.maps.Polyline({
            map: this.map,
            geodesic: false,
            strokeColor: this.color,
            strokeOpacity: this.isInterceptor ? 0.45 : (this.isMirvChild ? 0.28 : 0.36),
            strokeWeight: this.isInterceptor ? 1.0 : (this.isMirvChild ? 1.0 : 1.25),
            zIndex: 200,
            path: [this.arcPoints[0], this.arcPoints[0]]
        });

        // 2. Bright leading velocity segment + compact radar warhead point (no bulky lollipop)
        const warheadSymbol = {
            path: google.maps.SymbolPath.CIRCLE,
            scale: this.isInterceptor ? 1.9 : (this.isMirvChild ? 2.1 : 2.6),
            fillColor: '#FFFFFF',
            fillOpacity: 1,
            strokeColor: this.color,
            strokeWeight: 1.2
        };

        this.headLine = new google.maps.Polyline({
            map: this.map,
            geodesic: false,
            strokeColor: this.color,
            strokeOpacity: 0.96,
            strokeWeight: this.isInterceptor ? 1.6 : (this.isMirvChild ? 1.7 : 2.2),
            zIndex: 202,
            path: [this.arcPoints[0], this.arcPoints[0]],
            icons: [{
                icon: warheadSymbol,
                offset: '100%'
            }]
        });

        this.startTime = performance.now();
        this.animate();
    }

    boostFinaleVisuals() {
        if (this.traceLine) {
            this.traceLine.setOptions({ zIndex: 999998, strokeWeight: 2.5, strokeOpacity: 0.7 });
        }
        if (this.headLine) {
            this.headLine.setOptions({ zIndex: 999999, strokeWeight: 4.5 });
        }
    }

    setColor(newColor) {
        this.color = newColor;
        if (this.traceLine) {
            this.traceLine.setOptions({ strokeColor: newColor });
        }
        if (this.headLine) {
            this.headLine.setOptions({
                strokeColor: newColor,
                icons: [{
                    icon: {
                        path: google.maps.SymbolPath.CIRCLE,
                        scale: 2.6,
                        fillColor: '#FFFFFF',
                        fillOpacity: 1,
                        strokeColor: newColor,
                        strokeWeight: 1.2
                    },
                    offset: '100%'
                }]
            });
        }
    }

    enableThreatGuide(targetCoords) {
        if (this.threatGuideLine) return;
        const guideArc = buildMercatorSafeArc(this.origin, targetCoords, 48);
        this.threatGuideLine = new google.maps.Polyline({
            map: this.map,
            geodesic: false,
            strokeColor: '#FF2222',
            strokeOpacity: 0,
            strokeWeight: 1,
            zIndex: 185,
            icons: [{
                icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.40, scale: 1.4, strokeColor: '#FF2222' },
                offset: '0',
                repeat: '12px'
            }],
            path: guideArc
        });
    }

    animate() {
        this.animationFrame = requestAnimationFrame((now) => {
            if (this.destroyed) return;

            const elapsed = Math.max(0, now - this.startTime);
            const progress = Math.min(elapsed / this.duration, 1.0);
            const headPos = sampleArcPoints(this.arcPoints, progress);

            // Check MIRV Bus Separation
            if (this.mirvTargets && !this.hasSplit && progress >= this.splitProgress) {
                this.hasSplit = true;
                if (this.onMirvSplit) {
                    this.onMirvSplit(headPos, 1.0 - progress);
                }
                this.fadeAndRemove();
                return;
            }

            const headTailFrac = Math.max(0, progress - 0.11);
            this.traceLine.setPath(this.sliceArc(0, progress));
            this.headLine.setPath(this.sliceArc(headTailFrac, progress));

            if (progress < 1.0) {
                this.animate();
            } else {
                if (this.onImpact) this.onImpact();
                this.fadeAndRemove();
            }
        });
    }

    fadeAndRemove() {
        if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
        if (this.headLine) {
            this.headLine.setMap(null);
            this.headLine = null;
        }
        if (this.threatGuideLine) {
            this.threatGuideLine.setMap(null);
            this.threatGuideLine = null;
        }
        if (!this.traceLine) return;

        const line = this.traceLine;
        let step = 0;
        this.fadeTimer = setInterval(() => {
            step++;
            if (step >= 6) {
                clearInterval(this.fadeTimer);
                line.setMap(null);
            } else {
                line.setOptions({ strokeOpacity: 0.32 * (1 - step / 6) });
            }
        }, 240);
    }

    destroy() {
        this.destroyed = true;
        this.fadeAndRemove();
    }

    remove() {
        if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
        if (this.fadeTimer) clearInterval(this.fadeTimer);
        if (this.traceLine) this.traceLine.setMap(null);
        if (this.headLine) this.headLine.setMap(null);
        if (this.threatGuideLine) this.threatGuideLine.setMap(null);
    }
}

// ============================================================================
// NUCLEAR SHOCKWAVE & KINETIC INTERCEPT DETONATION CLASS (MERCATOR-SCALED)
// ============================================================================

class Detonation {
    constructor(map, center, maxSize, color, mode = 'nuke') {
        this.map = map;
        this.center = center;
        this.maxSize = maxSize;
        this.color = color;
        this.mode = mode; // 'nuke' | 'abm_hit' | 'abm_miss' | 'finale'
        this.circle = null;
        this.shockwaveCircle = null;
        this.secondaryWaveCircle = null;
        this.epicenterCircle = null;
        this.animationFrame = null;
    }

    explode() {
        const latScale = this.mode === 'finale' ? 1.0 : mercatorLatScale(this.center.lat);
        const isAbm = (this.mode === 'abm_hit' || this.mode === 'abm_miss');
        const isFinale = (this.mode === 'finale');
        const isMajorNuke = (this.mode === 'nuke' && this.maxSize >= 260000);

        // Fireball peak radius (~24-34px glare at z=2) & supersonic shockwave reach (~52-75px ripple)
        const basePeak = isFinale
            ? 2000000
            : (this.mode === 'nuke'
                ? (isMajorNuke ? 640000 : Math.max(this.maxSize * 2.55, 450000))
                : this.maxSize);
        const fireballMax = Math.min(basePeak, isFinale ? 2000000 : 680000) * latScale;
        const shockwaveMax = fireballMax * (isMajorNuke ? 2.35 : 2.15);
        const scarRadius = Math.max(fireballMax * 0.46, 210000 * latScale);

        // 1. Primary Fireball -> Permanent Ground-Zero Blast Halo
        this.circle = new google.maps.Circle({
            map: this.map,
            strokeColor: isAbm ? this.color : '#FFFFFF',
            strokeOpacity: 1.0,
            strokeWeight: isAbm ? (this.mode === 'abm_hit' ? 1.8 : 1.1) : 2.6,
            fillColor: isAbm ? this.color : '#FFFFFF',
            fillOpacity: isAbm ? (this.mode === 'abm_hit' ? 0.24 : 0.08) : 1.0,
            center: this.center,
            radius: 0,
            clickable: false,
            zIndex: isFinale ? 999999 : (isAbm ? 215 : 235)
        });

        // 2. Propagating Supersonic Overpressure Ring + White-Hot Ground-Zero Core (Nuclear Strikes Only)
        if (!isAbm && !isFinale) {
            this.shockwaveCircle = new google.maps.Circle({
                map: this.map,
                strokeColor: '#FFFFFF',
                strokeOpacity: 0.95,
                strokeWeight: isMajorNuke ? 3.2 : 2.4,
                fillOpacity: 0,
                center: this.center,
                radius: 0,
                clickable: false,
                zIndex: 240
            });

            if (isMajorNuke) {
                this.secondaryWaveCircle = new google.maps.Circle({
                    map: this.map,
                    strokeColor: this.color,
                    strokeOpacity: 0,
                    strokeWeight: 2.2,
                    fillOpacity: 0,
                    center: this.center,
                    radius: 0,
                    clickable: false,
                    zIndex: 239
                });
            }

            this.epicenterCircle = new google.maps.Circle({
                map: this.map,
                strokeColor: this.color,
                strokeOpacity: 0.95,
                strokeWeight: 1.2,
                fillColor: '#FFFFFF',
                fillOpacity: 0.92,
                center: this.center,
                radius: scarRadius * 0.24,
                clickable: false,
                zIndex: 175
            });
        }

        const startTime = performance.now();

        const animate = (now) => {
            const elapsed = Math.max(0, now - startTime);

            if (isFinale) {
                const p = Math.min(elapsed / 650, 1);
                this.circle.setRadius(fireballMax * Math.pow(p, 0.5));
                if (p < 1) {
                    this.animationFrame = requestAnimationFrame(animate);
                }
                return;
            }

            if (isAbm) {
                const totalAbmMs = this.mode === 'abm_hit' ? 1050 : 750;
                if (elapsed < 260) {
                    const p = elapsed / 260;
                    this.circle.setRadius(fireballMax * Math.pow(p, 0.55));
                } else if (elapsed < totalAbmMs) {
                    const fadeP = Math.max(0, 1 - ((elapsed - 260) / (totalAbmMs - 260)));
                    this.circle.setRadius(fireballMax * (1 + 0.18 * (1 - fadeP)));
                    this.circle.setOptions({
                        fillOpacity: (this.mode === 'abm_hit' ? 0.22 : 0.07) * fadeP,
                        strokeOpacity: 0.9 * fadeP
                    });
                } else {
                    this.remove();
                    return;
                }
                this.animationFrame = requestAnimationFrame(animate);
                return;
            }

            // Animate Expanding Supersonic Shockwave Rings (0 -> 2,200ms)
            const shockDuration = isMajorNuke ? 2600 : 2100;
            if (this.shockwaveCircle) {
                if (elapsed < shockDuration) {
                    const sp = elapsed / shockDuration;
                    const sRad = shockwaveMax * Math.pow(sp, 0.58);
                    const sOp = Math.max(0, 0.95 * Math.pow(1 - sp, 1.35));
                    this.shockwaveCircle.setRadius(sRad);
                    this.shockwaveCircle.setOptions({
                        strokeColor: sp < 0.25 ? '#FFFFFF' : this.color,
                        strokeOpacity: sOp,
                        strokeWeight: Math.max(0.8, (isMajorNuke ? 3.2 : 2.4) * (1 - sp * 0.65))
                    });
                } else {
                    this.shockwaveCircle.setMap(null);
                    this.shockwaveCircle = null;
                }
            }

            if (this.secondaryWaveCircle) {
                if (elapsed > 280 && elapsed < shockDuration + 350) {
                    const sp2 = (elapsed - 280) / shockDuration;
                    this.secondaryWaveCircle.setRadius(shockwaveMax * 0.88 * Math.pow(sp2, 0.62));
                    this.secondaryWaveCircle.setOptions({
                        strokeOpacity: Math.max(0, 0.80 * (1 - sp2))
                    });
                } else if (elapsed >= shockDuration + 350) {
                    this.secondaryWaveCircle.setMap(null);
                    this.secondaryWaveCircle = null;
                }
            }

            // Animate Thermonuclear Bhangmeter Double-Flash Fireball -> Glowing Blast Zone (0 -> 2,400ms)
            if (elapsed < 150) {
                // 1st thermal pulse: blinding white snap
                const p = elapsed / 150;
                this.circle.setRadius(fireballMax * 0.78 * Math.pow(p, 0.45));
                this.circle.setOptions({
                    fillColor: '#FFFFFF',
                    fillOpacity: 1.0,
                    strokeColor: '#FFFFCC'
                });
                this.animationFrame = requestAnimationFrame(animate);
            } else if (elapsed < 250) {
                // Brief hydrodynamic minimum dip before second thermal maximum
                this.circle.setRadius(fireballMax * 0.80);
                this.circle.setOptions({
                    fillColor: '#FFEEAA',
                    fillOpacity: 0.62,
                    strokeColor: this.color
                });
                this.animationFrame = requestAnimationFrame(animate);
            } else if (elapsed < 720) {
                // 2nd thermal pulse: massive full-yield incandescent fireball bloom
                const p2 = (elapsed - 250) / 470;
                const rad = fireballMax * (0.80 + 0.20 * Math.sin(p2 * Math.PI * 0.5));
                this.circle.setRadius(rad);
                this.circle.setOptions({
                    fillColor: p2 < 0.38 ? '#FFFFFF' : this.color,
                    fillOpacity: 0.94 - 0.16 * p2,
                    strokeColor: '#FFFFFF',
                    strokeWeight: 2.4
                });
                this.animationFrame = requestAnimationFrame(animate);
            } else if (elapsed < 2450) {
                // Fireball cools & settles into glowing ground-zero crater halo
                const settleP = (elapsed - 720) / 1730;
                const currRadius = fireballMax - (fireballMax - scarRadius) * Math.pow(settleP, 0.65);
                const currFillOp = 0.78 - (0.78 - 0.36) * settleP;
                this.circle.setRadius(currRadius);
                this.circle.setOptions({
                    fillColor: this.color,
                    fillOpacity: currFillOp,
                    strokeColor: this.color,
                    strokeOpacity: 0.94,
                    strokeWeight: 1.7,
                    zIndex: 170
                });
                this.animationFrame = requestAnimationFrame(animate);
            } else {
                if (this.shockwaveCircle) {
                    this.shockwaveCircle.setMap(null);
                    this.shockwaveCircle = null;
                }
                if (this.secondaryWaveCircle) {
                    this.secondaryWaveCircle.setMap(null);
                    this.secondaryWaveCircle = null;
                }
                this.circle.setRadius(scarRadius);
                this.circle.setOptions({
                    fillColor: this.color,
                    fillOpacity: 0.36,
                    strokeColor: this.color,
                    strokeOpacity: 0.92,
                    strokeWeight: 1.6,
                    zIndex: 170
                });
            }
        };

        this.animationFrame = requestAnimationFrame(animate);
    }

    remove() {
        if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
        if (this.circle) this.circle.setMap(null);
        if (this.shockwaveCircle) this.shockwaveCircle.setMap(null);
        if (this.secondaryWaveCircle) this.secondaryWaveCircle.setMap(null);
        if (this.epicenterCircle) this.epicenterCircle.setMap(null);
    }
}

function updateDefcon(level) {
    const el = document.getElementById('defcon-display');
    if (!el) return;

    el.textContent = `DEFCON ${level}`;
    el.className = '';
    el.classList.add(`defcon-${level}`);
}

function exitWarGamesMode() {
    if (!isWarGamesMode) return;
    isWarGamesMode = false;

    if (scenarioManager) scenarioManager.stop();
    stopZuluClock();

    if (map) {
        map.setOptions({
            styles: null,
            mapTypeId: 'hybrid',
            disableDefaultUI: false,
            zoomControl: true,
            streetViewControl: false,
            mapTypeControl: false
        });
        if (savedPreWoprView) {
            if (savedPreWoprView.center) map.setCenter(savedPreWoprView.center);
            if (typeof savedPreWoprView.zoom === 'number') map.setZoom(savedPreWoprView.zoom);
            savedPreWoprView = null;
        }
    }

    // Restore UI flex/block layout cleanly
    const predPanel = document.getElementById('prediction-panel');
    if (predPanel) predPanel.style.display = 'flex';
    const controlsEl = document.getElementById('controls');
    if (controlsEl) controlsEl.style.display = '';
    const legendsEl = document.getElementById('legends-container');
    if (legendsEl) legendsEl.style.display = 'flex';

    const branding = document.getElementById('branding');
    if (branding) {
        branding.textContent = 'Satellite Tracker';
        branding.style.display = 'block';
    }

    if (satellites) {
        satellites.forEach(sat => {
            if (!sat.enabled) return;
            if (sat.marker) sat.marker.setMap(map);
            if (sat.pastPath) sat.pastPath.setMap(map);
            if (sat.futurePath) sat.futurePath.setMap(map);
            if (sat.cones) sat.cones.forEach(cone => cone.setMap(map));
        });
    }

    try {
        if (typeof citiesDataLayer !== 'undefined' && citiesDataLayer) {
            citiesDataLayer.setMap(null);
        }
        if (typeof targetsDataLayer !== 'undefined' && targetsDataLayer) {
            targetsDataLayer.setMap(null);
        }
    } catch (e) { console.warn("Cleanup WOPR layers warning", e); }

    if (map && map.data) {
        const featuresToRemove = [];
        map.data.forEach(function (feature) {
            featuresToRemove.push(feature);
        });
        featuresToRemove.forEach(function (feature) {
            map.data.remove(feature);
        });
        map.data.setStyle(null);
    }

    // Only restore weather/solar layers whose checkboxes are currently checked
    if (map.overlayMapTypes) {
        const snowToggle = document.getElementById('toggleSnow');
        if (snowCoverLayer && snowToggle && snowToggle.checked) {
            map.overlayMapTypes.push(snowCoverLayer);
        }
        const cloudToggle = document.getElementById('toggleCloud');
        if (cloudCoverLayer && cloudToggle && cloudToggle.checked) {
            map.overlayMapTypes.push(cloudCoverLayer);
        }
    }
    const solarToggle = document.getElementById('toggleSolar');
    if (solarToggle && solarToggle.checked) {
        if (solarAngleLayer) solarAngleLayer.setMap(map);
        if (marginalSolarLayer) marginalSolarLayer.setMap(map);
    }
    if (nightLayer) nightLayer.setMap(map);

    document.body.classList.remove('wopr-mode', 'wopr-simulation');
    if (typeof updatePositions === 'function') {
        updatePositions();
    }
}

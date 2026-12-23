const express = require("express");
const router = express.Router();
const Hospital = require("../models/Hospital");

// 📏 Distance calculator (Haversine)
function getDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;

  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}


// ===== OpenStreetMap hospital lookup (Overpass first, Nominatim backup) =====
const OSM_HEADERS = { "User-Agent": "MedicareEmergencyApp/1.0 (final-year college project)" };
const osmCache = new Map(); // remembers results for 10 minutes
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function toHospital(name, lat, lon, tags, userLat, userLon) {
  return {
    id: `osm-${lat}-${lon}`,
    name: name || "Unnamed hospital",
    address: tags.address || "",
    city: tags.city || "",
    latitude: lat,
    longitude: lon,
    phone: tags.phone || null,
    bloodGroups: [],
    ambulanceAvailable: null,
    ambulanceNumber: null,
    doctorsAvailable: null,
    availabilityKnown: false,
    source: "osm",
    distance: Number(getDistanceKm(userLat, userLon, lat, lon).toFixed(2)),
  };
}

// 1) Overpass: tries the main server up to 3 times (it is often busy)
async function fromOverpass(lat, lon, radiusM) {
  const query = `[out:json][timeout:25];(
    nwr["amenity"="hospital"](around:${radiusM},${lat},${lon});
    nwr["amenity"="clinic"](around:${radiusM},${lat},${lon});
    nwr["healthcare"="hospital"](around:${radiusM},${lat},${lon});
  );out center 60;`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { ...OSM_HEADERS, "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(20000),
      });
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !type.includes("json")) throw new Error(`Overpass HTTP ${res.status}`);
      const data = await res.json();
      return (data.elements || [])
        .map((el) => {
          const t = el.tags || {};
          const eLat = el.lat ?? el.center?.lat;
          const eLon = el.lon ?? el.center?.lon;
          if (eLat == null || !t.name) return null;
          return toHospital(t.name, eLat, eLon, {
            address: [t["addr:street"], t["addr:suburb"]].filter(Boolean).join(", "),
            city: t["addr:city"] || "",
            phone: t.phone || t["contact:phone"] || null,
          }, lat, lon);
        })
        .filter(Boolean);
    } catch (err) {
      console.warn(`⚠️ Overpass attempt ${attempt} failed:`, err.message);
      if (attempt < 3) await sleep(attempt * 2000); // wait 2s, then 4s
    }
  }
  return [];
}

// 2) Nominatim backup: works when Overpass is busy
async function fromNominatim(lat, lon, radiusKm) {
  const d = radiusKm / 111; // km -> degrees (approx.)
  const viewbox = `${lon - d},${lat + d},${lon + d},${lat - d}`;
  const results = [];
  for (const amenity of ["hospital", "clinic"]) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?amenity=${amenity}` +
        `&format=jsonv2&addressdetails=1&limit=40&bounded=1&countrycodes=in&viewbox=${viewbox}`;
      const res = await fetch(url, { headers: OSM_HEADERS, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
      const list = await res.json();
      for (const p of list) {
        const a = p.address || {};
        results.push(toHospital(p.name, Number(p.lat), Number(p.lon), {
          address: [a.road, a.suburb || a.neighbourhood].filter(Boolean).join(", "),
          city: a.city || a.town || a.village || "",
        }, lat, lon));
      }
    } catch (err) {
      console.warn(`⚠️ Nominatim (${amenity}) failed:`, err.message);
    }
    await sleep(1100); // Nominatim allows 1 request per second
  }
  return results;
}

async function fetchOsmHospitals(latitude, longitude, radiusKm = 10) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = osmCache.get(key);
  if (cached && Date.now() - cached.time < 10 * 60 * 1000) return cached.data;

  let list = await fromOverpass(lat, lon, radiusKm * 1000);
  if (list.length === 0) {
    console.warn("⚠️ Overpass gave nothing, trying Nominatim");
    list = await fromNominatim(lat, lon, radiusKm);
  }

  // remove duplicates, keep only within radius, nearest first, max 15
  const seen = new Set();
  const final = list
    .filter((h) => {
      const k = h.name.toLowerCase().trim();
      if (seen.has(k)) return false;
      seen.add(k);
      return h.distance <= radiusKm;
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 15);

  console.log(`🏥 OSM hospitals found: ${final.length}`);
  if (final.length) osmCache.set(key, { time: Date.now(), data: final });
  return final;
}
// ===== end of OpenStreetMap lookup =====




// Get all hospitals
router.get("/", async (req, res) => {
  try {
    const hospitals = await Hospital.find();
    res.json(hospitals);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// module.exports = router;



// 🚨 Emergency Hospital Search
// 🚨 Emergency Hospital Search
router.post("/search", async (req, res) => {
  try {
    const { latitude, longitude, bloodGroup } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ message: "Location required" });
    }

    // 🔹 1. Hospitals registered in your portal (MongoDB)
    const hospitals = await Hospital.find().lean();

    let results = hospitals.map((h) => ({
      id: h._id,
      name: h.name,
      address: h.address,
      city: h.city,
      latitude: h.latitude,
      longitude: h.longitude,
      bloodGroups: h.bloodGroups || [],
      ambulanceAvailable: !!h.ambulanceAvailable,
      ambulanceNumber: h.ambulanceNumber || null,
      doctorsAvailable: h.doctorsAvailable ?? 0,
      availabilityKnown: true,
      source: "database",
      distance: Number(
        getDistanceKm(latitude, longitude, h.latitude, h.longitude).toFixed(2)
      ),
    }));

    if (bloodGroup) {
      results = results.filter((h) => h.bloodGroups.includes(bloodGroup));
    }

    const nearbyDb = results
      .filter((h) => h.distance <= 10)
      .sort((a, b) => a.distance - b.distance);

    // 🔹 2. Portal hospitals nearby → show them
    if (nearbyDb.length > 0) {
      return res.json(nearbyDb);
    }

    // 🔹 3. Otherwise → real hospitals from OpenStreetMap
    const osmHospitals = await fetchOsmHospitals(latitude, longitude, 10);
    return res.json(osmHospitals);
  } catch (err) {
    console.error("🔥 Hospital search error:", err);
    res.status(500).json({ message: "Server error" });
  }
});


module.exports = router;

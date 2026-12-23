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


// 🌍 Real hospitals + clinics near a location from OpenStreetMap (free, no API key)
const OVERPASS_SERVERS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

async function fetchOsmHospitals(lat, lon, radiusKm) {
  const r = Math.round(radiusKm * 1000);
  const query = `[out:json][timeout:25];(
    nwr["amenity"="hospital"](around:${r},${lat},${lon});
    nwr["amenity"="clinic"](around:${r},${lat},${lon});
    nwr["healthcare"="hospital"](around:${r},${lat},${lon});
  );out center tags;`;

  let json = null;
  for (const server of OVERPASS_SERVERS) {
    try {
      const response = await fetch(server, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "MediCare-Emergency-Project/1.0",
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(20000),
      });
      const text = await response.text();
      if (!response.ok || !text.trim().startsWith("{")) {
        console.error(`🌍 ${server} failed (${response.status})`);
        continue; // try the next server
      }
      json = JSON.parse(text);
      break;
    } catch (e) {
      console.error(`🌍 ${server} error:`, e.message);
    }
  }
  if (!json) throw new Error("All OpenStreetMap servers failed");

  const seen = new Set();
  return (json.elements || [])
    .map((el) => {
      const hLat = el.lat ?? el.center?.lat;
      const hLon = el.lon ?? el.center?.lon;
      if (hLat === undefined || hLon === undefined) return null;
      const t = el.tags || {};
      const key = `${el.type}-${el.id}`;
      if (seen.has(key)) return null;
      seen.add(key);
      return {
        id: `osm-${key}`,
        name: t.name || "Unnamed hospital",
        type: t.amenity === "clinic" ? "Clinic" : "Hospital",
        address:
          [t["addr:housenumber"], t["addr:street"], t["addr:suburb"]].filter(Boolean).join(", ") ||
          "Address not listed",
        city: t["addr:city"] || "",
        latitude: hLat,
        longitude: hLon,
        bloodGroups: [],
        ambulanceAvailable: false,
        ambulanceNumber: null,
        phone: t.phone || t["contact:phone"] || null,
        doctorsAvailable: null,
        distance: Number(getDistanceKm(lat, lon, hLat, hLon).toFixed(2)),
        source: "openstreetmap",
        availabilityKnown: false,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance);
}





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
router.post("/search", async (req, res) => {
  try {
    const { latitude, longitude, bloodGroup } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ message: "Location required" });
    }

    // 🔹 Fetch all hospitals
    const hospitals = await Hospital.find().lean();

    // 🔹 Attach distance + required fields
    let results = hospitals.map((h) => {
      const distance = getDistanceKm(
        latitude,
        longitude,
        h.latitude,
        h.longitude
      );

      return {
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
        distance: Number(distance.toFixed(2)),
      };
    });

    // 🔹 Blood group filter (optional)
    if (bloodGroup) {
      results = results.filter((h) =>
        Array.isArray(h.bloodGroups) &&
        h.bloodGroups.includes(bloodGroup)
      );
    }

        // 🔹 Skip hospitals with missing coordinates
    results = results.filter((h) => !Number.isNaN(h.distance));

    // 🔹 Sort by nearest first
    results.sort((a, b) => a.distance - b.distance);

    // 🔹 1st choice: our database (has doctors / ambulance / blood data)
    const nearby = results.filter((h) => h.distance <= 15);
    if (nearby.length > 0) {
      return res.json(nearby.map((h) => ({ ...h, source: "database", availabilityKnown: true })));
    }

    // 🔹 2nd choice: real hospitals near the user from OpenStreetMap
    try {
      const osmHospitals = await fetchOsmHospitals(Number(latitude), Number(longitude), 10);
      if (osmHospitals.length > 0) return res.json(osmHospitals.slice(0, 15));
    } catch (osmErr) {
      console.error("🌍 OpenStreetMap lookup failed:", osmErr.message);
    }

    // 🔹 Last fallback: nearest hospitals from our database
    res.json(results.slice(0, 5).map((h) => ({ ...h, source: "database", availabilityKnown: true })));

  } catch (err) {
    console.error("🔥 Hospital search error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;

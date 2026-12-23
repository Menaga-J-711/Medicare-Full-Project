// routes/bloodbank.js — Nearby blood banks from data.gov.in (Govt Blood Bank Directory)
const express = require("express");
const router = express.Router();

const RESOURCE_ID = "fced6df9-a360-4e08-8ca0-f283fc74ce15";
const LIVE_STOCK_URL = "https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/stockAvailability.cnt";
const CACHE_HOURS = 24;
const cache = {}; // { "Tamil Nadu": { time, records } }

// 📏 Distance calculator (Haversine)
function getDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// "NA", "", "0" → null
const clean = (v) => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  return s === "" || s.toUpperCase() === "NA" ? null : s;
};
const norm = (s) => (s || "").toLowerCase().replace(/district/g, "").replace(/\s+/g, " ").trim();

// 🗺️ Find state + district from coordinates (OpenStreetMap Nominatim)
async function reverseGeocode(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1`;
    const r = await fetch(url, {
      headers: { "User-Agent": "MediCare-Emergency-Project/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return {};
    const a = (await r.json()).address || {};
    return {
      state: a.state || null,
      district: a.state_district || a.county || null,
      city: a.city || a.town || a.village || null,
    };
  } catch {
    return {};
  }
}

// 🩸 All blood banks of one state (cached for 24 hours)
async function getStateBloodBanks(state) {
  const c = cache[state];
  if (c && Date.now() - c.time < CACHE_HOURS * 3600 * 1000) return c.records;

  const key = process.env.DATA_GOV_API_KEY;
  if (!key) throw new Error("DATA_GOV_API_KEY is not set");

  const records = [];
  let offset = 0;
  for (let page = 0; page < 100; page++) {
    const url =
      `https://api.data.gov.in/resource/${RESOURCE_ID}?api-key=${key}&format=json` +
      `&limit=100&offset=${offset}&filters%5B_state%5D=${encodeURIComponent(state)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const data = await r.json();
    if (!r.ok || !Array.isArray(data.records)) {
      throw new Error(data.error || data.message || `data.gov.in error ${r.status}`);
    }
    records.push(...data.records);
    offset += data.records.length;
    if (data.records.length === 0 || offset >= Number(data.total || 0)) break;
  }

  cache[state] = { time: Date.now(), records };
  return records;
}

// 🚨 POST /api/bloodbanks/nearby  { latitude, longitude }
router.post("/nearby", async (req, res) => {
  try {
    const lat = Number(req.body.latitude);
    const lon = Number(req.body.longitude);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      return res.status(400).json({ message: "Location required" });
    }

    const place = await reverseGeocode(lat, lon);
    const state = place.state || "Tamil Nadu";
    const userDistrict = norm(place.district);
    const userCity = norm(place.city);

    const records = await getStateBloodBanks(state);

    const list = records
      .map((r) => {
        const bLat = parseFloat(r._latitude);
        const bLon = parseFloat(r._longitude);
        const hasCoords = !Number.isNaN(bLat) && !Number.isNaN(bLon) && bLat !== 0 && bLon !== 0;
        const distance = hasCoords ? Number(getDistanceKm(lat, lon, bLat, bLon).toFixed(2)) : null;
        const sameDistrict =
          (userDistrict && norm(r._district) === userDistrict) ||
          (userCity && norm(r._city) === userCity);
        const phoneRaw = clean(r._contact_no) || clean(r._mobile) || clean(r._helpline);

        return {
          id: `bb-${r.sr_no}`,
          name: clean(r._blood_bank_name) || "Blood Bank",
          category: clean(r._category),
          address: [clean(r._address), clean(r._city), clean(r.pincode)].filter(Boolean).join(", "),
          district: clean(r._district),
          phone: phoneRaw ? phoneRaw.split(",")[0].trim() : null,
          email: clean(r._email),
          componentsAvailable: clean(r._blood_component_available),
          serviceTime: clean(r._service_time),
          latitude: hasCoords ? bLat : null,
          longitude: hasCoords ? bLon : null,
          distance,
          sameDistrict: !!sameDistrict,
          source: "data.gov.in",
        };
      })
      .filter((b) => (b.distance !== null && b.distance <= 50) || (b.distance === null && b.sameDistrict))
      .sort((a, b) => {
        if (a.distance === null) return 1;
        if (b.distance === null) return -1;
        return a.distance - b.distance;
      })
      .slice(0, 20);

    res.json({
      state,
      district: place.district || null,
      liveStockUrl: LIVE_STOCK_URL,
      bloodBanks: list,
    });
  } catch (err) {
    console.error("🩸 Blood bank search error:", err.message);
    res.status(500).json({ message: "Could not load blood banks", bloodBanks: [] });
  }
});

module.exports = router;

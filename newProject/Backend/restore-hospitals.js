// backend/restore-hospitals.js
// Re-creates the deleted hospitals using the SAME _ids your 40 doctors already point to,
// so every doctor is linked again without touching the doctors collection.
//   node restore-hospitals.js          → preview only (changes nothing)
//   node restore-hospitals.js --apply  → writes the hospitals to Atlas
require("dotenv").config();
const mongoose = require("mongoose");

const MONGO = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.MONGO_URL;
const APPLY = process.argv.includes("--apply");

// Real hospitals per city. latitude/longitude are approximate (town area) — fine-tune later in Atlas.
const HOSPITALS = {
  sivakasi: [
    { name: "Government Hospital, Sivakasi",      latitude: 9.4562, longitude: 77.8045 },
    { name: "Sruthi Hospital",                    latitude: 9.4521, longitude: 77.7990 },
    { name: "Mathi Integrated Health Centre",     latitude: 9.4470, longitude: 77.8102 },
  ],
  rajapalayam: [
    { name: "Government Hospital, Rajapalayam",   latitude: 9.4489, longitude: 77.5468 },
    { name: "Alagappa Hospital",                  latitude: 9.4531, longitude: 77.5542 },
    { name: "Chitra Hospital",                    latitude: 9.4574, longitude: 77.5601 },
  ],
  kovilpatti: [
    { name: "Government Head Hospital, Kovilpatti", latitude: 9.1762, longitude: 77.8725 },
    { name: "Srinivasa Hospital",                 latitude: 9.1731, longitude: 77.8689 },
    { name: "Kamala Hospital",                    latitude: 9.1709, longitude: 77.8662 },
  ],
};
const CITY_LABEL = { sivakasi: "Sivakasi", rajapalayam: "Rajapalayam", kovilpatti: "Kovilpatti" };
const BLOOD = [
  ["A+", "B+", "O+", "AB+"], ["A+", "A-", "B+", "O+", "O-"], ["B+", "B-", "O+", "AB+", "AB-"],
];

async function run() {
  if (!MONGO) throw new Error("No MONGO_URI found in .env");
  await mongoose.connect(MONGO);
  const db = mongoose.connection;
  const hospitalsCol = db.collection("hospitals");
  const doctorsCol = db.collection("doctors");

  // 1. Which hospital _ids do the doctors point to, and which of those are missing?
  const linkedIds = (await doctorsCol.distinct("hospital")).filter(Boolean);
  const existing = new Set((await hospitalsCol.find({}, { projection: { _id: 1 } }).toArray())
    .map(h => h._id.toString()));
  const missing = linkedIds.map(id => id.toString()).filter(id => !existing.has(id)).sort();

  if (missing.length === 0) {
    console.log("✅ Every doctor already has a hospital. Nothing to do.");
    return mongoose.disconnect();
  }

  // 2. Guess each missing hospital's city from its doctors' emails/names.
  const pool = JSON.parse(JSON.stringify(HOSPITALS));
  const plan = [];
  for (const id of missing) {
    const docs = await doctorsCol.find({ hospital: new mongoose.Types.ObjectId(id) },
      { projection: { name: 1, email: 1, doctorId: 1 } }).toArray();
    const text = docs.map(d => `${d.email || ""} ${d.name || ""}`).join(" ").toLowerCase();
    let city = Object.keys(pool).find(c => text.includes(c) && pool[c].length > 0);
    if (!city) city = Object.keys(pool).find(c => pool[c].length > 0);
    const pick = city ? pool[city].shift() : { name: `Hospital ${plan.length + 1}`, latitude: null, longitude: null };
    plan.push({ id, city: city ? CITY_LABEL[city] : "Unknown", ...pick, docs });
  }

  // 3. Show the plan.
  console.log(`\nFound ${missing.length} missing hospital(s) linked to your doctors:\n`);
  plan.forEach((p, i) => {
    console.log(`${i + 1}. ${p.name} (${p.city})  _id: ${p.id}`);
    p.docs.forEach(d => console.log(`      - ${d.doctorId}  ${d.name}  ${d.email}`));
  });

  if (!APPLY) {
    console.log("\n👀 Preview only — nothing was saved.");
    console.log("   Check the doctors under each hospital look right, then run:");
    console.log("   node restore-hospitals.js --apply\n");
    return mongoose.disconnect();
  }

  // 4. Insert them with the same _ids (never overwrites an existing hospital).
  const now = new Date();
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i];
    await hospitalsCol.updateOne(
      { _id: new mongoose.Types.ObjectId(p.id) },
      { $setOnInsert: { name: p.name, city: p.city, latitude: p.latitude, longitude: p.longitude,
                        bloodGroups: BLOOD[i % BLOOD.length], createdAt: now, updatedAt: now } },
      { upsert: true }
    );
  }
  console.log(`\n✅ Restored ${plan.length} hospital(s). Refresh the hospitals collection in Atlas.\n`);
  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error("❌ Failed:", err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

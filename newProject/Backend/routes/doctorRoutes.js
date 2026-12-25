const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const router = express.Router();
const Doctor = require("../models/Doctor");

// POST /api/doctors/login  → body: { doctorId, email, password }
router.post("/login", async (req, res) => {
  try {
    const { doctorId, email, password } = req.body || {};
    if (!doctorId || !email || !password) {
      return res.status(400).json({ message: "Please fill Doctor ID, email and password" });
    }

    const doctor = await Doctor.findOne({ doctorId: doctorId.trim().toUpperCase() }).lean();
    if (!doctor || (doctor.email || "").trim().toLowerCase() !== email.trim().toLowerCase()) {
      return res.status(401).json({ message: "Invalid Doctor ID, email or password" });
    }

    const saved = (doctor.password || "").trim();
    let ok = false;
    if (saved.startsWith("$2")) {
      ok = await bcrypt.compare(password, saved);          // already hashed
    } else {
      ok = password === saved;                             // old plain-text password
      if (ok) {                                            // hash it now, so it is safe from next time
        const hashed = await bcrypt.hash(password, 10);
        await Doctor.updateOne({ _id: doctor._id }, { $set: { password: hashed } });
      }
    }
    if (!ok) {
      return res.status(401).json({ message: "Invalid Doctor ID, email or password" });
    }

    const token = jwt.sign(
      { userId: doctor._id, role: "doctor", hospitalId: doctor.hospital },
      process.env.JWT_SECRET || "devsecret",
      { expiresIn: "1d" }
    );

    res.json({
      success: true,
      token,
      role: "doctor",
      doctor: {
        id: doctor._id,
        doctorId: doctor.doctorId,
        name: doctor.name,
        email: doctor.email,
        specialization: doctor.specialization,
        hospitalId: doctor.hospital,
      },
    });
  } catch (err) {
    console.error("DOCTOR LOGIN ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// Get doctors by hospital ID
router.get("/hospital/:hospitalId", async (req, res) => {
  try {
    const doctors = await Doctor.find({
      hospital: req.params.hospitalId
    });

    res.json(doctors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const Admin = require("../models/Admin");
const Doctor = require("../models/Doctor");
const Hospital = require("../models/Hospital");
// const bcrypt = require("bcryptjs");
const PatientUser = require("../models/PatientUser");


const router = express.Router();

router.post("/login", async (req, res) => {
  try {
    const { email, password, role, hospitalId } = req.body;

    if (!email || !password || !role || !hospitalId) {
      return res.status(400).json({ msg: "Missing fields" });
    }

    // Validate hospital exists
    const hospital = await Hospital.findById(hospitalId);
    if (!hospital) {
      return res.status(404).json({ msg: "Hospital not found" });
    }

     let user;

    if (role === "admin") {
      // Find by email, then compare hospital as text (works if Atlas saved it as String or ObjectId)
      user = await Admin.findOne({ email: email.trim().toLowerCase() }).lean();
    } else if (role === "doctor") {
      user = await Doctor.findOne({ email: email.trim().toLowerCase() }).lean();
    } else {
      return res.status(400).json({ msg: "Invalid role", message: "Invalid role" });
    }

    if (!user || String(user.hospital) !== String(hospitalId)) {
      return res.status(401).json({ msg: "Invalid credentials", message: "Invalid email, password or hospital" });
    }

    const isMatch = await bcrypt.compare(password, (user.password || "").trim());
    if (!isMatch) {
      return res.status(401).json({ msg: "Invalid credentials", message: "Invalid email, password or hospital" });
    }


    const token = jwt.sign(
      {
        userId: user._id,
        role,
        hospitalId
      },
      process.env.JWT_SECRET || "devsecret",
      { expiresIn: "1d" }
    );

    res.json({
      success: true,
      token,
      role,
      hospitalId,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });

  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});


// POST /api/auth/user-signup
router.post("/user-signup", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ message: "Please fill all fields" });

    const exists = await PatientUser.findOne({ email: email.toLowerCase() });
    if (exists) return res.status(409).json({ message: "Email already registered. Please login." });

    const hashed = await bcrypt.hash(password, 10);
    const user = await PatientUser.create({ name, email, password: hashed });

    res.status(201).json({ message: "Account created", user: { name: user.name, email: user.email } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/auth/user-login
router.post("/user-login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await PatientUser.findOne({ email: email.toLowerCase() });
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ message: "Invalid email or password" });

    res.json({ message: "Login successful", user: { name: user.name, email: user.email } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
const mongoose = require("mongoose");

const PatientUserSchema = new mongoose.Schema(
  {
    name:     { type: String, required: true, trim: true },
    email:    { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true }, // hashed with bcrypt
  },
  { timestamps: true }
);

module.exports = mongoose.model("PatientUser", PatientUserSchema, "patientusers");

// BloodBankList.js — Nearby blood banks section
import React from "react";
import { motion } from "framer-motion";
import "./BloodBankList.css";

const LIVE_STOCK_URL = "https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/stockAvailability.cnt";

const BloodBankList = ({ bloodBanks = [], loading = false }) => {
  if (loading) return <p className="bb-empty">🩸 Finding nearby blood banks…</p>;
  if (!bloodBanks.length) return <p className="bb-empty">🩸 No blood banks found nearby in the government directory.</p>;

  return (
    <div className="bb-section">
      <h3 className="bb-title">🩸 Nearby Blood Banks</h3>
      <p className="bb-note">Source: Govt. Blood Bank Directory (data.gov.in). Check live stock before you go.</p>

      {bloodBanks.map((b, i) => {
        const directions = b.latitude
          ? `https://www.google.com/maps/dir/?api=1&destination=${b.latitude},${b.longitude}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name} ${b.address}`)}`;
        return (
          <motion.div
            key={b.id}
            className="bb-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: i * 0.06 }}
          >
            <div className="bb-head">
              <strong>{b.name}</strong>
              <span className="bb-distance">
                {b.distance !== null ? `${b.distance} km` : `In ${b.district || "your district"}`}
              </span>
            </div>
            {b.category && <span className="bb-tag">{b.category}</span>}
            {b.address && <p className="bb-address">📍 {b.address}</p>}
            {b.serviceTime && <p className="bb-address">🕒 {b.serviceTime}</p>}

            <div className="bb-actions">
              {b.phone && (
                <a className="bb-btn" href={`tel:${b.phone.replace(/[^0-9+]/g, "")}`}>📞 Call</a>
              )}
              <a className="bb-btn" href={directions} target="_blank" rel="noreferrer">🧭 Directions</a>
              <a className="bb-btn bb-btn-red" href={LIVE_STOCK_URL} target="_blank" rel="noreferrer">🩸 Check live stock</a>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};

export default BloodBankList;

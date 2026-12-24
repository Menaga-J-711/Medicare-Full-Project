// UserLogin.js — Login / Sign Up toggle for patients
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";

const API = "https://medicare-full-project.onrender.com/api/auth";

const fadeUp = {
  hidden:  { opacity: 0, y: 18 },
  visible: (i=0) => ({ opacity:1, y:0, transition:{ duration:0.45, delay:i*0.08, ease:[0.22,1,0.36,1] } }),
};
const stagger = { hidden:{}, visible:{ transition:{ staggerChildren:0.08 } } };

const UserLogin = () => {
  const navigate = useNavigate();
  const [mode,     setMode]     = useState("login"); // "login" | "signup"
  const [name,     setName]     = useState("");
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [loading,  setLoading]  = useState(false);

  const isSignup = mode === "signup";

  const handleSubmit = async () => {
    if (!email || !password || (isSignup && !name)) return alert("Please fill all fields");
    if (isSignup && password.length < 6) return alert("Password must be at least 6 characters");

    setLoading(true);
    try {
      const res = await fetch(`${API}/${isSignup ? "user-signup" : "user-login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isSignup ? { name, email, password } : { email, password }),
      });
      const data = await res.json();
      if (!res.ok) { alert(data.message); return; }

      localStorage.setItem("medicareUser", JSON.stringify(data.user)); // name + email only
      navigate("/");
    } catch { alert("Server error"); }
    finally  { setLoading(false); }
  };

  return (
    <motion.div className="login-section" variants={stagger} initial="hidden" animate="visible">
      <motion.div className="section-badge user-badge" variants={fadeUp} custom={0}>
        👤 Patient Portal
      </motion.div>
      <motion.h2 variants={fadeUp} custom={1}>{isSignup ? "User Sign Up" : "User Login"}</motion.h2>
      <motion.p className="sub-text" variants={fadeUp} custom={2}>
        {isSignup ? "Create your account in seconds" : "Access your appointments & queue status"}
      </motion.p>

      {/* Mode toggle — reuses your Doctor/Admin toggle styles */}
      <motion.div className="role-toggle" variants={fadeUp} custom={3}>
        <button className={`role-toggle-btn ${!isSignup ? "active-user" : ""}`} onClick={() => setMode("login")}>
          🔐 Login
        </button>
        <button className={`role-toggle-btn ${isSignup ? "active-user" : ""}`} onClick={() => setMode("signup")}>
          📝 Sign Up
        </button>
      </motion.div>

      <AnimatePresence>
        {isSignup && (
          <motion.div key="name" className="form-group"
            initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }}
            exit={{ opacity:0, y:-10 }} transition={{ duration:0.25 }}
          >
            <label className="form-label">Full Name</label>
            <input className="login-input" type="text" placeholder="Your name"
              value={name} onChange={e => setName(e.target.value)} />
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div className="form-group" variants={fadeUp} custom={4}>
        <label className="form-label">Email Address</label>
        <input className="login-input" type="email" placeholder="patient@email.com"
          value={email} onChange={e => setEmail(e.target.value)} />
      </motion.div>

      <motion.div className="form-group" variants={fadeUp} custom={5}>
        <label className="form-label">Password</label>
        <input className="login-input" type="password"
          placeholder={isSignup ? "Create a password" : "Enter your password"}
          value={password} onChange={e => setPassword(e.target.value)} />
      </motion.div>

      <motion.button
        className="login-btn login-btn-user"
        onClick={handleSubmit}
        disabled={loading}
        variants={fadeUp} custom={6}
        whileHover={{ scale:1.03, y:-2 }}
        whileTap={{ scale:0.97 }}
      >
        {loading ? (isSignup ? "Creating account…" : "Signing in…") : (isSignup ? "📝 Create Account" : "🔐 Login")}
      </motion.button>
    </motion.div>
  );
};

export default UserLogin;

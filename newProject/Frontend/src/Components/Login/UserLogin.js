// UserLogin.js — Login + Sign Up (same style as Doctor/Admin)
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";

const API = "https://medicare-full-project.onrender.com/api/auth";
const LOGIN_URL  = `${API}/user-login`;
const SIGNUP_URL = `${API}/user-signup`; // ⚠️ change this to your backend's real sign-up route

const fadeUp = {
  hidden:  { opacity: 0, y: 18 },
  visible: (i=0) => ({ opacity:1, y:0, transition:{ duration:0.45, delay:i*0.08, ease:[0.22,1,0.36,1] } }),
};
const stagger = { hidden:{}, visible:{ transition:{ staggerChildren:0.08 } } };
const swap = {
  initial: { opacity:0, y:10 }, animate: { opacity:1, y:0 },
  exit: { opacity:0, y:-10 }, transition: { duration:0.25 },
};

const UserLogin = () => {
  const navigate = useNavigate();
  const [mode,     setMode]     = useState("login"); // "login" | "signup"
  const [name,     setName]     = useState("");
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [loading,  setLoading]  = useState(false);

  const isSignup = mode === "signup";

  const switchMode = (m) => {
    setMode(m);
    setPassword("");
    setConfirm("");
  };

  // ── login (same as before, safer error handling) ──
  const handleLogin = async () => {
    if (!email || !password) return alert("Please fill all fields");
    setLoading(true);
    try {
      const res  = await fetch(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { alert(data.message || "Login failed"); return; }
      navigate("/");
    } catch { alert("Server error"); }
    finally  { setLoading(false); }
  };

  // ── sign up ──
  const handleSignup = async () => {
    if (!name || !email || !password || !confirm) return alert("Please fill all fields");
    if (password.length < 6) return alert("Password must be at least 6 characters");
    if (password !== confirm) return alert("Passwords do not match");
    setLoading(true);
    try {
      const res  = await fetch(SIGNUP_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { alert(data.message || "Sign up failed"); return; }
      alert("Account created! Please log in.");
      switchMode("login"); // email stays filled in
    } catch { alert("Server error"); }
    finally  { setLoading(false); }
  };

  return (
    <motion.div className="login-section" variants={stagger} initial="hidden" animate="visible">
      <motion.div className="section-badge user-badge" variants={fadeUp} custom={0}>
        👤 Patient Portal
      </motion.div>

      <motion.h2 variants={fadeUp} custom={1}>
        {isSignup ? "User Sign Up" : "User Login"}
      </motion.h2>
      <motion.p className="sub-text" variants={fadeUp} custom={2}>
        {isSignup ? "Create your patient account" : "Access your appointments & queue status"}
      </motion.p>

      {/* Login / Sign Up toggle — same look as Doctor / Admin */}
      <motion.div className="role-toggle" variants={fadeUp} custom={3}>
        <button type="button"
          className={`role-toggle-btn ${!isSignup ? "active-user" : ""}`}
          onClick={() => switchMode("login")}
        >
          🔐 Login
        </button>
        <button type="button"
          className={`role-toggle-btn ${isSignup ? "active-user" : ""}`}
          onClick={() => switchMode("signup")}
        >
          📝 Sign Up
        </button>
      </motion.div>

      {/* Name — only for sign up */}
      <AnimatePresence mode="wait">
        {isSignup && (
          <motion.div key="name" className="form-group" {...swap}>
            <label className="form-label">Full Name</label>
            <input className="login-input" type="text" placeholder="Your full name"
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
          placeholder={isSignup ? "Create a password (min 6 characters)" : "Enter your password"}
          value={password} onChange={e => setPassword(e.target.value)} />
      </motion.div>

      {/* Confirm password — only for sign up */}
      <AnimatePresence mode="wait">
        {isSignup && (
          <motion.div key="confirm" className="form-group" {...swap}>
            <label className="form-label">Confirm Password</label>
            <input className="login-input" type="password" placeholder="Re-enter your password"
              value={confirm} onChange={e => setConfirm(e.target.value)} />
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        className="login-btn login-btn-user"
        onClick={isSignup ? handleSignup : handleLogin}
        disabled={loading}
        variants={fadeUp} custom={6}
        whileHover={{ scale:1.03, y:-2 }}
        whileTap={{ scale:0.97 }}
      >
        {loading
          ? (isSignup ? "Creating account…" : "Signing in…")
          : (isSignup ? "📝 Create Account" : "🔐 Login")}
      </motion.button>
    </motion.div>
  );
};

export default UserLogin;

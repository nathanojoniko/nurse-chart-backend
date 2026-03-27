import { useState } from "react";
import axios from "axios";

const API = import.meta.env.VITE_API_URL;

const C = {
  navy:        "#0a1628",
  navyMid:     "#112240",
  navyLight:   "#1d3461",
  teal:        "#0ea5e9",
  tealLight:   "#e0f2fe",
  tealBorder:  "#bae6fd",
  white:       "#ffffff",
  offWhite:    "#f8fafc",
  border:      "#e2e8f0",
  text:        "#0f172a",
  textMid:     "#334155",
  textMuted:   "#64748b",
  textLight:   "#94a3b8",
  green:       "#059669",
  greenLight:  "#d1fae5",
  greenBorder: "#6ee7b7",
  red:         "#dc2626",
  redLight:    "#fee2e2",
  redBorder:   "#fca5a5",
  shadow:      "0 1px 3px rgba(0,0,0,0.08), 0 4px 16px rgba(0,0,0,0.06)",
};

const font = { body: "'DM Sans', 'Segoe UI', system-ui, sans-serif" };

const inputStyle = {
  border: `1.5px solid ${C.border}`, borderRadius: 10, padding: "12px 14px",
  fontSize: 15, color: C.text, background: C.white, outline: "none",
  width: "100%", boxSizing: "border-box", fontFamily: font.body,
  transition: "border-color 0.15s ease",
};

function FieldGroup({ label, required, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label style={{ fontSize: 13, fontWeight: 600, color: C.textMid, letterSpacing: "0.02em" }}>
        {label}
        {required && <span style={{ color: C.red, marginLeft: 3 }}>*</span>}
      </label>
      {children}
    </div>
  );
}

export default function Signup() {
  const [form, setForm] = useState({
    clinicName: "",
    firstName: "",
    lastName: "",
    adminEmail: "",
    agreed: false,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const set = (key) => (e) => setForm((f) => ({
    ...f,
    [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value,
  }));

  const valid =
    form.clinicName.trim() &&
    form.firstName.trim() &&
    form.lastName.trim() &&
    form.adminEmail.trim() &&
    form.agreed;

  const handleSubmit = async () => {
    setError("");
    setLoading(true);
    try {
      await axios.post(`${API}/signup`, {
        clinicName: form.clinicName.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        adminEmail: form.adminEmail.trim(),
      });
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.error || "Signup failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: `linear-gradient(160deg, ${C.navy} 0%, ${C.navyMid} 50%, ${C.navyLight} 100%)`,
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: "2rem 1rem", fontFamily: font.body,
    }}>
      <div style={{ width: "100%", maxWidth: 480 }}>

        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 56, height: 56, background: C.teal, borderRadius: 16,
            fontSize: 26, marginBottom: 16, boxShadow: `0 0 0 8px rgba(14,165,233,0.15)`,
          }}>🩺</div>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: C.white, margin: 0, letterSpacing: "-0.5px" }}>
            ChartBuddy
          </h1>
          <p style={{ color: "rgba(255,255,255,0.5)", marginTop: 6, fontSize: 14 }}>
            Start your 30-day free trial
          </p>
        </div>

        {/* Card */}
        <div style={{
          background: C.white, borderRadius: 16, border: `1px solid ${C.border}`,
          boxShadow: C.shadow, padding: 32,
        }}>

          {done ? (
            // Success state
            <div style={{ textAlign: "center", padding: "1rem 0" }}>
              <div style={{
                width: 56, height: 56, background: C.greenLight, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 28, margin: "0 auto 20px",
              }}>✓</div>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, margin: "0 0 12px" }}>
                You're all set!
              </h2>
              <p style={{ fontSize: 14, color: C.textMuted, lineHeight: 1.6, margin: "0 0 24px" }}>
                We've sent a temporary password to <strong style={{ color: C.text }}>{form.adminEmail}</strong>.
                Check your inbox and sign in to start your free trial.
              </p>
              <div style={{
                background: C.tealLight, border: `1px solid ${C.tealBorder}`,
                borderRadius: 10, padding: "12px 16px", fontSize: 13, color: "#0369a1",
                marginBottom: 24, lineHeight: 1.5,
              }}>
                Your 30-day free trial includes unlimited assessments and full access to all features.
                No credit card required.
              </div>
              <a href="/" style={{
                display: "block", width: "100%", background: C.teal, color: C.white,
                border: "none", borderRadius: 10, padding: "14px 28px",
                fontSize: 15, fontWeight: 600, cursor: "pointer",
                textDecoration: "none", textAlign: "center", boxSizing: "border-box",
              }}>
                Go to Sign In →
              </a>
            </div>
          ) : (
            // Signup form
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>
                  Create your clinic account
                </h2>
                <p style={{ fontSize: 13, color: C.textMuted, margin: 0 }}>
                  No credit card required · 30-day free trial
                </p>
              </div>

              <FieldGroup label="Clinic or organization name" required>
                <input
                  style={inputStyle}
                  placeholder="Sunrise Home Health"
                  value={form.clinicName}
                  onChange={set("clinicName")}
                />
              </FieldGroup>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <FieldGroup label="First name" required>
                  <input
                    style={inputStyle}
                    placeholder="Jane"
                    value={form.firstName}
                    onChange={set("firstName")}
                  />
                </FieldGroup>
                <FieldGroup label="Last name" required>
                  <input
                    style={inputStyle}
                    placeholder="Smith"
                    value={form.lastName}
                    onChange={set("lastName")}
                  />
                </FieldGroup>
              </div>

              <FieldGroup label="Work email" required>
                <input
                  style={inputStyle}
                  type="email"
                  placeholder="jane@sunrisehomehealth.com"
                  value={form.adminEmail}
                  onChange={set("adminEmail")}
                  autoCapitalize="none"
                />
              </FieldGroup>

              {/* ToS checkbox */}
              <label style={{
                display: "flex", alignItems: "flex-start", gap: 10,
                cursor: "pointer", fontSize: 13, color: C.textMid, lineHeight: 1.5,
              }}>
                <input
                  type="checkbox"
                  checked={form.agreed}
                  onChange={set("agreed")}
                  style={{ marginTop: 2, flexShrink: 0, accentColor: C.teal }}
                />
                <span>
                  I agree to the{" "}
                  <a href="/terms" style={{ color: C.teal, textDecoration: "none" }}>Terms of Service</a>
                  {" "}and{" "}
                  <a href="/privacy" style={{ color: C.teal, textDecoration: "none" }}>Privacy Policy</a>.
                  I confirm that my organization will use ChartBuddy in compliance with applicable healthcare regulations.
                </span>
              </label>

              {error && (
                <div style={{
                  background: C.redLight, border: `1px solid ${C.redBorder}`,
                  borderRadius: 8, padding: "10px 14px", fontSize: 13, color: C.red,
                }}>
                  {error}
                </div>
              )}

              <button
                onClick={handleSubmit}
                disabled={loading || !valid}
                style={{
                  width: "100%", background: !valid ? C.tealLight : C.teal,
                  color: !valid ? C.tealBorder : C.white,
                  border: "none", borderRadius: 10, padding: "14px 28px",
                  fontSize: 15, fontWeight: 600, fontFamily: font.body,
                  cursor: !valid ? "not-allowed" : "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {loading ? "Creating account…" : "Start Free Trial →"}
              </button>

              <p style={{ textAlign: "center", fontSize: 13, color: C.textMuted, margin: 0 }}>
                Already have an account?{" "}
                <a href="/" style={{ color: C.teal, textDecoration: "none", fontWeight: 600 }}>
                  Sign in →
                </a>
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ textAlign: "center", marginTop: 24 }}>
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.3)", margin: 0 }}>
            🔒 HIPAA-eligible AWS infrastructure · Encrypted at rest · Audio deleted in 24hrs
          </p>
        </div>

      </div>
    </div>
  );
}
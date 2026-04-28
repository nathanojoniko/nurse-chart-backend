import { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";

const API = import.meta.env.VITE_API_URL;
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;
const COGNITO_DOMAIN = `https://cognito-idp.us-east-1.amazonaws.com`;
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID;
const MIN_RECORDING_SECONDS = 30;

const MODES = [
  { id: "rounding", label: "Rounding", icon: "🩺", description: "Head-to-toe nursing assessment" },
  { id: "medication", label: "Medication Administration", icon: "💊", description: "MAR-style medication documentation" },
  { id: "procedure", label: "Procedure / Lab", icon: "🧪", description: "Procedure note or lab draw documentation" },
];

const COPY_FORMATS = [
  { id: "generic", label: "Structured chart note", hint: "Balanced default for most charting workflows" },
  { id: "epic", label: "Narrative bullets", hint: "Best when your chart accepts section headers with bullets" },
  { id: "cerner", label: "Uppercase sections", hint: "Best when your chart prefers clearly separated section blocks" },
  { id: "meditech", label: "Inline section format", hint: "Best when your chart works better with compact pasted lines" },
  { id: "athena", label: "Compact field format", hint: "Best when your chart prefers short labeled entries" },
];

async function cognitoSetNewPassword(username, newPassword, session) {
  const res = await fetch(COGNITO_DOMAIN, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.RespondToAuthChallenge",
    },
    body: JSON.stringify({
      ChallengeName: "NEW_PASSWORD_REQUIRED",
      ClientId: CLIENT_ID,
      ChallengeResponses: { USERNAME: username, NEW_PASSWORD: newPassword },
      Session: session,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "Password change failed");
  return data.AuthenticationResult;
}

function isTokenValid(idToken) {
  try {
    const payload = JSON.parse(atob(idToken.split(".")[1]));
    return payload.exp * 1000 > Date.now();
  } catch { return false; }
}

function decodeToken(idToken) {
  try {
    const payload = JSON.parse(atob(idToken.split(".")[1]));
    const groups = payload["cognito:groups"] || [];
    const orgGroup = groups.find(g => g.startsWith("org_"));
    return {
      orgId: orgGroup ? orgGroup.replace("org_", "") : "dev-org",
      isAdmin: groups.includes("role_admin"),
      email: payload.email || payload["cognito:username"] || "",
    };
  } catch { return { orgId: "dev-org", isAdmin: false, email: "" }; }
}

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
  borderDark:  "#cbd5e1",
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
  amber:       "#b45309",
  amberLight:  "#fffbeb",
  amberBorder: "#fcd34d",
  shadow:      "0 1px 3px rgba(0,0,0,0.08), 0 4px 16px rgba(0,0,0,0.06)",
};

const font = { body: "'DM Sans', 'Segoe UI', system-ui, sans-serif" };

const SECTION_LABELS = {
  chiefComplaint: "Chief Complaint",
  neurological: "Neurological",
  respiratory: "Respiratory",
  cardiovascular: "Cardiovascular",
  gastrointestinal: "Gastrointestinal",
  genitourinary: "Genitourinary",
  integumentary: "Integumentary",
  musculoskeletal: "Musculoskeletal",
  painAssessment: "Pain Assessment",
  psychosocial: "Psychosocial / Behavioral",
  patientEducation: "Patient Education",
  plan: "Plan / Follow-up",
  medicationAdministered: "Medication Administered",
  preAdministrationAssessment: "Pre-Administration Assessment",
  patientResponse: "Patient Response",
  nurseSignature: "Nurse Signature",
  procedure: "Procedure",
  indication: "Indication",
  consent: "Consent",
  procedureDetails: "Procedure Details",
  specimenResults: "Specimen / Results",
  patientTolerance: "Patient Tolerance",
  postProcedureAssessment: "Post-Procedure Assessment",
};

const SUB_LABELS = {
  location: "Location",
  scale: "Scale",
  character: "Character",
  aggravating: "Aggravating factors",
  relieving: "Relieving factors",
};

function formatLabel(key, map) {
  if (map[key]) return map[key];
  const spaced = key.replace(/([A-Z])/g, " $1").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function isEmptyValue(value) {
  if (value === null || value === undefined) return true;
  const str = String(value).trim();
  if (!str) return true;
  return /^not assessed this visit\.?$/i.test(str) || /^not documented\.?$/i.test(str);
}

function NoteView({ noteData, fallbackText }) {
  if (!noteData || typeof noteData !== "object") {
    if (fallbackText) {
      return (
        <div style={{ background: C.offWhite, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
          <pre style={{ whiteSpace: "pre-wrap", fontFamily: font.body, fontSize: 13, color: C.textMid, margin: 0, lineHeight: 1.7 }}>
            {fallbackText}
          </pre>
        </div>
      );
    }
    return null;
  }
  return (
    <div style={{
      background: C.offWhite, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: 16, display: "flex", flexDirection: "column", gap: 14,
    }}>
      {Object.entries(noteData).map(([key, value]) => (
        <NoteSection key={key} sectionKey={key} value={value} />
      ))}
    </div>
  );
}

function NoteSection({ sectionKey, value }) {
  const label = formatLabel(sectionKey, SECTION_LABELS);
  const isObj = value && typeof value === "object" && !Array.isArray(value);
  return (
    <div>
      <div style={{
        fontSize: 11, fontWeight: 700, color: C.text,
        letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6,
      }}>
        {label}
      </div>
      {isObj ? (
        <div style={{
          display: "flex", flexDirection: "column", gap: 4,
          paddingLeft: 12, borderLeft: `2px solid ${C.border}`,
        }}>
          {Object.entries(value).map(([subKey, subValue]) => {
            const empty = isEmptyValue(subValue);
            const display = empty ? "Not assessed this visit." : String(subValue);
            return (
              <div key={subKey} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: C.textMid, minWidth: 120 }}>
                  {formatLabel(subKey, SUB_LABELS)}:
                </span>
                <span style={{
                  fontSize: 13, lineHeight: 1.5,
                  color: empty ? C.textLight : C.textMid,
                  fontStyle: empty ? "italic" : "normal",
                  flex: 1, minWidth: 0,
                }}>
                  {display}
                </span>
              </div>
            );
          })}
        </div>
      ) : (() => {
        const empty = isEmptyValue(value);
        const display = empty ? "Not assessed this visit." : String(value);
        return (
          <div style={{
            fontSize: 13, lineHeight: 1.6,
            color: empty ? C.textLight : C.textMid,
            fontStyle: empty ? "italic" : "normal",
          }}>
            {display}
          </div>
        );
      })()}
    </div>
  );
}

function buildPlainTextFromNoteData(noteData) {
  if (!noteData || typeof noteData !== "object") return "";
  const lines = [];
  for (const [key, value] of Object.entries(noteData)) {
    lines.push(formatLabel(key, SECTION_LABELS).toUpperCase());
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [subKey, subValue] of Object.entries(value)) {
        const text = isEmptyValue(subValue) ? "Not assessed this visit." : String(subValue);
        lines.push(`  ${formatLabel(subKey, SUB_LABELS)}: ${text}`);
      }
    } else {
      lines.push(isEmptyValue(value) ? "Not assessed this visit." : String(value));
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

function getNotePlainText(note) {
  if (!note) return "";
  if (note.noteText) return note.noteText;
  if (note.noteData) return buildPlainTextFromNoteData(note.noteData);
  return note.soapNote || "";
}

function buildLinesFromNoteData(noteData, formatter) {
  if (!noteData || typeof noteData !== "object") return [];
  const lines = [];
  for (const [key, value] of Object.entries(noteData)) {
    lines.push(...formatter(key, value));
    lines.push("");
  }
  return lines;
}

function formatNoteForCopy(note, formatId) {
  const fallback = getNotePlainText(note);
  if (!note?.noteData || typeof note.noteData !== "object") return fallback;

  if (formatId === "epic") {
    return buildLinesFromNoteData(note.noteData, (key, value) => {
      const label = formatLabel(key, SECTION_LABELS);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const details = Object.entries(value).map(([subKey, subValue]) => {
          const text = isEmptyValue(subValue) ? "Not assessed this visit." : String(subValue);
          return `${formatLabel(subKey, SUB_LABELS)}: ${text}`;
        });
        return [`${label}:`, ...details.map((detail) => `- ${detail}`)];
      }
      const text = isEmptyValue(value) ? "Not assessed this visit." : String(value);
      return [`${label}: ${text}`];
    }).join("\n").trim();
  }

  if (formatId === "cerner") {
    return buildLinesFromNoteData(note.noteData, (key, value) => {
      const label = formatLabel(key, SECTION_LABELS).toUpperCase();
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const details = Object.entries(value).map(([subKey, subValue]) => {
          const text = isEmptyValue(subValue) ? "Not assessed this visit." : String(subValue);
          return `* ${formatLabel(subKey, SUB_LABELS)}: ${text}`;
        });
        return [label, ...details];
      }
      const text = isEmptyValue(value) ? "Not assessed this visit." : String(value);
      return [label, text];
    }).join("\n").trim();
  }

  if (formatId === "meditech") {
    return buildLinesFromNoteData(note.noteData, (key, value) => {
      const label = formatLabel(key, SECTION_LABELS);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const details = Object.entries(value).map(([subKey, subValue]) => {
          const text = isEmptyValue(subValue) ? "Not assessed this visit." : String(subValue);
          return `${label} - ${formatLabel(subKey, SUB_LABELS)}: ${text}`;
        });
        return details;
      }
      const text = isEmptyValue(value) ? "Not assessed this visit." : String(value);
      return [`${label}: ${text}`];
    }).join("\n").trim();
  }

  if (formatId === "athena") {
    return buildLinesFromNoteData(note.noteData, (key, value) => {
      const label = formatLabel(key, SECTION_LABELS);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const details = Object.entries(value).map(([subKey, subValue]) => {
          const text = isEmptyValue(subValue) ? "Not assessed this visit." : String(subValue);
          return `${formatLabel(subKey, SUB_LABELS)}=${text}`;
        });
        return [`[${label}]`, ...details];
      }
      const text = isEmptyValue(value) ? "Not assessed this visit." : String(value);
      return [`[${label}] ${text}`];
    }).join("\n").trim();
  }

  return fallback;
}

function CopyNoteButton({ text, style }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  const onClick = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* noop */ }
      document.body.removeChild(ta);
    }
    setCopied(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button onClick={onClick} disabled={!text} style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
      background: copied ? C.greenLight : C.white,
      color: copied ? "#065f46" : C.text,
      border: `1px solid ${copied ? C.greenBorder : C.border}`,
      borderRadius: 8, padding: "8px 14px",
      fontSize: 13, fontWeight: 600, fontFamily: font.body,
      cursor: text ? "pointer" : "not-allowed",
      transition: "all 0.15s ease",
      ...style,
    }}>
      {copied ? "Copied ✓" : "📋 Copy Note"}
    </button>
  );
}

function CopyNoteControls({ note, style }) {
  const [formatId, setFormatId] = useState("generic");
  const text = formatNoteForCopy(note, formatId);
  const selectedFormat = COPY_FORMATS.find((format) => format.id === formatId) || COPY_FORMATS[0];

  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap", ...style }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 220 }}>
        <select
          value={formatId}
          onChange={(e) => setFormatId(e.target.value)}
          style={{
            minWidth: 180,
            padding: "10px 12px",
            borderRadius: 10,
            border: `1px solid ${C.borderDark}`,
            background: C.white,
            color: C.text,
            fontSize: 13,
            fontFamily: font.body,
          }}
          aria-label="Select charting format"
        >
          {COPY_FORMATS.map((format) => (
            <option key={format.id} value={format.id}>{format.label}</option>
          ))}
        </select>
        <div style={{ fontSize: 11, color: C.textLight, lineHeight: 1.4 }}>
          {selectedFormat.hint}
        </div>
      </div>
      <CopyNoteButton text={text} />
    </div>
  );
}

function Card({ children, style }) {
  return (
    <div style={{ background: C.white, borderRadius: 16, border: `1px solid ${C.border}`, boxShadow: C.shadow, ...style }}>
      {children}
    </div>
  );
}

function PrimaryBtn({ children, onClick, disabled, fullWidth, style }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
      width: fullWidth ? "100%" : "auto",
      background: C.teal,
      color: C.white,
      opacity: disabled ? 0.55 : 1,
      border: "none", borderRadius: 10, padding: "14px 28px",
      fontSize: 15, fontWeight: 600, fontFamily: font.body,
      cursor: disabled ? "not-allowed" : "pointer",
      transition: "all 0.15s ease", letterSpacing: "0.01em", ...style,
    }}>
      {children}
    </button>
  );
}

function GhostBtn({ children, onClick, style }) {
  return (
    <button onClick={onClick} style={{
      display: "flex", alignItems: "center", justifyContent: "center",
      background: "transparent", color: C.textMuted,
      border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 24px",
      fontSize: 14, fontWeight: 500, fontFamily: font.body,
      cursor: "pointer", transition: "all 0.15s ease", ...style,
    }}>
      {children}
    </button>
  );
}

function Badge({ children, color = "teal" }) {
  const colors = {
    teal:  { bg: C.tealLight,  border: C.tealBorder,  text: "#0369a1" },
    green: { bg: C.greenLight, border: C.greenBorder,  text: "#065f46" },
    red:   { bg: C.redLight,   border: C.redBorder,    text: C.red },
    amber: { bg: C.amberLight, border: C.amberBorder,  text: C.amber },
  };
  const c = colors[color] || colors.teal;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      background: c.bg, border: `1px solid ${c.border}`, color: c.text,
      borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 600,
      letterSpacing: "0.02em",
    }}>
      {children}
    </span>
  );
}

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

const inputStyle = {
  border: `1.5px solid ${C.border}`, borderRadius: 10, padding: "12px 14px",
  fontSize: 15, color: C.text, background: C.white, outline: "none",
  width: "100%", boxSizing: "border-box", fontFamily: font.body,
  transition: "border-color 0.15s ease",
};

function AdminScreen({ idToken, orgId }) {
  const [nurses, setNurses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const authHeaders = () => ({ Authorization: idToken });

  const loadNurses = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/admin/nurses`, { headers: authHeaders() });
      setNurses(res.data.nurses || []);
    } catch (err) {
      setError("Could not load nurses.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadNurses(); }, [idToken]);

  const handleInvite = async () => {
    if (!inviteEmail) return;
    setInviting(true);
    setMessage("");
    setError("");
    try {
      await axios.post(`${API}/admin/invite`, { email: inviteEmail }, { headers: authHeaders() });
      setMessage(`Invite sent to ${inviteEmail}`);
      setInviteEmail("");
      loadNurses();
    } catch (err) {
      setError(err.response?.data?.error || "Could not send invite.");
    } finally {
      setInviting(false);
    }
  };

  const handleDeactivate = async (email) => {
    if (!window.confirm(`Deactivate ${email}?`)) return;
    setError("");
    try {
      await axios.post(`${API}/admin/deactivate`, { email }, { headers: authHeaders() });
      setMessage(`${email} deactivated.`);
      loadNurses();
    } catch (err) {
      setError(err.response?.data?.error || "Could not deactivate nurse.");
    }
  };

  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: C.text, margin: "0 0 6px", letterSpacing: "-0.4px" }}>
          Admin — {orgId}
        </h2>
        <p style={{ fontSize: 14, color: C.textMuted, margin: 0 }}>Manage nurses in your organization.</p>
      </div>

      <Card style={{ padding: 24, marginBottom: 20 }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: C.text, margin: "0 0 16px" }}>Invite a nurse</h3>
        <div style={{ display: "flex", gap: 10 }}>
          <input
            style={{ ...inputStyle, flex: 1 }}
            placeholder="nurse@clinic.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleInvite()}
          />
          <PrimaryBtn onClick={handleInvite} disabled={inviting || !inviteEmail} style={{ whiteSpace: "nowrap" }}>
            {inviting ? "Sending…" : "Send Invite"}
          </PrimaryBtn>
        </div>
        {message && (
          <div style={{ marginTop: 12, background: C.greenLight, border: `1px solid ${C.greenBorder}`, borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#065f46" }}>
            ✓ {message}
          </div>
        )}
        {error && (
          <div style={{ marginTop: 12, background: C.redLight, border: `1px solid ${C.redBorder}`, borderRadius: 8, padding: "10px 14px", fontSize: 13, color: C.red }}>
            {error}
          </div>
        )}
      </Card>

      <Card style={{ padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: C.text, margin: 0 }}>Nurses ({nurses.length})</h3>
          <GhostBtn onClick={loadNurses} style={{ padding: "6px 12px", fontSize: 12 }}>Refresh</GhostBtn>
        </div>
        {loading ? (
          <p style={{ fontSize: 13, color: C.textLight, textAlign: "center", padding: "20px 0" }}>Loading…</p>
        ) : nurses.length === 0 ? (
          <p style={{ fontSize: 13, color: C.textLight, textAlign: "center", padding: "20px 0" }}>No nurses yet. Invite one above.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {nurses.map((nurse) => (
              <div key={nurse.username} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                background: C.offWhite, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 16px",
              }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{nurse.email}</div>
                  <div style={{ fontSize: 12, color: C.textLight, marginTop: 2 }}>
                    Joined {new Date(nurse.created).toLocaleDateString()}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Badge color={nurse.enabled ? "green" : "red"}>
                    {nurse.status === "FORCE_CHANGE_PASSWORD" ? "Invited" : nurse.enabled ? "Active" : "Inactive"}
                  </Badge>
                  {nurse.enabled && (
                    <button onClick={() => handleDeactivate(nurse.email)} style={{
                      background: "transparent", color: C.red,
                      border: `1px solid ${C.redBorder}`, borderRadius: 7,
                      padding: "4px 10px", fontSize: 12, cursor: "pointer", fontFamily: font.body,
                    }}>
                      Deactivate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function LoginScreen({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [stage, setStage] = useState("login");
  const [session, setSession] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLoginRaw = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(COGNITO_DOMAIN, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-amz-json-1.1",
          "X-Amz-Target": "AWSCognitoIdentityProviderService.InitiateAuth",
        },
        body: JSON.stringify({
          AuthFlow: "USER_PASSWORD_AUTH",
          ClientId: CLIENT_ID,
          AuthParameters: { USERNAME: username, PASSWORD: password },
        }),
      });
      const data = await res.json();
      if (data.ChallengeName === "NEW_PASSWORD_REQUIRED") {
        setSession(data.Session);
        setStage("newpassword");
      } else if (data.AuthenticationResult?.IdToken) {
        onLogin(data.AuthenticationResult.IdToken, username);
      } else {
        setError(data.message || data.__type || "Login failed");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async () => {
    setError("");
    if (newPassword !== confirmPassword) { setError("Passwords do not match."); return; }
    if (newPassword.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (newPassword === password) { setError("New password must be different from your temporary password."); return; }
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasLower = /[a-z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSymbol = /[^A-Za-z0-9]/.test(newPassword);
    if (!hasUpper || !hasLower || !hasNumber || !hasSymbol) {
      setError("Password must include uppercase, lowercase, a number, and a symbol.");
      return;
    }
    setLoading(true);
    try {
      const result = await cognitoSetNewPassword(username, newPassword, session);
      if (result?.IdToken) onLogin(result.IdToken, username);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh",
      height: "100%",
      background: `linear-gradient(160deg, ${C.navy} 0%, ${C.navyMid} 50%, ${C.navyLight} 100%)`,
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: "2rem 1rem", fontFamily: font.body,
    }}>
      <div style={{ width: "100%", maxWidth: 420 }}>
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 56, height: 56, background: C.teal, borderRadius: 16,
            fontSize: 26, marginBottom: 16, boxShadow: `0 0 0 8px rgba(14,165,233,0.15)`,
          }}>🩺</div>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: C.white, margin: 0, letterSpacing: "-0.5px" }}>ChartBuddy</h1>
          <p style={{ color: "rgba(255,255,255,0.5)", marginTop: 6, fontSize: 14 }}>Clinical documentation for nurses</p>
        </div>

        <Card style={{ padding: 32 }}>
          {stage === "login" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>Sign in</h2>
                <p style={{ fontSize: 13, color: C.textMuted, margin: 0 }}>Use your ChartBuddy credentials</p>
              </div>
              <FieldGroup label="Username">
                <input style={inputStyle} value={username} onChange={(e) => setUsername(e.target.value)}
                  placeholder="your@email.com" autoCapitalize="none" />
              </FieldGroup>
              <FieldGroup label="Password">
                <input style={inputStyle} type="password" value={password}
                  onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                  onKeyDown={(e) => e.key === "Enter" && handleLoginRaw()} />
              </FieldGroup>
              {error && (
                <div style={{ background: C.redLight, border: `1px solid ${C.redBorder}`, borderRadius: 8, padding: "10px 14px", fontSize: 13, color: C.red }}>
                  {error}
                </div>
              )}
              <PrimaryBtn onClick={handleLoginRaw} disabled={loading || !username || !password} fullWidth>
                {loading ? "Signing in…" : "Sign In →"}
              </PrimaryBtn>
              <button
                type="button"
                onClick={() => alert("Contact your administrator to reset your password.")}
                style={{
                  background: "transparent", border: "none", padding: 0,
                  color: C.teal, fontSize: 13, fontWeight: 500, fontFamily: font.body,
                  cursor: "pointer", textAlign: "center", alignSelf: "center",
                  marginTop: -8,
                }}
              >
                Forgot password?
              </button>
              <p style={{ textAlign: "center", fontSize: 13, color: C.textMuted, margin: 0 }}>
                New clinic?{" "}
                <a href="/signup" style={{ color: C.teal, textDecoration: "none", fontWeight: 600 }}>
                  Start free trial →
                </a>
              </p>
            </div>
          )}

          {stage === "newpassword" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>Set new password</h2>
                <p style={{ fontSize: 13, color: C.textMuted, margin: 0 }}>Choose a secure password to continue</p>
              </div>
              <FieldGroup label="New Password">
                <input style={inputStyle} type="password" value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)} placeholder="Min 8 characters" />
              </FieldGroup>
              <FieldGroup label="Confirm Password">
                <input style={inputStyle} type="password" value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat password"
                  onKeyDown={(e) => e.key === "Enter" && handleSetNewPassword()} />
              </FieldGroup>
              <div style={{ background: C.offWhite, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 12, color: C.textMuted }}>
                Password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.
              </div>
              {error && (
                <div style={{ background: C.redLight, border: `1px solid ${C.redBorder}`, borderRadius: 8, padding: "10px 14px", fontSize: 13, color: C.red }}>
                  {error}
                </div>
              )}
              <PrimaryBtn onClick={handleSetNewPassword} disabled={loading || !newPassword || !confirmPassword} fullWidth>
                {loading ? "Setting password…" : "Set Password & Sign In →"}
              </PrimaryBtn>
            </div>
          )}
        </Card>

        <p style={{ textAlign: "center", marginTop: 24, fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
          🔒 HIPAA-eligible AWS infrastructure · Encrypted at rest
        </p>
      </div>
    </div>
  );
}

function App() {
  const [idToken, setIdToken] = useState(() => {
    const t = sessionStorage.getItem("cb_id_token");
    return t && isTokenValid(t) ? t : null;
  });
  const [nurseUsername, setNurseUsername] = useState(() => sessionStorage.getItem("cb_username") || "");
  const [tokenInfo, setTokenInfo] = useState(() => {
    const t = sessionStorage.getItem("cb_id_token");
    return t && isTokenValid(t) ? decodeToken(t) : { orgId: "dev-org", isAdmin: false, email: "" };
  });
  const [activeTab, setActiveTab] = useState("chart");
  const [appState, setAppState] = useState("idle");
  const [selectedMode, setSelectedMode] = useState(null);
  const [transcript, setTranscript] = useState("");
  const [currentNote, setCurrentNote] = useState(null);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedNoteId, setExpandedNoteId] = useState(null);
  const [timedOut, setTimedOut] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const inactivityTimerRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const recordingSecondsRef = useRef(0);

  const handleLogin = (token, username) => {
    sessionStorage.setItem("cb_id_token", token);
    sessionStorage.setItem("cb_username", username);
    setIdToken(token);
    setNurseUsername(username);
    setTokenInfo(decodeToken(token));
  };

  const handleLogout = () => {
    sessionStorage.removeItem("cb_id_token");
    sessionStorage.removeItem("cb_username");
    setIdToken(null);
    setNurseUsername("");
    setTokenInfo({ orgId: "dev-org", isAdmin: false, email: "" });
    reset();
  };

  const resetInactivityTimer = useCallback(() => {
    clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = setTimeout(() => {
      if (mediaRecorderRef.current?.state === "recording") {
        clearInterval(recordingTimerRef.current);
        mediaRecorderRef.current.stop();
      }
      setTimedOut(true);
      setAppState("idle");
      setTranscript("");
      setCurrentNote(null);
      setError("");
      setShowHistory(false);
      setSelectedMode(null);
      setRecordingSeconds(0);
      recordingSecondsRef.current = 0;
    }, INACTIVITY_TIMEOUT_MS);
  }, []);

  useEffect(() => {
    if (!idToken) return;
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"];
    events.forEach((e) => window.addEventListener(e, resetInactivityTimer));
    resetInactivityTimer();
    return () => {
      events.forEach((e) => window.removeEventListener(e, resetInactivityTimer));
      clearTimeout(inactivityTimerRef.current);
    };
  }, [resetInactivityTimer, idToken]);

  const authHeaders = () => ({ Authorization: idToken });

  const startRecording = async () => {
    setError("");
    setCurrentNote(null);
    setTranscript("");
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordingTimerRef.current);
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await uploadAndProcess(blob);
      };
      mediaRecorder.start();
      setAppState("recording");

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          recordingSecondsRef.current = prev + 1;
          return prev + 1;
        });
      }, 1000);

    } catch (err) {
      setError("Microphone access denied. Please allow microphone access and try again.");
      setAppState("mode");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      clearInterval(recordingTimerRef.current);
      mediaRecorderRef.current.stop();
      setAppState("processing");
    }
  };

  const uploadAndProcess = async (audioBlob) => {
    try {
      setAppState("uploading");

      if (recordingSecondsRef.current < MIN_RECORDING_SECONDS) {
        setError("⚠ Recording was under 30 seconds. The note may be incomplete or inaccurate — review carefully before submitting.");
      }

      const presignRes = await axios.post(`${API}/presign`,
        { nurseId: nurseUsername, fileType: "audio/webm" },
        { headers: authHeaders() }
      );
      const { uploadUrl, audioKey } = presignRes.data;

      await axios.put(uploadUrl, audioBlob, { headers: { "Content-Type": "audio/webm" } });

      setAppState("transcribing");
      const transcribeRes = await axios.post(`${API}/transcribe`,
        { audioKey, nurseId: nurseUsername },
        { headers: authHeaders() }
      );
      const { jobName } = transcribeRes.data;

      let transcriptText = null;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const statusRes = await axios.get(`${API}/status?jobName=${jobName}`, { headers: authHeaders() });
        const { status, transcript, empty, error } = statusRes.data;
        if (status === "completed") {
          if (empty || !transcript?.trim()) {
            setError("No speech detected. Please try again.");
            setAppState("idle");
            return;
          }
          transcriptText = transcript;
          break;
        } else if (status === "failed") {
          setError(error || "Transcription failed. Please try again.");
          setAppState("idle");
          return;
        }
      }

      if (!transcriptText) {
        setError("Transcription timed out. Please try again.");
        setAppState("idle");
        return;
      }

      setTranscript(transcriptText);
      setAppState("generating");
      const generateRes = await axios.post(`${API}/generate`,
        { transcript: transcriptText, nurseId: nurseUsername, mode: selectedMode, patient: {} },
        { headers: authHeaders() }
      );
      setCurrentNote(generateRes.data);
      setAppState("done");

    } catch (err) {
      setError(`Error: ${err.response?.data?.error || err.message}`);
      setAppState("idle");
    }
  };

  const loadHistory = async () => {
    try {
      const res = await axios.get(`${API}/notes?nurseId=${nurseUsername}`, { headers: authHeaders() });
      setNotes(res.data.notes || []);
      setError("");
      setShowHistory(true);
    } catch (err) {
      setError("Could not load note history.");
    }
  };

  const reset = () => {
    setAppState("idle");
    setTranscript("");
    setCurrentNote(null);
    setError("");
    setShowHistory(false);
    setNotes([]);
    setExpandedNoteId(null);
    setTimedOut(false);
    setSelectedMode(null);
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
    clearInterval(recordingTimerRef.current);
    resetInactivityTimer();
  };

  const currentMode = MODES.find((m) => m.id === selectedMode);
  const processingSteps = {
    uploading:    { label: "Uploading audio securely…",         pct: 25 },
    transcribing: { label: "Transcribing conversation…",        pct: 60 },
    generating:   { label: "Generating assessment note…", pct: 85 },
    processing:   { label: "Processing…",                       pct: 10 },
  };

  if (!idToken) return <LoginScreen onLogin={handleLogin} />;
  const isProcessing = ["uploading", "transcribing", "generating", "processing"].includes(appState);

  return (
    <div style={{ minHeight: "100vh", background: C.offWhite, fontFamily: font.body }}>

      <div style={{
        background: C.navy, padding: "0 24px", height: 56,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 100,
        boxShadow: "0 1px 0 rgba(255,255,255,0.06)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 20 }}>🩺</span>
          <span style={{ fontSize: 16, fontWeight: 700, color: C.white, letterSpacing: "-0.3px" }}>ChartBuddy</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {["chart", ...(tokenInfo.isAdmin ? ["admin"] : [])].map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} style={{
              background: activeTab === tab ? "rgba(255,255,255,0.12)" : "transparent",
              color: activeTab === tab ? C.white : "rgba(255,255,255,0.5)",
              border: "none", borderRadius: 7, padding: "5px 12px",
              fontSize: 13, fontWeight: 500, cursor: "pointer",
              fontFamily: font.body, textTransform: "capitalize",
            }}>
              {tab === "chart" ? "📋 Chart" : "⚙️ Admin"}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>{nurseUsername}</span>
          <button onClick={handleLogout} style={{
            background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.6)",
            border: "1px solid rgba(255,255,255,0.12)", borderRadius: 7,
            padding: "5px 12px", fontSize: 12, cursor: "pointer", fontFamily: font.body,
          }}>
            Sign out
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 560, margin: "0 auto", padding: "24px 16px 48px" }}>

        {activeTab === "admin" && tokenInfo.isAdmin && (
          <AdminScreen idToken={idToken} orgId={tokenInfo.orgId} />
        )}

        {activeTab === "chart" && (
          <>
            {timedOut && (
              <div style={{
                background: C.amberLight, border: `1px solid ${C.amberBorder}`,
                borderRadius: 10, padding: "12px 16px", fontSize: 13, color: C.amber,
                marginBottom: 20, display: "flex", alignItems: "center", gap: 8,
              }}>
                🔒 Session expired due to inactivity. All data has been cleared.
              </div>
            )}

            {error && (
              <div style={{
                background: C.redLight, border: `1px solid ${C.redBorder}`,
                borderRadius: 10, padding: "12px 16px", fontSize: 13, color: C.red, marginBottom: 20,
              }}>
                {error}
              </div>
            )}

            {appState === "idle" && (
              <div>
                <div style={{ marginBottom: 28 }}>
                  <h2 style={{ fontSize: 22, fontWeight: 700, color: C.text, margin: "0 0 6px", letterSpacing: "-0.4px" }}>
                    New Assessment
                  </h2>
                  <p style={{ fontSize: 14, color: C.textMuted, margin: 0 }}>
                    Record a patient encounter and get a clinical note instantly.
                  </p>
                </div>
                <Card style={{ padding: 24, marginBottom: 16 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <PrimaryBtn onClick={() => setAppState("consent")} fullWidth style={{ fontSize: 16, padding: "16px 28px" }}>
                      🎙 Start New Assessment
                    </PrimaryBtn>
                    <GhostBtn onClick={loadHistory} style={{ width: "100%" }}>View Note History</GhostBtn>
                  </div>
                </Card>
                <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                  {["HIPAA-eligible", "Audio deleted in 48hrs", "Encrypted at rest"].map((t) => (
                    <span key={t} style={{
                      fontSize: 11, color: C.textLight, background: C.white,
                      border: `1px solid ${C.border}`, borderRadius: 20, padding: "3px 10px",
                    }}>🔒 {t}</span>
                  ))}
                </div>
              </div>
            )}

            {appState === "consent" && (
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, margin: "0 0 20px", letterSpacing: "-0.3px" }}>
                  Recording Consent
                </h2>
                <Card style={{ padding: 24, marginBottom: 16 }}>
                  <div style={{
                    display: "flex", alignItems: "center", gap: 12,
                    paddingBottom: 20, marginBottom: 20, borderBottom: `1px solid ${C.border}`,
                  }}>
                    <div style={{
                      width: 44, height: 44, background: C.tealLight, borderRadius: 12,
                      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, flexShrink: 0,
                    }}>🔒</div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>This encounter will be recorded</div>
                      <div style={{ fontSize: 13, color: C.textMuted, marginTop: 2 }}>Audio is used only to generate the chart note</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 24 }}>
                    {[
                      ["🗑", "Audio deleted automatically within 48 hours"],
                      ["📋", "Only the structured note is saved to your record"],
                      ["🏥", "Runs on HIPAA-eligible AWS infrastructure"],
                      ["🔐", "All data encrypted at rest and in transit"],
                    ].map(([icon, text]) => (
                      <div key={text} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                        <span style={{ fontSize: 16, flexShrink: 0, marginTop: 1 }}>{icon}</span>
                        <span style={{ fontSize: 13, color: C.textMid, lineHeight: 1.5 }}>{text}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{
                    background: C.offWhite, border: `1px solid ${C.border}`, borderRadius: 10,
                    padding: "12px 16px", fontSize: 13, color: C.textMuted, marginBottom: 20, lineHeight: 1.5,
                  }}>
                    By tapping <strong style={{ color: C.text }}>Patient Consents — Continue</strong>, the patient confirms they understand and agree to this recording.
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <button onClick={() => setAppState("mode")} style={{
                      width: "100%", background: C.green, color: C.white, border: "none",
                      borderRadius: 10, padding: "15px 24px", fontSize: 15, fontWeight: 600,
                      cursor: "pointer", fontFamily: font.body, letterSpacing: "0.01em",
                    }}>
                      ✓ Patient Consents — Continue
                    </button>
                    <GhostBtn onClick={reset} style={{ width: "100%" }}>Cancel</GhostBtn>
                  </div>
                </Card>
              </div>
            )}

            {appState === "mode" && (
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, margin: "0 0 6px", letterSpacing: "-0.3px" }}>
                  Assessment Type
                </h2>
                <p style={{ fontSize: 14, color: C.textMuted, margin: "0 0 20px" }}>
                  Select the type of documentation for this encounter.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                  {MODES.map((mode) => {
                    const selected = selectedMode === mode.id;
                    return (
                      <button key={mode.id} onClick={() => setSelectedMode(mode.id)} style={{
                        display: "flex", alignItems: "center", gap: 14,
                        background: selected ? C.tealLight : C.white,
                        border: `1.5px solid ${selected ? C.teal : C.border}`,
                        borderRadius: 12, padding: "16px 18px", cursor: "pointer",
                        textAlign: "left", width: "100%", transition: "all 0.15s ease",
                        boxShadow: selected ? `0 0 0 3px rgba(14,165,233,0.12)` : C.shadow,
                        fontFamily: font.body,
                      }}>
                        <div style={{
                          width: 44, height: 44,
                          background: selected ? "rgba(14,165,233,0.15)" : C.offWhite,
                          borderRadius: 10, display: "flex", alignItems: "center",
                          justifyContent: "center", fontSize: 22, flexShrink: 0,
                        }}>
                          {mode.icon}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, color: selected ? "#0369a1" : C.text }}>
                            {mode.label}
                          </div>
                          <div style={{ fontSize: 12, color: selected ? "#0284c7" : C.textMuted, marginTop: 2 }}>
                            {mode.description}
                          </div>
                        </div>
                        <div style={{
                          width: 22, height: 22, borderRadius: "50%",
                          border: `2px solid ${selected ? C.teal : C.borderDark}`,
                          background: selected ? C.teal : "transparent",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          flexShrink: 0, transition: "all 0.15s ease",
                        }}>
                          {selected && <span style={{ color: C.white, fontSize: 12, fontWeight: 700 }}>✓</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <PrimaryBtn onClick={() => selectedMode && startRecording()} disabled={!selectedMode} fullWidth style={{ fontSize: 15, padding: "15px 24px" }}>
                    🎙 Start Recording
                  </PrimaryBtn>
                  <GhostBtn onClick={() => setAppState("consent")} style={{ width: "100%" }}>← Back</GhostBtn>
                </div>
              </div>
            )}

            {appState === "recording" && (
              <div style={{ textAlign: "center", paddingTop: 16 }}>
                <Card style={{ padding: 40, marginBottom: 16 }}>
                  <div style={{ position: "relative", width: 96, height: 96, margin: "0 auto 28px" }}>
                    <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "rgba(220,38,38,0.12)", animation: "pulse-ring 1.5s ease-out infinite" }} />
                    <div style={{ position: "absolute", inset: 8, borderRadius: "50%", background: "rgba(220,38,38,0.18)", animation: "pulse-ring 1.5s ease-out infinite 0.3s" }} />
                    <div style={{ position: "absolute", inset: 16, borderRadius: "50%", background: C.red, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}>
                      🎙
                    </div>
                  </div>
                  <div style={{ marginBottom: 8 }}><Badge color="red">● Recording</Badge></div>
                  {currentMode && (
                    <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 12 }}>
                      {currentMode.icon} {currentMode.label}
                    </div>
                  )}
                  <div style={{
                    fontSize: 32, fontWeight: 700, color: C.text,
                    fontVariantNumeric: "tabular-nums", letterSpacing: "0.05em", marginBottom: 8,
                  }}>
                    {String(Math.floor(recordingSeconds / 60)).padStart(2, "0")}:
                    {String(recordingSeconds % 60).padStart(2, "0")}
                  </div>
                  {recordingSeconds < MIN_RECORDING_SECONDS && (
                    <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 16 }}>
                      Minimum {MIN_RECORDING_SECONDS} seconds recommended
                    </div>
                  )}
                  {recordingSeconds >= MIN_RECORDING_SECONDS && recordingSeconds < 60 && (
                    <div style={{
                      background: C.tealLight, border: `1px solid ${C.tealBorder}`,
                      borderRadius: 8, padding: "8px 12px", fontSize: 12,
                      color: "#0369a1", marginBottom: 16,
                    }}>
                      ✓ Good length — keep going for best results
                    </div>
                  )}
                  <p style={{ fontSize: 14, color: C.textMid, lineHeight: 1.6, margin: "0 0 28px", maxWidth: 320, marginLeft: "auto", marginRight: "auto" }}>
                    Speak naturally with your patient. Tap Stop when the assessment is complete.
                  </p>
                  <button onClick={stopRecording} style={{
                    background: C.red, color: C.white, border: "none", borderRadius: 50,
                    padding: "16px 40px", fontSize: 16, fontWeight: 700, cursor: "pointer",
                    fontFamily: font.body, letterSpacing: "0.01em",
                    boxShadow: "0 4px 16px rgba(220,38,38,0.35)",
                  }}>
                    ⏹ Stop Recording
                  </button>
                </Card>
                <style>{`
                  @keyframes pulse-ring {
                    0% { transform: scale(0.95); opacity: 0.8; }
                    100% { transform: scale(1.4); opacity: 0; }
                  }
                `}</style>
              </div>
            )}

            {isProcessing && (
              <Card style={{ padding: 32, textAlign: "center" }}>
                <div style={{
                  width: 48, height: 48, border: `3px solid ${C.tealLight}`,
                  borderTop: `3px solid ${C.teal}`, borderRadius: "50%",
                  margin: "0 auto 20px", animation: "spin 0.8s linear infinite",
                }} />
                <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 8 }}>
                  {processingSteps[appState]?.label}
                </div>
                <div style={{ height: 4, background: C.tealLight, borderRadius: 4, overflow: "hidden", maxWidth: 280, margin: "0 auto" }}>
                  <div style={{ height: "100%", width: `${processingSteps[appState]?.pct || 50}%`, background: C.teal, borderRadius: 4, transition: "width 0.5s ease" }} />
                </div>
                {appState === "transcribing" && (
                  <p style={{ fontSize: 12, color: C.textLight, marginTop: 12 }}>This usually takes about 60 seconds</p>
                )}
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
              </Card>
            )}

            {transcript && appState !== "recording" && (
              <Card style={{ padding: 20, marginTop: 20 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Conversation Transcript</h3>
                  <Badge color="teal">Diarized</Badge>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {transcript.split('\n').map((line, i) => {
                    const isNurse = line.startsWith('Nurse:');
                    const isPatient = line.startsWith('Patient:');
                    return (
                      <div key={i} style={{
                        padding: "8px 12px", borderRadius: 8, fontSize: 13, color: C.textMid, lineHeight: 1.5,
                        background: isNurse ? "#eff6ff" : isPatient ? "#f0fdf4" : "transparent",
                        borderLeft: isNurse ? `3px solid #3b82f6` : isPatient ? `3px solid #22c55e` : "none",
                      }}>
                        {isNurse && <strong style={{ color: "#1d4ed8" }}>Nurse: </strong>}
                        {isPatient && <strong style={{ color: "#15803d" }}>Patient: </strong>}
                        {isNurse ? line.replace('Nurse: ', '') : isPatient ? line.replace('Patient: ', '') : line}
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {currentNote && (
              <Card style={{ padding: 20, marginTop: 20 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <div>
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>Assessment Note — Draft</h3>
                    {currentNote.mode && (
                      <span style={{ fontSize: 12, color: C.textMuted }}>
                        {MODES.find((m) => m.id === currentNote.mode)?.icon}{" "}
                        {MODES.find((m) => m.id === currentNote.mode)?.label}
                      </span>
                    )}
                  </div>
                  <Badge color="amber">Draft</Badge>
                </div>
                <div style={{ marginBottom: 14 }}>
                  <NoteView noteData={currentNote.noteData} fallbackText={currentNote.noteText || currentNote.soapNote} />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <CopyNoteControls note={currentNote} />
                </div>
                <div style={{ background: C.amberLight, border: `1px solid ${C.amberBorder}`, borderRadius: 8, padding: "10px 14px", fontSize: 12, color: C.amber, marginBottom: 10 }}>
                  ⚠ AI-generated draft. Review, choose your EHR format, then copy into your chart. Notes are purged after 48 hours.
                </div>
                <div style={{ fontSize: 11, color: C.textLight }}>
                  Note ID: {currentNote.noteId} · {new Date(currentNote.timestamp).toLocaleString()}
                </div>
              </Card>
            )}

            {appState === "done" && (
              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <PrimaryBtn onClick={reset} style={{ flex: 1 }}>+ New Assessment</PrimaryBtn>
                <GhostBtn onClick={loadHistory} style={{ flex: 1 }}>View History</GhostBtn>
              </div>
            )}

            {showHistory && (
              <Card style={{ padding: 20, marginTop: 20 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Note History</h3>
                  <GhostBtn onClick={() => { setShowHistory(false); setExpandedNoteId(null); }} style={{ padding: "6px 12px", fontSize: 12 }}>Close</GhostBtn>
                </div>
                {notes.length === 0 ? (
                  <p style={{ fontSize: 13, color: C.textLight, textAlign: "center", padding: "20px 0" }}>No saved notes yet.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {notes.map((note) => {
                      const expanded = expandedNoteId === note.noteId;
                      const toggle = () => setExpandedNoteId(expanded ? null : note.noteId);
                      return (
                        <div key={note.noteId} style={{ background: C.offWhite, border: `1px solid ${C.border}`, borderRadius: 10 }}>
                          <button
                            onClick={toggle}
                            aria-expanded={expanded}
                            style={{
                              width: "100%", background: "transparent", border: "none",
                              padding: "12px 14px", textAlign: "left", cursor: "pointer",
                              fontFamily: font.body, display: "block",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: C.text }}>
                                <span style={{ fontSize: 10, color: C.textLight, width: 10, display: "inline-block" }}>
                                  {expanded ? "▼" : "▶"}
                                </span>
                                {MODES.find((m) => m.id === note.mode)?.icon || "📋"}{" "}
                                {MODES.find((m) => m.id === note.mode)?.label || "Assessment"}
                              </span>
                              <Badge color="teal">{note.status}</Badge>
                            </div>
                            <div style={{ fontSize: 12, color: C.textLight, marginBottom: expanded ? 0 : 6, paddingLeft: 18 }}>
                              {new Date(note.timestamp).toLocaleString()}
                            </div>
                            {!expanded && (
                              <p style={{ fontSize: 12, color: C.textMuted, margin: 0, paddingLeft: 18, lineHeight: 1.5 }}>
                                {note.transcript?.slice(0, 120)}{note.transcript?.length > 120 ? "…" : ""}
                              </p>
                            )}
                          </button>
                          {expanded && (
                            <div style={{ padding: "0 14px 14px", borderTop: `1px solid ${C.border}`, marginTop: 2 }}>
                              <div style={{ margin: "14px 0" }}>
                                <NoteView noteData={note.noteData} fallbackText={note.noteText || note.soapNote} />
                              </div>
                              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                <CopyNoteControls note={note} />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default App;

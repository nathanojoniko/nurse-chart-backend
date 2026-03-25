import { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";

const API = import.meta.env.VITE_API_URL;
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;

const COGNITO_DOMAIN = `https://cognito-idp.us-east-1.amazonaws.com`;
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID;

const MODES = [
  {
    id: "rounding",
    label: "Rounding",
    icon: "🩺",
    description: "Head-to-toe nursing assessment",
  },
  {
    id: "medication",
    label: "Medication Administration",
    icon: "💊",
    description: "MAR-style medication documentation",
  },
  {
    id: "procedure",
    label: "Procedure / Lab",
    icon: "🧪",
    description: "Procedure note or lab draw documentation",
  },
];

async function cognitoSetNewPassword(username, newPassword, session) {
  const res = await fetch(`${COGNITO_DOMAIN}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.RespondToAuthChallenge",
    },
    body: JSON.stringify({
      ChallengeName: "NEW_PASSWORD_REQUIRED",
      ClientId: CLIENT_ID,
      ChallengeResponses: {
        USERNAME: username,
        NEW_PASSWORD: newPassword,
      },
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
  } catch {
    return false;
  }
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
      const res = await fetch(`${COGNITO_DOMAIN}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-amz-json-1.1",
          "X-Amz-Target": "AWSCognitoIdentityProviderService.InitiateAuth",
        },
        body: JSON.stringify({
          AuthFlow: "USER_PASSWORD_AUTH",
          ClientId: CLIENT_ID,
          AuthParameters: {
            USERNAME: username,
            PASSWORD: password,
          },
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
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      const result = await cognitoSetNewPassword(username, newPassword, session);
      if (result?.IdToken) {
        onLogin(result.IdToken, username);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.header}>
          <h1 style={styles.title}>ChartBuddy</h1>
          <p style={styles.subtitle}>Voice to SOAP note in seconds</p>
        </div>

        {stage === "login" && (
          <div style={styles.formBox}>
            <h2 style={styles.formTitle}>Sign In</h2>
            <p style={styles.formSubtitle}>Sign in with your ChartBuddy credentials.</p>

            <div style={styles.fieldGroup}>
              <label style={styles.label}>Username</label>
              <input
                style={styles.input}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your@email.com"
                autoCapitalize="none"
              />
            </div>

            <div style={styles.fieldGroup}>
              <label style={styles.label}>Password</label>
              <input
                style={styles.input}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                onKeyDown={(e) => e.key === "Enter" && handleLoginRaw()}
              />
            </div>

            {error && <div style={styles.error}>{error}</div>}

            <button
              style={username && password ? styles.primaryButtonFull : styles.primaryButtonFullDisabled}
              onClick={handleLoginRaw}
              disabled={loading || !username || !password}
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </div>
        )}

        {stage === "newpassword" && (
          <div style={styles.formBox}>
            <h2 style={styles.formTitle}>Set New Password</h2>
            <p style={styles.formSubtitle}>
              You need to set a new password before continuing.
            </p>

            <div style={styles.fieldGroup}>
              <label style={styles.label}>New Password</label>
              <input
                style={styles.input}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
              />
            </div>

            <div style={styles.fieldGroup}>
              <label style={styles.label}>Confirm New Password</label>
              <input
                style={styles.input}
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                onKeyDown={(e) => e.key === "Enter" && handleSetNewPassword()}
              />
            </div>

            {error && <div style={styles.error}>{error}</div>}

            <button
              style={newPassword && confirmPassword ? styles.primaryButtonFull : styles.primaryButtonFullDisabled}
              onClick={handleSetNewPassword}
              disabled={loading || !newPassword || !confirmPassword}
            >
              {loading ? "Setting password..." : "Set Password & Sign In"}
            </button>
          </div>
        )}

        <div style={styles.footer}>
          🔒 HIPAA-eligible AWS infrastructure · Encrypted at rest
        </div>
      </div>
    </div>
  );
}

function App() {
  const [idToken, setIdToken] = useState(() => {
    const t = sessionStorage.getItem("cb_id_token");
    return t && isTokenValid(t) ? t : null;
  });
  const [nurseUsername, setNurseUsername] = useState(
    () => sessionStorage.getItem("cb_username") || ""
  );

  const [appState, setAppState] = useState("idle");
  const [selectedMode, setSelectedMode] = useState(null);
  const [transcript, setTranscript] = useState("");
  const [soapNote, setSoapNote] = useState(null);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const inactivityTimerRef = useRef(null);

  const handleLogin = (token, username) => {
    sessionStorage.setItem("cb_id_token", token);
    sessionStorage.setItem("cb_username", username);
    setIdToken(token);
    setNurseUsername(username);
  };

  const handleLogout = () => {
    sessionStorage.removeItem("cb_id_token");
    sessionStorage.removeItem("cb_username");
    setIdToken(null);
    setNurseUsername("");
    reset();
  };

  const resetInactivityTimer = useCallback(() => {
    clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = setTimeout(() => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      setTimedOut(true);
      setAppState("idle");
      setTranscript("");
      setSoapNote(null);
      setError("");
      setShowHistory(false);
      setSelectedMode(null);
    }, INACTIVITY_TIMEOUT_MS);
  }, []);

  useEffect(() => {
    if (!idToken) return;
    const events = ["mousemove", "mousedown", "keypress", "touchstart", "scroll"];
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
    setSoapNote(null);
    setTranscript("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await uploadAndProcess(blob);
      };

      mediaRecorder.start();
      setAppState("recording");
    } catch (err) {
      setError("Microphone access denied. Please allow microphone access and try again.");
      setAppState("mode");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setAppState("processing");
    }
  };

  const uploadAndProcess = async (audioBlob) => {
    try {
      setAppState("uploading");
      const presignRes = await axios.post(`${API}/presign`, {
        nurseId: nurseUsername,
        fileType: "audio/webm",
      }, { headers: authHeaders() });
      const { uploadUrl, audioKey } = presignRes.data;

      await axios.put(uploadUrl, audioBlob, {
        headers: { "Content-Type": "audio/webm" },
      });

      setAppState("transcribing");
      const transcribeRes = await axios.post(`${API}/transcribe`, {
        audioKey,
        nurseId: nurseUsername,
      }, { headers: authHeaders() });
      const transcriptText = transcribeRes.data.transcript;
      setTranscript(transcriptText);

      if (!transcriptText || transcriptText.trim() === "") {
        setError("No speech detected. Please try again.");
        setAppState("idle");
        return;
      }

      setAppState("generating");
      const generateRes = await axios.post(`${API}/generate`, {
        transcript: transcriptText,
        nurseId: nurseUsername,
        mode: selectedMode,
        patient: {},
      }, { headers: authHeaders() });
      setSoapNote(generateRes.data);
      setAppState("done");
    } catch (err) {
      setError(`Error: ${err.response?.data?.error || err.message}`);
      setAppState("idle");
    }
  };

  const loadHistory = async () => {
    try {
      const res = await axios.get(`${API}/notes?nurseId=${nurseUsername}`, {
        headers: authHeaders(),
      });
      setNotes(res.data.notes || res.data);
      setShowHistory(true);
    } catch (err) {
      setError("Could not load note history.");
    }
  };

  const reset = () => {
    setAppState("idle");
    setTranscript("");
    setSoapNote(null);
    setError("");
    setShowHistory(false);
    setTimedOut(false);
    setSelectedMode(null);
    resetInactivityTimer();
  };

  const currentMode = MODES.find((m) => m.id === selectedMode);

  const statusMessage = {
    idle: "",
    consent: "",
    mode: "",
    recording: "Recording in progress — speak naturally.",
    processing: "Processing audio...",
    uploading: "Uploading securely to AWS...",
    transcribing: "Transcribing conversation... (20–30 seconds)",
    generating: "Generating note with AI...",
    done: "",
  };

  if (!idToken) return <LoginScreen onLogin={handleLogin} />;

  return (
    <div style={styles.container}>
      <div style={styles.card}>

        {/* Header */}
        <div style={styles.header}>
          <h1 style={styles.title}>ChartBuddy</h1>
          <p style={styles.subtitle}>Voice to clinical note in seconds</p>
          <div style={styles.userBar}>
            <span style={styles.userLabel}>👤 {nurseUsername}</span>
            <button style={styles.logoutButton} onClick={handleLogout}>Sign Out</button>
          </div>
        </div>

        {/* Session timeout banner */}
        {timedOut && (
          <div style={styles.timeoutBanner}>
            🔒 Session expired due to inactivity. All data has been cleared.
          </div>
        )}

        {/* SCREEN 1: Idle */}
        {appState === "idle" && (
          <div style={styles.centeredSection}>
            <p style={styles.instructions}>
              Begin a new patient assessment. You will be asked to confirm
              patient consent before recording starts.
            </p>
            <button style={styles.primaryButton} onClick={() => setAppState("consent")}>
              New Assessment
            </button>
            <button style={styles.ghostButton} onClick={loadHistory}>
              View Note History
            </button>
          </div>
        )}

        {/* SCREEN 2: Consent */}
        {appState === "consent" && (
          <div style={styles.consentBox}>
            <div style={styles.consentIcon}>🔒</div>
            <h2 style={styles.consentTitle}>Recording Consent</h2>
            <p style={styles.consentBody}>
              For accurate charting, this evaluation will be recorded and
              automatically transcribed into a clinical note.
            </p>
            <ul style={styles.consentList}>
              <li>The recording is used only to generate your chart note</li>
              <li>Audio is automatically deleted within 24 hours</li>
              <li>Only the structured note is saved to your record</li>
              <li>This system runs on HIPAA-eligible AWS infrastructure</li>
            </ul>
            <p style={styles.consentPrompt}>
              By tapping <strong>Patient Consents — Continue</strong>, the
              patient confirms they understand and agree to this recording.
            </p>
            <button style={styles.consentButton} onClick={() => setAppState("mode")}>
              Patient Consents — Continue
            </button>
            <button style={styles.ghostButton} onClick={reset}>
              Cancel
            </button>
          </div>
        )}

        {/* SCREEN 3: Mode Selection */}
        {appState === "mode" && (
          <div style={styles.modeBox}>
            <h2 style={styles.modeTitle}>Select Assessment Type</h2>
            <p style={styles.modeSubtitle}>
              Choose the type of documentation for this encounter.
            </p>
            <div style={styles.modeList}>
              {MODES.map((mode) => (
                <button
                  key={mode.id}
                  style={{
                    ...styles.modeCard,
                    ...(selectedMode === mode.id ? styles.modeCardSelected : {}),
                  }}
                  onClick={() => setSelectedMode(mode.id)}
                >
                  <span style={styles.modeIcon}>{mode.icon}</span>
                  <div style={styles.modeText}>
                    <div style={styles.modeLabel}>{mode.label}</div>
                    <div style={styles.modeDescription}>{mode.description}</div>
                  </div>
                  {selectedMode === mode.id && (
                    <span style={styles.modeCheck}>✓</span>
                  )}
                </button>
              ))}
            </div>
            <button
              style={selectedMode ? styles.primaryButtonFull : styles.primaryButtonFullDisabled}
              onClick={() => selectedMode && startRecording()}
              disabled={!selectedMode}
            >
              Start Recording
            </button>
            <button style={styles.ghostButton} onClick={() => setAppState("consent")}>
              Back
            </button>
          </div>
        )}

        {/* SCREEN 4: Recording */}
        {appState === "recording" && (
          <div style={styles.centeredSection}>
            <div style={styles.recordingIndicator}>
              <div style={styles.recordingDot} />
              <span style={styles.recordingLabel}>Recording</span>
            </div>
            {currentMode && (
              <div style={styles.modeBadge}>
                {currentMode.icon} {currentMode.label}
              </div>
            )}
            <p style={styles.instructions}>
              Speak naturally with your patient. Tap Stop when the
              assessment is complete.
            </p>
            <button style={styles.stopButton} onClick={stopRecording}>
              ⏹ Stop Recording
            </button>
          </div>
        )}

        {/* Status messages */}
        {statusMessage[appState] && appState !== "recording" && (
          <div style={styles.status}>{statusMessage[appState]}</div>
        )}

        {/* Error */}
        {error && <div style={styles.error}>{error}</div>}

        {/* Transcript */}
        {transcript && (
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>Conversation Transcript</h3>
            <div style={styles.transcriptBox}>
              {transcript.split('\n').map((line, i) => {
                const isNurse = line.startsWith('Nurse:');
                const isPatient = line.startsWith('Patient:');
                return (
                  <div key={i} style={{
                    ...styles.transcriptLine,
                    background: isNurse ? '#ebf8ff' : isPatient ? '#f0fff4' : 'transparent',
                    borderLeft: isNurse ? '3px solid #3182ce' : isPatient ? '3px solid #38a169' : 'none',
                  }}>
                    {line}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Generated Note */}
        {soapNote && (
          <div style={styles.section}>
            {soapNote.mode && (
              <div style={styles.modeBadge}>
                {MODES.find((m) => m.id === soapNote.mode)?.icon}{" "}
                {MODES.find((m) => m.id === soapNote.mode)?.label}
              </div>
            )}
            <h3 style={styles.sectionTitle}>Clinical Note — Draft</h3>
            <div style={styles.soapBox}>
              <pre style={styles.soapText}>{soapNote.soapNote}</pre>
            </div>
            <div style={styles.disclaimer}>
              ⚠ AI-generated draft. Review and verify before submitting to patient record.
            </div>
            <div style={styles.meta}>
              Note ID: {soapNote.noteId} · {new Date(soapNote.timestamp).toLocaleString()}
            </div>
          </div>
        )}

        {/* Actions after done */}
        {appState === "done" && (
          <div style={styles.actions}>
            <button style={styles.secondaryButton} onClick={reset}>
              New Assessment
            </button>
            <button style={styles.secondaryButton} onClick={loadHistory}>
              View History
            </button>
          </div>
        )}

        {/* Note History */}
        {showHistory && (
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>Note History</h3>
            {notes.length === 0 && (
              <p style={styles.muted}>No saved notes yet.</p>
            )}
            {notes.map((note) => (
              <div key={note.noteId} style={styles.historyItem}>
                <div style={styles.historyMode}>
                  {MODES.find((m) => m.id === note.mode)?.icon || "📋"}{" "}
                  {MODES.find((m) => m.id === note.mode)?.label || "Assessment"}
                </div>
                <div style={styles.historyMeta}>
                  {new Date(note.timestamp).toLocaleString()} · {note.status}
                </div>
                <p style={styles.historyTranscript}>
                  {note.transcript?.slice(0, 120)}...
                </p>
              </div>
            ))}
            <button style={styles.ghostButton} onClick={() => setShowHistory(false)}>
              Close History
            </button>
          </div>
        )}

        {/* Footer */}
        <div style={styles.footer}>
          🔒 Audio deleted after 24hrs · Notes encrypted at rest · HIPAA-eligible AWS infrastructure
        </div>

      </div>
    </div>
  );
}

const styles = {
  container: {
    minHeight: "100vh",
    background: "#f0f4f8",
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    padding: "2rem 1rem",
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  card: {
    background: "#fff",
    borderRadius: "16px",
    padding: "2rem",
    maxWidth: "560px",
    width: "100%",
    boxShadow: "0 4px 24px rgba(0,0,0,0.08)",
  },
  header: { textAlign: "center", marginBottom: "2rem" },
  title: { fontSize: "1.8rem", fontWeight: "700", color: "#1a365d", margin: 0 },
  subtitle: { color: "#718096", marginTop: "0.25rem", fontSize: "0.95rem" },
  userBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.75rem",
    marginTop: "0.75rem",
  },
  userLabel: { fontSize: "0.82rem", color: "#718096" },
  logoutButton: {
    background: "transparent",
    color: "#e53e3e",
    border: "1px solid #fed7d7",
    borderRadius: "6px",
    padding: "0.25rem 0.65rem",
    fontSize: "0.78rem",
    cursor: "pointer",
  },
  centeredSection: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1rem",
    marginBottom: "1rem",
  },
  instructions: {
    color: "#4a5568",
    textAlign: "center",
    fontSize: "0.95rem",
    lineHeight: "1.6",
    maxWidth: "400px",
  },
  formBox: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    marginBottom: "1rem",
  },
  formTitle: {
    fontSize: "1.2rem",
    fontWeight: "600",
    color: "#1a365d",
    margin: 0,
  },
  formSubtitle: {
    color: "#718096",
    fontSize: "0.88rem",
    margin: 0,
  },
  fieldGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "0.35rem",
  },
  label: {
    fontSize: "0.88rem",
    fontWeight: "600",
    color: "#2d3748",
  },
  input: {
    border: "1px solid #e2e8f0",
    borderRadius: "8px",
    padding: "0.65rem 0.85rem",
    fontSize: "0.95rem",
    color: "#2d3748",
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
    background: "#fff",
  },
  modeBox: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    marginBottom: "1rem",
  },
  modeTitle: {
    fontSize: "1.2rem",
    fontWeight: "600",
    color: "#1a365d",
    margin: 0,
  },
  modeSubtitle: {
    color: "#718096",
    fontSize: "0.88rem",
    margin: 0,
  },
  modeList: {
    display: "flex",
    flexDirection: "column",
    gap: "0.65rem",
  },
  modeCard: {
    display: "flex",
    alignItems: "center",
    gap: "1rem",
    background: "#f7fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "0.9rem 1rem",
    cursor: "pointer",
    textAlign: "left",
    width: "100%",
  },
  modeCardSelected: {
    background: "#ebf8ff",
    border: "1px solid #3182ce",
  },
  modeIcon: { fontSize: "1.5rem" },
  modeText: { flex: 1 },
  modeLabel: {
    fontSize: "0.95rem",
    fontWeight: "600",
    color: "#2d3748",
  },
  modeDescription: {
    fontSize: "0.8rem",
    color: "#718096",
    marginTop: "0.15rem",
  },
  modeCheck: {
    color: "#3182ce",
    fontWeight: "700",
    fontSize: "1rem",
  },
  modeBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.4rem",
    background: "#ebf8ff",
    border: "1px solid #bee3f8",
    borderRadius: "6px",
    padding: "0.35rem 0.75rem",
    fontSize: "0.82rem",
    color: "#2b6cb0",
    fontWeight: "500",
    marginBottom: "0.5rem",
    alignSelf: "center",
  },
  primaryButtonFull: {
    width: "100%",
    background: "#3182ce",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    padding: "0.85rem",
    fontSize: "0.95rem",
    fontWeight: "600",
    cursor: "pointer",
  },
  primaryButtonFullDisabled: {
    width: "100%",
    background: "#bee3f8",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    padding: "0.85rem",
    fontSize: "0.95rem",
    fontWeight: "600",
    cursor: "not-allowed",
  },
  consentBox: {
    background: "#f7fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    padding: "1.5rem",
    marginBottom: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
  },
  consentIcon: { fontSize: "2rem", textAlign: "center" },
  consentTitle: {
    fontSize: "1.2rem",
    fontWeight: "600",
    color: "#1a365d",
    textAlign: "center",
    margin: 0,
  },
  consentBody: {
    color: "#4a5568",
    fontSize: "0.95rem",
    lineHeight: "1.6",
    margin: 0,
  },
  consentList: {
    color: "#4a5568",
    fontSize: "0.88rem",
    lineHeight: "2",
    paddingLeft: "1.25rem",
    margin: 0,
  },
  consentPrompt: {
    color: "#718096",
    fontSize: "0.85rem",
    textAlign: "center",
    margin: 0,
  },
  consentButton: {
    width: "100%",
    background: "#276749",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    padding: "0.85rem",
    fontSize: "0.95rem",
    fontWeight: "600",
    cursor: "pointer",
  },
  recordingIndicator: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    marginBottom: "0.5rem",
  },
  recordingDot: {
    width: "12px",
    height: "12px",
    borderRadius: "50%",
    background: "#e53e3e",
    animation: "pulse 1s infinite",
  },
  recordingLabel: { color: "#e53e3e", fontWeight: "600", fontSize: "1rem" },
  stopButton: {
    background: "#e53e3e",
    color: "#fff",
    border: "none",
    borderRadius: "50px",
    padding: "1rem 2.5rem",
    fontSize: "1.1rem",
    fontWeight: "600",
    cursor: "pointer",
    minWidth: "220px",
  },
  primaryButton: {
    background: "#3182ce",
    color: "#fff",
    border: "none",
    borderRadius: "50px",
    padding: "1rem 2.5rem",
    fontSize: "1.1rem",
    fontWeight: "600",
    cursor: "pointer",
    minWidth: "220px",
  },
  ghostButton: {
    background: "transparent",
    color: "#718096",
    border: "1px solid #e2e8f0",
    borderRadius: "8px",
    padding: "0.6rem 1.25rem",
    fontSize: "0.9rem",
    cursor: "pointer",
    alignSelf: "center",
  },
  status: {
    textAlign: "center",
    color: "#3182ce",
    padding: "0.75rem",
    background: "#ebf8ff",
    borderRadius: "8px",
    marginBottom: "1rem",
    fontSize: "0.9rem",
  },
  error: {
    textAlign: "center",
    color: "#c53030",
    padding: "0.75rem",
    background: "#fff5f5",
    borderRadius: "8px",
    marginBottom: "1rem",
    fontSize: "0.9rem",
  },
  timeoutBanner: {
    background: "#fff5f5",
    border: "1px solid #fc8181",
    borderRadius: "8px",
    padding: "0.75rem 1rem",
    color: "#c53030",
    fontSize: "0.88rem",
    textAlign: "center",
    marginBottom: "1rem",
  },
  section: {
    marginTop: "1.5rem",
    borderTop: "1px solid #e2e8f0",
    paddingTop: "1.5rem",
  },
  sectionTitle: {
    fontSize: "1rem",
    fontWeight: "600",
    color: "#2d3748",
    marginBottom: "0.75rem",
  },
  transcriptBox: {
    background: "#f7fafc",
    borderRadius: "8px",
    padding: "0.75rem",
    border: "1px solid #e2e8f0",
    display: "flex",
    flexDirection: "column",
    gap: "0.4rem",
  },
  transcriptLine: {
    padding: "0.4rem 0.6rem",
    borderRadius: "4px",
    fontSize: "0.88rem",
    color: "#2d3748",
    lineHeight: "1.5",
  },
  soapBox: {
    background: "#f7fafc",
    borderRadius: "8px",
    padding: "1rem",
    border: "1px solid #e2e8f0",
  },
  soapText: {
    whiteSpace: "pre-wrap",
    fontFamily: "inherit",
    fontSize: "0.88rem",
    color: "#2d3748",
    margin: 0,
    lineHeight: "1.7",
  },
  disclaimer: {
    marginTop: "0.75rem",
    color: "#b7791f",
    fontSize: "0.8rem",
    background: "#fffff0",
    padding: "0.5rem 0.75rem",
    borderRadius: "6px",
    border: "1px solid #f6e05e",
  },
  meta: { marginTop: "0.5rem", color: "#a0aec0", fontSize: "0.75rem" },
  actions: {
    display: "flex",
    gap: "1rem",
    marginTop: "1.5rem",
    justifyContent: "center",
  },
  secondaryButton: {
    background: "#edf2f7",
    color: "#2d3748",
    border: "none",
    borderRadius: "8px",
    padding: "0.6rem 1.25rem",
    fontSize: "0.9rem",
    fontWeight: "500",
    cursor: "pointer",
  },
  historyItem: {
    background: "#f7fafc",
    borderRadius: "8px",
    padding: "0.75rem",
    marginBottom: "0.75rem",
    border: "1px solid #e2e8f0",
  },
  historyMode: {
    fontWeight: "600",
    color: "#2d3748",
    fontSize: "0.88rem",
    marginBottom: "0.15rem",
  },
  historyMeta: { fontSize: "0.75rem", color: "#a0aec0", marginBottom: "0.25rem" },
  historyTranscript: { fontSize: "0.85rem", color: "#4a5568", margin: 0 },
  muted: { color: "#a0aec0", fontSize: "0.9rem" },
  footer: {
    marginTop: "2rem",
    textAlign: "center",
    fontSize: "0.75rem",
    color: "#a0aec0",
    borderTop: "1px solid #e2e8f0",
    paddingTop: "1rem",
  },
};

export default App;
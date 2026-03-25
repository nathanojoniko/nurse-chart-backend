import { useState, useRef } from "react";
import axios from "axios";

const API = import.meta.env.VITE_API_URL;

function App() {
  const [authState, setAuthState] = useState("login");
  const [idToken, setIdToken] = useState(null);
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [appState, setAppState] = useState("idle");
  const [transcript, setTranscript] = useState("");
  const [soapNote, setSoapNote] = useState(null);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const callApi = async (method, path, data) => {
    try {
      return await axios({
        method,
        url: `${API}${path}`,
        data,
        headers: { Authorization: `Bearer ${idToken}` },
      });
    } catch (err) {
      if (err.response?.status === 401) {
        handleLogout();
        throw new Error("Session expired. Please log in again.");
      }
      throw err;
    }
  };

  const handleLogin = async () => {
    setAuthError("");
    setAuthLoading(true);
    try {
      const res = await axios.post(`${API}/auth/login`, { email, password });
      if (res.data.challenge === "NEW_PASSWORD_REQUIRED") {
        setSession(res.data.session);
        setAuthState("force_new_password");
      } else {
        setIdToken(res.data.idToken);
        setAuthState("authenticated");
      }
    } catch (err) {
      setAuthError(err.response?.data?.error || "Login failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSetNewPassword = async () => {
    setAuthError("");
    setAuthLoading(true);
    try {
      const res = await axios.post(`${API}/auth/set-password`, {
        email,
        newPassword,
        session,
      });
      setIdToken(res.data.idToken);
      setAuthState("authenticated");
    } catch (err) {
      setAuthError(err.response?.data?.error || "Could not set password");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setIdToken(null);
    setAuthState("login");
    setEmail("");
    setPassword("");
    reset();
  };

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
    } catch {
      setError("Microphone access denied.");
      setAppState("consent");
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
      const presignRes = await callApi("post", "/presign", {});
      const { uploadUrl, audioKey } = presignRes.data;

      await axios.put(uploadUrl, audioBlob, {
        headers: { "Content-Type": "audio/webm" },
      });

      setAppState("transcribing");
      const transcribeRes = await callApi("post", "/transcribe", { audioKey });
      const transcriptText = transcribeRes.data.transcript;
      setTranscript(transcriptText);

      if (!transcriptText?.trim()) {
        setError("No speech detected. Please try again.");
        setAppState("idle");
        return;
      }

      setAppState("generating");
      const generateRes = await callApi("post", "/generate", {
        transcript: transcriptText,
      });
      setSoapNote(generateRes.data);
      setAppState("done");
    } catch (err) {
      setError(err.message || "An error occurred.");
      setAppState("idle");
    }
  };

  const loadHistory = async () => {
    try {
      const res = await callApi("get", "/notes");
      setNotes(res.data.notes || []);
      setShowHistory(true);
    } catch {
      setError("Could not load note history.");
    }
  };

  const reset = () => {
    setAppState("idle");
    setTranscript("");
    setSoapNote(null);
    setError("");
    setShowHistory(false);
  };

  // ── Login screen ────────────────────────────────────────────────────────────

  if (authState === "login") {
    return (
      <div style={styles.container}>
        <div style={styles.card}>
          <div style={styles.header}>
            <h1 style={styles.title}>ChartBuddy</h1>
            <p style={styles.subtitle}>Sign in to your account</p>
          </div>
          <div style={styles.centeredSection}>
            <input
              style={styles.input}
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLogin()}
            />
            <input
              style={styles.input}
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLogin()}
            />
            {authError && <div style={styles.error}>{authError}</div>}
            <button style={styles.primaryButton} onClick={handleLogin} disabled={authLoading}>
              {authLoading ? "Signing in..." : "Sign In"}
            </button>
          </div>
          <div style={styles.footer}>
            🔒 HIPAA-eligible AWS infrastructure
          </div>
        </div>
      </div>
    );
  }

  // ── Force new password screen ───────────────────────────────────────────────

  if (authState === "force_new_password") {
    return (
      <div style={styles.container}>
        <div style={styles.card}>
          <div style={styles.header}>
            <h1 style={styles.title}>ChartBuddy</h1>
            <p style={styles.subtitle}>Set a new password to continue</p>
          </div>
          <div style={styles.centeredSection}>
            <input
              style={styles.input}
              type="password"
              placeholder="New password (8+ chars, upper, lower, number)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSetNewPassword()}
            />
            {authError && <div style={styles.error}>{authError}</div>}
            <button style={styles.primaryButton} onClick={handleSetNewPassword} disabled={authLoading}>
              {authLoading ? "Setting password..." : "Set Password"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Main app ────────────────────────────────────────────────────────────────

  const statusMessage = {
    idle: "", consent: "",
    recording: "Recording in progress — speak naturally.",
    processing: "Processing audio...",
    uploading: "Uploading securely to AWS...",
    transcribing: "Transcribing conversation... (20–30 seconds)",
    generating: "Generating note with AI...",
    done: "",
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.header}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h1 style={styles.title}>ChartBuddy</h1>
              <p style={styles.subtitle}>Voice to clinical note in seconds</p>
            </div>
            <button style={styles.ghostButton} onClick={handleLogout}>Sign Out</button>
          </div>
        </div>

        {appState === "idle" && (
          <div style={styles.centeredSection}>
            <p style={styles.instructions}>Begin a new patient assessment.</p>
            <button style={styles.primaryButton} onClick={() => setAppState("consent")}>
              New Assessment
            </button>
            <button style={styles.ghostButton} onClick={loadHistory}>
              View Note History
            </button>
          </div>
        )}

        {appState === "consent" && (
          <div style={styles.consentBox}>
            <div style={styles.consentIcon}>🔒</div>
            <h2 style={styles.consentTitle}>Recording Consent</h2>
            <p style={styles.consentBody}>
              For accurate charting, this evaluation will be recorded and
              automatically transcribed into a clinical note.
            </p>
            <ul style={styles.consentList}>
              <li>Recording is used only to generate your chart note</li>
              <li>Audio is automatically deleted within 24 hours</li>
              <li>Only the structured note is saved to your record</li>
              <li>This system runs on HIPAA-eligible AWS infrastructure</li>
            </ul>
            <p style={styles.consentPrompt}>
              By tapping <strong>Patient Consents — Start Recording</strong>, the
              patient confirms they understand and agree.
            </p>
            <button style={styles.consentButton} onClick={startRecording}>
              Patient Consents — Start Recording
            </button>
            <button style={styles.ghostButton} onClick={reset}>Cancel</button>
          </div>
        )}

        {appState === "recording" && (
          <div style={styles.centeredSection}>
            <div style={styles.recordingIndicator}>
              <div style={styles.recordingDot} />
              <span style={styles.recordingLabel}>Recording</span>
            </div>
            <p style={styles.instructions}>Speak naturally. Tap Stop when done.</p>
            <button style={styles.stopButton} onClick={stopRecording}>
              ⏹ Stop Recording
            </button>
          </div>
        )}

        {statusMessage[appState] && appState !== "recording" && (
          <div style={styles.status}>{statusMessage[appState]}</div>
        )}

        {error && <div style={styles.error}>{error}</div>}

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

        {soapNote && (
          <div style={styles.section}>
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

        {appState === "done" && (
          <div style={styles.actions}>
            <button style={styles.secondaryButton} onClick={reset}>New Assessment</button>
            <button style={styles.secondaryButton} onClick={loadHistory}>View History</button>
          </div>
        )}

        {showHistory && (
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>Note History</h3>
            {notes.length === 0 && <p style={styles.muted}>No saved notes yet.</p>}
            {notes.map((note) => (
              <div key={note.noteId} style={styles.historyItem}>
                <div style={styles.historyMeta}>
                  {new Date(note.timestamp).toLocaleString()} · {note.status}
                </div>
                <p style={styles.historyTranscript}>{note.transcript?.slice(0, 120)}...</p>
              </div>
            ))}
            <button style={styles.ghostButton} onClick={() => setShowHistory(false)}>
              Close History
            </button>
          </div>
        )}

        <div style={styles.footer}>
          🔒 Audio deleted after 24hrs · Notes encrypted at rest · HIPAA-eligible AWS infrastructure
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: { minHeight:"100vh", background:"#f0f4f8", display:"flex", alignItems:"flex-start", justifyContent:"center", padding:"2rem 1rem", fontFamily:"'Segoe UI', system-ui, sans-serif" },
  card: { background:"#fff", borderRadius:"16px", padding:"2rem", maxWidth:"560px", width:"100%", boxShadow:"0 4px 24px rgba(0,0,0,0.08)" },
  header: { marginBottom:"2rem" },
  title: { fontSize:"1.8rem", fontWeight:"700", color:"#1a365d", margin:0 },
  subtitle: { color:"#718096", marginTop:"0.25rem", fontSize:"0.95rem" },
  centeredSection: { display:"flex", flexDirection:"column", alignItems:"center", gap:"1rem", marginBottom:"1rem" },
  instructions: { color:"#4a5568", textAlign:"center", fontSize:"0.95rem", lineHeight:"1.6", maxWidth:"400px" },
  input: { width:"100%", padding:"0.75rem 1rem", border:"1px solid #e2e8f0", borderRadius:"8px", fontSize:"1rem", boxSizing:"border-box", outline:"none" },
  consentBox: { background:"#f7fafc", border:"1px solid #e2e8f0", borderRadius:"12px", padding:"1.5rem", marginBottom:"1rem" },
  consentIcon: { fontSize:"2rem", textAlign:"center", marginBottom:"0.5rem" },
  consentTitle: { fontSize:"1.2rem", fontWeight:"600", color:"#1a365d", textAlign:"center", margin:"0 0 0.75rem" },
  consentBody: { color:"#4a5568", fontSize:"0.95rem", lineHeight:"1.6", marginBottom:"1rem" },
  consentList: { color:"#4a5568", fontSize:"0.88rem", lineHeight:"2", paddingLeft:"1.25rem", marginBottom:"1rem" },
  consentPrompt: { color:"#718096", fontSize:"0.85rem", textAlign:"center", marginBottom:"1rem" },
  consentButton: { width:"100%", background:"#276749", color:"#fff", border:"none", borderRadius:"8px", padding:"0.85rem", fontSize:"0.95rem", fontWeight:"600", cursor:"pointer", marginBottom:"0.5rem" },
  recordingIndicator: { display:"flex", alignItems:"center", gap:"0.5rem", marginBottom:"0.5rem" },
  recordingDot: { width:"12px", height:"12px", borderRadius:"50%", background:"#e53e3e" },
  recordingLabel: { color:"#e53e3e", fontWeight:"600", fontSize:"1rem" },
  stopButton: { background:"#e53e3e", color:"#fff", border:"none", borderRadius:"50px", padding:"1rem 2.5rem", fontSize:"1.1rem", fontWeight:"600", cursor:"pointer", minWidth:"220px" },
  primaryButton: { background:"#3182ce", color:"#fff", border:"none", borderRadius:"50px", padding:"1rem 2.5rem", fontSize:"1.1rem", fontWeight:"600", cursor:"pointer", minWidth:"220px" },
  ghostButton: { background:"transparent", color:"#718096", border:"1px solid #e2e8f0", borderRadius:"8px", padding:"0.6rem 1.25rem", fontSize:"0.9rem", cursor:"pointer" },
  status: { textAlign:"center", color:"#3182ce", padding:"0.75rem", background:"#ebf8ff", borderRadius:"8px", marginBottom:"1rem", fontSize:"0.9rem" },
  error: { textAlign:"center", color:"#c53030", padding:"0.75rem", background:"#fff5f5", borderRadius:"8px", marginBottom:"1rem", fontSize:"0.9rem" },
  section: { marginTop:"1.5rem", borderTop:"1px solid #e2e8f0", paddingTop:"1.5rem" },
  sectionTitle: { fontSize:"1rem", fontWeight:"600", color:"#2d3748", marginBottom:"0.75rem" },
  transcriptBox: { background:"#f7fafc", borderRadius:"8px", padding:"0.75rem", border:"1px solid #e2e8f0", display:"flex", flexDirection:"column", gap:"0.4rem" },
  transcriptLine: { padding:"0.4rem 0.6rem", borderRadius:"4px", fontSize:"0.88rem", color:"#2d3748", lineHeight:"1.5" },
  soapBox: { background:"#f7fafc", borderRadius:"8px", padding:"1rem", border:"1px solid #e2e8f0" },
  soapText: { whiteSpace:"pre-wrap", fontFamily:"inherit", fontSize:"0.88rem", color:"#2d3748", margin:0, lineHeight:"1.7" },
  disclaimer: { marginTop:"0.75rem", color:"#b7791f", fontSize:"0.8rem", background:"#fffff0", padding:"0.5rem 0.75rem", borderRadius:"6px", border:"1px solid #f6e05e" },
  meta: { marginTop:"0.5rem", color:"#a0aec0", fontSize:"0.75rem" },
  actions: { display:"flex", gap:"1rem", marginTop:"1.5rem", justifyContent:"center" },
  secondaryButton: { background:"#edf2f7", color:"#2d3748", border:"none", borderRadius:"8px", padding:"0.6rem 1.25rem", fontSize:"0.9rem", fontWeight:"500", cursor:"pointer" },
  historyItem: { background:"#f7fafc", borderRadius:"8px", padding:"0.75rem", marginBottom:"0.75rem", border:"1px solid #e2e8f0" },
  historyMeta: { fontSize:"0.75rem", color:"#a0aec0", marginBottom:"0.25rem" },
  historyTranscript: { fontSize:"0.85rem", color:"#4a5568", margin:0 },
  muted: { color:"#a0aec0", fontSize:"0.9rem" },
  footer: { marginTop:"2rem", textAlign:"center", fontSize:"0.75rem", color:"#a0aec0", borderTop:"1px solid #e2e8f0", paddingTop:"1rem" },
};

export default App;
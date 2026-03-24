import { useState, useRef } from "react";
import axios from "axios";

const API = "https://jawils58j2.execute-api.us-east-1.amazonaws.com/dev";

const NURSE_ID = "nurse-001";

function App() {
  const [appState, setAppState] = useState("idle");
  const [transcript, setTranscript] = useState("");
  const [soapNote, setSoapNote] = useState(null);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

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
      setAppState("idle");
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
      // Step 1: Get presigned URL
      setAppState("uploading");
      const presignRes = await axios.post(`${API}/presign`, {
        nurseId: NURSE_ID,
        fileType: "audio/webm",
      });
      const { uploadUrl, audioKey } = presignRes.data;

      // Step 2: Upload audio directly to S3
      await axios.put(uploadUrl, audioBlob, {
        headers: { "Content-Type": "audio/webm" },
      });

      // Step 3: Transcribe
      setAppState("transcribing");
      const transcribeRes = await axios.post(`${API}/transcribe`, {
        audioKey,
        nurseId: NURSE_ID,
      });
      const transcriptText = transcribeRes.data.transcript;
      setTranscript(transcriptText);

      if (!transcriptText || transcriptText.trim() === "") {
        setError("No speech detected. Please try speaking clearly into the microphone.");
        setAppState("idle");
        return;
      }

      // Step 4: Generate SOAP note
      setAppState("generating");
      const generateRes = await axios.post(`${API}/generate`, {
        transcript: transcriptText,
        nurseId: NURSE_ID,
      });
      setSoapNote(generateRes.data);
      setAppState("done");
    } catch (err) {
      setError(`Error: ${err.response?.data?.error || err.message}`);
      setAppState("idle");
    }
  };

  const loadHistory = async () => {
    try {
      const res = await axios.get(`${API}/notes?nurseId=${NURSE_ID}`);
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
  };

  const statusMessage = {
    idle: "",
    recording: "Recording... tap Stop when finished.",
    processing: "Processing audio...",
    uploading: "Uploading securely to AWS...",
    transcribing: "Transcribing speech... (20-30 seconds)",
    generating: "Generating SOAP note with AI...",
    done: "",
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        {/* Header */}
        <div style={styles.header}>
          <h1 style={styles.title}>NurseChart AI</h1>
          <p style={styles.subtitle}>Voice to SOAP note in seconds</p>
        </div>

        {/* Record Button */}
        {(appState === "idle" || appState === "recording") && (
          <div style={styles.recordSection}>
            <button
              style={{
                ...styles.recordButton,
                background: appState === "recording" ? "#e53e3e" : "#3182ce",
              }}
              onClick={appState === "recording" ? stopRecording : startRecording}
            >
              {appState === "recording" ? "⏹ Stop" : "🎙 Start Assessment"}
            </button>
            {appState === "recording" && (
              <div style={styles.pulse}>● Recording</div>
            )}
          </div>
        )}

        {/* Status */}
        {statusMessage[appState] && (
          <div style={styles.status}>{statusMessage[appState]}</div>
        )}

        {/* Error */}
        {error && <div style={styles.error}>{error}</div>}

        {/* Transcript */}
        {transcript && (
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>Transcript</h3>
            <p style={styles.transcriptText}>{transcript}</p>
          </div>
        )}

        {/* SOAP Note */}
        {soapNote && (
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>SOAP Note — Draft</h3>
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

        {/* Actions */}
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

        {/* History */}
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
            <button style={styles.secondaryButton} onClick={() => setShowHistory(false)}>
              Close
            </button>
          </div>
        )}

        {/* Footer */}
        <div style={styles.footer}>
          🔒 Audio deleted after 24hrs · Notes encrypted at rest · AWS HIPAA-eligible infrastructure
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
  recordSection: { display: "flex", flexDirection: "column", alignItems: "center", gap: "1rem", marginBottom: "1.5rem" },
  recordButton: {
    color: "#fff",
    border: "none",
    borderRadius: "50px",
    padding: "1rem 2.5rem",
    fontSize: "1.1rem",
    fontWeight: "600",
    cursor: "pointer",
    transition: "background 0.2s",
    minWidth: "220px",
  },
  pulse: { color: "#e53e3e", fontWeight: "600", fontSize: "0.9rem", animation: "pulse 1s infinite" },
  status: { textAlign: "center", color: "#3182ce", padding: "0.75rem", background: "#ebf8ff", borderRadius: "8px", marginBottom: "1rem", fontSize: "0.9rem" },
  error: { textAlign: "center", color: "#c53030", padding: "0.75rem", background: "#fff5f5", borderRadius: "8px", marginBottom: "1rem", fontSize: "0.9rem" },
  section: { marginTop: "1.5rem", borderTop: "1px solid #e2e8f0", paddingTop: "1.5rem" },
  sectionTitle: { fontSize: "1rem", fontWeight: "600", color: "#2d3748", marginBottom: "0.75rem" },
  transcriptText: { color: "#4a5568", lineHeight: "1.6", fontSize: "0.9rem", background: "#f7fafc", padding: "0.75rem", borderRadius: "8px" },
  soapBox: { background: "#f7fafc", borderRadius: "8px", padding: "1rem", border: "1px solid #e2e8f0" },
  soapText: { whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "0.88rem", color: "#2d3748", margin: 0, lineHeight: "1.7" },
  disclaimer: { marginTop: "0.75rem", color: "#b7791f", fontSize: "0.8rem", background: "#fffff0", padding: "0.5rem 0.75rem", borderRadius: "6px", border: "1px solid #f6e05e" },
  meta: { marginTop: "0.5rem", color: "#a0aec0", fontSize: "0.75rem" },
  actions: { display: "flex", gap: "1rem", marginTop: "1.5rem", justifyContent: "center" },
  secondaryButton: { background: "#edf2f7", color: "#2d3748", border: "none", borderRadius: "8px", padding: "0.6rem 1.25rem", fontSize: "0.9rem", fontWeight: "500", cursor: "pointer" },
  historyItem: { background: "#f7fafc", borderRadius: "8px", padding: "0.75rem", marginBottom: "0.75rem", border: "1px solid #e2e8f0" },
  historyMeta: { fontSize: "0.75rem", color: "#a0aec0", marginBottom: "0.25rem" },
  historyTranscript: { fontSize: "0.85rem", color: "#4a5568", margin: 0 },
  muted: { color: "#a0aec0", fontSize: "0.9rem" },
  footer: { marginTop: "2rem", textAlign: "center", fontSize: "0.75rem", color: "#a0aec0", borderTop: "1px solid #e2e8f0", paddingTop: "1rem" },
};

export default App;

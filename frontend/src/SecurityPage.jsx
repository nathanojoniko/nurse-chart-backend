import {
  BRAND,
  SUPPORT_EMAIL,
  SUPPORT_RESPONSE,
  RETENTION_HOURS,
  TRUST_POINTS,
} from "./siteContent";

const C = {
  navy: "#0a1628",
  navyMid: "#112240",
  navyLight: "#1d3461",
  teal: "#0ea5e9",
  tealBright: "#38bdf8",
  tealLight: "#e0f2fe",
  tealBorder: "#bae6fd",
  white: "#ffffff",
  offWhite: "#f8fafc",
  border: "#e2e8f0",
  text: "#0f172a",
  textMuted: "#64748b",
};

const font = { body: "'DM Sans', 'Segoe UI', system-ui, sans-serif" };

function Card({ children, style }) {
  return (
    <div style={{
      background: C.white,
      border: `1px solid ${C.border}`,
      borderRadius: 18,
      padding: 24,
      boxShadow: "0 20px 50px rgba(15,23,42,0.06)",
      ...style,
    }}>
      {children}
    </div>
  );
}

function SectionTitle({ eyebrow, title, subtitle, dark }) {
  return (
    <div style={{ maxWidth: 760, margin: "0 auto", textAlign: "center" }}>
      <div style={{
        display: "inline-block",
        fontSize: 13,
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        color: dark ? C.tealBright : C.teal,
        marginBottom: 12,
      }}>
        {eyebrow}
      </div>
      <h1 style={{
        fontSize: "clamp(34px, 5vw, 52px)",
        lineHeight: 1.08,
        letterSpacing: "-1px",
        margin: "0 0 14px",
        color: dark ? C.white : C.text,
      }}>
        {title}
      </h1>
      <p style={{
        fontSize: 17,
        lineHeight: 1.65,
        margin: 0,
        color: dark ? "rgba(255,255,255,0.72)" : C.textMuted,
      }}>
        {subtitle}
      </p>
    </div>
  );
}

export default function SecurityPage() {
  return (
    <div style={{ minHeight: "100vh", background: C.offWhite, color: C.text, fontFamily: font.body }}>
      <section style={{
        padding: "72px 24px 64px",
        background: `linear-gradient(160deg, ${C.navy} 0%, ${C.navyMid} 60%, ${C.navyLight} 100%)`,
      }}>
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <a href="/" style={{ color: "rgba(255,255,255,0.72)", textDecoration: "none", fontSize: 14 }}>
            ← Back to home
          </a>
          <div style={{ marginTop: 18 }}>
            <SectionTitle
              eyebrow="Security"
              title="Public security and compliance overview"
              subtitle={`${BRAND} is built as a short-lived staging workflow for draft clinical documentation. We keep public claims precise so teams know exactly what the product does today.`}
              dark
            />
          </div>
        </div>
      </section>

      <section style={{ padding: "40px 24px 24px" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
          {[
            ["HIPAA-eligible services", "Deployed on HIPAA-eligible AWS services.", "We describe the infrastructure category, not a blanket compliance certification."],
            ["Encryption", "Data is encrypted in transit and at rest.", "Public copy avoids unsupported implementation details beyond that scope."],
            ["Short retention", `Audio, transcripts, and generated notes are purged within ${RETENTION_HOURS} hours.`, "This product is intentionally short-lived by design."],
            ["Authenticated access", "Users access the application through authenticated accounts.", "Administrative access is limited to authorized organization users."],
          ].map(([title, body, note]) => (
            <Card key={title}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{title}</div>
              <div style={{ fontSize: 14, lineHeight: 1.65, color: C.textMuted, marginBottom: 10 }}>{body}</div>
              <div style={{ fontSize: 12, lineHeight: 1.55, color: C.textMuted }}>{note}</div>
            </Card>
          ))}
        </div>
      </section>

      <section style={{ padding: "24px 24px 72px" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 20 }} className="security-grid">
          <Card>
            <h2 style={{ fontSize: 24, margin: "0 0 12px", letterSpacing: "-0.5px" }}>How ChartBuddy fits the workflow</h2>
            <p style={{ fontSize: 15, lineHeight: 1.7, color: C.textMuted, margin: "0 0 14px" }}>
              {BRAND} is designed to help clinicians move from bedside conversation to reviewed draft note quickly. It is not positioned as a longer-lived chart archive or the legal system of record.
            </p>
            <ul style={{ margin: 0, paddingLeft: 20, color: C.textMuted, fontSize: 15, lineHeight: 1.7 }}>
              {TRUST_POINTS.map((point) => (
                <li key={point} style={{ marginBottom: 8 }}>{point}</li>
              ))}
            </ul>
          </Card>

          <Card>
            <h2 style={{ fontSize: 24, margin: "0 0 12px", letterSpacing: "-0.5px" }}>Support and diligence</h2>
            <p style={{ fontSize: 15, lineHeight: 1.7, color: C.textMuted, margin: "0 0 14px" }}>
              Security, trust, and support questions can be sent to <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: C.teal }}>{SUPPORT_EMAIL}</a>.
            </p>
            <p style={{ fontSize: 15, lineHeight: 1.7, color: C.textMuted, margin: "0 0 14px" }}>
              {SUPPORT_RESPONSE}
            </p>
            <div style={{ background: C.tealLight, border: `1px solid ${C.tealBorder}`, borderRadius: 14, padding: 16, fontSize: 14, lineHeight: 1.65, color: C.textMuted }}>
              We do not make blanket claims that {BRAND} is "certified," "fully compliant," or a full EHR replacement. Our public materials should stay limited to the controls and workflow boundaries we can explain clearly.
            </div>
          </Card>
        </div>
      </section>

      <style>{`
        @media (max-width: 860px) {
          .security-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

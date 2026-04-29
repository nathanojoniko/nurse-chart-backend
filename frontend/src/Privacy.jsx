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
  white: "#ffffff",
  offWhite: "#f8fafc",
  border: "#e2e8f0",
  text: "#0f172a",
  textMuted: "#64748b",
};

const font = { body: "'DM Sans', 'Segoe UI', system-ui, sans-serif" };

function Page({ title, intro, children }) {
  return (
    <div style={{ minHeight: "100vh", background: C.offWhite, color: C.text, fontFamily: font.body }}>
      <div style={{
        background: `linear-gradient(160deg, ${C.navy} 0%, ${C.navyMid} 60%, ${C.navyLight} 100%)`,
        color: C.white,
        padding: "72px 24px 56px",
      }}>
        <div style={{ maxWidth: 900, margin: "0 auto" }}>
          <a href="/" style={{ color: "rgba(255,255,255,0.72)", textDecoration: "none", fontSize: 14 }}>
            ← Back to home
          </a>
          <div style={{ marginTop: 18, fontSize: 13, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.tealBright }}>
            Privacy
          </div>
          <h1 style={{ fontSize: "clamp(34px, 5vw, 52px)", lineHeight: 1.08, letterSpacing: "-1px", margin: "12px 0 14px" }}>
            {title}
          </h1>
          <p style={{ maxWidth: 720, fontSize: 17, lineHeight: 1.65, color: "rgba(255,255,255,0.74)", margin: 0 }}>
            {intro}
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 24px 72px" }}>
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 20, padding: "32px 28px", boxShadow: "0 20px 50px rgba(15,23,42,0.06)" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <h2 style={{ fontSize: 21, margin: "0 0 10px", letterSpacing: "-0.4px" }}>{title}</h2>
      <div style={{ fontSize: 15, lineHeight: 1.7, color: C.textMuted }}>{children}</div>
    </section>
  );
}

function BulletList({ items }) {
  return (
    <ul style={{ margin: "10px 0 0", paddingLeft: 20 }}>
      {items.map((item) => (
        <li key={item} style={{ marginBottom: 8 }}>{item}</li>
      ))}
    </ul>
  );
}

export default function Privacy() {
  return (
    <Page
      title="Privacy Policy"
      intro={`${BRAND} processes a short-lived set of account, encounter, and system data so clinicians can create draft notes, review them, and move finalized documentation into the EHR. This page explains what we collect and how we handle it.`}
    >
      <Section title="1. What we collect">
        <BulletList
          items={[
            "Account and organization information such as names, work email addresses, and login identifiers.",
            "Encounter inputs such as recorded audio, transcripts, generated note drafts, and related metadata like timestamps and mode selection.",
            "Operational data such as authentication events, basic usage logs, and administrative actions needed to secure and support the service.",
          ]}
        />
      </Section>

      <Section title="2. How we use information">
        <BulletList
          items={[
            "Provide recording, transcription, note-generation, review, and export workflows.",
            "Authenticate users, manage organization access, and maintain service security.",
            "Support customers, troubleshoot issues, and improve reliability and workflow quality.",
            "Comply with legal obligations and enforce our terms.",
          ]}
        />
      </Section>

      <Section title="3. Retention and purge window">
        <p style={{ margin: 0 }}>
          {BRAND} is intentionally designed as a staging tool, not a long-term medical record repository. Audio, transcripts, and generated notes are purged within {RETENTION_HOURS} hours.
          If your organization needs finalized documentation retained, it should be copied or exported into the EHR within that window.
        </p>
        <BulletList items={TRUST_POINTS.slice(0, 3)} />
      </Section>

      <Section title="4. Security safeguards">
        <p style={{ margin: 0 }}>
          We use administrative, technical, and physical safeguards appropriate to the service, including authenticated user access, encrypted transport,
          and encrypted storage on supported infrastructure. We limit public claims to measures we can describe accurately and support operationally.
        </p>
      </Section>

      <Section title="5. Service providers and infrastructure">
        <p style={{ margin: 0 }}>
          {BRAND} runs on cloud infrastructure and uses service providers for hosting, authentication, storage, and AI-assisted note generation.
          Those providers process information only to support the product workflow and related operations.
        </p>
      </Section>

      <Section title="6. Your organization’s role">
        <p style={{ margin: 0 }}>
          Healthcare organizations remain responsible for obtaining any required patient permissions, determining whether the service fits their workflows,
          and deciding what finalized information belongs in the legal medical record.
        </p>
      </Section>

      <Section title="7. Contact">
        <p style={{ margin: 0 }}>
          Privacy and support requests: <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: C.teal }}>{SUPPORT_EMAIL}</a>.
          {" "}{SUPPORT_RESPONSE}
        </p>
      </Section>

      <Section title="8. Updates to this policy">
        <p style={{ margin: 0 }}>
          We may update this Privacy Policy as the product evolves. The latest posted version applies when published to this site.
        </p>
      </Section>
    </Page>
  );
}

import {
  BRAND,
  SUPPORT_EMAIL,
  SUPPORT_RESPONSE,
  RETENTION_HOURS,
  TRIAL_DAYS,
  LAUNCH_PRICE_DISPLAY,
  CANCELLATION_SUMMARY,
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
            Legal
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

export default function Terms() {
  return (
    <Page
      title="Terms of Service"
      intro={`${BRAND} is a staging tool for recording, drafting, reviewing, and exporting clinical note drafts. These terms govern access to the service and take effect when you use ${BRAND} or create an account.`}
    >
      <Section title="1. Service scope">
        <p style={{ margin: 0 }}>
          {BRAND} helps clinicians capture encounter audio, generate draft documentation, and copy that draft into their EHR workflow.
          {" "}{BRAND} is not a system of record, does not replace the EHR, and should not be described or used as a long-term chart archive.
        </p>
      </Section>

      <Section title="2. Clinical responsibility">
        <p style={{ margin: 0 }}>
          You and your organization remain responsible for patient care, documentation accuracy, consent practices, and regulatory compliance.
          Every generated draft must be reviewed by an appropriately licensed clinician before it is relied on, stored in the EHR, or used for care decisions.
        </p>
      </Section>

      <Section title="3. Accounts and acceptable use">
        <BulletList
          items={[
            "Use accurate account and organization information.",
            "Protect login credentials and restrict access to authorized staff only.",
            "Use the service only for lawful healthcare operations and internal documentation workflows.",
            "Do not upload or submit content you do not have the right to process.",
            "Do not attempt to probe, disrupt, reverse engineer, or misuse the service.",
          ]}
        />
      </Section>

      <Section title="4. Pricing, trial, and billing">
        <p style={{ margin: 0 }}>
          Launch pricing is {LAUNCH_PRICE_DISPLAY}. New customers receive a {TRIAL_DAYS}-day free trial with no credit card required.
          Trial access includes the standard product experience and follows the same retention and purge rules as paid usage.
        </p>
        <p style={{ margin: "10px 0 0" }}>
          If you continue after the trial, your subscription starts under the pricing in effect at activation unless both sides agree otherwise in writing.
          Fees are non-refundable except where required by law or stated in a separate written agreement.
        </p>
      </Section>

      <Section title="5. Cancellation">
        <p style={{ margin: 0 }}>{CANCELLATION_SUMMARY}</p>
      </Section>

      <Section title="6. Data retention and purge">
        <p style={{ margin: 0 }}>
          Audio recordings, transcripts, and generated notes are purged within {RETENTION_HOURS} hours. Because {BRAND} is a staging tool,
          you should export or copy finalized documentation into your EHR during that window if you need it retained as part of the medical record.
        </p>
      </Section>

      <Section title="7. Availability and changes">
        <p style={{ margin: 0 }}>
          We may update, improve, suspend, or discontinue parts of the service from time to time. We do not promise uninterrupted availability,
          specific uptime targets, or error-free output unless those commitments are stated in a separate written agreement.
        </p>
      </Section>

      <Section title="8. Disclaimers and limitation of liability">
        <p style={{ margin: 0 }}>
          The service is provided on an "as is" and "as available" basis. To the maximum extent allowed by law, we disclaim implied warranties,
          including merchantability, fitness for a particular purpose, and non-infringement. We are not liable for indirect, incidental, special,
          consequential, or punitive damages, or for losses caused by failure to review, verify, or properly retain clinical documentation.
        </p>
      </Section>

      <Section title="9. Support and contact">
        <p style={{ margin: 0 }}>
          Support: <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: C.teal }}>{SUPPORT_EMAIL}</a>.
          {" "}{SUPPORT_RESPONSE}
        </p>
      </Section>

      <Section title="10. Updates to these terms">
        <p style={{ margin: 0 }}>
          We may update these terms as the service evolves. The latest posted version applies when published to this site.
        </p>
      </Section>
    </Page>
  );
}

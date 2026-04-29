import { useEffect, useState } from "react";
import {
  BRAND,
  SUPPORT_EMAIL,
  SUPPORT_RESPONSE,
  RETENTION_HOURS,
  TRIAL_DAYS,
  LAUNCH_PRICE_DISPLAY,
  TRIAL_SUMMARY,
  CANCELLATION_SUMMARY,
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
  textMid: "#334155",
  textMuted: "#64748b",
  textLight: "#94a3b8",
};

const font = { body: "'DM Sans', 'Segoe UI', system-ui, sans-serif" };

const go = (path) => () => { window.location.href = path; };

function NavBar({ scrolled }) {
  return (
    <nav style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 50,
      padding: "14px 6vw",
      display: "flex", alignItems: "center", justifyContent: "space-between",
      background: scrolled ? "rgba(10, 22, 40, 0.85)" : "transparent",
      backdropFilter: scrolled ? "blur(12px)" : "none",
      WebkitBackdropFilter: scrolled ? "blur(12px)" : "none",
      borderBottom: scrolled ? "1px solid rgba(255,255,255,0.08)" : "1px solid transparent",
      transition: "all 0.25s ease",
      fontFamily: font.body,
    }}>
      <a href="/" style={{
        display: "flex", alignItems: "center", gap: 10,
        textDecoration: "none", color: C.white,
      }}>
        <span style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          width: 36, height: 36, background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright})`,
          borderRadius: 10, fontSize: 18,
          boxShadow: "0 4px 14px rgba(14,165,233,0.4)",
        }}>🩺</span>
        <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.4px" }}>{BRAND}</span>
      </a>

      <div className="nav-links" style={{ display: "flex", gap: 28, alignItems: "center" }}>
        <a href="#features" style={navLink}>Features</a>
        <a href="#pricing" style={navLink}>Pricing</a>
        <a href="#security" style={navLink}>Security</a>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button onClick={go("/signin")} style={{
          background: "transparent", color: C.white,
          border: "1px solid rgba(255,255,255,0.18)", borderRadius: 10,
          padding: "9px 18px", fontSize: 14, fontWeight: 600,
          cursor: "pointer", fontFamily: font.body,
          transition: "all 0.15s ease",
        }}
        onMouseEnter={(e) => e.currentTarget.style.background = "rgba(255,255,255,0.08)"}
        onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}>
          Sign In
        </button>
        <button onClick={go("/signup")} style={{
          background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright})`,
          color: C.white, border: "none", borderRadius: 10,
          padding: "10px 20px", fontSize: 14, fontWeight: 600,
          cursor: "pointer", fontFamily: font.body,
          boxShadow: "0 4px 14px rgba(14,165,233,0.35)",
          transition: "transform 0.15s ease, box-shadow 0.15s ease",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-1px)";
          e.currentTarget.style.boxShadow = "0 6px 20px rgba(14,165,233,0.5)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.boxShadow = "0 4px 14px rgba(14,165,233,0.35)";
        }}>
          Start Trial
        </button>
      </div>
    </nav>
  );
}

const navLink = {
  color: "rgba(255,255,255,0.7)",
  fontSize: 14, fontWeight: 500, textDecoration: "none",
  transition: "color 0.15s ease",
};

function Hero() {
  return (
    <section style={{
      position: "relative", overflow: "hidden",
      padding: "160px 6vw 120px",
      background: `
        radial-gradient(1000px 500px at 80% -10%, rgba(14,165,233,0.25), transparent 60%),
        radial-gradient(800px 400px at 10% 20%, rgba(56,189,248,0.15), transparent 60%),
        linear-gradient(160deg, ${C.navy} 0%, ${C.navyMid} 60%, ${C.navyLight} 100%)
      `,
      color: C.white,
    }}>
      <div style={{
        position: "absolute", top: "-10%", right: "-10%",
        width: 500, height: 500, borderRadius: "50%",
        background: `radial-gradient(circle, rgba(14,165,233,0.35), transparent 70%)`,
        filter: "blur(60px)", pointerEvents: "none",
      }} />

      <div style={{
        maxWidth: 1100, margin: "0 auto",
        display: "grid", gridTemplateColumns: "1.2fr 1fr",
        gap: 60, alignItems: "center",
      }} className="hero-grid">
        <div>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            background: "rgba(14,165,233,0.12)",
            border: "1px solid rgba(14,165,233,0.3)",
            color: C.tealBright,
            borderRadius: 20, padding: "6px 14px",
            fontSize: 13, fontWeight: 600, marginBottom: 24,
            letterSpacing: "0.02em",
          }}>
            <span style={{
              width: 6, height: 6, borderRadius: "50%",
              background: C.tealBright,
              boxShadow: `0 0 8px ${C.tealBright}`,
            }} />
            Draft-first charting for bedside teams
          </div>

          <h1 style={{
            fontSize: "clamp(36px, 5.5vw, 64px)", fontWeight: 800,
            lineHeight: 1.05, letterSpacing: "-1.5px", margin: "0 0 20px",
          }}>
            Draft clinical notes{" "}
            <span style={{
              background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright}, #a5f3fc)`,
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}>
              while you care.
            </span>
          </h1>

          <p style={{
            fontSize: 18, lineHeight: 1.6, color: "rgba(255,255,255,0.74)",
            margin: "0 0 22px", maxWidth: 600,
          }}>
            {BRAND} records the encounter, generates a structured draft note, and helps clinicians review and copy that draft into the EHR.
            It is a staging workspace for short-lived documentation, not a longer-lived system of record.
          </p>

          <p style={{
            fontSize: 15, lineHeight: 1.65, color: "rgba(255,255,255,0.62)",
            margin: "0 0 36px", maxWidth: 620,
          }}>
            Audio, transcripts, and generated notes are purged within {RETENTION_HOURS} hours.
            Teams should complete review and move finalized documentation into their EHR during that window.
          </p>

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button onClick={go("/signup")} style={ctaPrimary}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.boxShadow = "0 10px 30px rgba(14,165,233,0.55)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "0 6px 20px rgba(14,165,233,0.4)";
              }}>
              Start {TRIAL_DAYS}-Day Trial →
            </button>
            <button onClick={go("/security")} style={ctaGhost}
              onMouseEnter={(e) => e.currentTarget.style.background = "rgba(255,255,255,0.08)"}
              onMouseLeave={(e) => e.currentTarget.style.background = "rgba(255,255,255,0.03)"}>
              View Security Overview
            </button>
          </div>

          <div style={{ display: "flex", gap: 24, marginTop: 36, flexWrap: "wrap" }}>
            {[
              ["🔒", `Purged in ${RETENTION_HOURS} hours`],
              ["📋", "Draft note for EHR review"],
              ["📧", SUPPORT_EMAIL],
            ].map(([icon, text]) => (
              <div key={text} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 16 }}>{icon}</span>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.64)", fontWeight: 500 }}>{text}</span>
              </div>
            ))}
          </div>
        </div>

        <HeroCard />
      </div>
    </section>
  );
}

const ctaPrimary = {
  background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright})`,
  color: C.white, border: "none", borderRadius: 12,
  padding: "16px 28px", fontSize: 16, fontWeight: 700,
  cursor: "pointer", fontFamily: font.body,
  boxShadow: "0 6px 20px rgba(14,165,233,0.4)",
  transition: "transform 0.15s ease, box-shadow 0.15s ease",
};

const ctaGhost = {
  background: "rgba(255,255,255,0.03)", color: C.white,
  border: "1px solid rgba(255,255,255,0.2)", borderRadius: 12,
  padding: "16px 28px", fontSize: 16, fontWeight: 600,
  cursor: "pointer", fontFamily: font.body,
  transition: "background 0.15s ease",
};

function HeroCard() {
  return (
    <div className="hero-card-wrap" style={{ position: "relative" }}>
      <div style={{
        position: "absolute", inset: -20,
        background: `linear-gradient(135deg, rgba(14,165,233,0.3), rgba(56,189,248,0.15))`,
        filter: "blur(40px)", borderRadius: 30, zIndex: 0,
      }} />
      <div style={{
        position: "relative", zIndex: 1,
        background: "rgba(255,255,255,0.04)",
        backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 20, padding: 24,
        boxShadow: "0 30px 80px rgba(0,0,0,0.4)",
      }}>
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          marginBottom: 18, paddingBottom: 14,
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: "rgba(220,38,38,0.15)", border: "1px solid rgba(220,38,38,0.4)",
              color: "#fca5a5", borderRadius: 20, padding: "3px 10px",
              fontSize: 11, fontWeight: 700,
            }}>
              <span style={{
                width: 6, height: 6, borderRadius: "50%", background: "#ef4444",
                animation: "blink 1.2s infinite ease-in-out",
              }} />
              Recording
            </span>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", fontVariantNumeric: "tabular-nums" }}>
              01:24
            </span>
          </div>
          <span style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>Staging note draft</span>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>
            Transcript
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Bubble who="Nurse" text="How are you feeling today?" tone="blue" />
            <Bubble who="Patient" text="My chest pain is a 6 out of 10 since this morning." tone="green" />
            <Bubble who="Nurse" text="Any shortness of breath?" tone="blue" />
          </div>
        </div>

        <div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>
            Generated Note
          </div>
          <div style={{
            background: "rgba(14,165,233,0.08)",
            border: "1px solid rgba(14,165,233,0.2)",
            borderRadius: 10, padding: 14,
            fontSize: 12, color: "rgba(255,255,255,0.85)",
            lineHeight: 1.6,
          }}>
            <div><strong style={{ color: C.tealBright }}>Chief Complaint:</strong> Chest pain 6/10 since this morning.</div>
            <div><strong style={{ color: C.tealBright }}>Cardiovascular:</strong> A&O x3, vitals stable, in NAD.</div>
            <div><strong style={{ color: C.tealBright }}>Pain:</strong> 6/10, substernal, denies radiation or SOB.</div>
            <div><strong style={{ color: C.tealBright }}>Next step:</strong> Review, then copy into the EHR.</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Bubble({ who, text, tone }) {
  const tones = {
    blue: { bg: "rgba(59,130,246,0.12)", border: "rgba(59,130,246,0.3)", name: "#93c5fd" },
    green: { bg: "rgba(34,197,94,0.1)", border: "rgba(34,197,94,0.3)", name: "#86efac" },
  };
  const t = tones[tone];
  return (
    <div style={{
      background: t.bg, border: `1px solid ${t.border}`,
      borderRadius: 10, padding: "8px 12px",
      fontSize: 12.5, color: "rgba(255,255,255,0.85)", lineHeight: 1.5,
    }}>
      <strong style={{ color: t.name, marginRight: 6 }}>{who}:</strong>{text}
    </div>
  );
}

function Features() {
  const features = [
    {
      icon: "🎙",
      title: "One-tap recording",
      desc: "Start a recording during the encounter and keep your attention on the patient instead of the keyboard.",
    },
    {
      icon: "🧠",
      title: "Draft notes for review",
      desc: "Generate a structured nursing draft in seconds, then review it before anything reaches the legal medical record.",
    },
    {
      icon: "🔎",
      title: "Transcript plus draft",
      desc: "Compare the diarized conversation with the generated draft so the clinician stays in control of what gets charted.",
    },
    {
      icon: "⏱",
      title: `Short-lived by design`,
      desc: `Audio, transcripts, and generated notes are purged within ${RETENTION_HOURS} hours to keep ${BRAND} positioned as a staging layer, not a chart archive.`,
    },
    {
      icon: "🏥",
      title: "Clinic-ready admin",
      desc: "Invite nurses, manage organization access, and keep the rollout coordinated from one place.",
    },
    {
      icon: "📋",
      title: "EHR handoff workflow",
      desc: "Review, copy, and move the final version into your EHR. The long-term record stays where it belongs.",
    },
  ];

  return (
    <section id="features" style={{
      padding: "120px 6vw", background: C.white, color: C.text,
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <SectionHeader
          eyebrow="Features"
          title="Everything you need for draft-first charting"
          subtitle="Built to speed up documentation without pretending to replace your EHR."
        />

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 20, marginTop: 60,
        }}>
          {features.map((f) => (
            <div key={f.title} style={{
              background: C.white,
              border: `1px solid ${C.border}`, borderRadius: 16,
              padding: 28, transition: "transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "translateY(-4px)";
              e.currentTarget.style.borderColor = C.tealBorder;
              e.currentTarget.style.boxShadow = "0 20px 40px rgba(14,165,233,0.1)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.borderColor = C.border;
              e.currentTarget.style.boxShadow = "none";
            }}>
              <div style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                width: 48, height: 48, borderRadius: 12,
                background: `linear-gradient(135deg, ${C.tealLight}, #f0f9ff)`,
                fontSize: 24, marginBottom: 18,
              }}>{f.icon}</div>
              <h3 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 8px", letterSpacing: "-0.3px" }}>
                {f.title}
              </h3>
              <p style={{ fontSize: 14, color: C.textMuted, lineHeight: 1.6, margin: 0 }}>
                {f.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { n: "01", title: "Record the encounter", desc: "Tap record and talk to your patient naturally. No scripts, no templates." },
    { n: "02", title: `${BRAND} drafts the note`, desc: "Conversation is transcribed and turned into a structured draft for clinical review." },
    { n: "03", title: "Review and move it into the EHR", desc: "Confirm the draft, make edits, and copy the final version into the system of record." },
  ];

  return (
    <section id="how" style={{
      padding: "120px 6vw",
      background: `linear-gradient(180deg, ${C.offWhite}, ${C.white})`,
      color: C.text,
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <SectionHeader
          eyebrow="How it works"
          title="Three steps from bedside conversation to reviewed draft"
          subtitle={`Open the app, record the encounter, review the output, and move the final chart into your EHR within ${RETENTION_HOURS} hours.`}
        />

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 24, marginTop: 60,
        }}>
          {steps.map((s) => (
            <div key={s.n} style={{
              position: "relative",
              background: C.white, border: `1px solid ${C.border}`,
              borderRadius: 16, padding: 32,
            }}>
              <div style={{
                fontSize: 14, fontWeight: 800,
                background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright})`,
                WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
                backgroundClip: "text",
                letterSpacing: "0.1em", marginBottom: 14,
              }}>{s.n}</div>
              <h3 style={{ fontSize: 19, fontWeight: 700, margin: "0 0 10px", letterSpacing: "-0.3px" }}>
                {s.title}
              </h3>
              <p style={{ fontSize: 14, color: C.textMuted, lineHeight: 1.6, margin: 0 }}>
                {s.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section id="pricing" style={{ padding: "120px 6vw", background: C.white, color: C.text }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <SectionHeader
          eyebrow="Pricing"
          title="Simple launch pricing for clinical teams"
          subtitle="One plan, a short trial, and a clear cancellation path."
        />

        <div style={{
          display: "grid",
          gridTemplateColumns: "1.1fr 0.9fr",
          gap: 22,
          marginTop: 56,
        }} className="pricing-grid">
          <div style={{
            background: `linear-gradient(160deg, ${C.navy} 0%, ${C.navyMid} 60%, ${C.navyLight} 100%)`,
            borderRadius: 24,
            color: C.white,
            padding: 32,
            boxShadow: "0 30px 70px rgba(15,23,42,0.18)",
          }}>
            <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.tealBright, marginBottom: 12 }}>
              Launch plan
            </div>
            <h3 style={{ fontSize: 30, margin: "0 0 10px", letterSpacing: "-0.7px" }}>{LAUNCH_PRICE_DISPLAY}</h3>
            <p style={{ fontSize: 15, lineHeight: 1.7, color: "rgba(255,255,255,0.72)", margin: "0 0 24px" }}>
              Includes recording, transcription, AI-generated draft notes, review workflow, and organization-level admin access.
            </p>
            <div style={{ display: "grid", gap: 12 }}>
              {[
                TRIAL_SUMMARY,
                "Billing is monthly after activation.",
                `Support channel: ${SUPPORT_EMAIL}`,
                CANCELLATION_SUMMARY,
              ].map((item) => (
                <div key={item} style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 14,
                  padding: "14px 16px",
                  fontSize: 14,
                  lineHeight: 1.6,
                  color: "rgba(255,255,255,0.8)",
                }}>
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div style={{
            background: C.offWhite,
            border: `1px solid ${C.border}`,
            borderRadius: 24,
            padding: 32,
          }}>
            <h3 style={{ fontSize: 22, margin: "0 0 12px", letterSpacing: "-0.4px" }}>What to expect</h3>
            <ul style={{ margin: 0, paddingLeft: 20, color: C.textMuted, fontSize: 15, lineHeight: 1.7 }}>
              <li>The trial follows the same {RETENTION_HOURS}-hour purge policy as paid usage.</li>
              <li>ChartBuddy remains a staging tool during both trial and paid use.</li>
              <li>Clinicians must review every draft before it becomes part of the medical record.</li>
              <li>Questions about pricing, activation, or cancellation go to <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: C.teal }}>{SUPPORT_EMAIL}</a>.</li>
            </ul>
            <div style={{
              marginTop: 24,
              background: C.white,
              border: `1px solid ${C.border}`,
              borderRadius: 16,
              padding: 16,
              fontSize: 14,
              lineHeight: 1.65,
              color: C.textMuted,
            }}>
              {SUPPORT_RESPONSE}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Security() {
  return (
    <section id="security" style={{
      padding: "120px 6vw",
      background: `linear-gradient(160deg, ${C.navy}, ${C.navyMid})`,
      color: C.white, position: "relative", overflow: "hidden",
    }}>
      <div style={{
        position: "absolute", top: "50%", left: "50%",
        transform: "translate(-50%, -50%)",
        width: 800, height: 800, borderRadius: "50%",
        background: `radial-gradient(circle, rgba(14,165,233,0.15), transparent 70%)`,
        filter: "blur(60px)", pointerEvents: "none",
      }} />
      <div style={{
        maxWidth: 1000, margin: "0 auto", textAlign: "center",
        position: "relative", zIndex: 1,
      }}>
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 8,
          background: "rgba(14,165,233,0.12)",
          border: "1px solid rgba(14,165,233,0.3)",
          color: C.tealBright,
          borderRadius: 20, padding: "6px 14px",
          fontSize: 13, fontWeight: 600, marginBottom: 20,
        }}>🔒 Security & Compliance</div>

        <h2 style={{
          fontSize: "clamp(30px, 4vw, 44px)", fontWeight: 800,
          margin: "0 0 18px", letterSpacing: "-1px", lineHeight: 1.15,
        }}>
          Trust copy that matches the product boundary
        </h2>
        <p style={{
          fontSize: 17, lineHeight: 1.6, color: "rgba(255,255,255,0.72)",
          maxWidth: 720, margin: "0 auto 40px",
        }}>
          Public claims should stay precise: HIPAA-eligible AWS services, encryption in transit and at rest, authenticated access,
          and automatic purge within {RETENTION_HOURS} hours. {BRAND} is a short-lived staging workflow, not a system of record.
        </p>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16, maxWidth: 920, margin: "0 auto 28px",
        }}>
          {TRUST_POINTS.map((point) => (
            <div key={point} style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 14, padding: 22, textAlign: "left",
              fontSize: 14, lineHeight: 1.65, color: "rgba(255,255,255,0.78)",
            }}>
              {point}
            </div>
          ))}
        </div>

        <a href="/security" style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          padding: "14px 22px", borderRadius: 12,
          background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright})`,
          color: C.white, textDecoration: "none", fontWeight: 700,
          boxShadow: "0 10px 24px rgba(14,165,233,0.28)",
        }}>
          Open full security page
        </a>
      </div>
    </section>
  );
}

function CTA() {
  return (
    <section style={{
      padding: "100px 6vw", background: C.white, color: C.text,
    }}>
      <div style={{
        maxWidth: 900, margin: "0 auto", textAlign: "center",
        background: `linear-gradient(135deg, ${C.navy}, ${C.navyLight})`,
        borderRadius: 24, padding: "64px 40px",
        color: C.white, position: "relative", overflow: "hidden",
      }}>
        <div style={{
          position: "absolute", top: "-30%", right: "-10%",
          width: 400, height: 400, borderRadius: "50%",
          background: `radial-gradient(circle, rgba(14,165,233,0.35), transparent 70%)`,
          filter: "blur(60px)", pointerEvents: "none",
        }} />
        <div style={{ position: "relative", zIndex: 1 }}>
          <h2 style={{
            fontSize: "clamp(28px, 4vw, 40px)", fontWeight: 800,
            margin: "0 0 16px", letterSpacing: "-1px", lineHeight: 1.2,
          }}>
            Ready to launch draft-first charting?
          </h2>
          <p style={{
            fontSize: 17, color: "rgba(255,255,255,0.72)",
            margin: "0 0 18px", lineHeight: 1.6,
          }}>
            Start with a {TRIAL_DAYS}-day free trial, then continue at {LAUNCH_PRICE_DISPLAY}.
          </p>
          <p style={{
            fontSize: 14, color: "rgba(255,255,255,0.6)",
            margin: "0 0 32px", lineHeight: 1.6,
          }}>
            Need help first? Email <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: C.tealBright, textDecoration: "none" }}>{SUPPORT_EMAIL}</a>.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={go("/signup")} style={ctaPrimary}>
              Start Trial →
            </button>
            <button onClick={go("/signin")} style={ctaGhost}>
              Sign In
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer style={{
      padding: "40px 6vw",
      background: C.navy, color: "rgba(255,255,255,0.5)",
      borderTop: "1px solid rgba(255,255,255,0.06)",
    }}>
      <div style={{
        maxWidth: 1100, margin: "0 auto",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        flexWrap: "wrap", gap: 16, fontSize: 13,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 28, height: 28, background: `linear-gradient(135deg, ${C.teal}, ${C.tealBright})`,
            borderRadius: 8, fontSize: 14,
          }}>🩺</span>
          <span style={{ fontWeight: 700, color: C.white }}>{BRAND}</span>
          <span>© {new Date().getFullYear()}</span>
          <span>·</span>
          <span>{SUPPORT_EMAIL}</span>
        </div>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          <a href="/security" style={footerLink}>Security</a>
          <a href="/terms" style={footerLink}>Terms</a>
          <a href="/privacy" style={footerLink}>Privacy</a>
          <a href="mailto:support@chart-buddy.com" style={footerLink}>Support</a>
        </div>
      </div>
    </footer>
  );
}

const footerLink = { color: "rgba(255,255,255,0.62)", textDecoration: "none" };

function SectionHeader({ eyebrow, title, subtitle }) {
  return (
    <div style={{ textAlign: "center", maxWidth: 720, margin: "0 auto" }}>
      <div style={{
        display: "inline-block", fontSize: 13, fontWeight: 700,
        color: C.teal, letterSpacing: "0.1em", textTransform: "uppercase",
        marginBottom: 14,
      }}>{eyebrow}</div>
      <h2 style={{
        fontSize: "clamp(28px, 4vw, 42px)", fontWeight: 800,
        margin: "0 0 16px", letterSpacing: "-1px", lineHeight: 1.15,
        color: C.text,
      }}>{title}</h2>
      <p style={{
        fontSize: 17, lineHeight: 1.6, color: C.textMuted, margin: 0,
      }}>{subtitle}</p>
    </div>
  );
}

export default function Landing() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div style={{ fontFamily: font.body, background: C.white, color: C.text, overflowX: "hidden" }}>
      <style>{`
        html { scroll-behavior: smooth; }
        body { margin: 0; }
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
        @media (max-width: 900px) {
          .pricing-grid {
            grid-template-columns: 1fr !important;
          }
        }
        @media (max-width: 820px) {
          .nav-links { display: none !important; }
          .hero-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
      <NavBar scrolled={scrolled} />
      <Hero />
      <Features />
      <HowItWorks />
      <Pricing />
      <Security />
      <CTA />
      <Footer />
    </div>
  );
}

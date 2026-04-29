# ChartBuddy Launch Readiness Checklist

This checklist is based on the current `nurse-chart-backend` codebase and the current product direction.

Current policy note:
- Audio and generated notes are purged after `48 hours`.

## Launch Decisions

These decisions should drive product copy, legal pages, support language, onboarding, and launch messaging:

- Retention: All public-facing and in-app copy should state that audio and generated notes are purged within `48 hours`. Remove any older `24 hours` language.
- Product positioning: ChartBuddy is a staging tool for note capture, drafting, review, and export. It is not the system of record and should not be described as a longer-lived chart archive.
- Terms of Service: Publish a real Terms page that covers acceptable use, account responsibilities, payment terms, trial terms, cancellation, disclaimers, and the user's responsibility to review notes before using them in clinical documentation.
- Privacy Policy: Publish a real Privacy Policy that explains what data is collected, how audio/transcripts/notes are processed, the `48 hours` purge window, subprocessors or infrastructure categories, security safeguards, and how users can contact the company.
- Security/compliance page: Publish a public security page with precise claims only. State what is actually true today about encryption, access controls, retention, infrastructure, backups, logging, and HIPAA/compliance posture. Avoid unsupported claims or vague "enterprise-grade" language.
- Pricing: Define a clear launch price, whether pricing is per user or per organization, what usage limits apply, and whether taxes are included or excluded.
- Trial rules: Define the trial length, whether a credit card is required, what features are included, what happens when the trial ends, and whether trial data follows the same `48 hours` purge policy.
- Support channel: Publish one primary support path, such as `support@chart-buddy.com`, and reuse it consistently across the landing page, app, legal pages, and onboarding emails.
- Cancellation path: Explain exactly how customers cancel, when cancellation takes effect, whether service remains available through the end of the billing cycle, and what happens to staged data after cancellation.
- Contact details: Add customer-facing support and contact details in the app shell, landing page footer, and legal pages.

## 1. Product, Trust, and Go-To-Market

- [ ] Align all product copy to the current `48 hours` purge policy across marketing, onboarding, settings, and legal pages.
- [ ] Replace any outdated statements that mention `24 hours`, including screenshots, FAQs, and internal seed copy.
- [ ] Add real `Terms of Service` and `Privacy Policy` pages.
- [ ] Add a public-facing security/compliance page with clear, accurate claims.
- [ ] Define launch pricing, trial rules, support channel, and cancellation path.
- [ ] Add contact/support details in the app and on the landing page.
- [ ] Update all copy to describe ChartBuddy as a staging tool only, not a longer-lived system of record.

## 2. Branding and Visual Polish

- [ ] Replace the default Vite favicon and any leftover starter assets.
- [ ] Create a consistent brand system for logo, iconography, colors, and typography.
- [ ] Standardize spacing, button styles, cards, forms, and status messages.
- [ ] Replace emoji-heavy UI in clinical workflows with a more polished icon system.
- [ ] Refine the in-app experience so it feels as polished as the landing page.
- [ ] Add empty states, success states, and error states that feel intentional.
- [ ] Review mobile responsiveness across landing, signup, login, and charting flows.

## 3. Compliance and Security

- [ ] Confirm all HIPAA/security claims are accurate and supportable.
- [ ] Move backend configuration to environment variables and/or AWS Parameter Store or Secrets Manager.
- [ ] Remove committed environment files that should not live in Git.
- [ ] Add a `.env.example` for safe frontend setup.
- [ ] Make CORS use an explicit production allowlist.
- [ ] Ensure all success and error responses include consistent CORS headers.
- [ ] Configure API Gateway default `4xx` and `5xx` responses with CORS headers.
- [ ] Add rate limiting and abuse protection for signup and other public endpoints.
- [ ] Review IAM permissions and reduce to least privilege.
- [ ] Add audit logging for signup, admin actions, note access, and user-management actions.
- [ ] Verify S3 lifecycle and DynamoDB TTL actually enforce the `48 hours` policy.

## 4. Backend Architecture and Reliability

- [ ] Split `lambda_function.py` into smaller modules by concern.
- [ ] Separate routing, auth, note generation, transcription, admin, and persistence logic.
- [ ] Add explicit request validation for every route.
- [ ] Add typed response helpers and consistent error handling.
- [ ] Add structured logging with request IDs and route names.
- [ ] Add defensive handling for Bedrock, Transcribe, S3, Cognito, and DynamoDB failures.
- [ ] Add retry and timeout strategy where appropriate.
- [ ] Remove hidden fallback behavior that can mask configuration mistakes.
- [ ] Review whether long-running workflows should remain in one Lambda or move to a more explicit async orchestration model.

## 5. Frontend Production Readiness

- [ ] Replace path-based manual route switching with proper routing.
- [ ] Break `frontend/src/App.jsx` into smaller components and custom hooks.
- [ ] Centralize design tokens instead of repeating large inline style maps.
- [ ] Add a consistent error boundary strategy.
- [ ] Add resilient loading states for login, note history, note generation, and admin actions.
- [ ] Validate that auth/session expiry handling is reliable and user-friendly.
- [ ] Confirm that frontend requests always send the expected auth headers.
- [ ] Add offline and network-failure messaging where appropriate.
- [ ] Finish PWA installability only if it is part of the actual launch plan.

## 6. Clinical Workflow Readiness

- [ ] Refine prompts so notes sound like nurse documentation, not physician notes.
- [ ] Add a head-to-toe assessment format that matches real nursing workflow.
- [ ] Add separate optimized modes for rounding, medication administration, and procedures.
- [ ] Add patient identity linkage for name/DOB or clinic-side patient reference.
- [ ] Add duplicate detection for same patient and same shift.
- [ ] Add a review workflow before copy/export to the EHR.
- [ ] Review note formatting with pilot nurses and revise based on real use.
- [ ] Decide how wound photos, intake forms, and objective data should fit into the workflow.

## 7. Data Model and Persistence

- [ ] Review the current DynamoDB schema for scalability and future reporting needs.
- [ ] Add versioning or edit history for generated notes if needed.
- [ ] Ensure tenant isolation is enforced everywhere, not just in happy paths.
- [ ] Confirm indexes support expected query patterns at clinic scale.
- [ ] Define data retention and purge behavior clearly for each data type.
- [ ] Keep staged notes, transcripts, and related artifacts on the `48 hours` purge schedule unless a new retention policy is explicitly approved.

## 8. Testing and Quality Gates

- [ ] Add backend unit tests for auth, transcript parsing, note formatting, and route behavior.
- [ ] Add frontend tests for login, recording flow, note history, and admin flows.
- [ ] Add integration tests for critical API endpoints.
- [ ] Add smoke tests for production-like deployment.
- [ ] Run lint, test, and build checks in CI before deployment.
- [ ] Protect `main` with required checks.
- [ ] Stop deploying directly from unverified pushes to `main`.

## 9. Observability and Operations

- [ ] Add CloudWatch alarms for Lambda errors, API Gateway errors, latency, and throttling.
- [ ] Add dashboards for request volume, failures, and note-generation timing.
- [ ] Add monitoring for Bedrock and Transcribe failure rates.
- [ ] Create an incident-response checklist for production issues.
- [ ] Document how to inspect logs and recover from common failures.
- [ ] Add basic analytics for conversion, activation, and feature usage if desired.

## 10. Deployment and Environment Management

- [ ] Create distinct dev, staging, and production environments.
- [ ] Separate environment variables, Cognito config, and storage resources by environment.
- [ ] Add a staging frontend URL and staging API URL.
- [ ] Ensure production deploys are gated and reversible.
- [ ] Add release notes or deployment summaries for each production push.

## 11. Documentation

- [ ] Expand the repo `README` with architecture, setup, deploy, and troubleshooting instructions.
- [ ] Document required environment variables for frontend and backend.
- [ ] Document the auth model and tenant model.
- [ ] Document retention and purge behavior.
- [ ] Document the note-generation pipeline end to end.
- [ ] Add an onboarding guide for new contributors.

## 12. Immediate High-Priority Fixes

- [ ] Fix the production `View Note History` `502`/CORS issue.
- [ ] Confirm `https://chart-buddy.com` is in the backend CORS allowlist.
- [ ] Inspect CloudWatch logs for `/notes` failures.
- [ ] Ensure API error responses return CORS headers.
- [ ] Verify the deployed frontend and backend are using matching auth and API expectations.
- [ ] Remove the unnecessary `nurseId` query parameter if the backend derives identity from the JWT.

## Suggested First Wave

If we want the best launch leverage quickly, do these first:

- [ ] Fix `View Note History` production failure.
- [ ] Clean up CORS and environment configuration.
- [ ] Align all retention/security copy to the `48 hours` policy.
- [ ] Add legal pages and support/contact details.
- [ ] Update positioning copy so ChartBuddy is clearly framed as a staging layer, not the system of record.
- [ ] Add CI checks before deploy.
- [ ] Refactor the most fragile backend and frontend hot spots.

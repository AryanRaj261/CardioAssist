export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-[#101410]">Privacy Policy</h1>
      <div className="studio-card mt-6 space-y-4 p-6 text-sm leading-relaxed text-[#5E5E61]">
        <p>
          <strong className="text-[#101410]">Private Records:</strong> Screening assessments, ECG results, and guideline chats are scoped strictly to the authenticated account owner. Administrators only see anonymized aggregate counts and metadata — never bulk patient clinical values.
        </p>
        <p>
          <strong className="text-[#101410]">No Medical Data in Logs:</strong> Application logs redact passwords, secrets, clinical measurements, SHAP scores, and raw chat text. Invalid API validation errors omit submitted values.
        </p>
        <p>
          <strong className="text-[#101410]">Password, SSO &amp; Session Security:</strong> Passwords and optional 6-digit Verification PINs are hashed with Argon2id (5-attempt lockout on OTP and PIN). Sessions use HMAC-SHA256 signed <code>HttpOnly</code>, <code>SameSite=Lax</code> cookies (<code>Secure</code> on HTTPS). Optional Google/GitHub OAuth 2.0 and Keycloak OIDC (PKCE S256) never expose tokens in <code>localStorage</code>.
        </p>
        <p>
          <strong className="text-[#101410]">Share Links, Simulations &amp; Deletion:</strong> Expiring doctor share links (15m / 1h / 24h) store SHA-256 token hashes only, carry <code>X-Robots-Tag: noindex</code>, and can be revoked immediately. What-If Simulator scenarios are never saved to PostgreSQL. Uploaded lab reports are checked by file magic bytes and size limits. Deleting your account removes your saved records and ECG upload directory.
        </p>
      </div>
    </main>
  );
}

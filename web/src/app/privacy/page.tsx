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
          <strong className="text-[#101410]">Password &amp; Session Security:</strong> Passwords are hashed using Argon2id. Sessions use HMAC-SHA256 signed <code>HttpOnly</code>, <code>SameSite=Lax</code> cookies (<code>Secure</code> in production).
        </p>
        <p>
          <strong className="text-[#101410]">Simulations &amp; File Checks:</strong> The What-If Risk Simulator never saves scenarios to PostgreSQL. Uploaded lab reports are validated by file magic bytes and size limits.
        </p>
      </div>
    </main>
  );
}

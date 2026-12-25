export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-[#101410]">Terms of Use</h1>
      <div className="studio-card mt-6 space-y-4 p-6 text-sm leading-relaxed text-[#5E5E61]">
        <p>
          <strong className="text-[#101410]">Educational Screening Aid Only:</strong> CardioAssist is built strictly for educational research and demonstration. It is not a medical device, does not provide medical advice, and cannot diagnose, treat, or rule out any condition.
        </p>
        <p>
          <strong className="text-[#101410]">Medical Emergencies:</strong> If you experience chest pain, pressure, shortness of breath, fainting, or severe symptoms, call <strong>112</strong> (India) or your local emergency number immediately.
        </p>
        <p>
          <strong className="text-[#101410]">Model Limitations:</strong> Tabular probabilities come from the small historical UCI Cleveland cohort (`n=303`). What-If Simulator changes reflect statistical correlations in that dataset, not guaranteed causal treatment outcomes.
        </p>
      </div>
    </main>
  );
}

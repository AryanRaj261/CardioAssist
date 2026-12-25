import Link from "next/link";

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
        About CardioAssist
      </span>
      <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
        Explainable Heart Disease Screening Research
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[#5E5E61]">
        CardioAssist is a college major project demonstrating how machine learning, post-hoc explainability (SHAP &amp; Grad-CAM), document reading, and retrieval-augmented generation (RAG) can work together responsibly inside an educational cardiovascular screening aid.
      </p>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <div className="studio-card p-5">
          <h2 className="text-base font-semibold text-[#101410]">Datasets &amp; Models</h2>
          <p className="mt-2 text-xs leading-relaxed text-[#5E5E61]">
            Tabular screening compares Logistic Regression, XGBoost, and an MLP neural network on the UCI Heart Disease (Cleveland) cohort using 5-fold stratified CV and a single held-out test split. ECG classification targets PTB-XL 100 Hz 12-lead signals across 5 superclasses (NORM, MI, STTC, CD, HYP).
          </p>
        </div>
        <div className="studio-card p-5">
          <h2 className="text-base font-semibold text-[#101410]">Safety First</h2>
          <p className="mt-2 text-xs leading-relaxed text-[#5E5E61]">
            CardioAssist is <strong>not a medical diagnosis tool</strong>. Whenever current chest pain or trouble breathing is reported, no score is displayed and the user is urged to seek immediate emergency care (<strong>112</strong> in India).
          </p>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap gap-3 text-xs">
        <Link href="/metrics" className="btn-forest rounded-full px-4 py-2 font-semibold">
          View Real Model Metrics
        </Link>
        <Link href="/privacy" className="rounded-full border border-[#08482D]/20 bg-white px-4 py-2 font-medium text-[#101410]">
          Privacy Policy
        </Link>
        <Link href="/terms" className="rounded-full border border-[#08482D]/20 bg-white px-4 py-2 font-medium text-[#101410]">
          Terms of Use
        </Link>
      </div>
    </main>
  );
}

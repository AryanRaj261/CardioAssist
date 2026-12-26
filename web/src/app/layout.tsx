import type { Metadata } from "next";
import { Caveat, Inter, Inter_Tight } from "next/font/google";
import { AiAssistantWidget } from "@/components/AiAssistantWidget";
import { AuthProvider } from "@/components/AuthProvider";
import { BackgroundParticles } from "@/components/BackgroundParticles";
import { Footer } from "@/components/Footer";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { Navbar } from "@/components/Navbar";
import { SmoothScrollEffects } from "@/components/SmoothScrollEffects";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-inter-tight",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CardioAssist — Explainable Heart Disease Risk Assistant",
  description:
    "Educational heart disease risk screening aid with SHAP explanations, 12-lead ECG Grad-CAM, and guideline RAG. Not a medical diagnosis tool.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${interTight.variable} ${caveat.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('cardioassist_theme');if(!t){t=window.matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();",
          }}
        />
      </head>
      <body className="isolate min-h-screen bg-[#F5F8EF] text-[#101410] antialiased">
        <SmoothScrollEffects />
        <BackgroundParticles />
        <div
          role="alert"
          className="border-b border-[#08482D]/10 bg-[#DAE7C7]/70 px-4 py-1.5 text-center text-[11px] text-[#08482D] sm:text-xs"
        >
          <span className="font-semibold">Educational Screening Aid — Not a Diagnosis.</span>{" "}
          For chest pain or trouble breathing, seek emergency care immediately (call{" "}
          <strong>112</strong> in India).
        </div>
        <AuthProvider>
          <Navbar />
          {children}
          <Footer />
          <MobileBottomNav />
          <AiAssistantWidget />
        </AuthProvider>
      </body>
    </html>
  );
}

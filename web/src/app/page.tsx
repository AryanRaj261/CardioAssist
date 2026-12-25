import { HeroCarousel, type HeroStats } from "@/components/HeroCarousel";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

async function loadHeroStats(): Promise<HeroStats> {
  const apiUrl = process.env.API_INTERNAL_URL ?? "http://api:8000";
  const secret = process.env.INTERNAL_API_SECRET ?? "";

  let apiOk = false;
  let dbOk = false;
  let pgvectorOk = false;
  let modelVersion = "model loading";
  let testAuc: string | null = null;
  let testRecall: string | null = null;
  let testF1: string | null = null;
  let threshold: string | null = null;

  try {
    const healthRes = await fetch(`${apiUrl}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const health = await healthRes.json();
    apiOk = true;
    dbOk = Boolean(health.database?.connected);
    pgvectorOk = Boolean(health.database?.pgvector_enabled);
    if (health.model_version) {
      modelVersion = String(health.model_version);
    }
  } catch {
    apiOk = false;
  }

  try {
    const metricsRes = await fetch(`${apiUrl}/metrics`, {
      headers: { "X-Internal-Secret": secret },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (metricsRes.ok) {
      const data = await metricsRes.json();
      const test = data.tabular?.held_out_test;
      if (test) {
        testAuc = Number(test.roc_auc).toFixed(3);
        testRecall = Number(test.recall).toFixed(3);
        testF1 = Number(test.f1).toFixed(3);
        threshold = Number(test.threshold).toFixed(2);
      }
    }
  } catch {
    // Keep null metrics when unavailable — never invent values.
  }

  return {
    apiOk,
    dbOk,
    pgvectorOk,
    modelVersion,
    testAuc,
    testRecall,
    testF1,
    threshold,
  };
}

export default async function HomePage() {
  const [stats, sessionUser] = await Promise.all([
    loadHeroStats(),
    getSessionUser(),
  ]);
  const initialUser = sessionUser
    ? { id: sessionUser.id, email: sessionUser.email, role: sessionUser.role }
    : null;
  return <HeroCarousel stats={stats} initialUser={initialUser} />;
}

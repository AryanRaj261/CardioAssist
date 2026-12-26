import type { Metadata } from "next";
import { PricingShowcase } from "@/components/PricingShowcase";

export const metadata: Metadata = {
  title: "Plans & Subscriptions — CardioAssist",
  description:
    "Explore CardioAssist educational screening tiers with glowing glassmorphism design and preview checkout.",
};

export default function PricingPage() {
  return <PricingShowcase />;
}

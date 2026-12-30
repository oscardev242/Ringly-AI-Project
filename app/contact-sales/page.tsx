import "../marketing.css";
import { PLANS, isPaidPlanId } from "@/lib/plans";
import { ContactSalesClient, TopBar } from "./contact-sales-client";

export const metadata = {
  title: "Talk to us about Custom — Ringly",
};

export default function ContactSalesPage() {
  const plans = PLANS.filter((p) => p.id === "free" || isPaidPlanId(p.id));

  return (
    <div className="marketing">
      <TopBar />
      <ContactSalesClient plans={plans} />
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentMembership } from "@/lib/current-business";
import { signOut } from "@/lib/actions/auth";
import { hasAccess, type Section } from "@/lib/permissions";
import { BusinessAvatar } from "./settings/business-photo";
import { MobileNav } from "./mobile-nav";
import "./app.css";

// Sections required to see each nav item — at least one must be
// view-or-better. Missing here means always visible to any active member
// (Overview, Notifications, Help) or handled separately (Billing, Business
// settings: owner-only).
const NAV_ACCESS: Record<string, Section[]> = {
  "/ai-receptionist": ["phone_numbers"],
  "/knowledge": ["business_knowledge"],
  "/automations": ["automations"],
  "/customers": ["customers_calls"],
  "/calendar": ["calendar"],
  "/integrations": ["calendar_connections", "phone_numbers"],
  "/analytics": ["reports"],
};

// Every dashboard page depends on the signed-in user's session (cookies),
// so it can never be prerendered as static — render it per request instead.
export const instant = false;

const NAV: [string, string, React.ReactNode][] = [
  [
    "/overview",
    "Overview",
    <svg key="home" viewBox="0 0 24 24">
      <path d="M12 3 3 10.5V20a1 1 0 0 0 1 1h5v-6h6v6h5a1 1 0 0 0 1-1v-9.5z" />
    </svg>,
  ],
  [
    "/ai-receptionist",
    "AI Receptionist",
    <svg key="spark" viewBox="0 0 24 24">
      <path d="M12 2c.9 5.3 3.1 7.5 8 8-4.9.5-7.1 2.7-8 8-.9-5.3-3.1-7.5-8-8 4.9-.5 7.1-2.7 8-8z" />
    </svg>,
  ],
  [
    "/knowledge",
    "Business knowledge",
    <svg key="book" viewBox="0 0 24 24">
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H12v18H5.5A1.5 1.5 0 0 1 4 19.5z" />
      <path d="M12 3h6.5A1.5 1.5 0 0 1 20 4.5v15a1.5 1.5 0 0 1-1.5 1.5H12z" />
    </svg>,
  ],
  [
    "/automations",
    "Automations",
    <svg key="automations" viewBox="0 0 24 24">
      <path d="M13 2 4 14h6l-1 8 9-12h-6z" />
    </svg>,
  ],
  [
    "/customers",
    "Customer Base",
    <svg key="customers" viewBox="0 0 24 24">
      <circle cx="9" cy="8" r="3.8" />
      <path d="M2 20c0-4 3-6 7-6s7 2 7 6z" />
      <path d="M15.5 4.3a3.8 3.8 0 0 1 0 7.4 6 6 0 0 0 0-7.4zM18 20c0-2.7-1-4.7-2.7-6 4 0 6.7 2 6.7 6z" />
    </svg>,
  ],
  [
    "/calendar",
    "Calendar",
    <svg key="calendar" viewBox="0 0 24 24">
      <path d="M8 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V3a1 1 0 0 1 1-1zM5 10v9h14v-9zm3 5h3v3H8z" />
    </svg>,
  ],
  [
    "/integrations",
    "Integrations",
    <svg key="puzzle" viewBox="0 0 24 24">
      <path d="M10 3h4v2.5a1.5 1.5 0 0 0 2.6 1A1.5 1.5 0 1 1 19 9.1a1.5 1.5 0 0 0 1 2.6H21v4h-2.5a1.5 1.5 0 0 0-1 2.6 1.5 1.5 0 1 1-2.6 1.1V21h-4v-2.5a1.5 1.5 0 0 0-2.6-1 1.5 1.5 0 1 1-1.1-2.6A1.5 1.5 0 0 0 5.5 13H3V9h2.5a1.5 1.5 0 0 0 1-2.6A1.5 1.5 0 1 1 9.1 5a1.5 1.5 0 0 0 .9-2z" />
    </svg>,
  ],
  [
    "/analytics",
    "Analytics and reports",
    <svg key="chart" viewBox="0 0 24 24">
      <path d="M4 20V4h2v14h14v2z" />
      <path d="M7 18v-6h2v6zM11 18V8h2v10zM15 18v-4h2v4z" />
    </svg>,
  ],
  [
    "/notifications",
    "Notifications",
    <svg key="bell" viewBox="0 0 24 24">
      <path d="M12 2a6 6 0 0 0-6 6v3.6L4 15h16l-2-3.4V8a6 6 0 0 0-6-6z" />
      <path d="M9.5 18a2.5 2.5 0 0 0 5 0z" />
    </svg>,
  ],
  [
    "/billing",
    "Billing and subscription",
    <svg key="card" viewBox="0 0 24 24">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5V8H3zM3 10h18v7.5A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" />
    </svg>,
  ],
  [
    "/settings",
    "Business settings",
    <svg key="gear" viewBox="0 0 24 24">
      <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM19.4 13a7.4 7.4 0 0 0 .1-1 7.4 7.4 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1l-.4-2.6h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4z" />
    </svg>,
  ],
  [
    "/help",
    "Help and support",
    <svg key="help" viewBox="0 0 24 24">
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm.1 15.3h-1.8v-1.8h1.8zM13.5 11c-.6.6-1 1-1 2H10.9c0-1.3.6-2 1.4-2.8.7-.7 1.3-1.2 1.3-2.1 0-1-.8-1.6-1.9-1.6-1 0-1.8.5-2.1 1.5l-1.6-.7C9.1 5.8 10.4 5 12 5c1.9 0 3.4 1.2 3.4 3 0 1.3-.7 2-1.9 3z" />
    </svg>,
  ],
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const membership = await getCurrentMembership();
  if (!membership) {
    console.error("[DashboardLayout] no membership, redirecting to /login");
    redirect("/login");
  }

  const visibleNav = NAV.filter(([href]) => {
    if (href === "/billing") return membership.role === "owner";
    const needed = NAV_ACCESS[href];
    if (!needed) return true;
    return needed.some((section) => hasAccess(membership.permissions[section], "view"));
  });

  return (
    <div className="ringly-app">
      <MobileNav>
        <aside className="side">
          <Link href="/overview" aria-label="Ringly home" className="brand-row">
            <BusinessAvatar url={membership.businessPhotoUrl} className="sm" />
            <span className="brand-name">{membership.businessName}</span>
          </Link>
          <nav className="navlinks" aria-label="Main">
            {visibleNav.map(([href, label, icon]) => (
              <Link key={href} href={href}>
                {icon}
                {label}
              </Link>
            ))}
          </nav>
          <div className="me">
            <Link href="/profile" className="profile-link" aria-label="View profile">
              <BusinessAvatar url={membership.businessPhotoUrl} className="md" />
            </Link>
            <Link href="/profile">
              <b>{membership.firstName}</b>
              <span>{membership.businessName}</span>
            </Link>
            <form action={signOut} style={{ flexBasis: "100%" }}>
              <button type="submit" className="out">
                Sign out
              </button>
            </form>
          </div>
        </aside>
      </MobileNav>
      <main>{children}</main>
    </div>
  );
}

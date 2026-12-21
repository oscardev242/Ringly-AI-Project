"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// Wraps the sidebar so it can slide in as an off-canvas drawer on mobile/
// tablet widths (<=1000px, matching app.css's existing shell breakpoint)
// while staying exactly as it already was on desktop — this component
// renders nothing extra there, just the same <aside> plus a hamburger
// button CSS hides above the breakpoint.
export function MobileNav({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<Element | null>(null);

  function close() {
    setOpen(false);
    toggleRef.current?.focus();
  }

  // Close the drawer on navigation — the layout itself doesn't remount
  // between pages, so without this it would stay open after a link click.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Esc closes it, focus moves into the drawer on open and back to the
  // toggle on close, and the rest of the page is hidden from screen
  // readers and keyboard tabbing while the drawer is open — the same
  // behavior a native <dialog> gives for free.
  useEffect(() => {
    if (!mainRef.current) {
      mainRef.current = document.querySelector(".ringly-app > main");
    }
    const main = mainRef.current as HTMLElement | null;

    if (open) {
      main?.setAttribute("inert", "");
      const firstNavLink = drawerRef.current?.querySelector<HTMLElement>("nav a");
      firstNavLink?.focus();
    } else {
      main?.removeAttribute("inert");
    }

    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className="navtoggle"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="dashboard-sidebar"
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {open ? (
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          ) : (
            <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          )}
        </svg>
      </button>
      {open && <div className="navbackdrop" onClick={close} aria-hidden="true" />}
      <div
        id="dashboard-sidebar"
        ref={drawerRef}
        role="dialog"
        aria-modal={open}
        aria-label="Main navigation"
        className={open ? "side-wrap open" : "side-wrap"}
      >
        {children}
      </div>
    </>
  );
}

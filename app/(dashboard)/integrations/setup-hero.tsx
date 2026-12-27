"use client";

import { useState } from "react";
import type { PhoneStatus } from "@/lib/actions/phone";
import { NumberSearchPanel, AgentSetupControl } from "./phone-connect";

type StepState = "done" | "next" | "upcoming";

function Step({
  state,
  index,
  title,
  detail,
  children,
}: {
  state: StepState;
  index: number;
  title: string;
  detail: string;
  children?: React.ReactNode;
}) {
  // "done" steps still need their controls (re-provision, add another
  // number, change calendar) to stay legible, so they get the same light
  // card as "next" — only a genuinely not-yet-reached step stays dim.
  return (
    <div className={`setup-step${state !== "upcoming" ? " next" : ""}`}>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <span className="step-badge" aria-hidden="true">
          {state === "done" ? "✓" : index}
        </span>
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
      {children}
    </div>
  );
}

// The onboarding checklist at the top of Integrations: three independent
// setup actions (number, AI receptionist, calendar), each usable at any time
// — not just while incomplete, so re-provisioning the agent or adding another
// number later still works from here once the banner's "done" state takes
// over the purple styling instead of disappearing outright.
export function SetupHero({
  phoneStatus,
  calendarConnected,
}: {
  phoneStatus: PhoneStatus;
  calendarConnected: boolean;
}) {
  const [numberOpen, setNumberOpen] = useState(false);

  const done = [
    phoneStatus.phoneConnectionStatus === "connected",
    phoneStatus.agentStatus === "active",
    calendarConnected,
  ];
  const stepsDone = done.filter(Boolean).length;

  let assignedNext = false;
  const states: StepState[] = done.map((d) => {
    if (d) return "done";
    if (!assignedNext) {
      assignedNext = true;
      return "next";
    }
    return "upcoming";
  });

  return (
    <section className="card hero">
      <div className="setup-hero-head">
        <div>
          <h2>{stepsDone === 3 ? "Ringly can take calls" : "Ringly can't take calls yet"}</h2>
          <p className="sub" style={{ color: "inherit", opacity: 0.85 }}>
            {stepsDone === 3
              ? "All three are set up — manage any of them below, any time."
              : "Finish these three steps and it can start answering."}
          </p>
        </div>
        <b style={{ color: "#fff" }}>{stepsDone} of 3 done</b>
      </div>

      <div className="setup-steps">
        <Step
          state={states[0]}
          index={1}
          title="Get a phone number"
          detail="This is the number Ringly answers. You'll see the price before you buy."
        >
          <div className="row">
            <button className="btn" type="button" onClick={() => setNumberOpen((o) => !o)}>
              {numberOpen ? "Close" : states[0] === "done" ? "Add another" : "Find a number"}
            </button>
          </div>
          {numberOpen && <NumberSearchPanel onPurchased={() => setNumberOpen(false)} />}
        </Step>

        <Step
          state={states[1]}
          index={2}
          title="Set up your AI receptionist"
          detail="Ringly builds it from your business profile and opening hours."
        >
          <AgentSetupControl status={phoneStatus} />
        </Step>

        <Step
          state={states[2]}
          index={3}
          title="Connect your calendar"
          detail="Ringly checks when you're free, then offers callers a time."
        >
          <div className="row">
            <a className="btn soft" href="/calendar">
              {states[2] === "done" ? "Manage" : "Connect"}
            </a>
          </div>
        </Step>
      </div>
    </section>
  );
}

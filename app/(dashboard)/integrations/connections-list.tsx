import type { PhoneStatus } from "@/lib/actions/phone";
import type { RetellConnectionStatus } from "@/lib/actions/retell-connection";
import { VoiceServiceRow } from "./retell-connection-card";

function formatPhoneNumber(e164: string): string {
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M6.6 10.8c1.4 2.8 3.8 5.2 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.3 1.2.4 2.4.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C11.6 21 3 12.4 3 2c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.4.6 3.6.1.3 0 .7-.3 1z" />
    </svg>
  );
}

function ForwardIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M13 5l7 7-7 7v-4c-5 0-8 1.5-10 5 .5-7 4-10.5 10-11z" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M8 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V3a1 1 0 0 1 1-1zM5 10v9h14v-9zm3 5h3v3H8z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm16 4-8 5-8-5v2l8 5 8-5z" />
    </svg>
  );
}

// A pure status mirror of the three setup-hero actions plus two evergreen
// platform rows (voice service, email) — nothing here is itself an input;
// every action lives in SetupHero above, or (for calendar/forwarding) on
// their own already-built pages/panels, so this list never has to duplicate
// that logic.
export function ConnectionsList({
  phoneStatus,
  forwardingStarted,
  calendarConnected,
  calendarDetail,
  retellStatus,
}: {
  phoneStatus: PhoneStatus;
  forwardingStarted: boolean;
  calendarConnected: boolean;
  calendarDetail: string;
  retellStatus: RetellConnectionStatus;
}) {
  const numberConnected = phoneStatus.phoneConnectionStatus === "connected";

  return (
    <section className="card">
      <h2>All connections</h2>
      <div className="rows">
        <div className="conn">
          <span className="ico" aria-hidden="true">
            <PhoneIcon />
          </span>
          <div>
            <b>Ringly number</b>
            <br />
            <span className="sub">Calls and texts</span>
          </div>
          <div className="row">
            {numberConnected ? (
              <>
                <span className="sub">{phoneStatus.phoneNumber ? formatPhoneNumber(phoneStatus.phoneNumber) : ""}</span>
                <a className="chip ok" href="#phone-numbers" style={{ textDecoration: "none" }}>
                  Connected
                </a>
              </>
            ) : (
              <span className="sub">Not set up</span>
            )}
          </div>
        </div>

        <div className="conn">
          <span className="ico" aria-hidden="true">
            <ForwardIcon />
          </span>
          <div>
            <b>Your existing number</b>
            <br />
            <span className="sub">Keep your current number and forward its calls to Ringly</span>
          </div>
          <div className="row">
            {!numberConnected ? (
              <span className="sub">Needs a Ringly number first</span>
            ) : forwardingStarted ? (
              <a className="btn soft" href="#existing-number">
                Manage
              </a>
            ) : (
              <a className="btn soft" href="#existing-number">
                Set up
              </a>
            )}
          </div>
        </div>

        <div className="conn">
          <span className="ico" aria-hidden="true">
            <CalendarIcon />
          </span>
          <div>
            <b>Calendar</b>
            <br />
            <span className="sub">Google, Outlook or Apple iCloud</span>
          </div>
          <div className="row">
            {calendarConnected ? (
              <a className="chip ok" href="/calendar" style={{ textDecoration: "none" }}>
                {calendarDetail}
              </a>
            ) : (
              <a className="sub" href="/calendar" style={{ textDecoration: "none" }}>
                Not connected
              </a>
            )}
          </div>
        </div>

        <VoiceServiceRow initial={retellStatus} />

        <div className="conn">
          <span className="ico" aria-hidden="true">
            <MailIcon />
          </span>
          <div>
            <b>Email</b>
            <br />
            <span className="sub">Gmail and Outlook, replying from your own address</span>
          </div>
          <div className="row">
            <span className="chip off">Coming soon</span>
          </div>
        </div>
      </div>
    </section>
  );
}

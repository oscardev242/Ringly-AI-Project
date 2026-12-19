// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

const FAQS: [string, string][] = [
  [
    "How do I change what Ringly says?",
    "Open AI Receptionist, edit the greeting, then try it in the test chat.",
  ],
  [
    "How do I take over a conversation?",
    "Open it in Conversations and take over — Ringly stays quiet there until you hand it back.",
  ],
  [
    "Why didn't Ringly book someone?",
    "Usually the calendar isn't connected yet. Check Integrations first.",
  ],
  [
    "Can I keep my phone number?",
    "Yes. Forward it to Ringly, or bring it across under Integrations.",
  ],
];

export default function HelpPage() {
  return (
    <div className="frame">
      <div className="top">
        <h1>Help and support</h1>
      </div>
      <div className="g2 wide">
        <section className="card">
          <h2>Common questions</h2>
          <div>
            {FAQS.map(([q, a], i) => (
              <details key={q} open={i === 0}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Ask our team</h2>
          <form>
            <label className="field">
              <span>What&apos;s going on?</span>
              <textarea rows={5} name="message" />
            </label>
            <button className="btn" type="submit" style={{ marginTop: 14 }}>
              Send message
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

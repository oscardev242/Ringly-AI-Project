import Link from "next/link";
import "../marketing.css";
import { ConsentFormPreview } from "./consent-form-preview";
import { PublicOptInForm } from "./public-opt-in-form";

export const metadata = { title: "SMS Consent & Messaging Policy — Ringly" };
// Reads searchParams (the optional ?business= preview param) — same
// Cache Components opt-out used by every other dynamic page in this app.
export const instant = false;

// Public, unauthenticated page documenting Ringly's SMS consent and
// messaging policy — built for Twilio's toll-free verification review
// (which asks for a public URL showing the opt-in process, consent
// wording, and links to the Privacy Policy and Terms & Conditions), and
// for anyone else who wants to see it. The supplied policy text (sections
// 1-9) is reproduced verbatim below. Its own "Implementation and
// carrier-verification checklist" section is deliberately NOT reproduced
// here — the source document itself says that checklist is an internal
// completion aid and should not be published as part of the public policy.
export default async function SmsConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ business?: string }>;
}) {
  const { business } = await searchParams;
  const businessName = business?.trim() || "Ringly";

  return (
    <div className="marketing">
      <header className="nav legal-nav">
        <div className="wrap">
          <Link className="brand" href="/">
            Ringly
          </Link>
        </div>
      </header>

      <main className="legal">
        <div className="wrap">
          <h1>Ringly SMS Consent &amp; Messaging Policy</h1>
          <p className="updated">
            <strong>Last updated: 23 December 2026</strong>
          </p>

          <p>
            This page explains how Ringly handles SMS consent and messaging for businesses using the Ringly
            platform.
          </p>
          <div className="notice">
            <strong>Important distinction:</strong> Ringly provides messaging software to business customers. The
            business that sends a message to its own customers is responsible for collecting the recipient&apos;s
            consent and identifying itself in the message. Ringly&apos;s own website consent form (if any) is
            separate from each Ringly customer&apos;s consent process.
          </div>

          <h2>1. Who sends the messages?</h2>
          <p>
            When a business uses Ringly to send or receive text messages, the messages are sent on behalf of that
            business using a phone number configured for that business. The business name should be clear in the
            form where consent is collected and in the messages sent.
          </p>
          <p>
            Ringly does not give a business permission to message people merely because the business has an
            account with Ringly. Each business must have a valid basis and any required consent before messaging a
            person.
          </p>

          <h2>2. What messages may a customer receive?</h2>
          <p>
            Depending on the choices made by the customer and the services requested, a business may send
            non-marketing, service-related messages such as:
          </p>
          <ul>
            <li>appointment or booking confirmations;</li>
            <li>appointment and job reminders;</li>
            <li>scheduling changes and arrival updates;</li>
            <li>responses to a customer&apos;s enquiry or missed call;</li>
            <li>service-status notifications; and</li>
            <li>other messages directly related to a service the customer requested.</li>
          </ul>
          <p>
            Promotional or marketing messages must not be sent under a service-message consent unless the customer
            has separately provided the marketing consent required by applicable law.
          </p>

          <h2>3. How consent must be collected</h2>
          <p>
            A business must obtain consent before sending SMS messages where required by applicable law and
            carrier rules. Consent must be voluntary, specific, informed, and recorded.
          </p>
          <p>
            For website forms, the business should use a separate, optional, unchecked SMS consent checkbox. The
            checkbox must not be pre-selected, and a customer must be able to submit the form or request the
            service without agreeing to receive SMS messages, unless the message is necessary to fulfil a specific
            request and the legal basis has been properly assessed.
          </p>
          <p>
            The form must identify the business that will send the messages, describe the message types, state
            that message frequency may vary, and include applicable message and data rate disclosures. It must
            link to the relevant Privacy Policy and Terms &amp; Conditions.
          </p>
          <p>
            A business must not treat a phone number supplied for a quote, booking, account, or other purpose as
            automatic permission for unrelated SMS marketing.
          </p>

          <h3>Suggested website checkbox wording</h3>
          <p>
            The business should replace <code>[BUSINESS NAME]</code> with its real trading name before publishing
            the form:
          </p>
          <div className="notice">
            ☐ I agree to receive text messages from [BUSINESS NAME] about my enquiry, appointment, job reminders,
            scheduling updates, and service notifications. Message frequency varies. Message and data rates may
            apply. Reply STOP to opt out or HELP for help. Consent is not a condition of purchase. See our Privacy
            Policy and Terms &amp; Conditions.
          </div>
          <p>
            This wording is a starting template, not proof that consent has been collected. The business must make
            sure the form accurately reflects its actual messaging practices and legal obligations. If marketing
            messages will be sent, use a separate, optional marketing consent checkbox that clearly describes
            promotional messages.
          </p>

          <h2>4. Verbal, paper, and other consent methods</h2>
          <p>
            If a business collects consent by phone, in person, on paper, or through another method, it must use a
            clear consent statement and keep reliable evidence of the customer&apos;s affirmative agreement. The
            record should identify the business, the phone number, the date and time, the method and source of
            consent, the message purpose, and the disclosure presented to the customer.
          </p>
          <p>
            A business must not select &quot;website opt-in&quot; in a carrier verification application unless a
            real public website form is live and actually collects consent as described.
          </p>

          <h2>5. Opt-out and help instructions</h2>
          <p>
            A recipient can opt out of SMS messages by replying <strong>STOP</strong> to a message where
            supported. After an opt-out, the business must stop sending further messages covered by that opt-out,
            except for a permitted confirmation or other communication allowed by applicable law.
          </p>
          <p>
            A recipient can reply <strong>HELP</strong> for assistance where supported. The business should
            identify itself and provide a suitable contact method.
          </p>
          <p>
            If a recipient asks to stop messages through another reasonable channel, the business must process
            that request as required by applicable law and its messaging provider&apos;s rules. A business must
            not attempt to bypass an opt-out by switching numbers or messaging services.
          </p>

          <h2>6. Message frequency and charges</h2>
          <p>
            Message frequency varies according to the customer&apos;s interaction with the business, appointments,
            and service activity. Message and data rates may apply. The recipient&apos;s mobile carrier determines
            applicable charges and delivery conditions.
          </p>
          <p>
            Ringly does not guarantee message delivery, timing, or availability. Carriers and messaging providers
            may filter, delay, or block messages.
          </p>

          <h2>7. Privacy and sharing of mobile information</h2>
          <p>
            A business must explain in its own privacy notice how it collects and uses customer phone numbers and
            messaging consent records.
          </p>
          <p>
            Ringly uses information as described in the <Link href="/privacy">Ringly Privacy Policy</Link>.
          </p>
          <p>
            <strong>
              Mobile information and SMS consent data will not be shared with third parties or affiliates for
              their own marketing or promotional purposes.
            </strong>{" "}
            All the above categories exclude text messaging originator opt-in data and consent; this information
            won&apos;t be shared with any third parties. Information may be processed by service providers acting
            on behalf of Ringly or the relevant business to provide messaging, hosting, support, security, and
            related services, subject to applicable agreements and law. It must not be sold or provided to
            unrelated parties for their own promotional campaigns.
          </p>

          <h2>8. Business customer responsibilities</h2>
          <p>Each business using Ringly is responsible for:</p>
          <ul>
            <li>identifying itself accurately to customers;</li>
            <li>collecting and retaining the required consent before sending messages;</li>
            <li>using the phone number and messaging purpose disclosed to the recipient;</li>
            <li>separating service-related and marketing consent where required;</li>
            <li>honouring STOP and other opt-out requests;</li>
            <li>keeping its contact lists accurate and free of unauthorised numbers;</li>
            <li>complying with applicable laws, carrier policies, and messaging-provider requirements; and</li>
            <li>ensuring message content is truthful, relevant, and lawful.</li>
          </ul>
          <p>
            Ringly may restrict messaging, suspend a number, or disable messaging features if it detects suspected
            unlawful messaging, consent abuse, carrier violations, or other material risks.
          </p>

          <h2>9. Contact</h2>
          <p>For questions about Ringly&apos;s platform or this policy:</p>
          <p>
            <strong>Email:</strong> hello@ringlyai.space
            <br />
            <strong>Website:</strong> https://ringlyai.space
          </p>
          <p>For a message sent by a Ringly customer business, contact the business identified in that message.</p>

          <hr style={{ margin: "40px 0", border: 0, borderTop: "1px solid var(--line)" }} />

          <h2>Public opt-in form</h2>
          <p>
            This is the real, functional public opt-in form a customer uses to contact a participating business
            and, optionally, agree to receive SMS messages from it. Submitting it creates a real enquiry record;
            checking the box separately records a real, timestamped SMS consent. Business name pre-filled from
            this link: <strong>{businessName}</strong>.
          </p>

          <PublicOptInForm businessName={businessName} />

          <hr style={{ margin: "40px 0", border: 0, borderTop: "1px solid var(--line)" }} />

          <h2>The actual consent form</h2>
          <p>
            This is the live form a staff member fills in — the exact checkboxes, wording, and links a customer&apos;s
            consent is recorded against. Business name shown: <strong>{businessName}</strong>.
          </p>

          <ConsentFormPreview businessName={businessName} />
        </div>
      </main>

      <footer>
        <div className="wrap">
          <Link className="brand" href="/">
            Ringly
          </Link>
          <nav aria-label="Footer">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms &amp; Conditions</Link>
            <Link href="/sms-consent">SMS Consent</Link>
          </nav>
        </div>
        <div className="wrap">
          <p>ABN 23 645 401 292 — Oscar Howard Mumford</p>
        </div>
      </footer>
    </div>
  );
}

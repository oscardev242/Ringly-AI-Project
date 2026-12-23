import Link from "next/link";
import "../marketing.css";

export const metadata = { title: "Privacy Policy — Ringly" };

export default function PrivacyPage() {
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
          <h1>Ringly Privacy Policy</h1>
          <p className="updated">
            <strong>Effective date:</strong> December 23, 2026
            <br />
            <strong>Last updated:</strong> December 23, 2026
          </p>
          <div className="notice">
            <strong>Publication note:</strong> This is a working draft based on the supplied Ringly policy. It is
            not legal advice and has not been reviewed by a lawyer. The items marked{" "}
            <span className="fill">[ACTION REQUIRED]</span> contain facts that cannot safely be inferred from the
            supplied document. Confirm them and have a qualified US privacy lawyer review this policy before
            publishing.
          </div>

          <div className="toc">
            <p>Contents</p>
            <ol>
              <li>Who we are</li>
              <li>Information we collect</li>
              <li>How we use information</li>
              <li>The AI receptionist and call processing</li>
              <li>Voice recordings and transcripts</li>
              <li>SMS communications and consent</li>
              <li>Appointment and booking information</li>
              <li>Third-party service providers</li>
              <li>Data storage, security and retention</li>
              <li>Data sharing and disclosure</li>
              <li>Your privacy rights</li>
              <li>Cookies and analytics</li>
              <li>Children&apos;s privacy</li>
              <li>International data processing</li>
              <li>Contact us</li>
              <li>Changes to this policy</li>
            </ol>
          </div>

          <h2>1. Who we are</h2>
          <p>
            Ringly (&quot;Ringly,&quot; &quot;we,&quot; &quot;us&quot;) provides an AI receptionist and related
            software-as-a-service platform (the &quot;Service&quot;) used by home-service businesses, including
            electricians, plumbers, HVAC companies, roofers, locksmiths, pest-control businesses and similar
            trades. The Service helps these businesses answer and manage customer calls, texts, bookings and
            customer records. This Privacy Policy explains what information we collect through the Service, how
            we use it, and the choices available to you.
          </p>
          <p>
            Ringly is operated by{" "}
            <span className="fill">
              [ACTION REQUIRED: INSERT THE FULL LEGAL NAME OF THE PERSON OR LEGAL ENTITY THAT OPERATES RINGLY]
            </span>
            , with a business address of{" "}
            <span className="fill">
              [ACTION REQUIRED: INSERT A VALID BUSINESS OR REGISTERED ADDRESS, OR OBTAIN LEGAL ADVICE ON AN
              APPROPRIATE ADDRESS FOR PRIVACY NOTICES]
            </span>
            .
          </p>
          <p>
            This policy applies to Ringly&apos;s own website, dashboard and SMS/voice platform. It does not apply
            to a trade business&apos;s separate website or to information that business collects outside Ringly.
          </p>
          <p>
            Two kinds of people use the Service, and this policy covers both: (1) the trade business that signs up
            for and configures Ringly (an &quot;Account&quot;), and (2) that business&apos;s own customers, who
            call, text or book with the business and whose information the Account holder enters into or collects
            through Ringly on the business&apos;s behalf. Ringly&apos;s platform-level policies (this page and our
            Terms &amp; Conditions) are separate from, and do not replace, the privacy or messaging disclosures an
            individual trade business gives its own customers.
          </p>

          <h2>2. Information we collect</h2>
          <p>We collect the following categories of information through the Service:</p>
          <ul>
            <li>
              <strong>Account information:</strong> name, email address, password (handled by our authentication
              provider, Supabase, rather than stored by Ringly in plain text), and business details provided at
              signup, such as business name, trade/industry, business phone number, website and business hours.
            </li>
            <li>
              <strong>Customer information entered or collected through the Service:</strong> names, phone
              numbers, email addresses, service addresses, job/service details, notes and appointment details for
              an Account holder&apos;s own customers.
            </li>
            <li>
              <strong>Call data:</strong> the phone numbers involved in a call, call duration and call status and,
              where recording is enabled and callers have been appropriately informed, call recordings and text
              transcripts.
            </li>
            <li>
              <strong>SMS/text message data:</strong> message content and metadata, including sender, recipient,
              timestamp and delivery status, for messages sent and received through the Service, together with
              SMS consent records.
            </li>
            <li>
              <strong>Billing information:</strong> payment information is processed by our payment processor,
              Stripe. Ringly does not store full payment-card numbers.
            </li>
            <li>
              <strong>Usage information:</strong> technical and log information generated when people use the
              dashboard and Service.
            </li>
          </ul>

          <h2>3. How we use information</h2>
          <p>We use the information described above to:</p>
          <ul>
            <li>Operate the AI receptionist, including answering calls, taking messages and booking appointments.</li>
            <li>
              Send appointment confirmations, scheduling updates, job reminders and customer-service text messages
              on an Account&apos;s behalf, where the required consent has been obtained and recorded.
            </li>
            <li>Maintain an Account holder&apos;s customer records, call history and booking history.</li>
            <li>Provide customer support and respond to inquiries.</li>
            <li>Process subscription payments and manage billing.</li>
            <li>Maintain the security and integrity of the Service and comply with legal obligations.</li>
            <li>Improve, maintain and troubleshoot the Service.</li>
          </ul>

          <h2>4. The AI receptionist and call processing</h2>
          <p>
            When someone calls a business using Ringly, the call may be answered by Ringly&apos;s AI receptionist,
            which uses voice-AI technology provided by Retell AI. The content of the call, including what the
            caller says and what the AI responds, may be processed in real time to understand the caller,
            generate a response and, where configured, take actions such as logging a message, saving caller
            details or booking an appointment on the business&apos;s calendar.
          </p>
          <p>
            The Account holder configures what the AI receptionist knows and does, including its greeting,
            business information, FAQs, booking rules and escalation triggers, through the Ringly dashboard. That
            configuration and any business knowledge entered into it are also stored as part of the Service.
          </p>

          <h2>5. Voice recordings and transcripts</h2>
          <p>
            Whether a call is recorded, and how long a recording is retained, may depend on the Account
            holder&apos;s settings and applicable law. Where recording is enabled, the Account holder is
            responsible for ensuring that callers receive any notice and that any consent required by applicable
            law is obtained. Where a call is recorded, an audio recording and/or text transcript may be generated,
            stored as part of the call record and made available to the Account holder in the dashboard.
          </p>
          <p>
            <span className="fill">
              [ACTION REQUIRED: Confirm the exact recording behaviour in the live product, including whether
              recording is enabled by default, how callers are notified, and the actual retention/deletion period.
              Make sure the product&apos;s call announcement and settings match this section.]
            </span>
          </p>

          <h2>6. SMS communications and messaging consent</h2>
          <p>
            Ringly can send transactional text messages, such as appointment confirmations, scheduling updates,
            job reminders and customer-service messages, and may support promotional or marketing text messages
            separately, on an Account holder&apos;s behalf to that Account&apos;s own customers.
          </p>
          <p>
            A phone number, a call to a business or an appointment booking is not, by itself, treated as consent
            to receive text messages. The relevant type of consent must be obtained and recorded before messages
            are sent. Message frequency varies, and message and data rates may apply. A recipient can reply{" "}
            <strong>STOP</strong> to opt out of messages and <strong>HELP</strong> for help. Message handling and
            opt-out controls are subject to the capabilities and configuration of the relevant messaging provider.
          </p>
          <p>
            <strong>
              We do not share mobile phone numbers or SMS consent information with third parties or affiliates for
              their own marketing or promotional purposes.
            </strong>{" "}
            Phone numbers and consent records are used to operate the messaging features described above and are
            shared with service providers only as needed to deliver those messages.
          </p>

          <h2>7. Appointment and booking information</h2>
          <p>
            When an appointment is booked, whether by the AI receptionist during a call or by a staff member in
            the dashboard, Ringly may store the customer&apos;s name, contact details, service details, location
            and appointment time. Where the Account has connected a calendar, Ringly uses its calendar integration
            to create or manage the corresponding calendar event.
          </p>

          <h2>8. Third-party service providers</h2>
          <p>
            Ringly uses third-party service providers to operate the Service. Based on the supplied implementation
            information, these include:
          </p>
          <ul>
            <li>
              <strong>Twilio</strong> — telephone and SMS infrastructure, including connecting phone numbers,
              placing and receiving calls, and sending and receiving text messages.
            </li>
            <li>
              <strong>Retell AI</strong> — voice-AI technology that powers the AI receptionist and processes call
              audio in real time.
            </li>
            <li>
              <strong>Supabase</strong> — database, authentication and backend infrastructure.
            </li>
            <li>
              <strong>Stripe</strong> — payment processing for subscription billing.
            </li>
            <li>
              <strong>Apiroc</strong> — calendar integration used to create and manage appointments on an
              Account&apos;s connected calendar.
            </li>
            <li>
              <strong>Resend</strong> — transactional email delivery, such as account or service-related emails.
            </li>
            <li>
              <strong>OpenAI</strong> — certain dashboard assistant features that help an Account holder search or
              ask questions about their own business data.
            </li>
            <li>
              <strong>Vercel</strong> — application hosting.
            </li>
          </ul>
          <p>
            These providers process information as needed to provide their respective services and are subject to
            their own privacy terms and practices.{" "}
            <span className="fill">
              [ACTION REQUIRED: Confirm that every provider listed above is currently used in the production
              application, identify any additional providers that receive personal data, and remove any provider
              that is not actually used.]
            </span>
          </p>

          <h2>9. Data storage, security and retention</h2>
          <p>
            Ringly stores Service data using Supabase-hosted database infrastructure. Supabase describes security
            measures for its platform, including encryption in transit and at rest. Access to an Account&apos;s
            data within Ringly is intended to be restricted to authenticated users associated with that Account,
            such as its owner and authorised staff, subject to role-based permissions.
          </p>
          <p>
            Ringly retains information for as long as reasonably necessary to provide the Service, maintain
            Account records, comply with legal obligations, resolve disputes and enforce agreements. When an
            Account is closed, Ringly will delete or de-identify information in accordance with its applicable
            deletion procedures, except where information must be retained for a longer period, such as billing
            or accounting records.
          </p>
          <p>
            <span className="fill">
              [ACTION REQUIRED: Insert the actual deletion/retention periods for closed accounts, call recordings,
              transcripts, SMS records, customer records, backups and billing records. Do not publish a specific
              number of days until it has been confirmed against the implemented deletion and backup processes.]
            </span>
          </p>
          <p>
            Ringly uses access controls and security measures intended to protect information. No online service
            can guarantee that information will be completely secure.
          </p>
          <p>
            <span className="fill">
              [ACTION REQUIRED: Add any further security measures only if verified in the production system. Do
              not claim certifications or audits that Ringly has not obtained.]
            </span>
          </p>

          <h2>10. Data sharing and disclosure</h2>
          <p>Ringly does not sell personal information. Ringly may share information:</p>
          <ul>
            <li>With the service providers listed in Section 8, as needed to operate the Service.</li>
            <li>
              Within an Account, where the Account&apos;s owner and authorised staff may access that Account&apos;s
              own customer and call data in accordance with their permissions.
            </li>
            <li>
              Where required by law, legal process or a lawful request, or where disclosure is reasonably
              necessary to protect the rights, property or safety of Ringly, its users or others.
            </li>
            <li>
              In connection with a merger, acquisition, financing or sale of all or part of Ringly&apos;s business,
              subject to appropriate protections for personal information.
            </li>
          </ul>

          <h2>11. Your privacy rights</h2>
          <p>
            Depending on where you live, you may have rights to access, correct, delete or receive a copy of your
            personal information, and to opt out of certain processing. The rights available to you depend on
            applicable law and the circumstances of the request.
          </p>
          <p>
            A customer of one of Ringly&apos;s business Accounts should generally contact that business directly
            about personal information the business collected about them through Ringly. The business, as the
            Account holder, is responsible for responding to requests about its own customers, subject to
            applicable law. Account holders with questions about their own Account data, and anyone wishing to
            contact Ringly directly about a privacy request, can use the contact details in Section 15.
          </p>
          <p>
            <span className="fill">
              [ACTION REQUIRED: Have US privacy counsel determine which state privacy laws apply to Ringly and its
              customers, and add any required state-specific disclosures, rights, appeal process, authorised-agent
              process and designated request method. Do not state that a particular law applies until
              applicability has been assessed.]
            </span>
          </p>

          <h2>12. Cookies and analytics</h2>
          <p>
            Ringly may use cookies or similar technologies that are necessary to operate the website and
            dashboard, including technologies used by Supabase authentication to maintain signed-in sessions.
          </p>
          <p>
            <span className="fill">
              [ACTION REQUIRED: Verify the production website and dashboard for all cookies, local/session
              storage, analytics, advertising pixels, error-monitoring and tracking tools. List the tools actually
              used and explain their purposes. The supplied draft says no third-party advertising or analytics
              cookies were found in the codebase when it was prepared, but that has not been independently
              verified here.]
            </span>
          </p>

          <h2>13. Children&apos;s privacy</h2>
          <p>
            The Service is intended for business use by adults operating or working at a home-service business and
            is not directed to children under 13. Ringly does not knowingly seek to collect personal information
            from children under 13. If you believe a child has provided personal information to Ringly, contact us
            using the details in Section 15 so that we can review the request and take appropriate steps.
          </p>

          <h2>14. International data processing</h2>
          <p>
            Ringly is intended for use by businesses operating in the United States. Ringly and its service
            providers may process or store information in the United States and in other countries where they or
            their service providers operate. Where required by applicable law, Ringly will use appropriate
            measures for international transfers of personal information.
          </p>
          <p>
            <span className="fill">
              [ACTION REQUIRED: Confirm the actual hosting and processing regions used by Supabase, Twilio, Retell
              AI, Stripe, Apiroc, Resend, OpenAI and Vercel for Ringly&apos;s production accounts. Add specific
              country/transfer disclosures or safeguards where required. Do not claim all data stays in the
              United States unless verified.]
            </span>
          </p>

          <h2>15. Contact us</h2>
          <p>For questions about this Privacy Policy or privacy-related requests, contact:</p>
          <p>
            <strong>Email:</strong>{" "}
            <span className="fill">
              [ACTION REQUIRED: CONFIRM THE PRIVACY CONTACT EMAIL ADDRESS — for example, whether{" "}
              <code>hello@ringlyai.space</code> is the correct monitored address for privacy requests.]
            </span>
          </p>
          <p>
            <strong>Business/legal name:</strong>{" "}
            <span className="fill">[ACTION REQUIRED: INSERT THE LEGAL OPERATOR NAME.]</span>
          </p>
          <p>
            <strong>Postal address:</strong>{" "}
            <span className="fill">
              [ACTION REQUIRED: INSERT THE APPROPRIATE BUSINESS OR PRIVACY CONTACT ADDRESS, OR OBTAIN LEGAL ADVICE
              ON AN ALTERNATIVE.]
            </span>
          </p>

          <h2>16. Changes to this policy</h2>
          <p>
            Ringly may update this Privacy Policy from time to time. The &quot;Last updated&quot; date at the top
            of the policy will be revised when changes are made. Where required, material changes will be
            communicated through the dashboard, by email or by another appropriate method. The updated policy will
            explain when the changes take effect.
          </p>

          <hr style={{ margin: "40px 0", border: 0, borderTop: "1px solid var(--line)" }} />

          <h2>Outstanding information required before publication</h2>
          <p>The following cannot be truthfully completed from the supplied document alone:</p>
          <ul>
            <li>
              <strong>Legal operator name</strong> — the full legal name of the individual or entity operating
              Ringly.
            </li>
            <li>
              <strong>Business/privacy address</strong> — the address that should legally appear in the policy.
            </li>
            <li>
              <strong>Privacy contact email</strong> — confirm the monitored address for privacy requests.
            </li>
            <li>
              <strong>Retention schedule</strong> — actual deletion periods for closed accounts, calls,
              recordings, transcripts, SMS, customer data, backups and billing records.
            </li>
            <li>
              <strong>Recording behaviour</strong> — confirm defaults, caller notice and retention in the live
              product.
            </li>
            <li>
              <strong>Applicable US state privacy laws</strong> — obtain a legal applicability review and add
              required notices.
            </li>
            <li>
              <strong>Cookies and analytics</strong> — verify production cookies, analytics, tracking and
              monitoring tools.
            </li>
            <li>
              <strong>International processing</strong> — verify the actual regions used by production vendors
              and any required transfer disclosures.
            </li>
            <li>
              <strong>Provider list</strong> — confirm each listed provider is actually used in production and add
              any missing providers.
            </li>
          </ul>
          <p>
            <strong>
              Do not submit this as a final legal policy or use it as the sole proof of SMS opt-in.
            </strong>{" "}
            The Privacy Policy explains privacy practices; Twilio opt-in proof must separately show the actual
            customer-facing consent process, such as the live form and unchecked consent checkbox used by the
            relevant trade business.
          </p>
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
          </nav>
        </div>
      </footer>
    </div>
  );
}

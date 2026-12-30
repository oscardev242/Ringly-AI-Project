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
            <strong>Last updated: 23 December 2026</strong>
          </p>

          <p>
            This Privacy Policy explains how Ringly collects, uses, stores, and shares information when you visit
            the Ringly website, create an account, or use the Ringly platform and related services (the
            &quot;Service&quot;).
          </p>
          <p>
            Ringly is an AI receptionist and business communications platform. The Service may help businesses
            answer calls, manage enquiries, capture customer details, organise appointments, maintain customer
            records, and send service-related messages.
          </p>
          <p>
            By using the Service, you acknowledge that you have read this Privacy Policy. If you do not agree with
            this Policy, do not use the Service.
          </p>

          <h2>1. Information we collect</h2>
          <p>The information we collect depends on how you use Ringly and which features are enabled.</p>

          <h3>1.1 Account and business information</h3>
          <p>We may collect:</p>
          <ul>
            <li>account name and email address;</li>
            <li>login and authentication information;</li>
            <li>business name, business type, contact details, and operating information;</li>
            <li>account roles, team members, and permission settings;</li>
            <li>subscription, plan, billing status, and transaction references; and</li>
            <li>preferences, configuration, and support requests.</li>
          </ul>
          <p>
            Payment card details are generally handled by the payment provider used at checkout. Ringly may
            receive payment status, subscription details, billing identifiers, and limited transaction information
            needed to manage your account.
          </p>

          <h3>1.2 Caller and customer information</h3>
          <p>
            When a business uses Ringly to handle its customer communications, the Service may process information
            supplied by callers or entered by the business, including:
          </p>
          <ul>
            <li>names and phone numbers;</li>
            <li>email addresses and service addresses;</li>
            <li>enquiry details, job descriptions, and service requirements;</li>
            <li>appointment requests, bookings, and scheduling information;</li>
            <li>call audio, recordings, transcripts, and call summaries, where those features are enabled;</li>
            <li>messages sent or received through supported messaging features;</li>
            <li>customer history, notes, and interaction records; and</li>
            <li>information about urgency, requested services, or follow-up actions.</li>
          </ul>
          <p>
            The business using Ringly determines what information it collects from its own customers and is
            responsible for providing any notices and obtaining any permissions or consents required by law.
          </p>

          <h3>1.3 Technical and usage information</h3>
          <p>We may collect technical information such as:</p>
          <ul>
            <li>IP address and approximate location derived from it;</li>
            <li>browser type, device type, operating system, and language;</li>
            <li>pages and features accessed, timestamps, and interaction events;</li>
            <li>diagnostic, error, performance, and security logs; and</li>
            <li>cookie or similar technology information where such technologies are used.</li>
          </ul>

          <h3>1.4 Support and communications</h3>
          <p>
            If you contact support or communicate with Ringly, we may process the contents of your message,
            contact details, attachments you provide, and information needed to investigate and respond.
          </p>

          <h2>2. How we use information</h2>
          <p>We may use information to:</p>
          <ul>
            <li>create, authenticate, and administer accounts;</li>
            <li>provide, operate, and maintain the Service;</li>
            <li>configure AI receptionist behaviour and business knowledge;</li>
            <li>process calls, messages, customer enquiries, and appointment workflows;</li>
            <li>create customer records, call summaries, notifications, and analytics;</li>
            <li>connect calendars, phone numbers, messaging services, and other integrations you choose;</li>
            <li>process subscriptions, payments, and billing administration;</li>
            <li>provide support and respond to requests;</li>
            <li>detect, prevent, and investigate fraud, abuse, security incidents, and service misuse;</li>
            <li>monitor and improve reliability, performance, and functionality;</li>
            <li>comply with legal obligations and enforce applicable terms; and</li>
            <li>communicate important service, security, billing, and policy updates.</li>
          </ul>
          <p>
            We do not use customer call recordings, transcripts, or business data for unrelated purposes simply
            because they are processed by the Service.
          </p>

          <h2>3. AI processing</h2>
          <p>
            Ringly includes AI-powered features that may process caller speech, text, business instructions, FAQs,
            customer details, and other information to generate responses, summaries, classifications, or workflow
            actions.
          </p>
          <p>
            AI outputs may be inaccurate or incomplete. Businesses should review their configurations and maintain
            appropriate human oversight.
          </p>
          <p>
            Information may be processed by third-party AI, voice, speech, or infrastructure providers to deliver
            the features requested by the business. The information shared is limited to what is reasonably needed
            for the relevant feature, subject to the applicable provider arrangements.
          </p>

          <h2>4. Calls, recordings, and transcripts</h2>
          <p>
            Depending on the business&apos;s configuration and the features enabled, Ringly may process call
            metadata, audio, recordings, transcripts, summaries, and caller details.
          </p>
          <p>The business using Ringly is responsible for:</p>
          <ul>
            <li>deciding whether call recording or transcription is enabled;</li>
            <li>providing required notices to callers;</li>
            <li>obtaining consent where required;</li>
            <li>using recordings and transcripts only for lawful purposes; and</li>
            <li>setting appropriate access and retention practices for its team.</li>
          </ul>
          <p>
            If you are a caller contacting a business that uses Ringly, contact that business directly for
            questions about its call-recording practices or the information it controls.
          </p>

          <h2>5. SMS and messaging privacy</h2>
          <p>
            Ringly may process phone numbers, message content, delivery information, opt-in records, and opt-out
            records to provide supported messaging features.
          </p>
          <p>
            A business using Ringly is responsible for obtaining legally required consent before sending messages
            and for honouring opt-out requests, including STOP requests where supported.
          </p>
          <p>
            <strong>
              Mobile information and SMS consent data will not be shared with third parties or affiliates for
              their own marketing or promotional purposes. All the above categories exclude text messaging
              originator opt-in data and consent; this information won&apos;t be shared with any third parties.
            </strong>
          </p>
          <p>
            Messaging and opt-in information may be processed by service providers acting on behalf of Ringly
            solely as needed to provide, route, secure, and support the messaging service, subject to applicable
            agreements and law. It is not sold or provided to unrelated parties for their own promotional
            campaigns.
          </p>
          <p>
            Message and data rates may apply to recipients. Delivery and availability depend on carriers and
            messaging providers.
          </p>

          <h2>6. How we share information</h2>
          <p>We may share information in the following limited circumstances:</p>

          <h3>6.1 Service providers</h3>
          <p>We may use service providers to operate the Service, such as providers for:</p>
          <ul>
            <li>cloud hosting, databases, and application infrastructure;</li>
            <li>account authentication and security;</li>
            <li>AI, voice, speech processing, and call handling;</li>
            <li>phone numbers, telecommunications, and SMS delivery;</li>
            <li>payment processing and subscription management;</li>
            <li>email delivery and customer support; and</li>
            <li>calendar and other integrations that a user chooses to connect.</li>
          </ul>
          <p>
            These providers may process information on our behalf to provide their services. They are not
            authorised to use information they process for Ringly to independently market their own products to
            you.
          </p>

          <h3>6.2 Integrations you enable</h3>
          <p>
            If you connect a third-party service, information may be exchanged with that provider as needed to
            operate the integration. The third party&apos;s own privacy policy and terms may also apply.
          </p>
          <p>
            You can generally disconnect an integration through the relevant account settings. Disconnecting an
            integration may not delete information already held by the third-party provider.
          </p>

          <h3>6.3 Legal, safety, and business transfers</h3>
          <p>We may disclose information if reasonably necessary to:</p>
          <ul>
            <li>comply with applicable law, regulation, legal process, or lawful requests;</li>
            <li>protect the rights, safety, and security of Ringly, users, customers, or others;</li>
            <li>investigate fraud, abuse, or security incidents; or</li>
            <li>
              complete a merger, financing, restructuring, acquisition, or sale of all or part of the relevant
              business, subject to appropriate protections and applicable law.
            </li>
          </ul>

          <h3>6.4 No sale of personal information</h3>
          <p>
            Ringly does not sell personal information for money. We do not share mobile information or SMS
            consent data with third parties or affiliates for their own marketing or promotional purposes.
          </p>

          <h2>7. Data retention</h2>
          <p>We retain information for as long as reasonably necessary to:</p>
          <ul>
            <li>provide the Service and maintain your account;</li>
            <li>
              preserve customer, call, booking, and messaging records according to the business&apos;s
              configuration and product features;
            </li>
            <li>resolve disputes and provide support;</li>
            <li>maintain security, prevent fraud, and investigate misuse;</li>
            <li>comply with legal, accounting, and regulatory obligations; and</li>
            <li>enforce agreements.</li>
          </ul>
          <p>
            Retention periods may vary depending on the type of information, the settings selected by the
            business, the status of the account, and applicable legal requirements. Information may remain in
            secure backups for a limited period after deletion from active systems.
          </p>
          <p>
            Businesses using Ringly are responsible for deciding how long they need to retain their own customer
            information and for configuring or requesting deletion where supported.
          </p>

          <h2>8. Data security</h2>
          <p>
            We use reasonable technical and organisational measures designed to protect information against
            unauthorised access, loss, misuse, alteration, and disclosure.
          </p>
          <p>
            No online service or method of electronic storage is completely secure. We cannot guarantee absolute
            security. Users are responsible for protecting their account credentials, devices, email accounts, and
            connected third-party accounts.
          </p>
          <p>
            If you suspect unauthorised access to your Ringly account, use the available account security controls
            and contact support promptly.
          </p>

          <h2>9. International data processing</h2>
          <p>
            Ringly and its service providers may process or store information in countries other than the country
            where the information was collected or where the user is located.
          </p>
          <p>
            Where required, appropriate safeguards will be used for international transfers. The privacy laws of
            the country where information is processed may differ from those in your location.
          </p>

          <h2>10. Your privacy choices and rights</h2>
          <p>Depending on your location and the laws that apply, you may have rights to:</p>
          <ul>
            <li>request access to personal information;</li>
            <li>request correction of inaccurate information;</li>
            <li>request deletion of personal information;</li>
            <li>object to or request restriction of certain processing;</li>
            <li>request a copy of certain information in a portable format;</li>
            <li>withdraw consent where processing is based on consent; and</li>
            <li>complain to a relevant privacy or data protection regulator.</li>
          </ul>
          <p>These rights are subject to applicable legal exceptions and may differ by jurisdiction.</p>
          <p>
            To make a privacy request, use the support/contact channel available through your Ringly account or
            the contact details published on the Ringly website. We may need to verify your identity and clarify
            the request before taking action.
          </p>
          <p>
            If your information is held by a business that uses Ringly, you may need to contact that business
            directly. Ringly may assist the business in responding to a valid request where appropriate.
          </p>

          <h2>11. Cookies and similar technologies</h2>
          <p>
            Ringly may use essential cookies or similar technologies needed for functions such as authentication,
            account security, session management, and user preferences.
          </p>
          <p>
            If analytics or advertising technologies are used, they should be disclosed through the relevant
            cookie notice or consent controls where required by law. Browser settings may allow you to block or
            delete cookies, but some parts of the Service may not work correctly if essential cookies are disabled.
          </p>

          <h2>12. Children&apos;s privacy</h2>
          <p>
            The Service is designed for business use and is not directed to children. We do not knowingly collect
            personal information directly from children in a manner that violates applicable law. If you believe a
            child has provided personal information to Ringly, contact support so the matter can be reviewed.
          </p>
          <p>
            Businesses using Ringly must not knowingly collect or process children&apos;s information through the
            Service unless they have a lawful basis and have met all applicable requirements.
          </p>

          <h2>13. Third-party websites and services</h2>
          <p>
            The Service may contain links to third-party websites or connect to third-party products. Those
            services are controlled by their respective providers and have their own privacy practices. Ringly is
            not responsible for the privacy, security, or content of third-party services.
          </p>
          <p>
            Review the relevant third-party privacy policy before connecting an account or providing information
            to that provider.
          </p>

          <h2>14. Changes to this Privacy Policy</h2>
          <p>
            We may update this Privacy Policy as the Service, technology, or legal requirements change. The
            &quot;Last updated&quot; date at the top shows when it was most recently revised.
          </p>
          <p>
            If a change is material, we will take reasonable steps to provide notice through the Service, by email
            where available, or on the Ringly website. Continued use of the Service after an updated Policy takes
            effect is subject to the updated Policy, to the extent permitted by law.
          </p>

          <h2>15. Contact and privacy requests</h2>
          <p>
            For privacy questions or requests, use the support/contact channel available through your Ringly
            account or the contact details published on the Ringly website:
          </p>
          <p>
            <strong>Website:</strong> https://ringlyai.space
          </p>
          <p>If your request relates to information collected by a business using Ringly, contact that business directly as well.</p>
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

import Link from "next/link";
import "../marketing.css";

export const metadata = { title: "Terms & Conditions — Ringly" };

export default function TermsPage() {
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
          <h1>Ringly Terms &amp; Conditions</h1>
          <p className="updated">
            <strong>Last updated: 23 December 2026</strong>
          </p>

          <p>
            These Terms &amp; Conditions (&quot;Terms&quot;) govern access to and use of the Ringly website,
            platform, applications, AI receptionist, voice and messaging features, integrations, and related
            services (together, the &quot;Service&quot;).
          </p>
          <p>
            By creating an account, accessing the Service, starting a trial, purchasing a subscription, or using
            any part of the Service, you agree to these Terms. If you use the Service for a business, you confirm
            that you are authorised to accept these Terms on that business&apos;s behalf.
          </p>
          <p>If you do not agree to these Terms, do not access or use the Service.</p>

          <h2>1. About Ringly</h2>
          <p>
            Ringly is a software-as-a-service platform designed to help businesses manage inbound customer
            communications and related workflows. Features may include AI-powered call answering, lead and
            caller information capture, appointment and booking workflows, call summaries, customer records,
            business knowledge, call transfers, analytics, notifications, SMS messaging, reminders, and
            integrations with third-party services.
          </p>
          <p>
            In these Terms, &quot;Ringly,&quot; &quot;we,&quot; &quot;us,&quot; and &quot;our&quot; refer to the
            Ringly service and the operator providing it. &quot;You&quot; and &quot;your&quot; refer to the
            individual or business using the Service.
          </p>
          <p>
            <strong>Contact:</strong> hello@ringlyai.space
            <br />
            <strong>Website:</strong> https://www.ringly.online
          </p>

          <h2>2. Eligibility and account registration</h2>
          <p>
            You may use the Service only if you can form a binding agreement under the laws that apply to you and
            you are authorised to act for any business account you create.
          </p>
          <p>You agree to:</p>
          <ul>
            <li>provide accurate, current, and complete registration and business information;</li>
            <li>keep your login credentials secure and not share them with unauthorised people;</li>
            <li>promptly update account information that changes;</li>
            <li>ensure that each person accessing your account is authorised to do so;</li>
            <li>notify us promptly at hello@ringlyai.space if you suspect unauthorised access; and</li>
            <li>
              take responsibility for activity carried out through your account, except to the extent caused by
              our breach of these Terms or applicable law.
            </li>
          </ul>
          <p>
            You must not create an account using false information, impersonate another person or business, or
            access another customer&apos;s account without permission.
          </p>
          <p>
            We may require verification of your identity, business, phone numbers, or authority to use particular
            features.
          </p>

          <h2>3. Business accounts, users, and permissions</h2>
          <p>
            The person who creates a business account is its initial account owner unless the Service indicates
            otherwise. The owner is responsible for managing access, assigning appropriate permissions, and
            removing users who no longer need access.
          </p>
          <p>If you invite employees, contractors, technicians, or other users:</p>
          <ul>
            <li>you must ensure they are permitted to access the relevant business information;</li>
            <li>you are responsible for configuring their roles and permissions;</li>
            <li>they must comply with these Terms; and</li>
            <li>you remain responsible for their use of the Service through your business account.</li>
          </ul>
          <p>
            You must not use another business&apos;s data, phone number, calendar, customer list, or integrations
            without authorisation.
          </p>

          <h2>4. The Service and AI functionality</h2>
          <p>
            Ringly provides software tools that may use artificial intelligence, automated voice systems, speech
            recognition, language models, and third-party technology providers.
          </p>
          <p>Depending on your subscription, configuration, location, and available integrations, the Service may:</p>
          <ul>
            <li>answer or assist with inbound calls;</li>
            <li>generate or speak responses using an AI voice;</li>
            <li>collect caller names, contact details, job descriptions, and other information;</li>
            <li>answer questions using information you provide;</li>
            <li>create or update customer records;</li>
            <li>assist with appointment requests and calendar workflows;</li>
            <li>transfer calls or escalate requests where configured;</li>
            <li>generate summaries, transcripts, analytics, and notifications; and</li>
            <li>send or receive SMS messages where enabled and permitted.</li>
          </ul>
          <p>
            Features may change, be unavailable in certain regions, or depend on third-party providers and your
            configuration.
          </p>

          <h3>4.1 AI limitations — human oversight required</h3>
          <p>
            AI-generated responses may be inaccurate, incomplete, outdated, misleading, or inappropriate. The AI
            receptionist may misunderstand accents, background noise, technical terms, names, addresses, dates,
            prices, or a caller&apos;s intent.
          </p>
          <p>You are responsible for:</p>
          <ul>
            <li>
              reviewing and maintaining your business profile, service information, FAQs, prices, availability,
              policies, and instructions;
            </li>
            <li>testing your receptionist and workflows before making them available to callers;</li>
            <li>monitoring call records, bookings, customer details, and escalations;</li>
            <li>
              providing a suitable human contact or alternative process for matters requiring human judgement; and
            </li>
            <li>correcting errors in information supplied to your customers.</li>
          </ul>
          <p>
            Do not rely on the AI receptionist as the sole means of handling emergencies, safety-critical
            instructions, medical matters, legal advice, financial advice, or other high-risk decisions.
          </p>

          <h3>4.2 No emergency-response guarantee</h3>
          <p>
            Ringly is not an emergency service, emergency dispatch provider, or substitute for emergency services.
            The Service does not guarantee that an urgent call will be identified, transferred, answered by a
            person, or acted upon within any particular time.
          </p>
          <p>
            You must configure appropriate emergency instructions and maintain your own procedures for urgent,
            dangerous, or life-threatening situations. Callers should contact the relevant emergency services
            directly where necessary.
          </p>

          <h3>4.3 No guaranteed business outcome</h3>
          <p>
            Ringly does not guarantee a particular number of calls answered, leads generated, jobs booked, revenue
            earned, customer conversions, or reduction in missed calls. Results depend on your settings, phone
            routing, staff availability, caller behaviour, network conditions, and third-party services.
          </p>

          <h2>5. Your responsibilities and customer relationships</h2>
          <p>
            You remain the service provider to your customers. Ringly supplies software; it does not perform your
            trade services, provide your quotes, attend jobs, employ your technicians, or enter into contracts
            with your customers on your behalf.
          </p>
          <p>You are responsible for:</p>
          <ul>
            <li>the accuracy and legality of information you provide to Ringly;</li>
            <li>
              your services, workmanship, prices, quotes, appointments, cancellations, warranties, and customer
              support;
            </li>
            <li>confirming that bookings and job details are correct;</li>
            <li>
              obtaining all notices, permissions, consents, and authorisations required to record calls, process
              customer information, use AI, and contact people;
            </li>
            <li>ensuring your staff use the Service lawfully; and</li>
            <li>resolving disputes between your business and its customers.</li>
          </ul>
          <p>
            You must not represent that Ringly guarantees a particular service outcome or that Ringly is your
            employee, agent, or emergency dispatcher.
          </p>

          <h2>6. Phone numbers, calling, and call forwarding</h2>
          <p>
            Some features require a compatible phone number, carrier, telephony provider, or connection to a
            third-party voice platform.
          </p>
          <p>You are responsible for:</p>
          <ul>
            <li>having authority to use each phone number connected to your account;</li>
            <li>configuring call forwarding and routing accurately;</li>
            <li>ensuring your carrier permits the forwarding arrangement;</li>
            <li>
              maintaining any required number subscriptions, balances, registrations, and regulatory approvals;
            </li>
            <li>complying with caller-identification, telemarketing, do-not-call, recording, and calling laws; and</li>
            <li>
              informing callers where legally required that they may be interacting with an AI system or that a
              call may be recorded or transcribed.
            </li>
          </ul>
          <p>
            A phone number may be provided by Ringly or a third-party provider. Number availability, porting,
            forwarding, caller ID, and service features are subject to provider rules and geographic restrictions.
            We do not guarantee that a number can be obtained, ported, verified, or retained.
          </p>
          <p>
            You must not use the Service for spoofing, caller-ID manipulation, harassment, fraud, unlawful
            robocalling, or unsolicited calls.
          </p>

          <h2>7. SMS and messaging</h2>
          <p>
            SMS and messaging features are available only where supported and may require number verification,
            carrier approval, registration, and additional fees.
          </p>
          <p>You are responsible for:</p>
          <ul>
            <li>obtaining and documenting legally valid consent before sending messages where consent is required;</li>
            <li>clearly identifying your business in messages;</li>
            <li>sending messages only for the purposes and categories the recipient agreed to receive;</li>
            <li>
              providing required disclosures, including message frequency and message/data-rate notices where
              applicable;
            </li>
            <li>honouring opt-out and revocation requests promptly;</li>
            <li>maintaining accurate consent and suppression records; and</li>
            <li>complying with applicable messaging, telemarketing, privacy, and carrier requirements.</li>
          </ul>
          <p>
            Recipients may be able to reply <strong>STOP</strong> to opt out and <strong>HELP</strong> for
            assistance, depending on the messaging setup. You must not attempt to bypass an opt-out, send further
            messages after consent has been withdrawn (except a permitted confirmation or other legally permitted
            communication), or use purchased, scraped, or otherwise unauthorised contact lists.
          </p>
          <p>
            You must not assume that consent to receive appointment or service messages is consent to receive
            marketing messages. Marketing consent must be obtained separately where required.
          </p>
          <p>
            Message delivery is not guaranteed. Carriers and messaging providers may filter, delay, reject, or
            block messages. Message and data rates may apply to recipients.
          </p>

          <h2>8. Call recording, transcription, and personal information</h2>
          <p>
            The Service may process caller information, call audio, recordings, transcripts, summaries, phone
            numbers, messages, appointment details, and other personal information depending on the features you
            enable and the information you or your customers provide.
          </p>
          <p>
            You are responsible for determining and meeting the legal requirements that apply to your collection
            and use of this information, including providing notices and obtaining consent for call recording,
            transcription, AI processing, and subsequent contact where required.
          </p>
          <p>
            You must not upload or submit sensitive personal information unless the relevant feature is designed
            and legally permitted for that information. Do not use Ringly to process payment-card security codes,
            passwords, government identity credentials, or other highly sensitive information through call
            recordings or transcripts.
          </p>
          <p>
            Our handling of personal information is described in the <strong>Privacy Policy</strong>:{" "}
            <Link href="/privacy">https://www.ringly.online/privacy</Link>.
          </p>

          <h2>9. Plans, trials, usage, and payment</h2>
          <p>
            Some features require a paid subscription. Available plans, prices, usage allowances, billing
            intervals, and included features are displayed on the website or in your account at the time you
            subscribe.
          </p>

          <h3>9.1 Subscription and billing</h3>
          <p>
            By purchasing a subscription, you authorise the applicable payment provider to charge your selected
            payment method for the subscription and any applicable taxes, usage charges, add-ons, or other
            amounts disclosed at checkout.
          </p>
          <p>Unless stated otherwise at checkout:</p>
          <ul>
            <li>subscriptions renew automatically at the end of each billing period;</li>
            <li>recurring charges are billed in advance;</li>
            <li>usage-based or third-party charges may be billed separately or in arrears;</li>
            <li>you must keep a valid payment method on file; and</li>
            <li>you are responsible for applicable taxes, duties, and bank or currency-conversion fees.</li>
          </ul>
          <p>
            Your subscription begins when the payment provider confirms the purchase or trial activation. A
            checkout page or invoice will show the applicable price, currency, billing period, and any trial
            terms.
          </p>

          <h3>9.2 Free plans and trials</h3>
          <p>
            If a free plan or trial is offered, its usage limits, duration, eligibility, and included features
            will be shown at sign-up or in your account.
          </p>
          <p>
            We may limit or discontinue a free plan or trial, or restrict access where there is suspected abuse,
            fraud, or a breach of these Terms. A trial may convert to a paid subscription only where the
            conversion and payment terms were clearly presented during sign-up and you authorised the payment
            method.
          </p>

          <h3>9.3 Usage limits and overages</h3>
          <p>
            Plans may include limits on call minutes, calls, phone numbers, calendars, users, AI agents, messages,
            integrations, or other resources. Your account displays the applicable limits where available.
          </p>
          <p>
            You must not circumvent plan limits or create multiple accounts to avoid usage charges. If your usage
            reaches a plan limit, we may restrict the relevant feature, ask you to upgrade, or apply disclosed
            overage charges where your plan expressly permits them.
          </p>
          <p>
            Third-party charges, including telephony, carrier, messaging, AI, and integration charges, may apply
            in addition to your Ringly subscription. Any such charges that we bill directly will be disclosed
            before they are incurred where reasonably practicable.
          </p>

          <h3>9.4 Price changes</h3>
          <p>
            We may change subscription prices or plan features. Any price change to an existing paid subscription
            will be notified in advance and will apply from a future renewal date, not retroactively, unless you
            expressly agree otherwise or the change is required by law.
          </p>

          <h3>9.5 Cancellation</h3>
          <p>
            You may cancel a subscription through the billing controls in your account, if available, or by
            contacting hello@ringlyai.space. Unless the checkout terms state otherwise, cancellation takes effect
            at the end of the current paid billing period. You may continue to use paid features until that
            period ends, subject to these Terms.
          </p>
          <p>
            You are responsible for cancelling before the next renewal date to avoid the next recurring charge.
            Deleting an app, disconnecting a phone number, or stopping use of the Service does not by itself
            cancel a subscription.
          </p>

          <h3>9.6 Refunds</h3>
          <p>
            Except where required by applicable law or expressly stated at checkout, subscription fees and usage
            charges are non-refundable once a billing period or charge has begun. This does not limit any
            non-excludable consumer rights or remedies you may have under applicable law.
          </p>
          <p>
            If you believe you have been charged incorrectly, contact hello@ringlyai.space with the account
            details and relevant invoice.
          </p>

          <h2>10. Third-party services and integrations</h2>
          <p>
            The Service may connect with or rely on third-party providers, including payment processors,
            telephony and messaging providers, AI and voice providers, hosting and database providers, email
            providers, calendar services, and other integrations.
          </p>
          <p>
            Your use of a third-party service may also be subject to that provider&apos;s own terms, privacy
            policy, technical requirements, fees, and availability. We do not control third-party services and
            are not responsible for their independent acts, omissions, outages, policy changes, or decisions.
          </p>
          <p>
            You authorise Ringly to exchange the information reasonably necessary to provide an integration you
            choose to enable. You are responsible for ensuring you have permission to connect the relevant account
            and share the relevant data.
          </p>
          <p>
            Disconnecting an integration may stop related features from working. It may not automatically delete
            information already held by the third-party provider.
          </p>

          <h2>11. Acceptable use</h2>
          <p>You must use the Service lawfully and responsibly. You must not, and must not allow anyone else to:</p>
          <ul>
            <li>break any applicable law, regulation, carrier rule, or third-party right;</li>
            <li>send spam, unlawful marketing, deceptive messages, or unsolicited calls;</li>
            <li>harass, threaten, defraud, impersonate, or harm any person;</li>
            <li>use the Service for unlawful surveillance, stalking, discrimination, or unauthorised recording;</li>
            <li>upload malware or attempt to disrupt, probe, or compromise the Service;</li>
            <li>access, test, scrape, or extract data from accounts or systems without permission;</li>
            <li>
              reverse engineer, copy, resell, or exploit the Service except as permitted by law or with our
              written permission;
            </li>
            <li>bypass authentication, usage limits, security controls, or plan restrictions;</li>
            <li>
              use the Service to make decisions that unlawfully discriminate or create unacceptable safety risks;
              or
            </li>
            <li>
              use the AI features to provide emergency, medical, legal, or financial advice as a substitute for a
              qualified professional.
            </li>
          </ul>
          <p>We may investigate suspected misuse and take proportionate action, including limiting or suspending access.</p>

          <h2>12. Customer data and content</h2>
          <p>
            &quot;Customer Data&quot; means information, content, recordings, transcripts, contacts, business
            information, instructions, and other materials submitted to or generated through your use of the
            Service.
          </p>
          <p>
            As between you and Ringly, you retain your rights in Customer Data. You grant Ringly a limited,
            non-exclusive licence to host, process, transmit, reproduce, and otherwise use Customer Data only as
            reasonably necessary to provide, secure, maintain, and support the Service, comply with law, and
            enforce these Terms.
          </p>
          <p>
            You confirm that you have all rights, permissions, and legal bases necessary to provide Customer Data
            to Ringly and to authorise the processing described in these Terms and the Privacy Policy.
          </p>
          <p>You must not submit content that infringes another person&apos;s rights, is unlawful, or that you are not authorised to share.</p>
          <p>
            We may use aggregated or de-identified information to operate, secure, analyse, and improve the
            Service, provided it does not identify you or an individual in a way prohibited by applicable law.
          </p>

          <h2>13. Intellectual property</h2>
          <p>
            Ringly and its licensors own the Service, including its software, design, branding, documentation,
            interfaces, and related intellectual property, excluding Customer Data and third-party materials.
          </p>
          <p>
            We grant you a limited, revocable, non-exclusive, non-transferable right to access and use the
            Service during your subscription or authorised access period, solely for your internal business
            purposes and in accordance with these Terms.
          </p>
          <p>
            You must not remove proprietary notices, copy or create derivative works of the Service, or use
            Ringly&apos;s name, logo, or branding without our prior written permission.
          </p>
          <p>
            If you provide suggestions or feedback, you grant us permission to use that feedback without
            restriction or payment, provided we do not disclose your confidential information.
          </p>

          <h2>14. Availability, changes, and support</h2>
          <p>
            We aim to keep the Service available and reliable, but we do not guarantee uninterrupted, error-free,
            or continuous operation. The Service may be affected by maintenance, internet or telecommunications
            failures, power outages, third-party provider incidents, carrier filtering, security events, or
            circumstances beyond our reasonable control.
          </p>
          <p>
            We may update, modify, add, or remove features. Where a material change significantly reduces a paid
            feature, we will use reasonable efforts to provide notice where practicable.
          </p>
          <p>
            Support channels and response times may vary by plan. Unless a separate written service-level
            agreement applies, we do not guarantee a particular support response or resolution time.
          </p>

          <h2>15. Security and service interruptions</h2>
          <p>
            We use reasonable measures designed to protect the Service and information processed through it. No
            internet-based service can be guaranteed completely secure.
          </p>
          <p>
            You are responsible for securing your devices, email accounts, credentials, connected third-party
            accounts, and business systems. You should maintain appropriate backups of information that is
            important to your business and should not treat Ringly as your only recordkeeping system.
          </p>
          <p>If you become aware of a suspected security issue involving your account, contact hello@ringlyai.space promptly.</p>

          <h2>16. Suspension and termination</h2>
          <p>You may stop using the Service at any time and may cancel your subscription as described above.</p>
          <p>We may suspend or restrict access, or terminate an account, where:</p>
          <ul>
            <li>you materially breach these Terms;</li>
            <li>your use creates a security, legal, operational, or other material risk;</li>
            <li>payment is overdue after reasonable notice;</li>
            <li>a third-party provider requires suspension or disconnection;</li>
            <li>we are required to do so by law or a competent authority; or</li>
            <li>we discontinue the Service.</li>
          </ul>
          <p>
            Where reasonably practicable, we will give notice and an opportunity to address the issue before
            taking action, except where immediate action is necessary to protect users, the Service, third
            parties, or comply with law.
          </p>
          <p>
            On termination, your right to access the Service ends. You remain responsible for fees incurred up to
            the effective termination date. Data export or deletion options may be available in your account or
            on request, subject to technical limits, legal obligations, backups, and the Privacy Policy.
          </p>

          <h2>17. Disclaimers</h2>
          <p>
            To the maximum extent permitted by applicable law, the Service is provided &quot;as is&quot; and
            &quot;as available.&quot; We do not make warranties that the Service will be uninterrupted,
            error-free, compatible with every system, achieve a particular result, or meet every business
            requirement.
          </p>
          <p>
            We do not warrant the accuracy or completeness of AI-generated content, call transcripts, summaries,
            caller-provided information, automated classifications, or third-party data.
          </p>
          <p>
            Nothing in these Terms excludes a warranty, guarantee, right, or remedy that cannot lawfully be
            excluded or limited.
          </p>

          <h2>18. Limitation of liability</h2>
          <p>To the maximum extent permitted by applicable law:</p>
          <ul>
            <li>
              Ringly will not be liable for indirect, incidental, special, exemplary, punitive, or consequential
              loss, or for loss of profits, revenue, business opportunities, goodwill, anticipated savings, or
              data;
            </li>
            <li>
              Ringly will not be liable for loss caused by inaccurate business information, incorrect
              configuration, missed or misunderstood calls, failed transfers, missed bookings, carrier or network
              issues, third-party outages, or your failure to maintain appropriate human oversight; and
            </li>
            <li>
              Ringly&apos;s total aggregate liability arising out of or relating to the Service or these Terms
              will not exceed the fees you paid directly to Ringly for the Service during the three months
              immediately before the event giving rise to the claim.
            </li>
          </ul>
          <p>
            These limitations do not apply to liability that cannot be excluded or limited under applicable law,
            including any non-excludable consumer rights, or to liability arising from fraud or wilful misconduct
            where it cannot lawfully be limited.
          </p>

          <h2>19. Indemnity</h2>
          <p>
            To the maximum extent permitted by applicable law, you agree to indemnify and hold harmless Ringly and
            its personnel from third-party claims, losses, liabilities, and reasonable costs arising from:
          </p>
          <ul>
            <li>your unlawful use of the Service;</li>
            <li>your breach of these Terms;</li>
            <li>
              your failure to obtain required consent or provide required notices for calls, recordings,
              messages, or personal information;
            </li>
            <li>your products, trade services, employees, contractors, or dealings with your customers; or</li>
            <li>
              Customer Data that you submit or instruct us to process in a way that infringes another person&apos;s
              rights.
            </li>
          </ul>
          <p>
            We will give you reasonable notice of a claim and cooperate with your defence at your expense. You
            must not settle a claim in a way that imposes an admission, obligation, or liability on Ringly without
            our written consent.
          </p>

          <h2>20. Privacy</h2>
          <p>
            Our Privacy Policy explains how we collect, use, disclose, and protect personal information. It forms
            part of these Terms and is available at:
          </p>
          <p>
            <Link href="/privacy">https://www.ringly.online/privacy</Link>
          </p>
          <p>
            By using the Service, you acknowledge that you have had the opportunity to review the Privacy Policy.
            Your business may also have separate privacy obligations in relation to its own customers and staff.
          </p>

          <h2>21. Changes to these Terms</h2>
          <p>
            We may update these Terms from time to time. The &quot;Last updated&quot; date at the top indicates
            when the Terms were most recently revised.
          </p>
          <p>
            If we make a material change, we will take reasonable steps to notify account owners, such as by
            email, an in-product notice, or a notice on our website. Changes will apply from the stated effective
            date. Your continued use of the Service after that date constitutes acceptance of the updated Terms
            to the extent permitted by law. If you do not agree, you must stop using the Service and cancel any
            subscription.
          </p>

          <h2>22. Governing law and disputes</h2>
          <p>
            These Terms are subject to the laws that apply to the entity operating Ringly and the location from
            which the relevant agreement is legally formed, without limiting any mandatory consumer protections
            that apply to you.
          </p>
          <p>
            <span className="fill">
              The legal operator&apos;s registered name, place of establishment, and the intended governing-law
              jurisdiction must be confirmed and stated here before these Terms are treated as a final legal
              agreement.
            </span>{" "}
            Nothing in this section removes any right to bring a claim in a court or tribunal where that right
            cannot lawfully be excluded.
          </p>
          <p>
            Before starting formal proceedings, you and Ringly agree to try in good faith to resolve a dispute by
            contacting hello@ringlyai.space and providing a written description of the issue and the outcome
            sought. This does not prevent either party from seeking urgent legal relief where necessary.
          </p>

          <h2>23. General terms</h2>
          <ul>
            <li>
              <strong>Entire agreement:</strong> These Terms and the Privacy Policy, together with any order form
              or plan-specific terms presented at purchase, form the agreement between you and Ringly regarding
              the Service.
            </li>
            <li>
              <strong>Severability:</strong> If a provision is unenforceable, it will be modified to the minimum
              extent necessary or severed, and the remaining provisions will continue.
            </li>
            <li>
              <strong>No waiver:</strong> A failure or delay in enforcing a right is not a waiver of that right.
            </li>
            <li>
              <strong>Assignment:</strong> You may not transfer your rights or obligations under these Terms
              without our written consent. We may assign these Terms as part of a merger, restructuring,
              financing, or sale of the relevant business or assets, subject to applicable law.
            </li>
            <li>
              <strong>Force majeure:</strong> We are not responsible for delay or failure caused by events beyond
              our reasonable control, including natural disasters, widespread outages, war, labour disputes,
              government action, or failures of telecommunications, hosting, or other infrastructure providers.
            </li>
            <li>
              <strong>No agency:</strong> These Terms do not create a partnership, employment, joint venture, or
              agency relationship between you and Ringly.
            </li>
            <li>
              <strong>Electronic communications:</strong> You agree that notices and communications may be
              provided electronically, subject to applicable law.
            </li>
          </ul>

          <h2>24. Contact</h2>
          <p>For questions about these Terms, billing, account access, or the Service, contact:</p>
          <p>
            <strong>Email:</strong> hello@ringlyai.space
            <br />
            <strong>Website:</strong> https://www.ringly.online
          </p>

          <hr style={{ margin: "40px 0", border: 0, borderTop: "1px solid var(--line)" }} />

          <p>
            <strong className="fill">
              Important publication note: This draft uses the Ringly service name and the contact email currently
              supplied, but the legal operator&apos;s registered name, registered/business address, and
              governing-law jurisdiction have not been provided. Those details must be confirmed before
              publication. Have a lawyer familiar with the jurisdictions where Ringly operates review these Terms,
              especially the subscription, liability, indemnity, privacy, call-recording, and messaging
              provisions.
            </strong>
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

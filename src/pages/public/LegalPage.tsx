import React, { useEffect } from 'react';
import { ProductLogo } from '../../components/ProductLogo';
import { LEGAL, LEGAL_PAGES, type LegalSlug } from '../../config/legal';

const L = LEGAL;
const Email: React.FC<{ to?: string }> = ({ to = L.supportEmail }) => (
  <a href={`mailto:${to}`} className="text-brand-600 font-semibold hover:underline">{to}</a>
);
const Phone: React.FC = () => (
  <a href={L.phoneHref} className="text-brand-600 font-semibold hover:underline">{L.phoneDisplay}</a>
);
const PageLink: React.FC<{ slug: LegalSlug; children: React.ReactNode }> = ({ slug, children }) => (
  <a href={LEGAL_PAGES.find((p) => p.slug === slug)!.path} className="text-brand-600 font-semibold hover:underline">{children}</a>
);
const H2: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="mt-10 mb-3 text-xl font-bold text-slate-900">{children}</h2>
);
const H3: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="mt-6 mb-2 text-base font-bold text-slate-900">{children}</h3>
);
const Ul: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul className="list-disc pl-6 space-y-1.5">{children}</ul>
);

const address = `${L.city}, ${L.state}, ${L.country}`;
const gstSentence = L.gstRegistered
  ? 'Prices are shown inclusive of applicable GST.'
  : `${L.businessName} is not registered under GST, so no GST is charged. The price shown is the full amount you pay.`;

const Terms: React.FC = () => (
  <>
    <p>
      These Terms & Conditions ("Terms") govern your use of {L.productName}, a cloud human-resources and payroll
      service operated by {L.businessName}, {address} ("we", "us"). {L.productName} is provided through the website{' '}
      {L.websiteUrl}, the web application and the {L.productName} Android app (together, the "Service").
    </p>
    <p>
      By registering a company workspace or using the Service you agree to these Terms. If you register on behalf of
      a company, you confirm that you are authorised to accept these Terms for it; "you" and "Customer" then mean that
      company.
    </p>

    <H2>1. The Service</H2>
    <p>
      {L.productName} lets a company manage employee records, attendance (including optional face verification and GPS
      location), leave, payroll, statutory compliance workflows (such as EPF, ESIC, professional tax and TDS),
      expenses, documents, assets, performance and related HR processes, and lets employees use self-service
      features.
    </p>

    <H2>2. Accounts and security</H2>
    <Ul>
      <li>You must give accurate registration details and keep them up to date.</li>
      <li>
        Your workspace administrators decide who gets access and with what permissions, and are responsible for
        activity under the accounts they create.
      </li>
      <li>
        Keep passwords confidential. We recommend enabling two-factor authentication. Tell us promptly at{' '}
        <Email /> if you suspect unauthorised access.
      </li>
    </Ul>

    <H2>3. Free trial, plans and payment</H2>
    <Ul>
      <li>New workspaces get a free trial of {L.trialDays} days. No payment is taken during the trial.</li>
      <li>
        Plans, prices and employee limits are shown on our pricing page and in the Billing section of the app. The
        price that applies is the one shown when you subscribe. {gstSentence}
      </li>
      <li>
        Payments are processed by Razorpay. If you set up UPI Autopay or a card mandate during your trial, your
        first payment is charged automatically when the trial ends, unless you cancel before then.
      </li>
      <li>
        Paid plans are billed monthly or yearly, in advance, and renew automatically through your mandate until you
        cancel. A plan bought with a one-time payment covers its period and does not renew on its own.
      </li>
      <li>
        If a renewal payment fails, you keep access for a grace period of {L.gracePeriodDays} days while payment is
        retried or updated. After that, access is limited to the Billing section until payment is made. Your data
        is not deleted because of a failed payment.
      </li>
      <li>
        We may change prices for future billing periods. We will give you at least {L.priceChangeNoticeDays} days'
        notice by email before a change applies to your subscription.
      </li>
    </Ul>

    <H2>4. Cancellation and refunds</H2>
    <p>
      You can cancel at any time from the Billing section. Cancellation, refunds and erroneous charges are covered by
      our <PageLink slug="refund-policy">Cancellation & Refund Policy</PageLink>, which forms part of these Terms.
    </p>

    <H2>5. Your data</H2>
    <Ul>
      <li>
        You own the data you and your employees put into the Service ("Customer Data"). You allow us to store and
        process it only to provide, secure and support the Service, as described in our{' '}
        <PageLink slug="privacy">Privacy Policy</PageLink>.
      </li>
      <li>
        For employee personal data, your company is the Data Fiduciary under the Digital Personal Data Protection
        Act, 2023, and we process it on your behalf and on your instructions.
      </li>
      <li>
        You are responsible for having a lawful basis for the data you collect, for giving employees the required
        notice, and for obtaining any consent required, in particular before enabling face verification or GPS
        location tracking.
      </li>
      <li>You can export your data using the Service's reports and exports, or ask us for an export.</li>
    </Ul>

    <H2>6. Payroll and statutory compliance</H2>
    <p>
      {L.productName} calculates and prepares payroll and statutory figures and files from the data and settings you
      provide, using the rules configured in the Service. It is a tool, not tax, legal or accounting advice. You
      remain responsible for checking calculations and outputs before use, for filing returns and making payments to
      government authorities on time, and for the accuracy of employee and company data. We are not liable for
      interest, penalties or other consequences arising from incorrect inputs, unreviewed outputs, or late or missed
      filings or payments.
    </p>

    <H2>7. Acceptable use</H2>
    <p>You must not:</p>
    <Ul>
      <li>use the Service unlawfully, or to collect personal data without the notice or consent the law requires;</li>
      <li>try to access another company's workspace or data, or bypass security, billing or usage limits;</li>
      <li>upload malware, or disrupt or overload the Service;</li>
      <li>resell or provide the Service to third parties without our written agreement;</li>
      <li>copy, reverse-engineer or create derivative works of the Service, except where the law allows.</li>
    </Ul>

    <H2>8. Availability and support</H2>
    <p>
      We work to keep the Service available and secure, but we do not guarantee uninterrupted or error-free operation
      unless we have agreed a service level with you in writing. We may carry out maintenance, preferably outside
      Indian business hours. Support is available at <Email /> and <Phone />.
    </p>

    <H2>9. Third-party services</H2>
    <p>
      The Service relies on third-party providers, including Amazon Web Services (hosting, storage and face
      matching), Razorpay (payments), Google Firebase (mobile notifications) and an email delivery provider. Their
      services are subject to their own terms.
    </p>

    <H2>10. Intellectual property</H2>
    <p>
      The Service, its software, design and content (excluding Customer Data) belong to {L.businessName}. We grant you
      a non-exclusive, non-transferable right to use the Service for your internal business purposes during your
      subscription.
    </p>

    <H2>11. Suspension and termination</H2>
    <Ul>
      <li>
        We may suspend access if you materially breach these Terms, if payment remains overdue after the grace
        period, or if needed to protect the Service or other customers. Where practical we will tell you first.
      </li>
      <li>
        When your subscription ends, you can still request an export or deletion of your data as described in the
        Privacy Policy.
      </li>
    </Ul>

    <H2>12. Disclaimers and limitation of liability</H2>
    <Ul>
      <li>Except as stated in these Terms, the Service is provided "as is", to the extent the law allows.</li>
      <li>
        Neither party is liable to the other for indirect, incidental, special or consequential losses, or for loss
        of profit, revenue or goodwill.
      </li>
      <li>
        Our total liability arising out of or relating to the Service is limited to the fees you paid us in the 12
        months before the event giving rise to the claim.
      </li>
      <li>Nothing in these Terms limits liability that cannot be limited under applicable law.</li>
    </Ul>

    <H2>13. Indemnity</H2>
    <p>
      You will indemnify us against third-party claims arising from Customer Data you collected or processed
      unlawfully, or from your breach of these Terms.
    </p>

    <H2>14. Governing law</H2>
    <p>
      These Terms are governed by the laws of India. The courts at {L.courtsCity} have exclusive jurisdiction over any
      dispute, subject to any mandatory consumer-protection rights you may have.
    </p>

    <H2>15. Changes to these Terms</H2>
    <p>
      We may update these Terms. We will post the new version here with a new effective date and, for material
      changes, notify workspace administrators by email before they take effect.
    </p>

    <H2>16. Contact</H2>
    <p>
      {L.businessName}, {address}. Email <Email />, phone <Phone />. See also{' '}
      <PageLink slug="contact">Contact Us</PageLink>.
    </p>
  </>
);

const Privacy: React.FC = () => (
  <>
    <p>
      This Privacy Policy explains how {L.businessName}, {address} ("we", "us") collects and uses personal data in
      connection with {L.productName}: the website {L.websiteUrl}, the web application and the {L.productName} Android
      app (the "Service"). It is written to meet the Digital Personal Data Protection Act, 2023 ("DPDP Act") and the
      Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or
      Information) Rules, 2011.
    </p>

    <H2>1. Our role</H2>
    <Ul>
      <li>
        <strong>Employee data in a customer workspace.</strong> A company that subscribes to {L.productName} (your
        employer, if you are an employee) decides what employee data is collected and why. That company is the Data
        Fiduciary; we process the data on its behalf and on its instructions as a Data Processor.
      </li>
      <li>
        <strong>Account, billing and enquiry data.</strong> For data about the people who register and administer a
        workspace, pay for a subscription or contact us, we are the Data Fiduciary.
      </li>
    </Ul>
    <p>If you are an employee, please contact your employer first about your data; we will help them respond.</p>

    <H2>2. Data we process</H2>
    <H3>Account and company data</H3>
    <p>Company name and details, administrator name, work email, phone number and password (stored only as a one-way hash).</p>
    <H3>Employee records (entered by the employer or the employee)</H3>
    <Ul>
      <li>Identity and contact details, employee code, department, designation, manager and employment dates.</li>
      <li>
        Salary, payroll and statutory details, including bank account and IFSC, PAN, UAN, ESIC number, tax
        declarations and payslips.
      </li>
      <li>Attendance, leave, expense claims and receipts, assets, documents, performance reviews and approvals.</li>
    </Ul>
    <H3>Face data (only if the employer enables face attendance)</H3>
    <p>
      An enrollment photo and the photos taken when marking attendance are sent to Amazon Web Services Rekognition
      to create and match a facial template. {L.productName} keeps a reference to that template, not the photos. On
      Android, a liveness check (blink detection) runs on the device. A facial template is deleted when the employer
      removes or replaces the employee's face enrollment or deletes the employee.
    </p>
    <H3>Location (only if the employer enables it)</H3>
    <p>
      GPS location when an employee clocks in or out and, where the employer turns on workday tracking for that
      employee, location points during working hours. On Android, tracking runs only between clock-in and clock-out
      and shows a persistent notification while active.
    </p>
    <H3>Technical and security data</H3>
    <p>
      IP address, device and browser information, sign-in history, audit logs of actions taken in the workspace,
      and mobile notification tokens.
    </p>
    <H3>Payment data</H3>
    <p>
      Payments are handled by Razorpay. We do not receive or store card numbers, UPI PINs or bank login details; we
      receive payment and subscription identifiers, amounts and status.
    </p>

    <H2>3. How we use data</H2>
    <Ul>
      <li>To provide the Service: HR records, attendance, leave, payroll, statutory compliance, approvals and self-service.</li>
      <li>To verify attendance using face matching and location, where the employer has enabled these.</li>
      <li>To send service emails and mobile notifications, such as account activation, approvals and reminders.</li>
      <li>To secure the Service, prevent fraud and misuse, and keep audit trails.</li>
      <li>To manage subscriptions and payments, provide support, and meet legal obligations.</li>
    </Ul>
    <p>
      We do not sell personal data, use it for advertising, or use customer data to train AI models. The Service
      does not use advertising or third-party analytics trackers.
    </p>

    <H2>4. Consent and notice</H2>
    <p>
      Employers are responsible for giving employees notice and obtaining any consent the law requires, especially
      before enrolling an employee's face or enabling location tracking. Where we act as Data Fiduciary, we process
      your data to provide the Service you requested, with your consent where required, or as the law permits.
    </p>

    <H2>5. Who we share data with</H2>
    <p>We share personal data only with service providers that help us run the Service, under contract:</p>
    <Ul>
      <li>Amazon Web Services: hosting, database, document storage and face matching.</li>
      <li>Razorpay: payment processing.</li>
      <li>Google Firebase Cloud Messaging: delivery of mobile notifications.</li>
      <li>Our email delivery provider: delivery of service emails.</li>
    </Ul>
    <p>
      We may also disclose data where required by law or a lawful request from a government authority, or to protect
      the rights, property or safety of our users or the public. If our business is transferred, data may be
      transferred under equivalent protections.
    </p>

    <H2>6. Where data is stored</H2>
    <p>
      Customer workspace data is stored on {L.dataRegion}, which is outside India. By using the Service, the
      Customer agrees to this transfer, which we make as permitted under the Digital Personal Data Protection Act,
      2023. Our email and mobile-notification providers may also process limited data, such as an email address, a
      notification's content or a device token, on servers outside India.
    </p>

    <H2>7. How we protect data</H2>
    <p>
      We use encryption in transit (HTTPS/TLS), separation of each company's data, role-based access permissions,
      hashed passwords, optional two-factor authentication, single-use links for account activation, and audit logs
      of sensitive actions. No system is completely secure; if a personal data breach affects you, we will notify
      the affected customer and, where required, the Data Protection Board of India.
    </p>

    <H2>8. How long we keep data</H2>
    <Ul>
      <li>We keep workspace data for as long as the customer's subscription is active.</li>
      <li>
        After a subscription ends, the data is kept so the customer can reactivate or export it, until the customer
        asks us to delete it. A workspace administrator can request deletion at <Email />, and we complete verified
        requests within {L.deletionRequestDays} days.
      </li>
      <li>
        We may keep some records for longer where the law requires, for example for tax, accounting or employment
        record-keeping, and only for that purpose.
      </li>
    </Ul>

    <H2>9. Your rights</H2>
    <p>Under the DPDP Act you may ask for:</p>
    <Ul>
      <li>a summary of the personal data processed about you and how it is processed;</li>
      <li>correction, completion or updating of inaccurate data;</li>
      <li>erasure of data no longer needed, subject to legal retention requirements;</li>
      <li>withdrawal of consent, where processing is based on consent;</li>
      <li>nomination of another person to exercise your rights in case of death or incapacity;</li>
      <li>redress of grievances.</li>
    </Ul>
    <p>
      Employees should send requests to their employer; we will help the employer respond. Others can write to{' '}
      <Email />. We may need to verify your identity before acting on a request.
    </p>

    <H2>10. Cookies and local storage</H2>
    <p>
      The web application uses your browser's local storage to keep you signed in. We do not use advertising or
      analytics cookies. Razorpay's checkout may set its own cookies when you make a payment.
    </p>

    <H2>11. Children</H2>
    <p>The Service is meant for businesses and their employees. It is not directed at anyone under 18.</p>

    <H2>12. Changes to this policy</H2>
    <p>
      We may update this policy. We will post the new version here with a new effective date and, for material
      changes, notify workspace administrators by email.
    </p>

    <H2>13. Grievance Officer</H2>
    <p>
      For questions, requests or complaints about personal data, contact our Grievance Officer:
    </p>
    <p className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <strong>{L.grievanceOfficer.name}</strong>, Grievance Officer, {L.businessName}
      <br />
      {address}
      <br />
      Email: <Email to={L.grievanceOfficer.email} /> · Phone: <Phone />
    </p>
    <p>
      We will resolve grievances within {L.grievanceResolutionDays} days of receipt. If you are not satisfied with our
      response, you may complain to the Data Protection Board of India once it is accepting complaints.
    </p>
  </>
);

const Refunds: React.FC = () => (
  <>
    <p>
      This policy explains how cancellation and refunds work for {L.productName} subscriptions sold by{' '}
      {L.businessName}. It forms part of our <PageLink slug="terms">Terms & Conditions</PageLink>.
    </p>

    <H2>1. Free trial</H2>
    <Ul>
      <li>New workspaces get a free trial of {L.trialDays} days. Nothing is charged during the trial.</li>
      <li>
        If you set up UPI Autopay or a card mandate during the trial, your first payment is charged automatically when
        the trial ends. To avoid that charge, cancel from the Billing section before the trial ends; your mandate is
        cancelled with Razorpay straight away.
      </li>
    </Ul>

    <H2>2. Cancelling a paid plan</H2>
    <Ul>
      <li>
        A workspace administrator can cancel at any time from the Billing section, or by emailing <Email /> from the
        administrator's registered email address.
      </li>
      <li>
        Cancellation stops future renewals. Your workspace stays fully available until the end of the period you have
        already paid for, and no further payment is taken.
      </li>
      <li>
        After that period ends, access is limited to the Billing section so you can resubscribe. Your data is not
        deleted when you cancel; see the <PageLink slug="privacy">Privacy Policy</PageLink> to request export or
        deletion.
      </li>
    </Ul>

    <H2>3. Refunds</H2>
    <Ul>
      <li>
        Subscription fees are paid in advance and are not refundable, in full or in part, for the remaining days of a
        billing period, whether the plan is monthly or yearly, and including when you cancel or downgrade mid-period.
      </li>
      <li>
        <strong>Duplicate or erroneous charges</strong>, such as being charged twice for the same period or charged
        after a cancellation took effect, are refunded in full. Email <Email /> with your workspace name and the
        Razorpay payment ID. We will confirm within 2 working days and start the refund within{' '}
        {L.erroneousChargeRefundWorkingDays} working days of confirming.
      </li>
      <li>
        Refunds go back to the original payment method through Razorpay. Your bank or card issuer may take a further
        5–7 working days to show the credit.
      </li>
      <li>If the law gives you a right to a refund in other circumstances, this policy does not limit that right.</li>
    </Ul>

    <H2>4. Failed payments</H2>
    <p>
      If a renewal payment fails, your workspace remains available for {L.gracePeriodDays} days while you update your
      payment method from the Billing section. If payment is still not made, access is limited to the Billing section
      until you pay. No penalty or late fee is charged.
    </p>

    <H2>5. Contact</H2>
    <p>
      Billing questions: <Email /> or <Phone />.
    </p>
  </>
);

const Shipping: React.FC = () => (
  <>
    <p>
      {L.productName} is software delivered online. {L.businessName} does not sell or ship physical goods, so no
      shipping charges apply and there is no physical delivery.
    </p>

    <H2>1. How the Service is delivered</H2>
    <Ul>
      <li>
        Your workspace is created as soon as you complete registration, and you can sign in straight away at{' '}
        {L.websiteUrl}.
      </li>
      <li>
        When you subscribe or a renewal payment succeeds, your plan is applied to your workspace immediately after
        Razorpay confirms the payment.
      </li>
      <li>
        Employees you add receive an account activation email. Employees can also use the {L.productName} Android app,
        downloaded from the link inside the Service.
      </li>
    </Ul>

    <H2>2. If you don't get access</H2>
    <p>
      If your workspace, plan or activation email does not arrive within 24 hours, check your spam folder and then
      contact us at <Email /> or <Phone />. We will resolve it or, if a paid plan cannot be provided, refund the
      payment as described in our <PageLink slug="refund-policy">Cancellation & Refund Policy</PageLink>.
    </p>
  </>
);

const Contact: React.FC = () => (
  <>
    <p>We're happy to help with questions about {L.productName}, your subscription or your data.</p>

    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="text-base font-bold text-slate-900">Support and billing</h2>
        <p className="mt-2">Email: <Email /></p>
        <p>Phone: <Phone /></p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="text-base font-bold text-slate-900">Sales and general enquiries</h2>
        <p className="mt-2">Email: <Email to={L.contactEmail} /></p>
        <p>Phone: <Phone /></p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="text-base font-bold text-slate-900">Business</h2>
        <p className="mt-2">{L.businessName}</p>
        <p>{address}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="text-base font-bold text-slate-900">Privacy and grievances</h2>
        <p className="mt-2">{L.grievanceOfficer.name}, Grievance Officer</p>
        <p>Email: <Email to={L.grievanceOfficer.email} /></p>
      </div>
    </div>

    <p className="mt-6">
      For billing problems, please include your workspace name and, if relevant, the Razorpay payment ID.
    </p>
  </>
);

const DOCUMENTS: Record<LegalSlug, React.FC> = {
  terms: Terms,
  privacy: Privacy,
  'refund-policy': Refunds,
  'shipping-policy': Shipping,
  contact: Contact,
};

export const LegalPage: React.FC<{ slug: LegalSlug }> = ({ slug }) => {
  const page = LEGAL_PAGES.find((p) => p.slug === slug)!;
  const Document = DOCUMENTS[slug];

  useEffect(() => {
    document.title = `${page.title} | ${L.productName} by ${L.businessName}`;
  }, [page.title]);

  return (
    <div className="min-h-screen bg-white text-slate-700">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <a href="/" aria-label={`${L.productName} home`}>
            <ProductLogo className="h-10 w-36" />
          </a>
          <a href="/" className="text-sm font-semibold text-brand-600 hover:underline">
            Back to {L.productName}
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        <nav aria-label="Policies" className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {LEGAL_PAGES.map((p) => (
            <a
              key={p.slug}
              href={p.path}
              aria-current={p.slug === slug ? 'page' : undefined}
              className={p.slug === slug ? 'font-bold text-slate-900' : 'font-medium text-slate-500 hover:text-brand-600'}
            >
              {p.title}
            </a>
          ))}
        </nav>

        <h1 className="text-3xl font-extrabold text-slate-900">{page.title}</h1>
        {slug !== 'contact' && <p className="mt-2 text-sm text-slate-500">Effective {L.effectiveDate}</p>}

        <article className="mt-6 space-y-4 text-[15px] leading-7">
          <Document />
        </article>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto max-w-4xl px-6 py-6 text-xs text-slate-500">
          © 2026 {L.businessName} · {address} · <a href={`mailto:${L.supportEmail}`} className="hover:underline">{L.supportEmail}</a> · {L.phoneDisplay}
        </div>
      </footer>
    </div>
  );
};

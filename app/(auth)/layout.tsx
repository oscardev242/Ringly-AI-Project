import "./auth.css";

export function RinglyMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 74 70" className="h-8 w-8">
      <rect x="0" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" />
      <rect x="14" y="15" width="12" height="40" rx="6" fill="#8b5cf6" />
      <rect x="30" y="0" width="14" height="70" rx="7" fill="#4f16c4" />
      <rect x="48" y="15" width="12" height="40" rx="6" fill="#8b5cf6" />
      <rect x="63" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" />
    </svg>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ringly-auth">
      {children}
      <footer className="legal-footer">
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms &amp; Conditions</a>
        <a href="/sms-consent">SMS Consent</a>
      </footer>
    </div>
  );
}

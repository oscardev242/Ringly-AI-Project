// Shared chrome for the Customer Base page.
export default function CustomerBaseLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="frame">
      <div className="top">
        <h1>Customer Base</h1>
        <p className="sub">Every customer, and every call, text and booking tied to them.</p>
      </div>
      {children}
    </div>
  );
}

function Navbar({ currentPage, onNavigate, onOpenBreathe }) {
  const links = [{ id: "home", label: "Home" }, { id: "checkin", label: "Check-in" },
    { id: "dashboard", label: "My garden" }, { id: "weekly", label: "Weekly" }];
  return <header className="garden-header">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <div className="garden-header-inner">
      <button className="garden-brand" onClick={() => onNavigate("home")} aria-label="Burnout Garden home">
        <span className="brand-sprout" aria-hidden="true">♧</span> Burnout <span>Garden</span>
      </button>
      <nav aria-label="Main navigation" className="garden-nav">
        {links.map(link => <button key={link.id} onClick={() => onNavigate(link.id)}
          aria-current={currentPage === link.id ? "page" : undefined}>{link.label}</button>)}
      </nav>
      <button onClick={onOpenBreathe} className="breathe-button"><span aria-hidden="true">◌</span> Breathe</button>
    </div>
  </header>;
}
export default Navbar;

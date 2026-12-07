import Link from "next/link";

const projects = [
  {
    name: "Courtyard House",
    type: "Residential",
    image:
      "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85",
    className: "project-large",
  },
  {
    name: "The Quiet Office",
    type: "Commercial",
    image:
      "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1000&q=85",
    className: "project-small",
  },
  {
    name: "Margalla Residence",
    type: "Residential",
    image:
      "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1000&q=85",
    className: "project-small",
  },
];

const workspaces = [
  { number: "01", name: "Architect studio", description: "Shape your portfolio and present material choices with clarity.", href: "/dashboard", action: "Enter the studio", mark: "A" },
  { number: "02", name: "Contractor workspace", description: "Show your craft, share past work and prepare detailed quotes.", href: "/contractor", action: "Explore workspace", mark: "C" },
  { number: "03", name: "Home cost planner", description: "Discover materials and bring your budget into focus, room by room.", href: "/home-cost", action: "Start planning", mark: "H" },
  { number: "04", name: "Material catalogue", description: "Explore variants and keep track of local material pricing.", href: "/catalogue", action: "Browse catalogue", mark: "M" },
];

export default function Home() {
  return (
    <main className="landing">
      <header className="site-header">
        <Link href="/" className="wordmark">
          <span className="brand-mark">A</span>
          <span>archfolio</span>
        </Link>
        <nav className="header-links" aria-label="Main navigation">
          <a href="#workspaces">Workspaces</a>
          <a href="#for-architects">Inspiration</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <div className="header-actions">
          <Link className="button button-quiet" href="/login">
            Log in
          </Link>
          <Link className="button button-dark" href="/signup">
            Create your portfolio <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> BUILT FOR THE PEOPLE WHO BUILD</p>
          <h1>Better spaces <em>start here.</em></h1>
          <p className="hero-description">
            From the first idea to the finishing detail — bring your portfolio,
            materials and plans together in one considered workspace.
          </p>
          <div className="hero-actions">
            <Link className="button button-dark button-large" href="/signup">
              Build your portfolio <span aria-hidden="true">↗</span>
            </Link>
            <Link className="text-link" href="/login">I already have an account <span>→</span></Link>
            <Link className="text-link" href="/home-cost">Plan a home budget <span>→</span></Link>
          </div>
          <div className="hero-note"><span className="hero-note-line" aria-hidden="true" /><span>FOR ARCHITECTS, CONTRACTORS &amp; HOMEOWNERS</span></div>
        </div>
        <div className="hero-art">
          <div
            className="hero-photo"
            role="img"
            aria-label="Warm, minimalist architectural interior"
          />
          <div className="photo-label">
            <span>DESIGNED WITH INTENTION</span>
            <span>Spaces that tell a story</span>
            <span aria-hidden="true">↗</span>
          </div>
          <div className="floating-card">
            <span className="floating-icon">✳</span>
            <span><strong>Thoughtfully connected.</strong><br />Every detail, in its place.</span>
          </div>
          <span className="art-stamp">ISLAMABAD · PAKISTAN</span>
        </div>
        <div className="hero-index" aria-hidden="true">A / 01</div>
      </section>

      <section className="landing-workspaces" id="workspaces">
        <div className="section-heading">
          <div><p className="eyebrow">FOUR WORKSPACES · ONE ACCOUNT</p><h2>Made for every <em>stage of the journey.</em></h2></div>
          <p className="workspace-intro">A more considered way to share your work, make decisions and bring a space to life.</p>
        </div>
        <div className="landing-workspace-grid">
          {workspaces.map((workspace) => <Link className="landing-workspace" href={workspace.href} key={workspace.number}>
            <div className="landing-workspace-top"><span className="landing-workspace-mark">{workspace.mark}</span><span>{workspace.number} / 04</span></div>
            <div><h3>{workspace.name}</h3><p>{workspace.description}</p></div>
            <span className="landing-workspace-action">{workspace.action}<span aria-hidden="true">↗</span></span>
          </Link>)}
        </div>
      </section>

      <section className="work-preview" id="for-architects">
        <div className="section-heading">
          <div>
            <p className="eyebrow">PORTFOLIO INSPIRATION · EXAMPLE PROJECTS</p>
            <h2>Thoughtful work, <em>beautifully shared.</em></h2>
          </div>
          <Link className="text-link" href="/signup">Make yours <span>↗</span></Link>
        </div>
        <div className="project-grid">
          {projects.map((project, index) => (
            <article className={`preview-project ${project.className}`} key={project.name}>
              <div className="preview-image" style={{ backgroundImage: `url("${project.image}")` }}>
                <span className="preview-number">0{index + 1}</span>
              </div>
              <div className="preview-caption">
                <h3>{project.name}</h3>
                <span>{project.type} · Islamabad</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="how-section" id="how-it-works">
        <p className="eyebrow">LESS ADMIN. MORE ARCHITECTURE.</p>
        <h2>From your first sketch<br />to the final selection.</h2>
        <div className="how-steps">
          <article><span>01</span><h3>Make it yours</h3><p>Set up a profile that reflects your studio, your specialties, and how you think.</p></article>
          <article><span>02</span><h3>Show the work</h3><p>Give every project its own story, then share everything with one simple link.</p></article>
          <article><span>03</span><h3>Quote with confidence</h3><p>Contractors can prepare clear, itemised quotes alongside architect material option sheets.</p></article>
        </div>
      </section>

      <footer className="site-footer">
        <Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link>
        <span>For the people who shape our spaces.</span>
        <span>Made with intention · Islamabad, Pakistan</span>
      </footer>
    </main>
  );
}

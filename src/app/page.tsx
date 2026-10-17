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

export default function Home() {
  return (
    <main className="landing">
      <header className="site-header">
        <Link href="/" className="wordmark">
          <span className="brand-mark">A</span>
          <span>archfolio</span>
        </Link>
        <nav className="header-links" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#for-architects">For architects</a>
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
          <p className="eyebrow"><span className="eyebrow-dot" /> MADE FOR THE WAY YOU DESIGN</p>
          <h1>Your work deserves <em>a better space.</em></h1>
          <p className="hero-description">
            A considered home for your projects, your process, and the details
            clients remember.
          </p>
          <div className="hero-actions">
            <Link className="button button-dark button-large" href="/signup">
              Build your portfolio <span aria-hidden="true">↗</span>
            </Link>
            <Link className="text-link" href="/login">I already have an account <span>→</span></Link>
          </div>
          <div className="hero-note">
            <span className="avatar-stack" aria-hidden="true"><i>A</i><i>S</i><i>R</i></span>
            <span>Designed for independent architects and small studios</span>
          </div>
        </div>
        <div className="hero-art">
          <div
            className="hero-photo"
            role="img"
            aria-label="Warm, minimalist architectural interior"
          />
          <div className="photo-label">
            <span>01 — 04</span>
            <span>Spaces that tell a story</span>
            <span aria-hidden="true">↗</span>
          </div>
          <div className="floating-card">
            <span className="floating-icon">✳</span>
            <span><strong>One link.</strong><br />Your whole body of work.</span>
          </div>
          <span className="art-stamp">ISLAMABAD · PAKISTAN</span>
        </div>
        <div className="hero-index" aria-hidden="true">A / 01</div>
      </section>

      <section className="work-preview" id="for-architects">
        <div className="section-heading">
          <div>
            <p className="eyebrow">A PORTFOLIO THAT FEELS LIKE YOU</p>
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
          <article><span>03</span><h3>Make decisions easier</h3><p>Put material options and indicative costs in a clear sheet clients can compare.</p></article>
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

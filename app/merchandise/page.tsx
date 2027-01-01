import type { Metadata } from "next";
import SiteHeader from "../SiteHeader";

export const metadata: Metadata = {
  title: "Merchandise | Majestic Creations",
  description: "Merchandise test page for Majestic Creations.",
  alternates: { canonical: "/merchandise/" },
};

export default function MerchandisePage() {
  return (
    <main className="contact-page" id="top">
      <SiteHeader className="contact-header" activePage="merchandise" />

      <section className="contact-hero" aria-labelledby="merchandise-heading">
        <div className="about-grid" aria-hidden="true" />
        <div className="contact-page-intro">
          <p className="eyebrow"><span /> Majestic Creations Merchandise</p>
          <h1 id="merchandise-heading">Merch<br /><em>andise.</em></h1>
          <p>This is a merchandise test page. Products are not available here yet. Check back soon for Majestic Creations merchandise.</p>
        </div>
      </section>
    </main>
  );
}

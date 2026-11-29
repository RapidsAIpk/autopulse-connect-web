"use client";

// The public website's live parts: the header button (Sign in / Open dashboard), old "/#…" app links forwarded to the
// dashboard, the plans (prices from the AutoPulse website), the FAQ and the footer contacts from Settings → AutoPulse site.
import { useEffect, useState } from "react";
import { useGetSiteQuery } from "@/store/connectApi";

/** Links made before the dashboard moved to /admin (log in as dealer, Stripe's return, open a chat, test sheet). */
const APP_HASH = /^#(login-as|open-store|billing|view|chat|find)=/;

export function HashForward() {
  useEffect(() => {
    const go = () => {
      if (APP_HASH.test(window.location.hash)) window.location.replace(`/admin${window.location.hash}`);
    };
    go();
    // A link to /#… opened while the website is already showing only changes the hash.
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  return null;
}

/** Signed in already? Then the header offers the dashboard instead of Sign in. */
export function AccountButtons() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    fetch("/api/me", { credentials: "same-origin" })
      .then((r) => setSignedIn(r.ok))
      .catch(() => setSignedIn(false));
  }, []);
  return signedIn ? (
    <a className="site-btn site-btn-primary" href="/admin">Open dashboard</a>
  ) : (
    <>
      <a className="site-link" href="/login">Sign in</a>
      <a className="site-btn site-btn-primary" href="/demo">Book a demo</a>
    </>
  );
}

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="site-menu-btn" aria-expanded={open} aria-controls="site-mobile-nav" onClick={() => setOpen(!open)}>
        <span className="sr-only">Menu</span>
        <span aria-hidden="true">{open ? "✕" : "☰"}</span>
      </button>
      <nav id="site-mobile-nav" className="site-mobile-nav" hidden={!open} onClick={() => setOpen(false)}>
        <a href="#features">Features</a>
        <a href="#how">How it works</a>
        <a href="#pricing">Pricing</a>
        <a href="#faq">FAQ</a>
        <a href="/contact">Contact</a>
        <a href="/login">Sign in</a>
        <a href="/signup">Create account</a>
      </nav>
    </>
  );
}

// The plans and prices from the AutoPulse website (chat.autopulse.ai), with what AutoPulse Connect includes today.
const INCLUDED = [
  "VINtelligence™ AI chat that knows your live inventory, 24/7",
  "SmartMatch™ car recommendations for each shopper",
  "One inbox: website chat, WhatsApp, SMS, Messenger, Instagram",
  "Leads and visit bookings, sent to your CRM (ADF)",
  "Team, departments and chat routing",
  "Visitor insights, car pages and staff pages with QR codes",
  "Fully branded: your logo, colours and greeting",
];

const PLANS: { name: string; price?: string; cta: string; href: string; main?: boolean; items: string[] }[] = [
  { name: "AutoPulse", price: "233.00", cta: "Purchase now", href: "/signup", main: true, items: INCLUDED },
  { name: "AutoPulse", price: "799", cta: "Talk to sales", href: "/demo", items: INCLUDED },
  {
    name: "Enterprise",
    cta: "Talk to sales",
    href: "/contact",
    items: [
      "Bulk accounts: several rooftops under one account",
      "Bulk AI-powered inventory search",
      "Works with AutoPulse CRM: your CRM team signs in as they are",
      "Set-up and training for your teams",
      "Customizable for your dealership group",
      "Everything in AutoPulse",
    ],
  },
];

export function Pricing() {
  return (
    <div className="site-plans site-plans-3">
      {PLANS.map((p, i) => (
        <article key={i} className={`site-plan${p.main ? " site-plan-main" : ""}`}>
          <h3>{p.name}</h3>
          {p.price ? (
            <p className="site-price">
              <sup>$</sup><strong>{p.price}</strong> <span>USD per month</span>
            </p>
          ) : (
            <p className="site-price"><strong className="site-price-custom">Custom pricing</strong></p>
          )}
          <a className={`site-btn site-btn-block${p.main ? " site-btn-primary" : ""}`} href={p.href}>{p.cta}</a>
          <ul className="site-ticks">{p.items.map((x) => <li key={x}>{x}</li>)}</ul>
        </article>
      ))}
    </div>
  );
}

export function SiteFooterContacts() {
  const { data: site } = useGetSiteQuery();
  const links = Object.entries(site?.links || {}) as [string, string][];
  const LABELS: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", twitter: "X", youtube: "YouTube" };
  return (
    <div className="site-foot-col">
      <h4>Talk to us</h4>
      {site?.supportEmail ? <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a> : <a href="/contact">Contact form</a>}
      {site?.supportPhone ? <a href={`tel:${site.supportPhone.replace(/[^\d+]/g, "")}`}>{site.supportPhone}</a> : null}
      {links.map(([k, url]) => (
        <a key={k} href={url} target="_blank" rel="noopener">{LABELS[k] || k}</a>
      ))}
    </div>
  );
}

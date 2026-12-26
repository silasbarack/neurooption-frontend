import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CandlestickChart, CircleCheck, Clock3, CreditCard, Expand,
  Keyboard, Layers, LoaderCircle, Lock, Mail, Menu, PenLine, Plus, ShieldCheck, Smartphone, Wallet, X,
} from "lucide-react";

import Logo from "../components/branding/Logo";
import AssetIcon from "../components/markets/AssetIcon";
import PaymentLogo, { type PaymentBrand } from "../components/finance/PaymentLogo";
import { formatChange, formatPrice, useQuotes } from "../components/markets/useQuotes";
import { api } from "../api/api";
import type { MarketQuote } from "../api";
import { getToken } from "../utils/storage";
import "./Landing.css";

const NAV = [
  { label: "Markets", to: "#markets" },
  { label: "Terminal", to: "#terminal" },
  { label: "Accounts", to: "#accounts" },
  { label: "Funding", to: "#funding" },
  { label: "FAQ", to: "#faq" },
  { label: "Help", to: "/help" },
];

/* Every figure here matches the platform: 116 OTC assets in five markets,
   22 indicators, 14 timeframes from 5 seconds to 1 day, demo refills of
   $20,000 to $100,000 while the balance is under $10,000. */
const FACTS = [
  { value: "100+", label: "OTC assets" },
  { value: "22", label: "indicators" },
  { value: "5s–1D", label: "timeframes" },
  { value: "KES", label: "M-Pesa deposits" },
];



const DEMO_REFILLS = ["$20,000", "$50,000", "$60,000", "$100,000"];
const TIMEFRAME_CHIPS = ["5s", "10s", "15s", "30s", "1m", "2m", "3m", "5m", "10m", "15m", "30m", "1h", "4h", "1D"];
const INDICATOR_CHIPS = ["Moving Average", "Bollinger Bands", "Ichimoku", "RSI", "MACD", "Stochastic", "ATR", "Parabolic SAR", "+14 more"];
const DRAWING_TOOLS = ["Trend line", "Horizontal", "Vertical", "Rectangle", "Fibonacci", "Brush", "Text"];


const SECURITY = [
  { icon: <Lock size={18} />, title: "Encrypted throughout", text: "HTTPS everywhere and passwords stored hashed." },
  { icon: <ShieldCheck size={18} />, title: "Verified accounts", text: "Email confirmation and identity (KYC) checks protect every account." },
  { icon: <Smartphone size={18} />, title: "You approve every deposit", text: "M-Pesa asks for your PIN on your own phone." },
  { icon: <CreditCard size={18} />, title: "Reviewed withdrawals", text: "Each withdrawal is checked before it is paid." },
];

/* Only M-Pesa is live; card payments are not built yet. */
const PAYMENTS: { brand: PaymentBrand; name: string; text: string; live: boolean }[] = [
  { brand: "mpesa", name: "M-Pesa", text: "Deposit in KES from your phone with an M-Pesa prompt, and withdraw back to your M-Pesa.", live: true },
  { brand: "visa", name: "Visa", text: "Visa debit and credit card deposits are on the way.", live: false },
  { brand: "mastercard", name: "Mastercard", text: "Mastercard debit and credit card deposits are on the way.", live: false },
];

const FAQ = [
  { q: "What is a demo account?", a: "A demo account lets you trade live-moving prices with virtual funds. Nothing there uses real money, and you can refill it whenever the balance runs low." },
  { q: "How do I deposit?", a: "Sign in, open Finance and choose M-Pesa. Enter your number and the amount, then confirm the prompt on your phone with your M-Pesa PIN. NeuroOption never asks for your PIN." },
  { q: "How do withdrawals work?", a: "Request a withdrawal from Finance. Each request is reviewed and then paid to your M-Pesa number." },
  { q: "What risks should I understand?", a: "Fixed-time trading carries a high risk and you can lose the money you invest. Prices move quickly, past results do not predict future ones, and you should only trade with money you can afford to lose." },
];

const BOARD_TABS = [
  { key: "All", label: "All" },
  { key: "Currencies", label: "Forex" },
  { key: "Cryptocurrencies", label: "Crypto" },
  { key: "Commodities", label: "Commodities" },
  { key: "Indices", label: "Indices" },
  { key: "Stocks", label: "Stocks" },
];

/** A small deterministic sparkline for an asset, so it looks the same on every visit. */
function sparkPath(seed: string, up: boolean) {
  let value = 0;
  for (const char of seed) value = (value * 31 + char.charCodeAt(0)) % 9973;
  const points: number[] = [];
  let y = 50;
  for (let i = 0; i < 24; i++) {
    value = (value * 1103515245 + 12345) % 2147483647;
    y += ((value % 1000) / 1000 - 0.5) * 18 + (up ? -1.1 : 1.1);
    y = Math.max(8, Math.min(92, y));
    points.push(y);
  }
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${(i / 23) * 100},${p.toFixed(1)}`).join(" ");
}

function Spark({ quote }: { quote: MarketQuote }) {
  const up = quote.changePercent >= 0;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className={`mx-spark ${up ? "is-up" : "is-down"}`}>
      <path d={sparkPath(quote.symbol, up)} />
    </svg>
  );
}

function NavLinkItem({ to, label, className, onClick }: { to: string; label: ReactNode; className?: string; onClick?: () => void }) {
  return to.startsWith("#")
    ? <a href={to} className={className} onClick={onClick}>{label}</a>
    : <Link to={to} className={className} onClick={onClick}>{label}</Link>;
}

function PrimaryLink({ to, children, className = "" }: { to: string; children: ReactNode; className?: string }) {
  return <Link to={to} className={`mx-btn mx-btn-primary ${className}`}>{children}</Link>;
}

function shortName(symbol: string) {
  return symbol.replace(/\s*OTC$/i, "");
}

function Newsletter() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setMessage("");
    try {
      const result = await api.post<{ message: string }>("/newsletter/subscribe", { email: email.trim(), source: "homepage" }, false);
      setState("done");
      setMessage(result.message);
      setEmail("");
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : "Could not subscribe right now. Please try again.");
    }
  }

  return (
    <section className="mx-news" aria-labelledby="mx-news-title">
      <div className="mx-news-icon"><Mail size={22} aria-hidden="true" /></div>
      <div className="mx-news-copy">
        <h2 id="mx-news-title">Stay updated</h2>
        <p>Platform news, new markets and product improvements. A few emails a month, unsubscribe any time.</p>
      </div>
      <form className="mx-news-form" onSubmit={submit} noValidate>
        <label htmlFor="mx-news-email" className="mx-sr-only">Email address</label>
        <input
          id="mx-news-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <button type="submit" className="mx-btn mx-btn-primary" disabled={state === "busy" || !email.trim()}>
          {state === "busy" ? <><LoaderCircle size={16} className="mx-spin" aria-hidden="true" /> Subscribing…</> : <>Subscribe <ArrowRight size={16} aria-hidden="true" /></>}
        </button>
        {message && (
          <p className={`mx-news-note ${state === "error" ? "is-error" : "is-ok"}`} role={state === "error" ? "alert" : "status"}>
            {state === "done" && <CircleCheck size={15} aria-hidden="true" />} {message}
          </p>
        )}
      </form>
    </section>
  );
}

/** Mobile menu as a real modal: focus moves in and is trapped, the page behind is inert, Escape closes. */
function MobileMenu({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const portalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const siblings = Array.from(document.body.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node !== portalRef.current,
    );
    const previousInert = siblings.map((node) => node.inert);
    siblings.forEach((node) => { node.inert = true; });
    document.body.style.overflow = "hidden";
    const focusables = () => Array.from(portalRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
    ) ?? []).filter((node) => node.getClientRects().length > 0);
    const frame = requestAnimationFrame(() => portalRef.current?.querySelector<HTMLElement>(".mx-menu-close")?.focus({ preventScroll: true }));
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key !== "Tab") return;
      const items = focusables();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const inside = portalRef.current?.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) { event.preventDefault(); last.focus({ preventScroll: true }); }
      else if (!event.shiftKey && (document.activeElement === last || !inside)) { event.preventDefault(); first.focus({ preventScroll: true }); }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      siblings.forEach((node, index) => { node.inert = previousInert[index]; });
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [onClose]);
  return createPortal(
    <div ref={portalRef} className="mx mx-mobile-menu" role="dialog" aria-modal="true" aria-label="Menu">{children}</div>,
    document.body,
  );
}


/** Section heading: a small label, a title and an optional intro. */
function SectionHead({ label, title, children }: { label: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="mx-head">
      <p className="mx-label">{label}</p>
      <h2>{title}</h2>
      {children}
    </header>
  );
}

/** Live prices scrolling under the header. Duplicated once so the loop is seamless. */
function TickerTape({ quotes }: { quotes: MarketQuote[] }) {
  const items = quotes.slice(0, 16);
  if (!items.length) return null;
  const row = (hidden: boolean) => (
    <ul className="mx-tape-row" aria-hidden={hidden || undefined}>
      {items.map((q) => (
        <li key={q.symbol}>
          <AssetIcon symbol={q.symbol} size={18} />
          <b>{shortName(q.symbol)}</b>
          <span className="mx-num">{formatPrice(q)}</span>
          <span className={`mx-num ${q.changePercent >= 0 ? "is-up" : "is-down"}`}>{formatChange(q.changePercent)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mx-tape" aria-label="Live prices">
      <div className="mx-tape-track">{row(false)}{row(true)}</div>
    </div>
  );
}

/** The real trading terminal, captured from the app, with two live readouts from the price feed. */
function HeroTerminal({ quotes, live }: { quotes: MarketQuote[]; live: boolean }) {
  const lead = quotes.find((q) => q.symbol === "EUR/USD OTC") ?? quotes[0];
  const crypto = quotes.find((q) => q.symbol === "BTC/USD OTC");
  return (
    <div className="mx-hero-visual">
      <figure className="mx-frame">
        <div className="mx-frame-bar" aria-hidden="true">
          <span /><span /><span />
          <em><Lock size={11} /> neurooption.com/trading</em>
        </div>
        <img
          src="/landing/screens/terminal-desktop.webp"
          srcSet="/landing/screens/terminal-desktop-960.webp 960w, /landing/screens/terminal-desktop.webp 1600w"
          sizes="(max-width: 1000px) 94vw, 760px"
          alt="The NeuroOption trading terminal: EUR/USD OTC candlestick chart with the trade ticket and UP and DOWN buttons"
          width={1600}
          height={900}
          fetchPriority="high"
          decoding="async"
        />
      </figure>
      <figure className="mx-phone">
        <img src="/landing/screens/terminal-mobile.webp" alt="The NeuroOption terminal on a phone" width={585} height={1266} decoding="async" />
      </figure>
      {lead && (
        <div className="mx-float mx-float-a" aria-hidden="true">
          <small><i className={live ? "is-live" : ""} />{shortName(lead.symbol)}</small>
          <b className="mx-num">{formatPrice(lead)}</b>
          <span className={`mx-num ${lead.changePercent >= 0 ? "is-up" : "is-down"}`}>{formatChange(lead.changePercent)}</span>
        </div>
      )}
      {crypto && (
        <div className="mx-float mx-float-b" aria-hidden="true">
          <small>Payout locked</small>
          <b className="mx-num">{crypto.payout}%</b>
          <span>{shortName(crypto.symbol)}</span>
        </div>
      )}
    </div>
  );
}

/** Live market grid with category tabs, and the biggest movers from the same feed. */
function MarketOverview({ quotes, live }: { quotes: MarketQuote[]; live: boolean }) {
  const [tab, setTab] = useState("All");
  const rows = useMemo(() => {
    if (tab !== "All") return quotes.filter((q) => q.category === tab).slice(0, 8);
    const wanted = ["EUR/USD OTC", "BTC/USD OTC", "Gold OTC", "US100 OTC", "Tesla OTC", "GBP/JPY OTC", "ETH/USD OTC", "Apple OTC"];
    const picked = wanted.map((s) => quotes.find((q) => q.symbol === s)).filter((q): q is MarketQuote => Boolean(q));
    return [...picked, ...quotes.filter((q) => !picked.includes(q))].slice(0, 8);
  }, [quotes, tab]);
  const movers = useMemo(() => [...quotes].sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent)).slice(0, 4), [quotes]);
  return (
    <div className="mx-markets">
      <div className="mx-grid-card">
        <div className="mx-grid-top">
          <div className="mx-tabs" role="tablist" aria-label="Market categories">
            {BOARD_TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? "is-active" : ""} onClick={() => setTab(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <span className={`mx-state ${live ? "is-live" : ""}`}><i aria-hidden="true" />{live ? "Live feed" : "Connecting…"}</span>
        </div>
        <table className="mx-table">
          <thead>
            <tr><th scope="col">Instrument</th><th scope="col">Last</th><th scope="col">Change</th><th scope="col" className="mx-col-trend">Trend</th><th scope="col">Payout</th><th scope="col"><span className="mx-sr-only">Trade</span></th></tr>
          </thead>
          <tbody>
            {rows.map((q) => (
              <tr key={q.symbol}>
                <th scope="row">
                  <span className="mx-asset">
                    <AssetIcon symbol={q.symbol} size={28} />
                    <span><b>{shortName(q.symbol)}</b><small>{q.label}</small></span>
                  </span>
                </th>
                <td className="mx-num">{formatPrice(q)}</td>
                <td className={`mx-num ${q.changePercent >= 0 ? "is-up" : "is-down"}`}>
                  {q.changePercent >= 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}{formatChange(q.changePercent)}
                </td>
                <td className="mx-col-trend"><Spark quote={q} /></td>
                <td><span className="mx-payout mx-num">{q.payout}%</span></td>
                <td><Link to="/trading" className="mx-go" aria-label={`Trade ${shortName(q.symbol)}`}>Trade</Link></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="mx-empty">No markets in this category right now.</td></tr>}
          </tbody>
        </table>
      </div>
      <aside className="mx-movers" aria-label="Biggest moves today">
        <h3>Biggest moves</h3>
        <ul>
          {movers.map((q) => (
            <li key={q.symbol}>
              <AssetIcon symbol={q.symbol} size={24} />
              <span><b>{shortName(q.symbol)}</b><small className="mx-num">{formatPrice(q)}</small></span>
              <span className={`mx-move mx-num ${q.changePercent >= 0 ? "is-up" : "is-down"}`}>{formatChange(q.changePercent)}</span>
            </li>
          ))}
        </ul>
        <Link to="/markets" className="mx-link">All markets <ArrowRight size={14} aria-hidden="true" /></Link>
      </aside>
    </div>
  );
}

export default function LandingPage() {
  const signedIn = Boolean(getToken());
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const { quotes, live } = useQuotes();

  useEffect(() => {
    document.title = "NeuroOption | Professional trading terminal";
  }, []);

  return (
    <div className="mx">
      <header className="mx-header">
        <div className="mx-container mx-header-inner">
          <Link to="/" className="mx-logo" aria-label="NeuroOption home"><Logo /></Link>
          <nav className="mx-nav" aria-label="Main">
            {NAV.map((item) => <NavLinkItem key={item.label} to={item.to} label={item.label} className="mx-nav-link" />)}
          </nav>
          <div className="mx-header-actions">
            {signedIn ? (
              <PrimaryLink to="/trading" className="mx-btn-sm">Open terminal <ArrowRight size={15} aria-hidden="true" /></PrimaryLink>
            ) : (
              <>
                <Link to="/login" className="mx-text-link">Sign in</Link>
                <PrimaryLink to="/register" className="mx-btn-sm">Create account</PrimaryLink>
              </>
            )}
          </div>
          <button type="button" className="mx-menu-btn" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu size={22} />
          </button>
        </div>
        <TickerTape quotes={quotes} />
      </header>

      {menuOpen && (
        <MobileMenu onClose={closeMenu}>
          <div className="mx-mobile-head">
            <Link to="/" className="mx-logo" onClick={() => setMenuOpen(false)}><Logo /></Link>
            <button type="button" className="mx-menu-btn mx-menu-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={22} /></button>
          </div>
          <nav aria-label="Mobile">
            {NAV.map((item) => <NavLinkItem key={item.label} to={item.to} label={item.label} onClick={() => setMenuOpen(false)} />)}
          </nav>
          <div className="mx-mobile-actions">
            {signedIn ? <PrimaryLink to="/trading">Open terminal</PrimaryLink> : <>
              <PrimaryLink to="/register">Create account</PrimaryLink>
              <Link to="/login" className="mx-btn mx-btn-ghost">Sign in</Link>
            </>}
          </div>
        </MobileMenu>
      )}

      <main>
        <section className="mx-hero">
          <div className="mx-container mx-hero-grid">
            <div className="mx-hero-copy">
              <p className="mx-pill"><i aria-hidden="true" />Fixed-time trading terminal · OTC markets 24/7</p>
              <h1>The trading terminal, <span>refined.</span></h1>
              <p className="mx-lead">
                Professional charts, 22 indicators and fourteen timeframes across 100+ OTC markets.
                Practise free on demo, then trade in KES with <span className="mx-nowrap">M-Pesa</span> when you are ready.
              </p>
              <div className="mx-hero-cta">
                <PrimaryLink to="/trading">Open the demo terminal <ArrowRight size={17} aria-hidden="true" /></PrimaryLink>
                {!signedIn && <Link to="/register" className="mx-btn mx-btn-ghost">Create account</Link>}
              </div>
              <dl className="mx-facts">
                {FACTS.map((f) => <div key={f.label}><dt>{f.label}</dt><dd className="mx-num">{f.value}</dd></div>)}
              </dl>
            </div>
            <HeroTerminal quotes={quotes} live={live} />
          </div>
        </section>

        <section className="mx-section" id="markets">
          <div className="mx-container">
            <SectionHead label="Markets" title="Every market, one live grid.">
              <p className="mx-intro">Prices, daily change and the payout for each instrument, straight from the platform's price feed.</p>
            </SectionHead>
            <MarketOverview quotes={quotes} live={live} />
          </div>
        </section>

        <section className="mx-section mx-section-alt" id="terminal">
          <div className="mx-container">
            <SectionHead label="Terminal" title="Built around the chart.">
              <p className="mx-intro">Everything a fixed-time trader needs, arranged so the price is always the first thing you read.</p>
            </SectionHead>
            <div className="mx-bento">
              <article className="mx-tile mx-tile-wide">
                <span className="mx-tile-icon"><Activity size={18} aria-hidden="true" /></span>
                <h3>22 indicators, each tunable</h3>
                <p>Trend, momentum and volatility studies with their own periods and colours.</p>
                <ul className="mx-chips">{INDICATOR_CHIPS.map((c) => <li key={c}>{c}</li>)}</ul>
              </article>
              <article className="mx-tile">
                <span className="mx-tile-icon"><Clock3 size={18} aria-hidden="true" /></span>
                <h3>Fourteen timeframes</h3>
                <p>From 5-second candles to the daily chart.</p>
                <ul className="mx-chips mx-chips-mono">{TIMEFRAME_CHIPS.map((c) => <li key={c}>{c}</li>)}</ul>
              </article>
              <article className="mx-tile">
                <span className="mx-tile-icon"><CandlestickChart size={18} aria-hidden="true" /></span>
                <h3>Candles, bars or line</h3>
                <p>Switch chart types and a dark or light canvas without losing your place.</p>
              </article>
              <article className="mx-tile">
                <span className="mx-tile-icon"><PenLine size={18} aria-hidden="true" /></span>
                <h3>Drawing tools</h3>
                <ul className="mx-chips">{DRAWING_TOOLS.map((c) => <li key={c}>{c}</li>)}</ul>
              </article>
              <article className="mx-tile">
                <span className="mx-tile-icon"><Layers size={18} aria-hidden="true" /></span>
                <h3>Payout shown first</h3>
                <p>Every asset shows its payout before you trade, and it stays locked until the trade closes.</p>
              </article>
              <article className="mx-tile mx-tile-full">
                <span className="mx-tile-icon"><Expand size={18} aria-hidden="true" /></span>
                <h3>Fullscreen and hotkeys</h3>
                <p>Take the chart fullscreen and trade from the keyboard.</p>
                <span className="mx-keys" aria-hidden="true"><Keyboard size={14} /> <kbd>↑</kbd><kbd>↓</kbd></span>
              </article>
            </div>
          </div>
        </section>

        <section className="mx-section" id="accounts">
          <div className="mx-container">
            <SectionHead label="Accounts" title="Demo and real, one switch apart.">
              <p className="mx-intro">Both accounts live in the same terminal. Switch from the balance menu at the top of the screen.</p>
            </SectionHead>
            <div className="mx-accounts">
              <article className="mx-account is-demo">
                <header><span className="mx-tag">Demo</span><Wallet size={18} aria-hidden="true" /></header>
                <p className="mx-account-big mx-num">$10,000<small>virtual funds to start</small></p>
                <ul>
                  <li><CircleCheck size={15} aria-hidden="true" /> Live-moving prices, no real money</li>
                  <li><CircleCheck size={15} aria-hidden="true" /> Refill below $10,000 in one tap</li>
                </ul>
                <div className="mx-refills" aria-label="Demo refill amounts">{DEMO_REFILLS.map((a) => <span key={a} className="mx-num">{a}</span>)}</div>
                <Link to="/trading" className="mx-btn mx-btn-ghost">Open demo <ArrowRight size={16} aria-hidden="true" /></Link>
              </article>
              <article className="mx-account is-real">
                <header><span className="mx-tag">Real</span><Smartphone size={18} aria-hidden="true" /></header>
                <p className="mx-account-big mx-num">KES<small>funded with M-Pesa</small></p>
                <ul>
                  <li><CircleCheck size={15} aria-hidden="true" /> Approve each deposit with your M-Pesa PIN</li>
                  <li><CircleCheck size={15} aria-hidden="true" /> Withdrawals reviewed, then paid to M-Pesa</li>
                  <li><CircleCheck size={15} aria-hidden="true" /> Identity verification (KYC) before payouts</li>
                </ul>
                <PrimaryLink to={signedIn ? "/finance" : "/register"}>{signedIn ? "Fund your account" : "Open a real account"} <ArrowRight size={16} aria-hidden="true" /></PrimaryLink>
              </article>
            </div>
          </div>
        </section>

        <section className="mx-section mx-section-alt" id="funding">
          <div className="mx-container mx-funding">
            <SectionHead label="Funding" title="Money in and out, in KES.">
              <p className="mx-intro">M-Pesa is live today. Card deposits are on the way.</p>
            </SectionHead>
            <ul className="mx-pay">
              {PAYMENTS.map((p) => (
                <li key={p.brand}>
                  <span className="mx-pay-logo"><PaymentLogo brand={p.brand} label={p.name} /></span>
                  <div><h3>{p.name}</h3><p>{p.text}</p></div>
                  <span className={`mx-pay-status ${p.live ? "is-live" : ""}`}>{p.live ? <><CircleCheck size={13} aria-hidden="true" /> Available</> : "Coming soon"}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-section" id="security">
          <div className="mx-container mx-security">
            <SectionHead label="Security" title="Protected at every step.">
              <p className="mx-intro">Your account, your money and your data are guarded by the same checks on every screen.</p>
            </SectionHead>
            <ul className="mx-rules">
              {SECURITY.map((item) => (
                <li key={item.title}>
                  <span className="mx-rule-icon" aria-hidden="true">{item.icon}</span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-section mx-section-alt" id="faq">
          <div className="mx-container mx-split">
            <SectionHead label="FAQ" title="Questions, answered.">
              <p className="mx-intro">Anything else? <Link to="/help" className="mx-link">Visit the Help Center <ArrowRight size={14} aria-hidden="true" /></Link></p>
            </SectionHead>
            <div className="mx-faq">
              {FAQ.map((item) => (
                <details key={item.q}>
                  <summary><span>{item.q}</span><Plus size={18} className="mx-faq-plus" aria-hidden="true" /></summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-cta">
          <div className="mx-container mx-cta-inner">
            <div>
              <h2>Open the terminal in seconds.</h2>
              <p>Start on demo with virtual funds. No deposit needed.</p>
            </div>
            <div className="mx-hero-cta">
              <PrimaryLink to="/trading">Start on demo <ArrowRight size={17} aria-hidden="true" /></PrimaryLink>
              {!signedIn && <Link to="/register" className="mx-btn mx-btn-ghost">Create account</Link>}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-footer">
        <div className="mx-container">
          <div className="mx-footer-grid">
            <div className="mx-footer-brand">
              <Link to="/" className="mx-logo" aria-label="NeuroOption home"><Logo loading="lazy" /></Link>
              <p>A professional fixed-time trading terminal for OTC markets.</p>
              <Newsletter />
            </div>
            <div className="mx-footer-col">
              <h3>Trading</h3>
              <Link to="/trading">Trading terminal</Link>
              <Link to="/markets">Markets</Link>
              <Link to="/trading">Demo account</Link>
              <Link to="/history">Trade history</Link>
            </div>
            <div className="mx-footer-col">
              <h3>Account</h3>
              <Link to="/finance">Deposits</Link>
              <Link to="/finance?tab=withdraw">Withdrawals</Link>
              <Link to="/settings#verification">Verification</Link>
              <Link to="/support">Contact support</Link>
            </div>
            <div className="mx-footer-col">
              <h3>Legal</h3>
              <Link to="/legal/terms">Terms and conditions</Link>
              <Link to="/legal/privacy">Privacy policy</Link>
              <Link to="/legal/risk-disclosure">Risk disclosure</Link>
              <Link to="/legal/aml-kyc">AML and KYC policy</Link>
            </div>
          </div>
          <p className="mx-risk"><ShieldCheck size={16} aria-hidden="true" /><span><b>Risk warning.</b> Fixed-time trading involves a high risk of losing the money you invest, and you may lose your full stake. Past results do not predict future ones. Only trade with money you can afford to lose.</span></p>
          <div className="mx-footer-bottom">
            <p>© {new Date().getFullYear()} NeuroOption. All rights reserved.</p>
            <p>Prices shown are OTC quotes.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

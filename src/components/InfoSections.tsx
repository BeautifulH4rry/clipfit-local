import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { Logo, SISTER_URL } from './Header';

/** Render plain text, turning bare URLs into links. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)）]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a
            key={i}
            href={p}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-white underline underline-offset-2"
          >
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-4 text-xl font-semibold tracking-tight text-white sm:text-2xl">{children}</h2>;
}

export function InfoSections() {
  const { t } = useI18n();
  return (
    <div className="mt-20 flex flex-col gap-16">
      {/* ---------- How it works ---------- */}
      <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20">
        <SectionTitle>
          <span id="how-title">{t.howTitle}</span>
        </SectionTitle>
        <p className="mb-5 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">{t.howIntro}</p>
        <ol className="grid gap-3 sm:grid-cols-3">
          {t.how.map(([title, body], i) => (
            <li key={title} className="card p-4">
              <div className="mb-3 font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</div>
              <h3 className="font-semibold text-white">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-3 rounded-xl border border-line bg-card-2 p-4">
          <h3 className="font-semibold text-white">{t.howWhyTitle}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">{t.howWhyBody}</p>
        </div>
      </section>

      {/* ---------- Comparison ---------- */}
      <section id="compare" aria-labelledby="compare-title" className="scroll-mt-20">
        <SectionTitle>
          <span id="compare-title">{t.compareTitle}</span>
        </SectionTitle>
        {/* Mobile: one card per row */}
        <div className="flex flex-col gap-2 sm:hidden">
          {t.compareRows.map(([label, ours, theirs]) => (
            <div key={label} className="card p-4 text-sm">
              <div className="mb-2 font-semibold text-white">{label}</div>
              <div className="flex gap-2 text-white">
                <span className="text-success" aria-hidden>
                  ✓
                </span>
                <span>
                  <span className="text-muted">{t.compareCols[1]}: </span>
                  {ours}
                </span>
              </div>
              <div className="mt-1.5 flex gap-2 text-muted">
                <span aria-hidden>–</span>
                <span>
                  {t.compareCols[2]}: {theirs}
                </span>
              </div>
            </div>
          ))}
        </div>
        <div className="card hidden overflow-x-auto sm:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                {t.compareCols.map((c, i) => (
                  <th
                    key={i}
                    scope="col"
                    className={`px-4 py-3 font-semibold ${i === 1 ? 'text-white' : 'text-muted'} ${
                      i === 0 ? 'w-[22%]' : ''
                    }`}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.compareRows.map(([label, ours, theirs]) => (
                <tr key={label} className="border-b border-line last:border-0">
                  <th scope="row" className="px-4 py-3 font-medium text-neutral-300">
                    {label}
                  </th>
                  <td className="bg-card-2 px-4 py-3 text-white">
                    <span className="mr-1.5 text-success" aria-hidden>
                      ✓
                    </span>
                    {ours}
                  </td>
                  <td className="px-4 py-3 text-muted">{theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-neutral-500">{t.compareNote}</p>
      </section>

      {/* ---------- FAQ ---------- */}
      <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20">
        <SectionTitle>
          <span id="faq-title">{t.faqTitle}</span>
        </SectionTitle>
        <div className="flex flex-col gap-2">
          {t.faq.map(([q, a]) => (
            <details key={q} className="card group p-0">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 font-medium text-white [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{q}</span>
                <span
                  aria-hidden
                  className="text-lg leading-none text-muted transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="px-4 pb-4 text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ---------------- Policy modal ---------------- */

type DocKind = 'privacy' | 'terms' | null;

function docFromHash(): DocKind {
  if (typeof location === 'undefined') return null;
  if (location.hash === '#privacy') return 'privacy';
  if (location.hash === '#terms') return 'terms';
  return null;
}

function PolicyDialog({ kind, onClose }: { kind: DocKind; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (kind && !d.open) d.showModal();
    else if (!kind && d.open) d.close();
  }, [kind]);

  const title = kind === 'terms' ? t.termsTitle : t.privacyTitle;
  const sections = kind === 'terms' ? t.terms : t.privacy;

  return (
    <dialog
      ref={ref}
      aria-labelledby="policy-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // click on the backdrop
      }}
      className="m-auto max-h-[85vh] w-[min(42rem,calc(100%-2rem))] overflow-hidden rounded-xl border border-line bg-card p-0 text-white backdrop:bg-black/75 backdrop:backdrop-blur-sm"
    >
      {kind && (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-start gap-3 border-b border-line px-5 py-4">
            <div className="flex-1">
              <h2 id="policy-title" className="text-lg font-semibold">
                {title}
              </h2>
              <p className="mt-0.5 text-xs text-muted">{t.lastUpdated}</p>
            </div>
            <button type="button" onClick={onClose} className="btn-ghost" aria-label={t.close}>
              ✕
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">
            {sections.map(([h, body]) => (
              <section key={h} className="mb-4 last:mb-0">
                <h3 className="text-sm font-semibold text-white">{h}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  <Linkified text={body} />
                </p>
              </section>
            ))}
          </div>
          <div className="border-t border-line px-5 py-3 text-right">
            <button type="button" onClick={onClose} className="btn-ghost">
              {t.close}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function Footer() {
  const { t } = useI18n();
  // #privacy / #terms open the modals, so the policies have shareable URLs.
  const [doc, setDoc] = useState<DocKind>(docFromHash);

  useEffect(() => {
    const onHash = () => setDoc(docFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const close = () => {
    setDoc(null);
    if (location.hash === '#privacy' || location.hash === '#terms') {
      history.replaceState(null, '', location.pathname + location.search);
    }
  };

  const linkCls = 'text-neutral-300 underline-offset-4 transition hover:text-white hover:underline';

  return (
    <footer className="mt-20 border-t border-line/70">
      <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8 text-sm text-muted">
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a href="#privacy" className={linkCls}>
            {t.privacyLink}
          </a>
          <a href="#terms" className={linkCls}>
            {t.termsLink}
          </a>
          <span className="flex flex-wrap items-center gap-1.5">
            <span>{t.sisterLabel}</span>
            <a
              href={SISTER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-white underline-offset-4 hover:underline"
            >
              {t.sisterName} ↗
            </a>
          </span>
        </nav>
        <p>{t.footerPrivacy}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Logo className="h-5 w-5" />
          <span>© {new Date().getFullYear()} ClipFit Local</span>
          <span>·</span>
          <span>{t.footerLicense}</span>
        </div>
      </div>
      <PolicyDialog kind={doc} onClose={close} />
    </footer>
  );
}

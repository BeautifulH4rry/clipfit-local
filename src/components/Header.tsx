import { LANG_PATH, useI18n, type Lang } from '../i18n';

export const SISTER_URL = 'https://clearcut-local.pages.dev/';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#FAFAFA" />
      <path d="M12.5 10v12l10-6z" fill="#0A0A0A" />
    </svg>
  );
}

export function Header() {
  const { t, lang, setLang } = useI18n();
  const langs: Lang[] = ['en', 'ja'];
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
        <a href={LANG_PATH[lang]} className="flex items-center gap-2">
          <Logo className="h-8 w-8" />
          <div className="leading-tight">
            <div className="font-bold tracking-tight text-white">{t.appName}</div>
            <div className="text-[11px] text-muted">{t.tagline}</div>
          </div>
        </a>
        <a
          href={SISTER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto hidden items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-muted transition hover:border-neutral-500 hover:text-white sm:flex"
        >
          <span>{t.sisterLabel}</span>
          <span className="font-medium text-white">{t.sisterName}</span>
          <span aria-hidden>↗</span>
        </a>
        <div
          role="group"
          aria-label="Language"
          className="ml-auto flex rounded-lg border border-line bg-card p-0.5 text-xs font-semibold sm:ml-2"
        >
          {/* Real links so crawlers find both language pages; clicks switch in place. */}
          {langs.map((l) => (
            <a
              key={l}
              href={LANG_PATH[l]}
              hrefLang={l}
              lang={l}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // allow new tab
                e.preventDefault();
                setLang(l);
              }}
              aria-current={lang === l ? 'page' : undefined}
              title={l === 'en' ? 'English' : '日本語'}
              className={`rounded-md px-2.5 py-1 transition ${
                lang === l ? 'bg-accent text-bg' : 'text-muted hover:text-white'
              }`}
            >
              {l.toUpperCase()}
            </a>
          ))}
        </div>
      </div>
    </header>
  );
}

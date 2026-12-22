import { useEffect } from 'react';
import { useLocation, useMatches } from 'react-router';
import { getLang, msg, tr } from '@/i18n';

/**
 * Page <title>, description, canonical URL, robots and Open Graph / Twitter tags.
 *
 * Every route has handle.meta ({ title, description, noindex }) in router.jsx; <RouteMeta /> in the
 * layout applies it on each navigation. A page with its own data (a listing) calls
 * useDocumentMeta(), which takes over while that page is open.
 */
const SITE_NAME = 'ToLetBD';
const DEFAULT_IMAGE = '/og-image.png';

/** "meta.browse" style keys are translated; any other text is used as it is. */
const text = (value) => (value && value.startsWith('meta.') ? tr(value) : msg(value));

const absolute = (url) => {
  if (!url) return undefined;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return undefined;
  }
};

function setTag(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (content == null || content === '') {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

/** Writes every tag. title is the page's own name; " | ToLetBD" is added. */
export function applyMeta({ title, description, image, url, type = 'website', noindex = false }) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} | ${tr('meta.default')}`;
  const desc = description || tr('meta.defaultDescription');
  const pageUrl = absolute(url) ?? `${window.location.origin}${window.location.pathname}`;
  const img = absolute(image || DEFAULT_IMAGE);

  document.title = fullTitle;
  setTag('name', 'description', desc);
  setTag('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
  setCanonical(pageUrl);
  setTag('property', 'og:site_name', SITE_NAME);
  setTag('property', 'og:type', type);
  setTag('property', 'og:title', fullTitle);
  setTag('property', 'og:description', desc);
  setTag('property', 'og:url', pageUrl);
  setTag('property', 'og:image', img);
  setTag('property', 'og:locale', getLang() === 'bn' ? 'bn_BD' : 'en_US');
  setTag('name', 'twitter:card', 'summary_large_image');
  setTag('name', 'twitter:title', fullTitle);
  setTag('name', 'twitter:description', desc);
  setTag('name', 'twitter:image', img);
}

// How many mounted pages currently set their own meta (normally 0 or 1).
let pageOverrides = 0;

/** Route-level defaults from handle.meta. Rendered once, in the layout. */
export function RouteMeta() {
  const matches = useMatches();
  const { pathname } = useLocation();
  const meta = [...matches].reverse().find((m) => m.handle?.meta)?.handle.meta ?? {};
  const key = `${pathname}|${getLang()}`;

  useEffect(() => {
    if (pageOverrides > 0) return;
    applyMeta({
      title: meta.home ? undefined : text(meta.title),
      description: text(meta.description),
      noindex: Boolean(meta.noindex),
    });
    // meta comes from the route that key identifies
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/**
 * Page-specific meta (title, description, image, url, type). Pass null while the data loads:
 * the route default stays until then.
 */
export function useDocumentMeta(meta) {
  const signature = meta ? JSON.stringify(meta) : '';
  useEffect(() => {
    if (!signature) return undefined;
    pageOverrides += 1;
    applyMeta(JSON.parse(signature));
    return () => {
      pageOverrides -= 1;
    };
  }, [signature]);
}

/**
 * In-app navigation doesn't jump to "#section" by itself, and the target page may still be loading,
 * so look for the element for a couple of seconds and scroll to it once it is there.
 */
export function scrollToWhenReady(id, tries = 20) {
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (tries > 0) setTimeout(() => scrollToWhenReady(id, tries - 1), 100);
}

/** For a link such as "/dashboard#visits": scroll to the section after navigating. */
export function scrollToLinkHash(link) {
  const hash = link?.split('#')[1];
  if (hash) scrollToWhenReady(hash);
}

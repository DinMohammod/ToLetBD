import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { logger } from '../../lib/logger.js';
import { injectMeta, metaForPath } from './shareMeta.js';

/**
 * Serves the built web app (client/dist) when CLIENT_DIST_DIR is set, so one server can send both
 * the API and the site. Hashed build files are cached for a year; index.html is sent for every
 * other page (the app's own routing), with share-link meta for listing and category pages.
 */
export function clientAppRouter(distDir, { demo = false } = {}) {
  const router = Router();
  // A test copy of the site asks crawlers to stay away entirely.
  if (demo) {
    router.get('/robots.txt', (_req, res) =>
      res.type('text/plain').send('User-agent: *\nDisallow: /\n'),
    );
  }
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    logger.warn({ distDir }, 'CLIENT_DIST_DIR has no index.html; the web app is not served');
    return router;
  }
  let indexHtml = fs.readFileSync(indexPath, 'utf8');
  let indexMtime = fs.statSync(indexPath).mtimeMs;
  // A new build replaces index.html; pick it up without a restart.
  const currentIndex = () => {
    const m = fs.statSync(indexPath).mtimeMs;
    if (m !== indexMtime) {
      indexHtml = fs.readFileSync(indexPath, 'utf8');
      indexMtime = m;
    }
    return indexHtml;
  };

  router.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y', index: false }),
  );
  router.use(express.static(distDir, { index: false, maxAge: '1h' }));

  router.get(/^\/(?!api\/|api$|sitemap\.xml$).*/, async (req, res, next) => {
    if (!req.accepts('html')) return next();
    try {
      const meta = await metaForPath(req.path);
      res.set('Cache-Control', 'no-cache');
      let html = injectMeta(currentIndex(), meta);
      if (demo)
        html = html.replace('<head>', '<head><meta name="robots" content="noindex, nofollow">');
      res.type('html').send(html);
    } catch (err) {
      next(err);
    }
  });
  return router;
}

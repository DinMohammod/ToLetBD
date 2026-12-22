import { Router } from 'express';
import { z } from 'zod';
import {
  adminUpdateCategorySchema,
  adminUpdateFormSchema,
  adminUpdateSubcategorySchema,
  catalogKeySchema,
} from '@pp/shared';
import { validate } from '../../middleware/validate.js';
import {
  getCurrentForm,
  getFormVersion,
  listCatalog,
  listFormVersions,
  updateCategory,
  updateForm,
  updateSubcategory,
} from './catalog.service.js';

const keyParams = z.object({ key: catalogKeySchema });
const versionParams = z.object({ key: catalogKeySchema, version: z.coerce.number().int().min(1) });

/** Public: anyone can see which categories exist and what each listing form asks for. */
export const catalogRouter = Router();

catalogRouter.get('/', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ categories: await listCatalog() });
});

catalogRouter.get('/:key/form', validate({ params: keyParams }), async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await getCurrentForm(req.validated.params.key));
});

/** Admin: mounted under /admin, which already requires an admin session. */
export const adminCatalogRouter = Router();

adminCatalogRouter.get('/', async (_req, res) => {
  res.json({ categories: await listCatalog({ admin: true }) });
});

adminCatalogRouter.patch(
  '/categories/:key',
  validate({ params: keyParams, body: adminUpdateCategorySchema }),
  async (req, res) => {
    res.json({ category: await updateCategory(req.validated.params.key, req.body, req) });
  },
);

adminCatalogRouter.get('/subcategories/:key', validate({ params: keyParams }), async (req, res) => {
  res.json(await getCurrentForm(req.validated.params.key, { admin: true }));
});

adminCatalogRouter.patch(
  '/subcategories/:key',
  validate({ params: keyParams, body: adminUpdateSubcategorySchema }),
  async (req, res) => {
    res.json({ subcategory: await updateSubcategory(req.validated.params.key, req.body, req) });
  },
);

adminCatalogRouter.put(
  '/subcategories/:key/form',
  validate({ params: keyParams, body: adminUpdateFormSchema }),
  async (req, res) => {
    res.json(await updateForm(req.validated.params.key, req.body, req));
  },
);

adminCatalogRouter.get(
  '/subcategories/:key/versions',
  validate({ params: keyParams }),
  async (req, res) => {
    res.json({ items: await listFormVersions(req.validated.params.key) });
  },
);

adminCatalogRouter.get(
  '/subcategories/:key/versions/:version',
  validate({ params: versionParams }),
  async (req, res) => {
    const { key, version } = req.validated.params;
    res.json({ version: await getFormVersion(key, version) });
  },
);

import mongoose from 'mongoose';
import { DEFAULT_CATALOG, buildDetailsSchema, compactDetails, formFieldsSchema } from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Category, FormVersion, Subcategory } from './catalog.model.js';

const isDuplicateKey = (err) => err?.code === 11000;

/**
 * Adds any built-in category or subcategory that is missing. Never overwrites what is already stored,
 * so admin edits survive restarts and upgrades. Safe to run on every start and from several servers.
 */
export async function ensureCatalogSeeded() {
  let added = 0;
  for (const [ci, cat] of DEFAULT_CATALOG.entries()) {
    await Category.updateOne(
      { key: cat.key },
      { $setOnInsert: { key: cat.key, name: cat.name, icon: cat.icon, order: ci, active: true } },
      { upsert: true },
    );
    for (const [si, sub] of cat.subcategories.entries()) {
      if (await Subcategory.exists({ key: sub.key })) continue;
      const fields = formFieldsSchema.parse(sub.fields);
      try {
        await mongoose.connection.transaction(async (session) => {
          await FormVersion.create(
            [{ subcategoryKey: sub.key, version: 1, fields, note: 'Built-in form' }],
            { session },
          );
          await Subcategory.create(
            [
              {
                key: sub.key,
                categoryKey: cat.key,
                name: sub.name,
                icon: sub.icon,
                order: si,
                priceUnits: sub.priceUnits,
                currentVersion: 1,
                fields,
              },
            ],
            { session },
          );
        });
        added += 1;
      } catch (err) {
        if (!isDuplicateKey(err)) throw err; // another server seeded it first
      }
    }
  }
  if (added) logger.info({ added }, 'Catalog: added built-in subcategories');
  return added;
}

const publicCategory = (c) => ({
  key: c.key,
  name: c.name,
  icon: c.icon,
  order: c.order,
  ...(c.active === false ? { active: false } : {}),
});

const subcategorySummary = (s, { admin = false } = {}) => ({
  key: s.key,
  categoryKey: s.categoryKey,
  name: s.name,
  icon: s.icon,
  order: s.order,
  priceUnits: s.priceUnits,
  ...(admin
    ? { active: s.active, currentVersion: s.currentVersion, fieldCount: s.fields.length }
    : {}),
});

/** Categories with their subcategories (no form fields). Public view hides anything switched off. */
export async function listCatalog({ admin = false } = {}) {
  const catFilter = admin ? {} : { active: true };
  const subFilter = admin ? {} : { active: true };
  const [categories, subcategories] = await Promise.all([
    Category.find(catFilter).sort({ order: 1, key: 1 }).lean(),
    Subcategory.find(subFilter).sort({ order: 1, key: 1 }).lean(),
  ]);
  return categories.map((c) => ({
    ...(admin ? { ...publicCategory(c), active: c.active } : publicCategory(c)),
    subcategories: subcategories
      .filter((s) => s.categoryKey === c.key)
      .map((s) => subcategorySummary(s, { admin })),
  }));
}

async function findSubcategory(key, { admin = false } = {}) {
  const sub = await Subcategory.findOne({ key }).lean();
  if (!sub) throw notFound('Subcategory not found');
  if (!admin) {
    const cat = await Category.findOne({ key: sub.categoryKey }).lean();
    if (!sub.active || !cat?.active) throw notFound('Subcategory not found');
  }
  return sub;
}

/** The current form of a subcategory, for owners filling in a listing (public: active only). */
export async function getCurrentForm(key, { admin = false } = {}) {
  const sub = await findSubcategory(key, { admin });
  return {
    subcategory: subcategorySummary(sub, { admin }),
    version: sub.currentVersion,
    fields: sub.fields,
  };
}

export async function getFormVersion(key, version) {
  const v = await FormVersion.findOne({ subcategoryKey: key, version }).lean();
  if (!v) throw notFound('Form version not found');
  return v;
}

export async function listFormVersions(key) {
  await findSubcategory(key, { admin: true });
  return FormVersion.find({ subcategoryKey: key })
    .sort({ version: -1 })
    .select('version note createdBy createdAt')
    .lean();
}

/**
 * Validates a listing's subcategory details against the form version it was filled in with.
 * Returns only the filled-in values. Used by listings (M3).
 */
export async function validateListingDetails(key, version, details) {
  const form = await getFormVersion(key, version);
  const result = buildDetailsSchema(form.fields).safeParse(details ?? {});
  if (!result.success) {
    throw badRequest(
      'Please check the highlighted fields',
      result.error.issues.map((i) => ({
        path: ['details', ...i.path].join('.'),
        message: i.message,
      })),
    );
  }
  return compactDetails(result.data);
}

export async function updateCategory(key, patch, req) {
  const before = await Category.findOne({ key }).lean();
  if (!before) throw notFound('Category not found');
  const updated = await Category.findOneAndUpdate(
    { key },
    { $set: patch },
    { returnDocument: 'after' },
  ).lean();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.CATALOG_CATEGORY_UPDATED,
    targetType: 'category',
    targetId: key,
    meta: { changes: Object.keys(patch), active: updated.active },
  });
  return { ...publicCategory(updated), active: updated.active };
}

export async function updateSubcategory(key, patch, req) {
  const before = await Subcategory.findOne({ key }).lean();
  if (!before) throw notFound('Subcategory not found');
  const updated = await Subcategory.findOneAndUpdate(
    { key },
    { $set: patch },
    { returnDocument: 'after' },
  ).lean();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.CATALOG_SUBCATEGORY_UPDATED,
    targetType: 'subcategory',
    targetId: key,
    meta: { changes: Object.keys(patch), active: updated.active, priceUnits: updated.priceUnits },
  });
  return subcategorySummary(updated, { admin: true });
}

/**
 * Checks a new form against the current one. Locked (built-in, required) fields keep their key, type and
 * required flag; only their labels and help text can change. Admins cannot lock new fields.
 */
function checkFormChange(current, next) {
  const problems = [];
  const nextByKey = new Map(next.map((f, i) => [f.key, { f, i }]));
  for (const old of current.filter((f) => f.locked)) {
    const match = nextByKey.get(old.key);
    if (!match) {
      problems.push({
        path: 'fields',
        message: `"${old.label.en}" is a built-in field and cannot be removed`,
      });
      continue;
    }
    if (match.f.type !== old.type) {
      problems.push({
        path: `fields.${match.i}.type`,
        message: `The type of "${old.label.en}" cannot change`,
      });
    }
    if (!match.f.required) {
      problems.push({
        path: `fields.${match.i}.required`,
        message: `"${old.label.en}" must stay required`,
      });
    }
  }
  const lockedKeys = new Set(current.filter((f) => f.locked).map((f) => f.key));
  return {
    problems,
    fields: next.map((f) => ({ ...f, locked: lockedKeys.has(f.key) })),
  };
}

/** Saves a new version of a subcategory's form. Old versions stay, so existing listings keep working. */
export async function updateForm(key, { fields, expectedVersion, note }, req) {
  const sub = await Subcategory.findOne({ key }).lean();
  if (!sub) throw notFound('Subcategory not found');
  if (sub.currentVersion !== expectedVersion) {
    throw conflict(
      `This form was changed by someone else (now version ${sub.currentVersion}). Reload and try again.`,
    );
  }
  const { problems, fields: nextFields } = checkFormChange(sub.fields, fields);
  if (problems.length)
    throw badRequest('Some built-in fields cannot be changed this way', problems);
  if (JSON.stringify(nextFields) === JSON.stringify(sub.fields)) {
    throw badRequest('Nothing changed in the form');
  }

  const version = sub.currentVersion + 1;
  await mongoose.connection.transaction(async (session) => {
    await FormVersion.create(
      [{ subcategoryKey: key, version, fields: nextFields, note, createdBy: req.user._id }],
      { session },
    );
    // Guarded by the version we read: if two saves race, only one moves the version forward.
    const moved = await Subcategory.updateOne(
      { key, currentVersion: expectedVersion },
      { $set: { currentVersion: version, fields: nextFields } },
      { session },
    );
    if (moved.modifiedCount !== 1)
      throw conflict('This form was just changed by someone else. Reload and try again.');
  });

  const before = new Set(sub.fields.map((f) => f.key));
  const after = new Set(nextFields.map((f) => f.key));
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.CATALOG_FORM_UPDATED,
    targetType: 'subcategory',
    targetId: key,
    meta: {
      fromVersion: expectedVersion,
      toVersion: version,
      note,
      added: [...after].filter((k) => !before.has(k)),
      removed: [...before].filter((k) => !after.has(k)),
    },
  });
  return getCurrentForm(key, { admin: true });
}

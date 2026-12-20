import { Router } from 'express';
import mongoose from 'mongoose';
import { notFound } from '../lib/httpError.js';
import { validate } from '../lib/validate.js';
import {
  createItemSchema,
  listItemsSchema,
  renewItemSchema,
  updateItemSchema,
} from './item.schemas.js';
import {
  createItem,
  deleteItem,
  getItem,
  listItems,
  renewItem,
  updateItem,
} from './item.service.js';

/** Every route here expects `req.user`, and the service scopes every query to that user. */
export function itemRoutes() {
  const router = Router();

  router.param('id', (_req, _res, next, id) => {
    next(mongoose.isObjectIdOrHexString(id) ? undefined : notFound('This item does not exist.'));
  });

  router.get('/', async (req, res) => {
    const page = await listItems(req.user._id, validate(listItemsSchema, req.query));
    res.json({ ...page, items: page.items.map((item) => item.toPublic()) });
  });

  router.post('/', async (req, res) => {
    const item = await createItem(req.user._id, validate(createItemSchema, req.body));
    res.status(201).location(`/api/items/${item.id}`).json({ item: item.toPublicWithHistory() });
  });

  router.get('/:id', async (req, res) => {
    const item = await getItem(req.user._id, req.params.id);
    res.json({ item: item.toPublicWithHistory() });
  });

  router.put('/:id', async (req, res) => {
    const changes = validate(updateItemSchema, req.body);
    const item = await updateItem(req.user._id, req.params.id, changes);
    res.json({ item: item.toPublicWithHistory() });
  });

  router.post('/:id/renewals', async (req, res) => {
    const renewal = validate(renewItemSchema, req.body);
    const item = await renewItem(req.user._id, req.params.id, renewal);
    res.status(201).json({ item: item.toPublicWithHistory() });
  });

  router.delete('/:id', async (req, res) => {
    await deleteItem(req.user._id, req.params.id);
    res.status(204).end();
  });

  return router;
}

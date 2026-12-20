import { Router } from 'express';
import { z } from 'zod';
import { hostnameSchema } from '../lib/hostname.js';
import { validate } from '../lib/validate.js';

const lookupSchema = z.object({ hostname: hostnameSchema });

export function certificateRoutes({ readCertificate, limiter }) {
  const router = Router();

  // A POST, because each call makes the server open a connection and should never be prefetched.
  router.post('/lookups', limiter, async (req, res) => {
    const { hostname } = validate(lookupSchema, req.body);
    res.json({ certificate: await readCertificate(hostname) });
  });

  return router;
}

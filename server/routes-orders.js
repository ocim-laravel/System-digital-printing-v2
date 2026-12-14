import { Router } from 'express';
import lookupRouter from './routes/orders/lookup.js';
import manageRouter from './routes/orders/manage.js';
import pickupWaRouter from './routes/orders/pickup-wa.js';

// Urutan WAJIB dijaga: lookup (rute statis) harus dievaluasi sebelum /orders/:id.
const router = Router();
router.use(lookupRouter);
router.use(manageRouter);
router.use(pickupWaRouter);

export default router;

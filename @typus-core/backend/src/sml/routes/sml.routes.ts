/**
 * SML Routes
 *
 * Mounts SML controller endpoints at /api/sml/*
 */

import { Router } from 'express';
import { SmlController } from '../controllers/SmlController.js';

const router = Router();
const controller = new SmlController();

// No access is declared here, so all of these answer to an administrator only (routeAccess.ts).
// The AI agent calls the registry inside the process, not over HTTP.

// Discovery endpoints
router.get('/meta', controller.getMeta.bind(controller));
router.get('/list', controller.list.bind(controller));
router.get('/describe', controller.describe.bind(controller));
router.get('/resolve', controller.resolve.bind(controller));

// Execution endpoint; the operation's own visibility is checked on top
router.post('/execute', controller.execute.bind(controller));

export default router;

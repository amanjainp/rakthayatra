import { Router } from 'express';
import { idCardController } from '../controllers/id-card.controller';
import { authenticate, requireRoles } from '../middlewares/auth.middleware';

const router = Router();

// Public Route — No login required to view a shared Digital ID Card
router.get('/public/:cardId', (req, res) => idCardController.getPublicCard(req, res));

// Authenticated Donor Routes — Manage own Digital ID Card & sharing settings
router.get('/me', authenticate, requireRoles(['DONOR']), (req, res) => idCardController.getMyCard(req, res));
router.patch('/me', authenticate, requireRoles(['DONOR']), (req, res) => idCardController.updateMyCard(req, res));

export default router;

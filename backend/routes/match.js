import express from 'express';
import {
  updateMatchDetails,
  submitMatchScore,
  saveMatchPoint,
  undoMatchPoint,
  disputeMatch,
} from '../controllers/matchController.js';
import { protect } from '../middleware/auth.js';

// Match scheduling and live scoring endpoints
const router = express.Router();

router.put('/:id', protect, updateMatchDetails);
router.post('/:id/score', protect, submitMatchScore);
router.post('/:id/save-point', protect, saveMatchPoint);
router.post('/:id/undo-point', protect, undoMatchPoint);
router.post('/:id/dispute', protect, disputeMatch);

import Match from '../models/Match.js';
router.get('/:id', async (req, res) => {
  try {
    const m = await Match.findById(req.params.id)
      .select('-pointHistory')
      .populate('teamA teamB winner');
    res.status(m ? 200 : 404).json(m);
  } catch {
    res.sendStatus(400);
  }
});
export default router;

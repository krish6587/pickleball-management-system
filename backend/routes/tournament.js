import express from 'express';
import {
  createTournament,
  getTournaments,
  getTournamentById,
  setupTeamsAndGroups,
  assignEditor,
  verifyEditor,
  updateTournament,
  deleteTournament,
  removeEditor,
} from '../controllers/tournamentController.js';
import { protect, adminOnly, optionalAuth } from '../middleware/auth.js';

// Tournament lifecycle and bracket management endpoints
const router = express.Router();

router
  .route('/')
  .post(protect, adminOnly, createTournament)
  .get(optionalAuth, getTournaments);

router
  .route('/:id')
  .get(optionalAuth, getTournamentById)
  .put(protect, adminOnly, updateTournament)
  .delete(protect, adminOnly, deleteTournament);

router.post('/:id/setup-teams', protect, setupTeamsAndGroups);
router.post('/:id/assign-editor', protect, adminOnly, assignEditor);
router.post('/:id/verify-editor', protect, adminOnly, verifyEditor);
router.delete('/:id/editors/:editorId', protect, adminOnly, removeEditor);

import Match from '../models/Match.js';
import Tournament from '../models/Tournament.js';
router.get('/:id/revision', async (req, res) => {
  try {
    const t = await Tournament.findById(req.params.id)
      .select('revision updatedAt status lastScoreId')
      .lean();
    if (t?.lastScoreId && Number(req.query.since) + 1 === t.revision) {
      t.point = await Match.findOne({ _id: t.lastScoreId, tournamentId: t._id })
        .select(
          'games currentGameIndex servingTeam serverNumber currentServerName currentReceiverName serverSide receiverSide evenA evenB status updatedAt __v',
        )
        .lean();
      if (t.point?.status === 'Completed') delete t.point;
    }
    if (t) delete t.lastScoreId;
    return res.status(t ? 200 : 404).json(t);
  } catch {
    return res.sendStatus(400);
  }
});
router.post('/:id/entries', protect, async (req, res) => {
  try {
    const t = await Tournament.findById(req.params.id);
    const { category, action, players, name, entryId } = req.body;
    const reject = (message) => res.status(409).json({ message });
    if (!t || t.status !== 'Setup' || !t.categories.includes(category))
      return reject('Registration unavailable');
    const owner = String(t.creator) === String(req.user._id);
    const cfg = t.categorySettings.find((c) => c.category === category) || t;
    const entries = t.entries.filter((e) => e.category === category);
    const free =
      cfg.numGroups * cfg.teamsPerGroup -
      entries.filter((e) => e.status === 'Approved').length;
    if (action === 'request') {
      if (req.user.role !== 'Player' || !t.openCategories.includes(category))
        return res.sendStatus(403);
      if (
        !Array.isArray(players) ||
        players.length !== (/singles/i.test(category) ? 1 : 2) ||
        players.some((p) => typeof p !== 'string' || !p.trim())
      )
        return reject('Fill all player details');
      const names = players.map((p) => p.trim().toLowerCase());
      if (
        new Set(names).size !== names.length ||
        entries.some(
          (e) =>
            String(e.user) === String(req.user._id) ||
            (e.status !== 'Rejected' &&
              e.players.some((p) => names.includes(p.trim().toLowerCase()))),
        )
      )
        return reject('Already entered');
      t.entries.push({
        user: req.user._id,
        category,
        name: name?.trim() || players.join(' / '),
        players: players.map((p) => p.trim()),
        status: free > 0 ? 'Pending' : 'Waitlisted',
      });
    } else {
      if (!owner) return res.sendStatus(403);
      if (action === 'open') t.openCategories.addToSet(category);
      else if (action === 'close') t.openCategories.pull(category);
      else {
        const entry = entries.find((e) => String(e._id) === entryId);
        if (
          !entry ||
          !['Approved', 'Rejected', 'Waitlisted'].includes(action) ||
          ['Approved', 'Rejected'].includes(entry.status)
        )
          return reject('Review unavailable');
        if (action === 'Approved' && free <= 0) return reject('Category full');
        entry.status = action;
      }
    }
    const saved = await Tournament.updateOne(
      { _id: t._id, __v: t.__v, status: 'Setup' },
      {
        $set: {
          lastScoreId: null,
          entries: t.entries,
          openCategories: t.openCategories,
        },
        $inc: { __v: 1, revision: 1 },
      },
    );
    if (!saved.modifiedCount) return reject('Entries changed. Reload.');
    res.json({ ok: true });
  } catch {
    return res.status(400).json({ message: 'Invalid request' });
  }
});
export default router;

import Tournament from '../models/Tournament.js';
import Group from '../models/Group.js';
import Team from '../models/Team.js';
import Match from '../models/Match.js';
import Standing from '../models/Standing.js';
import mongoose from 'mongoose';
import { result, rally, rank } from '../rules.js';
mongoose.set('transactionAsyncLocalStorage', true);
function fail(status, message) {
  throw Object.assign(Error(message), { status });
}
const fields =
  'games currentGameIndex servingTeam serverNumber currentServerName currentReceiverName serverSide receiverSide evenA evenB status'.split(
    ' ',
  );
const norm = (s) => s?.trim().toLowerCase();
async function schedule(m, body) {
  if (
    !['Not Started', 'Scheduled', 'Ongoing', 'In Progress'].includes(
      body.status,
    )
  )
    fail(400, 'Use scoring to complete a match');
  m.scheduledTime = body.scheduledTime || null;
  m.courtNumber = body.courtNumber;
  m.status = body.status;
  if (!body.scheduledTime) return;
  const time = Date.parse(body.scheduledTime),
    duration = 30 * 60000;
  if (!Number.isFinite(time)) fail(400, 'Invalid time');
  const others = await Match.find({
    tournamentId: m.tournamentId,
    _id: { $ne: m._id },
    scheduledTime: {
      $gt: new Date(time - duration),
      $lt: new Date(time + duration),
    },
  }).populate('teamA teamB');
  const participants = (x) =>
    [x.teamA, x.teamB]
      .filter(Boolean)
      .flatMap((t) => [String(t._id), ...t.players.map(norm).filter(Boolean)]);
  const people = participants(m);
  for (const x of others) {
    const reason =
      m.courtNumber && norm(x.courtNumber) === norm(m.courtNumber)
        ? 'Court'
        : participants(x).some((p) => people.includes(p))
          ? 'Player'
          : '';
    if (reason)
      fail(
        409,
        reason +
          ' conflict at ' +
          x.scheduledTime.toISOString() +
          '. Choose another 30-minute slot.',
      );
  }
}
function operation(kind) {
  return async (req, res) => {
    try {
      const output = await mongoose.connection.transaction(async () => {
        const m = await Match.findById(req.params.id).populate('teamA teamB');
        if (!m) fail(404, 'Match not found');
        const t = await Tournament.findById(m.tournamentId);
        const id = String(req.user._id);
        if (
          !t ||
          !(
            String(t.creator) === id ||
            t.editors.some(
              (e) =>
                String(e.user) === id &&
                (!e.expiryDate || e.expiryDate > new Date()) &&
                (['Full Editor', 'Tournament Editor'].includes(e.accessType) ||
                  (e.accessType === 'Category Editor' &&
                    e.assignedCategory === m.category)),
            )
          )
        )
          fail(403, 'Access denied');
        if (!m.teamA || !m.teamB) fail(400, 'Awaiting teams');
        const body = req.body;
        let score;
        if (kind === 'score') {
          try {
            score = result(body.games, t, true);
          } catch (e) {
            fail(400, e.message);
          }
          if (
            m.status === 'Completed' &&
            JSON.stringify(result(m.games, t).played) ===
              JSON.stringify(score.played)
          )
            return {
              match: {
                _id: m._id,
                __v: m.__v,
                winner: m.winner,
                status: m.status,
                games: m.games,
              },
            };
        }
        if (m.status === 'Completed' || body.__v !== m.__v)
          fail(409, 'Result changed or locked. Reload before editing.');
        // Serialise schedule checks, standings and advancement within this event.
        await Tournament.updateOne(
          { _id: t._id },
          {
            $inc: { revision: 1 },
            $set: {
              lastScoreId: ['point', 'undo'].includes(kind) ? m._id : null,
            },
          },
        );
        if (kind === 'schedule') await schedule(m, body);
        if (kind === 'dispute') m.status = 'Disputed';
        if (kind === 'point') {
          let update;
          try {
            update = rally(m, t, body.side);
          } catch (e) {
            fail(400, e.message);
          }
          const old = m.toObject();
          m.pointHistory.push({
            snapshot: Object.fromEntries(fields.map((k) => [k, old[k]])),
          });
          m.set(update);
        }
        if (kind === 'undo') {
          const h = m.pointHistory.pop();
          if (!h) fail(400, 'Nothing to undo');
          if (h.snapshot) {
            for (const key of fields) m[key] = h.snapshot[key];
          } else {
            m.games = m.games.slice(0, h.gameIndex);
            m.games.push({ scoreA: h.scoreA, scoreB: h.scoreB });
            m.currentGameIndex = h.gameIndex;
            for (const k of fields.slice(2, 8)) m[k] = h[k];
          }
        }
        if (score) {
          m.games = score.played;
          m.currentGameIndex = score.index;
          m.winner = m['team' + score.winner]._id;
          m.status = 'Completed';
        }
        await m.save();
        if (!score) {
          const view = m.toObject();
          delete view.pointHistory;
          return view;
        }
        if (m.stage === 'Group') {
          await updateGroupStandings(t._id, m.groupId);
          if (
            !(await Match.exists({
              tournamentId: t._id,
              category: m.category,
              stage: 'Group',
              status: { $ne: 'Completed' },
            }))
          )
            await generateKnockoutBrackets(t, m.category);
        } else await advanceKnockoutWinner(m);
        return {
          match: {
            _id: m._id,
            __v: m.__v,
            winner: m.winner,
            status: m.status,
            games: m.games,
          },
        };
      });
      res.json(output);
    } catch (e) {
      res
        .status(e.status || (e.name === 'VersionError' ? 409 : 503))
        .json({
          message: e.status
            ? e.message
            : 'Save or advancement failed. Reload and retry.',
        });
    }
  };
}
export const submitMatchScore = operation('score'),
  undoMatchPoint = operation('undo'),
  saveMatchPoint = operation('point'),
  disputeMatch = operation('dispute'),
  updateMatchDetails = operation('schedule');
async function updateGroupStandings(tournamentId, groupId) {
  const standings = await Standing.find({ tournamentId, groupId });
  const matches = await Match.find({
    tournamentId,
    groupId,
    stage: 'Group',
    status: 'Completed',
  });

  for (let standing of standings) {
    let played = 0;
    let wins = 0;
    let losses = 0;
    let points = 0;
    let pointsFor = 0;
    let pointsAgainst = 0;

    matches.forEach((m) => {
      const isTeamA = m.teamA.toString() === standing.teamId.toString();
      const isTeamB = m.teamB.toString() === standing.teamId.toString();

      if (isTeamA || isTeamB) {
        played++;
        const won = m.winner.toString() === standing.teamId.toString();
        if (won) {
          wins++;
          points += 2; // 2 points for a win
        } else {
          losses++;
        }

        // Add rally points
        m.games.forEach((game) => {
          if (isTeamA) {
            pointsFor += game.scoreA;
            pointsAgainst += game.scoreB;
          } else {
            pointsFor += game.scoreB;
            pointsAgainst += game.scoreA;
          }
        });
      }
    });

    standing.played = played;
    standing.wins = wins;
    standing.losses = losses;
    standing.points = points;
    standing.pointsFor = pointsFor;
    standing.pointsAgainst = pointsAgainst;
    standing.pointDifference = pointsFor - pointsAgainst;

    await standing.save();
  }

  // Rank the standings inside this group using rules
  const updatedStandings = await Standing.find({ tournamentId, groupId });

  rank(
    updatedStandings,
    matches,
    (await Tournament.findById(tournamentId)).tieBreakerRules,
  );
  for (let i = 0; i < updatedStandings.length; i++) {
    updatedStandings[i].rank = i + 1;
    await updatedStandings[i].save();
  }
}

// Seeding order generator for bracket pairing (binary tree style)
const getSeedingOrder = (n) => {
  let order = [0];
  while (order.length < n) {
    const nextOrder = [];
    const target = order.length * 2 - 1;
    for (const val of order) {
      nextOrder.push(val);
      nextOrder.push(target - val);
    }
    order = nextOrder;
  }
  return order;
};

// Rounds/Stages definition based on size of qualifiers
const getKnockoutRounds = (Q) => {
  const rounds = [];
  if (Q >= 64) rounds.push({ stage: 'Round of 64', matches: 32 });
  if (Q >= 32) rounds.push({ stage: 'Round of 32', matches: 16 });
  if (Q >= 16) rounds.push({ stage: 'Round of 16', matches: 8 });
  if (Q >= 8) rounds.push({ stage: 'Quarterfinal', matches: 4 });
  if (Q >= 4) rounds.push({ stage: 'Semifinal', matches: 2 });
  if (Q >= 2) rounds.push({ stage: 'Final', matches: 1 });

  let currentOffset = 0;
  for (let i = 0; i < rounds.length; i++) {
    rounds[i].offset = currentOffset;
    currentOffset += rounds[i].matches;
  }
  return rounds;
};

// Generate the knockout bracket once group stage is done
async function generateKnockoutBrackets(tournament, category = 'Default') {
  const tournamentId = tournament._id;

  // Clear existing knockout matches for this category
  if (await Match.exists({ tournamentId, category, stage: { $ne: 'Group' } }))
    throw Error('Bracket already exists. Review results.');

  const groups = await Group.find({ tournamentId, category });
  const qualifiedTeams = [];

  const catConfig = tournament.categorySettings.find(
    (c) => c.category === category,
  );
  const topQualifiersPerGroup = catConfig
    ? catConfig.topQualifiersPerGroup
    : tournament.topQualifiersPerGroup;

  for (let group of groups) {
    const groupStandings = await Standing.find({
      tournamentId,
      groupId: group._id,
    })
      .sort({ rank: 1 })
      .limit(topQualifiersPerGroup);

    groupStandings.forEach((st) => {
      qualifiedTeams.push(st.teamId);
    });
  }

  const Q = qualifiedTeams.length;
  const rounds = getKnockoutRounds(Q);

  if (![2, 4, 8, 16, 32, 64].includes(Q)) throw Error('Invalid qualifiers');
  await Tournament.updateOne(
    {
      _id: tournamentId,
      'categoryStatus.category': category,
    },
    {
      $set: {
        'categoryStatus.$.status': 'Knockout Stage',
        status: 'Knockout Stage',
      },
    },
  );

  const seeding = getSeedingOrder(Q);

  // Create matches for the first round with initial seeded teams
  const round0 = rounds[0];
  for (let i = 0; i < round0.matches; i++) {
    const idxA = seeding[i * 2];
    const idxB = seeding[i * 2 + 1];

    await Match.create({
      tournamentId,
      stage: round0.stage,
      matchIndex: round0.offset + i,
      teamA: qualifiedTeams[idxA] || null,
      teamB: qualifiedTeams[idxB] || null,
      status: 'Not Started',
      category,
      games: [
        { scoreA: 0, scoreB: 0 },
        { scoreA: 0, scoreB: 0 },
        { scoreA: 0, scoreB: 0 },
      ],
    });
  }

  // Create empty matches for subsequent rounds
  for (let r = 1; r < rounds.length; r++) {
    const round = rounds[r];
    for (let i = 0; i < round.matches; i++) {
      await Match.create({
        tournamentId,
        stage: round.stage,
        matchIndex: round.offset + i,
        teamA: null,
        teamB: null,
        status: 'Not Started',
        category,
        games: [
          { scoreA: 0, scoreB: 0 },
          { scoreA: 0, scoreB: 0 },
          { scoreA: 0, scoreB: 0 },
        ],
      });
    }
  }
}

async function advanceKnockoutWinner(match) {
  const { stage, matchIndex, winner, tournamentId, category } = match;

  try {
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) return;

    const groups = await Group.find({ tournamentId, category });
    const catConfig = tournament.categorySettings.find(
      (c) => c.category === category,
    );
    const topQualifiersPerGroup = catConfig
      ? catConfig.topQualifiersPerGroup
      : tournament.topQualifiersPerGroup;
    const Q = groups.length * topQualifiersPerGroup;

    const rounds = getKnockoutRounds(Q);
    const currentRoundIndex = rounds.findIndex((r) => r.stage === stage);
    if (currentRoundIndex === -1) throw Error('Invalid stage');

    if (stage === 'Final') {
      // Complete category status
      await Tournament.updateOne(
        {
          _id: tournamentId,
          'categoryStatus.category': category,
        },
        {
          $set: {
            'categoryStatus.$.status': 'Completed',
          },
        },
      );

      // Check if all categories are completed
      const updatedTournament = await Tournament.findById(tournamentId);
      const allCompleted = updatedTournament.categoryStatus.every(
        (cs) => cs.status === 'Completed',
      );
      if (allCompleted) {
        updatedTournament.status = 'Completed';
        await updatedTournament.save();
      }
      return;
    }

    const currentRound = rounds[currentRoundIndex];
    const nextRound = rounds[currentRoundIndex + 1];

    const relativeIndex = matchIndex - currentRound.offset;
    const targetMatchIndex = nextRound.offset + Math.floor(relativeIndex / 2);

    const targetMatch = await Match.findOne({
      tournamentId,
      category,
      stage: nextRound.stage,
      matchIndex: targetMatchIndex,
    });

    const key = relativeIndex % 2 ? 'teamB' : 'teamA';
    if (!targetMatch || targetMatch[key] || targetMatch.status === 'Completed')
      throw Error('Destination unavailable. Review bracket.');
    targetMatch[key] = winner;
    await targetMatch.save();
  } catch (error) {
    throw error;
  }
}

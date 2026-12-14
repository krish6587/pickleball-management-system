export function result(
  games,
  { winningPoints: target = 11, minimumLead: lead = 2, numberOfSets: sets = 3 },
  final = false,
) {
  if (
    !Array.isArray(games) ||
    ![1, 3, 5].includes(sets) ||
    ![target, lead].every((n) => Number.isSafeInteger(n) && n > 0)
  )
    throw Error('Invalid format');
  let wins = { A: 0, B: 0 },
    winner = null,
    played = [],
    gap = false,
    finished = false;
  for (const game of games) {
    const a = game?.scoreA,
      b = game?.scoreB;
    if (![a, b].every((n) => Number.isSafeInteger(n) && n >= 0))
      throw Error('Enter whole, non-negative scores');
    if (!a && !b) {
      gap = true;
      continue;
    }
    if (gap || winner || played.length >= sets || (played.length && !finished))
      throw Error('Unexpected extra game');
    const hi = Math.max(a, b),
      diff = Math.abs(a - b);
    finished = hi >= target && diff >= lead;
    if (hi > target && diff > lead)
      throw Error('Game continued past the winning point');
    played.push({ scoreA: a, scoreB: b });
    const side = a > b ? 'A' : 'B';
    if (finished && ++wins[side] > sets / 2) winner = side;
  }
  if (final && !winner) throw Error('Match unfinished');
  return {
    played,
    winner,
    index: Math.max(0, played.length - (finished && !winner ? 0 : 1)),
    wins,
  };
}

export function rally(m, t, side) {
  const { index, winner, played } = result(m.games, t);
  if (winner || !['A', 'B'].includes(side)) throw Error('No rally available');
  const singles = /singles/i.test(m.category);
  const game = played[index] ?? { scoreA: 0, scoreB: 0 };
  played[index] = game;
  const initial = !m.currentServerName || index !== m.currentGameIndex;
  let serving = initial ? (index % 2 ? 'B' : 'A') : m.servingTeam;
  let number = initial ? (singles || t.rallyScoring ? 1 : 2) : m.serverNumber;
  let positions = initial
    ? { A: 0, B: 0 }
    : { A: m.evenA || 0, B: m.evenB || 0 };
  const same = serving === side;
  if (same || t.rallyScoring) game['score' + side]++;
  if (same && !singles) positions[side] ^= 1;
  if (!same) {
    if (!singles && !t.rallyScoring && number === 1) number = 2;
    else {
      serving = side;
      number = 1;
    }
  }
  const after = result(played, t);
  const next = index !== after.index;
  if (next) {
    serving = after.index % 2 ? 'B' : 'A';
    number = singles || t.rallyScoring ? 1 : 2;
    positions = { A: 0, B: 0 };
  }
  const other = serving === 'A' ? 'B' : 'A';
  const odd = (played[after.index]?.['score' + serving] || 0) % 2;
  // On a side-out the new team serves from the right. The second server starts opposite the first.
  let court = 0;
  if (singles || t.rallyScoring) court = odd;
  else if (!next && (same || number === 2))
    court = Number(m.serverSide !== 'Left');
  function player(key) {
    const team = m['team' + key];
    const slot = singles ? 0 : positions[key] ^ court;
    return (
      m['team' + key + (slot ? '_OddPlayer' : '_EvenPlayer')] ||
      team.players?.[slot] ||
      team['player' + (slot + 1)] ||
      team.name ||
      key
    );
  }
  return {
    games: played,
    currentGameIndex: after.index,
    servingTeam: serving,
    serverNumber: number,
    evenA: positions.A,
    evenB: positions.B,
    currentServerName: player(serving),
    currentReceiverName: player(other),
    serverSide: court ? 'Left' : 'Right',
    receiverSide: court ? 'Left' : 'Right',
    status: 'In Progress',
  };
}
export function rank(rows, matches, rule) {
  const mini = new Map();
  for (const row of rows) {
    const tied = new Set(
      rows.filter((r) => r.points === row.points).map((r) => String(r.teamId)),
    );
    mini.set(
      row,
      matches.filter(
        (m) =>
          String(m.winner) === String(row.teamId) &&
          tied.has(String(m.teamA)) &&
          tied.has(String(m.teamB)),
      ).length,
    );
  }
  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      (rule === 'Head-to-head' && mini.get(b) - mini.get(a)) ||
      (rule === 'Points-for' && b.pointsFor - a.pointsFor) ||
      b.pointDifference - a.pointDifference ||
      b.pointsFor - a.pointsFor ||
      String(a.teamId).localeCompare(String(b.teamId)),
  );
}

import { useState } from 'react';
import Board from '../components/Board';
import MatchScoreModal from '../components/MatchScoreModal';
import BracketView from '../components/BracketView';
import { rank } from '../rules';
const settings = {
  winningPoints: 11,
  minimumLead: 2,
  numberOfSets: 1,
  rallyScoring: true,
};
const teams = [
  'Comets',
  'Falcons',
  'Orbit',
  'Storm',
  'Waves',
  'Kings',
  'Hawks',
  'Aces',
].map((name, i) => ({
  _id: i + 1,
  name,
  players: ['P' + (2 * i + 1), 'P' + (2 * i + 2)],
  group: i < 4 ? 'A' : 'B',
}));
const fixture = (teamA, teamB, stage, matchIndex) => ({
  _id: matchIndex + 1,
  matchIndex,
  stage,
  category: 'Doubles',
  teamA,
  teamB,
  currentGameIndex: 0,
  status: 'Scheduled',
  games: [],
});
function start() {
  const all = [];
  for (const a of teams)
    for (const b of teams)
      if (a.group === b.group && a._id < b._id)
        all.push(fixture(a, b, 'Group', all.length));
  return all;
}
function table(matches, group) {
  const done = matches.filter(
    (m) => m.stage === 'Group' && m.winner && m.teamA.group === group,
  );
  const rows = teams
    .filter((x) => x.group === group)
    .map((team) => {
      let points = 0,
        pointsFor = 0,
        pointDifference = 0;
      for (const m of done) {
        const a = m.teamA === team;
        if (!a && m.teamB !== team) continue;
        if (m.winner === team) points += 2;
        const { scoreA, scoreB } = m.games[0];
        pointsFor += a ? scoreA : scoreB;
        pointDifference += a ? scoreA - scoreB : scoreB - scoreA;
      }
      return { team, teamId: team._id, points, pointsFor, pointDifference };
    });
  return rank(
    rows,
    done.map((m) => ({
      teamA: m.teamA._id,
      teamB: m.teamB._id,
      winner: m.winner._id,
    })),
    'Head-to-head',
  );
}
export default function Demo() {
  const [matches, set] = useState(start),
    [active, open] = useState();
  const next = matches.find((m) => !m.winner);
  function save(m) {
    const all = matches.map((x) => (x === next ? m : x));
    if (all.every((x) => x.winner)) {
      if (all.length === 12) {
        const a = table(all, 'A'),
          b = table(all, 'B');
        all.push(
          fixture(a[0].team, b[1].team, 'Semifinal', 12),
          fixture(b[0].team, a[1].team, 'Semifinal', 13),
        );
      } else if (all.length === 14)
        all.push(fixture(all[12].winner, all[13].winner, 'Final', 14));
    }
    set(all);
  }
  return (
    <section className="ds directory">
      <small>DEMO · Practice only · Resets on refresh</small>
      <h2>
        {next
          ? 'Match ' + next._id + ' of 15'
          : 'Champion · ' + matches[14].winner.name}
      </h2>
      <div className="row">
        {next && (
          <>
            <button className="action" onClick={() => open(next)}>
              Score match
            </button>
            <button
              onClick={() =>
                save({
                  ...next,
                  winner: next.teamA,
                  status: 'Completed',
                  games: [{ scoreA: 11, scoreB: 8 }],
                })
              }
            >
              Simulate 11–8
            </button>
          </>
        )}
        <button onClick={() => set(start())}>Reset demo</button>
      </div>
      {next && <Board match={next} practice />}
      <div className="cards">
        {['A', 'B'].map((g) => (
          <div className="panel" key={g}>
            <small>GROUP {g} · TOP TWO ADVANCE</small>
            {table(matches, g).map((r, i) => (
              <p key={r.teamId}>
                {i + 1}. {r.team.name} · {r.points} pts · Diff{' '}
                {r.pointDifference}
              </p>
            ))}
          </div>
        ))}
      </div>
      {matches.length > 12 && (
        <div style={{ overflow: 'auto' }}>
          <BracketView matches={matches} />
        </div>
      )}
      {active && (
        <MatchScoreModal
          practice
          tournament={settings}
          match={active}
          onClose={() => open(null)}
          onSubmit={save}
        />
      )}
    </section>
  );
}

import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { result, rank, rally } from './rules.js';
import tournaments from './routes/tournament.js';
import matches from './routes/match.js';
import Tournament from './models/Tournament.js';
import User from './models/User.js';
const g = (scoreA, scoreB) => ({ scoreA, scoreB });
import { readFileSync } from 'node:fs';
test('client and server use identical rules', () =>
  assert.equal(
    readFileSync(new URL('./rules.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../frontend/src/rules.js', import.meta.url), 'utf8'),
  ));
test('game boundaries and service', () => {
  const win = g(11, 8);
  for (const bad of [
    g(11, 10),
    g(-1, 11),
    g(2.5, 11),
    g(12, 9),
    g(11, 11),
    g('11', 8),
    null,
  ])
    assert.throws(() => result([bad], { numberOfSets: 1 }, true));
  assert.equal(
    result([g(12, 10), g(0, 0)], { numberOfSets: 1 }, true).winner,
    'A',
  );
  assert.equal(
    result(
      [g(15, 14)],
      { numberOfSets: 1, winningPoints: 15, minimumLead: 1 },
      true,
    ).winner,
    'A',
  );
  assert.throws(() => result([win, win], { numberOfSets: 1 }, true));
  assert.equal(result([win, win], {}, true).winner, 'A');
  assert.throws(() => result([win, win], { numberOfSets: 5 }, true));
  assert.equal(result([win, win, win], { numberOfSets: 5 }, true).winner, 'A');
  for (const category of ['Singles', 'Doubles']) {
    const m = {
      category,
      games: [],
      teamA: { players: ['a', 'b'] },
      teamB: { players: ['c', 'd'] },
    };
    assert.equal(rally(m, {}, 'B').games[0].scoreB, 0);
    assert.equal(rally(m, { rallyScoring: true }, 'B').games[0].scoreB, 1);
  }
});
test('tie priority and circular mini-table', () => {
  const rows = ['a', 'b', 'c'].map((teamId, i) => ({
    teamId,
    points: 2,
    pointsFor: 9 - i,
    pointDifference: i,
  }));
  const games = rows.map(({ teamId }, i) => ({
    teamA: teamId,
    teamB: rows[(i + 1) % 3].teamId,
    winner: teamId,
  }));
  for (const rule of ['Head-to-head', 'Point-differential', 'Points-for'])
    assert.equal(
      rank([...rows], games, rule)[0].teamId,
      rule === 'Points-for' ? 'a' : 'c',
    );
  assert.equal(rank(rows.slice(0, 2), games, 'Head-to-head')[0].teamId, 'a');
});
test('isolated organizer, editor, spectator and player flows', async (t) => {
  process.env.JWT_SECRET = randomUUID();
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.getUri());
  const app = express()
    .use(express.json())
    .use('/t', tournaments)
    .use('/m', matches);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const users = await User.insertMany(
    ['Admin', 'Editor', 'Viewer', 'Player', 'Player', 'Player', 'Editor'].map(
      (role, i) => ({
        role,
        username: 'tester' + i,
        email: i + '@example.invalid',
        mobileNumber: String(9100000000 + i),
        password: randomUUID(),
        isVerified: true,
      }),
    ),
  );
  const call = async (path, body, i = 0, method = body ? 'POST' : 'GET') => {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(i < 0
          ? {}
          : {
              Authorization:
                'Bearer ' +
                jwt.sign({ id: users[i].id }, process.env.JWT_SECRET),
            }),
      },
      body: JSON.stringify(body),
    });
    const data = await r.text();
    return {
      code: r.status,
      data:
        data.startsWith('{') || data.startsWith('[') ? JSON.parse(data) : data,
    };
  };
  const ok = async (...args) => {
    const r = await call(...args);
    assert.ok(r.code < 300, JSON.stringify(r.data).slice(0, 250));
    return r.data;
  };
  const categories = ['Doubles', 'Singles'];
  const event = await Tournament.create({
    name: 'Cup',
    creator: users[0]._id,
    categories,
    categoryStatus: categories.map((category) => ({ category })),
    categorySettings: categories.map((category, i) => ({
      category,
      numGroups: i ? 1 : 2,
      teamsPerGroup: i ? 2 : 4,
      topQualifiersPerGroup: 2,
    })),
    numberOfSets: 1,
    editors: [
      {
        user: users[1]._id,
        accessType: 'Category Editor',
        assignedCategory: 'Doubles',
      },
      { user: users[6]._id, expiryDate: new Date(1) },
    ],
    adminEmail: 'private@example.invalid',
  });
  const url = '/t/' + event.id,
    entries = url + '/entries',
    category = 'Singles';
  await ok(entries, { category, action: 'open' });
  const request = (i) => ({ category, action: 'request', players: ['P' + i] });
  for (const i of [3, 4, 5]) await ok(entries, request(i), i);
  assert.equal((await call(entries, request(3), 3)).code, 409);
  const pending = (await ok(url)).tournament.entries;
  const approve = (i) => ({
    category,
    action: 'Approved',
    entryId: pending[i]._id,
  });
  await ok(entries, approve(0));
  const race = await Promise.all([1, 2].map((i) => call(entries, approve(i))));
  assert.deepEqual(race.map((x) => x.code).sort(), [200, 409]);
  const names = (await ok(url)).tournament.entries
    .filter((x) => x.status === 'Approved')
    .map((x) => x.players[0]);
  await ok(url + '/setup-teams', {
    categoryGroupsData: [
      {
        category,
        groups: [{ groupName: 'S', teams: names.map((name) => ({ name })) }],
      },
      {
        category: 'Doubles',
        groups: ['A', 'B'].map((groupName) => ({
          groupName,
          teams: [1, 2, 3, 4].map((i) => ({
            name: groupName + i,
            players: [groupName + i + 'a', groupName + i + 'b'],
          })),
        })),
      },
    ],
  });
  const pub = await ok(url, undefined, -1);
  assert.doesNotMatch(
    JSON.stringify(pub),
    /adminEmail|editors|entries|pointHistory|@example/,
  );
  const doubles = pub.matches
    .filter((m) => m.category === 'Doubles')
    .sort(
      (a, b) =>
        String(a.groupId).localeCompare(String(b.groupId)) ||
        a.matchIndex - b.matchIndex,
    );
  assert.equal(doubles.length, 12);
  const path = (m) => '/m/' + m._id;
  const point = path(doubles[0]) + '/save-point';
  for (const i of [2, 3, 6])
    assert.equal((await call(point, { __v: 0, side: 'A' }, i)).code, 403);
  assert.equal(
    (
      await call(
        path(pub.matches.find((m) => m.category === 'Singles')) + '/save-point',
        { __v: 0, side: 'B' },
        1,
      )
    ).code,
    403,
  );
  const concurrent = await Promise.all(
    [0, 1].map((i) => call(point, { __v: 0, side: 'A' }, i)),
  );
  assert.deepEqual(concurrent.map((r) => r.code).sort(), [200, 409]);
  const first = await ok(path(doubles[0]));
  await ok(point, { __v: first.__v, side: 'B' }, 1);
  const delta = await ok(url + '/revision?since=2', undefined, -1);
  const second = await ok(path(doubles[0]));
  const patch = await ok(
    url + '/revision?since=' + (delta.revision - 1),
    undefined,
    -1,
  );
  assert.equal(patch.point.__v, second.__v);
  assert.deepEqual(patch.point.games, second.games);
  assert.equal(patch.point.pointHistory, undefined);
  await ok(path(second) + '/undo-point', { __v: second.__v }, 1);
  const back = await ok(path(second));
  for (const k of [
    'currentServerName',
    'currentReceiverName',
    'serverSide',
    'receiverSide',
    'currentGameIndex',
    'servingTeam',
    'serverNumber',
    'games',
  ])
    assert.deepEqual(back[k], first[k]);

  if (process.env.COURT_BROWSER_TEST) {
    const { watch } = await import('./watch.mjs');
    await watch({
      server,
      event,
      match: doubles[0],
      token: jwt.sign({ id: users[0].id }, process.env.JWT_SECRET),
      user: { _id: users[0].id, role: 'Admin' },
    });
  }
  const slot = {
    scheduledTime: '2028-01-01T12:00:00Z',
    courtNumber: '1',
    status: 'Scheduled',
    __v: 0,
  };
  await ok(path(doubles[1]), slot, 0, 'PUT');
  assert.match(
    (await call(path(doubles[2]), slot, 0, 'PUT')).data.message,
    /Court/,
  );
  assert.match(
    (await call(path(doubles[2]), { ...slot, courtNumber: '2' }, 0, 'PUT')).data
      .message,
    /Player/,
  );
  for (const cat of ['Doubles', 'Singles']) {
    let count = 0;
    for (const stage of ['Group', 'Semifinal', 'Final']) {
      for (const m of (await ok(url)).matches.filter(
        (x) => x.category === cat && x.stage === stage,
      )) {
        const body = { __v: m.__v, games: [g(11, 8)] };
        await ok(path(m) + '/score', body);
        await ok(path(m) + '/score', body);
        count++;
      }
    }
    const state = await ok(url);
    assert.equal(count, cat === 'Doubles' ? 15 : 2);
    assert.equal(
      state.matches.filter(
        (x) => x.category === cat && x.stage === 'Final' && x.winner,
      ).length,
      1,
    );
    assert.equal(state.tournament.status === 'Completed', cat === 'Singles');
  }
});

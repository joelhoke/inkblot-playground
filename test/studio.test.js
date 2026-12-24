import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, sample, readStudy, History } from '../src/core/study.js'
import {
  W,
  H,
  AREA,
  VOLUME,
  deposits,
  halfIndex,
  fullIndex,
  inks,
  normalizeHex,
} from '../src/core/paper.js'
import { apply, emptySheet, Replay, regions } from '../src/core/sheet.js'
import { compose, render, sheen } from '../src/core/render.js'

const drop = (x = 449, y = 350, ink = 0, t = 0) => ({ kind: 'drop', seed: 33, x, y, ink, t, path: [] })
const fold = (t = 1, pressure = 0, rub = []) => ({ kind: 'fold', seed: 1519, pressure, t, rub })
const dry = (t) => ({ kind: 'dry', t })
const run = (...ops) => ops.reduce(apply, emptySheet())
function bytesEqual(a, b) {
  assert.equal(a.byteLength, b.byteLength)
  assert.ok(
    Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(
      Buffer.from(b.buffer, b.byteOffset, b.byteLength),
    ),
  )
}

test('custom inks accept short and long hex codes with an optional hash', () => {
  assert.equal(normalizeHex('  #aB1  '), '#aabb11')
  assert.equal(normalizeHex('FFF'), '#ffffff')
  assert.equal(normalizeHex('01Ab3D'), '#01ab3d')
  assert.equal(normalizeHex('#000000'), '#000000')
  for (const value of [null, 123, '', '#', '#zz1', 'red', '#ABCD', '11223', '#abcdef80', '0x123456'])
    assert.equal(normalizeHex(value), null)
})

test('each custom drop keeps its pigment through folding, reopening, and Undo', () => {
  const history = new History(fresh(), () => 0)
  history.commit(drop(280, 170, '#ff0088'))
  history.commit(drop(400, 640, '#00ff44', 1))
  const before = compose(new Replay().restore(history.snapshot()), 0)
  const top = 4 * (170 * W + 280),
    bottom = 4 * (640 * W + 400)
  assert.ok(before.ink[top] > before.ink[top + 2] && before.ink[top + 1] === 0)
  assert.ok(before.ink[bottom + 1] > before.ink[bottom + 2] && before.ink[bottom] === 0)
  history.commit(fold(2))
  const saved = history.snapshot()
  const reopened = new History(readStudy(JSON.stringify(saved)), () => 0)
  assert.deepEqual(reopened.snapshot(), saved)
  const replay = new Replay()
  bytesEqual(compose(replay.restore(reopened.snapshot()), 0).ink, compose(run(...saved.actions), 0).ink)
  reopened.undo()
  bytesEqual(compose(replay.restore(reopened.snapshot()), 0).ink, before.ink)
})

test('a custom code matching a preset renders identically in every palette method', () => {
  const preset = run(drop(410, 380, 4), fold())
  const custom = run(drop(410, 380, inks[4][1]), fold())
  for (const index of [0, 1, 2, 5, 7, 8])
    bytesEqual(compose(custom, index).ink, compose(preset, index).ink)
})

test('tap and swipe share a finite dose, with distinct landing times', () => {
  const d = drop()
  const marks = deposits(d)
  const trail = deposits({
    ...d,
    path: [
      [610, 345, 0.4],
      [1140, 340, 0.98],
    ],
  })
  assert.ok(marks.length > 6 && marks[0].r > 25)
  assert.ok(marks.slice(1).every((m) => m.r < marks[0].r))
  for (const set of [marks, trail]) {
    const amount = set.reduce((n, m) => n + m.r * m.r * (m.thread ? Math.min(1, 1.45 / m.r) : 1), 0)
    assert.ok(Math.abs(amount - VOLUME) < 1e-5)
  }
  assert.ok(trail.length > 60)
  assert.ok(trail.every((p) => p.x < 1090))
  assert.ok(trail.at(-1).r < trail[0].r)
  assert.ok(trail.at(-1).t > trail[0].t)
  assert.deepEqual(deposits(d), marks)
  assert.notDeepEqual(deposits({ ...d, seed: 102 }), marks)
})

test('sheet coordinates and crease mirror are bijective up to reflection', () => {
  for (let y = 0; y < H; y += 7)
    for (let x = 600; x < W; x++) {
      const i = halfIndex(x, y)
      assert.equal(i, halfIndex(W - 1 - x, y))
      assert.equal(fullIndex(i), y * W + x)
    }
})

test('thin splashes lose moisture early, pooled ink stays wet and stacking extends it', () => {
  const plain = run(drop()),
    pooled = run(drop(), drop(449, 350, 3, 10))
  const marks = plain.groups[0].marks
  assert.ok(marks[0].life > 310 && marks[0].life <= 380)
  assert.ok(marks.some((m) => m.life <= 55))
  assert.ok(pooled.deadline > plain.deadline + 10)
  const print = apply(plain, fold())
  const plate = print.layers.find((l) => l.folded)
  assert.ok(print.deadline <= 181 && print.deadline > 100)
  assert.ok(plate.until.some((n) => n < 70) && plate.until.some((n) => n > 135))
  const partly = apply(plain, fold(250))
  assert.ok(partly.deadline - 250 < print.deadline)
  assert.ok(partly.layers.some((l) => !l.folded))
})

test('only wet ink crosses the fold, including on top of a dry mark', () => {
  const first = drop(183, 195, 1)
  for (const fixed of [run(first, dry(0.2)), run(first)]) {
    const t = fixed.deadline > 0 ? 500 : 2
    const folded = apply(fixed, fold(t))
    assert.equal(folded, fixed)
    const result = apply(apply(fixed, drop(443, 445, 0, t)), fold(t + 0.1))
    assert.equal(result.layers.filter((l) => l.folded && l.ink === 1).length, 0)
    assert.ok(result.layers.some((l) => l.folded && l.ink === 0))
    const red = result.layers.find((l) => !l.folded && l.ink === 1)
    assert.ok(red.indices.every((i) => i % W < 600))
    bytesEqual(red.amount, fixed.groups[0]?.layer.amount ?? fixed.layers[0].amount)
  }
})

test('drying removes sheen without changing shapes, even before the first fold', () => {
  const wet = run(drop()),
    locked = apply(wet, dry(1))
  const a = compose(wet, 0),
    b = compose(locked, 0)
  bytesEqual(a.ink, b.ink)
  assert.equal(locked.deadline, 0)
  assert.ok(sheen(a, 1).some((v) => v !== 0))
  assert.ok(sheen(b, 1).every((v) => v === 0))
  assert.ok(sheen(a, 420).every((v) => v === 0))
})

test('longer pressure increases the footprint, and local rubbing has a local effect', () => {
  const base = run(drop(501, 170), drop(435, 622, 2, 0.2))
  const tap = apply(base, fold()),
    hold = apply(base, fold(1, 1))
  const rub = apply(base, fold(1, 0, [[501, 170, 1]]))
  assert.ok(hold.layers[0].len > tap.layers[0].len)
  assert.ok(rub.layers[0].len > tap.layers[0].len)
  bytesEqual(rub.layers[1].indices, tap.layers[1].indices)
  bytesEqual(rub.layers[1].amount, tap.layers[1].amount)
})

test('a fresh drop in a damp patch produces a stronger bloom than on the same dry print', () => {
  const prior = run(drop(), fold())
  const more = drop(449, 350, 1, 11)
  const press = fold(12)
  const a = apply(apply(prior, more), press)
  const b = apply(apply(apply(prior, dry(9)), more), press)
  const added = (p) => p.layers.find((l) => l.folded && l.ink === 1)
  assert.ok(added(a).len > added(b).len)
  assert.notEqual(a.layers[0], prior.layers[0])
  bytesEqual(b.layers[0].amount, prior.layers[0].amount)
})

test('undo restores moisture and an immediate matching fold recovers every pixel', () => {
  let now = 100
  const history = new History(fresh(), () => now)
  history.commit(drop())
  now += 80
  history.commit(fold(80))
  const saved = history.snapshot()
  const a = compose(new Replay().restore(saved), 0)
  now += 97
  history.undo()
  assert.equal(history.now(), 80)
  now += 0.35
  history.commit({ ...fold(80.35), seed: 361 })
  const b = compose(new Replay().restore(history.snapshot()), 0)
  bytesEqual(a.ink, b.ink)
  bytesEqual(a.end, b.end)
  history.undo()
  now += 51
  history.commit(fold(history.now()))
  assert.equal(history.study.actions.at(-1).t, 131)
  const later = compose(new Replay().restore(history.snapshot()), 0)
  assert.ok(later.ink.some((v, i) => a.ink[i] !== v))
  history.commit(dry(132))
  now += 61
  history.undo()
  assert.equal(history.now(), 132)
})

test('a new device restores the full history, palette and paper clock including a drag and rub', () => {
  const doc = sample()
  doc.actions.push({
    ...drop(505, 460, 3, 22),
    path: [
      [480, 440, 0.1],
      [255, 312, 0.46],
    ],
  })
  doc.actions.push(
    fold(28, 0.31, [
      [233, 299, 0.74],
      [248, 273, 0.5],
    ]),
  )
  doc.palette = 3
  doc.time = 42.5
  const archive = JSON.stringify(doc)
  const reopened = new History(readStudy(archive), () => 1e6)
  assert.equal(reopened.now(), 42.5)
  const live = new Replay(),
    replay = new Replay()
  while (true) {
    const a = live.restore(doc),
      b = replay.restore(reopened.snapshot())
    assert.equal(a.deadline, b.deadline)
    const first = compose(a, doc.palette),
      second = compose(b, reopened.study.palette)
    bytesEqual(first.ink, second.ink)
    bytesEqual(first.end, second.end)
    if (!doc.actions.length) break
    const step = doc.actions.pop()
    assert.equal(reopened.undo().t, step.t)
    assert.equal(reopened.now(), step.t)
  }
})

test('palette methods preserve boundaries and keep matching islands paired', () => {
  const doc = sample(),
    sheet = new Replay().restore(doc)
  const orig = compose(sheet, 0)
  for (const index of [1, 2, 5, 7, 0]) {
    const variant = compose(sheet, index)
    bytesEqual(variant.end, orig.end)
    for (let k = 0; k < variant.ink.length; k += 4) {
      if (variant.ink[k + 3] !== orig.ink[k + 3]) assert.fail('opacity changed')
      if (index === 1 && variant.ink[k] !== variant.ink[k + 2]) assert.fail('monochrome has a hue')
    }
    if (index === 0) bytesEqual(orig.ink, variant.ink)
    else assert.ok(orig.ink.some((v, i) => v !== variant.ink[i]))
  }
  const mask = new Float32Array(AREA)
  mask[2] = mask[3] = mask[W - 3] = mask[500] = 1
  const labels = regions(mask)
  assert.equal(labels[halfIndex(2, 0)], labels[halfIndex(W - 3, 0)])
  assert.notEqual(labels[halfIndex(2, 0)], labels[halfIndex(500, 0)])
})

test('export has the expected dimensions and leaves the source untouched', () => {
  const s = compose(run(drop(), fold()), 0)
  const before = render(s)
  const large = render(s, 3, 4)
  assert.equal(large.byteLength, W * 3 * H * 3 * 4)
  bytesEqual(render(s), before)
})

test('reject corrupted or incompatible projects before replacing a sheet', () => {
  for (const change of [
    { version: 4 },
    { time: -2 },
    { palette: 42 },
    { actions: [{ kind: 'oops' }] },
    { actions: [{ ...drop(), x: 2001 }] },
    ...[8, -1, null, {}, 'orange', '#ff0000ff', '#abC12g'].map((ink) => ({
      actions: [{ ...drop(), ink }],
    })),
    {
      actions: [
        {
          ...drop(),
          path: [
            [10, 10, 22],
            [1, 1, 0],
          ],
        },
      ],
    },
    { actions: [fold(0.2, 5)] },
    { actions: [fold(3, 1, [[400, 30, -1]])] },
  ])
    assert.throws(() => readStudy(JSON.stringify({ ...sample(), ...change })))
  assert.throws(() => readStudy('abc'))
})

test('a nearly dry pool fades continuously to zero transfer', () => {
  const pool = run(drop())
  const total = (t) =>
    apply(pool, fold(t))
      .layers.filter((p) => p.folded)
      .reduce((sum, p) => sum + p.amount.reduce((a, b) => a + b, 0), 0)
  const wet = total(0)
  assert.ok(total(pool.deadline - 0.05) < wet * 0.001)
  assert.ok(total(pool.deadline - 20) > wet * 0.01)
  assert.equal(total(pool.deadline), 0)
})

test('a long history can branch after Undo without reusing a stale rendering', () => {
  const doc = fresh()
  const replay = new Replay()
  for (let j = 0; j < 27; j++) doc.actions.push(drop(160 + j * 18, 150 + j * 12, j % 8, j * 4))
  replay.restore(doc)
  doc.actions.length = 16
  doc.actions.push(drop(447, 332, 2, 64))
  const actual = replay.restore(doc)
  assert.equal(actual.groups.length, 17)
  for (let n = 16; n > 9; n--) {
    doc.actions.length = n
    const restored = replay.restore(doc)
    const independent = new Replay().restore(doc)
    assert.equal(restored.deadline, independent.deadline)
    bytesEqual(restoreInk(restored), restoreInk(independent))
  }
  function restoreInk(s) {
    return s.groups.at(-1).layer.amount
  }
})

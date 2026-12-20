const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const ctx = vm.createContext({});
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "../src/native-geometry.js"), "utf8"),
  ctx,
);
const G = ctx.NativeGeometry;
test("gallery native camera centres a 240×360 exhibit and culls side walls", () => {
  const p = G.gallery.project(0, 390, 713);
  assert.equal(p[0][0], 75);
  assert.equal(p[1][0], 315);
  assert.equal(p[0][1], 182.5);
  assert.equal(p[2][1], 542.5);
  assert.equal(G.gallery.project(90, 390, 713), null);
  assert.equal(G.gallery.project(-90, 390, 713), null);
  assert.equal(G.gallery.light(90, true), 0.42);
  assert.equal(G.gallery.light(90, false), 0);
  assert.equal(G.gallery.light(-90, false), 0.42);
});
test("gallery overscroll remains below twelve degrees and reverses without a jump", () => {
  for (const n of [1, 2, 30])
    for (const yaw of [-10000, -50, -1, 0, 90, 10000]) {
      const d = G.gallery.damp(yaw, n);
      assert.ok(d > -12 && d < G.gallery.max(n) + 12);
      assert.ok(Math.abs(G.gallery.undamp(d, n) - yaw) < 1e-6);
    }
  assert.equal(G.gallery.release(-5, 0, 4), 0);
  assert.equal(G.gallery.release(280, 0, 4), 3);
  assert.equal(G.gallery.release(40, -600, 4), 1);
  assert.equal(G.gallery.release(50, 600, 4), 0);
});
test("projective CSS transform maps the four corners onto the native camera", () => {
  const p = G.gallery.project(30, 390, 713),
    m = G.homography(p, 240, 360).slice(9, -1).split(",").map(Number);
  [
    [0, 0],
    [240, 0],
    [240, 360],
    [0, 360],
  ].forEach(([x, y], i) => {
    const w = m[3] * x + m[7] * y + m[15];
    assert.ok(Math.abs((m[0] * x + m[4] * y + m[12]) / w - p[i][0]) < 1e-7);
    assert.ok(Math.abs((m[1] * x + m[5] * y + m[13]) / w - p[i][1]) < 1e-7);
  });
});
test("hemisphere bands stay between 30° and 70° with nonoverlapping drifting caps", () => {
  for (const count of [7, 8, 100]) {
    const field = new G.Field(count),
      initial = JSON.stringify(field.bodies);
    for (let frame = 0; frame < 600; frame++) field.advance(0.2, () => true);
    assert.notEqual(JSON.stringify(field.bodies), initial);
    for (const b of field.bodies) {
      assert.ok(b.elevation - b.radius >= 30);
      assert.ok(b.elevation + b.radius <= 70);
    }
    for (let i = 0; i < count; i++)
      for (let j = 0; j < i; j++) {
        const a = field.bodies[i],
          b = field.bodies[j];
        const distance =
          (Math.acos(
            Math.min(
              1,
              G.dot(
                G.direction(a.azimuth, a.elevation),
                G.direction(b.azimuth, b.elevation),
              ),
            ),
          ) *
            180) /
          Math.PI;
        assert.ok(distance >= (a.radius + b.radius) * 1.06 - 1e-8);
      }
  }
  const field = new G.Field(7),
    before = JSON.stringify(field.bodies);
  field.advance(0.2, () => false);
  assert.equal(JSON.stringify(field.bodies), before);
});
test("native constellation catalogue preserves all 100 seven-point patterns", () => {
  const web = fs.readFileSync(
    path.join(__dirname, "../src/constellations.json"),
    "utf8",
  );
  // Golden SHA-256 of the APK's constellations.json; standalone source ZIP can run this too.
  assert.equal(require('node:crypto').createHash('sha256').update(web).digest('hex'), '4405b8650f7901946499104d946dcd9041e3d56235a5bebce6707ddbc881169b');
  const patterns = JSON.parse(web);
  assert.equal(patterns.length, 100);
  patterns.forEach((p) => {
    assert.equal(p.points.length, 7);
    p.lines.forEach(([a, b]) => assert.ok(a >= 0 && a < 7 && b >= 0 && b < 7));
  });
});
test("shelf search normalizes punctuation and ranks exact, phrase and ordered characters", () => {
  assert.ok(
    G.score("山间来信", "山间来信") > G.score("《山间来信》续", "山间来信"),
  );
  assert.ok(G.score("山间来信", "山 信") > G.score("山间来信", "山信"));
  assert.equal(G.score("山间来信", "来山"), null);
  assert.equal(G.score("ＡＢＣ", "abc"), 1000);
});

// arena.js
var R = window.dawnPhysics;
var ready = R.init();
var times = (length, make) => Array.from({ length }, (_, i) => make(i));
var limit = (x, a, b) => Math.max(a, Math.min(b, x));
var choose = (a) => a[Math.floor(Math.random() * a.length)];
var norm = Math.hypot;
var range = (a, b) => norm(a.x - b.x, a.z - b.z);
var Session = class {
  constructor(n) {
    this.n = n;
    this.d = { elapsed: 0, players: n, scores: times(n, () => 0), message: "", cue: 0, result: "" };
  }
  emit(message) {
    this.d.message = message;
    this.d.cue++;
  }
  read() {
    return this.d;
  }
  input(i, cmd) {
    if (!this.d.result && i >= 0 && i < this.n && Array.isArray(cmd) && cmd.length <= 4 && cmd.every(Number.isFinite)) this.play(i, ...cmd);
  }
  step() {
    if (!this.d.result) {
      this.d.elapsed += 1 / 60;
      this.update();
    }
  }
};
var Lift = class {
  constructor() {
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.numSolverIterations = 12;
    this.list = [];
    this.place([0, -0.35, 0], true);
    this.state = { floor: 0, broken: false, clamp: false, drop: false, arm: [0, 3, 0], wind: 0, shapes: [], center: [0, 0], energy: 1, stable: 0, exhausted: false, forecast: [0, 0], chain: 0, exact: false };
    this.phase = -1.4;
    this.clock = 0;
  }
  place([x, y, z], fixed = false) {
    let body = this.world.createRigidBody((fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(x, y, z));
    this.world.createCollider(R.ColliderDesc.cuboid(1.35, 0.35, 1.35).setDensity(2).setFriction(0.76).setRestitution(0.035), body);
    this.list.push(body);
    return body;
  }
  control(code, value) {
    let a = this.state;
    if (a.drop || a.broken) return;
    if (code === 0) {
      if (!value) a.exhausted = false;
      a.clamp = !!value && !a.exhausted && a.energy > 0;
    }
    if (code === 1) {
      let b = this.place(a.arm);
      b.setLinvel({ x: 0.29 * a.wind, y: 0, z: 0.1 * a.wind }, true);
      a.drop = true;
      a.clamp = false;
      a.exhausted = false;
      a.stable = 0;
      this.clock = 0;
    }
  }
  wind(t) {
    return (0.36 + Math.min(1.7, this.state.floor * 0.135)) * Math.cos(0.93 * t);
  }
  positionArm(p, t) {
    let a = this.state, dx = 2.38 * Math.sin(this.phase), angle = a.floor % 4 * Math.PI / 4;
    a.arm = [p.x + dx * Math.cos(angle), p.y + 3.14, p.z + dx * Math.sin(angle)];
    const duration = Math.sqrt(2 * (3.14 - 0.7) / 9.81), mass = 2 * 2.7 * 2.7 * 0.7;
    let push = 0;
    for (let k = 1; k <= duration * 60; k++) push += this.wind(t + k / 60) * (duration - (k - 0.5) / 60) / (60 * mass);
    a.forecast = [a.arm[0] + duration * 0.29 * a.wind + 5 * push, a.arm[2] + duration * 0.1 * a.wind + 1.8 * push];
  }
  run(t) {
    let a = this.state;
    if (a.broken) return;
    let b = this.list.at(-1);
    a.wind = this.wind(t);
    if (!a.drop) {
      let slow = a.clamp && a.energy > 0;
      a.energy = limit(a.energy + (slow ? -0.012 : a.exhausted ? 0 : 2e-3), 0, 1);
      if (slow && a.energy === 0) {
        a.exhausted = true;
        a.clamp = false;
      }
      this.phase += (slow ? 0.24 : 1) * (1.12 + Math.min(1.2, a.floor * 0.06)) / 60;
      this.positionArm(b.translation(), t);
    } else {
      this.clock++;
      b.addForce({ x: a.wind * 5, y: 0, z: a.wind * 1.8 }, true);
    }
    this.world.step();
    if (a.drop) b.resetForces(false);
    let mx = 0, mz = 0;
    a.shapes = this.list.map((r, j) => {
      let { x, y, z } = r.translation(), q = r.rotation();
      if (j && (y < j * 0.7 - 0.76 || norm(q.x, q.z) > 0.35)) a.broken = true;
      if (j) {
        mx += x;
        mz += z;
      }
      return [x, y, z, q.x, q.y, q.z, q.w];
    });
    a.center = [mx / Math.max(1, this.list.length - 1), mz / Math.max(1, this.list.length - 1)];
    if (a.drop && !a.broken) {
      let base = this.list[a.floor], v = b.linvel(), w = b.angvel(), p = b.translation(), q = base.translation();
      let touching = false;
      this.world.contactPair(b.collider(0), base.collider(0), (m) => {
        if (m.numSolverContacts() > 0) touching = true;
      });
      let calm = touching && norm(v.x, v.y, v.z) < 0.09 && norm(w.x, w.y, w.z) < 0.075 && Math.abs(p.y - q.y - 0.7) < 0.08;
      a.stable = calm ? a.stable + 1 : 0;
      if (a.stable >= 20) {
        a.exact = norm(p.x - q.x, p.z - q.z) < 0.14;
        a.chain = a.exact ? a.chain + 1 : 0;
        a.floor++;
        a.drop = false;
        this.phase = -1.4;
        a.energy = Math.min(1, a.energy + (a.exact ? 0.48 : 0.26));
        a.wind = this.wind(t);
        this.positionArm(p, t);
      }
    }
    if (a.drop && this.clock > 200) a.broken = true;
  }
};
var Port = class extends Session {
  constructor(n) {
    super(n);
    this.L = times(n, () => new Lift());
    this.d.sites = this.L.map((x) => x.state);
    this.L.forEach((x) => x.run(0));
  }
  play(i, ...a) {
    if (!this.d.outOfTime) this.L[i].control(...a);
  }
  update() {
    let d = this.d;
    if (this.n === 2 && d.elapsed >= 100 - 1e-8) d.outOfTime = true;
    this.L.forEach((l, i) => {
      l.run(d.elapsed);
      if (d.scores[i] !== l.state.floor) {
        d.scores[i] = l.state.floor;
        this.emit((this.n === 2 ? i + 1 + "P \xB7 " : "") + (l.state.exact ? "\uC815\uC911\uC559 \xD7 " + l.state.chain : l.state.floor + "\uCE35 \uC548\uCC29"));
      }
    });
    let [a, b] = d.scores;
    if (this.n === 1 && d.sites[0].broken) d.result = a + "\uCE35 \uC644\uC131";
    if (this.n === 2 && (d.outOfTime && d.sites.every((v) => !v.drop || v.broken) || d.sites.every((v) => v.broken) || d.sites.some((v, i) => v.broken && d.scores[1 - i] > v.floor))) d.result = a === b ? "\uBB34\uC2B9\uBD80" : (a > b ? "1P" : "2P") + " \uC2B9\uB9AC";
  }
  free() {
    this.L.forEach((x) => x.world.free());
  }
};
var Orchard = class extends Session {
  constructor(n) {
    super(n);
    Object.assign(this.d, { burrows: Array(12).fill(null), combo: 0, stun: Array(n).fill(0), boss: 6 * n, next: 0, phase: 0 });
    this.update();
  }
  play(i, j) {
    let d = this.d, m = d.burrows[j];
    if (d.stun[i] > d.elapsed) return;
    if (!m || d.elapsed - m.born < 0.058) {
      d.combo = 0;
      return;
    }
    d.strike = { slot: j, time: d.elapsed, type: m.type, by: i };
    if (m.type === 3) {
      d.stun[i] = d.elapsed + 0.68;
      d.combo = 0;
      this.emit("\uAC00\uC2DC \uBC29\uD328!");
    } else if (--m.life) {
      this.emit("\uD22C\uAD6C \uD30C\uC190");
      return;
    } else {
      d.scores[i] += [1, 4, 3, 0, 5][m.type] + Math.floor(++d.combo / 5);
      this.emit(d.combo + " \uC5F0\uC18D");
      if (m.type === 4 && !--d.boss) d.result = "\uB450\uB354\uC9C0 \uC655 \uACA9\uD30C";
    }
    d.burrows[j] = null;
  }
  update() {
    let d = this.d, t = d.elapsed;
    if (t > 30 && !d.phase) {
      d.phase = 1;
      d.next = 0;
      d.burrows.fill(null);
      this.emit("\uC655\uC774 \uB098\uD0C0\uB0AC\uB2E4!");
    }
    if (t > 44) d.result = "\uC218\uD655 \uC885\uB8CC";
    d.burrows.forEach((m, j) => {
      if (!m) return;
      if (t > m.leave) {
        if (m.type !== 3) d.combo = 0;
        d.burrows[j] = null;
      } else if (m.type === 1 && !m.moved && t - m.born > 0.52) {
        let k = m.dest;
        m.moved = true;
        if (!d.burrows[k]) {
          m.from = j;
          m.hop = t;
          d.burrows[k] = m;
          d.burrows[j] = null;
        }
      }
    });
    if (t < d.next) return;
    let slots = times(12, (x) => x).filter((j) => !d.burrows[j]);
    if (!slots.length) return;
    let type = d.phase ? 4 : choose([0, 0, 0, 1, 2, 3]);
    let slot = choose(slots);
    d.burrows[slot] = { dest: slot + (slot % 3 === 2 ? -1 : 1), born: t, leave: t + [1.48, 1.24, 1.9, 1, 0.99][type], type, life: type === 2 ? 2 : 1 };
    d.next = t + (d.phase ? 0.83 : 0.75 - t * 0.011) / this.n;
  }
};
function ground(x, z) {
  return 0.43 * Math.sin(0.52 * x) * Math.cos(z * 0.47) + 0.16 * Math.sin(z * 1.32);
}
var Colony = class extends Session {
  constructor(n) {
    super(n);
    this.id = 0;
    this.next = 0;
    this.sticks = times(n, () => [0, 0]);
    this.d.hunters = times(n, (i) => ({ x: i * 1.8, z: 1, heart: 7, inv: 0, power: 1, ready: 0, special: 0 }));
    this.pulse = 5;
    this.d.spores = [];
    this.d.herd = [];
    this.d.traces = [];
    this.d.bloom = [];
    this.update();
  }
  play(i, code, x = 0, z = 0) {
    let h = this.d.hunters[i], t = this.d.elapsed;
    if (!h.heart) return;
    if (code === 0) {
      let a = Math.max(1, norm(x, z));
      this.sticks[i] = [x / a, z / a];
    }
    if (code === 1 && t >= h.special) {
      h.special = t + 7;
      h.inv = t + 1.85;
      this.d.herd.forEach((b) => {
        if (range(b, h) < 5) {
          b.x = limit(h.x + (b.x - h.x) * 2, -11, 11);
          b.z = limit(h.z + (b.z - h.z) * 2, -11, 11);
        }
      });
      this.emit("\uBC29\uC5B4\uB9C9 \uBC1C\uB3D9");
    }
  }
  update() {
    let d = this.d, t = d.elapsed, H = d.hunters, live = H.filter((h) => h.heart);
    if (!live.length) {
      d.result = "\uAD70\uB2E8\uC5D0 \uD3EC\uC704\uB410\uC5B4\uC694";
      return;
    }
    if (t >= 75) {
      d.result = "\uC0C8\uBCBD\uAE4C\uC9C0 \uC0DD\uC874!";
      return;
    }
    if (t >= this.pulse) {
      this.pulse += 6;
      for (let h of live) d.spores.push({ x: h.x, z: h.z, hit: t + 1.65, r: 1.85 });
      this.emit("\uBD89\uC740 \uC6D0 \uBC16\uC73C\uB85C!");
    }
    if (t >= this.next) {
      let k = t > 24 ? choose([0, 1, 1, 2]) : choose([0, 0, 1]), a = Math.random() * 6.283;
      d.herd.push({ id: ++this.id, x: 11 * Math.cos(a), z: 11 * Math.sin(a), type: k, life: [2, 1, 7][k], yaw: 0 });
      this.next = t + Math.max(0.23, 0.84 - 8e-3 * t) / Math.sqrt(this.n);
    }
    d.traces = d.traces.filter((b) => b.stop > t);
    H.forEach((h, i) => {
      if (!h.heart) return;
      let [x, z] = this.sticks[i];
      h.walk = norm(x, z);
      if (h.walk > 0.05) h.yaw = Math.atan2(x, z);
      h.x = limit(h.x + x * 0.078, -8, 8);
      h.z = limit(h.z + z * 0.078, -8, 8);
      for (let p of d.spores) if (!p.spent && t >= p.hit && range(h, p) <= p.r && t >= h.inv) {
        h.heart--;
        h.inv = t + 1.25;
        this.emit("\uB3C5\uD3EC\uC790 \uD53C\uACA9");
        if (!h.heart) return;
      }
      for (let a of d.bloom) if (range(a, h) < 1.45 && !a.used && h.heart < 7) {
        a.used = true;
        h.heart = Math.min(7, h.heart + 1);
        this.emit("\uC774\uC2AC \uD68C\uBCF5");
      }
      if (t < h.ready) return;
      let target = d.herd.filter((b) => b.life && range(b, h) < 4.6 + 0.52 * h.power).sort((u, v) => range(u, h) - range(v, h));
      for (let b of target.slice(0, h.power >= 4 ? 2 : 1)) {
        h.ready = t + 0.42 - h.power * 0.043;
        d.traces.push({ x: h.x, z: h.z, u: b.x, v: b.z, stop: t + 0.125 });
        if (--b.life === 0) {
          let score = ++d.scores[i];
          if (score % 7 === 0 && h.power < 5) {
            h.power++;
            this.emit("\uBB34\uAE30 " + h.power + "\uB2E8\uACC4");
          }
          if (score % 5 === 0) d.bloom.push({ x: b.x, z: b.z, end: t + 8 });
        }
      }
    });
    if (this.n === 2) for (let i = 0; i < 2; i++) {
      let h = H[i], ally = H[1 - i];
      if (!h.heart) {
        h.rescue = ally.heart && range(h, ally) < 1.65 ? (h.rescue || 0) + 1 : 0;
        if (h.rescue >= 90) {
          h.heart = 3;
          h.rescue = 0;
          h.inv = t + 2;
          this.sticks[i] = [0, 0];
          this.emit("\uB3D9\uB8CC \uAD6C\uC870!");
        }
      }
    }
    d.spores = d.spores.filter((p) => {
      if (t >= p.hit) p.spent = true;
      return t < p.hit + 0.38;
    });
    live = H.filter((h) => h.heart);
    if (!live.length) {
      d.result = "\uC6D0\uC815 \uC885\uB8CC";
      return;
    }
    d.bloom = d.bloom.filter((a) => !a.used && a.end > t);
    for (let b of d.herd) {
      if (!b.life) continue;
      let a = live.reduce((p, q) => range(p, b) < range(q, b) ? p : q);
      b.yaw = Math.atan2(a.x - b.x, a.z - b.z) + (b.type === 1 ? 0.55 * Math.sin(t * 6) : 0);
      let r = ([1.34, 2.42, 1.23][b.type] + t * 0.018) / 60;
      b.x += Math.sin(b.yaw) * r;
      b.z += Math.cos(b.yaw) * r;
      if (range(a, b) < 0.74 && a.heart && a.inv < t) {
        a.heart--;
        b.life = 0;
        a.inv = t + 1.38;
        this.emit("\uD53C\uACA9");
      }
    }
    d.herd = d.herd.filter((b) => b.life);
  }
};
var islands = [];
for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) if (Math.abs(q + r) <= 4) islands.push({ q, r, x: (q + r / 2) * 1.16, z: r * 1.005 });
var near = islands.map((a) => islands.flatMap((b, i) => a !== b && range(a, b) < 1.19 ? [i] : []));
var Kingdom = class extends Session {
  constructor(n) {
    super(n);
    let d = this.d;
    d.scores = [1, 1];
    d.reserve = Array(Math.max(2, n)).fill(4);
    d.land = islands.map((_, i) => i === 0 ? 3 : i === 60 ? -3 : 0);
    this.next = 1.25;
  }
  legal(i, k) {
    let d = this.d, v = i % 2 ? -1 : 1;
    return Number.isInteger(k) && near[k] && near[k].some((j) => d.land[j] * v > 0) && d.land[k] * v < 3 && d.reserve[i] >= 1;
  }
  play(i, k) {
    if (!this.legal(i, k)) return;
    let d = this.d, v = i % 2 ? -1 : 1;
    d.reserve[i]--;
    d.land[k] += v;
    d.lastMove = { k, i, t: d.elapsed };
    this.emit(d.land[k] === 3 * v ? "\uAD81\uC804 \uAC74\uC124" : d.land[k] === 0 ? "\uBC29\uC5B4\uC120 \uB3CC\uD30C" : "\uAE43\uBC1C \uC804\uC9C4");
    d.scores = [1, -1].map((team) => d.land.filter((a) => a * team > 0).length);
  }
  update() {
    let d = this.d;
    d.reserve = d.reserve.map((e, i) => Math.min(5, e + (1 + d.land.filter((a) => a === (i % 2 ? -3 : 3)).length * 0.055) / 76));
    if (this.n === 1 && d.elapsed > this.next) {
      this.next += 1.36;
      let a = islands.map((_, i) => i).filter((k) => this.legal(1, k));
      let weigh = (k) => {
        let v = d.land[k], edge = near[k].filter((j) => d.land[j] > 0).length;
        return (v === 0 ? 4 : v === 1 ? 3.6 : v > 1 ? 1.1 : v === -2 ? 0.95 : 0.4) + edge * 0.43 + Math.random() * 1.45;
      };
      if (a.length) this.play(1, a.map((k) => [k, weigh(k)]).sort((u, v) => v[1] - u[1])[0][0]);
    }
    let [x, y] = d.scores;
    if (d.elapsed >= 72 || !x || !y) d.result = x === y ? "\uBB34\uC2B9\uBD80" : (x > y ? "\uCCAD" : "\uD64D") + "\uD300 \uC2B9\uB9AC";
  }
};

// studio.js
var { Engine, Scene, FreeCamera, Vector3, Color3, Color4, MeshBuilder, StandardMaterial, TransformNode, DynamicTexture, HemisphericLight, DirectionalLight, Quaternion, Mesh, VertexBuffer } = window.BABYLON;
var V = Vector3;
var Q = Quaternion;
var pi = Math.PI;
var turn = pi * 2;
var C = (hex) => Color3.FromHexString("#" + hex);
var board = document.querySelector("#world");
var gpu = new Engine(board, true, { preserveDrawingBuffer: false, stencil: false, powerPreference: "high-performance" });
var counter = 0;
var Set3 = class {
  constructor(clear) {
    let scene = this.scene = new Scene(gpu);
    scene.useRightHandedSystem = true;
    scene.clearColor = Color4.FromColor3(C(clear));
    scene.skipPointerMovePicking = true;
    this.eye = new FreeCamera("lens", new V(0, 12, 12), scene);
    this.eye.minZ = 0.04;
    this.eye.maxZ = 180;
    let dome = new HemisphericLight("sky", new V(0.2, 1, 0.1), scene);
    dome.groundColor = C("a5b8de");
    dome.intensity = 0.82;
    let sun = new DirectionalLight("sun", new V(0.45, -1, -0.65), scene);
    sun.diffuse = C("ffe6c4");
    sun.intensity = 0.76;
    this.colors = /* @__PURE__ */ new Map();
    this.tiles = /* @__PURE__ */ new Map();
    this.yaw = 0.04;
    this.pitch = 1;
    this.zoom = 1;
    this.seed = 3221;
  }
  rand() {
    this.seed = this.seed * 48271 % 2147483647;
    return this.seed / 2147483647;
  }
  group(x = 0, y = 0, z = 0, parent2 = null) {
    let a = new TransformNode("pivot", this.scene);
    a.parent = parent2;
    a.position.set(x, y, z);
    return a;
  }
  color(k) {
    if (typeof k !== "string") return k;
    if (!this.colors.has(k)) {
      let m = new StandardMaterial(k, this.scene);
      m.diffuseColor = C(k.slice(-6));
      m.specularColor = C("181719");
      if (k[0] === "!") {
        m.disableLighting = true;
        m.emissiveColor = m.diffuseColor;
      }
      this.colors.set(k, m);
    }
    return this.colors.get(k);
  }
  model(kind, p, k, x, y, z, w, h = w, d = w) {
    let detail = Math.max(w, h, d);
    let params = kind === "oval" ? { radius: 1, flat: false, subdivisions: detail < 0.11 ? 1 : detail < 0.7 || Math.min(w, h, d) < 0.15 ? 2 : 3 } : kind === "cube" ? { size: 1 } : kind === "sheet" ? { width: 1, height: 1 } : { diameter: 2, height: 1, tessellation: kind === "hex" ? 6 : 20, diameterTop: kind === "cap" ? 0.08 : 2 };
    let a = (kind === "oval" ? MeshBuilder.CreateIcoSphere : kind === "cube" ? MeshBuilder.CreateBox : kind === "sheet" ? MeshBuilder.CreateGround : MeshBuilder.CreateCylinder)("part", params, this.scene);
    a.parent = p;
    a.position.set(x, y, z);
    a.scaling.set(w, h, d);
    a.material = this.color(k);
    a.isPickable = false;
    return a;
  }
  oval(...a) {
    return this.model("oval", ...a);
  }
  box(...a) {
    return this.model("cube", ...a);
  }
  tube(...a) {
    return this.model("tube", ...a);
  }
  ring(p, k, x, y, z, r, thickness = 0.06) {
    let segments = r < 0.5 ? 20 : 40;
    let pathArray = [r - thickness * 0.5, r + thickness * 0.5].map((rad) => times(segments, (j) => {
      let theta = j * turn / segments;
      return new V(Math.cos(theta) * rad, 0, Math.sin(theta) * rad);
    }));
    let m = MeshBuilder.CreateRibbon("ring", { pathArray, closePath: true, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    m.position.set(x, y, z);
    m.parent = p;
    m.material = this.color(k);
    m.isPickable = false;
    return m;
  }
  flat(p, k, x, y, z, w, d) {
    return this.model("sheet", p, k, x, y, z, w, 1, d);
  }
  bake(p) {
    let groups = /* @__PURE__ */ new Map();
    for (let m of p.getChildMeshes(false)) {
      if (m.isPickable) continue;
      if (!groups.has(m.material)) groups.set(m.material, []);
      groups.get(m.material).push(m);
    }
    for (let a of groups.values()) if (a.length > 1) {
      let merged = Mesh.MergeMeshes(a, true, true);
      if (merged) {
        merged.setParent(p);
        merged.isPickable = false;
      }
    }
  }
  texture(key, w, h, fn) {
    if (this.tiles.has(key)) return this.tiles.get(key);
    let image = new DynamicTexture("art" + counter++, { width: w, height: h }, this.scene, true), c = image.getContext();
    let disc = (x, y, r, k, b = r, a = 0) => {
      c.beginPath();
      c.ellipse(x, y, r, b, a, 0, turn);
      c.fillStyle = k;
      c.fill();
    };
    fn(c, disc);
    image.update(true);
    image.anisotropicFilteringLevel = 8;
    let m = new StandardMaterial("printed", this.scene);
    m.disableLighting = true;
    m.emissiveTexture = image;
    m.backFaceCulling = false;
    m.specularColor = Color3.Black();
    this.tiles.set(key, m);
    return m;
  }
  fabric(k) {
    return this.texture(k, 768, 768, (c, draw) => {
      c.fillStyle = "#" + k;
      c.fillRect(0, 0, 768, 768);
      for (let i = 0; i < 38e3; i++) draw(this.rand() * 768, this.rand() * 768, 2.4, i % 2 ? "#ffffff12" : "#00000019", 0.8, i % 3);
    });
  }
  aim(x, y, z, span) {
    let a = this.eye, aspect = board.clientWidth / Math.max(board.clientHeight, 1), h = Math.max(span / aspect, span * 0.86) / this.zoom;
    a.mode = 1;
    a.orthoLeft = -h * aspect;
    a.orthoRight = h * aspect;
    a.orthoTop = h;
    a.orthoBottom = -h;
    a.position.set(x + Math.sin(this.yaw) * 22 * Math.cos(this.pitch), y + 22 * Math.sin(this.pitch), z + Math.cos(this.yaw) * 22 * Math.cos(this.pitch));
    a.setTarget(new V(x, y, z));
  }
  tag(m, id) {
    m.isPickable = true;
    m.metadata = { id };
    return m;
  }
  pick(x, y) {
    return this.scene.pick(x, y)?.pickedMesh?.metadata?.id;
  }
};

// cards.js
var months = ["\uC1A1\uD559", "\uB9E4\uD654", "\uBC9A\uAF43", "\uB4F1\uB098\uBB34", "\uB09C\uCD08", "\uBAA8\uB780", "\uC2F8\uB9AC", "\uACF5\uC0B0", "\uAD6D\uD654", "\uB2E8\uD48D", "\uC624\uB3D9", "\uBE44"];
var pack = months.flatMap((name2, j) => [0, 1, 2, 3].map((f) => ({ month: j + 1, name: name2, type: f === 0 ? [1, 3, 8, 11, 12].includes(j + 1) ? "\uAD11" : "\uC5F4" : f === 1 ? j === 7 || j === 11 ? "\uC5F4" : j === 10 ? "\uD53C" : "\uB760" : f === 2 && j === 11 ? "\uB760" : f === 3 && [8, 10, 11].includes(j) ? "\uC30D" : "\uD53C" })));
var same = (a, b) => pack[a].month === pack[b].month;
function evaluate(pile, g2 = 0) {
  const list = (k) => pile.filter((c) => pack[c].type === k), b = list("\uAD11"), tag = list("\uB760"), animal = list("\uC5F4"), pi2 = list("\uD53C").length + list("\uC30D").length * 2;
  let pts = Math.max(0, pi2 - 9) + Math.max(0, animal.length - 4) + Math.max(0, tag.length - 4);
  pts += b.length === 5 ? 15 : b.length === 4 ? 4 : b.length === 3 ? b.includes(44) ? 2 : 3 : 0;
  for (let trio of [[1, 2, 3], [4, 5, 7], [6, 9, 10]]) if (trio.every((m) => tag.some((k) => pack[k].month === m))) pts += 3;
  if ([2, 4, 8].every((m) => animal.some((k) => pack[k].month === m))) pts += 5;
  return { total: (pts + Math.min(g2, 2)) * 2 ** Math.max(0, g2 - 2), pi: pi2, animals: animal.length, ribbons: tag.length, lights: b.length };
}
var Night = class extends Session {
  constructor(n) {
    super(n);
    let d = this.d;
    do {
      this.stack = times(48, (x) => x);
      for (let k = 48; k > 1; k--) {
        let i = Math.floor(Math.random() * k);
        [this.stack[i], this.stack[k - 1]] = [this.stack[k - 1], this.stack[i]];
      }
      this.pockets = [this.stack.splice(0, 10), this.stack.splice(0, 10)];
      d.rug = this.stack.splice(0, 8);
    } while ([...this.pockets, d.rug].some((row) => row.some((k) => row.filter((i) => same(k, i)).length > 3)));
    Object.assign(d, { scores: [0, 0], who: 0, go: [0, 0], won: [[], []], motion: [], options: [], ask: false, up: [], summary: [evaluate([]), evaluate([])] });
    this.threshold = [7, 7];
    this.next = 0;
    this.serial = 0;
    this.pair = null;
  }
  read(i = 0) {
    return { ...this.d, palm: this.pockets[i], remain: this.stack.length, rival: this.pockets[1 - i].length };
  }
  nextSeat() {
    this.d.who ^= 1;
    this.next = this.d.elapsed + 1.35;
  }
  tally() {
    let d = this.d;
    d.summary = d.won.map((w, i) => evaluate(w, d.go[i]));
    d.scores = d.summary.map((e) => e.total);
  }
  win(i) {
    this.d.result = i + 1 + "P \uC2B9\uB9AC \xB7 " + this.d.scores[i] + "\uC810";
    this.d.ask = false;
  }
  play(i, op, v) {
    let d = this.d;
    if (i !== d.who) return;
    if (d.ask) {
      if (op === 1) this.win(i);
      else if (op === 2) {
        d.go[i]++;
        d.ask = false;
        this.tally();
        this.threshold[i] = d.scores[i] + 1;
        this.emit(d.go[i] + "\uACE0");
        this.nextSeat();
      }
      return;
    }
    if (d.options.length) {
      if (op !== 3 || !d.options.includes(v)) return;
      d.options = [];
      this.collect(v);
      return;
    }
    let row = this.pockets[i];
    if (op !== 0 || !row.includes(v)) return;
    row.splice(row.indexOf(v), 1);
    this.bonus = 0;
    this.caption = "";
    this.pair = null;
    this.show(v);
  }
  show(id) {
    let d = this.d;
    d.up.push(id);
    d.motion.push({ n: ++this.serial, id, who: d.who, flip: d.up.length > 1 });
    d.motion = d.motion.slice(-4);
    let a = d.rug.filter((k) => same(id, k));
    if (a.length === 2) {
      d.options = a;
      return;
    }
    this.collect(a[0]);
  }
  collect(target) {
    let d = this.d, id = d.up.at(-1), matches = d.rug.filter((x) => same(x, id));
    if (d.up.length === 1) {
      this.pair = matches.length === 3 ? matches : target == null ? [] : [target];
      d.rug = d.rug.filter((v) => !this.pair.includes(v));
      d.up.push(...this.pair);
      this.drawn = this.stack.pop();
      if (same(id, this.drawn)) {
        let k = this.drawn;
        d.motion.push({ n: ++this.serial, id: k, who: d.who, flip: true });
        d.motion = d.motion.slice(-4);
        if (matches.length === 1) {
          d.rug.push(...d.up, k);
          this.caption = "\uBED1!";
        } else {
          let all = [...d.up, k, ...d.rug.filter((x) => same(x, k))];
          d.rug = d.rug.filter((x) => !same(x, k));
          d.won[d.who].push(...all);
          this.caption = matches.length ? "\uB530\uB2E5!" : "\uCABD!";
          this.bonus++;
        }
        this.settle();
        return;
      }
      this.show(this.drawn);
      return;
    }
    let pocket = d.won[d.who];
    if (this.pair.length) pocket.push(...d.up.slice(0, -1));
    else d.rug.push(d.up[0]);
    if (matches.length) {
      let taken = matches.length === 3 ? matches : [target];
      pocket.push(id, ...taken);
      d.rug = d.rug.filter((v) => !taken.includes(v));
    } else d.rug.push(id);
    if (matches.length === 3 || this.pair.length === 3) {
      this.bonus++;
      this.caption = "\uBED1 \uD68C\uC218";
    }
    this.settle();
  }
  settle() {
    let d = this.d, i = d.who;
    d.up = [];
    if (!d.rug.length && this.stack.length) {
      this.bonus++;
      this.caption = "\uC2F9\uC4F8\uC774";
    }
    while (this.bonus-- > 0) {
      let victim = d.won[1 - i], k = victim.findIndex((v) => pack[v].type === "\uD53C");
      if (k < 0) k = victim.findIndex((v) => pack[v].type === "\uC30D");
      if (k >= 0) d.won[i].push(...victim.splice(k, 1));
    }
    this.tally();
    this.emit(this.caption || i + 1 + "P \xB7 " + d.scores[i] + "\uC810");
    if (d.scores[i] >= this.threshold[i]) {
      if (!this.pockets[i].length) this.win(i);
      else d.ask = true;
    } else if (!this.stack.length) d.result = "\uB098\uAC00\uB9AC \xB7 \uBB34\uC2B9\uBD80";
    else this.nextSeat();
  }
  update() {
    let d = this.d;
    if (this.n !== 1 || d.who !== 1 || d.elapsed < this.next) return;
    this.next = d.elapsed + 0.75;
    if (d.ask) {
      this.play(1, d.scores[0] < 4 && !d.go[1] && this.stack.length > 6 ? 2 : 1);
      return;
    }
    let rank = (x) => ({ \uAD11: 7, \uC5F4: 4, \uB760: 3, \uC30D: 5, \uD53C: 1 })[pack[x].type];
    let gain = (cards) => {
      let next = evaluate(d.won[1].concat(cards), d.go[1]);
      return 12 * (next.total - d.scores[1]) + cards.reduce((s, k) => s + rank(k), 0);
    };
    let value = (x) => {
      let a = d.rug.filter((y) => same(y, x));
      if (!a.length) return -rank(x);
      return a.length === 2 ? Math.max(...a.map((v) => gain([x, v]))) : gain([x, ...a]);
    };
    let opts = d.options.length ? d.options : this.pockets[1], score = d.options.length ? (x) => gain([...d.up, x]) : value;
    this.play(1, d.options.length ? 3 : 0, opts.reduce((a, b) => score(a) > score(b) ? a : b));
  }
};

// match.js
var create = (index, count = 1) => new [Port, Orchard, Colony, Kingdom, Night][index](count);

// terrain.js
var { cos, sin, abs, max, min, ceil } = Math;
function harbour(a) {
  a.yaw = 0.44;
  a.pitch = 0.43;
  let city = a.group(), unit = (parent2, k) => {
    let room = a.group(0, 0, 0, parent2);
    a.box(room, ["224758", "995238", "2c5861", "6b4240"][k % 4], 0, 0, 0, 2.7, 0.7, 2.7);
    for (let j = 0; j < 4; j++) {
      let wall = a.group(0, 0, 0, room);
      wall.rotation.y = j * pi / 2;
      a.box(wall, "142937", 0, 0, 1.352, 2.48, 0.46, 0.014);
      for (let x = -2; x <= 2; x++) {
        a.box(wall, (x + k) % 3 ? "!ffe7a5" : "!dc9754", x * 0.485, 0, 1.369, 0.368, 0.32, 0.01);
      }
    }
    a.box(room, "f1d8ae", 0, 0.324, 0, 2.73, 0.05, 2.73);
    a.bake(room);
    return room;
  };
  a.box(city, "1f394a", 0, -8.28, 0, 2.7, 15.2, 2.7);
  for (let j = 0; j < 7; j++) unit(city, 0).position.y = -1.05 - j * 0.7;
  for (let i = 0; i < 64; i++) {
    let x = a.rand() * 42 - 21, z = -a.rand() * 15 - 5, h = 2 + a.rand() * 6;
    a.box(city, i % 2 ? "2d4b64" : "1a304a", x, h / 2 - 16, z, 2.1, h, 2);
    for (let k = 0; k < 6; k++) a.box(city, k % 2 ? "!dfa86d" : "!7aabb4", x + 0.6 * sin(i + k), h - 16 - k * 0.55 - 0.4, z + 1.01, 0.52, 0.155, 0.01);
  }
  a.bake(city);
  let sky = a.group(), crane = a.group(), lifting = unit(crane, 1), tower = [], bars = a.group();
  a.oval(sky, "!ffdf99", -2.14, 8.97, -11, 0.74);
  for (let j = 0; j < 6; j++) {
    let x = -5 + j * 1.8;
    a.oval(sky, "!344764", x - 4, 7.4 + 0.44 * sin(j), -14, 2.13, 0.056, 0.07);
  }
  for (let i = 0; i < 130; i++) a.oval(sky, "!f8eedd", a.rand() * 18 - 17, a.rand() * 15 - 3, -16, 0.015 + a.rand() * 0.026);
  a.bake(sky);
  for (let k of [-1, 1]) {
    a.box(crane, "32313a", k, 2.25, 0, 0.035, 4, 0.035);
    a.box(crane, "d98930", 0, 0.42, k, 2.72, 0.12, 0.14);
  }
  a.box(crane, "d88d28", 0, 3.74, 0, 2.46, 0.46, 0.62);
  for (let j = -3; j <= 3; j++) a.box(crane, "292c36", j * 0.32, 3.74, 0.32, 0.14, 0.45, 0.02).rotation.z = 0.38;
  a.bake(crane);
  let truss = a.group();
  a.box(truss, "d57720", 0, 7.12, 0, 10.6, 0.14, 0.34);
  a.box(truss, "eca343", 0, 7.64, 0, 10.6, 0.105, 0.24);
  for (let k = 0; k < 21; k++) a.box(truss, "dc8f34", k * 0.5 - 5, 7.39, 0, 0.097, 0.72, 0.15).rotation.z = (k % 2 ? 1 : -1) * 0.74;
  a.box(truss, "d49022", -4.98, -3.4, 0, 0.33, 21, 0.24);
  a.box(truss, "d49022", -4.38, -3.4, 0, 0.24, 21, 0.24);
  for (let k = 0; k < 31; k++) a.box(truss, "d49022", -4.67, 6.58 - 0.68 * k, 0, 0.12, 0.96, 0.14).rotation.z = k % 2 ? 0.72 : -0.72;
  a.box(truss, "263849", -4.57, 7.18, 0.12, 0.97, 1.04, 0.89);
  a.box(truss, "!93d9dd", -4.57, 7.21, 0.58, 0.76, 0.55, 0.03);
  a.oval(truss, "!ff6354", -4.58, 7.82, 0, 0.117);
  a.bake(truss);
  let gantry = truss.getChildMeshes();
  let bob = a.oval(null, "!ff8165", 0, 0, 0, 0.094);
  let guide = a.group(), lines = [];
  for (let side of [-1, 1]) for (let edge of [-1, 1]) {
    lines.push(a.box(guide, "!85ffdc", side * 1.135, 0, edge * 1.33, 0.45, 0.04, 0.07), a.box(guide, "!85ffdc", side * 1.33, 0, edge * 1.135, 0.07, 0.04, 0.45));
  }
  lines.push(a.ring(guide, "!85ffdc", 0, 0, 0, 0.28, 0.065));
  return { draw(d, i, t, preview) {
    let r = d.sites[i], b = r.shapes[r.floor], y = b[1];
    sky.position.set(b[0], y - 4.68, b[2]);
    truss.position.set(b[0], y, b[2]);
    truss.rotation.y = -r.floor * pi / 4;
    let alpha = a.pitch > 1.25 ? 0.16 : a.pitch > 0.88 ? 0.32 : 1;
    if (gantry[0].visibility !== alpha) for (let m of gantry) m.visibility = alpha;
    r.shapes.forEach((v, k) => {
      let m = tower[k] ??= unit(null, k);
      m.setEnabled(k >= r.floor - 16);
      m.position.set(...v.slice(0, 3));
      m.rotationQuaternion = new Q(...v.slice(3));
    });
    crane.setEnabled(!r.drop && !r.broken);
    crane.position.set(...r.arm);
    if (preview) crane.position.x = 1.85 * sin(t);
    bob.position.set(r.center[0], y + 0.394, r.center[1]);
    bob.setEnabled(!preview);
    guide.setEnabled(!preview && !r.drop && !r.broken);
    let [px, pz] = r.forecast;
    guide.position.set(px, y + 0.41, pz);
    let err = max(abs(px - b[0]), abs(pz - b[2]));
    for (let m of lines) m.material = a.color(err > 1.2 ? "!ff573b" : err < 0.14 ? "!63ffce" : "!ffd75b");
    a.aim(b[0], y + 1.85, b[2], 5.32);
    return r.floor + "\uCE35\u3000" + (r.wind < 0 ? "\u2190 " : "\u2192 ") + abs(r.wind).toFixed(1) + "\u3000\uC81C\uB3D9 " + Math.round(100 * r.energy) + "%" + (d.players === 2 ? "\u3000\uC0C1\uB300 " + d.scores[1 - i] + " \xB7 " + max(0, ceil(100 - d.elapsed)) + "\uCD08" : "");
  } };
}
function petals(a, p, x, y, z, r, k) {
  for (let j = 0; j < 5; j++) {
    let u = turn * j / 5;
    a.oval(p, k, x + cos(u) * r * 0.61, y, z + sin(u) * r * 0.61, 0.51 * r, 0.25 * r, 0.35 * r).rotation.y = -u;
  }
  a.oval(p, "ffc343", x, y + 0.13 * r, z, 0.33 * r, 0.22 * r, 0.33 * r);
}
function garden(a) {
  a.pitch = 0.99;
  let hedge = a.group();
  a.flat(hedge, a.fabric("304d33"), 0, 0, 0, 24, 26);
  for (let j = 0; j < 130; j++) {
    let x = a.rand() * 14 - 7, z = a.rand() * 17 - 8.5;
    if (abs(x) < 4.55 && abs(z) < 5.9) continue;
    a.oval(hedge, ["315334", "7c9336", "254b3e"][j % 3], x, 0, z, 0.59, 0.54, 0.68);
    if (j % 3 === 0) petals(a, hedge, x, 0.56, z, 0.4, j % 2 ? "fff3ca" : "ffa499");
  }
  for (let i = -6; i <= 6; i++) {
    a.box(hedge, "b97a49", i, -0.1, -6.6, 0.73, 2.25, 0.18);
    a.model("cap", hedge, "edc891", i, 1.2, -6.6, 0.48, 0.43);
  }
  for (let s of [-1, 1]) for (let j = 0; j < 9; j++) {
    let x = s * (4.42 + 0.35 * a.rand()), z = j * 1.26 - 5.13;
    a.tube(hedge, "ecd2a6", x, 0.36, z, 0.107, 0.52);
    a.oval(hedge, "bd4126", x, 0.67, z, 0.325, 0.24, 0.325);
    for (let off of [-1, 1]) a.oval(hedge, "ffdfaa", x + 0.135 * off, 0.87, z, 0.065, 0.044, 0.066);
  }
  let holes = times(12, (j) => {
    let x = (j % 3 - 1) * 2.85, z = (Math.floor(j / 3) - 1.5) * 2.85;
    a.tube(hedge, "72442a", x, 0.05, z, 1.23, 0.43);
    a.tube(hedge, "271c1c", x, 0.27, z, 1.02, 0.06);
    a.ring(hedge, "965e37", x, 0.28, z, 1.103, 0.166);
    for (let l = 0; l < 4; l++) a.oval(hedge, "617e2e", x + 1.03 - 0.07 * l, 0.28, z + 0.62 + 0.096 * l, 0.085, 0.09, 0.21).rotation.y = l * 0.69;
    let b = a.group(x, 0.95, z), head = a.oval(b, "9c4a27", 0, 0, 0, 0.81, 0.94, 0.8);
    for (let side of [-1, 1]) {
      a.oval(b, "4d2b22", side * 0.54, 0.58, -0.15, 0.24, 0.32, 0.22);
      a.oval(b, "ffbd7e", side * 0.59, -0.32, 0.55, 0.215, 0.23, 0.22);
      a.oval(b, "ff916f", side * 0.46, 0.245, 0.612, 0.19, 0.093, 0.11);
      a.oval(b, "261b24", side * 0.277, 0.48, 0.604, 0.104, 0.155, 0.102);
      a.oval(b, "!ffffff", side * 0.277 - 0.011, 0.54, 0.68, 0.039);
    }
    a.oval(b, "ffda91", 0, 0.19, 0.73, 0.36, 0.24, 0.17);
    a.oval(b, "351825", 0, 0.34, 0.89, 0.118, 0.092, 0.077);
    let cap = a.group(0, 0.66, 0, b);
    a.oval(cap, "416e9f", 0, 0, 0, 0.78, 0.46, 0.71);
    a.box(cap, "edc872", 0, 0.19, 0.38, 0.14, 0.46, 0.67);
    let crown = a.group(0, 0.8, 0, b);
    a.tube(crown, "f9b822", 0, 0.14, 0, 0.54, 0.3);
    for (let u = 0; u < 5; u++) a.model("cap", crown, "ffcc51", 0.4 * cos(u * turn / 5), 0.45, 0.4 * sin(u * turn / 5), 0.17, 0.5);
    let target = a.tag(a.tube(null, "ffffff", x, 0.88, z, 1.31, 1.7), j);
    target.visibility = 1e-3;
    let spikes = a.group(0, 0.69, 0, b);
    for (let j2 = -1; j2 <= 1; j2++) a.model("cap", spikes, "e8c6ff", j2 * 0.41, 0.22, 0.08, 0.16, 0.65).rotation.z = -j2 * 0.46;
    let hint = a.ring(null, "!ffdf6f", x, 0.4, z, 1.15, 0.07);
    return { x, z, b, head, cap, crown, spikes, hint };
  });
  a.bake(hedge);
  let burst = a.group(), halo = a.ring(burst, "!ffe390", 0, 0, 0, 1, 0.086);
  for (let j = 0; j < 8; j++) a.oval(burst, "!fff5c1", 1.23 * cos(j * pi / 4), 0.36, 1.23 * sin(j * pi / 4), 0.074, 0.19, 0.074);
  return { draw(d, i, t, preview) {
    a.aim(0, 0.6, 0, 4.9);
    let hit = d.strike, dt = hit ? d.elapsed - hit.time : 1;
    burst.setEnabled(dt < 0.36);
    if (dt < 0.36) {
      let h = holes[hit.slot];
      burst.position.set(h.x, 0.65 + dt * 2, h.z);
      burst.scaling.setAll(0.42 + dt * 2.6);
      halo.material = a.color(hit.type === 3 ? "!cc74ff" : "!ffe390");
    }
    holes.forEach(({ x, z, b, head, cap, crown, spikes, hint }, j) => {
      hint.setEnabled(!preview && !d.burrows[j] && d.burrows.some((m2) => m2?.type === 1 && !m2.moved && m2.dest === j));
      hint.scaling.setAll(0.86 + 0.13 * cos(t * 16));
      let m = preview ? [1, 3, 5, 7, 9].includes(j) ? { type: j === 7 ? 4 : j === 5 ? 2 : j === 1 ? 1 : 0, born: 0, leave: 999, life: 2 } : null : d.burrows[j];
      b.setEnabled(!!m);
      if (!m) return;
      let age = preview ? t : d.elapsed - m.born, k = m.type;
      cap.setEnabled(k === 2 && m.life > 1);
      crown.setEnabled(k === 4);
      head.material = a.color(["a9532c", "f8a52b", "9b6949", "793983", "b3422b"][k]);
      spikes.setEnabled(k === 3);
      let hop = m.hop ? limit((d.elapsed - m.hop) / 0.18, 0, 1) : 1;
      b.position.x = hop < 1 ? x + (holes[m.from].x - x) * (1 - hop) : x;
      b.position.y = 1.02 + 0.08 * sin(7 * age) + sin(hop * pi) * 0.72;
      b.rotation.z = 0.12 * sin(age * 6);
      b.rotation.y = k === 1 ? 0.5 * sin(age * 11) : 0.18 * sin(age * 2 + j);
      b.scaling.setAll((k === 4 ? 1.26 : 1) * (preview ? 1 : limit(9 * min(age, m.leave - d.elapsed), 0.03, 1)));
    });
    return d.scores.reduce((a2, b) => a2 + b, 0) + "\uC810\u3000" + ceil(44 - d.elapsed) + "\uCD08\u3000" + (d.stun[i] > d.elapsed ? "\uAE30\uC808" : d.phase ? "\uC655 \u2665 " + d.boss : d.combo + " \uC5F0\uC18D");
  } };
}
function wild(a) {
  let park = a.group();
  let groundMesh = a.flat(park, a.texture("moss", 1024, 1024, (c, dot) => {
    c.fillStyle = "#617c39";
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 1600; i++) {
      let x = a.rand() * 1024, y = a.rand() * 1024, r = 3 + a.rand() ** 4 * 58;
      for (let u of [x, x > 512 ? x - 1024 : x + 1024]) for (let v of [y, y > 512 ? y - 1024 : y + 1024])
        dot(u, v, r, i % 2 ? "#24421f23" : "#cee05a18", r * 0.54, i);
    }
    for (let i = 0; i < 3800; i++) dot(a.rand() * 1024, a.rand() * 1024, 4, i % 2 ? "#fff5a531" : "#20341e42", 1, i);
  }), 0, 0, 0, 1, 1);
  let points = [], tri = [], uv = [], N = 60;
  for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
    let u = x * 0.6 - 18, v = z * 0.6 - 18;
    points.push(u, ground(u, v), v);
    uv.push(x / N, z / N);
    let k = x + z * (N + 1);
    if (z * x) tri.push(k, k - N - 1, k - 1, k - 1, k - N - 1, k - N - 2);
  }
  groundMesh.setVerticesData("position", points);
  groundMesh.setVerticesData("uv", uv);
  groundMesh.setVerticesData("normal", times(points.length, (i) => i % 3 === 1 ? 1 : 0));
  groundMesh.setIndices(tri);
  groundMesh.material.backFaceCulling = false;
  groundMesh.material.emissiveTexture.uScale = 5;
  groundMesh.material.emissiveTexture.vScale = 5;
  groundMesh.refreshBoundingInfo();
  for (let j = 0; j < 70; j++) {
    let r = 12 + a.rand() * 5, x = cos(j * 2.4) * r, z = sin(j * 2.4) * r, h = 2 + 6 * a.rand();
    a.tube(park, "3f6431", x, h / 2, z, 0.14, h);
    for (let b of [-1, 1]) a.oval(park, "6e9f39", x + b * 0.69, h * 0.5, z, 1.2, 0.21, 0.55).rotation.z = b * 0.39;
    petals(a, park, x, h, z, 1.67, j % 2 ? "fff5d2" : "ffbb49");
  }
  for (let k = 0; k < 105; k++) {
    let x = a.rand() * 25 - 12.5, z = a.rand() * 25 - 12.5;
    if (abs(x) < 2.5 && abs(z) < 4) continue;
    for (let b = -1; b < 2; b++) a.oval(park, b ? "4b742b" : "7f9427", x + b * 0.15, ground(x, z) + 0.19, z, 0.053, 0.41, 0.112).rotation.z = -b * 0.54;
  }
  for (let j = 0; j < 145; j++) {
    let x = a.rand() * 23 - 11, z = a.rand() * 23 - 11;
    a.oval(park, j % 2 ? "465c35" : "869439", x, ground(x, z), z, 0.19, 0.18, 0.24);
  }
  for (let j = 0; j < 28; j++) {
    let x = (9.8 + a.rand() * 1.5) * cos(j * 0.98), z = (9.8 + a.rand() * 1.5) * sin(j * 0.98), y = ground(x, z);
    a.tube(park, "e4ca91", x, y + 0.68, z, 0.27, 1.6);
    a.oval(park, "b8452b", x, y + 1.49, z, 0.91, 0.47, 0.91);
    for (let k = 0; k < 6; k++) a.oval(park, "ffe7a6", x + 0.59 * cos(k * 1.047), y + 1.84, z + 0.59 * sin(k * 1.047), 0.137, 0.072, 0.137);
  }
  a.bake(park);
  a.scene.fogMode = 2;
  a.scene.fogDensity = 0.057;
  a.scene.fogColor = C("b1cbb6");
  function beetle(k) {
    let legs = [], b = a.group(), shell = a.oval(b, k, 0, 0.39, -0.17, 0.37, 0.38, 0.57);
    a.oval(b, "241926", 0, 0.33, 0.35, 0.3, 0.26, 0.3);
    for (let side of [-1, 1]) {
      a.oval(b, "!ffeea1", side * 0.14, 0.41, 0.595, 0.064);
      a.tube(b, "291d25", side * 0.24, 0.67, 0.47, 0.029, 0.43).rotation.z = -side * 0.56;
      for (let j = -1; j <= 1; j++) {
        let leg = a.oval(b, "301e21", side * 0.37, 0.18, j * 0.31, 0.29, 0.045, 0.06);
        leg.rotation.z = -side * 0.52;
        legs.push(leg);
      }
    }
    b.legs = legs;
    return { b, shell };
  }
  let heroes = times(2, (j) => {
    let { b } = beetle(j ? "2896ac" : "f6a423");
    a.tube(b, "ae743a", 0, 0.78, -0.18, 0.23, 0.15);
    for (let s of [-1, 1]) {
      a.box(b, "475561", s * 0.32, 0.55, -0.25, 0.15, 0.26, 0.69);
      a.oval(b, "!bafaff", s * 0.32, 0.58, -0.6, 0.064);
      a.oval(b, "25545a", s * 0.19, 0.58, -0.36, 0.085, 0.105, 0.42).rotation.z = -s * 0.4;
    }
    ;
    a.oval(b, "!fcf8ae", 0, 0.96, -0.18, 0.165);
    return b;
  }), pool = [], shots = [], fruit = [];
  let shields = heroes.map(() => a.ring(null, "!74ecff", 0, 0, 0, 1.06, 0.087));
  let down = a.group();
  a.ring(down, "!80ffce", 0, 0, 0, 1.6, 0.076);
  a.box(down, "!dcfff0", 0, 0.45, 0, 0.24, 0.14, 0.88);
  a.box(down, "!dcfff0", 0, 0.45, 0, 0.88, 0.14, 0.24);
  let warnings = heroes.map(() => {
    let root = a.group(), rim = a.ring(root, "!ff5136", 0, 0, 0, 1, 0.074), inner = a.ring(root, "!ffad58", 0, 0, 0, 1, 0.044);
    for (let j = 0; j < 12; j++) a.oval(root, "!fe603f", 0.93 * cos(j * pi / 6), 0.088, 0.93 * sin(j * pi / 6), 0.036, 0.09, 0.036);
    return { root, inner };
  });
  return { draw(d, i, t, preview) {
    let h = d.hunters[i], y = ground(h.x, h.z);
    let fallen = d.hunters.find((p) => !p.heart);
    down.setEnabled(!!fallen && d.players === 2);
    if (fallen) down.position.set(fallen.x, ground(fallen.x, fallen.z) + 0.32, fallen.z);
    a.eye.position.set(h.x, y + 2.6, h.z + 4.1);
    a.eye.setTarget(new V(h.x, y + 0.1, h.z - 1.3));
    a.eye.fov = 1.29;
    warnings.forEach(({ root, inner }, j) => {
      let s = d.spores[j];
      root.setEnabled(!!s);
      if (!s) return;
      root.position.set(s.x, ground(s.x, s.z) + 0.38, s.z);
      root.scaling.setAll(s.r);
      inner.scaling.setAll(limit(1 - (s.hit - d.elapsed) / 1.65, 0.05, 1));
      root.position.y += max(0, d.elapsed - s.hit) * 2;
    });
    heroes.forEach((b, j) => {
      let p = d.hunters[j];
      let shield = shields[j];
      shield.setEnabled(!!p && !!p.heart && p.inv > d.elapsed);
      b.setEnabled(!!p && p.heart > 0);
      if (!p) return;
      b.position.set(p.x, ground(p.x, p.z), p.z);
      b.rotation.y = p.yaw ?? pi;
      b.rotation.z = sin(t * 15) * 0.055;
      shield.position.copyFrom(b.position);
      shield.position.y += 0.42 + 0.22 * sin(t * 11);
      b.legs.forEach((m, k) => m.rotation.y = (k % 2 ? 1 : -1) * (p.walk || 0) * 0.6 * sin(t * 27));
      b.scaling.setAll(1 + 0.055 * (p.power - 1));
    });
    pool.forEach((m) => m.b.setEnabled(false));
    let foes = preview ? times(6, (j) => ({ x: 2.5 * sin(j), z: -1 - j, type: j % 3, yaw: 0 })) : d.herd;
    foes.forEach((p, j) => {
      let { b, shell } = pool[j] ??= beetle("82251a");
      b.setEnabled(true);
      b.position.set(p.x, ground(p.x, p.z), p.z);
      b.rotation.y = p.yaw;
      b.rotation.z = 0.13 * cos(t * 20 + j);
      shell.material = a.color(["9e2519", "ecd24b", "57275d"][p.type]);
      b.scaling.setAll([0.84, 0.62, 1.27][p.type]);
    });
    shots.forEach((m) => m.setEnabled(false));
    d.traces.forEach((p, j) => {
      let m = shots[j] ??= a.box(null, "!fff2a5", 0, 0, 0, 0.05, 0.055, 1), v = new V(p.x, ground(p.x, p.z) + 0.72, p.z), u = new V(p.u, ground(p.u, p.v) + 0.44, p.v);
      m.setEnabled(true);
      m.position.copyFrom(V.Center(v, u));
      m.scaling.z = V.Distance(v, u);
      m.lookAt(u);
    });
    fruit.forEach((m) => m.setEnabled(false));
    d.bloom.forEach((p, j) => {
      let m = fruit[j] ??= a.oval(null, "!75fff6", 0, 0, 0, 0.19);
      m.setEnabled(true);
      m.position.set(p.x, ground(p.x, p.z) + 0.43 + 0.09 * sin(t * 5), p.z);
    });
    if (fallen && d.players === 2 && !d.result) return (fallen === h ? "\uAD6C\uC870 \uB300\uAE30" : "\uC2ED\uC790 \uC548\uC5D0\uC11C \uB3D9\uB8CC \uAD6C\uC870") + "\u3000" + Math.floor((fallen.rescue || 0) / 0.9) + "%";
    return (d.spores.some((s) => !s.spent && Math.hypot(s.x - h.x, s.z - h.z) < s.r) ? "\uC704\uD5D8!\u3000" : "") + "\u2665 " + h.heart + "\u3000\uBB34\uAE30 " + h.power + "\u3000" + d.scores[i] + "\uB9C8\uB9AC\u3000" + ceil(75 - d.elapsed) + "\uCD08";
  } };
}
function coast(a, photo2) {
  a.pitch = 1.015;
  let map2 = a.texture("island", 1536, 1536, (c, dot) => {
    if (photo2) {
      let d = min(photo2.width, photo2.height);
      c.drawImage(photo2, (photo2.width - d) / 2, (photo2.height - d) / 2, d, d, 0, 0, 1536, 1536);
      return;
    }
    c.fillStyle = "#ed9761";
    c.fillRect(0, 0, 1536, 1536);
    dot(966, 534, 190, "#fff1ab");
    for (let i = 0; i < 18; i++) dot(240 + i * 413 % 1100, 280 + i * 93 % 300, 110 - i * 3, "#ffd895", 3 + i % 4);
    for (let i = 0; i < 7; i++) {
      let x = 477 + sin(i * 2.6) * 134, y = 405 + i * 35;
      c.beginPath();
      c.moveTo(x - 26, y - 9);
      c.quadraticCurveTo(x - 10, y - 13, x, y);
      c.quadraticCurveTo(x + 11, y - 10, x + 25, y - 5);
      c.lineWidth = 6;
      c.strokeStyle = "#492737";
      c.stroke();
    }
    for (let j = 0; j < 7; j++) {
      c.fillStyle = ["#e17a44", "#bf5043", "#993547", "#652d4a", "#473153", "#242c4c", "#13243f"][j];
      for (let k = 0; k < 1536; k++) c.fillRect(k, 620 + j * 121 + sin(j + k * 6e-3) * 118 + cos(k * 0.02) * 28, 1, 1500);
    }
    for (let j = 0; j < 24; j++) {
      let x = 150 + j * 679 % 1220, y = 1080 + 74 * cos(j * 15), h = 80 + 62 * sin(j * 2);
      c.fillStyle = "#25283b";
      c.fillRect(x, y - h, 9, h + 106);
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(x + 5, y - h + i * 23);
        c.lineTo(x + 40 + i * 6, y - h + i * 23 + 64);
        c.lineTo(x - 32 - i * 5, y - h + i * 23 + 64);
        c.fill();
      }
    }
  });
  let water = a.flat(null, a.fabric("183c50"), 0, -0.86, 0, 44, 44);
  let foam = a.group();
  for (let k = 0; k < 120; k++) {
    let x = a.rand() * 14 - 7, z = a.rand() * 19 - 9.5;
    if (Math.hypot(x, z) > 4.9) a.oval(foam, k % 3 ? "!2a536b" : "!528799", x, -0.81, z, 0.075 + a.rand() * 0.26, 0.01, 0.023);
  }
  a.bake(foam);
  let cells = islands.map(({ x, z }, i) => {
    let land = a.tag(a.model("hex", null, "213e54", x, -0.48, z, 0.653, 0.98), i);
    land.rotation.y = pi / 6;
    let top = a.tag(a.model("hex", null, map2, x, 0.01, z, 0.58, 0.025), i);
    top.rotation.y = pi / 6;
    top.computeWorldMatrix(true);
    let p = top.getVerticesData("position"), uv = [];
    for (let k = 0; k < p.length; k += 3) {
      let v = V.TransformCoordinates(V.FromArray(p, k), top.getWorldMatrix());
      uv.push(0.5 + v.x / 10.65, 0.5 - v.z / 10.65);
    }
    top.setVerticesData("uv", uv);
    let house = a.group(x, 0, z);
    a.box(house, "fff3cb", 0, 0.21, 0, 0.48, 0.44, 0.48);
    a.box(house, "684435", 0, 0.44, 0, 0.59, 0.069, 0.54);
    a.model("cap", house, "b76924", 0, 0.66, 0, 0.335, 0.41);
    a.tube(house, "fff9d7", 0, 1.12, 0, 0.023, 0.77);
    let flag = a.box(house, "ffc879", 0.19, 1.36, 0, 0.38, 0.3, 0.035);
    flag.rotation.x = -0.55;
    a.box(house, "3c3040", 0, 0.17, 0.251, 0.14, 0.3, 0.03);
    for (let s of [-1, 1]) {
      a.tube(house, "fff4c3", s * 0.32, 0.27, 0.27, 0.123, 0.56);
      a.model("cap", house, "244062", s * 0.32, 0.69, 0.27, 0.174, 0.29);
    }
    let mark = a.ring(null, "!fff4be", x, 0.1, z, 0.17, 0.067);
    let pip = a.tube(null, "!15222c", x, 0.1, z, 0.217, 0.031);
    pip.setEnabled(false);
    return { land, top, house, flag, mark, pip };
  });
  return { draw(d, i, t, preview) {
    a.aim(0, a.eye.getEngine().getAspectRatio(a.eye) > 1 ? 0.53 : 0, 0, 5.85);
    foam.position.x = 0.19 * sin(t * 0.88);
    cells.forEach(({ land, top, house, flag, mark, pip }, j) => {
      let v = d.land[j], c = a.color(v === 0 ? "28465b" : v > 0 ? "!35c4ee" : "!ff6557");
      flag.material = land.material = c;
      let side = i % 2 ? -1 : 1;
      mark.setEnabled(!preview && d.reserve[i] >= 1 && v * side <= 0 && near[j].some((k) => d.land[k] * side > 0));
      pip.setEnabled(mark.isEnabled());
      pip.position.y = top.position.y + 0.063;
      pip.scaling.x = pip.scaling.z = 0.217 * (1 + 0.18 * cos(t * 6));
      mark.position.y = top.position.y + 0.098;
      mark.scaling.setAll(1 + 0.18 * cos(t * 6));
      mark.material = a.color(v ? "!ffdf5e" : "!ffffff");
      top.position.y += (abs(v) * 0.23 - top.position.y) * 0.19;
      land.scaling.y = top.position.y + 0.94;
      land.position.y = top.position.y - land.scaling.y / 2;
      house.setEnabled(abs(v) === 3);
      house.position.y = top.position.y;
      house.scaling.setAll(1.18);
      let touched = d.lastMove?.k === j ? max(0, 1 - (d.elapsed - d.lastMove.t) * 2.2) : 0;
      top.position.y += 0.035 * touched;
      flag.scaling.x = 0.44;
      flag.scaling.y = 0.27;
      flag.rotation.y = sin(t * 4) * 0.4;
    });
    return (i % 2 ? "\uD64D\uD300" : "\uCCAD\uD300") + "\u3000\uCCAD " + d.scores[0] + " : " + d.scores[1] + " \uD64D\u3000" + ceil(72 - d.elapsed) + "\uCD08\u3000\uD589\uB3D9 " + Math.floor(d.reserve[i]);
  } };
}

// pavilion.js
function pavilion(a, impact) {
  a.pitch = 1.07;
  a.yaw = 0;
  let table = a.group();
  a.box(table, "622e18", 0, -0.5, 0, 11.7, 0.94, 10.4);
  a.flat(table, a.fabric("164337"), 0, 3e-3, 0, 11, 9.7);
  let gold = "d69d52";
  for (let s of [-1, 1]) {
    a.box(table, gold, 5.34 * s, 0.015, 0, 0.036, 0.016, 9.37);
    a.box(table, gold, 0, 0.015, s * 4.67, 10.68, 0.016, 0.036);
    for (let j = 0; j < 6; j++) {
      let x = s * (2 + j * 0.61);
      a.box(table, "6b3522", x, 0.76, -5.75, 0.092, 2.8, 0.14);
    }
    for (let y of [0.12, 0.84, 1.5, 2.12]) a.box(table, "874723", s * 3.6, y, -5.74, 3.65, 0.09, 0.16);
    let lamp = a.group(4.35 * s, 0, -3.4, table);
    a.tube(lamp, "3b2119", 0, 0.16, 0, 0.51, 0.31);
    a.model("hex", lamp, "!ffd38c", 0, 0.88, 0, 0.414, 1.16);
    a.model("cap", lamp, "39251f", 0, 1.66, 0, 0.52, 0.48);
    a.oval(lamp, gold, 0, 1.98, 0, 0.1);
    for (let j = 0; j < 6; j++) a.tube(lamp, "502318", 0.421 * Math.cos(j * pi / 3), 0.85, 0.421 * Math.sin(j * pi / 3), 0.031, 1.22);
  }
  let brocade = a.texture("embroidered", 240, 360, (c, dot) => {
    c.fillStyle = "#7b1826";
    c.fillRect(0, 0, 240, 360);
    c.strokeStyle = "#eab87e";
    c.lineWidth = 6;
    c.strokeRect(13, 13, 214, 334);
    for (let j = 0; j < 8; j++) {
      let q = turn * j / 8;
      dot(120 + 55 * Math.cos(q), 180 + 55 * Math.sin(q), 39, j % 2 ? "#eea552" : "#e9c296", 16, q);
    }
    dot(120, 180, 41, "#0c4c54");
    dot(120, 180, 23, "#f5c974");
    for (let x of [42, 198]) for (let y of [42, 318]) dot(x, y, 10, "#e8bb79");
  });
  let scenery = a.texture("skyline", 1024, 360, (c, dot) => {
    c.fillStyle = "#15273d";
    c.fillRect(0, 0, 1024, 360);
    dot(512, 176, 71, "#f6e1ac");
    for (let i = 0; i < 3; i++) {
      c.fillStyle = ["#405164", "#243952", "#162637"][i];
      for (let x = 0; x < 1024; x++) c.fillRect(x, 206 + 40 * i + 35 * Math.sin(x * 0.014 + i * 5) + 19 * Math.cos(x * 0.027 + i), 1, 300);
    }
  });
  let panel = a.flat(table, scenery, 0, 1.36, -5.91, 11.1, 4.1);
  panel.rotation.x = Math.PI / 2;
  for (let s of [-1, 1]) for (let k = 0; k < 4; k++) {
    let p = a.group(5 * s, 0.04, 4.3 - k * 0.15, table);
    a.box(p, "d39959", 0, 0, 0, 0.08, 0.014, 0.38).rotation.y = k * pi / 4;
  }
  a.bake(table);
  let backs = [];
  for (let k = 0; k < 10; k++) {
    let cover = a.group();
    a.box(cover, "5a1517", 0, 0, 0, 0.56, 0.06, 0.83);
    a.flat(cover, brocade, 0, 0.034, 0, 0.55, 0.81);
    cover.position.set(-2.1 + k * 0.465, 0.096 + 9e-3 * k, -4.04 - 0.26 * Math.sin(k * 0.35));
    cover.rotation.y = (4.5 - k) * 0.075;
    backs.push(cover);
  }
  let drawPile = a.box(null, "af201b", 0, 0.22, -2.89, 1, 0.44, 1.49);
  let coverTop = a.flat(null, brocade, 0, 0.45, -2.89, 0.99, 1.48), rings = [];
  let tiles = /* @__PURE__ */ new Map(), pics = /* @__PURE__ */ new Map(), paths = [], counter2 = 0;
  function print(id) {
    let { name: name2, month: m, type: k } = pack[id];
    return a.texture("month" + id, 336, 524, (c, dot) => {
      c.fillStyle = "#fff4d8";
      c.fillRect(0, 0, 336, 524);
      c.lineCap = "round";
      let ink = "#191e22", red = "#bd2323", green = "#164a3b";
      function path(color2, w, ...pts) {
        c.beginPath();
        c.moveTo(...pts[0]);
        for (let xy of pts.slice(1)) c.lineTo(...xy);
        c.lineWidth = w;
        c.strokeStyle = color2;
        c.stroke();
      }
      function words(txt, x, y, n, k2) {
        c.fillStyle = k2;
        c.textAlign = "center";
        c.font = "900 " + n + "px serif";
        c.fillText(txt, x, y);
      }
      let color = [green, red, "#f49095", "#6d3a84", "#444492", "#cf2324", "#824b95", ink, "#e09e0c", "#c33b18", "#733b89", green][m - 1];
      if (m === 1) dot(217, 126, 65, red);
      if (m === 8 || m === 12) {
        c.fillStyle = m === 8 ? "#163045" : "#395863";
        c.fillRect(0, 0, 336, 412);
        if (m === 8) {
          dot(209, 129, k === "\uAD11" ? 91 : 66, "#ffe5a1");
          for (let u = 0; u < 5; u++) dot(62 + u * 55, 159 + Math.sin(u * 4) * 63, 62, "#bec8c3", 3);
        } else {
          for (let j = 0; j < 36; j++) {
            let x = j * 71 % 380, y = j * 107 % 385;
            path("#99c4c2", 3, [x, y], [x - 26, y + 74]);
          }
          path("#e6b16e", 10, [26, 380], [79, 163], [202, 45], [332, 52]);
          if (k === "\uAD11") {
            dot(141, 329, 67, ink, 123, -0.22);
            dot(150, 221, 34, "#f8d8a1");
            path("#e6b16e", 9, [201, 316], [208, 85]);
            dot(171, 163, 142, "#b73023", 75, -0.15);
            for (let j = 0; j < 7; j++) path("#e7a154", 4, [164, 92], [40 + 43 * j, 185 - j * 5]);
            dot(262, 354, 45, green, 24);
            dot(280, 325, 12, "#efdb8a");
          }
        }
      }
      if (m === 8) {
        dot(113, 397, 255, ink, 187);
        dot(310, 421, 211, green, 142);
      } else if (m !== 12) {
        path(ink, 22, [32, 459], [155, 329], [137, 238], [237, 94]);
        for (let j = 0; j < 6; j++) {
          let x = 49 + (j * 97 + id * 13) % 237, y = 117 + (j * 63 + m * 11) % 255;
          path(ink, 8, [139, 300], [x, y]);
          if (m === 1 || m === 11 || m === 12) {
            for (let u = 0; u < 13; u++) dot(x + u * 5 - 30, y + Math.sin(u) * 5, 5, color, 30, (u - 6) * 0.18);
          } else {
            dot(x - 19, y + 34, 35, green, 12, 0.8);
            dot(x + 24, y + 19, 31, green, 10, -0.6);
            for (let l = 0; l < 5; l++) {
              let u = l * turn / 5;
              dot(x + 20 * Math.cos(u), y + 20 * Math.sin(u), 25, color, m === 10 ? 7 : 17, u);
            }
            if (m === 2 || m === 3 || m === 9) for (let q = 0; q < 10; q++) {
              let phi = turn * q / 10;
              dot(x + 14 * Math.cos(phi), y + 14 * Math.sin(phi), 4, "#fff3ba");
            }
            dot(x, y, 9, "#ffe497");
          }
        }
      }
      if (k === "\uB760") {
        let blue = [6, 9, 10].includes(m);
        c.save();
        c.translate(168, 294);
        c.rotate(-0.47);
        c.fillStyle = blue ? "#173f82" : red;
        c.fillRect(-165, -40, 330, 80);
        words(blue ? "\uCCAD  \uB2E8" : [1, 2, 3].includes(m) ? "\uD64D  \uB2E8" : "\uCD08  \uB2E8", 0, 20, 48, "#fff3db");
        c.restore();
      }
      if (k === "\uAD11" && m === 3) {
        for (let j = 0; j < 5; j++) {
          c.fillStyle = ["#8e181c", "#f9e1be", "#202735", "#f9e1be", "#8e181c"][j];
          c.fillRect(0, 294 + j * 22, 336, 22);
        }
      } else if (k === "\uC5F4" && m === 9) {
        dot(171, 303, 109, red, 71);
        dot(171, 278, 114, "#ffe3a3", 53);
        dot(171, 278, 101, red, 43);
        words("\u58FD", 169, 301, 62, "#ffe8b4");
      } else if (k === "\uC5F4" && m === 6) {
        for (let s of [-1, 1]) for (let l of [-1, 1]) {
          dot(166 + s * 58, 246 + l * 43, 68, ink, 44, s * l * 0.62);
          dot(166 + s * 61, 246 + l * 43, 49, "#eda333", 27, s * l * 0.62);
          dot(166 + s * 87, 246 + l * 54, 13, red);
        }
        dot(166, 246, 9, ink, 63);
      } else if (k === "\uC5F4" || k === "\uAD11" && ![8, 12].includes(m)) {
        let bird = [1, 2, 4, 8, 11, 12].includes(m);
        dot(157, 263, 97, "#fff6d5", 58, -0.29);
        dot(131, 273, 77, bird ? ink : "#9e532a", 38, -0.44);
        if (bird) {
          path("#eddbad", 22, [200, 251], [220, 193], [244, 172]);
          path(ink, 7, [247, 174], [306, 186]);
          dot(238, 170, 32, ink);
          if (m === 1) {
            dot(238, 150, 21, red, 12);
            for (let s = 0; s < 4; s++) path("#eed6ae", 6, [176, 256 + s * 6], [61 + s * 13, 276 + s * 14]);
          }
          dot(248, 167, 6, "#ffe9a4");
          path(ink, 13, [84, 288], [32, 330]);
        } else {
          dot(222, 218, 43, "#9e532a");
          dot(245, 216, 6, ink);
          dot(217, 173, 11, ink, 26, -0.41);
          dot(263, 231, 9, ink);
          path(ink, 7, [154, 308], [166, 350]);
        }
      }
      c.fillStyle = "#fff4d8";
      c.fillRect(8, 8, 120, 64);
      words(m + "\uC6D4", 68, 55, 45, ink);
      c.fillStyle = ink;
      c.fillRect(0, 406, 336, 118);
      words(name2, 103, 483, 43, "#fff5db");
      dot(270, 462, 46, k === "\uAD11" ? red : "#815833");
      words(k, 270, 482, 52, "white");
      c.strokeStyle = "#ac241d";
      c.lineWidth = 15;
      c.strokeRect(0, 0, 336, 524);
      pics.set(id, c.canvas.toDataURL("image/webp", 0.94));
    });
  }
  function image(id) {
    if (!pics.has(id)) print(id);
    return pics.get(id);
  }
  function piece(id) {
    if (!tiles.has(id)) {
      let root = a.group();
      a.box(root, "ab2116", 0, 0, 0, 1, 0.081, 1.56);
      let face = a.flat(root, print(id), 0, 0.045, 0, 0.985, 1.545);
      let uv = face.getVerticesData("uv");
      for (let j = 1; j < uv.length; j += 2) uv[j] = 1 - uv[j];
      face.setVerticesData("uv", uv);
      a.tag(face, id);
      tiles.set(id, root);
    }
    return tiles.get(id);
  }
  return { image, draw(d, i, t, preview, picked2) {
    a.aim(0, 0, 0, 5.65);
    backs.forEach((m, j) => m.setEnabled(j < d.rival));
    drawPile.scaling.y = 0.02 + d.remain * 0.021;
    drawPile.position.y = drawPile.scaling.y / 2;
    coverTop.position.y = drawPile.scaling.y + 7e-3;
    coverTop.setEnabled(d.remain > 0);
    drawPile.setEnabled(d.remain > 0);
    let col = Math.max(4, Math.ceil(d.rug.length / 3)), rows = Math.ceil(d.rug.length / col), size = Math.min(1.13, 6.75 / (col * 1.18), 5.45 / (rows * 1.73));
    rings.forEach((r) => r.setEnabled(false));
    for (let card of tiles.values()) card.setEnabled(false);
    function put(id, x, y, z, r, scale) {
      let m = piece(id);
      m.setEnabled(true);
      m.position.set(x, y, z);
      m.rotation.set(0, r, 0);
      m.scaling.setAll(scale);
      return m;
    }
    d.rug.forEach((k, j) => {
      let x = 1.21 * size * (j % col - (col - 1) * 0.5), z = 1.73 * size * (Math.floor(j / col) - (rows - 1) * 0.5) + 0.79;
      let match = d.options.includes(k) || picked2 != null && pack[picked2].month === pack[k].month;
      let tile = put(k, x, match ? 0.18 : 0.096, z, 0.038 * Math.cos(k * 4), size);
      if (match) {
        let rim = rings[j] ??= a.box(null, "!69ffdc", 0, 0, 0, 1.13, 0.024, 1.69);
        rim.setEnabled(true);
        rim.position.set(x, 0.125, z);
        rim.rotation.y = tile.rotation.y;
        let pulse = size * (1 + 0.017 * Math.sin(t * 9));
        rim.scaling.set(1.16 * pulse, 0.022, 1.705 * pulse);
      }
    });
    d.won.forEach((row, who) => row.forEach((k, j) => put(k, (who === i ? 1 : -1) * (4.78 - 0.71 * Math.floor(j / 17)), 0.059 + 0.014 * j, -2.08 + j % 17 * 0.36, 0.08 * Math.sin(k), 0.64)));
    if (d.options.length) put(d.up.at(-1), -1.5, 0.18, -3.49, 0, 1);
    for (let event of d.motion) if (event.n > counter2) {
      counter2 = event.n;
      paths.push({ ...event, begin: Math.max(t, (paths.at(-1)?.begin ?? -2) + 0.31) });
    }
    paths = paths.filter((e) => {
      let u = (t - e.begin) / 0.32, m = piece(e.id);
      if (u < 0) {
        m.setEnabled(false);
        return true;
      }
      if (u >= 1) {
        if (!e.land) {
          impact();
          e.land = true;
        }
        return false;
      }
      let dest = m.isEnabled() ? m.position.clone() : new V(0, 0.18, 0);
      let from = e.flip ? new V(0, 0.56, -2.89) : new V(-1, 0.45, e.who === i ? 5 : -5);
      let travel = limit(u / 0.81, 0, 1), q = V.Lerp(from, dest, travel);
      q.y += 1.28 * Math.sin(pi * travel) + 0.105 * Math.sin(pi * limit((u - 0.81) / 0.19, 0, 1));
      if (u >= 0.81 && !e.land) {
        impact();
        e.land = true;
      }
      let b = put(e.id, q.x, q.y, q.z, 0.32 * Math.sin(u * pi), 1);
      b.rotation.x = (1 - travel) * (e.flip ? pi : 0.56);
      return true;
    });
    let mine = d.summary[i];
    return "\uB098 " + mine.total + "\uC810  \xB7  \uC0C1\uB300 " + d.scores[1 - i] + "\uC810\u3000" + (d.who === i ? "\uB0B4 \uCC28\uB840" : "\uC0C1\uB300 \uCC28\uB840");
  } };
}

// play.js
var ui = (q) => document.querySelector(q);
var screen = ui("#status");
var popup = ui("#toast");
var prompt = ui("footer p");
var primary = ui("#primary");
var other = ui("#other");
var menu = ui("nav");
var name = ui("h1");
var palm = ui("#palm");
var modal = ui("dialog");
var big = ui("#big");
var map = ui("#map");
var gameNames = ["\uD0D1 \uC313\uAE30", "\uB450\uB354\uC9C0", "\uAC1C\uBBF8 \uC0AC\uB0E5", "\uD3EC\uD1A0 \uB545", "\uB9C9\uACE0"];
var headings = ["Sky Tower \xB7 \uBC14\uB2E4 \uC704\uC758 \uD0D1", "Mole World \xB7 \uD638\uB450 \uC815\uC6D0", "Ant Survival \xB7 \uC774\uC2AC \uC6D0\uC815\uB300", "Photo World \xB7 \uC0AC\uC9C4 \uAD70\uB3C4", "\uB9C9\uACE0 \xB7 \uD654\uD22C\uC758 \uBC24"];
var tips = ["\uAE38\uAC8C \uB20C\uB7EC \uD06C\uB808\uC778\uC744 \uB2A6\uCD94\uACE0 \uC190\uC744 \uB5BC\uC5B4 \uB193\uC544\uC694. \uBC14\uB78C\uACFC \uBB34\uAC8C\uC911\uC2EC\uC744 \uC0B4\uD53C\uC138\uC694.", "\uAE08\uBE5B\uC740 \uC774\uB3D9\uD558\uACE0 \uD22C\uAD6C\uB294 \uB450 \uBC88 \uCCD0\uC694. \uBCF4\uB77C\uC0C9\uC744 \uD53C\uD558\uACE0 \uB450\uB354\uC9C0 \uC655\uC744 \uC7A1\uC73C\uC138\uC694.", "\uB04C\uC5B4\uC11C \uC774\uB3D9\uD558\uACE0 \uBD89\uC740 \uC6D0\uC744 \uD53C\uD558\uC138\uC694. \uC790\uB3D9 \uACF5\uACA9\uC73C\uB85C \uC801\uC744 \uC7A1\uACE0 \uD478\uB978 \uC774\uC2AC\uB85C \uD68C\uBCF5\uD574\uC694.", "\uACE0\uB9AC\uB97C \uB20C\uB7EC \uC601\uD1A0\uB97C \uB113\uD788\uC138\uC694. \uB0B4 \uB545\uC744 \uB450 \uBC88 \uB354 \uB204\uB974\uBA74 \uAD81\uC804\uC774 \uC0DD\uACA8\uC694.", "\uC544\uB798 \uD328\uB97C \uB20C\uB7EC \uD655\uC778\uD55C \uB4A4 \uD55C \uBC88 \uB354 \uB20C\uB7EC \uB0B4\uC138\uC694. \uD310\uC744 \uB04C\uC5B4 \uD68C\uC804\uD558\uACE0 \uB450 \uC190\uAC00\uB77D\uC73C\uB85C \uD655\uB300\uD574\uC694."];
var stage;
var renderer;
var g = 0;
var game;
var data;
var seat = 0;
var playing = false;
var held = false;
var online = null;
var now = 0;
var old = 0;
var lag = 0;
var lastCue = 0;
var photo;
var picked = null;
var timer;
var fade;
var muted = false;
var mixer;
var handKey = "";
var defaults;
var fp = 0;
var frames = 0;
var resolution = Math.min(2, devicePixelRatio);
var queued = false;
function chirp(hz, hit = false) {
  if (!mixer || muted) return;
  let a = mixer, at = a.currentTime, volume = a.createGain(), o = a.createOscillator();
  o.frequency.setValueAtTime(hz, at);
  o.frequency.exponentialRampToValueAtTime(hz * 0.28, at + 0.145);
  volume.gain.setValueAtTime(0.115, at);
  volume.gain.exponentialRampToValueAtTime(1e-4, at + 0.17);
  o.connect(volume);
  volume.connect(a.destination);
  o.start();
  o.stop(at + 0.18);
  if (hit) {
    let buf = a.createBuffer(1, 3400, a.sampleRate), v = buf.getChannelData(0);
    for (let k = 0; k < v.length; k++) v[k] = Math.sin(137 * k * k) * 2.5 * Math.exp(-k / 620);
    let tap = a.createBufferSource();
    tap.buffer = buf;
    tap.connect(volume);
    tap.start();
    navigator.vibrate?.(13);
  }
}
function report(s, ms = 810) {
  clearTimeout(timer);
  popup.textContent = s;
  timer = setTimeout(() => popup.textContent = "", ms);
}
function controls(a, f, b = "", h = null) {
  primary.textContent = a;
  primary.onclick = f;
  other.textContent = b;
  other.hidden = !b;
  other.onclick = h;
}
function music() {
  try {
    mixer ??= new AudioContext();
    mixer.resume();
  } catch {
  }
}
function reset() {
  stage.pitch = defaults[0];
  stage.yaw = defaults[1];
  stage.zoom = 1;
}
function prepare() {
  fp = 0;
  frames = 0;
  stage?.scene.dispose();
  stage = new Set3(["182742", "32492e", "98c8af", "183c50", "261b20"][g]);
  renderer = g === 4 ? pavilion(stage, () => chirp(246, true)) : g === 3 ? coast(stage, photo) : [harbour, garden, wild][g](stage);
  defaults = [stage.pitch, stage.yaw];
  ui("#reset").hidden = ![0, 3, 4].includes(g);
  map.hidden = g !== 2 || !playing;
  ui("label").hidden = g !== 3 || playing;
  menu.hidden = true;
  palm.hidden = !playing || g !== 4;
  name.textContent = headings[g];
  name.hidden = playing;
  document.body.classList.toggle("match", playing);
  document.body.dataset.game = g;
  prompt.textContent = playing && g === 0 ? "\uB204\uB974\uBA74 \uAC10\uC18D\uD558\uACE0 \uB5BC\uBA74 \uB193\uC544\uC694. \uACE0\uB9AC\uB294 \uCC29\uC9C0 \uC608\uC0C1\uC810, \uBE68\uAC04 \uC810\uC740 \uBB34\uAC8C\uC911\uC2EC\uC774\uC5D0\uC694." : tips[g];
  screen.textContent = "";
  picked = null;
  handKey = "";
  lastCue = 0;
  held = false;
  lag = 0;
  now = 0;
  old = performance.now();
  big.hidden = true;
  pressed.clear();
  report("");
  gpu.resize(true);
}
function choose2(i) {
  if (online) {
    online.onclose = online.onmessage = null;
    online.close();
    online = null;
  }
  game?.free?.();
  g = i;
  seat = 0;
  game = create(i);
  data = game.read();
  playing = false;
  queued = false;
  modal.close();
  prepare();
  Array.from(menu.children).forEach((e, k) => e.className = k === i ? "active" : "");
  controls(i === 4 ? "\uCEF4\uD4E8\uD130\uC640 \uB300\uC804" : "\uD63C\uC790 \uC2DC\uC791", () => {
    music();
    playing = true;
    prepare();
    standard();
  }, "\uAE30\uC874 \uAC8C\uC784", () => parent.postMessage("dawn-classic", location.origin));
}
function standard() {
  controls(online ? "\uBC29 \uB098\uAC00\uAE30" : held ? "\uACC4\uC18D\uD558\uAE30" : "\uC77C\uC2DC\uC815\uC9C0", () => {
    if (online) {
      choose2(g);
      return;
    }
    if (!held) {
      pressed.clear();
      if (g === 2) send(0, 0, 0);
      if (!g) send(0, 0);
    }
    held = !held;
    old = performance.now();
    standard();
    report(held ? "\uC77C\uC2DC\uC815\uC9C0" : "", 9e5);
  }, g === 2 ? "\uBC29\uC5B4\uB9C9" : "", () => send(1));
}
function send(...args) {
  if (!playing || held || data.result) return;
  if (online) {
    if (online.readyState === 1) online.send(JSON.stringify(args));
  } else game.input(seat, args);
}
function enlarge(id, delay) {
  clearTimeout(fade);
  big.firstChild.src = renderer.image(id);
  big.hidden = false;
  fade = setTimeout(() => big.hidden = true, delay);
}
function hand() {
  let k = JSON.stringify([data.palm, data.rug, data.who, data.options, data.ask, picked]);
  if (k === handKey) return;
  handKey = k;
  palm.replaceChildren();
  data.palm.forEach((id) => {
    let b = document.createElement("button"), art = new Image();
    art.src = renderer.image(id);
    art.alt = pack[id].name + " " + pack[id].type;
    b.append(art);
    b.className = picked === id ? "held" : data.rug.some((j) => pack[j].month === pack[id].month) ? "lit" : "";
    b.onclick = () => {
      if (held || data.result || data.ask || data.options.length || data.who !== seat) return;
      if (picked === id) {
        picked = null;
        big.hidden = true;
        send(0, id);
      } else {
        picked = id;
        chirp(700);
        enlarge(id, 730);
      }
    };
    palm.append(b);
  });
  if (data.result) return;
  let p = data.summary[seat];
  prompt.textContent = data.who === seat && data.options.length ? "\uAC00\uC838\uC62C \uAC19\uC740 \uB2EC\uC758 \uBC14\uB2E5 \uD328\uB97C \uB204\uB974\uC138\uC694." : picked != null ? pack[picked].name + " \xB7 " + pack[picked].type + " | \uB2E4\uC2DC \uB20C\uB7EC \uB0B4\uAE30" : "\uAD11 " + p.lights + "\u3000\uC5F4 " + p.animals + "\u3000\uB760 " + p.ribbons + "\u3000\uD53C " + p.pi + "\u3000\uB0A8\uC740 \uD328 " + data.remain;
  if (!held && data.ask && data.who === seat) controls("\uC2A4\uD1B1", () => send(1), "\uACE0", () => send(2));
  else standard();
}
var pressed = /* @__PURE__ */ new Map();
var multi = false;
var lastSend = 0;
board.onpointerdown = (e) => {
  board.setPointerCapture(e.pointerId);
  let x = e.offsetX, y = e.offsetY;
  pressed.set(e.pointerId, { x, y, x0: x, y0: y });
  multi = pressed.size > 1;
  if (g === 0 && playing) send(0, multi ? 0 : 1);
  if (g === 1 && playing) {
    let j = stage.pick(x, y);
    if (j != null) send(j);
  }
};
board.onpointermove = (e) => {
  let p = pressed.get(e.pointerId);
  if (!p) return;
  let x = e.offsetX, y = e.offsetY;
  if (pressed.size === 2) {
    let q = Array.from(pressed.values()).find((v) => v !== p);
    if (![0, 3, 4].includes(g)) return;
    stage.zoom = limit(stage.zoom * Math.hypot(q.x - x, q.y - y) / Math.max(1, Math.hypot(q.x - p.x, q.y - p.y)), 0.75, 2.7);
  } else if (g === 2 && performance.now() - lastSend > 24) {
    lastSend = performance.now();
    send(0, (x - p.x0) / 50, (y - p.y0) / 50);
  } else if ([0, 3, 4].includes(g) && Math.hypot(x - p.x0, y - p.y0) > 6) {
    p.rotated = true;
    stage.yaw -= (x - p.x) * 0.012;
    stage.pitch = limit(stage.pitch + (y - p.y) * 7e-3, 0.25, 1.54);
    if (!g) send(0, 0);
  }
  p.x = x;
  p.y = y;
};
board.onpointerup = (e) => {
  let p = pressed.get(e.pointerId);
  pressed.delete(e.pointerId);
  if (!p) return;
  if (g === 2) send(0, 0, 0);
  if (held || !playing || data.result) return;
  if (!multi && !p.rotated) {
    if (g === 0) send(1);
    if (g >= 3) {
      let id = stage.pick(e.offsetX, e.offsetY);
      if (id == null) return;
      if (g === 3) {
        let side = seat % 2 ? -1 : 1;
        if (data.land[id] * side === 3) report("\uC774\uBBF8 \uAD81\uC804\uC774 \uC788\uC5B4\uC694");
        else if (data.reserve[seat] < 1) report("\uD589\uB3D9\uB825\uC744 \uCC44\uC6B0\uACE0 \uC788\uC5B4\uC694");
        else if (!near[id].some((j) => data.land[j] * side > 0)) report("\uB0B4 \uB545\uACFC \uB9DE\uB2FF\uC740 \uCE78\uC744 \uB204\uB974\uC138\uC694");
        else send(id);
      } else if (data.options.length && data.who === seat) send(3, id);
      else enlarge(id, 1100);
    }
  }
};
board.onpointercancel = () => {
  pressed.clear();
  if (!g) send(0, 0);
  if (g === 2) send(0, 0, 0);
};
board.onwheel = (e) => {
  if ([0, 3, 4].includes(g)) {
    e.preventDefault();
    stage.zoom = limit(stage.zoom * Math.exp(-1e-3 * e.deltaY), 0.75, 2.7);
  }
};
ui("#menu").onclick = () => parent.postMessage("dawn-exit", location.origin);
ui("#reset").onclick = reset;
ui("#sfx").onclick = (e) => {
  muted = !muted;
  e.target.textContent = muted ? "\uC18C\uB9AC \uB054" : "\uC18C\uB9AC \uCF2C";
};
ui("label input").onchange = async (e) => {
  let f = e.target.files[0];
  if (f) try {
    let im = await createImageBitmap(f);
    photo?.close();
    photo = im;
    if (!playing && g === 3) prepare();
  } catch {
    report("\uC0AC\uC9C4\uC744 \uBD88\uB7EC\uC62C \uC218 \uC5C6\uC5B4\uC694");
  }
};
function radar() {
  let c = map.getContext("2d");
  c.clearRect(0, 0, 168, 168);
  for (let s of data.spores) {
    c.beginPath();
    c.arc(84 + s.x * 6.8, 84 + s.z * 6.8, 6.8 * s.r, 0, 6.284);
    c.strokeStyle = "#ff6843";
    c.lineWidth = 3;
    c.stroke();
  }
  let dot = (p, k, r) => {
    c.fillStyle = k;
    c.beginPath();
    c.arc(84 + 6.8 * p.x, 84 + p.z * 6.8, r, 0, 6.284);
    c.fill();
  };
  data.herd.forEach((p) => dot(p, "#ff6745", 5));
  data.bloom.forEach((p) => dot(p, "#68efea", 4));
  data.hunters.forEach((p, i) => {
    dot(p, !p.heart ? "#76ffd0" : i === seat ? "#ffe796" : "#aaccfd", 7);
  });
}
function frame() {
  let ms = performance.now(), dt = limit((ms - old) * 1e-3, 0, 1);
  old = ms;
  if (queued || held) return;
  now += dt;
  if (playing && !online && !data.result) {
    lag += dt;
    while (lag >= 1 / 60) {
      game.step();
      lag -= 1 / 60;
    }
    data = game.read();
  }
  if (playing && data.cue !== lastCue) {
    lastCue = data.cue;
    if (g !== 3 || data.lastMove?.i === seat) {
      report(data.message, 620);
      if (g !== 4) chirp(g === 0 ? 160 : 540, true);
    }
  }
  let label = renderer.draw(data, seat, now, !playing, picked);
  if (playing) {
    if (g === 4 && !held) hand();
    if (g === 2) {
      radar();
      let delay = data.hunters[seat].special - data.elapsed;
      if (!data.result) other.textContent = delay > 0 ? "\uBC29\uC5B4\uB9C9 " + Math.ceil(delay) : "\uBC29\uC5B4\uB9C9";
    }
    if (data.result && name.hidden) {
      let key = "dawn_island_" + g + "_" + data.players, score = g === 3 ? data.scores[seat % 2] : data.scores[seat], best = score;
      try {
        best = Math.max(+(localStorage.getItem(key) || 0), score);
        localStorage.setItem(key, best);
      } catch {
      }
      name.hidden = false;
      name.textContent = data.result;
      prompt.textContent = label + " \xB7 \uAC1C\uC778 \uCD5C\uACE0 " + best;
      if (data.players === 1) controls("\uB2E4\uC2DC \uD558\uAE30", () => {
        choose2(g);
        primary.click();
      }, "\uCC98\uC74C\uC73C\uB85C", () => choose2(g));
      else controls("\uAC8C\uC784 \uC120\uD0DD", () => choose2(g));
    }
    screen.textContent = data.result || label;
  }
  stage.scene.render();
  if (dt > 0) {
    fp += dt;
    frames++;
    if (frames >= 70 || fp > 1.5) {
      let rate = frames / fp;
      resolution = limit(resolution + (rate < 46 ? -0.25 : rate > 57 ? 0.12 : 0), 0.77, Math.min(devicePixelRatio, 2));
      gpu.setHardwareScalingLevel(1 / resolution);
      frames = fp = 0;
    }
  }
}
document.onvisibilitychange = () => {
  if (document.hidden && playing) {
    pressed.clear();
    if (g === 2) send(0, 0, 0);
    if (!g) send(0, 0);
  }
  if (document.hidden && playing && !online && !held && !data.result && !data.ask) {
    held = true;
    standard();
    handKey = "";
    report("\uC77C\uC2DC\uC815\uC9C0", 9e5);
  }
  old = performance.now();
};
await ready;
gameNames.forEach((s, i) => {
  let b = document.createElement("button");
  b.textContent = s;
  b.onclick = () => choose2(i);
  menu.append(b);
});
new ResizeObserver(() => gpu.resize(true)).observe(board);
gpu.setHardwareScalingLevel(1 / resolution);
choose2(window.dawnGame);
gpu.runRenderLoop(frame);
document.querySelector("#opening").remove();

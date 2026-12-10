import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { UP, frameOf, rightOf } from './path';
import { Sim, R, FT, WT, WH, type Racer, type Prop } from './sim';
import { marbleCanvas } from './marbles';

const V3 = THREE.Vector3;
export type CamTarget = 'leader' | number;
export type CamView = 'chase' | 'top';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const basis = (f: ReturnType<typeof frameOf>) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.X, f.Y, f.Z));

/**
 * Draws a race. The scenery is built once per track; bind() attaches a fresh Sim
 * (its moving bodies and marbles) so the same view can be reused race after race.
 */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  readonly cam = new THREE.PerspectiveCamera(60, 1, 0.05, 500);
  target: CamTarget = 'leader';
  view: CamView = 'chase';
  private sim!: Sim;
  private sun!: THREE.DirectionalLight;
  private propObjs: { prop: Prop; obj: THREE.Object3D; ring?: THREE.MeshStandardMaterial; fade?: THREE.Material[] }[] = [];
  private marbles: { racer: Racer; mesh: THREE.Mesh }[] = [];
  private lamps: { mat: THREE.MeshStandardMaterial; glow: THREE.Sprite; pulse: number }[] = [];
  private boostTex!: THREE.CanvasTexture;
  private envTex: THREE.Texture;
  private built = new Map<string, Pick<View, 'scene'> & { sun: THREE.DirectionalLight; propObjs: View['propObjs']; lamps: View['lamps']; boostTex: THREE.CanvasTexture }>();
  private camPos = new V3(); private camLook = new V3(); private camUp = new V3(0, 1, 0);
  private snap = true;
  private finishHold = 0;
  private sphere = new THREE.SphereGeometry(R, 40, 28);

  constructor(readonly canvas: HTMLCanvasElement, sim: Sim) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.envTex = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.bind(sim);
    this.resize();
  }

  // ---------- scenery (built once per track, then reused) ----------
  private useTrack(sim: Sim) {
    const id = sim.spec.id;
    let b = this.built.get(id);
    if (!b) {
      const th = sim.spec.theme;
      this.scene = new THREE.Scene(); this.propObjs = []; this.lamps = [];
      const scene = this.scene;
      scene.environment = this.envTex; scene.environmentIntensity = 0.45;
      scene.background = canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, th.sky[0]); gr.addColorStop(0.55, th.sky[1]); gr.addColorStop(1, th.sky[2]); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
      scene.fog = new THREE.Fog(th.fog, 45, 150);
      scene.add(new THREE.HemisphereLight('#dff3ff', '#e8c9a0', 0.55));
      const sun = this.sun = new THREE.DirectionalLight('#fff4e0', 1.9);
      sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008;
      Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 });
      scene.add(sun, sun.target);
      this.buildTrack(sim); this.buildProps(sim); this.buildFinish(sim);
      b = { scene, sun, propObjs: this.propObjs, lamps: this.lamps, boostTex: this.boostTex };
      this.built.set(id, b);
    }
    for (const m of this.marbles) this.scene?.remove(m.mesh);
    ({ scene: this.scene, sun: this.sun, propObjs: this.propObjs, lamps: this.lamps, boostTex: this.boostTex } = b);
  }

  /** A ribbon through rows of point pairs. A row whose fourth item is false starts a new piece (gaps under drums). */
  private strip(rows: [THREE.Vector3, THREE.Vector3, number, boolean?][], mat: THREE.Material, shadow = true) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    rows.forEach(([A, B, v, join], i) => { pos.push(A.x, A.y, A.z, B.x, B.y, B.z); uv.push(0, v, 1, v); if (i && join !== false) { const o = (i - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = shadow; this.scene.add(m); return m;
  }

  private buildTrack(sim: Sim) {
    const S = sim.track.samples, scene = this.scene, th = sim.spec.theme;
    const floorTex = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = th.floor; g.fillRect(0, 0, w, h); g.fillStyle = th.stripe;
      for (let y = 0; y < h; y += 128) { g.beginPath(); g.moveTo(18, y + 20); g.lineTo(64, y + 70); g.lineTo(110, y + 20); g.lineTo(110, y + 44); g.lineTo(64, y + 94); g.lineTo(18, y + 44); g.fill(); }
      g.fillStyle = '#fff'; g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h);
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.anisotropy = 4;
    const DS = THREE.DoubleSide;
    const matFloor = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, envMapIntensity: 0.35, side: DS });
    const matSide = new THREE.MeshStandardMaterial({ color: th.side, roughness: 0.6, side: DS });
    const matGlass = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.1, transparent: true, opacity: 0.26, depthWrite: false, side: DS });
    const matCap = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.35, side: DS });
    const top: [THREE.Vector3, THREE.Vector3, number, boolean?][] = [], bot: typeof top = [];
    const side = () => [[], []] as (typeof top)[];
    const wl = side(), wo = side(), cap = side(), edge = side();
    for (const q of S) {
      const r = rightOf(q.h), hw = q.w / 2, v = q.s / 3, j0 = !q.open;
      const at = (l: number, y: number) => q.p.clone().addScaledVector(r, l).addScaledVector(UP, y);
      top.push([at(-hw - WT, 0.002), at(hw + WT, 0.002), v, j0]);
      bot.push([at(-hw - WT, -FT), at(hw + WT, -FT), v, j0]);
      [-1, 1].forEach((sg, j) => {
        wl[j].push([at(sg * hw, 0), at(sg * hw, WH), v, j0]);
        wo[j].push([at(sg * (hw + WT), 0), at(sg * (hw + WT), WH), v, j0]);
        cap[j].push([at(sg * hw, WH), at(sg * (hw + WT), WH), v, j0]);
        edge[j].push([at(sg * (hw + WT), -FT), at(sg * (hw + WT), 0.002), v, j0]);
      });
    }
    this.strip(top, matFloor); this.strip(bot, matSide);
    for (let j = 0; j < 2; j++) { this.strip(edge[j], matSide); this.strip(wl[j], matGlass); this.strip(wo[j], matGlass); this.strip(cap[j], matCap).castShadow = true; }
    for (const [s, dir] of [[0, -1], [sim.end, 1]] as const) {
      const T = sim.track.at(s), f = frameOf(T.fwd);
      const m = new THREE.Mesh(new THREE.BoxGeometry(T.w + 2 * WT, WH + FT, WT), dir > 0 ? matCap : matGlass);
      m.position.copy(T.p).addScaledVector(f.Z, dir * WT / 2).addScaledVector(f.Y, (WH - FT) / 2); m.quaternion.copy(basis(f)); scene.add(m);
    }
    // ground and support pillars
    let minY = Infinity; for (const q of S) minY = Math.min(minY, q.p.y);
    const groundY = minY - 7;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: th.ground, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = groundY; scene.add(ground);
    const matP = new THREE.MeshStandardMaterial({ color: th.pillar, roughness: 0.7 });
    for (let s = 3; s < sim.end - 1; s += 6) {
      const T = sim.track.at(s), topY = T.p.y - FT;
      if (S.some(q => q.p.y < topY - 0.3 && Math.hypot(q.p.x - T.p.x, q.p.z - T.p.z) < q.w / 2 + 1.2)) continue;
      const h = topY - groundY, m = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, h, 12), matP);
      m.position.set(T.p.x, groundY + h / 2, T.p.z); m.castShadow = true; scene.add(m);
    }
  }

  private buildProps(sim: Sim) {
    const scene = this.scene;
    const white = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.3 });
    const navy = new THREE.MeshStandardMaterial({ color: '#2a3a55', roughness: 0.35 });
    const yellowGlow = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb000', emissiveIntensity: 0.4 });
    const stripes = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8344e'; for (let x = -32; x < w; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, 0); g.lineTo(x + 32, 0); g.lineTo(x + 16, h); g.fill(); } });
    this.boostTex = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(8, 44); g.lineTo(32, 20); g.lineTo(56, 44); g.lineTo(56, 58); g.lineTo(32, 34); g.lineTo(8, 58); g.fill(); });
    this.boostTex.wrapS = this.boostTex.wrapT = THREE.RepeatWrapping;
    const boostMat = new THREE.MeshBasicMaterial({ map: this.boostTex, color: '#5ff2ff', transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const padMat = new THREE.MeshBasicMaterial({ color: '#0b5a7a', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const add = (prop: Prop, obj: THREE.Object3D, ring?: THREE.MeshStandardMaterial, fade?: THREE.Material[]) => { obj.traverse(o => { o.castShadow = true; }); scene.add(obj); this.propObjs.push({ prop, obj, ring, fade }); };

    for (const p of sim.props) {
      switch (p.kind) {
        case 'peg': {
          const g = new THREE.Group(); g.position.copy(p.pos);
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 14), white));
          const t = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 1.15, p.r * 1.15, 0.08, 14), navy); t.position.y = p.h / 2; g.add(t);
          add(p, g); break;
        }
        case 'bumper': {
          const g = new THREE.Group(); g.position.copy(p.pos);
          const ring = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb000', emissiveIntensity: 0.3 });
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 24), navy));
          const tor = new THREE.Mesh(new THREE.TorusGeometry(p.r + 0.02, 0.07, 10, 28), ring); tor.rotation.x = Math.PI / 2; tor.position.y = p.h / 2 - 0.08; g.add(tor);
          add(p, g, ring); break;
        }
        case 'prism': {
          const v = p.verts, c = v.reduce((a, x) => a.add(x), new V3()).multiplyScalar(1 / 6);
          const faces = [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]].map(fc => {
            const n = new V3().subVectors(v[fc[1]], v[fc[0]]).cross(new V3().subVectors(v[fc[2]], v[fc[0]]));
            const m = fc.reduce((a, k) => a.add(v[k]), new V3()).multiplyScalar(1 / fc.length);
            return n.dot(m.sub(c)) < 0 ? [...fc].reverse() : fc;
          });
          const pos: number[] = [];
          for (const fc of faces) for (let t = 1; t < fc.length - 1; t++) for (const k of [fc[0], fc[t], fc[t + 1]]) pos.push(v[k].x, v[k].y, v[k].z);
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.35 })); m.receiveShadow = true;
          add(p, m); break;
        }
        case 'divider': {
          const m = new THREE.Mesh(new THREE.BoxGeometry(p.size.x, p.size.y, p.size.z), white); m.position.copy(p.pos); m.quaternion.copy(p.quat);
          add(p, m); break;
        }
        case 'spinner': {
          const g = new THREE.Group();
          for (const [hx, hz] of [[p.rad, 0.07], [0.07, p.rad]]) {
            g.add(new THREE.Mesh(new THREE.BoxGeometry(hx * 2, 0.4, hz * 2), navy));
            for (const sg of [-1, 1]) {
              const t = new THREE.Mesh(new THREE.BoxGeometry(hx > hz ? 0.16 : 0.15, 0.42, hx > hz ? 0.15 : 0.16), yellowGlow);
              t.position.set(hx > hz ? sg * (p.rad - 0.08) : 0, 0, hx > hz ? 0 : sg * (p.rad - 0.08)); g.add(t);
            }
          }
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 20), yellowGlow));
          add(p, g); break;
        }
        case 'bar': {
          const mat = p.style === 'gate' ? new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.4 }) : p.style === 'slider' ? new THREE.MeshStandardMaterial({ color: '#2f6fe8', roughness: 0.35 }) : navy;
          add(p, new THREE.Mesh(new THREE.BoxGeometry(p.half.x * 2, p.half.y * 2, p.half.z * 2), mat)); break;
        }
        case 'hammer': {
          // static gantry over the track, then the swinging arm and its wedge head
          const fr = new THREE.Group(); fr.position.copy(p.frame.pivot); fr.quaternion.copy(p.frame.quat); scene.add(fr);
          const top = p.len + 0.33;
          for (const sg of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, top + 0.4, 0.16), navy); post.position.set(sg * (p.frame.span + 0.12), -(top + 0.4) / 2 + 0.2, 0); post.castShadow = true; fr.add(post); }
          const beam = new THREE.Mesh(new THREE.BoxGeometry(p.frame.span * 2 + 0.4, 0.18, 0.2), navy); beam.position.y = 0.14; fr.add(beam);
          const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 16), yellowGlow); axle.rotation.x = Math.PI / 2; fr.add(axle);
          const g = new THREE.Group();
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, p.len, 0.1), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.4 }));
          arm.position.y = -p.len / 2; g.add(arm);
          g.add(new THREE.Mesh(new ConvexGeometry(p.head), new THREE.MeshStandardMaterial({ color: '#e8344e', roughness: 0.3, metalness: 0.2 })));
          add(p, g); break;
        }
        case 'drum': {
          const g = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: '#d9a52b', roughness: 0.3, metalness: 0.6 });
          const glass = new THREE.MeshStandardMaterial({ color: '#cfefff', roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
          const tube = new THREE.Mesh(new THREE.CylinderGeometry(p.rad + 0.06, p.rad + 0.06, p.len, 48, 1, true), glass); tube.rotation.x = Math.PI / 2; g.add(tube);
          for (let k = 0; k <= 4; k++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(p.rad + 0.1, 0.07, 8, 48), brass); ring.position.z = -p.len / 2 + k * p.len / 4; g.add(ring); }
          for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, p.len), brass); rib.position.set((p.rad + 0.1) * Math.cos(a), (p.rad + 0.1) * Math.sin(a), 0); g.add(rib); }
          const finM = new THREE.MeshStandardMaterial({ color: '#e8344e', roughness: 0.4 });
          for (const fn of p.fins) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, fn.h, fn.len), finM), r = p.rad - fn.h / 2;
            m.position.set(r * Math.cos(fn.a), r * Math.sin(fn.a), fn.z);
            m.quaternion.setFromAxisAngle(new V3(0, 0, 1), fn.a - Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), fn.yaw)); g.add(m);
          }
          const seg = Math.PI * 2 / p.lip.gaps;
          for (let k = 0; k < p.lip.gaps; k++) {
            const lip = new THREE.Mesh(new THREE.RingGeometry(p.rad - p.lip.h, p.rad + 0.06, 24, 1, k * seg + p.lip.gapA / 2, seg - p.lip.gapA), new THREE.MeshStandardMaterial({ color: '#2a3a55', side: THREE.DoubleSide }));
            lip.position.z = p.len / 2 - 0.08; g.add(lip);
          }
          add(p, g);
          const cap = new THREE.Mesh(new THREE.RingGeometry(p.rad - 0.6, p.rad + 0.18, 40, 1, -Math.PI / 2 + p.cap.open, Math.PI * 2 - 2 * p.cap.open), new THREE.MeshStandardMaterial({ color: '#d9a52b', roughness: 0.3, metalness: 0.6, side: THREE.DoubleSide }));
          cap.position.copy(p.cap.c); cap.quaternion.copy(p.cap.q); scene.add(cap);
          break;
        }
        case 'piston': {
          const top = canvasTex(64, 64, (c, w) => { c.fillStyle = '#ffd23f'; c.fillRect(0, 0, w, w); c.fillStyle = '#1b2333'; for (let x = -w; x < w; x += 16) { c.beginPath(); c.moveTo(x, w); c.lineTo(x + 8, w); c.lineTo(x + w + 8, 0); c.lineTo(x + w, 0); c.fill(); } });
          const side = new THREE.MeshStandardMaterial({ color: '#8b97a8', roughness: 0.35, metalness: 0.5 }), topM = new THREE.MeshStandardMaterial({ map: top, roughness: 0.5 });
          add(p, new THREE.Mesh(new THREE.BoxGeometry(p.size, p.hh * 2, p.size), [side, side, topM, side, side, side]));
          const pad = new THREE.Mesh(new THREE.PlaneGeometry(p.size + 0.08, p.size + 0.08), new THREE.MeshBasicMaterial({ color: '#2b2f38' }));
          pad.position.copy(p.pad.p); pad.quaternion.copy(p.pad.q).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), -Math.PI / 2)); pad.translateZ(0.006); scene.add(pad);
          break;
        }
        case 'wheel': {
          const fr = new THREE.Group(); fr.position.copy(p.frame.hub); fr.quaternion.copy(p.frame.q); scene.add(fr);
          for (const sg of [-1, 1]) for (const lean of [-1, 1]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, p.rad + 0.6, 0.12), navy); leg.position.set(sg * (p.frame.span + 0.1), -(p.rad + 0.13) / 2 - 0.1, lean * 0.35); leg.rotation.x = lean * 0.3; leg.castShadow = true; fr.add(leg);
          }
          const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: '#2f6fe8', roughness: 0.45 }), gold = yellowGlow.clone();
          const hw = Math.max(...p.paddles.map(d => Math.abs(d.x) + d.hx)), n = p.paddles.length;
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, hw * 2 + 0.3, 20), gold); hub.rotation.z = Math.PI / 2; g.add(hub);
          p.paddles.forEach((d, k) => {
            const a = k * Math.PI * 2 / n, r = (0.25 + p.rad) / 2, pad = new THREE.Mesh(new THREE.BoxGeometry(d.hx * 2, p.rad - 0.25, 0.1), wood);
            pad.position.set(d.x, r * Math.cos(a), r * Math.sin(a)); pad.rotation.x = a; g.add(pad);
          });
          for (const sg of [-1, 1]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(p.rad - 0.05, 0.05, 8, 40), gold); rim.rotation.y = Math.PI / 2; rim.position.x = sg * hw; g.add(rim); }
          add(p, g, undefined, [wood, gold]); break;
        }
        case 'flipper': {
          add(p, new THREE.Mesh(new ConvexGeometry(p.pts), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.25, emissive: '#e8344e', emissiveIntensity: 0.25 }))); break;
        }
        case 'boost': {
          const rows = (h: number) => { const r: [THREE.Vector3, THREE.Vector3, number][] = []; for (let x = 0; x <= p.len + 1e-6; x += 0.25) r.push([sim.track.point(p.s + x, p.l - p.w / 2, h), sim.track.point(p.s + x, p.l + p.w / 2, h), -x]); return r; };
          this.strip(rows(0.008), padMat, false); this.strip(rows(0.014), boostMat, false);
          break;
        }
      }
    }
  }

  private buildFinish(sim: Sim) {
    const scene = this.scene, T0 = sim.track.at(sim.slotStart), TE = sim.track.at(sim.end), f = frameOf(TE.p.clone().sub(T0.p));
    const q = basis(f), len = sim.end - sim.slotStart;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.5, len + 0.6), new THREE.MeshStandardMaterial({ color: '#2a3a55', roughness: 0.5 }));
    plinth.position.copy(T0.p).lerp(TE.p, 0.5).addScaledVector(f.Y, -0.3).addScaledVector(f.Z, 0.15); plinth.quaternion.copy(q); plinth.receiveShadow = true; scene.add(plinth);
    const checker = canvasTex(512, 96, (g, w, h) => {
      for (let x = 0; x < w; x += 24) for (let y = 0; y < h; y += 24) { g.fillStyle = ((x + y) / 24) % 2 ? '#111' : '#fff'; g.fillRect(x, y, 24, 24); }
      g.fillStyle = '#ff6a1f'; g.fillRect(126, 14, 260, 68); g.fillStyle = '#fff'; g.font = '46px Bungee, Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FINISH', 256, 52);
    });
    const arch = new THREE.Group(); arch.position.copy(T0.p); arch.quaternion.copy(q); scene.add(arch);
    const postM = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.4 });
    for (const sg of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.16), postM); post.position.set(sg * 1.7, 1.15, 0); post.castShadow = true; arch.add(post); }
    const bm = new THREE.MeshStandardMaterial({ map: checker });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.66, 0.08), [postM, postM, postM, postM, bm, bm]); banner.position.set(0, 2.2, 0); arch.add(banner);
    const glowTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
    const disc = (txt: string) => canvasTex(128, 128, (g, w) => {
      g.fillStyle = '#2a3a55'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 4, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke();
      g.fillStyle = '#fff'; g.font = `${w * 0.5}px Bungee, Rubik, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, w / 2 + 4);
    });
    for (let k = 0; k < sim.racers.length; k++) {
      const P0 = sim.track.at(sim.end - R - k * 2 * R), base = P0.p.clone().addScaledVector(f.Y, -0.05);
      const mat = new THREE.MeshStandardMaterial({ color: '#3a4660', emissive: '#000', roughness: 0.3 });
      for (const sg of [-1, 1]) { const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 20), mat); lamp.position.copy(base).addScaledVector(f.X, sg * 0.98); lamp.quaternion.copy(q); scene.add(lamp); }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.copy(base).addScaledVector(f.X, 0.98).addScaledVector(UP, 0.12); scene.add(glow);
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: disc(String(k + 1)), depthWrite: false }));
      tag.position.copy(base).addScaledVector(f.X, 1.55).addScaledVector(UP, 0.3); tag.scale.setScalar(0.4); scene.add(tag);
      this.lamps.push({ mat, glow, pulse: 0 });
    }
  }

  // ---------- per race ----------
  bind(sim: Sim) {
    this.useTrack(sim);
    this.sim = sim;
    // moving props come in the same order for the same track, so swap in the new bodies
    let k = 0;
    for (const p of sim.props) { if (p.kind === 'boost') continue; this.propObjs[k].prop = p; k++; }
    for (const m of this.marbles) { (m.mesh.material as THREE.MeshPhysicalMaterial).map?.dispose(); (m.mesh.material as THREE.Material).dispose(); }
    this.marbles = sim.racers.map((racer, i) => {
      const tex = new THREE.CanvasTexture(marbleCanvas(racer, i + 1)); tex.colorSpace = THREE.SRGBColorSpace;
      const glass = racer.pattern === 'glass';
      const mesh = new THREE.Mesh(this.sphere, new THREE.MeshPhysicalMaterial({ map: tex, roughness: glass ? 0.04 : 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, transparent: glass, opacity: glass ? 0.82 : 1 }));
      mesh.castShadow = true; this.scene.add(mesh); return { racer, mesh };
    });
    for (const L of this.lamps) { L.mat.color.set('#3a4660'); L.mat.emissive.set('#000'); L.glow.material.opacity = 0; L.pulse = 0; }
    sim.on('finish', r => { this.lightLamp(r.place - 1, r.color); if (this.target === 'leader') this.finishHold = 2.8; });
    this.snap = true; this.finishHold = 0;
  }

  private lightLamp(k: number, color: string) {
    const L = this.lamps[k]; if (!L) return;
    L.mat.color.set(color); L.mat.emissive.set(color); L.mat.emissiveIntensity = 1.6;
    L.glow.material.color.set(color); L.glow.material.opacity = 0.55; L.pulse = 1;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = w < h ? 72 : 58; this.cam.updateProjectionMatrix();
  }

  // ---------- camera ----------
  private followView(r: Racer) {
    const T = this.sim.track, a = T.at(r.s - 1.5), b = T.at(r.s + 2), dir = b.p.clone().sub(a.p); dir.y = 0; dir.normalize();
    const p = r.body.translation(), mp = new V3(p.x, p.y, p.z);
    return { pos: mp.clone().addScaledVector(dir, -3.8).addScaledVector(UP, 2.1), look: mp.addScaledVector(dir, 1.8).addScaledVector(UP, 0.1), up: UP };
  }
  private finishView() {
    const T = this.sim.track.at(this.sim.end - 1.6), f = frameOf(T.fwd);
    return { pos: T.p.clone().addScaledVector(f.X, 3.4).addScaledVector(UP, 4.2).addScaledVector(f.Z, -3.6), look: T.p.clone().addScaledVector(f.X, 0.4).addScaledVector(f.Z, 0.2), up: UP };
  }
  private startView() {
    const T = this.sim.track.at(0), a = this.sim.track.at(7).p;
    return { pos: T.p.clone().addScaledVector(T.fwd, -3.2).addScaledVector(UP, 4.2), look: a.addScaledVector(UP, -1.2), up: UP };
  }
  private topView(pts: THREE.Vector3[], refS: number) {
    const c = pts.reduce((a, p) => a.add(p), new V3()).multiplyScalar(1 / pts.length);
    const spread = Math.max(0, ...pts.map(p => Math.hypot(p.x - c.x, p.z - c.z)));
    const dir = this.sim.track.at(refS + 3).p.sub(this.sim.track.at(refS - 2).p); dir.y = 0; dir.normalize();
    const h = Math.min(32, 7 + spread * 2.2) * (this.cam.aspect < 1 ? 1 : 0.75);
    c.addScaledVector(dir, 1.5 + h * 0.08);
    return { pos: c.clone().addScaledVector(UP, h).addScaledVector(dir, -0.05 * h), look: c, up: dir };
  }
  private camTarget() {
    const sim = this.sim, pre = sim.state === 'ready' || sim.state === 'countdown';
    const lead = sim.ranking.find(r => !r.fin);
    const pos = (r: Racer) => { const p = r.body.translation(); return new V3(p.x, p.y, p.z); };
    if (this.view === 'top') {
      const finishTop = () => this.topView([sim.track.at(sim.slotStart).p, sim.track.at(sim.end).p], sim.end - 2);
      if (pre) return this.topView(sim.racers.map(pos), 3);
      if (this.target === 'leader') {
        if (this.finishHold > 0 || !lead) return finishTop();
        return this.topView(sim.racers.filter(r => !r.fin && lead.s - r.s < 14).map(pos), lead.s);
      }
      const r = sim.racers[this.target]; return r.fin ? finishTop() : this.topView([pos(r)], r.s);
    }
    if (pre) return this.startView();
    if (this.target === 'leader') return this.finishHold > 0 || !lead ? this.finishView() : this.followView(lead);
    const r = sim.racers[this.target]; return r.fin ? this.finishView() : this.followView(r);
  }

  render(dt: number) {
    this.finishHold = Math.max(0, this.finishHold - dt);
    const t = this.camTarget();
    if (this.snap) { this.camPos.copy(t.pos); this.camLook.copy(t.look); this.camUp.copy(t.up); this.snap = false; }
    this.camPos.lerp(t.pos, 1 - Math.exp(-dt * 6)); this.camLook.lerp(t.look, 1 - Math.exp(-dt * 9)); this.camUp.lerp(t.up, 1 - Math.exp(-dt * 5)).normalize();
    this.cam.position.copy(this.camPos); this.cam.up.copy(this.camUp); this.cam.lookAt(this.camLook);
    this.sun.target.position.copy(this.camLook); this.sun.position.copy(this.camLook).add(new V3(7, 16, 5));
    for (const { racer, mesh } of this.marbles) { mesh.position.copy(racer.body.translation() as THREE.Vector3Like); mesh.quaternion.copy(racer.body.rotation() as THREE.QuaternionLike); }
    for (const o of this.propObjs) {
      const p = o.prop;
      if ('body' in p) { o.obj.position.copy(p.body.translation() as THREE.Vector3Like); o.obj.quaternion.copy(p.body.rotation() as THREE.QuaternionLike); }
      if (o.fade) {
        // a paddle wheel goes see-through when the camera passes through it
        const rel = this.cam.position.clone().sub(o.obj.position), ax = new V3(1, 0, 0).applyQuaternion(o.obj.quaternion);
        const off = rel.clone().addScaledVector(ax, -rel.dot(ax)).length(), rad = (o.prop as { rad: number }).rad;
        const op = Math.min(1, Math.max(0.12, (off - rad - 0.2) / 1.4));
        for (const m of o.fade) { if (m.transparent !== op < 1) { m.transparent = op < 1; m.depthWrite = op >= 1; m.needsUpdate = true; } m.opacity = op; }
      }
      if (p.kind === 'bumper' && o.ring) { p.flash = Math.max(0, p.flash - dt * 3); o.ring.emissiveIntensity = 0.3 + p.flash * 3; o.obj.scale.setScalar(1 + p.flash * 0.08); }
    }
    this.boostTex.offset.y = (this.boostTex.offset.y + dt * 2.5) % 1;
    for (const L of this.lamps) if (L.pulse) { L.pulse = Math.max(0, L.pulse - dt); L.glow.scale.setScalar(1 + Math.sin(performance.now() / 120) * 0.15 * L.pulse + 0.2 * L.pulse); }
    this.renderer.render(this.scene, this.cam);
  }

  snapCamera() { this.snap = true; }
}

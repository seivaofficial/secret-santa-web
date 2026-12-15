import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const PI = Math.PI;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

// A satin ribbon swept along a curve. A rounded cross section makes both
// rolled edges catch light when the bow moves.
function ribbon(steps: number, sample: (u: number, s: number) => Vector3) {
  const pos: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  const values = [-1, -0.985, -0.96, -0.87, -0.69, -0.5, -0.25, 0, 0.25, 0.5, 0.69, 0.87, 0.96, 0.985, 1];
  const n = values.length;
  for (let i = 0; i <= steps; i++) {
    for (const [j, s] of values.entries()) {
      const p = sample(i / steps, s);
      pos.push(p.x, p.y, p.z);
      uv.push(i / steps, s);
      if (i && j) {
        const k = i * n + j;
        ix.push(k - n - 1, k - n, k, k - n - 1, k, k - 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

function round(s: number) {
  return 0.02 * (1 - s * s) + 0.009 * Math.min(1, (1 - Math.abs(s)) * 24);
}

// Two intersecting bands following the rounded edges of the box.
function band(halfDepth: number, halfHeight: number, radius: number, lid: boolean) {
  return ribbon(lid ? 36 : 24, (u, s) => {
    const phase = u * (lid ? 6 : 3.84);
    const angle = ((Math.min(1, phase) + Math.max(0, Math.min(1, phase - 3)) - 1) * PI) / 2;
    const rise = Math.min(1, Math.max(0, (phase - 1) / 2));
    const y = (2 * rise - 1) * (halfHeight - radius);
    const z = (halfDepth - radius) * Math.min(1, 3 - phase / 2);
    const r = radius + 0.005 + round(s);
    return v(s * (lid ? 0.258 : 0.246), y + r * Math.sin(angle), z + r * Math.cos(angle));
  });
}

function bezier(u: number, a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
  const t = 1 - u;
  return a
    .clone()
    .multiplyScalar(t * t * t)
    .addScaledVector(b, 3 * t * t * u)
    .addScaledVector(c, 3 * t * u * u)
    .addScaledVector(d, u * u * u);
}

// Loops rise from behind the knot and curl back in front of it.
function loop(side: number) {
  const bend = side === 1 ? 0.058 : 0.018;
  return ribbon(56, (u, s) => {
    const f = 0.5 + 0.5 * s;
    const offset = Math.sin(u * PI);
    const shoulder = v(1.02 - 0.3 * f, 0.606 + bend - 0.15 * f, -0.37 + 0.6 * f);
    const p =
      u < 0.55
        ? bezier(
            u / 0.55,
            v(0.053, 0.246, -0.092 + 0.318 * f),
            v(0.22, 0.62 - 0.36 * f, -0.54 + 0.61 * f),
            v(0.842 - 0.21 * f, 1.254 + bend - 0.32 * f, -0.53 + 0.635 * f),
            shoulder,
          )
        : bezier(
            (u - 0.55) / 0.45,
            shoulder,
            v(1.144 - 0.28 * f, 0.193 + 0.159 * f, 0.015 + 0.313 * f),
            v(0.476, 0.16 + 0.227 * f, 0.16 + 0.179 * f),
            v(0.062, 0.155, 0.14 + 0.193 * f),
          );
    p.x += round(s) * offset;
    p.y += 0.05 + round(s) * 2.27 * Math.cos(u * PI);
    p.y += 0.016 * Math.sin(s * 4.0 + u * 4.5);
    p.z += round(s) * 0.56;
    p.x *= side;
    return p;
  }).rotateY(0.3);
}

function fold(side: number) {
  return ribbon(46, (u, s) => {
    const f = 0.5 + 0.5 * s;
    const shoulder = v(1.14 - 0.12 * f, 0.223 + 0.049 * f + 0.027 * side, -0.11 + 0.458 * f);
    const p =
      u < 0.5
        ? bezier(
            u * 2,
            v(0.06, 0.14, 0.2 + 0.19 * f),
            v(0.43, 0.27 + 0.02 * f, -0.223 + 0.564 * f),
            v(1.06, 0.516 - 0.243 * f, -0.08 + 0.51 * f),
            shoulder,
          )
        : bezier(
            (u - 0.5) * 2,
            shoulder,
            v(1.22 - 0.06 * f, 0.023, 0.09 + 0.36 * f),
            v(0.47, 0.073, 0.1 + 0.3 * f),
            v(0.06, 0.12, 0.05 + 0.22 * f),
          );
    p.x += round(s) * Math.sin(u * PI);
    p.y += 0.018 + round(s) * 1.22 * Math.cos(u * PI);
    p.x *= side;
    return p;
  }).rotateY(0.3);
}

function tail(side: number) {
  return ribbon(44, (u, s) => {
    const t = u - Math.max(0, u * 3 - 2) * 0.115 * (1 - Math.abs(s));
    const p = bezier(
      t,
      v(0.09, 0.15, 0.15),
      v(0.42, 0.01, 0.73),
      v(0.79, 0.56, 1.16),
      v(0.799, -0.32 + (side === 1 ? 0.137 : 0), 1.29),
    );
    p.x += 0.188 * s;
    p.z += -0.055 * s * (1 - t) + round(s) * t;
    p.y += round(s) * (1 - t) + 0.091 * s + 0.067 * t * side;
    p.x *= side;
    return p;
  });
}

// A pillow-shaped star with rounded tips, modelled in concentric rings.
function star() {
  const corners = Array.from({ length: 10 }, (_, i) => {
    const a = (i * PI) / 5;
    return v(Math.sin(a), Math.cos(a), 0).multiplyScalar(i % 2 ? 0.51 : 1.1);
  });
  const rim: Vector3[] = [];
  corners.forEach((p, i) => {
    const p0 = p.clone().lerp(corners[(i + 9) % 10], 0.24);
    const p1 = p.clone().lerp(corners[(i + 1) % 10], 0.24);
    for (let k = 0; k < 7; k++) {
      const u = k / 6;
      rim.push(p0.clone().lerp(p, u).lerp(p.clone().lerp(p1, u), u));
    }
  });
  const shape = new BufferGeometry();
  const pos: number[] = [],
    ix: number[] = [];
  const n = rim.length;
  for (let i = 0; i <= 22; i++) {
    const a = (i * PI) / 22;
    rim.forEach(({ x, y }, j) => {
      pos.push(x * Math.sin(a), y * Math.sin(a), 0.38 * Math.cos(a));
      if (i) {
        const k = i * n + j,
          next = i * n + ((j + 1) % n);
        ix.push(k - n, next - n, next, k - n, next, k);
      }
    });
  }
  shape.setAttribute("position", new Float32BufferAttribute(pos, 3));
  shape.setIndex(ix);
  shape.computeVertexNormals();
  return shape;
}

const vertexShader = `
  varying vec3 p;
  varying vec3 n;
  varying vec2 tex;
  void main() {
    p = position;
    n = normalMatrix * normal;
    tex = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

// Analytic softboxes, edge glints and occlusion. No HDR download or shadow
// maps, so the same lighting works on low-memory phone GPUs.
const fragmentShader = `
  varying vec3 p;
  varying vec3 n;
  varying vec2 tex;
  // surface: 0 paper, 1 wrap, 2 bow, 3 knot, 4 star.
  uniform float surface;
  uniform float lid;
  uniform float light;
  float shine(vec3 N, vec3 L, float tightness) {
    return pow(max(0.,dot(N,normalize(L))),tightness);
  }
  vec3 gold(float k) {
    vec3 base = mix(vec3(.46,.106,.02),vec3(1.01,.64,.069),smoothstep(.01,.67,k));
    return mix(base,vec3(1.,1.,.85),smoothstep(.67,1.11,k));
  }
  void main() {
    vec3 N = normalize(n)*(gl_FrontFacing ? 1. : -1.);
    float key = shine(N,vec3(-.55, .78, .64),1.);
    float glare = shine(N,vec3(-.51,.44,.84),12.);
    float bounce = shine(N,vec3(.81,.20,.74),8.);
    float edge = 1.-smoothstep(.001,.29,N.z);
    float halo = shine(N,vec3(.66,.77,.1),5.);
    float shade = (1.-light) * (1.-lid)*smoothstep(.34,.73,p.y);
    vec3 col;
    if (surface < .5) {
      float k = clamp(.14 + key*.64 + N.y*.12 + glare*.12 + p.y*.18 - p.x*.13,0.,1.);
      float back = (1.-smoothstep(.15,.98,p.z));
      col = mix(vec3(.53,.001,.077), vec3(1.22,.118,.052),k);
      col += (glare*.12 + shine(N,vec3(-.54,.56,.79),54.)*.23) * vec3(.35,.91,.73);
      col += vec3(.44,.17,.22) * bounce * (.26 + .5*back) + vec3(.069,.032,.094)*back;
      col += vec3(.48,.38,.36) * edge*.61 + vec3(.67,.68,.72) * halo*.75;
      col += vec3(.38,.33,.42)*shine(N,vec3(-.99,.12,.32),5.);
      col += vec3(.38,.33,.42)*shine(N,vec3(.95,.24,-.06),28.);
      col += .076*smoothstep(.37,1., -p.x) * vec3(1.,.65,.58);
      col *= 1. - .52*shade;
      float seam = min(abs(p.x),abs(p.z));
      col *= 1.-.30*(1.-smoothstep(.24,.32,seam));
      if (lid == 0.) {
        // Tiny foil stars emerge from the red wrapping as the light moves.
        vec2 st = vec2(p.z>.89 ? p.x : p.z,p.y);
        vec2 cell = fract((st+vec2(.035,.19))*vec2(2.1,2.4))-.5;
        float dim = min(abs(cell.x),abs(cell.y));
        float star = length(cell)*(1.+dim*15.);
        float pattern = (1.-smoothstep(.098,.145,star)) * smoothstep(.012,.072,length(cell))*.55;
        float dot1 = length(abs(cell)-vec2(.25));
        pattern += .32*(1.-smoothstep(.013,.033,dot1));
        col += vec3(.61,.34,.093)*pattern*.65;
        float r = max(abs(p.x)/1.11,abs(p.z));
        float glow = smoothstep(.55,.77,p.y)*light;
        col += glow * vec3(.55,.36,.052);
        col = mix(col,vec3(1.,1.,.82),glow*(1.-smoothstep(.86,.94,r)));
      } else {
        col += light * vec3(1.,.51,.12) * (1.-smoothstep(-.25,-.10,p.y));
        col *= 1. - .49*smoothstep(.08,.22,p.y)*exp(-dot(p.xz,p.xz));
        col *= 1. - .31*smoothstep(.95,1.11,p.z)*(1. - smoothstep(.17,.30,abs(abs(p.x)-.775)))*smoothstep(-.15,.23,p.y);
      }
    } else {
      float s = surface == 3. ? p.x*4.1 : tex.y;
      float k = .407 + .27*key + .26*glare + .34*bounce + .17*N.y;
      k += .27*shine(N,vec3(-.11,.79,.75),14.);
      k += .18*shine(N,vec3(.74,-.32,.71),23.);
      k += .23*edge + .27*halo;
      k += .086*cos(5.*s+.6);
      if(surface > 1.) k += .078*cos(10.*s + p.y*5.)*cos(p.x*6.);
      k = (k-.69)*1.26+.642;
      if(surface == 1.) k += -.24*shade + .072*tex.x*mix(.64,1.,lid) - .086*s - .18*lid*exp(-dot(p.xz,p.xz)*1.7);
      if(surface == 2.) k -= .23*(1.-smoothstep(.09,.4,p.y)) + .14*(1.-smoothstep(.04,.45,abs(p.x)));
      if(surface != 3.) {
        k += .14*smoothstep(.92,.99,abs(s));
        k += .16*(1.-smoothstep(.00,.045,abs(abs(s)-.857)));
      }
      col = gold(k);
      if(surface == 4.) {
        float glint = shine(N,vec3(-.2,.23,1.),11.);
        col = gold(.53 + .26*key+.12*edge+.53*glint+.24*bounce+.17*halo+.21*N.y);
      }
    }
    gl_FragColor = vec4(clamp(col,0.,1.),1.);
  }
`;

function build() {
  const scene = new Scene();
  const box = new Group();
  const lid = new Group();
  const base = new Group();
  scene.add(box);
  box.add(lid, base);
  const light = { value: 0 };
  const materials: ShaderMaterial[] = [];
  const geometries: BufferGeometry[] = [];
  function material(surface: number, isLid: boolean) {
    const m = new ShaderMaterial({
      uniforms: { surface: { value: surface }, lid: { value: isLid ? 1 : 0 }, light },
      side: DoubleSide,
      vertexShader,
      fragmentShader,
    });
    materials.push(m);
    return m;
  }
  function add(group: Group | Scene, g: BufferGeometry, m: ShaderMaterial) {
    geometries.push(g);
    const mesh = new Mesh(g, m);
    group.add(mesh);
    return mesh;
  }
  for (const group of [base, lid]) {
    const top = group === lid;
    const w = top ? 1.21 : 1.11,
      d = top ? 1.1 : 1,
      h = top ? 0.233 : 0.75,
      r = top ? 0.092 : 0.122;
    add(group, new RoundedBoxGeometry(2 * w, 2 * h, 2 * d, 5, r), material(0, top));
    const satin = material(1, top);
    for (const side of [-1, 1]) {
      add(group, band(d, h, r, top), satin).rotation.y = side === 1 ? 0 : PI;
      add(group, band(w, h, r, top), satin).rotation.y = (side * PI) / 2;
    }
  }
  const bow = material(2, true);
  for (const side of [-1, 1]) {
    add(lid, loop(side), bow).position.y = 0.223;
    add(lid, fold(side), bow).position.y = 0.236;
    add(lid, tail(side), bow).position.y = 0.236;
  }
  const knot = add(lid, new RoundedBoxGeometry(0.48, 0.456, 0.539, 6, 0.2), material(3, true));
  knot.position.set(0.099, 0.529, 0.245);
  knot.rotation.set(-0.072, 0.5, 0.13);
  base.position.y = -0.62;
  const ornament = add(scene, star(), material(4, false));
  const camera = new OrthographicCamera(-2.15, 2.15, 1.81, -1.81, 0.1, 20);
  camera.position.set(0, 2.85, 10);
  camera.lookAt(0, 0, 0);
  function pose(time: number, amount: number, anticipation: number) {
    light.value = Math.min(amount * 2, 1);
    box.scale.setScalar(1 - 0.304 * amount - 0.042 * anticipation);
    box.rotation.y = -0.532 + Math.sin(time * 0.77) * 0.085 + 0.095 * amount;
    box.rotation.z = 0.018 * Math.sin(time * 1.08) - 0.035 * amount + 0.045 * anticipation;
    box.position.set(
      -0.08 * amount,
      0.098 + 0.021 * Math.sin(time * 1.43) - 0.52 * amount - 0.047 * anticipation,
      0,
    );
    lid.position.set(0.39 * amount, 0.36 + 1.26 * amount + 0.025 * amount * Math.sin(time * 2), -0.19 * amount);
    lid.rotation.set(-0.151 * amount, -0.2 * amount, -0.153 * amount);
    const rising = Math.max(0, amount * 1.45 - 0.45);
    ornament.visible = rising > 0;
    ornament.scale.setScalar(0.326 * rising);
    ornament.position.set(-0.307 * rising, 0.304 + 0.456 * rising + 0.058 * Math.sin(time * 1.9), 2.35);
    ornament.rotation.set(
      -0.25,
      0.28 * Math.sin(0.98 * time) - 0.23 + 4.2 * (1 - rising),
      0.22 + 0.07 * Math.sin(time * 1.78),
    );
  }
  return {
    scene,
    camera,
    pose,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

// The owner keeps a still frame mounted while the optional renderer loads.
// A separate canvas lets a suspended WebView discard the context safely.
export function mount(host: HTMLSpanElement, opened: boolean) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) return null;

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2.3, window.devicePixelRatio || 1));
  renderer.setSize(264, 222, false);
  const model = build();
  const startTime = performance.now();
  let last = -Infinity,
    frame = 0;
  let amount = opened ? 1 : 0,
    from = amount,
    started = -Infinity;
  let onScreen = true,
    disposed = false;

  function draw(now: number) {
    const elapsed = Math.max(0, now - started);
    const moving = elapsed < 740;
    // A gentle squeeze, a quick release, then a single short settle.
    const squeeze = opened && elapsed < 220 ? Math.sin((PI * elapsed) / 220) : 0;
    if (opened) {
      const t = Math.min(1, Math.max(0, (elapsed - 90) / 620));
      const lift = 1 - (1 - t) ** 3.4 * Math.cos(t * 5.3);
      amount = from + (1 - from) * lift;
    } else {
      const t = Math.min(1, elapsed / 355);
      amount = from * (1 - t * t * (3 - 2 * t));
    }
    if (moving || now - last >= 1000 / 30 - 1) {
      last = now;
      model.pose((now - startTime) / 1000, amount, squeeze);
      renderer.render(model.scene, model.camera);
    }
    frame = requestAnimationFrame(draw);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (onScreen && !document.hidden && !disposed) frame = requestAnimationFrame(draw);
  }
  const observer =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
          onScreen = entry.isIntersecting;
          update();
        });
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    document.removeEventListener("visibilitychange", update);
    cancelAnimationFrame(frame);
    canvas.removeEventListener("webglcontextlost", dispose);
    canvas.remove();
    delete host.dataset.ready;
    model.dispose();
    renderer.dispose();
    if (!context?.isContextLost()) renderer.forceContextLoss();
  }
  draw(startTime);
  update();
  host.appendChild(canvas);
  host.dataset.ready = "true";
  document.addEventListener("visibilitychange", update);
  observer?.observe(host);
  canvas.addEventListener("webglcontextlost", dispose, { once: true });
  return {
    setOpen(value: boolean) {
      if (value === opened) return;
      opened = value;
      from = amount;
      started = performance.now();
    },
    dispose,
  };
}

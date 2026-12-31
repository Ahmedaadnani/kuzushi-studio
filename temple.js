/* The temple.
   1. A Roman hall is built here from boxes and turned columns, lit by one lamp that casts shadows,
      and drawn small, out of sight. It turns slowly, once a minute, and the lamp turns with your eye,
      so whichever side faces you is lit. Nothing you do moves it.
   2. A square grid of dots reads that picture: the brighter the stone, the more dots are lit.
      Each dot is a red, a green and a blue one on the same spot, which add up to white.
   3. The cursor scatters the dots (they have weight and spring back), and every few seconds a glitch
      makes strips of the picture jump, each colour its own distance.
   Plain WebGL2, no libraries. Without it, the page shows a still picture instead. */
const slip = window.slip || (() => {});   // if layers.js is missing, the page still works
const temple = () => {
  const hero = document.querySelector('.hero'), canvas = document.getElementById('temple');
  const stage = document.querySelector('.stage'), name = document.querySelector('h1 .tri');
  const plain = () => hero.classList.add('plain');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return plain();

  const phone = matchMedia('(max-width:760px) and (orientation:portrait)');           // the same test as in style.css
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- small helpers ---------- */
  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = (vs, fs, feedback) => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    if (feedback) gl.transformFeedbackVaryings(p, feedback, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const look = (e, t) => { const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, e), -dot3(y, e), -dot3(z, e), 1]); };

  /* ---------- the building ---------- */
  const COL = { h: 6.5, gap: 2.0, stand: 1.05 };       // column height, spacing, height of the steps
  const TOP = COL.stand + COL.h;
  let hall;                                            // { solid, roof, column, cols[] }

  function mesh(list, instanced) {
    const vao = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
    return { vao, n: list.length / 6, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(b); } };
  }
  const quad = (out, a, b, c, d) => { const n = norm(cross(sub(b, a), sub(c, a))); for (const p of [a, b, c, a, c, d]) out.push(...p, ...n); };
  const box = (out, x0, x1, y0, y1, z0, z1) => {
    quad(out, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); quad(out, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    quad(out, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); quad(out, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    quad(out, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); quad(out, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  };
  function column() {
    const out = [], h = COL.h, flutes = 12, seg = flutes * 6;
    box(out, -.7, .7, 0, .2, -.7, .7);             // square foot
    const prof = [[.64, .2], [.7, .3], [.65, .42], [.6, .46], [.56, .54]]; // rounded base
    for (let i = 0; i <= 7; i++) { const t = i / 7; prof.push([.555 - .115 * t * t, .56 + (h - 1.26) * t, 1]); }
    prof.push([.5, h - .66], [.5, h - .56], [.46, h - .54], [.56, h - .38], [.64, h - .26]);
    const at = (p, a) => { const r = p[0] * (p[2] ? 1 - .13 * Math.abs(Math.sin(a * flutes / 2)) ** .8 : 1); return [Math.cos(a) * r, p[1], Math.sin(a) * r]; };
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = j / seg * 6.28318531, b = (j + 1) / seg * 6.28318531;
      quad(out, at(prof[i], b), at(prof[i], a), at(prof[i + 1], a), at(prof[i + 1], b));
    }
    box(out, -.68, .68, h - .26, h, -.68, .68);            // square cap
    return out;
  }
  function build(across, deep) {
    const g = COL.gap, X = (across - 1) * g / 2, gz = 3, Z = (deep - 1) * gz / 2, solid = [], roof = [];
    for (let i = 0; i < 4; i++) { const e = 1.05 + (3 - i) * .42, y = COL.stand / 4; box(solid, -X - e, X + e, i * y, (i + 1) * y, -Z - e, Z + e); }
    const F = .62, W = X + F, D = Z + F, y = TOP;
    // beams: a ring round the edge, and one along each inner row, so the hall has a real ceiling
    box(roof, -W, W, y, y + .5, D - 1.24, D); box(roof, -W, W, y, y + .5, -D, -D + 1.24);
    for (let i = 0; i < across; i++) box(roof, -X + i * g - F, -X + i * g + F, y, y + .5, -D, D - .01);
    box(roof, -W - .07, W + .07, y + .5, y + .62, -D - .07, D + .07);
    box(roof, -W, W, y + .62, y + 1.2, -D, D);
    const tooth = .3; for (let x = -W; x <= W - tooth + .01; x += (2 * W - tooth) / Math.round((2 * W - tooth) / .6)) { box(roof, x, x + tooth, y + 1.2, y + 1.46, D - .1, D + .24); box(roof, x, x + tooth, y + 1.2, y + 1.46, -D - .24, -D + .1); }
    for (let z = -D; z <= D - tooth + .01; z += (2 * D - tooth) / Math.round((2 * D - tooth) / .6)) { box(roof, W - .1, W + .24, y + 1.2, y + 1.46, z, z + tooth); box(roof, -W - .24, -W + .1, y + 1.2, y + 1.46, z, z + tooth); }
    box(roof, -W, W, y + 1.2, y + 1.46, -D, D);
    const E = W + .5, B = D + .5, c = y + 1.46, rise = E * .4;
    box(roof, -E, E, c, c + .26, -B, B);
    // gable: a sunk triangle inside a raised frame
    const t0 = c + .26, tip = t0 + rise, inn = D - .02, th = .34;
    const tri = (z, w, k) => { const a = [-w, t0, z], b = [w, t0, z], d = [0, t0 + k, z]; const n = [0, 0, z > 0 ? 1 : -1]; for (const p of z > 0 ? [a, b, d] : [b, a, d]) roof.push(...p, ...n); };
    tri(inn, E, rise); tri(-inn, E, rise);
    for (const s of [-1, 1]) {
      const P = (x, yy, z) => [s * x, yy, z], q = (a, b, c2, d) => s > 0 ? quad(roof, a, b, c2, d) : quad(roof, b, a, d, c2);
      q(P(E, t0, B), P(E, t0 + th * .55, B), P(0, tip + th, B), P(0, tip, B));                 // front edge
      q(P(E, t0, inn), P(E, t0, B), P(0, tip, B), P(0, tip, inn));                             // its underside
      q(P(E, t0, -B), P(E, t0, -inn), P(0, tip, -inn), P(0, tip, -B));                         // and at the other end
      q(P(E, t0 + th * .55, B), P(E, t0 + th * .55, -B), P(0, tip + th, -B), P(0, tip + th, B)); // slope
      q(P(E, t0, B), P(E, t0, -B), P(E, t0 + th * .55, -B), P(E, t0 + th * .55, B));           // the gutter side, or you can see into the roof
      q(P(E, t0, -B), P(0, tip, -B), P(0, tip + th, -B), P(E, t0 + th * .55, -B));
    }
    // the room inside, with a doorway; columns stand round it, and a second row in the porch
    const rx = X - g * .78, rz = Z - gz, dw = g * .62, dh = COL.stand + COL.h * .74, w0 = COL.stand;
    box(solid, -rx, -dw, w0, TOP, rz - .5, rz); box(solid, dw, rx, w0, TOP, rz - .5, rz); box(solid, -dw, dw, dh, TOP, rz - .5, rz);
    box(solid, -rx, rx, w0, TOP, -rz, rz - 2.2); box(solid, -rx, -rx + .5, w0, TOP, rz - 2.3, rz - .4); box(solid, rx - .5, rx, w0, TOP, rz - 2.3, rz - .4);
    const cols = [];
    for (let k = 0; k < deep; k++) for (let i = 0; i < across; i++) if (k === 0 || k === deep - 1 || i === 0 || i === across - 1) cols.push({ x: -X + i * g, z: Z - k * gz });
    hall = { solid: mesh(solid), roof: mesh(roof), column: mesh(column()), cols, X, Z, E, B, tip: tip + th, edge: X + 1.05 + 1.26, front: Z + 1.05 + 1.26, };
    hall.inst = gl.createBuffer();
    gl.bindVertexArray(hall.column.vao); gl.bindBuffer(gl.ARRAY_BUFFER, hall.inst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cols.flatMap(c => [c.x, c.z])), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0); gl.vertexAttribDivisor(2, 1); gl.bindVertexArray(null);
  }

  /* ---------- drawing the building, small ---------- */
  const PLACE = `
    layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec2 inst; // x, z
    uniform int kind; uniform vec3 toEye; uniform vec2 half2; out vec3 wp; out vec3 wn; out float outer; out vec2 mid;                                                       // 0 steps and walls, 1 columns, 2 roof
    void place(){ wp = pos; wn = nor; outer = 1.; mid = inst;
      if(kind==1){ wp += vec3(inst.x, ${COL.stand.toFixed(2)}, inst.y);                                // outer: is this column on a side that faces you?
        vec2 on = step(half2-.7, abs(inst))*sign(inst)*toEye.xz; outer = smoothstep(-.02,.22,max(on.x,on.y)); }
    }`;
  const shade = program(PLACE + `uniform mat4 view; void main(){ place(); gl_Position = view*vec4(wp,1.); }`, `
    in vec3 wp; in vec3 wn; in float outer; in vec2 mid; out vec4 o; uniform vec2 half2; uniform vec3 sun, toEye, fill; uniform mat4 lamp; uniform highp sampler2DShadow dark; uniform int kind; uniform vec4 size; // half width, half depth, top, tip
    void main(){
      vec3 n = normalize(wn); float up = clamp((wp.y-${COL.stand.toFixed(2)})/${COL.h.toFixed(2)},0.,1.);
      vec3 l = (lamp*vec4(wp+n*.05,1.)).xyz*.5+.5; float lit = 0.;
      for(int i=0;i<4;i++) lit += texture(dark, l+vec3((i&1)==0?-.0006:.0006,(i&2)==0?-.0006:.0006,-.0012))*.25;
      if(kind==1) lit = max(lit, .40*(1.-outer));          // light finds its way between the rows
      float key = max(dot(n,sun),0.)*lit;
      if(kind==1) key *= mix(.55,1.,outer);                          // back rows stay quieter than the front one
      // how far in under the roof this point is, along your line of sight: light from the sky fades with it
      vec2 way = max((size.xy-sign(toEye.xz)*wp.xz)/max(abs(toEye.xz),.02),0.);
      float inside = kind==1||wp.y<size.z ? smoothstep(.8,6.5,min(way.x,way.y)) : 0.;
      float sky = .13 + .14*max(dot(n,toEye),0.) + .05*max(n.y,0.);
      if(kind==2 && n.y<-.5) sky = .03;
      sky *= mix(1., kind==1 ? .5 : .32, inside)*mix(1., .85, kind==1 ? smoothstep(.7,1.,up) : 0.);
      // each part of the stone gets its own tone, so edges read: treads bright, risers and beams greyer
      float tone = kind==1 ? .68 : kind==2 ? .50 : (n.y>.5 ? .86 : .40);
      if(kind==2 && n.y>.3) tone = n.y>.99 ? .8 : mix(.16,.62,smoothstep(.12,.34,abs(fract(wp.z/.92)-.5)));      // rows of tiles down the slope
      if(kind==2 && wp.y>size.z+.7 && abs(n.x)<.01 && n.y<.1) tone = abs(wp.z)>size.y+.25 ? .92 : .60;   // raised frame bright, sunk gable quieter
      if(kind==0 && wp.y<1.06 && abs(n.y)<.5) tone *= .35+.95*fract(wp.y/.2625);                       // each riser lighter at its lip
      if(kind==0 && wp.y>1.06 && abs(n.y)<.5) tone = .10;                           // the room's own walls stay in the background
      if(kind==0 && wp.y>1.06 && abs(n.y)<.5) sky = .035;
      if(kind==1) sky = sky*.6 + .30*max(dot(n,fill),0.)*outer; else if(wp.y<1.06||kind==2) sky += .12*max(dot(n,fill),0.);   // the side in shade is never lost
      float v = (sky + key*tone)*1.28;
      if(kind==1){ v *= mix(.12,1.,smoothstep(.1,.72,dot(n,toEye)));                // round at the edges
        // and dark where the column in front begins to hide this one, so a row seen end-on still reads as columns
        vec2 gaze = normalize(toEye.xz*36.-wp.xz); float r = .555-.115*up*up;
        for(int i=0;i<4;i++){ vec2 c = mid+(i<2 ? vec2(i==0?-${COL.gap.toFixed(2)}:${COL.gap.toFixed(2)},0.) : vec2(0.,i==2?-3.:3.)), d = c-wp.xz;
          if(all(lessThan(abs(c),half2+.1)) && dot(d,gaze)>0.) v *= mix(.1,1.,smoothstep(r+.02,r+.36,abs(d.x*gaze.y-d.y*gaze.x))); } }
      o = vec4(vec3(clamp(v,0.,1.)),1.);
    }`);
  const depthOnly = program(PLACE + `uniform mat4 view; void main(){ place(); gl_Position = view*vec4(wp,1.); }`, `in vec3 wp; in vec3 wn; in float outer; in vec2 mid; void main(){}`);

  const SH = 2048, shadowTex = gl.createTexture(), shadowFb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0); gl.drawBuffers([gl.NONE]);
  const small = { tex: gl.createTexture(), fb: gl.createFramebuffer(), msFb: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer(), w: 0, h: 0 };
  function sizeSmall(w, h) {
    if (small.w === w && small.h === h) return; small.w = w; small.h = h;
    gl.bindTexture(gl.TEXTURE_2D, small.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, small.tex, 0);
    const s = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.msFb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, small.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, small.c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, small.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, small.d);
  }

  /* ---------- the dots ---------- */
  const move = program(`
    layout(location=0) in vec2 home; layout(location=1) in vec4 st; layout(location=2) in vec3 rnd; // st: offset, speed
    uniform float dt, reach, time; uniform vec4 stroke; uniform vec2 drag; out vec4 now;
    void main(){
      vec2 p = home+st.xy, a = vec2(0.); float mass = .55+1.1*rnd.x*rnd.x;
      vec2 ab = stroke.zw-stroke.xy; float t = clamp(dot(p-stroke.xy,ab)/max(dot(ab,ab),1e-4),0.,1.);
      vec2 d = p-(stroke.xy+ab*t); float l = length(d), r = reach*(.30+1.25*fract(rnd.y*7.+rnd.z*3.)), f = max(1.-l/r,0.);
      vec2 out1 = l>.01 ? d/l : vec2(cos(rnd.z*6.283),sin(rnd.z*6.283));
      a += (out1*4200.*f + drag*26.*f)*reach/110./mass;                                 // pushed aside, and carried along
      a += vec2(cos(rnd.z*6.283+time),sin(rnd.z*6.283-time*.8))*2600.*f*reach/110.;     // loose, like dust
      float k = mix(16.,46.,rnd.y), c = mix(6.,9.5,rnd.x);
      vec2 v = st.zw + (a - st.xy*k - st.zw*c)*dt;
      now = vec4(st.xy+v*dt, v); gl_Position = vec4(0.);
    }`, `void main(){}`, ['now']);
  const dots = program(`
    layout(location=0) in vec2 home; layout(location=1) in vec4 st; layout(location=2) in vec3 rnd;
    uniform vec2 area; uniform float pitch, px, show; uniform sampler2D pic; uniform int ch; uniform vec3 tear; uniform float seedv; out float rad;
    float h(float n){ return fract(sin(n*127.1+seedv*311.7)*43758.5453); }
    void main(){
      float v = texture(pic, vec2(home.x,area.y-home.y)/area).r;
      // printed like a fine photograph: the brighter the stone, the larger the dot. A little of each dot's own threshold keeps the darkest parts from turning to grey mist
      ivec2 c = ivec2(floor(home/pitch+.5))&3; int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
      float need = (float(m[c.y*4+c.x])+.5)/16.; float lit = smoothstep(need*.34-.05,need*.34+.05,v)*step(.012,v);
      float r = pitch*mix(.17,.47,pow(smoothstep(.03,.95,v),.8))*lit; r *= mix(1.,.75+.5*rnd.y,clamp(length(st.xy)/40.,0.,1.));
      // the glitch: strips of the picture jump sideways, each colour its own distance
      float side = float(ch)-1.; float band = floor(home.y/(area.y*tear.z)); float hit = step(1.-tear.y, h(band));
      float jump = (h(band+17.)-.5)*tear.x*hit*(1.+side*.55) + side*tear.x*.10*hit;
      vec2 off = st.xy*(1.+side*.38) + vec2(floor(jump/pitch+.5)*pitch, 0.);
      float seen = smoothstep(rnd.y*.8,rnd.y*.8+.2,show);
      rad = r*px; vec2 p = (home+off)/area*2.-1.;
      gl_Position = r*seen<=.05 ? vec4(2.,2.,2.,1.) : vec4(p.x,-p.y,0.,1.); gl_PointSize = rad*2.+2.;
    }`, `
    in float rad; out vec4 o; uniform vec3 ink;
    void main(){ vec2 q = abs(gl_PointCoord-.5)*(rad*2.+2.); float d = mix(length(q), max(q.x,q.y), .45), a = clamp(rad-d+.5,0.,1.)*min(1.,rad*1.6); if(a<=0.) discard; o = vec4(ink*a, a); }`);
  let grid = { n: 0 };
  const feedback = gl.createTransformFeedback();
  function seed(W, H, pitch, scatter) {
    for (const b of [grid.home, grid.a, grid.b]) b && gl.deleteBuffer(b); for (const v of [grid.va, grid.vb]) v && gl.deleteVertexArray(v);
    const home = [], st = [];
    // only where the temple can be: the rest of the screen stays empty
    const from = v => Math.max(0, Math.floor(v / pitch) - 2), x0 = from(box0.l), x1 = Math.min(W, box0.r + pitch * 2), y0 = from(box0.t), y1 = Math.min(H, box0.b + pitch * 2);
    for (let j = y0, y; (y = j * pitch) <= y1; j++) for (let i = x0, x; (x = i * pitch) <= x1; i++) {
      const r = Math.random(), q = Math.random(), a = Math.random();
      home.push(x, y, r, q, a);
      if (scatter) { const an = a * 6.283, m = (.25 + r) * Math.min(W, H) * .22; st.push(Math.cos(an) * m, Math.sin(an) * m * .7 + m * .5, 0, 0); } else st.push(0, 0, 0, 0);
    }
    const buf = (d, u) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), u); return b; };
    grid = { n: home.length / 5, home: buf(home, gl.STATIC_DRAW), a: buf(st, gl.DYNAMIC_COPY), b: buf(st, gl.DYNAMIC_COPY) };
    const vao = s => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, grid.home); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 20, 8); gl.bindBuffer(gl.ARRAY_BUFFER, s); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return v; };
    grid.va = vao(grid.a); grid.vb = vao(grid.b); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /* ---------- fitting it to the screen ---------- */
  let W = 0, H = 0, px = 1, pitch = 5, coarse = 1, opened = false, box0 = { l: 0, r: 1, t: 0, b: 1 };
  function fit() {
    const r = hero.getBoundingClientRect(), a = stage.getBoundingClientRect(); if (!r.width || !r.height) return;
    const w = r.width, h = r.height, narrow = phone.matches, b = { l: a.left - r.left, r: a.right - r.left, t: a.top - r.top, b: a.bottom - r.top };
    const same = grid.n && Math.abs(w - W) < 1 && Math.abs(h - H) < 1 && ['l', 'r', 't', 'b'].every(k => Math.abs(b[k] - box0[k]) < 1) && px === Math.min(devicePixelRatio || 1, 3);
    if (same && !fit.force) return; fit.force = false;
    W = w; H = h; box0 = b; px = Math.min(devicePixelRatio || 1, 3);
    // fine enough to draw the flutes, and always a whole number of screen pixels apart, so every dot is as sharp as the next
    pitch = (narrow ? 1.9 : Math.max(2.4, Math.min(3.2, Math.sqrt(W * H / 230000)))) * coarse; pitch = Math.max(3, Math.round(pitch * px)) / px;
    canvas.width = Math.round(W * px); canvas.height = Math.round(H * px);
    if (!hall) build(6, 6);
    sizeSmall(Math.round(W / pitch * 2), Math.round(H / pitch * 2));
    seed(W, H, pitch, !opened && !calm.matches);
    drawTemple();
  }

  /* ---------- camera: from the corner, near the ground, so the long side runs away from you ---------- */
  const TURN = 6.2831853 / 60, START = .42;                                                // once round in a minute
  let turn = START, fitted = null;
  const DIST = 36, UP = 3.4, around = (a, h) => [Math.sin(a) * h, Math.cos(a) * h];
  const eyeAt = a => { const [x, z] = around(a, DIST); return look([x, UP, z], [0, 3.6, 0]); };
  function camera() {
    if (fitted !== box0) {                                                                    // as large as its place allows at every angle, so it never swells or shrinks
      fitted = box0; let half = 0, lo = 9, hi = -9;
      for (let k = 0; k < 48; k++) {
        const v = eyeAt(k / 48 * 6.2831853);
        for (const s of [-1, 1]) for (const t of [-1, 1]) for (const [x, y, z] of [[s * hall.edge, 0, t * hall.front], [s * hall.E, TOP + 1.7, t * hall.B], [0, hall.tip, t * hall.B]]) {
          const c = [0, 1, 2].map(r => v[r] * x + v[4 + r] * y + v[8 + r] * z + v[12 + r]); half = Math.max(half, Math.abs(c[0] / c[2])); lo = Math.min(lo, c[1] / -c[2]); hi = Math.max(hi, c[1] / -c[2]);
        }
      }
      const s = Math.min((box0.r - box0.l) / 2 / half, (box0.b - box0.t) / (hi - lo));
      camera.s = s; camera.x = (box0.l + box0.r) / 2; camera.y = (box0.t + box0.b) / 2 + (hi + lo) / 2 * s;
    }
    const s = camera.s, n = 2, f = 220, ox = camera.x / W * 2 - 1, oy = 1 - camera.y / H * 2;
    return mul(new Float32Array([2 * s / W, 0, 0, 0, 0, 2 * s / H, 0, 0, -ox, -oy, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]), eyeAt(turn));
  }

  function drawHall(pr, mat) {
    gl.useProgram(pr.p); gl.uniformMatrix4fv(pr.u.view, false, mat); gl.uniform3f(pr.u.toEye, Math.sin(turn), 0, Math.cos(turn)); gl.uniform2f(pr.u.half2, hall.X, hall.Z);
    gl.uniform1i(pr.u.kind, 0); gl.bindVertexArray(hall.solid.vao); gl.drawArrays(gl.TRIANGLES, 0, hall.solid.n);
    gl.uniform1i(pr.u.kind, 2); gl.bindVertexArray(hall.roof.vao); gl.drawArrays(gl.TRIANGLES, 0, hall.roof.n);
    gl.uniform1i(pr.u.kind, 1); gl.bindVertexArray(hall.column.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, hall.column.n, hall.cols.length);
  }
  function drawTemple() {
    // the lamp stands to your left and above, the soft light to your right; both go round with you
    const beside = (a, y, h) => { const [x, z] = around(turn + a, h); return norm([x, y, z]); };
    const SUN = beside(-1.045, .5, .868), fill = beside(.64, .1, 1);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    // shadows
    const R = 17, lv = look(SUN.map((v, i) => v * 40 + (i === 1 ? 3 : 0)), [0, 3, 0]), lp = new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / 80, 0, 0, 0, -1, 1]), lamp = mul(lp, lv);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); drawHall(depthOnly, lamp);
    // the small picture
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.msFb); gl.viewport(0, 0, small.w, small.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shade.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.uniform1i(shade.u.dark, 0);
    gl.uniform3fv(shade.u.sun, SUN); gl.uniform3fv(shade.u.fill, fill); gl.uniformMatrix4fv(shade.u.lamp, false, lamp); gl.uniform4f(shade.u.size, hall.X + .6, hall.Z + .6, TOP + .5, hall.tip);
    drawHall(shade, camera());
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, small.msFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, small.fb);
    gl.blitFramebuffer(0, 0, small.w, small.h, 0, 0, small.w, small.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindVertexArray(null);
  }
  function paint(show) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);                                       // light adds up
    gl.useProgram(dots.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, small.tex); gl.uniform1i(dots.u.pic, 0);
    gl.uniform2f(dots.u.area, W, H); gl.uniform1f(dots.u.pitch, pitch); gl.uniform1f(dots.u.px, px); gl.uniform1f(dots.u.show, show);
    gl.uniform3f(dots.u.tear, tear.x, tear.hit, tear.band); gl.uniform1f(dots.u.seedv, tear.seed);
    gl.bindVertexArray(grid.va);
    for (let c = 0; c < 3; c++) { gl.uniform1i(dots.u.ch, c); gl.uniform3f(dots.u.ink, +(c === 0), +(c === 1), +(c === 2)); gl.drawArrays(gl.POINTS, 0, grid.n); }
    gl.bindVertexArray(null);
  }

  /* ---------- moving ---------- */
  const mouse = { x: -9999, y: -9999, px: -9999, py: -9999, on: false };
  let clock = 0, next = 3.5;
  const tear = { x: 0, hit: 0, band: .04, seed: 0, until: 0 };
  // a glitch: strips jump, two or three positions and no more (never a strobe), then it is over
  const glitch = (size, times = 2) => { tear.left = times; tear.size = size; tear.next = clock; };
  function step(dt) {
    clock += dt; turn = (turn + TURN * dt) % 6.2831853;
    const reach = phone.matches ? 40 : Math.max(54, Math.min(96, W * .05));
    if (clock > next) { glitch(phone.matches ? 30 : 60); next = clock + 5 + Math.random() * 3; slip(name, 6, 0); }
    if (tear.left > 0 && clock >= tear.next) { tear.left--; tear.next = clock + .17; tear.until = clock + .17; tear.seed = Math.random(); tear.band = .012 + Math.random() * .05; tear.hit = .30 + Math.random() * .2; tear.x = tear.size * (.7 + Math.random() * .6); }
    if (clock > tear.until) tear.x = 0;
    // dots
    const inUse = mouse.on ? [mouse.px, mouse.py, mouse.x, mouse.y] : [-9999, -9999, -9999, -9999], cap = v => Math.max(-90, Math.min(90, v));
    gl.useProgram(move.p); gl.uniform1f(move.u.dt, dt); gl.uniform1f(move.u.reach, reach); gl.uniform1f(move.u.time, clock); gl.uniform4f(move.u.stroke, ...inUse);
    gl.uniform2f(move.u.drag, mouse.on ? cap(mouse.x - mouse.px) : 0, mouse.on ? cap(mouse.y - mouse.py) : 0);
    gl.enable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(grid.va); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, grid.b);
    gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, grid.n); gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindVertexArray(null); gl.disable(gl.RASTERIZER_DISCARD);
    [grid.a, grid.b] = [grid.b, grid.a]; [grid.va, grid.vb] = [grid.vb, grid.va];
    mouse.px = mouse.x; mouse.py = mouse.y;
  }

  const TICK = 1 / 60;
  let loop = 0, then = 0, debt = 0, running = false, visible = true, slow = 0, frames = 0, lost = false;
  function frame(t) {
    if (!running) return; loop = requestAnimationFrame(frame);
    const gap = Math.min(.1, (t - then) / 1000 || 0); then = t; debt = Math.min(debt + gap, TICK * 3);
    let n = 0; while (debt >= TICK * .999) { step(TICK); debt -= TICK; n++; }
    if (!n) return;
    drawTemple(); paint(Math.min(1, clock / 1.1)); opened = true;
    // if the machine can't keep up, use fewer, larger dots
    if (++frames > 40 && coarse < 1.6) { slow = slow * .95 + gap * .05; if (slow > .037) { const was = pitch; frames = 0; slow = 0; while (pitch === was && coarse < 1.6) { coarse *= 1.18; fit.force = true; fit(); } } }
  }
  function still() { turn = START; drawTemple(); seed(W, H, pitch, false); tear.x = 0; paint(1); }
  function wake() {
    if (lost) return;
    const go = visible && !document.hidden && !calm.matches;
    if (go && !running) { running = true; then = performance.now(); frames = 0; loop = requestAnimationFrame(frame); } else if (!go) { running = false; cancelAnimationFrame(loop); }
    if (calm.matches) still();
  }

  /* ---------- mouse, finger, screen ---------- */
  const point = (x, y) => { const r = hero.getBoundingClientRect(); x -= r.left; y -= r.top; if (!mouse.on) { mouse.px = x; mouse.py = y; } mouse.x = x; mouse.y = y; mouse.on = true; };
  hero.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') point(e.clientX, e.clientY); });
  hero.addEventListener('pointerleave', () => { mouse.on = false; });
  // touch events are passive and keep coming while the page scrolls, so a finger can play and scroll at once
  for (const n of ['touchstart', 'touchmove']) hero.addEventListener(n, e => { const t = e.touches[0]; point(t.clientX, t.clientY); }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) hero.addEventListener(n, () => { mouse.on = false; }, { passive: true });
  calm.addEventListener('change', wake);
  document.addEventListener('visibilitychange', wake);
  new IntersectionObserver(e => { visible = e[0].isIntersecting; wake(); }).observe(hero);
  const refit = () => { if (lost) return; fit(); if (calm.matches) still(); else if (opened) paint(1); };
  new ResizeObserver(refit).observe(hero);
  const sharp = () => matchMedia(`(resolution:${devicePixelRatio}dppx)`).addEventListener('change', () => { refit(); sharp(); }, { once: true }); sharp();   // moved to another screen
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; running = false; plain(); });

  const start = () => { try { fit(); wake(); } catch (err) { console.error(err); running = false; plain(); } };
  start();
};
try { temple(); } catch (err) { console.error(err); document.querySelector('.hero').classList.add('plain'); }

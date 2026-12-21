/**
 * The lamp: one full-screen scene behind every role, drawn around a lighthouse (Fresnel) lens.
 *
 * It is not decoration. The light carries the state, so it can be read from a pillow across the
 * room, from the corner of an eye, or without reading at all:
 *   ember  = ready            sweep = calling
 *   flood  = someone is coming / an alert needs you      rings = sound in the room
 *
 * Plain WebGL2, no library. Falls back to a CSS lens where WebGL2 is missing (html[data-gl="off"]).
 */

export interface SceneTarget {
  /** Brightness of the lens, 0..1. */
  glow: number;
  /** Rotating beams, 0..1. */
  sweep: number;
  /** Light filling the whole screen, 0..1. */
  flood: number;
  floodColor: [number, number, number];
  /** Night dimming, 0 (none) .. 1 (almost dark). */
  dim: number;
  /** Turning speed of the lens, radians per second. */
  spin: number;
  /** Fallback position when no anchor element is mounted: viewport fractions and radius in px. */
  x: number;
  y: number;
  radius: number;
}

export const ORANGE: [number, number, number] = [0.949, 0.392, 0.078];

const REST: SceneTarget = {
  glow: 0.5,
  sweep: 0,
  flood: 0,
  floodColor: ORANGE,
  dim: 0,
  spin: 0.12,
  x: 0.5,
  y: 1.12,
  radius: 240,
};

const HIST = 24;

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes, uC;
uniform float uR, uT, uGlow, uSweep, uFlood, uDim, uSpin, uFlat;
uniform vec3 uFloodCol;
uniform float uHist[${HIST}];
const float PI = 3.14159265;
const vec3 DEEP = vec3(.115,.030,.008), ORG = vec3(.949,.392,.078), SOFT = vec3(.992,.655,.247), HOT = vec3(1.,.875,.72);

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float grain(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return .55*vn(p)+.3*vn(p*2.1+7.)+.15*vn(p*4.3+13.); }
float angd(float a, float b){ return abs(mod(a-b+PI, 2.*PI)-PI); }

void main(){
  vec2 f = vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);
  vec2 p = (f-uC)/uR;
  float r = length(p), px = 1.5/uR;
  vec3 col = vec3(.018,.016,.016);

  // smoke-like haze lit by the lens
  float haze = fbm(p*.85+vec2(uT*.035,-uT*.022));
  float halo = exp(-max(r-1.,0.)*1.7);
  col += ORG*halo*(.25+.75*haze)*uGlow*.5;
  col += DEEP*1.5*exp(-r*.32)*uGlow;
  float y = f.y/uRes.y;
  col += ORG*pow(smoothstep(.5,1.15,y),2.)*(.2+.2*haze)*uGlow;

  // two opposing beams, softened by the haze
  float a = atan(p.y,p.x);
  float b1 = angd(a,uSpin), b2 = angd(a,uSpin+PI);
  float beam = exp(-b1*b1*22.)+exp(-b2*b2*22.) + .35*(exp(-b1*b1*3.)+exp(-b2*b2*3.));
  col += mix(ORG,SOFT,.55)*beam*uSweep*exp(-max(r-1.,0.)*.42)*(.35+.75*haze)*smoothstep(.96,1.08,r);

  // sound rings: the loudness of the last seconds travels outwards
  float ring = 0.;
  for (int i=0;i<${HIST};i++){ float c = 1.06+float(i)*.075; float d=(r-c)/.03; ring += uHist[i]*exp(-d*d)*(1.-float(i)/${HIST}.); }
  col += mix(ORG,HOT,.35)*ring*.8;

  // the lens
  float body = smoothstep(1.+px,1.-px,r), relief = 1.;
  if (body > 0.) {
    float z = sqrt(max(0.,1.-r*r));
    float bull = .36;
    float k = pow(max(0.,(r-bull)/(1.-bull)),.86)*15.;
    float fr = fract(k), aa = clamp(fwidth(k),0.,.5), inR = smoothstep(bull-px,bull+px,r);
    float groove = smoothstep(0.,.16+aa,fr)*(1.-smoothstep(1.-aa-.04,1.,fr));
    vec2 rd = p/max(r,1e-3);
    float tilt = inR*(fr-.4)*1.1;
    vec3 n = normalize(vec3(p.x+rd.x*tilt, -p.y-rd.y*tilt, z+.22));
    float dif = max(dot(n,normalize(vec3(-.38,.74,.56))),0.);
    float back = max(dot(n,normalize(vec3(.55,-.7,.35))),0.);
    float core = exp(-r*r*2.4);
    float e = uGlow;
    vec3 c = mix(DEEP, ORG, clamp(dif*.7+core*.9,0.,1.)*(.14+1.06*e));
    c += SOFT*pow(dif,4.)*.5*(.2+e);
    c += ORG*pow(back,3.)*.28*(.25+e);
    // the lamp behind the glass: a hot centre that falls off fast
    c = mix(c, SOFT, clamp(exp(-r*r*4.5)*.5*e,0.,1.));
    c = mix(c, HOT, clamp(exp(-r*r*12.)*.95*e*e,0.,1.));
    // a soft window reflection on the smooth centre piece
    vec2 g = p-vec2(-.12,-.15); c = mix(c, vec3(1.,.95,.88), .34*exp(-dot(g,g)*80.)*(1.-inR)*min(1.,.3+e));
    c *= mix(1.,.38+.62*groove,inR);
    // brass struts: longitudes of the turning lens (the logo's lines)
    float lat = sqrt(max(1e-4,1.-p.y*p.y));
    float lon = asin(clamp(p.x/lat,-1.,1.));
    float seg = PI/3.;
    float d = abs(mod(lon+uSpin*.5,seg)-seg*.5)*cos(lon)*lat;
    float strut = 1.-smoothstep(.014,.014+2.*px,abs(d-0.));
    c *= 1.-strut*.82*mix(.0,1.,smoothstep(bull*.92,bull*1.06,r));
    float seat = 1.-smoothstep(.0,.016+px,abs(r-bull));
    c *= 1.-seat*.55;
    c += ORG*smoothstep(.93,1.,r)*.75*(.12+e)*(.25+.75*max(0.,-p.y*.7-p.x*.35+.35));
    col = mix(col,c,body);
    relief = mix(1., (.90+.10*mix(1.,groove,inR))*(.93+.13*dif)*(1.-strut*.10*inR), body);
  }

  // flood: the light opens out from the lens and fills the screen
  float reach = uFlood*(length(uRes)/uR)*1.15;
  float fl = smoothstep(reach,reach-1.4,r)*smoothstep(0.,.12,uFlood);
  vec3 fc = mix(uFloodCol, mix(uFloodCol,vec3(1.,.86,.62),.55), exp(-r*.55));
  fc *= .97+.05*haze;
  // the lens stays as a soft relief, so the flood still reads as light through glass
  fc *= relief;
  col = mix(col,fc,fl);

  // vignette, night dimming, film grain
  vec2 q = f/uRes-.5; col *= mix(1.-.5*dot(q,q)*1.6,1.,fl);
  col *= 1.-.9*uDim;
  col = min(col, vec3(1.));
  col += (grain(floor(f)+floor(fract(uT)*97.)*vec2(17.,31.))-.5)*.04*(1.-.6*uDim)*(1.-uFlat);
  o = vec4(col,1.);
}`;

type Num = Exclude<keyof SceneTarget, 'floodColor'>;
const NUMS: Num[] = ['glow', 'sweep', 'flood', 'dim', 'spin', 'x', 'y', 'radius'];

class Scene {
  private gl: WebGL2RenderingContext | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private cur: SceneTarget = { ...REST };
  private target: SceneTarget = { ...REST };
  private anchor: HTMLElement | null = null;
  private hist = new Float32Array(HIST);
  private histAt = 0;
  private level = 0;
  private phase = 0.6;
  private kickV = 0;
  private raf = 0;
  private last = 0;
  private quality = 1;
  private slow = 0;
  private still = false;
  private dirty = true;
  private start0 = 0;

  mount(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    const root = document.documentElement;
    // Without a real graphics chip the lens would be drawn by the processor, which then answers
    // key presses late. A call must never wait for the light, so those machines get the CSS lens.
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const chip = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    const software = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(chip) && !location.search.includes('gl=force');
    if (!gl || software || !this.compile(gl)) {
      root.dataset.gl = 'off';
      return () => {};
    }
    root.dataset.gl = 'on';
    this.gl = gl;
    this.start0 = performance.now();
    this.last = 0;
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
    const lost = (e: Event) => {
      e.preventDefault();
      root.dataset.gl = 'off';
      cancelAnimationFrame(this.raf);
    };
    canvas.addEventListener('webglcontextlost', lost);
    const poke = () => (this.dirty = true);
    window.addEventListener('scroll', poke, { passive: true });
    window.addEventListener('resize', poke);
    return () => {
      cancelAnimationFrame(this.raf);
      canvas.removeEventListener('webglcontextlost', lost);
      window.removeEventListener('scroll', poke);
      window.removeEventListener('resize', poke);
      this.gl = null;
    };
  }

  private compile(gl: WebGL2RenderingContext): boolean {
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('scene shader', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const v = make(gl.VERTEX_SHADER, VERT);
    const f = make(gl.FRAGMENT_SHADER, FRAG);
    if (!v || !f) return false;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const u of ['uRes', 'uC', 'uR', 'uT', 'uGlow', 'uSweep', 'uFlood', 'uDim', 'uSpin', 'uFlat', 'uFloodCol', 'uHist'])
      this.loc[u] = gl.getUniformLocation(prog, u);
    return true;
  }

  set(t: Partial<SceneTarget>) {
    this.target = { ...REST, ...t };
    // The CSS lens reads the same state from <html>.
    const d = document.documentElement;
    d.dataset.light = this.target.flood > 0.5 ? 'flood' : this.target.sweep > 0.5 ? 'sweep' : this.target.dim > 0.5 ? 'rest' : 'ember';
    d.style.setProperty('--flood', `rgb(${this.target.floodColor.map((v) => Math.round(v * 255)).join(' ')})`);
    this.dirty = true;
  }

  setAnchor(el: HTMLElement | null) {
    this.anchor = el;
    this.dirty = true;
  }

  /** Reduce motion: the light still changes with state, but nothing moves. */
  setStill(v: boolean) {
    this.still = v;
    this.dirty = true;
  }

  setLevel(v: number) {
    this.level = Math.max(this.level, v);
  }

  /** A short flare that answers every press, so the person sees the switch worked. */
  kick(v = 0.5) {
    this.kickV = Math.max(this.kickV, v);
    this.dirty = true;
  }

  private frame(now: number) {
    const gl = this.gl;
    const cv = this.canvas;
    if (!gl || !cv || document.hidden) return;
    const c = this.cur;
    const tg = this.target;
    let moving = this.kickV > 0.01 || this.level > 0.01;
    for (const k of NUMS) if (Math.abs(c[k] - tg[k]) > (k === 'radius' ? 0.5 : 0.002)) moving = true;
    const lively = moving || c.sweep > 0.02 || this.hist.some((x) => x > 0.02);
    const fps = this.still ? (moving || this.dirty ? 30 : 0) : lively ? 40 : c.dim > 0.5 ? 3 : 20;
    if (!this.dirty && (!fps || now - this.last < 1000 / fps - 3)) return;
    const dt = this.last ? Math.min(0.12, (now - this.last) / 1000) : 0.016;
    this.last = now;
    this.dirty = false;

    const ease = this.still ? 1 : 1 - Math.exp(-dt * 4.2);
    for (const k of NUMS) c[k] += (tg[k] - c[k]) * ease;
    c.floodColor = c.floodColor.map((v, j) => v + (tg.floodColor[j] - v) * ease) as SceneTarget['floodColor'];
    this.kickV *= Math.exp(-dt * 5);
    if (!this.still) this.phase += c.spin * dt;

    if (now - this.histAt > 55) {
      this.histAt = now;
      this.hist.copyWithin(1, 0, HIST - 1);
      this.hist[0] = this.level;
      this.level *= 0.45;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(1, Math.round(cv.clientWidth * dpr));
    const h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    let cx = c.x * cv.clientWidth;
    let cy = c.y * cv.clientHeight;
    let rad = c.radius;
    if (this.anchor?.isConnected) {
      const b = this.anchor.getBoundingClientRect();
      cx = b.left + b.width / 2;
      cy = b.top + b.height / 2;
      rad = Math.min(b.width, b.height) / 2;
    }
    const t = this.still ? 0 : (now - this.start0) / 1000;
    const breath = this.still ? 0 : Math.sin(t * 1.15) * 0.05;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.loc.uRes, w, h);
    gl.uniform2f(this.loc.uC, cx * dpr, cy * dpr);
    gl.uniform1f(this.loc.uR, Math.max(1, rad * dpr));
    gl.uniform1f(this.loc.uT, t);
    gl.uniform1f(this.loc.uGlow, Math.max(0, Math.min(1.35, c.glow * (1 + breath) + this.kickV)));
    gl.uniform1f(this.loc.uSweep, c.sweep);
    gl.uniform1f(this.loc.uFlood, c.flood);
    gl.uniform1f(this.loc.uDim, c.dim);
    gl.uniform1f(this.loc.uSpin, this.phase);
    gl.uniform1f(this.loc.uFlat, this.still ? 1 : 0);
    gl.uniform3fv(this.loc.uFloodCol, c.floodColor);
    gl.uniform1fv(this.loc.uHist, this.hist);
    const before = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Cheap phones: if frames keep coming late, draw fewer pixels and drop the glass blur.
    if (lively && dt > 0.055 && before - this.start0 > 1500) this.slow += dt > 0.1 ? 3 : 1;
    else this.slow = Math.max(0, this.slow - 0.3);
    if (this.slow > 18) {
      this.slow = 0;
      document.documentElement.dataset.perf = 'low';
      if (this.quality > 0.4) this.quality *= 0.65;
      else {
        // Still slow at the lowest quality: give the time back to the app.
        document.documentElement.dataset.gl = 'off';
        cancelAnimationFrame(this.raf);
      }
    }
  }
}

export const scene = new Scene();

// WebGL2 depth-of-field renderer.
//
// Each depth layer is blurred with the real shape of the lens aperture
// (a disc or a polygon of blades), not a Gaussian. Bright lights are kept
// at their true energy so they bloom into bokeh balls. A final pass applies
// exposure, white balance, tone mapping, vignetting, grain and zebras.

import type { Layer } from "./layers";

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const MAX_SAMPLES = 128;

const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uRadius;
uniform int uGround;
uniform float uGroundC;
uniform float uToInfPx;
uniform float uFocus;
uniform float uAiryPx;
uniform float uMaxR;
uniform vec2 uOff[${MAX_SAMPLES}];
uniform int uCount;
uniform float uCat;
uniform float uGain;
uniform int uEmissive;
in vec2 vUv;
out vec4 outColor;

vec4 toLinear(vec4 c) {
  if (c.a <= 0.0001) return vec4(0.0);
  vec3 s = c.rgb / c.a;
  return vec4(pow(s, vec3(2.2)) * c.a, c.a);
}

float radiusHere() {
  if (uGround == 0) return uRadius;
  float rowFromTop = uRes.y - gl_FragCoord.y;
  float off = rowFromTop - uRes.y * 0.5;
  float b = uToInfPx;
  if (off > 0.0) {
    float x = uGroundC / off;
    b = uToInfPx * abs(x - uFocus) / x;
  }
  return min(uMaxR, 0.5 * sqrt(b * b + uAiryPx * uAiryPx));
}

void main() {
  float r = radiusHere();
  vec4 c;
  if (r < 0.5) {
    c = toLinear(texture(uTex, vUv));
  } else {
    float lod = log2(max(1.0, r * 1.8 / sqrt(float(uCount))));
    vec2 p = (gl_FragCoord.xy - uRes * 0.5) / (0.5 * length(uRes));
    vec4 sum = vec4(0.0);
    float w = 0.0;
    for (int i = 0; i < ${MAX_SAMPLES}; i++) {
      if (i >= uCount) break;
      vec2 o = uOff[i];
      // cat's eye: the disc is clipped by the lens barrel towards the frame edges
      float wt = uCat > 0.0 ? 1.0 - smoothstep(0.92, 1.05, length(o + uCat * p)) : 1.0;
      sum += toLinear(textureLod(uTex, vUv + o * r / uRes, lod)) * wt;
      w += wt;
    }
    c = sum / max(w, 0.001);
  }
  c.rgb *= uGain;
  if (uEmissive == 1) c.a = 0.0;
  outColor = c;
}`;

const FINAL = `#version 300 es
precision highp float;
uniform sampler2D uAcc;
uniform vec2 uRes;
uniform float uExposure;
uniform vec3 uCast;
uniform float uGrain;
uniform float uVignette;
uniform float uLog;
uniform int uZebra;
in vec2 vUv;
out vec4 outColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 c = texture(uAcc, vUv).rgb * uExposure * uCast;
  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float d = length(q) / length(vec2(uRes.x / uRes.y, 1.0) * 0.5);
  c *= 1.0 - uVignette * smoothstep(0.25, 1.0, d);
  vec3 lin = c;
  c = aces(c * 1.25);
  c = pow(c, vec3(1.0 / 2.2));
  float n = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.0) - 1.0;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += n * uGrain * (0.35 + 0.65 * (1.0 - lum));
  if (uZebra == 1 && max(lin.r, max(lin.g, lin.b)) * 1.25 > 2.2) {
    if (mod(gl_FragCoord.x + gl_FragCoord.y, 12.0) < 6.0) c = vec3(1.0, 0.25, 0.6);
  }
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// Point lights are scattered: each one is drawn as a sprite with the exact
// aperture shape, so polygon blades and cat's-eye stay crisp.
const SPRITE_VERT = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 iPos;
layout(location = 2) in float iSize;
layout(location = 3) in vec3 iColor;
uniform vec2 uRes;
uniform float uBlurR;
out vec2 vLocal;
out vec3 vColor;
out vec2 vP;
out float vR;
out float vSize;
void main() {
  float R = max(uBlurR, iSize);
  float ext = R * 1.15 + 1.5;
  vec2 pos = iPos + aCorner * ext;
  vLocal = aCorner * ext / R;
  vColor = pow(iColor, vec3(2.2));
  vR = R;
  vSize = iSize;
  vP = (iPos - uRes * 0.5) / (0.5 * length(uRes));
  gl_Position = vec4(pos.x / uRes.x * 2.0 - 1.0, 1.0 - pos.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const SPRITE_FRAG = `#version 300 es
precision highp float;
uniform float uSeg;
uniform float uShape;
uniform float uRot;
uniform float uCat;
uniform float uGain;
in vec2 vLocal;
in vec3 vColor;
in vec2 vP;
in float vR;
in float vSize;
out vec4 outColor;
void main() {
  vec2 v = vLocal;
  float rp = 1.0;
  if (uSeg > 0.0) {
    float a = atan(v.y, v.x) - uRot;
    float local = mod(a, uSeg) - uSeg * 0.5;
    rp = mix(1.0, cos(uSeg * 0.5) / cos(local), uShape);
  }
  float d = length(v) / rp;
  float aa = 1.2 / vR;
  float m = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  if (uCat > 0.0) m *= 1.0 - smoothstep(1.0 - aa, 1.0 + aa, length(v + uCat * vP));
  float rim = 0.82 + 0.3 * smoothstep(0.55, 0.98, d);
  float energy = pow(vSize / vR, 0.35);
  outColor = vec4(vColor * uGain * energy * rim * m, 0.0);
}`;

export type Optics = {
  f: number; // mm
  N: number;
  focus: number; // mm
  sensorH: number; // mm
  v: number; // mm
  camH: number; // mm
};

export type Look = {
  blades: number; // 0 = round
  shape: number; // 0..1 how polygonal the blades make the bokeh
  offsets: Float32Array;
  count: number;
  catEye: number; // 0..0.5
  exposureEV: number; // + = overexposed
  cast: [number, number, number];
  grain: number; // 0..0.2
  vignette: number; // 0..0.6
  zebra: boolean;
};

/** Sample points spread evenly over the aperture shape (unit radius). */
/** `shape` 0..1: how far the blades close in (0 = wide open and round, 1 = full polygon). */
export function apertureSamples(blades: number, count: number, shape = 1, rotation = 0.3) {
  const out = new Float32Array(MAX_SAMPLES * 2);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const seg = blades >= 3 && shape > 0 ? (Math.PI * 2) / blades : 0;
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count);
    const a = i * golden;
    let scale = 1;
    if (seg) {
      // radius of a regular polygon at this angle, with slightly curved blades
      const local = ((((a - rotation) % seg) + seg) % seg) - seg / 2;
      const poly = Math.cos(seg / 2) / Math.cos(local);
      scale = 1 + (poly * 0.97 + 0.03 - 1) * shape;
    }
    out[i * 2] = Math.cos(a) * r * scale;
    out[i * 2 + 1] = Math.sin(a) * r * scale;
  }
  return out;
}

type Meta = Omit<Layer, "canvas" | "points">;
type Tex =
  | { kind: "tex"; tex: WebGLTexture; meta: Meta }
  | { kind: "points"; vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number; meta: Meta };

export class BokehRenderer {
  private gl: WebGL2RenderingContext;
  private blur: WebGLProgram;
  private final: WebGLProgram;
  private sprite: WebGLProgram;
  private quad: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private textures: Tex[] = [];
  private pool: WebGLTexture[] = [];
  private acc: { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;
  private floatOk: boolean;
  private loc = new Map<string, WebGLUniformLocation | null>();

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL2 is not available on this device.");
    this.gl = gl;
    this.floatOk = !!gl.getExtension("EXT_color_buffer_float");
    gl.getExtension("EXT_float_blend");
    this.blur = this.program(BLUR);
    this.final = this.program(FINAL);
    this.sprite = this.program(SPRITE_FRAG, SPRITE_VERT);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    for (const p of [this.blur, this.final]) {
      const l = gl.getAttribLocation(p, "aPos");
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    }
  }

  private program(frag: string, vert = VERT) {
    const gl = this.gl;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader error");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, make(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link error");
    return p;
  }

  private u(p: WebGLProgram, name: string) {
    const key = (p === this.blur ? "b:" : p === this.sprite ? "s:" : "f:") + name;
    if (!this.loc.has(key)) this.loc.set(key, this.gl.getUniformLocation(p, name));
    return this.loc.get(key)!;
  }

  /** Upload freshly painted layers. Call only when the scene geometry changed. */
  setLayers(layers: Layer[]) {
    const gl = this.gl;
    for (const t of this.textures) {
      if (t.kind === "tex") this.pool.push(t.tex);
      else {
        gl.deleteVertexArray(t.vao);
        gl.deleteBuffer(t.buf);
      }
    }
    this.textures = [];
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const layer of layers) {
      const { canvas, points, ...meta } = layer;
      if (points) {
        const vao = gl.createVertexArray()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const buf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
        const stride = 6 * 4;
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 0);
        gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 8);
        gl.vertexAttribDivisor(2, 1);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 12);
        gl.vertexAttribDivisor(3, 1);
        gl.bindVertexArray(null);
        this.textures.push({ kind: "points", vao, buf, count: points.length / 6, meta });
        continue;
      }
      if (!canvas) continue;
      const tex = this.pool.pop() ?? gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.textures.push({ kind: "tex", tex, meta });
    }
  }

  private ensureAcc(w: number, h: number): { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } {
    const gl = this.gl;
    if (this.acc && this.acc.w === w && this.acc.h === h) return this.acc;
    if (this.acc) {
      gl.deleteFramebuffer(this.acc.fb);
      gl.deleteTexture(this.acc.tex);
    }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.floatOk) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && this.floatOk) {
      this.floatOk = false;
      this.acc = null;
      return this.ensureAcc(w, h);
    }
    this.acc = { fb, tex, w, h };
    return this.acc;
  }

  render(o: Optics, look: Look) {
    const gl = this.gl;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const acc = this.ensureAcc(W, H);
    const pxPerMm = H / o.sensorH;
    const toInfPx = o.focus > o.f ? ((o.f * o.f) / (o.N * (o.focus - o.f))) * pxPerMm : 0;
    const airyPx = 2.44 * 0.00055 * o.N * pxPerMm;
    const maxR = Math.min(W, H) * 0.42;

    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.useProgram(this.blur);
    gl.uniform2f(this.u(this.blur, "uRes"), W, H);
    gl.uniform2fv(this.u(this.blur, "uOff"), look.offsets);
    gl.uniform1i(this.u(this.blur, "uCount"), look.count);
    gl.uniform1f(this.u(this.blur, "uCat"), look.catEye);
    gl.uniform1f(this.u(this.blur, "uGroundC"), o.camH * pxPerMm * o.v);
    gl.uniform1f(this.u(this.blur, "uToInfPx"), toInfPx);
    gl.uniform1f(this.u(this.blur, "uFocus"), o.focus);
    gl.uniform1f(this.u(this.blur, "uAiryPx"), airyPx);
    gl.uniform1f(this.u(this.blur, "uMaxR"), maxR);
    gl.uniform1i(this.u(this.blur, "uTex"), 0);
    gl.activeTexture(gl.TEXTURE0);

    for (const t of this.textures) {
      const x = t.meta.depth;
      const defocus = !isFinite(x) ? toInfPx : (toInfPx * Math.abs(x - o.focus)) / x;
      const radius = Math.min(maxR, 0.5 * Math.hypot(defocus, airyPx));

      if (t.kind === "points") {
        gl.useProgram(this.sprite);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform2f(this.u(this.sprite, "uRes"), W, H);
        gl.uniform1f(this.u(this.sprite, "uBlurR"), radius);
        gl.uniform1f(this.u(this.sprite, "uSeg"), look.blades >= 3 ? (Math.PI * 2) / look.blades : 0);
        gl.uniform1f(this.u(this.sprite, "uShape"), look.shape);
        gl.uniform1f(this.u(this.sprite, "uRot"), 0.3);
        gl.uniform1f(this.u(this.sprite, "uCat"), look.catEye);
        gl.uniform1f(this.u(this.sprite, "uGain"), 2.6);
        gl.bindVertexArray(t.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, t.count);
        gl.bindVertexArray(this.vao);
        gl.useProgram(this.blur);
        continue;
      }

      let gain = 1;
      if (t.meta.emissive) {
        // a light keeps its energy when spread over a bigger disc: lights are much brighter than the scene
        const spread = Math.pow(Math.max(1, radius) / Math.max(0.8, t.meta.bulbPx ?? 1), 2);
        gain = 2.2 * Math.min(spread, 220) ** 0.82;
        gl.blendFunc(gl.ONE, gl.ONE);
      } else {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.uniform1f(this.u(this.blur, "uRadius"), radius);
      gl.uniform1i(this.u(this.blur, "uGround"), t.meta.ground ? 1 : 0);
      gl.uniform1i(this.u(this.blur, "uEmissive"), t.meta.emissive ? 1 : 0);
      gl.uniform1f(this.u(this.blur, "uGain"), gain);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.final);
    gl.bindTexture(gl.TEXTURE_2D, acc.tex);
    gl.uniform1i(this.u(this.final, "uAcc"), 0);
    gl.uniform2f(this.u(this.final, "uRes"), W, H);
    gl.uniform1f(this.u(this.final, "uExposure"), Math.pow(2, Math.max(-8, Math.min(8, look.exposureEV))));
    gl.uniform3f(this.u(this.final, "uCast"), ...look.cast);
    gl.uniform1f(this.u(this.final, "uGrain"), look.grain);
    gl.uniform1f(this.u(this.final, "uVignette"), look.vignette);
    gl.uniform1i(this.u(this.final, "uZebra"), look.zebra ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

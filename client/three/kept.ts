// The city as last drawn, kept: land, buildings and all else that stands still, with how far away each point of it is.
// While the view rests or slides, only what moves is drawn over it, so a picture costs next to nothing. The camera looks
// straight down one way without perspective: when it slides, every point moves by the same step, and nothing else changes.
import * as THREE from 'three';

const SAMPLES = 4;
// first: only what is bright, four points each way as one. Then softer along one way.
const SOFTER = new THREE.ShaderMaterial({
  uniforms: { from: { value: null }, step: { value: new THREE.Vector2() }, first: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false,
  vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D from; uniform vec2 step; uniform int first; varying vec2 v;
void main() {
  if (first == 1) { ivec2 size = textureSize(from, 0), at = ivec2(v * vec2(size)); vec3 sum = vec3(0.0); for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) { vec3 c = texelFetch(from, clamp(at + ivec2(x, y), ivec2(0), size - 1), 0).rgb; sum += c * smoothstep(0.55, 0.9, max(c.r, c.g)); } gl_FragColor = vec4(sum / 16.0, 1.0); return; }
  gl_FragColor = vec4(texture2D(from, v).rgb * 0.227 + (texture2D(from, v + step * 1.385).rgb + texture2D(from, v - step * 1.385).rgb) * 0.316 + (texture2D(from, v + step * 3.231).rgb + texture2D(from, v - step * 3.231).rgb) * 0.0703, 1.0);
}`,
});

export class Kept {
  private target?: THREE.WebGLRenderTarget;
  private readonly paper: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly page = new THREE.Scene();
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { bloom: { value: null }, wide: { value: null }, shines: { value: 0 }, picture: { value: null }, far: { value: null }, from: { value: new THREE.Vector2() }, middle: { value: new THREE.Vector2() }, by: { value: 1 } }, depthFunc: THREE.AlwaysDepth, toneMapped: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D bloom, wide; uniform float shines; uniform sampler2D picture; uniform highp sampler2D far; uniform vec2 from, middle; uniform float by;'
        + ' vec3 of(ivec2 at) { vec3 c = texelFetch(picture, at, 0).rgb; if (shines <= 0.0) return c; vec2 u = (vec2(at) + 0.5) / vec2(textureSize(picture, 0)); vec3 b = (texture2D(bloom, u).rgb + texture2D(wide, u).rgb) * 0.8 * shines; return c + b * (1.0 - c * 0.8); }'
        + ' void main() { if (by == 1.0) { ivec2 at = ivec2(gl_FragCoord.xy + from); gl_FragColor = vec4(of(at), 1.0); gl_FragDepth = texelFetch(far, at, 0).r; return; }'
        + ' vec2 p = (gl_FragCoord.xy + from - middle) / by + middle, q = p - 0.5, f = fract(q); ivec2 at = ivec2(floor(q)); gl_FragDepth = texelFetch(far, ivec2(p), 0).r;'
        + ' gl_FragColor = vec4(mix(mix(of(at), of(at + ivec2(1, 0)), f.x), mix(of(at + ivec2(0, 1)), of(at + ivec2(1, 1)), f.x), f.y), 1.0); }',
    }));
    this.paper.frustumCulled = false;
    this.page.add(this.paper);
  }

  // Room for so many of the screen's points.
  size(width: number, height: number): void {
    if (this.target?.width === width && this.target.height === height) return;
    this.drop();
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(width, height, { samples: SAMPLES, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthTexture });
    this.target.texture.internalFormat = 'RGBA8'; // or the picture and what it is drawn on wouldn't match
    Object.assign(this.target, { isXRRenderTarget: true }); // three.js then keeps the colours as the screen has them, like the materials here expect
    this.paper.material.uniforms.picture!.value = this.target.texture; this.paper.material.uniforms.far!.value = depthTexture;
  }

  // Draw it anew: only this part of it, in the screen's points, if the rest isn't wanted yet.
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, x: number, y: number, w: number, h: number): void {
    const target = this.target!;
    target.viewport.set(x, y, w, h); target.scissor.set(x, y, w, h); target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
  }
  // What is bright shines on what is round it: small pictures of only that, made soft. Only when the picture is new. much: 0 to 1.
  bloom(renderer: THREE.WebGLRenderer, much: number): void {
    const u = this.paper.material.uniforms; u.shines!.value = much; if (much <= 0) return;
    const { width, height } = this.target!, sizes = [4, 4, 16, 16].map(k => [Math.ceil(width / k), Math.ceil(height / k)] as const);
    if (this.small[0]?.width !== sizes[0]![0] || this.small[0].height !== sizes[0]![1]) { for (const t of this.small) t.dispose(); this.small = sizes.map(([w, h]) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false })); }
    const [a, b, c, d] = this.small as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget], { from, step, first } = SOFTER.uniforms;
    const pass = (what: THREE.Texture, to: THREE.WebGLRenderTarget, x: number, y: number) => { from!.value = what; step!.value.set(x / to.width, y / to.height); first!.value = x || y ? 0 : 1; renderer.setRenderTarget(to); renderer.render(this.soft, this.eye); };
    pass(this.target!.texture, a, 0, 0); pass(a.texture, b, 1.3, 0); pass(b.texture, a, 0, 1.3);
    pass(a.texture, c, 1.5, 0); pass(c.texture, d, 0, 1.5); pass(d.texture, c, 2.6, 0); pass(c.texture, d, 0, 2.6);
    renderer.setRenderTarget(null); u.bloom!.value = a.texture; u.wide!.value = d.texture;
  }
  private small: THREE.WebGLRenderTarget[] = [];
  private readonly soft = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), SOFTER));

  // Lay it down. x, y: which of its points is at the screen's lower left. by: so much larger, about its middle; w, h: the screen.
  show(renderer: THREE.WebGLRenderer, x: number, y: number, by = 1, w = 0, h = 0): void {
    const { from, middle, by: large } = this.paper.material.uniforms; from!.value.set(x, y); large!.value = by;
    middle!.value.set(Math.floor((this.target!.width - w) / 2) + w / 2, Math.floor((this.target!.height - h) / 2) + h / 2);
    renderer.render(this.page, this.eye);
  }
  drop(): void { this.target?.depthTexture?.dispose(); this.target?.dispose(); delete this.target; }
}

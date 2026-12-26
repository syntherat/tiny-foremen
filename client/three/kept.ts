// The city as last drawn, kept: land, buildings and all else that stands still, with how far away each point of it is.
// While the view rests or slides, only what moves is drawn over it, so a picture costs next to nothing. The camera looks
// straight down one way without perspective: when it slides, every point moves by the same step, and nothing else changes.
import * as THREE from 'three';

const SAMPLES = 4;

export class Kept {
  private target?: THREE.WebGLRenderTarget;
  private readonly paper: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly page = new THREE.Scene();
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { picture: { value: null }, far: { value: null }, from: { value: new THREE.Vector2() }, middle: { value: new THREE.Vector2() }, by: { value: 1 } }, depthFunc: THREE.AlwaysDepth, toneMapped: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D picture; uniform highp sampler2D far; uniform vec2 from, middle; uniform float by;'
        + ' vec3 of(ivec2 at) { return texelFetch(picture, at, 0).rgb; }'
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
  // Lay it down. x, y: which of its points is at the screen's lower left. by: so much larger, about its middle; w, h: the screen.
  show(renderer: THREE.WebGLRenderer, x: number, y: number, by = 1, w = 0, h = 0): void {
    const { from, middle, by: large } = this.paper.material.uniforms; from!.value.set(x, y); large!.value = by;
    middle!.value.set(Math.floor((this.target!.width - w) / 2) + w / 2, Math.floor((this.target!.height - h) / 2) + h / 2);
    renderer.render(this.page, this.eye);
  }
  drop(): void { this.target?.depthTexture?.dispose(); this.target?.dispose(); delete this.target; }
}

import * as THREE from 'three';

// Instanced camera-facing quads — one draw call per texture/blend mode.
// Used for smoke, dust, fire, muzzle flashes and tracers' glow.
export class BillboardBatch {
  constructor({ texture, capacity = 256, additive = false, renderOrder = 3, softness = 1.0 }) {
    this.capacity = capacity;
    this.count = 0;
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;

    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.aRot = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);
    this.aColor.setUsage(THREE.DynamicDrawUsage);
    this.aAlpha.setUsage(THREE.DynamicDrawUsage);
    this.aRot.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iSize', this.aSize);
    geo.setAttribute('iColor', this.aColor);
    geo.setAttribute('iAlpha', this.aAlpha);
    geo.setAttribute('iRot', this.aRot);
    geo.instanceCount = 0;

    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, softness: { value: softness } },
      vertexShader: /* glsl */`
        attribute vec3 iPos;
        attribute float iSize;
        attribute vec3 iColor;
        attribute float iAlpha;
        attribute float iRot;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        void main(){
          vUv = uv;
          vColor = iColor;
          vAlpha = iAlpha;
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float c = cos(iRot), s = sin(iRot);
          vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
          vec3 wp = iPos + camRight * (p.x * iSize) + camUp * (p.y * iSize);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D map;
        uniform float softness;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        void main(){
          vec4 t = texture2D(map, vUv);
          float a = t.a * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(t.rgb * vColor, a);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.geo = geo;
  }

  add(x, y, z, size, alpha, color, rot = 0) {
    if (this.count >= this.capacity) return false;
    const i = this.count++;
    this.aPos.setXYZ(i, x, y, z);
    this.aSize.setX(i, size);
    const c = color.isColor ? color : _tmpColor.set(color);
    this.aColor.setXYZ(i, c.r, c.g, c.b);
    this.aAlpha.setX(i, alpha);
    this.aRot.setX(i, rot);
    return true;
  }

  commit() {
    this.geo.instanceCount = this.count;
    this.aPos.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
    this.aRot.needsUpdate = true;
    this.count = 0;
  }
}

const _tmpColor = new THREE.Color();

// soft round smoke blob
export function makeSoftTexture(core = 0.95, size = 128, seedRnd = Math.random) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2 - 1);
  grd.addColorStop(0, `rgba(255,255,255,${core})`);
  grd.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i + 3] *= (0.7 + seedRnd() * 0.5);
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// billowy, noise-masked puff silhouette
export function makeBillowTexture(seedRnd = Math.random) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  for (let i = 0; i < 9; i++) {
    const a = seedRnd() * 6.283, r = Math.pow(seedRnd(), 0.7) * S * 0.17;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const rad = S * (0.20 + seedRnd() * 0.10);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.62)');
    grd.addColorStop(0.72, 'rgba(255,255,255,0.24)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  const mg = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.5);
  mg.addColorStop(0, 'rgba(0,0,0,0)');
  mg.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = mg;
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

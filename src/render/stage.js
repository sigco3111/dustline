import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RENDER } from '../config.js';

// Warm desert-downtown palette, carried over from mockup v4 (style 'a')
export const PALETTE = {
  sun: 0xfff7ea, sunI: 2.95, sunPos: [30, 15, 21],
  hemiSky: 0xbdd2e8, hemiGnd: 0xa89678, hemiI: 1.4, amb: 0.4,
  fog: 0xd6cdbb, fogD: 0.0055, exposure: 0.70,
  sat: 1.14, con: 1.26, lift: 0.004, bloom: 0.26, bloomTh: 0.93, vign: 1.1, grain: 0.035,
  dust: 0xe6c793, dustA: 0.10,
};

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = PALETTE.exposure * 1.15;
  return renderer;
}

export function createScene(renderer) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PALETTE.fog, PALETTE.fogD);

  // sky gradient
  const c = document.createElement('canvas');
  c.width = 8; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#9db6cb');
  grd.addColorStop(1, '#e9d2ab');
  g.fillStyle = grd;
  g.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.48;
  return scene;
}

export function createLighting(scene, target = { x: 0, z: 0 }) {
  const hemi = new THREE.HemisphereLight(PALETTE.hemiSky, PALETTE.hemiGnd, PALETTE.hemiI);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(0x8e8a82, PALETTE.amb));

  const sun = new THREE.DirectionalLight(PALETTE.sun, PALETTE.sunI);
  sun.position.set(...PALETTE.sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
  const sc = sun.shadow.camera;
  sc.left = -52; sc.right = 52; sc.top = 52; sc.bottom = -52;
  sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.intensity = 0.85;
  sun.target.position.set(target.x, 0, target.z);
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(0xbfd2e6, 0.38);
  fill.position.set(-30, 18, -24);
  scene.add(fill);

  return { hemi, sun, fill };
}

export function createComposer(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), PALETTE.bloom, 0.75, PALETTE.bloomTh);
  composer.addPass(bloom);

  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      sat: { value: PALETTE.sat },
      con: { value: PALETTE.con },
      lift: { value: PALETTE.lift },
      vign: { value: PALETTE.vign },
      grain: { value: PALETTE.grain },
      time: { value: 7.7 },
      focusY: { value: 0.52 },
      focusRange: { value: 0.26 },
      blurAmt: { value: 0.0034 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse;
      uniform float sat, con, lift, vign, grain, time, focusY, focusRange, blurAmt;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float band = smoothstep(focusRange, focusRange + 0.30, abs(vUv.y - focusY));
        float r = band * blurAmt;
        if (r > 0.0004) {
          vec3 acc = vec3(0.0);
          float wsum = 0.0;
          for (int i = -2; i <= 2; i++) {
            for (int j = -2; j <= 2; j++) {
              float w = 1.0 / (1.0 + float(i * i + j * j));
              acc += texture2D(tDiffuse, vUv + vec2(float(i) * r, float(j) * r * 1.15)).rgb * w;
              wsum += w;
            }
          }
          c = vec4(acc / wsum, c.a);
        }
        vec3 col = c.rgb;
        float l = dot(col, vec3(0.299,0.587,0.114));
        col = mix(vec3(l), col, sat);
        col *= mix(vec3(0.96, 0.99, 1.05), vec3(1.035, 1.0, 0.965), smoothstep(0.12, 0.78, l));
        col = (col - 0.5) * (con * 1.04) + 0.5 + lift;
        col = pow(max(col, 0.0), vec3(0.96));
        float d = distance(vUv, vec2(0.5));
        col *= mix(1.0, 1.0 - vign * 0.5, smoothstep(0.35, 0.95, d));
        col += (hash(vUv * vec2(1920.0, 1080.0) + time) - 0.5) * grain;
        gl_FragColor = vec4(col, c.a);
      }
    `,
  });
  composer.addPass(grade);

  return { composer, bloom, grade };
}

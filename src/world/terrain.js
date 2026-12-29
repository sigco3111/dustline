import * as THREE from 'three';
import { MAP } from '../config.js';

const G = MAP.size;
const PX = 4096;

const toPx = (m) => ((m + G / 2) / G) * PX;
const toLen = (m) => (m / G) * PX;

function noiseFill(g, w, h, amt, rnd) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
}

function makeGroundTexture(rnd) {
  const rr = rnd.range;
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d');
  g.fillStyle = '#b19a72';
  g.fillRect(0, 0, PX, PX);
  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * PX, y = Math.random() * PX, r = rr(4, 50);
    g.fillStyle = `rgba(${150 + Math.random() * 55 | 0},${128 + Math.random() * 48 | 0},${96 + Math.random() * 40 | 0},${Math.random() * 0.4})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  noiseFill(g, PX, PX, 30, rnd);

  const roadA = { x0: -G / 2, z0: -5.5, x1: G / 2, z1: 5.5 };
  const roadB = { x0: -6.5, z0: -G / 2, x1: 2.0, z1: G / 2 };

  function asphalt(r) {
    g.save();
    g.beginPath(); g.rect(toPx(r.x0), toPx(r.z0), toLen(r.x1 - r.x0), toLen(r.z1 - r.z0)); g.clip();
    g.fillStyle = '#5f594e'; g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 7000; i++) {
      const x = Math.random() * PX, y = Math.random() * PX, s = rr(1, 4);
      const v = 62 + Math.random() * 74 | 0;
      g.fillStyle = `rgba(${v + 8},${v + 4},${v - 6},${Math.random() * 0.55})`;
      g.fillRect(x, y, s, s);
    }
    for (let i = 0; i < 120; i++) {
      const x = Math.random() * PX, y = Math.random() * PX, w = rr(24, 150), h = rr(18, 100);
      g.fillStyle = `rgba(${48 + Math.random() * 30 | 0},${44 + Math.random() * 28 | 0},${38 + Math.random() * 24 | 0},0.5)`;
      g.fillRect(x, y, w, h);
    }
    g.strokeStyle = 'rgba(28,28,30,0.6)';
    for (let i = 0; i < 150; i++) {
      g.lineWidth = rr(0.6, 2.2);
      let x = Math.random() * PX, y = Math.random() * PX;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += rr(-40, 40); y += rr(-40, 40); g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = 'rgba(222,214,192,0.6)';
    const cz = toPx(0);
    for (let x = toPx(-G / 2); x < toPx(G / 2); x += toLen(6)) {
      if (Math.random() < 0.25) continue;
      g.fillRect(x, cz - toLen(0.09), toLen(3.2), toLen(0.18));
    }
    const cx = toPx((r.x0 + r.x1) / 2);
    for (let z = toPx(-G / 2); z < toPx(G / 2); z += toLen(6)) {
      if (Math.random() < 0.25) continue;
      g.fillRect(cx - toLen(0.09), z, toLen(0.18), toLen(3.2));
    }
    g.restore();
  }
  asphalt(roadA);
  asphalt(roadB);

  function sidewalk(x0, z0, x1, z1) {
    g.fillStyle = '#c2b393';
    g.fillRect(toPx(x0), toPx(z0), toLen(x1 - x0), toLen(z1 - z0));
    g.strokeStyle = 'rgba(84,80,70,0.5)';
    g.lineWidth = toLen(0.06);
    for (let x = x0; x < x1; x += 2.2) { g.beginPath(); g.moveTo(toPx(x), toPx(z0)); g.lineTo(toPx(x), toPx(z1)); g.stroke(); }
    for (let z = z0; z < z1; z += 2.2) { g.beginPath(); g.moveTo(toPx(x0), toPx(z)); g.lineTo(toPx(x1), toPx(z)); g.stroke(); }
  }
  sidewalk(-G / 2, -8.6, G / 2, -5.5);
  sidewalk(-G / 2, 5.5, G / 2, 8.6);
  sidewalk(-9.6, -G / 2, -6.5, -8.6);
  sidewalk(-9.6, 8.6, -6.5, G / 2);
  sidewalk(2.0, -G / 2, 5.1, -8.6);
  sidewalk(2.0, 8.6, 5.1, G / 2);

  g.strokeStyle = 'rgba(232,230,216,0.45)';
  g.lineWidth = toLen(0.16);
  g.beginPath(); g.moveTo(0, toPx(-5.5)); g.lineTo(PX, toPx(-5.5)); g.stroke();
  g.beginPath(); g.moveTo(0, toPx(5.5)); g.lineTo(PX, toPx(5.5)); g.stroke();

  // craters
  for (let i = 0; i < 9; i++) {
    const x = rr(-22, 20), z = rr(-11, 11), r = rr(0.7, 1.7);
    const grd = g.createRadialGradient(toPx(x), toPx(z), 0, toPx(x), toPx(z), toLen(r));
    grd.addColorStop(0, 'rgba(40,34,28,0.55)');
    grd.addColorStop(0.62, 'rgba(62,54,44,0.7)');
    grd.addColorStop(0.88, 'rgba(198,175,136,0.55)');
    grd.addColorStop(1, 'rgba(198,175,136,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(toPx(x), toPx(z), toLen(r), 0, 7); g.fill();
    g.strokeStyle = 'rgba(168,146,110,0.4)';
    g.lineWidth = toLen(0.14);
    g.beginPath(); g.arc(toPx(x), toPx(z), toLen(r * 0.95), 0, 7); g.stroke();
  }
  // scorch
  for (let i = 0; i < 8; i++) {
    const x = rr(-22, 22), z = rr(-11, 11), r = rr(1.4, 3.2);
    const grd = g.createRadialGradient(toPx(x), toPx(z), 0, toPx(x), toPx(z), toLen(r));
    grd.addColorStop(0, 'rgba(26,23,20,0.55)');
    grd.addColorStop(1, 'rgba(26,23,20,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(toPx(x), toPx(z), toLen(r), 0, 7); g.fill();
  }
  // tire tracks
  g.strokeStyle = 'rgba(30,30,32,0.3)';
  for (let i = 0; i < 30; i++) {
    g.lineWidth = toLen(rr(0.18, 0.34));
    const z = rr(-4.6, 4.6);
    g.beginPath();
    g.moveTo(0, toPx(z));
    g.bezierCurveTo(PX * 0.3, toPx(z + rr(-1, 1)), PX * 0.7, toPx(z + rr(-1, 1)), PX, toPx(z + rr(-1.2, 1.2)));
    g.stroke();
  }
  // wind-blown sand drifts
  for (let i = 0; i < 90; i++) {
    const x = rr(-G / 2, G / 2), z = rr(-8.5, 8.5), r = rr(1.2, 4.2);
    const grd = g.createRadialGradient(toPx(x), toPx(z), 0, toPx(x), toPx(z), toLen(r));
    grd.addColorStop(0, `rgba(196,172,132,${0.16 + Math.random() * 0.22})`);
    grd.addColorStop(1, 'rgba(196,172,132,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(toPx(x), toPx(z), toLen(r), 0, 7); g.fill();
  }
  // dust/rubble speckle
  for (let i = 0; i < 16000; i++) {
    const x = rr(-G / 2, G / 2), z = rr(-G / 2, G / 2);
    if (Math.abs(z) < 5.0 && Math.random() < 0.75) continue;
    g.fillStyle = `rgba(${182 + Math.random() * 55 | 0},${160 + Math.random() * 50 | 0},${124 + Math.random() * 44 | 0},${Math.random() * 0.5})`;
    const s = rr(0.7, 3.0);
    g.fillRect(toPx(x), toPx(z), s, s);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeRoughTexture(rnd) {
  const rr = rnd.range;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const p2 = (m) => ((m + G / 2) / G) * S;
  const l2 = (m) => (m / G) * S;
  g.fillStyle = '#d0d0d0';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#a0a0a0';
  g.fillRect(0, p2(-5.5), S, l2(11));
  g.fillRect(p2(-6.5), 0, l2(8.5), S);
  for (let i = 0; i < 80; i++) {
    const x = rr(-40, 40), z = rr(-30, 30), r = rr(0.6, 3.2);
    const grd = g.createRadialGradient(p2(x), p2(z), 0, p2(x), p2(z), l2(r));
    grd.addColorStop(0, 'rgba(150,150,150,0.55)');
    grd.addColorStop(1, 'rgba(150,150,150,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(p2(x), p2(z), l2(r), 0, 7); g.fill();
  }
  noiseFill(g, S, S, 40, rnd);
  return new THREE.CanvasTexture(c);
}

export function createGround(rnd) {
  const geo = new THREE.PlaneGeometry(G, G);
  const mat = new THREE.MeshStandardMaterial({
    map: makeGroundTexture(rnd),
    roughnessMap: makeRoughTexture(rnd),
    roughness: 1,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  return mesh;
}

// Outer sand plate so the map edge does not read as a floating diorama edge
export function createOuterSand() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xa8916c, roughness: 1 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.06;
  mesh.receiveShadow = true;
  mesh.name = 'outer-sand';
  return mesh;
}

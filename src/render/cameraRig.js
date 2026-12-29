import * as THREE from 'three';
import { CAMERA, MAP } from '../config.js';

// Orthographic 45° quarter view — same rig as mockup v4, now with pan / zoom / rotate
export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    this.target = new THREE.Vector2(-24, 0); // start looking at the player's side
    this.viewHeight = CAMERA.viewHeight;
    this.yaw = CAMERA.yaw;
    this.tilt = CAMERA.tilt;
    this.dist = CAMERA.dist;
    this.aspect = aspect;
    this.shake = 0;
    this.setAspect(aspect);
    this.apply();
  }

  setAspect(aspect) {
    this.aspect = aspect;
    const h = this.viewHeight * 0.5;
    const w = h * aspect;
    this.camera.left = -w;
    this.camera.right = w;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();
  }

  apply() {
    const h = this.viewHeight * 0.5;
    const w = h * this.aspect;
    this.camera.left = -w;
    this.camera.right = w;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();

    const cosT = Math.cos(this.tilt), sinT = Math.sin(this.tilt);
    const hd = this.dist * cosT;
    const vy = this.dist * sinT;
    this.camera.position.set(
      this.target.x + hd * Math.cos(this.yaw),
      vy,
      this.target.y + hd * Math.sin(this.yaw),
    );
    this.camera.lookAt(this.target.x, 0, this.target.y);
    this.camera.updateMatrixWorld();
  }

  // screen-space pan input: x = right, y = forward (both in [-1,1])
  panScreen(x, y, dt) {
    const speed = CAMERA.panSpeed * (this.viewHeight / CAMERA.viewHeight) * dt;
    const fwd = new THREE.Vector2(-Math.cos(this.yaw), -Math.sin(this.yaw));
    const right = new THREE.Vector2(Math.sin(this.yaw), -Math.cos(this.yaw));
    this.target.x += (right.x * x + fwd.x * y) * speed;
    this.target.y += (right.y * x + fwd.y * y) * speed;
    this.clamp();
    this.apply();
  }

  panGround(dx, dz) {
    this.target.x += dx;
    this.target.y += dz;
    this.clamp();
    this.apply();
  }

  zoomAt(factor, groundPoint = null) {
    const before = this.viewHeight;
    this.viewHeight = THREE.MathUtils.clamp(this.viewHeight * factor, CAMERA.minViewHeight, CAMERA.maxViewHeight);
    if (groundPoint && groundPoint.distanceTo) {
      // keep the cursor's ground point roughly under the cursor
      const ratio = this.viewHeight / before;
      this.target.x = groundPoint.x + (this.target.x - groundPoint.x) * ratio;
      this.target.y = groundPoint.z + (this.target.y - groundPoint.z) * ratio;
    }
    this.clamp();
    this.apply();
  }

  rotate(dir) {
    this.yaw += CAMERA.rotateStep * dir;
    this.apply();
  }

  setTarget(x, z, instant = true) {
    this.target.set(x, z);
    this.clamp();
    if (instant) this.apply();
  }

  clamp() {
    const lim = MAP.half - 4;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -lim, lim);
    this.target.y = THREE.MathUtils.clamp(this.target.y, -lim, lim);
  }

  // ray from screen (ndc) onto the ground plane y = height
  screenToGround(ndc, height = 0) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, hit) ? hit : null;
  }

  worldToScreen(v3) {
    const p = v3.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5), y: (-p.y * 0.5 + 0.5) };
  }

  get groundRight() {
    return new THREE.Vector2(Math.sin(this.yaw), -Math.cos(this.yaw));
  }

  get groundForward() {
    return new THREE.Vector2(-Math.cos(this.yaw), -Math.sin(this.yaw));
  }
}

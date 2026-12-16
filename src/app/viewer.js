import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export class Viewer {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 1000);
    this.camera.up.set(0, 0, 1);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.1));
    const d = new THREE.DirectionalLight(0xffffff, 2.2);
    d.position.set(-40, -60, 90);
    this.scene.add(d);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.7);
    d2.position.set(60, 40, 30);
    this.scene.add(d2);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, metalness: 0.0 });
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.enablePan = false;
    this.controls.addEventListener('change', () => this.draw());
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    const loop = () => {
      if (this.host.offsetParent && this.controls.update()) this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }
  setColor(hex) {
    this.mat.color.set(hex);
    this.draw();
  }
  setMesh(tris) {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tris, 3));
    g = toCreasedNormals(g, 0.6);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.scene.add(this.mesh);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const r = g.boundingSphere.radius,
      c = g.boundingSphere.center.clone();
    this.radius = r;
    this.center = c;
    const keep = this.hasView;
    if (!keep) {
      this.camera.position.set(c.x, c.y - r * 1.35, c.z + r * 1.85);
      this.hasView = true;
    } else {
      // keep the user's viewing direction; keep their zoom only while the part stays about the same size
      const d = this.camera.position.clone().sub(this.controls.target);
      if (Math.abs(r / this.lastRadius - 1) > 0.1) d.setLength(r * 2.29);
      this.camera.position.copy(c).add(d);
    }
    this.lastRadius = r;
    this.controls.target.copy(c);
    this.controls.minDistance = r * 1.2;
    this.controls.maxDistance = r * 6;
    this.camera.near = r * 0.1;
    this.camera.far = r * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.resize();
    this.draw();
  }
  resetView() {
    if (!this.radius) return;
    const r = this.radius,
      c = this.center;
    this.camera.position.set(c.x, c.y - r * 1.35, c.z + r * 1.85);
    this.controls.target.copy(c);
    this.controls.update();
    this.draw();
  }
  resize() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the whole keychain in frame on narrow cards
    this.camera.fov = w / h < 1.6 ? 28 * Math.min(1.5, 1.6 / (w / h)) : 28;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  draw() {
    this.renderer.render(this.scene, this.camera);
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

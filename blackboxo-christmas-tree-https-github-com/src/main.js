import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const canvas = document.querySelector("#scene");
const modeLabel = document.querySelector("#modeLabel");
const particleCountLabel = document.querySelector("#particleCount");
const toggleButton = document.querySelector("#toggleTree");
const sparkleButton = document.querySelector("#sparkle");
const photoInput = document.querySelector("#photoInput");
const cameraToggle = document.querySelector("#cameraToggle");
const cameraPreview = document.querySelector("#cameraPreview");
const cameraStatus = document.querySelector("#cameraStatus");
const gestureLabel = document.querySelector("#gestureLabel");
const gestureHint = document.querySelector("#gestureHint");

const PARTICLES = 5200;
const TREE_HEIGHT = 9.8;
const TREE_RADIUS = 3.25;

let treeMode = true;
let burst = 0;
let pointerGlow = 0;
let handLandmarker = null;
let cameraStream = null;
let cameraEnabled = false;
let lastVideoTime = -1;
let gestureMode = "none";
const clock = new THREE.Clock();
const pointer = new THREE.Vector2(99, 99);
const raycaster = new THREE.Raycaster();
const photos = [];
const gestureCamera = {
  active: false,
  azimuth: 0,
  elevation: 0.22,
  targetAzimuth: 0,
  targetElevation: 0.22,
  radius: 14.6,
  targetRadius: 14.6,
  pinchRatio: 1.6,
};

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x061210, 0.037);

const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 80);
camera.position.set(0, 2.2, 14.5);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.enablePan = false;
controls.minDistance = 7.5;
controls.maxDistance = 22;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.6;
controls.target.set(0, 0.8, 0);

const treePositions = new Float32Array(PARTICLES * 3);
const chaosPositions = new Float32Array(PARTICLES * 3);
const currentPositions = new Float32Array(PARTICLES * 3);
const colors = new Float32Array(PARTICLES * 3);
const sizes = new Float32Array(PARTICLES);
const phases = new Float32Array(PARTICLES);

const colorPine = new THREE.Color("#0be090");
const colorGold = new THREE.Color("#f7c85d");
const colorBerry = new THREE.Color("#ff4762");
const colorSnow = new THREE.Color("#f8f0d6");
const tempColor = new THREE.Color();

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function setVector(array, index, x, y, z) {
  const offset = index * 3;
  array[offset] = x;
  array[offset + 1] = y;
  array[offset + 2] = z;
}

function createParticleTexture() {
  const sprite = document.createElement("canvas");
  sprite.width = 128;
  sprite.height = 128;
  const ctx = sprite.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.22, "rgba(255,238,169,0.92)");
  gradient.addColorStop(0.58, "rgba(78,255,180,0.35)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(sprite);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildParticles() {
  for (let i = 0; i < PARTICLES; i += 1) {
    const branch = i % 11;
    const t = i / (PARTICLES - 1);
    const y = (0.5 - t) * TREE_HEIGHT + rand(-0.025, 0.025);
    const layerRadius = Math.pow(t, 0.78) * TREE_RADIUS;
    const ribbon = branch < 3 ? 0.28 : 0;
    const angle =
      i * 0.42 +
      Math.sin(t * Math.PI * 8) * 0.42 +
      ribbon * Math.sin(t * Math.PI * 28);
    const radialJitter = rand(-0.08, 0.08);
    const radius = Math.max(0.05, layerRadius + radialJitter);

    const garland = branch === 0 || branch === 1;
    const ornament = branch === 7 || branch === 8;

    setVector(
      treePositions,
      i,
      Math.cos(angle) * radius,
      y,
      Math.sin(angle) * radius
    );

    const chaosRadius = rand(5.5, 14);
    const chaosAngle = rand(0, Math.PI * 2);
    setVector(
      chaosPositions,
      i,
      Math.cos(chaosAngle) * chaosRadius,
      rand(-6.5, 7.5),
      Math.sin(chaosAngle) * chaosRadius + rand(-4, 4)
    );

    if (garland) {
      tempColor.copy(colorGold).lerp(colorSnow, rand(0, 0.35));
      sizes[i] = rand(0.08, 0.14);
    } else if (ornament) {
      tempColor.copy(Math.random() > 0.45 ? colorBerry : colorGold);
      sizes[i] = rand(0.12, 0.2);
    } else {
      tempColor.copy(colorPine).lerp(colorSnow, rand(0, 0.28));
      sizes[i] = rand(0.055, 0.11);
    }

    colors.set([tempColor.r, tempColor.g, tempColor.b], i * 3);
    phases[i] = rand(0, Math.PI * 2);
    currentPositions.set(treePositions.slice(i * 3, i * 3 + 3), i * 3);
  }
}

buildParticles();
particleCountLabel.textContent = `${PARTICLES} 个粒子`;

const geometry = new THREE.BufferGeometry();
geometry.setAttribute("position", new THREE.BufferAttribute(currentPositions, 3));
geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));

const material = new THREE.PointsMaterial({
  size: 0.12,
  sizeAttenuation: true,
  vertexColors: true,
  map: createParticleTexture(),
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  opacity: 0.95,
});

const points = new THREE.Points(geometry, material);
scene.add(points);

const star = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.48, 1),
  new THREE.MeshBasicMaterial({
    color: 0xffdf7a,
    transparent: true,
    opacity: 0.96,
  })
);
star.position.set(0, TREE_HEIGHT / 2 + 0.52, 0);
scene.add(star);

const starGlow = new THREE.PointLight(0xffd985, 7, 9);
starGlow.position.copy(star.position);
scene.add(starGlow);

const warmLight = new THREE.PointLight(0xf1aa54, 3.2, 18);
warmLight.position.set(-4, 2.5, 7);
scene.add(warmLight);

const ambient = new THREE.AmbientLight(0xd7fff0, 0.5);
scene.add(ambient);

async function loadPhotoSource(file) {
  if ("createImageBitmap" in window) {
    return createImageBitmap(file, {
      imageOrientation: "from-image",
      premultiplyAlpha: "premultiply",
    });
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("图片读取失败"));
    };
    img.src = url;
  });
}

async function makePhotoTexture(file) {
  const img = await loadPhotoSource(file);
  const frame = document.createElement("canvas");
  frame.width = 512;
  frame.height = 620;
  const ctx = frame.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff8e8";
  ctx.shadowColor = "rgba(0,0,0,0.32)";
  ctx.shadowBlur = 16;
  ctx.fillRect(36, 28, 440, 552);

  const sourceWidth = img.width || img.videoWidth;
  const sourceHeight = img.height || img.videoHeight;
  const scale = Math.max(386 / sourceWidth, 410 / sourceHeight);
  const w = sourceWidth * scale;
  const h = sourceHeight * scale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(63, 54, 386, 410);
  ctx.clip();
  ctx.drawImage(img, 63 + (386 - w) / 2, 54 + (410 - h) / 2, w, h);
  ctx.restore();
  ctx.fillStyle = "#d64b56";
  ctx.beginPath();
  ctx.arc(256, 514, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(150, 104, 48, 0.22)";
  ctx.lineWidth = 6;
  ctx.strokeRect(61, 52, 390, 414);

  if ("close" in img) {
    img.close();
  }

  const texture = new THREE.CanvasTexture(frame);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = true;
  return texture;
}

async function addPhotos(files) {
  const selected = [...files].slice(0, 8);
  for (const file of selected) {
    const texture = await makePhotoTexture(file);
    const index = photos.length;
    const angle = index * 1.18 + 0.45;
    const y = rand(-2.4, 2.4);
    const radius = 3.55 + rand(-0.25, 0.3);
    const photo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 1.05),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
      })
    );
    photo.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    photo.lookAt(0, y, 0);
    photo.rotateY(Math.PI);
    photo.userData.phase = rand(0, Math.PI * 2);
    photos.push(photo);
    scene.add(photo);
  }
}

function setMode(nextTreeMode) {
  if (treeMode === nextTreeMode) {
    return;
  }
  treeMode = nextTreeMode;
  modeLabel.textContent = treeMode ? "圣诞树模式" : "散开模式";
  toggleButton.classList.toggle("primary", treeMode);
  if (!treeMode) {
    sparkle();
  }
}

function sparkle() {
  burst = 1;
  star.scale.setScalar(1.75);
}

function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function readHandGesture(landmarks) {
  const wrist = landmarks[0];
  const palmWidth = Math.max(distance2D(landmarks[5], landmarks[17]), 0.001);
  const pinchRatio = THREE.MathUtils.clamp(
    distance2D(landmarks[4], landmarks[8]) / palmWidth,
    0.35,
    2.45
  );
  const fingers = [
    [4, 3],
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];
  let extended = 0;

  for (const [tipIndex, jointIndex] of fingers) {
    const tipDistance = distance2D(landmarks[tipIndex], wrist);
    const jointDistance = distance2D(landmarks[jointIndex], wrist);
    if (tipDistance > jointDistance + palmWidth * 0.18) {
      extended += 1;
    }
  }

  const handCenter = landmarks.reduce(
    (center, point) => {
      center.x += point.x / landmarks.length;
      center.y += point.y / landmarks.length;
      return center;
    },
    { x: 0, y: 0 }
  );

  if (extended >= 4) {
    return { type: "open", center: handCenter, pinchRatio };
  }

  if (extended <= 1) {
    return { type: "fist", center: handCenter, pinchRatio };
  }

  return { type: "moving", center: handCenter, pinchRatio };
}

function updateGestureUi(label, hint, status = null) {
  gestureLabel.textContent = label;
  gestureHint.textContent = hint;
  if (status) {
    cameraStatus.textContent = status;
  }
}

async function createHandLandmarker() {
  if (handLandmarker) {
    return handLandmarker;
  }

  updateGestureUi("正在加载手势模型", "第一次加载可能需要几秒。", "摄像头加载中");
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 1,
  });

  return handLandmarker;
}

async function startGestureCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    updateGestureUi("无法使用摄像头", "当前浏览器不支持摄像头访问。", "无摄像头");
    return;
  }

  cameraToggle.disabled = true;

  try {
    await createHandLandmarker();
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: "user",
      },
      audio: false,
    });
    cameraPreview.srcObject = cameraStream;
    await cameraPreview.play();
    cameraEnabled = true;
    lastVideoTime = -1;
    cameraToggle.classList.add("primary");
    cameraToggle.querySelector("span").textContent = "关闭";
    updateGestureUi("把手放进画面", "张开手掌散开，握拳回到圣诞树。", "摄像头开启");
  } catch (error) {
    updateGestureUi("摄像头被拦截", "请允许摄像头权限后再试一次。", "摄像头受限");
    console.warn(error);
  } finally {
    cameraToggle.disabled = false;
  }
}

function stopGestureCamera() {
  cameraEnabled = false;
  gestureCamera.active = false;
  gestureMode = "none";
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) {
      track.stop();
    }
  }
  cameraStream = null;
  cameraPreview.srcObject = null;
  cameraToggle.classList.remove("primary");
  cameraToggle.querySelector("span").textContent = "手势";
  updateGestureUi("手势未开启", "点击“手势”后用手掌控制。", "摄像头关闭");
}

function updateGestureTracking() {
  if (!cameraEnabled || !handLandmarker || cameraPreview.readyState < 2) {
    return;
  }

  if (cameraPreview.currentTime === lastVideoTime) {
    return;
  }

  lastVideoTime = cameraPreview.currentTime;
  const results = handLandmarker.detectForVideo(cameraPreview, performance.now());
  const landmarks = results.landmarks?.[0];

  if (!landmarks) {
    gestureCamera.active = false;
    controls.autoRotate = true;
    updateGestureUi("没有识别到手", "请把一只手放到摄像头画面里。", "寻找手势");
    return;
  }

  const gesture = readHandGesture(landmarks);
  gestureCamera.active = true;
  gestureCamera.targetAzimuth = (0.5 - gesture.center.x) * Math.PI * 1.5;
  gestureCamera.targetElevation = THREE.MathUtils.clamp(
    (0.5 - gesture.center.y) * 0.9 + 0.22,
    -0.4,
    0.75
  );
  gestureCamera.pinchRatio = gesture.pinchRatio;
  gestureCamera.targetRadius = THREE.MathUtils.mapLinear(
    gesture.pinchRatio,
    0.35,
    2.45,
    controls.maxDistance,
    controls.minDistance
  );

  if (gesture.type === "open") {
    setMode(false);
    gestureMode = "open";
    updateGestureUi("张开手掌：散开", "两指分开放大，合拢缩小。", "粒子散开");
  } else if (gesture.type === "fist") {
    setMode(true);
    gestureMode = "fist";
    updateGestureUi("握拳：圣诞树", "两指分开放大，合拢缩小。", "圣诞树");
  } else if (gestureMode !== "moving") {
    gestureMode = "moving";
    updateGestureUi("正在跟踪手势", "移动手控制视角，两指开合缩放。", "手势跟踪中");
  }
}

function updateGestureCamera(delta) {
  if (!gestureCamera.active) {
    return;
  }

  controls.autoRotate = false;
  gestureCamera.azimuth = THREE.MathUtils.lerp(
    gestureCamera.azimuth,
    gestureCamera.targetAzimuth,
    1 - Math.pow(0.03, delta)
  );
  gestureCamera.elevation = THREE.MathUtils.lerp(
    gestureCamera.elevation,
    gestureCamera.targetElevation,
    1 - Math.pow(0.03, delta)
  );
  gestureCamera.radius = THREE.MathUtils.lerp(
    gestureCamera.radius,
    gestureCamera.targetRadius,
    1 - Math.pow(0.04, delta)
  );

  const radius = THREE.MathUtils.clamp(
    gestureCamera.radius,
    controls.minDistance,
    controls.maxDistance
  );
  camera.position.set(
    Math.sin(gestureCamera.azimuth) * Math.cos(gestureCamera.elevation) * radius,
    controls.target.y + Math.sin(gestureCamera.elevation) * radius,
    Math.cos(gestureCamera.azimuth) * Math.cos(gestureCamera.elevation) * radius
  );
  camera.lookAt(controls.target);
}

function handlePointerMove(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
  pointerGlow = 1;
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

function updateParticles(time, delta) {
  raycaster.setFromCamera(pointer, camera);
  const attractPoint = raycaster.ray.at(7.4, new THREE.Vector3());
  const target = treeMode ? treePositions : chaosPositions;
  const other = treeMode ? chaosPositions : treePositions;
  const position = geometry.attributes.position.array;
  const colorAttr = geometry.attributes.color.array;
  const speed = 1 - Math.pow(0.0001, delta);

  for (let i = 0; i < PARTICLES; i += 1) {
    const offset = i * 3;
    const twinkle = 0.5 + 0.5 * Math.sin(time * 2.2 + phases[i]);
    const sourceBlend = burst * Math.sin(phases[i] + time * 4) * 0.035;
    const tx = target[offset] + other[offset] * sourceBlend;
    const ty =
      target[offset + 1] +
      Math.sin(time * 1.5 + phases[i]) * (treeMode ? 0.025 : 0.08);
    const tz = target[offset + 2] + other[offset + 2] * sourceBlend;

    position[offset] += (tx - position[offset]) * speed;
    position[offset + 1] += (ty - position[offset + 1]) * speed;
    position[offset + 2] += (tz - position[offset + 2]) * speed;

    const dx = attractPoint.x - position[offset];
    const dy = attractPoint.y - position[offset + 1];
    const dz = attractPoint.z - position[offset + 2];
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance < 1.15 && pointerGlow > 0.02) {
      const force = (1.15 - distance) * 0.018 * pointerGlow;
      position[offset] -= dx * force;
      position[offset + 1] -= dy * force;
      position[offset + 2] -= dz * force;
      colorAttr[offset] = Math.min(1, colorAttr[offset] + 0.018);
      colorAttr[offset + 1] = Math.min(1, colorAttr[offset + 1] + 0.014);
      colorAttr[offset + 2] = Math.min(1, colorAttr[offset + 2] + 0.01);
    }

    if (i % 7 === 0) {
      colorAttr[offset] = Math.min(1, colors[offset] + twinkle * burst * 0.18);
      colorAttr[offset + 1] = Math.min(1, colors[offset + 1] + twinkle * 0.08);
      colorAttr[offset + 2] = Math.min(1, colors[offset + 2] + burst * 0.05);
    }
  }

  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.color.needsUpdate = true;
  burst *= Math.pow(0.05, delta);
  pointerGlow *= Math.pow(0.08, delta);
}

function animatePhotos(time) {
  for (const photo of photos) {
    photo.position.y += Math.sin(time + photo.userData.phase) * 0.0008;
    photo.rotation.z = Math.sin(time * 1.1 + photo.userData.phase) * 0.035;
  }
}

function animate() {
  const delta = Math.min(clock.getDelta(), 0.04);
  const time = clock.elapsedTime;

  updateGestureTracking();
  updateGestureCamera(delta);
  updateParticles(time, delta);
  animatePhotos(time);
  controls.update();

  points.rotation.y += treeMode ? 0.0009 : 0.0018;
  star.rotation.y += delta * 0.95;
  star.rotation.x += delta * 0.5;
  star.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.pow(0.02, delta));
  starGlow.intensity = 6.5 + Math.sin(time * 4) * 1.4 + burst * 8;
  material.size = 0.105 + burst * 0.035 + Math.sin(time * 1.7) * 0.004;

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

toggleButton.addEventListener("click", () => setMode(!treeMode));
sparkleButton.addEventListener("click", sparkle);
photoInput.addEventListener("change", (event) => addPhotos(event.target.files));
cameraToggle.addEventListener("click", () => {
  if (cameraEnabled) {
    stopGestureCamera();
  } else {
    startGestureCamera();
  }
});
window.addEventListener("resize", resize);
window.addEventListener("pointermove", handlePointerMove);
window.addEventListener("pointerdown", () => {
  sparkle();
  controls.autoRotate = false;
});
window.addEventListener("pointerup", () => {
  controls.autoRotate = true;
});

resize();
setMode(true);
animate();

/**
 * HAKOMILK - Master 3D Experience (Three.js)
 * Implements milk.glb with pristine porcelain materials, studio illumination,
 * perfectly aligned front/back brand labels (positioned on the upper white body),
 * and responsive Z-axis scroll rotation.
 */

(function () {
  'use strict';

  let scene, camera, renderer;
  let milkModel = null;
  let modelPivot = null;
  let particles = null;
  let isInspectMode = false;
  let inspectControls = null;

  // Scroll interpolation states
  let scrollProgress = 0;
  let targetRotationZ = 0;
  let currentRotationZ = 0;
  let targetRotationY = 0;
  let currentRotationY = 0;
  let targetRotationX = 0;
  let currentRotationX = 0;

  let targetPosX = 0;
  let currentPosX = 0;
  let targetPosY = 0;
  let currentPosY = 0;
  let targetPosZ = 0;
  let currentPosZ = 0;

  let mouseX = 0;
  let mouseY = 0;
  let windowHalfX = window.innerWidth / 2;
  let windowHalfY = window.innerHeight / 2;

  const container = document.getElementById('webgl-canvas-container');

  function init() {
    if (!container) return;

    // 1. Scene
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x08090b, 0.032);

    // 2. Camera Setup
    const aspect = window.innerWidth / window.innerHeight;
    camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    camera.position.set(0, 0, 7.2);

    // 3. Renderer with ACES Filmic Tone Mapping & High Precision Shadowing
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.4;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // 4. Lighting Rig
    setupStudioLighting();

    // 5. Floating Sub-Zero Mist Particles
    createSubZeroParticles();

    // 6. Load milk.glb
    loadMilkModel();

    // 7. Event Listeners
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('scroll', onScroll, { passive: true });

    onScroll();
    animate();
  }

  function setupStudioLighting() {
    // Ambient Light - Luminous cool atmosphere
    const ambientLight = new THREE.AmbientLight(0xf2f7ff, 1.8);
    scene.add(ambientLight);

    // Key Studio Light (Warm champagne angle)
    const keyLight = new THREE.DirectionalLight(0xfffbf2, 3.4);
    keyLight.position.set(5, 7, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    scene.add(keyLight);

    // Front Illuminator (Guarantees milk label clarity)
    const frontLight = new THREE.DirectionalLight(0xffffff, 2.4);
    frontLight.position.set(0, 1, 8);
    scene.add(frontLight);

    // Glacial Rim Backlight (Crisp polar edge highlight)
    const rimLight = new THREE.DirectionalLight(0x95c8f8, 3.8);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    // Warm Under Bounce Light
    const bounceLight = new THREE.DirectionalLight(0xc8ad8d, 1.3);
    bounceLight.position.set(1, -6, 2);
    scene.add(bounceLight);
  }

  function createSubZeroParticles() {
    const count = 280;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count * 3; i += 3) {
      positions[i] = (Math.random() - 0.5) * 18;
      positions[i + 1] = (Math.random() - 0.5) * 15;
      positions[i + 2] = (Math.random() - 0.5) * 12;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: 0xebf3fd,
      size: 0.045,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending
    });

    particles = new THREE.Points(geometry, material);
    scene.add(particles);
  }

  // Create crisp luxury typographical brand label sized at 800x1400 (aspect ratio ~1:1.75)
  function createBrandLabelTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 1400;
    const ctx = canvas.getContext('2d');

    // Crystal pure white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1400);

    // Outer champagne gold border
    ctx.strokeStyle = '#c8ad8d';
    ctx.lineWidth = 7;
    ctx.strokeRect(45, 45, 710, 1310);

    // Inner fine border
    ctx.strokeStyle = '#18202c';
    ctx.lineWidth = 2;
    ctx.strokeRect(60, 60, 680, 1280);

    // Top Emblem Icon
    ctx.fillStyle = '#c8ad8d';
    ctx.beginPath();
    ctx.arc(400, 170, 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', 400, 170);

    // Brand Name: HAKOMILK
    ctx.fillStyle = '#0a0d14';
    ctx.font = 'bold 84px Cinzel, serif';
    ctx.fillText('HAKOMILK', 400, 310);

    // Subtitle
    ctx.fillStyle = '#c8ad8d';
    ctx.font = '600 24px Syne, sans-serif';
    ctx.fillText('HIGHLAND SINGLE ESTATE', 400, 380);

    // Gold Divider line
    ctx.fillStyle = '#c8ad8d';
    ctx.fillRect(300, 420, 200, 3);

    // Specs
    ctx.fillStyle = '#2d3748';
    ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('COLD-FILTERED A2 MILK', 400, 490);

    ctx.fillStyle = '#718096';
    ctx.font = '22px "Space Mono", monospace';
    ctx.fillText('1000 ML • NET 33.8 FL OZ', 400, 545);

    // Center Graphic Seal
    ctx.strokeStyle = 'rgba(200, 173, 141, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(400, 750, 95, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0a0d14';
    ctx.font = 'italic 38px "Cormorant Garamond", serif';
    ctx.fillText('Pure Reserve', 400, 740);
    ctx.fillStyle = '#c8ad8d';
    ctx.font = '600 18px "Space Mono", monospace';
    ctx.fillText('EST. 2026', 400, 780);

    // Terroir Coordinates
    ctx.fillStyle = '#8c98a9';
    ctx.font = '22px "Space Mono", monospace';
    ctx.fillText('LAT 43°34\'N • ELEV 1,280M', 400, 1020);
    ctx.fillText('SUB-ZERO ALPINE SANCTUARY', 400, 1065);

    // Batch ID
    ctx.fillStyle = '#1a2230';
    ctx.font = 'bold 24px "Space Mono", monospace';
    ctx.fillText('[ ALLOCATION BATCH #082 ]', 400, 1180);

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 16;
    texture.needsUpdate = true;
    return texture;
  }

  function loadMilkModel() {
    const loader = new THREE.GLTFLoader();

    loader.load(
      'milk.glb',
      function (gltf) {
        milkModel = gltf.scene;

        // Compute Bounding Box
        const bbox = new THREE.Box3().setFromObject(milkModel);
        const center = bbox.getCenter(new THREE.Vector3());
        const size = bbox.getSize(new THREE.Vector3());

        // Center Model Geometry Pivot
        milkModel.position.set(-center.x, -center.y, -center.z);

        modelPivot = new THREE.Group();
        modelPivot.add(milkModel);

        // Normalize Scale to ~2.8 units height
        const maxDim = Math.max(size.x, size.y, size.z);
        const targetScale = 2.8 / (maxDim || 1);
        modelPivot.scale.set(targetScale, targetScale, targetScale);

        // Upgrade in-place materials safely to avoid iterable array bugs
        milkModel.traverse(function (child) {
          if (child.isMesh && child.material) {
            child.castShadow = true;
            child.receiveShadow = true;

            const matList = Array.isArray(child.material) ? child.material : [child.material];
            matList.forEach(function (mat) {
              if (mat) {
                if (mat.name === 'Material.002') {
                  // Midnight Polar Sapphire Cap & Bands
                  mat.color.setHex(0x162232);
                  mat.roughness = 0.22;
                  mat.metalness = 0.45;
                } else {
                  // Porcelain Pure White Milk Carton Body
                  mat.color.setHex(0xffffff);
                  mat.roughness = 0.14;
                  mat.metalness = 0.02;
                }
                mat.needsUpdate = true;
              }
            });
          }
        });

        // =====================================================================
        // PERFECT LABEL PLACEMENT IN GLTF LOCAL VERTEX SPACE:
        // White body vertices span exactly from Y = 0.449 to Y = 2.737.
        // Midpoint in milkModel local space is exactly Y = 1.593!
        // Height is 2.288 units; we use height 2.20 for an immaculate fit.
        // =====================================================================
        const labelTexture = createBrandLabelTexture();
        const labelWidth = size.x * 0.94;
        const labelHeight = 2.20; // Fills 96% of the white front body
        const labelGeo = new THREE.PlaneGeometry(labelWidth, labelHeight);
        const labelMat = new THREE.MeshBasicMaterial({
          map: labelTexture,
          side: THREE.DoubleSide
        });

        // Exact midpoint of the white panel between Y=0.449 and Y=2.737
        const frontLabel = new THREE.Mesh(labelGeo, labelMat);
        frontLabel.position.set(0, 1.593, 1.012);
        milkModel.add(frontLabel);

        // Back label for complete 360 inspection
        const backLabel = frontLabel.clone();
        backLabel.position.set(0, 1.593, -1.012);
        backLabel.rotation.y = Math.PI;
        milkModel.add(backLabel);

        scene.add(modelPivot);

        // Initial entrance
        modelPivot.position.y = -2.5;
        modelPivot.scale.set(0.1, 0.1, 0.1);

        if (window.gsap) {
          gsap.to(modelPivot.position, {
            y: 0,
            duration: 1.6,
            ease: 'power3.out',
            delay: 0.3
          });
          gsap.to(modelPivot.scale, {
            x: targetScale,
            y: targetScale,
            z: targetScale,
            duration: 1.6,
            ease: 'power3.out',
            delay: 0.3
          });
        } else {
          modelPivot.position.y = 0;
          modelPivot.scale.set(targetScale, targetScale, targetScale);
        }

        window.dispatchEvent(new CustomEvent('3d-model-ready'));
      },
      undefined,
      function (err) {
        console.error('GLTF loading error:', err);
        window.dispatchEvent(new CustomEvent('3d-model-ready'));
      }
    );
  }

  // Scroll Event - Core Z-Axis Rotation Choreography
  function onScroll() {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (docHeight <= 0) return;

    scrollProgress = Math.max(0, Math.min(1, window.scrollY / docHeight));

    // =========================================================================
    // USER REQUIREMENT: Z-Axis Rotation on Scroll
    // Smoothly rotates along Z-axis up to ~1170 degrees (3.25 full spins)
    // =========================================================================
    targetRotationZ = scrollProgress * Math.PI * 6.5;

    if (scrollProgress < 0.22) {
      // Hero: Centered with slight greeting tilt
      const p = scrollProgress / 0.22;
      targetPosX = p * 1.8;
      targetPosY = -p * 0.15;
      targetPosZ = 0;
      targetRotationY = p * 0.9;
      targetRotationX = 0.1 + p * 0.2;
    } else if (scrollProgress < 0.52) {
      // Act I (The Terroir): Slides right next to sanctuary photo
      const p = (scrollProgress - 0.22) / 0.3;
      targetPosX = 1.8 - p * 1.8;
      targetPosY = -0.15 + p * 0.3;
      targetPosZ = p * 0.5;
      targetRotationY = 0.9 + p * 1.8;
      targetRotationX = 0.3 - p * 0.2;
    } else if (scrollProgress < 0.78) {
      // Act II (3D Anatomy): Center stage rotating with 4 spec cards
      const p = (scrollProgress - 0.52) / 0.26;
      targetPosX = -p * 1.85;
      targetPosY = 0.15 - p * 0.15;
      targetPosZ = 0.5 - p * 0.4;
      targetRotationY = 2.7 + p * 1.5;
      targetRotationX = 0.1 + p * 0.2;
    } else {
      // Act III & IV: Settles gracefully toward footer pedestal
      const p = (scrollProgress - 0.78) / 0.22;
      targetPosX = -1.85 + p * 1.85;
      targetPosY = -p * 0.8;
      targetPosZ = 0.1;
      targetRotationY = 4.2 + p * 1.2;
      targetRotationX = 0.3 + p * 0.3;
    }
  }

  function onMouseMove(event) {
    mouseX = (event.clientX - windowHalfX) * 0.0006;
    mouseY = (event.clientY - windowHalfY) * 0.0006;
  }

  function onWindowResize() {
    windowHalfX = window.innerWidth / 2;
    windowHalfY = window.innerHeight / 2;

    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  let clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);

    const elapsedTime = clock.getElapsedTime();

    if (particles) {
      particles.rotation.y = elapsedTime * 0.03;
      particles.rotation.x = Math.sin(elapsedTime * 0.02) * 0.06;
    }

    if (modelPivot && !isInspectMode) {
      // Organic zero-g floating
      const floatY = Math.sin(elapsedTime * 1.6) * 0.08;
      const floatZ = Math.cos(elapsedTime * 1.2) * 0.04;

      // Smooth Position Lerp
      currentPosX += (targetPosX - currentPosX) * 0.07;
      currentPosY += (targetPosY - currentPosY) * 0.07;
      currentPosZ += (targetPosZ - currentPosZ) * 0.07;

      modelPivot.position.x = currentPosX + mouseX * 0.5;
      modelPivot.position.y = currentPosY + floatY - mouseY * 0.5;
      modelPivot.position.z = currentPosZ;

      // Smooth Z-Axis Rotation Lerp
      currentRotationZ += (targetRotationZ - currentRotationZ) * 0.08;
      currentRotationY += (targetRotationY - currentRotationY) * 0.07;
      currentRotationX += (targetRotationX - currentRotationX) * 0.07;

      modelPivot.rotation.z = currentRotationZ + floatZ;
      modelPivot.rotation.y = currentRotationY + mouseX * 1.4;
      modelPivot.rotation.x = currentRotationX + mouseY * 1.4;
    }

    if (inspectControls && isInspectMode) {
      inspectControls.update();
    }

    renderer.render(scene, camera);
  }

  // Public API for inspect mode
  window.Hako3D = {
    toggleInspectMode: function (active) {
      isInspectMode = active;
      if (active) {
        container.classList.add('interactive');
        document.body.classList.add('is-inspecting');

        if (THREE.OrbitControls && !inspectControls) {
          inspectControls = new THREE.OrbitControls(camera, renderer.domElement);
          inspectControls.enableDamping = true;
          inspectControls.dampingFactor = 0.05;
          inspectControls.maxDistance = 12;
          inspectControls.minDistance = 3.5;
        }
      } else {
        container.classList.remove('interactive');
        document.body.classList.remove('is-inspecting');
        if (inspectControls) {
          inspectControls.reset();
        }
        camera.position.set(0, 0, 7.2);
        camera.lookAt(0, 0, 0);
      }
    },
    getModelPivot: function () {
      return modelPivot;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

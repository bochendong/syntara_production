import * as THREE from './vendor/three.module.js';

// Hand-painted cut-outs use alphaTest, which keeps or drops whole pixels and leaves a
// jagged edge. The composer already renders with 4x MSAA, so turn the one-pixel band
// around the threshold into sample coverage instead.
export function softCutout(material) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.alphaToCoverage = true;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <alphatest_fragment>',
        `
        diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0.0, 1.0);
        if (diffuseColor.a < 0.004) discard;`,
      )
      // The stock chunk forces alpha to 1 for opaque materials, which would hide the coverage.
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, diffuseColor.a);');
  };
  material.customProgramCacheKey = () => key + '-soft-cutout';
  return material;
}

// The player's outline. `edge` is a thin light rim that is never covered;
// `body` shows the student faintly wherever a monster stands in front of them.
const RIM = 'rim',
  BODY = 'body';
function heroMaterial(kind, useCells, map) {
  const material = new THREE.MeshBasicMaterial({
    map,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    ...(kind === RIM
      ? { depthTest: false }
      : {
          depthFunc: THREE.GreaterDepth,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -4,
        }),
  });
  useCells(material);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    if (kind === BODY) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        'if (diffuseColor.a < 0.35) discard;\ndiffuseColor.a = opacity;',
      );
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      float solid = texture2D(map, vMapUv).a;
      vec2 reach = clamp(vec2(length(vec2(dFdx(vMapUv.x), dFdy(vMapUv.x))), length(vec2(dFdx(vMapUv.y), dFdy(vMapUv.y)))) * 2.6, vec2(0.0), vec2(0.0045, 0.009));
      float near = 0.0;
      for (int i = 0; i < 12; i++) {
        float a = float(i) * 0.5235988;
        near = max(near, texture2D(map, vMapUv + vec2(cos(a), sin(a)) * reach).a);
      }
      float band = smoothstep(0.2, 0.6, near) * (1.0 - smoothstep(0.2, 0.6, solid));
      if (band < 0.01) discard;
      diffuseColor = vec4(diffuse, opacity * band);`,
    );
  };
  material.customProgramCacheKey = () => key + '-hero-' + kind;
  return material;
}

export function createHeroOutline(scene, geometry, useCells) {
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const card = geometry.clone();
  card.setAttribute('studentCell', cells);
  let meshes = null,
    currentMap = null;
  function build(map) {
    if (map === currentMap) return;
    currentMap = map;
    if (meshes)
      for (const mesh of meshes) {
        scene.remove(mesh);
        mesh.material.dispose();
        mesh.dispose();
      }
    meshes = [BODY, RIM].map((kind, i) => {
      const mesh = new THREE.InstancedMesh(card, heroMaterial(kind, useCells, map), 1);
      mesh.frustumCulled = false;
      mesh.renderOrder = 20 + i;
      scene.add(mesh);
      return mesh;
    });
    meshes[1].material.color.set(0xfffbe6);
  }
  return {
    cells,
    show(map, matrix, crowd) {
      build(map);
      cells.needsUpdate = true;
      for (const mesh of meshes) {
        mesh.visible = true;
        mesh.setMatrixAt(0, matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
      meshes[0].material.opacity = 0.62;
      meshes[1].material.opacity = 0.35 + 0.6 * crowd;
    },
    hide() {
      if (meshes) for (const mesh of meshes) mesh.visible = false;
    },
  };
}

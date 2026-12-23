// Native counterpart of the shared assetMaterial in assets/core/look.js.
// The stage uses its WebGL shader and has no dependency on TSL.
import { Fn, cameraProjectionMatrix, cos, cross, diffuseColor, dot, float, inverse, mat3, max, min, mix, modelNormalMatrix, modelPosition,
  modelViewMatrix, modelWorldMatrix, normalGeometry, normalViewGeometry, normalize, positionGeometry, positionLocal, pow, reference, sin, smoothstep, sqrt, step,
  texture, transformNormal, transpose, vec2, vec3, vec4 } from 'three/tsl';
import { mapAttribute } from './map-vertex-input.js';

// The asset library's broadleaf crowns (assets/parts/crown.js) store each leaf card as four
// vertices on one anchor; look.js crownMaterials opens them in the vertex shader with a GLSL
// patch the native renderer never runs. This is the same unfolding in nodes, written as the
// material's positionNode (after instancing) so the sun's shadow pass, which takes only the
// source material's positionNode, opens the cards toward the light as the WebGL depth pass did.
// woodland-lod.js (oak-copse) hands near cards and distant sprays over per instance; its
// uniforms (oakView, oakLens) and role (material.userData.oakLod) are read here too.
function oakPixels(u, live, instance) {
  const view = live(u, 'oakView', 'mat4'), lens = live(u, 'oakLens', 'vec3');
  const height = instance.element(1).xyz.length().mul(lens.y);
  const root = instance.element(3).xyz.add(vec3(0, height.mul(.6), 0));
  const depth = max(.001, view.mul(vec4(root, 1)).z.negate());
  return lens.x.mul(height).div(mix(depth, 1, lens.z));
}
function oakKeep(u, live, instance, lod) {
  const px = oakPixels(u, live, instance);
  return lod.coarse ? step(px, lod.cutoff - 1e-4) : step(lod.cutoff, px);
}
function crownCards(u, live, instanceMatrixFor, lod) {
  return Fn(builder => {
    const instance = instanceMatrixFor(builder);
    const P = positionLocal; // already through the instance transform
    const turn = instance ? mat3(instance) : null;
    const full = turn ? mat3(modelViewMatrix).mul(turn) : mat3(modelViewMatrix);
    const unit = full.element(0).length(), axes = full.mul(float(1).div(unit)); // (WGSL has no matrix ÷ scalar)
    const face = mapAttribute('leafFace', 'vec3'), wing = mapAttribute('wing', 'vec4'), branch = mapAttribute('branch', 'vec2');
    const n = axes.mul(face);
    // the sun's camera is orthographic: there the eye is the light's own axis
    const ortho = cameraProjectionMatrix.element(3).w.greaterThan(.5);
    const eye = ortho.select(vec3(0, 0, 1), normalize(modelViewMatrix.mul(vec4(P, 1)).xyz.negate()));
    const facing = dot(n, eye);
    const sheet = normalize(mix(eye, n, .58));
    const tangent = normalize(cross(sheet.y.abs().lessThan(.98).select(vec3(0, 1, 0), vec3(1, 0, 0)), sheet));
    const bitangent = cross(sheet, tangent);
    let spread = wing.xy;
    let keep = float(1);
    if (lod && instance) {
      keep = oakKeep(u, live, instance, lod);
      if (lod.role === 'cards' || lod.role === 'clusters') {
        const fine = smoothstep(lod.far, lod.near, oakPixels(u, live, instance));
        spread = spread.mul(sqrt(lod.coarse ? fine.oneMinus() : fine));
      }
    }
    const c = cos(wing.z), s = sin(wing.z);
    const corner = vec2(c.mul(spread.x).sub(s.mul(spread.y)), s.mul(spread.x).add(c.mul(spread.y)));
    const open = transpose(axes).mul(tangent.mul(corner.x).add(bitangent.mul(corner.y)))
      .mul(smoothstep(-.01, .53, facing).mul(step(0, facing)));
    // wind (as the stage): a bough's gust, and each card's own flutter, in the asset's metres
    const here = modelWorldMatrix.mul(vec4(P, 1)).xz.div(modelWorldMatrix.element(0).xyz.length());
    const dir = live(u, 'uWindDir', 'vec2'), time = live(u, 'uWindTime'), strength = live(u, 'uWindStrength');
    const gust = sin(time.mul(.6).add(dot(here, dir).mul(.12))).mul(.45).add(.55);
    const blow = dir.mul(strength).mul(branch.x.mul(gust).add(min(.024, wing.w.mul(.006)).mul(sin(time.mul(1.7).add(dot(here, dir)).add(branch.y)))));
    const local = open.add(vec3(blow.x, 0, blow.y));
    const moved = P.add(turn ? turn.mul(local) : local);
    return moved.mul(keep); // a card outside its band folds to a point
  })();
}
// A level of woodland-lod.js other than the cards (the trunks): drawn only while its instance is in its band
function oakLevel(u, live, instanceMatrixFor, lod) {
  return Fn(builder => {
    const instance = instanceMatrixFor(builder);
    return instance ? positionLocal.mul(oakKeep(u, live, instance, lod)) : positionLocal;
  })();
}
// The positionNode goes on the source material: the sun's pass reads it there (Renderer _getShadowNodes), and the
// renderer's converted copy takes it from the source. When the map hands over the source while it converts it
// (map-material-nodes.js: shader.source; it also converts a flagged source once before its first draw, so the colour
// and the sun's pass both start with it), the node is placed right then and the very first frame opens the cards
// (b5-scenetrees; b4-crown placed it at the first build, so the first frame had the cards folded). Without the
// source (an older caller) it is placed at the first build as before, and the source's version moves on once.
function placeNode(builder, source, make) {
  if (source.positionNode?.isNode) return;
  source.positionNode = make();
  if (builder) source.version++;
}

// parts/bark.js applyBark: the generated bark cracks, projected three ways in the asset's rest metres, and the
// dark soil at a trunk's foot (aSway: height above its root). Before the shared gain and snow, as on the stage.
// (The stage's 4 mm lip in the normal is left out.)
function barkColour(u, live, metres, up, height) {
  const p = metres.mul(live(u, 'barkAspect', 'vec3')).div(1.45);
  const w0 = pow(up.abs(), vec3(4)), w = w0.div(w0.x.add(w0.y).add(w0.z));
  const tile = u.barkMask.value, at = q => texture(tile, q).xy;
  const mask = at(p.zy).mul(w.x).add(at(p.xz).mul(w.y)).add(at(p.xy).mul(w.z));
  const soil = mix(live(u, 'barkSoil', 'vec3'), diffuseColor.rgb, smoothstep(0, .5, height));
  diffuseColor.rgb.assign(soil.mul(mask.x.mul(.55).add(.53)).mul(mask.y.mul(-.18).add(1)));
}

// look.js thinPetalLight: a paper-thin petal gathers the sky on its reverse too. The same sky fill as the stage's
// (the hemisphere's sky colour, greyed .62 toward its own luminance, times 1.25 … 5.6 by how white the petal is),
// added to the lit colour after the lights as the stage adds it to the indirect diffuse; no emission, so directional
// light and cast shadows still fall on a folded petal. The map's hemisphere is found in the draw's own lights.
function petalLight(output, builder) {
  const hemi = builder.lightsNode?.getLights?.().find(l => l.isHemisphereLight);
  if (!hemi) return output;
  const sky = reference('color', 'color', hemi).mul(reference('intensity', 'float', hemi));
  const grey = vec3(dot(sky, vec3(.2126, .7152, .0722)));
  const white = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)).clamp();
  return vec4(output.rgb.add(diffuseColor.rgb.mul(mix(sky, grey, .62)).mul(mix(1.25, 5.6, white))), output.a);
}

export function assetSurfaceNodes(shader, { sway, nod, crown, bark, petal }, live, instanceMatrixFor) {
  if (petal) { shader.mapNodes('light', (u, output, builder) => petalLight(output, builder)); return; }
  // (placed now when the map hands over the source; else at the first build)
  const early = shader.source;
  if (early) {
    const lod = early.userData?.oakLod;
    if (crown) placeNode(null, early, () => crownCards(shader.uniforms, live, instanceMatrixFor, lod));
    else if (lod) placeNode(null, early, () => oakLevel(shader.uniforms, live, instanceMatrixFor, lod));
    if (early.userData?.sheetNormal && early.map && !early.normalNode) early.normalNode = normalViewGeometry;
  }
  shader.mapNodes('position', (u, builder, source) => {
    const lod = source.userData?.oakLod;
    if (crown) placeNode(builder, source, () => crownCards(u, live, instanceMatrixFor, lod));
    else if (lod) placeNode(builder, source, () => oakLevel(u, live, instanceMatrixFor, lod));
  });
  shader.mapNodes('colour', (u, builder, source) => {
    const instance = source.defines?.JOINERY_INSTANCE_SNOW && instanceMatrixFor(builder);
    // Loose boards and tiles store their slope in the instance transform.
    // Other assets bake their facet normals in model space, as on the stage.
    // (A plant's organs, look.js organMaterials, turn with their instance too.)
    const organ = u.organRoot && instanceMatrixFor(builder);
    const worldNormal = instance
      ? modelNormalMatrix.mul(transformNormal(normalGeometry, instance))
      : organ ? mat3(modelWorldMatrix).mul(mat3(organ)).mul(normalGeometry) : mat3(modelWorldMatrix).mul(normalGeometry);
    const upN = worldNormal.normalize().toVarying().normalize(), up = upN.y;
    if (bark && u.barkMask) {
      const placed = instanceMatrixFor(builder), point = vec4(positionGeometry, 1);
      const rest = modelWorldMatrix.mul(placed ? placed.mul(point) : point).xyz.div(modelWorldMatrix.element(0).xyz.length());
      barkColour(u, live, rest.toVarying(), upN, mapAttribute('aSway', 'float').toVarying());
    }
    // (12-23) the map's snow is .7 in the middle of winter (kit.js ROOF_SNOW_FULL): a built thing's tops take it whole,
    // by the houses' own gain (look.js landmarkSnow), or a third of a roof's colour showed through; plants as they were
    const snow = live(u, 'uSnow'), lies = sway || nod || crown || bark ? snow : snow.mul(1.35).min(1);
    const cover = smoothstep(.45, .8, up).mul(lies).mul(live(u, 'uSnowHold'));
    diffuseColor.rgb.assign(mix(diffuseColor.rgb.mul(live(u, 'uGain')), live(u, 'uSnowColor', 'color'), cover));
  });
  // look.js evergreenMaterials: a stand bends in the meadow's gust sampled at its own base (aSway², standBend), and its
  // paper sheets are lit by their bough's normal on both faces (no flip on the back)
  shader.mapNodes('position', (u, builder, source) => {
    if (!u.standBend) return;
    const metres = modelWorldMatrix.element(0).xyz.length(), dir = live(u, 'uWindDir', 'vec2');
    const phase = dot(modelWorldMatrix.element(3).xz.div(metres), dir).mul(.35);
    const gust = sin(live(u, 'uWindTime').mul(.6).add(phase)).mul(.45).add(.55), reach = mapAttribute('aSway', 'float');
    const bend = live(u, 'uWindStrength').mul(gust).mul(live(u, 'standBend')).mul(reach).mul(reach);
    positionLocal.addAssign(transpose(mat3(modelWorldMatrix)).mul(vec3(dir.x, 0, dir.y)).div(metres).mul(bend));
    // (on the source, as placeNode: the converted copy of this build was made before; the version moves on once)
    if (source.map && source.side === 2 && !source.normalNode) { source.normalNode = normalViewGeometry; source.version++; } // THREE.DoubleSide
  });
  // look.js organMaterials: flowers, fruit and catkins sway from their socket on the bough; a pendant's free end lags
  shader.mapNodes('position', (u, builder) => {
    if (!u.organRoot) return;
    const instance = instanceMatrixFor(builder); if (!instance) return;
    const time = live(u, 'uWindTime'), dir = live(u, 'uWindDir', 'vec2');
    const head = instance.element(3).xyz, rest = instance.mul(vec4(positionGeometry, 1)).xyz;
    const here = modelWorldMatrix.mul(vec4(head, 1)).xz.div(modelWorldMatrix.element(0).xyz.length());
    const phase = dot(here, dir).mul(.12), gust = sin(time.mul(.6).add(phase)).mul(.45).add(.55);
    const drop = max(0, head.y.sub(rest.y));
    let bend = max(0, head.y.sub(live(u, 'organRoot'))).mul(.04).mul(gust);
    if (u.organPendant?.value) bend = bend.add(drop.mul(drop).mul(.046).mul(sin(time.mul(.88).add(phase).add(drop.mul(.42))).mul(.62).add(.38)));
    positionLocal.addAssign(inverse(mat3(instance)).mul(vec3(dir.x, 0, dir.y)).mul(live(u, 'uWindStrength').mul(bend)));
  });
  if (!sway && !nod) return;

  shader.mapNodes('position', (u, builder) => {
    const height = mapAttribute('aSway', 'float'), time = live(u, 'uWindTime');
    if (sway) {
      const instance = instanceMatrixFor(builder);
      const point = vec4(positionGeometry, 1);
      const metres = modelWorldMatrix.mul(instance ? instance.mul(point) : point).xyz
        .div(modelWorldMatrix.element(0).xyz.length());
      const direction = live(u, 'uWindDir', 'vec2'), strength = live(u, 'uWindStrength');
      const gust = sin(time.mul(.6).add(dot(metres.xz, direction).mul(sway === 'bough' ? .12 : .35))).mul(.45).add(.55);
      if (sway === 'bough') {
        const push = direction.mul(strength.mul(.04).mul(height).mul(gust));
        positionLocal.addAssign(vec3(push.x, 0, push.y));
      } else {
        const flutter = sin(time.mul(2.3).add(metres.x.mul(1.7)).add(metres.z.mul(1.3)));
        const h = instance ? height.mul(instance.element(1).xyz.length()) : height;
        const push = direction.mul(strength).mul(gust.mul(.1).add(flutter.mul(.025))).mul(h).mul(h);
        const offset = vec3(push.x, 0, push.y);
        positionLocal.addAssign(instance ? inverse(mat3(instance)).mul(offset) : offset);
      }
    }
    if (nod) {
      const beat = time.mul(.5).add(modelPosition.x.mul(7.3)).add(modelPosition.z.mul(3.1));
      const dip = smoothstep(.78, .98, sin(beat)).mul(sin(beat.mul(5.3)).mul(.4).add(.6));
      positionLocal.addAssign(vec3(.35, -.45, 0).mul(dip).mul(height));
    }
  });
}

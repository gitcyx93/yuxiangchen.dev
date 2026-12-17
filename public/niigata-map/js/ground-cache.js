import { Box3, Mesh, OrthographicCamera, PlaneGeometry, RenderTarget, Scene, Vector4 } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { SHRINE } from './yahiko.js';
import { ART } from './art.js';
import { P } from './scene.js';
import { setGroundNodes } from './map-surface-nodes.js';
import { registerTerrainColour } from './native-static-surface.js';
import { TERRAIN_FADE } from './terrain-detail-contract.js';
import { FAR_VIEW } from './far-view.js';
import { FAR_DETAIL } from './far-detail.js';
import { houseTypify, treeTypify } from './scale-law.js';

// Project the survey tiles straight down into one continuous colour map. No
// per-tile borders or extra copies of the vertex and index buffers. The plane
// below the survey also needs the same season paint. Water and illumination stay live.
export function groundColourCache(scene, camera, renderer, ground, U, options) {
  if (!renderer.backend?.isWebGPUBackend || !FAR_VIEW.on || !FAR_DETAIL.on || !U.uTerrainGeometry.value) return;
  const q = new URLSearchParams(location.search);
  if (q.get('groundcache') === '0' || q.get('nativeground') === '1') return;
  const tiles = scene.children.filter(m => m.material === ground && m.name.startsWith('terrain:') &&
    !m.name.startsWith('terrain:Beyond:') && m.geometry.boundingBox);
  if (!tiles.length) return;
  const bounds = new Box3();
  for (const tile of tiles) bounds.union(tile.geometry.boundingBox);
  bounds.expandByScalar(.1);
  const { min, max } = bounds, w = max.x - min.x, h = max.z - min.z;
  const scale = Math.min(48, 4096 / Math.max(w, h));
  const target = new RenderTarget(Math.ceil(w * scale), Math.ceil(h * scale), { depthBuffer: false });
  target.texture.name = '地表季节底色';
  const cached = new MeshStandardNodeMaterial({ roughness: ground.roughness });
  const cache = { texture: target.texture, grid: new Vector4(min.x, min.z, w, h) };
  // The shrine and the inland end of the pine belt get their own higher density
  // inset. Both projections cover fixed land, not the camera, so a pan never rebakes.
  let close, inset;
  if(ART.model){
    const [x,z]=P(...SHRINE), span=9;
    close=new RenderTarget(2304,2304,{depthBuffer:false});
    close.texture.name='弥彦山脚底色';
    cache.inset={texture:close.texture,grid:new Vector4(x-span/2,z-span/2,span,span)};
    inset=new OrthographicCamera(-span/2,span/2,span/2,-span/2,.1,150);
    inset.position.set(x,62,z);inset.up.set(0,0,-1);inset.lookAt(x,0,z);
  }
  setGroundNodes(cached, U, { ...options, cache });
  const brush = new MeshStandardNodeMaterial();
  // The bake must not depend on the zoom at which a season was selected.
  const fixed = { ...U, uTreeTypify: { value: treeTypify(60) }, uHouseTypify: { value: houseTypify(60) } };
  // The regional atlas is the original relief paint (snow gullies, rocky
  // slopes, autumn bands, bare grass). Never bake camera-dependent lighting.
  const local = close ? new MeshStandardNodeMaterial() : null;
  if (local) setGroundNodes(local, fixed, { ...options, bake:true });
  const regional = local ? { ...fixed, uWoods: U.uSurveyWoods, uTerrainDistance: { value:60 } } : fixed;
  setGroundNodes(brush, regional, { ...options, stands:false, bake:true });
  const pass = new Scene(), eye = new OrthographicCamera(-w/2, w/2, h/2, -h/2, .1, 150);
  eye.position.set(min.x+w/2, 62, min.z+h/2);
  eye.up.set(0, 0, -1); eye.lookAt(eye.position.x, 0, eye.position.z);
  // Terrain tiles omit flat cells. Paint their level ground first so the same
  // dry grass, shore and town mask continue across the edge of every omission.
  const plates=local ? scene.children.filter(m=>Array.isArray(m.material)&&m.material[0]===ground) : [];
  const level=plates.length ? new PlaneGeometry(w,h) : null;
  if(level){
    level.rotateX(-Math.PI/2);level.translate(min.x+w/2,options.surf,min.z+h/2);
    const flat=new Mesh(level,brush);flat.renderOrder=-1;pass.add(flat);
  }
  for (const m of tiles) pass.add(new Mesh(m.geometry, brush));
  ground.addEventListener('dispose', () => { target.dispose(); brush.dispose(); cached.dispose(); close?.dispose(); local?.dispose(); level?.dispose(); }, { once: true });

  let lastKey, active = false;
  return () => {
    const winter = U.uSeasonWeights.value[3], distance = U.uTerrainDistance.value;
    const enabled = !U.uSeasonActive.value && (ART.model || (distance >= TERRAIN_FADE.end && !winter));
    if (!enabled && !active) return;
    const previousKey = lastKey;
    if (enabled) {
      // Wait for the settlement and forest rasters. While the season front
      // moves, keep drawing the live field instead of rebuilding every frame.
      if (!lastKey && !performance.getEntriesByName('niigata:ready').length) return;
      const key = [U.uSeasonWeights.value.join(','), U.uSettled.value.version, U.uWoods.value.version,
        U.uPaint.value, U.uTopColour.value.getHex(), U.uSnowLine.value].join('/');
      if (lastKey !== key) {
        const saved = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(target); renderer.render(pass, eye);
          if(close){
            // Alpha is forest coverage, not opacity. In r186 the scene override
            // blended the inset over black wherever the canopy was sparse. Use
            // the actual brush on these private meshes, as for the county atlas.
            for(const m of pass.children)m.material=local;
            renderer.setRenderTarget(close);renderer.render(pass,inset);
          }
          lastKey = key;
        }
        finally {
          if(close)for(const m of pass.children)m.material=brush;
          renderer.setRenderTarget(saved);
        }
      }
    }
    if (ART.model && (enabled !== active || previousKey !== lastKey)) {
      registerTerrainColour(scene, tiles, ground, enabled ? cached : ground);
    }
    active = enabled;
    for(const plate of plates)plate.material[0]=enabled?cached:ground;
    for (const tile of tiles) {
      if (tile.material !== ground && tile.material !== cached) continue;
      const reuse = enabled && (ART.model || tile.geometry.boundingBox.distanceToPoint(camera.position) > FAR_VIEW.range[1]);
      tile.material = reuse ? cached : ground;
    }
  };
}

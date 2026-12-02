// The Furumachi – Teramachi – Nishi-Ohata scene (niigata-town.js) as scene-switch.js takes it: its heading in that
// file's convention, and the map's season and night handed to the scene's own uniforms.
import { NIIGATA_TOWN } from './niigata-town.js';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export default {
  ...NIIGATA_TOWN,
  heading: -NIIGATA_TOWN.heading * 180 / Math.PI, // (niigata-town.js gives the three.js rotation.y itself, in radians)
  async build(options = {}) {
    const town = await NIIGATA_TOWN.build(options); let season = null;
    return { group: town.group, dispose: town.dispose, heightAt: town.heightAt, opaqueGround: town.opaqueGround, staticTransforms: true, shadowStamp: town.shadowStamp, prepareDraw: town.prepareDraw, occlude: town.occlude, blocks: town.blocks, // (blocks: the town in full, laid as the view needs it)
      update(t, env) {
        town.update(t, env);
        if (env.season !== season) { season = env.season; const i = Math.max(0, SEASONS.indexOf(season)), w = [0, 0, 0, 0]; w[season == null ? 1 : i] = 1;
          town.setSeason(w); }
        town.env.uRoofSnow.value = env.roofSnow; town.env.uSnowLies.value = env.snowLies; // (the map's own snow, as it comes and goes)
        town.env.uLights.value = env.night;
      } };
  }
};

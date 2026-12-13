// Defaults for the switched street scene. Standalone builders without a renderer
// keep the original geometry unless explicitly asked to use the procedural surface.
export function townBuildingDetail(query, options = {}) {
  const facade = query.get('townfacade'), bake = query.get('townbrickbake');
  const canBake = !!options.renderer && bake !== 'off';
  const thinFacades = options.thinFacades ?? (facade === 'on');
  const surfaceFacades = options.surfaceFacades ?? (facade === 'surface' || (facade === null && !thinFacades && canBake));
  const bakeFacades = surfaceFacades && canBake;
  const rim = query.get('townfacaderim');
  // Only bake the horizontal rim courses: left/right jamb tiles remain geometry.
  const surfaceTileRim = surfaceFacades && (rim === 'surface' ? true :
    rim === 'courses' || (rim === null && bakeFacades) ? 'courses' : false);
  const bevel = query.get('townbrickbevel');
  const piece = query.get('townpiececpu');
  return {thinFacades,surfaceFacades,bakeFacades,surfaceTileRim,
    bevel: bevel === 'msaa' ? 'msaa' : bevel !== 'off',
    cpuSelected: piece === 'on' || (piece !== 'off' && !!options.renderer)};
}

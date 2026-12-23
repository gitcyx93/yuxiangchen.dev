// Only for private, full-attachment post targets. RenderTarget.setSize
// resets viewport/scissor even when dimensions already match.
export function resizePostTarget(target,width,height) {
  if(target.width===width&&target.height===height)return false;
  target.setSize(width,height);
  return true;
}

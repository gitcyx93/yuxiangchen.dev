import { createSeal, printSeal } from './seal.js';
import { mountFilm } from './film.js';
import { coast } from './coast.js';

const view = document.querySelector('#view');
const ctx = view.getContext('2d');
const sun = document.querySelector('#sun');
const readSeal = createSeal(paint);
const snapshot = () => ({ phase:sun.valueAsNumber, bits:readSeal() });
function render(context, {phase,bits}) {
  coast(context,phase);
  printSeal(context,bits);
}
function paint() {
  render(ctx,snapshot());
}
function move(e) {
  const rect = view.getBoundingClientRect();
  sun.value = ((e.clientX-rect.left)*720/rect.width-80)/5.6;
  paint();
}
view.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return;
  view.setPointerCapture(e.pointerId);
  move(e);
};
view.onpointermove = e => {
  if (view.hasPointerCapture(e.pointerId)) move(e);
};
sun.oninput = paint;
document.querySelector('#reset').onclick = () => {
  sun.value = sun.defaultValue;
  paint();
};
paint();
mountFilm(snapshot,render);

import { V } from './soft.js';

const circle = Math.PI * 2, deg = Math.PI / 180;
const offset = (p, yaw, reach, rise) => V(p.x + Math.cos(yaw) * reach, p.y + rise, p.z + Math.sin(yaw) * reach);

// Sockets: {position: local metres including base, direction: unit tangent, radius: metres,
// level: 0 leader, 1 first limb, ...}. Independent of season and of the leaf renderer.
export function growTrunk(S, r, base, h, wide, form, bark, fruitingRuns = null) {
  const g = h * form.girth, phase = r() * circle, tips = [];
  wide = form.shape === 'column' ? Math.min(wide,1.14)*form.spread : wide;
  const finish = (a, b, radius, level) => tips.push({ position: b, direction: b.clone().sub(a).normalize(), radius, level });
  const wood = (points, radii, sides) => S.tube(points, radii, bark, sides);
  const knots = [-.012, .035, .12, .30, .52, .75, 1];
  const spine = knots.map((t, i) => offset(base, phase + t * 3 + r.jit(.35),
    i < 2 ? 0 : h * form.bend * (Math.sin(t * 4) + t + r.jit(.3)), t * h * form.leader));
  const radii = [1.64, 1.24, 1, .86, .69, .42, .045].map(k => g * k);
  wood(spine, radii, 10);
  finish(spine.at(-2), spine.at(-1), radii.at(-1), 0);
  function at(t) {
    const i = knots.findIndex(k => k >= t);
    const f = (t - knots[i - 1]) / (knots[i] - knots[i - 1]);
    return { shade: (i - 1 + f) / (knots.length - 1), p: spine[i - 1].clone().lerp(spine[i], f), dir: spine[i].clone().sub(spine[i - 1]).normalize(), radius: radii[i - 1] + (radii[i] - radii[i - 1]) * f };
  }

  const roots = 4 + Math.floor(r() * 3);
  for (let i = 0; i < roots; i++) {
    const yaw = phase + circle * i / roots + r.jit(.22), reach = g * r.range(2.6, 4.3);
    wood([offset(base, yaw, g * .55, g), offset(base, yaw, g * 1.25, g * .28),
      offset(base, yaw + r.jit(.19), reach * .77, g * .05), offset(base, yaw, reach, -g * .19)],
    [g * .61, g * .48, g * .22, g * .06], 7);
  }

  function branch(joint, yaw, tilt, length, depth, shoulder) {
    const level = form.levels - depth + 1, steps = level === 1 ? 6 : depth === 1 ? 4 : 5;
    const sides = level === 1 ? 8 : depth === 1 ? 5 : 6, twist = r.jit(.65);
    const points = [joint.p.clone().addScaledVector(joint.dir, -joint.radius * .38)], rr = [joint.radius * .94];
    const shade = t => joint.shade + (1 - joint.shade) * t * .7;
    // Ease out along the mother tangent, arc outward, then turn the tip back toward the light.
    for (let i = 1; i <= steps; i++) {
      const t = (i - .5) / steps, angle = (tilt + 22 * Math.sin(Math.PI * t) - form.lift * t) * deg;
      const az = yaw + twist * t + (form.elbow ?? 0) * Math.sin(t * circle), dir = V(Math.cos(az) * Math.sin(angle) * wide, Math.cos(angle), Math.sin(az) * Math.sin(angle) * wide).normalize();
      const blend = Math.min(1, t * 2.8);
      dir.lerp(joint.dir, 1 - blend * blend * (3 - 2 * blend)).normalize();
      points.push(points.at(-1).clone().addScaledVector(dir, length / steps));
      const f = i / steps, end = depth === 1 ? .09 : form.thin;
      rr.push(rr[0] * (end + (1 - end) * (1 - f) ** 1.45));
    }
    if (fruitingRuns && level >= 2) fruitingRuns.push(points);
    // Transport the ring frame; unlike choosing a fresh reference axis per ring this does not
    // twist a strip at near-vertical tangents. Use the same averaged tangent at child attachments.
    const tangent = i => i === 0 ? joint.dir : points[Math.min(i + 1, steps)].clone().sub(points[i - 1]).normalize();
    let axis = V(-Math.sin(yaw), 0, Math.cos(yaw)), prev;
    for (let i = 0; i <= steps; i++) {
      const d = tangent(i); axis.addScaledVector(d, -axis.dot(d)).normalize();
      const v = d.clone().cross(axis), ring = [], color = bark(shade(i / steps));
      for (let j = 0; j < sides; j++) {
        const a = j * circle / sides, n = axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
        ring.push([points[i].clone().addScaledVector(n, rr[i]), n, color]);
      }
      if (prev) for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        for (const vertex of [prev[j], prev[k], ring[j], prev[k], ring[k], ring[j]]) S.put(...vertex);
      }
      prev = ring;
    }
    shoulder ??= points[Math.floor(steps / 2)]; // actual bough under the foliage, shared by its terminal sprays
    if (depth === 1) {
      finish(points.at(-2), points.at(-1), rr.at(-1), level);
      tips.at(-1).shoulder = shoulder; return;
    }
    for (const sign of [-1, 1]) {
      const i = sign === 1 ? steps : Math.round(steps * r.range(.48, .73));
      branch({ p: points[i], radius: rr[i], dir: tangent(i), shade: shade(i / steps) }, yaw + sign * form.fork * deg * r.range(.64, 1.24),
        tilt - form.lift + r.jit(12), length * form.shorten * r.range(.85, 1.18), depth - 1, shoulder);
    }
  }
  const count = Math.floor(r.range(form.limbs[0], form.limbs[1] + 1));
  for (let i = 0; i < count; i++) {
    const band = (i + r.range(.1, .9)) / count, t = form.join[0] + band * (form.join[1] - form.join[0]);
    const broom = form.shape === 'column' || form.shape === 'fan';
    branch(at(t), phase + i * 2.4 + r.jit(.32), form.tilt + r.jit(10),
      h * form.length * r.range(.91, 1.13) * (form.tower ? 1.32 - 1.10*band : broom ? 1.16-.34*band : 1), form.levels);
  }
  // Old broken limb. Cap the exposed end rather than leaving a hollow tube.
  const scar = at(r.range(.20, .31)).p, yaw = phase + r() * circle;
  const shoulder = offset(scar, yaw, g, g * .58), cut = offset(shoulder, yaw + .2, g * .74, g * .68);
  wood([scar, shoulder, cut], [g * .46, g * .36, g * .28], 7);
  const normal = cut.clone().sub(shoulder).normalize(), u = V(0, 0, 0).crossVectors(normal, Math.abs(normal.y) > .95 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
  const v = normal.clone().cross(u), rim = i => cut.clone().addScaledVector(u, Math.cos(i * circle / 7) * g * .28).addScaledVector(v, Math.sin(i * circle / 7) * g * .28);
  const cutColor = bark(1);
  for (let i = 0; i < 7; i++) for (const p of [cut, rim(i), rim(i + 1)]) S.put(p, normal, cutColor);
  return tips;
}

// Fine fruiting wood: a bent extension with two side spurs, joined to the same
// sockets in every season. The returned buds can carry fruit without floating.
export function growTwigs(S, r, tips, h, form, bark, shoots = null) {
  const buds = [], slim = form.spread ?? 1;
  for (const tip of tips) {
    const a = tip.position, dir = tip.direction, yaw = Math.atan2(dir.z, dir.x) + r.jit(.6);
    const len = Math.min(.66, h * r.range(.062, .090));
    const b = a.clone().addScaledVector(dir, len * .55), c = offset(b, yaw, len * .67 * slim, len * (form.fruit ? -.28 : .32));
    S.tube([a,b,c], [tip.radius, tip.radius*.70, tip.radius*.15], bark, 4); buds.push(c); shoots?.push([a,b], [b,c]);
    for (const sign of [-1, 1]) {
      const heading=yaw+sign*r.range(.55,1.25), d = a.clone().lerp(b, sign > 0 ? .90 : .34);
      const e = offset(d, heading, len*.67*slim, len*(form.fruit ? -.68 : r.range(.30,.64)));
      const f = offset(e,heading+sign*.36,len*.53*slim,len*(form.fruit ? -.16 : .30));
      S.tube([d,e,f], [tip.radius*.65,tip.radius*.36,tip.radius*.09], bark, 4);
      const side=offset(e,heading-sign*.86,len*.37*slim,len*.32);
      S.tube([e,side],[tip.radius*.31,tip.radius*.08],bark,3); buds.push(f); shoots?.push([d,e], [e,f], [e,side]);
    }
  }
  return buds;
}

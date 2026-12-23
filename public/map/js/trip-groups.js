// 行程地点的分组和组内布局：只做平面几何，不引用 Three.js 和场景，node 里能直接跑。
// 每个带模型的站占一个圆盘（直径由调用方给，现状是 trip-models.js 的 SPREAD.room * FINE.size * K0）。
// 坐标是地图平面坐标 { x, z }（scene.js 的 P）。这个模块还没有接进地图。

// 两站的圆盘相压：真实位置上的距离小于直径（刚好相切不算，和 layOut 里的判断一致）
const pressed = (a, b, diameter) => Math.hypot(b.x - a.x, b.z - a.z) < diameter;

// 分组：相压的连通分量，关系可传递。返回每组成员下标的升序数组，组按第一个成员的下标排序；
// 不与任何站相压的站自成一组。
export function groupStops(points, diameter) {
  const group = new Array(points.length).fill(-1), groups = [];
  for (let start = 0; start < points.length; start++) {
    if (group[start] >= 0) continue;
    const members = [start], id = groups.length; group[start] = id;
    for (let n = 0; n < members.length; n++) { // 从 start 起一圈圈找相压的
      const i = members[n];
      for (let j = 0; j < points.length; j++) if (group[j] < 0 && pressed(points[i], points[j], diameter)) { group[j] = id; members.push(j); }
    }
    groups.push(members.sort((a, b) => a - b));
  }
  return groups;
}

// 组内布局的常量，默认值和 trip-models.js 现在的一样：pull = SPREAD.pull，steps = SPREAD.steps，
// settle = layOut 里写死的 60（最后不拉回再跑的步数，让圆盘彻底分开）。
export const LAYOUT = Object.freeze({ pull: .04, steps: 400, settle: 60 });

// 组内布局：照搬 trip-models.js 的 layOut。圆盘成对推开（各退一半），每步再被拉回自己的真实位置一点，
// 跑 steps 步，最后不拉回地再跑 settle 步。返回与输入等长的偏移 { x, z }（展开后的位置减真实位置）。
// 两站在同一点时没有方向可推，用下标定一个固定的方向（和 layOut 一样：i、j 是 points 里的下标）。
// 成对推开是按下标顺序一对一对做的，所以结果和 points 的顺序有关；同样的输入总得同样的输出。
export function layOutGroup(points, diameter, options = {}) {
  const pull = options.pull ?? LAYOUT.pull, steps = options.steps ?? LAYOUT.steps, settle = options.settle ?? LAYOUT.settle;
  const p = points.map(q => ({ x: q.x, z: q.z }));
  for (let step = 0; step < steps + settle; step++) {
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      let dx = p[j].x - p[i].x, dz = p[j].z - p[i].z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      if (distance >= diameter) continue;
      if (distance > 0) { const inv = 1 / distance; dx *= inv; dz *= inv; }
      else { dx = Math.cos(i * 2.4 + j); dz = Math.sin(i * 2.4 + j); }
      const half = (diameter - distance) / 2; dx *= half; dz *= half;
      p[i].x -= dx; p[i].z -= dz; p[j].x += dx; p[j].z += dz;
    }
    if (step < steps) p.forEach((q, i) => { q.x += (points[i].x - q.x) * pull; q.z += (points[i].z - q.z) * pull; });
  }
  return p.map((q, i) => ({ x: q.x - points[i].x, z: q.z - points[i].z }));
}

// 方向偏差：任意两站之间的方位角（atan2(dz, dx)）在展开前后之差的最大值，弧度，0 到 π。
// 真实位置重合的两站之间没有方位角，不计；不足两站时是 0。
export function bearingDrift(points, offsets) {
  let most = 0;
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    const ax = points[j].x - points[i].x, az = points[j].z - points[i].z;
    const bx = ax + offsets[j].x - offsets[i].x, bz = az + offsets[j].z - offsets[i].z;
    if (!(ax || az) || !(bx || bz)) continue;
    const turn = Math.abs(Math.atan2(bz, bx) - Math.atan2(az, ax));
    most = Math.max(most, turn > Math.PI ? 2 * Math.PI - turn : turn);
  }
  return most;
}

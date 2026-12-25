// Lightweight AABB overlap tests between the runner and live obstacles.

/**
 * @param {{x:number,y0:number,y1:number,halfW:number,halfD:number}} box runner box at z = 0
 * @param {Array} obstacles active obstacle instances
 * @param {number} [zTolerance] extra z slack (meters)
 * @returns {Array} obstacle instances overlapping the runner
 */
export function checkObstacleHits(box, obstacles, zTolerance = 0.04) {
  const hits = [];
  for (let i = 0; i < obstacles.length; i++) {
    const inst = obstacles[i];
    if (inst.state !== 'live') continue;
    const d = inst.def;
    const zr = d.halfD + box.halfD + zTolerance;
    if (inst.z > zr || inst.z < -zr) continue;
    if (Math.abs(inst.x - box.x) > d.halfW + box.halfW) continue;
    if (box.y1 <= d.y0 || box.y0 >= d.y1) continue;
    hits.push(inst);
  }
  return hits;
}

/** Closest live obstacle ahead of the runner in a given lane (for look-ahead hints). */
export function nextObstacleAhead(obstacles, x, maxZ = 60) {
  let best = null;
  for (const inst of obstacles) {
    if (inst.state !== 'live') continue;
    if (Math.abs(inst.x - x) > 1.2) continue;
    const front = inst.z - inst.def.halfD;
    if (front < -0.5 || front > maxZ) continue;
    if (!best || front < best.front) best = { inst, front };
  }
  return best;
}

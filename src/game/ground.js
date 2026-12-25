// Scrolling road, sidewalks and curbs — one long textured strip each so the
// ground never seams and costs only a handful of draw calls.

import * as THREE from 'three';
import {
  ROAD_W,
  ROAD_TILE_LEN,
  ROAD_HALF,
  SIDEWALK_INNER,
  SIDEWALK_OUTER,
  SIDEWALK_Y,
} from '../core/config.js';

const LEN = 560;
const Z_CENTER = -250;
const WALK_W = SIDEWALK_OUTER - SIDEWALK_INNER;
const WALK_TILE = 2.6;

export class Ground {
  constructor(scene, M, tex) {
    this.tex = tex;
    this.group = new THREE.Group();

    // ---- asphalt ----
    tex.roadMap.repeat.set(1, LEN / ROAD_TILE_LEN);
    tex.roadNormal.repeat.set(1, LEN / ROAD_TILE_LEN);
    tex.roadRough.repeat.set(1, LEN / ROAD_TILE_LEN);
    tex.roadMap.offset.x = 0;
    tex.roadNormal.offset.x = 0;
    tex.roadRough.offset.x = 0;

    const roadGeo = new THREE.PlaneGeometry(ROAD_W, LEN, 1, 1);
    const road = new THREE.Mesh(roadGeo, M.road);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, Z_CENTER);
    road.receiveShadow = true;
    this.group.add(road);
    this.road = road;

    // ---- sidewalks ----
    const rep = LEN / WALK_TILE;
    tex.sidewalkMap.repeat.set(1, rep);
    tex.sidewalkNormal.repeat.set(1, rep);
    tex.sidewalkRough.repeat.set(1, rep);
    const walkGeo = new THREE.PlaneGeometry(WALK_W, LEN, 1, 1);
    for (const s of [-1, 1]) {
      const walk = new THREE.Mesh(walkGeo, M.sidewalk);
      walk.rotation.x = -Math.PI / 2;
      walk.position.set(s * (SIDEWALK_INNER + WALK_W / 2), SIDEWALK_Y, Z_CENTER);
      walk.receiveShadow = true;
      this.group.add(walk);
    }

    // ---- curbs (thin raised edges) ----
    const curbGeo = new THREE.BoxGeometry(0.28, 0.2, LEN, 1, 1, 1);
    const pos = curbGeo.attributes.position;
    const uv = curbGeo.attributes.uv;
    // world-scaled UVs along Z
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getZ(i) + pos.getY(i)) * 0.42, pos.getX(i) * 0.42 + pos.getY(i) * 0.2);
    }
    uv.needsUpdate = true;
    for (const s of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, M.curb);
      curb.position.set(s * (ROAD_HALF + 0.1), 0.07, Z_CENTER);
      curb.receiveShadow = true;
      this.group.add(curb);
    }

    scene.add(this.group);
  }

  update(dt, travel) {
    const roadOff = travel / ROAD_TILE_LEN;
    this.tex.roadMap.offset.y += roadOff;
    this.tex.roadNormal.offset.y += roadOff;
    this.tex.roadRough.offset.y += roadOff;
    const walkOff = travel / WALK_TILE;
    this.tex.sidewalkMap.offset.y += walkOff;
    this.tex.sidewalkNormal.offset.y += walkOff;
    this.tex.sidewalkRough.offset.y += walkOff;
  }

  dispose() {
    this.road.geometry.dispose();
    this.group.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
    });
    this.group.removeFromParent();
  }
}

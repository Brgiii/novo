// Voxel copy of one dropper level. Cells outside the grid count as solid.
export const BLOCKED = 0;
export const FREE = 1;
export const GOAL = 2; // landing water at the bottom of the level
export const HAZARD = 3; // lava and similar: touching it fails the attempt

export class Grid {
  constructor(minX, minY, minZ, maxX, maxY, maxZ) {
    this.minX = minX; this.minY = minY; this.minZ = minZ;
    this.maxX = maxX; this.maxY = maxY; this.maxZ = maxZ;
    this.sx = maxX - minX + 1;
    this.sy = maxY - minY + 1;
    this.sz = maxZ - minZ + 1;
    this.cells = new Uint8Array(this.sx * this.sy * this.sz);
  }
  inside(x, y, z) {
    return x >= this.minX && x <= this.maxX && y >= this.minY && y <= this.maxY && z >= this.minZ && z <= this.maxZ;
  }
  index(x, y, z) {
    return ((y - this.minY) * this.sz + (z - this.minZ)) * this.sx + (x - this.minX);
  }
  coords(i) {
    const x = (i % this.sx) + this.minX;
    const z = (Math.floor(i / this.sx) % this.sz) + this.minZ;
    const y = Math.floor(i / (this.sx * this.sz)) + this.minY;
    return [x, y, z];
  }
  get(x, y, z) {
    return this.inside(x, y, z) ? this.cells[this.index(x, y, z)] : BLOCKED;
  }
  set(x, y, z, v) {
    if (this.inside(x, y, z)) this.cells[this.index(x, y, z)] = v;
  }
  // a cell a body can be in (water and lava are not solid)
  open(x, y, z) {
    return this.get(x, y, z) !== BLOCKED;
  }
  // a 0.6 x 1.8 body can stand centred in this cell without touching lava
  fit(x, y, z) {
    const a = this.get(x, y, z), b = this.get(x, y + 1, z);
    return a !== BLOCKED && a !== HAZARD && b !== BLOCKED && b !== HAZARD;
  }
}

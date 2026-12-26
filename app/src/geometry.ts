import type { Item, Point, RoomDocument } from './model'

type Wall = RoomDocument['walls'][number]
export type Opening = RoomDocument['openings'][number]

export function wallPoint(wall: Wall, offset: number): Point {
  const dx = wall.b[0] - wall.a[0]
  const dy = wall.b[1] - wall.a[1]
  const length = Math.hypot(dx, dy)
  return [wall.a[0] + dx * offset / length, wall.a[1] + dy * offset / length]
}

export function wallSegments(wall: Wall, openings: Opening[]): [Point, Point][] {
  let offset = 0
  const segments: [Point, Point][] = []
  for (const opening of openings.filter(entry => entry.wallId === wall.id).sort((a, b) => a.startMm - b.startMm)) {
    if (opening.startMm > offset) segments.push([wallPoint(wall, offset), wallPoint(wall, opening.startMm)])
    offset = Math.max(offset, opening.endMm)
  }
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
  if (offset < length) segments.push([wallPoint(wall, offset), wall.b])
  return segments
}

export function itemPoint(item: Item, [x, y]: Point): Point {
  const angle = item.rotationDeg * Math.PI / 180
  return [
    item.position.cx + x * Math.cos(angle) - y * Math.sin(angle),
    item.position.cy + x * Math.sin(angle) + y * Math.cos(angle),
  ]
}

export function footprint(item: Item): Point[] {
  const { w, d } = item.dimensions
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Point[])
    .map(point => itemPoint(item, point))
}

export function overlaps(a: Point[], b: Point[]) {
  return [a, b].every(polygon => polygon.every(([x, y], index) => {
    const [nx, ny] = polygon[(index + 1) % polygon.length]
    const project = ([px, py]: Point) => (y - ny) * px + (nx - x) * py
    const ap = a.map(project)
    const bp = b.map(project)
    return Math.min(Math.max(...ap), Math.max(...bp)) - Math.max(Math.min(...ap), Math.min(...bp)) > 1e-6
  }))
}

export function accessArea(doc: RoomDocument, keepout: RoomDocument['keepouts'][number]): Point[] {
  if (keepout.type === 'furniture-clearance') {
    const item = doc.items.find(entry => entry.id === keepout.itemId)!
    const { w, d } = item.dimensions
    const edge = w / 2
    return ([[edge, -d / 2], [edge + keepout.depthMm, -d / 2], [edge + keepout.depthMm, d / 2], [edge, d / 2]] as Point[])
      .map(point => itemPoint(item, point))
  }
  const opening = doc.openings.find(entry => entry.id === keepout.openingId)!
  const wall = doc.walls.find(entry => entry.id === opening.wallId)!
  const a = wallPoint(wall, opening.startMm)
  const b = wallPoint(wall, opening.endMm)
  const length = opening.endMm - opening.startMm
  const direction = keepout.id === 'main-access' ? -1 : 1
  const x = direction * (a[1] - b[1]) * keepout.depthMm / length
  const y = direction * (b[0] - a[0]) * keepout.depthMm / length
  return [a, b, [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]]
}

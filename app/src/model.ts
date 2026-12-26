import { z } from 'zod'
import seed from '../../data/room.seed.json'

const number = z.number()
const positive = number.positive()
const point = z.tuple([number, number])
const id = z.string().min(1)
const confidence = z.enum(['confirmed_topology', 'estimated', 'placeholder', 'measured', 'unknown'])
const position = z.object({ cx: number, cy: number, z: number.nonnegative() })
const item = z.looseObject({
  id, label: z.string(), confidence, kind: z.enum(['movable', 'fixed', 'wall-mounted']),
  position, dimensions: z.object({ w: positive, d: positive, h: positive }),
  rotationDeg: number, enabled: z.boolean().optional(), locked: z.boolean().optional(),
})
const override = z.object({ itemId: id, position: position.optional(), rotationDeg: number.optional(), enabled: z.boolean().optional() })
const schema = z.looseObject({
  schemaVersion: z.literal(1), unit: z.literal('mm'),
  reportedArea: z.looseObject({ sqm: positive, pyeong: positive }),
  model: z.looseObject({ widthMm: positive, depthMm: positive, livingDepthMm: positive, ceilingHeightMm: positive }),
  zones: z.array(z.looseObject({ id, label: z.string(), polygon: z.array(point).min(3), confidence })),
  walls: z.array(z.looseObject({ id, a: point, b: point, thicknessMm: positive, kind: z.enum(['exterior', 'internal', 'unknown']) })),
  openings: z.array(z.looseObject({
    id, wallId: id, startMm: number.nonnegative(), endMm: positive,
    type: z.enum(['window', 'sliding', 'hinged']),
  })),
  items: z.array(item),
  keepouts: z.array(z.discriminatedUnion('type', [
    z.looseObject({ id, type: z.literal('access'), openingId: id, depthMm: positive }),
    z.looseObject({ id, type: z.literal('furniture-clearance'), itemId: id, side: z.literal('positive-x'), depthMm: positive }),
  ])),
  presets: z.array(z.looseObject({ id, label: z.string(), extends: id.optional(), overrides: z.array(override) })),
}).refine(doc => {
  const collections = [doc.zones, doc.walls, doc.openings, doc.items, doc.keepouts, doc.presets]
  if (collections.some(list => new Set(list.map(entry => entry.id)).size !== list.length)) return false
  if (doc.model.livingDepthMm >= doc.model.depthMm) return false
  const lengths = new Map(doc.walls.map(wall => [wall.id, Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])]))
  if ([...lengths.values()].some(length => length === 0)) return false
  if (doc.openings.some(opening => opening.startMm >= opening.endMm || opening.endMm > (lengths.get(opening.wallId) ?? -1) + 1e-6)) return false
  const items = new Set(doc.items.map(entry => entry.id))
  const openings = new Set(doc.openings.map(entry => entry.id))
  if (doc.keepouts.some(entry => entry.type === 'access' ? !openings.has(entry.openingId) : !items.has(entry.itemId))) return false
  const presets = new Map(doc.presets.map(entry => [entry.id, entry]))
  return doc.presets.every(entry => {
    const seen = new Set([entry.id])
    let parent = entry.extends
    while (parent) {
      const preset = presets.get(parent)
      if (!preset || seen.has(parent)) return false
      seen.add(parent)
      parent = preset.extends
    }
    return entry.overrides.every(change => items.has(change.itemId))
  })
}, '도면의 연결 관계 또는 치수가 올바르지 않습니다.')

export type Point = z.infer<typeof point>
export type Item = z.infer<typeof item>
export type RoomDocument = z.infer<typeof schema>
export const original = schema.parse(seed)
export const parseRoom = (value: unknown) => schema.parse(value)
export const isLocked = (item: Item) => item.locked ?? item.kind !== 'movable'

export function applyPreset(doc: RoomDocument, presetId: string): RoomDocument {
  const preset = doc.presets.find(entry => entry.id === presetId)
  if (!preset) return doc
  const base = preset.extends ? applyPreset(doc, preset.extends) : {
    ...doc, items: doc.items.map(item => {
      const initial = original.items.find(entry => entry.id === item.id)
      return initial ? { ...item, position: initial.position, rotationDeg: initial.rotationDeg, enabled: initial.enabled } : item
    }),
  }
  return {
    ...base,
    items: base.items.map(item => {
      const change = preset.overrides.find(entry => entry.itemId === item.id)
      return change ? {
        ...item, position: change.position ?? item.position,
        rotationDeg: change.rotationDeg ?? item.rotationDeg, enabled: change.enabled ?? item.enabled,
      } : item
    }),
  }
}

export function resizeRoom(doc: RoomDocument, model: RoomDocument['model']): RoomDocument {
  const old = doc.model
  const scale = ([x, y]: Point): Point => [
    x * model.widthMm / old.widthMm,
    y <= old.livingDepthMm
      ? y * model.livingDepthMm / old.livingDepthMm
      : model.livingDepthMm + (y - old.livingDepthMm) * (model.depthMm - model.livingDepthMm) / (old.depthMm - old.livingDepthMm),
  ]
  const walls = doc.walls.map(wall => ({ ...wall, a: scale(wall.a), b: scale(wall.b) }))
  const length = (wall: RoomDocument['walls'][number]) => Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
  return parseRoom({ ...doc, model, walls,
    zones: doc.zones.map(zone => ({ ...zone, polygon: zone.polygon.map(scale) })),
    openings: doc.openings.map(opening => {
      const index = doc.walls.findIndex(wall => wall.id === opening.wallId)
      const ratio = length(walls[index]) / length(doc.walls[index])
      return { ...opening, startMm: opening.startMm * ratio, endMm: opening.endMm * ratio }
    }),
  })
}

import { describe, expect, test } from 'vitest'
import { accessArea, footprint, overlaps, wallSegments } from './geometry'
import { applyPreset, isLocked, original, parseRoom, resizeRoom } from './model'

describe('Room 201 도면', () => {
  test('가로 배치의 침대는 오른쪽 외벽에 맞고 초기 배치로 되돌릴 수 있다', () => {
    const changed = applyPreset(original, 'horizontal-bed')
    const bed = changed.items.find(item => item.id === 'bed')!
    expect(bed.rotationDeg).toBe(90)
    expect(Math.max(...footprint(bed).map(([x]) => x))).toBeCloseTo(3400)
    expect(applyPreset(changed, 'original').items[0].position).toEqual(original.items[0].position)
    expect(original.items[0].rotationDeg).toBe(0)
  })

  test('상속 프리셋의 테이블을 활성화하고 붙박이 가구는 기본 잠금 상태다', () => {
    const changed = applyPreset(original, 'horizontal-ac-table')
    expect(changed.items.find(item => item.id === 'table-extra')?.enabled).toBe(true)
    expect(changed.items[0].rotationDeg).toBe(90)
    expect(isLocked(changed.items.find(item => item.id === 'wardrobe')!)).toBe(true)
  })

  test('현관과 미닫이문의 벽이 끊기고 화장실이 외곽 하단까지 이어진다', () => {
    const wall = original.walls.find(wall => wall.id === 'outer-entry')!
    expect(wallSegments(wall, original.openings)).toEqual([[[3400, 4800], [1450, 4800]], [[600, 4800], [0, 4800]]])
    const partition = original.walls.find(wall => wall.id === 'living-partition')!
    expect(wallSegments(partition, original.openings)).toEqual([[[0, 3100], [650, 3100]], [[2400, 3100], [3400, 3100]]])
    const bathroomWall = original.walls.find(wall => wall.id === 'bath-entry-side')!
    expect(wallSegments(bathroomWall, original.openings)).toEqual([[[2400, 3100], [2400, 3500]], [[2400, 4200], [2400, 4800]]])
    expect(original.zones.find(zone => zone.id === 'bathroom')?.polygon).toEqual([[2400, 3100], [3400, 3100], [3400, 4800], [2400, 4800]])
    const shoe = original.items.find(item => item.id === 'shoe-cabinet')!
    const fridge = original.items.find(item => item.id === 'refrigerator')!
    expect(shoe.position.cy + shoe.dimensions.d / 2).toBe(4800)
    expect(fridge.position.cy + fridge.dimensions.d / 2).toBe(4800)
    expect(shoe.position.cx + shoe.dimensions.w / 2).toBe(fridge.position.cx - fridge.dimensions.w / 2)
  })

  test('회전된 침대와 다용도실 접근 영역의 겹침을 확인한다', () => {
    const bed = applyPreset(original, 'horizontal-bed').items[0]
    const entry = original.keepouts.find(area => area.id === 'utility-access')!
    const access = accessArea(original, entry)
    expect(overlaps(footprint(bed), access)).toBe(false)
    expect(overlaps(footprint({ ...bed, position: { ...bed.position, cx: 1850 } }), access)).toBe(true)
  })

  test('외곽 수정 시 벽과 벽에 붙은 개구를 함께 재계산한다', () => {
    const changed = resizeRoom(original, { ...original.model, widthMm: 4080, livingDepthMm: 3300 })
    expect(changed.walls.find(wall => wall.id === 'outer-window')?.b).toEqual([4080, 0])
    expect(changed.openings.find(opening => opening.id === 'main-window')?.startMm).toBeCloseTo(1860)
    expect(changed.items[0].dimensions).toEqual(original.items[0].dimensions)
  })

  test('지원하는 도면은 JSON으로 왕복하고 깨진 연결은 거절한다', () => {
    expect(parseRoom(JSON.parse(JSON.stringify(original)))).toEqual(original)
    expect(() => parseRoom({ ...original, schemaVersion: 2 })).toThrow()
    expect(() => parseRoom({ ...original, walls: [] })).toThrow()
  })
})

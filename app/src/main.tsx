import { StrictMode, useRef, useState, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { accessArea, footprint, overlaps, wallPoint, wallSegments } from './geometry'
import { applyPreset, isLocked, parseRoom, resizeRoom, type Item, type Point, type RoomDocument } from './model'
import { useEditor } from './store'
import './style.css'

const confidence = { confirmed_topology: '구조 확인', estimated: '추정', placeholder: '임시값', measured: '실측', unknown: '미확인' }
const itemKind = { movable: '이동 가구', fixed: '고정 가구', 'wall-mounted': '벽걸이' }
const points = (polygon: Point[]) => polygon.map(point => point.join(',')).join(' ')

function NumberField({ label, value, min, max, disabled, onChange }: {
  label: string; value: number; min?: number; max?: number; disabled?: boolean; onChange: (value: number) => void
}) {
  return <label className="field">{label}
    <input key={value} type="number" defaultValue={Math.round(value * 100) / 100} min={min} max={max} disabled={disabled} step="any"
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
      onBlur={event => {
        const input = event.currentTarget
        const next = input.valueAsNumber
        if (Number.isFinite(next) && input.validity.valid && next !== Number(input.defaultValue)) onChange(next)
        else input.value = input.defaultValue
      }} />
  </label>
}

function App() {
  const { doc, commit, past, future, undo, redo, status } = useEditor()
  const [selectedId, select] = useState('bed')
  const [preset, setPreset] = useState('')
  const [grid, setGrid] = useState(true)
  const [access, setAccess] = useState(false)
  const [panMode, setPanMode] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Point>([0, 0])
  const [draft, setDraft] = useState<Item>()
  const [notice, setNotice] = useState('')
  const svg = useRef<SVGSVGElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const gesture = useRef<{ start: Point; item?: Item; pan: Point; screen: Point; moved?: Item } | null>(null)
  const selected = doc.items.find(item => item.id === selectedId)
  const model = doc.model
  const area = model.widthMm * model.depthMm / 1e6
  const shown = doc.items.filter(item => item.enabled !== false).map(item => draft?.id === item.id ? draft : item)
  const active = shown.find(item => item.id === selectedId)
  const areas = doc.keepouts.map(entry => ({ id: entry.id, polygon: accessArea(doc, entry) }))
  const collisions = active ? shown.filter(item => item.id !== active.id &&
    Math.max(item.position.z, active.position.z) <
      Math.min(item.position.z + item.dimensions.h, active.position.z + active.dimensions.h) &&
    overlaps(footprint(item), footprint(active))) : []
  const obstructed = active?.position.z === 0 && areas.some(entry => overlaps(entry.polygon, footprint(active)))
  const boundary = active && footprint(active).some(([x, y]) => x < -0.01 || x > model.widthMm + 0.01 || y < -0.01 || y > model.depthMm + 0.01)

  function save(next: RoomDocument) {
    setNotice('')
    commit(next)
  }

  function update(item: Item) {
    setPreset('')
    save({ ...doc, items: doc.items.map(entry => entry.id === item.id ? item : entry) })
  }

  function toPlan(event: PointerEvent): Point {
    const matrix = svg.current?.getScreenCTM()
    const point = matrix && new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    return point ? [point.x, point.y] : [0, 0]
  }

  function begin(event: PointerEvent, item?: Item) {
    if (event.button !== 0 || gesture.current) return
    if (item && !panMode) {
      event.stopPropagation()
      select(item.id)
      if (isLocked(item)) return
    } else if (!panMode) return
    gesture.current = { start: toPlan(event), item: panMode ? undefined : item, pan, screen: [event.clientX, event.clientY] }
    svg.current?.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent) {
    const current = gesture.current
    if (!current) return
    if (!current.item) {
      const scale = svg.current?.getScreenCTM()?.a ?? 1
      setPan([current.pan[0] - (event.clientX - current.screen[0]) / scale,
        current.pan[1] - (event.clientY - current.screen[1]) / scale])
      return
    }
    const [x, y] = toPlan(event)
    const [sx, sy] = current.start
    if (!current.moved && Math.hypot(x - sx, y - sy) < 12) return
    const item = current.item
    const step = grid ? 100 : 1
    const snap = (value: number) => Math.round(value / step) * step
    current.moved = { ...item, position: { ...item.position, cx: snap(item.position.cx + x - sx), cy: snap(item.position.cy + y - sy) } }
    setDraft(current.moved)
  }

  function finish(cancelled: boolean) {
    if (!cancelled && gesture.current?.moved) update(gesture.current.moved)
    gesture.current = null
    setDraft(undefined)
  }

  function changeModel(key: 'widthMm' | 'depthMm' | 'livingDepthMm', value: number) {
    try {
      save(resizeRoom(doc, { ...model, [key]: value }))
    } catch {
      setNotice('생활 구역 깊이는 외곽 깊이보다 작아야 합니다.')
    }
  }

  async function load(imported?: File) {
    if (!imported) return
    try {
      const next = parseRoom(JSON.parse(await imported.text()))
      save(next)
      select(next.items[0]?.id ?? '')
      setPreset('')
      setPan([0, 0])
      setZoom(1)
    } catch {
      setNotice('지원하는 Room 201 도면 JSON을 선택해 주세요.')
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'room201.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <>
    <header className="top">
      <div className="brand"><span className="mark" aria-hidden="true">↳</span><div><h1>Room 201</h1><span>평면 편집기</span></div></div>
      <div className="actions">
        <button disabled={!past.length} onClick={() => { undo(); setPreset('') }}>↶ 실행 취소</button>
        <button disabled={!future.length} onClick={() => { redo(); setPreset('') }}>↷ 다시 실행</button>
        <button onClick={() => file.current?.click()}>불러오기</button>
        <button className="solid" onClick={download}>JSON 내보내기</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={event => {
          void load(event.target.files?.[0])
          event.target.value = ''
        }} />
      </div>
    </header>
    <main className="workspace">
      <aside className="inventory">
        <h2>배치</h2>
        <select aria-label="배치 프리셋" value={preset} onChange={event => {
          setPreset(event.target.value)
          if (event.target.value) save(applyPreset(doc, event.target.value))
        }}>
          <option value="">편집 중인 도면</option>
          {doc.presets.map(entry => <option value={entry.id} key={entry.id}>{entry.label}</option>)}
        </select>
        <h2>가구 <span>{doc.items.length}</span></h2>
        <div className="item-list">
          {doc.items.map(item => <button key={item.id} className={selectedId === item.id ? 'selected' : ''}
            aria-pressed={selectedId === item.id} onClick={() => select(item.id)}>
            <i className={item.kind} /><span>{item.label}</span><small>{item.enabled === false ? '숨김' : isLocked(item) ? '잠김' : ''}</small>
          </button>)}
        </div>
      </aside>
      <section className="canvas" aria-label="2D 평면도">
        <div className="toolbar">
          <strong>2D 평면</strong>
          <div>
            <button aria-pressed={grid} onClick={() => setGrid(!grid)}>100 mm 격자</button>
            <button aria-pressed={access} onClick={() => setAccess(!access)}>접근 영역</button>
            <button aria-pressed={panMode} onClick={() => setPanMode(!panMode)}>화면 이동</button>
          </div>
          <div className="zoom">
            <button aria-label="축소" onClick={() => setZoom(Math.max(0.5, zoom / 1.25))}>−</button>
            <button aria-label="화면 초기화" onClick={() => { setZoom(1); setPan([0, 0]) }}>{Math.round(zoom * 100)}%</button>
            <button aria-label="확대" onClick={() => setZoom(Math.min(4, zoom * 1.25))}>+</button>
          </div>
        </div>
        <svg ref={svg} className={panMode ? 'plan pan' : 'plan'} aria-label="Room 201 도면"
          viewBox={[(model.widthMm - (model.widthMm + 900) / zoom) / 2 + pan[0],
            (model.depthMm - (model.depthMm + 900) / zoom) / 2 + pan[1],
            (model.widthMm + 900) / zoom, (model.depthMm + 900) / zoom].join(' ')}
          onPointerDown={event => begin(event)} onPointerMove={move}
          onPointerUp={() => finish(false)} onPointerCancel={() => finish(true)} onLostPointerCapture={() => finish(true)}>
          <defs>
            <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#deded0" strokeWidth="8" /></pattern>
            <pattern id="unknown" width="110" height="110" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V110" stroke="#a6aaa5" strokeWidth="18" /></pattern>
          </defs>
          <rect width={model.widthMm} height={model.depthMm} fill="#faf8ef" />
          {doc.zones.map(zone => <polygon key={zone.id} points={points(zone.polygon)}
            fill={zone.confidence === 'unknown' ? 'url(#unknown)' : zone.id === 'living' ? '#faf8ef' : '#e9e5d8'} />)}
          {grid && <rect width={model.widthMm} height={model.depthMm} fill="url(#grid)" />}
          {doc.zones.map(zone => {
            if (zone.id === 'living' || zone.id === 'entry-kitchen' && zone.label !== '주방') return null
            const x = zone.polygon.reduce((sum, point) => sum + point[0], 0) / zone.polygon.length
            const y = zone.polygon.reduce((sum, point) => sum + point[1], 0) / zone.polygon.length
            return <text className="zone-label" key={zone.id} x={zone.id === 'entry-kitchen' ? x - 230 : x} y={zone.id === 'bathroom' ? y - 435 : zone.id === 'entry-kitchen' ? y - 240 : y}>{zone.label}</text>
          })}
          {access && areas.map(entry => <polygon key={entry.id} points={points(entry.polygon)} className="access" />)}
          {doc.walls.map(wall => wallSegments(wall, doc.openings).map(([a, b], index) =>
            <line key={wall.id + index} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={wall.thicknessMm} className={'wall ' + wall.kind} />))}
          {doc.openings.map(opening => {
            const wall = doc.walls.find(entry => entry.id === opening.wallId)!
            const [x1, y1] = wallPoint(wall, opening.startMm)
            const [x2, y2] = wallPoint(wall, opening.endMm)
            const label = opening.id === 'main-sliding-door' ? '유리 미닫이문'
              : opening.id === 'bath-door' ? '화장실문 →' : ''
            return <g key={opening.id}>
              <line {...{ x1, y1, x2, y2 }} className={'opening ' + opening.type}><title>{label || opening.id}</title></line>
              {label && <text className="opening-label" x={(x1 + x2) / 2 - (opening.id === 'bath-door' ? 225 : 0)}
                y={(y1 + y2) / 2 - (opening.id === 'main-sliding-door' ? 100 : 0)}>{label}</text>}
            </g>
          })}
          {shown.map(item => {
            const { w, d } = item.dimensions
            return <g key={item.id} transform={`translate(${item.position.cx} ${item.position.cy})`}
              className={`furniture ${item.kind} ${item.id === selectedId ? 'chosen' : ''}`}
              role="button" tabIndex={0} aria-label={item.label} aria-pressed={item.id === selectedId}
              onPointerDown={event => begin(event, item)}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(item.id) } }}>
              <g transform={`rotate(${item.rotationDeg})`}>
                <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={Math.min(40, w / 5, d / 5)} />
                {item.id === 'bed' && <>
                  <rect className="pillow" x={-w * 0.39} y={-d * 0.45} width={w * 0.78} height={d * 0.16} rx="38" />
                  <path className="seam" d={`M${-w / 2} ${-d / 4}h${w}`} />
                </>}
              </g>
              {item.id !== 'tv' && item.id !== 'microwave' && item.id !== 'tv-shelf' &&
                <text className="furniture-label" dy="0.34em">{item.id === 'kitchen' ? '싱크대' : item.id === 'ac' ? 'AC' : item.label.replace('붙박이 ', '')}</text>}
            </g>
          })}
          <text className="measure" x={model.widthMm / 2} y={-175}>{model.widthMm.toLocaleString()} mm</text>
          <text className="measure" x={model.widthMm / 2} y={model.depthMm + 245}>현관 ↑</text>
          <text className="measure" transform={`translate(${model.widthMm + 215} ${model.depthMm / 2}) rotate(90)`}>{model.depthMm.toLocaleString()} mm</text>
        </svg>
        <div className="legend"><span><i className="movable" /> 이동 가구</span><span><i className="fixed" /> 고정 가구</span><span><i className="wall-mounted" /> 벽걸이</span><span>┄ 미확인 경계</span></div>
      </section>
      <aside className="inspector">
        {selected && <section>
          <div className="muted">{itemKind[selected.kind]} · {confidence[selected.confidence]}</div>
          <h2 className="selected-title">{selected.label}</h2>
          <div className="fields">
            {([['w', '폭 (mm)'], ['d', '깊이 (mm)'], ['h', '높이 (mm)']] as const).map(([key, label]) =>
              <NumberField key={key} label={label} value={selected.dimensions[key]} min={1}
                onChange={value => update({ ...selected, dimensions: { ...selected.dimensions, [key]: value } })} />)}
            <NumberField label="회전 (°)" value={selected.rotationDeg} disabled={isLocked(selected)}
              onChange={value => update({ ...selected, rotationDeg: value })} />
          </div>
          <label className="check"><input type="checkbox" checked={isLocked(selected)} onChange={event => update({ ...selected, locked: event.target.checked })} /> 위치 잠금</label>
          <label className="check"><input type="checkbox" checked={selected.enabled !== false} onChange={event => update({ ...selected, enabled: event.target.checked })} /> 도면에 표시</label>
          {!isLocked(selected) && <div className="fields">
            <NumberField label="중심 X (mm)" value={selected.position.cx} onChange={cx => update({ ...selected, position: { ...selected.position, cx } })} />
            <NumberField label="중심 Y (mm)" value={selected.position.cy} onChange={cy => update({ ...selected, position: { ...selected.position, cy } })} />
          </div>}
          <button className="rotate" disabled={isLocked(selected)} onClick={() => update({ ...selected, rotationDeg: (selected.rotationDeg + 90) % 360 })}>↻ 90° 회전</button>
          {!!collisions.length && <p className="warning">가구 겹침 · {collisions.map(item => item.label).join(', ')}</p>}
          {obstructed && <p className="warning">가정한 접근 영역과 겹칩니다.</p>}
          {boundary && <p className="warning">가구가 외곽을 벗어납니다.</p>}
        </section>}
        <section>
          <h2>공간 치수</h2>
          <div className="fields">
            <NumberField label="외곽 폭 (mm)" value={model.widthMm} min={1} onChange={v => changeModel('widthMm', v)} />
            <NumberField label="외곽 깊이 (mm)" value={model.depthMm} min={model.livingDepthMm + 1} onChange={v => changeModel('depthMm', v)} />
            <NumberField label="생활 구역 깊이 (mm)" value={model.livingDepthMm} min={1} max={model.depthMm - 1} onChange={v => changeModel('livingDepthMm', v)} />
          </div>
          <dl><div><dt>도면 면적</dt><dd>{area.toFixed(2)} ㎡</dd></div>
            <div><dt>보고 면적 · 유형 미확인</dt><dd>{doc.reportedArea.sqm.toFixed(2)} ㎡</dd></div>
            <div><dt>면적 차이</dt><dd>{Math.abs(doc.reportedArea.sqm - area).toFixed(2)} ㎡</dd></div></dl>
          <p className="muted">초기 치수는 추정·임시값입니다.</p>
        </section>
      </aside>
    </main>
    <footer role="status">{notice || status || '가구를 선택하여 치수와 위치를 편집하세요.'}</footer>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

import { create } from 'zustand'
import { original, parseRoom, type RoomDocument } from './model'

const key = 'room201.document'
function restore() {
  try {
    const text = localStorage.getItem(key)
    return { doc: text ? parseRoom(JSON.parse(text)) : original, status: text ? '저장된 도면 복원' : '' }
  } catch {
    return { doc: original, status: '저장된 도면을 읽을 수 없어 초기 도면을 열었습니다.' }
  }
}

function persist(doc: RoomDocument) {
  try {
    localStorage.setItem(key, JSON.stringify(doc))
    return '이 브라우저에 저장됨'
  } catch {
    return '브라우저 저장 실패 · JSON으로 내보내세요'
  }
}

interface Editor {
  doc: RoomDocument
  past: RoomDocument[]
  future: RoomDocument[]
  status: string
  commit: (doc: RoomDocument) => void
  undo: () => void
  redo: () => void
}

export const useEditor = create<Editor>(set => ({
  ...restore(), past: [], future: [],
  commit: doc => set(state => ({ doc, past: [...state.past.slice(-49), state.doc], future: [], status: persist(doc) })),
  undo: () => set(state => {
    const doc = state.past.at(-1)
    return doc ? { doc, past: state.past.slice(0, -1), future: [state.doc, ...state.future], status: persist(doc) } : state
  }),
  redo: () => set(state => {
    const [doc, ...future] = state.future
    return doc ? { doc, past: [...state.past, state.doc], future, status: persist(doc) } : state
  }),
}))

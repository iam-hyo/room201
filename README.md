# Room 201 — Codex 스타터 팩
201호 전용 편집형 인테리어 모형을 만들기 위한 **명세/초기 데이터/개발 프롬프트**. 완성 앱이나 실측 도면은 아니다.

## 시작 순서
1. 이 ZIP을 빈 프로젝트 디렉터리에 압축 해제한다.
2. 해당 폴더를 Codex IDE 또는 CLI에서 열고, prompts/01-bootstrap.md의 내용을 첫 요청으로 전달한다.
3. Codex가 하위 app/을 생성하도록 한다. 직접 초기화할 경우 프로젝트 루트에서:
   ```sh
   npm create vite@latest app -- --template react-ts
   cd app
   npm install
   npm install three @react-three/fiber @react-three/drei zustand zod
   npm install -D @types/three vitest
   npm run dev
   ```
   실행 전 Node/npm 및 React/Three.js 관련 peer dependency 호환성을 확인한다. 의존성 버전은 이 팩에서 잠그지 않았다. 코드 구현과 테스트 스크립트는 Codex가 추가해야 한다.
4. data/room.seed.json은 원본 가설이다. 앱 소스에서 이 파일을 직접 import하거나 app/src/data/로 초기 복사할 수 있지만, 수정 가능한 실제 모델의 출처를 둘로 유지하지 않는다. 편집 중인 문서는 Zustand 하나로 보관하고 JSON import/export를 지원한다.
5. 2D 구조를 먼저 검증 후 prompts/02-3d.md, prompts/03-layouts.md 순서대로 작업한다.

## 파일
- AGENTS.md: 지속 작업 규칙(자동 발견용)
- docs/ROOM_SPEC.md: 사진/사용자 기반 구조와 치수, 출처 및 불확실성
- data/room.seed.json: mm 좌표의 초기 편집 가능한 가설, 가구 및 배치 프리셋
- docs/PLAN.md: 단계별 구현 범위 및 검증
- prompts/: 단계별 Codex 요청 템플릿
- references/README.md: 사진 추가 방법(원본 사진은 ZIP에 복제하지 않음)

## 주요 결정
초기 모델 3400 × 4800 mm는 시각 자료와 가구 위치를 임시 구현하기 위한 가설이며 6.65평(약 21.98㎡)과 일치하지 않는다. 실측 면적의 종류와 실제 벽 길이를 확인할 때까지 면적 강제 보정은 하지 않는다. 모든 수치 편집 가능. 확인되지 않은 내부 경계는 미확인으로 표시한다.

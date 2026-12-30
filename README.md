# Paseo Workboard

하나의 작업공간에서 여러 에이전트와 사람이 HTML 문서를 공동 편집합니다. 목적에 맞는 레이아웃은 에이전트가 결정합니다. 긴 대화 중에 연구 질문이 바뀌면 화면 전체를 교체하거나 기존 화면에서 필요한 부분만 갱신할 수 있습니다.

[예시 HTML](../.paseo-workboard/board.html)과 [에이전트 지침](skills/paseo-workboard/SKILL.md)을 참고하세요. [Progress 1.24.1](https://github.com/stevecastaneda/paseo-plugins/tree/2038f6dfabeac1bb7a42f63c6225ad3ed0ab4045/progress)에서 출발한 플러그인입니다. 기존 메타데이터 기반 [0.1 화면](legacy.md)은 상단 대화 버튼에서 계속 열 수 있습니다. 기존 카드와 채팅은 HTML로 자동 전송하지 않습니다.

## 설치 및 시작

Paseo 앱과 데몬 0.22.3 이상, npm, node:sqlite를 제공하는 Node.js가 필요합니다. Node 24.18에서 시험했습니다. 플러그인은 샌드박스 없이 실행됩니다. 코드를 검토한 뒤 신뢰하는 호스트에만 설치하세요. 설치 때 잠금 파일로 의존성을 준비하고 프레임에 넣을 라이브러리와 CLI를 빌드합니다.

```sh
paseo plugin install git:jcooky/paseo-workboard:workboard
# 이미 설치되어 있으면
paseo plugin update paseo-workboard
```

- Command Center(⌘K 또는 Ctrl+K)에서 **Open Workboard**를 실행하면 오른쪽 Explorer에 열립니다.
- **Settings → Sidebar → Sidebar view → Workboard**를 고르거나 **Toggle Workboard sidebar**를 실행해 왼쪽 목록을 전환합니다.
- 에이전트에게 “지금까지의 논의와 다음 실험을 Workboard에 정리해 줘”라고 요청합니다. 에이전트 도구가 허용된 세션에는 열릴 때 `workboard_*` 도구가 붙습니다. `workboard_read`에서 `guide: true`로 지침을 읽을 수 있습니다.
- 상단 **편집 영역**에서 ID별 요청을 복사해 담당자에게 전달하거나 영역의 내부 HTML을 편집합니다. **HTML 편집**은 전체 문서를 다룹니다. **수정 이력**에서 버전 간 차이와 충돌 초안을 봅니다. **프로젝트 파일**에서 Git에 포함할 파일을 명시적으로 가져오거나 내보냅니다.

## 공동 편집

`workboard_read`로 기준 버전과 ID를 읽고 `workboard_write`에 전체 HTML과 `base`, `reason`을 전달합니다. 빈 보드의 버전은 0입니다. 자체 HTML과 인라인 CSS, JS를 256 KiB 이내로 작성하세요. 테마 변수, React 19, Tailwind 4 사용법은 [스킬](skills/paseo-workboard/SKILL.md)에 있습니다. 외부 네트워크 없이 실행되며 React와 Tailwind는 선택 사항입니다.

```html
<main>
  <section id="research">문헌 정리</section>
  <section id="experiment">실험 현황</section>
</main>
```

두 에이전트가 v1에서 출발할 때 A가 `research`를 저장해 v2를 만들어도 B는 아래 요청으로 독립된 `experiment`를 고칠 수 있습니다.

```json
{"base":1,"target":"experiment","reason":"실험 조건 기록","html":"<p>같은 데이터 분할로 3회 반복</p>"}
```

- `workboard_patch`는 HTML 파서로 원문의 대상 위치를 찾습니다. ID를 한 번만 쓰고 닫는 태그를 명시하세요. 실행 중 React가 생성한 DOM은 대상에서 제외됩니다.
- SQLite의 한 쓰기 트랜잭션에서 기준 버전과 현재 버전을 확인하고 새 이력을 기록합니다. 같은 요소의 속성이나 본문이 바뀌거나 요소가 사라지면 충돌합니다. 상위 요소의 교체는 하위 요소의 변경과 겹칠 수 있습니다. 전체 교체에는 최신 버전이 필요합니다.
- 충돌하면 편집자와 이유, 차이, 초안 번호와 분리 제안이 반환됩니다. `workboard_read`에 `draft` 번호를 넣어 원문을 복구할 수 있습니다. 버전 번호만 바꿔 덮어쓰면 다른 사람의 변경을 잃습니다.
- `workboard_history`는 최신순으로 이력과 최근 충돌 초안 20개를 보여 줍니다. `before`로 이전 이력을 가져옵니다. `workboard_diff`는 두 버전을 비교합니다. 큰 차이는 제한되므로 필요하면 두 버전을 직접 읽으세요. `workboard_restore`는 현재 작업을 지우지 않고 새 버전을 만듭니다. 동일한 내용은 중복 저장하지 않습니다.
- SQLite에는 버전, 직전 버전, 편집 시작 버전, 작성 주체, 시각, 이유, 대상과 원문을 남깁니다. 분기와 코드 리뷰는 Git에서 합니다. 작성자 표시는 감사용 서명이 아닙니다.

## 장기 작업과 실시간 수치

`workboard_publish`로 작업별 채널에 JSON을 기록하고 `window.workboard.watch`로 화면을 갱신합니다. 보드를 보는 동안 약 3초 간격으로 확인하고 값이 바뀐 경우에만 채널 사본을 가져옵니다. HTML 교체 없이 갱신하므로 입력 상태가 유지됩니다.

작업 프로세스나 로그 관찰기가 실제 값을 보내야 합니다. 다른 서버의 작업은 해당 호스트에 연결된 에이전트나 데몬 쪽 관찰기가 대신 기록합니다. 임의의 프로세스나 파일을 자동으로 읽지 않습니다. 첫 발행의 `base`는 0, 이후에는 직전 **채널 버전**입니다. 오래된 쓰기는 거절합니다. `workboard_data`로 최신값 또는 특정 버전을 조회합니다. 작업공간마다 최대 32채널, 샘플당 16 KiB입니다. 샘플도 보존되므로 의미 있는 시점에만 기록하세요.

## Git과 함께 보관하기

데몬의 `~/.local/state/paseo-workboard/workboard.sqlite`에 작업공간별 원본을 저장합니다. 같은 체크아웃을 쓰는 작업공간도 로컬 이력은 별개입니다. 프로젝트로 내보내는 위치는 해당 작업공간 루트입니다. Git은 아래 두 텍스트 파일을 다룹니다.

| 파일 | 내용 |
| --- | --- |
| `.paseo-workboard/board.html` | 검토와 일반 Git diff에 적합한 현재 HTML 원문 |
| `.paseo-workboard/history.jsonl` | 선택한 경우에만 기록하는 과거 HTML 전체와 작성자, 변경 이유, 버전 정보. 최대 32 MiB |

`workboard_project`의 `action: "status"`로 토큰과 버전을 읽은 뒤 `action: "export"` 또는 `"import"`와 함께 `token`, `base`를 전달하세요. 파일 또는 보드가 바뀌면 다시 확인해야 합니다. 기존 이력 파일이 있으면 이력을 함께 내보내야 합니다. 두 파일을 함께 내보내면 각각 임시 파일로 쓴 뒤 교체합니다. 가져올 때 최종 HTML 일치 여부를 검사합니다.

```sh
git status --short
git add -- .paseo-workboard/board.html
# 전체 이력 공개가 의도된 경우에만 history.jsonl도 별도로 추가합니다.
git diff --cached -- .paseo-workboard
```

코드 변경과 함께 검토하고 커밋합니다. 플러그인은 Git 명령을 실행하지 않습니다. 기본 가져오기는 현재 보드에 새 버전을 만듭니다. 새 작업공간에서 `history: true`로 가져오면 비어 있는 로컬 이력 전체를 복원할 수 있습니다. 수동으로 Git에서 HTML만 수정했다면 HTML만 가져오세요. 서로 다른 브랜치의 이력 파일은 자동 병합하지 않습니다. 실시간 데이터와 충돌 초안은 내보내지 않습니다.

## 권한과 개발

프로젝트 파일을 가져오기 전에 HTML과 스크립트를 검토하세요. [HtmlFrame](https://paseo.sh/docs/reference/plugins.md#htmlframe)에서 스크립트가 실행됩니다. 프레임은 현재 작업공간의 모든 실시간 채널을 읽을 수 있습니다. 외부 네트워크 허용 목록과 호스트 쓰기 명령은 제공하지 않습니다. 이력에는 이전 버전에서 삭제한 내용도 남습니다. 비밀 정보는 보드에 기록하지 마세요.

```sh
npm ci --ignore-scripts
npm run build
npm run typecheck
npm test
```

독립된 CLI와 스킬이 필요하면 빌드한 폴더에서 아래처럼 설치합니다. 기존 사용자 파일이 있는지 먼저 확인하세요.

```sh
mkdir -p ~/.local/bin ~/.local/share/paseo-workboard ~/.agents/skills/paseo-workboard
install -m 755 dist/workboard.mjs ~/.local/share/paseo-workboard/workboard.mjs
ln -s ~/.local/share/paseo-workboard/workboard.mjs ~/.local/bin/paseo-workboard
install -m 644 skills/paseo-workboard/SKILL.md ~/.agents/skills/paseo-workboard/SKILL.md
paseo-workboard read
```

CLI는 같은 운영체제 계정으로 실행하며 `PASEO_WORKSPACE_ID`로 보드를 고릅니다. 프로젝트 작업은 `PASEO_AGENT_CWD` 또는 현재 디렉터리를 사용합니다. 서비스와 같은 SQLite를 사용합니다. 자세한 호출법은 [스킬](skills/paseo-workboard/SKILL.md)에 있습니다. CLI와 직접 설치한 스킬은 플러그인을 업데이트할 때 별도 갱신이 필요합니다.

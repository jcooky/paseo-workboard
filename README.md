# Paseo Workboard

**개발본 v0.1.0-r8**. 정식 출시 전 패키지 버전은 `0.1.0`으로 유지합니다. 작업공간에서 반영한 개발 변경은 `r1`, `r2`, `r3` 순으로 표기합니다. HTML을 저장할 때마다 올라가는 문서 번호, 실험별 기록 번호와 채널 버전은 각각 독립적입니다.

하나의 작업공간에서 여러 에이전트와 사람이 HTML 문서를 공동 편집합니다. 목적에 맞는 레이아웃은 에이전트가 결정합니다. 긴 대화 중에 연구 질문이 바뀌면 화면 전체를 교체하거나 기존 화면에서 필요한 부분만 갱신할 수 있습니다.

[예시 HTML](examples/board.html)과 [에이전트 지침](skills/paseo-workboard/SKILL.md)을 참고하세요. [Progress 1.24.1](https://github.com/stevecastaneda/paseo-plugins/tree/2038f6dfabeac1bb7a42f63c6225ad3ed0ab4045/progress)에서 출발한 플러그인입니다. [기존 카드 화면](legacy.md)은 상단의 더보기 메뉴에서 열 수 있습니다. 기존 카드와 채팅은 HTML로 자동 전송하지 않습니다.

## 설치 및 시작

Paseo 앱과 데몬 0.22.3 이상, npm, node:sqlite를 제공하는 Node.js가 필요합니다. Node 24.18에서 시험했습니다. 플러그인은 샌드박스 없이 실행됩니다. 코드를 검토한 뒤 신뢰하는 호스트에만 설치하세요. 설치 때 잠금 파일로 의존성을 준비하고 프레임에 넣을 라이브러리와 CLI를 빌드합니다.

[GitHub 저장소](https://github.com/jcooky/paseo-workboard) 루트에 `paseo-plugin.json`이 있습니다. 처음 설치할 때는 아래 명령을 실행하세요.

```sh
paseo plugin install github:jcooky/paseo-workboard
paseo plugin ls paseo-workboard
```

이 주소로 설치한 뒤에는 `paseo plugin update paseo-workboard`로 업데이트합니다.

<details>
<summary>기존 하위 경로 <code>:workboard</code>로 설치했다면</summary>

[기존 포크와 커밋](https://github.com/jcooky/paseo-plugins/tree/e06d0ca66b7a9d3bb03d76e233137c94d95490ec/workboard)은 `jcooky/paseo-plugins`에 보존했습니다. 새 저장소에는 Workboard에 해당하는 변경만 옮겨 과거 커밋의 해시가 달라졌습니다.

Paseo 0.22.3에서 `update`는 기존 설치 경로를 유지합니다. 설치 출처를 바꾸려면 플러그인을 한 번 제거하고 다시 설치하세요. 제거 시 플러그인 설정이 삭제될 수 있으므로 먼저 설정을 확인하고 SQLite 이력도 백업하세요. 같은 데몬 계정과 상태 디렉터리를 사용하면 새 설치가 기존 이력을 읽습니다.

```sh
paseo plugin remove paseo-workboard
paseo plugin install github:jcooky/paseo-workboard
paseo plugin ls paseo-workboard
```

</details>

## 열기

- Command Center(⌘K 또는 Ctrl+K)에서 **Open Workboard**를 실행하면 오른쪽 Explorer에 열립니다.
- **Settings → Sidebar → Sidebar view → Workboard**를 고르거나 **Toggle Workboard sidebar**를 실행해 왼쪽 목록을 전환합니다.
- 에이전트 도구가 허용된 세션에는 열릴 때 `workboard_*` 도구가 붙습니다. `workboard_read`에서 `guide: true`로 지침을 읽을 수 있습니다.
- 상단의 **더보기(…) → 편집 영역**에서 ID별 요청을 복사해 담당자에게 전달하거나 영역의 내부 HTML을 편집합니다. **HTML 편집**은 전체 문서를 다룹니다. **수정 이력**에서 버전 간 차이와 충돌 초안을 봅니다. **프로젝트 파일**에서 Git에 포함할 파일을 명시적으로 가져오거나 내보냅니다.

## 첫 화면과 자동 기록

첫 화면은 Paseo의 `HtmlFrame`으로 표시합니다. 에이전트가 저장한 HTML이 있으면 그대로 엽니다. 저장된 문서가 없으면 최근 작업, 할 일과 실험을 짧게 정리한 자동 요약을 엽니다. 사용자 문서가 있는 작업공간에서도 **더보기(…) → 자동 요약**으로 확인할 수 있습니다. 자동 요약은 사용자 문서와 분리되어 있으며 문서 번호를 올리지 않습니다.

**저장된 HTML이 있어도 작업 상태는 자동으로 바뀝니다.** 열려 있는 보드는 Paseo가 보내는 에이전트 상태와 타임라인을 구독합니다. 현재 작업, 명령 실행, 승인 대기, 오류와 중단을 구분합니다. **진행 줄**을 누르면 여러 대화의 현재 단계와 할 일을 함께 볼 수 있습니다. 데스크톱은 모달, 좁은 기기는 하단 시트를 사용합니다. 한 줄의 상태 표시는 HTML 바깥에 있어서 보드를 다시 불러오거나 문서 이력을 추가하지 않습니다.

**자세히**를 누르면 큰 작업공간 탭이 열립니다. 돋보기, 플라스크, 더보기의 수정 이력도 이 탭을 재사용합니다. 왼쪽 화살표로 이전 화면에 돌아옵니다. 탭을 열 수 없는 환경에서는 같은 영역에서 페이지를 전환합니다. 사이드바에는 진행 상황과 가장 중요한 결과를 남기고, 이전 결정과 긴 목록은 상세 화면으로 옮길 수 있습니다.

같은 HTML에서 아래처럼 두 화면의 구성을 나눌 수 있습니다. 별도 규칙이 없는 기존 문서는 두 곳에 동일하게 표시됩니다. 각 화면의 스크롤과 스크립트 상태는 독립적이고 관측 데이터는 공유합니다. 숨긴 내용도 HTML에 포함되므로 비밀 정보를 넣지 마세요.

```html
<style id="views">
  html[data-workboard-view="summary"] .evidence { display: none }
  html[data-workboard-view="detail"] .brief-only { display: none }
</style>
<section id="result">핵심 결과</section>
<section id="evidence" class="evidence">실험 조건과 지난 결정</section>
```

[Progress의 시작 지침](https://github.com/stevecastaneda/paseo-plugins/blob/b8b2fb40fc928e03e8554effd120e9cab4d1eb06/progress/server/tool.ts#L218-L237)을 참고해 대화형 에이전트에 시작, 단계 변경, 대기와 종료 시점을 안내합니다. 아래처럼 `workboard_progress`로 한 줄을 보냅니다.

```json
{"phase":"step","text":"브라우저에서 자동 갱신 확인","done":2,"total":3}
```

- `phase`는 `start`, `step`, `blocked`, `finish` 중 하나입니다. 140자 이내로 작성합니다. 완료 수와 전체 수는 실제로 셀 수 있을 때만 함께 적습니다. 본인 대화의 최근 한 줄만 로컬 SQLite에 보관하므로 `base`가 필요 없습니다. CLI로는 `paseo-workboard progress`에 같은 JSON을 전달합니다.
- 구체적인 단계 문구는 에이전트가 보내야 합니다. 도구를 쓰지 않아도 Paseo의 상태와 현재 요청 이후 할 일은 표시됩니다. 작업 중인 에이전트가 없으면 가장 최근 대화의 결과나 마지막 기록을 표시하고, 표시할 기록이 없으면 줄을 숨깁니다. 응답 종료만으로 작업 성공을 추정하지 않습니다.
- 에이전트의 진행 문구와 관측 채널은 보기가 열려 있는 동안 3초마다 확인합니다. 새 질문에는 이전 문구와 할 일 수를 이어 쓰지 않습니다. 장기 작업의 수치와 시계열은 계속 `workboard_publish`를 사용합니다.

현재 요청의 할 일이나 직접 보고한 수치에서 완료율을 계산합니다. 확인할 수 있는 전체 수가 없으면 백분율을 생략합니다. 기본 요약에서는 진행 중인 실험을 우선해 하나만 보여 줍니다. 자세히 보기에서는 추가로 최근 실험을 최대 세 개 표시합니다. 할 일과 실행 중인 실험이 없으면 최근 대화의 첫 문장 일부를 보여 줍니다. 별도의 모델을 호출하지 않습니다.

- **돋보기**를 누르면 현재 작업공간에 표시되는 에이전트들의 질문과 답변을 최신순으로 모읍니다. 처음 열면 이전 페이지까지 읽고, 열려 있는 동안 새 메시지를 구독합니다. 닫았다가 열면 Paseo에 남은 이력을 다시 읽습니다. 키워드로 검색한 뒤 결과를 누르면 원본 대화 탭을 엽니다. 목록은 40개씩 표시합니다.
- **플라스크**를 누르면 주제별 목록과 학습, 추론, 테스트 필터를 제공합니다. 실험 옆의 시계 아이콘으로 상태와 결과가 바뀐 이력을 봅니다. 기본으로 접어 둔 관련 대화는 키워드로 찾으므로 계획과 예시도 들어갑니다. 대화에 나온 수치만으로 실행 여부나 성공을 판정하지 않습니다.
- **더보기(…)**에서 HTML과 편집 영역, 수정 이력, 프로젝트 파일, 기존 카드를 엽니다. 에이전트는 별도 요청이 없어도 긴 작업의 주요 결정, 연구 주제 변경과 인계를 반영하도록 안내받습니다. 무관한 변경과 대화 원문 복사를 피합니다.

대화 기록은 화면에서 직접 구성합니다. 비공개 추론, 도구 출력과 이미지 본문은 목록에서 제외합니다. 백그라운드 에이전트, 보관된 대화, Paseo가 제공하지 않는 과거 기록은 대상에서 빠집니다. 자동으로 읽은 메시지는 SQLite와 Git 파일, 사용자 HTML 프레임에 전달하지 않습니다.

### 실험 기록

도구와 지시사항을 지원하는 대화에서는 실제 실험의 시작과 종료를 에이전트가 기록하도록 안내합니다. 작업 자체에서 CLI를 호출해도 됩니다. `workboard_experiments {}`로 실험 목록을 읽은 뒤 `workboard_experiment`에 다음과 같이 전달합니다.

```json
{"id":"baseline-01","topic":"Baseline","stage":"train","status":"running","title":"학습 1차","note":"첫 체크포인트 생성","base":0}
```

처음에는 `base`에 0을 쓰고 이후에는 해당 실행의 `runs[0].version`을 씁니다. 다른 에이전트가 먼저 기록하면 최신 상태를 읽어 합칩니다. `workboard_experiments {"id":"baseline-01"}`로 개별 이력을 확인합니다. 한 번에 최대 50개를 반환하며 `more`가 참이면 마지막 항목의 `seq`를 `before`로 전달합니다. 에이전트가 도구를 쓰지 않은 과거 실험은 관련 대화에서 찾을 수 있습니다.

### 실험에서 원본 대화 탭 열기

실험 목록, HTML 보드, 자동 요약에서 연결된 실험을 누르면 Paseo의 원본 대화 탭을 엽니다. 연결이 없거나 대화를 찾을 수 없으면 실험 기록을 엽니다. 플라스크 목록의 시계 아이콘을 누르면 실험 이력, 시작 질문 시각과 연결 변경 메뉴가 표시됩니다.

**데스크톱과 웹에서 시작 질문 찾기**. 실험이나 대화 검색 결과를 누르면 원본 대화에서 해당 질문으로 이동을 시도합니다. 설정 → 채팅 → 세부 수준 → 채팅 개요를 켜고 대화 본문의 너비를 918px 이상으로 확보하세요. Workboard 아래쪽에는 선택한 질문의 순번이나 자동 이동이 어려운 이유를 잠시 표시합니다.

[Paseo 0.22.3의 공식 탐색 API](https://github.com/getpaseo/paseo/blob/v0.22.3/packages/app/src/plugins/sidebar-view/index.tsx#L185-L198)는 탭까지만 지정할 수 있습니다. `r5`의 [웹 연동](client/web.ts)은 실험적인 기능입니다. 대화 하단의 높이 0인 플러그인 요소로 호스트와 에이전트가 일치하는 대화창을 확인합니다. [채팅 개요](https://github.com/getpaseo/paseo/blob/v0.22.3/packages/app/src/agent-stream/chat-outline/rail.web.tsx)에서 질문의 순번이 아닌 저장된 타임라인 위치와 일치하는 항목을 선택합니다. 25개 이상이면 구간 목록을 열고 해당 질문을 선택합니다. Paseo 화면의 요소 식별자와 구조가 바뀌면 이 동작이 중단될 수 있습니다.

- 개요가 숨겨진 웹 화면에서는 해당 질문이 본문에 이미 렌더링되어 있고 메시지 ID가 일치할 때만 스크롤합니다. 모바일 네이티브 앱에서는 대화 탭을 엽니다.
- 같은 대화가 여러 곳에 표시되거나 질문 위치를 검증할 수 없으면 임의의 위치로 이동하지 않습니다. 채팅 개요를 직접 사용하거나 실험 기록에서 연결을 확인하세요.

사용자가 작성한 HTML에는 실험 ID만 넣습니다. 아래 두 형태 모두 클릭과 키보드로 동작합니다.

```html
<button data-workboard-experiment="baseline-01">검증 결과</button>
<div data-workboard-experiment="baseline-01" role="button" tabindex="0">검증 결과</div>
```

표시 중인 에이전트가 `workboard_experiment`로 처음 기록할 때 현재 턴의 마지막 사용자 질문을 연결합니다. 질문 위치는 로컬 SQLite에 저장하고 대화 내용은 보드 HTML에 전달하지 않습니다. 후속 결과를 다른 에이전트가 추가해도 연결은 유지됩니다. CLI로 만든 기록, 이전 실험, 질문을 찾지 못한 실험은 **시작 질문 연결**에서 직접 선택합니다. 대화가 이어져 다른 질문이 연결되었다면 **시작 질문 변경**을 누르세요. 연결을 바꿀 때는 실험과 독립된 `linkVersion`으로 동시 수정을 검사합니다.

## 공동 편집

`workboard_read`로 기준 버전과 ID를 읽고 `workboard_write`에 전체 HTML과 `base`, `reason`을 전달합니다. 빈 보드의 버전은 0입니다. 자체 HTML과 인라인 CSS, JS를 256 KiB 이내로 작성하세요. 테마 변수, React 19, Tailwind 4 사용법은 [스킬](skills/paseo-workboard/SKILL.md)에 있습니다. 외부 네트워크 없이 실행되며 React와 Tailwind는 선택 사항입니다.

```html
<main>
  <section id="research">문헌 정리</section>
  <section id="experiment">실험 현황</section>
</main>
```

두 에이전트가 문서 #1에서 출발할 때 A가 `research`를 저장해 문서 #2를 만들어도 B는 아래 요청으로 독립된 `experiment`를 고칠 수 있습니다.

```json
{"base":1,"target":"experiment","reason":"실험 조건 기록","html":"<p>같은 데이터 분할로 3회 반복</p>"}
```

ID는 공유 편집 위치를 뜻합니다. 어느 에이전트든 다른 영역을 도울 수 있습니다. `<style id="plot-css">`, `<section id="plot">`, `<script id="plot-js">`를 함께 바꿀 때는 `workboard_patch_many`로 최대 16개의 서로 겹치지 않는 요소를 묶어 한 번에 저장합니다.

```json
{
  "base": 4,
  "reason": "실험 결과와 표시 방식 갱신",
  "changes": [
    {"target":"plot","html":"<output>대기</output>"},
    {"target":"plot-css","html":"#plot output{color:var(--paseo-accent)}"},
    {"target":"plot-js","html":"document.querySelector('#plot output').textContent='준비 완료'"}
  ]
}
```

대상 하나라도 충돌하면 요청 전체를 초안으로 보존합니다. 중복 대상과 부모, 자식을 함께 지정한 요청은 잘못된 입력으로 거절합니다. ID가 없는 태그는 먼저 최신 원문 전체를 읽고 ID를 추가합니다. 다른 ID에 있는 CSS 선택자, JS의 전역 변수나 DOM 참조가 서로 영향을 주는 경우까지 자동 판정하지는 않습니다. 선택자 범위를 좁히고 병합 후 동작을 확인하세요.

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

코드 변경과 함께 검토하고 커밋합니다. 플러그인은 Git 명령을 실행하지 않습니다. 기본 가져오기는 현재 보드에 새 버전을 만듭니다. 새 작업공간에서 `history: true`로 가져오면 비어 있는 로컬 이력 전체를 복원할 수 있습니다. 수동으로 Git에서 HTML만 수정했다면 HTML만 가져오세요. 서로 다른 브랜치의 이력 파일은 자동 병합하지 않습니다. 흐름과 실험 기록, 실시간 데이터와 충돌 초안은 내보내지 않습니다. HTML에 직접 작성한 내용은 내보내기에 포함됩니다.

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

# 0.1 보관 문서

이 문서는 이전 카드 화면의 사용법입니다. 현재 버전은 [설치 및 저장 방식](README.md)을 확인하세요.

# Paseo Workboard

Paseo에서 작업공간별로 대화, 리서치 카드, 체크리스트와 메모를 함께 보는 플러그인입니다. [Progress 1.24.1](https://github.com/stevecastaneda/paseo-plugins/tree/2038f6dfabeac1bb7a42f63c6225ad3ed0ab4045/progress)의 진행률 계산과 막대 표시를 가져와 독립 플러그인으로 구성했습니다. 원래 Progress는 이 저장소의 [progress](../progress/)에 그대로 있습니다.

<img src="example.png" width="320" alt="예시 대화 두 개, 검토 중인 자료, 할 일과 에이전트 계획을 담은 보드">

위 화면은 예시 데이터를 넣어 브라우저에서 확인한 모습입니다.

## 설치하고 열기

Paseo 데몬과 앱 0.22.3 이상이 필요합니다. 플러그인은 샌드박스 없이 실행되므로 신뢰할 수 있는 코드를 검토한 뒤 설치하세요. 이 플러그인은 클라이언트 전용입니다.

```sh
paseo plugin install git:jcooky/paseo-workboard:workboard
paseo plugin ls paseo-workboard
```

- **오른쪽 Explorer**에서 보려면 작업공간을 열고 Command Center(⌘K 또는 Ctrl+K)에서 **Open Workboard**를 선택하세요. 왼쪽 기본 목록이 유지됩니다.
- **왼쪽 사이드바**에서 보려면 **Settings → Sidebar → Sidebar view → Workboard**를 선택하세요. **Toggle Workboard sidebar** 명령으로 기본 보기와 전환할 수도 있습니다. 설치만으로 현재 보기가 바뀌지 않습니다.
- 위쪽 작업공간 이름을 누르면 다른 작업공간을 찾을 수 있습니다. 오른쪽 패널에서는 현재 작업공간을 따릅니다.

## 사용법

1. **대화 이력**에서 제목을 누르면 Paseo의 채팅 화면에서 이전 메시지를 읽을 수 있습니다. 대화가 네 개 이상이면 제목과 제공자를 검색할 수 있습니다. 대화 옆 북마크로 리서치 카드를 만들면 원본 대화로 다시 갈 수 있습니다.
2. **리서치 보드**에서 +를 눌러 제목과 메모, 참고 링크를 추가하세요. 카드 오른쪽 단계를 누르면 수집 → 검토 중 → 정리 완료 → 수집 순서로 바뀝니다. 목록 위의 단계별 개수를 눌러 필터를 켜거나 끕니다.
3. **할 일**에서 체크박스를 누르면 항목 수 기준으로 완료율을 계산합니다. **에이전트 계획**에는 선택한 대화의 최근 타임라인 한 페이지(최대 200행)에 있는 마지막 `todo` 목록과 이후 업데이트가 표시됩니다. 목록을 올리지 않는 에이전트는 비어 있을 수 있습니다. 왼쪽은 현재 대화, 오른쪽 패널은 최근 활동한 대화를 먼저 보여 줍니다. 계획에서 직접 대화를 바꿀 수 있습니다.
4. **보드 구성**(오른쪽 위 조절 아이콘)에서 이름을 바꾸고, 순서를 옮기고, 섹션을 숨기거나 추가하세요. 리서치 보드, 할 일, 메모는 여러 개 만들 수 있습니다. 빈 사용자 섹션은 삭제할 수 있습니다. 섹션 제목을 누르면 일시적으로 접힙니다. 카드와 할 일의 제목을 눌러 편집하거나 삭제합니다.

## 데이터와 권한

대화 목록은 현재 작업공간의 Paseo가 제공하는 활성 대화로 한정하며 백그라운드 작업을 제외합니다. 채팅 본문은 Paseo의 `AgentChat`이 처리합니다. 대화 카드는 사용자가 저장한 제목과 대화 ID를 보관합니다. 보관 처리 등으로 대화가 목록에서 사라지면 카드에서 다시 열 수 없습니다.

카드와 구성은 작업공간 메타데이터에 저장됩니다. 같은 작업공간을 볼 수 있는 사용자와 도구도 읽을 수 있으므로 비밀 정보는 적지 마세요. 항목마다 다른 키를 사용하고, 삭제는 해당 키에만 적용합니다. 같은 항목을 동시에 쓰면 마지막 변경이 남을 수 있습니다. 플러그인을 제거해도 작업공간 메타데이터는 남습니다.

별도의 데몬 코드, 설치 빌드 명령, 외부 분석 서버, 파일 접근, 프롬프트 변경은 없습니다. 링크는 사용자가 누를 때 Paseo에서 엽니다. 원본 Progress의 JSONL, CLI, `progress_*` 도구와 자동 동기화하지 않습니다. 두 플러그인을 함께 사용할 수 있습니다.

## 에이전트가 카드 추가하기

Paseo의 `update_workspace` 도구에 아래처럼 `metadata` 패치를 전달합니다. 매 항목에 고유한 키를 쓰세요. 기존 항목을 수정할 때는 `inspect_workspace`로 읽고 그 키의 값을 통째로 보내세요. 카드마다 `section`과 `title`이 필수입니다.

```json
{
  "metadata": {
    "paseo-workboard.item.paper-01": {
      "section": "research",
      "title": "실험 조건 확인",
      "stage": "active",
      "body": "비교 대상이 같은 데이터 분할을 쓰는지 확인한다."
    },
    "paseo-workboard.item.check-01": {
      "section": "todo",
      "title": "결과 표 작성",
      "stage": "inbox"
    }
  }
}
```

기본 입력 섹션 ID는 `research`, `todo`, `note`입니다. 사용자 섹션의 ID는 `paseo-workboard.layout`에서 확인합니다. 단계는 `inbox`, `active`, `done`입니다. 제목은 180자, 본문은 4,000자, `url`은 HTTP(S) 2,000자까지입니다. 같은 작업공간의 `agentId`를 지정할 수 있습니다.

## 개발

Node.js 22.18 이상에서 이 폴더를 기준으로 실행합니다. 설치된 플러그인의 내부 파일을 직접 편집하면 업데이트 때 변경이 사라질 수 있습니다.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

[Sidebar views](https://paseo.sh/docs/plugins/sidebar-views.md)와 [Plugin API](https://paseo.sh/docs/reference/plugins.md)를 참고하세요. 원본 코드의 저작권과 MIT 사용 조건은 [LICENSE](LICENSE)에 있습니다.

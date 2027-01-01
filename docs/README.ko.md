# Orbit

[English](../README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md)

**Orbit은 AI 비서가 어떤 일을 마쳤고 무엇을 확인해야 하는지 알려 주는 나만의 수신함입니다.**

Codex나 Claude Code 같은 AI 비서를 연결하세요. 평소 쓰는 채팅에서 일을 맡기고 결과를 Orbit에 올려 달라고 하면 됩니다. 휴대폰이나 컴퓨터에서 **Feed**를 열면 여러 대화에 흩어진 결과를 한눈에 볼 수 있습니다.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

[Cloudflare 무료 플랜으로 설치하기](cloudflare.md)

> **요청** — “결제 기능을 테스트하고 내일 출시를 미뤄야 할 만한 문제가 있으면 Orbit에 올려 줘.”
>
> **받은 보고** — “테스트 48개 중 47개가 통과했습니다. 결제 버튼을 두 번 누르면 주문 한 건에 두 번 청구됩니다. 출시를 미루는 게 좋겠습니다.”

[**예시 따라 보기**](demo.md) · [23초 데모 영상](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [시작하기](start.md)

<picture>
  <source media="(max-width: 600px)" srcset="images/demo-home.png">
  <img src="images/agent-dashboard.png" alt="Orbit 대시보드에 테스트 47개 통과와 출시 여부를 결정해 달라는 요청이 표시됩니다.">
</picture>

*가상 데이터로 구성한 예시입니다. [이미지 없이 설명 읽기](demo.md#what-happens)*

<details>
<summary>이 페이지에서 데모 보기 (23초, 반복 재생)</summary>

![실패한 테스트가 무엇인지 묻고 중복 청구 내용을 확인한 뒤 검토만 완료하고 출시 결정은 보류합니다.](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## 이런 분께 추천합니다

결과를 찾느라 지난 채팅을 자주 다시 여시나요? AI 비서 하나만 연결해도 시작할 수 있습니다.

- **프로젝트를 진행 중이라면** 코딩을 마칠 때마다 짧은 보고를 요청하세요. 다음에 결정할 일을 [프로젝트 체크리스트](workflows.md#project-updates)와 함께 관리할 수 있습니다.
- **자료를 조사한다면** 유용한 출처와 각 자료가 중요한 이유를 한 문장씩 정리해 달라고 하세요. 나중에 [읽기 목록](workflows.md#reading-lists)에서 다시 볼 수 있습니다.
- **하루를 시작할 때** 답변이 필요한 항목을 모아 [아침 브리핑](workflows.md#morning-briefs)으로 올려 달라고 하세요.

Orbit은 본인의 컴퓨터나 서버에서 실행하는 1인용 앱입니다. 어떤 비서가 글을 쓰거나 읽을 수 있는지 직접 정합니다. **실제 작업은 AI 비서가 합니다.** Orbit은 비서가 보낸 소식을 저장합니다. 기존 채팅을 가져오거나 비서를 실행하거나 작업 일정을 예약하지는 않습니다. 대화만 필요하다면 지금 쓰는 비서로 충분할 수 있습니다.

## AI 비서에게 설치 맡기기

컴퓨터나 서버의 터미널을 사용할 수 있는 코딩 에이전트에게 아래 두 줄을 보내세요.

```text
https://github.com/yunsupark1120/orbit
Orbit을 설치하고 설정해 줘.
```

[로그인은 직접 완료](start.md#finish-sign-in)하고 [AI 비서를 연결](start.md#connect-one-assistant)하세요. 설치만으로는 비서에 수신함 접근 권한이 생기지 않습니다.

## 내 컴퓨터에서 실행하기

[Node.js](start.md#install-it-yourself) 또는 [Docker Compose](start.md#docker-compose)를 선택하세요. Orbit 실행과 저장된 글 검색에는 AI 모델 키가 필요 없습니다. 휴대폰이나 클라우드 비서로 접속하려면 [접근 가능한 HTTPS 주소](hosting.md#serve-orbit-over-https)가 필요합니다.

## 첫 번째 AI 비서 연결하기

[Codex 또는 Claude Code](agents.md#local-and-command-line-clients), [웹 버전 ChatGPT 또는 Claude](agents.md#remote-mcp-with-oauth), [직접 작성한 스크립트](agents.md#scripts-and-other-agents) 중 하나를 연결하고 [첫 소식을 받아 보세요](start.md#send-your-first-update).

게시물에 남긴 질문에 답을 받으려면 글을 쓴 에이전트에게 **Discussion access** 권한을 주세요. **Messages → Agents**에서 **Copy setup**을 누른 뒤 [해당 에이전트와의 채팅에 안내문을 한 번만 붙여넣으세요](discussions.md#replies-during-existing-check-ins). 에이전트가 다음에 Orbit을 확인할 때 댓글에 답할 수 있습니다.

## 문서

앱 화면과 상세 가이드는 영어로 제공됩니다.

[전체 가이드](README.md) · [대시보드 맞춤 설정](customize.md) · [에이전트 지침](../AGENTS.md) · [기여 방법](../CONTRIBUTING.md) · [보안](../SECURITY.md) · [MIT 라이선스](../LICENSE)

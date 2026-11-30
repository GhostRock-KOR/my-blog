# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요

마크다운 파일을 읽어 정적 블로그 웹사이트로 변환하는 프로젝트다. 디자인은 깔끔하고 읽기 좋아야 하며, 다크 모드와 모바일 화면을 지원한다.

## 기술 제약

- 브라우저 코드는 순수 HTML, CSS, JavaScript로만 작성한다.
- React, Vue, Next.js, Astro, Tailwind 같은 프레임워크와 TypeScript, 번들러, CSS 전처리기를 쓰지 않는다.
- 빌드 스크립트는 Node.js 내장 모듈만 사용한다. 마크다운 파서도 직접 구현하며, npm 의존성을 추가하지 않는다.
- 새 의존성이 꼭 필요해 보이면 추가하기 전에 사용자에게 먼저 묻는다.

## 명령어

```bash
node scripts/build.js                  # content/를 읽어 dist/ 생성
node scripts/serve.js                  # dist/를 127.0.0.1:4000에서 미리보기 (포트 변경: PORT=8080)
node scripts/update-stocks.js          # 매일주식(일반) 글 생성(같은 날이면 갱신) 후 다시 빌드
node --test                            # 전체 테스트 실행
node --test tests/markdown.test.js     # 단일 테스트 파일 실행
node --test --test-name-pattern="표"   # 이름이 일치하는 테스트만 실행
```

## 아키텍처

빌드 흐름은 한 방향이다.

```text
content/posts/*.md → 프론트매터 분리 → 마크다운을 HTML로 변환 → templates/에 삽입 → dist/
                                                              static/ 복사 ↗
```

- `content/posts/`: 글 원본. 파일명(확장자 제외)이 글의 URL 슬러그가 된다.
- `scripts/lib/`: 파서와 페이지 생성 로직. 파일 시스템에 접근하지 않는 순수 함수로 유지해 테스트하기 쉽게 한다.
- `scripts/build.js`: 파일 읽기와 쓰기를 맡고 `scripts/lib/`를 조합한다.
- `templates/`: 페이지 HTML 템플릿.
- `static/`: CSS, 브라우저용 JS, 이미지. `dist/`로 그대로 복사한다.
- `dist/`: 생성 결과물. 직접 수정하지 않으며 빌드할 때마다 새로 만든다.

생성 URL은 목록 `/`, 글 `/posts/<slug>/`이다.

- **상대 경로:** 하위 경로 배포를 위해 내부 링크와 에셋은 페이지 깊이에 맞는 상대 경로로 만든다. 글 본문에서 `static/images/`의 이미지는 `../../images/파일명`으로 참조한다.
- **404 페이지:** 어떤 깊이의 URL에서도 열리므로 CSS와 JS를 문서에 인라인한다. 홈 링크는 `site.config.js`의 `basePath`를 쓰므로, 하위 경로에 배포할 때 이 값을 바꿔야 한다.
- **템플릿:** `{{key}}`는 이스케이프하고 `{{{key}}}`는 그대로 삽입한다. 사용자 입력에는 `{{key}}`를 쓴다.
- **빌드 안전성:** 임시 폴더에 전부 생성한 뒤 `dist/`와 교체하므로, 빌드가 실패해도 기존 결과물은 유지된다.

### 배포

- `main`에 푸시하면 `.github/workflows/deploy.yml`이 테스트·빌드 후 GitHub Pages(`https://ghostrock-kor.github.io/my-blog/`)에 배포한다.
- `.github/workflows/daily-stocks.yml`이 매일 07:00(KST, cron `0 22 * * *` UTC)에 매일주식(일반) 글을 만들어 커밋하고 `deploy.yml`을 실행한다. Actions 탭에서 수동 실행도 된다. 봇이 `main`에 커밋하므로 로컬 작업 전에 `git pull`한다.
- 하위 경로 배포라서 `site.config.js`의 `basePath`는 `/my-blog/`다. 저장소 이름이나 배포 경로가 바뀌면 함께 바꾼다. 로컬 미리보기에서는 404 페이지의 홈 링크만 이 경로 때문에 맞지 않는다.

### 매일주식 자동 업데이트

- Yahoo Finance 일봉과 Google 뉴스 RSS로 글을 만든다. 제목은 `매일주식(일반) M월 D일`, 파일은 `매일주식-일반-YYYY-MM-DD.md`(한국 시간 기준)다. 하루에 글 하나이며, 같은 날 다시 실행하면 그날 글을 덮어쓴다.
- 파싱과 글 생성은 `scripts/lib/stocks.js`(순수 함수), 네트워크·저장·빌드는 `scripts/update-stocks.js`가 맡는다.
- 헤더의 '업데이트' 버튼은 `serve.js`의 `/api/update`(POST)로 백그라운드 작업을 시작하고 GET으로 상태를 확인한다. 빌드가 겹치지 않게 한 번에 한 작업만 실행한다. 이 API는 로컬 미리보기 서버에만 있으므로 정적 호스팅에서는 버튼이 숨겨진다.
- API는 `X-Blog-Update: 1` 헤더, 로컬 Host, 같은 Origin을 모두 확인해 다른 사이트의 호출을 막는다.
- 뉴스 제목은 외부 입력이므로 `escapeMarkdown`으로 마크다운 문법을 무력화해서 넣는다.

### 글 형식

```markdown
---
title: 글 제목
date: 2026-11-24
description: 목록과 메타 태그에 쓰는 요약
tags: [태그1, 태그2]
draft: false
---

본문
```

`title`과 `date`는 필수이며, 누락되면 어떤 파일이 문제인지 표시하고 빌드를 실패시킨다. `draft: true`인 글은 결과물에서 제외한다. 목록은 `date` 내림차순으로 정렬한다.

### 마크다운 변환 범위

제목, 문단, 강조, 링크, 이미지, 목록, 인용, 인라인 코드, 코드 블록, 표, 구분선을 지원한다. 코드 블록과 인라인 코드 안의 내용은 다른 문법으로 해석하지 않고 HTML 이스케이프한다. 본문의 원문 HTML도 이스케이프하며, 링크와 이미지는 `http`, `https`, `mailto`, 상대 경로만 허용한다.

## 디자인 규칙

- **색상:** 모든 색은 `:root`의 CSS 변수로 정의하고, 컴포넌트에 색상값을 직접 쓰지 않는다.
- **다크 모드:** 저장된 사용자 선택(`localStorage`)을 우선하고, 없으면 `prefers-color-scheme`을 따른다. 테마는 `<html data-theme>`로 적용한다.
- **깜빡임 방지:** 테마 초기화 스크립트는 `<head>`에 인라인으로 넣어 첫 페인트 전에 실행한다.
- **반응형:** 모바일 우선으로 작성하고 `min-width` 미디어 쿼리로 확장한다. 320px 너비에서도 페이지 가로 스크롤이 없어야 한다.
- **넘침 처리:** 코드 블록과 표는 페이지가 아니라 해당 요소 안에서 가로 스크롤한다.
- **가독성:** 본문 폭은 약 70ch, 줄 간격은 1.7 이상으로 한다. 한글 줄바꿈을 위해 본문에 `word-break: keep-all`과 `overflow-wrap: break-word`를 적용한다.
- **점진적 향상:** JavaScript 없이도 글을 읽을 수 있어야 한다. 브라우저 JS는 테마 전환 같은 부가 기능에만 쓴다.

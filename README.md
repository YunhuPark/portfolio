# PARK YUNHU — AI Engineer Portfolio

AI 모델과 LLM을 검증·보안·배포 가능한 시스템으로 구현하는 AI Engineer 박윤후의 포트폴리오.

## 라이브 사이트

[park-yunhu-portfolio.vercel.app](https://park-yunhu-portfolio.vercel.app/)

홈은 박윤후의 자기소개로 시작하고, 아래 대표 프로젝트 카드에서 각 사례의 목표·기여·판단·검증 내용을 확인할 수 있습니다.

## 대표 프로젝트

| 순위 | 프로젝트 | 주제 | 상세 페이지 |
|---:|---|---|---|
| 01 | 여행더치 | 메모와 영수증을 AI로 읽어 정산하는 해외여행 앱 | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/travel-dutch/) · [Google Play](https://play.google.com/store/apps/details?id=com.yunhu.traveldutch) |
| 02 | 회부심 | 횟값과 주차비를 더한 예상 총액을 보여주는 부산 횟집 서비스 | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/hoebusim/) |
| 03 | Topic AI | 주제 기반 지식 탐색과 RAG | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/topic-ai/) |
| 04 | DevOrch | 위험 분석·검토·테스트·사람 승인을 거치는 에이전트 변경 통제 | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/devorch/) |
| 05 | Tactile UI | AI 코딩 에이전트를 위한 모바일 모션·햅틱·제스처 UX | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/tactile-ui/) |

## 구현

- 정적 HTML / CSS / Vanilla JavaScript
- 히어로의 3D 아바타: 3D 라이브러리 없이 WebGL2로 렌더링, 얼굴·머리는 SDF로 빚고 손·재킷은 [MakeHuman](http://www.makehumancommunity.org/) CC0 인체 모델에서 만듦, 커서와 터치를 따라가는 고개·시선, 음악에 맞춘 몸 흔들기
- 오프닝: 아바타의 눈 속으로 들어가 프로젝트 화면 사이를 지나 노트북 화면으로 빠져나옴 (약 7초, 새로 열거나 새로고침할 때마다, 스크롤·클릭·키보드로 건너뜀)
- 아바타 뒤의 입체 이름: three.js로 렌더링, 커서를 따라 글자가 고개를 돌리고 조명이 움직임. 3D를 쓸 수 없으면 CSS 글자로 표시
- 스크롤하면 아바타의 노트북 화면 속으로 들어가 자기소개로 이어지는 전환 (화면 속 내용은 실제 HTML)
- 대표 프로젝트를 빔프로젝터로 상영하는 스크롤 섹션: 비추는 이미지의 색이 빛줄기에 그대로 섞임
- 반쪽 하트: 손님이 하트를 반쪽 그리면 입자로 된 아바타가 나머지를 채우고, 하트가 열리며 대표 프로젝트로 들어감. 그리지 않고 스크롤만 해도 진행됨
- GSAP / ScrollTrigger 기반 스크롤 애니메이션과 Lenis 스무스 스크롤
- Vercel 정적 호스팅, 별도 빌드 단계 없음

## 저장소 구조

```text
index.html                 홈·자기소개·프로젝트 목록
styles.css                 공용 홈 스타일
src/main.js                스크롤 및 카드 프리뷰 인터랙션
assets/fonts/              첫 화면 이름 글자 (Anton, SIL OFL, 필요한 글자만 추출)
src/avatar.js              3D 아바타 렌더링·움직임 (맨 위 MOTION에서 속도 조절)
src/avatar-look.js         아바타의 색과 셰이더 (첫 화면과 반쪽 하트가 함께 씀)
src/avatar-shape.js        3D 아바타의 얼굴·머리·목깃·노트북 형태 (고친 뒤 scripts/build-avatar.mjs 실행)
src/avatar-parts.js       아바타 형태 파일 읽기 (웹 워커에서 실행)
assets/media/avatar-head.bin  위 형태를 미리 계산해 둔 파일
assets/media/avatar-points.bin  입자가 놓일 자리 (scripts/build-avatar-points.mjs)
assets/media/avatar-body.bin  3D 아바타의 손·재킷·니트 형태
src/opening.js             눈 속으로 들어가는 오프닝 (맨 위 T에서 구간별 길이 조절)
src/backdrop.js            아바타 뒤의 입체 이름
src/gl.js                 화면을 멈추지 않고 셰이더를 준비하는 도우미
src/vendor/three.js        three.js에서 쓰는 것만 묶은 파일 (직접 고치지 않음)
src/music.js               아바타가 듣는 로파이 비트 (음원 파일 없이 Web Audio 연주, 기본 꺼짐)
src/heart-curve.js         하트 선 (반쪽 하트와 연락 화면이 함께 씀)
src/ending.js              마지막 연락 화면: 이메일에 마우스를 올리면 나머지 반쪽이 채워짐
src/heart.js               반쪽 하트와 하트가 열리는 장면
src/projector.js           대표 프로젝트 빔프로젝터 상영
projects/                  프로젝트 상세 페이지 5개와 공용 스타일
assets/images/             카드 및 상세 페이지 이미지
assets/media/              프로젝트 데모 영상·GIF
vercel.json                경로 및 보안 헤더 설정
robots.txt, sitemap.xml    크롤링 안내 및 페이지 목록
```

## 로컬 미리보기

저장소 루트에서 다음 명령을 실행한 뒤 `http://localhost:8080`을 엽니다.

```bash
python3 -m http.server 8080
```

GSAP 및 Lenis는 CDN을 사용하므로 인터랙션 확인에는 인터넷 연결이 필요합니다.

## Contact

- Email: byunhu35@gmail.com
- GitHub: [YunhuPark](https://github.com/YunhuPark)

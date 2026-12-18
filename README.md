# PARK YUNHU — AI Engineer Portfolio

AI 모델과 LLM을 검증·보안·배포 가능한 시스템으로 구현하는 AI Engineer 박윤후의 포트폴리오.

## 라이브 사이트

[park-yunhu-portfolio.vercel.app](https://park-yunhu-portfolio.vercel.app/)

홈은 박윤후의 자기소개로 시작하고, 아래 대표 프로젝트 카드에서 각 사례의 목표·기여·판단·검증 내용을 확인할 수 있습니다.

## 대표 프로젝트

| 순위 | 프로젝트 | 주제 | 상세 페이지 |
|---:|---|---|---|
| 01 | Topic AI | 주제 기반 지식 탐색과 RAG | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/topic-ai/) |
| 02 | DevOrch | 위험 분석·검토·테스트·사람 승인을 거치는 에이전트 변경 통제 | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/devorch/) |
| 03 | Shorts Studio | 스토리보드부터 생성·검수·렌더까지 잇는 영상 제작 파이프라인 | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/shorts-studio/) |
| 04 | Algo Pipeline | 출처 검증을 거쳐 게시하는 AI 콘텐츠 파이프라인 | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/algo-pipeline/) |
| 05 | Tactile UI | AI 코딩 에이전트를 위한 모바일 모션·햅틱·제스처 UX | [사례 보기](https://park-yunhu-portfolio.vercel.app/projects/tactile-ui/) |

## 구현

- 정적 HTML / CSS / Vanilla JavaScript
- GSAP / ScrollTrigger 기반 스크롤 애니메이션과 Lenis 스무스 스크롤
- Vercel 정적 호스팅, 별도 빌드 단계 없음

## 저장소 구조

```text
index.html                 홈·자기소개·프로젝트 목록
styles.css                 공용 홈 스타일
src/main.js                스크롤 및 카드 프리뷰 인터랙션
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

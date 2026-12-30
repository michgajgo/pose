# Pose Twin · 포즈 트윈

왼쪽에는 카메라, 오른쪽에는 가장 비슷한 사진을 표시합니다. **자세**는 몸의 방향과 관절을 중심으로, **손 위치**는 검지 방향과 손끝 위치, 펴진 손가락 모양을 중심으로 비교합니다. 손 위치 모드에서는 손만 보여도 검색할 수 있습니다. 카메라를 켜기 전 오른쪽에는 기본 사진이 표시됩니다.

기본 후보는 Wikimedia Commons에서 가져온 실제 사진 63장입니다. 사진 하단의 작가명을 누르면 원본 출처가 열립니다. 사진별 저작자와 이용 조건은 [사진 목록](scripts/photo-sources.json)과 더보기에서 확인할 수 있습니다. 화면에서 좌우 반전과 크기 조정이 적용될 수 있습니다.

## 실행 방법

```sh
npm ci
npm run dev
```

Vite가 출력한 주소를 열고 **카메라 켜기**를 누릅니다. 카메라는 HTTPS 또는 localhost에서 작동합니다. 기본 설정에서는 자세를 0.75초 유지하면 전체 인덱스와 비교해 1위를 고정하고, 다시 크게 움직이면 추적을 재개합니다. **더보기**에서 정지 민감도와 유지 시간을 조절할 수 있습니다. **결과 저장**은 카메라 프레임과 선택한 사진을 좌우 50:50 PNG로 내려받습니다.

```sh
npm test
npx tsc --noEmit
npm run build
npm run preview
```

빌드하면 `dist/`가 생성됩니다. GitHub Pages용 빌드는 `npm run build -- --base=/pose/`로 생성하고 `dist/` 내용과 빈 `.nojekyll` 파일을 `gh-pages` 브랜치에 배포합니다. `npm run index:poses`로 기본 인덱스를 다시 생성합니다. 기본 사진을 바꾼 경우 `scripts/photo-sources.json`을 수정하고, MediaPipe와 Pillow가 설치된 환경에서 `python scripts/extract-photo-poses.py`로 사진의 관절 좌표를 갱신합니다.

## 내 밈 사진 폴더 대량 추가

**더보기 → 사진 관리 → 사진 추가**에서 여러 파일을 선택하거나 화면으로 끌어 놓습니다. **사진 관리 → 폴더 선택**으로 폴더 전체를 추가할 수도 있습니다. 브라우저가 자세를 감지한 사진은 같은 브라우저와 사이트 주소의 IndexedDB에 보관합니다. **사진 관리**에서 개별 삭제 또는 전체 초기화할 수 있습니다.

## 외부 검색 API 연결

기본 설정에서는 자세가 정해지면 손가락 방향과 동작에 맞는 Wikimedia Commons 분류에서 사진을 가져옵니다. 인터넷 응답을 기다리는 동안 먼저 기본 사진과 내 사진을 비교합니다. 새 후보가 더 비슷하면 결과가 갱신됩니다.

**더보기 → 외부 후보 검색**에서 검색을 끄거나 Pexels, Unsplash, Google 이미지를 연결할 수 있습니다. 각 서비스의 API 키를 입력하고 **연결 적용**을 누릅니다. Google은 기존 Custom Search JSON API 이용자의 키와 검색엔진 ID(cx)가 필요합니다. 검색 범위는 해당 엔진에 색인된 사이트와 공개 이미지로 한정됩니다. SNS의 비공개 게시물에는 접근할 수 없습니다.

 맞춤 프록시는 HTTPS에서 `GET ?q=검색어&limit=12`를 받아 아래 형태를 반환해야 합니다. API와 이미지 응답은 앱 출처의 CORS 요청을 허용해야 합니다.

```json
{"images":[{"id":"pose-01","url":"https://example.com/pose.webp","name":"런지","credit":"작가 이름","page":"https://example.com/pose-01"}]}
```

연결 정보는 현재 탭의 메모리에만 보관합니다. 외부 서비스에는 검색어를 보내며, 카메라 프레임과 내 사진은 기기에서 처리합니다. 검색 후보의 관절은 브라우저에서 추출해 기본 및 개인 사진과 함께 다시 순위를 매깁니다.

## 현재 한계

- 포즈 점수는 화면에 보이는 2D 관절 기준입니다. 카메라 각도가 크게 다르거나 관절이 가려지면 점수가 떨어질 수 있습니다.
- 30–60fps는 목표 범위이며 모델, 기기, 조명, 선택한 손 옵션에 따라 달라집니다. 정지 검색은 워커에서 수행합니다.
- 외부 검색은 사용자가 연결한 제공자의 최대 12개 후보와 이미지 접근 정책을 따릅니다. 키 없이 Wikimedia Commons, 기본 사진과 내 사진을 사용할 수 있습니다. 차단되거나 인물 관절을 확인하기 어려운 외부 사진은 건너뜁니다.
- 카메라 권한과 PNG 다운로드는 브라우저 설정을 따릅니다. 사진은 이 사이트의 브라우저 저장소를 비우면 함께 삭제됩니다.

모델 출처는 [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) 및 [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)입니다.

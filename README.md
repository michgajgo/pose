# Pose Twin · 포즈 트윈

카메라와 매칭 사진을 50:50으로 비교하는 브라우저 스튜디오입니다. 기본 예시 40개는 이 프로젝트용으로 만든 생성 사진 5장과 벡터 35개입니다. 사진의 관절 33개는 MediaPipe로 사전 추출했고, 벡터는 그림을 구성하는 관절 좌표를 그대로 사용합니다.

## 실행 방법

```sh
npm ci
npm run dev
```

Vite가 출력한 주소를 열고 **카메라 켜기**를 누릅니다. 카메라는 HTTPS 또는 localhost에서 작동합니다. 기본 설정에서는 자세를 0.75초 유지하면 전체 인덱스와 비교해 1위를 고정하고, 다시 크게 움직이면 추적을 재개합니다. **설정**에서 정지 민감도와 유지 시간을 조절할 수 있습니다. **결과 저장**은 카메라 프레임과 선택한 사진을 좌우 50:50 PNG로 내려받습니다.

```sh
npm test
npx tsc --noEmit
npm run build
npm run preview
```

빌드하면 `dist/`가 생성됩니다. `npm run index:poses`로 기본 인덱스를 다시 생성합니다. 기본 사진을 바꾼 경우 `scripts/photo-sources.json`을 수정하고, MediaPipe와 Pillow가 설치된 환경에서 `python scripts/extract-photo-poses.py`로 사진의 관절 좌표를 갱신합니다.

## 내 밈 사진 폴더 대량 추가

**사진 추가**에서 여러 파일을 선택하거나 화면으로 끌어 놓습니다. **사진 관리 → 폴더 선택**으로 폴더 전체를 추가할 수도 있습니다. 브라우저가 자세를 감지한 사진은 같은 브라우저와 사이트 주소의 IndexedDB에 보관합니다. **사진 관리**에서 개별 삭제 또는 전체 초기화할 수 있습니다.

## 외부 검색 API 연결

**설정 → 외부 후보 검색**에서 Pexels 또는 Unsplash를 선택한 뒤 API 키와 검색어를 입력하고 **연결 적용**을 누릅니다. 맞춤 프록시는 HTTPS에서 `GET ?q=검색어&limit=12`를 받아 아래 형태를 반환해야 합니다. API와 이미지 응답은 앱 출처의 CORS 요청을 허용해야 합니다.

```json
{"images":[{"id":"pose-01","url":"https://example.com/pose.webp","name":"런지","credit":"작가 이름","page":"https://example.com/pose-01"}]}
```

연결 정보는 현재 탭의 메모리에만 보관합니다. 외부 서비스에는 검색어를 보내며, 카메라 프레임과 내 사진은 기기에서 처리합니다. 검색 후보의 관절은 브라우저에서 추출해 기본 및 개인 사진과 함께 다시 순위를 매깁니다.

## 현재 한계

- 포즈 점수는 화면에 보이는 2D 관절 기준입니다. 카메라 각도가 크게 다르거나 관절이 가려지면 점수가 떨어질 수 있습니다.
- 30–60fps는 목표 범위이며 모델, 기기, 조명, 선택한 손 옵션에 따라 달라집니다. 정지 검색은 워커에서 수행합니다.
- 외부 검색은 사용자가 연결한 제공자의 최대 12개 후보와 이미지 접근 정책을 따릅니다. 키 없이 기본 DB와 내 사진을 사용할 수 있습니다.
- 카메라 권한과 PNG 다운로드는 브라우저 설정을 따릅니다. 사진은 이 사이트의 브라우저 저장소를 비우면 함께 삭제됩니다.

모델 출처는 [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) 및 [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)입니다.

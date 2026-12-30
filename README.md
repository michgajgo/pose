# Pose Twin · 포즈 트윈

첫 매칭 전까지 오른쪽은 빈 화면입니다. 왼쪽 카메라에서 **자세**를 0.75초 유지하면 오른쪽에 인물 사진 한 장이 고정됩니다. **손 위치**에서는 검지 끝에 맞춰 사진 속 사람의 중심을 배치합니다. 가로와 세로 위치는 각 화면의 왼쪽 위를 기준으로 0.1% 단위로 표시합니다.

앉아서 얼굴과 양 어깨만 보여도 **자세** 모드가 작동합니다. 팔꿈치가 화면 밖에 있으면 머리와 어깨의 위치로 비교합니다. 어깨까지 잘리면 기기에서 얼굴을 감지해 머리 방향과 사진 구도로 후보를 고릅니다. 이때 보이지 않는 팔다리의 자세는 비교할 수 없습니다. 얼굴 이미지나 좌표는 검색 서비스에 전송하지 않습니다.

자세나 손끝 위치를 확실히 바꾸고 다시 멈출 때까지 사진과 좌표가 유지됩니다. **오른쪽 사진을 한 번 누르면** 자세를 바꿔도 고정됩니다. 다시 누르면 자동 전환을 재개합니다. 인터넷 검색은 최대 1.2초 기다리고, 그 뒤 도착하는 후보는 다음 검색에서 사용합니다. **더보기 → 다시 찾기**로 같은 자세를 다시 검색할 수도 있습니다.

기본 후보는 Wikimedia Commons에서 가져온 [인물 사진 63장](scripts/photo-sources.json)입니다. 사진 하단의 작가명을 누르면 원본 출처가 열립니다. 사진별 저작자와 이용 조건은 더보기에서 확인할 수 있습니다. 화면에서 좌우 반전과 크기 조정이 적용될 수 있습니다.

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

빌드하면 `dist/`가 생성됩니다. GitHub Pages용 빌드는 `npm run build -- --base=/pose/`로 생성하고 `dist/` 내용과 빈 `.nojekyll` 파일을 `gh-pages` 브랜치에 배포합니다. `npm run index:poses`로 기본 인덱스를 다시 생성합니다. 기본 사진을 바꾼 경우 `scripts/photo-sources.json`을 수정하고, MediaPipe와 Pillow가 설치된 환경에서 `python scripts/extract-photo-poses.py`로 사진의 관절 좌표를 갱신합니다. 이후 `python scripts/detect-subjects.py`로 모든 사진의 인물 좌표도 갱신하세요.

## 내 밈 사진 폴더 대량 추가

**더보기 → 사진 관리 → 사진 추가**에서 여러 파일을 선택하거나 화면으로 끌어 놓습니다. **사진 관리 → 폴더 선택**으로 폴더 전체를 추가할 수도 있습니다. 브라우저가 인물을 감지한 사진은 같은 브라우저와 사이트 주소의 IndexedDB에 보관합니다. **사진 관리**에서 개별 삭제 또는 전체 초기화할 수 있습니다.

## 외부 검색 API 연결

카메라 영상과 손끝 좌표, 사용자가 추가한 사진은 브라우저에서 처리합니다. 기본 설정에서는 Wikimedia Commons에서 자세에 맞는 인물 사진을 더 가져옵니다. 검색 서비스는 검색어와 IP 주소를, 이미지 서버는 IP 주소와 요청한 파일을 볼 수 있습니다.

외부 검색을 끄려면 **더보기 → 외부 후보 검색 → 내 사진과 기본 사진만 → 연결 적용**을 누르세요. 선택은 이 브라우저에 저장됩니다. 앱과 기본 사진, 모델 파일은 GitHub Pages에서 내려받습니다. 개인 사진은 같은 사이트 주소의 IndexedDB에 남으므로 공용 기기에서는 사용 후 사진 관리에서 삭제하세요.

Pexels나 Unsplash는 해당 키를 입력한 뒤 **연결 적용**을 누릅니다. 연결 정보는 현재 탭에만 유지됩니다.

<a id="google-proxy"></a>
### Google 이미지 검색 연결

Google은 Custom Search JSON API의 신규 가입을 종료했습니다. 기존 고객의 이용 종료일은 2027년 1월 1일입니다. [Google 공식 안내](https://developers.google.com/custom-search/v1/overview)

1. 기존 이용자는 Google Programmable Search Engine에서 이미지 검색을 켜고 검색엔진 ID(`cx`)를 확인하세요. Google Cloud 콘솔에서 키의 API 사용 범위를 Custom Search API로 제한하고 사용량 한도를 설정하세요.
2. 개인 Cloudflare 계정에서 Worker를 만들고 [서버 코드](proxy/google-worker.mjs)를 배포하세요. 이 서버는 GitHub Pages와 별도로 실행합니다. 허용된 앱 출처는 `https://michgajgo.github.io`입니다.
3. Worker의 **Settings → Variables and Secrets**에서 세 값을 Secret으로 등록하세요. `GOOGLE_API_KEY`에는 Google 키를, `GOOGLE_CX`에는 검색엔진 ID를, `ACCESS_TOKEN`에는 비밀번호 관리기로 생성한 32자 이상의 무작위 접속 토큰을 넣으세요. 토큰과 Google 키는 서로 다른 값이어야 합니다.
4. 앱에서 **더보기 → 외부 후보 검색 → Google 이미지 검색**을 선택하고 본인 Worker의 HTTPS 주소와 `ACCESS_TOKEN`만 입력한 뒤 **연결 적용**을 누르세요. Google 키를 앱, 채팅, Git 저장소에 붙여 넣지 마세요. 서버 토큰이 노출되면 Worker에서 교체하세요.

새로고침하면 개인 서버 연결이 해제되고 외부 검색이 꺼집니다. Google 연결은 해당 검색엔진이 색인한 공개 이미지 중 CORS가 허용된 후보를 사용합니다. 검색 API 종료 후에는 Wikimedia Commons 또는 다른 제공자를 선택하세요.

### 맞춤 프록시

맞춤 프록시는 HTTPS에서 `GET ?q=검색어&limit=12`를 받아 아래 형태를 반환해야 합니다. API와 이미지 응답은 앱 출처의 CORS 요청을 허용해야 합니다.

```json
{"images":[{"id":"pose-01","url":"https://example.com/pose.webp","name":"런지","credit":"작가 이름","page":"https://example.com/pose-01"}]}
```

외부 후보는 브라우저에서 분석하고 기본 및 개인 사진과 함께 순위를 매깁니다.

## 현재 한계

- 손 위치 모드는 감지된 사람의 경계 상자 중심을 사용합니다. 화면 가장자리에서는 인물이 일부 잘리거나 여백이 생길 수 있습니다. 검지 끝이 카메라에 보이도록 해 주세요.
- 포즈 점수는 화면에 보이는 2D 관절 기준입니다. 카메라 각도가 크게 다르거나 관절이 가려지면 점수가 떨어질 수 있습니다.
- 30–60fps는 목표 범위이며 모델, 기기, 조명, 선택한 손 옵션에 따라 달라집니다. 정지 검색은 워커에서 수행합니다.
- 외부 검색은 사용자가 연결한 제공자의 최대 12개 후보와 이미지 접근 정책을 따릅니다. 키 없이 Wikimedia Commons, 기본 사진과 내 사진을 사용할 수 있습니다. 차단되거나 인물 관절을 확인하기 어려운 외부 사진은 건너뜁니다.
- 카메라 권한과 PNG 다운로드는 브라우저 설정을 따릅니다. 사진은 이 사이트의 브라우저 저장소를 비우면 함께 삭제됩니다.

모델 출처는 [MediaPipe Face Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector), [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker), [Object Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector) 및 [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)입니다.

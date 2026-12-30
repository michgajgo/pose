import './style.css'
import { canvasBlob, exportCollage, paintOverlay, snapshot } from './collageExport'
import { defaultMatchOptions, normalizePose, poseHint } from './poseMath'
import { clearPhotos, deletePhoto, photoReference, readPhotos, savePhoto } from './poseStore'
import { asset, downsizePhoto, enhanceLiveHands, getTracker, inferPhoto, loadHands, openCamera, PersonTracker, retryOnCpu } from './poseTracker'
import { fetchCandidate, makeProvider } from './searchProvider'
import type { ImageSearchProvider, ProviderKind } from './searchProvider'
import { StillnessFsm } from './stillnessFsm'
import type { Phase } from './stillnessFsm'
import type { Pose, Ranking, Reference } from './types'
import { icon, markup } from './view'

function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

el('app').innerHTML = markup(import.meta.env.BASE_URL)

const video = el<HTMLVideoElement>('camera')
const cameraStage = el('camera-stage')
const cameraOverlay = el<HTMLCanvasElement>('camera-overlay')
const resultOverlay = el<HTMLCanvasElement>('match-overlay')
const matchImage = el<HTMLImageElement>('match-image')
const candidateStrip = el('candidates')
const cameraStart = el<HTMLButtonElement>('camera-start')
const manual = el<HTMLButtonElement>('manual-search')
const exportButton = el<HTMLButtonElement>('export')
const photoInput = el<HTMLInputElement>('photo-input')
const folderInput = el<HTMLInputElement>('folder-input')
const settings = el<HTMLDialogElement>('settings')
const library = el<HTMLDialogElement>('library')
const clearDialog = el<HTMLDialogElement>('confirm-clear')
const providerSelect = el<HTMLSelectElement>('provider')
const providerInput = el<HTMLInputElement>('provider-secret')
const providerFeedback = el('provider-feedback')

const fsm = new StillnessFsm()
const person = new PersonTracker()
const search = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })
const options = { ...defaultMatchOptions }
const defaults = { hold: 750, sensitivity: 5, mirror: true, skeleton: true, referenceSkeleton: false, stacked: false, face: true, hands: false }

function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem('pose-twin-prefs') ?? '{}') as Partial<typeof defaults>
    return { ...defaults, ...saved }
  } catch {
    return { ...defaults }
  }
}

const prefs = readPrefs()
let builtins: Reference[] = []
let personal: Reference[] = []
let external: Reference[] = []
let references = new Map<string, Reference>()
let indexLoading = true
let provider: ImageSearchProvider | null = null
let webController: AbortController | null = null
let webTask: Promise<void> | null = null
let webFetched = 0
let webQuery = ''

let cameraFacing: 'user' | 'environment' = 'user'
let stream: MediaStream | null = null
let tracker: Awaited<ReturnType<typeof getTracker>> | null = null
let hands: Awaited<ReturnType<typeof loadHands>> | null = null
let cameraRun = 0
let animationId = 0
let lastVideoTime = -1
let lastInference = 0
let lastHand = 0
let lastBrightness = 0
let lastSearch = 0
let cpuRetried = false
let slowFrames = 0
let inferenceGap = 32
let currentPose: Pose | null = null
let lockedFrame: HTMLCanvasElement | null = null
let lockedPose: Pose | null = null
let rank: Ranking[] = []
let selectedId = ''
let liveToken = 0
let fullToken = 0
let serial = 0
let searchVersion = 0
let challenger = { id: '', count: 0 }
let lastDisplayKey = ''
let lastStripKey = ''
let importing = false

let toastTimer = 0
let liveBanner = ''
let missingSince = 0
const lightMeter = document.createElement('canvas')
lightMeter.width = 18
lightMeter.height = 14
const lightContext = lightMeter.getContext('2d', { willReadFrequently: true })!

cameraStage.insertAdjacentHTML('beforeend', '<button id="exit-fullscreen" type="button" class="button subtle exit-fullscreen">전체화면 닫기</button>')

function announce(message: string, sticky = false) {
  const toast = el('toast')
  toast.textContent = message
  if (library.open) el('library-status').textContent = message
  toast.hidden = false
  window.clearTimeout(toastTimer)
  if (!sticky) toastTimer = window.setTimeout(() => { toast.hidden = true }, 5000)
}

function updatePrefs() {
  prefs.hold = Math.max(400, Math.min(1500, Number(prefs.hold) || 750))
  prefs.sensitivity = Math.max(1, Math.min(10, Number(prefs.sensitivity) || 5))
  fsm.config.holdMs = prefs.hold
  fsm.config.threshold = 0.22 + (prefs.sensitivity - 5) * 0.028
  options.face = prefs.face
  options.hands = prefs.hands
  const hold = (prefs.hold / 1000).toFixed(3).replace(/0$/, '')
  el('hold-output').textContent = hold + '초'
  el('hold-label').textContent = hold + ' s'
  el('sensitivity-output').textContent = prefs.sensitivity + ' / 10'
  el<HTMLInputElement>('hold-ms').value = String(prefs.hold)
  el<HTMLInputElement>('sensitivity').value = String(prefs.sensitivity)
  el<HTMLInputElement>('face-weight').checked = prefs.face
  el<HTMLInputElement>('hand-weight').checked = prefs.hands
  el('split').classList.toggle('stacked', prefs.stacked)
  el('orientation').setAttribute('aria-pressed', String(prefs.stacked))
  el('orientation').setAttribute('aria-label', prefs.stacked ? '좌우 전환' : '상하 전환')
  el('orientation').title = prefs.stacked ? '좌우 전환' : '상하 전환'
  el('orientation').innerHTML = icon(prefs.stacked ? 'columns-2' : 'rows-2') + '<span>' + (prefs.stacked ? '좌우 전환' : '상하 전환') + '</span>'
  for (const [id, pressed] of [['mirror', prefs.mirror], ['skeleton', prefs.skeleton], ['reference-skeleton', prefs.referenceSkeleton]] as const) {
    el(id).setAttribute('aria-pressed', String(pressed))
  }
  video.classList.toggle('mirrored', prefs.mirror)
  try { localStorage.setItem('pose-twin-prefs', JSON.stringify(prefs)) } catch { /* Browser storage is optional for settings. */ }
  renderCamera()
  renderMatches()
}

function showCameraPlaceholder(title: string, text: string, label: string, busy = false) {
  el('camera-placeholder').hidden = false
  el('placeholder-title').textContent = title
  el('placeholder-text').textContent = text
  cameraStart.querySelector('span')!.textContent = label
  cameraStart.disabled = busy
}

function setBanner(message: string) {
  if (message === liveBanner) return
  liveBanner = message
  el('camera-banner').textContent = message
  el('camera-banner').hidden = !message
}

function renderCamera() {
  const { phase, progress } = fsm
  cameraStage.dataset.phase = phase
  cameraStage.dataset.live = stream ? 'on' : 'off'
  const state = el('camera-state')
  state.dataset.state = stream ? (tracker ? 'on' : 'busy') : 'off'
  state.querySelector('span')!.textContent = !stream ? '대기 중' : tracker ? '카메라 켜짐' : '준비 중'
  const holding = phase === 'HOLDING' && Boolean(currentPose)
  el('hold-meter').hidden = !holding
  el('hold-ring').style.strokeDashoffset = String(100 - progress * 100)
  el('upper-mode').hidden = !currentPose || !normalizePose(currentPose)?.upperBodyOnly
  el('camera-stop').hidden = !stream
  el('switch-camera').setAttribute('aria-pressed', String(cameraFacing === 'environment'))
  manual.disabled = (!currentPose || !references.size) && phase !== 'SEARCHING' && phase !== 'LOCKED'
  const manualLabel = phase === 'LOCKED' || phase === 'SEARCHING' ? '다시 찾기' : '지금 찾기'
  if (manual.querySelector('span')!.textContent !== manualLabel) {
    manual.innerHTML = icon(manualLabel === '다시 찾기' ? 'rotate-ccw' : 'scan-line') + '<span>' + manualLabel + '</span>'
  }
  const title = phase === 'SEARCHING' ? '전체 후보 검색 중' : phase === 'LOCKED' ? '매칭 결과 고정됨' : '자동 정지 감지'
  el('tracking-title').textContent = title
  el('tracking-text').textContent = phase === 'LOCKED'
    ? '다시 움직이거나 다시 찾기를 누르면 추적을 재개합니다.'
    : phase === 'SEARCHING' ? '등록된 자세를 모두 비교하고 있어요.'
      : '포즈를 ' + el('hold-output').textContent + ' 동안 유지하면 자동으로 검색합니다.'
  paintOverlay(cameraOverlay, prefs.skeleton ? currentPose : null, prefs.mirror, 'cover', '#b4ffd4')
  exportButton.disabled = !(lockedFrame || (video.readyState >= 2 && stream)) || !shownReference()
}

function shownReference() {
  return references.get(selectedId) ?? references.get(rank[0]?.id ?? '') ?? references.values().next().value as Reference | undefined
}

function targetMirror(item: Ranking | undefined) {
  return Boolean(item?.flipped) !== Boolean(stream && prefs.mirror)
}

function drawMatchOverlay() {
  const ref = shownReference()
  const item = rank.find(result => result.id === ref?.id)
  paintOverlay(resultOverlay, prefs.referenceSkeleton ? ref ?? null : null, targetMirror(item), 'contain', '#e7ffb5')
}

function renderMatches() {
  const reference = shownReference()
  const examples = [...references.values()].slice(0, 5)
  if (reference && !examples.includes(reference)) examples.splice(0, 1, reference)
  const items: Array<{ ref: Reference; result?: Ranking }> = rank.length
    ? rank.flatMap(result => {
      const ref = references.get(result.id)
      return ref ? [{ ref, result }] : []
    })
    : examples.map(ref => ({ ref }))
  const item = rank.find(candidate => candidate.id === reference?.id)
  const caption = el('match-caption')
  const noReference = el('no-reference')
  const score = el('reference-score')
  const status = fsm.phase === 'LOCKED' ? '매칭 고정' : fsm.phase === 'SEARCHING' ? '검색 중' : item ? '실시간 매칭' : '기본 레퍼런스'
  el('match-type').querySelector('span')!.textContent = status
  el('match-type').hidden = !reference
  el('index-count').querySelector('span')!.textContent = indexLoading && !references.size ? '불러오는 중' : references.size + '개 후보'
  caption.hidden = !reference
  matchImage.hidden = !reference
  noReference.hidden = Boolean(reference)
  noReference.textContent = indexLoading ? '포즈를 불러오는 중이에요.' : '비교할 포즈가 없어요. 사진을 추가해 주세요.'
  score.hidden = !item
  if (item) score.textContent = Math.round(item.score) + '%'
  if (reference) {
    const displayKey = [reference.id, reference.src, targetMirror(item), item?.flipped].join('|')
    if (displayKey !== lastDisplayKey) {
      lastDisplayKey = displayKey
      if (matchImage.getAttribute('src') !== reference.src) matchImage.src = reference.src
      matchImage.alt = reference.name
      matchImage.classList.toggle('mirrored', targetMirror(item))
      el('reference-surface').style.setProperty('--reference-color', reference.color || '#263e31')
      el('reference-name').textContent = reference.name
      const metadata = refSource(reference)
      el('reference-meta').querySelector('span')!.textContent = metadata + (item?.flipped ? ' · 좌우반전 매칭' : '')
      const credit = el<HTMLAnchorElement>('reference-credit')
      credit.hidden = true
      if (reference.page && /^https:\/\//i.test(reference.page)) {
        credit.hidden = false
        credit.href = reference.page
        credit.textContent = ' · 출처'
      }
    }
  }
  const stripKey = items.map(({ ref, result }) => [ref.id, ref.src, Math.round(result?.score ?? -1), targetMirror(result)].join(':')).join('|') + '|' + reference?.id
  if (stripKey !== lastStripKey) {
    lastStripKey = stripKey
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset.candidate
    candidateStrip.replaceChildren(...items.map(({ ref, result }) => candidateButton(ref, result, ref.id === reference?.id)))
    if (focusedId) {
      const button = Array.from(candidateStrip.querySelectorAll('button')).find(option => option.dataset.candidate === focusedId)
      button?.focus({ preventScroll: true })
    }
  }
  const query = fsm.phase === 'LOCKED' ? lockedPose : currentPose
  el('hint').querySelector('span')!.textContent = query && item && reference
    ? poseHint(query, reference, item.flipped, options)
    : '카메라를 켜면 자세 차이 힌트를 볼 수 있어요.'
  drawMatchOverlay()
  exportButton.disabled = !(lockedFrame || (video.readyState >= 2 && stream)) || !reference
}

function refSource(reference: Reference) {
  if (reference.source === 'personal') return '내 라이브러리'
  return reference.credit || '기본 라이브러리'
}

function candidateButton(reference: Reference, result: Ranking | undefined, selected: boolean) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'candidate'
  button.dataset.candidate = reference.id
  button.setAttribute('aria-pressed', String(selected))
  const percent = result ? Math.round(result.score) + '%' : ''
  button.setAttribute('aria-label', [reference.name, percent].filter(Boolean).join(' '))
  button.title = button.getAttribute('aria-label')!
  button.style.setProperty('--reference-color', reference.color || '#263e31')
  const image = document.createElement('img')
  image.src = reference.src
  image.alt = ''
  image.classList.toggle('mirrored', targetMirror(result))
  const name = document.createElement('span')
  name.className = 'candidate-name'
  name.textContent = reference.name
  button.append(image, name)
  if (percent) {
    const badge = document.createElement('span')
    badge.className = 'candidate-score'
    badge.textContent = percent
    button.append(badge)
  }
  return button
}

function updateIndex() {
  references = new Map([...builtins, ...personal, ...external].map(ref => [ref.id, ref]))
  rank = rank.filter(result => references.has(result.id))
  if (!references.has(selectedId)) selectedId = ''
  search.postMessage({
    type: 'index',
    entries: [...references.values()].map(({ id, landmarks, aspect }) => ({ id, landmarks, aspect })),
  })
  renderMatches()
  renderCamera()
  if (library.open) renderLibrary()
}

function postSearch(pose: Pose, exhaustive: boolean) {
  const token = ++serial
  if (exhaustive) fullToken = token
  else liveToken = token
  search.postMessage({ type: 'search', token, pose, options, exhaustive, preferred: rank.map(item => item.id) })
}

function retainLeader(next: Ranking[]) {
  const first = next[0]
  const prior = next.find(item => item.id === rank[0]?.id)
  if (!first || !prior || first.id === prior.id) {
    challenger = { id: '', count: 0 }
    return next
  }
  challenger = challenger.id === first.id ? { id: first.id, count: challenger.count + 1 } : { id: first.id, count: 1 }
  if (first.score - prior.score >= 4 || challenger.count >= 3) return next
  return [prior, ...next.filter(item => item.id !== prior.id)]
}

search.onmessage = ({ data }: MessageEvent<{ token: number; top: Ranking[] }>) => {
  const matchingFull = data.token === fullToken
  const matchingLive = data.token === liveToken
  if (!matchingFull && !matchingLive) return
  if (matchingLive) liveToken = 0
  if (matchingFull) {
    fullToken = 0
    if (fsm.phase !== 'SEARCHING') return
    rank = data.top.filter(item => references.has(item.id))
    selectedId = rank[0]?.id ?? ''
    if (rank.length) fsm.lock()
    else {
      announce('비교할 관절이 부족해요. 어깨와 팔이 잘 보이게 서 주세요.')
      resetSearch()
    }
  } else {
    if (fsm.phase === 'SEARCHING' || fsm.phase === 'LOCKED' || !currentPose) return
    const previousLeader = rank[0]?.id
    rank = retainLeader(data.top.filter(item => references.has(item.id)))
    if (selectedId === previousLeader || !rank.some(item => item.id === selectedId)) selectedId = rank[0]?.id ?? ''
  }
  renderMatches()
  renderCamera()
}

search.onerror = () => {
  resetSearch()
  announce('검색 처리를 시작하지 못했어요. 페이지를 새로고침해 주세요.')
}

function resetSearch() {
  ++searchVersion
  fullToken = 0
  liveToken = 0
  rank = []
  selectedId = ''
  lockedFrame = null
  lockedPose = null
  fsm.reset()
  challenger = { id: '', count: 0 }
  renderCamera()
  renderMatches()
}

async function fetchWeb() {
  if (!provider || Date.now() - webFetched < 120_000) return
  if (webTask) return webTask
  const activeProvider = provider
  const controller = new AbortController()
  webController = controller
  const timer = window.setTimeout(() => controller.abort(), 7600)
  webTask = (async () => {
    let skipped = 0
    const batch: Reference[] = []
    try {
      const candidates = await activeProvider.search(webQuery, controller.signal)
      const downloads = await Promise.allSettled(candidates.slice(0, 12).map(candidate => fetchCandidate(candidate, controller.signal)))
      for (const [i, download] of downloads.entries()) {
        if (controller.signal.aborted) break
        if (download.status === 'rejected') {
          skipped++
          continue
        }
        const item = candidates[i]
        try {
          const image = await downsizePhoto(download.value)
          const pose = await inferPhoto(image, prefs.hands)
          if (pose) batch.push({ ...pose, ...item, src: item.url, source: 'web' })
          else skipped++
        } catch {
          skipped++
        }
        await new Promise(resolve => setTimeout(resolve, 0))
      }
      if (webController !== controller) return
      external = batch
      webFetched = Date.now()
      updateIndex()
      providerFeedback.textContent = '외부 포즈 ' + batch.length + '개를 추가했어요.' + (skipped ? ' 이미지 접근 또는 자세 인식이 어려운 후보 ' + skipped + '개를 건너뛰었어요.' : '')
      if (controller.signal.aborted) providerFeedback.textContent += ' 연결 시간 제한에 도달했어요.'
      if (!batch.length && (skipped || controller.signal.aborted)) announce('외부 이미지를 불러오지 못해 기본 DB와 내 사진에서 비교해요.')
    } catch (error) {
      if (webController !== controller) return
      webFetched = Date.now()
      providerFeedback.textContent = controller.signal.aborted
        ? '외부 검색 연결 시간이 지났어요.'
        : '외부 검색에 연결할 수 없어요. API 키와 서버의 CORS 설정을 확인해 주세요.'
      if (error instanceof Error && error.message.includes('HTTP')) providerFeedback.textContent = error.message
      announce(providerFeedback.textContent)
    } finally {
      window.clearTimeout(timer)
      if (webController === controller) {
        webTask = null
        webController = null
      }
    }
  })()
  return webTask
}

async function finishSearch(pose: Pose) {
  const version = ++searchVersion
  fsm.search(pose)
  lockedPose = pose
  lockedFrame = snapshot(video)
  renderCamera()
  renderMatches()
  await fetchWeb()
  if (version === searchVersion && fsm.phase === 'SEARCHING') postSearch(pose, true)
}

function stopCamera() {
  ++cameraRun
  cancelAnimationFrame(animationId)
  for (const track of stream?.getTracks() ?? []) track.stop()
  stream = null
  video.pause()
  video.srcObject = null
  video.hidden = true
  tracker = null
  person.reset()
  currentPose = null
  missingSince = 0
  setBanner('')
  resetSearch()
  showCameraPlaceholder('카메라를 시작하세요', '포즈를 취하고 잠시 멈추면 가장 닮은 사진을 찾아요.', '카메라 켜기')
}

function cameraMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return '브라우저의 사이트 설정에서 카메라 권한을 허용해 주세요.'
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return '연결된 카메라를 찾을 수 없어요. 카메라 연결을 확인해 주세요.'
    if (error.name === 'NotReadableError' || error.name === 'AbortError') return '카메라를 사용하는 다른 앱이나 탭을 닫고 다시 시도해 주세요.'
  }
  return error instanceof Error && error.message.includes('HTTPS') ? error.message : '카메라 또는 포즈 모델을 불러오지 못했어요. 연결을 확인해 주세요.'
}

async function startCamera(recoverFacing?: 'user' | 'environment') {
  stopCamera()
  const run = cameraRun
  showCameraPlaceholder('카메라 연결 중', '카메라 권한 안내가 나타나면 허용을 눌러 주세요.', '연결 중', true)
  let acquired: MediaStream | null = null
  try {
    acquired = await openCamera(cameraFacing)
    if (run !== cameraRun) {
      acquired.getTracks().forEach(track => track.stop())
      return
    }
    const knownFacing = acquired.getVideoTracks()[0].getSettings().facingMode
    if (recoverFacing && knownFacing && knownFacing !== cameraFacing) {
      acquired.getTracks().forEach(track => track.stop())
      cameraFacing = recoverFacing
      announce('이 기기에서 다른 방향의 카메라를 찾을 수 없어요.')
      void startCamera()
      return
    }
    stream = acquired
    for (const track of acquired.getVideoTracks()) track.addEventListener('ended', () => {
      if (run !== cameraRun) return
      stopCamera()
      announce('카메라 연결이 끊겼어요.')
    })
    video.srcObject = acquired
    video.hidden = false
    await video.play()
    if (run !== cameraRun) return
    el('camera-placeholder').hidden = true
    setBanner('포즈 인식 모델을 준비하고 있어요.')
    renderCamera()
    const model = await getTracker('VIDEO')
    if (run !== cameraRun) return
    tracker = model
    cpuRetried = false
    slowFrames = 0
    lastVideoTime = -1
    lastInference = 0
    lastHand = 0
    lastBrightness = 0
    inferenceGap = 32
    setBanner('')
    if (prefs.hands) void enableHands()
    renderCamera()
    renderMatches()
    animationId = requestAnimationFrame(detectFrame)
  } catch (error) {
    if (run !== cameraRun) return
    const message = cameraMessage(error)
    stopCamera()
    if (recoverFacing && !acquired) {
      cameraFacing = recoverFacing
      announce(message)
      void startCamera()
      return
    }
    showCameraPlaceholder('카메라를 사용할 수 없어요', message, '다시 시도')
  }
}

async function enableHands() {
  try {
    hands = await loadHands()
  } catch {
    announce('손 모델을 불러오지 못했어요. 기본 손 관절로 비교합니다.')
  }
}

function brightness() {
  lightContext.drawImage(video, 0, 0, lightMeter.width, lightMeter.height)
  const rgba = lightContext.getImageData(0, 0, lightMeter.width, lightMeter.height).data
  let sum = 0
  for (let i = 0; i < rgba.length; i += 4) sum += 0.21 * rgba[i] + 0.72 * rgba[i + 1] + 0.07 * rgba[i + 2]
  return sum / (rgba.length / 4)
}

function showTrackingError() {
  stopCamera()
  showCameraPlaceholder('포즈 모델을 실행할 수 없어요', '포즈 인식에 문제가 생겼어요. 카메라를 다시 켜 주세요.', '다시 시도')
}

function recoverCpu() {
  const run = cameraRun
  cpuRetried = true
  tracker = null
  cancelAnimationFrame(animationId)
  setBanner('CPU 모드에서 포즈 인식을 다시 준비하고 있어요.')
  void retryOnCpu('VIDEO').then(model => {
    if (run !== cameraRun) return
    tracker = model
    setBanner('')
    animationId = requestAnimationFrame(detectFrame)
  }).catch(() => {
    if (run === cameraRun) showTrackingError()
  })
}

let phaseRendered: Phase = 'TRACKING'
let renderedPoseAt = 0

function detectFrame(now: number) {
  if (!stream || !tracker) return
  animationId = requestAnimationFrame(detectFrame)
  if (video.readyState < 2 || video.currentTime === lastVideoTime || now - lastInference < inferenceGap) return
  lastInference = now
  lastVideoTime = video.currentTime
  const started = performance.now()
  try {
    const result = tracker.detectForVideo(video, started)
    currentPose = person.choose(result.landmarks, video.videoWidth / video.videoHeight, started)
    if (prefs.hands && hands && currentPose && now - lastHand > 105) {
      lastHand = now
      try {
        enhanceLiveHands(currentPose, hands, video, started)
      } catch {
        hands = null
      }
    }
  } catch {
    if (cpuRetried) showTrackingError()
    else recoverCpu()
    return
  }
  const cost = performance.now() - started
  slowFrames = cost > 110 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
  if (slowFrames >= 2 && !cpuRetried) {
    recoverCpu()
    return
  }
  inferenceGap = Math.min(75, Math.max(32, inferenceGap * 0.86 + cost * 1.13 * 0.14))
  if (currentPose) {
    missingSince = 0
    setBanner('')
  } else {
    missingSince ||= now
    if (now - missingSince > 330 && now - lastBrightness > 650) {
      lastBrightness = now
      setBanner(brightness() < 44
        ? '화면이 어두워요. 조금 더 밝은 곳에서 시도해 보세요.'
        : '사람이 감지되지 않아요. 어깨와 팔이 화면 안에 들어오게 서 보세요.')
    }
    if (now - missingSince > 850 && fsm.phase !== 'LOCKED' && fsm.phase !== 'SEARCHING' && rank.length) {
      rank = []
      selectedId = ''
      renderMatches()
    }
  }
  const before = fsm.phase
  if (references.size) fsm.update(currentPose, now)
  if (fsm.phase === 'TRACKING' && before === 'LOCKED') resetSearch()
  if (currentPose && fsm.phase === 'SEARCHING' && before !== 'SEARCHING') void finishSearch(currentPose)
  if (currentPose && (fsm.phase === 'TRACKING' || fsm.phase === 'HOLDING') && !liveToken && now - lastSearch >= 155 && references.size) {
    lastSearch = now
    postSearch(currentPose, false)
  }
  paintOverlay(cameraOverlay, prefs.skeleton ? currentPose : null, prefs.mirror, 'cover', '#b4ffd4')
  if (fsm.phase !== phaseRendered || now - renderedPoseAt > 95) {
    phaseRendered = fsm.phase
    renderedPoseAt = now
    renderCamera()
  }
}

function renderLibrary() {
  const list = el('photo-list')
  if (!personal.length) {
    const empty = document.createElement('li')
    empty.className = 'field-help'
    empty.textContent = '추가한 사진이 없어요.'
    list.replaceChildren(empty)
  } else {
    list.replaceChildren(...personal.map(ref => {
      const row = document.createElement('li')
      const image = document.createElement('img')
      image.alt = ''
      image.src = ref.src
      const title = document.createElement('span')
      title.className = 'photo-title'
      title.textContent = ref.name
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'button icon-only subtle'
      remove.setAttribute('aria-label', ref.name + ' 삭제')
      remove.innerHTML = icon('trash-2', 16)
      remove.addEventListener('click', async () => {
        remove.disabled = true
        try {
          await deletePhoto(ref.id)
          personal = personal.filter(item => item.id !== ref.id)
          URL.revokeObjectURL(ref.src)
          updateIndex()
          if (fsm.phase === 'LOCKED' && !rank.length) resetSearch()
        } catch {
          remove.disabled = false
          announce('사진을 삭제할 수 없어요. 브라우저 저장 공간을 확인해 주세요.')
        }
      })
      row.append(image, title, remove)
      return row
    }))
  }
  el<HTMLButtonElement>('clear-photos').disabled = !personal.length || importing
}

function importable(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|avif|gif|bmp|heic|heif|svg)$/i.test(file.name)
}

async function importPhotos(files: File[]) {
  if (importing) {
    announce('이전 사진을 처리 중이에요. 잠시 뒤에 다시 추가해 주세요.')
    return
  }
  const images = files.filter(importable)
  if (!images.length) {
    announce('가져올 이미지가 없어요. JPG, PNG 또는 WebP 사진을 선택해 주세요.')
    return
  }
  importing = true
  if (library.open) renderLibrary()
  let added = 0
  let noPose = 0
  let unreadable = 0
  let unsaved = 0
  try {
    await getTracker('IMAGE')
    for (const [i, file] of images.entries()) {
      const message = '사진 처리 중 · ' + (i + 1) + ' / ' + images.length
      announce(message, true)
      const canvas = await downsizePhoto(file).catch(() => null)
      if (!canvas) {
        unreadable++
        continue
      }
      const pose = await inferPhoto(canvas, prefs.hands).catch(() => null)
      if (!pose) {
        noPose++
        continue
      }
      try {
        const stored = {
          ...pose,
          id: 'personal-' + crypto.randomUUID(),
          name: file.name.replace(/\.[^.]+$/, '') || '내 사진',
          source: 'personal' as const,
          blob: await canvasBlob(canvas, 'image/webp', 0.9),
        }
        await savePhoto(stored)
        personal.push(photoReference(stored))
        added++
      } catch {
        unsaved++
      }
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    const summary = ['사진 ' + added + '개 추가']
    if (noPose) summary.push('자세 미감지 ' + noPose + '개')
    if (unreadable) summary.push('파일을 읽을 수 없음 ' + unreadable + '개')
    if (unsaved) summary.push('브라우저 저장 실패 ' + unsaved + '개')
    announce(summary.join(' · '))
  } catch {
    announce('포즈 모델을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  } finally {
    importing = false
    updateIndex()
    if (added && !stream && !rank.length) {
      selectedId = personal.at(-1)!.id
      renderMatches()
    }
  }
}

async function readEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) return new Promise(resolve => (entry as FileSystemFileEntry).file(file => resolve([file]), () => resolve([])))
  if (!entry.isDirectory) return []
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const files: File[] = []
  while (true) {
    const entries = await new Promise<FileSystemEntry[]>(resolve => reader.readEntries(resolve, () => resolve([])))
    if (!entries.length) return files
    const children = await Promise.all(entries.map(readEntry))
    files.push(...children.flat())
  }
}

function isFileDrag(event: DragEvent) {
  return Boolean(event.dataTransfer?.types.includes('Files'))
}

window.addEventListener('dragover', event => {
  if (!isFileDrag(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  el('drop-cover').hidden = false
})
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) el('drop-cover').hidden = true
})
window.addEventListener('drop', async event => {
  if (!isFileDrag(event)) return
  event.preventDefault()
  el('drop-cover').hidden = true
  const transfer = event.dataTransfer!
  const fallback = [...transfer.files]
  const entries = [...transfer.items].map(item => item.webkitGetAsEntry?.()).filter((entry): entry is FileSystemEntry => Boolean(entry))
  const files = entries.length ? (await Promise.all(entries.map(readEntry))).flat() : fallback
  void importPhotos(files)
})

async function toggleFullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen()
  } else if (cameraStage.classList.contains('fallback-fullscreen')) {
    cameraStage.classList.remove('fallback-fullscreen')
  } else if (cameraStage.requestFullscreen) {
    try {
      await cameraStage.requestFullscreen()
    } catch {
      cameraStage.classList.add('fallback-fullscreen')
    }
  } else {
    cameraStage.classList.add('fallback-fullscreen')
  }
  renderCamera()
}

el('exit-fullscreen').addEventListener('click', () => void toggleFullscreen())
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') cameraStage.classList.remove('fallback-fullscreen')
})
el('fullscreen').addEventListener('click', () => void toggleFullscreen())
el('camera-stop').addEventListener('click', stopCamera)
cameraStart.addEventListener('click', () => void startCamera())
el('switch-camera').addEventListener('click', () => {
  const previous = cameraFacing
  cameraFacing = previous === 'user' ? 'environment' : 'user'
  if (stream) void startCamera(previous)
  else {
    renderCamera()
    announce(cameraFacing === 'environment' ? '후면 카메라를 선택했어요.' : '전면 카메라를 선택했어요.')
  }
})

manual.addEventListener('click', () => {
  if (fsm.phase === 'LOCKED' || fsm.phase === 'SEARCHING') resetSearch()
  else if (currentPose && references.size) void finishSearch(currentPose)
})

candidateStrip.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-candidate]')
  if (!button) return
  selectedId = button.dataset.candidate!
  renderMatches()
})

matchImage.addEventListener('load', drawMatchOverlay)
matchImage.addEventListener('error', () => {
  matchImage.hidden = true
  const message = el('no-reference')
  message.textContent = '이 이미지에 다시 접근할 수 없어요. 다른 후보를 선택해 주세요.'
  message.hidden = false
})

exportButton.addEventListener('click', async () => {
  const reference = shownReference()
  const frame = lockedFrame ?? snapshot(video)
  if (!reference || !frame) {
    announce('카메라와 매칭 사진이 준비되면 저장할 수 있어요.')
    return
  }
  const result = rank.find(item => item.id === reference.id)
  const connectedProvider = provider
  exportButton.disabled = true
  try {
    await exportCollage({
      frame,
      reference: reference.src,
      referenceColor: reference.color || '#263e31',
      query: prefs.skeleton ? (lockedPose ?? currentPose) : null,
      match: prefs.referenceSkeleton ? reference : null,
      mirrorCamera: prefs.mirror,
      mirrorReference: targetMirror(result),
    })
    announce('50:50 포즈 콜라주를 저장했어요.')
    if (reference.source === 'web' && connectedProvider?.recordDownload) {
      const signal = new AbortController()
      const timer = window.setTimeout(() => signal.abort(), 4000)
      void connectedProvider.recordDownload(reference.id, signal.signal).catch(() => {}).finally(() => window.clearTimeout(timer))
    }
  } catch {
    announce('이미지를 저장할 수 없어요. 외부 사진이면 이미지 접근 권한을 확인해 주세요.')
  } finally {
    renderCamera()
  }
})

for (const [id, key] of [['mirror', 'mirror'], ['skeleton', 'skeleton'], ['reference-skeleton', 'referenceSkeleton'], ['orientation', 'stacked']] as const) {
  el(id).addEventListener('click', () => {
    prefs[key] = !prefs[key]
    updatePrefs()
  })
}
for (const [id, key] of [['hold-ms', 'hold'], ['sensitivity', 'sensitivity']] as const) {
  el<HTMLInputElement>(id).addEventListener('input', event => {
    prefs[key] = Number((event.target as HTMLInputElement).value)
    updatePrefs()
  })
}
for (const [id, key] of [['face-weight', 'face'], ['hand-weight', 'hands']] as const) {
  el<HTMLInputElement>(id).addEventListener('change', event => {
    prefs[key] = (event.target as HTMLInputElement).checked
    updatePrefs()
    if (key === 'hands' && prefs.hands && stream) void enableHands()
  })
}
el('settings-open').addEventListener('click', () => settings.showModal())
el('library-open').addEventListener('click', () => {
  el('library-status').textContent = ''
  renderLibrary()
  library.showModal()
})
for (const key of ['add-photos', 'library-photos']) el(key).addEventListener('click', () => photoInput.click())
el('add-folder').addEventListener('click', () => folderInput.click())
for (const input of [photoInput, folderInput]) {
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])]
    input.value = ''
    if (files.length) void importPhotos(files)
  })
}
el('clear-photos').addEventListener('click', () => {
  clearDialog.returnValue = ''
  clearDialog.showModal()
})
clearDialog.addEventListener('close', async () => {
  if (clearDialog.returnValue !== 'clear') return
  try {
    await clearPhotos()
    for (const ref of personal) URL.revokeObjectURL(ref.src)
    personal = []
    updateIndex()
    if (fsm.phase === 'LOCKED' && !rank.length) resetSearch()
    announce('추가한 사진을 모두 삭제했어요.')
  } catch {
    announce('사진을 삭제할 수 없어요. 브라우저 저장 공간을 확인해 주세요.')
  }
})

function updateProviderFields() {
  const proxy = providerSelect.value === 'proxy'
  el('provider-fields').hidden = providerSelect.value === 'off'
  el('provider-secret-label').textContent = proxy ? '프록시 URL' : 'API 키'
  providerInput.type = proxy ? 'url' : 'password'
  providerInput.placeholder = proxy ? 'https://example.com/images' : 'API 키를 입력하세요'
}

providerSelect.addEventListener('change', () => {
  providerInput.value = ''
  updateProviderFields()
})
el('connect-provider').addEventListener('click', () => {
  try {
    const kind = providerSelect.value as ProviderKind
    const next = makeProvider(kind, providerInput.value)
    if (kind !== 'off' && !next) throw new Error('API 키 또는 프록시 주소를 입력해 주세요.')
    webController?.abort()
    webController = null
    webTask = null
    webFetched = 0
    external = []
    provider = next
    webQuery = el<HTMLInputElement>('provider-query').value.trim() || 'full body fitness pose'
    updateIndex()
    el('provider-status').textContent = provider
      ? '내 사진/기본 DB + 외부 검색 · ' + providerSelect.selectedOptions[0].textContent
      : '내 사진/기본 DB에서 검색 중 · 외부 검색은 API 키 연결 시 활성화'
    providerFeedback.textContent = provider ? '외부 포즈 후보를 불러오는 중이에요.' : '외부 검색을 껐어요.'
    if (provider) void fetchWeb()
  } catch (error) {
    providerFeedback.textContent = error instanceof Error ? error.message : '연결 정보를 확인해 주세요.'
  }
})

new ResizeObserver(() => {
  paintOverlay(cameraOverlay, prefs.skeleton ? currentPose : null, prefs.mirror, 'cover', '#b4ffd4')
  drawMatchOverlay()
}).observe(el('split'))

window.addEventListener('pagehide', stopCamera)
updatePrefs()
updateProviderFields()

void fetch(asset('pose-index.json')).then(async response => {
  if (!response.ok) throw new Error('기본 인덱스를 읽을 수 없어요.')
  const data = await response.json() as Reference[]
  builtins = data.filter(entry => Array.isArray(entry.landmarks) && entry.landmarks.length === 33)
    .map(entry => ({ ...entry, src: asset(entry.src) }))
}).catch(() => announce('기본 포즈를 불러오지 못했어요. 내 사진을 추가해서 비교할 수 있어요.'))
  .finally(() => {
    indexLoading = false
    updateIndex()
  })
void readPhotos().then(store => {
  personal = [...store.map(photoReference), ...personal.filter(ref => !store.some(item => item.id === ref.id))]
  updateIndex()
}).catch(() => announce('브라우저가 사진 저장소를 열 수 없어요.'))

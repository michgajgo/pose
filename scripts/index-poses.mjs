import { mkdir, readFile, writeFile } from 'node:fs/promises'

const output = new URL('../public/', import.meta.url)
const photoIndex = JSON.parse(await readFile(new URL('./photo-landmarks.json', import.meta.url), 'utf8'))
const dir = new URL('illustrations/', output)
await mkdir(dir, { recursive: true })

// For original vector drawings, the same joint anchors define both the art and the index.
// Tuples are screen-right elbow/wrist, screen-left elbow/wrist, and each knee/ankle.
const poses = [
  ['기본 서기', [364,220,371,282], [276,220,269,282], [345,326,348,405], [295,326,292,405]],
  ['양손 허리', [391,220,350,261], [249,220,290,261], [365,321,385,404], [275,321,255,404]],
  ['양손 들기', [382,144,409,82], [258,144,231,82], [350,330,369,406], [290,330,271,406]],
  ['왼손 들기', [387,130,398,70], [258,218,258,281], [350,323,363,406], [298,323,293,406]],
  ['오른손 인사', [373,217,369,278], [245,185,223,124], [347,330,351,406], [292,330,286,405]],
  ['왼쪽 포인팅', [387,176,441,176], [256,220,290,259], [362,337,386,405], [288,332,274,404]],
  ['양팔 수평', [409,172,476,173], [231,172,164,173], [360,332,384,407], [280,332,256,407]],
  ['한 손 가슴', [380,217,317,214], [254,222,249,276], [344,328,349,405], [288,331,287,405]],
  ['팔짱', [381,220,287,207], [259,220,353,207], [350,332,368,407], [289,332,278,407]],
  ['축하 포즈', [399,179,402,119], [241,179,238,119], [373,325,397,406], [267,325,243,406]],
  ['하이 브이', [407,139,457,105], [233,139,183,105], [368,329,397,406], [272,329,243,406]],
  ['로우 브이', [404,202,450,237], [236,202,190,237], [360,327,381,406], [280,327,259,406]],
  ['오버헤드', [366,130,326,73], [274,130,314,73], [350,329,355,408], [294,329,285,408]],
  ['한쪽 무릎 들기', [404,181,457,189], [237,181,184,189], [399,272,366,337], [293,327,286,406]],
  ['나무 균형', [372,117,324,67], [268,117,316,67], [348,326,343,405], [241,302,334,350]],
  ['사선 킥', [406,191,454,223], [250,189,201,199], [417,267,483,231], [290,327,279,407], -18],
  ['러너', [400,213,373,178], [234,214,272,260], [407,323,388,393], [260,337,207,373], 25],
  ['측면 런지', [407,196,472,177], [259,199,214,226], [426,346,438,410], [256,347,183,406], 28, 51],
  ['전사 자세', [410,172,477,174], [229,173,162,174], [418,314,433,405], [261,338,196,405], 12, 24],
  ['점프 스타', [409,139,464,109], [231,139,176,109], [385,321,434,365], [255,321,206,365], 0, -13],
  ['낮은 스쿼트', [388,228,333,205], [252,228,307,205], [419,338,408,407], [221,338,232,407], 0, 78],
  ['복싱 가드', [375,233,356,164], [270,228,290,156], [363,323,375,407], [276,317,259,400], 7, 15],
  ['허들 스트레칭', [407,245,462,285], [268,236,274,309], [436,340,490,380], [255,341,291,385], 39, 69],
  ['왼쪽으로 기울이기', [414,145,462,142], [260,238,245,292], [354,336,373,406], [281,334,251,408], 39],
  ['오른쪽으로 기울이기', [381,235,399,289], [226,145,181,141], [359,333,390,407], [287,335,270,408], -39],
  ['한쪽 무릎 앉기', [385,231,418,274], [260,226,249,271], [399,317,401,405], [271,379,232,397], 13, 44],
  ['앉아 균형 잡기', [416,208,461,197], [225,207,179,195], [391,344,348,391], [249,344,292,391], 0, 63],
  ['양팔 접기', [380,216,417,172], [260,216,223,172], [356,329,363,405], [284,329,277,405]],
  ['비대칭 웨이브', [390,158,444,193], [257,226,228,182], [354,327,374,404], [286,331,265,404]],
  ['상반신 · 양손 인사', [389,250,424,172], [251,250,216,170], null, null],
  ['상반신 · 생각하는 자세', [386,237,322,142], [248,245,320,250], null, null, 8],
  ['상반신 · 어깨 스트레칭', [389,237,301,189], [247,208,360,190], null, null],
  ['상반신 · 양쪽 포인팅', [391,210,457,186], [249,210,183,186], null, null],
  ['상반신 · 한쪽 손 인사', [399,235,421,156], [243,250,287,282], null, null],
  ['상반신 · 하트', [397,173,327,92], [243,173,313,92], null, null],
]

const colors = ['#bfd9c8', '#b9cce9', '#e9c8aa', '#d2bfe3', '#c7dedc', '#e8bfbe', '#d9d5ac']
const widths = [640, 480]

function character(definition, i) {
  const [name, armA, armB, legA, legB, lean = 0, dip = 0] = definition
  const upper = !legA || !legB
  const rise = dip * 0.68 + (upper ? 15 : 0)
  const logo = [320 + lean, 112 + rise]
  const shoulderA = [355 + lean, 173 + rise]
  const shoulderB = [285 + lean, 173 + rise]
  const hipA = [343, 263 + dip + (upper ? 15 : 0)]
  const hipB = [297, 263 + dip + (upper ? 15 : 0)]
  const elbowA = armA.slice(0, 2)
  const elbowB = armB.slice(0, 2)
  const wristA = armA.slice(2)
  const wristB = armB.slice(2)
  const kneeA = legA?.slice(0, 2) ?? [0, 0]
  const kneeB = legB?.slice(0, 2) ?? [0, 0]
  const ankleA = legA?.slice(2) ?? [0, 0]
  const ankleB = legB?.slice(2) ?? [0, 0]
  const marker = ([x, y], visibility = 1) => ({ x: x / widths[0], y: y / widths[1], z: 0, visibility })
  const wiggle = (x, y) => [logo[0] + x, logo[1] + y]
  const finger = (wrist, elbow, end, offset) => {
    const angle = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0])
    return [wrist[0] + Math.cos(angle) * end - Math.sin(angle) * offset, wrist[1] + Math.sin(angle) * end + Math.cos(angle) * offset]
  }
  const landmarks = [
    ...[[0,3],[7,-7],[9,-7],[11,-7],[-7,-7],[-9,-7],[-11,-7],[21,-3],[-21,-3],[6,11],[-6,11]]
      .map(([x, y]) => marker(wiggle(x, y))),
    ...[shoulderA, shoulderB, elbowA, elbowB, wristA, wristB,
      finger(wristA, elbowA, 12, -4), finger(wristB, elbowB, 12, 4),
      finger(wristA, elbowA, 16, 0), finger(wristB, elbowB, 16, 0),
      finger(wristA, elbowA, 8, 5), finger(wristB, elbowB, 8, -5),
      hipA, hipB].map(point => marker(point)),
    ...[kneeA, kneeB, ankleA, ankleB, [ankleA[0] - 6, ankleA[1] + 8], [ankleB[0] + 6, ankleB[1] + 8],
      [ankleA[0] + 15, ankleA[1] + 12], [ankleB[0] - 15, ankleB[1] + 12]].map(point => marker(point, upper ? 0 : 1)),
  ]
  const skin = ['#a9684e', '#c58d6d', '#e2ad88', '#9f6249'][i % 4]
  const color = colors[i % colors.length]
  const id = 'illustration-' + (i + 1)
  const path = (points, line, stroke) => `<polyline points="${points.join(' ')}" fill="none" stroke="${stroke}" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"/>`
  const leg = (hip, knee, ankle, side) => path([hip, knee, ankle], 30, '#202722') + path([knee, ankle], 19, '#303b32') +
    path([[ankle[0] - side * 5, ankle[1] + 6], [ankle[0] + side * 12, ankle[1] + 11]], 15, '#f3f4e9')
  const arm = (shoulder, elbow, wrist) => path([shoulder, elbow, wrist], 16, skin) + path([shoulder, [(shoulder[0] * 3 + elbow[0]) / 4, (shoulder[1] * 3 + elbow[1]) / 4]], 23, '#25362d') +
    path([wrist, finger(wrist, elbow, 10, 0)], 13, skin)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
  <defs><radialGradient id="bg"><stop stop-color="#f4fff0" stop-opacity=".51"/><stop offset="1" stop-color="#f4fff0" stop-opacity="0"/></radialGradient></defs>
  <rect width="640" height="480" fill="${color}"/><rect width="640" height="480" fill="url(#bg)"/>
  <ellipse cx="320" cy="425" rx="115" ry="10" fill="#1b3928" opacity="${upper ? 0 : 0.16}"/>
  ${upper ? path([hipA, [351, 329], [355, 505]], 35, '#202722') + path([hipB, [289, 329], [285, 505]], 35, '#303b32') : leg(hipB, kneeB, ankleB, -1) + leg(hipA, kneeA, ankleA, 1)}
  ${arm(shoulderB, elbowB, wristB)}${arm(shoulderA, elbowA, wristA)}
  <path d="M${logo[0] - 12},${logo[1] + 20}h24v44h-24z" fill="${skin}"/>
  <path d="M${shoulderB[0] - 7},${shoulderB[1]} Q${logo[0]},${logo[1] + 36} ${shoulderA[0] + 7},${shoulderA[1]}
  Q${hipA[0] + 1},${hipA[1] - 35} ${hipA[0] + 12},${hipA[1] + 9}
  Q320,${hipA[1] + 22} ${hipB[0] - 12},${hipB[1] + 9}
  Q${hipB[0] - 1},${hipB[1] - 35} ${shoulderB[0] - 7},${shoulderB[1]}Z" fill="#26372d"/>
  <ellipse cx="${logo[0]}" cy="${logo[1] - 3}" rx="24" ry="31" fill="#202722"/>
  <ellipse cx="${logo[0]}" cy="${logo[1] + 3}" rx="20" ry="25" fill="${skin}"/>
  <path d="M${logo[0] - 22} ${logo[1] - 2}q3-32 26-24 16 3 18 19-15-4-21-14-8 10-23 17" fill="#202722"/>
  <path d="M${logo[0] - 10} ${logo[1] + 3}h4m12 0h4m-13 11q3 2 6 0" stroke="#352c23" stroke-width="1.25" stroke-linecap="round" fill="none"/>
  </svg>`
  return { svg, entry: { id, name, landmarks, aspect: 4 / 3, src: 'illustrations/' + id + '.svg', source: 'builtin', credit: '오리지널 벡터 · Pose Twin', color } }
}

const illustrations = await Promise.all(poses.map(async (definition, i) => {
  const { svg, entry } = character(definition, i)
  await writeFile(new URL(entry.id + '.svg', dir), svg)
  return entry
}))
const index = [...photoIndex, ...illustrations]
if (index.length < 30 || index.some(entry => entry.landmarks.length !== 33)) {
  throw new Error('The library requires at least 30 complete poses.')
}
await writeFile(new URL('pose-index.json', output), JSON.stringify(index))
console.log('Indexed ' + index.length + ' original poses (' + photoIndex.length + ' photographs, ' + illustrations.length + ' vector references).')

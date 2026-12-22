// Each sheet is a 3×3 grid. Keep existing indices stable for saved profiles and live rooms.
export const avatarSheets = ['people', 'teens']
export const avatarsPerSheet = 9
export const validAvatar = (index) =>
  Number.isInteger(index) && index >= 0 && index < avatarSheets.length * avatarsPerSheet

export const levels = ['สุ่มทุกระดับ', 'ง่าย', 'สบาย ๆ', 'ปานกลาง', 'ยาก', 'ท้าทาย']
export const defaults = {
  capacity: 10,
  deal: 7,
  level: 1,
  limit: 0,
  wrong: 0,
  exchange: -1,
  fewer: 1,
  reveal: 1,
  decoys: 0,
  turn: 0,
  guess: 0,
  countdown: 3,
  showWrong: 3,
  showSwap: 4,
  pause: 1,
  total: 0,
  reconnect: 60,
}
export const ranges = {
  capacity: [2, 10],
  deal: [3, 10],
  level: [0, 5],
  limit: [0, 5],
  wrong: [0, 2],
  exchange: [-1, 2],
  fewer: [0, 1],
  reveal: [0, 1],
  decoys: [0, 2],
  turn: [0, 600],
  guess: [0, 600],
  countdown: [0, 10],
  showWrong: [1, 10],
  showSwap: [1, 10],
  pause: [0, 5],
  total: [0, 120],
  reconnect: [0, 600],
}

import { useState } from 'react'
import {
  Users,
  Layers,
  Timer,
  Hourglass,
  Settings2,
  Save,
  UsersRound,
  Gauge,
  Repeat2,
  XCircle,
  ChevronRight,
} from 'lucide-react'
import { defaults, ranges, levels } from '../../supabase/functions/family-game/options'
import { rules } from '../../supabase/functions/family-game/rules'
import { Header, Friends, Modal } from './Widgets'

const descriptions = [
  'สุ่มจากทั้ง 60 กฎ',
  'ดูสี สัตว์ หรือเลขอย่างเดียว',
  'ดูเป็นกลุ่มหรือรวมสองเงื่อนไข',
  'เทียบกับใบล่าสุด',
  'เทียบหลายเงื่อนไขหรือบวกเลข',
  'จำสองใบล่าสุดหรือนับตำแหน่ง',
]
const labels = {
  level: levels,
  fewer: ['ได้เท่าเดิม', 'ลด 1 ใบ'],
  reveal: ['ซ่อนไพ่', 'เปิดทั้งมือ'],
  exchange: { '-1': 'ลงแทน 1 ใบ', 0: 'ผ่านตา', 1: 'จั่วเพิ่ม 1 ใบ', 2: 'จั่วเพิ่ม 2 ใบ' },
  decoys: ['สุ่มทุกระดับ', 'ระดับเดียวกัน', 'ตัดออกง่าย'],
}

export function RuleList({ level = 0 }) {
  return (
    <details className="fg-rules">
      <summary>ดูกฎลับ{level ? 'ระดับ' + levels[level] + ' 12' : 'ทั้ง 60'} ข้อ</summary>
      <p>นับใบเปิดเป็นตำแหน่งที่ 1 แล้วนับต่อเฉพาะใบที่ผ่าน คำว่า “เดิม” หมายถึงใบล่าสุด</p>
      {levels.map(
        (name, i) =>
          i > 0 &&
          (!level || level === i) && (
            <div key={name}>
              <strong>
                {i} · {name} — {descriptions[i]}
              </strong>
              <ol>
                {rules
                  .filter(([n]) => n === i)
                  .map(([, text]) => (
                    <li key={text}>{text}</li>
                  ))}
              </ol>
            </div>
          ),
      )}
    </details>
  )
}

export default function Settings({ room, onBack, onSave, busy }) {
  const [config, set] = useState(room?.settings || defaults)
  const [advanced, show] = useState(false)
  const [editing, edit] = useState(null)
  const change = (key, n) => set({ ...config, [key]: n })
  function field(key, title, icon = Timer) {
    const Icon = icon
    const value = config[key]
    const [min, max] = ranges[key]
    const floor = key === 'capacity' ? Math.max(min, room?.players.length || 0) : min
    const unit = key === 'limit' ? 'ใบ' : key === 'total' ? 'นาที' : 'วินาที'
    let control
    if (['capacity', 'deal'].includes(key)) {
      control = (
        <div className="fg-step">
          <button disabled={value <= floor} aria-label={'ลด' + title} onClick={() => change(key, value - 1)}>
            −
          </button>
          <b>{value}</b>
          <button disabled={value >= max} aria-label={'เพิ่ม' + title} onClick={() => change(key, value + 1)}>
            +
          </button>
        </div>
      )
    } else if (key === 'wrong') {
      control = (
        <div className="fg-options">
          {[0, 1, 2].map((n) => (
            <button key={n} aria-pressed={n === value} onClick={() => change(key, n)}>
              {n} ใบ
            </button>
          ))}
        </div>
      )
    } else {
      const options =
        max <= 10
          ? Array.from({ length: max - min + 1 }, (_, i) => i + min)
          : [...new Set([0, 5, 10, 15, 20, 30, 60, 120, value])].sort((a, b) => a - b)
      control = (
        <select
          aria-label={title}
          value={value}
          onChange={(e) => {
            if (e.target.value === 'custom') edit({ key, title, unit, max })
            else change(key, +e.target.value)
          }}
        >
          {options.map((n) => (
            <option key={n} value={n}>
              {labels[key]
                ? labels[key][n]
                : !n && !['countdown', 'pause'].includes(key)
                  ? 'ไม่จำกัด'
                  : n + ' ' + unit}
            </option>
          ))}
          {max > 10 && <option value="custom">กำหนดเอง</option>}
        </select>
      )
    }
    return (
      <div className="fg-setting">
        <Icon />
        <span>
          {title}
          {key === 'capacity' && <small>2–10 คน</small>}
        </span>
        {control}
      </div>
    )
  }
  return (
    <>
      {editing && (
        <Modal close={() => edit(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              change(editing.key, Number(new FormData(event.currentTarget).get('duration')))
              edit(null)
            }}
          >
            <h2>{editing.title}</h2>
            <label>
              1–{editing.max} {editing.unit}
              <input
                className="fg-duration"
                name="duration"
                type="number"
                inputMode="numeric"
                defaultValue={config[editing.key] || ''}
                required
                min={1}
                max={editing.max}
              />
            </label>
            <button className="fg-btn" type="submit">
              บันทึก
            </button>
          </form>
        </Modal>
      )}
      <Header
        title={advanced ? 'ตั้งค่าขั้นสูง' : 'ตั้งค่าห้อง'}
        back={() => (advanced ? show(false) : onBack())}
      />
      <Friends />
      <section className="fg-paper">
        {advanced ? (
          <>
            <h2>การลงการ์ด</h2>
            {field('limit', 'ลงได้ครั้งละ', Layers)}
            {field('wrong', 'ลงผิด จั่วเพิ่ม', XCircle)}
            <h2>เปลี่ยนทั้งมือ</h2>
            {field('reveal', 'ให้คนอื่นดู', Layers)}
            {field('fewer', 'ลงไม่ได้จริง', Repeat2)}
            {field('exchange', 'ขอเปลี่ยนผิด', Repeat2)}
            {config.exchange === -1 && (
              <p className="fg-info">กรรมการลงใบที่ผ่านให้ 1 ใบ แล้วจั่วทดแทน 1 ใบ</p>
            )}
            <h2>ทายกฎลับ</h2>
            {field('decoys', 'ตัวหลอก 2 ข้อ', Layers)}
            {config.decoys === 2 && (
              <p className="fg-info">เลือกกฎที่ขัดกับไพ่บนโต๊ะก่อน ถ้ามีไม่พอจะสุ่มเพิ่ม</p>
            )}
            <h2>เวลา</h2>
            {field('countdown', 'ก่อนเริ่มเกม')}
            {field('showWrong', 'แสดงการ์ดผิด')}
            {field('showSwap', 'ผลเปลี่ยนการ์ด')}
            {field('pause', 'เปลี่ยนตา')}
            {field('total', 'เวลารวม')}
            {field('reconnect', 'รอคนหลุด')}
            <p className="fg-info">ทายผิด ส่งต่อให้คนถัดไป ไม่ต้องจั่วเพิ่ม</p>
            <button className="fg-btn" onClick={() => show(false)}>
              <Save /> บันทึก
            </button>
          </>
        ) : (
          <>
            {field('capacity', 'จำนวนผู้เล่น', Users)}
            {field('deal', 'การ์ดเริ่มต้น', Layers)}
            {field('level', 'ระดับความยาก', Gauge)}
            <div className="fg-level">{descriptions[config.level]}</div>
            <RuleList level={config.level} />
            {field('turn', 'เวลาต่อคน')}
            {field('guess', 'เวลาทายกฎ', Hourglass)}
            <button className="fg-setting" onClick={() => show(true)}>
              <Settings2 />
              <span>
                ตั้งค่าเพิ่มเติม<small>ลงไพ่ · เปลี่ยนทั้งมือ · ทายกฎ · เวลา</small>
              </span>
              <ChevronRight />
            </button>
            <button disabled={busy} className="fg-btn" onClick={() => onSave(config)}>
              <UsersRound />
              {room ? 'บันทึกการตั้งค่า' : 'สร้างห้อง'}
            </button>
          </>
        )}
      </section>
    </>
  )
}

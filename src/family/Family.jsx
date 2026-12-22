import { useState, useRef, useCallback } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  Copy,
  Crown,
  LockKeyhole,
  Pencil,
  Play as Triangle,
  Settings as Gear,
  Share2,
  Users,
  UserPlus,
} from 'lucide-react'
import { Avatar, Cards, Friends, Header, Modal, Scanner } from './Widgets'
import Settings, { RuleList } from './Settings'
import Play from './Play'
import { invitation, inviteLink, useRoom } from './useRoom'
import {
  avatarSheets,
  avatarsPerSheet,
  validAvatar,
  levels,
} from '../../supabase/functions/family-game/options'
import '@fontsource/mali/700.css'
import './family.css'

function Lobby({ room, settings, leave, send, busy, notify, saveProfile, error }) {
  const [editing, setEditing] = useState(false)
  const { code, players, me } = room
  const host = players[0].id === me
  const ready = players.filter((p) => p.ready).length
  const self = players.find((p) => p.id === me)
  const edit = () => {
    notify('')
    setEditing(true)
  }
  const link = inviteLink(code)
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value)
      notify('คัดลอกแล้ว')
    } catch {
      window.prompt('คัดลอกเพื่อชวนเพื่อน', value)
    }
  }
  async function share() {
    if (!navigator.share) return copy(link)
    try {
      await navigator.share({ title: 'ใครไม่รู้', text: 'มาเล่นด้วยกัน รหัสห้อง ' + code, url: link })
    } catch (error) {
      if (error.name !== 'AbortError') void copy(link)
    }
  }
  return (
    <>
      <Header
        title="ห้องรอ"
        back={leave}
        right={
          host && (
            <button className="fg-wood fg-circle" aria-label="ตั้งค่าห้อง" onClick={settings}>
              <Gear />
            </button>
          )
        }
      />
      <Friends />
      <section className="fg-paper fg-lobby">
        <div className="fg-invite">
          <QRCodeSVG value={link} level="M" marginSize={3} fgColor="#331c0b" size={180} />
          <div>
            รหัสห้อง
            <button className="fg-code" aria-label="คัดลอกรหัสห้อง" onClick={() => copy(code)}>
              {code} <Copy />
            </button>
            <button className="fg-btn mint" onClick={share}>
              <Share2 />
              ชวนเพื่อน
            </button>
          </div>
        </div>
        <div className="fg-row fg-lobby-heading">
          <h2>
            ผู้เล่น {players.length}/{room.settings.capacity}
          </h2>
          <button className="fg-link" disabled={busy} onClick={edit}>
            <Pencil />
            แก้ไขโปรไฟล์
          </button>
        </div>
        <div className="fg-seats crowded">
          {Array.from({ length: room.settings.capacity }, (_, i) => {
            const p = players[i]
            const Seat = p?.id === me ? 'button' : 'div'
            return p ? (
              <Seat
                key={p.id}
                {...(p.id === me
                  ? {
                      className: 'active',
                      onClick: edit,
                      disabled: busy,
                      'aria-label': 'แก้ไขโปรไฟล์ของ ' + p.name,
                    }
                  : {})}
              >
                <Avatar index={p.avatar} />
                {!i && <Crown />}
                {p.ready && <Check />}
                <strong>{p.name}</strong>
                {p.away && <small>รอเน็ต</small>}
              </Seat>
            ) : (
              <button key={i} aria-label="ชวนเพื่อน" onClick={share}>
                +
              </button>
            )
          })}
        </div>
        <div className="fg-level">
          {levels[room.settings.level]} · คนละ {room.settings.deal} ใบ ·{' '}
          {room.settings.reveal ? 'ขอเปลี่ยนแล้วเปิดทั้งมือ' : 'ขอเปลี่ยนแบบซ่อนไพ่'}
        </div>
        <p className="fg-info">พร้อมแล้ว {ready} คน</p>
        {host ? (
          <button
            className="fg-btn"
            disabled={busy || ready < 2 || ready !== players.length}
            onClick={() => send('start')}
          >
            <Triangle />
            เริ่มเกม
          </button>
        ) : (
          <button
            className="fg-btn"
            disabled={busy}
            onClick={() => send('ready', { ready: !self.ready, setup: room.setup })}
          >
            {self.ready ? 'ยกเลิกพร้อม' : 'พร้อมเล่น'}
          </button>
        )}
      </section>
      {editing && (
        <ProfileEditor
          self={self}
          players={players}
          busy={busy}
          error={error}
          save={saveProfile}
          close={() => setEditing(false)}
        />
      )}
    </>
  )
}

function Help({ close }) {
  return (
    <Modal close={close}>
      <Friends />
      <h2>วิธีเล่นใครไม่รู้</h2>
      <ol className="fg-help">
        <li>เริ่มด้วยไพ่คนละ 7 ใบ ดูใบเปิดแล้วลองหากฎลับจากสัตว์ สี เลข หรือลำดับ</li>
        <li>แตะเลือกหนึ่งใบหรือหลายใบตามลำดับ แตะซ้ำเพื่อยกเลิก ถ้าลงผิดแม้แต่ใบเดียวจะได้คืนทั้งชุด</li>
        <li>
          ถ้าคิดว่าลงไม่ได้ ให้ขอเปลี่ยนโดยเปิดทั้งมือ ถ้าคิดถูกจะได้ไพ่ใหม่น้อยลง 1 ใบ
          ถ้าเหลือใบเดียวจะได้ทายกฎเลย
        </li>
        <li>ถ้ายังลงได้ กรรมการจะลงให้ 1 ใบ แล้วจั่วใบใหม่ให้แทน</li>
        <li>
          ไพ่หมดมือได้ทายก่อน เลือก 1 ใน 3 ข้อเป็นความลับ ถ้าผิดหรือหมดเวลา ส่งชุดเดิมให้คนถัดไป
          ใครทายถูกชนะทันที
        </li>
      </ol>
      <p>เจ้าของห้องปรับกติกาได้ ถ้าเปิดเวลารวม เมื่อครบเวลาคนที่เหลือไพ่น้อยที่สุดจะได้ทายก่อน</p>
      <RuleList />
      <button className="fg-btn" onClick={close}>
        เข้าใจแล้ว
      </button>
    </Modal>
  )
}

const portraits = {
  teens: [
    'หูฟังสีฟ้า',
    'ผมม่วงติดดาว',
    'หมวกแก๊ปขาว',
    'สปอร์ตสีชมพู',
    'หมวกไหมพรม',
    'แว่นสีมิ้นต์',
    'ผมสีเงิน',
    'โบเหลือง',
    'ฮู้ดแดง',
  ],
  people: ['หมวกฟาง', 'เสื้อฟ้า', 'ผมมวย', 'หมวกเหลือง', 'คุณตา', 'คุณยาย', 'ผมหยิก', 'ผมแกละ', 'หมวกเขียว'],
}

function Portraits({ selected, choose, initialSheet = 'teens' }) {
  const [sheet, setSheet] = useState(initialSheet)
  const offset = avatarSheets.indexOf(sheet) * avatarsPerSheet
  return (
    <>
      <div className="fg-categories" role="group" aria-label="ชุดรูปโปรไฟล์">
        {Object.keys(portraits).map((key) => (
          <button type="button" key={key} aria-pressed={key === sheet} onClick={() => setSheet(key)}>
            {key === 'teens' ? 'วัยรุ่น' : 'ครอบครัว'}
          </button>
        ))}
      </div>
      <div className="fg-portraits">
        {portraits[sheet].map((label, i) => (
          <button
            type="button"
            key={label}
            aria-label={label}
            aria-pressed={selected === offset + i}
            onClick={() => choose(offset + i)}
          >
            <Avatar index={offset + i} />
            {selected === offset + i && <Check />}
          </button>
        ))}
      </div>
    </>
  )
}

function ProfileEditor({ self, players, save, close, busy, error }) {
  const [name, setName] = useState(self.name)
  const [avatar, pick] = useState(self.avatar)
  const trimmed = name.trim()
  const duplicate = players.some((p) => p.id !== self.id && p.name === trimmed)
  const invalid = !trimmed ? 'กรุณาใส่ชื่อเล่น' : duplicate ? 'ชื่อนี้มีคนใช้แล้ว' : ''
  const disabled = busy || !!invalid || (trimmed === self.name && avatar === self.avatar)
  async function submit(event) {
    event.preventDefault()
    if (!disabled && (await save(trimmed, avatar))) close()
  }
  return (
    <Modal
      close={() => {
        if (!busy) close()
      }}
    >
      <h2>แก้ไขโปรไฟล์</h2>
      <form className="fg-editor" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="fg-profile fg-wood">
            <Avatar index={avatar} />
            <label>
              ชื่อเล่น
              <input
                maxLength={16}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!invalid}
              />
              <Pencil />
            </label>
          </div>
          <Portraits
            selected={avatar}
            choose={pick}
            initialSheet={avatarSheets[Math.floor(self.avatar / avatarsPerSheet)]}
          />
          {(invalid || error) && <p role="alert">{invalid || error}</p>}
          <div className="fg-actions">
            <button type="button" className="fg-btn light" onClick={close}>
              ยกเลิก
            </button>
            <button type="submit" className="fg-btn" disabled={disabled}>
              {busy ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}

export default function Family() {
  const { room, send, clock, busy, error, setError, offline, forget } = useRoom()
  const [screen, go] = useState(invitation ? 'entry' : 'menu')
  const [modal, open] = useState('')
  const [name, setName] = useState(() => localStorage.getItem('farm-name') || '')
  const [avatar, pick] = useState(() => {
    const saved = Number(localStorage.getItem('farm-avatar'))
    return validAvatar(saved) ? saved : 0
  })
  const [code, setCode] = useState(invitation)
  const audio = useRef(null)
  const close = () => open('')
  const scan = useCallback((value) => {
    setCode(value)
    open('')
  }, [])
  const leave = () => open('leave')
  function sound(e) {
    if (!e.target.closest('button') || localStorage.getItem('farm-sound') === 'off' || !window.AudioContext)
      return
    const ctx = (audio.current ??= new AudioContext())
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.setValueAtTime(560, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(820, ctx.currentTime + 0.09)
    gain.gain.setValueAtTime(0.055, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.12)
  }
  function profile() {
    if (!name.trim()) {
      setError('ใส่ชื่อเล่นก่อนนะ')
      return false
    }
    localStorage.setItem('farm-name', name.trim())
    return true
  }
  async function save(settings) {
    const ok = room ? await send('settings', { settings }) : await send('create', { name, avatar, settings })
    if (ok) go('entry')
  }
  async function saveProfile(name, avatar) {
    if (!(await send('profile', { name, avatar }))) return false
    setName(name)
    pick(avatar)
    localStorage.setItem('farm-name', name)
    localStorage.setItem('farm-avatar', avatar)
    return true
  }
  const playing = room && ['play', 'guess'].includes(room.phase)
  const settings =
    screen === 'settings' && (!room || (room.phase === 'lobby' && room.players[0].id === room.me))
  return (
    <div className="fg-root" onClickCapture={sound}>
      <main className={'fg-main' + (playing ? ' fg-playing' : '')} key={room?.phase || screen}>
        {settings ? (
          <Settings room={room} busy={busy} onSave={save} onBack={() => go('entry')} />
        ) : room?.phase === 'lobby' ? (
          <Lobby
            room={room}
            saveProfile={saveProfile}
            error={offline ? 'กำลังเชื่อมต่อใหม่ กรุณาลองอีกครั้ง' : error}
            busy={busy}
            send={send}
            notify={setError}
            leave={leave}
            settings={() => go('settings')}
          />
        ) : room ? (
          <Play room={room} clock={clock} send={send} busy={busy} onLeave={leave} />
        ) : screen === 'menu' ? (
          <>
            <Header title="Family Games" back={() => location.assign(location.pathname)} />
            <section className="fg-feature fg-wood">
              <div className="fg-meadow">
                <h2>ใครไม่รู้</h2>
                <span>
                  <Users /> 2–10 คน
                </span>
                <Friends />
                <Cards cards={[0, 26, 52, 78]} />
              </div>
              <button className="fg-btn" onClick={() => go('entry')}>
                <Triangle fill="currentColor" />
                เล่นเกม
              </button>
            </section>
            <div className="fg-soon">
              {['🥕', '🌽'].map((icon) => (
                <div className="fg-wood" key={icon}>
                  <span>
                    {icon}
                    <LockKeyhole />
                  </span>
                  เร็ว ๆ นี้
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <Header title="ใครไม่รู้" back={() => go('menu')} />
            <Friends />
            <section className="fg-paper fg-entry">
              <div className="fg-profile fg-wood">
                <button aria-label="เลือกรูปโปรไฟล์" onClick={() => open('avatar')}>
                  <Avatar index={avatar} />
                  <Camera />
                </button>
                <label>
                  ชื่อเล่น
                  <input
                    maxLength={16}
                    placeholder="ใส่ชื่อเล่น"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <Pencil />
                </label>
              </div>
              <button className="fg-btn" disabled={busy} onClick={() => profile() && go('settings')}>
                <UserPlus />
                สร้างห้อง
              </button>
              <div className="fg-or">หรือ</div>
              <h2>เข้าร่วมห้อง</h2>
              <input
                className="fg-digits"
                type="text"
                inputMode="numeric"
                aria-label="รหัสห้อง 6 หลัก"
                placeholder="------"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                className="fg-btn mint"
                disabled={busy || code.length !== 6}
                onClick={() => profile() && send('join', { name, avatar, code })}
              >
                <ArrowRight />
                เข้าห้อง
              </button>
              <button className="fg-btn light" onClick={() => open('scan')}>
                <Camera />
                สแกน QR Code
              </button>
              <button className="fg-link" onClick={() => open('help')}>
                <BookOpen />
                วิธีเล่น
              </button>
            </section>
          </>
        )}
      </main>
      {offline && (
        <button className="fg-toast" onClick={leave}>
          กำลังเชื่อมต่อใหม่ · ออกจากห้อง
        </button>
      )}
      {error && (
        <div className="fg-toast" role="status">
          {error}
        </div>
      )}
      {modal === 'help' && <Help close={close} />}
      {modal === 'scan' && <Scanner close={close} onRead={scan} />}
      {modal === 'avatar' && (
        <Modal close={close}>
          <h2>เลือกรูปโปรไฟล์</h2>
          <Portraits
            selected={avatar}
            choose={(index) => {
              pick(index)
              localStorage.setItem('farm-avatar', index)
              close()
            }}
          />
        </Modal>
      )}
      {modal === 'leave' && (
        <Modal close={close}>
          <h2>ออกจากห้อง?</h2>
          <p>ถ้าเหลือคนเดียว เกมจะกลับไปห้องรอ</p>
          <button className="fg-btn" onClick={close}>
            เล่นต่อ
          </button>
          <button
            className="fg-btn mint"
            disabled={busy}
            onClick={async () => {
              if (offline) forget()
              else await send('leave')
              close()
              go('entry')
            }}
          >
            ออกจากห้อง
          </button>
        </Modal>
      )}
    </div>
  )
}

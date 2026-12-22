import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Volume2, VolumeX, X } from 'lucide-react'
import { avatarSheets, avatarsPerSheet } from '../../supabase/functions/family-game/options'

export function Header({ title, back, right, compact = false }) {
  const [sound, setSound] = useState(() => localStorage.getItem('farm-sound') !== 'off')
  function toggle() {
    localStorage.setItem('farm-sound', sound ? 'off' : 'on')
    setSound(!sound)
  }
  return (
    <header className={'fg-top' + (compact ? ' compact' : '')}>
      <button className="fg-wood fg-circle" onClick={back} aria-label="ย้อนกลับ">
        <ArrowLeft />
      </button>
      <h1 className="fg-wood">
        {title === 'ใครไม่รู้' && <small>Family Games</small>}
        {title}
      </h1>
      {right || (
        <button className="fg-wood fg-circle" onClick={toggle} aria-label={sound ? 'ปิดเสียง' : 'เปิดเสียง'}>
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
      )}
    </header>
  )
}

export function Friends() {
  return <img className="fg-friends" src="/family/friends.webp" alt="" draggable="false" />
}

export function Avatar({ index }) {
  const sheet = avatarSheets[Math.floor(index / avatarsPerSheet)]
  const cell = index % avatarsPerSheet
  return (
    <span
      aria-hidden="true"
      className="fg-avatar"
      style={{
        backgroundImage: `url(/family/${sheet}.webp)`,
        backgroundPosition: (cell % 3) * 50 + '% ' + Math.floor(cell / 3) * 50 + '%',
      }}
    />
  )
}

export function Cards({ cards, pick, selection = [], latest = false, highlight, disabled = false }) {
  return (
    <div className="fg-cards">
      {cards.map((id, i) => {
        const animal = Math.floor(id / 20) % 4
        const color = Math.floor(id / 5) % 4
        const number = (id % 5) + 1
        const order = selection.indexOf(id) + 1
        const Tag = pick ? 'button' : 'div'
        const label =
          ['หมา', 'แพนด้า', 'ไก่', 'วัว'][animal] +
          ' ' +
          ['แดง', 'น้ำเงิน', 'เขียว', 'เหลือง'][color] +
          ' ' +
          number
        return (
          <Tag
            key={id}
            aria-label={label}
            aria-pressed={pick ? !!order : undefined}
            className={
              'fg-card suit-' +
              color +
              ((latest && i === cards.length - 1) || id === highlight ? ' latest' : '') +
              (order ? ' selected' : '')
            }
            disabled={pick ? disabled : undefined}
            onClick={pick ? () => pick(id) : undefined}
          >
            <b>{number}</b>
            <i
              style={{ backgroundPosition: (animal % 2) * 100 + '% ' + Math.floor(animal / 2) * 100 + '%' }}
            />
            {!!order && <em>{order}</em>}
          </Tag>
        )
      })}
    </div>
  )
}

export function Modal({ children, close }) {
  const dialog = useRef(null)
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="fg-dialog fg-paper"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <button className="fg-close" aria-label="ปิด" onClick={close}>
        <X />
      </button>
      {children}
    </dialog>
  )
}

export function Scanner({ onRead, close }) {
  const video = useRef(null)
  const [message, setMessage] = useState('จัด QR Code ให้อยู่กลางกล้อง')
  useEffect(() => {
    let alive = true
    let scanner
    import('qr-scanner')
      .then(async ({ default: QrScanner }) => {
        if (!alive) return
        scanner = new QrScanner(
          video.current,
          ({ data }) => {
            const code = data.match(/(?:^|[?&]family=)([0-9]{6})(?:$|&)/)?.[1]
            if (code) onRead(code)
            else setMessage('กรุณาสแกน QR ของห้องเกม')
          },
          { returnDetailedScanResult: true },
        )
        await scanner.start()
        if (!alive) scanner.destroy()
      })
      .catch(() => alive && setMessage('เปิดกล้องไม่ได้ กรุณาอนุญาตกล้องบน HTTPS หรือกรอกรหัสห้อง'))
    return () => {
      alive = false
      scanner?.destroy()
    }
  }, [onRead])
  return (
    <Modal close={close}>
      <h2>สแกน QR Code</h2>
      <video ref={video} muted playsInline className="fg-video" />
      <p>{message}</p>
    </Modal>
  )
}

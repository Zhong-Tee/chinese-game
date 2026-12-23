import { useContext, useState } from 'react'
import { BellRing, Clock, Maximize2, Shuffle, Layers, Trophy, RotateCcw, House } from 'lucide-react'
import { turnKey } from './feedback'
import { FeedbackContext } from './useFeedback'
import { Header, Avatar, Cards, Modal, Friends } from './Widgets'

function timeLabel(deadline, now) {
  if (!deadline) return '∞'
  const t = Math.max(0, Math.ceil((deadline - now) / 1000))
  return [Math.floor(t / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

function Notice({ room, now, active }) {
  const { notice, players, settings } = room
  const from = players.find((x) => x.id === notice.from)
  const text = {
    start: 'เตรียมตัวให้พร้อม',
    timeout: 'หมดเวลา',
    miss: 'ยังไม่ถูกนะ',
    pass: 'ลงผ่าน ' + notice.count + ' ใบ',
    invalid: 'ไม่ผ่าน คืนการ์ดทั้งชุด',
    swap: 'เปลี่ยนการ์ดแล้ว',
    denied: 'ยังมีการ์ดที่ลงได้',
  }
  const penalty =
    notice.kind === 'invalid' ? settings.wrong : notice.kind === 'denied' ? Math.max(0, settings.exchange) : 0
  return (
    <div className="fg-shade" role="status">
      <div className="fg-paper fg-notice">
        <Friends />
        <h2>{text[notice.kind]}</h2>
        {notice.cards && <Cards cards={notice.cards} highlight={notice.played} />}
        {notice.kind === 'swap' && (
          <p>
            {room.phase === 'guess'
              ? 'หมดมือแล้ว ได้ทายกฎก่อน!'
              : settings.fewer
                ? 'รับไพ่ใหม่น้อยลง 1 ใบ'
                : 'รับไพ่ใหม่เท่าเดิม'}
          </p>
        )}
        {notice.played != null && <p>กรรมการลงให้ 1 ใบ แล้วจั่วทดแทน 1 ใบ</p>}
        <div className="fg-transfer">
          {from && from.id !== active.id && (
            <>
              <div>
                <Avatar index={from.avatar} />
                {from.name}
              </div>
              ➜
            </>
          )}
          <div>
            <Avatar index={active.avatar} />
            {active.name}
          </div>
        </div>
        {notice.kind === 'miss' && <p>ส่งสิทธิ์ทายต่อ ไม่ต้องจั่วเพิ่ม</p>}
        {!!penalty && <p>จั่วเพิ่ม {penalty} ใบ</p>}
        <b>เริ่มใน {Math.ceil((room.unlock - now) / 1000)} วินาที</b>
      </div>
    </div>
  )
}

function TurnAlert({ room, prompt, clock }) {
  const { preferences } = useContext(FeedbackContext)
  const deadline = Math.min(room.until || Infinity, room.end || Infinity)
  const [started] = useState(clock)
  const [popup] = useState(preferences.popup && deadline - started >= 5000)
  const [closed, dismiss] = useState(false)
  if (!popup)
    return (
      <div role="status" className="fg-turn-alert">
        <BellRing />
        {prompt}
      </div>
    )
  const timed = Number.isFinite(deadline)
  if (closed || (timed && clock - started >= Math.min(2000, (deadline - started) / 5))) return null
  const player = room.players.find((p) => p.id === room.me)
  const close = () => dismiss(true)
  return (
    <Modal close={close} className="fg-turn-popup" label={prompt}>
      <div className="fg-turn-portrait">
        <Avatar index={player.avatar} />
        <BellRing aria-hidden="true" />
      </div>
      <strong>{player.name}</strong>
      <h2>{prompt}</h2>
      {timed && <p>เหลือเวลา {timeLabel(deadline, clock)}</p>}
      <button className="fg-btn mint" onClick={close}>
        {room.phase === 'guess' ? 'ไปทายกฎ' : 'ไปเลือกไพ่'}
      </button>
    </Modal>
  )
}

function Turn({ room, clock, send, busy, myTurn, prompt }) {
  const [selection, set] = useState([])
  const [index, choose] = useState(-1)
  const [full, expand] = useState(false)
  const [trading, confirmTrade] = useState(false)
  const { players, me, phase, settings, board, hand, active, until, end, unlock } = room
  const current = players.find((p) => p.id === active)
  const mine = active === me
  const guess = phase === 'guess'
  const blocked = busy || clock < unlock || (until > 0 && clock >= until) || (end > 0 && clock >= end)
  const pick = (id) => {
    if (selection.includes(id)) set(selection.filter((x) => x !== id))
    else if (!settings.limit || selection.length < settings.limit) set([...selection, id])
    else if (settings.limit === 1) set([id])
  }
  return (
    <>
      {!guess && (
        <div className={'fg-seats' + (players.length > 5 ? ' crowded' : '')}>
          {players.map((p) => (
            <div key={p.id} className={p.id === active ? 'active' : ''}>
              <Avatar index={p.avatar} />
              <strong>{p.id === me ? 'คุณ' : p.name}</strong>
              <small className={p.away ? 'fg-away' : 'fg-count'}>{p.away ? 'รอเน็ต' : p.count + ' ใบ'}</small>
            </div>
          ))}
        </div>
      )}
      <div className={'fg-turn fg-wood' + (myTurn ? ' fg-mine' : '')}>
        <strong>{myTurn ? prompt : mine ? 'เตรียมตัว' : 'ตา ' + current.name}</strong>
        <span>
          <Clock />
          {timeLabel(until, Math.max(unlock, clock))}
        </span>
      </div>
      {!!end && <small className="fg-total">เวลารวมที่เหลือ {timeLabel(end, clock)}</small>}
      <section className="fg-paper fg-board">
        <div className="fg-row">
          <h2>การ์ดที่ผ่าน</h2>
          <button onClick={() => expand(true)} aria-label="ดูการ์ดทั้งหมด">
            <Maximize2 /> {board.length}
          </button>
        </div>
        <Cards cards={board.slice(-15)} latest />
        {board.length === 1 && <div className="fg-hint">เริ่มจากใบนี้ ลองหากฎลับจากสัตว์ สี หรือเลข</div>}
      </section>
      <div className="fg-dock">
        {guess && !mine ? (
          <section className="fg-paper fg-guess">
            <h2>รอ {current.name} ทายกฎ</h2>
            <p>ถ้าทายผิด คนถัดไปจะได้เลือกจาก 3 ข้อเดิม</p>
          </section>
        ) : guess ? (
          <section className="fg-paper fg-guess">
            <h2>กฎลับคือข้อไหน?</h2>
            {room.options.map((label, i) => (
              <button
                key={label}
                aria-pressed={index === i}
                disabled={!mine || blocked}
                onClick={() => choose(i)}
              >
                {'กขค'[i]} · {label}
              </button>
            ))}
            <button
              className="fg-btn"
              disabled={!mine || blocked || index < 0}
              onClick={() => send('guess', { index })}
            >
              ยืนยันคำตอบ
            </button>
          </section>
        ) : (
          <>
            <section className="fg-wood fg-hand">
              <h2>
                การ์ดในมือ · {hand.length} ใบ {settings.limit > 0 && ' (ลงได้ ' + settings.limit + ')'}
              </h2>
              <div className="fg-scroll">
                <Cards cards={hand} pick={pick} selection={selection} disabled={!mine || blocked} />
              </div>
            </section>
            <div className="fg-actions">
              <button className="fg-btn mint" disabled={!mine || blocked} onClick={() => confirmTrade(true)}>
                <Shuffle />
                เปลี่ยนการ์ด
              </button>
              <button
                className="fg-btn"
                disabled={!mine || blocked || !selection.length}
                onClick={() => send('play', { cards: selection })}
              >
                <Layers />
                ลงการ์ด ({selection.length})
              </button>
            </div>
          </>
        )}
      </div>
      {trading && (
        <Modal close={() => confirmTrade(false)}>
          <h2>ไม่มีใบไหนลงได้เลยใช่ไหม?</h2>
          <Cards cards={hand} />
          <p>
            {settings.reveal
              ? 'ทุกคนจะเห็นไพ่ในมือชุดนี้ ' + settings.showSwap + ' วินาที'
              : 'คนอื่นจะไม่เห็นไพ่ทั้งมือ'}
          </p>
          <p>
            ถ้าคิดถูก{' '}
            {settings.fewer && hand.length === 1
              ? 'ได้ทายกฎทันที'
              : 'รับไพ่ใหม่ ' + (hand.length - settings.fewer) + ' ใบ'}
          </p>
          <p>
            ถ้ายังลงได้{' '}
            {settings.exchange === -1
              ? 'กรรมการจะลงให้ 1 ใบ แล้วจั่วทดแทน'
              : settings.exchange
                ? 'ต้องจั่วเพิ่ม ' + settings.exchange + ' ใบ'
                : 'ผ่านตาโดยไม่เปลี่ยนไพ่'}
          </p>
          <button className="fg-btn" disabled={blocked || !mine} onClick={() => send('swap')}>
            ยืนยันเปลี่ยนทั้งมือ
          </button>
          <button className="fg-btn mint" onClick={() => confirmTrade(false)}>
            กลับไปเลือกไพ่
          </button>
        </Modal>
      )}
      {full && (
        <Modal close={() => expand(false)}>
          <h2>การ์ดที่ผ่าน · {board.length} ใบ</h2>
          <Cards cards={board} latest />
        </Modal>
      )}
      {room.notice && clock < unlock && <Notice room={room} now={clock} active={current} />}
    </>
  )
}

export default function Play({ room, onLeave, ...props }) {
  const { winner, phase, me, players, answer, board } = room
  const host = players[0].id === me
  if (phase === 'won')
    return (
      <>
        <Header title="รู้แล้ว!" back={onLeave} />
        <div className="fg-winner">
          <Avatar index={winner.avatar} />
          <Trophy />
        </div>
        <Friends />
        <section className="fg-paper fg-result">
          <h2>{winner.name} ชนะแล้ว!</h2>
          <p>เฉลยกฎลับ</p>
          <strong>{answer}</strong>
          <Cards cards={board.slice(-5)} latest />
          {host ? (
            <>
              <button className="fg-btn" disabled={props.busy} onClick={() => props.send('replay')}>
                <RotateCcw />
                เล่นอีกครั้ง
              </button>
              <button className="fg-btn mint" disabled={props.busy} onClick={() => props.send('lobby')}>
                <House />
                กลับห้องรอ
              </button>
            </>
          ) : (
            <>
              <p>รอเจ้าของห้องเริ่มรอบใหม่</p>
              <button className="fg-btn mint" onClick={onLeave}>
                ออกจากห้อง
              </button>
            </>
          )}
        </section>
      </>
    )
  const myTurn = turnKey(room, props.clock)
  const prompt = phase === 'guess' ? 'ถึงตาคุณทายกฎแล้ว' : 'ถึงตาคุณแล้ว'
  return (
    <>
      <Header title={phase === 'guess' ? 'ทายกฎลับ' : 'ใครไม่รู้'} back={onLeave} compact />
      {myTurn && <TurnAlert key={myTurn} room={room} prompt={prompt} clock={props.clock} />}
      <Turn key={room.version} room={room} myTurn={myTurn} prompt={prompt} {...props} />
    </>
  )
}

/**
 * A video consultation between two browsers. Picture, sound and chat go directly from one to the other and are
 * encrypted end to end (DTLS-SRTP). `send` and `receive` only carry the connection set-up over our server.
 * The staff side makes the offers; "ready" and "hello" let either side reload and come back.
 */
function startCall({ side, send, receive, media, onClose, onStatus }) {
  const { L, h, toast } = UI
  let pc = null, channel = null, current = null, after = 0, stopped = false, timer = null, ice = [], shared = null, pending = [], retry = null
  const remote = h('video', { autoplay: true, playsinline: true, class: 'remote' }), local = h('video', { autoplay: true, playsinline: true, class: 'local' })
  const status = h('span', { class: 'tag warn', role: 'status' }, L('Connecting…')), check = h('span', { class: 'mute' }), log = h('div', { class: 'chatlog', role: 'log', 'aria-live': 'polite' })
  local.muted = true; local.srcObject = media

  const say = (text, cls) => { status.textContent = text; status.className = 'tag ' + cls; onStatus?.(cls === 'good') }
  const post = (message) => send(message).catch((e) => { if (!stopped) toast(UI.E(e.message)) })

  /** Both sides show the same number. If someone sat between them, the numbers would differ. */
  async function safetyNumber() {
    const print = (d) => (/a=fingerprint:\S+ (\S+)/.exec(d?.sdp || '') || [])[1] || ''
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([print(pc.localDescription), print(pc.remoteDescription)].sort().join())))
    check.textContent = L('Safety number:') + ' ' + Array.from({ length: 4 }, (_, i) => String(((sum[i * 2] << 8) | sum[i * 2 + 1]) % 1000).padStart(3, '0')).join(' ')
  }
  function open(id) {
    pc?.close(); current = id; pending = []
    pc = new RTCPeerConnection({ iceServers: ice })
    const mine = pc
    for (const t of media.getTracks()) pc.addTrack(t.kind === 'video' && shared ? shared : t, media)
    // Audio-only patients must still see the doctor.
    if (side === 'staff') for (const kind of ['audio', 'video']) if (!media.getTracks().some((t) => t.kind === kind)) pc.addTransceiver(kind, { direction: 'recvonly' })
    pc.ontrack = (e) => { remote.srcObject = e.streams[0] || new MediaStream([e.track]) }
    pc.onicecandidate = (e) => { if (e.candidate && pc === mine) post({ type: 'ice', call: id, candidate: e.candidate.toJSON() }) }
    pc.onconnectionstatechange = () => {
      if (pc !== mine) return
      const s = pc.connectionState
      if (s === 'connected') { clearTimeout(retry); say(L('Connected, end-to-end encrypted'), 'good'); safetyNumber() }
      if (s === 'disconnected') say(L('Connection interrupted…'), 'warn')
      if (s === 'failed') { say(L('No direct connection possible. Trying again…'), 'bad'); clearTimeout(retry); retry = setTimeout(() => (side === 'staff' ? offer() : post({ type: 'hello' })), 3000) }
    }
    if (side === 'staff') chat(pc.createDataChannel('chat'))
    else pc.ondatachannel = (e) => chat(e.channel)
  }
  function chat(c) {
    channel = c
    c.onmessage = (e) => { log.append(h('p', {}, h('strong', {}, side === 'staff' ? L('Patient') : L('Doctor')), ': ' + String(e.data).slice(0, 2000))); log.scrollTop = log.scrollHeight }
  }
  async function offer() {
    if (stopped) return
    open(crypto.randomUUID())
    const id = current
    await pc.setLocalDescription(await pc.createOffer())
    if (id === current) await post({ type: 'offer', call: id, sdp: pc.localDescription.sdp })
  }
  async function drain() { for (const x of pending.splice(0)) await pc.addIceCandidate(x).catch(() => {}) }
  async function handle(m) {
    if (m.type === 'hello' && side === 'staff') return offer()
    if (m.type === 'ready' && side === 'patient') return post({ type: 'hello' })
    if (m.type === 'bye') { say(L('The other side has left.'), 'warn'); return }
    if (m.type === 'offer' && side === 'patient') {
      open(m.call)
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await drain()
      await pc.setLocalDescription(await pc.createAnswer())
      return post({ type: 'answer', call: m.call, sdp: pc.localDescription.sdp })
    }
    if (!pc || m.call !== current) return
    if (m.type === 'answer' && side === 'staff' && pc.signalingState === 'have-local-offer') { await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await drain() }
    if (m.type === 'ice') { if (pc.remoteDescription) await pc.addIceCandidate(m.candidate).catch(() => {}); else pending.push(m.candidate) }
  }
  async function poll() {
    if (stopped) return
    try {
      const d = await receive(after, false)
      if (d.ended) return stop(true)
      for (const s of d.signals) { after = s.id; await handle(s.message) }
    } catch (e) { if (e.error === 'not_found' || e.error === 'signed_out') return stop(true) }
    timer = setTimeout(poll, pc?.connectionState === 'connected' ? 4000 : 1000)
  }

  const toggle = (kind, on, off) => {
    const b = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { const t = media.getTracks().filter((x) => x.kind === kind), mute = t.some((x) => x.enabled); for (const x of t) x.enabled = !mute; b.textContent = mute ? off : on; b.setAttribute('aria-pressed', String(mute)) } }, on)
    return media.getTracks().some((t) => t.kind === kind) && b
  }
  async function share() {
    const swap = (t) => pc?.getSenders().find((s) => s.track?.kind === 'video')?.replaceTrack(t)
    const camera = media.getVideoTracks()[0]
    if (shared) { shared.stop(); shared = null; screen.textContent = L('Share screen'); return swap(camera) }
    try { shared = (await navigator.mediaDevices.getDisplayMedia({ video: true })).getVideoTracks()[0] } catch { return }
    screen.textContent = L('Stop sharing'); shared.onended = () => { if (shared) share() }
    await swap(shared)
  }
  const screen = h('button', { type: 'button', onclick: share }, L('Share screen'))
  const line = h('input', { 'aria-label': L('Message'), placeholder: L('Message (not stored)'), maxlength: 2000 })
  const view = h('section', { class: 'call' },
    h('div', { class: 'row' }, status, check),
    h('div', { class: 'videos' }, remote, local),
    h('div', { class: 'row' }, toggle('audio', L('Mute microphone'), L('Unmute microphone')), toggle('video', L('Turn camera off'), L('Turn camera on')), media.getVideoTracks().length && navigator.mediaDevices.getDisplayMedia && screen,
      h('button', { type: 'button', class: 'danger push', onclick: () => stop(false) }, L('End call'))),
    log, h('form', { class: 'row chat', onsubmit: (e) => { e.preventDefault(); const t = line.value.trim(); if (!t) return; if (channel?.readyState !== 'open') return toast(L('Not connected yet.')); channel.send(t); log.append(h('p', {}, h('strong', {}, L('You')), ': ' + t)); log.scrollTop = log.scrollHeight; line.value = '' } }, line, h('button', { type: 'submit' }, L('Send'))))

  function stop(remoteEnded) {
    if (stopped) return
    stopped = true; clearTimeout(timer); clearTimeout(retry); channel?.close(); pc?.close(); shared?.stop()
    for (const t of media.getTracks()) t.stop()
    onClose(remoteEnded)
  }
  ;(async () => {
    try {
      ice = (await receive(0, true)).ice || []
      // Only messages from now on count. Older ones belong to a call before a reload.
      after = (await send({ type: side === 'staff' ? 'ready' : 'hello' })).id
      poll()
    } catch (e) { toast(UI.E(e.message)); stop(true) }
  })()
  return { view, stop }
}

/** Camera and microphone, or whichever of the two works. */
async function getMedia() {
  const ask = (o) => navigator.mediaDevices.getUserMedia(o).catch(() => null)
  if (!navigator.mediaDevices) return null
  return (await ask({ audio: { echoCancellation: true, noiseSuppression: true }, video: { width: { ideal: 1280 }, height: { ideal: 720 } } })) || (await ask({ audio: true })) || (await ask({ video: true }))
}

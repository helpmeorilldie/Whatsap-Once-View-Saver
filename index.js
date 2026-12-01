#!/usr/bin/env node
'use strict';

/**
 * WA View-Once Saver — per-user slots (self / group / public), Telegram-controlled.
 * Run: TG_TOKEN=xxx OWNER_ID=123 node index.js
 */

try { require('dotenv').config(); } catch {}
const fs = require('fs');
const path = require('path');
const P = require('pino');
const QRCode = require('qrcode');
const TelegramBot = require('node-telegram-bot-api');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
} = require('@whiskeysockets/baileys');

/* ---------- config ---------- */
const TG_TOKEN = process.env.TG_TOKEN || process.env.BOT_TOKEN;
const OWNER_ID = Number(process.env.OWNER_ID || 6592441427);
const AUTH_DIR = process.env.AUTH_DIR || './auth';
const DATA_FILE = process.env.DATA_FILE || './data.json';
const USE_CUSTOM_EMOJI = (process.env.USE_CUSTOM_EMOJI || '1') === '1';
const CACHE_TTL = Number(process.env.CACHE_TTL || 900) * 1000;
const CACHE_MAX = Number(process.env.CACHE_MAX || 150);
const DEFAULT_CMD = '.eww';
const MAX_CUSTOM = 2;
const MAX_SPAM = 25;

if (!TG_TOKEN || !OWNER_ID) {
  console.error('Set TG_TOKEN and OWNER_ID');
  process.exit(1);
}
fs.mkdirSync(AUTH_DIR, { recursive: true });

const silent = P({ level: 'silent' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- persisted data ---------- */
let db = { custom: {}, allow: {}, slots: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch {}
if (Array.isArray(db.custom) || typeof db.custom !== 'object') db.custom = {};
if (!db.allow || typeof db.allow !== 'object') db.allow = {};
if (!db.slots || typeof db.slots !== 'object') db.slots = {};
const saveDb = () => fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
const customOf = (uid, kind) => db.custom[`${uid}:${kind}`] || [];
const allowOf = uid => db.allow[uid] || [];
const cmdsOf = (uid, kind) => [DEFAULT_CMD, ...customOf(uid, kind)];

/* ---------- ui kit ---------- */
const SMALL = 'ᴀʙᴄᴅᴇғɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ';
const smallCaps = s => s.replace(/[a-z]/g, c => SMALL[c.charCodeAt(0) - 97]);
function scWord(w) {
  if (/[0-9@/₹_<>&]/.test(w) || (w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase())) return w;
  const i = w.search(/[A-Za-z]/);
  if (i < 0) return w;
  return w.slice(0, i) + w[i].toUpperCase() + smallCaps(w.slice(i + 1));
}
const sc = t => String(t).split(/(\s+)/).map(p => (p === '' || /^\s+$/.test(p) ? p : scWord(p))).join('');

const EMOJI = {
  title: '✨', bolt: '⚡', user: '👤', ok: '✅', err: '❌', warn: '⚠️',
  time: '⏱', group: '👥', stats: '📊', ghost: '👻', pin: '📝', spin: '🌀',
  wait: '⏳', dot: '🔹', dot2: '🔸', lock: '🔒', bell: '🔔', link: '🔗',
  crown: '👑', plus: '➕', info: 'ℹ️', home: '🏠', key: '🔑',
};
const EMOJI_IDS = USE_CUSTOM_EMOJI ? {
  title: '5424972470023104089', bolt: '5224607267797606837', ok: '5206607081334906820',
  err: '5210952531676504517', time: '5440621591387980068', bell: '5458603043203327669',
  group: '5332724926216428039', stats: '5231200819986047254', lock: '5296369303661067030',
  ghost: '5431609822288033666', pin: '5397782960512444700', spin: '5375338737028841420',
  warn: '4915853119839011973', wait: '5039579582764680065', user: '6237927637906364256',
  dot: '5039753786638205957', dot2: '5042020176455795565', link: '5271604874419647061',
} : {};
let MSG_EMOJI_OK = false;
let BTN_ICON_OK = false;
let BTN_STYLE_OK = true;

const E = name => {
  const fb = EMOJI[name] || '•';
  const id = MSG_EMOJI_OK ? EMOJI_IDS[name] : null;
  return id ? `<tg-emoji emoji-id="${id}">${fb}</tg-emoji>` : fb;
};
const btn = (text, emoji, style, extra) => {
  let label = sc(text);
  const b = { ...extra };
  const id = emoji && BTN_ICON_OK ? EMOJI_IDS[emoji] : null;
  if (id) b.icon_custom_emoji_id = id;
  else if (emoji) label = `${EMOJI[emoji] || ''} ${label}`;
  if (style && BTN_STYLE_OK) b.style = style;
  return { text: label, ...b };
};
const SEP = '──────────────────';
const bq = t => `<blockquote>${t}</blockquote>`;
const row = (e, l, v) => `${E(e)} <b>${sc(l)}</b> ➛ ${v}`;
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------- telegram ---------- */
const bot = new TelegramBot(TG_TOKEN, { polling: true });
bot.on('polling_error', () => {});
const isOwner = id => Number(id) === OWNER_ID;
const send = (chat, text, extra = {}) =>
  bot.sendMessage(chat, text, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
const del = (chat, id) => bot.deleteMessage(chat, id).catch(() => {});
async function notice(chat, text, ttl = 8, extra = {}) {
  try {
    const m = await send(chat, text, extra);
    setTimeout(() => del(chat, m.message_id), ttl * 1000);
    return m;
  } catch (e) {
    console.error('notice failed', e.message);
    return null;
  }
}
const edit = (q, text, markup) =>
  bot.editMessageText(text, {
    chat_id: q.message.chat.id,
    message_id: q.message.message_id,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: markup,
  }).catch(() => {});

/* ---------- slots ---------- */
const KINDS = ['self', 'group', 'public'];
const TITLES = { self: 'Self Saver', group: 'Group Bot', public: 'Public Saver' };

class Slot {
  constructor(uid, kind) {
    this.uid = uid;
    this.kind = kind;
    this.key = `${uid}:${kind}`;
    this.authDir = path.join(AUTH_DIR, `${uid}-${kind}`);
    this.sock = null;
    this.connected = false;
    this.jid = null;
    this.lid = null;
    this.qrMsg = null;
    this.qrSig = null;
    this.cache = new Map();
    this.pending = new Map();
    this.inflight = new Map();
    this.booting = false;
    this.pairNumber = null; // set when linking by phone number instead of QR
    this.pairSent = false;
    this.active = 0;
    this.waiters = [];
  }
  put(mid, item) {
    this.cache.delete(mid);
    this.cache.set(mid, { item, ts: Date.now() });
    while (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
  }
  get(mid) {
    const e = this.cache.get(mid);
    if (!e) return null;
    if (Date.now() - e.ts > CACHE_TTL) { this.cache.delete(mid); return null; }
    return e.item;
  }
  async acquire() {
    if (this.active < 4) { this.active++; return; }
    await new Promise(r => this.waiters.push(r));
  }
  release() {
    const w = this.waiters.shift();
    if (w) w(); else this.active--;
  }
  selfJids() { return new Set([this.jid, this.lid].filter(Boolean)); }
}
const SLOTS = new Map();
const slotOf = (uid, kind) => {
  const key = `${uid}:${kind}`;
  if (!SLOTS.has(key)) SLOTS.set(key, new Slot(uid, kind));
  return SLOTS.get(key);
};

/* ---------- whatsapp helpers ---------- */
function unwrapAll(m) {
  let cur = m, n = 0;
  while (cur && n++ < 6) {
    if (cur.ephemeralMessage) { cur = cur.ephemeralMessage.message; continue; }
    if (cur.documentWithCaptionMessage) { cur = cur.documentWithCaptionMessage.message; continue; }
    if (cur.viewOnceMessage) { cur = cur.viewOnceMessage.message; continue; }
    if (cur.viewOnceMessageV2) { cur = cur.viewOnceMessageV2.message; continue; }
    if (cur.viewOnceMessageV2Extension) { cur = cur.viewOnceMessageV2Extension.message; continue; }
    break;
  }
  return cur;
}
function isViewOnce(m) {
  if (!m) return false;
  if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return true;
  const i = unwrapAll(m);
  return Boolean(i?.imageMessage?.viewOnce || i?.videoMessage?.viewOnce || i?.audioMessage?.viewOnce);
}
const MEDIA = [['imageMessage', 'image'], ['videoMessage', 'video'], ['audioMessage', 'audio'], ['documentMessage', 'document']];
function pickMedia(inner) {
  for (const [k, t] of MEDIA) if (inner?.[k]) return { type: t, node: inner[k] };
  return null;
}
const textOf = inner => (inner?.conversation || inner?.extendedTextMessage?.text ||
  inner?.imageMessage?.caption || inner?.videoMessage?.caption || '').trim();
const ctxOf = inner =>
  (inner?.extendedTextMessage || inner?.imageMessage || inner?.videoMessage ||
    inner?.documentMessage || inner?.audioMessage)?.contextInfo;
const numOf = jid => String(jid || '').split('@')[0].split(':')[0];

const contentOf = it => {
  switch (it.kind) {
    case 'image': return { image: it.buf, caption: it.caption || '', mimetype: it.mimetype };
    case 'video': return { video: it.buf, caption: it.caption || '', mimetype: it.mimetype };
    case 'audio': return { audio: it.buf, mimetype: it.mimetype || 'audio/ogg; codecs=opus', ptt: it.ptt };
    default: return { document: it.buf, mimetype: it.mimetype, fileName: it.fileName || 'file' };
  }
};

async function waText(slot, jid, text, opts = {}, extra = {}) {
  try { return await slot.sock.sendMessage(jid, { text, ...extra }, opts); }
  catch (e) { console.error('waText', e.message); return null; }
}
async function waMedia(slot, jid, item) {
  try { await slot.sock.sendMessage(jid, contentOf(item)); return true; }
  catch (e) { console.error('waMedia', e.message); return false; }
}

function fetchMedia(slot, inner, key, media) {
  const mid = key.id;
  const hit = slot.get(mid);
  if (hit) return Promise.resolve(hit);
  if (slot.inflight.has(mid)) return slot.inflight.get(mid);
  const p = (async () => {
    await slot.acquire();
    try {
      const buf = await downloadMediaMessage(
        { key, message: inner }, 'buffer', {},
        { logger: silent, reuploadRequest: slot.sock.updateMediaMessage }
      );
      if (!buf || !buf.length) return null;
      const n = media.node;
      const item = {
        kind: media.type, buf, mimetype: n.mimetype || '', caption: n.caption || '',
        fileName: n.fileName || '', ptt: Boolean(n.ptt),
      };
      slot.put(mid, item);
      return item;
    } catch (e) {
      console.error('download', e.message);
      return null;
    } finally {
      slot.release();
      slot.inflight.delete(mid);
    }
  })();
  slot.inflight.set(mid, p);
  return p;
}

async function tgMedia(uid, it) {
  const cap = (it.caption || '').slice(0, 1000) || undefined;
  try {
    if (it.kind === 'image') await bot.sendPhoto(uid, it.buf, { caption: cap }, { filename: 'image.jpg', contentType: it.mimetype || 'image/jpeg' });
    else if (it.kind === 'video') await bot.sendVideo(uid, it.buf, { caption: cap }, { filename: 'video.mp4', contentType: it.mimetype || 'video/mp4' });
    else if (it.kind === 'audio') {
      if (it.ptt) await bot.sendVoice(uid, it.buf, {}, { filename: 'voice.ogg', contentType: 'audio/ogg' });
      else await bot.sendAudio(uid, it.buf, {}, { filename: 'audio.mp3', contentType: it.mimetype || 'audio/mpeg' });
    } else await bot.sendDocument(uid, it.buf, { caption: cap }, { filename: it.fileName || 'file', contentType: it.mimetype || 'application/octet-stream' });
    return true;
  } catch (e) { console.error('tgMedia', e.message); return false; }
}

/* ---------- spam helpers ---------- */
const FW_SRC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?';
const fw = c => (FW_SRC.includes(c) ? String.fromCharCode(c.charCodeAt(0) + 0xFEE0) : c);
function bigText(t) {
  const core = [...t].map(fw).join(' ').toUpperCase();
  const bar = '═'.repeat(Math.min(40, Math.max(12, Math.floor(core.length / 2))));
  return Array(6).fill([bar, core, bar].join('\n')).join('\n').slice(0, 4000);
}

/* ---------- qr delivery ---------- */
async function pushQr(slot, qr) {
  if (slot.qrSig === qr) return;
  slot.qrSig = qr;
  const png = await QRCode.toBuffer(qr, { width: 512, margin: 2 });
  if (slot.qrMsg) { await del(slot.qrMsg.chat, slot.qrMsg.id); slot.qrMsg = null; }
  for (const target of [slot.uid, OWNER_ID]) {
    try {
      const m = await bot.sendPhoto(target, png, {
        caption: `${E('wait')} ${sc(TITLES[slot.kind])} — ${sc('WhatsApp → Linked devices')}`,
        parse_mode: 'HTML',
      }, { filename: 'qr.png', contentType: 'image/png' });
      slot.qrMsg = { chat: target, id: m.message_id };
      break;
    } catch (e) { console.error('qr push failed', target, e.message); }
  }
}

/* ---------- whatsapp lifecycle ---------- */
async function bootSlot(slot) {
  if (slot.booting) return;
  slot.booting = true;
  try {
    if (slot.sock) { const old = slot.sock; slot.sock = null; try { old.end(undefined); } catch {} }
    slot.connected = false;
    slot.pairSent = false;
    const { state, saveCreds } = await useMultiFileAuthState(slot.authDir);
    const { version } = await fetchLatestBaileysVersion();
    const sock = makeWASocket({
      version, logger: silent, auth: state,
      markOnlineOnConnect: false, syncFullHistory: false,
    });
    slot.sock = sock;
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', u => onConn(slot, sock, u).catch(e => console.error(e)));
    sock.ev.on('messages.upsert', a => onUpsert(slot, sock, a).catch(e => console.error(e)));
  } catch (e) {
    console.error('boot', slot.key, e);
    setTimeout(() => bootSlot(slot), 5000);
  } finally {
    slot.booting = false;
  }
}

async function sendPairCode(slot, sock) {
  if (slot.pairSent) return;
  slot.pairSent = true;
  try {
    if (sock.authState?.creds?.registered) return;
    const raw = await sock.requestPairingCode(slot.pairNumber);
    const code = String(raw).match(/.{1,4}/g).join('-');
    await notice(slot.uid,
      `${E('lock')} <b>${sc('pair code')}</b> ➛ <code>${esc(code)}</code>\n\n` +
      `${E('info')} ${sc('WhatsApp → Linked devices → Link a device → Link with phone number instead, then enter this code')}`,
      180);
  } catch (e) {
    slot.pairNumber = null;
    slot.pairSent = false;
    await notice(slot.uid, `${E('err')} ${sc('pairing failed')}: ${esc(e.message)}\n${sc('showing a QR instead')}`, 15);
  }
}

async function onConn(slot, sock, { connection, lastDisconnect, qr }) {
  if (slot.sock !== sock) return;
  if (qr) {
    if (slot.pairNumber) await sendPairCode(slot, sock);
    else await pushQr(slot, qr);
  }
  if (connection === 'open') {
    slot.connected = true;
    slot.pairNumber = null;
    slot.jid = jidNormalizedUser(sock.user?.id || '');
    slot.lid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : null;
    db.slots[slot.key] = slot.jid;
    saveDb();
    if (slot.qrMsg) { await del(slot.qrMsg.chat, slot.qrMsg.id); slot.qrMsg = null; }
    slot.qrSig = null;
    await notice(slot.uid, `${E('ok')} ${sc(TITLES[slot.kind])} ${sc('linked as')} <code>${esc(slot.jid)}</code>`,
      30, { reply_markup: slotPanel(slot) });
  }
  if (connection === 'close') {
    slot.connected = false;
    const code = lastDisconnect?.error?.output?.statusCode;
    if (code === DisconnectReason.loggedOut) {
      slot.sock = null;
      try { fs.rmSync(slot.authDir, { recursive: true, force: true }); } catch {}
      delete db.slots[slot.key];
      saveDb();
      await notice(slot.uid, `${E('err')} ${sc(TITLES[slot.kind])} ${sc('logged out')}`, 10, { reply_markup: slotPanel(slot) });
      return;
    }
    if (code !== DisconnectReason.restartRequired) {
      await notice(slot.uid, `${E('warn')} ${sc(TITLES[slot.kind])} ${sc('dropped, retrying')}`, 8);
    }
    setTimeout(() => { if (slot.sock === sock) bootSlot(slot); }, code === DisconnectReason.restartRequired ? 1000 : 4000);
  }
}

/* ---------- message router ---------- */
async function onUpsert(slot, sock, { messages, type }) {
  if (slot.sock !== sock) return;
  for (const msg of messages) {
    if (!msg.message || !msg.key?.remoteJid) continue;
    if (type !== 'notify') {
      // your own phone's messages can arrive as 'append'; accept only fresh ones
      const age = Date.now() / 1000 - Number(msg.messageTimestamp || 0);
      if (type !== 'append' || !msg.key.fromMe || age > 60) continue;
    }
    try { await handle(slot, msg); } catch (e) { console.error('handle', slot.key, e); }
  }
}

function senderOf(slot, msg) {
  const k = msg.key;
  if (k.fromMe) return slot.jid;
  const isGroup = k.remoteJid.endsWith('@g.us');
  const cands = (isGroup
    ? [k.participantPn, k.participantAlt, k.participant]
    : [k.senderPn, k.remoteJidAlt, k.remoteJid]
  ).filter(Boolean).map(j => jidNormalizedUser(j));
  return cands.find(j => j.endsWith('@s.whatsapp.net')) || cands[0] || null;
}

const matchCmd = (list, low) => list.find(c => low === c || low.startsWith(c + ' '));

async function flush(slot, jid) {
  const items = slot.pending.get(jid) || [];
  slot.pending.delete(jid);
  let sent = 0;
  for (const it of items) {
    if (await waMedia(slot, jid, it)) sent++;
    await sleep(350);
  }
  await waText(slot, jid, `✅ delivered ${sent} saved item(s).`);
}

async function handle(slot, msg) {
  const jid = msg.key.remoteJid;
  const isGroup = jid.endsWith('@g.us');
  if (jid === 'status@broadcast') return;
  const inner = unwrapAll(msg.message);
  const sender = senderOf(slot, msg);

  // prefetch view-once media right away, it vanishes once opened
  if (isViewOnce(msg.message) && msg.key.id) {
    const media = pickMedia(inner);
    if (media) fetchMedia(slot, inner, msg.key, media).catch(() => {});
  }

  // deliver anything queued for this person
  if (!isGroup && sender && slot.pending.has(sender)) flush(slot, sender).catch(() => {});

  const text = textOf(inner);
  if (!text || !sender) return;
  const low = text.toLowerCase();
  const ctx = ctxOf(inner);

  if (slot.kind === 'self') {
    if (!msg.key.fromMe) return; // only commands typed from the linked account
    const cmd = matchCmd(cmdsOf(slot.uid, 'self'), low);
    if (cmd) await save(slot, msg, jid, jid, ctx, cmd, true);
    return;
  }

  if (slot.kind === 'public') {
    if (!matchCmd([DEFAULT_CMD], low)) return;
    await save(slot, msg, jid, sender, ctx, DEFAULT_CMD, false);
    return;
  }

  // group slot
  if (!isGroup) return;
  if (!allowOf(slot.uid).includes(numOf(sender))) return;

  let m;
  if ((m = text.match(/^\.spam\s+(\d+)\s+([\s\S]+)$/i))) {
    const n = Math.max(1, Math.min(parseInt(m[1], 10), MAX_SPAM));
    for (let i = 0; i < n; i++) { await waText(slot, jid, m[2]); await sleep(180); }
    return;
  }
  if ((m = text.match(/^\.big\s+([\s\S]+)$/i))) {
    await waText(slot, jid, bigText(m[1]));
    return;
  }
  if ((m = text.match(/^\.pic(?:\s+(\d+))?\s*$/i))) {
    const n = Math.max(1, Math.min(parseInt(m[1] || '1', 10), MAX_SPAM));
    const quoted = ctx?.quotedMessage;
    if (!quoted) return waText(slot, jid, '.pic ➛ reply to an image.');
    const qi = unwrapAll(quoted);
    const media = pickMedia(qi);
    if (!media || !['image', 'video'].includes(media.type)) return waText(slot, jid, 'Not an image or video.');
    const key = { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false };
    const item = await fetchMedia(slot, qi, key, media);
    if (!item) return waText(slot, jid, 'Could not grab it.');
    for (let i = 0; i < n; i++) { await waMedia(slot, jid, item); await sleep(200); }
    return;
  }
  const cmd = matchCmd(cmdsOf(slot.uid, 'group'), low);
  if (cmd) await save(slot, msg, jid, sender, ctx, cmd, false);
}

async function save(slot, msg, chat, target, ctx, cmd, mirror) {
  const quoted = ctx?.quotedMessage;
  const qid = ctx?.stanzaId;
  const opts = { quoted: msg };
  // in self mode never write into the chat (the other person would see it), report in Telegram instead
  const say = text => (mirror
    ? notice(slot.uid, `${E('warn')} ${esc(text)}`, 10)
    : waText(slot, chat, text, opts));
  if (!quoted) return say(`${cmd} ➛ reply to a view-once media.`);

  // prefetched copy first: the quoted stub is often stripped of its media keys
  let item = qid ? slot.get(qid) : null;
  if (!item) {
    if (!isViewOnce(quoted)) return say('That is not a view-once media.');
    const qInner = unwrapAll(quoted);
    const media = pickMedia(qInner);
    if (!media) return say('Unsupported media type.');
    const key = { remoteJid: chat, id: qid, participant: ctx.participant, fromMe: false };
    item = await fetchMedia(slot, qInner, key, media);
  }
  if (!item) return say('Could not grab it — media already expired.');

  if (mirror) {
    const ok = await tgMedia(slot.uid, item);
    if (!ok) say('Could not send to Telegram. Press /start in this bot first.');
    return;
  }

  if (await waMedia(slot, target, item)) {
    if (chat !== target) await waText(slot, chat, '✅ saved ➛ your DM', opts);
    if (mirror) tgMedia(slot.uid, item);
  } else {
    const list = slot.pending.get(target) || [];
    list.push(item);
    slot.pending.set(target, list);
    await waText(slot, chat, `@${numOf(target)} DM me "yoo" first, then I'll send it.`, opts, { mentions: [target] });
  }
}

/* ---------- panels ---------- */
const stateOf = slot => {
  if (!slot.sock) return `${E('ghost')} ${sc('not linked')}`;
  if (slot.connected) return `<code>${esc(slot.jid || 'unknown')}</code>`;
  return sc('waiting for scan');
};

function homeText(uid) {
  const lines = [bq(`${E('title')} ${sc('WhatsApp View Once')}`), ''];
  for (const k of KINDS) {
    lines.push(row(k === 'self' ? 'dot' : k === 'group' ? 'group' : 'bell', TITLES[k], stateOf(slotOf(uid, k))));
  }
  lines.push(SEP, `${E('info')} ${sc('your slots are private to you')}`);
  return lines.join('\n');
}
const homePanel = uid => ({
  inline_keyboard: [
    [btn('Self Saver', 'user', 'primary', { callback_data: `open:${uid}:self` }),
      btn('Group Bot', 'group', 'primary', { callback_data: `open:${uid}:group` })],
    [btn('Public Saver', 'bell', 'success', { callback_data: `open:${uid}:public` })],
  ],
});

function slotText(slot) {
  const { uid, kind: k } = slot;
  const lines = [bq(`${E('title')} ${sc(TITLES[k])}`), '', row('user', 'Number', stateOf(slot))];
  if (k === 'self') {
    lines.push(row('dot', 'Scope', sc('any chat, only you can trigger it')),
      row('bell', 'Saved to', sc('this Telegram chat')),
      SEP, `${E('info')} ${sc('reply .eww to a view-once in any chat')}`);
  } else if (k === 'group') {
    lines.push(row('key', 'Allowed', allowOf(uid).length),
      row('bolt', 'Tools', '<code>.spam .big .pic</code>'),
      SEP, `${E('info')} ${sc('only listed numbers can drive it in groups')}`);
  } else {
    lines.push(row('dot', 'Scope', sc('everyone, .eww only')),
      SEP, `${E('info')} ${sc('non-contacts are asked to message first')}`);
  }
  const listed = k !== 'public' ? cmdsOf(uid, k) : [DEFAULT_CMD];
  lines.push(`${E('pin')} ${sc('commands')} ➛ <code>${esc(listed.join(' , '))}</code>`);
  return lines.join('\n');
}

function slotPanel(slot) {
  const { uid, kind: k } = slot;
  const rows = [];
  if (slot.connected) {
    rows.push([btn('Logout', 'err', 'danger', { callback_data: `out:${uid}:${k}` }),
      btn('Status', 'ok', 'success', { callback_data: `open:${uid}:${k}` })]);
  } else {
    rows.push([btn('Connect', 'link', 'primary', { callback_data: `conn:${uid}:${k}` }),
      btn('Status', 'ok', 'success', { callback_data: `open:${uid}:${k}` })]);
  }
  if (k !== 'public') rows.push([btn('Commands', 'pin', 'primary', { callback_data: `cmds:${uid}:${k}` })]);
  if (k === 'group') rows.push([btn('Access List', 'key', 'primary', { callback_data: `allow:${uid}` })]);
  rows.push([btn('Back', 'home', null, { callback_data: `home:${uid}` })]);
  return { inline_keyboard: rows };
}

function cmdsText(slot) {
  const cs = customOf(slot.uid, slot.kind);
  return [
    bq(`${E('pin')} ${sc('Reply commands')} · ${sc(TITLES[slot.kind])}`), '',
    row('lock', 'Default', `<code>${DEFAULT_CMD}</code>`),
    row('plus', 'Custom', `${cs.length}/${MAX_CUSTOM}`), '',
    `${E('dot')} ${esc(cs.join(' , ') || '—')}`, SEP,
    `${E('info')} ${sc('reply to a view-once with any of these')}`,
  ].join('\n');
}
function cmdsPanel(slot) {
  const { uid, kind: k } = slot;
  const rows = customOf(uid, k).map(c => [btn(c, 'dot2', 'danger', { callback_data: `del:${uid}:${k}:${c}` })]);
  if (customOf(uid, k).length < MAX_CUSTOM) rows.push([btn('Add Command', 'plus', 'success', { callback_data: `add:${uid}:${k}` })]);
  rows.push([btn('Back', 'home', null, { callback_data: `open:${uid}:${k}` })]);
  return { inline_keyboard: rows };
}

const allowText = uid => [
  bq(`${E('key')} ${sc('Group access')}`), '',
  `${E('dot')} ${esc(allowOf(uid).join('\n') || '—')}`, SEP,
  `${E('info')} ${sc('only these numbers can use your group slot')}`,
].join('\n');
const allowPanel = uid => {
  const rows = allowOf(uid).map(n => [btn(`remove ${n.slice(-6)}`, 'err', 'danger', { callback_data: `deny:${uid}:${n}` })]);
  rows.push([btn('Add Number', 'plus', 'success', { callback_data: `allowadd:${uid}` })]);
  rows.push([btn('Back', 'home', null, { callback_data: `open:${uid}:group` })]);
  return { inline_keyboard: rows };
};

/* ---------- telegram handlers ---------- */
const AWAIT = new Map(); // tg user id -> { type, kind?, uid? }

bot.onText(/^\/start/, async m => {
  const uid = m.from.id;
  await send(m.chat.id, homeText(uid), { reply_markup: homePanel(uid) });
});

bot.onText(/^\/pair(?:\s+(\S+))?(?:\s+(self|group|public))?/, async (m, match) => {
  const chat = m.chat.id;
  if (!match[1]) return notice(chat, `${E('info')} <code>/pair 919999999999 [self|group|public]</code>`, 8);
  const num = match[1].replace(/\D/g, '');
  const s = slotOf(m.from.id, match[2] || 'self');
  if (!s.sock) return notice(chat, `${E('warn')} ${sc('tap Connect first')}`, 8);
  try {
    if (s.sock.authState?.creds?.registered) throw new Error('Already linked');
    const code = await s.sock.requestPairingCode(num);
    await notice(chat, `${E('lock')} ${sc('pair code')} <code>${esc(code)}</code>`, 120);
  } catch (e) {
    await notice(chat, `${E('err')} ${esc(e.message)}`, 10);
  }
});

bot.on('callback_query', async q => {
  const [act, ...rest] = (q.data || '').split(':');
  const uid = Number(rest[0]);
  if (q.from.id !== uid && !isOwner(q.from.id)) return bot.answerCallbackQuery(q.id, { text: 'Not for you' }).catch(() => {});
  const chat = q.message.chat.id;
  const k = rest[1];
  try {
    if (act === 'home') {
      await bot.answerCallbackQuery(q.id);
      return edit(q, homeText(uid), homePanel(uid));
    }
    if (act === 'open') {
      const s = slotOf(uid, k);
      await bot.answerCallbackQuery(q.id);
      return edit(q, slotText(s), slotPanel(s));
    }
    if (act === 'conn') {
      const s = slotOf(uid, k);
      await bot.answerCallbackQuery(q.id);
      if (s.connected) return notice(chat, `${E('ok')} ${sc('already linked')}`, 6);
      return edit(q,
        [bq(`${E('link')} ${sc('Link WhatsApp')} · ${sc(TITLES[k])}`), '',
          `${E('dot')} ${sc('scan a QR from another device')}`,
          `${E('dot2')} ${sc('or enter a code with your phone number')}`].join('\n'),
        {
          inline_keyboard: [
            [btn('QR Code', 'wait', 'primary', { callback_data: `connqr:${uid}:${k}` }),
              btn('Phone Number', 'user', 'primary', { callback_data: `connnum:${uid}:${k}` })],
            [btn('Back', 'home', null, { callback_data: `open:${uid}:${k}` })],
          ],
        });
    }
    if (act === 'connqr') {
      const s = slotOf(uid, k);
      await bot.answerCallbackQuery(q.id, { text: 'Starting…' });
      if (s.connected) return notice(chat, `${E('ok')} ${sc('already linked')}`, 6);
      s.pairNumber = null;
      bootSlot(s).catch(() => {});
      return notice(chat, `${E('wait')} ${sc('QR incoming')}`, 8);
    }
    if (act === 'connnum') {
      await bot.answerCallbackQuery(q.id);
      AWAIT.set(q.from.id, { type: 'pairnum', uid, kind: k });
      return notice(chat, `${E('plus')} ${sc('send your WhatsApp number with country code, digits only')} <code>919999999999</code>`, 60);
    }
    if (act === 'out') {
      const s = slotOf(uid, k);
      await bot.answerCallbackQuery(q.id, { text: 'Logging out…' });
      s.connected = false;
      const sk = s.sock;
      s.sock = null;
      try { await sk?.logout(); } catch {}
      try { sk?.end(undefined); } catch {}
      try { fs.rmSync(s.authDir, { recursive: true, force: true }); } catch {}
      s.cache.clear();
      s.pending.clear();
      delete db.slots[s.key];
      saveDb();
      await notice(chat, `${E('err')} ${sc('logged out')}`, 8);
      return edit(q, slotText(s), slotPanel(s));
    }
    if (act === 'cmds') {
      const s = slotOf(uid, k);
      await bot.answerCallbackQuery(q.id);
      return edit(q, cmdsText(s), cmdsPanel(s));
    }
    if (act === 'add') {
      if (customOf(uid, k).length >= MAX_CUSTOM)
        return bot.answerCallbackQuery(q.id, { text: `Max ${MAX_CUSTOM}`, show_alert: true });
      AWAIT.set(q.from.id, { type: 'cmd', uid, kind: k });
      await bot.answerCallbackQuery(q.id);
      return notice(chat, `${E('plus')} ${sc('send the command, dot added for you')}`, 30);
    }
    if (act === 'del') {
      const cmd = rest.slice(2).join(':');
      db.custom[`${uid}:${k}`] = customOf(uid, k).filter(c => c !== cmd);
      saveDb();
      await bot.answerCallbackQuery(q.id, { text: 'Removed' });
      const s = slotOf(uid, k);
      return edit(q, cmdsText(s), cmdsPanel(s));
    }
    if (act === 'allow') {
      await bot.answerCallbackQuery(q.id);
      return edit(q, allowText(uid), allowPanel(uid));
    }
    if (act === 'allowadd') {
      AWAIT.set(q.from.id, { type: 'allow', uid });
      await bot.answerCallbackQuery(q.id);
      return notice(chat, `${E('plus')} ${sc('send the number')}`, 30);
    }
    if (act === 'deny') {
      db.allow[uid] = allowOf(uid).filter(n => n !== rest[1]);
      saveDb();
      await bot.answerCallbackQuery(q.id, { text: 'Removed' });
      return edit(q, allowText(uid), allowPanel(uid));
    }
    await bot.answerCallbackQuery(q.id).catch(() => {});
  } catch (e) {
    console.error('callback', e);
    bot.answerCallbackQuery(q.id, { text: 'Error' }).catch(() => {});
  }
});

bot.on('message', async m => {
  if (!m.text || m.text.startsWith('/')) return;
  const pend = AWAIT.get(m.from.id);
  if (!pend) return;
  AWAIT.delete(m.from.id);
  const raw = m.text.trim();
  const chat = m.chat.id;

  if (pend.type === 'pairnum') {
    const num = raw.replace(/\D/g, '');
    if (num.length < 8 || num.length > 15) return notice(chat, `${E('err')} ${sc('bad number, include country code')}`, 8);
    del(chat, m.message_id);
    const s = slotOf(pend.uid, pend.kind);
    if (s.connected) return notice(chat, `${E('ok')} ${sc('already linked')}`, 6);
    s.pairNumber = num;
    bootSlot(s).catch(() => {});
    return notice(chat, `${E('wait')} ${sc('code incoming')}`, 8);
  }

  if (pend.type === 'allow') {
    const num = raw.replace(/\D/g, '');
    if (num.length < 8) return notice(chat, `${E('err')} ${sc('bad number')}`, 8);
    const list = allowOf(pend.uid);
    if (!list.includes(num)) { db.allow[pend.uid] = [...list, num]; saveDb(); }
    return send(chat, allowText(pend.uid), { reply_markup: allowPanel(pend.uid) });
  }

  let cmd = raw.split(/\s+/)[0].toLowerCase();
  if (!cmd.startsWith('.')) cmd = '.' + cmd;
  if (!/^\.[a-z0-9_]{1,19}$/.test(cmd)) return notice(chat, `${E('err')} ${sc('invalid')} <code>.save</code>`, 8);
  if (cmdsOf(pend.uid, pend.kind).includes(cmd)) return notice(chat, `${E('warn')} ${sc('already exists')}`, 6);
  if (customOf(pend.uid, pend.kind).length >= MAX_CUSTOM) return notice(chat, `${E('warn')} ${sc('limit reached')}`, 6);
  db.custom[`${pend.uid}:${pend.kind}`] = [...customOf(pend.uid, pend.kind), cmd];
  saveDb();
  await send(chat, `${E('ok')} ${sc('added')} <code>${esc(cmd)}</code>`, { reply_markup: cmdsPanel(slotOf(pend.uid, pend.kind)) });
});

/* ---------- emoji probe ---------- */
async function setupEmoji() {
  MSG_EMOJI_OK = BTN_ICON_OK = false;
  const ids = Object.keys(EMOJI_IDS);
  if (!ids.length) return 'premium emoji: off';
  const notes = [];
  try {
    const list = [...new Set(Object.values(EMOJI_IDS))];
    const valid = new Set();
    for (let i = 0; i < list.length; i += 200) {
      const res = await bot._request('getCustomEmojiStickers', { form: { custom_emoji_ids: JSON.stringify(list.slice(i, i + 200)) } });
      for (const s of res) valid.add(s.custom_emoji_id);
    }
    for (const n of ids) if (!valid.has(EMOJI_IDS[n])) { delete EMOJI_IDS[n]; notes.push(`dropped ${n}`); }
  } catch (e) { notes.push(`id check: ${e.message}`); }
  const left = Object.entries(EMOJI_IDS);
  if (!left.length) return 'premium emoji: no valid ids';
  const [name, cid] = left[0];
  try {
    const m = await send(OWNER_ID, `<tg-emoji emoji-id="${cid}">${EMOJI[name] || '•'}</tg-emoji>`);
    MSG_EMOJI_OK = (m.entities || []).some(e => e.type === 'custom_emoji');
    await del(OWNER_ID, m.message_id);
  } catch (e) { notes.push(`msg test: ${e.message}`); }
  try {
    const m = await send(OWNER_ID, 't', { reply_markup: { inline_keyboard: [[{ text: 't', callback_data: 'x:0', icon_custom_emoji_id: cid }]] } });
    BTN_ICON_OK = true;
    await del(OWNER_ID, m.message_id);
  } catch (e) { notes.push(`btn test: ${e.message}`); }
  try {
    const m = await send(OWNER_ID, 't', { reply_markup: { inline_keyboard: [[{ text: 't', callback_data: 'x:0', style: 'primary' }]] } });
    await del(OWNER_ID, m.message_id);
  } catch (e) { BTN_STYLE_OK = false; notes.push(`style test: ${e.message}`); }
  return [`msg emoji: ${MSG_EMOJI_OK}`, `btn icon: ${BTN_ICON_OK}`, `coloured buttons: ${BTN_STYLE_OK}`, ...notes].join('\n');
}

/* ---------- boot ---------- */
process.on('unhandledRejection', e => console.error('unhandled', e));

(async () => {
  await bot.deleteWebHook().catch(() => {});
  await bot.setMyCommands([
    { command: 'start', description: 'Your slots' },
    { command: 'pair', description: 'Pair a number by code' },
  ]).catch(() => {});
  const report = await setupEmoji();
  console.log(report);
  await notice(OWNER_ID, `${E('info')} <code>${esc(report)}</code>`, 60);
  setInterval(() => {
    const now = Date.now();
    for (const s of SLOTS.values()) for (const [mid, e] of s.cache) if (now - e.ts > CACHE_TTL) s.cache.delete(mid);
  }, 60000);
  for (const key of Object.keys(db.slots)) {
    const [uid, kind] = key.split(':');
    if (!KINDS.includes(kind)) continue;
    const s = slotOf(Number(uid), kind);
    if (fs.existsSync(s.authDir)) bootSlot(s).catch(() => {});
  }
})();

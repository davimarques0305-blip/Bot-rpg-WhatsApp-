const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');
const QRCode = require('qrcode');

const app = express();
let qrAtual = null, statusBot = 'Aguardando';
const NUMERO_DO_MESTRE = '5511941837274@s.whatsapp.net'; // TROQUE PELO SEU NUMERO
const ini = {}, hps = {}, st = {};

app.get('/', async (req, res) => {
    if (statusBot === 'Conectado!') return res.send('<h1>✅ Bot Online!</h1>');
    if (!qrAtual) return res.send('<meta http-equiv="refresh" content="3"><h2>⏳ Gerando QR...</h2>');
    res.send(`<meta http-equiv="refresh" content="15"><div style="text-align:center"><h2>Escaneie no WhatsApp Business</h2><img src="${await QRCode.toDataURL(qrAtual)}" width="300"/></div>`);
});
app.listen(process.env.PORT || 3000);

const getTxt = m => !m ? '' : m.ephemeralMessage ? getTxt(m.ephemeralMessage.message) : m.viewOnceMessage ? getTxt(m.viewOnceMessage.message) : m.viewOnceMessageV2 ? getTxt(m.viewOnceMessageV2.message) : (m.conversation || m.extendedTextMessage?.text || '');

function rolar(e) {
    const m = e.trim().toLowerCase().match(/^(\d*)d(\d+)([+-]\d+)?(?:[x*](\d+))?([+-]\d+)?$/);
    if (!m) return null;
    const q = +m.at(1) || 1, l = +m.at(2), m1 = +m.at(3) || 0, x = +m.at(4) || 1, m2 = +m.at(5) || 0;
    if (q > 50 || l > 1000 || q < 1 || l < 2 || x > 100 || x < 1) return { erro: '❌ Limite excedido.' };
    let r = [], s = 0;
    for (let i = 0; i < q; i++) { const v = Math.floor(Math.random() * l) + 1; r.push(v); s += v; }
    const tot = ((s + m1) * x) + m2;
    const ext = (m1 ? ` ${m1 > 0 ? '+' + m1 : m1}` : '') + (x !== 1 ? ` x${x}` : '') + (m2 ? ` ${m2 > 0 ? '+' + m2 : m2}` : '');
    const crit = l === 20 ? (r.includes(20) ? '\n🔥 *CRÍTICO!*' : r.includes(1) ? '\n💀 *FALHA CRÍTICA!*' : '') : '';
    return { tot, r, ext, crit };
}

async function iniciarBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sessao_bot');
    const { version } = await fetchLatestBaileysVersion();
    const logger = pino({ level: 'silent' });
    const sock = makeWASocket({ version, auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) }, logger, browser: Browsers.ubuntu('Chrome'), syncFullHistory: false, markOnlineOnConnect: true });

    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
        if (qr) { qrAtual = qr; statusBot = 'Aguardando'; }
        if (connection === 'close') { qrAtual = null; statusBot = 'Reconectando'; if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) setTimeout(iniciarBot, 3000); }
        else if (connection === 'open') { qrAtual = null; statusBot = 'Conectado!'; }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        for (const msg of messages) {
            try {
                if (!msg.message || msg.key.fromMe) continue;
                const jid = msg.key.remoteJid, orig = getTxt(msg.message).trim(), txt = orig.toLowerCase();
                if (!txt) continue;

                if (txt === '/menucompleto' || txt === '/menu') {
                    await sock.sendMessage(jid, { text: `🎲 *MENU RPG* 🎲\n\n*DADOS:* /2d20+2, /2d20x3, /vantagem +2, /desvantagem -1, /gm 1d20+5\n*TURNOS:* /iniciativa, /addiniciativa Boss +3, /mostrariniciativas, /resetariniciativas\n*VIDA:* /hp Davi A 40/50, /hp Davi A -12, /mostrarhp\n*STATUS:* /status Davi A Veneno, /mostrarstatus, /limparstatus Davi A\n*MESTRE:* /npc, /rp [Nome] Fala` }, { quoted: msg });
                }
                if (txt === '/iniciativa') {
                    if (ini[jid]?.length) return await sock.sendMessage(jid, { text: '⚠️ Já existe iniciativa! Use /mostrariniciativas ou /resetariniciativas.' }, { quoted: msg });
                    ini[jid] = ['Davi A', 'Davi L', 'Davi M', 'João', 'Vitor'].map(n => ({ n, v: Math.floor(Math.random() * 20) + 1 })).sort((a, b) => b.v - a.v);
                    await sock.sendMessage(jid, { text: `⚔️ *INICIATIVA*\n\n${ini[jid].map((x, i) => `${i + 1}º *${x.n}:* ${x.v}`).join('\n')}` }, { quoted: msg });
                }
                if (txt.startsWith('/addiniciativa ')) {
                    const m = orig.slice(15).trim().match(/^(.+?)(?:\s*([+-]\d+))?$/);
                    if (!m) return;
                    const n = m.at(1).trim(), v = Math.floor(Math.random() * 20) + 1 + (+m.at(2) || 0);
                    if (!ini[jid]) ini[jid] = [];
                    ini[jid].push({ n: `👹 ${n}`, v }); ini[jid].sort((a, b) => b.v - a.v);
                    await sock.sendMessage(jid, { text: `👹 *${n}:* ${v}\n\n${ini[jid].map((x, i) => `${i + 1}º *${x.n}:* ${x.v}`).join('\n')}` }, { quoted: msg });
                }
                if (txt === '/mostrariniciativas') await sock.sendMessage(jid, { text: ini[jid]?.length ? `📋 *INICIATIVA*\n\n${ini[jid].map((x, i) => `${i + 1}º *${x.n}:* ${x.v}`).join('\n')}` : '📭 Vazio.' }, { quoted: msg });
                if (txt === '/resetariniciativas') { ini[jid] = []; await sock.sendMessage(jid, { text: '🔄 Zerado!' }, { quoted: msg }); }
                if (txt.startsWith('/vantagem') || txt.startsWith('/desvantagem')) {
                    const v = txt.startsWith('/vantagem'), mod = +(txt.match(/([+-]\d+)$/) || []).at(1) || 0;
                    const d1 = Math.floor(Math.random() * 20) + 1, d2 = Math.floor(Math.random() * 20) + 1, esc = v ? Math.max(d1, d2) : Math.min(d1, d2);
                    await sock.sendMessage(jid, { text: `${v ? '🍀 *VANTAGEM*' : '🥀 *DESVANTAGEM*'}\n🎲 *Total:* ${esc + mod} [${d1}, ${d2}]` }, { quoted: msg });
                }
                if (txt.startsWith('/hp ')) {
                    const a = orig.slice(4).trim(); if (!hps[jid]) hps[jid] = {};
                    const ms = a.match(/^(.+?)\s+(\d+)\/(\d+)$/), mm = a.match(/^(.+?)\s+([+-]\d+)$/);
                    if (ms) { hps[jid][ms.at(1).toLowerCase()] = { n: ms.at(1), a: +ms.at(2), m: +ms.at(3) }; return await sock.sendMessage(jid, { text: `❤️ *${ms.at(1)}:* ${ms.at(2)}/${ms.at(3)} HP` }, { quoted: msg }); }
                    if (mm && hps[jid][mm.at(1).toLowerCase()]) { const f = hps[jid][mm.at(1).toLowerCase()]; f.a = Math.max(0, Math.min(f.m, f.a + (+mm.at(2)))); return await sock.sendMessage(jid, { text: `💔 *${f.n}:* ${f.a}/${f.m} HP` }, { quoted: msg }); }
                }
                if (txt === '/mostrarhp') {
                    const l = hps[jid] ? Object.values(hps[jid]) : [];
                    await sock.sendMessage(jid, { text: l.length ? `📊 *VIDA*\n\n${l.map(f => `❤️ *${f.n}:* ${f.a}/${f.m}`).join('\n')}` : '📭 Sem HP.' }, { quoted: msg });
                }
                if (txt.startsWith('/status ')) {
                    const p = orig.slice(8).trim().split(/\s+/); if (p.length < 2) return;
                    const n = (p.length >= 3 && p.at(1).length === 1) ? `${p.at(0)} ${p.at(1)}` : p.at(0), c = (p.length >= 3 && p.at(1).length === 1) ? p.slice(2).join(' ') : p.slice(1).join(' ');
                    if (!st[jid]) st[jid] = {}; if (!st[jid][n]) st[jid][n] = []; st[jid][n].push(c);
                    await sock.sendMessage(jid, { text: `🧪 *${n}:* _${c}_` }, { quoted: msg });
                }
                if (txt === '/mostrarstatus') {
                    const m = st[jid] || {}, k = Object.keys(m).filter(x => m[x].length);
                    await sock.sendMessage(jid, { text: k.length ? `🧪 *STATUS*\n\n${k.map(n => `• *${n}:* ${m[n].join(', ')}`).join('\n')}` : '✨ Sem status.' }, { quoted: msg });
                }
                if (txt.startsWith('/limparstatus ')) { const n = orig.slice(14).trim(); if (st[jid]) delete st[jid][n]; await sock.sendMessage(jid, { text: `🧹 Limpo!` }, { quoted: msg }); }
                if (txt === '/npc') {
                    const p = a => a[Math.floor(Math.random() * a.length)];
                    await sock.sendMessage(jid, { text: `🧙‍♂️ *NPC:* ${p(['Aldric', 'Lyra', 'Garrick', 'Mira', 'Thoren', 'Elena'])} (${p(['Humano', 'Elfo', 'Anão', 'Orc', 'Tiefling'])}) - ${p(['Ferreiro', 'Taverneiro', 'Mercador', 'Guarda', 'Bardo'])} | _${p(['Sussurra', 'Cicatriz no rosto', 'Desconfiado', 'Ri de tudo'])}_` }, { quoted: msg });
                }
                if (txt.startsWith('/rp ')) {
                    const m = orig.slice(4).trim().match(/^\[(.+?)\]\s*(.+)$/);
                    await sock.sendMessage(jid, { text: m ? `🎭 *${m.at(1).toUpperCase()}:*\n_"${m.at(2)}"_` : `🎭 _"${orig.slice(4).trim()}"_` });
                }
                if (txt.startsWith('/gm ')) {
                    const res = rolar(txt.slice(4)); if (!res || res.erro) return;
                    await sock.sendMessage(NUMERO_DO_MESTRE, { text: `🕵️ *${msg.pushName || 'Jogador'}:* ${res.tot} [${res.r.join(', ')}]${res.ext}${res.crit}` });
                    await sock.sendMessage(jid, { text: '🕵️ _Enviado ao Mestre!_' }, { quoted: msg });
                }
                if (txt.startsWith('/') && !txt.includes(' ')) {
                    const res = rolar(txt.slice(1));
                    if (res) await sock.sendMessage(jid, { text: res.erro || `🎲 *Resultado:* ${res.tot}\n📊 *Detalhes:* [${res.r.join(', ')}]${res.ext}${res.crit}` }, { quoted: msg });
                }
            } catch (e) {}
        }
    });
}
iniciarBot();

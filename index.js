const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');

const NUMERO_DO_BOT = '5511974309765';

const app = express();
app.get('/', (req, res) => res.send('Bot RPG Online!'));
app.listen(process.env.PORT || 3000);

async function iniciarBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sessao_bot');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        browser: Browsers.ubuntu('Chrome'),
        printQRInTerminal: false
    });

    if (!sock.authState.creds.registered) {
        setTimeout(async () => {
            try {
                const code = await sock.requestPairingCode(NUMERO_DO_BOT);
                console.log('\n====================================');
                console.log('SEU CODIGO DE PAREAMENTO:', code);
                console.log('====================================\n');
            } catch (err) {
                console.log('Erro ao pedir codigo:', err.message);
            }
        }, 4000);
    }

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            const reconectar = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (reconectar) iniciarBot();
        } else if (connection === 'open') {
            console.log('Bot de RPG conectado com sucesso!');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages;
        if (!msg || !msg.message || msg.key.fromMe) return;

        const jid = msg.key.remoteJid;
        const texto = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim().toLowerCase();

        if (texto === '/menucompleto' || texto === '/menu') {
            const menu = `🎲 *MENU COMPLETO - BOT RPG* 🎲\n\n` +
                         `📌 */menucompleto* - Mostra esta lista\n` +
                         `🎲 */2d20+2* - Rola 2 dados de 20 lados e soma 2\n` +
                         `🎲 */d100* - Rola 1 dado de 100 lados\n` +
                         `🎲 */3d6-1* - Rola 3 dados de 6 lados e subtrai 1`;
            await sock.sendMessage(jid, { text: menu }, { quoted: msg });
        }

        const matchDado = texto.match(/^\/(\d*)d(\d+)([+-]\d+)?$/);
        if (matchDado) {
            const qtd = parseInt(matchDado || '1', 10);
            const lados = parseInt(matchDado, 10);
            const mod = parseInt(matchDado || '0', 10);

            if (qtd > 50 || lados > 1000 || qtd < 1 || lados < 2) {
                return await sock.sendMessage(jid, { text: '❌ Limite: até 50 dados de no máximo 1000 lados.' }, { quoted: msg });
            }

            let rolagens = [];
            let soma = 0;
            for (let i = 0; i < qtd; i++) {
                const valor = Math.floor(Math.random() * lados) + 1;
                rolagens.push(valor);
                soma += valor;
            }

            const total = soma + mod;
            const modTexto = mod !== 0 ? ` ${mod > 0 ? '+' + mod : mod}` : '';
            const resposta = `🎲 *Resultado:* ${total}\n📊 *Detalhes:* [${rolagens.join(', ')}]${modTexto}`;
            
            await sock.sendMessage(jid, { text: resposta }, { quoted: msg });
        }
    });
}

iniciarBot();

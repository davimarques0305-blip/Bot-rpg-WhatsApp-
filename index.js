const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');
const QRCode = require('qrcode');

const app = express();
let qrAtual = null;
let statusBot = 'Aguardando QR Code...';
const iniciativasSalvas = {};

app.get('/', async (req, res) => {
    if (statusBot === 'Conectado!') {
        return res.send('<h1 style="font-family:sans-serif;text-align:center;margin-top:50px;">✅ Bot de RPG Conectado!</h1>');
    }
    if (!qrAtual) {
        return res.send('<meta http-equiv="refresh" content="3"><h2 style="font-family:sans-serif;text-align:center;margin-top:50px;">⏳ Gerando QR Code, aguarde...</h2>');
    }
    const img = await QRCode.toDataURL(qrAtual);
    res.send(`<meta http-equiv="refresh" content="15"><div style="text-align:center;font-family:sans-serif;margin-top:30px;"><h2>Escaneie no WhatsApp Business</h2><img src="${img}" style="width:300px;height:300px;" /><p>Atualiza a cada 15s.</p></div>`);
});

app.listen(process.env.PORT || 3000);

function extrairTexto(message) {
    if (!message) return '';
    if (message.ephemeralMessage) return extrairTexto(message.ephemeralMessage.message);
    if (message.viewOnceMessage) return extrairTexto(message.viewOnceMessage.message);
    if (message.viewOnceMessageV2) return extrairTexto(message.viewOnceMessageV2.message);
    return message.conversation || message.extendedTextMessage?.text || '';
}

async function iniciarBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sessao_bot');
    const { version } = await fetchLatestBaileysVersion();
    const logger = pino({ level: 'silent' });

    const sock = makeWASocket({
        version,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, logger)
        },
        logger,
        browser: Browsers.ubuntu('Chrome'),
        syncFullHistory: false,
        markOnlineOnConnect: true
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
            qrAtual = qr;
            statusBot = 'Aguardando leitura';
        }
        if (connection === 'close') {
            qrAtual = null;
            statusBot = 'Reconectando...';
            const reconectar = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (reconectar) setTimeout(iniciarBot, 3000);
        } else if (connection === 'open') {
            qrAtual = null;
            statusBot = 'Conectado!';
            console.log('Bot de RPG conectado com sucesso!');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        for (const msg of messages) {
            try {
                if (!msg.message || msg.key.fromMe) continue;

                const jid = msg.key.remoteJid;
                const texto = extrairTexto(msg.message).trim().toLowerCase();
                if (!texto) continue;

                if (texto === '/menucompleto' || texto === '/menu') {
                    const menu = `🎲 *MENU COMPLETO - BOT RPG* 🎲\n\n` +
                                 `📌 */menucompleto* - Mostra esta lista\n` +
                                 `⚔️ */iniciativa* - Rola 1d20 para os jogadores e salva\n` +
                                 `📋 */mostrariniciativas* - Mostra a iniciativa salva\n` +
                                 `🔄 */resetariniciativas* - Zera para rolar de novo\n` +
                                 `🎲 */2d20+2* - Rola 2 dados de 20 e soma 2\n` +
                                 `✖️ */2d20x3* - Rola 2 dados de 20 e multiplica por 3\n` +
                                 `💥 */2d20+2x3* - Soma 2 e multiplica por 3`;
                    await sock.sendMessage(jid, { text: menu }, { quoted: msg });
                }

                if (texto === '/iniciativa') {
                    if (iniciativasSalvas[jid] && iniciativasSalvas[jid].length > 0) {
                        return await sock.sendMessage(jid, {
                            text: '⚠️ Já existe uma iniciativa rolando! Use */mostrariniciativas* para ver ou */resetariniciativas* para zerar.'
                        }, { quoted: msg });
                    }

                    const jogadores = ['Davi A', 'Davi L', 'Davi M', 'João', 'Vitor'];
                    const resultados = jogadores.map(nome => ({
                        nome,
                        valor: Math.floor(Math.random() * 20) + 1
                    }));

                    resultados.sort((a, b) => b.valor - a.valor);
                    iniciativasSalvas[jid] = resultados;

                    const lista = resultados.map((item, i) => `${i + 1}º *${item.nome}:* ${item.valor}`).join('\n');
                    await sock.sendMessage(jid, { text: `⚔️ *ORDEM DE INICIATIVA (1d20)* ⚔️\n\n${lista}` }, { quoted: msg });
                }

                if (texto === '/mostrariniciativas') {
                    const listaAtual = iniciativasSalvas[jid];
                    if (!listaAtual || listaAtual.length === 0) {
                        return await sock.sendMessage(jid, {
                            text: '📭 Nenhuma iniciativa ativa. Use */iniciativa* para rolar!'
                        }, { quoted: msg });
                    }

                    const lista = listaAtual.map((item, i) => `${i + 1}º *${item.nome}:* ${item.valor}`).join('\n');
                    await sock.sendMessage(jid, { text: `📋 *INICIATIVA ATUAL* 📋\n\n${lista}` }, { quoted: msg });
                }

                if (texto === '/resetariniciativas') {
                    iniciativasSalvas[jid] = [];
                    await sock.sendMessage(jid, {
                        text: '🔄 *Iniciativas zeradas!* Pode usar */iniciativa* novamente.'
                    }, { quoted: msg });
                }

                const matchDado = texto.match(/^\/(\d*)d(\d+)([+-]\d+)?(?:[x*](\d+))?([+-]\d+)?$/);
                if (matchDado) {
                    const qtd = parseInt(matchDado.at(1) || '1', 10);
                    const lados = parseInt(matchDado.at(2), 10);
                    const modAntes = parseInt(matchDado.at(3) || '0', 10);
                    const mult = parseInt(matchDado.at(4) || '1', 10);
                    const modDepois = parseInt(matchDado.at(5) || '0', 10);

                    if (qtd > 50 || lados > 1000 || qtd < 1 || lados < 2 || mult > 100 || mult < 1) {
                        return await sock.sendMessage(jid, { text: '❌ Limite: até 50 dados, 1000 lados e multiplicador até 100x.' }, { quoted: msg });
                    }

                    let rolagens = [];
                    let soma = 0;
                    for (let i = 0; i < qtd; i++) {
                        const valor = Math.floor(Math.random() * lados) + 1;
                        rolagens.push(valor);
                        soma += valor;
                    }

                    const total = ((soma + modAntes) * mult) + modDepois;
                    let extras = '';
                    if (modAntes !== 0) extras += ` ${modAntes > 0 ? '+' + modAntes : modAntes}`;
                    if (mult !== 1) extras += ` x${mult}`;
                    if (modDepois !== 0) extras += ` ${modDepois > 0 ? '+' + modDepois : modDepois}`;

                    await sock.sendMessage(jid, {
                        text: `🎲 *Resultado:* ${total}\n📊 *Detalhes:* [${rolagens.join(', ')}]${extras}`
                    }, { quoted: msg });
                }
            } catch (erro) {
                console.log('Erro ignorado:', erro.message);
            }
        }
    });
}

iniciarBot();

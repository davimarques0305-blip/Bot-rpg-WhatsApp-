const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');
const QRCode = require('qrcode');

const app = express();
let qrAtual = null;
let statusBot = 'Aguardando QR Code...';

// TROQUE PELO SEU NUMERO PESSOAL (MESTRE) PARA RECEBER AS ROLAGENS SECRETAS DO /gm
const NUMERO_DO_MESTRE = '5511941837274@s.whatsapp.net';

// Memória da sessão por grupo
const iniciativasSalvas = {};
const hpsSalvos = {};
const statusSalvos = {};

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

function calcularExpressaoDado(expr) {
    const match = expr.trim().toLowerCase().match(/^(\d*)d(\d+)([+-]\d+)?(?:[x*](\d+))?([+-]\d+)?$/);
    if (!match) return null;

    const qtd = parseInt(match.at(1) || '1', 10);
    const lados = parseInt(match.at(2), 10);
    const modAntes = parseInt(match.at(3) || '0', 10);
    const mult = parseInt(match.at(4) || '1', 10);
    const modDepois = parseInt(match.at(5) || '0', 10);

    if (qtd > 50 || lados > 1000 || qtd < 1 || lados < 2 || mult > 100 || mult < 1) {
        return { erro: '❌ Limite: até 50 dados, 1000 lados e multiplicador até 100x.' };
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

    // Aviso de Crítico ou Falha Crítica no d20
    let avisoCritico = '';
    if (lados === 20) {
        if (rolagens.includes(20)) avisoCritico = '\n🔥 *ACERTO CRÍTICO! (20 Natural)* 🔥';
        else if (rolagens.includes(1)) avisoCritico = '\n💀 *FALHA CRÍTICA! (1 Natural)* 💀';
    }

    return { total, rolagens, extras, avisoCritico };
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
                const textoOriginal = extrairTexto(msg.message).trim();
                const texto = textoOriginal.toLowerCase();
                if (!texto) continue;

                // 1. MENU COMPLETO
                if (texto === '/menucompleto' || texto === '/menu') {
                    const menu = `🎲 *MENU COMPLETO - BOT RPG* 🎲\n\n` +
                                 `*📊 DADOS & TESTES*\n` +
                                 `🎲 */2d20+2* ou */2d20x3* - Rola dados (com crítico auto)\n` +
                                 `🍀 */vantagem +2* - Rola 2d20 e pega o maior\n` +
                                 `🥀 */desvantagem -1* - Rola 2d20 e pega o menor\n` +
                                 `🕵️ */gm 1d20+5* - Rola secreto no privado do Mestre\n\n` +
                                 `*⚔️ COMBATE & TURNOS*\n` +
                                 `⚡ */iniciativa* - Rola 1d20 pros jogadores e ordena\n` +
                                 `👹 */addiniciativa Boss +3* - Adiciona inimigo na ordem\n` +
                                 `📋 */mostrariniciativas* - Mostra a lista de turnos\n` +
                                 `🔄 */resetariniciativas* - Zera as iniciativas\n\n` +
                                 `*❤️ VIDA & CONDIÇÕES*\n` +
                                 `❤️ */hp Davi A 40/50* - Define vida atual e máxima\n` +
                                 `💔 */hp Davi A -12* - Desconta dano (ou +10 cura)\n` +
                                 `📊 */mostrarhp* - Mostra a vida de todos\n` +
                                 `🧪 */status Davi A Envenenado (3t)* - Marca condição\n` +
                                 `📜 */mostrarstatus* - Lista condições ativas\n` +
                                 `🧹 */limparstatus Davi A* - Remove condições do alvo\n\n` +
                                 `*🧙‍♂️ MESTRE & INTERPRETAÇÃO*\n` +
                                 `🎭 */npc* - Gera um NPC aleatório na hora\n` +
                                 `💬 */rp [Nome] Fala* - Formata fala de personagem`;
                    await sock.sendMessage(jid, { text: menu }, { quoted: msg });
                }

                // 2. INICIATIVA DOS JOGADORES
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

                // 3. ADICIONAR INIMIGO NA INICIATIVA (/addiniciativa Boss +3)
                if (texto.startsWith('/addiniciativa ')) {
                    const args = textoOriginal.slice(15).trim();
                    const matchIni = args.match(/^(.+?)(?:\s*([+-]\d+))?$/);
                    if (!matchIni) {
                        return await sock.sendMessage(jid, { text: '❌ Use: */addiniciativa Nome +2*' }, { quoted: msg });
                    }

                    const nomeInimigo = matchIni.at(1).trim();
                    const bonus = parseInt(matchIni.at(2) || '0', 10);
                    const dado = Math.floor(Math.random() * 20) + 1;
                    const total = dado + bonus;

                    if (!iniciativasSalvas[jid]) iniciativasSalvas[jid] = [];
                    iniciativasSalvas[jid].push({ nome: `👹 ${nomeInimigo}`, valor: total });
                    iniciativasSalvas[jid].sort((a, b) => b.valor - a.valor);

                    const lista = iniciativasSalvas[jid].map((item, i) => `${i + 1}º *${item.nome}:* ${item.valor}`).join('\n');
                    await sock.sendMessage(jid, {
                        text: `👹 *${nomeInimigo}* tirou *${total}* (${dado}${bonus >= 0 ? '+' + bonus : bonus})!\n\n📋 *NOVA ORDEM:*\n${lista}`
                    }, { quoted: msg });
                }

                if (texto === '/mostrariniciativas') {
                    const listaAtual = iniciativasSalvas[jid];
                    if (!listaAtual || listaAtual.length === 0) {
                        return await sock.sendMessage(jid, { text: '📭 Nenhuma iniciativa ativa. Use */iniciativa*!' }, { quoted: msg });
                    }
                    const lista = listaAtual.map((item, i) => `${i + 1}º *${item.nome}:* ${item.valor}`).join('\n');
                    await sock.sendMessage(jid, { text: `📋 *INICIATIVA ATUAL* 📋\n\n${lista}` }, { quoted: msg });
                }

                if (texto === '/resetariniciativas') {
                    iniciativasSalvas[jid] = [];

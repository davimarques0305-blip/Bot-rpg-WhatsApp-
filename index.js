const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');
const QRCode = require('qrcode');

const app = express();
let qrAtual = null;
let statusBot = 'Aguardando QR Code...';

// TROQUE PELO SEU NUMERO PESSOAL (MESTRE) PARA RECEBER OS /gm
const NUMERO_DO_MESTRE = '5511941837274@s.whatsapp.net';

const iniciativasSalvas = {};
const hpsSalvos = {};
const statusSalvos = {};
const npcAtivo = {};

app.get('/', async (req, res) => {
    if (statusBot === 'Conectado!') {
        return res.send('<h1 style="font-family:sans-serif;text-align:center;margin-top:50px;">✅ Bot de RPG Conectado!</h1>');
    }
    if (!qrAtual) {
        return res.send('<meta http-equiv="refresh" content="3"><h2 style="font-family:sans-serif;text-align:center;margin-top:50px;">⏳ Gerando QR Code, aguarde...</h2>');
    }
    const img = await QRCode.toDataURL(qrAtual);
    res.send(`
        <meta http-equiv="refresh" content="15">
        <div style="text-align:center;font-family:sans-serif;margin-top:30px;">
            <h2>Escaneie no WhatsApp Business</h2>
            <img src="${img}" style="width:300px;height:300px;" />
            <p>A página atualiza sozinha a cada 15 segundos.</p>
        </div>
    `);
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
                                 `🧪 */status Davi A Envenenado* - Marca condição\n` +
                                 `📜 */mostrarstatus* - Lista condições ativas\n` +
                                 `🧹 */limparstatus Davi A* - Remove condições do alvo\n\n` +
                                 `*🧙‍♂️ MESTRE & INTERPRETAÇÃO*\n` +
                                 `🎭 */npc* - Gera um NPC detalhado na hora\n` +
                                 `🗣️ */falarnpc Oi!* - Conversa com o NPC criado\n` +
                                 `💬 */rp [Nome] Fala* - Formata fala de personagem`;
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
                    await sock.sendMessage(jid, { text: '🔄 *Iniciativas zeradas!*' }, { quoted: msg });
                }
                if (texto.startsWith('/vantagem') || texto.startsWith('/desvantagem')) {
                    const isVantagem = texto.startsWith('/vantagem');
                    const modMatch = texto.match(/([+-]\d+)$/);
                    const mod = parseInt(modMatch ? modMatch.at(1) : '0', 10);

                    const d1 = Math.floor(Math.random() * 20) + 1;
                    const d2 = Math.floor(Math.random() * 20) + 1;
                    const escolhido = isVantagem ? Math.max(d1, d2) : Math.min(d1, d2);
                    const total = escolhido + mod;
                    const modTxt = mod !== 0 ? ` ${mod > 0 ? '+' + mod : mod}` : '';

                    const titulo = isVantagem ? '🍀 *VANTAGEM*' : '🥀 *DESVANTAGEM*';
                    await sock.sendMessage(jid, {
                        text: `${titulo}\n🎲 *Resultado:* ${total}\n📊 *Dados:* [${d1}, ${d2}] -> *${escolhido}*${modTxt}`
                    }, { quoted: msg });
                }

                if (texto.startsWith('/hp ')) {
                    const args = textoOriginal.slice(4).trim();
                    if (!hpsSalvos[jid]) hpsSalvos[jid] = {};

                    const matchSet = args.match(/^(.+?)\s+(\d+)\/(\d+)$/);
                    if (matchSet) {
                        const nome = matchSet.at(1).trim();
                        const atual = parseInt(matchSet.at(2), 10);
                        const max = parseInt(matchSet.at(3), 10);
                        hpsSalvos[jid][nome.toLowerCase()] = { nome, atual, max };
                        return await sock.sendMessage(jid, { text: `❤️ *${nome}:* ${atual}/${max} HP registrado!` }, { quoted: msg });
                    }

                    const matchMod = args.match(/^(.+?)\s+([+-]\d+)$/);
                    if (matchMod) {
                        const nomeBusca = matchMod.at(1).trim().toLowerCase();
                        const delta = parseInt(matchMod.at(2), 10);
                        const ficha = hpsSalvos[jid][nomeBusca];

                        if (!ficha) {
                            return await sock.sendMessage(jid, { text: '❌ Personagem não encontrado. Cadastre primeiro com */hp Nome 50/50*.' }, { quoted: msg });
                        }

                        ficha.atual = Math.max(0, Math.min(ficha.max, ficha.atual + delta));
                        const emoji = delta < 0 ? '💔' : '💚';
                        const alerta = ficha.atual === 0 ? ' 💀 *(CAÍDO!)*' : '';
                        return await sock.sendMessage(jid, {
                            text: `${emoji} *${ficha.nome}:* ${ficha.atual}/${ficha.max} HP (${delta > 0 ? '+' + delta : delta})${alerta}`
                        }, { quoted: msg });
                    }

                    await sock.sendMessage(jid, { text: '❌ Use */hp Nome 50/50* para definir ou */hp Nome -10* para dano/cura.' }, { quoted: msg });
                }

                if (texto === '/mostrarhp') {
                    const listaHp = hpsSalvos[jid] ? Object.values(hpsSalvos[jid]) : [];
                    if (listaHp.length === 0) {
                        return await sock.sendMessage(jid, { text: '📭 Nenhum HP cadastrado. Use */hp Nome 50/50*.' }, { quoted: msg });
                    }
                    const textoHp = listaHp.map(f => `❤️ *${f.nome}:* ${f.atual}/${f.max} HP${f.atual === 0 ? ' 💀' : ''}`).join('\n');
                    await sock.sendMessage(jid, { text: `📊 *PONTOS DE VIDA* 📊\n\n${textoHp}` }, { quoted: msg });
                }

                if (texto.startsWith('/status ')) {
                    const args = textoOriginal.slice(8).trim();
                    const partes = args.split(/\s+/);
                    if (partes.length < 2) {
                        return await sock.sendMessage(jid, { text: '❌ Use: */status Nome Condição*' }, { quoted: msg });
                    }
                    let nome, condicao;
                    if (partes.length >= 3 && partes.at(1).length === 1) {
                        nome = `${partes.at(0)} ${partes.at(1)}`;
                        condicao = partes.slice(2).join(' ');
                    } else {
                        nome = partes.at(0);
                        condicao = partes.slice(1).join(' ');
                    }

                    if (!statusSalvos[jid]) statusSalvos[jid] = {};
                    if (!statusSalvos[jid][nome]) statusSalvos[jid][nome] = [];
                    statusSalvos[jid][nome].push(condicao);

                    await sock.sendMessage(jid, { text: `🧪 *${nome}* agora está: _${condicao}_` }, { quoted: msg });
                }

                if (texto === '/mostrarstatus') {
                    const mapa = statusSalvos[jid] || {};
                    const chaves = Object.keys(mapa).filter(k => mapa[k].length > 0);
                    if (chaves.length === 0) {
                        return await sock.sendMessage(jid, { text: '✨ Nenhuma condição ativa no momento!' }, { quoted: msg });
                    }
                    const lista = chaves.map(nome => `• *${nome}:* ${mapa[nome].join(', ')}`).join('\n');
                    await sock.sendMessage(jid, { text: `🧪 *CONDIÇÕES ATIVAS* 🧪\n\n${lista}` }, { quoted: msg });
                }

                if (texto.startsWith('/limparstatus ')) {
                    const nome = textoOriginal.slice(14).trim();
                    if (statusSalvos[jid]) delete statusSalvos[jid][nome];
                    await sock.sendMessage(jid, { text: `🧹 Condições de *${nome}* removidas!` }, { quoted: msg });
                }
                if (texto === '/npc') {
                    const nomes = [
                        'Aldric', 'Lyra', 'Garrick', 'Mira', 'Thoren', 'Elena', 'Kael', 'Vespera', 'Bram', 'Isolde',
                        'Dorian', 'Selene', 'Roderick', 'Freya', 'Cassian', 'Nyx', 'Gideon', 'Astrid', 'Lucien', 'Rowena',
                        'Corvus', 'Sylphie', 'Magnus', 'Evelyn', 'Orin', 'Talia', 'Cedric', 'Morgana', 'Fenrir', 'Clara',
                        'Balthazar', 'Aria', 'Vane', 'Seraphina', 'Draven', 'Helena', 'Torin', 'Ophelia', 'Silas', 'Zara'
                    ];
                    const racas = ['Humano', 'Elfo', 'Anão', 'Meio-Orc', 'Halfling', 'Tiefling', 'Gnomo', 'Meio-Elfo', 'Draconato'];
                    const profissoes = [
                        'Ferreiro veterano', 'Taverneiro fofoqueiro', 'Mercador de relíquias', 'Guarda da cidade',
                        'Bardo aposentado', 'Alquimista excêntrico', 'Caçador de recompensas', 'Curandeiro de beco',
                        'Cartógrafo viajante', 'Escriba da guilda', 'Contrabandista discreto', 'Coveiro filosófico'
                    ];
                    const perfis = [
                        { tipo: 'desconfiado', desc: 'Extremamente desconfiado, fala baixo olhando por cima do ombro e nunca revela o que sabe de graça.' },
                        { tipo: 'barulhento', desc: 'Expansivo e barulhento, ri de qualquer desgraça e trata estranhos como velhos amigos de infância.' },
                        { tipo: 'frio', desc: 'Frio, calculista e excessivamente educado; mede cada palavra como se estivesse fechando um contrato.' },
                        { tipo: 'paranoico', desc: 'Paranoico e supersticioso, bate na madeira a cada frase e acredita que está sendo seguido por espiões.' },
                        { tipo: 'melancolico', desc: 'Nostálgico e melancólico, vive relembrando uma antiga glória perdida e suspira antes de responder.' },
                        { tipo: 'ganancioso', desc: 'Ganancioso mas covarde; topa ajudar em qualquer coisa por algumas moedas, mas foge ao primeiro sinal de perigo.' },
                        { tipo: 'curioso', desc: 'Curioso ao extremo, faz perguntas invasivas sobre os equipamentos e cicatrizes do grupo sem nenhum filtro.' },
                        { tipo: 'sarcastico', desc: 'Cínico e sarcástico, responde tudo com ironia fina e parece entediado até diante de ameaças mortais.' }
                    ];

                    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
                    const escolhido = {
                        nome: pick(nomes),
                        raca: pick(racas),
                        profissao: pick(profissoes),
                        perfil: pick(perfis)
                    };
                    npcAtivo[jid] = escolhido;

                    const npcTexto = `🧙‍♂️ *FICHA RÁPIDA DE NPC* 🧙‍♂️\n\n` +
                                     `👤 *Nome:* ${escolhido.nome}\n` +
                                     `🧬 *Raça:* ${escolhido.raca}\n` +
                                     `⚒️ *Ocupação:* ${escolhido.profissao}\n` +
                                     `🧠 *Personalidade:* _${escolhido.perfil.desc}_\n\n` +
                                     `💬 _Use */falarnpc [sua fala]* para conversar com ${escolhido.nome}!_`;
                    await sock.sendMessage(jid, { text: npcTexto }, { quoted: msg });
                }

                                if (texto.startsWith('/falarnpc ')) {
                    const npc = npcAtivo[jid];
                    if (!npc) {
                        return await sock.sendMessage(jid, { text: '❌ Nenhum NPC ativo na cena. Use */npc* primeiro!' }, { quoted: msg });
                    }

                    const fala = textoOriginal.slice(10).trim();
                    if (!fala) return;

                    if (!process.env.OPENROUTER_API_KEY) {
                        return await sock.sendMessage(jid, { text: '⚠️ Chave OPENROUTER_API_KEY não configurada no Render!' }, { quoted: msg });
                    }

                    if (!npc.historico) npc.historico = [];
                    const quemFalou = msg.pushName || 'Aventureiro';

                    const promptSistema = `Você está interpretando um NPC em uma mesa de RPG em português. Aja 100% como o personagem, sem sair do papel e sem dizer que é uma IA.
Ficha do personagem:
- Nome: ${npc.nome}
- Raça: ${npc.raca}
- Profissão: ${npc.profissao}
- Personalidade: ${npc.perfil.desc}

Regras:
1. Aja e fale de acordo com sua profissão e visão de mundo, mas NÃO fique repetindo o nome da profissão o tempo todo — mostre isso pelas suas atitudes e vocabulário.
2. Inclua breves ações físicas entre asteriscos (ex: *limpa o balcão*, *estreita os olhos*).
3. Responda de forma envolvente em no máximo 2 ou 3 frases curtas (ideal para WhatsApp).`;

                    const mensagensChat = [
                        { role: 'system', content: promptSistema },
                        ...npc.historico.slice(-6),
                        { role: 'user', content: `${quemFalou} diz: "${fala}"` }
                    ];

                    try {
                        const respApi = await fetch('https://openrouter.ai', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`
                            },
                            body: JSON.stringify({
                                model: 'openrouter/free',
                                messages: mensagensChat,
                                max_tokens: 200,
                                temperature: 0.8
                            })
                        });

                        const dados = await respApi.json();
                        const respostaIA = dados?.choices?.at(0)?.message?.content?.trim();

                        if (!respostaIA) {
                            return await sock.sendMessage(jid, { text: '❌ O NPC ficou em silêncio (erro na IA).' }, { quoted: msg });
                        }

                        npc.historico.push({ role: 'user', content: `${quemFalou} diz: "${fala}"` });
                        npc.historico.push({ role: 'assistant', content: respostaIA });

                        await sock.sendMessage(jid, { text: `🗣️ *${npc.nome}:*\n${respostaIA}` }, { quoted: msg });
                    } catch (err) {
                        await sock.sendMessage(jid, { text: '❌ Falha ao conectar com a mente do NPC.' }, { quoted: msg });
                    }
                }


                    const fala = textoOriginal.slice(10).trim();
                    const fLow = fala.toLowerCase();
                    const ehPergunta = fala.includes('?') || /^(quem|onde|quando|como|por que|qual|sabe|viu)/.test(fLow);
                    const ehDinheiro = /(ouro|moeda|pagar|comprar|vender|quanto|preço|preco|dinheiro)/.test(fLow);
                    const ehAmeaca = /(matar|espada|atacar|ameaça|ameaca|sangue|bater|lutar|morrer)/.test(fLow);

                    const respostas = {
                        desconfiado: ehAmeaca ? '*recua um passo levando a mão à cintura* "Abaixe esse tom se quiser sair inteiro deste beco..."'
                                   : ehDinheiro ? '*olha para os lados antes de sussurrar* "Mostre as moedas primeiro, depois eu digo o que tenho."'
                                   : ehPergunta ? '*estreita os olhos e fala baixo* "Quem quer saber? Informação por aqui custa caro e atrai gente perigosa."'
                                   : '*cruza os braços desconfiado* "Não sei quem vocês são, mas é melhor falarem rápido o que querem."',
                        barulhento: ehAmeaca ? '*dá uma gargalhada alta batendo na própria barriga* "HAHAHA! Gostei da coragem! Vai encarar mesmo?!"'
                                  : ehDinheiro ? '*abre um sorrisão largo* "Agora sim estamos falando a minha língua, meu amigo! Puxa uma cadeira!"'
                                  : ehPergunta ? '*dá um tapão nas suas costas* "Boa pergunta! Mas antes de responder, me diz de onde vocês vieram!"'
                                  : '*abre os braços animado* "Seja muito bem-vindo! Estava mesmo precisando de gente animada por aqui!"',
                        frio: ehAmeaca ? '*ajeita a gola sem piscar* "Ameaças são ferramentas de quem não tem argumentos. Sugiro que reconsidere."'
                            : ehDinheiro ? '*cruza os dedos sobre a mesa* "Tudo tem um valor exato. Diga sua oferta e avaliarei se vale meu tempo."'
                            : ehPergunta ? '*observa você em silêncio por três segundos* "A resposta depende inteiramente do que vocês têm a oferecer em troca."'
                            : '*faz um leve aceno com a cabeça* "Prossiga. Meu tempo é escasso, então seja objetivo."',
                        paranoico: ehAmeaca ? '*arregala os olhos e olha pro teto* "Eu sabia! Vocês trabalham pra eles, não é?! Fiquem longe!"'
                                 : ehDinheiro ? '*esconde a bolsa sob o casaco* "Fale baixo! Se ouvirem que estamos negociando, vão nos seguir até em casa!"'
                                 : ehPergunta ? '*bate três vezes na madeira e sussurra* "Não pergunte isso em voz alta... as paredes têm ouvidos nesta cidade."'
                                 : '*olha nervoso para a porta* "Shhh! Não fiquem parados muito tempo perto de mim, podem estar nos vigiando!"',
                        melancolico: ehAmeaca ? '*solta um longo suspiro cansado* "Faça o que tiver que fazer... já vi coisas bem piores nos velhos tempos."'
                                   : ehDinheiro ? '*olha para o vazio com tristeza* "Ouro não traz de volta o que perdi... mas ainda paga o pão de hoje."'
                                   : ehPergunta ? '*abaixa o olhar nostálgico* "Antigamente eu saberia te responder com certeza... hoje tudo mudou demais."'
                                   : '*dá um sorriso triste* "Faz tempo que ninguém para para conversar comigo desse jeito..."',
                        ganancioso: ehAmeaca ? '*levanta as mãos tremendo* "C-calma! Não precisa de violência! Eu faço o que vocês quiserem, só não me machuquem!"'
                                  : ehDinheiro ? '*os olhos brilham na hora* "Ouro?! Ah, para clientes generosos eu faço até o impossível! Quanto estamos falando?"'
                                  : ehPergunta ? '*esfrega os dedos um no outro* "Olha, a minha memória anda meio fraca... mas umas 10 moedas de ouro refrescam ela rapidinho!"'
                                  : '*sorri nervoso ajeitando as roupas* "Se houver lucro envolvido, podem contar comigo — desde que não seja perigo!"',
                        curioso: ehAmeaca ? '*inclina a cabeça fascinado* "Uau, que arma interessante! Onde você conseguiu essa lâmina? Ela já matou muita gente?"'
                               : ehDinheiro ? '*aproxima o rosto tentando ver sua bolsa* "Deixa eu ver que tipo de moedas vocês usam! São cunhadas no reino vizinho?"'
                               : ehPergunta ? '*ignora sua pergunta e aponta pra sua armadura* "Espera aí, como você conseguiu essa cicatriz? Foi um monstro?!"'
                               : '*rodeia vocês observando cada detalhe* "Vocês são aventureiros, né? Dá pra ver pelas botas gastas! Qual foi a última missão?"',
                        sarcastico: ehAmeaca ? '*revira os olhos bocejando* "Nossa, que medo... estou até tremendo. Vai ficar só ameaçando ou vai fazer alguma coisa?"'
                                  : ehDinheiro ? '*dá um sorriso irônico* "Com essas migalhas aí vocês mal compram um copo d’água suja por aqui."'
                                  : ehPergunta ? '*ergue uma sobrancelha* "Sério mesmo que você achou que eu ia responder isso de graça? Vocês são ótimos."'
                                  : '*bate palmas bem devagar* "Brilhante. Mais um grupo de heróis achando que vai salvar o dia por aqui..."'
                    };

                    const falaNpc = respostas[npc.perfil.tipo];
                    await sock.sendMessage(jid, { text: `🗣️ *${npc.nome} (${npc.profissao}):*\n${falaNpc}` }, { quoted: msg });
                }

                if (texto.startsWith('/rp ')) {
                    const conteudo = textoOriginal.slice(4).trim();
                    const matchRp = conteudo.match(/^\[(.+?)\]\s*(.+)$/);
                    const formatado = matchRp ? `🎭 *${matchRp.at(1).toUpperCase()}:*\n_"${matchRp.at(2)}"_` : `🎭 _"${conteudo}"_`;
                    await sock.sendMessage(jid, { text: formatado });
                }

                if (texto.startsWith('/gm ')) {
                    const expr = texto.slice(4).trim();
                    const res = calcularExpressaoDado(expr);
                    if (!res || res.erro) return await sock.sendMessage(jid, { text: res?.erro || '❌ Use: */gm 1d20+5*' }, { quoted: msg });
                    const quemRolou = msg.pushName || 'Um jogador';
                    const msgSecreta = `🕵️ *ROLAGEM SECRETA (${quemRolou})*\n🎲 *Comando:* /${expr}\n💥 *Resultado:* ${res.total}\n📊 *Detalhes:* [${res.rolagens.join(', ')}]${res.extras}${res.avisoCritico}`;
                    await sock.sendMessage(NUMERO_DO_MESTRE, { text: msgSecreta });
                    await sock.sendMessage(jid, { text: '🕵️ _Rolagem secreta enviada ao Mestre!_' }, { quoted: msg });
                }

                if (texto.startsWith('/') && !texto.includes(' ')) {
                    const res = calcularExpressaoDado(texto.slice(1));
                    if (res) {
                        if (res.erro) return await sock.sendMessage(jid, { text: res.erro }, { quoted: msg });
                        await sock.sendMessage(jid, { text: `🎲 *Resultado:* ${res.total}\n📊 *Detalhes:* [${res.rolagens.join(', ')}]${res.extras}${res.avisoCritico}` }, { quoted: msg });
                    }
                }
            } catch (erro) {
                console.log('Erro ignorado na mensagem:', erro.message);
            }
        }
    });
}

iniciarBot();

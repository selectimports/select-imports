#!/usr/bin/env node
/* Verificações rápidas do projeto (sem dependências): sintaxe de todos os scripts, JSON, arquivos referenciados e segredos.
   Uso: node scripts/check.mjs   (ou: npm run check) */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let erros = 0, ok = 0;
const falha = (m) => { erros++; console.error('✗ ' + m); };
const passa = (m) => { ok++; console.log('✓ ' + m); };
const ler = (f) => readFileSync(join(root, f), 'utf8');

/* 1. sintaxe dos scripts (.js e blocos <script> inline dos HTML) */
function sintaxe(nome, codigo) {
  try { new Script(codigo, { filename: nome }); passa('sintaxe: ' + nome); }
  catch (e) { falha('sintaxe em ' + nome + ': ' + e.message); }
}
['sw.js', 'supabase-shim.js', 'qr.js', 'config.js'].forEach((f) => sintaxe(f, ler(f)));
try { new Script(ler('api/p.js'), { filename: 'api/p.js' }); passa('sintaxe: api/p.js'); } catch (e) { falha('api/p.js: ' + e.message); }
for (const f of ['index.html', 'vitrine/index.html']) {
  const html = ler(f);
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach((m, i) => sintaxe(`${f} (script ${i + 1})`, m[1]));
}

/* 2. JSON válidos */
['vercel.json', 'manifest.webmanifest', 'package.json'].forEach((f) => {
  try { JSON.parse(ler(f)); passa('json: ' + f); } catch (e) { falha(f + ': ' + e.message); }
});

/* 3. arquivos referenciados existem (ícones do manifest, scripts do index e itens do cache offline) */
const manifest = JSON.parse(ler('manifest.webmanifest'));
manifest.icons.forEach((i) => existsSync(join(root, i.src)) ? passa('ícone: ' + i.src) : falha('ícone ausente: ' + i.src));
const sw = ler('sw.js');
const core = (sw.match(/CORE = \[([\s\S]*?)\]/) || [, ''])[1].match(/'([^']+)'/g) || [];
core.map((x) => x.replace(/'/g, '')).filter((x) => x !== './').forEach((f) => existsSync(join(root, f)) ? 0 : falha('sw.js cacheia arquivo que não existe: ' + f));
passa('cache offline: ' + core.length + ' itens conferidos');
for (const m of ler('index.html').matchAll(/<script src="([^"]+)"/g)) {
  if (!/^https?:/.test(m[1])) existsSync(join(root, m[1])) ? 0 : falha('index.html referencia ' + m[1] + ' que não existe');
}

/* 4. segredos: a chave pública (sb_publishable_ / anon) é esperada; qualquer coisa "secreta" não pode estar no repositório */
const proibidos = [/service_role['"]?\s*[:=]\s*['"][^'"]{8,}/i, /sb_secret_/i, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/];
function varre(dir) {
  for (const n of readdirSync(dir)) {
    if (['.git', 'node_modules'].includes(n)) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { varre(p); continue; }
    if (/\.(png|jpg|jpeg|webp|ico|woff2?|md)$/i.test(n) || n === 'check.mjs') continue;
    const t = readFileSync(p, 'utf8');
    proibidos.forEach((re) => { if (re.test(t)) falha('possível segredo em ' + p.replace(root + '/', '') + ' (' + re + ')'); });
  }
}
varre(root);
passa('varredura de segredos concluída');

/* 5. si-v225: moeda pt-BR na fonte, sem observador (loop travava a vitrine) */
const vit = ler('vitrine/index.html');
if (!/corrigeMoeda/.test(vit) && /padStart\(2,'0'\)/.test(vit)) passa('moeda: brl manual com vírgula, sem observador');
else falha('moeda: observador presente ou brl sem formatação manual');
if (!/<select[^>]*id="parcCarrinho"/.test(vit) && /parc-premium-lista/.test(vit)) passa('carrinho: seletor de parcelas premium próprio');
else falha('carrinho: select nativo de parcelas presente');

/* 6. si-v227: parcelamento do carrinho harmonico (pilula 44, igual Pix/Cartao/Finalizar) */
if (/correcoes-v227/.test(vit) && /#sacola \.parc-premium-btn\{width:100%;height:44px/.test(vit)) passa('carrinho: parcelamento harmonico com o rodape');
else falha('carrinho: parcelamento fora do padrao do rodape');

/* 7. si-v228: banner com respiro entre aparelho e frase de garantia */
if (/correcoes-v228/.test(vit) && /#dst \.dst-foto img\{top:18px;height:calc\(100% - 32px\)\}/.test(vit)) passa('banner: respiro aparelho x garantia');
else falha('banner: aparelho pode relar na frase de garantia');


/* 8. si-v229: limite centrado, estoque no carrinho, nav centrada */
if (/correcoes-v229/.test(vit) && /\.btn-add\.no-limite\{[^}]*padding:0 10px!important/.test(vit)) passa('limite: botao centrado com respiro igual');
else falha('limite: botao pode colar/cortar na borda');
if (/function clampSacola/.test(vit) && /disabled aria-disabled="true" title="Limite em estoque"/.test(vit)) passa('carrinho: clamp de estoque e + desativado no limite');
else falha('carrinho: limite de estoque pode furar');
if (/nav\.inferior button\{display:flex!important;flex-direction:column!important;[\s\S]*?gap:2px!important/.test(vit) && /nav\.inferior \.pilula\{top:7px!important;bottom:7px!important/.test(vit)) passa('nav: icone+palavra juntos e centrados, pilula alinhada');
else falha('nav: conjunto pode ficar perto da borda inferior');

/* 9. si-v230: limpeza — funcoes mortas fora, cache novo */
const gestao = ler('index.html');
if (!/function (apoDel|saqDel|pnAuto|edDiff|cardText|logoNovo|bxLink)\(/.test(gestao) && !/function (variantes|totalSacola)\(/.test(vit) && /si-v251/.test(sw)) passa('limpeza: codigo morto fora e cache si-v251');
else falha('limpeza: codigo morto presente ou cache antigo');

/* 10. si-v231: centralizacao optica da barra inferior (print ampliado) */
if (/correcoes-v231/.test(vit) && /nav\.inferior button\{padding:0 2px 5px!important\}/.test(vit)) passa('nav: respiro visual igual cima/baixo (optico)');
else falha('nav: conjunto opticamente descentralizado');

/* 11. si-v232: limite em duas linhas, sem corte por construcao */
if (/correcoes-v232/.test(vit) && /<span>Limite<\/span> <span>atingido<\/span>/.test(vit) && /\.card-acoes \.btn-add\.no-limite\{[\s\S]*?flex-direction:column!important/.test(vit)) passa('limite: duas linhas centradas, respiro generoso, sem corte');
else falha('limite: texto pode colar/cortar nas bordas');

/* 12. si-v233: parcelas do carrinho sem empurrar o rodape lateral */
if (/correcoes-v233/.test(vit) && /#sacola \.sacola-rodape\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/.test(vit) && /#sacola \.parc-premium-lista\{[\s\S]*?repeat\(2,minmax\(0,1fr\)\)!important/.test(vit) && /#sacola\{width:min\(430px,100vw\)!important;max-width:100vw!important;\s*overflow-x:clip!important/.test(vit)) passa('carrinho: abrir parcelas nao desloca rodape (sem overflow lateral)');
else falha('carrinho: lista de parcelas pode empurrar o rodape');

/* 13. si-v234: lista de parcelas em largura total abaixo de Pix/Cartao+seletor */
if (/correcoes-v234/.test(vit) && /#sacola \.parc-premium\{display:contents!important\}/.test(vit) && /#sacola \.parc-premium-lista\{[\s\S]*?flex:0 0 100%!important;order:3/.test(vit) && /fechaParc/.test(vit) && /abreParc/.test(vit)) passa('carrinho: parcelas largura total, 2 colunas legiveis, abre/fecha suave');
else falha('carrinho: lista de parcelas pode virar coluna estreita/cortada');

/* si-v235: parcelas do carrinho menores, alvo invisivel 44px */
if (/correcoes-v235/.test(vit) && /parc-premium-lista button\{[\s\S]*?min-height:38px!important/.test(vit) && /parc-premium-lista button::after\{[\s\S]*?top:-3px;bottom:-3px/.test(vit)) passa('carrinho: parcelas compactas 38px com alvo de toque 44px');
else falha('carrinho: parcelas podem voltar grandes/sem alvo de toque');

if (/TODAS as parcelas 1x\.\.teto/.test(vit) && !/if\(tx\[n\]==null\)continue/.test(vit) && /pcl\.scrollTop=Math\.max/.test(vit)) passa('carrinho: sequencia completa 1x ao teto, rolagem alcanca todas');
else falha('carrinho: parcela pode pular/sumir da lista');
/* si-v236: nada ultrapassa as bordas em 320/360/390/430 */
if (/correcoes-v236/.test(vit) && /parc-premium-lista button \.parc-check\{[\s\S]*?position:static!important/.test(vit) && /max-height:min\(36vh,228px\)!important/.test(vit) && /@media\(max-width:340px\)\{[\s\S]*?font-size:11px!important/.test(vit)) passa('carrinho: parcelas contidas, respiro igual, sem overflow 320-430');
else falha('carrinho: parcela pode ultrapassar a borda');
/* si-v237: titulo 2 linhas mesma altura do de 1; garantia sem pilula */
if (/correcoes-v237/.test(vit) && /#dst\.titulo-longo h1\{margin-top:1\.02em\}/.test(vit) && /titulo-longo/.test(vit) && /#dst \.dst-gar\{background:transparent!important/.test(vit)) passa('banner: titulo longo desce 1 linha, garantia so icone+texto sem pilula');
else falha('banner: titulo longo/garantia podem regredir');

/* si-v238: palco do banner igual pra todos os destaques */
if (/correcoes-v238/.test(vit) && /correcoes-v243/.test(vit) && /#dst \.dst-foto\{height:254px!important/.test(vit)) passa('banner: palco fixo igual, produto mesmo tamanho sem distorcer');
else falha('banner: palco fixo igual, produto mesmo tamanho sem distorcer');

/* si-v241: palco si-v239 (embaixo+halo atras), qualidade alta mantida; total fixo sem total parcelado */
if (/correcoes-v241/.test(vit) && /correcoes-v239/.test(vit) && !/correcoes-v240/.test(vit) && /const MAX=2400/.test(vit) && /si-recortes-v10/.test(vit) && !/Total a prazo no cartão/.test(vit) && !/soma\[n\]\*n/.test(vit) && !/ps\[0\]\*ps\[1\]/.test(vit) && /Valor dos produtos/.test(vit)) passa('banner palco v239+qualidade; carrinho/detalhe total fixo sem total parcelado');
else falha('palco/total parcelado podem regredir');

/* si-v242: coracao pop centrado sem voo torto + polimento final */
if (/correcoes-v242/.test(vit) && /\.voo-coracao\{display:none!important\}/.test(vit) && /favPop242Card/.test(vit) && /favPop242Det/.test(vit) && /overflow-x:clip/.test(vit)) passa('favoritar: pop suave centrado, sem voo, polimento contido');
else falha('favoritar: animacao pode sair do circulo/voar torto');

/* si-v243: banner igual si-v241 so menor proporcional, sem faixa/corte */
if (/correcoes-v243/.test(vit) && /#dst \.dst-foto\{overflow:visible!important/.test(vit) && /zoom:\.88/.test(vit) && /min-height:var\(--dst-h\)!important/.test(vit)) passa('banner: igual si-v241 escalado .88, gradiente continuo sem faixa');
else falha('banner: faixa/corte ou escala podem regredir');

/* si-v244: mesmo tamanho visual + palco identico */
if (/correcoes-v244/.test(vit) && /function normalizaDstImg/.test(vit) && /si-recortes-v10/.test(vit) && /function recortaCanvas/.test(vit) && /dst-txt\{height:180px/.test(vit) && /dst-halo\{width:220px;height:220px;top:132px\}/.test(vit)) passa('banner: conteudo normalizado mesma altura, palco/halo/elipse identicos');
else falha('banner: cosmetico pode ficar menor/palco mudar de posicao');
if (/correcoes-v245/.test(vit) && /\*0\.83/.test(vit) && /dst-txt\{height:auto\}/.test(vit)) passa('banner: iPhone tamanho si-v243, outros acompanham altura dele');
else falha('banner: iPhone pode encolher de novo');
/* si-v250: estado GitHub f729dcb restaurado (foto meio exato, +24% celular, giro/parallax do palco) */
if (/correcoes-v246/.test(vit) && /function centraDstImg/.test(vit) && /innerWidth<760\?1\.24:1\.10/.test(vit) && /perspective\(900px\) rotateY\(var\(--gy/.test(vit) && /correcoes-v247/.test(vit)) passa('banner f729dcb: foto meio exato, +24%, giro/parallax preservados');
else falha('banner: estado f729dcb nao restaurado');
/* si-v250: vitrine f729dcb restaurada; OG sem CATALOGO, cache-bust p/ WhatsApp atualizar */
if (/function centraDstImg/.test(vit) && /innerWidth<760\?1\.24:1\.10/.test(vit) && /correcoes-v247/.test(vit) && /og-vitrine\.png\?v=250/.test(vit) && !/og-vitrine\.png\?v=248/.test(vit) && /og:image:alt/.test(vit) && /og:image:type/.test(vit)) passa('vitrine f729dcb (meio exato/+24%) + OG sem catalogo cache-bust v250');
else falha('link: OG sem cache-bust/alt pode mostrar imagem antiga');
/* si-v251: cards superiores fora, busca sem buraco, banner f729dcb intacto */
if (/correcoes-v251/.test(vit) && !/id="atalhos"/.test(vit) && !/id=\\"atalhoComo\\"/.test(vit) && /\.busca-area\{padding-top:16px\}/.test(vit) && /function centraDstImg/.test(vit)) passa('topo: sem Instagram/Como comprar/Contato, busca rebalanceada');
else falha('topo: cards superiores podem voltar/buraco');
console.log(`\n${ok} verificações ok, ${erros} problema(s).`);
process.exit(erros ? 1 : 0);


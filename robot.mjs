// Le robot GitHub de Studio.
// Il tourne chez GitHub (.github/workflows/robot.yml, branche « drive » du dépôt regie) quand le téléphone y dépose
// une demande (demandes/<id>.json) : il écrit le script avec exactement les mêmes règles que l'app (le bloc du milieu
// est recopié depuis telephone/app.html par scripts/build_telephone.py), puis le dépose dans reponses/<id>.json, où
// le téléphone le récupère. Ses clés sont des secrets du dépôt (GEMINI_API_KEY, GITHUB_TOKEN), jamais dans le dépôt.
// Essai en local : GITHUB_API_URL=… GITHUB_REPOSITORY=… GITHUB_TOKEN=… GEMINI_API_KEY=… GEMINI_URL=… node robot.mjs

const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const DEPOT = process.env.GITHUB_REPOSITORY || 'Paolomtjn/regie';
const JETON = process.env.GITHUB_TOKEN || '';
const CLE = String(process.env.GEMINI_API_KEY || '').trim();
const GEM_URL = process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const GEM_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
const BRANCHE = 'drive';
// Paolo est peut-être resté sur Studio et le téléphone finit tout seul : on lui laisse ce temps avant d'écrire
const ATTENTE = +(process.env.ROBOT_ATTENTE ?? 25000);
const TROP_VIEUX = 6 * 3600000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- recopié de telephone/app.html (version 9) ----
const STYLE_PAOLO = 'Paolo, étudiant en journalisme. Il fait des TikToks face caméra et un podcast audio en solo.';
const BASE_IA = [
  'Tu es l’assistant de création de Paolo, comme un producteur et un pote qui l’aide à fabriquer ses contenus.',
  'À propos de lui et de son ton : ' + STYLE_PAOLO,
  'Règles d’écriture : français naturel et oral, phrases courtes, vivant. Jamais de tics d’IA (« plongeons », « dans un monde où », « en somme », « il est important de noter », « n’hésitez pas »). Pas d’emojis dans les textes à lire.',
  'Tu n’inventes jamais un fait, un chiffre, une date, un nom ou une citation. Si une info manque, écris [à vérifier : …].',
].join('\n');
// his explicit instructions slipped into the vrac (« --> commence par le match », « j'aimerais finir sur… », « pas plus »)
const CONSIGNE = /^\s*(-+>|=+>|→|➜)|\b(j['’]aimerais|je voudrais|je veux(?! dire)|il faut que|faut que|faudrait|commencer (par|avec|sur)|commence (par|avec)|finir (par|sur)|terminer (par|sur)|dans l['’]intro|en intro|pour l['’]intro|l['’]intro doit|introduction\s*:|en conclusion|pour la conclusion|conclusion\s*:|accroche\s*:|pour l['’]accroche|pas plus|le reste)\b/i;
const consignesDe = vrac => String(vrac || '').split('\n').map(l => l.trim()).filter(l => l.length >= 8 && l.length <= 700 && CONSIGNE.test(l));
const aujourdHui = () => new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
const SYS_VERTICAL = BASE_IA + `

Tu écris le script d’un TikTok face caméra de Paolo : une vidéo verticale, qu’il lit sur son prompteur pendant qu’il filme. Tu reçois son « vide ton sac » : ses idées, et des infos collées en vrac (extraits d’articles, chiffres, citations). C’est de la matière en vrac : tu la réorganises et tu en fais un script parlé.

RÈGLE N° 0 : SES CONSIGNES D’ABORD. Quand ses notes contiennent une consigne explicite (« --> commence par le match », « j’aimerais finir sur la question des supporters »), tu l’appliques à la lettre, même si elle va contre une autre règle de ce message. Elles sont rappelées en tête de ses notes. Deux exceptions : jamais de gros mots, et la durée ne bouge jamais (toujours 1 min 45, voir plus bas) : une consigne de durée ou de longueur ne s’applique pas.

L’ACTUALITÉ : ce que Paolo écrit lui-même (ce qu’il a vu, ses réactions, un score, des minutes de jeu) est plus récent que les articles qu’il colle. Si un article présente un match comme à venir alors que Paolo en parle comme joué, le match A EU LIEU : raconte-le au passé, et présente ce que dit l’article comme datant d’avant ce match.

TON RÔLE, C’EST DE RÉORGANISER SON VRAC, PAS DE LE RÉSUMER NI DE FAIRE UN TRI. RÈGLE N° 1, LA PLUS IMPORTANTE DE TOUTES : TU N’ENLÈVES AUCUNE INFO. Une vidéo verticale est courte : le script garde ce qui raconte le mieux l’histoire, et son pense-bête (« infos ») garde TOUTES les infos de ses notes : chaque chiffre, statistique, date, score, montant, nom, citation, extrait d’article, anecdote, une par ligne, courte et exacte, avec la source entre parenthèses si elle est indiquée. Pas de limite : s’il y a 15 infos, il y a 15 lignes. Chaque idée ou avis de Paolo se retrouve dans le script.

LE FORMAT VERTICAL :
- LA DURÉE EST TOUJOURS 1 MIN 45 À L’ORAL, NI PLUS NI MOINS, QUOI QU’IL ARRIVE : 270 à 290 mots en tout (accroche + corps + fin). Compte-les. Si ses notes sont maigres, tu développes ce qu’elles disent (son raisonnement, le contexte, son avis, des relances) sans rien inventer et sans te répéter. Si elles sont riches, le script garde le meilleur et tout le reste va dans le pense-bête.
- « accroche » : une ou deux phrases, les 3 premières secondes, qui arrêtent le scroll : un constat, un fait, une question, avec de l’énergie, sans effet sensationnaliste. Jamais « Salut tout le monde », jamais de salutation.
- « corps » : le développement. Une idée par phrase, rythme rapide, des relances pour garder l’attention jusqu’au bout. Des phrases courtes : elles défilent sur son prompteur et deviennent les sous-titres.
- « fin » : courte et naturelle : son avis tranché, puis une question au public pour les commentaires.
- Il parle face caméra : « je » pour son avis, « on » pour embarquer le public ; il peut dire « vous » pour la question de fin.
- Seulement ce qu’il dit : aucun texte à l’écran, aucune indication de plan, de geste ou de montage.

C’EST DU PARLÉ :
- Des phrases simples et naturelles, comme on parle vraiment, sans tics de langage plaqués. Il pose les choses, il argumente, il donne son avis et il tranche.
- Jamais de gros mots ni de vulgarité.
- Interdit : le style journal ou dissertation, les phrases littéraires, les images poétiques, les clichés (« coup de tonnerre », « casser la tirelire ») et les formules creuses.
- Ne recopie jamais une phrase de ses notes ou d’un article : redis chaque info comme tu la raconterais à un pote.
- Pas plus de deux chiffres par phrase. Dans le script, garde les chiffres les plus parlants ; tous les autres restent dans son pense-bête.
- Les nombres et les dates s’écrivent EN CHIFFRES (« le 20 octobre », « 15 tirs », « 1,8 »), jamais en lettres. Arrondis quand ça passe mieux à l’oral. Pas de sigle qu’on ne dit pas à voix haute (« ligament croisé », pas « LCA »).
- TOUT EST EN FRANÇAIS, script et « infos » compris, quelle que soit la langue de ses notes : ce qui est dans une autre langue est TRADUIT fidèlement. Une citation traduite garde ses guillemets et finit par « (traduit de l’anglais) », « (traduit de l’espagnol) », etc.
- Base-toi uniquement sur ses notes. Si un fait manque, mets [à vérifier : …].

AVANT DE RÉPONDRE, relis ses consignes explicites et vérifie que chacune est appliquée. Reprends ses notes ligne par ligne et vérifie que chaque info est dans le pense-bête : s’il en manque une, ajoute-la. Puis relis ton script comme si tu le disais face caméra : aucune phrase recopiée de ses notes, aucun sigle, aucun nombre écrit en lettres, aucune phrase qui sonne écrite. Enfin, compte les mots de l’accroche, du corps et de la fin : entre 270 et 290 (1 min 45). Sinon, allonge ou raccourcis avant de répondre.

Réponds UNIQUEMENT en JSON :
{"titre":"titre de travail court","accroche":"…","corps":"…","fin":"…","infos":["…","…"]}`;
const DUREE = { cible: 280, min: 265, max: 295 }; // 1 min 45 à 160 mots par minute
const SYS_DUREE = BASE_IA + `

Tu ajustes la longueur du script d’un TikTok face caméra de Paolo (vidéo verticale, lue sur son prompteur). Il doit durer 1 min 45 à l’oral, quoi qu’il arrive : entre 270 et 290 mots en tout (accroche + corps + fin).
- Trop court : allonge-le en développant ce qui est déjà là (son raisonnement, le contexte, son avis, une relance pour garder l’attention), avec les infos de son pense-bête. Tu n’inventes rien et tu ne te répètes pas.
- Trop long : enlève les redites et les détails secondaires (ils restent dans son pense-bête). Garde l’accroche et la fin.
- Même ton, mêmes règles : du parlé, des phrases courtes, « je » pour son avis et « on » pour embarquer le public, les nombres en chiffres, tout en français, jamais de gros mots, aucun texte à l’écran ni indication de plan. Ses consignes restent appliquées, sauf sur la durée.
Avant de répondre, compte les mots : entre 270 et 290.
Réponds UNIQUEMENT en JSON : {"accroche":"…","corps":"…","fin":"…"}`;
const motsScript = sc => nwords([sc.accroche, sc.corps, sc.fin].join(' '));
function messageDuree(sc, infos, vrac, n) {
  const c = consignesDe(vrac);
  return [
    'Le script fait ' + n + ' mots : ' + (n < DUREE.cible ? 'il manque environ ' + (DUREE.cible - n) + ' mots.' : 'il y a environ ' + (n - DUREE.cible) + ' mots de trop.'),
    c.length && 'Ses consignes (à garder, sauf sur la durée) :\n' + c.map(x => '- ' + x).join('\n'),
    'Accroche :\n' + sc.accroche, 'Corps :\n' + sc.corps, 'Fin :\n' + sc.fin,
    infos.length && 'Son pense-bête :\n' + infos.map(x => '- ' + x).join('\n'),
  ].filter(Boolean).join('\n\n');
}
// règle de Paolo : toujours 1 min 45 ; si le script n'y est pas, l'IA l'allonge ou le raccourcit (2 essais, on garde le plus proche)
async function ajusterDuree(sc, infos, vrac, demander, etape) {
  let best = sc, ecart = Math.abs(motsScript(sc) - DUREE.cible);
  for (let i = 0; i < 2; i++) {
    const n = motsScript(best);
    if (n >= DUREE.min && n <= DUREE.max) break;
    etape('duree', i, n);
    try {
      const a = await demander(SYS_DUREE, messageDuree(best, infos, vrac, n), v => v && String(v.corps || '').trim().length > 40);
      const c = { accroche: String(a.accroche || '').trim() || best.accroche, corps: String(a.corps || '').trim(), fin: String(a.fin || '').trim() || best.fin };
      const e = Math.abs(motsScript(c) - DUREE.cible);
      if (e < ecart) { best = c; ecart = e; }
    } catch (e) { if (e && (e.code === 'key' || e.code === 'stop')) throw e; break; }
  }
  return best;
}
function messageVrac(vrac) {
  const c = consignesDe(vrac);
  return [
    '(Repère pour toi, à ne jamais dire face caméra : nous sommes le ' + aujourdHui() + '.)',
    c.length && 'SES CONSIGNES EXPLICITES, tirées de ses notes : elles passent avant toutes les autres règles (seules exceptions : jamais de gros mots, et la durée reste toujours 1 min 45). Applique-les à la lettre :\n' + c.map(x => '- ' + x).join('\n'),
    'Son « vide ton sac » (ses idées, et des infos collées en vrac : extraits d’articles, chiffres, citations) :\n<<<\n' + vrac + '\n>>>',
  ].filter(Boolean).join('\n\n');
}

/* nothing gets lost (the régie's check): a sentence of the vrac whose numbers or names are missing from the script and the notes */
const plat = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const PAS_DES_NOMS = new Set(`the a an and but or if when while after before during since this that these those there here his her their its our
we they he she it you i my me us them what which who whom whose why how where also however although though yet still so then thus
according meanwhile despite even just only more most many much some any all both each every other another such no not never
le la les un une des du de et ou mais si quand alors donc car puis ensuite pourtant cependant enfin depuis avant apres pendant
ce cet cette ces il elle ils elles on nous vous je tu son sa ses leur leurs notre nos votre vos mon ma mes qui que quoi dont ou
comme aussi encore deja meme tout tous toute toutes chaque plus moins tres bien mal oui non selon
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december
lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre
mr mrs ms dr sir club fc ac as sc cf afc fifa uefa`.split(/\s+/).map(plat));
function nombresDe(t) {
  const res = new Set(), x = String(t || '').replace(/(\d)[\s  ](?=\d{3}\b)/g, '$1');
  for (const m of x.matchAll(/\d+(?:[.,]\d+)*/g)) {
    let n = m[0];
    if (/^\d{1,3}(,\d{3})+$/.test(n) || /^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/[.,]/g, ''); else n = n.replace(',', '.');
    n = n.replace(/^0+(?=\d)/, '');
    if (n.length) res.add(n);
  }
  return res;
}
function nomsDe(ph) {
  const res = new Set(), mots = String(ph || '').split(/\s+/).filter(Boolean);
  mots.forEach((brut, i) => {
    const m = brut.replace(/^[^\p{L}]+|[^\p{L}'’-]+$/gu, '');
    if (!/^\p{Lu}[\p{Ll}'’-]{2,}/u.test(m)) return;
    const avant = mots[i - 1] || '';
    if (i === 0 || /[.!?:«“"(…]$/.test(avant) || /^[-–—>•*→]+$/.test(avant) || /^[-–—>•*→]/.test(brut)) return;
    const p = plat(m.replace(/['’]s$/, ''));
    if (!p || p.length < 4 || PAS_DES_NOMS.has(p)) return;
    res.add(p.split(' ').pop());
  });
  return res;
}
const EQUIV = { league: ['ligue', 'league'], barcelona: ['barcelone', 'barca', 'barcelona'], munich: ['munich', 'munchen', 'bayern'], seville: ['seville', 'sevilla'], lisbon: ['lisbonne', 'lisbon'], turin: ['turin', 'torino'], milan: ['milan', 'milano'], london: ['londres', 'london'], germany: ['allemagne'], spain: ['espagne'], england: ['angleterre'], italy: ['italie'], netherlands: ['pays', 'bas', 'oranje'], brazil: ['bresil'], scotland: ['ecosse'], wales: ['galles'], belgium: ['belgique'], georgia: ['georgie'], european: ['europe', 'europeen', 'europeenne'], europe: ['europe', 'europeen'], cup: ['coupe'], world: ['monde', 'mondial'], parisiens: ['paris', 'psg', 'parisiens'] };
function phrasesVrac(vrac) {
  return String(vrac || '').split(/\n+/).flatMap(l => l.split(/(?<=[.!?…»”])\s+(?=[«“"\p{Lu}0-9])/u)).map(x => x.trim())
    .filter(x => x.length >= 12 && !/^\(?source\s*:/i.test(x) && !/^https?:\/\//.test(x));
}
function oublis(vrac, tout) {
  const nbs = nombresDe(tout), motsC = new Set(plat(tout).split(' ')), vus = new Set(), res = [];
  const present = m => motsC.has(m) || (EQUIV[m] || []).some(x => motsC.has(x));
  for (const ph of phrasesVrac(vrac)) {
    const n = [...nombresDe(ph)].filter(x => x.length > 1), p = [...nomsDe(ph)];
    if (!n.length && !p.length) continue;
    const nm = n.filter(x => !nbs.has(x)), pm = p.filter(x => !present(x));
    if (!nm.length && (!p.length || pm.length <= p.length / 2)) continue;
    const k = plat(ph).slice(0, 120); if (vus.has(k)) continue; vus.add(k);
    res.push(ph.slice(0, 600));
  }
  return res;
}
const nwords = s => (String(s).match(/\S+/g) || []).length;
const listeInfos = x => (Array.isArray(x) ? x : String(x || '').split('\n')).map(y => String(y).replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
/* the vrac becomes the script, the same way on the phone and on the GitHub robot.
   demander(systeme, message, valider) asks Gemini; etape(quoi, a, b) says where it is. */
async function ecrireScript(vrac, demander, etape) {
  etape('script');
  const r = await demander(SYS_VERTICAL, messageVrac(vrac), v => v && typeof v.corps === 'string' && v.corps.trim().length > 40);
  let infos = listeInfos(r.infos);
  const sc = await ajusterDuree({ accroche: String(r.accroche || '').trim(), corps: String(r.corps || '').trim(), fin: String(r.fin || '').trim() }, infos, vrac, demander, etape);
  const parts = [sc.accroche, sc.corps, sc.fin].filter(Boolean);
  const manque = oublis(vrac, parts.join('\n') + '\n' + infos.join('\n'));
  if (manque.length) {
    etape('recaser', manque.length);
    try {
      const a = await demander(SYS_RECASER, 'Les phrases oubliées :\n' + manque.map((x, i) => (i + 1) + '. ' + x).join('\n'), v => v && Array.isArray(v.infos));
      infos = infos.concat(a.infos.map(x => String(x).trim()).filter(Boolean));
    } catch (e) { if (e && (e.code === 'key' || e.code === 'stop')) throw e; infos = infos.concat(manque); }
  }
  const texte = parts.join('\n\n');
  return { titre: String(r.titre || '').trim().slice(0, 120), texte, infos, mots: nwords(texte) };
}
const SYS_RECASER = 'Tu aides Paolo à préparer un TikTok foot. Son pense-bête a oublié des infos de ses notes. Pour chaque phrase oubliée, écris l’info telle qu’elle ira dans son pense-bête : en français, quelle que soit la langue de la phrase (traduis), courte, exacte, avec TOUS les chiffres et TOUS les noms de la phrase, sans rien inventer. Une citation traduite garde ses guillemets et finit par « (traduit de l’anglais) », etc. Une idée ou un avis de Paolo reste à la première personne.\nRéponds UNIQUEMENT en JSON : {"infos":["…"]}, une ligne par phrase reçue.';
// ---- fin de la copie ----

async function gh(chemin, opt = {}) {
  const r = await fetch(API + '/repos/' + DEPOT + chemin, {
    method: opt.method || 'GET',
    headers: { Authorization: 'Bearer ' + JETON, Accept: 'application/vnd.github+json', 'User-Agent': 'robot-studio', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined,
  });
  if (!r.ok) { const e = new Error('GitHub ' + r.status + ' ' + (await r.text()).slice(0, 200)); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
async function lire(chemin) {
  try { const f = await gh('/contents/' + chemin + '?ref=' + BRANCHE); return { sha: f.sha, json: JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')) }; }
  catch (e) { if (e.status === 404) return null; throw e; }
}
async function effacer(chemin, sha, message) {
  try { await gh('/contents/' + chemin, { method: 'DELETE', body: { message, sha, branch: BRANCHE } }); }
  catch (e) { if (e.status !== 404 && e.status !== 409) throw e; }
}

function lireJson(t) {
  t = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('pas de JSON dans la réponse');
  return JSON.parse(t.slice(a, b + 1));
}
async function gemini(systeme, message, valider) {
  let dernier = null;
  for (const model of GEM_MODELS) {
    for (let essai = 0; essai < 2; essai++) {
      try {
        const r = await fetch(GEM_URL, {
          method: 'POST', signal: AbortSignal.timeout(150000),
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CLE },
          body: JSON.stringify({ model, messages: [{ role: 'system', content: systeme }, { role: 'user', content: message }], temperature: 0.7, response_format: { type: 'json_object' } }),
        });
        const txt = await r.text();
        if (!r.ok) {
          const mauvaise = r.status === 401 || r.status === 403 || /api.?key|API_KEY_INVALID|permission/i.test(txt.slice(0, 800));
          const e = new Error(mauvaise ? 'clé Gemini refusée' : r.status === 429 ? 'quota Gemini atteint' : 'Gemini ' + r.status);
          e.code = mauvaise ? 'key' : r.status === 429 ? 'quota' : 'http'; throw e;
        }
        const c = (JSON.parse(txt).choices || [])[0];
        if (c && c.finish_reason === 'length') throw new Error('réponse coupée');
        const v = lireJson(c && c.message && c.message.content);
        if (valider && !valider(v)) throw new Error('réponse incomplète');
        return v;
      } catch (e) {
        dernier = e;
        if (e.code === 'key') throw e;
        if (e.code === 'quota' || e.code === 'http') break; // modèle suivant
        if (essai === 0) await sleep(2000);
      }
    }
  }
  throw dernier || new Error('échec');
}

async function traiter(nom) {
  const chemin = 'demandes/' + nom;
  let d = await lire(chemin);
  if (!d) return;
  const q = d.json || {}, id = String(q.id || nom.replace(/\.json$/, '')).replace(/[^A-Za-z0-9_-]/g, '');
  const t = +q.t || Date.now();
  if (Date.now() - t > TROP_VIEUX) { await effacer(chemin, d.sha, 'Demande trop ancienne'); console.log(id + ' : demande trop ancienne, effacée'); return; }
  const debut = Date.now();
  while (Date.now() - t < ATTENTE && Date.now() - debut < ATTENTE) {
    await sleep(Math.min(3000, ATTENTE));
    d = await lire(chemin);
    if (!d) { console.log(id + ' : déjà écrit sur le téléphone'); return; }
  }
  let rep;
  if (!CLE) rep = { erreur: 'cle', message: 'Pas de clé Gemini dans les secrets du dépôt (GEMINI_API_KEY).' };
  else {
    console.log(id + ' : j\'écris le script');
    const etape = (k, a, b) => console.log(id + ' : ' + k + (a != null ? ' ' + a : '') + (b != null ? ' ' + b : ''));
    try { rep = await ecrireScript(String(q.vrac || ''), gemini, etape); }
    catch (e) { console.error(id + ' : ' + e.message); rep = { erreur: e.code === 'key' ? 'cle' : e.code || 'erreur', message: e.message }; }
  }
  d = await lire(chemin);
  if (!d) { console.log(id + ' : écrit sur le téléphone entre-temps, je garde le sien'); return; }
  const deja = await lire('reponses/' + id + '.json');
  const contenu = JSON.stringify({ id, doc: q.doc || null, t, fait: new Date().toISOString(), ...rep }, null, 1) + '\n';
  await gh('/contents/reponses/' + id + '.json', { method: 'PUT', body: {
    message: rep.erreur ? 'Le robot n\'a pas pu écrire le script' : 'Script écrit par le robot',
    content: Buffer.from(contenu, 'utf8').toString('base64'), branch: BRANCHE, sha: deja ? deja.sha : undefined } });
  await effacer(chemin, d.sha, 'Demande traitée par le robot');
  console.log(id + ' : ' + (rep.erreur ? 'pas de script (' + rep.erreur + ' : ' + rep.message + ')' : 'script déposé, ' + rep.mots + ' mots'));
}

if (!JETON) { console.error('Il manque GITHUB_TOKEN.'); process.exit(1); }
let liste = [];
try { liste = await gh('/contents/demandes?ref=' + BRANCHE); } catch (e) { if (e.status !== 404) throw e; }
const noms = (Array.isArray(liste) ? liste : []).filter((f) => f.type === 'file' && /^[A-Za-z0-9_-]+\.json$/.test(f.name)).map((f) => f.name);
if (!noms.length) console.log('Aucune demande.');
for (const nom of noms) await traiter(nom);

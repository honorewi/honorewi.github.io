// Génère les pages statiques /index.html (FR), /en/index.html (EN) et les CV PDF
// à partir de la source bilingue src/index.html.
// Utilisation : node build/build.js   (nécessite Playwright + Chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://honorewi.github.io';

// Chaque page : source bilingue, URL et fichier de sortie par langue, métadonnées par langue.
const MAIN = {
  src: 'index.html', cv: true,
  out: {fr: 'index.html', en: 'en/index.html'},
  fr: {
    url: SITE + '/',
    title: 'Honoré Semdi (SEMDI Honoré) — Soutien informatique, infonuagique et sécurité | Ottawa',
    desc: "Portfolio d'Honoré Semdi, spécialiste en soutien informatique et systèmes d'information à Ottawa : soutien TI, infonuagique, développement web, maintenance et sécurité informatique. Bilingue français-anglais.",
    ogDesc: "Spécialiste en soutien informatique et systèmes d'information à Ottawa. Bilingue français-anglais.",
    locale: 'fr_CA', alt: 'en_CA',
    job: "Spécialiste en soutien informatique et systèmes d'information",
  },
  en: {
    url: SITE + '/en/',
    title: 'Honoré Semdi — IT support, cloud and security specialist | Ottawa',
    desc: 'Portfolio of Honoré Semdi, IT support and information systems specialist in Ottawa: IT support, cloud, web development, IT maintenance and security. Bilingual French–English.',
    ogDesc: 'IT support and information systems specialist in Ottawa. Bilingual French–English.',
    locale: 'en_CA', alt: 'fr_CA',
    job: 'IT support and information systems specialist',
  },
};

const PAGES = [
  MAIN,
  {
    src: 'projets/infrastructure-ad.html',
    out: {fr: 'projets/infrastructure-ad/index.html', en: 'en/projects/infrastructure-ad/index.html'},
    fr: {
      url: SITE + '/projets/infrastructure-ad/',
      title: "Infrastructure Active Directory d'une PME — Honoré Semdi",
      ogTitle: "Infrastructure Active Directory d'une PME — Honoré Semdi",
      desc: 'Étude de cas : domaine Active Directory à deux contrôleurs, NAS TrueNAS, lecteurs réseau par GPO, sauvegarde Veeam et migration SharePoint, dans VMware Cloud Director.',
      ogDesc: 'Domaine AD redondant, NAS TrueNAS, GPO, sauvegarde Veeam et migration SharePoint dans VMware Cloud Director.',
      locale: 'fr_CA', alt: 'en_CA',
    },
    en: {
      url: SITE + '/en/projects/infrastructure-ad/',
      title: 'Active Directory infrastructure for a small business — Honoré Semdi',
      ogTitle: 'Active Directory infrastructure for a small business — Honoré Semdi',
      desc: 'Case study: two-controller Active Directory domain, TrueNAS file server, GPO network drives, Veeam backup and SharePoint migration, in VMware Cloud Director.',
      ogDesc: 'Redundant AD domain, TrueNAS, GPO, Veeam backup and SharePoint migration in VMware Cloud Director.',
      locale: 'en_CA', alt: 'fr_CA',
    },
  },
];

async function buildPage(browser, P, L) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(ROOT, 'src', P.src));
  if (P.cv) await page.waitForSelector('#jobs article');
  const data = await page.evaluate(({L, M, U, cv}) => {
    const d = document, h = d.documentElement;
    h.lang = L; h.removeAttribute('data-lang');
    // Garder uniquement la langue de la page
    d.querySelectorAll('body [lang]').forEach(e => { if (e.lang !== L) e.remove(); else e.removeAttribute('lang'); });
    // Le contenu est maintenant statique : retirer le script qui le générait
    d.getElementById('render')?.remove();
    const topo = d.getElementById('topo-svg'); if (topo) topo.innerHTML = '';
    // Liens internes vers la version anglaise
    if (L === 'en') d.querySelectorAll('a[href="/"], a[href^="/#"]').forEach(a => a.setAttribute('href', '/en' + a.getAttribute('href')));
    // Bouton de langue -> liens vers les deux URL
    d.querySelector('.lang').outerHTML =
      `<div class="lang" role="group" aria-label="${L === 'fr' ? 'Langue' : 'Language'}">` +
      `<a href="${U.fr}" hreflang="fr" lang="fr"${L === 'fr' ? ' aria-current="page"' : ''}>FR</a>` +
      `<a href="${U.en}" hreflang="en" lang="en"${L === 'en' ? ' aria-current="page"' : ''}>EN</a></div>`;
    d.getElementById('topo')?.setAttribute('aria-label', L === 'fr' ? 'Schéma de réseau des domaines de compétence' : 'Network diagram of skill domains');
    // Métadonnées
    const set = (sel, attr, v) => { const e = d.head.querySelector(sel); if (e) e.setAttribute(attr, v); };
    d.title = M.title;
    set('meta[name=description]', 'content', M.desc);
    set('link[rel=canonical]', 'href', M.url);
    set('meta[property="og:url"]', 'content', M.url);
    set('meta[property="og:description"]', 'content', M.ogDesc);
    if (M.ogTitle) set('meta[property="og:title"]', 'content', M.ogTitle);
    set('meta[name="twitter:description"]', 'content', M.ogDesc);
    set('meta[property="og:locale"]', 'content', M.locale);
    set('meta[property="og:locale:alternate"]', 'content', M.alt);
    d.head.querySelectorAll('link[hreflang]').forEach(e => e.remove());
    const canon = d.head.querySelector('link[rel=canonical]');
    [['fr', U.abs.fr], ['en', U.abs.en], ['x-default', U.abs.fr]].reverse().forEach(([hl, u]) => {
      const l = d.createElement('link'); l.rel = 'alternate'; l.hreflang = hl; l.href = u; canon.after(l);
    });
    const ld = d.head.querySelector('script[type="application/ld+json"]');
    if (ld) {
      const j = JSON.parse(ld.textContent);
      j.url = M.url; j.inLanguage = L === 'fr' ? 'fr-CA' : 'en-CA'; j.mainEntity.jobTitle = M.job;
      ld.textContent = '\n' + JSON.stringify(j, null, 2) + '\n';
    }
    if (!cv) return {html: '<!DOCTYPE html>\n' + h.outerHTML + '\n'};

    // Données pour le CV
    const t = e => (e ? e.textContent.trim().replace(/\s+/g, ' ') : '');
    return {
      html: '<!DOCTYPE html>\n' + h.outerHTML + '\n',
      cv: {
        name: t(d.querySelector('.hero h1')),
        role: t(d.querySelector('.hero .role')),
        lead: t(d.querySelector('#profil .lead')),
        contact: [...d.querySelectorAll('.clist div')].map(x => [t(x.querySelector('small')), t(x).replace(t(x.querySelector('small')), '').trim()]),
        skills: [...d.querySelectorAll('#skills > div')].map(x => [t(x.querySelector('h3')), [...x.querySelectorAll('li')].map(t)]),
        jobs: [...d.querySelectorAll('#jobs .job')].map(x => ({yr: t(x.querySelector('.yr')), title: t(x.querySelector('h3')), org: t(x.querySelector('.org')), items: [...x.querySelectorAll('li')].map(t)})),
        proj: [...d.querySelectorAll('#proj .card')].map(x => ({title: t(x.querySelector('h3')), desc: t(x.querySelector('p')), stack: [...x.querySelectorAll('.stack-t span')].map(t)})),
        edu: [...d.querySelectorAll('#edu > div')].map(x => ({yr: t(x.querySelector('b')), title: t(x.querySelector('h3')), org: t(x.querySelector('p'))})),
      },
    };
  }, {L, M: P[L], cv: !!P.cv, U: {fr: new URL(P.fr.url).pathname, en: new URL(P.en.url).pathname, abs: {fr: P.fr.url, en: P.en.url}}});
  await page.close();
  return data;
}

function cvHtml(L, c) {
  const e = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const H = L === 'fr'
    ? {p: 'Profil', s: 'Compétences', x: 'Expérience', pr: 'Projets', f: 'Formation et certification'}
    : {p: 'Profile', s: 'Skills', x: 'Experience', pr: 'Projects', f: 'Education and certification'};
  return `<!DOCTYPE html><html lang="${L}"><head><meta charset="utf-8"><title>CV — ${e(c.name)}</title>
<style>
@page{size:Letter;margin:12mm 14mm}
body{font:9.3pt/1.4 "Hanken Grotesk",system-ui,sans-serif;color:#111;margin:0}
h1{font-size:24pt;margin:0;letter-spacing:-.02em;line-height:1}
.role{font-size:11pt;margin:4px 0 6px}
.ct{font-size:8.8pt;color:#444;display:flex;flex-wrap:wrap;gap:2px 14px;padding-bottom:8px;border-bottom:2px solid #111}
.ct b{color:#111}
h2{font-size:10.5pt;text-transform:uppercase;letter-spacing:.06em;margin:12px 0 5px;padding-left:7px;border-left:5px solid #ffe600}
p{margin:0}
.sk{display:grid;grid-template-columns:1fr 1fr;gap:2px 18px}
.sk div{break-inside:avoid}.sk b{font-weight:600}
.job{margin-bottom:7px}.jh,.org{break-after:avoid}li{break-inside:avoid}
.jh{display:flex;justify-content:space-between;gap:10px}.jh b{font-size:10pt}
.org{color:#555;font-size:8.8pt}
ul{margin:2px 0 0;padding-left:14px}li{margin:0 0 1px}
.pr{margin-bottom:4px;break-inside:avoid}.st{color:#555;font-size:8.6pt}
.ed{display:grid;grid-template-columns:38px 1fr;gap:1px 8px;margin-bottom:4px;break-inside:avoid}
</style></head><body>
<h1>${e(c.name)}</h1><p class="role">${e(c.role)}</p>
<div class="ct">${c.contact.map(([k, v]) => `<span><b>${e(k)}</b> ${e(v)}</span>`).join('')}<span><b>Web</b> honorewi.github.io${L === 'en' ? '/en/' : ''}</span></div>
<h2>${H.p}</h2><p>${e(c.lead)}</p>
<h2>${H.s}</h2><div class="sk">${c.skills.map(([h, l]) => `<div><b>${e(h)} :</b> ${e(l.join(', '))}</div>`).join('')}</div>
<h2>${H.x}</h2>${c.jobs.map(j => `<div class="job"><div class="jh"><b>${e(j.title)}</b><span>${e(j.yr)}</span></div><div class="org">${e(j.org)}</div><ul>${j.items.map(i => `<li>${e(i)}</li>`).join('')}</ul></div>`).join('')}
<h2>${H.pr}</h2>${c.proj.map(p => `<div class="pr"><b>${e(p.title)}</b> — ${e(p.desc)} <span class="st">(${e(p.stack.join(', '))})</span></div>`).join('')}
<h2>${H.f}</h2>${c.edu.map(d => `<div class="ed"><b>${e(d.yr)}</b><div><b>${e(d.title)}</b><div class="org">${e(d.org)}</div></div></div>`).join('')}
</body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  fs.mkdirSync(path.join(ROOT, 'cv'), {recursive: true});
  for (const P of PAGES) for (const L of ['fr', 'en']) {
    const {html, cv} = await buildPage(browser, P, L);
    const out = path.join(ROOT, P.out[L]);
    fs.mkdirSync(path.dirname(out), {recursive: true});
    fs.writeFileSync(out, html);
    console.log('OK', P.out[L]);
    if (!cv) continue;
    const p = await browser.newPage();
    await p.setContent(cvHtml(L, cv), {waitUntil: 'networkidle'});
    await p.pdf({path: path.join(ROOT, 'cv', `CV-Honore-Semdi-${L.toUpperCase()}.pdf`), format: 'Letter', printBackground: true, preferCSSPageSize: true});
    await p.close();
  }
  await browser.close();
})();

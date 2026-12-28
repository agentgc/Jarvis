// Fast checks with no browser: syntax, versions, ids, secrets. Run: node tests/static.mjs
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const JS = ['app.js', 'agent.js', 'learn.js', 'orb3d.js', 'sw.js'], html = read('index.html'), app = read('app.js'), sw = read('sw.js');
let bad = 0; const check = (name, ok, why = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + why}`); if (!ok) bad++; };

for (const f of JS) { let err = ''; try { execFileSync(process.execPath, ['--check', new URL('../' + f, import.meta.url).pathname], { stdio: 'pipe' }); } catch (e) { err = String(e.stderr).split('\n').slice(0, 4).join(' '); } check(`${f} parses`, !err, err); }
const v = /const VERSION = '([\d.]+)'/.exec(app)[1];
check('sw.js version matches', sw.includes(`const VERSION = '${v}'`), `app.js is ${v}`);
const links = [...(html + app).matchAll(/\?v=([\d.]+)/g)].map((m) => m[1]);
check('every ?v= link matches', links.length > 3 && links.every((x) => x === v), `app.js is ${v}, links are ${[...new Set(links)]}`);
const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
const missing = [...new Set([...app.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]))].filter((x) => !ids.has(x));
check('every id used in app.js exists', !missing.length, missing.join(', '));
const local = [...html.matchAll(/<script src="\.\/([\w.-]+)/g)].map((m) => m[1]);
check('page scripts exist and work offline', local.every((f) => existsSync(new URL('../' + f, import.meta.url)) && sw.includes(`./${f}`)), local.join(', '));
check('no inline scripts (the page blocks them)', !/<script(?![^>]*src=)[^>]*>/.test(html));
const all = ['app.js', 'agent.js', 'learn.js', 'orb3d.js', 'sw.js', 'index.html', 'config.js', 'styles.css'].map((f) => [f, read(f)]);
const leaks = []; for (const [f, s] of all) for (const [what, re] of [['API key', /\b(?:AIza[\w-]{30,}|gsk_\w{20,}|sk-[\w-]{20,}|ghp_\w{20,}|github_pat_\w{20,})/], ['email address', /[\w.+-]+@(?:gmail|yahoo|outlook|icloud|hotmail)\.com/i], ['phone number', /\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/]]) if (re.test(s)) leaks.push(`${what} in ${f}`);
check('no keys, personal emails or phone numbers', !leaks.length, leaks.join(', '));
process.exit(bad ? 1 : 0);

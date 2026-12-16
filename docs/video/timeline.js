/* Tailgate explainer: a deterministic motion-graphics timeline.
 *
 * Every frame is a pure function of time t, so the video can be rendered frame by frame
 * (render.py) or watched live in a browser (open explainer.html; space = pause, arrows = skip).
 *   window.__seek(t)   jump to time t (seconds)
 *   window.__duration  total length in seconds
 *   window.__marks     stable moments used by the layout QA and the preview cut
 *   window.__chapters  scene start times, used for the README timestamps
 */
(() => {
  'use strict';
  const RENDER = /[?&]render\b/.test(location.search);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  gsap.config({ force3D: false });
  gsap.ticker.lagSmoothing(0);

  const OVERLAP = 0.4;
  const tl = gsap.timeline({ paused: true });
  const seen = new WeakMap();
  const marks = [];
  const mark = (name, t) => marks.push({ name, t });

  /* ---------- helpers ---------- */
  // fromTo that never lets a later tween re-apply its start values at build time
  function ft(target, from, to, pos) {
    const sel = Array.isArray(target) && target.every(x => typeof x === 'string') ? target.join(',') : target;
    let reuse = false;
    gsap.utils.toArray(sel).forEach(el => {
      let s = seen.get(el);
      if (!s) { s = new Set(); seen.set(el, s); }
      Object.keys(from).forEach(k => { if (s.has(k)) reuse = true; s.add(k); });
    });
    const vars = Object.assign({}, to);
    if (reuse && vars.immediateRender === undefined) vars.immediateRender = false;
    return tl.fromTo(sel, from, vars, pos);
  }
  const rise = (t, pos, o = {}) => ft(t, { autoAlpha: 0, y: o.y ?? 26 }, { autoAlpha: 1, y: 0, duration: o.d ?? 0.6, ease: o.e ?? 'power3.out', stagger: o.s ?? 0 }, pos);
  const fade = (t, pos, o = {}) => ft(t, { autoAlpha: 0 }, { autoAlpha: 1, duration: o.d ?? 0.4, ease: 'power1.out', stagger: o.s ?? 0 }, pos);
  const pop = (t, pos, o = {}) => ft(t, { autoAlpha: 0, scale: o.sc ?? 0.88, y: o.y ?? 18 }, { autoAlpha: 1, scale: 1, y: 0, duration: o.d ?? 0.55, ease: o.e ?? 'back.out(1.5)', stagger: o.s ?? 0 }, pos);
  const gone = (t, pos, o = {}) => ft(t, { autoAlpha: 1 }, { autoAlpha: 0, duration: o.d ?? 0.4, ease: 'power2.in', stagger: o.s ?? 0 }, pos);

  function splitWords(el) {
    const out = [];
    const walk = node => {
      Array.from(node.childNodes).forEach(ch => {
        if (ch.nodeType === 3) {
          const frag = document.createDocumentFragment();
          ch.textContent.split(/(\s+)/).forEach(p => {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w';
            const i = document.createElement('span'); i.className = 'wi'; i.textContent = p;
            w.appendChild(i); frag.appendChild(w); out.push(i);
          });
          ch.replaceWith(frag);
        } else if (ch.nodeType === 1 && ch.tagName !== 'BR' && !ch.classList.contains('ul')) walk(ch);
      });
    };
    walk(el);
    return out;
  }
  const revealWords = (sel, pos, o = {}) => ft(splitWords($(sel)), { yPercent: 112 }, { yPercent: 0, duration: o.d ?? 0.7, ease: 'power4.out', stagger: o.s ?? 0.07 }, pos);

  // text is a pure function of progress, so any seek order gives the same result (n = 0 is always empty)
  function typeText(el, text, pos, dur) {
    const o = { p: 0 };
    tl.fromTo(o, { p: 0 }, {
      p: text.length, duration: dur, ease: 'none', immediateRender: false,
      onUpdate() { const n = Math.round(o.p); el.textContent = n <= 0 ? '' : text.slice(0, n) + (n < text.length ? '\u258C' : ''); }
    }, pos);
  }
  function consoleRun(lines, t0, sp) {
    let t = t0;
    lines.forEach(([sel, text]) => {
      const d = Math.max(0.26, text.length / (88 * sp));
      typeText($(sel), text, t, d);
      t += d + 0.1 / sp;
    });
    return t;
  }
  const dotOn = (sel, t) => ft(sel, { backgroundColor: '#2B3A52' }, { backgroundColor: '#F43F5E', duration: 0.3 }, t);
  const status = (from, to, t) => { gone(from, t, { d: 0.18 }); fade(to, t, { d: 0.18 }); };

  /* ---------- initial states ---------- */
  const particles = [];
  function setup() {
    gsap.set('#st-atk,#st-fail,#st-ok,#v2,#v3,.sl,.con,#beam,#shield,#flash,#hind,#report,#nq2,#nq3,#sq2,#sq3,#rr2,#rr3,#lab-on,#fair .fillbg,#brand', { autoAlpha: 0 });
    gsap.set('#s2-track,#s3-bus,#q1 i,#q2 .ul', { transformOrigin: '0% 50%' });
    gsap.set('#lg-tile', { svgOrigin: '84 81.5' });
    gsap.set('#lg-bar', { svgOrigin: '27.75 40' });
    gsap.set('#lg-stem', { svgOrigin: '83.5 45.5' });
    ['#lg-bl', '#lg-br', '#lg-al', '#lg-ar'].forEach(s => {
      const e = $(s), L = e.getTotalLength();
      e.dataset.len = L; e.style.strokeDasharray = L; e.style.strokeDashoffset = L;
    });
    const wm = $('#wordmark'); wm.textContent = '';
    'TAILGATE'.split('').forEach(c => { const s = document.createElement('span'); s.textContent = c; wm.appendChild(s); });
    const av = $('#avs');
    ['#22D3EE', '#A78BFA', '#F59E0B', '#10B981', '#F43F5E', '#38BDF8', '#FBBF24', '#34D399'].forEach(c => {
      const i = document.createElement('i'); i.style.background = c; i.style.boxShadow = '0 0 0 3px ' + c + '33'; av.appendChild(i);
    });
    [['#c1a', 'cmd'], ['#c1b', 'dimt'], ['#c1c', 'fail'], ['#c2a', 'cmd'], ['#c2b', 'pass'], ['#c2c', 'cmd'], ['#c2d', 'fail'],
     ['#c3a', 'cmd'], ['#c3b', 'pass'], ['#c3c', 'pass'], ['#c3d', 'cmd'], ['#c3e', 'fail']].forEach(([s, c]) => { $(s).className = c; });
    const pk = document.createElement('i'); pk.id = 's3-packet';
    pk.style.cssText = 'position:absolute;left:0;top:0;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 0 18px 6px rgba(34,211,238,.75)';
    $('#s3').appendChild(pk); gsap.set(pk, { autoAlpha: 0 });

    // deterministic drifting particles
    const rnd = (() => { let a = 7; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
    const cols = ['#22D3EE', '#F43F5E', '#8B5CF6', '#10B981', '#A78BFA'];
    for (let i = 0; i < 30; i++) {
      const el = document.createElement('i'); el.className = 'pt';
      const sz = 2 + rnd() * 3; el.style.width = el.style.height = sz + 'px'; el.style.background = cols[Math.floor(rnd() * cols.length)];
      $('#pts').appendChild(el);
      particles.push({ el, x0: rnd() * 1280, y0: rnd() * 720, vx: 6 + rnd() * 14, amp: 6 + rnd() * 16, f: 0.3 + rnd() * 0.6, ph: rnd() * 6.28, o: 0.25 + rnd() * 0.4 });
    }
  }

  /* ---------- scene 1 · title ---------- */
  function buildS1(a) {
    ft('#lg-tile', { autoAlpha: 0, scale: 0.72 }, { autoAlpha: 1, scale: 1, duration: 0.7, ease: 'back.out(1.6)' }, a + 0.15);
    ft('#lg-bar', { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'power3.out' }, a + 0.55);
    ft('#lg-stem', { scaleY: 0 }, { scaleY: 1, duration: 0.45, ease: 'power3.out' }, a + 0.85);
    ft('#lg-bl,#lg-br', { strokeDashoffset: (i, el) => el.dataset.len }, { strokeDashoffset: 0, duration: 0.55, ease: 'power2.inOut', stagger: 0.07 }, a + 1.05);
    ft('#lg-al,#lg-ar', { strokeDashoffset: (i, el) => el.dataset.len }, { strokeDashoffset: 0, duration: 0.38, ease: 'power2.out', stagger: 0.05 }, a + 1.45);
    ft('#lg-glint', { attr: { x: -70 } }, { attr: { x: 210 }, duration: 0.85, ease: 'power1.inOut' }, a + 1.75);
    ft('#s1 .ring', { autoAlpha: 0, scale: 0.9 }, { autoAlpha: 0.75, scale: 1.3, duration: 0.22, ease: 'power1.out', stagger: 0.22 }, a + 1.65);
    ft('#s1 .ring', { autoAlpha: 0.75, scale: 1.3 }, { autoAlpha: 0, scale: 2.3, duration: 0.95, ease: 'power2.out', stagger: 0.22 }, a + 1.87);
    ft('#wordmark span', { autoAlpha: 0, y: 48, scale: 0.9 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.65, ease: 'back.out(1.7)', stagger: 0.055 }, a + 1.9);
    ft('#wm-line', { autoAlpha: 0, scaleX: 0 }, { autoAlpha: 1, scaleX: 1, duration: 0.85, ease: 'power3.out' }, a + 2.45);
    rise('#tag1', a + 2.75, { d: 0.55 });
    rise('#tag2', a + 3.15, { d: 0.55 });
    rise('#s1 .pill', a + 3.55, { d: 0.55 });
    fade('#orb1,#orb2', a + 2.2, { d: 0.6 });
    mark('title-held', a + 4.5);
    return { dur: 5.3, name: 'Title' };
  }

  /* ---------- scene 2 · the problem ---------- */
  function buildS2(a) {
    rise('#s2 .eyebrow', a + 0.1, { y: 12 });
    revealWords('#s2-h', a + 0.25, { s: 0.08 });
    rise('#s2-sub', a + 0.85);
    ft('#s2-track', { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: 'power2.inOut' }, a + 1.15);
    fade('#s2-micro', a + 1.3, { d: 0.5 });
    ft('#s2 .node', { autoAlpha: 0, scale: 0 }, { autoAlpha: 1, scale: 1, duration: 0.35, ease: 'back.out(2.5)', stagger: 0.5 }, a + 1.5);
    ft('#s2 .inc', { autoAlpha: 0, y: 34, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'power3.out', stagger: 0.5 }, a + 1.6);
    ft('#s2 .inc .x', { autoAlpha: 0, scale: 2.4, rotation: -25 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.35, ease: 'back.out(2.2)', stagger: 0.5 }, a + 2.0);
    rise('#s2-same', a + 3.5);
    mark('s2-cards', a + 4.5);
    gone(['#s2-h', '#s2-sub', '#s2-track', '#s2-micro', '#s2 .node', '#s2 .inc', '#s2-same'], a + 4.7, { d: 0.4 });
    rise('#q1', a + 5.2, { y: 30, d: 0.55 });
    ft('#q1 i', { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'power3.inOut' }, a + 5.95);
    ft('#q1', { autoAlpha: 1 }, { autoAlpha: 0.4, duration: 0.35 }, a + 6.4);
    revealWords('#q2', a + 6.5, { s: 0.09 });
    ft('#q2 .ul', { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'power3.out' }, a + 7.4);
    pop('#q3 .chip', a + 7.65, { s: 0.2, y: 14, d: 0.5 });
    mark('s2-question', a + 8.5);
    return { dur: 9.2, name: 'The problem' };
  }

  /* ---------- scene 3 · the cast ---------- */
  function buildS3(a) {
    rise('#s3 .eyebrow', a + 0.1, { y: 12 });
    revealWords('#s3-h', a + 0.25, { s: 0.07 });
    ft('#s3-bus', { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: 'power2.inOut' }, a + 0.95);
    ft('#s3 .role', { autoAlpha: 0, y: 40, scale: 0.92 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.3)', stagger: 0.24 }, a + 1.0);
    const t0 = a + 2.5, span = 1.7;
    ft('#s3-packet', { autoAlpha: 0, x: 176, y: 361.5 }, { autoAlpha: 1, x: 176, duration: 0.15 }, t0 - 0.15);
    ft('#s3-packet', { x: 176 }, { x: 1088, duration: span, ease: 'none' }, t0);
    gone('#s3-packet', t0 + span, { d: 0.25 });
    $$('#s3 .role .ico').forEach((ico, i) => ft(ico, { scale: 1 }, { scale: 1.22, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out' }, t0 + (span / 4) * i - 0.1));
    rise('#s3-rule', a + 4.4);
    rise('#s3-note', a + 5.1);
    mark('s3-held', a + 6.8);
    return { dur: 7.6, name: 'The cast' };
  }

  /* ---------- scene 4 · the adversarial loop ---------- */
  const ROUNDS = [
    { q: 'What happens when requests exceed payment capacity?', n: 4,
      lines: [['#c1a', '$ verify  load_10000_orders + payment_timeout'], ['#c1b', '\u203A running synthetic scenario\u2026'], ['#c1c', '\u2717 FAIL  payment capacity exceeded']],
      s: 'Add a waiting queue and more payment capacity.', ly: '#ly1', sy: 268.5, sp: 1.0 },
    { q: 'What if a reservation expires while payment is still pending?', n: 3,
      lines: [['#c2a', '$ verify --regression'], ['#c2b', '\u2713 PASS  payment capacity under load'], ['#c2c', '$ verify  delayed_payment vs expired_reservation'], ['#c2d', '\u2717 FAIL  payment confirmed after reservation expired']],
      s: 'Validate reservations, reconcile payments, enforce state rules.', ly: '#ly2', sy: 323.5, sp: 1.3 },
    { q: 'What if the provider sends duplicate confirmation callbacks?', n: 3,
      lines: [['#c3a', '$ verify --regression'], ['#c3b', '\u2713 PASS  payment capacity under load'], ['#c3c', '\u2713 PASS  payment after reservation expiry'], ['#c3d', '$ verify  duplicate_callbacks + concurrent_allocation'], ['#c3e', '\u2717 FAIL  duplicate order created']],
      s: 'Add idempotency keys, dedupe events, make updates atomic.', ly: '#ly3', sy: 378.5, sp: 1.45 }
  ];

  function runRound(i, t0) {
    const R = ROUNDS[i - 1], sp = R.sp;
    let t = t0;
    if (i > 1) {
      gone('#rr' + (i - 1), t, { d: 0.25 }); rise('#rr' + i, t + 0.12, { y: 10, d: 0.4 });
      dotOn('#d' + i, t + 0.15);
      gone('#v' + (i - 1), t, { d: 0.2 });
      ft('#v' + i, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, t + 0.08);
      gone(['#nq' + (i - 1), '#sq' + (i - 1), '#sl' + (i - 1), '#con' + (i - 1)], t, { d: 0.25 });
      t += 0.4;
      fade('#nq' + i, t, { d: 0.12 });
    }
    // Nemesis asks
    const dq = R.q.length / (58 * sp);
    typeText($('#nq' + i), R.q, t, dq);
    t += dq + 0.18 / sp;
    // the attack lands
    ft('#beam', { autoAlpha: 0, x: 292, y: 287 }, { autoAlpha: 1, x: 340, duration: 0.28, ease: 'power2.in' }, t);
    const th = t + 0.28;
    gone('#beam', th, { d: 0.08 });
    ft('#flash', { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.12, ease: 'power2.out' }, th);
    gone('#flash', th + 0.14, { d: 0.35 });
    ft('#plan', { x: 0 }, { x: 7, duration: 0.05, repeat: 5, yoyo: true, ease: 'sine.inOut' }, th);
    status(i === 1 ? '#st-idle' : '#st-ok', '#st-atk', th);
    mark('r' + i + '-attack', th + 0.5);
    // the Swarm reacts
    ft('#avs i', { scale: 1 }, { scale: 1.4, duration: 0.2, yoyo: true, repeat: 1, ease: 'sine.inOut', stagger: 0.04 }, th + 0.1);
    fade('#sl' + i, th + 0.18, { d: 0.1 });
    const st = 0.22 / (sp > 1 ? 1.2 : 1);
    ft('#sl' + i + ' div', { autoAlpha: 0, x: -18 }, { autoAlpha: 1, x: 0, duration: 0.36, ease: 'power3.out', stagger: st }, th + 0.28);
    const tv = th + 0.28 + (R.n - 1) * st + 0.5;
    mark('r' + i + '-swarm', tv - 0.05);
    // the Verifier proves it
    fade('#con' + i, tv, { d: 0.12 });
    const te = consoleRun(R.lines, tv + 0.08, sp);
    const failSel = R.lines[R.lines.length - 1][0];
    ft(failSel, { backgroundColor: 'rgba(244,63,94,0)' }, { backgroundColor: 'rgba(244,63,94,0.3)', duration: 0.15, yoyo: true, repeat: 3, ease: 'sine.inOut' }, te);
    status('#st-atk', '#st-fail', te);
    mark('r' + i + '-verify', te + 0.35);
    // the Strategist counters
    let ts = te + 0.45 / sp;
    if (i > 1) fade('#sq' + i, ts, { d: 0.12 });
    const ds = R.s.length / (58 * sp);
    typeText($('#sq' + i), R.s, ts, ds);
    ts += ds + 0.16 / sp;
    ft('#shield', { x: 1069, y: 273, scale: 0.6 }, { x: 403, y: R.sy, scale: 1.15, duration: 0.75, ease: 'power2.inOut' }, ts);
    fade('#shield', ts, { d: 0.12 });
    gone('#shield', ts + 0.7, { d: 0.18 });
    ft(R.ly, { autoAlpha: 0, x: 34 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: 'power3.out' }, ts + 0.7);
    status('#st-fail', '#st-ok', ts + 0.85);
    mark('r' + i + '-counter', ts + 1.45);
    return ts + 1.7;
  }

  function buildS4(a) {
    const T = x => a + x;
    rise('#s4 .eyebrow', T(0.1), { y: 12 });
    rise('#s4-title', T(0.25));
    ft('#nem,#plan,#str', { autoAlpha: 0, y: 36, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.3)', stagger: 0.12 }, T(0.55));
    ft('#swarm,#verifier', { autoAlpha: 0, y: 36, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.3)', stagger: 0.12 }, T(0.95));
    ft('#ly0', { autoAlpha: 0, x: -26 }, { autoAlpha: 1, x: 0, duration: 0.5, ease: 'power3.out' }, T(1.2));
    pop('#avs i', T(1.35), { s: 0.04, y: 0, sc: 0.2, d: 0.35 });
    rise('#rr1', T(1.2), { y: 10 });
    dotOn('#d1', T(1.6));
    mark('s4-intro', T(1.9));

    let t = runRound(1, T(2.0)) + 0.35;
    t = runRound(2, t) + 0.3;
    // Hindsight retains the verified lesson
    const th = t;
    gone('#swarm,#verifier', th, { d: 0.3 });
    pop('#hind', th + 0.25, { d: 0.5, y: 24 });
    ft('#hind .hc', { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out', stagger: 0.3 }, th + 0.6);
    mark('s4-retain', th + 1.95);
    gone('#hind', th + 2.7, { d: 0.3 });
    ft('#swarm,#verifier', { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: 'power3.out', stagger: 0.08 }, th + 2.95);
    t = runRound(3, th + 3.25) + 0.3;
    // the report
    gone('#s4-round,#nem,#plan,#str,#swarm,#verifier', t, { d: 0.4 });
    pop('#report', t + 0.45, { d: 0.65, y: 30, sc: 0.96 });
    ft('#rep-items .ri', { autoAlpha: 0, x: -24 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: 'power3.out', stagger: 0.3 }, t + 1.0);
    ft('#rep-items .ck', { scale: 0 }, { scale: 1, duration: 0.35, ease: 'back.out(3)', stagger: 0.3 }, t + 1.12);
    rise('#rep-foot', t + 3.2, { y: 10 });
    mark('s4-report', t + 3.9);
    return { dur: t + 4.7 - a, name: 'The adversarial loop' };
  }

  /* ---------- scene 5 · memory ON vs OFF ---------- */
  function buildS5(a) {
    rise('#s5 .eyebrow', a + 0.1, { y: 12 });
    revealWords('#s5-h', a + 0.25, { s: 0.08 });
    rise('#s5-sub', a + 0.8);
    pop('#off', a + 1.3, { d: 0.55 });
    pop('#on', a + 1.45, { d: 0.55 });
    fade('#off-cap', a + 2.3, { d: 0.5 });
    ft('#rc', { autoAlpha: 0, x: 260, scale: 0.9 }, { autoAlpha: 1, x: 0, scale: 1, duration: 0.7, ease: 'power3.out' }, a + 2.2);
    ft('#ar1', { autoAlpha: 0, y: -10 }, { autoAlpha: 1, y: 0, duration: 0.3 }, a + 3.0);
    ft('#ls', { autoAlpha: 0, y: 14, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.55, ease: 'power3.out' }, a + 3.2);
    ft('#ar2', { autoAlpha: 0, y: -10 }, { autoAlpha: 1, y: 0, duration: 0.3 }, a + 4.0);
    pop('#on .tc', a + 4.25, { s: 0.28, y: 12, d: 0.45 });
    mark('s5-memory', a + 6.4);
    gone('#off,#on,#s5-h,#s5-sub', a + 7.0, { d: 0.4 });
    // a fair comparison
    ft('#fair', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, a + 7.4);
    revealWords('#fair-h', a + 7.5, { s: 0.08 });
    pop('#fair-chips .fc', a + 8.0, { s: 0.16, y: 16, d: 0.45 });
    rise('#fair-switch', a + 9.2, { y: 16, d: 0.5 });
    ft('#fair .knob', { x: 0, backgroundColor: '#94A3B8' }, { x: 48, backgroundColor: '#FFFFFF', duration: 0.45, ease: 'power2.inOut' }, a + 9.7);
    ft('#fair .fillbg', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.45 }, a + 9.7);
    gone('#lab-off', a + 9.7, { d: 0.2 });
    fade('#lab-on', a + 9.8, { d: 0.25 });
    rise('#fair-p', a + 10.2, { y: 14, d: 0.5 });
    mark('s5-fair', a + 11.0);
    ft('#fair', { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.35 }, a + 11.6);
    // what we will measure
    ft('#metrics', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, a + 11.95);
    revealWords('#met-h', a + 12.0, { s: 0.08 });
    ft('#tbl .tr', { autoAlpha: 0, x: -26 }, { autoAlpha: 1, x: 0, duration: 0.4, ease: 'power3.out', stagger: 0.09 }, a + 12.5);
    rise('#met-p', a + 13.5, { y: 12, d: 0.5 });
    mark('s5-metrics', a + 14.4);
    return { dur: 15.2, name: 'Memory ON vs OFF' };
  }

  /* ---------- scene 6 · the experience ---------- */
  function buildS6(a) {
    rise('#s6 .eyebrow', a + 0.1, { y: 12 });
    revealWords('#s6-h', a + 0.25, { s: 0.08 });
    ft('#s6 .tile', { autoAlpha: 0, y: 50, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.25)', stagger: 0.15 }, a + 0.85);
    mark('s6-held', a + 3.8);
    return { dur: 4.6, name: 'The experience' };
  }

  /* ---------- scene 7 · outro ---------- */
  function buildS7(a) {
    rise('#s7a', a + 0.2);
    rise('#s7b', a + 0.9, { y: 30, d: 0.75 });
    mark('s7-line', a + 2.4);
    gone('#s7a,#s7b', a + 2.85, { d: 0.45 });
    ft('#fin-logo', { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.75, ease: 'back.out(1.7)' }, a + 3.3);
    rise('#fin-wm', a + 3.65);
    rise('#fin-tg', a + 4.05);
    pop('#fin-url', a + 4.45, { y: 12 });
    rise('#fin-pill', a + 4.8, { y: 14 });
    mark('s7-final', a + 6.0);
    return { dur: 7.0, name: 'Outro' };
  }

  /* ---------- assemble ---------- */
  let D = 0;
  const chapters = [];
  const sceneWin = {};
  function build() {
    setup();
    let a = 0;
    const fns = [buildS1, buildS2, buildS3, buildS4, buildS5, buildS6, buildS7];
    fns.forEach((fn, i) => {
      const id = '#s' + (i + 1);
      const r = fn(a);
      const b = a + r.dur;
      const last = i === fns.length - 1;
      ft(id, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.45, ease: 'power1.out' }, a);
      if (!last) ft(id, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.45, ease: 'power1.in' }, b - 0.45);
      ft(id, { scale: 1 }, { scale: i === 3 ? 1.018 : 1.035, duration: b - a, ease: 'none' }, a);
      chapters.push({ name: r.name, t: +a.toFixed(2) });
      sceneWin[id] = [a, b];
      D = b; a = b - OVERLAP;
    });
    const s2a = chapters[1].t, s7a = chapters[6].t;
    fade('#brand', s2a + 0.8, { d: 0.5 });
    gone('#brand', s7a + 0.2, { d: 0.4 });
  }

  /* ---------- time-driven ambience ---------- */
  const g1 = $('#g1'), g2 = $('#g2'), g3 = $('#g3'), prog = $('#prog');
  const orb1 = $('#orb1'), orb2 = $('#orb2');
  const offDots = $$('#off .dotsrow i'), tbds = $$('.tbd');
  function ambient(t) {
    particles.forEach(p => {
      const x = ((p.x0 + p.vx * t) % 1320) - 20, y = p.y0 + p.amp * Math.sin(t * p.f + p.ph);
      p.el.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px)';
      p.el.style.opacity = (p.o * (0.55 + 0.45 * Math.sin(t * 0.8 + p.ph))).toFixed(3);
    });
    g1.style.transform = 'translate(' + (28 * Math.sin(t * 0.21)).toFixed(2) + 'px,' + (18 * Math.cos(t * 0.17)).toFixed(2) + 'px)';
    g2.style.transform = 'translate(' + (22 * Math.cos(t * 0.19)).toFixed(2) + 'px,' + (14 * Math.sin(t * 0.23)).toFixed(2) + 'px)';
    g3.style.transform = 'translate(' + (26 * Math.sin(t * 0.17 + 1)).toFixed(2) + 'px,' + (16 * Math.cos(t * 0.2)).toFixed(2) + 'px)';
    prog.style.transform = 'scaleX(' + Math.min(1, t / D).toFixed(5) + ')';
    const w = 1.5;
    orb1.style.transform = 'translate(' + (88 + 138 * Math.cos(t * w) - 6).toFixed(2) + 'px,' + (86 + 84 * Math.sin(t * w) - 6).toFixed(2) + 'px)';
    orb2.style.transform = 'translate(' + (88 + 138 * Math.cos(t * w + Math.PI) - 6).toFixed(2) + 'px,' + (86 + 84 * Math.sin(t * w + Math.PI) - 6).toFixed(2) + 'px)';
    offDots.forEach((d, i) => {
      const k = 0.5 + 0.5 * Math.sin(t * 6 - i * 0.9);
      d.style.transform = 'scale(' + (0.75 + 0.45 * k).toFixed(3) + ')'; d.style.opacity = (0.35 + 0.65 * k).toFixed(3);
    });
    tbds.forEach((b, i) => { b.style.opacity = (0.72 + 0.28 * Math.sin(t * 3 + i * 0.5)).toFixed(3); });
  }

  function seek(t) {
    t = Math.max(0, Math.min(t, D));
    tl.time(t, false);
    ambient(t);
  }

  /* ---------- live preview (when opened normally) ---------- */
  function fit() {
    const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    $('#stage').style.setProperty('--s', s.toFixed(4));
  }
  function play() {
    fit(); window.addEventListener('resize', fit);
    let t0 = performance.now(), off = 0, paused = false;
    const loop = now => {
      if (!paused) { const t = (now - t0) / 1000 + off; if (t > D + 1.2) { t0 = now; off = 0; } else seek(Math.min(t, D)); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    window.addEventListener('keydown', e => {
      const cur = (performance.now() - t0) / 1000 + off;
      if (e.code === 'Space') { paused = !paused; if (!paused) { t0 = performance.now(); off = cur; } e.preventDefault(); }
      if (e.code === 'ArrowRight') { off += 3; if (paused) seek(cur + 3); }
      if (e.code === 'ArrowLeft') { off = Math.max(0, off - 3); if (paused) seek(Math.max(0, cur - 3)); }
      if (e.key === 'r') { t0 = performance.now(); off = 0; }
    });
  }

  /* ---------- boot ---------- */
  const fontsReady = Promise.race([
    Promise.all([
      document.fonts.load('900 100px Inter'), document.fonts.load('800 40px Inter'), document.fonts.load('700 20px Inter'),
      document.fonts.load('600 20px Inter'), document.fonts.load('500 20px Inter'), document.fonts.load('400 16px Inter'),
      document.fonts.load('500 15px "JetBrains Mono"'), document.fonts.load('700 15px "JetBrains Mono"'), document.fonts.ready
    ]),
    new Promise(r => setTimeout(r, 12000))
  ]);
  fontsReady.then(() => {
    build();
    window.__seek = seek;
    window.__duration = D;
    window.__marks = marks;
    window.__chapters = chapters;
    window.__sceneWin = sceneWin;
    seek(0);
    window.__ready = true;
    if (!RENDER) play();
  });
})();

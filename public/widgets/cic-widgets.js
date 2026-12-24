/*!
 * CIC embeddable widgets: packages, events and trial/enquiry form for the website.
 *
 *   <script src="https://PORTAL/widgets/cic-widgets.js" defer></script>
 *
 *   <div data-cic-widget="packages"></div>
 *   <div data-cic-widget="events" data-limit="6"></div>
 *   <div data-cic-widget="trial"></div>
 *
 * Optional attributes on the container:
 *   data-club="<club id>"     only this club
 *   data-type="<type>"        packages: one_time | recurring    events: event_type (e.g. tournament)
 *   data-limit="<n>"          show at most n items
 *   data-theme="dark|light"   dark (default) matches the Maéro site
 *   data-api="https://..."    override the API origin (default: where this script was loaded from)
 *   data-portal="https://..." where "Log in" links go (default: API origin)
 *   data-title="..."          override the heading, "" hides it
 *   data-group="club"         packages: one heading per club with its packages below it;
 *                             a club without packages shows "packages coming soon"
 *                             Clubs come in the order set in the portal (Clubs → Volgorde op website).
 *   data-group="pick"         packages: the visitor first picks a club, then sees only that club's packages;
 *                             below the clubs, "Not a member of a club yet?" shows the packages marked
 *                             "no membership needed" in the portal
 *   data-follow="club"        events: show only events of the club picked in a data-group="pick" widget
 *                             on the same page (plus events without a club); all events until one is picked
 *   data-club-order="A|B|C"   optional override of that order, each part matched case-insensitively
 *                             against the club name (unmatched clubs follow in portal order)
 *
 * The language follows <html lang="nl|en"> and updates when the site switches language.
 * Everything renders in a Shadow DOM, so the site's CSS cannot break it and it cannot break the site.
 * Visitor requests are sent to /api/public/enquiries and arrive in the portal's request inbox.
 */
(function () {
  'use strict';
  if (window.CICWidgets) return;

  var script = document.currentScript || (function () {
    var s = document.querySelectorAll('script[src*="cic-widgets"]');
    return s[s.length - 1];
  })();
  var DEFAULT_API = script && script.src ? new URL(script.src).origin : location.origin;

  var T = {
    en: {
      packages: 'Lesson packages', events: 'Experiences & events', trial: 'Book a trial',
      lessons: function (n) { return n + (n === 1 ? ' lesson' : ' lessons'); },
      unlimited: 'Unlimited lessons', valid: function (d) { return 'valid ' + d + ' days'; },
      min: 'min', perMonth: '/ month', free: 'Free',
      perPerson: 'per person', youth: 'Juniors (up to 17)', adult: 'Adults (18+)', privateL: 'Private lesson', duoL: 'Duo lesson',
      weeks: function (n) { return n + (n === 1 ? ' week' : ' weeks'); }, hours: function (h) { return h + (h === '1' ? ' hour' : ' hours') + ' per lesson'; },
      group: function (g) { return 'Group size ' + g; }, indoor: 'Indoor court', outdoor: 'Outdoor court', code: function (c) { return 'Course code ' + c; },
      dayNames: { Ma: 'Mon', Di: 'Tue', Wo: 'Wed', Do: 'Thu', Vr: 'Fri', Za: 'Sat', Zo: 'Sun' }, request: 'Request', signup: 'Sign up', full: 'Full',
      spots: function (n) { return n + (n === 1 ? ' spot left' : ' spots left'); }, junior: 'Juniors',
      emptyPackages: 'No lesson packages available right now.', emptyEvents: 'No upcoming events right now.',
      emptyClubEvents: 'No upcoming events at this club right now.',
      loadError: 'This could not be loaded. Please try again later.',
      formTitle: function (what) { return what ? 'Request: ' + what : 'Book a trial lesson'; },
      name: 'Full name', email: 'Email', phone: 'Phone (optional)', message: 'Message (optional)', club: 'Location',
      anyClub: 'No preference', send: 'Send request', sending: 'Sending…', cancel: 'Cancel', close: 'Close',
      sentTitle: 'Thank you', sent: 'We received your request and will contact you shortly.',
      invalid: 'Please enter your name and a valid email address.', failed: 'Sending failed. Please try again.',
      trialLead: 'Leave your details and we will plan your trial lesson with you.',
      soon: 'Lesson packages for the 2027 summer season will be online in January.',
      pickLead: 'Choose your club to see its lesson packages for juniors and adults.', back: 'Other club',
      openAsk: 'Not a member of a club yet?', openCta: 'Click here', openTitle: 'Without membership',
      openLead: 'Lesson packages you can follow at one of our clubs without being a member.',
      openSoon: 'These lesson packages are coming soon.', back2: 'Back to clubs',
      count: function (n) { return n ? n + (n === 1 ? ' lesson package' : ' lesson packages') : 'Lesson packages for the 2027 summer season will be online in January.'; }
    },
    nl: {
      packages: 'Lespakketten', events: 'Experiences & events', trial: 'Boek een proefles',
      lessons: function (n) { return n + (n === 1 ? ' les' : ' lessen'); },
      unlimited: 'Onbeperkt lessen', valid: function (d) { return d + ' dagen geldig'; },
      min: 'min', perMonth: '/ maand', free: 'Gratis',
      perPerson: 'per persoon', youth: 'Jeugd (t/m 17 jaar)', adult: 'Volwassenen (18+)', privateL: 'Privéles', duoL: 'Duoles',
      weeks: function (n) { return n + (n === 1 ? ' week' : ' weken'); }, hours: function (h) { return h + ' uur per les'; },
      group: function (g) { return 'Groepsgrootte ' + g; }, indoor: 'Binnenbaan', outdoor: 'Buitenbaan', code: function (c) { return 'Cursuscode ' + c; },
      dayNames: null, request: 'Aanvragen', signup: 'Aanmelden', full: 'Vol',
      spots: function (n) { return 'Nog ' + n + (n === 1 ? ' plek' : ' plekken'); }, junior: 'Jeugd',
      emptyPackages: 'Er zijn nu geen lespakketten beschikbaar.', emptyEvents: 'Er zijn nu geen aankomende events.',
      emptyClubEvents: 'Er zijn nu geen aankomende events bij deze vereniging.',
      loadError: 'Dit kon niet worden geladen. Probeer het later opnieuw.',
      formTitle: function (what) { return what ? 'Aanvraag: ' + what : 'Proefles aanvragen'; },
      name: 'Volledige naam', email: 'E-mail', phone: 'Telefoon (optioneel)', message: 'Bericht (optioneel)', club: 'Locatie',
      anyClub: 'Geen voorkeur', send: 'Aanvraag versturen', sending: 'Versturen…', cancel: 'Annuleren', close: 'Sluiten',
      sentTitle: 'Bedankt', sent: 'We hebben je aanvraag ontvangen en nemen snel contact met je op.',
      invalid: 'Vul je naam en een geldig e-mailadres in.', failed: 'Versturen mislukt. Probeer het opnieuw.',
      trialLead: 'Laat je gegevens achter, dan plannen we samen je proefles in.',
      soon: 'Lespakketten voor het zomerseizoen 2027 komen in januari online.',
      pickLead: 'Kies je vereniging om de lespakketten voor jeugd en volwassenen te zien.', back: 'Andere vereniging',
      openAsk: 'Nog geen lid van een vereniging?', openCta: 'Klik dan hier', openTitle: 'Zonder lidmaatschap',
      openLead: 'Lespakketten die je bij een van onze verenigingen kunt volgen zonder lid te zijn.',
      openSoon: 'Deze lespakketten volgen binnenkort.', back2: 'Terug naar verenigingen',
      count: function (n) { return n ? n + (n === 1 ? ' lespakket' : ' lespakketten') : 'Lespakketten voor het zomerseizoen 2027 komen in januari online.'; }
    }
  };
  function lang() { return (document.documentElement.lang || 'en').slice(0, 2).toLowerCase() === 'nl' ? 'nl' : 'en'; }

  var CSS = [
    ':host{display:block;--gold:#c9a860;--grad:linear-gradient(135deg,#e8d6a6 0%,#c9a860 55%,#b79a55 100%);--line:rgba(201,168,96,.62);--line-soft:rgba(201,168,96,.34);--bg:#070605;--field:#0d0c0a;--text:#faf8f3;--dim:rgba(250,248,243,.66);--on-gold:#0d0c0a;--err:#e8b890;',
    'font-family:Jost,"Century Gothic",system-ui,sans-serif;color:var(--text);line-height:1.55;}',
    ':host([data-theme="light"]){--bg:#faf7ef;--field:#fff;--text:#2a1420;--dim:rgba(42,20,32,.68);--line:rgba(201,168,96,.6);--line-soft:rgba(201,168,96,.4);--gold:#8c6f3b;--err:#9a3b12;--paper:#f4eee0;}',
    '*{box-sizing:border-box}',
    ':host([data-theme="light"]) .card{background:var(--paper);border:1px solid rgba(42,20,32,.1);border-top:3px solid #c9a860;box-shadow:0 2px 10px rgba(42,20,32,.05);border-radius:2px}',
    '.w{background:transparent;padding:clamp(8px,1.5vw,16px) 0}',
    '.h{margin:0 0 20px;font-family:"Bodoni Moda",Georgia,"Times New Roman",serif;font-weight:700;font-size:clamp(1.4rem,2vw,28px);line-height:1.2;color:var(--text)}',
    '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:clamp(18px,2.2vw,32px)}',
    '.card{position:relative;display:flex;flex-direction:column;padding:26px 24px 24px;background:var(--bg);border:1px solid var(--gold);box-shadow:inset 0 0 0 6px var(--bg),inset 0 0 0 7px rgba(201,168,96,.5)}',
    '.eyebrow{margin:0 0 10px;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--gold)}',
    '.card h3{margin:0 0 8px;font-family:"Bodoni Moda",Georgia,"Times New Roman",serif;font-weight:700;font-size:20px;line-height:1.25;color:var(--text)}',
    '.price{margin:6px 0 12px;font-family:Georgia,"Times New Roman",serif;font-size:30px;font-weight:700;color:var(--gold)}',
    '.price small{font-family:inherit;font-size:14px;font-weight:400;color:var(--dim);margin-left:4px}',
    '.desc{margin:0 0 14px;font-size:15px;color:var(--dim)}',
    '.facts{list-style:none;margin:0 0 20px;padding:0;font-size:14px;color:var(--dim)}',
    '.facts li{padding:6px 0;border-top:1px solid var(--line-soft)}',
    '.facts li:last-child{border-bottom:1px solid var(--line-soft)}',
    '.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:12px 26px;border:1px solid var(--gold);border-radius:2px;background:var(--grad);color:var(--on-gold);font:600 13px/1 Jost,"Century Gothic",system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;text-decoration:none;cursor:pointer;margin-top:auto}',
    '.btn:hover,.btn:focus-visible{filter:brightness(1.07)}',
    '.btn[disabled]{opacity:.45;cursor:not-allowed;filter:none}',
    '.btn.ghost{background:transparent;color:var(--gold)}',
    '.club{margin:0 0 clamp(32px,4vw,56px)}',
    '.club-h{margin:0 0 4px;font-family:"Bodoni Moda",Georgia,"Times New Roman",serif;font-weight:700;font-size:clamp(1.2rem,1.6vw,23px);line-height:1.25;color:var(--text)}',
    '.club-loc{margin:0 0 16px;font-size:13px;letter-spacing:.04em;color:var(--dim)}',
    '.lead{margin:0 0 20px;font-size:15px;color:var(--dim)}',
    '.picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:clamp(12px,1.6vw,20px)}',
    '.pick{display:flex;flex-direction:column;align-items:flex-start;gap:4px;width:100%;min-height:112px;padding:20px 22px;text-align:left;cursor:pointer;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:2px;font:inherit;transition:border-color .2s,transform .2s,box-shadow .2s}',
    ':host([data-theme="light"]) .pick{background:var(--paper);border-color:rgba(42,20,32,.12);border-left:3px solid #c9a860}',
    '.pick:hover{border-color:var(--gold);transform:translateY(-2px);box-shadow:0 6px 18px rgba(42,20,32,.08)}',
    '.pick b{font-family:"Bodoni Moda",Georgia,"Times New Roman",serif;font-size:19px;line-height:1.25}',
    '.pick .loc{font-size:13px;color:var(--dim)}',
    '.pick .cnt{margin-top:auto;padding-top:10px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold)}',
    '.open{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px 24px;margin-top:clamp(16px,2vw,24px);padding:20px 22px;border:1px dashed var(--line)}',
    '.open p{margin:0;font-family:"Bodoni Moda",Georgia,"Times New Roman",serif;font-weight:700;font-size:18px;color:var(--text)}',
    '.open .btn{margin-top:0}',
    '.back{display:inline-flex;align-items:center;gap:8px;margin:0 0 18px;padding:6px 0;background:none;border:0;cursor:pointer;color:var(--gold);font:600 12px/1 Jost,"Century Gothic",system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase}',
    '.back:hover{text-decoration:underline;text-underline-offset:4px}',
    '@media (prefers-reduced-motion:reduce){.pick:hover{transform:none}}',
    '.note{padding:14px 16px;border:1px dashed var(--line-soft);font-size:14px;color:var(--dim)}',
    '.err{color:var(--err)}',
    '.date{display:flex;align-items:baseline;gap:10px;margin:0 0 10px;font-family:Georgia,serif;color:var(--gold)}',
    '.date b{font-size:34px;line-height:1}.date span{font-size:13px;letter-spacing:.16em;text-transform:uppercase;font-family:inherit}',
    ':focus-visible{outline:2px solid var(--gold);outline-offset:3px}',
    '.ov{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.72)}',
    '.dlg{width:100%;max-width:480px;max-height:92vh;overflow:auto;padding:30px 28px;background:var(--bg);border:1px solid var(--gold);box-shadow:inset 0 0 0 6px var(--bg),inset 0 0 0 7px rgba(201,168,96,.5);color:var(--text)}',
    '.dlg h3{margin:0 0 6px;font-family:Georgia,serif;font-size:22px}',
    '.dlg p.lead{margin:0 0 20px;color:var(--dim);font-size:15px}',
    '.f{display:flex;flex-direction:column;gap:7px;margin:0 0 16px}',
    '.f label{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold)}',
    '.f input,.f textarea,.f select{width:100%;min-height:46px;padding:11px 13px;border:1px solid var(--line);border-radius:2px;background:var(--field);color:var(--text);font:400 16px/1.4 Jost,"Century Gothic",system-ui,sans-serif}',
    '.f textarea{min-height:84px;resize:vertical}',
    '.f input:focus,.f textarea:focus,.f select:focus{outline:2px solid var(--gold);outline-offset:2px}',
    '.row{display:flex;gap:12px;flex-wrap:wrap;margin-top:6px}.row .btn{margin-top:0}',
    '@media (prefers-reduced-motion:reduce){*{transition:none!important}}'
  ].join('\n');

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'class') el.className = attrs[k];
      else if (k === 'text') el.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function money(n, l) {
    try { return new Intl.NumberFormat(l === 'nl' ? 'nl-NL' : 'en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n); }
    catch (e) { return '€' + n; }
  }
  function fetchJson(url, opts) {
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) { if (!r.ok) throw new Error(b.error || r.status); return b; });
    });
  }

  // The club picked in a data-group="pick" widget, shared with data-follow="club" widgets on the page.
  // Kept in memory only: every visit to the page starts at the club overview.
  var currentClub = null;
  var OPEN = 'open';   // the "no membership needed" view instead of a club
  function pickedClub() { return currentClub; }
  function setPickedClub(id) {
    currentClub = id || null;
    widgets.forEach(function (w) { if (w.following() && !w.body.querySelector('.dlg')) w.render(); });
  }

  function Widget(host) {
    this.host = host;
    this.kind = host.getAttribute('data-cic-widget');
    this.api = (host.getAttribute('data-api') || DEFAULT_API).replace(/\/$/, '');
    this.root = host.attachShadow({ mode: 'open' });
    host.setAttribute('data-theme', host.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    this.data = null; this.error = false; this.clubs = null;
    this.root.appendChild(h('style', { text: CSS }));
    this.body = h('div', { class: 'w' });
    this.root.appendChild(this.body);
    this.load();
  }
  Widget.prototype.qs = function () {
    var p = [], c = this.host.getAttribute('data-club'), t = this.host.getAttribute('data-type');
    if (c) p.push('club_id=' + encodeURIComponent(c));
    if (t) p.push('type=' + encodeURIComponent(t));
    return p.length ? '?' + p.join('&') : '';
  };
  Widget.prototype.load = function () {
    var self = this;
    var jobs = [];
    if (this.kind === 'packages') {
      jobs.push(fetchJson(this.api + '/api/public/packages' + this.qs()).then(function (d) { self.data = d; }));
      if (this.grouped() || this.picking()) jobs.push(fetchJson(this.api + '/api/public/clubs').then(function (d) { self.clubs = d; }));
    }
    else if (this.kind === 'events') jobs.push(fetchJson(this.api + '/api/public/events' + this.qs()).then(function (d) { self.data = d; }));
    else if (this.kind === 'trial') jobs.push(fetchJson(this.api + '/api/public/clubs').then(function (d) { self.clubs = d; self.data = []; }));
    else { this.body.appendChild(h('p', { class: 'note', text: 'Unknown widget: ' + this.kind })); return; }
    this.render();
    Promise.all(jobs).then(function () { self.render(); }, function () { self.error = true; self.render(); });
  };
  Widget.prototype.grouped = function () { return this.host.getAttribute('data-group') === 'club'; };
  Widget.prototype.following = function () { return this.kind === 'events' && this.host.getAttribute('data-follow') === 'club'; };
  Widget.prototype.picking = function () { return this.host.getAttribute('data-group') === 'pick'; };
  // Clubs in portal order, or in data-club-order when given.
  Widget.prototype.orderedClubs = function () {
    var order = (this.host.getAttribute('data-club-order') || '').split('|').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    var rank = function (c) {
      var n = (c.name || '').toLowerCase();
      for (var i = 0; i < order.length; i++) if (n.indexOf(order[i]) !== -1) return i;
      return order.length;
    };
    return this.clubs.map(function (c, i) { return { c: c, r: rank(c), i: i }; })
      .sort(function (a, b2) { return a.r - b2.r || a.i - b2.i; }).map(function (x) { return x.c; });
  };
  Widget.prototype.title = function (key) {
    var o = this.host.getAttribute('data-title');
    var txt = o != null ? o : T[lang()][key];
    return txt ? h('h2', { class: 'h', text: txt }) : null;
  };
  Widget.prototype.render = function () {
    var t = T[lang()], l = lang(), self = this, b = this.body;
    b.textContent = '';
    this.host.setAttribute('lang', l);
    if (this.kind === 'trial') return this.renderTrial(b);
    var hd = this.title(this.kind); if (hd) b.appendChild(hd);
    if (this.error) return b.appendChild(h('p', { class: 'note err', role: 'alert', text: t.loadError }));
    if (!this.data) return b.appendChild(h('p', { class: 'note', 'aria-busy': 'true', text: '…' }));
    var lim = parseInt(this.host.getAttribute('data-limit') || '0', 10);
    var club = this.following() ? pickedClub() : null;
    if (club === OPEN) club = null;
    var all = club ? this.data.filter(function (e) { return !e.club_id || e.club_id === club; }) : this.data;
    // "No membership needed" packages are only shown behind the "Not a member yet?" button, never with a club.
    var openPkgs = this.kind === 'packages' ? this.data.filter(function (p) { return p.no_membership; }) : [];
    if (this.kind === 'packages') all = all.filter(function (p) { return !p.no_membership; });
    var items = lim > 0 ? all.slice(0, lim) : all;
    if (this.kind === 'packages' && this.grouped() && this.clubs) return this.renderByClub(b, items, t, l);
    if (this.kind === 'packages' && this.picking() && this.clubs) return this.renderPick(b, items, t, l, openPkgs);
    if (!items.length) return b.appendChild(h('p', { class: 'note', text: this.kind === 'packages' ? t.emptyPackages : club ? t.emptyClubEvents : t.emptyEvents }));
    var grid = h('div', { class: 'grid' });
    items.forEach(function (it) { grid.appendChild(self.kind === 'packages' ? self.packageCard(it, t, l) : self.eventCard(it, t, l)); });
    b.appendChild(grid);
  };
  // Step 1: the visitor picks a club. Step 2: only that club's packages, with a way back.
  Widget.prototype.renderPick = function (b, items, t, l, openPkgs) {
    var self = this;
    var clubs = this.orderedClubs();
    var byId = function (id) { return clubs.filter(function (c) { return c.id === id; })[0]; };
    if (this.picked === undefined) this.picked = pickedClub();
    var club = this.picked && byId(this.picked);
    var choose = function (id) {
      self.picked = id;
      self.render();
      setPickedClub(id);
      var f = self.body.querySelector(id ? '.back' : '.pick'); if (f) f.focus();
    };
    if (this.picked === OPEN) return this.renderOpen(b, openPkgs, t, l, choose);
    if (!club) {
      b.appendChild(h('p', { class: 'lead', text: t.pickLead }));
      b.appendChild(h('div', { class: 'picks' }, clubs.map(function (c) {
        var n = items.filter(function (p) { return p.club_id === c.id; }).length;
        return h('button', { class: 'pick', type: 'button', onclick: function () { choose(c.id); } }, [
          h('b', { text: (c.name || '').trim() }),
          c.location ? h('span', { class: 'loc', text: c.location }) : null,
          h('span', { class: 'cnt', text: t.count(n) })
        ]);
      })));
      b.appendChild(h('div', { class: 'open' }, [
        h('p', { text: t.openAsk }),
        h('button', { class: 'btn', type: 'button', onclick: function () { choose(OPEN); } }, [t.openCta])
      ]));
      return;
    }
    var own = items.filter(function (p) { return p.club_id === club.id; });
    var sec = h('section', { class: 'club' }, [
      h('button', { class: 'back', type: 'button', onclick: function () { choose(null); } }, ['\u2190 ' + t.back]),
      h('h3', { class: 'club-h', text: (club.name || '').trim() }),
      club.location ? h('p', { class: 'club-loc', text: club.location }) : null
    ]);
    if (own.length) {
      var grid = h('div', { class: 'grid' });
      own.forEach(function (p) { grid.appendChild(self.packageCard(p, t, l, true)); });
      sec.appendChild(grid);
    } else sec.appendChild(h('p', { class: 'note', text: t.soon }));
    b.appendChild(sec);
  };
  // Packages marked "no membership needed" in the portal, from every club.
  Widget.prototype.renderOpen = function (b, items, t, l, choose) {
    var self = this;
    var open = items;
    var sec = h('section', { class: 'club' }, [
      h('button', { class: 'back', type: 'button', onclick: function () { choose(null); } }, ['\u2190 ' + t.back2]),
      h('h3', { class: 'club-h', text: t.openTitle }),
      h('p', { class: 'club-loc', text: t.openLead })
    ]);
    if (open.length) {
      var grid = h('div', { class: 'grid' });
      open.forEach(function (p) { grid.appendChild(self.packageCard(p, t, l)); });
      sec.appendChild(grid);
    } else sec.appendChild(h('p', { class: 'note', text: t.openSoon }));
    b.appendChild(sec);
  };
  // One section per club, in data-club-order; the club's packages below its name, or "coming soon".
  Widget.prototype.renderByClub = function (b, items, t, l) {
    var self = this;
    var clubs = this.orderedClubs();
    var known = {};
    clubs.forEach(function (c) {
      known[c.id] = true;
      var own = items.filter(function (p) { return p.club_id === c.id; });
      var sec = h('section', { class: 'club' }, [h('h3', { class: 'club-h', text: (c.name || '').trim() }), c.location ? h('p', { class: 'club-loc', text: c.location }) : null]);
      if (own.length) {
        var grid = h('div', { class: 'grid' });
        own.forEach(function (p) { grid.appendChild(self.packageCard(p, t, l, true)); });
        sec.appendChild(grid);
      } else sec.appendChild(h('p', { class: 'note', text: t.soon }));
      b.appendChild(sec);
    });
    var rest = items.filter(function (p) { return !known[p.club_id]; });
    if (rest.length) {
      var g = h('div', { class: 'grid' });
      rest.forEach(function (p) { g.appendChild(self.packageCard(p, t, l)); });
      b.appendChild(h('section', { class: 'club' }, [g]));
    }
  };
  Widget.prototype.packageCard = function (p, t, l, inClub) {
    var self = this;
    // Alleen tonen wat in het portaal is ingevuld of aangevinkt.
    var facts = [];
    if (p.private_lesson) facts.push(t.privateL);
    if (p.duo_lesson) facts.push(t.duoL);
    if (p.age_group === 'youth') facts.push(t.youth);
    if (p.age_group === 'adult') facts.push(t.adult);
    if (p.weeks) facts.push(t.weeks(p.weeks));
    else if (p.lessons > 0) facts.push(p.lessons >= 99 ? t.unlimited : t.lessons(p.lessons));
    if (p.lesson_duration > 0) {
      var hrs = String(Math.round(p.lesson_duration / 60 * 100) / 100);
      facts.push(t.hours(l === 'nl' ? hrs.replace('.', ',') : hrs));
    }
    var days = (p.available_days || []).map(function (d) { return t.dayNames ? (t.dayNames[d] || d) : d; }).join(', ');
    var when = [days, p.lesson_time].filter(Boolean).join(' · ');
    if (when) facts.push(when);
    if (p.group_size) facts.push(t.group(p.group_size));
    if (p.location) facts.push(p.location);
    else if (p.club_name && !inClub) facts.push(p.club_name);
    if (p.location && p.club_name && !inClub) facts.push(p.club_name);
    if (p.court_type === 'indoor') facts.push(t.indoor);
    if (p.court_type === 'outdoor') facts.push(t.outdoor);
    if (p.course_code) facts.push(t.code(p.course_code));
    return h('article', { class: 'card' }, [
      h('h3', { text: p.name }),
      h('p', { class: 'price' }, [money(p.price, l), h('small', { text: ' ' + t.perPerson })]),
      p.description ? h('p', { class: 'desc', text: p.description }) : null,
      facts.length ? h('ul', { class: 'facts' }, facts.map(function (f) { return h('li', { text: f }); })) : null,
      h('button', { class: 'btn', type: 'button', text: t.request, onclick: function () { self.openForm('package', p.id, p.name, p.club_id); } })
    ]);
  };
  Widget.prototype.eventCard = function (e, t, l) {
    var self = this;
    var d = new Date(e.date + 'T12:00:00');
    var full = e.spots_left === 0;
    var facts = [];
    if (e.start_time) facts.push(e.start_time + (e.end_time ? ' – ' + e.end_time : ''));
    if (e.location || e.club_name) facts.push(e.location || e.club_name);
    if (e.spots_left != null) facts.push(t.spots(e.spots_left));
    if (e.junior_only) facts.push(t.junior);
    return h('article', { class: 'card' }, [
      h('p', { class: 'date' }, [h('b', { text: String(d.getDate()) }), h('span', { text: d.toLocaleDateString(l === 'nl' ? 'nl-NL' : 'en-GB', { month: 'short', year: 'numeric' }) })]),
      h('h3', { text: e.title }),
      h('p', { class: 'price' }, [e.ticket_price > 0 ? money(e.ticket_price, l) : t.free]),
      e.description ? h('p', { class: 'desc', text: e.description }) : null,
      h('ul', { class: 'facts' }, facts.map(function (f) { return h('li', { text: f }); })),
      h('button', { class: 'btn', type: 'button', disabled: full, text: full ? t.full : t.signup, onclick: function () { self.openForm('event', e.id, e.title, e.club_id); } })
    ]);
  };
  Widget.prototype.renderTrial = function (b) {
    var t = T[lang()], self = this;
    var hd = this.title('trial'); if (hd) b.appendChild(hd);
    var box = h('div', { class: 'card' });
    b.appendChild(box);
    this.formInto(box, 'trial', '', '', null, true);
  };
  Widget.prototype.openForm = function (kind, id, name, clubId) {
    var self = this, t = T[lang()];
    var dlg = h('div', { class: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': t.formTitle(name) });
    var ov = h('div', { class: 'ov', onclick: function (ev) { if (ev.target === ov) close(); } }, [dlg]);
    var prevFocus = this.root.activeElement;
    function close() { document.removeEventListener('keydown', onKey); ov.remove(); if (prevFocus && prevFocus.focus) prevFocus.focus(); }
    function onKey(ev) { if (ev.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    this.root.appendChild(ov);
    this.formInto(dlg, kind, id, name, clubId, false, close);
    var first = dlg.querySelector('input'); if (first) first.focus();
  };
  Widget.prototype.formInto = function (box, kind, id, name, clubId, inline, close) {
    var self = this, t = T[lang()];
    box.textContent = '';
    var msg = h('p', { class: 'err', role: 'alert' });
    function field(label, type, nm, req) { return h('div', { class: 'f' }, [h('label', { for: nm, text: label }), h('input', { id: nm, name: nm, type: type, required: req || null, autocomplete: nm === 'email' ? 'email' : nm === 'full_name' ? 'name' : nm === 'phone' ? 'tel' : null })]); }
    var form = h('form', { novalidate: true });
    form.appendChild(field(t.name, 'text', 'full_name', true));
    form.appendChild(field(t.email, 'email', 'email', true));
    form.appendChild(field(t.phone, 'tel', 'phone'));
    var sel = null;
    if (kind === 'trial' && this.clubs && this.clubs.length) {
      sel = h('select', { id: 'club', name: 'club' }, [h('option', { value: '', text: t.anyClub })].concat(this.clubs.map(function (c) { return h('option', { value: c.id, text: c.name }); })));
      form.appendChild(h('div', { class: 'f' }, [h('label', { for: 'club', text: t.club }), sel]));
    }
    form.appendChild(h('div', { class: 'f' }, [h('label', { for: 'message', text: t.message }), h('textarea', { id: 'message', name: 'message' })]));
    form.appendChild(msg);
    var send = h('button', { class: 'btn', type: 'submit', text: t.send });
    var row = h('div', { class: 'row' }, [send]);
    if (close) row.appendChild(h('button', { class: 'btn ghost', type: 'button', text: t.cancel, onclick: close }));
    form.appendChild(row);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = function (n) { return form.elements[n].value.trim(); };
      if (!v('full_name') || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('email'))) { msg.textContent = t.invalid; return; }
      msg.textContent = ''; send.disabled = true; send.textContent = t.sending;
      fetchJson(self.api + '/api/public/enquiries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: kind, item_id: id || undefined, club_id: (sel && sel.value) || clubId || undefined, full_name: v('full_name'), email: v('email'), phone: v('phone') || undefined, message: v('message') || undefined, source: location.href.split('#')[0] })
      }).then(function () {
        box.textContent = '';
        box.appendChild(h('h3', { text: t.sentTitle }));
        box.appendChild(h('p', { class: 'lead', role: 'status', text: t.sent }));
        if (close) box.appendChild(h('div', { class: 'row' }, [h('button', { class: 'btn', type: 'button', text: t.close, onclick: close })]));
      }, function () { send.disabled = false; send.textContent = t.send; msg.textContent = t.failed; });
    });
    if (!inline) { box.appendChild(h('h3', { text: t.formTitle(name) })); }
    else { box.appendChild(h('p', { class: 'lead', text: t.trialLead })); }
    box.appendChild(form);
  };

  var widgets = [];
  function mount(el) {
    if (!el || el.__cic) return;
    el.__cic = true;
    widgets.push(new Widget(el));
  }
  function scan(root) { (root || document).querySelectorAll('[data-cic-widget]').forEach(mount); }
  function start() {
    scan();
    // re-render when the site switches language (it sets <html lang>)
    new MutationObserver(function () { widgets.forEach(function (w) { if (!w.body.querySelector('.dlg')) w.render(); }); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    // Back/forward cache: a page restored by the browser's back button also starts at the club overview
    window.addEventListener('pageshow', function (ev) {
      if (!ev.persisted) return;
      currentClub = null;
      widgets.forEach(function (w) { w.picked = null; if (!w.body.querySelector('.dlg')) w.render(); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.CICWidgets = { mount: mount, scan: scan };
})();

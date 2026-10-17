/* DI 진단 — 공용 모듈: 서버 통신, 차트(SVG), 개인 결과 리포트 */
(function () {
  var C = window.DI_CONTENT;
  var CFG = window.DI_CONFIG || {};

  /* ───── 유틸 ───── */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v; // 신뢰된 정적 문자열에만 사용
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function indexBy(list, key) { var m = {}; list.forEach(function (x) { m[x[key]] = x; }); return m; }
  var DOM = indexBy(C.domains, 'id');
  var AUD = indexBy(C.audiences, 'id');
  var QS = indexBy(C.questions, 'id');
  var LEVELS = indexBy(C.levels, 'name');
  function fmtDate(iso) {
    var d = new Date(iso); if (isNaN(d)) return String(iso || '');
    function p(n) { return n < 10 ? '0' + n : n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function uid() {
    var a = new Uint8Array(10);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(sessionStorage.getItem(key) || 'null');
      if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  function levelClass(name) { var l = LEVELS[name]; return 'lv' + (l ? l.id : 3); }
  function levelOf(avg) {
    var lv = C.levels[0];
    C.levels.forEach(function (l) { if (avg >= l.min - 1e-9) lv = l; });
    return lv;
  }
  var KEYS = ['①', '②', '③', '④', '⑤'];
  var LVTAG = { '기초': 't-basic', '중급': 't-mid', '심화': 't-adv' };

  /* ───── 서버 통신 ─────
     SCRIPT_URL이 비어 있으면 미리보기용 모의 백엔드(DI_MOCK)를 씁니다. */
  var api = {
    mode: function () { return CFG.SCRIPT_URL ? 'live' : (window.DI_MOCK ? 'demo' : 'none'); },
    submit: function (payload) {
      if (!CFG.SCRIPT_URL) {
        if (window.DI_MOCK) return window.DI_MOCK.submit(payload);
        return Promise.reject(new Error('서버 주소(SCRIPT_URL)가 설정되지 않았습니다. config.js를 확인하세요.'));
      }
      // text/plain 으로 보내야 Apps Script가 CORS 사전요청 없이 받습니다.
      return fetchRetry(CFG.SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); });
    },
    check: function (a, c, t) {
      if (!CFG.SCRIPT_URL) return window.DI_MOCK ? window.DI_MOCK.check(a, c, t) : Promise.reject(new Error('서버 주소(SCRIPT_URL)가 설정되지 않았습니다.'));
      return fetchRetry(CFG.SCRIPT_URL + '?action=check&aud=' + encodeURIComponent(a) + '&cohort=' + encodeURIComponent(c) + '&sig=' + encodeURIComponent(t))
        .then(function (r) { return r.json(); });
    },
    link: function (key, a, c) {
      if (!CFG.SCRIPT_URL) return window.DI_MOCK ? window.DI_MOCK.link(key, a, c) : Promise.reject(new Error('서버 주소(SCRIPT_URL)가 설정되지 않았습니다.'));
      return fetchRetry(CFG.SCRIPT_URL + '?action=link&key=' + encodeURIComponent(key) + '&aud=' + encodeURIComponent(a) + '&cohort=' + encodeURIComponent(c))
        .then(function (r) { return r.json(); });
    },
    list: function (key) {
      if (!CFG.SCRIPT_URL) {
        if (window.DI_MOCK) return window.DI_MOCK.list(key);
        return Promise.reject(new Error('서버 주소(SCRIPT_URL)가 설정되지 않았습니다.'));
      }
      return fetchRetry(CFG.SCRIPT_URL + '?action=list&key=' + encodeURIComponent(key))
        .then(function (r) { return r.json(); });
    }
  };
  function fetchRetry(url, opt, tries) {
    tries = tries == null ? 2 : tries;
    return fetch(url, opt).then(function (r) {
      if (!r.ok) throw new Error('서버 응답 오류(' + r.status + ')');
      return r;
    }).catch(function (e) {
      if (tries <= 0) throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요. (' + e.message + ')');
      return new Promise(function (res) { setTimeout(res, 1200); }).then(function () { return fetchRetry(url, opt, tries - 1); });
    });
  }

  /* ───── 파일 저장 (아티팩트 미리보기에서는 downloads 기능 사용) ───── */
  function saveFile(name, data, mime) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    var viaClaude = window.claude && window.claude.use ? window.claude.use('downloads') : Promise.resolve(null);
    return viaClaude.then(function (dl) {
      if (dl) return dl.save({ filename: name, data: blob });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      return { status: 'saved' };
    });
  }
  var canPrint = !(window.claude && window.claude.use); // 아티팩트 안에서는 인쇄창이 열리지 않음

  /* ───── SVG 차트 ───── */
  var NS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, kids) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    (kids || []).forEach(function (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  /** 6영역 레이더 — series: [{label, color, values:{D1:0..5}, dash}] */
  function radar(series) {
    var W = 440, H = 356, cx = W / 2, cy = 170, R = 104, n = C.domains.length;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '영역별 진단 레이더 차트' });
    function pt(i, v) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [cx + Math.cos(a) * R * v / 5, cy + Math.sin(a) * R * v / 5];
    }
    for (var g = 1; g <= 5; g++) {
      var ring = [];
      for (var i = 0; i < n; i++) ring.push(pt(i, g).join(','));
      svg.appendChild(s('polygon', { points: ring.join(' '), fill: g % 2 ? 'var(--panel)' : 'none', stroke: 'var(--border)', 'stroke-width': 1 }));
      svg.appendChild(s('text', { x: cx + 3, y: cy - R * g / 5 - 2, 'font-size': 9.5 }, [String(g)]));
    }
    C.domains.forEach(function (d, i) {
      var e = pt(i, 5);
      svg.appendChild(s('line', { x1: cx, y1: cy, x2: e[0], y2: e[1], stroke: 'var(--border)' }));
      var lp = pt(i, 6.0);
      var anchor = Math.abs(lp[0] - cx) < 8 ? 'middle' : (lp[0] > cx ? 'start' : 'end');
      // 긴 영역명은 '·' 또는 공백에서 두 줄로 나눠 잘리지 않게
      var lines = [d.name];
      if (d.name.length > 7) {
        var cut = d.name.indexOf('·') > 0 ? d.name.indexOf('·') + 1 : d.name.indexOf(' ');
        if (cut > 0) lines = [d.name.slice(0, cut), d.name.slice(cut).trim()];
      }
      var top = Math.abs(lp[0] - cx) < 8 && lp[1] < cy;
      var y0 = lp[1] + 4 - (lines.length - 1) * (top ? 13 : 6.5);
      var t = s('text', { x: lp[0], y: y0, 'text-anchor': anchor, 'font-size': 11.5, 'font-weight': 700 });
      lines.forEach(function (ln, li) { var ts = s('tspan', { x: lp[0], dy: li ? 13 : 0 }); ts.textContent = ln; t.appendChild(ts); });
      svg.appendChild(t);
    });
    series.forEach(function (sr) {
      var pts = C.domains.map(function (d, i) { var v = sr.values[d.id]; return pt(i, v == null ? 0 : v).join(','); });
      svg.appendChild(s('polygon', { points: pts.join(' '), fill: sr.color, 'fill-opacity': .16, stroke: sr.color, 'stroke-width': 2.2, 'stroke-dasharray': sr.dash || '' }));
      C.domains.forEach(function (d, i) {
        var v = sr.values[d.id]; if (v == null) return;
        var p = pt(i, v);
        svg.appendChild(s('circle', { cx: p[0], cy: p[1], r: 3.4, fill: sr.color }));
      });
    });
    var lg = s('g', {});
    var x = 14;
    series.forEach(function (sr) {
      lg.appendChild(s('rect', { x: x, y: H - 16, width: 12, height: 4, rx: 2, fill: sr.color }));
      var t = s('text', { x: x + 17, y: H - 11, 'font-size': 11 }); t.textContent = sr.label; lg.appendChild(t);
      x += 17 + sr.label.length * 11 + 18;
    });
    svg.appendChild(lg);
    return svg;
  }
  /** 가로 막대 — items: [{label, value, max, color, note}] */
  function hbars(items, opts) {
    opts = opts || {};
    var W = 380, rowH = 26, lw = opts.labelWidth || 130, H = items.length * rowH + 8;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.label || '막대 차트' });
    items.forEach(function (it, i) {
      var y = 4 + i * rowH;
      var t = s('text', { x: lw - 8, y: y + 15, 'text-anchor': 'end', 'font-size': 11.5 }); t.textContent = it.label; svg.appendChild(t);
      var bw = W - lw - 52;
      svg.appendChild(s('rect', { x: lw, y: y + 5, width: bw, height: 12, rx: 6, fill: 'var(--panel)' }));
      var w = Math.max(0, Math.min(1, it.value / it.max)) * bw;
      svg.appendChild(s('rect', { x: lw, y: y + 5, width: Math.max(w, it.value > 0 ? 4 : 0), height: 12, rx: 6, fill: it.color || 'var(--teal)' }));
      var v = s('text', { x: W - 4, y: y + 15, 'text-anchor': 'end', 'font-size': 11.5, 'font-weight': 700 }); v.textContent = it.note; svg.appendChild(v);
    });
    return svg;
  }

  /* ───── 개인 결과 리포트 ─────
     rec = { profile, audience, phase, cohort, submittedAt, answers, result } */
  function renderReport(rec, opts) {
    opts = opts || {};
    var r = rec.result, aud = AUD[rec.audience] || AUD[r.audience];
    var k = r.knowledge, m = r.maturity;
    var root = el('div', { class: 'stack' });
    var p = rec.profile || {};

    root.appendChild(el('div', { class: 'card' }, [
      el('div', { class: 'row' }, [
        el('div', { class: 'stack', style: 'gap:4px' }, [
          el('h2', { text: '진단 결과 리포트' }),
          el('div', { class: 'muted small', text: [p.name, p.org, p.dept].filter(Boolean).join(' · ') }),
          el('div', { class: 'muted small', text: [aud ? aud.name : '', rec.phase ? rec.phase + ' 진단' : '', rec.cohort ? '회차 ' + rec.cohort : '', fmtDate(rec.submittedAt)].filter(Boolean).join(' · ') })
        ]),
        el('div', { class: 'spacer' }),
        canPrint && !opts.noPrint ? el('button', { class: 'btn ghost sm noprint', type: 'button', onclick: function () {
          root.querySelectorAll('details').forEach(function (d) { d.open = true; }); window.print();
        }, text: '인쇄 · PDF 저장' }) : null
      ])
    ]));

    var low = m.lowest.length >= C.domains.length ? '모든 영역이 같은 수준'
      : m.lowest.slice(0, 2).map(function (id) { return DOM[id].name; }).join(', ') + (m.lowest.length > 2 ? ' 외 ' + (m.lowest.length - 2) + '개' : '');
    var allTop = r.priorities[0].priority < 0.05; // 성숙도 거의 만점 + 오답 없음
    root.appendChild(el('div', { class: 'kpis' }, [
      el('div', { class: 'kpi' }, [
        el('span', { class: 'l', text: '지식 진단 점수 · Knowledge' }),
        el('span', { class: 'v' }, [String(k.score), el('small', { text: ' / 100' })]),
        el('span', { class: 'd' }, [el('span', { class: 'pill g' + k.grade, text: k.gradeName }), ' 정답 ' + k.correct + '/' + k.total])
      ]),
      el('div', { class: 'kpi' }, [
        el('span', { class: 'l', text: (r.maturityType === 'org' ? '조직 성숙도' : '개인 역량') + ' 평균 · Maturity' }),
        el('span', { class: 'v' }, [m.overall.toFixed(2), el('small', { text: ' / 5' })]),
        el('span', { class: 'd' }, [el('span', { class: 'pill ' + levelClass(m.levelName), text: m.levelName + ' 단계' })])
      ]),
      el('div', { class: 'kpi' }, [
        el('span', { class: 'l', text: '최우선 개선 영역 · Focus' }),
        el('span', { class: 'v', style: 'font-size:20px;padding-top:6px', text: allTop ? '현 수준 유지' : DOM[r.priorities[0].domain].name }),
        el('span', { class: 'd', text: allTop ? '모든 영역이 최고 수준입니다' : '가장 낮은 성숙도: ' + low })
      ])
    ]));

    root.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, ['종합 진단 ', el('span', { class: 'en', text: 'Summary' })]),
      el('p', { style: 'margin:0', text: summaryText(r, aud) })
    ]));

    // 영역별 차트 + 표
    var kv = {}, mv = {};
    C.domains.forEach(function (d) {
      mv[d.id] = m.byDomain[d.id].avg;
      var kd = k.byDomain[d.id];
      kv[d.id] = kd && kd.total ? kd.correct / kd.total * 5 : null;
    });
    var tbody = el('tbody');
    C.domains.forEach(function (d) {
      var md = m.byDomain[d.id], kd = k.byDomain[d.id];
      tbody.appendChild(el('tr', {}, [
        el('td', { text: d.name }),
        el('td', { class: 'num' }, [el('span', { class: 'mbar' }, [el('i', { style: 'width:' + (md.avg / 5 * 100) + '%' })]), md.avg.toFixed(2)]),
        el('td', {}, [el('span', { class: 'pill ' + levelClass(md.level), text: md.level })]),
        el('td', { class: 'num', text: kd && kd.total ? kd.correct + '/' + kd.total : '–' })
      ]));
    });
    root.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, ['영역별 진단 ', el('span', { class: 'en', text: 'By Domain' })]),
      el('div', { class: 'stack' }, [
        el('div', { class: 'chart', style: 'max-width:460px;width:100%;margin:0 auto' }, [radar([
          { label: (r.maturityType === 'org' ? '조직 성숙도' : '개인 역량') + '(1~5)', color: 'var(--teal)', values: mv },
          { label: '지식 정답률(5점 환산)', color: 'var(--amber)', values: kv, dash: '5 4' }
        ])]),
        el('div', { class: 'tbl-wrap' }, [el('table', {}, [
          el('thead', {}, [el('tr', {}, [el('th', { text: '영역' }), el('th', { class: 'num', text: '성숙도' }), el('th', { text: '단계' }), el('th', { class: 'num', text: '지식' })])]),
          tbody
        ])])
      ]),
      el('div', { class: 'muted small', text: '성숙도 5단계: ' + C.levels.map(function (l) { return l.name + '(' + l.min.toFixed(1) + '~)'; }).join(' → ') })
    ]));

    // 개선안
    var pri = el('div', { class: 'pri' });
    var SEV = { high: '높음', medium: '중간', low: '낮음' };
    r.priorities.slice(0, 3).forEach(function (pr) {
      var kn = pr.knowledge ? ' · 지식 ' + pr.knowledge.correct + '/' + pr.knowledge.total : '';
      pri.appendChild(el('div', { class: 'pri-card ' + pr.severity }, [
        el('h3', {}, [pr.rank + '순위 · ' + DOM[pr.domain].name, el('span', { class: 'sev ' + pr.severity, text: '우선순위 ' + SEV[pr.severity] })]),
        el('div', { class: 'muted small', text: '성숙도 ' + pr.maturity.toFixed(2) + ' (' + levelOf(pr.maturity).name + ')' + kn }),
        el('ul', {}, pr.actions.map(function (a) { return el('li', { text: a }); }))
      ]));
    });
    root.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, ['개선 우선순위와 실행안 ', el('span', { class: 'en', text: 'Action Plan' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: '우선순위 = 성숙도 격차 60% + 지식 오답률 40%로 계산했습니다. 상위 3개 영역부터 실행하세요.' }),
      pri
    ]));

    // 문항별 해설 (오답 먼저)
    var items = k.items.slice().sort(function (a, b) { return (a.correct ? 1 : 0) - (b.correct ? 1 : 0); });
    var wrong = items.filter(function (x) { return !x.correct; }).length;
    var rv = el('div', { class: 'review' });
    items.forEach(function (it) {
      var q = QS[it.id];
      rv.appendChild(el('div', { class: 'rv ' + (it.correct ? 'o' : 'x') }, [
        el('div', { class: 'q-head' }, [opts.showLevel ? el('span', { class: 'tag ' + LVTAG[it.level], text: it.level }) : null, el('span', { text: DOM[it.domain].name }), el('span', { text: it.id }), el('b', { style: 'color:var(--' + (it.correct ? 'green' : 'red') + ')', text: it.correct ? '정답' : '오답' })]),
        el('div', { class: 'stem', text: q.stem }),
        el('div', { class: 'ans' }, [
          el('span', { text: '내 답: ' + (it.chosen != null ? KEYS[it.chosen] + ' ' + q.options[it.chosen] : '무응답') }),
          it.correct ? null : el('span', { style: 'color:var(--green);font-weight:700', text: '정답: ' + KEYS[it.answer] + ' ' + q.options[it.answer] })
        ]),
        el('div', { class: 'exp', text: it.explanation }),
        el('div', {}, [el('span', { class: 'ref' }, [el('b', { text: 'Ref.' }), it.ref])])
      ]));
    });
    root.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, ['문항별 해설 ', el('span', { class: 'en', text: 'Answer Review' })]),
      el('details', { open: wrong > 0 ? true : null }, [el('summary', { text: '오답 ' + wrong + '문항 · 전체 ' + items.length + '문항 해설 보기' }), rv])
    ]));
    return root;
  }

  function summaryText(r, aud) {
    var k = r.knowledge, m = r.maturity;
    var who = r.maturityType === 'org' ? '소속 조직의 데이터 완전성 성숙도' : '데이터 완전성 개인 역량';
    var top = r.priorities.slice(0, 2).map(function (p) { return DOM[p.domain].name; }).join('·');
    var tail = r.priorities[0].priority < 0.05
      ? '전 영역이 고르게 최고 수준이므로 지금의 관리 방식을 유지하면서 사례 공유·후배 교육으로 확산하는 데 초점을 두세요.'
      : (r.priorities[0].priority < 0.3
        ? '전반적으로 양호하며, 상대적으로 낮은 ' + top + ' 영역을 다듬으면 다음 단계로 올라갈 수 있습니다.'
        : '성숙도 격차와 오답을 함께 보면 ' + top + ' 영역부터 보완하는 것이 효과적입니다.');
    return '지식 진단은 ' + k.score + '점(' + k.gradeName + ')으로 ' + k.gradeDesc + '입니다. ' +
      who + '는 평균 ' + m.overall.toFixed(2) + '점, ' + m.levelName + ' 단계로 "' + m.levelDesc.replace(/\.$/, '') + '" 상태입니다. ' + tail;
  }

  function footer() {
    return el('div', { class: 'foot' }, [
      el('div', {}, [el('span', { class: 'ref' }, [el('b', { text: 'Ref.' }), C.meta.references.slice(0, 4).join(' · ')])]),
      el('div', { text: '용어: ' + C.meta.terminology }),
      el('div', { text: 'ⓒ 2026 아이앤씨피(I&CP) · 무단 전재·복제 금지 · 문의 ' + C.meta.contact })
    ]);
  }

  window.DI = {
    C: C, CFG: CFG, el: el, DOM: DOM, AUD: AUD, QS: QS, KEYS: KEYS, LVTAG: LVTAG,
    fmtDate: fmtDate, uid: uid, store: store, levelOf: levelOf, levelClass: levelClass,
    api: api, saveFile: saveFile, canPrint: canPrint,
    radar: radar, hbars: hbars, renderReport: renderReport, summaryText: summaryText, footer: footer
  };
})();

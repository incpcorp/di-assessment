/* DI 진단 — 관리자 대시보드 */
(function () {
  var D = window.DI, C = D.C, el = D.el;
  var view = document.getElementById('view');
  var KEY_STORE = 'di-admin-key';
  var rows = [], filt = { cohort: '', audience: '', phase: '', q: '' };

  function render() {
    view.innerHTML = '';
    if (!rows.length && !D.store(KEY_STORE + '-ok')) { view.appendChild(vLogin()); view.appendChild(D.footer()); return; }
    view.appendChild(vDashboard());
    view.appendChild(D.footer());
  }

  /* ── 로그인 ── */
  function vLogin(err) {
    var msg = el('div', { class: 'alert err', hidden: !err, text: err || '' });
    var inp = el('input', { id: 'admin-key', type: 'password', autocomplete: 'off', placeholder: D.api.mode() === 'demo' ? '데모 키: demo' : 'Apps Script setup 실행 로그의 관리자 키', value: D.store(KEY_STORE) || '' });
    var btn = el('button', { class: 'btn', type: 'submit', text: '결과 불러오기' });
    var form = el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); load(inp.value.trim(), btn, msg); } }, [
      el('h2', {}, ['관리자 로그인 ', el('span', { class: 'en', text: 'Admin' })]),
      el('p', { text: '관리자 키를 입력하면 구글 시트에 저장된 진단 결과를 불러옵니다. 키는 이 브라우저 탭을 닫으면 지워집니다.' }),
      D.api.mode() === 'demo' ? el('div', { class: 'alert info', text: '미리보기(데모) 모드: 예시 응답 16건이 들어 있습니다. 키 demo 로 로그인하세요. 응시 화면에서 제출한 응답도 여기에 함께 표시됩니다.' }) : null,
      D.api.mode() === 'none' ? el('div', { class: 'alert err', text: 'config.js에 SCRIPT_URL이 없습니다. README의 배포 3단계를 먼저 완료하세요.' }) : null,
      el('div', { class: 'field' }, [el('label', { for: 'admin-key', text: '관리자 키' }), inp]),
      msg,
      el('div', { class: 'row' }, [el('div', { class: 'spacer' }), btn])
    ]);
    return form;
  }

  function load(key, btn, msg) {
    if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }
    D.api.list(key).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.error) || '불러오지 못했습니다.');
      D.store(KEY_STORE, key); D.store(KEY_STORE + '-ok', true);
      rows = (res.rows || []).filter(function (r) { return r.result; })
        .sort(function (a, b) { return String(b.submittedAt).localeCompare(String(a.submittedAt)); });
      render();
    }).catch(function (e) {
      D.store(KEY_STORE + '-ok', null);
      if (msg) { msg.textContent = e.message; msg.hidden = false; }
      if (btn) { btn.disabled = false; btn.textContent = '결과 불러오기'; }
      if (!msg) { view.innerHTML = ''; view.appendChild(vLogin(e.message)); }
    });
  }

  /* ── 집계 ── */
  function filtered() {
    var q = filt.q.trim().toLowerCase();
    return rows.filter(function (r) {
      if (filt.cohort && (r.cohort || '') !== filt.cohort) return false;
      if (filt.audience && r.audience !== filt.audience) return false;
      if (filt.phase && (r.phase || '') !== filt.phase) return false;
      if (q && [r.profile.name, r.profile.org, r.profile.dept].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function avg(arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null; }
  function agg(list) {
    var out = { n: list.length, score: avg(list.map(function (r) { return r.result.knowledge.score; })) };
    out.grades = {}; C.grades.forEach(function (g) { out.grades[g.id] = 0; });
    list.forEach(function (r) { out.grades[r.result.knowledge.grade]++; });
    out.mat = {}; out.matType = {};
    ['org', 'personal'].forEach(function (t) {
      var sub = list.filter(function (r) { return r.result.maturityType === t; });
      out.matType[t] = sub.length;
      out.mat[t] = {};
      C.domains.forEach(function (d) { out.mat[t][d.id] = avg(sub.map(function (r) { return r.result.maturity.byDomain[d.id].avg; })); });
      out.mat[t].overall = avg(sub.map(function (r) { return r.result.maturity.overall; }));
    });
    out.know = {};
    C.domains.forEach(function (d) {
      var c = 0, t = 0;
      list.forEach(function (r) { var k = r.result.knowledge.byDomain[d.id]; if (k) { c += k.correct; t += k.total; } });
      out.know[d.id] = t ? c / t : null;
    });
    out.focus = {};
    list.forEach(function (r) { var f = r.result.priorities[0].domain; out.focus[f] = (out.focus[f] || 0) + 1; });
    // 문항별
    var qs = {};
    list.forEach(function (r) {
      r.result.knowledge.items.forEach(function (it) {
        var s = qs[it.id] || (qs[it.id] = { id: it.id, n: 0, ok: 0, picks: {} });
        s.n++; if (it.correct) s.ok++; else if (it.chosen != null) s.picks[it.chosen] = (s.picks[it.chosen] || 0) + 1;
        s.answer = it.answer;
      });
    });
    out.items = Object.keys(qs).map(function (k) { var s = qs[k]; s.rate = s.ok / s.n; return s; })
      .sort(function (a, b) { return a.rate - b.rate || a.id.localeCompare(b.id); });
    return out;
  }
  function uniq(key) {
    var m = {}; rows.forEach(function (r) { var v = r[key] || ''; if (v) m[v] = 1; });
    return Object.keys(m).sort();
  }

  /* ── 대시보드 ── */
  function vDashboard() {
    var list = filtered(), A = agg(list);
    var box = el('div', { class: 'stack' });

    // 필터
    function sel(id, label, key, opts) {
      return el('div', { class: 'field' }, [el('label', { for: id, text: label }), el('select', { id: id, onchange: function (e) { filt[key] = e.target.value; render(); } },
        [el('option', { value: '', text: '전체' })].concat(opts.map(function (o) { return el('option', { value: o[0], text: o[1], selected: filt[key] === o[0] ? true : null }); })))]);
    }
    box.appendChild(el('div', { class: 'card stack' }, [
      el('div', { class: 'row' }, [
        el('h2', {}, ['진단 결과 대시보드 ', el('span', { class: 'en', text: 'Dashboard' })]),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { load(D.store(KEY_STORE)); }, text: '새로고침' }),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { D.store(KEY_STORE, null); D.store(KEY_STORE + '-ok', null); rows = []; render(); }, text: '로그아웃' })
      ]),
      el('div', { class: 'toolbar' }, [
        sel('fl-cohort', '회차', 'cohort', uniq('cohort').map(function (c) { return [c, c]; })),
        sel('fl-aud', '대상', 'audience', C.audiences.map(function (a) { return [a.id, a.name]; })),
        sel('fl-phase', '사전/사후', 'phase', [['사전', '사전'], ['사후', '사후']]),
        el('div', { class: 'field' }, [el('label', { for: 'fl-q', text: '이름·소속 검색' }), el('input', { id: 'fl-q', value: filt.q, placeholder: '검색어', onchange: function (e) { filt.q = e.target.value; render(); } })])
      ]),
      el('div', { class: 'row' }, [
        el('span', { class: 'small muted num', text: '전체 ' + rows.length + '건 중 ' + list.length + '건 표시' + (D.api.mode() === 'demo' ? ' · 데모 데이터' : '') }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn sm', type: 'button', disabled: !list.length, onclick: function () { exportXlsx(list, A); }, text: '엑셀 내보내기' }),
        el('button', { class: 'btn ghost sm', type: 'button', disabled: !list.length, onclick: function () { exportMd(list, A); }, text: 'SecondBrain 노트(.md)' })
      ])
    ]));

    if (!list.length) {
      box.appendChild(el('div', { class: 'card' }, [el('p', { class: 'muted', style: 'margin:0', text: rows.length ? '조건에 맞는 응답이 없습니다. 필터를 바꿔 보세요.' : '아직 제출된 응답이 없습니다. 아래 응시 링크를 교육생에게 보내면 제출 즉시 여기에 쌓입니다.' })]));
      box.appendChild(vLinks());
      return box;
    }

    // KPI
    var lvOrg = A.mat.org.overall != null ? D.levelOf(A.mat.org.overall) : null;
    var lvPer = A.mat.personal.overall != null ? D.levelOf(A.mat.personal.overall) : null;
    var topFocus = Object.keys(A.focus).sort(function (a, b) { return A.focus[b] - A.focus[a]; })[0];
    box.appendChild(el('div', { class: 'kpis' }, [
      kpi('응시자 · Respondents', String(A.n), '명', C.audiences.map(function (a) { var n = list.filter(function (r) { return r.audience === a.id; }).length; return n ? a.name + ' ' + n : ''; }).filter(Boolean).join(' · ')),
      kpi('평균 지식 점수 · Knowledge', A.score.toFixed(1), '/ 100', C.grades.map(function (g) { return g.name + ' ' + A.grades[g.id]; }).join(' · ')),
      kpi('평균 성숙도 · Maturity', lvOrg ? A.mat.org.overall.toFixed(2) : A.mat.personal.overall.toFixed(2), '/ 5',
        [lvOrg ? '조직 ' + lvOrg.name + ' 단계(' + A.matType.org + '명)' : '', lvPer ? '개인 ' + lvPer.name + ' 단계' + (lvOrg ? '(' + A.mat.personal.overall.toFixed(2) + ')' : '') + '(' + A.matType.personal + '명)' : ''].filter(Boolean).join(' · ')),
      kpi('가장 많은 1순위 개선 영역', D.DOM[topFocus].name, '', A.focus[topFocus] + '명이 1순위로 진단됨', true)
    ]));

    // 차트
    var series = [];
    if (A.matType.org) series.push({ label: '조직 성숙도', color: 'var(--teal)', values: A.mat.org });
    if (A.matType.personal) series.push({ label: '개인 역량', color: 'var(--navy)', values: A.mat.personal, dash: lvOrg ? '6 3' : '' });
    var kv = {}; C.domains.forEach(function (d) { kv[d.id] = A.know[d.id] == null ? null : A.know[d.id] * 5; });
    series.push({ label: '지식 정답률(5점 환산)', color: 'var(--amber)', values: kv, dash: '3 3' });
    box.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, ['영역별 평균 ', el('span', { class: 'en', text: 'Domain averages' })]),
      el('div', { class: 'two' }, [
        el('div', { class: 'chart' }, [D.radar(series)]),
        el('div', { class: 'stack' }, [
          el('b', { class: 'small', text: '영역별 지식 정답률' }),
          el('div', { class: 'chart' }, [D.hbars(C.domains.map(function (d) {
            var v = A.know[d.id];
            return { label: d.name, value: v == null ? 0 : v, max: 1, note: v == null ? '–' : Math.round(v * 100) + '%', color: v != null && v < 0.6 ? 'var(--red)' : (v != null && v < 0.75 ? 'var(--amber)' : 'var(--teal)') };
          }), { label: '영역별 지식 정답률' })]),
          el('b', { class: 'small', text: '성취 등급 분포' }),
          el('div', { class: 'chart' }, [D.hbars(C.grades.map(function (g) {
            return { label: g.name + '(' + g.id + ')', value: A.grades[g.id], max: A.n, note: A.grades[g.id] + '명', color: { A: 'var(--green)', B: 'var(--teal)', C: 'var(--amber)', D: 'var(--red)' }[g.id] };
          }), { label: '등급 분포', labelWidth: 90 })])
        ])
      ])
    ]));

    var pp = vPrePost(list);
    if (pp) box.appendChild(pp);
    box.appendChild(vItems(A));
    box.appendChild(vPeople(list));
    box.appendChild(vLinks());
    return box;
  }
  function kpi(l, v, unit, d, small) {
    return el('div', { class: 'kpi' }, [el('span', { class: 'l', text: l }), el('span', { class: 'v', style: small ? 'font-size:19px;padding-top:6px' : '' }, [v, unit ? el('small', { text: ' ' + unit }) : null]), el('span', { class: 'd', text: d })]);
  }

  /* 사전/사후 비교 (양성과정) */
  function vPrePost(list) {
    var pre = list.filter(function (r) { return r.phase === '사전'; }), post = list.filter(function (r) { return r.phase === '사후'; });
    if (!pre.length || !post.length) return null;
    var a = agg(pre), b = agg(post);
    var tb = el('tbody');
    tb.appendChild(trPP('지식 점수(100점)', a.score, b.score, 1));
    tb.appendChild(trPP('성숙도 평균(5점)', a.mat.org.overall, b.mat.org.overall, 2));
    C.domains.forEach(function (d) { tb.appendChild(trPP('· ' + d.name + ' 성숙도', a.mat.org[d.id], b.mat.org[d.id], 2)); });
    C.domains.forEach(function (d) { tb.appendChild(trPP('· ' + d.name + ' 정답률(%)', a.know[d.id] == null ? null : a.know[d.id] * 100, b.know[d.id] == null ? null : b.know[d.id] * 100, 0)); });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['교육 효과: 사전 vs 사후 ', el('span', { class: 'en', text: 'Pre/Post' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: '사전 ' + pre.length + '명 · 사후 ' + post.length + '명 (같은 필터 조건). 사람 단위 짝비교가 아닌 집단 평균 비교입니다.' }),
      el('div', { class: 'tbl-wrap' }, [el('table', {}, [el('thead', {}, [el('tr', {}, [el('th', { text: '항목' }), el('th', { class: 'num', text: '사전' }), el('th', { class: 'num', text: '사후' }), el('th', { class: 'num', text: '변화' })])]), tb])])
    ]);
  }
  function trPP(label, a, b, dp) {
    var diff = a != null && b != null ? b - a : null;
    return el('tr', {}, [el('td', { text: label }), el('td', { class: 'num', text: a == null ? '–' : a.toFixed(dp) }), el('td', { class: 'num', text: b == null ? '–' : b.toFixed(dp) }),
      el('td', { class: 'num', style: diff == null ? '' : 'font-weight:700;color:var(--' + (diff > 0 ? 'green' : diff < 0 ? 'red' : 'grey') + ')', text: diff == null ? '–' : (diff > 0 ? '+' : '') + diff.toFixed(dp) })]);
  }

  /* 문항별 정답률 */
  function vItems(A) {
    var tb = el('tbody');
    A.items.forEach(function (s) {
      var q = D.QS[s.id];
      var top = Object.keys(s.picks).sort(function (a, b) { return s.picks[b] - s.picks[a]; })[0];
      var flag = s.rate < 0.5 ? 'gD' : s.rate < 0.7 ? 'gC' : 'gB';
      tb.appendChild(el('tr', {}, [
        el('td', { class: 'num', text: s.id }),
        el('td', {}, [el('span', { class: 'tag ' + D.LVTAG[q.level], text: q.level })]),
        el('td', { text: D.DOM[q.domain].name }),
        el('td', { style: 'white-space:normal;min-width:260px', text: q.stem }),
        el('td', { class: 'num', text: String(s.n) }),
        el('td', { class: 'num' }, [el('span', { class: 'pill ' + flag, text: Math.round(s.rate * 100) + '%' })]),
        el('td', { style: 'white-space:normal;min-width:180px', text: top != null ? D.KEYS[top] + ' ' + q.options[top] + ' (' + s.picks[top] + '명)' : '–' })
      ]));
    });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['문항별 정답률 · 오답 분석 ', el('span', { class: 'en', text: 'Item analysis' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: '정답률이 낮은 순입니다. 50% 미만(빨강)은 교육 보강 1순위, 가장 많이 고른 오답은 오개념을 짚는 단서입니다.' }),
      el('div', { class: 'tbl-wrap', style: 'max-height:460px;overflow:auto' }, [el('table', {}, [
        el('thead', {}, [el('tr', {}, ['문항', '난이도', '영역', '문제', '응답', '정답률', '최다 오답'].map(function (h, i) { return el('th', { class: i === 4 || i === 5 ? 'num' : '', text: h }); }))]), tb])])
    ]);
  }

  /* 응시자 목록 */
  function vPeople(list) {
    var tb = el('tbody');
    list.forEach(function (r) {
      var res = r.result;
      tb.appendChild(el('tr', {}, [
        el('td', { class: 'num', text: D.fmtDate(r.submittedAt) }),
        el('td', { text: r.profile.name }),
        el('td', { text: r.profile.org }),
        el('td', { text: (D.AUD[r.audience] ? D.AUD[r.audience].name : r.audienceName) + (r.phase ? ' · ' + r.phase : '') }),
        el('td', { text: r.cohort || '' }),
        el('td', { class: 'num', text: res.knowledge.score.toFixed(1) }),
        el('td', {}, [el('span', { class: 'pill g' + res.knowledge.grade, text: res.knowledge.gradeName })]),
        el('td', { class: 'num', text: res.maturity.overall.toFixed(2) }),
        el('td', {}, [el('span', { class: 'pill ' + D.levelClass(res.maturity.levelName), text: res.maturity.levelName })]),
        el('td', { text: D.DOM[res.priorities[0].domain].name }),
        el('td', {}, [el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { openReport(r); }, text: '리포트' })])
      ]));
    });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['응시자별 결과 ', el('span', { class: 'en', text: 'Respondents' })]),
      el('div', { class: 'tbl-wrap', style: 'max-height:520px;overflow:auto' }, [el('table', {}, [
        el('thead', {}, [el('tr', {}, ['제출일시', '이름', '소속', '대상', '회차', '점수', '등급', '성숙도', '단계', '1순위 개선', ''].map(function (h, i) { return el('th', { class: [0, 5, 7].indexOf(i) >= 0 ? 'num' : '', text: h }); }))]), tb])])
    ]);
  }
  function openReport(r) {
    var close = function () { m.remove(); document.removeEventListener('keydown', esc); };
    var esc = function (e) { if (e.key === 'Escape') close(); };
    var m = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': r.profile.name + ' 결과 리포트', onclick: function (e) { if (e.target === m) close(); } }, [
      el('div', { class: 'modal-in' }, [
        el('div', { class: 'modal-bar' }, [el('button', { class: 'btn ghost sm', type: 'button', onclick: close, text: '닫기' })]),
        el('div', { class: 'wrap', style: 'padding-block:16px' }, [D.renderReport(r, { showLevel: true })])
      ])
    ]);
    document.addEventListener('keydown', esc);
    document.body.appendChild(m);
    m.querySelector('button').focus();
  }

  /* 응시 링크 만들기 */
  function vLinks() {
    var base = (D.CFG.SITE_URL || location.href.replace(/admin\.html.*$/, '').replace(/[?#].*$/, '')).replace(/\/?$/, '/');
    var audSel = el('select', { id: 'lk-aud' }, C.audiences.map(function (a) { return el('option', { value: a.id, text: a.name }); }));
    var coh = el('input', { id: 'lk-cohort', placeholder: '예: DTP-2026-02', maxlength: 40 });
    var out = el('div', { class: 'linkbox', text: '대상과 회차 코드를 정하고 [링크 만들기]를 누르세요.' });
    var note = el('span', { class: 'small muted' });
    var copyBtn = el('button', { class: 'btn ghost sm', type: 'button', disabled: true, text: '링크 복사' });
    var made = '';
    function reset() { made = ''; copyBtn.disabled = true; out.textContent = '대상과 회차 코드를 정하고 [링크 만들기]를 누르세요.'; note.textContent = ''; }
    audSel.addEventListener('change', reset); coh.addEventListener('input', reset);
    var mk = el('button', { class: 'btn sm', type: 'button', text: '링크 만들기', onclick: function () {
      var c = coh.value.trim();
      if (!c) { note.textContent = '회차 코드를 입력하세요. 회차별로 결과를 나눠 보고 1인 1회를 확인하는 기준입니다.'; coh.focus(); return; }
      mk.disabled = true; note.textContent = '만드는 중…';
      D.api.link(D.store(KEY_STORE), audSel.value, c).then(function (r) {
        mk.disabled = false;
        if (!r || !r.ok) { note.textContent = (r && r.error) || '링크를 만들지 못했습니다.'; return; }
        made = base + 'index.html?a=' + encodeURIComponent(r.a) + '&c=' + encodeURIComponent(r.c) + '&t=' + encodeURIComponent(r.t);
        out.textContent = made; copyBtn.disabled = false;
        note.textContent = D.AUD[r.a].name + ' 전용 링크입니다. 이 링크로는 다른 대상의 진단을 볼 수 없습니다.';
      }).catch(function (e) { mk.disabled = false; note.textContent = e.message; });
    } });
    copyBtn.addEventListener('click', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(made) : Promise.reject()).then(function () { note.textContent = '복사했습니다.'; })
        .catch(function () { var r = document.createRange(); r.selectNodeContents(out); var s = getSelection(); s.removeAllRanges(); s.addRange(r); note.textContent = '선택했습니다. Ctrl+C로 복사하세요.'; });
    });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['응시 링크 만들기 ', el('span', { class: 'en', text: 'Invitation link' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: '응시자는 이 링크로만 진단할 수 있습니다. 링크에는 서버만 아는 서명이 붙어 있어, 주소의 대상이나 회차를 바꾸면 응시가 막힙니다. 같은 회차·대상에서는 이름+소속 기준 1인 1회만 제출됩니다.' }),
      el('div', { class: 'toolbar' }, [el('div', { class: 'field' }, [el('label', { for: 'lk-aud', text: '대상' }), audSel]), el('div', { class: 'field' }, [el('label', { for: 'lk-cohort', text: '회차 코드' }), coh]), mk]),
      out,
      el('div', { class: 'row' }, [note, el('div', { class: 'spacer' }), copyBtn])
    ]);
  }

  /* ── 내보내기 ── */
  function stamp() { var d = new Date(); function p(n) { return (n < 10 ? '0' : '') + n; } return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()); }
  function tag() { return [filt.cohort, filt.audience && D.AUD[filt.audience].name, filt.phase].filter(Boolean).join('_'); }

  function sheets(list, A) {
    var people = list.map(function (r) {
      var res = r.result, o = {
        '제출ID': r.id, '제출일시': D.fmtDate(r.submittedAt), '회차코드': r.cohort || '', '대상': D.AUD[r.audience] ? D.AUD[r.audience].name : r.audienceName, '사전/사후': r.phase || '',
        '이름': r.profile.name, '소속': r.profile.org, '부서': r.profile.dept, '직무': r.profile.job, '경력': r.profile.career, '이메일': r.profile.email,
        '지식점수': res.knowledge.score, '정답수': res.knowledge.correct, '문항수': res.knowledge.total, '성취등급': res.knowledge.gradeName,
        '진단유형': res.maturityType === 'org' ? '조직 성숙도' : '개인 역량', '성숙도평균': res.maturity.overall, '성숙도단계': res.maturity.levelName
      };
      C.domains.forEach(function (d) { o[d.id + ' ' + d.name] = res.maturity.byDomain[d.id].avg; });
      o['1순위 개선영역'] = D.DOM[res.priorities[0].domain].name;
      o['2순위 개선영역'] = D.DOM[res.priorities[1].domain].name;
      o['3순위 개선영역'] = D.DOM[res.priorities[2].domain].name;
      o['소요시간(분)'] = r.durationSec ? Math.round(r.durationSec / 6) / 10 : '';
      return o;
    });
    var summary = [
      { '항목': '내보낸 날짜', '값': D.fmtDate(new Date().toISOString()) },
      { '항목': '필터', '값': tag() || '전체' },
      { '항목': '응시자 수', '값': A.n },
      { '항목': '평균 지식 점수', '값': Math.round(A.score * 10) / 10 }
    ];
    C.grades.forEach(function (g) { summary.push({ '항목': '등급 ' + g.name + '(' + g.id + ')', '값': A.grades[g.id] }); });
    if (A.matType.org) summary.push({ '항목': '조직 성숙도 평균', '값': +A.mat.org.overall.toFixed(2) });
    if (A.matType.personal) summary.push({ '항목': '개인 역량 평균', '값': +A.mat.personal.overall.toFixed(2) });
    var domains = C.domains.map(function (d) {
      return { '영역': d.name, '조직 성숙도 평균': A.mat.org[d.id] == null ? '' : +A.mat.org[d.id].toFixed(2), '개인 역량 평균': A.mat.personal[d.id] == null ? '' : +A.mat.personal[d.id].toFixed(2), '지식 정답률(%)': A.know[d.id] == null ? '' : Math.round(A.know[d.id] * 1000) / 10, '1순위로 진단된 인원': A.focus[d.id] || 0 };
    });
    var items = A.items.map(function (s) {
      var q = D.QS[s.id], top = Object.keys(s.picks).sort(function (a, b) { return s.picks[b] - s.picks[a]; })[0];
      return { '문항': s.id, '난이도': q.level, '영역': D.DOM[q.domain].name, '문제': q.stem, '응답수': s.n, '정답수': s.ok, '정답률(%)': Math.round(s.rate * 1000) / 10, '정답': D.KEYS[s.answer] + ' ' + q.options[s.answer], '최다 오답': top != null ? D.KEYS[top] + ' ' + q.options[top] + ' (' + s.picks[top] + ')' : '' };
    });
    var detail = [];
    list.forEach(function (r) {
      r.result.knowledge.items.forEach(function (it) {
        detail.push({ '제출ID': r.id, '이름': r.profile.name, '문항': it.id, '선택': it.chosen != null ? it.chosen + 1 : '', '정답': it.answer + 1, '정오': it.correct ? 'O' : 'X' });
      });
    });
    return [['요약', summary], ['응시자', people], ['영역별', domains], ['문항분석', items], ['응답상세', detail]];
  }
  function exportXlsx(list, A) {
    var data = sheets(list, A);
    var name = 'DI진단결과_' + (tag() ? tag() + '_' : '') + stamp();
    if (window.XLSX) {
      var wb = XLSX.utils.book_new();
      data.forEach(function (s) {
        var ws = XLSX.utils.json_to_sheet(s[1]);
        var cols = Object.keys(s[1][0] || {}).map(function (k) { var w = k.length * 2 + 2; s[1].forEach(function (r) { w = Math.max(w, Math.min(60, String(r[k] == null ? '' : r[k]).length * 1.6)); }); return { wch: Math.round(w) }; });
        ws['!cols'] = cols;
        XLSX.utils.book_append_sheet(wb, ws, s[0]);
      });
      var buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      D.saveFile(name + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })).catch(function (e) { if (e && e.code !== 'declined') alertBox('엑셀 저장 실패: ' + (e.message || e.code)); });
    } else {
      // 엑셀 라이브러리를 못 불러오면 엑셀에서 열리는 CSV(UTF-8 BOM)로 대체
      var people = data[1][1], keys = Object.keys(people[0]);
      var csv = '﻿' + [keys.join(',')].concat(people.map(function (r) { return keys.map(function (k) { return '"' + String(r[k] == null ? '' : r[k]).replace(/"/g, '""') + '"'; }).join(','); })).join('\r\n');
      D.saveFile(name + '.csv', csv, 'text/csv');
    }
  }
  function exportMd(list, A) {
    var site = (D.CFG.SITE_URL || '').replace(/\/?$/, '/');
    var today = new Date().toISOString().slice(0, 10);
    var L = [];
    L.push('---');
    L.push('type: output');
    L.push('aliases: [DI 진단 결과 ' + (tag() || '전체') + ']');
    L.push('tags: [데이터완전성, DI진단, 교육효과]');
    L.push('source: "DI 진단 관리자 대시보드 내보내기 · 원본은 구글 시트 「DI 진단 응답」"');
    L.push('updated: ' + today);
    L.push('---');
    L.push('# DI 진단 결과 요약 — ' + (tag() || '전체') + ' (' + today + ')');
    L.push('');
    if (site !== '/') L.push('응시 화면: ' + site + 'index.html · 대시보드: ' + site + 'admin.html');
    L.push('');
    L.push('## 한눈에 보기');
    L.push('- 응시자 ' + A.n + '명 · 평균 지식 점수 ' + A.score.toFixed(1) + '점');
    L.push('- 등급: ' + C.grades.map(function (g) { return g.name + ' ' + A.grades[g.id]; }).join(' / '));
    if (A.matType.org) L.push('- 조직 성숙도 평균 ' + A.mat.org.overall.toFixed(2) + ' (' + D.levelOf(A.mat.org.overall).name + ' 단계, ' + A.matType.org + '명)');
    if (A.matType.personal) L.push('- 개인 역량 평균 ' + A.mat.personal.overall.toFixed(2) + ' (' + D.levelOf(A.mat.personal.overall).name + ' 단계, ' + A.matType.personal + '명)');
    L.push('');
    L.push('## 영역별');
    L.push('| 영역 | 조직 성숙도 | 개인 역량 | 지식 정답률 | 1순위 인원 |');
    L.push('|---|---:|---:|---:|---:|');
    C.domains.forEach(function (d) {
      L.push('| ' + d.name + ' | ' + (A.mat.org[d.id] == null ? '–' : A.mat.org[d.id].toFixed(2)) + ' | ' + (A.mat.personal[d.id] == null ? '–' : A.mat.personal[d.id].toFixed(2)) + ' | ' + (A.know[d.id] == null ? '–' : Math.round(A.know[d.id] * 100) + '%') + ' | ' + (A.focus[d.id] || 0) + ' |');
    });
    L.push('');
    L.push('## 보강이 필요한 문항 (정답률 하위 5)');
    A.items.slice(0, 5).forEach(function (s) {
      var q = D.QS[s.id];
      L.push('- **' + s.id + '** (' + q.level + ' · ' + D.DOM[q.domain].name + ') 정답률 ' + Math.round(s.rate * 100) + '% — ' + q.stem);
    });
    L.push('');
    L.push('## 다음 교육에 반영할 점');
    var order = C.domains.slice().sort(function (a, b) { return (A.focus[b.id] || 0) - (A.focus[a.id] || 0); }).slice(0, 3);
    order.forEach(function (d) { L.push('- [ ] ' + d.name + ': ' + C.recommendations.knowledge[d.id]); });
    L.push('');
    L.push('> 개인정보(이름·이메일)는 이 노트에 넣지 않았습니다. 원본은 구글 시트 「응답」 탭에 있습니다.');
    L.push('');
    L.push('Up: [DI 진단 도구](../DI%20%EC%A7%84%EB%8B%A8%20%EB%8F%84%EA%B5%AC.md)');
    D.saveFile('DI진단요약_' + (tag() ? tag() + '_' : '') + today + '.md', L.join('\n'), 'text/markdown');
  }
  function alertBox(t) { var a = el('div', { class: 'alert err', text: t }); view.prepend(a); setTimeout(function () { a.remove(); }, 6000); }

  // 저장된 키가 있으면 자동으로 불러오기
  var saved = D.store(KEY_STORE);
  if (saved && D.store(KEY_STORE + '-ok')) { view.appendChild(el('div', { class: 'card muted', text: '불러오는 중…' })); load(saved); }
  else render();
})();

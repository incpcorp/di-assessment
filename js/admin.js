/* DI 진단·평가 — 관리자 대시보드 (평가 종류별로 나눠 봄) */
(function () {
  var D = window.DI, C = D.C, el = D.el;
  var view = document.getElementById('view');
  var KEY_STORE = 'di-admin-key';
  var rows = [], filt = { bank: '', cohort: '', audience: '', phase: '', q: '' };

  function render() {
    view.innerHTML = '';
    if (!rows.length && !D.store(KEY_STORE + '-ok')) { view.appendChild(vLogin()); view.appendChild(D.footer()); return; }
    view.appendChild(vDashboard());
    view.appendChild(D.footer(rows.length ? curBank() : null));
  }

  /* ── 로그인 ── */
  function vLogin(err) {
    var msg = el('div', { class: 'alert err', hidden: !err, text: err || '' });
    var inp = el('input', { id: 'admin-key', type: 'password', autocomplete: 'off', placeholder: D.api.mode() === 'demo' ? '데모 키: demo' : 'Apps Script setup 실행 로그의 관리자 키', value: D.store(KEY_STORE) || '' });
    var btn = el('button', { class: 'btn', type: 'submit', text: '결과 불러오기' });
    var form = el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); load(inp.value.trim(), btn, msg); } }, [
      el('h2', {}, ['관리자 로그인 ', el('span', { class: 'en', text: 'Admin' })]),
      el('p', { text: '관리자 키를 입력하면 구글 시트에 저장된 진단·평가 결과를 불러옵니다. 키는 이 브라우저 탭을 닫으면 지워집니다.' }),
      D.api.mode() === 'demo' ? el('div', { class: 'alert info', text: '미리보기(데모) 모드: 예시 응답이 평가 종류별로 들어 있습니다. 키 demo 로 로그인하세요. 응시 화면에서 제출한 응답도 여기에 함께 표시됩니다.' }) : null,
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
  function bankOf(r) { return r.bank || (D.AUD[r.audience] ? D.AUD[r.audience].bank : 'gmp'); }
  function curBank() {
    if (filt.bank) return filt.bank;
    for (var i = 0; i < C.banks.length; i++) if (rows.some(function (r) { return bankOf(r) === C.banks[i].id; })) return C.banks[i].id;
    return C.banks[0].id;
  }
  function filtered() {
    var q = filt.q.trim().toLowerCase(), bk = curBank();
    return rows.filter(function (r) {
      if (bankOf(r) !== bk) return false;
      if (filt.cohort && (r.cohort || '') !== filt.cohort) return false;
      if (filt.audience && r.audience !== filt.audience) return false;
      if (filt.phase && (r.phase || '') !== filt.phase) return false;
      if (q && [r.profile.name, r.profile.org, r.profile.dept].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function avg(arr) { arr = arr.filter(function (v) { return v != null; }); return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null; }
  function agg(list, bankId) {
    var doms = D.bankDomains(bankId);
    var kl = list.filter(function (r) { return r.result.knowledge; });
    var out = { n: list.length, doms: doms, kn: kl.length, score: avg(kl.map(function (r) { return r.result.knowledge.score; })) };
    out.grades = {}; C.grades.forEach(function (g) { out.grades[g.id] = 0; });
    kl.forEach(function (r) { out.grades[r.result.knowledge.grade]++; });
    out.types = [];
    list.forEach(function (r) { var t = r.result.maturityType; if (t && out.types.indexOf(t) < 0) out.types.push(t); });
    out.types.sort(function (a, b) { return ['org', 'glp', 'personal'].indexOf(a) - ['org', 'glp', 'personal'].indexOf(b); });
    out.mat = {}; out.matType = {};
    out.types.forEach(function (t) {
      var sub = list.filter(function (r) { return r.result.maturityType === t && r.result.maturity; });
      out.matType[t] = sub.length;
      out.mat[t] = {};
      doms.forEach(function (d) { out.mat[t][d.id] = avg(sub.map(function (r) { var x = r.result.maturity.byDomain[d.id]; return x ? x.avg : null; })); });
      out.mat[t].overall = avg(sub.map(function (r) { return r.result.maturity.overall; }));
    });
    out.know = {};
    doms.forEach(function (d) {
      var c = 0, t = 0;
      kl.forEach(function (r) { var k = r.result.knowledge.byDomain[d.id]; if (k) { c += k.correct; t += k.total; } });
      out.know[d.id] = t ? c / t : null;
    });
    out.focus = {};
    list.forEach(function (r) { var f = r.result.priorities[0].domain; out.focus[f] = (out.focus[f] || 0) + 1; });
    var qs = {};
    kl.forEach(function (r) {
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
    var m = {}, bk = curBank(); rows.forEach(function (r) { var v = r[key] || ''; if (v && bankOf(r) === bk) m[v] = 1; });
    return Object.keys(m).sort();
  }
  function isCourse(bk) { return D.BANKS[bk].kind === 'course'; }
  function pct(v) { return v == null ? '–' : Math.round(v * 100) + '%'; }
  function rateColor(v) { return v != null && v < 0.6 ? 'var(--red)' : (v != null && v < 0.75 ? 'var(--amber)' : 'var(--teal)'); }

  /* ── 대시보드 ── */
  function vDashboard() {
    var bk = curBank(), bank = D.BANKS[bk], list = filtered(), A = agg(list, bk);
    var auds = C.audiences.filter(function (a) { return a.bank === bk; });
    var hasPhase = auds.some(function (a) { return a.prepost; });
    var box = el('div', { class: 'stack' });

    function sel(id, label, key, opts) {
      return el('div', { class: 'field' }, [el('label', { for: id, text: label }), el('select', { id: id, onchange: function (e) { filt[key] = e.target.value; render(); } },
        [el('option', { value: '', text: '전체' })].concat(opts.map(function (o) { return el('option', { value: o[0], text: o[1], selected: filt[key] === o[0] ? true : null }); })))]);
    }
    var tabs = el('div', { class: 'row', role: 'tablist', 'aria-label': '평가 종류', style: 'flex-wrap:wrap;gap:6px' }, C.banks.map(function (b) {
      var n = rows.filter(function (r) { return bankOf(r) === b.id; }).length;
      return el('button', { class: 'btn sm' + (b.id === bk ? '' : ' ghost'), type: 'button', role: 'tab', 'aria-selected': b.id === bk ? 'true' : 'false', onclick: function () {
        filt = { bank: b.id, cohort: '', audience: '', phase: '', q: '' }; render();
      }, text: (b.short || b.title) + ' (' + n + ')' });
    }));
    box.appendChild(el('div', { class: 'card stack' }, [
      el('div', { class: 'row' }, [
        el('h2', {}, ['결과 대시보드 ', el('span', { class: 'en', text: 'Dashboard' })]),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { load(D.store(KEY_STORE)); }, text: '새로고침' }),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { D.store(KEY_STORE, null); D.store(KEY_STORE + '-ok', null); rows = []; render(); }, text: '로그아웃' })
      ]),
      tabs,
      bank.course ? el('div', { class: 'small muted', text: bank.course + ' · 시트 「' + bank.sheet + '」' }) : el('div', { class: 'small muted', text: '시트 「' + bank.sheet + '」' }),
      el('div', { class: 'toolbar' }, [
        sel('fl-cohort', '회차', 'cohort', uniq('cohort').map(function (c) { return [c, c]; })),
        auds.length > 1 ? sel('fl-aud', '대상', 'audience', auds.map(function (a) { return [a.id, a.name]; })) : null,
        hasPhase ? sel('fl-phase', '사전/사후', 'phase', [['사전', '사전'], ['사후', '사후']]) : null,
        el('div', { class: 'field' }, [el('label', { for: 'fl-q', text: '이름·소속 검색' }), el('input', { id: 'fl-q', value: filt.q, placeholder: '검색어', onchange: function (e) { filt.q = e.target.value; render(); } })])
      ]),
      el('div', { class: 'row' }, [
        el('span', { class: 'small muted num', text: bank.title + ' ' + rows.filter(function (r) { return bankOf(r) === bk; }).length + '건 중 ' + list.length + '건 표시' + (D.api.mode() === 'demo' ? ' · 데모 데이터' : '') }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn sm', type: 'button', disabled: !list.length, onclick: function () { exportXlsx(list, A, bk); }, text: '엑셀 내보내기' }),
        el('button', { class: 'btn ghost sm', type: 'button', disabled: !list.length, onclick: function () { exportMd(list, A, bk); }, text: 'SecondBrain 노트(.md)' })
      ])
    ]));

    if (!list.length) {
      box.appendChild(el('div', { class: 'card' }, [el('p', { class: 'muted', style: 'margin:0', text: rows.length ? '이 평가 종류·조건에 맞는 응답이 없습니다.' : '아직 제출된 응답이 없습니다. 아래 응시 링크를 보내면 제출 즉시 여기에 쌓입니다.' })]));
      box.appendChild(vLinks(bk));
      return box;
    }

    // KPI
    var topFocus = Object.keys(A.focus).sort(function (a, b) { return A.focus[b] - A.focus[a]; })[0];
    var k = [kpi('응시자 · Respondents', String(A.n), '명', auds.map(function (a) { var n = list.filter(function (r) { return r.audience === a.id; }).length; return n ? a.name + ' ' + n : ''; }).filter(Boolean).join(' · '))];
    if (A.kn) k.push(kpi((isCourse(bk) ? '평균 평가 점수' : '평균 지식 점수') + ' · Knowledge', A.score.toFixed(1), '/ 100', C.grades.map(function (g) { return g.name + ' ' + A.grades[g.id]; }).join(' · ')));
    if (A.types.length) {
      var t0 = A.types[0];
      k.push(kpi('평균 성숙도 · Maturity', A.mat[t0].overall.toFixed(2), '/ 5', A.types.map(function (t) {
        return D.matLabel(t) + ' ' + D.levelLabel(D.levelOf(A.mat[t].overall).name) + (t !== t0 ? '(' + A.mat[t].overall.toFixed(2) + ')' : '') + ' · ' + A.matType[t] + '명';
      }).join(' · ')));
    }
    k.push(kpi(isCourse(bk) ? '가장 많이 보강할 장' : '가장 많은 1순위 개선 영역', D.DOM[topFocus].name, '', A.focus[topFocus] + '명이 1순위', true));
    box.appendChild(el('div', { class: 'kpis' }, k));

    // 차트
    var series = [], colors = ['var(--teal)', 'var(--navy)'];
    A.types.forEach(function (t, i) { series.push({ label: D.matLabel(t), color: colors[i % 2], values: A.mat[t], dash: i ? '6 3' : '' }); });
    if (A.kn) { var kv = {}; A.doms.forEach(function (d) { kv[d.id] = A.know[d.id] == null ? null : A.know[d.id] * 5; }); series.push({ label: '정답률(5점 환산)', color: 'var(--amber)', values: kv, dash: series.length ? '3 3' : '' }); }
    var right = el('div', { class: 'stack' });
    if (A.kn) {
      right.appendChild(el('b', { class: 'small', text: isCourse(bk) ? '장별 정답률' : '영역별 지식 정답률' }));
      right.appendChild(el('div', { class: 'chart' }, [D.hbars(A.doms.map(function (d) {
        var v = A.know[d.id];
        return { label: d.name, value: v == null ? 0 : v, max: 1, note: pct(v), color: rateColor(v) };
      }), { label: '영역별 정답률', labelWidth: isCourse(bk) ? 150 : undefined })]));
      right.appendChild(el('b', { class: 'small', text: '성취 등급 분포' }));
      right.appendChild(el('div', { class: 'chart' }, [D.hbars(C.grades.map(function (g) {
        return { label: g.name + '(' + g.id + ')', value: A.grades[g.id], max: A.kn, note: A.grades[g.id] + '명', color: { A: 'var(--green)', B: 'var(--teal)', C: 'var(--amber)', D: 'var(--red)' }[g.id] };
      }), { label: '등급 분포', labelWidth: 90 })]));
    } else {
      right.appendChild(el('b', { class: 'small', text: '영역별 평균 단계' }));
      right.appendChild(el('div', { class: 'chart' }, [D.hbars(A.doms.map(function (d) {
        var v = A.mat[A.types[0]][d.id];
        return { label: d.name, value: v == null ? 0 : v, max: 5, note: v == null ? '–' : v.toFixed(2) + ' ' + D.levelOf(v).name, color: v != null && v < 2.6 ? 'var(--red)' : (v != null && v < 3.4 ? 'var(--amber)' : 'var(--teal)') };
      }), { label: '영역별 평균 단계', labelWidth: 150 })]));
    }
    box.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, [isCourse(bk) ? '장별 결과 ' : '영역별 평균 ', el('span', { class: 'en', text: 'Domain averages' })]),
      el('div', { class: 'two' }, [el('div', { class: 'chart' }, [D.radar(series, A.doms)]), right])
    ]));

    var pp = vPrePost(list, bk);
    if (pp) box.appendChild(pp);
    if (A.items.length) box.appendChild(vItems(A, bk));
    if (A.types.indexOf('glp') >= 0) box.appendChild(vMatItems(list, 'glp'));
    box.appendChild(vPeople(list, A));
    box.appendChild(vLinks(bk));
    return box;
  }
  function kpi(l, v, unit, d, small) {
    return el('div', { class: 'kpi' }, [el('span', { class: 'l', text: l }), el('span', { class: 'v', style: small ? 'font-size:19px;padding-top:6px' : '' }, [v, unit ? el('small', { text: ' ' + unit }) : null]), el('span', { class: 'd', text: d })]);
  }

  /* 사전/사후 비교 (양성과정) */
  function vPrePost(list, bk) {
    var pre = list.filter(function (r) { return r.phase === '사전'; }), post = list.filter(function (r) { return r.phase === '사후'; });
    if (!pre.length || !post.length) return null;
    var a = agg(pre, bk), b = agg(post, bk);
    var tb = el('tbody');
    if (a.kn && b.kn) tb.appendChild(trPP('지식 점수(100점)', a.score, b.score, 1));
    a.types.forEach(function (t) {
      if (!b.mat[t]) return;
      tb.appendChild(trPP(D.matLabel(t) + ' 평균(5점)', a.mat[t].overall, b.mat[t].overall, 2));
      a.doms.forEach(function (d) { tb.appendChild(trPP('· ' + d.name + ' 성숙도', a.mat[t][d.id], b.mat[t][d.id], 2)); });
    });
    if (a.kn && b.kn) a.doms.forEach(function (d) { tb.appendChild(trPP('· ' + d.name + ' 정답률(%)', a.know[d.id] == null ? null : a.know[d.id] * 100, b.know[d.id] == null ? null : b.know[d.id] * 100, 0)); });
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
  function vItems(A, bk) {
    var course = isCourse(bk), tb = el('tbody');
    A.items.forEach(function (s) {
      var q = D.QS[s.id];
      var top = Object.keys(s.picks).sort(function (a, b) { return s.picks[b] - s.picks[a]; })[0];
      var flag = s.rate < 0.5 ? 'gD' : s.rate < 0.7 ? 'gC' : 'gB';
      tb.appendChild(el('tr', {}, [
        el('td', { class: 'num', text: s.id + (q.core ? ' ★' : '') }),
        course ? el('td', { class: 'num', text: q.slides || '' }) : el('td', {}, [el('span', { class: 'tag ' + D.LVTAG[q.level], text: q.level })]),
        el('td', { text: D.DOM[q.domain].name }),
        el('td', { style: 'white-space:normal;min-width:260px', text: q.stem }),
        el('td', { class: 'num', text: String(s.n) }),
        el('td', { class: 'num' }, [el('span', { class: 'pill ' + flag, text: Math.round(s.rate * 100) + '%' })]),
        el('td', { style: 'white-space:normal;min-width:180px', text: top != null ? D.KEYS[top] + ' ' + q.options[top] + ' (' + s.picks[top] + '명)' : '–' })
      ]));
    });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['문항별 정답률 · 오답 분석 ', el('span', { class: 'en', text: 'Item analysis' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: course
        ? '정답률이 낮은 순입니다. ★는 핵심 문항(5문항 평가에 포함)입니다. 60% 미만인 문항은 해당 교안 장표의 설명을 보강하세요. 가장 많이 고른 오답이 수강생이 헷갈린 지점입니다.'
        : '정답률이 낮은 순입니다. 50% 미만(빨강)은 교육 보강 1순위, 가장 많이 고른 오답은 오개념을 짚는 단서입니다.' }),
      el('div', { class: 'tbl-wrap', style: 'max-height:460px;overflow:auto' }, [el('table', {}, [
        el('thead', {}, [el('tr', {}, ['문항', course ? '교안' : '난이도', course ? '장' : '영역', '문제', '응답', '정답률', '최다 오답'].map(function (h, i) { return el('th', { class: i === 4 || i === 5 ? 'num' : '', text: h }); }))]), tb])])
    ]);
  }

  /* GLP 진단: 문항별 단계 분포 */
  function vMatItems(list, type) {
    var items = C.maturityItems[type], tb = el('tbody');
    var sub = list.filter(function (r) { return r.result.maturityType === type && r.maturityAnswers; });
    items.forEach(function (it) {
      var cnt = [0, 0, 0, 0, 0, 0], vals = [];
      sub.forEach(function (r) { var v = r.maturityAnswers[it.id]; if (v) { cnt[v]++; vals.push(v); } });
      var m = avg(vals);
      tb.appendChild(el('tr', {}, [
        el('td', { class: 'num', text: it.id }),
        el('td', { text: D.DOM[it.domain].name }),
        el('td', { style: 'white-space:normal;min-width:260px', text: it.text }),
        el('td', { class: 'num', text: m == null ? '–' : m.toFixed(2) }),
        el('td', { class: 'num', text: [1, 2, 3, 4, 5].map(function (l) { return 'L' + l + ' ' + cnt[l]; }).join(' · ') })
      ]));
    });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['문항별 단계 분포 ', el('span', { class: 'en', text: 'Scenario items' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: '응답자가 고른 대응이 어느 단계에 해당하는지 셉니다. L1~L2가 많은 문항은 그 실무 상황에 대한 절차·교육 보완이 먼저 필요합니다.' }),
      el('div', { class: 'tbl-wrap', style: 'max-height:460px;overflow:auto' }, [el('table', {}, [
        el('thead', {}, [el('tr', {}, ['문항', '영역', '상황', '평균', '단계 분포'].map(function (h, i) { return el('th', { class: i === 3 ? 'num' : '', text: h }); }))]), tb])])
    ]);
  }

  /* 응시자 목록 */
  function vPeople(list, A) {
    var tb = el('tbody'), hk = A.kn > 0, hm = A.types.length > 0;
    list.forEach(function (r) {
      var res = r.result;
      tb.appendChild(el('tr', {}, [
        el('td', { class: 'num', text: D.fmtDate(r.submittedAt) }),
        el('td', { text: r.profile.name }),
        el('td', { text: r.profile.org }),
        el('td', { text: (D.AUD[r.audience] ? D.AUD[r.audience].name : r.audienceName) + (r.phase ? ' · ' + r.phase : '') }),
        el('td', { text: r.cohort || '' }),
        hk ? el('td', { class: 'num', text: res.knowledge ? res.knowledge.score.toFixed(1) : '–' }) : null,
        hk ? el('td', {}, res.knowledge ? [el('span', { class: 'pill g' + res.knowledge.grade, text: res.knowledge.gradeName })] : []) : null,
        hm ? el('td', { class: 'num', text: res.maturity ? res.maturity.overall.toFixed(2) : '–' }) : null,
        hm ? el('td', {}, res.maturity ? [el('span', { class: 'pill ' + D.levelClass(res.maturity.levelName), text: D.levelLabel(res.maturity.levelName) })] : []) : null,
        el('td', { text: D.DOM[res.priorities[0].domain].name }),
        el('td', {}, [el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { openReport(r); }, text: '리포트' })])
      ]));
    });
    var head = ['제출일시', '이름', '소속', '대상', '회차'].concat(hk ? ['점수', '등급'] : []).concat(hm ? ['성숙도', '단계'] : []).concat(['1순위 개선', '']);
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['응시자별 결과 ', el('span', { class: 'en', text: 'Respondents' })]),
      el('div', { class: 'tbl-wrap', style: 'max-height:520px;overflow:auto' }, [el('table', {}, [
        el('thead', {}, [el('tr', {}, head.map(function (h) { return el('th', { class: ['제출일시', '점수', '성숙도'].indexOf(h) >= 0 ? 'num' : '', text: h }); }))]), tb])])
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
  function vLinks(bk) {
    var base = (D.CFG.SITE_URL || location.href.replace(/admin\.html.*$/, '').replace(/[?#].*$/, '')).replace(/\/?$/, '/');
    var audSel = el('select', { id: 'lk-aud' }, C.banks.map(function (b) {
      return el('optgroup', { label: b.title }, C.audiences.filter(function (a) { return a.bank === b.id; }).map(function (a) {
        return el('option', { value: a.id, text: a.name });
      }));
    }));
    var first = C.audiences.filter(function (a) { return a.bank === bk; })[0];
    if (first) audSel.value = first.id;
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
        note.textContent = D.AUD[r.a].name + ' 전용 링크입니다. 이 링크로는 다른 평가·진단을 볼 수 없습니다.';
      }).catch(function (e) { mk.disabled = false; note.textContent = e.message; });
    } });
    copyBtn.addEventListener('click', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(made) : Promise.reject()).then(function () { note.textContent = '복사했습니다.'; })
        .catch(function () { var r = document.createRange(); r.selectNodeContents(out); var s = getSelection(); s.removeAllRanges(); s.addRange(r); note.textContent = '선택했습니다. Ctrl+C로 복사하세요.'; });
    });
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['응시 링크 만들기 ', el('span', { class: 'en', text: 'Invitation link' })]),
      el('p', { class: 'muted small', style: 'margin:0', text: '응시자는 이 링크로만 응시할 수 있습니다. 링크에는 서버만 아는 서명이 붙어 있어, 주소의 대상이나 회차를 바꾸면 응시가 막힙니다. 같은 회차·대상에서는 이름+소속 기준 1인 1회만 제출됩니다.' }),
      el('div', { class: 'toolbar' }, [el('div', { class: 'field' }, [el('label', { for: 'lk-aud', text: '대상' }), audSel]), el('div', { class: 'field' }, [el('label', { for: 'lk-cohort', text: '회차 코드' }), coh]), mk]),
      out,
      el('div', { class: 'row' }, [note, el('div', { class: 'spacer' }), copyBtn])
    ]);
  }

  /* ── 내보내기 ── */
  function stamp() { var d = new Date(); function p(n) { return (n < 10 ? '0' : '') + n; } return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()); }
  function tag() { return [filt.cohort, filt.audience && D.AUD[filt.audience].name, filt.phase].filter(Boolean).join('_'); }

  function sheets(list, A, bk) {
    var course = isCourse(bk), hk = A.kn > 0, hm = A.types.length > 0;
    var people = list.map(function (r) {
      var res = r.result, o = {
        '제출ID': r.id, '제출일시': D.fmtDate(r.submittedAt), '회차코드': r.cohort || '', '대상': D.AUD[r.audience] ? D.AUD[r.audience].name : r.audienceName, '사전/사후': r.phase || '',
        '이름': r.profile.name, '소속': r.profile.org, '부서': r.profile.dept, '직무': r.profile.job, '경력': r.profile.career, '이메일': r.profile.email
      };
      if (hk) { o['점수'] = res.knowledge ? res.knowledge.score : ''; o['정답수'] = res.knowledge ? res.knowledge.correct : ''; o['문항수'] = res.knowledge ? res.knowledge.total : ''; o['성취등급'] = res.knowledge ? res.knowledge.gradeName : ''; }
      if (hm) { o['진단유형'] = res.maturityType ? D.matLabel(res.maturityType) : ''; o['성숙도평균'] = res.maturity ? res.maturity.overall : ''; o['성숙도단계'] = res.maturity ? D.levelLabel(res.maturity.levelName) : ''; }
      A.doms.forEach(function (d) {
        if (res.maturity) o[d.id + ' ' + d.name] = res.maturity.byDomain[d.id] ? res.maturity.byDomain[d.id].avg : '';
        else { var k = res.knowledge && res.knowledge.byDomain[d.id]; o[d.id + ' ' + d.name + ' 정답률(%)'] = k && k.total ? Math.round(k.correct / k.total * 100) : ''; }
      });
      [0, 1, 2].forEach(function (i) { o[(i + 1) + '순위 ' + (course ? '보강 장' : '개선영역')] = res.priorities[i] ? D.DOM[res.priorities[i].domain].name : ''; });
      o['소요시간(분)'] = r.durationSec ? Math.round(r.durationSec / 6) / 10 : '';
      return o;
    });
    var summary = [
      { '항목': '평가 종류', '값': D.BANKS[bk].title },
      { '항목': '내보낸 날짜', '값': D.fmtDate(new Date().toISOString()) },
      { '항목': '필터', '값': tag() || '전체' },
      { '항목': '응시자 수', '값': A.n }
    ];
    if (hk) {
      summary.push({ '항목': '평균 점수', '값': Math.round(A.score * 10) / 10 });
      C.grades.forEach(function (g) { summary.push({ '항목': '등급 ' + g.name + '(' + g.id + ')', '값': A.grades[g.id] }); });
    }
    A.types.forEach(function (t) { summary.push({ '항목': D.matLabel(t) + ' 평균', '값': +A.mat[t].overall.toFixed(2) }, { '항목': D.matLabel(t) + ' 단계', '값': D.levelLabel(D.levelOf(A.mat[t].overall).name) }); });
    var domains = A.doms.map(function (d) {
      var o = { '영역': d.id + ' ' + d.name };
      if (course) o['교안 슬라이드'] = d.slides || '';
      A.types.forEach(function (t) { o[D.matLabel(t) + ' 평균'] = A.mat[t][d.id] == null ? '' : +A.mat[t][d.id].toFixed(2); });
      if (hk) o['정답률(%)'] = A.know[d.id] == null ? '' : Math.round(A.know[d.id] * 1000) / 10;
      o['1순위로 진단된 인원'] = A.focus[d.id] || 0;
      return o;
    });
    var out = [['요약', summary], ['응시자', people], [course ? '장별' : '영역별', domains]];
    // 편별 핵심 단어(yt-di5 5칸 · yt-adv8 8칸): 응시자가 적은 그대로, 이 평가의 응시자 모두(칸이 없으면 빈칸). 채점은 비공개 도구로 따로 한다.
    var KW_N = { 'yt-di5': 5, 'yt-adv8': 8 }[bk] || 0;
    var kwRows = !KW_N ? [] : list.map(function (r) {
      var kw = r.answers && r.answers.KW && typeof r.answers.KW === 'object' ? r.answers.KW : {};
      var o = { '제출ID': r.id, '제출일시': D.fmtDate(r.submittedAt), '회차코드': r.cohort || '', '이름': r.profile.name, '소속': r.profile.org };
      for (var i = 1; i <= KW_N; i++) o[i + '편'] = kw['K' + i] == null ? '' : String(kw['K' + i]);
      return o;
    });
    if (kwRows.length) out.push(['핵심단어', kwRows]);
    if (hk) {
      out.push(['문항분석', A.items.map(function (s) {
        var q = D.QS[s.id], top = Object.keys(s.picks).sort(function (a, b) { return s.picks[b] - s.picks[a]; })[0];
        var o = { '문항': s.id };
        if (course) { o['핵심'] = q.core ? '★' : ''; o['교안'] = q.slides || ''; } else o['난이도'] = q.level;
        o['영역'] = D.DOM[q.domain].name; o['문제'] = q.stem; o['응답수'] = s.n; o['정답수'] = s.ok; o['정답률(%)'] = Math.round(s.rate * 1000) / 10;
        o['정답'] = D.KEYS[s.answer] + ' ' + q.options[s.answer];
        o['최다 오답'] = top != null ? D.KEYS[top] + ' ' + q.options[top] + ' (' + s.picks[top] + ')' : '';
        if (course) o['판정'] = s.rate < 0.6 ? '강의 보완' : (s.rate < 0.75 ? '관찰' : '양호');
        return o;
      })]);
      var detail = [];
      list.forEach(function (r) {
        if (r.result.knowledge) r.result.knowledge.items.forEach(function (it) {
          detail.push({ '제출ID': r.id, '이름': r.profile.name, '문항': it.id, '선택': it.chosen != null ? it.chosen + 1 : '', '정답': it.answer + 1, '정오': it.correct ? 'O' : 'X' });
        });
      });
      out.push(['응답상세', detail]);
    }
    if (hm) {
      var mdet = [];
      list.forEach(function (r) {
        var t = r.result.maturityType; if (!t || !r.maturityAnswers) return;
        C.maturityItems[t].forEach(function (it) {
          var v = r.maturityAnswers[it.id], o = { '제출ID': r.id, '이름': r.profile.name, '문항': it.id, '영역': D.DOM[it.domain].name, '응답 단계': v == null ? '' : v };
          if (it.choices) { var c = it.choices.filter(function (x) { return x[0] === v; })[0]; o['고른 대응'] = c ? c[1] : ''; }
          mdet.push(o);
        });
      });
      if (mdet.length) out.push(['성숙도응답', mdet]);
    }
    return out;
  }
  function fileBase(bk) { return isCourse(bk) ? '교육후평가결과' : (bk === 'glp' ? 'GLP진단결과' : 'DI진단결과'); }
  function exportXlsx(list, A, bk) {
    var data = sheets(list, A, bk);
    var name = fileBase(bk) + '_' + (tag() ? tag() + '_' : '') + stamp();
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
      var people = data[1][1], keys = Object.keys(people[0]);
      var csv = '﻿' + [keys.join(',')].concat(people.map(function (r) { return keys.map(function (k) { return '"' + String(r[k] == null ? '' : r[k]).replace(/"/g, '""') + '"'; }).join(','); })).join('\r\n');
      D.saveFile(name + '.csv', csv, 'text/csv');
    }
  }
  function exportMd(list, A, bk) {
    var site = (D.CFG.SITE_URL || '').replace(/\/?$/, '/'), bank = D.BANKS[bk], course = isCourse(bk);
    var today = new Date().toISOString().slice(0, 10), title = bank.title + ' 결과 ' + (tag() || '전체');
    var L = [];
    L.push('---');
    L.push('type: output');
    L.push('aliases: [' + title + ']');
    L.push('tags: [데이터완전성, ' + (course ? '교육후평가' : 'DI진단') + ', 교육효과]');
    L.push('source: "DI 진단 관리자 대시보드 내보내기 · 원본은 구글 시트 「' + bank.sheet + '」 탭"');
    L.push('updated: ' + today);
    L.push('---');
    L.push('# ' + title + ' (' + today + ')');
    L.push('');
    if (bank.course) L.push('과정: ' + bank.course);
    if (site !== '/') L.push('응시 화면: ' + site + 'index.html · 대시보드: ' + site + 'admin.html');
    L.push('');
    L.push('## 한눈에 보기');
    L.push('- 응시자 ' + A.n + '명' + (A.kn ? ' · 평균 점수 ' + A.score.toFixed(1) + '점' : ''));
    if (A.kn) L.push('- 등급: ' + C.grades.map(function (g) { return g.name + ' ' + A.grades[g.id]; }).join(' / '));
    A.types.forEach(function (t) { L.push('- ' + D.matLabel(t) + ' 평균 ' + A.mat[t].overall.toFixed(2) + ' (' + D.levelLabel(D.levelOf(A.mat[t].overall).name) + ' 단계, ' + A.matType[t] + '명)'); });
    L.push('');
    L.push(course ? '## 장별' : '## 영역별');
    var hdr = [course ? '장' : '영역'].concat(course ? ['교안'] : []).concat(A.types.map(D.matLabel)).concat(A.kn ? ['정답률'] : []).concat(['1순위 인원']);
    L.push('| ' + hdr.join(' | ') + ' |');
    L.push('|' + hdr.map(function (h, i) { return i === 0 || (course && i === 1) ? '---' : '---:'; }).join('|') + '|');
    A.doms.forEach(function (d) {
      var c = [d.name].concat(course ? [d.slides || ''] : []).concat(A.types.map(function (t) { return A.mat[t][d.id] == null ? '–' : A.mat[t][d.id].toFixed(2); })).concat(A.kn ? [pct(A.know[d.id])] : []).concat([String(A.focus[d.id] || 0)]);
      L.push('| ' + c.join(' | ') + ' |');
    });
    L.push('');
    if (A.items.length) {
      L.push('## 보강이 필요한 문항 (정답률 하위 5)');
      A.items.slice(0, 5).forEach(function (s) {
        var q = D.QS[s.id];
        L.push('- **' + s.id + '** (' + (course ? '교안 ' + (q.slides || '') : q.level) + ' · ' + D.DOM[q.domain].name + ') 정답률 ' + Math.round(s.rate * 100) + '% — ' + q.stem);
      });
      L.push('');
    }
    L.push(course ? '## 강의 보완 체크' : '## 다음 교육·개선에 반영할 점');
    var order = A.doms.slice().sort(function (a, b) { return (A.focus[b.id] || 0) - (A.focus[a.id] || 0); }).slice(0, 3);
    order.forEach(function (d) {
      var t = A.types[0], v = t ? A.mat[t][d.id] : null, rec;
      if (t && v != null && C.recommendations[t] && C.recommendations[t][d.id]) rec = C.recommendations[t][d.id][v < 2.6 ? 0 : (v < 3.4 ? 1 : 2)];
      else rec = C.recommendations.knowledge[d.id];
      L.push('- [ ] ' + d.name + ': ' + rec);
    });
    L.push('');
    L.push('> 개인정보(이름·이메일)는 이 노트에 넣지 않았습니다. 원본은 구글 시트 「' + bank.sheet + '」 탭에 있습니다.');
    L.push('');
    L.push('Up: [DI 진단 도구](../DI%20%EC%A7%84%EB%8B%A8%20%EB%8F%84%EA%B5%AC.md)');
    D.saveFile(fileBase(bk) + '요약_' + (tag() ? tag() + '_' : '') + today + '.md', L.join('\n'), 'text/markdown');
  }
  function alertBox(t) { var a = el('div', { class: 'alert err', text: t }); view.prepend(a); setTimeout(function () { a.remove(); }, 6000); }

  // 저장된 키가 있으면 자동으로 불러오기
  var saved = D.store(KEY_STORE);
  if (saved && D.store(KEY_STORE + '-ok')) { view.appendChild(el('div', { class: 'card muted', text: '불러오는 중…' })); load(saved); }
  else render();
})();

/* DI 진단 — 응시 화면 */
(function () {
  var D = window.DI, C = D.C, el = D.el;
  var view = document.getElementById('view');
  var stepsEl = document.getElementById('steps');
  var SAVE_KEY = 'di-exam-v1';

  var JOBS = ['학생', 'QA(품질보증)', 'QC(품질관리)', '생산', '엔지니어링·설비', 'IT·CSV', 'RA(인허가)', '연구개발', '기타'];
  // GLP 시험기관(GLP 진단·KIT 교육 후 평가)용 — OECD GLP 역할 표기
  var GLP_JOBS = ['운영책임자(경영진)', '시험책임자', '주시험자(다기관 시험)',
    '시험담당자 — 일반독성', '시험담당자 — 임상병리·분석', '시험담당자 — 병리', '시험담당자 — 유전독성·기타 분야',
    '실험동물 관리·사육', '신뢰성보증부서(QAU)', '자료보관책임자(아카이브)', 'IT·컴퓨터화 시스템 관리',
    '시설·장비 관리', '시험계획서·보고서·문서 관리', '시험 의뢰자(스폰서)', '학생·연수생', '기타'];
  function isGlpBank(id) { return id === 'glp' || id === 'kit-b90' || id === 'kit-val90'; }
  function jobsFor() { return isGlpBank(aud().bank) ? GLP_JOBS : JOBS; }
  var CAREERS = ['학생', '1년 미만', '1~3년', '3~5년', '5~10년', '10년 이상'];
  // 교육 후 평가와 따로 받는 칸(점수에 들어가지 않음). 정답 단어는 공개 파일에 두지 않는다.
  var KEYWORD_SETS = {
    'yt-di5': {
      guide: '각 편 마지막 화면에 나온 「이 편의 핵심 단어」를 1편부터 5편까지 순서대로 적어 주세요. 10문항 점수와는 따로 봅니다.',
      items: [['K1', '1편'], ['K2', '2편'], ['K3', '3편'], ['K4', '4편'], ['K5', '5편']]
    },
    'yt-adv8': {
      guide: '각 편 마지막 화면에 나온 「이 편의 핵심 단어」를 심화 1편부터 8편까지 순서대로 적어 주세요. 16문항 점수와는 따로 봅니다.',
      items: [['K1', '심화 1편'], ['K2', '심화 2편'], ['K3', '심화 3편'], ['K4', '심화 4편'], ['K5', '심화 5편'], ['K6', '심화 6편'], ['K7', '심화 7편'], ['K8', '심화 8편']]
    }
  };
  var KW_MAX = 30;

  function params() {
    var out = {};
    try { new URLSearchParams(location.search).forEach(function (v, k) { out[k] = v; }); } catch (e) {}
    return out;
  }
  var P = params();

  function fresh() {
    return {
      step: 'start', audience: P.a, cohort: String(P.c || '').slice(0, 40), token: P.t || '', phase: '',
      profile: { name: '', org: '', dept: '', job: '', career: '', email: '' }, consent: false,
      answers: {}, maturity: {}, qi: 0, startedAt: null, submissionId: D.uid(), result: null
    };
  }
  var st = D.store(SAVE_KEY);
  // 주소에 링크 정보가 없으면(새로고침 등) 진행 중이던 응시의 링크를 이어 씀
  if (!P.t && st && !st.result && st.token) P = { a: st.audience, c: st.cohort, t: st.token };
  // 제출을 마쳤거나 다른 응시 링크로 들어오면 새로 시작
  // (교육장 공용 PC에서 이전 응시자의 결과·개인정보가 다음 사람에게 보이지 않도록)
  if (!st || st.result || st.step === 'result' || st.token !== (P.t || '')) {
    st = fresh();
    D.store(SAVE_KEY, null);
  }
  function save() { D.store(SAVE_KEY, st); }
  function go(step) { st.step = step; save(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function aud() { return D.AUD[st.audience]; }
  function mItems() { return aud().maturity ? C.maturityItems[aud().maturity] : []; }
  function bank() { return D.BANKS[aud().bank]; }
  function isCourse() { return bank().kind === 'course'; }
  function hasQuiz() { return aud().questions.length > 0; }
  function hasMat() { return !!aud().maturity; }
  function kwSet() { return KEYWORD_SETS[aud().bank] || null; }
  function kwVals() { var v = st.answers.KW; return v && typeof v === 'object' ? v : {}; }
  function kwMiss() { var s = kwSet(), v = kwVals(); return s ? s.items.filter(function (it) { return !String(v[it[0]] || '').trim(); }) : []; }
  // 대상에 따라 단계가 달라짐: 교육 후 평가=지식만, GLP 진단=성숙도만
  function flow() {
    var f = ['start', 'info'];
    if (kwSet()) f.push('keywords');
    if (hasQuiz()) f.push('quiz');
    if (hasMat()) f.push('maturity');
    return f.concat(['review', 'result']);
  }
  function nextOf(step) { var f = flow(); return f[f.indexOf(step) + 1]; }
  function prevOf(step) { var f = flow(); return f[Math.max(0, f.indexOf(step) - 1)]; }
  function quizName() { return isCourse() ? '교육 후 평가' : '지식 진단'; }
  function matName() { return D.matLabel(aud().maturity) + ' 진단'; }
  function noun() { return isCourse() ? '평가' : '진단'; }

  // 응시 링크 확인 상태: 'checking' | 'ok' | 'none'(링크 없음) | 'bad'(변조·만료)
  var gate = { state: 'checking', error: '' };
  function verify() {
    if (!P.a || !P.c || !P.t) { gate = { state: 'none', error: '' }; render(); return; }
    gate = { state: 'checking', error: '' }; render();
    D.api.check(P.a, P.c, P.t).then(function (r) {
      if (r && r.ok && D.AUD[r.audience]) {
        if (st.token !== P.t) { st = fresh(); }
        st.audience = r.audience; st.cohort = r.cohort; st.token = P.t; save();
        gate = { state: 'ok', error: '' };
      } else gate = { state: 'bad', error: (r && r.error) || '응시 링크를 확인하지 못했습니다.' };
      render();
    }).catch(function (e) { gate = { state: 'bad', error: e.message }; render(); });
  }

  function renderHeader() {
    var h = document.getElementById('hd-title'), sub = document.getElementById('hd-sub');
    if (!h || gate.state !== 'ok' || !st.audience) return;
    var b = bank();
    h.textContent = b.title;
    if (sub) sub.textContent = b.kind === 'course' ? (b.course || '') + ' — 교육 내용을 잘 이해했는지 확인하는 평가입니다. 제출하면 점수와 다시 볼 교안 장표를 바로 보여 줍니다.'
      : (hasQuiz() ? '지식 진단과 성숙도 진단을 마치면 점수, 성숙도 단계, 우선 개선할 영역과 실행안을 바로 받아볼 수 있습니다.' : '실무 상황별로 우리 기관의 실제 방식을 고르면 5단계 성숙도와 우선 개선할 영역, 실행안을 바로 받아볼 수 있습니다.');
  }
  function renderSteps() {
    renderHeader();
    stepsEl.innerHTML = '';
    stepsEl.hidden = gate.state !== 'ok';
    if (gate.state !== 'ok') return;
    var names = { start: noun() + ' 안내', info: '응시자 정보', keywords: '핵심 단어', quiz: quizName(), maturity: D.matLabel(aud().maturity), review: '제출', result: '결과' };
    var f = flow(), idx = f.indexOf(st.step);
    f.forEach(function (s, i) {
      stepsEl.appendChild(el('span', { class: i === idx ? 'on' : (i < idx ? 'done' : ''), text: (i + 1) + '. ' + names[s] }));
    });
  }

  function render() {
    renderSteps();
    view.innerHTML = '';
    var fn = gate.state !== 'ok' ? vGate : ({ start: vStart, info: vInfo, keywords: vKeywords, quiz: vQuiz, maturity: vMaturity, review: vReview, result: vResult }[st.step] || vStart);
    view.appendChild(fn());
    view.appendChild(D.footer(gate.state === 'ok' && st.audience ? aud().bank : null));
  }

  /* ── 0. 응시 링크 확인 ── */
  function vGate() {
    if (gate.state === 'checking') return el('div', { class: 'card muted', text: '응시 링크를 확인하는 중입니다…' });
    var box = el('div', { class: 'stack' });
    box.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, [gate.state === 'bad' ? '응시 링크를 확인할 수 없습니다 ' : '응시 링크로 접속해 주세요 ', el('span', { class: 'en', text: 'Invitation link required' })]),
      gate.state === 'bad' ? el('div', { class: 'alert err', text: gate.error }) : null,
      el('p', { style: 'margin:0', text: '이 진단·평가는 대상과 교육 회차마다 전용 링크로만 응시할 수 있습니다. 교육 담당자에게 받은 링크를 주소 그대로 열어 주세요.' }),
      el('p', { class: 'small muted', style: 'margin:0', text: '문의 ' + C.meta.contact })
    ]));
    if (D.api.mode() === 'demo' && window.DI_MOCK) {
      box.appendChild(el('div', { class: 'card stack' }, [
        el('div', { class: 'alert info', text: '미리보기(데모) 모드입니다. 실제 배포본에는 이 상자가 없고, 관리자가 만든 링크로만 들어옵니다. 아래에서 데모 링크로 열어 볼 수 있습니다.' }),
        el('div', { class: 'aud-grid' }, C.audiences.map(function (a) {
          return el('button', { class: 'aud', type: 'button', onclick: function () {
            P = { a: a.id, c: 'DEMO-01', t: window.DI_MOCK.sign(a.id, 'DEMO-01') }; verify();
          } }, [el('b', { text: a.name }), el('span', { class: 'meta', text: D.BANKS[a.bank].title + ' · 데모 링크' })]);
        })),
        el('button', { class: 'btn ghost sm', type: 'button', style: 'justify-self:start', onclick: function () {
          P = { a: 'incumbent', c: 'DEMO-01', t: 'forged-token' }; verify();
        }, text: '변조된 링크로 열어 보기' })
      ]));
    }
    return box;
  }

  /* ── 1. 진단 안내 (대상은 링크로 고정) ── */
  function vStart() {
    var a = aud();
    var box = el('div', { class: 'stack' });
    if (D.api.mode() === 'demo') box.appendChild(el('div', { class: 'alert info', text: '미리보기(데모) 모드입니다. 제출한 응답은 이 브라우저에만 저장되며 구글 시트로 전송되지 않습니다.' }));
    box.appendChild(el('div', { class: 'card stack' }, [
      el('h2', {}, [a.name + (isCourse() ? ' ' : ' 진단 '), el('span', { class: 'en', text: 'Your assessment' })]),
      bank().course ? el('div', { class: 'small muted', text: bank().course }) : null,
      el('p', { style: 'margin:0', text: a.desc }),
      el('div', { class: 'tbl-wrap' }, [el('table', {}, [el('tbody', {}, [
        el('tr', {}, [el('td', { text: '응시 대상' }), el('td', {}, [el('b', { text: a.name }), el('span', { class: 'small muted', text: '  (응시 링크로 지정됨)' })])]),
        el('tr', {}, [el('td', { text: '회차' }), el('td', { class: 'num', text: st.cohort })]),
        kwSet() ? el('tr', {}, [el('td', { text: '편별 핵심 단어' }), el('td', { text: kwSet().items.length + '칸 (각 편 마지막 화면의 단어 입력 · 평가 점수에 들어가지 않음)' })]) : null,
        hasQuiz() ? el('tr', {}, [el('td', { text: quizName() }), el('td', { text: a.questions.length + '문항 (4지 선다' + (isCourse() ? ' · 실무 판단형' : '') + ')' })]) : null,
        hasMat() ? el('tr', {}, [el('td', { text: matName() }), el('td', { text: mItems().length + '문항 (6영역 × 3' + (mItems()[0].choices ? ' · 실무 시나리오 선택형' : '') + ')' })]) : null,
        el('tr', {}, [el('td', { text: '예상 시간' }), el('td', { text: '약 ' + a.minutes + '분' + (a.prepost ? ' · 교육 전후 사전/사후 각 1회' : ' · 1회 응시') })])
      ])])]),
      el('p', { class: 'small muted', style: 'margin:0', text: '같은 회차에서는 1인 1회만 제출할 수 있습니다. 중간에 창을 닫아도 같은 브라우저에서 다시 열면 이어서 풀 수 있습니다.' }),
      el('div', { class: 'row' }, [el('div', { class: 'spacer' }), el('button', { class: 'btn', type: 'button', onclick: function () { go('info'); }, text: '시작: 응시자 정보 입력' })])
    ]));
    return box;
  }

  /* ── 2. 응시자 정보 ── */
  function field(id, label, req, input) {
    return el('div', { class: 'field' }, [el('label', { for: id }, [label, req ? el('span', { class: 'req', text: ' *' }) : null]), input]);
  }
  function txt(id, key, ph, max) {
    return el('input', { id: id, value: st.profile[key] || '', maxlength: max || 60, placeholder: ph || '', autocomplete: 'off', oninput: function (e) { st.profile[key] = e.target.value; save(); } });
  }
  function sel(id, key, opts) {
    var s = el('select', { id: id, onchange: function (e) { st.profile[key] = e.target.value; save(); } }, [el('option', { value: '', text: '선택' })].concat(opts.map(function (o) { return el('option', { value: o, text: o, selected: st.profile[key] === o ? true : null }); })));
    return s;
  }
  function vInfo() {
    var a = aud();
    var errBox = el('div', { class: 'alert err', hidden: true });
    var kids = [
      el('h2', {}, ['응시자 정보 ', el('span', { class: 'en', text: 'About you' })]),
      el('p', { text: a.name + (isCourse() ? ' — 교육 내용 확인용입니다.' : ' 대상 진단입니다.') + ' 결과 리포트와 교육 효과 분석에 쓰입니다.' }),
      el('div', { class: 'form-grid' }, [
        field('f-name', '이름', true, txt('f-name', 'name', '홍길동', 40)),
        field('f-org', a.maturity === 'org' ? '소속 회사' : (isGlpBank(a.bank) ? '소속 기관' : ((a.bank === 'gmp' || a.bank === 'yt-di5' || a.bank === 'yt-adv8') ? '소속(학교·회사)' : '소속 회사')), true, txt('f-org', 'org', a.maturity === 'org' ? '예: ㈜○○제약' : (isGlpBank(a.bank) ? '예: 국가독성과학연구소' : ((a.bank === 'gmp' || a.bank === 'yt-di5' || a.bank === 'yt-adv8') ? '예: ○○대학교 생명공학과' : '예: ㈜○○제약')), 80)),
        field('f-dept', a.maturity === 'personal' ? '학과·부서' : '부서', false, txt('f-dept', 'dept', '', 60)),
        field('f-job', isGlpBank(aud().bank) ? '직무(GLP 역할)' : '직무', false, sel('f-job', 'job', jobsFor())),
        field('f-career', '경력', false, sel('f-career', 'career', CAREERS)),
        field('f-email', '이메일(선택)', false, txt('f-email', 'email', 'name@example.com', 120))
      ])
    ];
    if (a.prepost) {
      var seg = el('div', { class: 'seg', role: 'group', 'aria-label': '사전/사후 구분' }, ['사전', '사후'].map(function (ph) {
        return el('button', { type: 'button', 'aria-pressed': st.phase === ph ? 'true' : 'false', onclick: function () { st.phase = ph; save(); render(); }, text: ph + ' 진단' });
      }));
      kids.push(el('div', { class: 'field', style: 'margin-top:14px' }, [el('label', {}, ['교육 전후 구분', el('span', { class: 'req', text: ' *' })]), seg, el('span', { class: 'small muted', text: '교육 시작 전에는 사전, 교육을 마친 뒤에는 사후를 선택하세요. 같은 문항으로 효과를 비교합니다.' })]));
    }
    kids.push(el('div', { class: 'consent' }, [
      el('div', { text: '[개인정보 수집·이용 안내] 수집 항목: 이름, 소속, 부서, 직무, 경력, 이메일(선택) · 목적: 평가·진단 결과 산출, 교육 효과 분석, 결과 안내 · 보유 기간: 수집일로부터 3년 또는 삭제 요청 시까지 · 동의를 거부할 수 있으나 이 경우 참여할 수 없습니다. 문의 ' + C.meta.contact }),
      el('label', {}, [el('input', { type: 'checkbox', id: 'f-consent', checked: st.consent ? true : null, onchange: function (e) { st.consent = e.target.checked; save(); } }), '개인정보 수집·이용에 동의합니다. (필수)'])
    ]));
    kids.push(errBox);
    kids.push(el('div', { class: 'row', style: 'margin-top:16px' }, [
      el('button', { class: 'btn ghost', type: 'button', onclick: function () { go('start'); }, text: '이전' }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn', type: 'button', onclick: function () {
        var errs = [];
        if (!st.profile.name.trim()) errs.push('이름을 입력해 주세요.');
        if (!st.profile.org.trim()) errs.push('소속을 입력해 주세요.');
        if (st.profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(st.profile.email.trim())) errs.push('이메일 형식을 확인해 주세요.');
        if (a.prepost && !st.phase) errs.push('사전/사후 진단을 선택해 주세요.');
        if (!st.consent) errs.push('개인정보 수집·이용에 동의해야 ' + noun() + '을 시작할 수 있습니다.');
        if (errs.length) { errBox.textContent = errs.join('\n'); errBox.hidden = false; return; }
        if (!st.startedAt) st.startedAt = Date.now();
        go(nextOf('info'));
      }, text: (kwSet() ? '핵심 단어 입력' : (hasQuiz() ? quizName() : matName())) + ' 시작' })
    ]));
    kids[kids.length - 1].style.marginTop = '16px';
    var form = el('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); } }, kids);
    return form;
  }

  /* ── 2-1. 편별 핵심 단어 (yt-di5) ── */
  function vKeywords() {
    var s = kwSet(), errBox = el('div', { class: 'alert err', hidden: true });
    if (!s) { st.step = 'start'; save(); return vStart(); }
    if (!st.answers.KW || typeof st.answers.KW !== 'object') { st.answers.KW = {}; save(); }
    var grid = el('div', { class: 'form-grid' }, s.items.map(function (it) {
      var id = 'f-kw-' + it[0];
      return field(id, it[1] + ' 핵심 단어', true, el('input', { id: id, value: kwVals()[it[0]] || '', maxlength: KW_MAX, autocomplete: 'off',
        oninput: function (e) { st.answers.KW[it[0]] = e.target.value; save(); } }));
    }));
    return el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); } }, [
      el('h2', {}, ['편별 핵심 단어 ', el('span', { class: 'en', text: 'Key words' })]),
      el('p', { style: 'margin:0', text: s.guide }),
      grid,
      el('p', { class: 'small muted', style: 'margin:0', text: s.items.length + '칸을 모두 적어야 다음으로 넘어갑니다. 띄어쓰기·대소문자는 상관없고, 정확히 생각나지 않으면 기억나는 대로 적어 주세요.' }),
      errBox,
      el('div', { class: 'row' }, [
        el('button', { class: 'btn ghost', type: 'button', onclick: function () { go(prevOf('keywords')); }, text: '이전' }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn', type: 'button', onclick: function () {
          s.items.forEach(function (it) { st.answers.KW[it[0]] = String(st.answers.KW[it[0]] || '').trim().slice(0, KW_MAX); });
          s.items.forEach(function (it) { var inp = document.getElementById('f-kw-' + it[0]); if (inp) inp.value = st.answers.KW[it[0]]; });
          save();
          var miss = kwMiss();
          if (miss.length) { errBox.textContent = miss.map(function (it) { return it[1]; }).join(', ') + ' 핵심 단어를 적어 주세요.'; errBox.hidden = false; return; }
          go(nextOf('keywords'));
        }, text: '다음: ' + (hasQuiz() ? quizName() : (hasMat() ? matName() : '제출 확인')) })
      ])
    ]);
  }

  /* ── 3. 지식 진단 ── */
  function vQuiz() {
    var a = aud(), ids = a.questions;
    st.qi = Math.max(0, Math.min(st.qi || 0, ids.length - 1));
    var q = D.QS[ids[st.qi]];
    var answered = ids.filter(function (id) { return st.answers[id] != null; }).length;
    var opts = el('div', { class: 'opts', role: 'group', 'aria-label': '보기' });
    q.options.forEach(function (o, i) {
      opts.appendChild(el('button', {
        class: 'opt', type: 'button', 'aria-pressed': st.answers[q.id] === i ? 'true' : 'false',
        onclick: function () {
          st.answers[q.id] = i; save();
          if (st.qi < ids.length - 1) { st.qi++; save(); }
          render();
        }
      }, [el('span', { class: 'k', text: String(i + 1) }), el('span', { text: o })]));
    });
    var nav = el('div', { class: 'qnav', 'aria-label': '문항 이동' });
    ids.forEach(function (id, i) {
      nav.appendChild(el('button', { type: 'button', class: (st.answers[id] != null ? 'ans ' : '') + (i === st.qi ? 'cur' : ''), 'aria-label': (i + 1) + '번 문항', onclick: function () { st.qi = i; save(); render(); }, text: String(i + 1) }));
    });
    var last = st.qi === ids.length - 1;
    return el('div', { class: 'stack' }, [
      el('div', { class: 'card stack' }, [
        el('div', { class: 'row' }, [el('b', { text: quizName() + ' ' }), el('span', { class: 'en', text: 'Knowledge check' }), el('div', { class: 'spacer' }), el('span', { class: 'small muted num', text: '응답 ' + answered + ' / ' + ids.length })]),
        el('div', { class: 'bar' }, [el('i', { style: 'width:' + (answered / ids.length * 100) + '%' })]),
        nav
      ]),
      el('div', { class: 'card' }, [
        el('div', { class: 'q-head' }, [el('b', { class: 'num', text: 'Q' + (st.qi + 1) }), el('span', { text: D.DOM[q.domain].name })]),
        el('div', { class: 'q-stem', id: 'q-stem', text: q.stem }),
        opts,
        el('div', { class: 'row', style: 'margin-top:16px' }, [
          el('button', { class: 'btn ghost', type: 'button', onclick: function () { if (st.qi > 0) { st.qi--; save(); render(); } else go(prevOf('quiz')); }, text: '이전' }),
          el('div', { class: 'spacer' }),
          last
            ? el('button', { class: 'btn', type: 'button', onclick: function () { go(nextOf('quiz')); }, text: '다음: ' + (hasMat() ? matName() : '제출 확인') })
            : el('button', { class: 'btn ghost', type: 'button', onclick: function () { st.qi++; save(); render(); }, text: '다음 문항' })
        ]),
        el('div', { class: 'small muted', style: 'margin-top:8px', text: '키보드 숫자 1~4로도 고를 수 있습니다.' })
      ])
    ]);
  }
  document.addEventListener('keydown', function (e) {
    if (gate.state !== 'ok' || st.step !== 'quiz' || e.target.tagName === 'INPUT') return;
    var n = parseInt(e.key, 10);
    var q = D.QS[aud().questions[st.qi]];
    if (n >= 1 && n <= q.options.length) {
      var b = view.querySelectorAll('.opt')[n - 1];
      if (b) b.click();
    }
  });

  /* ── 4. 성숙도 진단 ── */
  function vMaturity() {
    var a = aud(), items = mItems(), scale = C.scales[a.maturity];
    var scenario = !!(items[0] && items[0].choices);
    var answered = items.filter(function (it) { return st.maturity[it.id] != null; }).length;
    var counter = el('span', { class: 'small muted num', text: '응답 ' + answered + ' / ' + items.length });
    var bar = el('i', { style: 'width:' + (answered / items.length * 100) + '%' });
    function tick() {
      var n = items.filter(function (x) { return st.maturity[x.id] != null; }).length;
      counter.textContent = '응답 ' + n + ' / ' + items.length; bar.style.width = (n / items.length * 100) + '%';
    }
    var groups = el('div', { class: 'stack' });
    D.audDomains(a).forEach(function (d) {
      var g = el('div', { class: 'card m-domain' }, [el('h3', {}, [d.id + ' ' + d.name, el('span', { class: 'en', text: d.en })])]);
      items.filter(function (it) { return it.domain === d.id; }).forEach(function (it) {
        var row;
        if (scenario) {
          row = el('div', { class: 'opts', role: 'radiogroup', 'aria-label': it.text });
          it.choices.forEach(function (c, ci) {
            row.appendChild(el('button', {
              class: 'opt', type: 'button', role: 'radio', 'aria-checked': st.maturity[it.id] === c[0] ? 'true' : 'false', 'aria-pressed': st.maturity[it.id] === c[0] ? 'true' : 'false',
              onclick: function () {
                st.maturity[it.id] = c[0]; save();
                row.querySelectorAll('button').forEach(function (b, bi) { var on = it.choices[bi][0] === c[0]; b.setAttribute('aria-pressed', on); b.setAttribute('aria-checked', on); });
                tick();
              }
            }, [el('span', { class: 'k', text: 'ABCDE'.charAt(ci) }), el('span', { text: c[1] })]));
          });
        } else {
          row = el('div', { class: 'scale', role: 'radiogroup', 'aria-label': it.text });
          scale.forEach(function (sc) {
            row.appendChild(el('button', {
              type: 'button', role: 'radio', 'aria-checked': st.maturity[it.id] === sc.v ? 'true' : 'false', 'aria-pressed': st.maturity[it.id] === sc.v ? 'true' : 'false', title: sc.hint,
              onclick: function () {
                st.maturity[it.id] = sc.v; save();
                row.querySelectorAll('button').forEach(function (b, bi) { var on = scale[bi].v === sc.v; b.setAttribute('aria-pressed', on); b.setAttribute('aria-checked', on); });
                tick();
              }
            }, [el('b', { text: String(sc.v) }), sc.label]));
          });
        }
        g.appendChild(el('div', { class: 'm-item' }, [el('p', { text: it.text }), row]));
      });
      groups.appendChild(g);
    });
    var guide = scenario
      ? '각 상황에서 우리 기관이 실제로 하고 있는 방식을 고르세요. 문서·기록이나 최근 12개월 사례로 보여 줄 수 있는 것만 해당합니다. 두 개가 비슷하게 맞으면 더 기본적인 쪽을 고르세요. 정답을 맞히는 것이 아니라 기관의 현재 수준(L1~L5)을 진단합니다.'
      : (a.maturity === 'org' ? '소속 조직의 현재 모습에 가장 가까운 단계를 고르세요. 바람직한 모습이 아니라 실제 모습을 기준으로 답해야 정확한 진단이 나옵니다.' : '지금 나의 수준에 가장 가까운 단계를 고르세요. 정답은 없으며 학습 방향을 찾는 데 쓰입니다.');
    return el('div', { class: 'stack' }, [
      el('div', { class: 'card stack' }, [
        el('div', { class: 'row' }, [el('b', { text: matName() + ' ' }), el('span', { class: 'en', text: a.maturity === 'org' ? 'Organizational maturity' : (a.maturity === 'glp' ? 'GLP test facility maturity' : 'Personal competency') }), el('div', { class: 'spacer' }), counter]),
        el('div', { class: 'bar' }, [bar]),
        el('p', { class: 'small muted', style: 'margin:0', text: guide }),
        scenario ? null : el('div', { class: 'legend' }, scale.map(function (sc) { return el('div', {}, [el('b', { text: sc.v + ' ' + sc.label }), el('br'), sc.hint]); }))
      ]),
      groups,
      el('div', { class: 'row' }, [
        el('button', { class: 'btn ghost', type: 'button', onclick: function () { if (hasQuiz()) st.qi = a.questions.length - 1; go(prevOf('maturity')); }, text: '이전' }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn', type: 'button', onclick: function () { go('review'); }, text: '다음: 제출 확인' })
      ])
    ]);
  }

  /* ── 5. 제출 ── */
  function vReview() {
    var a = aud();
    var qMiss = a.questions.filter(function (id) { return st.answers[id] == null; });
    var mMiss = mItems().filter(function (it) { return st.maturity[it.id] == null; });
    var kMiss = kwMiss();
    var msg = el('div', { class: 'alert err', hidden: true });
    var btn = el('button', { class: 'btn amber', type: 'button', disabled: qMiss.length || mMiss.length || kMiss.length ? true : null, text: '제출하고 결과 보기' });
    btn.addEventListener('click', function () {
      btn.disabled = true; btn.textContent = '채점 중…'; msg.hidden = true;
      var payload = {
        submissionId: st.submissionId, audience: st.audience, cohort: st.cohort, token: st.token, phase: st.phase,
        profile: st.profile, consent: st.consent, answers: st.answers, maturity: st.maturity,
        durationSec: st.startedAt ? Math.round((Date.now() - st.startedAt) / 1000) : 0,
        client: 'web-2.0'
      };
      D.api.submit(payload).then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || '알 수 없는 오류');
        st.result = res.result; st.submittedAt = res.submittedAt; st.savedId = res.id;
        go('result');
      }).catch(function (e) {
        msg.textContent = '제출하지 못했습니다.\n' + e.message + '\n응답은 이 화면에 그대로 남아 있으니 잠시 후 다시 눌러 주세요.';
        msg.hidden = false; btn.disabled = false; btn.textContent = '다시 제출';
      });
    });
    var list = [];
    if (kMiss.length) list.push(el('div', { class: 'alert info' }, ['핵심 단어 빈칸 ' + kMiss.length + '개 ', el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('keywords'); }, text: '핵심 단어로' })]));
    if (qMiss.length) list.push(el('div', { class: 'alert info' }, [quizName() + ' 미응답 ' + qMiss.length + '문항: ',
      el('span', {}, qMiss.map(function (id) { var i = a.questions.indexOf(id); return el('button', { class: 'btn ghost sm', type: 'button', style: 'margin:2px', onclick: function () { st.qi = i; go('quiz'); }, text: 'Q' + (i + 1) }); }))]));
    if (mMiss.length) list.push(el('div', { class: 'alert info' }, [matName() + ' 미응답 ' + mMiss.length + '문항 ', el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('maturity'); }, text: matName() + '으로' })]));
    return el('div', { class: 'card stack' }, [
      el('h2', {}, ['제출 확인 ', el('span', { class: 'en', text: 'Submit' })]),
      el('div', { class: 'tbl-wrap' }, [el('table', {}, [el('tbody', {}, [
        el('tr', {}, [el('td', { text: '대상' }), el('td', { text: a.name + (st.phase ? ' · ' + st.phase + ' 진단' : '') })]),
        el('tr', {}, [el('td', { text: '응시자' }), el('td', { text: [st.profile.name, st.profile.org, st.profile.dept].filter(Boolean).join(' · ') })]),
        el('tr', {}, [el('td', { text: '회차 코드' }), el('td', { text: st.cohort || '(없음)' })]),
        kwSet() ? el('tr', {}, [el('td', { text: '편별 핵심 단어' }), el('td', {}, [kwSet().items.map(function (it) { return it[1] + ' ' + (String(kwVals()[it[0]] || '').trim() || '(빈칸)'); }).join(' · ') + '  ', el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('keywords'); }, text: '수정' })])]) : null,
        hasQuiz() ? el('tr', {}, [el('td', { text: quizName() }), el('td', { class: 'num', text: (a.questions.length - qMiss.length) + ' / ' + a.questions.length + ' 응답' })]) : null,
        hasMat() ? el('tr', {}, [el('td', { text: matName() }), el('td', { class: 'num', text: (mItems().length - mMiss.length) + ' / ' + mItems().length + ' 응답' })]) : null
      ])])]),
      list.length ? el('div', { class: 'stack' }, list) : el('div', { class: 'alert ok', text: '모든 문항에 답했습니다. 제출하면 수정할 수 없습니다.' }),
      msg,
      el('div', { class: 'row' }, [el('button', { class: 'btn ghost', type: 'button', onclick: function () { if (!hasMat()) st.qi = a.questions.length - 1; go(prevOf('review')); }, text: '이전' }), el('div', { class: 'spacer' }), btn])
    ]);
  }

  /* ── 6. 결과 ── */
  function vResult() {
    if (!st.result) { st.step = 'review'; return vReview(); }
    var box = D.renderReport({ profile: st.profile, audience: st.audience, phase: st.phase, cohort: st.cohort, submittedAt: st.submittedAt, result: st.result, maturityAnswers: st.maturity });
    if (kwSet()) box.appendChild(el('div', { class: 'card stack' }, [
      el('h3', {}, ['편별 핵심 단어 ', el('span', { class: 'en', text: 'Key words' })]),
      el('div', { class: 'tbl-wrap' }, [el('table', {}, [el('tbody', {}, kwSet().items.map(function (it) { return el('tr', {}, [el('td', { text: it[1] }), el('td', { text: kwVals()[it[0]] || '' })]); }))])]),
      el('p', { class: 'small muted', style: 'margin:0', text: '적은 단어는 위 점수와 따로 교육 담당자가 확인합니다.' })
    ]));
    box.appendChild(el('div', { class: 'card row noprint' }, [
      el('span', { class: 'small muted', text: '결과가 저장되었습니다. 제출번호 ' + (st.savedId || st.submissionId) }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn ghost sm', type: 'button', onclick: function () {
        D.store(SAVE_KEY, null);
        st = fresh(); st.audience = P.a; st.cohort = P.c; st.token = P.t;
        render();
      }, text: '새 응시자로 시작' })
    ]));
    return box;
  }

  render();
  verify();
})();

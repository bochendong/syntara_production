import { citedSources } from './assessment.mjs';

// Local-only, script-free review view. Never interpolate model-supplied HTML or URLs.
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const money = (n) => (n == null ? '未知' : '$' + n.toFixed(5));
const number = (n) => n.toLocaleString('en-US');
const labels = {
  correct: '正确性',
  explainsWhy: '因果讲解',
  matchesIntent: '回应需求',
  grounded: '核对依据',
  respectsMemory: '记忆边界',
  videoContent: '视频内容',
  audioVisualSync: '音画同步',
};

export function renderReport(plan, report, results, reviews) {
  const { totals: t, missing, complete, count, passed } = report;
  const cards = [
    ['逐题通过', passed + ' / ' + count],
    ['模型调用', t.textCalls + ' 文本 ＋ ' + t.videoCalls + ' 视频'],
    ['输入 / 输出', number(t.input) + ' / ' + number(t.output)],
    ['缓存命中', number(t.cached)],
    ['合计估算', money(t.totalUsd)],
  ];
  const body = report.cases
    .map((row, i) => {
      const test = plan.cases[i],
        item = results.get(row.id);
      const review = row.issues.includes('missing-or-outdated-review')
        ? null
        : reviews.find((r) => r.id === row.id);
      const checks = Object.entries(labels)
        .filter(([k]) => review && Object.hasOwn(review, k))
        .map(
          ([k, name]) =>
            '<span class="' +
            (review[k] === true ? 'yes' : 'no') +
            '">' +
            name +
            ' ' +
            (review[k] === true ? '✓' : review[k] === false ? '×' : '待定') +
            '</span>',
        )
        .join(' · ');
      const media = item?.video?.audit?.sha256
        ? '<video preload="none" playsinline controls src="./clip-' +
          encodeURIComponent(row.id) +
          '.mp4"></video>'
        : '';
      const { usage: u } = row;
      const actions = item?.evidence?.proposals?.join('、');
      const models = [...new Set((item?.calls ?? []).map((c) => c?.model).filter(Boolean))].join(
        '、',
      );
      const strength =
        item?.evidence?.responseStrength ?? (plan.mode === 'local' ? '默认' : '未记录');
      const excerpts = row.issues.includes('excluded-context')
        ? {}
        : citedSources(item, row.citations);
      const evidence = Object.entries(excerpts)
        .map(
          ([key, source]) =>
            '<details class="excerpt"><summary>[^' +
            escape(key) +
            ']　' +
            escape(source.title || source.folder || '资料') +
            '</summary><pre>' +
            escape(source.body) +
            '</pre></details>',
        )
        .join('');
      const calls = item?.evidence?.reads
        ?.flat()
        .map((r) => r.folder)
        .join('、');
      const history = test.history
        ?.map((h) => (h.role === 'user' ? '学生' : '助手') + '　' + h.text)
        .join('\n');
      return `<details class="${row.passed ? 'pass' : 'fail'}">
    <summary><b>${row.passed ? '通过' : '待处理'}</b> <strong>${escape(row.id)}</strong> <span>${escape(test.question)}</span><small>${money(u.totalUsd)}</small></summary>
    <div class="body">
    <div>${escape(plan.courseCodes[test.course])} · ${escape(test.origin)} · ${escape(test.group)}</div>
    ${row.issues.length ? '<p class="no">' + escape(row.issues.join(' · ')) + '</p>' : ''}
    <p>${checks}</p><p><b>验收要求</b>　${escape(test.rubric)}</p>
    <p><b>审阅记录</b>　${escape(review?.note || '等待本轮复核')}</p>
    ${media}
    <p class="stats">回复强度 ${escape(strength)}　·　模型 ${escape(models || '未记录')}　·　引用 ${escape(row.citations.join('、') || '无')}　·　文本调用 ${u.steps} 次　·　输入 ${number(u.input)}，含缓存 ${number(u.cached)}　·　输出 ${number(u.output)}　·　文本 ${money(u.textUsd)}　·　视频 ${u.videoCalls} 次 ${money(u.videoUsd)}${actions ? '　·　操作提案 ' + escape(actions) : ''}</p>
    ${history ? '<details class="excerpt"><summary>随题提供的前文</summary><pre>' + escape(history) + '</pre></details>' : ''}
    <p>查阅文件夹　${escape(calls || '无查阅记录')}</p>
    ${evidence}
    <pre>${escape(item?.answer || '未收到回答')}</pre></div></details>`;
    })
    .join('\n');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; media-src 'self' file:; base-uri 'none'; form-action 'none'">
 <title>课程问答复核 · ${escape(plan.seed)}</title>
 <style>body{background:#f7f7f4;color:#172c30;font:16px/1.6 system-ui,sans-serif;max-width:1120px;margin:4vw auto;padding:0 22px 64px}h1{line-height:1.3}section{display:flex;gap:12px;flex-wrap:wrap;margin:26px 0}article{padding:14px 18px;background:white;border:1px solid #dfe5e1;border-radius:12px;flex:1 1 auto}article b{font-size:20px;display:block}small,article,div.stats,.stats{font-variant-numeric:tabular-nums}small{font-size:14px;color:#50646a}details{border-top:1px solid #ced9d9}summary{display:grid;grid-template-columns:auto 94px 1fr auto;align-items:center;gap:14px;cursor:pointer;padding:14px 0}summary:hover{background:#edf2f2}summary span,summary strong{overflow-wrap:anywhere}summary strong,.stats{color:#516568;font-size:14px}.body{background:white;border-radius:12px;padding:22px;margin-bottom:24px;overflow-wrap:anywhere}.yes,.pass summary b{color:#03685b}.no,.fail summary b{color:#a53728}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f6f7;padding:18px;font:15px/1.65 ui-monospace,monospace}video{width:100%;max-width:780px;display:block;background:#132033;border-radius:10px}label{cursor:pointer}#only:checked~.pass{display:none}header{margin-bottom:24px}@media(max-width:640px){summary{grid-template-columns:auto 1fr auto}summary span{grid-column:1/4;grid-row:2}article{padding:12px}.body{padding:12px}}.excerpt {padding:0 0 0 12px;border-left:2px solid #90c3b4;border-top:0}.excerpt summary{display:list-item;cursor:pointer;padding:8px 0;color:#175f51;overflow-wrap:anywhere}.excerpt pre{max-height:25em;overflow:auto}</style></head><body>
 <header><small>SYNTARA　/　私有评测　·　${escape(plan.seed)}</small>
 <h1 class="${complete ? 'yes' : 'no'}">${complete ? '本组全部通过' : passed === count ? '本组逐题通过，部分专项未覆盖' : '本组未达到综合验收条件'}</h1>
 <section>${cards.map(([key, value]) => '<article>' + key + '<b>' + escape(value) + '</b></article>').join('')}</section>
 <p>${missing.length ? '尚缺覆盖项　' + escape(missing.join('、')) : '已覆盖两门课程、工作空间、记忆及视频。'}</p>
 <p class="stats">以上 token 统计仅含文本。已知文本费用 ${money(t.knownTextUsd)}，视频 ${money(t.knownVideoUsd)}。缺失用量时合计显示未知。费用按供应商基础价格估算，不含平台计费或 Codex 额度。</p>
 <p>报告含原问题和回复，请仅在授权范围内查看。点开题目可看原始回答、用量和审阅依据。</p></header>
 <input type="checkbox" id="only"><label for="only"> 只看待处理的题目</label>
 ${body}</body></html>`;
}

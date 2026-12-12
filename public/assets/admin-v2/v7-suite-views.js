import { api } from './api.js';
import { pageHeading, section, emptyState, chip, esc, attr } from './components.js';
import { renderQrSvg } from '../shared/qr-svg.js';

function ic(name, size = 16) {
  return window.ClassNoteIcons ? window.ClassNoteIcons.svg(name, size) : '';
}

/* ==========================================================================
   1. 各科作业黑板墙 (#/homework-wall)
   ========================================================================== */
export async function homeworkWallView() {
  const rows = await api('/api/admin/homework').catch(() => []);
  const subjects = ['语文', '数学', '英语', '物理', '化学', '生物', '历史', '地理', '政治', '其他'];

  return `<section class="v7-page" id="v7-homework-root">
    ${pageHeading('作业黑板墙', '按学科发布每日作业，教室大屏与手机遥控实时同步')}

    <section class="surface surface-pad v7-card">
      <div class="v7-card-head">
        <h3>${ic('book-open', 17)}<span>布置新作业</span></h3>
      </div>
      <form id="v7-hw-form" class="form-grid">
        <label class="field"><span>学科</span>
          <select name="subject">${subjects.map((s) => `<option value="${attr(s)}">${esc(s)}</option>`).join('')}</select>
        </label>
        <label class="field"><span>提交时间说明</span>
          <input name="due_label" type="text" value="明早交" placeholder="例如：明早早读前 / 周五交">
        </label>
        <label class="field field--check" style="align-self:end">
          <input name="pinned" type="checkbox">
          <span>置顶重点强调</span>
        </label>
        <label class="field field--full"><span>作业内容</span>
          <textarea name="content" rows="2" required placeholder="例如：完成练习册 P42-P44，明早课代表收齐"></textarea>
        </label>
        <div class="form-actions field--full">
          <button type="submit" class="button button--primary">${ic('plus', 15)}<span>发布到作业黑板</span></button>
        </div>
      </form>
    </section>

    ${section('当前黑板作业列表', rows.length ? `<div class="v7-grid-cards">${rows.map((h) => `
      <article class="surface v7-item-card ${h.pinned ? 'is-accent' : ''}">
        <div class="v7-item-head">
          <div class="inline-meta">${chip(h.subject, 'blue')}${h.pinned ? chip('重点置顶', 'red') : ''}<span>${esc(h.due_label || '今日布置')}</span></div>
          <button type="button" class="row-action row-action--danger" data-v7-del-hw="${h.id}">删除</button>
        </div>
        <p class="v7-item-body prewrap">${esc(h.content)}</p>
      </article>`).join('')}</div>` : emptyState('今日暂无作业', '在上方添加后，教室大屏点击「作业」即可全屏展示黑板墙。'))}
  </section>`;
}

/* ==========================================================================
   2. 班级文化与大屏展示组件 (#/campus-culture)
   ========================================================================== */
export async function campusCultureView() {
  const [quotes, marquees, qrCards, photos, mediaAssets] = await Promise.all([
    api('/api/admin/daily-quotes').catch(() => []),
    api('/api/admin/marquee').catch(() => []),
    api('/api/admin/qr-cards').catch(() => []),
    api('/api/admin/photo-wall').catch(() => []),
    api('/api/admin/media').catch(() => [])
  ]);
  const imageAssets = (Array.isArray(mediaAssets) ? mediaAssets : []).filter((m) => m.kind === 'image');

  return `<section class="v7-page" id="v7-culture-root">
    ${pageHeading('班级文化与大屏组件', '管理每日一句/一题、底部跑马灯、快捷二维码与班级照片墙')}

    <div class="v7-two-col">
      <section class="surface surface-pad v7-card">
        <div class="v7-card-head"><h3>${ic('sparkles', 17)}<span>每日一句 / 每日一题</span></h3></div>
        <form id="v7-quote-form" class="form-grid">
          <label class="field"><span>类型</span>
            <select name="category"><option value="每日一言">每日一言</option><option value="每日一题">每日一题</option><option value="励志名言">励志名言</option></select>
          </label>
          <label class="field"><span>作者 / 参考提示</span>
            <input name="author_or_answer" type="text" placeholder="例如：论语 / 高三物理组">
          </label>
          <label class="field field--full"><span>内容</span>
            <textarea name="content" rows="2" required placeholder="输入励志名言或每日思考题…"></textarea>
          </label>
          <div class="form-actions field--full"><button type="submit" class="button button--primary">添加到词库</button></div>
        </form>
        <div class="v7-mini-list">
          ${quotes.length ? quotes.map((q) => `
            <div class="v7-mini-row">
              <div>
                <div class="inline-meta">${chip(q.category || '每日一言', 'blue')}${q.author_or_answer ? `<span>${esc(q.author_or_answer)}</span>` : ''}</div>
                <p class="v7-mini-text">${esc(q.content)}</p>
              </div>
              <button type="button" class="row-action row-action--danger" data-v7-del-quote="${q.id}">删除</button>
            </div>`).join('') : '<p class="helper-text">暂无词库条目。</p>'}
        </div>
      </section>

      <section class="surface surface-pad v7-card">
        <div class="v7-card-head"><h3>${ic('megaphone', 17)}<span>底部滚动跑马灯通知</span></h3></div>
        <form id="v7-marquee-form" class="form-grid">
          <label class="field field--full"><span>滚动通知内容</span>
            <input name="text" type="text" required placeholder="例如：请各班体育委员下课后到操场集合领取器材">
          </label>
          <label class="field"><span>单轮滚动时长（秒）</span>
            <input name="speed_seconds" type="number" min="12" max="90" value="28">
          </label>
          <div class="form-actions field--full"><button type="submit" class="button button--primary">推送跑马灯</button></div>
        </form>
        <div class="v7-mini-list">
          ${marquees.length ? marquees.map((m) => `
            <div class="v7-mini-row">
              <div>
                <div class="inline-meta">${chip(m.active ? '滚动中' : '已暂停', m.active ? 'green' : '')}<span>${m.speed_seconds || 28}s/轮</span></div>
                <p class="v7-mini-text">${esc(m.text)}</p>
              </div>
              <div class="v7-row-ops">
                <button type="button" class="row-action" data-v7-toggle-marquee="${m.id}" data-active="${m.active ? '1' : '0'}">${m.active ? '暂停' : '启用'}</button>
                <button type="button" class="row-action row-action--danger" data-v7-del-marquee="${m.id}">删除</button>
              </div>
            </div>`).join('') : '<p class="helper-text">暂无底部跑马灯通知。</p>'}
        </div>
      </section>

      <section class="surface surface-pad v7-card">
        <div class="v7-card-head"><h3>${ic('qr-code', 17)}<span>大屏快捷二维码卡片</span></h3></div>
        <form id="v7-qrcard-form" class="form-grid">
          <label class="field"><span>卡片标题</span>
            <input name="title" type="text" required placeholder="例如：英语听力问卷 / 课堂签到">
          </label>
          <label class="field field--full"><span>二维码链接或文本</span>
            <input name="content" type="text" required placeholder="https://...">
          </label>
          <div class="form-actions field--full"><button type="submit" class="button button--primary">创建并展示到大屏</button></div>
        </form>
        <div class="v7-mini-list">
          ${qrCards.length ? qrCards.map((c) => `
            <div class="v7-mini-row">
              <div>
                <div class="inline-meta"><strong>${esc(c.title)}</strong>${chip(c.active ? '大屏展示中' : '未展示', c.active ? 'blue' : '')}</div>
                <small class="helper-text">${esc(c.content)}</small>
              </div>
              <div class="v7-row-ops">
                <button type="button" class="row-action" data-v7-toggle-qrcard="${c.id}">${c.active ? '撤下' : '上屏'}</button>
                <button type="button" class="row-action row-action--danger" data-v7-del-qrcard="${c.id}">删除</button>
              </div>
            </div>`).join('') : '<p class="helper-text">暂无快捷二维码卡片。</p>'}
        </div>
      </section>

      <section class="surface surface-pad v7-card">
        <div class="v7-card-head"><h3>${ic('image', 17)}<span>班级照片墙 / 荣誉风采</span></h3></div>
        <form id="v7-photo-form" class="form-grid">
          <label class="field"><span>选择媒体库图片</span>
            <select name="media_id" ${imageAssets.length ? '' : 'disabled'}>
              ${imageAssets.length ? imageAssets.map((a) => `<option value="${attr(a.id)}">${esc(a.filename)}</option>`).join('') : '<option value="">请先在媒体库或文件传输中上传图片</option>'}
            </select>
          </label>
          <label class="field"><span>照片标题 / 荣誉说明</span>
            <input name="caption" type="text" required placeholder="例如：秋季运动会团体第一名">
          </label>
          <div class="form-actions field--full"><button type="submit" class="button button--primary" ${imageAssets.length ? '' : 'disabled'}>加入照片墙</button></div>
        </form>
        <div class="v7-mini-list">
          ${photos.length ? photos.map((p) => `
            <div class="v7-mini-row">
              <div class="v7-photo-mini">
                <img src="${attr(p.image_url)}" alt="${attr(p.caption)}">
                <div><strong>${esc(p.caption || '班级风采')}</strong></div>
              </div>
              <button type="button" class="row-action row-action--danger" data-v7-del-photo="${p.id}">删除</button>
            </div>`).join('') : '<p class="helper-text">暂无照片墙图片。</p>'}
        </div>
      </section>
    </div>
  </section>`;
}

/* ==========================================================================
   3. 定时自动化、单双周与实时画面监控 (#/automations)
   ========================================================================== */
export async function automationsOpsView() {
  const [automations, prefs, snapshots] = await Promise.all([
    api('/api/admin/automations').catch(() => []),
    api('/api/admin/runtime-prefs').catch(() => ({})),
    api('/api/admin/snapshots').catch(() => [])
  ]);

  const actionLabels = {
    class_board: '打开班级日常看板',
    homework_wall: '打开作业黑板墙',
    photo_wall: '播放班级照片墙',
    eyecare_sleep: '开启大屏护眼模式',
    exam_focus: '进入考试专注模式',
    soft_reload: '安全重载大屏页面'
  };

  return `<section class="v7-page" id="v7-auto-root">
    ${pageHeading('场景自动化与终端监控', '定时切换大屏场景、单双周课表配置、看门狗静默刷新与实时画面快照')}

    <section class="surface surface-pad v7-card">
      <div class="v7-card-head">
        <h3>${ic('camera', 17)}<span>实时大屏画面快照</span></h3>
        <button type="button" class="button button--primary" id="v7-request-snapshot">${ic('refresh', 15)}<span>立即抓取当前画面</span></button>
      </div>
      ${snapshots.length ? `<div class="v7-snap-grid">${snapshots.map((s) => `
        <article class="v7-snap-card">
          ${s.preview_data_url ? `<img src="${attr(s.preview_data_url)}" alt="${attr(s.terminal_id)}">` : '<div class="v7-snap-placeholder">暂无预览图</div>'}
          <div class="v7-snap-meta">
            <strong>${esc(s.terminal_id)} · ${esc(s.system_id === 'display-os' ? 'Display OS' : 'Classic OS')}</strong>
            <span>${esc(s.title || s.mode || '在线')}</span>
            <small class="helper-text">上报时间：${esc(String(s.captured_at || '').replace('T', ' ').slice(0, 19))}</small>
          </div>
        </article>`).join('')}</div>` : emptyState('暂无终端画面快照', '当教室大屏在线时会自动上报状态快照，也可点击右上角主动抓取。')}
    </section>

    <div class="v7-two-col">
      <section class="surface surface-pad v7-card">
        <div class="v7-card-head"><h3>${ic('zap', 17)}<span>定时场景自动化规则</span></h3></div>
        <form id="v7-auto-form" class="form-grid">
          <label class="field"><span>规则名称</span>
            <input name="name" type="text" required placeholder="例如：晚自习自动亮作业黑板">
          </label>
          <label class="field"><span>触发时间</span>
            <input name="trigger_time" type="time" required value="18:30">
          </label>
          <label class="field"><span>执行动作</span>
            <select name="action_type">${Object.entries(actionLabels).map(([k, v]) => `<option value="${attr(k)}">${esc(v)}</option>`).join('')}</select>
          </label>
          <label class="field"><span>生效星期（0=周日,1-5=工作日）</span>
            <input name="days" type="text" value="1,2,3,4,5">
          </label>
          <div class="form-actions field--full"><button type="submit" class="button button--primary">添加自动化规则</button></div>
        </form>
        <div class="v7-mini-list">
          ${automations.length ? automations.map((r) => `
            <div class="v7-mini-row">
              <div>
                <div class="inline-meta"><strong>${esc(r.name)}</strong>${chip(r.enabled ? '已启用' : '已暂停', r.enabled ? 'green' : '')}</div>
                <small class="helper-text">${esc(r.trigger_time)} · 周 ${esc((r.days || []).join(','))} · ${esc(actionLabels[r.action_type] || r.action_type)}</small>
              </div>
              <div class="v7-row-ops">
                <button type="button" class="row-action" data-v7-toggle-auto="${r.id}" data-enabled="${r.enabled ? '1' : '0'}">${r.enabled ? '暂停' : '启用'}</button>
                <button type="button" class="row-action row-action--danger" data-v7-del-auto="${r.id}">删除</button>
              </div>
            </div>`).join('') : '<p class="helper-text">暂无定时场景自动化规则。</p>'}
        </div>
      </section>

      <section class="surface surface-pad v7-card">
        <div class="v7-card-head"><h3>${ic('calendar', 17)}<span>单双周课表 & 看门狗静默刷新</span></h3></div>
        <form id="v7-prefs-form" class="form-grid">
          <label class="field"><span>单双周课表模式</span>
            <select name="week_parity">
              <option value="auto" ${prefs.week_parity === 'auto' ? 'selected' : ''}>自动按周次计算</option>
              <option value="odd" ${prefs.week_parity === 'odd' ? 'selected' : ''}>强制单周</option>
              <option value="even" ${prefs.week_parity === 'even' ? 'selected' : ''}>强制双周</option>
            </select>
          </label>
          <label class="field"><span>看门狗凌晨静默刷新整点（-1 关闭）</span>
            <input name="watchdog_reload_hour" type="number" min="-1" max="23" value="${Number(prefs.watchdog_reload_hour ?? 3)}">
          </label>
          <label class="settings-row field--full">
            <span class="settings-row__label"><strong>启用底部跑马灯通知条</strong></span>
            <input class="switch" type="checkbox" name="marquee_enabled" ${prefs.marquee_enabled !== false ? 'checked' : ''}>
          </label>
          <label class="settings-row field--full">
            <span class="settings-row__label"><strong>启用大屏左下角每日一句/一题组件</strong></span>
            <input class="switch" type="checkbox" name="daily_quote_enabled" ${prefs.daily_quote_enabled !== false ? 'checked' : ''}>
          </label>
          <div class="form-actions field--full"><button type="submit" class="button button--primary">保存运行偏好</button></div>
        </form>
      </section>
    </div>
  </section>`;
}

/* ==========================================================================
   4. 审计日志与配置备份恢复 (#/audit-backup)
   ========================================================================== */
export async function auditBackupView() {
  const logs = await api('/api/admin/audit-logs').catch(() => []);

  return `<section class="v7-page" id="v7-audit-root">
    ${pageHeading('审计日志与配置备份', '查看管理端操作记录，一键导出或恢复整套班级配置快照')}

    <section class="surface surface-pad v7-card">
      <div class="v7-card-head">
        <h3>${ic('database', 17)}<span>整套班级配置快照（JSON 备份与恢复）</span></h3>
      </div>
      <p class="helper-text">导出内容包含作业黑板、每日词库、跑马灯通知、快捷二维码、照片墙、自动化规则、值日排班、倒数日、积分榜及运行偏好。</p>
      <div class="form-actions">
        <button type="button" class="button button--primary" id="v7-export-backup">${ic('download', 15)}<span>导出配置快照 (.json)</span></button>
        <button type="button" class="button" id="v7-import-backup-btn">${ic('upload', 15)}<span>导入并恢复配置快照</span></button>
        <input type="file" id="v7-import-backup-file" accept="application/json,.json" hidden>
      </div>
    </section>

    ${section(`最近操作审计日志（${logs.length} 条）`, logs.length ? `
      <div class="surface v7-audit-table-wrap">
        <table class="v7-audit-table">
          <thead><tr><th>时间</th><th>动作</th><th>目标 ID</th><th>详情</th></tr></thead>
          <tbody>
            ${logs.map((l) => `<tr>
              <td class="v7-mono">${esc(String(l.created_at || '').replace('T', ' ').slice(0, 19))}</td>
              <td>${chip(l.action || 'action', 'blue')}</td>
              <td class="v7-mono">${esc(l.target_id || '-')}</td>
              <td>${esc(typeof l.detail === 'string' ? l.detail : JSON.stringify(l.detail || {}))}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>` : emptyState('暂无审计日志', '管理端的配置变更与重要操作会自动记录在此。'))}
  </section>`;
}

/* ==========================================================================
   V7 Views Mount & Event Handlers
   ========================================================================== */
export function mountV7SuiteViews(route, { toast, reload } = {}) {
  const notify = (msg, kind = 'info') => { if (typeof toast === 'function') toast(msg, kind); };
  const refresh = () => { if (typeof reload === 'function') reload(); };

  if (route === 'homework-wall') {
    const root = document.getElementById('v7-homework-root');
    if (!root) return;
    document.getElementById('v7-hw-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api('/api/admin/homework', {
          method: 'POST',
          body: {
            subject: fd.get('subject'),
            due_label: fd.get('due_label'),
            pinned: fd.has('pinned'),
            content: fd.get('content')
          }
        });
        notify('作业已发布到黑板墙。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });
    root.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-v7-del-hw]');
      if (!del) return;
      try {
        await api(`/api/admin/homework/${del.dataset.v7DelHw}`, { method: 'DELETE' });
        notify('已删除作业。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });
  }

  if (route === 'campus-culture') {
    const root = document.getElementById('v7-culture-root');
    if (!root) return;

    document.getElementById('v7-quote-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api('/api/admin/daily-quotes', {
          method: 'POST',
          body: { category: fd.get('category'), author_or_answer: fd.get('author_or_answer'), content: fd.get('content') }
        });
        notify('已添加到每日词库。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });

    document.getElementById('v7-marquee-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api('/api/admin/marquee', {
          method: 'POST',
          body: { text: fd.get('text'), speed_seconds: Number(fd.get('speed_seconds') || 28) }
        });
        notify('底部跑马灯已推送。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });

    document.getElementById('v7-qrcard-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api('/api/admin/qr-cards', {
          method: 'POST',
          body: { title: fd.get('title'), content: fd.get('content'), active: true }
        });
        notify('快捷二维码已推送到大屏。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });

    document.getElementById('v7-photo-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api('/api/admin/photo-wall', {
          method: 'POST',
          body: { media_id: fd.get('media_id'), caption: fd.get('caption') }
        });
        notify('已加入班级照片墙。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });

    root.addEventListener('click', async (e) => {
      try {
        const dq = e.target.closest('[data-v7-del-quote]');
        if (dq) { await api(`/api/admin/daily-quotes/${dq.dataset.v7DelQuote}`, { method: 'DELETE' }); notify('已删除。', 'success'); refresh(); return; }
        const dm = e.target.closest('[data-v7-del-marquee]');
        if (dm) { await api(`/api/admin/marquee/${dm.dataset.v7DelMarquee}`, { method: 'DELETE' }); notify('已删除。', 'success'); refresh(); return; }
        const tm = e.target.closest('[data-v7-toggle-marquee]');
        if (tm) { await api(`/api/admin/marquee/${tm.dataset.v7ToggleMarquee}`, { method: 'PUT', body: { active: tm.dataset.active !== '1' } }); notify('已更新跑马灯状态。', 'success'); refresh(); return; }
        const dqr = e.target.closest('[data-v7-del-qrcard]');
        if (dqr) { await api(`/api/admin/qr-cards/${dqr.dataset.v7DelQrcard}`, { method: 'DELETE' }); notify('已删除。', 'success'); refresh(); return; }
        const tqr = e.target.closest('[data-v7-toggle-qrcard]');
        if (tqr) { await api(`/api/admin/qr-cards/${tqr.dataset.v7ToggleQrcard}/toggle`, { method: 'POST', body: {} }); notify('已更新二维码展示状态。', 'success'); refresh(); return; }
        const dp = e.target.closest('[data-v7-del-photo]');
        if (dp) { await api(`/api/admin/photo-wall/${dp.dataset.v7DelPhoto}`, { method: 'DELETE' }); notify('已删除照片。', 'success'); refresh(); return; }
      } catch (err) { notify(err.message, 'error'); }
    });
  }

  if (route === 'automations') {
    const root = document.getElementById('v7-auto-root');
    if (!root) return;

    document.getElementById('v7-request-snapshot')?.addEventListener('click', async () => {
      try {
        await api('/api/admin/snapshots/request', { method: 'POST', body: {} });
        notify('已向大屏发送抓取画面指令，数秒后自动刷新。', 'success');
        setTimeout(refresh, 2500);
      } catch (err) { notify(err.message, 'error'); }
    });

    document.getElementById('v7-auto-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const days = String(fd.get('days') || '1,2,3,4,5').split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      try {
        await api('/api/admin/automations', {
          method: 'POST',
          body: { name: fd.get('name'), trigger_time: fd.get('trigger_time'), action_type: fd.get('action_type'), days }
        });
        notify('定时自动化规则已添加。', 'success');
        refresh();
      } catch (err) { notify(err.message, 'error'); }
    });

    document.getElementById('v7-prefs-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api('/api/admin/runtime-prefs', {
          method: 'PUT',
          body: {
            week_parity: fd.get('week_parity'),
            watchdog_reload_hour: Number(fd.get('watchdog_reload_hour')),
            marquee_enabled: fd.has('marquee_enabled'),
            daily_quote_enabled: fd.has('daily_quote_enabled')
          }
        });
        notify('单双周与看门狗配置已保存。', 'success');
      } catch (err) { notify(err.message, 'error'); }
    });

    root.addEventListener('click', async (e) => {
      try {
        const ta = e.target.closest('[data-v7-toggle-auto]');
        if (ta) { await api(`/api/admin/automations/${ta.dataset.v7ToggleAuto}`, { method: 'PUT', body: { enabled: ta.dataset.enabled !== '1' } }); notify('已更新规则状态。', 'success'); refresh(); return; }
        const da = e.target.closest('[data-v7-del-auto]');
        if (da) { await api(`/api/admin/automations/${da.dataset.v7DelAuto}`, { method: 'DELETE' }); notify('已删除规则。', 'success'); refresh(); return; }
      } catch (err) { notify(err.message, 'error'); }
    });
  }

  if (route === 'audit-backup') {
    document.getElementById('v7-export-backup')?.addEventListener('click', async () => {
      try {
        const snapshot = await api('/api/admin/config-backup');
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `classnote-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify('已导出全量班级配置快照。', 'success');
      } catch (err) { notify(err.message, 'error'); }
    });

    const fileInput = document.getElementById('v7-import-backup-file');
    document.getElementById('v7-import-backup-btn')?.addEventListener('click', () => {
      if (fileInput) { fileInput.value = ''; fileInput.click(); }
    });
    fileInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        await api('/api/admin/config-restore', { method: 'POST', body: parsed });
        notify('配置快照已成功恢复。', 'success');
        refresh();
      } catch (err) { notify(`恢复失败：${err.message}`, 'error'); }
    });
  }
}

/* ==========================================================================
   5. Global Command Palette (Ctrl+K / Cmd+K)
   ========================================================================== */
let cmdPaletteInstalled = false;

export function openCommandPalette({ navigate, routes, featureGroups }) {
  let overlay = document.getElementById('v7-cmd-palette');
  if (overlay) {
    overlay.remove();
    return;
  }

  const allCommands = [];
  const seen = new Set();
  for (const g of featureGroups || []) {
    for (const [id, label, keywords] of g.items || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      allCommands.push({ id, label, group: g.title, keywords: `${label} ${keywords || ''} ${id}`.toLowerCase() });
    }
  }
  for (const [id, meta] of Object.entries(routes || {})) {
    if (seen.has(id) || meta.level === 'tertiary') continue;
    seen.add(id);
    allCommands.push({ id, label: meta.title, group: '导航页面', keywords: `${meta.title} ${id}`.toLowerCase() });
  }

  overlay = document.createElement('div');
  overlay.id = 'v7-cmd-palette';
  overlay.className = 'v7-cmd-overlay';
  overlay.innerHTML = `
    <div class="v7-cmd-dialog" role="dialog" aria-modal="true" aria-label="全局命令面板">
      <div class="v7-cmd-input-row">
        <span class="v7-cmd-ic">${ic('search', 18)}</span>
        <input type="search" id="v7-cmd-input" placeholder="输入功能名称或关键词快速跳转…（Esc 关闭）" autocomplete="off">
        <kbd class="v7-kbd">ESC</kbd>
      </div>
      <div class="v7-cmd-list" id="v7-cmd-list"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const input = document.getElementById('v7-cmd-input');
  const listEl = document.getElementById('v7-cmd-list');
  let activeIdx = 0;
  let filtered = allCommands.slice(0, 14);

  function render() {
    if (!filtered.length) {
      listEl.innerHTML = '<div class="v7-cmd-empty">未找到匹配的功能入口</div>';
      return;
    }
    listEl.innerHTML = filtered.map((cmd, idx) => `
      <button type="button" class="v7-cmd-item ${idx === activeIdx ? 'is-active' : ''}" data-cmd-go="${attr(cmd.id)}">
        <span class="v7-cmd-item-title">${esc(cmd.label)}</span>
        <span class="v7-cmd-item-group">${esc(cmd.group)}</span>
      </button>
    `).join('');
  }

  function close() { overlay.remove(); }
  function pick(id) { close(); navigate(id); }

  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    filtered = q ? allCommands.filter((c) => c.keywords.includes(q)).slice(0, 14) : allCommands.slice(0, 14);
    activeIdx = 0;
    render();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = Math.min(filtered.length - 1, activeIdx + 1); render(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = Math.max(0, activeIdx - 1); render(); return; }
    if (e.key === 'Enter' && filtered[activeIdx]) { e.preventDefault(); pick(filtered[activeIdx].id); }
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) { close(); return; }
    const btn = e.target.closest('[data-cmd-go]');
    if (btn) pick(btn.dataset.cmdGo);
  });

  render();
  setTimeout(() => input.focus(), 10);
}

export function installCommandPalette(deps) {
  if (cmdPaletteInstalled) return;
  cmdPaletteInstalled = true;
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette(deps);
    }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('#v7-topbar-cmd-trigger')) {
      e.preventDefault();
      openCommandPalette(deps);
    }
  });
}

export function renderShareBundleModalHtml({ title, shareUrl, code, count }) {
  return `<div class="v7-qr-modal">
    <div class="v7-qr-modal-svg">${renderQrSvg(shareUrl, 210)}</div>
    <h4>${esc(title)}</h4>
    <p class="helper-text">学生或家长微信扫码即可查看和下载本节课共 ${count} 份资料（分享码：${esc(code)}）</p>
    <div class="form-actions" style="justify-content:center">
      <a class="button button--primary" href="${attr(shareUrl)}" target="_blank" rel="noopener">打开分享页</a>
      <button type="button" class="button" data-copy-text="${attr(shareUrl)}">复制分享链接</button>
    </div>
  </div>`;
}

/* ==========================================================================
   v10: 顶栏扫码 / 4位数字连接码直传弹窗 & 大屏开启传输智能联动提醒
   ========================================================================== */
let quickConnectInstalled = false;
let lobbyWatcherTimer = null;
let activeBannerToken = '';

function parseTransferUrlFromQr(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return '';
  if (/^\d{4}$/.test(txt)) return `CODE:${txt}`;
  try {
    const parsed = new URL(txt, location.origin);
    const token = parsed.searchParams.get('token');
    if (token && /^[A-Za-z0-9_-]{12,64}$/.test(token)) {
      return `${location.origin}/upload?token=${encodeURIComponent(token)}`;
    }
  } catch {}
  if (/^[A-Za-z0-9_-]{16,64}$/.test(txt)) {
    return `${location.origin}/upload?token=${encodeURIComponent(txt)}`;
  }
  return '';
}

export function openTransferConnectModal(initialTab = 'scan', { toast } = {}) {
  document.getElementById('cn-qc-overlay')?.remove();
  let currentTab = initialTab === 'code' ? 'code' : 'scan';
  let stream = null;
  let scanRaf = null;
  let closed = false;

  const overlay = document.createElement('div');
  overlay.id = 'cn-qc-overlay';
  overlay.className = 'cn-qc-overlay';
  overlay.innerHTML = `
    <div class="cn-qc-dialog" role="dialog" aria-modal="true" aria-label="连接大屏传文件">
      <div class="cn-qc-head">
        <h3>${ic('qr-code', 18)}<span>连接大屏传文件</span></h3>
        <button type="button" class="cn-qc-close" data-qc-close aria-label="关闭">${ic('x', 16)}</button>
      </div>
      <div class="cn-qc-tabs" role="tablist">
        <button type="button" class="cn-qc-tab${currentTab === 'scan' ? ' is-active' : ''}" data-qc-tab="scan">${ic('camera', 15)}<span>扫码连接</span></button>
        <button type="button" class="cn-qc-tab${currentTab === 'code' ? ' is-active' : ''}" data-qc-tab="code">${ic('send', 15)}<span>4 位连接码</span></button>
      </div>
      <div class="cn-qc-body" id="cn-qc-body"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  function stopCamera() {
    if (scanRaf) { clearTimeout(scanRaf); scanRaf = null; }
    if (stream) {
      try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      stream = null;
    }
  }

  function close() {
    closed = true;
    stopCamera();
    overlay.remove();
  }

  function openTargetUrl(url, label = '大屏传输通道') {
    stopCamera();
    toast?.(`已连接${label}，正在打开文件传输页…`);
    close();
    window.open(url, '_blank', 'noopener') || (location.href = url);
  }

  async function submitFourDigitCode(code, errEl, btnEl) {
    const clean = String(code || '').replace(/\D/g, '');
    if (clean.length !== 4) {
      if (errEl) errEl.textContent = '请输入完整的 4 位数字连接码';
      return;
    }
    if (errEl) errEl.textContent = '';
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = '正在验证…'; }
    try {
      const res = await fetch('/api/public/transfer/resolve-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (errEl) errEl.textContent = data?.message || '连接码无效或已过期，请核对大屏数字';
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = '立即连接'; }
        return;
      }
      const payload = data?.data || data;
      openTargetUrl(payload.upload_url, payload.terminal_name || payload.class_name || '教室大屏');
    } catch {
      if (errEl) errEl.textContent = '网络连接失败，请稍后重试';
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '立即连接'; }
    }
  }

  async function startCameraScan(videoEl, statusEl) {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      statusEl.textContent = '当前环境未开放摄像头权限（需 HTTPS），可直接拍照选图识别或切换「4 位连接码」。';
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      if (closed) { stopCamera(); return; }
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
      if ('BarcodeDetector' in window) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        statusEl.textContent = '请将镜头对准教室大屏「文件传输助手」二维码…';
        const tick = async () => {
          if (closed || currentTab !== 'scan' || !stream) return;
          try {
            const codes = await detector.detect(videoEl);
            for (const item of codes) {
              const parsed = parseTransferUrlFromQr(item.rawValue);
              if (parsed.startsWith('CODE:')) {
                currentTab = 'code';
                renderBody(parsed.slice(5));
                return;
              }
              if (parsed) {
                openTargetUrl(parsed, '扫码大屏');
                return;
              }
            }
          } catch {}
          scanRaf = setTimeout(tick, 260);
        };
        tick();
      } else {
        statusEl.textContent = '当前浏览器不支持实时识别二维码，请点下方「拍照/选图识别」或切换「4 位连接码」。';
      }
    } catch {
      statusEl.textContent = '无法打开摄像头，请检查浏览器权限，或直接切换「4 位连接码」秒连大屏。';
    }
  }

  function renderBody(prefillCode = '') {
    stopCamera();
    const body = overlay.querySelector('#cn-qc-body');
    overlay.querySelectorAll('[data-qc-tab]').forEach((t) => {
      t.classList.toggle('is-active', t.dataset.qcTab === currentTab);
    });
    if (currentTab === 'scan') {
      body.innerHTML = `
        <div class="cn-qc-scanner-box">
          <video class="cn-qc-video" id="cn-qc-video" playsinline muted></video>
          <div class="cn-qc-reticle" aria-hidden="true"></div>
        </div>
        <div class="cn-qc-scan-status" id="cn-qc-scan-status">正在启动摄像头…</div>
        <div class="cn-qc-scan-actions">
          <label class="button" style="cursor:pointer">
            ${ic('image', 15)}<span>拍照 / 相册识码</span>
            <input type="file" accept="image/*" capture="environment" id="cn-qc-file-input" hidden>
          </label>
          <button type="button" class="button button--primary" data-qc-switch="code">改用 4 位连接码</button>
        </div>
      `;
      const videoEl = body.querySelector('#cn-qc-video');
      const statusEl = body.querySelector('#cn-qc-scan-status');
      const fileInput = body.querySelector('#cn-qc-file-input');
      void startCameraScan(videoEl, statusEl);
      fileInput?.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        if (!('BarcodeDetector' in window)) {
          statusEl.textContent = '当前浏览器内核不支持本地识码，请直接使用大屏上的 4 位数字连接码。';
          return;
        }
        try {
          const bmp = await createImageBitmap(file);
          const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          const codes = await detector.detect(bmp);
          bmp.close?.();
          for (const item of codes) {
            const parsed = parseTransferUrlFromQr(item.rawValue);
            if (parsed && !parsed.startsWith('CODE:')) {
              openTargetUrl(parsed, '扫码大屏');
              return;
            }
          }
          statusEl.textContent = '未在图片中识别到有效的大屏传输二维码，请重试或输入 4 位连接码。';
        } catch {
          statusEl.textContent = '图片解析失败，请改用 4 位连接码连接。';
        }
      });
    } else {
      const digits = String(prefillCode || '').replace(/\D/g, '').slice(0, 4);
      body.innerHTML = `
        <p class="cn-qc-scan-status" style="margin:0">输入教室大屏「文件传输助手」弹窗上显示的 <strong>4 位数字连接码</strong>，免绑定直接传输文件。</p>
        <div class="cn-qc-code-grid" id="cn-qc-code-grid">
          ${[0, 1, 2, 3].map((idx) => `<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" class="cn-qc-digit" data-digit-idx="${idx}" value="${attr(digits[idx] || '')}" aria-label="连接码第 ${idx + 1} 位">`).join('')}
        </div>
        <div class="cn-qc-error" id="cn-qc-error"></div>
        <button type="button" class="button button--primary" id="cn-qc-submit" style="width:100%;height:42px">立即连接大屏</button>
      `;
      const inputs = Array.from(body.querySelectorAll('.cn-qc-digit'));
      const errEl = body.querySelector('#cn-qc-error');
      const submitBtn = body.querySelector('#cn-qc-submit');
      const readCode = () => inputs.map((el) => el.value.replace(/\D/g, '')).join('');
      inputs.forEach((inp, idx) => {
        inp.addEventListener('input', () => {
          const val = inp.value.replace(/\D/g, '');
          if (val.length > 1) {
            val.slice(0, 4).split('').forEach((ch, i) => { if (inputs[i]) inputs[i].value = ch; });
            inputs[Math.min(3, val.length - 1)]?.focus();
          } else {
            inp.value = val;
            if (val && idx < 3) inputs[idx + 1].focus();
          }
          if (readCode().length === 4) void submitFourDigitCode(readCode(), errEl, submitBtn);
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Backspace' && !inp.value && idx > 0) {
            inputs[idx - 1].value = '';
            inputs[idx - 1].focus();
          } else if (e.key === 'Enter') {
            void submitFourDigitCode(readCode(), errEl, submitBtn);
          }
        });
        inp.addEventListener('paste', (e) => {
          const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 4);
          if (!pasted) return;
          e.preventDefault();
          pasted.split('').forEach((ch, i) => { if (inputs[i]) inputs[i].value = ch; });
          if (pasted.length === 4) void submitFourDigitCode(pasted, errEl, submitBtn);
          else inputs[Math.min(3, pasted.length)]?.focus();
        });
      });
      submitBtn?.addEventListener('click', () => void submitFourDigitCode(readCode(), errEl, submitBtn));
      setTimeout(() => inputs[Math.min(3, digits.length)]?.focus(), 30);
    }
  }

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-qc-close]')) { close(); return; }
    const tabBtn = e.target.closest('[data-qc-tab]');
    if (tabBtn) {
      currentTab = tabBtn.dataset.qcTab;
      renderBody();
      return;
    }
    const swBtn = e.target.closest('[data-qc-switch]');
    if (swBtn) {
      currentTab = swBtn.dataset.qcSwitch;
      renderBody();
    }
  });

  renderBody();
}

function dismissLobbyToken(token) {
  try {
    const raw = sessionStorage.getItem('cn_dismissed_lobbies') || '[]';
    const arr = JSON.parse(raw);
    if (!arr.includes(token)) arr.push(token);
    sessionStorage.setItem('cn_dismissed_lobbies', JSON.stringify(arr.slice(-20)));
  } catch {}
}

function isLobbyDismissed(token) {
  try {
    const arr = JSON.parse(sessionStorage.getItem('cn_dismissed_lobbies') || '[]');
    return arr.includes(token);
  } catch { return false; }
}

function renderSmartLinkBanner(lobby, { toast } = {}) {
  let banner = document.getElementById('cn-smart-link-banner');
  if (!lobby) {
    banner?.remove();
    activeBannerToken = '';
    return;
  }
  if (activeBannerToken === lobby.token && banner) return;
  activeBannerToken = lobby.token;
  if (!banner) {
    banner = document.createElement('aside');
    banner.id = 'cn-smart-link-banner';
    banner.className = 'cn-smart-link-banner';
    banner.setAttribute('role', 'status');
    document.body.appendChild(banner);
  }
  const titleName = lobby.terminal_name || lobby.class_name || '教室大屏';
  banner.innerHTML = `
    <div class="cn-smart-link-head">
      <div class="cn-smart-link-info">
        <span class="cn-smart-link-badge">${ic('send', 16)}</span>
        <div class="cn-smart-link-text">
          <strong>检测到「${esc(titleName)}」已开启文件传输</strong>
          <small>连接码 <span class="cn-smart-link-code-pill">${esc(lobby.pair_code)}</span> · 可扫码、输码或一键直传</small>
        </div>
      </div>
      <button type="button" class="cn-smart-link-close" data-smart-dismiss aria-label="忽略提醒">${ic('x', 15)}</button>
    </div>
    <div class="cn-smart-link-actions">
      <button type="button" class="cn-smart-link-btn cn-smart-link-btn--primary" data-smart-scan>${ic('qr-code', 14)}<span>打开扫码配对</span></button>
      <button type="button" class="cn-smart-link-btn" data-smart-code>${ic('send', 14)}<span>输 4 位码</span></button>
      <a class="cn-smart-link-btn" href="${attr(lobby.upload_url)}" target="_blank" rel="noopener" data-smart-direct>一键直传</a>
    </div>
  `;
  banner.querySelector('[data-smart-dismiss]')?.addEventListener('click', () => {
    dismissLobbyToken(lobby.token);
    renderSmartLinkBanner(null);
  });
  banner.querySelector('[data-smart-scan]')?.addEventListener('click', () => {
    dismissLobbyToken(lobby.token);
    renderSmartLinkBanner(null);
    openTransferConnectModal('scan', { toast });
  });
  banner.querySelector('[data-smart-code]')?.addEventListener('click', () => {
    dismissLobbyToken(lobby.token);
    renderSmartLinkBanner(null);
    openTransferConnectModal('code', { toast });
  });
  banner.querySelector('[data-smart-direct]')?.addEventListener('click', () => {
    dismissLobbyToken(lobby.token);
    renderSmartLinkBanner(null);
  });
}

export function installTransferQuickConnect({ toast } = {}) {
  if (quickConnectInstalled) return;
  quickConnectInstalled = true;
  document.addEventListener('click', (e) => {
    if (e.target.closest('#v7-topbar-scan-trigger')) {
      e.preventDefault();
      openTransferConnectModal('scan', { toast });
    }
  });

  async function pollLobby() {
    if (document.hidden) return;
    try {
      const data = await api('/api/admin/transfer/lobby');
      const lobbies = Array.isArray(data?.active_lobbies) ? data.active_lobbies : [];
      const firstActive = lobbies.find((item) => item?.token && !isLobbyDismissed(item.token)) || null;
      renderSmartLinkBanner(firstActive, { toast });
    } catch {}
  }

  void pollLobby();
  if (lobbyWatcherTimer) clearInterval(lobbyWatcherTimer);
  lobbyWatcherTimer = setInterval(pollLobby, 4000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void pollLobby();
  });
}

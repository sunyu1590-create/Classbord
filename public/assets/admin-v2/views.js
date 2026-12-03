import { api } from './api.js';
import { routes, featureGroups, primaryTabs } from './routes.js';
import { state } from './state.js';
import { icon } from './icons.js';
import { $, esc, attr, button, iconButton, pageHeading, section, chip, emptyState, errorState, loadingState, listRow, field, formatDate, shortText } from './components.js';

const moneyless = value => Number(value || 0).toLocaleString('zh-CN');
const dateToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
const weekdays = ['一','二','三','四','五','六','日'];
const statusLabel = value => ({ online:'在线', unstable:'连接不稳定', offline:'离线', bound:'已绑定', active:'启用', archived:'已归档', open:'进行中', done:'已完成', draft:'草稿', scheduled:'待展示', published:'展示中', paused:'已暂停', expired:'已结束', pending:'待发布', conflict:'冲突', idle:'未开始', running:'计时中', finished:'已结束' }[String(value || '').toLowerCase()] || String(value || '状态未知'));
const list = rows => `<div class="grouped-list">${rows.join('')}</div>`;
const rowAction = (label, action, id = '', variant = '') => `<button class="row-action ${variant ? `row-action--${variant}` : ''}" data-action="${attr(action)}" ${id ? `data-id="${attr(id)}"` : ''}>${esc(label)}</button>`;
const stat = (label, value, foot = '') => `<article class="surface stat-card"><div class="stat-card__label">${esc(label)}</div><div class="stat-card__value">${esc(value)}</div>${foot ? `<div class="stat-card__foot">${esc(foot)}</div>` : ''}</article>`;
const option = (value, label, selected) => `<option value="${attr(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`;
const routeTabs = (items, current) => `<nav class="route-tabs" aria-label="子页面">${items.map(([id,label]) => `<button class="route-tab" data-go="${attr(id)}" aria-current="${id === current ? 'page' : 'false'}">${esc(label)}</button>`).join('')}</nav>`;
const errorPage = error => errorState(error?.message || '读取数据失败。', 'reload');
const queryParams = params => { const q = new URLSearchParams(); for (const [k,v] of Object.entries(params)) if (v !== '' && v != null) q.set(k, String(v)); return q.toString(); };

function featureTiles() {
  return featureGroups.map(group => section(group.title, `<div class="feature-grid">${group.items.map(([id,label,keywords]) => {
    const route = routes[id]; return `<button class="feature-tile" data-go="${attr(id)}" data-search="${attr(`${label} ${keywords}`)}"><span class="feature-tile__icon">${icon(route?.icon || 'grid')}</span><span class="feature-tile__label">${esc(label)}</span></button>`;
  }).join('')}</div>`)).join('');
}

async function overview() {
  const [dash, scheduled, devices, status] = await Promise.all([
    api('/api/admin/dashboard'), api('/api/admin/scheduled'), api('/api/admin/devices'), api('/api/admin/display/status').catch(() => null)
  ]);
  state.devices = devices;
  const online = devices.filter(d => d.online_state === 'online').length;
  const recent = (dash.recent || []).map(entry => listRow({ title: entry.title || '未命名知识点', detail: shortText(entry.content, 100), meta: `${formatDate(entry.date)} · 更新于 ${formatDate(entry.updated_at)}`, id: entry.id, actions: rowAction('打开', 'open-entry', entry.id) }));
  const today = dash.today_entry ? `<div class="surface surface-pad"><div class="inline-meta">${chip('今日知识点','blue')}<span>${formatDate(dash.today_entry.date)}</span></div><h3>${esc(dash.today_entry.title || '今日知识点')}</h3><p class="prewrap">${esc(shortText(dash.today_entry.content, 320))}</p><div class="form-actions">${rowAction('查看全文','open-entry',dash.today_entry.id)}${button('新建知识点','new-entry','primary','plus')}</div></div>` : emptyState('今天还没有正式知识点','你可以新建内容，保存草稿或安排定时发布。',button('新建知识点','new-entry','primary','plus'));
  return `${pageHeading('总览', state.session?.active_class?.name || 'ClassNote 管理工作台', `<button class="button" data-action="choose-class">${icon('users')}<span>切换班级</span></button>`)}
    <div class="grid grid--4">${stat('正式知识点',moneyless(dash.total),'当前班级')}${stat('草稿',moneyless(dash.drafts),'尚未发布')}${stat('待发布',moneyless(scheduled.length),'定时内容')}${stat('在线大屏',`${online}/${devices.length}`,'当前班级终端')}</div>
    <div class="screen-and-brief"><div>${section('今日内容',today)}<div class="surface surface-pad screen-preview"><div class="screen-preview__inner"><div><div class="screen-preview__title">${esc(status?.display?.settings?.mode || status?.mode || '标准展示')}</div><div class="screen-preview__body">${esc(status?.display?.settings?.display_style === 'apple' ? 'Apple 风格' : '经典风格')} · ${online ? `${online} 台终端在线` : '等待终端连接'}</div></div><div class="screen-preview__date">${new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}<br>${new Date().toLocaleDateString('zh-CN')}</div></div></div></div><div>${section('快速开始',`<div class="quick-create-grid"><button class="quick-create-item" data-action="new-entry">${icon('fileEdit')}<span>知识点</span></button><button class="quick-create-item" data-action="new-task">${icon('task')}<span>学习任务</span></button><button class="quick-create-item" data-action="new-announcement">${icon('bell')}<span>班级公告</span></button></div>`)}${section('终端状态', devices.length ? list(devices.slice(0,4).map(d=>listRow({title:d.terminal_name||'教室大屏', detail:`${statusLabel(d.online_state)} · ${statusLabel(d.device_display?.mode||d.terminal?.mode||'未知')}`, meta:d.last_seen?`最近连接 ${new Date(d.last_seen).toLocaleString('zh-CN')}`:'尚未连接', actions:rowAction('管理','devices')}))) : emptyState('还没有绑定终端','在终端管理中使用配对码绑定大屏。',button('管理终端','devices')))}</div></div>
    ${section('最近更新', recent.length ? list(recent) : emptyState('暂无知识记录','新建的正式内容会显示在这里。',button('新建知识点','new-entry','primary','plus')))}`;
}

async function knowledge(params = {}) {
  const q = params.q || '';
  const metaPromise = api('/api/admin/knowledge/metadata');
  const dataPromise = api(`/api/admin/knowledge/entries?${queryParams({q,subject_id:params.subject_id,tag_id:params.tag_id,from:params.from,to:params.to,favorite:params.favorite,pinned:params.pinned,sort:params.sort||'updated',limit:40,offset:params.offset||0})}`);
  const [meta,data] = await Promise.all([metaPromise,dataPromise]);
  const entries = data.items || [];
  state.data.set('knowledge-metadata',meta);
  const filters = `<div class="toolbar-row"><label class="search-field">${icon('search')}<input id="knowledge-query" type="search" value="${attr(q)}" placeholder="搜索标题、正文、学科或标签" autocomplete="off"></label><select id="knowledge-subject" class="select-control" aria-label="学科"><option value="">全部学科</option>${(meta.subjects||[]).map(s=>option(s.id,s.name,params.subject_id)).join('')}</select><select id="knowledge-sort" class="select-control" aria-label="排序">${[['updated','最近更新'],['date','日期从新到旧'],['oldest','最早创建'],['title','标题']].map(([v,l])=>option(v,l,params.sort||'updated')).join('')}</select><button class="button" data-action="knowledge-filters">${icon('filter')}<span>日期筛选</span></button></div>`;
  const rows = entries.map(entry => {
    const tags = [...(entry.subject_name ? [chip(entry.subject_name,'blue')] : []), ...(entry.tags||[]).slice(0,3).map(tag=>chip(tag.name || tag))].join('');
    return listRow({ id:entry.id, title:entry.title || '未命名知识点', detail:shortText(entry.content,140), meta:`${formatDate(entry.date)}${tags ? ` · ${tags}` : ''}${entry.pinned ? ` ${chip('置顶','orange')}` : ''}${entry.favorite ? ` ${chip('收藏','blue')}` : ''}`, actions:`${rowAction(entry.favorite?'取消收藏':'收藏',entry.favorite?'unfavorite-entry':'favorite-entry',entry.id)}${rowAction('编辑','edit-entry',entry.id)}${rowAction('更多','entry-menu',entry.id)}` });
  });
  return `${pageHeading('知识库', `${moneyless(data.total)} 条正式记录`, `${button('新建知识点','new-entry','primary','plus')} ${iconButton('功能与视图','knowledge-tools','more')}`)}${filters}<div class="inline-meta"><span>${data.has_more?'当前显示':'共'} ${entries.length}${data.has_more?' 条 · 可继续加载':''}</span><button class="row-action" data-go="drafts">草稿箱</button><button class="row-action" data-go="scheduled">待发布</button><button class="row-action" data-go="trash">回收站</button></div>${entries.length?list(rows):emptyState(q?'没有匹配的知识记录':'还没有知识记录',q?'调整关键词或筛选条件后重试。':'正式知识点、草稿和待发布内容会分别管理。',button('新建知识点','new-entry','primary','plus'))}${data.has_more?`<div class="pagination"><button class="button" data-action="knowledge-more" data-offset="${Number(params.offset||0)+entries.length}">加载更多</button></div>`:''}`;
}

async function editor(params={}) {
  const entryPromise = params.id ? api(`/api/admin/entries/${encodeURIComponent(params.id)}`)
    : params.draft ? api(`/api/admin/drafts/${encodeURIComponent(params.draft)}`)
      : params.scheduled ? api(`/api/admin/scheduled/${encodeURIComponent(params.scheduled)}`) : Promise.resolve(null);
  const [meta,entry] = await Promise.all([api('/api/admin/knowledge/metadata'),entryPromise]);
  state.data.set('editing-entry',entry);
  const subjects=(meta.subjects||[]).map(s=>option(s.id,s.name,entry?.subject_id||'')).join('');
  const tags=(meta.tags||[]).map(t=>`<label class="tag-choice"><input type="checkbox" name="tag_ids" value="${attr(t.id)}" ${(entry?.tag_ids||[]).map(String).includes(String(t.id))?'checked':''}><span>${esc(t.name)}</span></label>`).join('');
  return `<div class="editor-header"><div><h1>${params.id?'编辑知识点':params.draft?'编辑草稿':params.scheduled?'编辑待发布':'新建知识点'}</h1><p>内容与附件保存在当前班级；发布到大屏需要另行选择展示目标。</p></div></div><form id="knowledge-form" class="surface surface-pad form-grid"><input type="hidden" name="id" value="${attr(params.id?entry?.id||'':'')}"><input type="hidden" name="draft_date" value="${attr(params.draft?entry?.date||'':'')}"><input type="hidden" name="scheduled_id" value="${attr(params.scheduled?entry?.id||'':'')}"><label class="field"><span>记录日期</span><input name="date" type="date" required value="${attr(entry?.date||dateToday())}"></label><label class="field"><span>学科</span><select name="subject_id"><option value="">未分类</option>${subjects}</select></label><label class="field field--full"><span>标题</span><input name="title" maxlength="300" required value="${attr(entry?.title||'')}" placeholder="为今天的知识点命名"></label><div class="field field--full"><span>正文 · 支持 Markdown 与 LaTeX 公式</span><div class="editor-tools" role="toolbar" aria-label="正文格式"><button type="button" data-format="bold" aria-label="粗体"><strong>B</strong></button><button type="button" data-format="italic" aria-label="斜体"><em>I</em></button><button type="button" data-format="heading" aria-label="标题">H</button><button type="button" data-format="ul" aria-label="无序列表">•≡</button><button type="button" data-format="ol" aria-label="有序列表">1≡</button><button type="button" data-format="quote" aria-label="引用">❞</button><button type="button" data-format="code" aria-label="代码">&lt;/&gt;</button><button type="button" data-format="link" aria-label="链接">↗</button><span class="tool-divider"></span><button type="button" data-action="attach-editor-media" data-kind="image">插入图片</button><button type="button" data-action="attach-editor-media" data-kind="video">插入视频</button><button type="button" data-action="attach-editor-media" data-kind="pdf">插入 PDF</button><span class="editor-tools__spacer"></span><button type="button" class="button button--quiet" data-action="preview-entry">预览</button></div><textarea id="knowledge-content" name="content" rows="14" maxlength="100000" required placeholder="支持换行、Markdown 与 $\LaTeX$ 公式">${esc(entry?.content||'')}</textarea><input id="editor-media-file" type="file" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,application/pdf" hidden><small id="editor-media-status" class="helper-text" aria-live="polite">图片、视频和 PDF 会保存到当前班级媒体库；不会自动投放到大屏。</small></label><div class="field field--full"><span>标签</span><div class="filter-chips">${tags || '<span class="helper-text">还没有标签，可在知识库管理中添加。</span>'}</div></div><div class="form-actions field--full"><button type="button" class="button" data-action="save-draft">保存草稿</button><button type="button" class="button" data-action="schedule-entry">定时发布</button><button type="submit" class="button button--primary">${params.id?'保存修改':'发布知识点'}</button></div></form>`;
}

async function contentBucket(route) {
  const map={drafts:['草稿箱','/api/admin/drafts'],scheduled:['待发布','/api/admin/scheduled'],trash:['知识点回收站','/api/admin/trash']};
  const [title,endpoint]=map[route]; const rows=await api(endpoint);
  const items=rows.map(item=>listRow({id:item.id,title:item.title||'未命名知识点',detail:shortText(item.content,120),meta:`${formatDate(item.date)} · ${route==='scheduled'?`计划 ${new Date(item.publish_at).toLocaleString('zh-CN')}`:formatDate(item.updated_at||item.deleted_at)}`,actions:route==='trash'?`${rowAction('恢复','restore-entry',item.id)}${rowAction('永久删除','purge-entry',item.id,'danger')}`:route==='scheduled'?`${rowAction('编辑','edit-scheduled',item.id)}${rowAction('取消定时','cancel-scheduled',item.id,'danger')}`:`${rowAction('编辑','edit-draft',item.date)}${rowAction('删除','delete-draft',item.date,'danger')}`}));
  return `${pageHeading(title, `${rows.length} 条`, button('新建知识点','new-entry','primary','plus'))}${routeTabs([['knowledge','知识库'],['drafts','草稿箱'],['scheduled','待发布'],['trash','回收站']],route)}${items.length?list(items):emptyState(`${title}为空`,route==='trash'?'移入回收站的记录可以在这里恢复。':'该分类当前没有内容。')}`;
}

async function classes() {
  const rows=await api('/api/admin/classes'); state.classes=rows;
  const rowsHtml = rows.map(c => listRow({
    id: c.class_id,
    title: c.name,
    detail: [c.class_code,c.notes].filter(Boolean).join(' · '),
    meta: `${c.current?'当前班级 · ':''}${statusLabel(c.status)} · ${c.entry_count||0} 条知识 · ${c.online_count||0}/${c.terminal_count||0} 台在线`,
    actions: `${c.current?chip('当前','blue'):rowAction('切换','switch-class',c.class_id)}${rowAction('编辑','edit-class',c.class_id)}${rowAction(c.status==='active'?'归档':'恢复',c.status==='active'?'archive-class':'restore-class',c.class_id)}`
  }));
  const content = rows.length ? list(rowsHtml) : emptyState('尚未创建班级','创建后可独立管理课程表、知识点和终端。',button('新建班级','new-class','primary','plus'));
  return `${pageHeading('班级管理','班级数据与设备保持独立',button('新建班级','new-class','primary','plus'))}<div class="grid grid--3">${stat('全部班级',rows.length)}${stat('当前班级',state.session?.active_class?.name||'默认班级')}${stat('已归档',rows.filter(r=>r.status==='archived').length)}</div>${section('班级',content)}`;
}

async function devices() {
  const [rows,classes]=await Promise.all([api('/api/admin/devices'),api('/api/admin/classes')]); state.devices=rows; state.classes=classes;
  return `${pageHeading('终端管理',`${rows.filter(r=>r.online_state==='online').length} 台在线 / ${rows.length} 台已绑定}`,`${button('刷新','reload','quiet','refresh')} ${button('绑定终端','pair-device','primary','plus')}`)}<div class="toolbar-row"><label class="search-field">${icon('search')}<input type="search" id="device-query" placeholder="搜索终端名称"></label><button class="button" data-action="choose-target">控制目标 · ${esc(state.targetId?rows.find(d=>d.terminal_id===state.targetId)?.terminal_name||'已选终端':'未选择')}</button></div>${rows.length?list(rows.map(d=>listRow({id:d.terminal_id,title:d.terminal_name||'教室大屏',detail:`${statusLabel(d.online_state)} · ${statusLabel(d.device_display?.mode||d.terminal?.mode||'未知模式')}`,meta:`${d.terminal?.resolution||'分辨率未知'} · ${d.last_seen?`最近连接 ${new Date(d.last_seen).toLocaleString('zh-CN')}`:'尚未连接'}`,actions:`${d.terminal?.mode?rowAction('选择控制','select-target',d.terminal_id):''}${rowAction('改名','rename-device',d.terminal_id)}${rowAction('更多','device-menu',d.terminal_id)}`}))):emptyState('当前班级没有绑定终端','在大屏端打开配对页，再输入配对码。',button('绑定终端','pair-device','primary','plus'))}`;
}

async function display() {
  const [saved,status,devices,queue] = await Promise.all([api('/api/admin/display/settings'),api('/api/admin/display/status'),api('/api/admin/devices'),api('/api/admin/queue')]);
  state.devices=devices; state.data.set('display-settings',saved.settings||{});
  const settings=saved.settings||{}; const selected=devices.find(d=>d.terminal_id===state.targetId);
  return `${pageHeading('展示控制','模式、风格和播放内容分开管理',button('选择目标终端','choose-target','','device'))}<div class="surface surface-pad"><div class="inline-meta">${chip(selected?.terminal_name||'未选择目标','blue')}<span>${selected?statusLabel(selected.online_state):'默认班级配置'}</span><span>${settings.mode||'standard'} · ${settings.display_style==='apple'?'Apple':'经典'}</span></div><h2>教室大屏</h2><p>${selected?.terminal?.resolution||'大屏状态以终端实时上报为准'}</p><div class="form-actions"><a class="button" href="/display.html?preview=1" target="_blank" rel="noreferrer">打开预览</a><button class="button" data-action="refresh-display">刷新状态</button></div></div>
  ${section('展示模式',`<div class="filter-chips">${[['standard','知识展示'],['immersive','沉浸式教学'],['information','综合信息'],['desktop_clock','桌面时钟'],['media','媒体展示'],['whiteboard','电子白板']].map(([value,label])=>`<button class="route-tab" data-action="set-mode" data-value="${value}" aria-pressed="${settings.mode===value}">${esc(label)}</button>`).join('')}</div>`)}
  ${section('大屏视觉风格',`<div class="screen-style-options"><button class="style-option" data-action="set-display-style" data-value="classic" aria-pressed="${settings.display_style!=='apple'}"><span class="style-swatch">ClassNote<br>经典展示</span><strong>经典</strong><small>保留现有大屏视觉，默认兼容旧配置。</small></button><button class="style-option" data-action="set-display-style" data-value="apple" aria-pressed="${settings.display_style==='apple'}"><span class="style-swatch style-swatch--apple">ClassNote<br>Apple 风格</span><strong>Apple 风格</strong><small>浅色、清晰内容层级与克制的卡片材质。</small></button></div><p class="helper-text">风格按所选终端保存；未设置或旧版本配置继续使用经典风格。</p><button class="button" data-action="batch-display-style" data-value="${settings.display_style==='apple'?'apple':'classic'}">将当前风格应用到多台终端</button>`)}
  ${section('展示配置',`<form id="display-settings-form" class="form-grid"><label class="field"><span>大屏主题</span><select name="theme">${[['dark','深色'],['light','浅色'],['system','跟随系统']].map(([v,l])=>option(v,l,settings.theme||'dark')).join('')}</select></label><label class="field"><span>知识标题字号</span><input name="title_size" type="number" min="40" max="88" value="${Number(settings.title_size||58)}"></label><label class="field"><span>正文字号</span><input name="body_size" type="number" min="20" max="54" value="${Number(settings.body_size||30)}"></label><label class="field"><span>自动翻页间隔（秒）</span><input name="page_interval" type="number" min="5" max="180" value="${Number(settings.page_interval||12)}"></label><label class="field field--check"><input name="show_clock" type="checkbox" ${settings.show_clock!==false?'checked':''}><span>显示时钟</span></label><label class="field field--check"><input name="auto_page_turn" type="checkbox" ${settings.auto_page_turn?'checked':''}><span>自动翻页</span></label><div class="form-actions field--full"><button class="button button--primary" type="submit">保存展示设置</button><span class="helper-text">已选目标：${esc(selected?.terminal_name||'班级默认设置')}</span></div></form>`)}
  ${section('展示队列',queue.length?list(queue.slice(0,8).map(e=>listRow({title:e.title||'未命名知识点',detail:formatDate(e.date)}))):emptyState('展示队列为空','你可以从知识库选择正式内容加入队列。',button('打开知识库','knowledge')))}
  ${section('终端回执',status?.latest_command?`<div class="surface surface-pad"><strong>${esc(status.latest_command.command_type||'展示命令')}</strong><p>${esc(status.latest_command.status||'状态未知')} · ${esc(status.latest_command.message||status.latest_command.error||'')}</p></div>`:emptyState('暂无待确认命令','终端回执会根据真实设备状态显示。'))}`;
}

async function courses() {
  const rows=await api('/api/admin/courses');
  const byDay=weekdays.map((_,i)=>rows.filter(c=>Number(c.weekday)===i+1));
  return `${pageHeading('课程表','按当前班级管理完整周课程',button('添加课程','new-course','primary','plus'))}<div class="week-grid"><table><thead><tr><th>星期</th>${weekdays.map((d,i)=>`<th>周${d} <button class="row-action" data-action="new-course-day" data-day="${i+1}">添加</button></th>`).join('')}</tr></thead><tbody><tr><th>课程</th>${byDay.map(day=>`<td>${day.length?day.sort((a,b)=>a.start_time.localeCompare(b.start_time)).map(c=>`<div class="course-chip"><strong>${esc(c.title)}</strong><span>${esc(c.start_time)}–${esc(c.end_time)}</span><button class="row-action" data-action="edit-course" data-id="${c.id}">编辑</button></div>`).join(''):'<span class="helper-text">暂无课程</span>'}</td>`).join('')}</tr></tbody></table></div><p class="helper-text">课程时间以班级时区配置为准。临时调课请使用“临时调课”页面。</p>`;
}

async function specialSchedule() {
  const [rows,courses] = await Promise.all([api('/api/admin/schedule-specials'),api('/api/admin/courses')]);
  return `${pageHeading('临时调课','新增临时课程或取消指定日期的固定课',button('新增调课','new-special','primary','plus'))}${rows.length?list(rows.map(r=>listRow({id:r.id,title:r.title||'取消固定课程',detail:`${r.schedule_date} · ${r.action==='cancel'?'取消':'临时课程'}${r.start_time?` · ${r.start_time}–${r.end_time}`:''}`,meta:r.notes||'',actions:rowAction('删除','delete-special',r.id,'danger')}))):emptyState('没有临时调课','固定周课程不受影响。',button('新增调课','new-special','primary','plus'))}`;
}

async function tasks(params={}) {
  const view=['active','archived','trash'].includes(params.view)?params.view:'active';
  const rows=await api(`/api/admin/tasks?view=${view}`);
  const actions=t=>view==='trash'?`${rowAction('恢复','restore-task',t.id)}${rowAction('永久删除','purge-task',t.id,'danger')}`:view==='archived'?`${rowAction('恢复','unarchive-task',t.id)}${rowAction('删除','delete-task',t.id,'danger')}`:`${rowAction(t.status==='done'?'重新打开':'完成','toggle-task',t.id)}${rowAction('编辑','edit-task',t.id)}${rowAction('归档','archive-task',t.id)}`;
  return `${pageHeading('学习任务',`${rows.filter(r=>r.status==='open').length} 项待完成`,view==='active'?button('新建任务','new-task','primary','plus'):'')}<div class="filter-chips">${[['active','当前'],['archived','已归档'],['trash','回收站']].map(([v,label])=>`<button class="route-tab" data-action="task-view" data-value="${v}" aria-current="${view===v?'page':'false'}">${label}</button>`).join('')}</div>${rows.length?list(rows.map(t=>listRow({id:t.id,title:t.title,detail:shortText(t.content,110),meta:`${t.due_date?`截止 ${formatDate(t.due_date)}`:'无截止日期'} · ${statusLabel(t.status)} · ${t.priority||'normal'}${t.show_on_display?' · 显示在大屏':''}`,actions:actions(t)}))):emptyState(view==='active'?'当前没有学习任务':view==='archived'?'没有已归档任务':'任务回收站为空','创建任务后可选择是否展示在综合信息大屏。',view==='active'?button('新建任务','new-task','primary','plus'):'')}`;
}

async function announcements(params={}) {
  const trash=params.view==='trash'; const rows=await api(`/api/admin/announcements${trash?'?view=trash':''}`);
  return `${pageHeading('班级公告','发布状态、有效期和展示提醒均来自服务端',button('新建公告','new-announcement','primary','plus'))}${routeTabs([['announcements','公告列表'],['announcements?view=trash','回收站']],trash?'announcements?view=trash':'announcements')}${rows.length?list(rows.map(a=>listRow({id:a.id,title:a.title,detail:shortText(a.content,120),meta:`${statusLabel(a.status)}${a.scheduled_at?` · ${new Date(a.scheduled_at).toLocaleString('zh-CN')}`:''}${a.expires_at?` · 到期 ${new Date(a.expires_at).toLocaleString('zh-CN')}`:''}${a.pinned?' · 置顶':''}`,actions:trash?`${rowAction('恢复','restore-announcement',a.id)}${rowAction('永久删除','purge-announcement',a.id,'danger')}`:`${rowAction('编辑','edit-announcement',a.id)}${a.status==='published'?rowAction('撤下','stop-announcement',a.id):rowAction('发布','publish-announcement',a.id)}${rowAction('删除','delete-announcement',a.id,'danger')}`}))):emptyState(trash?'公告回收站为空':'还没有班级公告',trash?'删除的公告可以在此恢复。':'可立即展示，也可设置定时发布时间和有效期。',trash?'':button('新建公告','new-announcement','primary','plus'))}`;
}

async function media(params = {}) {
  const [assets,queue,collections,playlists,trash]=await Promise.all([api('/api/admin/media'),api('/api/admin/media/queue'),api('/api/admin/media/collections'),api('/api/admin/media/playlists'),api('/api/admin/media/trash')]);
  state.data.set('media',{assets,queue,collections,playlists,trash});
  const cards=assets.map(a=>`<article class="media-item" data-media-id="${attr(a.id)}"><div class="media-item__thumb">${a.kind==='image'?`<img src="${attr(a.url)}" loading="lazy" alt="${attr(a.filename)}">`:a.kind==='video'?`<video src="${attr(a.url)}" muted preload="metadata"></video>`:`${icon('file')}<span>${esc(a.kind.toUpperCase())}</span>`}</div><div class="media-item__body"><div class="media-item__name" title="${attr(a.filename)}">${esc(a.filename)}</div><div class="inline-meta">${chip(a.kind)}<span>${moneyless(a.bytes)} B</span>${a.in_queue?chip('在队列中','blue'):''}</div><div class="media-item__actions">${rowAction('预览','preview-media',a.id)}${rowAction('加到队列','queue-media',a.id)}${rowAction('更多','media-menu',a.id)}</div></div></article>`).join('');
  const tabs = `<nav class="route-tabs"><button class="route-tab" data-go="media" aria-current="${!params.tab||params.tab==='resources'?'page':'false'}">资源</button><button class="route-tab" data-action="media-tab" data-value="queue" aria-current="${params.tab==='queue'?'page':'false'}">播放队列</button><button class="route-tab" data-action="media-tab" data-value="collections" aria-current="${params.tab==='collections'?'page':'false'}">合集</button><button class="route-tab" data-action="media-tab" data-value="playlists" aria-current="${params.tab==='playlists'?'page':'false'}">播放列表</button><button class="route-tab" data-action="media-tab" data-value="trash" aria-current="${params.tab==='trash'?'page':'false'}">回收站</button></nav>`;
  let content='';
  if(params.tab==='queue') {
    content=section('播放队列',queue.length?list(queue.map((q,i)=>listRow({id:q.media_id,title:assets.find(a=>a.id===q.media_id)?.filename||'媒体资源',detail:`第 ${i+1} 项 · ${q.duration_seconds||12} 秒 · ${q.fit||'contain'}`,actions:rowAction('移出','remove-queue',q.media_id)}))):emptyState('播放队列为空','保存队列不会自动切换大屏当前展示。',button('返回资源','media')));
    content+=`<div class="form-actions"><button class="button button--primary" data-action="apply-media-queue">应用到大屏</button></div>`;
  } else if(params.tab==='collections') {
    const rows=collections.map(c=>listRow({id:c.id,title:c.name,detail:`${c.item_count??'—'} 项资源`,actions:`${rowAction('编辑与管理资源','edit-collection',c.id)}${rowAction('删除','delete-collection',c.id,'danger')}`}));
    content=section('媒体合集',rows.length?list(rows):emptyState('还没有媒体合集','合集用于整理媒体资源，不会自动开始播放。'))+button('创建合集','new-collection','primary','plus');
  } else if(params.tab==='playlists') {
    const rows=playlists.map(p=>listRow({id:p.id,title:p.name,detail:`${statusLabel(p.playback_mode)} · ${p.item_count??'—'} 项`,actions:`${rowAction('编辑顺序','edit-playlist',p.id)}${rowAction('应用到大屏','apply-playlist',p.id)}${rowAction('删除','delete-playlist',p.id,'danger')}`}));
    content=section('播放列表',rows.length?list(rows):emptyState('还没有播放列表','播放列表可独立保存轮播内容与顺序。'))+button('创建播放列表','new-playlist','primary','plus');
  } else if(params.tab==='trash') {
    const rows=trash.map(a=>listRow({id:a.id,title:a.filename,detail:`${a.kind} · ${moneyless(a.bytes)} B`,actions:`${rowAction('恢复','restore-media',a.id)}${rowAction('永久删除','purge-media',a.id,'danger')}`}));
    content=section('媒体回收站',rows.length?list(rows):emptyState('媒体回收站为空'));
  } else {
    content=section('资源',assets.length?`<div class="media-grid">${cards}</div>`:emptyState('媒体库为空','可以上传图片、视频或 PDF。保存后不会自动投放到教室大屏。'));
  }
  return `${pageHeading('媒体库','保存资源与向大屏投放是两项独立操作',button('上传资源','upload-media','primary','upload'))}${tabs}${content}`;
}

async function plans() {
  const rows=await api('/api/admin/display-plans');
  return `${pageHeading('展示计划','定时规则按日期、星期、时段和优先级执行',button('新建计划','new-plan','primary','plus'))}${rows.length?list(rows.map(p=>listRow({id:p.id,title:p.name,detail:`${p.plan_date||p.weekdays.map(d=>`周${weekdays[d-1]}`).join('、')} · ${p.start_time}–${p.end_time}`,meta:`${p.settings?.mode||'standard'} · 优先级 ${p.priority} · ${p.enabled?'启用':'已暂停'}`,actions:`${rowAction('编辑','edit-plan',p.id)}${rowAction(p.enabled?'暂停':'启用','toggle-plan',p.id)}${rowAction('删除','delete-plan',p.id,'danger')}`}))):emptyState('没有展示计划','为教室大屏配置定时展示规则。',button('新建计划','new-plan','primary','plus'))}`;
}

async function scenarios() {
  const rows=await api('/api/admin/display-scenarios');
  return `${pageHeading('教学场景','保存常用的大屏模式与主题组合',button('新建场景','new-scenario','primary','plus'))}${rows.length?list(rows.map(s=>listRow({id:s.id,title:s.name,detail:`${s.settings?.mode||'standard'} · ${s.settings?.theme||'dark'} · ${s.settings?.display_style==='apple'?'Apple':'经典'}`,actions:`${rowAction('应用','apply-scenario',s.id)}${rowAction('编辑','edit-scenario',s.id)}${rowAction('删除','delete-scenario',s.id,'danger')}`}))):emptyState('还没有场景预设','保存后可一键应用到明确选择的目标终端。',button('新建场景','new-scenario','primary','plus'))}`;
}

async function layouts() {
  const [rows,devices]=await Promise.all([api('/api/admin/information-layouts'),api('/api/admin/devices')]); state.devices=devices;
  return `${pageHeading('综合信息布局','布局保存与终端应用分开执行',button('新建布局','new-layout','primary','plus'))}${rows.length?list(rows.map(r=>listRow({id:r.id,title:r.name,detail:`${r.preset} · ${r.widgets.length} 个模块`,meta:`${r.active?'默认布局 · ':''}更新于 ${formatDate(r.updated_at)}`,actions:`${rowAction('预览','preview-layout',r.id)}${rowAction('应用到终端','apply-layout',r.id)}${rowAction('删除','delete-layout',r.id,'danger')}`}))):emptyState('没有已保存布局','创建布局后可以应用到明确选择的终端。',button('新建布局','new-layout','primary','plus'))}<div class="surface surface-pad"><h3>当前班级设备</h3><div class="filter-chips">${devices.length?devices.map(d=>chip(`${d.terminal_name||'大屏'} · ${statusLabel(d.online_state)}`)).join(''):'尚无已绑定终端'}</div><p class="helper-text">应用时由服务器分别保存终端配置；离线设备保留待上线应用状态。</p></div>`;
}

async function queue() {
  const [entries,queued]=await Promise.all([api('/api/admin/knowledge/entries?limit=100&offset=0'),api('/api/admin/queue')]);
  const ids=queued.map(x=>Number(x.id)); const all=entries.items||[];
  return `${pageHeading('展示队列','选择正式知识点并保存顺序',button('从知识库添加','knowledge'))}${section('当前队列',queued.length?list(queued.map((e,i)=>listRow({id:e.id,title:e.title||'未命名知识点',detail:`${formatDate(e.date)} · 第 ${i+1} 项`,actions:`${rowAction('上移','queue-up',e.id)}${rowAction('移除','queue-remove',e.id)}`}))):emptyState('展示队列为空','添加正式知识点后点击保存。'))}${section('可添加内容',all.length?list(all.filter(e=>!ids.includes(Number(e.id))).map(e=>listRow({id:e.id,title:e.title||'未命名知识点',detail:shortText(e.content,90),actions:rowAction('添加','queue-add',e.id)}))):emptyState('没有可添加的正式知识点'))}<div class="form-actions"><button class="button button--primary" data-action="save-queue">保存队列</button></div>`;
}

async function timers() {
  const result=await api('/api/admin/display/settings'); const s=result.settings||{}; state.data.set('display-settings',s);
  return `${pageHeading('课堂计时','计时状态由大屏展示配置管理',button('选择目标终端','choose-target','','device'))}<form id="timer-form" class="surface surface-pad form-grid"><label class="field"><span>类型</span><select name="timer_type">${[['countdown','倒计时'],['countup','正计时'],['focus','专注计时']].map(([v,l])=>option(v,l,s.timer_type||'countdown')).join('')}</select></label><label class="field"><span>展示方式</span><select name="timer_display_mode">${[['fullscreen','全屏'],['floating','悬浮']].map(([v,l])=>option(v,l,s.timer_display_mode||'fullscreen')).join('')}</select></label><label class="field field--full"><span>标题</span><input name="timer_title" maxlength="120" value="${attr(s.timer_title||'')}"></label><label class="field"><span>时长（分钟）</span><input name="duration_minutes" type="number" min="1" max="1440" value="${Math.max(1,Math.round(Number(s.countdown_duration_seconds||2700)/60))}"></label><div class="form-actions field--full"><button class="button button--primary" type="submit">开始计时</button><button class="button" type="button" data-action="timer-pause" ${['running','paused'].includes(s.timer_status)?'':'disabled'}>${s.timer_status==='paused'?'继续':'暂停'}</button><button class="button" type="button" data-action="timer-reset">重置</button><span>${chip(statusLabel(s.timer_status||'idle'),s.timer_status==='running'?'green':'')}</span></div></form><p class="helper-text">开始/暂停/重置将提交至当前选择的终端或班级默认展示配置。</p>`;
}

async function whiteboard() {
  const [board,status]=await Promise.all([api('/api/admin/whiteboard'),api('/api/admin/whiteboard/status')]);
  state.data.set('whiteboard',{document:board.document,revision:board.revision,ownership:board.ownership});
  const page=board.document?.pages?.find(p=>p.id===board.document.active_page_id)||board.document?.pages?.[0];
  return `${pageHeading('电子白板',`${status.ownership?.state||'状态未知'} · ${board.document?.pages?.length||1} 页`,button('退出白板','go-display','quiet','back'))}<div class="whiteboard-layout"><div class="whiteboard-toolbar glass tool-row"><select id="whiteboard-tool" class="select-control" aria-label="白板工具"><option value="ballpoint">画笔</option><option value="eraser">橡皮</option></select><label><span class="sr-only">颜色</span><input id="whiteboard-color" type="color" value="#111111" aria-label="画笔颜色"></label><select id="whiteboard-width" class="select-control" aria-label="笔画粗细"><option value="2">细</option><option value="4" selected>标准</option><option value="8">粗</option></select><select id="whiteboard-background" class="select-control" aria-label="页面背景">${[['white','白色'],['warm','暖白'],['gray','浅灰'],['green','浅绿'],['graphite','石墨'],['blue','浅蓝'],['grid','网格'],['lined','横线'],['dot','点阵']].map(([v,l])=>option(v,l,page?.background||'white')).join('')}</select><button class="button" data-action="whiteboard-undo">撤销</button><button class="button" data-action="whiteboard-clear">清空</button><button class="button" data-action="whiteboard-new-page">新建页</button><select id="whiteboard-page" class="select-control" aria-label="选择白板页">${(board.document?.pages||[]).map((p,i)=>option(p.id,`${i+1}. ${p.name}`,page?.id)).join('')}</select></div><div class="whiteboard-canvas-wrap"><canvas id="whiteboard-canvas" class="whiteboard-canvas" aria-label="白板绘图区域"></canvas></div><div class="inline-meta"><span>版本 ${Number(board.revision||0)}</span><span>${page?.strokes?.length||0} 笔</span><span>${status.ownership?.local_active?'大屏本地书写中':status.ownership?.remote_active?'远程白板连接中':status.ownership?.state==='DISCONNECTED'?'终端离线':'可连接'}</span></div></div>`;
}

async function search(params={}) {
  const q=params.q||''; const result=q?await api(`/api/admin/search/global?${queryParams({q})}`):{groups:[]};
  const routeForView = view => view === 'special-schedule' ? 'specialSchedule' : view;
  const groups=(result.groups||[]).map(g=>section(g.type,list((g.items||[]).map(item=>{const view=item.view;const route=routeForView(view);const action=view==='library'?'open-entry':view==='drafts'?'edit-draft':view==='scheduled'?'edit-scheduled':`go-${route}`;const id=view==='drafts'?item.date:item.id;return listRow({title:item.title||'未命名',detail:item.date?formatDate(item.date):'',meta:item.type,actions:rowAction('打开',action,id)});} )))).join('');
  return `${pageHeading('全局搜索','搜索知识内容、课程、任务及功能入口') }<label class="search-field">${icon('search')}<input id="global-query" type="search" value="${attr(q)}" placeholder="输入要查找的内容"></label>${q?groups||emptyState('没有匹配结果','尝试更短的关键词。'):emptyState('搜索 ClassNote','输入关键词后搜索内容和功能')}`;
}

async function settings() {
  let security=null; try{security=await api('/api/admin/security');}catch{}
  const navStyle=localStorage.getItem('classnote.admin-v2.nav')||'comfortable';
  return `${pageHeading('系统设置','偏好保存在当前浏览器；业务设置由服务端持久化')}${section('个性化',`<div class="setting-row"><div><strong>外观</strong><small>跟随系统、浅色或深色</small></div><select id="theme-select" class="select-control"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></div><div class="setting-row"><div><strong>底部导航</strong><small>所有状态仅显示图标</small></div><select id="nav-style-select" class="select-control"><option value="comfortable" ${navStyle==='comfortable'?'selected':''}>标准尺寸</option><option value="compact" ${navStyle==='compact'?'selected':''}>紧凑尺寸</option></select></div>`)}${section('安全与数据',`<div class="setting-row"><div><strong>管理员访问</strong><small>${security?security.has_password?'密码已设置':'尚未设置密码':'状态读取失败'}</small></div><button class="button" data-go="runtime">查看安全诊断</button></div>`)}${section('终端',`<div class="setting-row"><div><strong>管理班级与终端</strong><small>连接状态和设备选择不受页面切换影响</small></div><button class="button" data-go="devices">终端管理</button></div>`)}${section('关于与支持',`<div class="setting-row"><div><strong>帮助与版本</strong><small>当前版本 ${esc(document.querySelector('meta[name="classnote-version"]')?.content||'读取中')}</small></div><button class="button" data-go="about">关于 ClassNote</button></div>`)}`;
}

async function runtime() {
  const d=await api('/api/admin/runtime/diagnostics');
  const statusCard=(name,item)=>`<div class="setting-row"><div><strong>${esc(name)}</strong><small>${esc(item?.detail||'没有诊断信息')}</small></div>${chip(statusLabel(item?.status),item?.status==='normal'?'green':item?.status==='error'?'red':'orange')}</div>`;
  return `${pageHeading('运行环境','诊断仅显示服务端实际提供的信息',button('重新检测','reload','quiet','refresh'))}<div class="inline-meta"><span>检查时间 ${new Date(d.checked_at).toLocaleString('zh-CN')}</span><span>${d.application?.secure_transport?'HTTPS':'HTTP'}</span></div>${section('服务状态',statusCard('应用服务',d.application)+statusCard('数据库',d.database)+statusCard('媒体存储',d.media)+statusCard('实时通道',d.realtime)+statusCard('主机资源',d.runtime))}<div class="surface surface-pad"><div><strong>访问地址</strong><p class="code-text">${esc(d.application?.public_base_url||location.origin)}</p></div><p class="helper-text">主机 CPU 和内存指标只有部署适配器提供时才会显示；未提供的数据不会估算。</p></div>`;
}

async function help() { return `${pageHeading('帮助中心','ClassNote 操作指南')}${section('常见操作',`<details class="help-item"><summary>如何绑定教室大屏？</summary><p>在大屏打开配对页面，管理端进入终端管理并输入配对码。绑定后需要等待终端心跳确认在线。</p></details><details class="help-item"><summary>保存媒体会立即投放吗？</summary><p>不会。上传仅保存资源；需要通过预览或播放队列明确选择目标终端后才会投放。</p></details><details class="help-item"><summary>如何区分草稿和正式记录？</summary><p>草稿保存在草稿箱，不会出现在正式知识库；发布后可通过历史版本查看文本变更。</p></details>`)}${section('系统链接',`<button class="button" data-go="about">关于 ClassNote</button><a class="button" href="/display.html" target="_blank" rel="noreferrer">打开教室大屏</a>`)}`; }
async function about() { return `${pageHeading('关于 ClassNote','classnote')}${section('产品信息',`<div class="surface surface-pad"><strong class="brand-word">classnote</strong><p>版本 ${esc(document.querySelector('meta[name="classnote-version"]')?.content||'未知')} · 构建 ${esc(document.querySelector('meta[name="classnote-build"]')?.content||'未知')}</p><p class="helper-text">服务器状态与运行环境诊断请查看系统设置中的运行环境页面。</p></div>`)}${section('帮助',`<button class="button" data-go="help">帮助中心</button><a class="button" href="/privacy.html">隐私说明</a>`)}`; }

export async function renderRoute(route, params={}) {
  switch (route) {
    case 'overview': return overview();
    case 'knowledge': return knowledge(params);
    case 'editor': return editor(params);
    case 'drafts': case 'scheduled': case 'trash': return contentBucket(route);
    case 'classes': return classes();
    case 'devices': return devices();
    case 'display': return display();
    case 'courses': return courses();
    case 'specialSchedule': return specialSchedule();
    case 'tasks': return tasks(params);
    case 'announcements': return announcements(params);
    case 'timers': return timers();
    case 'media': return media(params);
    case 'plans': return plans();
    case 'scenarios': return scenarios();
    case 'whiteboard': return whiteboard();
    case 'layouts': return layouts();
    case 'queue': return queue();
    case 'search': return search(params);
    case 'settings': return settings();
    case 'runtime': return runtime();
    case 'help': return help();
    case 'about': return about();
    case 'features': return `${pageHeading('功能中心','按内容、教学和设备展示管理功能')}<label class="search-field">${icon('search')}<input id="feature-query" type="search" placeholder="搜索功能"></label>${featureTiles()}`;
    default: return `${pageHeading(routes[route]?.title||'ClassNote')}${errorState('该页面暂不可用。')}`;
  }
}

export { rowAction, option, dateToday, statusLabel, weekdays, errorPage, loadingState, emptyState, pageHeading, section, chip, list, stat, field, icon, $, esc, attr, button, iconButton, formatDate, shortText, primaryTabs };

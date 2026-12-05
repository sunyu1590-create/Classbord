import { api } from './api.js';
import { routes, featureGroups, primaryTabs } from './routes.js';
import { state, readStored } from './state.js';
import { icon, availableIcons } from './icons.js';
import { $, esc, attr, button, iconButton, pageHeading, section, collapsibleSection, settingsRow, chip, emptyState, errorState, loadingState, listRow, field, formatDate, shortText } from './components.js';

const moneyless = value => Number(value || 0).toLocaleString('zh-CN');
const dateToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
const hexLuminance = value => { const match=/^#([0-9a-f]{6})$/i.exec(String(value||''));if(!match)return 0;const channels=[0,2,4].map(offset=>parseInt(match[1].slice(offset,offset+2),16)/255).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722; };
const clockTextColor = (value, fallback, darkSurface) => darkSurface && String(value||fallback).toUpperCase()===fallback.toUpperCase() ? (fallback==='#F2F2F2'?'#1C1C1E':'#4D4D52') : value||fallback;
const weekdays = ['一','二','三','四','五','六','日'];
const statusLabel = value => ({ online:'在线', unstable:'连接不稳定', offline:'离线', bound:'已绑定', active:'启用', archived:'已归档', open:'进行中', done:'已完成', draft:'草稿', scheduled:'待展示', published:'展示中', paused:'已暂停', expired:'已结束', pending:'待发布', conflict:'冲突', idle:'未开始', running:'计时中', finished:'已结束', standard:'知识展示', immersive:'沉浸式教学', information:'综合信息', desktop_clock:'桌面时钟', media:'媒体展示', whiteboard:'电子白板', countdown:'课堂计时' }[String(value || '').toLowerCase()] || String(value || '状态未知'));
const announcementCategoryLabel = value => ({ daily:'日常通知', important:'重要通知', exam:'考试安排', schedule:'日程安排', event:'活动通知', urgent:'紧急通知' }[String(value || '').toLowerCase()] || '日常通知');
const announcementPriorityLabel = value => ({ normal:'普通优先级', important:'重要优先级', urgent:'紧急优先级' }[String(value || '').toLowerCase()] || '普通优先级');
const announcementStyleLabel = value => ({ legacy:'旧版显示', banner:'顶部横幅', fullscreen:'全屏公告', ticker:'滚动字幕', widget:'信息栏组件', admin_only:'仅管理端' }[String(value || '').toLowerCase()] || '旧版显示');
const commandTypeLabel = value => ({ settings:'展示设置更新', control:'展示内容切换', countdown:'课堂计时控制', media:'媒体播放控制', whiteboard:'白板同步' }[String(value || '').toLowerCase()] || '终端任务');
const commandStatusLabel = value => ({ pending:'等待终端确认', received:'终端已接收', applied:'终端已应用', expired:'确认超时', failed:'执行失败', unassigned:'未指定目标' }[String(value || '').toLowerCase()] || '状态未知');
const list = rows => `<div class="grouped-list">${rows.join('')}</div>`;
const rowAction = (label, action, id = '', variant = '') => `<button class="row-action ${variant ? `row-action--${variant}` : ''}" data-action="${attr(action)}" ${id ? `data-id="${attr(id)}"` : ''}>${esc(label)}</button>`;
const stat = (label, value, foot = '') => `<article class="surface stat-card"><div class="stat-card__label">${esc(label)}</div><div class="stat-card__value">${esc(value)}</div>${foot ? `<div class="stat-card__foot">${esc(foot)}</div>` : ''}</article>`;
const option = (value, label, selected) => `<option value="${attr(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`;
const routeTabs = (items, current) => `<nav class="route-tabs" aria-label="子页面">${items.map(([id,label]) => `<button class="route-tab" data-go="${attr(id)}" aria-current="${id === current ? 'page' : 'false'}">${esc(label)}</button>`).join('')}</nav>`;
const errorPage = error => errorState(error?.message || '读取数据失败。', 'reload');
const queryParams = params => { const q = new URLSearchParams(); for (const [k,v] of Object.entries(params)) if (v !== '' && v != null) q.set(k, String(v)); return q.toString(); };

function featureTiles() {
  return `<div class="feature-groups">${featureGroups.map(group => `<section class="feature-group" data-feature-group><h2 class="feature-group__title">${esc(group.title)}</h2><div class="feature-list">${group.items.map(([id,label,keywords]) => {
    const route = routes[id];
    return `<button class="feature-row" data-go="${attr(id)}" data-search="${attr(`${label} ${keywords}`)}"><span class="feature-row__icon">${icon(route?.icon || 'grid')}</span><span class="feature-row__label">${esc(label)}</span>${icon('chevron','feature-row__chevron')}</button>`;
  }).join('')}</div></section>`).join('')}</div>`;
}

async function overview() {
  const [dashResult, scheduledResult, coursesResult, tasksResult, announcementsResult] = await Promise.allSettled([
    api('/api/admin/dashboard'), api('/api/admin/scheduled'), api('/api/admin/courses'),
    api('/api/admin/tasks?view=active'), api('/api/admin/announcements')
  ]);
  if (dashResult.status === 'rejected') throw dashResult.reason;
  const dash = dashResult.value;
  const scheduled = scheduledResult.status === 'fulfilled' ? scheduledResult.value : null;
  const courses = coursesResult.status === 'fulfilled' ? coursesResult.value : null;
  const tasks = tasksResult.status === 'fulfilled' ? tasksResult.value : null;
  const announcements = announcementsResult.status === 'fulfilled' ? announcementsResult.value : null;
  const weekdayName = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(new Date());
  const weekday = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[weekdayName] || 1;
  const todayCourses = courses?.filter(course => Number(course.weekday) === weekday)
    .sort((a,b) => String(a.start_time).localeCompare(String(b.start_time))) || [];
  const activeTasks = tasks?.filter(task => task.status === 'open').slice(0, 5) || [];
  const visibleAnnouncements = announcements?.filter(item => ['published','scheduled'].includes(item.status) &&
    (!item.expires_at || Date.parse(item.expires_at) > Date.now())).slice(0, 4) || [];
  const recent = (dash.recent || []).map(entry => listRow({ title: entry.title || '未命名知识点', detail: shortText(entry.content, 100), meta: `${formatDate(entry.date)} · 更新于 ${formatDate(entry.updated_at)}`, id: entry.id, actions: rowAction('打开', 'open-entry', entry.id) }));
  const todayKnowledge = dash.today_entry
    ? `<article class="surface surface-pad"><div class="inline-meta">${chip('今日知识点','blue')}<span>${formatDate(dash.today_entry.date)}</span></div><h3>${esc(dash.today_entry.title || '今日知识点')}</h3><p class="prewrap">${esc(shortText(dash.today_entry.content, 320))}</p><div class="form-actions">${rowAction('查看全文','open-entry',dash.today_entry.id)}${rowAction('编辑','edit-entry',dash.today_entry.id)}</div></article>`
    : emptyState('今天还没有正式知识点','你可以新建内容，保存草稿或安排定时发布。',button('新建知识点','new-entry','primary','plus'));
  const courseContent = courses === null ? errorState(coursesResult.reason?.message || '课程数据暂时无法读取。','reload')
    : todayCourses.length ? list(todayCourses.map(course => listRow({id:course.id,title:course.title,detail:course.notes||'',meta:`${course.start_time}–${course.end_time}`,actions:rowAction('查看课程表','go-courses')})))
      : emptyState('今天没有课程安排','班级周课程表没有为今天安排课程。',button('打开课程表','courses'));
  const taskContent = tasks === null ? errorState(tasksResult.reason?.message || '学习任务暂时无法读取。','reload')
    : activeTasks.length ? list(activeTasks.map(task => listRow({id:task.id,title:task.title,detail:shortText(task.content,90),meta:task.due_date?`截止 ${formatDate(task.due_date)}`:'无截止日期',actions:rowAction('查看任务','go-tasks')})))
      : emptyState('没有待完成任务','新任务会显示在这里。',button('新建任务','new-task','quiet','plus'));
  const announcementContent = announcements === null ? errorState(announcementsResult.reason?.message || '班级公告暂时无法读取。','reload')
    : visibleAnnouncements.length ? list(visibleAnnouncements.map(item => listRow({id:item.id,title:item.title,detail:shortText(item.content,90),meta:`${item.status==='scheduled'?'待展示':'有效'}${item.scheduled_at?` · ${new Date(item.scheduled_at).toLocaleString('zh-CN')}`:''}`,actions:rowAction('查看公告','go-announcements')})))
      : emptyState('暂无有效公告','新建或定时发布的公告会显示在这里。',button('新建公告','new-announcement','quiet','plus'));
  const recentContent = recent.length ? list(recent) : emptyState('暂无知识记录','新建的正式内容会显示在这里。');
  return `${pageHeading('总览', state.session?.active_class?.name || 'ClassNote 管理工作台')}
    <div class="grid grid--3 overview-stat-grid">${stat('正式知识点',moneyless(dash.total),'当前班级')}${stat('草稿',moneyless(dash.drafts),'尚未发布')}${stat('待发布',scheduled?moneyless(scheduled.length):'暂不可用',scheduled?'定时内容':'列表读取失败')}</div>
    <div class="overview-workspace"><div>${section('今日知识点',todayKnowledge)}${section('今日课程',courseContent)}${section('近期教学安排',taskContent)}${section('班级公告',announcementContent)}</div><aside>${section('快速开始',`<div class="quick-create-grid"><button class="quick-create-item" data-action="new-entry">${icon('fileEdit')}<span>知识点</span></button><button class="quick-create-item" data-action="new-task">${icon('task')}<span>学习任务</span></button><button class="quick-create-item" data-action="new-announcement">${icon('bell')}<span>班级公告</span></button></div>`)}${section('最近更新',recentContent)}</aside></div>`;
}

async function knowledge(params = {}) {
  const listKeys = ['q','subject_id','tag_id','from','to','favorite','pinned','sort','offset'];
  const hasListState = params.view === 'published' || listKeys.some(key => params[key] !== undefined && params[key] !== '');
  if (!hasListState) {
    const counts = await api('/api/admin/knowledge/counts');
    const categories = [
      ['knowledge?view=published','正式记录','published','book'],
      ['drafts','草稿','drafts','fileEdit'],
      ['scheduled','待发布','scheduled','clock'],
      ['trash','回收站','trash','trash']
    ];
    return `${pageHeading('知识库', state.session?.active_class?.name || '当前班级', button('新建知识点','new-entry','primary','plus'))}<div class="knowledge-category-grid">${categories.map(([route,label,key,glyph]) => `<button class="knowledge-category" data-go="${attr(route)}"><span class="knowledge-category__icon">${icon(glyph)}</span><span class="knowledge-category__label">${esc(label)}</span><strong class="knowledge-category__count">${moneyless(counts[key])}</strong>${icon('chevron','knowledge-category__chevron')}</button>`).join('')}</div>`;
  }
  const q = params.q || '';
  const metaPromise = api('/api/admin/knowledge/metadata');
  const dataPromise = api(`/api/admin/knowledge/entries?${queryParams({q,subject_id:params.subject_id,tag_id:params.tag_id,from:params.from,to:params.to,favorite:params.favorite,pinned:params.pinned,sort:params.sort||'updated',limit:40,offset:params.offset||0})}`);
  const [meta,data] = await Promise.all([metaPromise,dataPromise]);
  const entries = data.items || [];
  state.data.set('knowledge-metadata',meta);
  const activeFilters=[params.subject_id,params.tag_id,params.from,params.to,params.favorite==='1',params.pinned==='1'].filter(Boolean).length;
  const filters = `<div class="knowledge-toolbar"><label class="search-field knowledge-search">${icon('search')}<input id="knowledge-query" type="search" value="${attr(q)}" placeholder="搜索标题、正文、学科或标签" autocomplete="off"></label><button class="icon-button knowledge-filter-button" data-action="knowledge-filters" aria-label="筛选${activeFilters?`，已启用 ${activeFilters} 项`:''}" title="筛选">${icon('filter')}${activeFilters?`<span class="filter-count">${activeFilters}</span>`:''}</button></div>`;
  const rows = entries.map(entry => {
    const tags = [...(entry.subject_name ? [chip(entry.subject_name,'blue')] : []), ...(entry.tags||[]).slice(0,3).map(tag=>chip(tag.name || tag))].join('');
    return listRow({ id:entry.id, title:entry.title || '未命名知识点', detail:shortText(entry.content,140), meta:`${formatDate(entry.date)}${tags ? ` · ${tags}` : ''}${entry.pinned ? ` ${chip('置顶','orange')}` : ''}${entry.favorite ? ` ${chip('收藏','blue')}` : ''}`, actions:`<button class="row-icon" data-action="entry-menu" data-id="${attr(entry.id)}" aria-label="${attr(entry.title||'知识点')}更多操作" title="更多操作">${icon('moreVertical')}</button>` });
  });
  return `${pageHeading('正式记录', `${moneyless(data.total)} 条`, `${button('新建知识点','new-entry','primary','plus')} ${iconButton('更多知识库功能','knowledge-tools','more')}`)}${filters}<div class="knowledge-subnav"><div class="segmented" role="tablist" aria-label="知识内容状态"><button type="button" data-go="knowledge?view=published" aria-current="page">正式记录</button><button type="button" data-go="drafts">草稿</button><button type="button" data-go="scheduled">待发布</button></div><span class="knowledge-result-count">${entries.length}${data.has_more?' 条 · 更多结果':''}</span></div>${entries.length?list(rows):emptyState(q?'没有匹配的知识记录':'还没有知识记录',q?'调整关键词或筛选条件后重试。':'正式知识点、草稿和待发布内容会分别管理。')}${data.has_more?`<div class="pagination"><button class="button" data-action="knowledge-more" data-offset="${Number(params.offset||0)+entries.length}">加载更多</button></div>`:''}`;
}

async function editor(params={}) {
  const entryPromise = params.id ? api(`/api/admin/entries/${encodeURIComponent(params.id)}`)
    : params.draft ? api(`/api/admin/drafts/${encodeURIComponent(params.draft)}`)
      : params.scheduled ? api(`/api/admin/scheduled/${encodeURIComponent(params.scheduled)}`) : Promise.resolve(null);
  const [meta,entry] = await Promise.all([api('/api/admin/knowledge/metadata'),entryPromise]);
  state.data.set('editing-entry',entry);
  const tags=(meta.tags||[]).map(t=>`<label class="tag-choice"><input type="checkbox" name="tag_ids" value="${attr(t.id)}" ${(entry?.tag_ids||[]).map(String).includes(String(t.id))?'checked':''}><span>${esc(t.name)}</span></label>`).join('');
  return `<form id="knowledge-form" class="surface surface-pad form-grid"><input type="hidden" name="id" value="${attr(params.id?entry?.id||'':'')}"><input type="hidden" name="draft_date" value="${attr(params.draft?entry?.date||'':'')}"><input type="hidden" name="scheduled_id" value="${attr(params.scheduled?entry?.id||'':'')}"><label class="field"><span>记录日期</span><input name="date" type="date" required value="${attr(entry?.date||dateToday())}"></label><label class="field field--full"><span>标题</span><input name="title" maxlength="300" required value="${attr(entry?.title||'')}" placeholder="为今天的知识点命名"></label><div class="field field--full"><span>正文 · 支持 Markdown 与 LaTeX 公式</span><div class="editor-tools" role="toolbar" aria-label="正文格式"><button type="button" data-format="bold" aria-label="粗体"><strong>B</strong></button><button type="button" data-format="italic" aria-label="斜体"><em>I</em></button><button type="button" data-format="heading" aria-label="标题">H</button><button type="button" data-format="ul" aria-label="无序列表">•≡</button><button type="button" data-format="ol" aria-label="有序列表">1≡</button><button type="button" data-format="quote" aria-label="引用">❞</button><button type="button" data-format="code" aria-label="代码">&lt;/&gt;</button><button type="button" data-format="link" aria-label="链接">↗</button><span class="tool-divider"></span><button type="button" data-action="attach-editor-media" data-kind="image">插入图片</button><button type="button" data-action="attach-editor-media" data-kind="video">插入视频</button><button type="button" data-action="attach-editor-media" data-kind="pdf">插入 PDF</button><span class="editor-tools__spacer"></span><button type="button" class="button button--quiet" data-action="preview-entry">预览</button></div><textarea id="knowledge-content" name="content" rows="14" maxlength="100000" required placeholder="支持换行、Markdown 与 $\LaTeX$ 公式">${esc(entry?.content||'')}</textarea><input id="editor-media-file" type="file" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,application/pdf" hidden><small id="editor-media-status" class="helper-text" aria-live="polite"></small></label><div class="field field--full"><span>标签</span><div class="filter-chips">${tags || '<span class="helper-text">还没有标签，可在知识库管理中添加。</span>'}</div></div><div class="form-actions field--full"><button type="button" class="button" data-action="save-draft">保存草稿</button><button type="button" class="button" data-action="schedule-entry">定时发布</button><button type="submit" class="button button--primary">${params.id?'保存修改':'发布知识点'}</button></div></form>`;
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
  return `${pageHeading('终端管理',`${rows.filter(r=>r.online_state==='online').length} 台在线 / ${rows.length} 台已绑定`,`${button('刷新','reload','quiet','refresh')} ${button('绑定终端','pair-device','primary','plus')}`)}<div class="toolbar-row"><label class="search-field">${icon('search')}<input type="search" id="device-query" placeholder="搜索终端名称"></label><button class="button" data-action="choose-target">控制目标 · ${esc(state.targetId?rows.find(d=>d.terminal_id===state.targetId)?.terminal_name||'已选终端':'未选择')}</button></div>${rows.length?list(rows.map(d=>listRow({id:d.terminal_id,title:d.terminal_name||'教室大屏',detail:`${statusLabel(d.online_state)} · ${statusLabel(d.device_display?.mode||d.terminal?.mode||'未知模式')}`,meta:`${d.terminal?.resolution||'分辨率未知'} · ${d.last_seen?`最近连接 ${new Date(d.last_seen).toLocaleString('zh-CN')}`:'尚未连接'}`,actions:`${d.terminal?.mode?rowAction('选择控制','select-target',d.terminal_id):''}${rowAction('改名','rename-device',d.terminal_id)}${rowAction('更多','device-menu',d.terminal_id)}`}))):emptyState('当前班级没有绑定终端','在大屏端打开配对页，再输入配对码。',button('绑定终端','pair-device','primary','plus'))}`;
}

async function display() {
  const [saved,status,devices,queue,osSystem] = await Promise.all([api('/api/admin/display/settings'),api('/api/admin/display/status'),api('/api/admin/devices'),api('/api/admin/queue'),api('/api/admin/display-os/system')]);
  const displayOsActive=osSystem.active_system==='display-os';
  const [osConfig,osApps,snapshotList,automationList] = displayOsActive
    ? await Promise.all([api('/api/admin/display-os/config'),api('/api/admin/display-os/apps'),api('/api/admin/display-os/snapshots').catch(()=>({snapshots:[]})),api('/api/admin/display-automation/terminals').catch(()=>({terminals:[]}))])
    : [{settings:{},revision:0},{apps:[],runtime:null}, {snapshots:[]}, {terminals:[]}];
  state.devices=devices; state.data.set('display-settings',saved.settings||{});
  if(displayOsActive) state.data.set('display-os-config',osConfig); else state.data.delete('display-os-config');
  const settings=saved.settings||{}; const selected=devices.find(d=>d.terminal_id===state.targetId);
  const previewQuery=new URLSearchParams({preview:'1',class_id:state.classId||'default',...(state.targetId?{terminal_id:state.targetId}:{})}).toString();
  const [reportedWidth,reportedHeight]=String(selected?.terminal?.resolution||'1920x1080').split(/[x×:]/).map(Number);
  const hasReportedResolution=Number.isFinite(reportedWidth/reportedHeight)&&reportedWidth>0&&reportedHeight>0;
  const screenWidth=hasReportedResolution?reportedWidth:1920,screenHeight=hasReportedResolution?reportedHeight:1080;
  const screenRatio=`${screenWidth} / ${screenHeight}`;
  const displayState=selected?`${statusLabel(selected.online_state)}${selected.online_state!=='online'&&selected.last_seen?` · 最近在线 ${new Date(selected.last_seen).toLocaleString('zh-CN')}`:''}`:'当前显示班级默认配置';
  const styleName=settings.display_style==='apple'?'Apple 风格':'经典风格';
  const styleSummary=`${styleName} · ${selected?.terminal_name||'班级默认配置'}`;
  const savedMotionEffect=settings.display_transition_effect||'spatial-reflow';
  const motionEffectId=window.ClassNoteDisplayMotion?.effectId(savedMotionEffect)||'spatial-reflow';
  const transitionLabel=window.ClassNoteDisplayMotion?.definitions.find(item=>item.id===motionEffectId)?.name||(savedMotionEffect==='fade'?'基础叠化（旧配置）':'兼容动效');
  const motionProfileLabel={adaptive:'自适应',cinematic:'影院',balanced:'均衡',performance:'性能',off:'关闭'}[settings.display_motion_profile||'adaptive'];
  const configSummary=`${statusLabel(settings.theme||'dark')} · 标题 ${Number(settings.title_size||58)}px · 正文 ${Number(settings.body_size||30)}px · ${transitionLabel}转场 · ${motionProfileLabel}动效 · 时钟${settings.show_clock===false?'关闭':'开启'} · 自动翻页${settings.auto_page_turn?'开启':'关闭'}`;
  const command=status?.pending_command||status?.latest_command||null;
  const systemName=value=>value==='display-os'?'Display OS':'Classic OS';
  const systemStateLabel=osSystem.last_error?`切换失败：${osSystem.last_error}`:osSystem.status==='switching'?'正在切换，等待终端确认':osSystem.status==='offline-pending'?'终端离线，重连后切换':osSystem.status==='unselected'?'尚未选择终端':'运行中';
  const systemSummary=`${systemName(osSystem.active_system)}${osSystem.desired_system!==osSystem.active_system?` → ${systemName(osSystem.desired_system)}`:''} · ${systemStateLabel}`;
  const displayOsSettings=osConfig.settings||{};
  const displayOsRuntime=osApps.runtime||null;
  const displayOsWindow=osApps.window_state||null;
  const displayOsOnline=osApps.terminal?.online===true;
  const displayOsAppSummary=!state.targetId?'先选择目标终端':osSystem.active_system!=='display-os'?'当前终端运行 Classic OS':!displayOsRuntime?'终端尚未上报新版协议与应用清单':`${displayOsOnline?'在线':'离线'} · ${displayOsRuntime.system_version||'版本未知'} · 协议 ${displayOsRuntime.protocol_version??'未知'}`;
  const displayOsCaps=new Set(displayOsRuntime?.capabilities||[]);
  const displayOsMainAppId=osApps.current_app||displayOsWindow?.main_app||'home';
  const displayOsFocusedAppId=osApps.focused_app||displayOsMainAppId;
  const displayOsCurrentApp=(osApps.apps||[]).find(app=>app.id===displayOsFocusedAppId)?.name||'未知';
  const displayOsLayouts=[['side-by-side','左右分屏','windows.side-by-side'],['stacked','上下分屏','windows.stacked'],['floating','悬浮窗口','windows.floating'],['pip','画中画','windows.picture-in-picture'],['secondary-maximized','副窗口最大化','windows.multiwindow']];
  const displayOsWindowContent=displayOsCaps.has('windows.multiwindow')?`<div class="display-os-window-summary"><strong>主窗口：${esc((osApps.apps||[]).find(app=>app.id===displayOsMainAppId)?.name||'桌面')}</strong><span>${displayOsWindow?.secondary_app?`副窗口：${esc((osApps.apps||[]).find(app=>app.id===displayOsWindow.secondary_app)?.name||displayOsWindow.secondary_app)} · ${esc(displayOsWindow.layout||'single')}${displayOsWindow.secondary_minimized?' · 已最小化':''} · 焦点：${displayOsFocusedAppId===displayOsWindow.secondary_app?'副窗口':'主窗口'}`:'当前没有副窗口'}</span></div><div class="display-os-control-row"><label class="field"><span>打开副窗口</span><select id="display-os-secondary-app">${(osApps.apps||[]).filter(app=>app.installed&&app.windowable&&app.id!==displayOsMainAppId).map(app=>option(app.id,app.name)).join('')||'<option value="">没有可用副窗口应用</option>'}</select></label><button class="button" data-action="display-os-window-control" data-operation="open-secondary" ${displayOsOnline&&displayOsCaps.has('windows.multiwindow')&&!displayOsWindow?.secondary_app&&(osApps.apps||[]).some(app=>app.installed&&app.windowable&&app.id!==displayOsMainAppId)?'':'disabled'}>打开副窗口</button></div><div class="display-os-window-actions">${displayOsLayouts.map(([layout,label,cap])=>`<button class="button button--quiet" data-action="display-os-window-control" data-operation="layout" data-layout="${layout}" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has(cap)?'':'disabled'} aria-pressed="${displayOsWindow?.layout===layout}">${label}</button>`).join('')}</div><div class="display-os-window-actions"><button class="button button--quiet" data-action="display-os-window-control" data-operation="focus-main" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has('windows.focus')?'':'disabled'}>主窗口置前</button><button class="button button--quiet" data-action="display-os-window-control" data-operation="focus" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has('windows.focus')?'':'disabled'}>副窗口置前</button><button class="button button--quiet" data-action="display-os-window-control" data-operation="promote-secondary" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has('windows.promote')?'':'disabled'}>副窗口升为主应用</button><button class="button button--quiet" data-action="display-os-window-control" data-operation="minimize" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has('windows.minimize')&&!displayOsWindow.secondary_minimized?'':'disabled'}>最小化</button><button class="button button--quiet" data-action="display-os-window-control" data-operation="restore" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has('windows.minimize')&&displayOsWindow.secondary_minimized?'':'disabled'}>恢复</button><button class="button button--quiet" data-action="display-os-window-control" data-operation="close-secondary" ${displayOsOnline&&displayOsWindow?.secondary_app&&displayOsCaps.has('windows.close')?'':'disabled'}>关闭副窗口</button></div>${displayOsWindow?.recent_apps?.length?`<div class="display-os-recent-apps"><strong>最近使用</strong>${displayOsWindow.recent_apps.map(id=>{const app=(osApps.apps||[]).find(item=>item.id===id);return app?`<span>${esc(app.name)}${id===displayOsMainAppId?' · 主窗口':id===displayOsWindow.secondary_app?' · 副窗口':''}</span>`:''}).join('')}</div>`:''}`:emptyState('终端尚未报告多窗口控制能力','更新 Display OS 终端后重新连接即可读取能力。');
  const displayOsAppControls=displayOsFocusedAppId==='knowledge'&&displayOsCaps.has('apps.knowledge.navigate')?`<button class="button" data-action="display-os-app-control" data-app-id="knowledge" data-operation="previous" ${displayOsOnline?'':'disabled'}>上一条知识点</button><button class="button" data-action="display-os-app-control" data-app-id="knowledge" data-operation="next" ${displayOsOnline?'':'disabled'}>下一条知识点</button>`:displayOsFocusedAppId==='information'&&displayOsCaps.has('apps.information.refresh')?`<button class="button" data-action="display-os-app-control" data-app-id="information" data-operation="refresh" ${displayOsOnline?'':'disabled'}>刷新综合信息</button>`:displayOsFocusedAppId==='courses'&&displayOsCaps.has('apps.courses.view')?`<button class="button" data-action="display-os-app-control" data-app-id="courses" data-operation="set-view" data-value="week" ${displayOsOnline?'':'disabled'}>完整周</button><button class="button" data-action="display-os-app-control" data-app-id="courses" data-operation="set-view" data-value="today" ${displayOsOnline?'':'disabled'}>今天</button><button class="button" data-action="display-os-app-control" data-app-id="courses" data-operation="set-view" data-value="next" ${displayOsOnline?'':'disabled'}>下一教学日</button>`:displayOsFocusedAppId==='clock'&&displayOsCaps.has('apps.clock.control')?`<div class="display-os-clock-remote"><strong>样式</strong><div>${[['digital','极简数字'],['flip','翻页'],['analog','模拟表盘'],['oversized','超大数字'],['wallpaper','壁纸时钟'],['pixel','像素时钟'],['outline','轮廓时钟'],['information','信息时钟']].map(([value,label])=>`<button class="button button--quiet" data-action="display-os-app-control" data-app-id="clock" data-operation="set-style" data-value="${value}" ${displayOsOnline?'':'disabled'}>${label}</button>`).join('')}</div><strong>动效</strong><div>${[['roll','数字滚动'],['flip','机械翻页'],['crossfade','叠化'],['blur','模糊'],['elastic','弹性缩放'],['none','无动画']].map(([value,label])=>`<button class="button button--quiet" data-action="display-os-app-control" data-app-id="clock" data-operation="set-effect" data-value="${value}" ${displayOsOnline?'':'disabled'}>${label}</button>`).join('')}</div></div>`:displayOsFocusedAppId==='announcements'&&displayOsCaps.has('apps.announcements.refresh')?`<button class="button" data-action="display-os-app-control" data-app-id="announcements" data-operation="refresh" ${displayOsOnline?'':'disabled'}>刷新班级公告</button>`:displayOsFocusedAppId==='timer'&&displayOsCaps.has('apps.timer.control')?`<button class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="start" ${displayOsOnline?'':'disabled'}>开始</button><button class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="pause" ${displayOsOnline?'':'disabled'}>暂停</button><button class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="resume" ${displayOsOnline?'':'disabled'}>继续</button><button class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="reset" ${displayOsOnline?'':'disabled'}>重置</button><button class="button button--quiet" data-action="display-os-app-control" data-app-id="timer" data-operation="end" ${displayOsOnline?'':'disabled'}>结束</button>`:displayOsFocusedAppId==='media'&&displayOsCaps.has('apps.media.control')?`<span class="helper-text">${osApps.media_state?.count?`第 ${Number(osApps.media_state.index)+1}/${Number(osApps.media_state.count)} 项 · ${osApps.media_state.kind==='video'?(osApps.media_state.playing?'播放中':'已暂停'):osApps.media_state.kind==='image'?'图片':'PDF/其他资源'}`:'媒体队列为空'}</span><button class="button" data-action="display-os-app-control" data-app-id="media" data-operation="previous" ${displayOsOnline&&Number(osApps.media_state?.count)>0?'':'disabled'}>上一项</button><button class="button" data-action="display-os-app-control" data-app-id="media" data-operation="next" ${displayOsOnline&&Number(osApps.media_state?.count)>0?'':'disabled'}>下一项</button>${osApps.media_state?.kind==='video'?`<button class="button" data-action="display-os-app-control" data-app-id="media" data-operation="${osApps.media_state.playing?'pause':'play'}" ${displayOsOnline?'':'disabled'}>${osApps.media_state.playing?'暂停':'播放'}</button>`:''}`:'';
  const displayOsAppSpecific=displayOsAppControls?`<div class="display-os-app-controls"><strong>${esc(displayOsCurrentApp)}专属遥控</strong><div>${displayOsAppControls}</div></div>`:'';
  const displayOsCatalog=['knowledge','information','courses','clock','whiteboard','media','timer','announcements'];
  const displayOsNames={knowledge:'知识展示',information:'综合信息',courses:'课程表',clock:'桌面时钟',whiteboard:'电子白板',media:'媒体播放器',timer:'课堂计时',announcements:'班级公告'};
  const displayOsOrderGroup=(title,name,values)=>`<fieldset class="display-os-order-group"><legend>${title}</legend>${displayOsCatalog.map((id,index)=>`<div class="display-os-order-row" data-order-row data-app-id="${id}"><label><input type="checkbox" name="${name}" value="${id}" ${values.includes(id)?'checked':''}><span>${displayOsNames[id]}</span></label><div><button type="button" class="icon-button" data-action="display-os-order-move" data-direction="up" aria-label="${displayOsNames[id]}上移" ${index===0?'disabled':''}>↑</button><button type="button" class="icon-button" data-action="display-os-order-move" data-direction="down" aria-label="${displayOsNames[id]}下移" ${index===displayOsCatalog.length-1?'disabled':''}>↓</button></div></div>`).join('')}</fieldset>`;
  const displayOsAppContent=displayOsRuntime
    ? `<div class="display-os-runtime-summary"><span>${chip(displayOsOnline?'Display OS 在线':'Display OS 离线',displayOsOnline?'green':'orange')}</span><span>主窗口：${esc((osApps.apps||[]).find(app=>app.id===displayOsMainAppId)?.name||'桌面')} · 焦点：${esc(displayOsCurrentApp)}</span><span>版本 ${esc(displayOsRuntime.system_version||'未知')} · 协议 ${esc(String(displayOsRuntime.protocol_version??'未知'))}</span></div><div class="display-os-app-grid" aria-label="已注册的 Display OS 应用">${(osApps.apps||[]).map(app=>`<button type="button" class="display-os-app-launch" data-action="open-display-os-app" data-app-id="${attr(app.id)}" ${app.remotely_openable&&displayOsOnline&&osSystem.active_system==='display-os'?'':'disabled'}><span>${icon(app.id==='whiteboard'?'board':app.id==='clock'?'clock':app.id==='courses'?'calendar':app.id==='settings'?'settings':app.id==='diagnostics'?'file':app.id==='media'?'image':app.id==='scenes'?'layers':app.id==='knowledge'?'book':app.id==='information'?'grid':app.id==='announcements'?'bell':app.id==='timer'?'play':'monitor')}</span><strong>${esc(app.name)}</strong><small>${app.installed?(app.remotely_openable?'可远程打开':'仅终端本地操作'):'终端未注册'}${app.id===displayOsMainAppId?' · 主窗口':app.id===displayOsWindow?.secondary_app?' · 副窗口':''}</small></button>`).join('')}</div>${displayOsAppSpecific}<p class="helper-text">应用命令仅作用于当前明确选择的终端；主副窗口遥控按终端最近一次心跳确认的焦点发送。</p>${collapsibleSection('应用窗口与多任务',displayOsWindow?.secondary_app?`主窗口：${(osApps.apps||[]).find(app=>app.id===displayOsMainAppId)?.name||'桌面'} · 副窗口：${(osApps.apps||[]).find(app=>app.id===displayOsWindow.secondary_app)?.name||displayOsWindow.secondary_app} · ${displayOsWindow.layout}`:'当前为单窗口',displayOsWindowContent,{key:'display-os-remote-windows',iconName:'layers'})}${state.targetId?rowAction('查看应用与控制记录','automation-history',state.targetId):''}`
    : emptyState(osSystem.active_system==='display-os'?'等待新版终端上报应用清单':'切换到 Display OS 后可管理新版应用','需要终端在线并上报协议版本、已注册应用和可执行能力；旧终端不会被推测为支持。');
  const snapshots=snapshotList.snapshots||[],automationTerminals=automationList.terminals||[];
  const snapshotRows=snapshots.map(item=>listRow({title:item.name,detail:`${Number(item.scenes||0)} 个教学场景 · ${Number(item.rules||0)} 条规则（暂停） · 来源 ${item.source_terminal_id?`终端 …${String(item.source_terminal_id).slice(-6)}`:'管理端'}`,meta:`${item.created_at?new Date(item.created_at).toLocaleString('zh-CN'):'时间未知'} · ${(Number(item.bytes||0)/1024).toFixed(1)} KB`,actions:`${rowAction('差异','snapshot-diff',item.id)}${rowAction('应用','snapshot-apply',item.id)}${rowAction('删除','snapshot-delete',item.id)}`}));
  const automationRows=automationTerminals.map(item=>listRow({title:item.terminal_name,detail:`${Number(item.rule_count||0)} 条规则 · ${Number(item.enabled_rules||0)} 条启用${item.paused?' · 自动化已暂停':''}${Number(item.failed_runs||0)?` · ${Number(item.failed_runs)} 次执行失败`:''}`,meta:`${item.online?'终端在线':item.last_seen?`最近在线 ${new Date(item.last_seen).toLocaleString('zh-CN')}`:'尚未连接'}`,actions:`${rowAction('运行历史','automation-history',item.terminal_id)}${rowAction('复制规则','automation-copy',item.terminal_id)}`}));
  const commandSummary=command?`${commandTypeLabel(command.command_type)} · ${commandStatusLabel(command.status)}`:'暂无终端回执';
  const receiptContent=command?`<div class="receipt-summary"><div><strong>${esc(commandTypeLabel(command.command_type))}</strong><span>${esc(selected?.terminal_name||'当前终端')} · ${esc(commandStatusLabel(command.status))}</span></div><time>${esc(command.applied_at||command.received_at||command.created_at?new Date(command.applied_at||command.received_at||command.created_at).toLocaleString('zh-CN'):'时间未知')}</time></div>${command.error?`<p class="receipt-error">${esc(command.error)}</p>`:''}`:emptyState('暂无终端回执','发送到已选择终端的命令状态会显示在这里。');
  const previewRoute=osSystem.active_system==='display-os'?'/display-os.html':'/display.html';
  const previewMode=['config','live','last'].includes(state.data.get('display-preview-mode'))?state.data.get('display-preview-mode'):'config';
  const previewModes=[['config','配置预览'],['live','实时画面'],['last','最近画面']];
  return `${pageHeading('展示控制','终端设置与播放内容独立管理',button('选择终端','choose-target','','device'))}<section class="display-preview-section" style="--screen-ratio:${attr(screenRatio)}"><div class="display-preview-heading"><div><h2>${esc(selected?.terminal_name||'班级大屏预览')}</h2><p>${esc(displayState)} · ${statusLabel(settings.mode||'standard')} · ${selected?.terminal?.resolution||(hasReportedResolution?'16:9':'未上报，按 16:9 预览')}</p></div><button class="icon-button" data-action="refresh-display" aria-label="刷新预览">${icon('refresh')}</button></div><div class="display-preview-modes" role="tablist" aria-label="预览来源">${previewModes.map(([value,label])=>`<button type="button" class="route-tab" role="tab" data-action="display-preview-source" data-source="${value}" aria-selected="${previewMode===value}">${label}</button>`).join('')}</div>${previewMode==='config'?`<div class="display-preview-frame-wrap"><iframe class="display-preview-frame" data-screen-width="${screenWidth}" data-screen-height="${screenHeight}" src="${previewRoute}?${attr(previewQuery)}" title="${osSystem.active_system==='display-os'?'Display OS':'Classic OS'} 配置预览" loading="lazy"></iframe></div><div class="display-preview-caption">配置预览 · 由配置页面渲染，不代表终端当前实际画面。</div>`:`<div class="display-preview-frame-wrap"><div class="display-live-frame" data-live-frame data-empty="true"><img data-live-frame-image alt="真实大屏画面" hidden><span data-display-frame-status>${state.targetId?'正在读取终端画面…':'请先选择目标终端。'}</span></div></div><div class="display-preview-caption">${previewMode==='last'?'最近一次由终端本地授权后上传的实际画面。':'画面来自目标 Display OS 终端；共享必须由大屏本地用户主动授权。'}</div>`}</section>
  ${!displayOsActive?collapsibleSection('展示模式',statusLabel(settings.mode||'standard'),`<div class="filter-chips">${[['standard','知识展示'],['immersive','沉浸式教学'],['information','综合信息'],['desktop_clock','桌面时钟'],['media','媒体展示'],['whiteboard','电子白板']].map(([value,label])=>`<button class="route-tab" data-action="set-mode" data-value="${value}" aria-pressed="${settings.mode===value}">${esc(label)}</button>`).join('')}</div>`,{key:'display-modes',iconName:'monitor'}):''}
  ${collapsibleSection('大屏运行系统',systemSummary,`<p class="helper-text">Classic OS 保持现有运行逻辑；Display OS 使用独立入口和配置。系统切换以终端心跳确认生效，离线请求不会显示为已完成。</p><div class="screen-style-options"><button class="style-option" data-action="set-display-system" data-value="classic" aria-pressed="${osSystem.active_system==='classic'&&osSystem.desired_system==='classic'}" ${!selected?'disabled':''}><span class="style-swatch">ClassNote<br>Classic OS</span><strong>Classic OS</strong><small>保留终端当前经典运行环境。</small></button><button class="style-option" data-action="set-display-system" data-value="display-os" aria-pressed="${osSystem.active_system==='display-os'&&osSystem.desired_system==='display-os'}" ${!selected?'disabled':''}><span class="style-swatch style-swatch--apple">ClassNote<br>Display OS</span><strong>Display OS</strong><small>独立教学桌面与应用运行环境。</small></button></div><p class="helper-text">当前：${esc(systemName(osSystem.active_system))} · 目标：${esc(systemName(osSystem.desired_system))} · ${esc(systemStateLabel)}${osSystem.last_seen?` · 最近心跳 ${esc(new Date(osSystem.last_seen).toLocaleString('zh-CN'))}`:''}</p>`,{key:'display-os-system',iconName:'monitor'})}
  ${displayOsActive?collapsibleSection('Display OS 应用管理',displayOsAppSummary,displayOsAppContent,{key:'display-os-apps',iconName:'grid'}):''}
  ${displayOsActive?collapsibleSection('Display OS 设置',`${displayOsSettings.theme==='dark'?'深色':'浅色'} · ${displayOsSettings.reading_layout==='dual'?'双栏阅读':displayOsSettings.reading_layout==='editorial'?'编辑式阅读':'全幅阅读'} · ${Number(displayOsSettings.revision||osConfig.revision||0)?`版本 ${Number(displayOsSettings.revision||osConfig.revision)}`:'未单独保存'}`,`<p class="helper-text">这些配置只属于 Display OS；不会改写 Classic OS 的主题、字号或布局。当前目标：${esc(selected?.terminal_name||'班级默认设置')}。</p><form id="display-os-config-form" class="form-grid"><label class="field"><span>主题</span><select name="theme">${[['light','浅色'],['dark','深色']].map(([v,l])=>option(v,l,displayOsSettings.theme||'light')).join('')}</select></label><label class="field"><span>顶部样式</span><select name="topbar_style">${[['minimal','极简'],['pill','胶囊'],['separated','分离信息']].map(([v,l])=>option(v,l,displayOsSettings.topbar_style||'minimal')).join('')}</select></label><label class="field"><span>Dock 位置</span><select name="dock_position">${[['bottom','底部'],['left','左侧']].map(([v,l])=>option(v,l,displayOsSettings.dock_position||'bottom')).join('')}</select></label><label class="field"><span>启动应用</span><select name="startup_app">${[['home','桌面'],['knowledge','知识展示'],['information','综合信息'],['courses','课程表'],['clock','时钟'],['whiteboard','白板'],['media','媒体'],['timer','课堂计时'],['announcements','班级公告']].map(([v,l])=>option(v,l,displayOsSettings.startup_app||'home')).join('')}</select></label><label class="field"><span>知识标题字号（px）</span><input name="title_size" type="number" min="32" max="96" step="1" required value="${Number(displayOsSettings.title_size||64)}"></label><label class="field"><span>知识正文字号（px）</span><input name="body_size" type="number" min="22" max="64" step="1" required value="${Number(displayOsSettings.body_size||38)}"></label><label class="settings-row"><span class="settings-row__label"><strong>显示时钟</strong></span><input class="switch" role="switch" aria-label="显示时钟" name="show_clock" type="checkbox" ${displayOsSettings.show_clock!==false?'checked':''}></label><label class="settings-row"><span class="settings-row__label"><strong>显示班级</strong></span><input class="switch" role="switch" aria-label="显示班级" name="show_class" type="checkbox" ${displayOsSettings.show_class!==false?'checked':''}></label><label class="settings-row"><span class="settings-row__label"><strong>显示顶部系统栏</strong></span><input class="switch" role="switch" aria-label="显示顶部系统栏" name="show_topbar" type="checkbox" ${displayOsSettings.show_topbar!==false?'checked':''}></label><label class="settings-row"><span class="settings-row__label"><strong>显示 Dock</strong></span><input class="switch" role="switch" aria-label="显示 Dock" name="show_dock" type="checkbox" ${displayOsSettings.show_dock!==false?'checked':''}></label><label class="settings-row"><span class="settings-row__label"><strong>自动隐藏 Dock</strong></span><input class="switch" role="switch" aria-label="自动隐藏 Dock" name="dock_auto_hide" type="checkbox" ${displayOsSettings.dock_auto_hide===true?'checked':''}></label><div class="field--full display-os-order-columns">${displayOsOrderGroup('桌面应用顺序','desktop_app_ids',Array.isArray(displayOsSettings.desktop_app_ids)?displayOsSettings.desktop_app_ids:displayOsCatalog)}${displayOsOrderGroup('Dock 固定应用与顺序','dock_app_ids',Array.isArray(displayOsSettings.dock_app_ids)?displayOsSettings.dock_app_ids:displayOsCatalog)}</div><div class="form-actions field--full"><button class="button button--primary" type="submit">保存 Display OS 设置</button><span class="helper-text">终端配置保存后，待 Display OS 下次状态同步应用。</span></div></form>`,{key:'display-os-config',iconName:'settings'}):''}
  ${!displayOsActive?collapsibleSection('大屏视觉风格',styleSummary,`<div class="screen-style-options"><button class="style-option" data-action="set-display-style" data-value="classic" aria-pressed="${settings.display_style!=='apple'}"><span class="style-swatch">ClassNote<br>经典展示</span><strong>经典</strong><small>保留现有大屏视觉，默认兼容旧配置。</small></button><button class="style-option" data-action="set-display-style" data-value="apple" aria-pressed="${settings.display_style==='apple'}"><span class="style-swatch style-swatch--apple">ClassNote<br>Apple 风格</span><strong>Apple 风格</strong><small>浅色、清晰内容层级与克制的卡片材质。</small></button></div><p class="helper-text">风格按所选终端保存；未设置或旧版本配置继续使用经典风格。</p><div class="form-actions"><button class="button" data-action="batch-display-style" data-value="${settings.display_style==='apple'?'apple':'classic'}">将当前风格应用到多台终端</button><button class="button" data-go="clock">自定义桌面时钟</button><button class="button" data-go="layouts">编辑综合信息布局</button></div>`,{key:'display-style',iconName:'layers'}):''}
  ${!displayOsActive?collapsibleSection('展示配置',configSummary,`<form id="display-settings-form" class="form-grid"><label class="field"><span>大屏主题</span><select name="theme">${[['dark','深色'],['light','浅色'],['system','跟随系统']].map(([v,l])=>option(v,l,settings.theme||'dark')).join('')}</select></label><input type="hidden" name="display_transition_effect" value="${attr(savedMotionEffect)}"><div class="field motion-settings-link"><span>展示转场</span><div><strong>${esc(transitionLabel)}</strong><button type="button" class="button button--quiet" data-go="motion">预览与设置</button></div></div><label class="field"><span>动效级别</span><select name="display_motion_profile">${[['adaptive','自适应'],['cinematic','影院'],['balanced','均衡'],['performance','性能优先'],['off','关闭']].map(([v,l])=>option(v,l,settings.display_motion_profile||'adaptive')).join('')}</select></label><label class="field"><span>转场时长（秒）</span><input name="display_transition_duration" type="number" min="0.25" max="1.8" step="0.05" required value="${Number(settings.display_transition_duration||1.1)}"></label><label class="field"><span>知识标题字号（px）</span><input name="title_size" type="number" min="40" max="88" step="1" required value="${Number(settings.title_size||58)}"></label><label class="field"><span>正文字号（px）</span><input name="body_size" type="number" min="20" max="54" step="1" required value="${Number(settings.body_size||30)}"></label><label class="field"><span>自动翻页间隔（秒）</span><input name="page_interval" type="number" min="5" max="180" step="1" required value="${Number(settings.page_interval||12)}" ${settings.auto_page_turn?'':'disabled'} data-page-interval></label><label class="settings-row"><span class="settings-row__label"><strong>显示时钟</strong></span><input class="switch" role="switch" aria-label="显示时钟" name="show_clock" type="checkbox" ${settings.show_clock!==false?'checked':''}></label><label class="settings-row"><span class="settings-row__label"><strong>自动翻页</strong></span><input class="switch" role="switch" aria-label="自动翻页" name="auto_page_turn" type="checkbox" ${settings.auto_page_turn?'checked':''} data-auto-page-turn></label><div class="form-actions field--full"><button class="button button--quiet" type="button" data-action="display-reset-defaults">恢复默认</button><button class="button button--primary" type="submit">保存展示设置</button><span class="helper-text">已选目标：${esc(selected?.terminal_name||'班级默认设置')}</span></div></form>`,{key:'display-config',iconName:'settings'}):''}
  ${collapsibleSection('展示队列',`${queue.length} 项内容`,queue.length?list(queue.slice(0,8).map(e=>listRow({title:e.title||'未命名知识点',detail:formatDate(e.date)}))):emptyState('展示队列为空','你可以从知识库选择正式内容加入队列。',button('打开知识库','knowledge')),{key:'display-queue',iconName:'play'})}
  ${displayOsActive?collapsibleSection('配置快照',snapshots.length?`${snapshots.length} 个服务端快照`:'尚无快照',`<p class="helper-text">快照由 Display OS 终端“保存到服务器”生成，包含服务端设置、教学场景与规则（暂停）；应用时服务端设置合并写入目标终端，场景由终端在下次同步时合并，规则以暂停状态导入，不会覆盖目标终端已有规则。</p>${snapshots.length?list(snapshotRows.slice(0,20)):emptyState('还没有服务端配置快照','在 Display OS 设置页点击“保存到服务器”上传当前终端配置。')}`,{key:'display-os-snapshots',iconName:'layers'}):''}
  ${displayOsActive?collapsibleSection('终端自动化',automationTerminals.length?`${automationTerminals.length} 台终端 · ${automationTerminals.reduce((sum,item)=>sum+Number(item.enabled_rules||0),0)} 条启用规则`:'尚无终端',`<p class="helper-text">规则编辑与执行预览在 Display OS 终端的“场景 → 自动化”页面完成；这里用于查看跨终端摘要、运行历史与安全复制。复制件默认暂停，目标终端不会立即执行。</p>${automationTerminals.length?list(automationRows):emptyState('当前班级还没有绑定终端','绑定终端后可以查看自动化规则摘要。')}`,{key:'display-os-automation',iconName:'settings'}):''}
  ${collapsibleSection('终端回执',commandSummary,receiptContent,{key:'display-receipts',iconName:'checkCircle'})}`;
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
  return `${pageHeading('班级公告','发布状态与大屏呈现方式',button('新建公告','new-announcement','primary','plus'))}${routeTabs([['announcements','公告列表'],['announcements?view=trash','回收站']],trash?'announcements?view=trash':'announcements')}${rows.length?list(rows.map(a=>listRow({id:a.id,title:a.title,detail:shortText(a.content,120),meta:`${statusLabel(a.status)} · ${announcementCategoryLabel(a.category)} · ${announcementPriorityLabel(a.priority)} · ${announcementStyleLabel(a.display_style)}${a.scheduled_at?` · ${new Date(a.scheduled_at).toLocaleString('zh-CN')}`:''}${a.expires_at?` · 到期 ${new Date(a.expires_at).toLocaleString('zh-CN')}`:''}${a.pinned?' · 置顶':''}`,actions:trash?`${rowAction('恢复','restore-announcement',a.id)}${rowAction('永久删除','purge-announcement',a.id,'danger')}`:`${rowAction('编辑','edit-announcement',a.id)}${a.display_style==='admin_only'?'':a.status==='published'?rowAction('撤下','stop-announcement',a.id):rowAction('发布','publish-announcement',a.id)}${rowAction('删除','delete-announcement',a.id,'danger')}`}))):emptyState(trash?'公告回收站为空':'还没有班级公告',trash?'删除的公告可以在此恢复。':'可立即展示，也可设置定时发布时间和有效期。',trash?'':button('新建公告','new-announcement','primary','plus'))}`;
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
  return `${pageHeading('综合信息布局','按真实大屏比例拖动、缩放并配置模块；保存模板与应用终端分开执行',button('新建布局','new-layout','primary','plus'))}${rows.length?list(rows.map(r=>listRow({id:r.id,title:r.name,detail:`${r.preset} · ${r.widgets.length} 个模块`,meta:`${r.active?'默认布局 · ':''}更新于 ${formatDate(r.updated_at)}`,actions:`${rowAction('编辑','edit-layout',r.id)}${rowAction('应用到终端','apply-layout',r.id)}${rowAction('删除','delete-layout',r.id,'danger')}`}))):emptyState('没有已保存布局','创建后可直接编辑模块位置、大小、内容和样式。',button('新建布局','new-layout','primary','plus'))}<div class="surface surface-pad"><h3>当前班级设备</h3><div class="filter-chips">${devices.length?devices.map(d=>chip(`${d.terminal_name||'大屏'} · ${statusLabel(d.online_state)}`)).join(''):'尚无已绑定终端'}</div><p class="helper-text">应用时由服务器分别保存到所选设备；离线设备保留待上线应用状态。</p></div>`;
}

const informationWidgetOptions=[['clock','大屏时钟'],['date','日期'],['course','课程表'],['countdown','课堂计时'],['tasks','学习任务'],['announcement','班级公告'],['today','今日知识点'],['latest','历史知识点'],['text','自定义文字'],['image','图片'],['qr','二维码'],['weather','天气']];
const clockStyleOptions=[['digital','数字时钟'],['dot','点阵'],['seven_segment','数码管'],['flip','翻页'],['outline','描边'],['pixel','像素'],['particles','粒子'],['analog','指针']];
const clockFontOptions=[['oppo-sans','OPPO Sans'],['system-mono','系统等宽'],['system-sans','系统无衬线'],['system-serif','系统衬线'],['system-rounded','系统圆体'],['system-digital','数字等宽']];
function clockField(label,key,value,{type='number',min='',max='',step='',choices=[]}={}){
  const input=type==='select'?`<select name="${key}" data-clock-field="${key}">${choices.map(item=>option(item[0],item[1],value)).join('')}</select>`:`<input name="${key}" type="${type}" data-clock-field="${key}" value="${attr(value)}" ${min!==''?`min="${min}"`:''} ${max!==''?`max="${max}"`:''} ${step!==''?`step="${step}"`:''}>`;
  return `<label class="field"><span>${esc(label)}</span>${input}</label>`;
}
function clockCheck(label,key,value){return `<label class="field field--check"><input type="checkbox" name="${key}" data-clock-field="${key}" ${value?'checked':''}><span>${esc(label)}</span></label>`;}
function clockPanel(tab,content,activeTab){return `<div class="clock-studio-panel" data-clock-tab-panel="${tab}" role="tabpanel" ${activeTab===tab?'':'hidden'}>${content}</div>`;}
async function desktopClock(params={}){
  const [result,fonts,wallpapers,media,devices]=await Promise.all([api('/api/admin/display/settings'),api('/api/admin/desktop-clock/fonts').catch(()=>[]),api('/api/admin/desktop-clock/wallpapers').catch(()=>[]),api('/api/admin/media').catch(()=>[]),api('/api/admin/devices').catch(()=>[])]);
  state.devices=devices;
  let settings=result.settings||{};let layouts=Array.isArray(settings.desktop_clock_layouts)?settings.desktop_clock_layouts:[];
  if(!layouts.length)layouts=[{id:'default',name:'日常布局',config:{...settings},wallpaper:{id:'',carousel:[],fit:'cover',focus_x:50,focus_y:50,scale:100,brightness:1,blur:0,overlay_color:'#000000',overlay:0,interval_seconds:60,transition:'fade'},widgets:[]}];
  const requested=params.layout||settings.desktop_clock_active_layout_id;
  let activeId=layouts.some(item=>item.id===requested)?requested:layouts[0].id;
  let layout=layouts.find(item=>item.id===activeId)||layouts[0];
  const cached=state.data.get('clock-editor');
  if(cached?.dirty&&cached.activeId===activeId){settings=cached.settings;layouts=cached.layouts;activeId=cached.activeId;layout=cached.layout;}
  else state.data.set('clock-editor',{settings,layouts,activeId,fonts,wallpapers,media,layout,dirty:false});
  const editor=state.data.get('clock-editor');
  const config={...settings,...(layout.config||{})};
  const selected=devices.find(device=>device.terminal_id===state.targetId);
  const [screenWidth,screenHeight]=String(selected?.terminal?.resolution||'1920x1080').split(/[x×:]/).map(Number);
  const previewWidth=Number.isFinite(screenWidth)&&screenWidth>0?screenWidth:1920;
  const previewHeight=Number.isFinite(screenHeight)&&screenHeight>0?screenHeight:1080;
  const storedClockTab=readStored('clock-studio-tab','style');
  const activeClockTab=['style','background','layout','effects','components'].includes(storedClockTab)?storedClockTab:'style';
  state.data.set('display-settings',settings);
  const wallpaper=layout.wallpaper||{},wallpaperId=wallpaper.id||'';
  const wpUrl=wallpaperId.startsWith('custom:')?`/api/admin/desktop-clock/wallpapers/${encodeURIComponent(wallpaperId.slice(7))}`:'';
  const clockValue=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',...(config.desktop_clock_seconds?{second:'2-digit'}:{}),hour12:Boolean(config.desktop_clock_hour12)}).format(new Date());
  const darkClockDefaults=!wallpaperId&&hexLuminance(config.desktop_clock_background||'#050608')>=.52;
  const widgetTypes=[['date_week','日期与星期'],['week_number','日历周数'],['academic_week','学期教学周'],['class_name','班级名称'],['current_course','当前课程'],['next_course','下一节课程'],['course_countdown','课程进度'],['exam_countdown','考试倒计时'],['date_countdown','重要日期倒数'],['announcement','班级公告'],['course_reminder','课程提醒'],['task','待办事项'],['text','自定义文字'],['image','自定义图片'],['logo','校徽 / 班徽'],['timetable','今日课表'],['quote','每日一句']];
  const clockWidgets=layout.widgets||[],imageAssets=media.filter(item=>item.kind==='image');
  const widgetPreview=clockWidgets.filter(item=>item.visible!==false).map(item=>{
    const asset=imageAssets.find(row=>row.id===item.settings?.media_id),isImage=['image','logo'].includes(item.type);
    const content=isImage?(asset?`<img src="${attr(asset.url||`/api/media/image/${encodeURIComponent(asset.id)}`)}" alt="${attr(item.title||'时钟图片')}" style="object-fit:${attr(item.settings?.fit==='cover'?'cover':'contain')}">`:'<span>请选择已上传的图片</span>'):`<span>${esc(item.settings?.text||item.settings?.value||widgetTypes.find(row=>row[0]===item.type)?.[1]||'组件')}</span>`;
    return `<div class="clock-preview-widget" data-clock-widget-preview="${attr(item.id)}" ${String(item.settings?.color||'#F2F2F2').toUpperCase()==='#F2F2F2'?'data-clock-default-color="true"':''} style="left:${Number(item.x)||0}%;top:${Number(item.y)||0}%;width:${Number(item.w)||24}%;min-height:${Number(item.h)||12}%;color:${attr(clockTextColor(item.settings?.color,'#F2F2F2',darkClockDefaults))};font-size:${Math.min(40,Math.max(12,Number(item.settings?.font_size)||24))}px;text-align:${attr(item.settings?.align||'left')}"><small>${esc(item.title||widgetTypes.find(row=>row[0]===item.type)?.[1]||'组件')}</small>${content}</div>`;
  }).join('');
  const clockStyle=String(config.desktop_clock_style||'digital');
  return `${pageHeading('桌面时钟','在本地预览编辑；保存后才提交所选终端',`${button('保存为新布局','save-clock-layout','','plus')} ${button('选择终端','choose-target','','device')}`)}
  <section class="clock-preview-card"><div class="clock-preview-heading"><strong>配置预览 · ${esc(layout.name||'日常布局')}</strong><span>${state.targetId?esc(selected?.terminal_name||'已选终端'):'班级默认配置'} · ${previewWidth}×${previewHeight}</span></div><div class="clock-editor-preview" data-clock-preview data-style="${attr(clockStyle)}" data-position="${attr(config.desktop_clock_position||'center')}" data-effects="${attr(config.desktop_clock_effects||'subtle')}" style="--clock-motion-duration:${Math.max(.15,Math.min(.85,Number(config.desktop_clock_transition_duration)||.32))}s;--clock-screen-ratio:${previewWidth} / ${previewHeight};--clock-bg:${attr(config.desktop_clock_background||'#050608')};--clock-color:${attr(clockTextColor(config.desktop_clock_color,'#F2F2F2',darkClockDefaults))};--clock-date-color:${attr(clockTextColor(config.desktop_clock_date_color,'#C4C4C4',darkClockDefaults))};--clock-weekday-color:${attr(clockTextColor(config.desktop_clock_weekday_color,'#929292',darkClockDefaults))};--clock-opacity:${Number(config.desktop_clock_opacity)||1};--clock-size:${Math.max(36,Math.min(170,Number(config.desktop_clock_size)||190))}px;--clock-weight:${Number(config.desktop_clock_weight)||350};--clock-image:${wpUrl?`url('${wpUrl}')`:'none'};--clock-fit:${attr(wallpaper.fit==='contain'?'contain':'cover')};--clock-focus:${Number(wallpaper.focus_x??50)}% ${Number(wallpaper.focus_y??50)}%;--clock-overlay:${Number(wallpaper.overlay)||0};--clock-overlay-color:${attr(wallpaper.overlay_color||'#000000')};--clock-scale:${Math.max(100,Number(wallpaper.scale)||100)/100};--clock-blur:${Number(wallpaper.blur||0)}px;--clock-brightness:${Number(wallpaper.brightness??1)}"><div class="clock-preview-face"><time data-clock-preview-time data-style="${attr(clockStyle)}">${esc(clockValue)}</time><div class="clock-preview-date" data-clock-preview-date><span data-clock-preview-date-value ${config.desktop_clock_date?'':'hidden'}>${config.desktop_clock_date?esc(new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric'}).format(new Date())):''}</span><span data-clock-preview-weekday ${config.desktop_clock_weekday?'':'hidden'}>${config.desktop_clock_weekday?esc(new Intl.DateTimeFormat('zh-CN',{weekday:'long'}).format(new Date())):''}</span><span data-clock-preview-period hidden></span></div></div>${widgetPreview}</div><div class="clock-preview-actions"><span>动效仅作用于预览；保存后可同步到所选终端。</span><button type="button" class="button button--quiet" data-action="clock-motion-demo">试播动效</button></div></section>
  <nav class="clock-studio-tabs" role="tablist" aria-label="桌面时钟设置分类">${[['style','样式'],['background','背景'],['layout','布局'],['effects','效果'],['components','组件']].map(([id,label])=>`<button type="button" class="clock-studio-tab" role="tab" data-clock-tab="${id}" aria-selected="${activeClockTab===id}">${label}</button>`).join('')}</nav>
  <form id="clock-settings-form" class="clock-settings-workspace" data-clock-active-tab="${attr(activeClockTab)}"><div class="clock-settings-main">
  ${clockPanel('style',section('时间显示',`<div class="form-grid">${clockField('时钟样式','desktop_clock_style',config.desktop_clock_style||'digital',{type:'select',choices:clockStyleOptions})}${clockField('文字字体','desktop_clock_font',config.desktop_clock_font||'oppo-sans',{type:'select',choices:[...clockFontOptions,...(fonts.length?[['custom','已上传自定义字体']]:[])]})}${fonts.length?clockField('自定义字体（字体选择为“自定义”时生效）','desktop_clock_custom_font_id',config.desktop_clock_custom_font_id||'',{type:'select',choices:[['','选择字体'],...fonts.map(font=>[font.id,font.name])] }):''}${clockField('布局位置','desktop_clock_position',config.desktop_clock_position||'center',{type:'select',choices:[['center','居中'],['left','左侧'],['right','右侧'],['top','靠上'],['bottom','靠下']]})}${clockField('文字对齐','desktop_clock_align',config.desktop_clock_align||'center',{type:'select',choices:[['left','左对齐'],['center','居中'],['right','右对齐']]})}${clockField('时钟字号（px）','desktop_clock_size',config.desktop_clock_size||190,{min:80,max:400,step:1})}${clockField('字重','desktop_clock_weight',config.desktop_clock_weight||350,{min:200,max:900,step:50})}${clockField('字距（em）','desktop_clock_letter_spacing',config.desktop_clock_letter_spacing??-.075,{min:-.15,max:.2,step:.005})}${clockField('时钟颜色','desktop_clock_color',config.desktop_clock_color||'#F2F2F2',{type:'color'})}${clockCheck('12 小时制','desktop_clock_hour12',config.desktop_clock_hour12)}${clockCheck('显示秒数','desktop_clock_seconds',config.desktop_clock_seconds)}${clockCheck('显示 AM / PM','desktop_clock_ampm',config.desktop_clock_ampm)}${clockField('冒号','desktop_clock_colon',config.desktop_clock_colon||'solid',{type:'select',choices:[['solid','常显'],['blink','闪烁'],['hidden','隐藏']]})}</div>`),activeClockTab)}
  ${clockPanel('style',section('日期与星期',`<div class="form-grid">${clockCheck('显示日期','desktop_clock_date',config.desktop_clock_date!==false)}${clockCheck('显示星期','desktop_clock_weekday',config.desktop_clock_weekday!==false)}${clockField('日期格式','desktop_clock_date_format',config.desktop_clock_date_format||'long',{type:'select',choices:[['long','年月日'],['numeric','数字日期'],['iso','ISO 日期'],['month-day','月日']]})}${clockField('日期字号','desktop_clock_date_size',config.desktop_clock_date_size||24,{min:12,max:72,step:1})}${clockField('日期字重','desktop_clock_date_weight',config.desktop_clock_date_weight||450,{min:200,max:900,step:50})}${clockField('日期颜色','desktop_clock_date_color',config.desktop_clock_date_color||'#C4C4C4',{type:'color'})}${clockField('星期字号','desktop_clock_weekday_size',config.desktop_clock_weekday_size||20,{min:12,max:72,step:1})}${clockField('星期字重','desktop_clock_weekday_weight',config.desktop_clock_weekday_weight||400,{min:200,max:900,step:50})}${clockField('星期颜色','desktop_clock_weekday_color',config.desktop_clock_weekday_color||'#929292',{type:'color'})}</div>`),activeClockTab)}
  ${clockPanel('effects',section('数字变化动效',`<div class="form-grid">${clockField('数字动效','desktop_clock_transition',config.desktop_clock_transition||'fade',{type:'select',choices:[['scroll','逐位滚动'],['flip','机械翻页'],['fade','平滑叠化'],['blur','局部模糊'],['elastic','轻弹缩放'],['none','无动画']]})}${clockField('动效时长（秒）','desktop_clock_transition_duration',config.desktop_clock_transition_duration??.32,{min:.15,max:.85,step:.05})}</div><p class="helper-text">文字样式逐位过渡；点阵、数码管、像素、轮廓及粒子样式按实际渲染画布过渡，模拟表盘指针持续同步时间。</p>`),activeClockTab)}
  ${clockPanel('effects',section('显示效果与细节',`<div class="form-grid">${clockField('纯色背景','desktop_clock_background',config.desktop_clock_background||'#050608',{type:'color'})}${clockField('时钟亮度','desktop_clock_brightness',config.desktop_clock_brightness??1,{min:.1,max:1,step:.05})}${clockField('文字透明度','desktop_clock_opacity',config.desktop_clock_opacity??1,{min:.25,max:1,step:.05})}${clockField('阴影强度','desktop_clock_shadow',config.desktop_clock_shadow??.15,{min:0,max:1,step:.05})}${clockField('显示效果','desktop_clock_effects',config.desktop_clock_effects||'subtle',{type:'select',choices:[['static','静态'],['subtle','轻微'],['full','完整']]})}${clockCheck('显示背景粒子','desktop_clock_background_particles',config.desktop_clock_background_particles)}${clockCheck('数字粒子效果','desktop_clock_number_particles',config.desktop_clock_number_particles!==false)}${clockField('点阵形状','desktop_clock_dot_shape',config.desktop_clock_dot_shape||'circle',{type:'select',choices:[['circle','圆点'],['square','方点']]})}${clockField('点阵大小','desktop_clock_dot_size',config.desktop_clock_dot_size||7,{min:1,max:18,step:1})}${clockField('点阵间距','desktop_clock_dot_gap',config.desktop_clock_dot_gap||7,{min:1,max:14,step:1})}${clockField('数码管亮度','desktop_clock_digit_brightness',config.desktop_clock_digit_brightness??1,{min:.2,max:1,step:.05})}${clockField('数码管辉光','desktop_clock_seven_glow',config.desktop_clock_seven_glow??.35,{min:0,max:1,step:.05})}${clockField('熄灭段亮度','desktop_clock_seven_off_segments',config.desktop_clock_seven_off_segments??.12,{min:0,max:.5,step:.02})}${clockCheck('翻页动画','desktop_clock_flip_animation',config.desktop_clock_flip_animation!==false)}${clockField('翻页速度','desktop_clock_flip_speed',config.desktop_clock_flip_speed||.24,{min:.1,max:1.2,step:.01})}${clockField('描边宽度','desktop_clock_outline_width',config.desktop_clock_outline_width||2,{min:1,max:8,step:1})}${clockField('像素尺寸','desktop_clock_pixel_size',config.desktop_clock_pixel_size||6,{min:2,max:14,step:1})}${clockField('粒子尺寸','desktop_clock_particle_size',config.desktop_clock_particle_size||2,{min:1,max:8,step:1})}${clockField('粒子密度','desktop_clock_particle_density',config.desktop_clock_particle_density??.62,{min:.1,max:1,step:.01})}${clockField('粒子速度','desktop_clock_particle_speed',config.desktop_clock_particle_speed||1,{min:.2,max:3,step:.1})}</div>`),activeClockTab)}
  ${clockPanel('background',section('壁纸与背景',`<div class="form-grid">${clockField('壁纸','wallpaper_id',wallpaperId,{type:'select',choices:[['','使用纯色背景'],...wallpapers.map(item=>[`custom:${item.id}`,item.name||item.filename||'自定义壁纸'])]})}${clockField('壁纸适配','wallpaper_fit',wallpaper.fit||'cover',{type:'select',choices:[['cover','填充屏幕'],['contain','完整显示']]})}${clockField('水平焦点 (%)','wallpaper_focus_x',wallpaper.focus_x??50,{min:0,max:100,step:1})}${clockField('垂直焦点 (%)','wallpaper_focus_y',wallpaper.focus_y??50,{min:0,max:100,step:1})}${clockField('缩放 (%)','wallpaper_scale',wallpaper.scale||100,{min:100,max:300,step:1})}${clockField('亮度','wallpaper_brightness',wallpaper.brightness??1,{min:0,max:1,step:.05})}${clockField('模糊 (px)','wallpaper_blur',wallpaper.blur||0,{min:0,max:24,step:1})}${clockField('遮罩颜色','wallpaper_overlay_color',wallpaper.overlay_color||'#000000',{type:'color'})}${clockField('遮罩强度','wallpaper_overlay',wallpaper.overlay||0,{min:0,max:.8,step:.05})}${clockField('轮播间隔（秒）','wallpaper_interval_seconds',wallpaper.interval_seconds||60,{min:15,max:86400,step:1})}${clockField('切换方式','wallpaper_transition',wallpaper.transition||'fade',{type:'select',choices:[['fade','淡入淡出'],['cut','直接切换']]})}</div><div class="form-actions"><label class="button">上传壁纸<input id="clock-wallpaper-upload" type="file" accept="image/jpeg,image/png,image/webp" hidden></label>${button('管理壁纸','manage-clock-wallpapers')}</div><p class="helper-text">壁纸仅保存在当前班级专用资源库；上传不会自动投放。</p>`),activeClockTab)}
  ${clockPanel('background',section('上传字体',`<div class="form-actions"><label class="button">上传字体（最大 3 MB）<input id="clock-font-upload" type="file" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" hidden></label></div>${fonts.length?list(fonts.map(font=>listRow({title:font.name,detail:font.filename,meta:`${Math.round(Number(font.bytes||0)/1024)} KB`,actions:rowAction('删除','delete-clock-font',font.id,'danger')}))):'<p class="helper-text">可以使用系统字体，或上传字体文件供当前班级的大屏时钟调用。</p>'}`),activeClockTab)}
  ${clockPanel('components',section('时钟附加组件',`<div class="form-actions">${button('添加组件','new-clock-widget','quiet','plus')}</div>${clockWidgets.length?list(clockWidgets.map(widget=>listRow({id:widget.id,title:widget.title||widgetTypes.find(row=>row[0]===widget.type)?.[1]||'组件',detail:`${widgetTypes.find(row=>row[0]===widget.type)?.[1]||widget.type} · 位置 ${Math.round(widget.x)}%, ${Math.round(widget.y)}% · ${Math.round(widget.w)}×${Math.round(widget.h)}%`,meta:widget.visible===false?'隐藏':'显示',actions:`${rowAction('编辑','edit-clock-widget',widget.id)}${rowAction(widget.visible===false?'显示':'隐藏','toggle-clock-widget',widget.id)}${rowAction('删除','delete-clock-widget',widget.id,'danger')}`}))):'<p class="helper-text">可以添加班级名、课程、倒计时、公告、自定义文字、图片、课表或每日一句。</p>'}`),activeClockTab)}
  </div><aside class="clock-settings-aside" data-clock-tab-panel="layout" role="tabpanel" ${activeClockTab==='layout'?'':'hidden'}><div class="surface surface-pad"><label class="field"><span>已保存布局</span><select id="clock-layout-select">${layouts.map(item=>option(item.id,item.name,item.id===activeId?activeId:'' )).join('')}</select></label><p class="helper-text">布局分别保存时钟配置、壁纸和附加组件。选择布局会载入已保存设置。</p><div class="form-actions"><button type="button" class="button button--danger" data-action="delete-clock-layout" data-id="${attr(activeId)}" ${layouts.length<2?'disabled':''}>删除布局</button></div></div><div class="surface surface-pad"><strong>应用范围</strong><p>${esc(state.targetId?state.devices.find(item=>item.terminal_id===state.targetId)?.terminal_name||'已选终端':'班级默认时钟配置')}</p><p class="helper-text">保存会写入当前班级并向已选终端提交设置；设备是否应用以真实回执为准。</p></div></aside><div class="clock-settings-save-row" ${editor.dirty?'':'hidden'}><span>有未保存修改</span><button type="button" class="button" data-action="save-clock" data-clock-save-button ${editor.dirty?'':'hidden'}>保存当前布局</button><button type="submit" class="button button--primary" data-clock-save-button ${editor.dirty?'':'hidden'}>保存并同步到大屏</button></div></form>`;
}

const layoutTypeName=type=>informationWidgetOptions.find(item=>item[0]===type)?.[1]||type;
async function layoutEditor(params={}){
  let editor=state.data.get('layout-editor');
  if(!editor||String(editor.layout?.id||'')!==String(params.id||'')){
    const [rows,devices,media]=await Promise.all([api('/api/admin/information-layouts'),api('/api/admin/devices'),api('/api/admin/media').catch(()=>[])]);
    const layout=params.id?rows.find(item=>String(item.id)===String(params.id)):null;
    if(params.id&&!layout)throw new Error('找不到这份信息布局。');
    editor={layout:layout?structuredClone(layout):{id:'',name:'新建布局',preset:'custom',widgets:[]},rows,devices,media:media.filter(item=>item.kind==='image'),selectedId:layout?.widgets?.[0]?.id||''};
    state.data.set('layout-editor',editor);state.devices=devices;
  }
  const layout=editor.layout,widgets=layout.widgets||[];
  const previewWidgets=widgets.filter(widget=>widget.visible!==false).map(widget=>`<div class="layout-editor-widget ${widget.id===editor.selectedId?'is-selected':''} ${widget.style_config?.show_background===false?'is-background-hidden':''}" data-layout-widget="${attr(widget.id)}" style="left:${Math.max(0,Number(widget.x)||0)}%;top:${Math.max(0,Number(widget.y)||0)}%;width:${Math.max(3,Number(widget.w)||24)}%;height:${Math.max(3,Number(widget.h)||20)}%;--layout-widget-bg:${attr(widget.style_config?.background||'#fff')};--layout-widget-color:${attr(widget.style_config?.color||'#202124')};--layout-widget-font-size:${Number(widget.style_config?.font_size)||24}px;text-align:${attr(widget.style_config?.align||'left')}"><strong>${esc(widget.title||layoutTypeName(widget.type))}</strong><span data-layout-widget-summary>${esc(widget.type==='text'?widget.settings?.text||'自定义内容':widget.type==='qr'?widget.settings?.value||'二维码内容':widget.type==='image'?widget.settings?.url?'图片已选择':'选择图片':widget.type==='weather'&&widget.settings?.latitude!==''&&widget.settings?.longitude!==''?'天气位置已设置':widget.type==='course'?({today:'今日课程',current:'当前课程',next:'下一节课程',timeline:'课程时间线',week:'完整周课表'})[widget.settings?.view||'today']:layoutTypeName(widget.type))}</span>${widget.type==='image'?`<img src="${attr(widget.settings?.url||'')}" alt="" ${widget.settings?.url?'':'hidden'}>`:''}<button type="button" class="layout-widget-resize" data-layout-resize="${attr(widget.id)}" aria-label="调整模块大小"></button></div>`).join('');
  const selected=widgets.find(item=>item.id===editor.selectedId)||null,style=selected?.style_config||{},cfg=selected?.settings||{};
  const previewHeight=String(editor.previewRatio||'16:9');
  const inspector=selected?`<div class="form-grid"><label class="field field--full"><span>模块名称</span><input data-layout-field="title" value="${attr(selected.title||layoutTypeName(selected.type))}" maxlength="80"></label>${selected.type==='text'?`<label class="field field--full"><span>文字内容</span><textarea data-layout-field="text" rows="3" maxlength="1000">${esc(cfg.text||'')}</textarea></label>`:''}${selected.type==='qr'?`<label class="field field--full"><span>二维码内容或网址</span><input data-layout-field="value" value="${attr(cfg.value||'https://')}" maxlength="2048"></label>`:''}${selected.type==='image'?`<label class="field field--full"><span>已上传图片</span><select data-layout-field="image_url">${option('', '选择媒体库图片',cfg.url||'')}${editor.media.map(item=>option(item.url,item.filename,cfg.url||'')).join('')}</select></label>`:''}${selected.type==='course'?`<label class="field field--full"><span>课程显示方式</span><select data-layout-field="course_view">${[['today','今日课程'],['current','当前课程'],['next','下一节课程'],['timeline','课程时间线'],['week','完整周课表']].map(([value,label])=>option(value,label,cfg.view||'today')).join('')}</select></label>`:''}${selected.type==='latest'?`<label class="field field--full"><span>轮播间隔（秒，留空表示不轮播）</span><input type="number" min="5" max="3600" data-layout-field="rotate_interval_seconds" value="${attr(cfg.rotate_interval_seconds||'')}"></label>`:''}${selected.type==='weather'?`<label class="field"><span>纬度</span><input type="number" min="-90" max="90" step=".0001" data-layout-field="latitude" value="${attr(cfg.latitude??'')}"></label><label class="field"><span>经度</span><input type="number" min="-180" max="180" step=".0001" data-layout-field="longitude" value="${attr(cfg.longitude??'')}"></label>`:''}<label class="field"><span>横向位置 %</span><input type="number" min="0" max="97" step=".5" data-layout-field="x" value="${Number(selected.x)||0}"></label><label class="field"><span>纵向位置 %</span><input type="number" min="0" max="97" step=".5" data-layout-field="y" value="${Number(selected.y)||0}"></label><label class="field"><span>宽度 %</span><input type="number" min="3" max="100" step=".5" data-layout-field="w" value="${Number(selected.w)||24}"></label><label class="field"><span>高度 %</span><input type="number" min="3" max="100" step=".5" data-layout-field="h" value="${Number(selected.h)||20}"></label><label class="field"><span>文字大小 px</span><input type="number" min="12" max="96" data-layout-field="font_size" value="${Number(style.font_size)||24}"></label><label class="field"><span>对齐</span><select data-layout-field="align">${[['left','左对齐'],['center','居中'],['right','右对齐']].map(([value,label])=>option(value,label,style.align||'left')).join('')}</select></label><label class="field"><span>文字颜色</span><input type="color" data-layout-field="color" value="${attr(style.color||'#202124')}"></label><label class="field"><span>模块背景</span><input type="color" data-layout-field="background" value="${attr(style.background||'#FFFFFF')}"></label><label class="field"><span>内容适配</span><select data-layout-field="resize_mode">${[['fixed','固定字号'],['adaptive','内容可滚动'],['smart','自动缩放']].map(([value,label])=>option(value,label,selected.resize_mode||'fixed')).join('')}</select></label><label class="field field--check"><input type="checkbox" data-layout-field="show_background" ${style.show_background===false?'':'checked'}><span>显示模块背景</span></label><label class="field field--check"><input type="checkbox" data-layout-field="visible" ${selected.visible===false?'':'checked'}><span>显示模块</span></label><label class="field field--check"><input type="checkbox" data-layout-field="locked" ${selected.locked?'checked':''}><span>锁定位置</span></label><div class="form-actions field--full"><button type="button" class="button button--danger" data-action="layout-remove-widget" data-id="${attr(selected.id)}">删除模块</button></div></div>`:`<div class="empty-state"><strong>选择一个模块进行编辑</strong><span>你可以在上方大屏画布中拖动、调整大小，或从模块库添加内容。</span></div>`;
  return `${pageHeading('信息布局编辑器','真实屏幕比例画布 · 拖动模块调整位置，拖拽角点调整大小',`${button('返回布局列表','back')} ${button('保存布局','save-layout','primary','check')} ${button('应用到终端','apply-layout-draft','','monitor')}`)}<div class="layout-editor-topline"><label class="field"><span>布局名称</span><input id="layout-name" value="${attr(layout.name)}" maxlength="120" required></label><label class="field"><span>结构预设</span><select id="layout-preset">${[['custom','自由布局'],['single','单栏'],['main-aside','主栏与侧栏'],['columns','双栏']].map(([value,label])=>option(value,label,layout.preset||'custom')).join('')}</select></label><label class="field"><span>预览设备比例</span><select id="layout-preview-device">${option('16:9','默认 16:9',previewHeight)}${editor.devices.map(device=>{const pair=String(device.terminal?.resolution||'').split(/[x×:]/).map(Number);const ratio=pair.length===2&&pair.every(Number.isFinite)?`${pair[0]}:${pair[1]}`:'16:9';return option(ratio,`${device.terminal_name||'大屏'} · ${ratio}`,previewHeight);}).join('')}</select></label></div><div class="layout-editor-grid"><div class="layout-editor-workbench"><div class="layout-editor-canvas-wrap"><div class="layout-editor-canvas" data-layout-editor-canvas style="aspect-ratio:${attr(previewHeight).replace(':',' / ')}">${previewWidgets||'<div class="layout-editor-empty">在右侧模块库添加内容</div>'}</div></div><div class="layout-widget-library">${informationWidgetOptions.map(([type,label])=>`<button type="button" class="layout-library-button" data-action="layout-add-widget" data-value="${type}" ${widgets.length>=24?'disabled':''}>${icon(type==='clock'?'clock':type==='course'?'calendar':type==='image'?'image':type==='text'?'fileEdit':'grid')}<span>${label}</span></button>`).join('')}</div><p class="helper-text">最多 24 个模块。画布采用百分比坐标，终端使用对应设备分辨率渲染；信息内容由大屏实时数据提供。</p></div><aside class="layout-inspector surface surface-pad"><div class="section-heading"><h2>模块属性</h2>${selected?chip(layoutTypeName(selected.type)):''}</div>${inspector}</aside></div>`;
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
  const tool=localStorage.getItem(`classnote.admin-v2.${state.classId}.whiteboard-tool`)||'ballpoint';
  const color=localStorage.getItem(`classnote.admin-v2.${state.classId}.whiteboard-color`)||'#111111';
  const width=localStorage.getItem(`classnote.admin-v2.${state.classId}.whiteboard-width`)||'4';
  const colors=['#111111','#007AFF','#FF3B30','#FF9500','#34C759','#AF52DE'];
  const ownership=!state.targetId?'未选择大屏':status.ownership?.local_active?'大屏本地书写中':status.ownership?.remote_active?'已有远程连接':status.ownership?.state==='DISCONNECTED'?'终端离线':'等待连接';
  const shapeItems=[['line','直线'],['arrow','箭头'],['rect','矩形'],['ellipse','椭圆'],['ruler','直尺'],['triangle','三角形'],['protractor','量角器'],['compass','圆规'],['axes','坐标轴']];
  const colorControls=`<div class="whiteboard-colors" aria-label="画笔颜色">${colors.map(value=>`<button class="whiteboard-color-swatch" data-action="whiteboard-color-set" data-value="${value}" style="--swatch:${value}" aria-label="颜色 ${value}" aria-pressed="${value.toLowerCase()===color.toLowerCase()}"></button>`).join('')}<button type="button" class="whiteboard-color-custom" data-action="whiteboard-color-picker" aria-label="自定义画笔颜色" title="自定义颜色" aria-pressed="${!colors.some(value=>value.toLowerCase()===color.toLowerCase())}"><span class="whiteboard-color-custom__swatch" style="--swatch:${attr(color)}"></span></button></div>`;
  const widthControls=`<button class="whiteboard-width-button" data-action="whiteboard-width-set" data-value="2" aria-label="细笔" aria-pressed="${width==='2'}"><i></i></button><button class="whiteboard-width-button" data-action="whiteboard-width-set" data-value="4" aria-label="标准笔" aria-pressed="${width==='4'}"><i></i></button><button class="whiteboard-width-button" data-action="whiteboard-width-set" data-value="8" aria-label="粗笔" aria-pressed="${width==='8'}"><i></i></button>`;
  return `<section class="whiteboard-layout" aria-label="电子白板工作区">
    <div class="whiteboard-canvas-wrap" data-ownership="${attr(ownership)}"><canvas id="whiteboard-canvas" class="whiteboard-canvas" aria-label="白板绘图区域"></canvas></div>
    <select id="whiteboard-tool" class="sr-only" tabindex="-1" aria-hidden="true">${[['ballpoint','画笔'],['eraser','橡皮擦'],...shapeItems].map(([value,label])=>option(value,label,tool)).join('')}</select>
    <input id="whiteboard-color" class="sr-only" type="color" value="${attr(color)}" aria-label="画笔颜色"><input id="whiteboard-width" class="sr-only" type="range" min="2" max="12" step="1" value="${attr(width)}" aria-label="笔画粗细">
    <select id="whiteboard-page" class="sr-only" tabindex="-1" aria-hidden="true">${(board.document?.pages||[]).map((p,i)=>option(p.id,`${i+1}. ${p.name}`,page?.id)).join('')}</select>
    <select id="whiteboard-background" class="sr-only" tabindex="-1" aria-hidden="true">${[['white','白色'],['warm','暖白'],['gray','浅灰'],['green','浅绿'],['graphite','石墨'],['blue','浅蓝'],['grid','网格'],['lined','横线'],['dot','点阵']].map(([v,l])=>option(v,l,page?.background||'white')).join('')}</select>
    <div class="whiteboard-left-actions glass" role="toolbar" aria-label="白板编辑操作"><button class="icon-button" data-action="whiteboard-undo" aria-label="撤销">${icon('undo')}</button><button class="icon-button" data-action="whiteboard-clear" aria-label="清空当前页">${icon('trash')}</button></div>
    <div class="whiteboard-drawing-toolbar glass" role="toolbar" aria-label="绘图工具">
      <button class="icon-button whiteboard-tool-button" data-action="whiteboard-tool" data-value="ballpoint" aria-label="画笔" title="画笔" aria-pressed="${tool==='ballpoint'}">${icon('pencil')}</button>
      <button class="icon-button whiteboard-tool-button" data-action="whiteboard-tool" data-value="eraser" aria-label="橡皮擦" title="橡皮擦" aria-pressed="${tool==='eraser'}">${icon('eraser')}</button>
      <details class="whiteboard-shape-control"><summary aria-label="几何工具">${icon('layers')}<span>图形</span></summary><div class="whiteboard-shape-menu">${shapeItems.map(([value,label])=>`<button type="button" data-action="whiteboard-shape-set" data-value="${value}" aria-pressed="${tool===value}">${icon('layers')}<span>${label}</span></button>`).join('')}</div></details>
      <button class="icon-button whiteboard-tool-button" data-action="whiteboard-text" aria-label="插入文字" title="插入文字">${icon('fileEdit')}</button>
      <button class="icon-button whiteboard-tool-button" data-action="whiteboard-image" aria-label="插入图片" title="插入图片">${icon('image')}</button>
      <span class="whiteboard-divider"></span><div class="whiteboard-style-inline">${colorControls}<span class="whiteboard-divider"></span>${widthControls}</div>
      <details class="whiteboard-style-control"><summary aria-label="画笔样式与颜色" title="画笔样式与颜色">${icon('settings')}</summary><div class="whiteboard-style-menu">${colorControls}<span class="whiteboard-divider"></span>${widthControls}</div></details>
    </div>
    <div class="whiteboard-page-control glass" role="group" aria-label="白板页面管理"><button class="icon-button" data-action="whiteboard-page-step" data-direction="previous" aria-label="上一页" ${board.document?.pages?.length>1?'':'disabled'}>${icon('chevronLeft')}</button><button class="whiteboard-page-number" data-action="whiteboard-pages" aria-label="选择白板页">${(board.document?.pages?.findIndex(p=>p.id===page?.id)||0)+1}<span>/ ${board.document?.pages?.length||1}</span></button><button class="icon-button" data-action="whiteboard-page-step" data-direction="next" aria-label="下一页" ${board.document?.pages?.length>1?'':'disabled'}>${icon('chevronRight')}</button><span class="whiteboard-divider"></span><button class="icon-button" data-action="whiteboard-new-page" aria-label="新建页面">${icon('plus')}</button><details class="whiteboard-background-control"><summary aria-label="白板背景">${icon('layers')}</summary><div class="whiteboard-background-menu"><span>画布背景</span><div>${[['white','白色'],['warm','暖白'],['gray','浅灰'],['green','浅绿'],['graphite','石墨'],['blue','浅蓝'],['grid','网格'],['lined','横线'],['dot','点阵']].map(([v,l])=>`<button type="button" data-action="whiteboard-background-set" data-value="${v}" aria-pressed="${(page?.background||'white')===v}">${esc(l)}</button>`).join('')}</div></div></details></div>
  </section>`;
}

async function search(params={}) {
  const q=params.q||''; const result=q?await api(`/api/admin/search/global?${queryParams({q})}`):{groups:[]};
  const routeForView = view => view === 'special-schedule' ? 'specialSchedule' : view;
  const groups=(result.groups||[]).map(g=>section(g.type,list((g.items||[]).map(item=>{const view=item.view;const route=routeForView(view);const action=view==='library'?'open-entry':view==='drafts'?'edit-draft':view==='scheduled'?'edit-scheduled':`go-${route}`;const id=view==='drafts'?item.date:item.id;return listRow({title:item.title||'未命名',detail:item.date?formatDate(item.date):'',meta:item.type,actions:rowAction('打开',action,id)});} )))).join('');
  return `${pageHeading('全局搜索','搜索知识内容、课程、任务及功能入口') }<label class="search-field">${icon('search')}<input id="global-query" type="search" value="${attr(q)}" placeholder="输入要查找的内容"></label>${q?groups||emptyState('没有匹配结果','尝试更短的关键词。'):emptyState('搜索 ClassNote','输入关键词后搜索内容和功能')}`;
}

async function settings() {
  let security=null; try{security=await api('/api/admin/security');}catch{}
  const navStyle=localStorage.getItem('classnote.admin-v2.nav')||'icon-only';
  const theme=localStorage.getItem('classnote.admin-v2.theme')||'system';
  const themeLabel=({system:'跟随系统',light:'浅色',dark:'深色'})[theme]||'跟随系统';
  const navLabel=navStyle==='labels'?'图标与文字':'仅图标';
  const reducedMotion=localStorage.getItem('classnote.admin-v2.reduce-motion')==='true';
  const version=document.querySelector('meta[name="classnote-version"]')?.content||'未知';
  return `${pageHeading('系统设置','外观偏好保存在当前浏览器；业务数据按班级与终端保存')}
    ${section('个性化',settingsRow('外观主题',themeLabel,`<select id="theme-select" class="select-control" aria-label="外观主题"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select>`,'sun')+settingsRow('底部导航',navLabel,`<select id="nav-style-select" class="select-control" aria-label="底部导航样式"><option value="icon-only" ${navStyle==='icon-only'?'selected':''}>仅图标</option><option value="labels" ${navStyle==='labels'?'selected':''}>图标与文字</option></select>`,'grid')+settingsRow('减少动态效果','缩短过渡并减少非必要位移',`<input id="reduce-motion-select" class="switch" role="switch" type="checkbox" aria-label="减少动态效果" ${reducedMotion?'checked':''}>`,'layers'))}
    ${section('通知与控制',settingsRow('展示控制','终端选择、展示配置、命令回执与播放队列',`<button class="button button--quiet" data-go="display">打开</button>`,'monitor')+settingsRow('教学场景','保存并快速应用展示模式和大屏配置',`<button class="button button--quiet" data-go="scenarios">管理</button>`,'layers'))}
    ${section('安全与数据',settingsRow('管理员访问',security?security.has_password?'密码已设置 · 登录保护开启':'尚未设置管理员密码':'安全状态暂不可用',`<button class="button button--quiet" data-go="security">查看</button>`,'settings')+settingsRow('运行环境','检查应用、数据库、媒体存储及主机状态',`<button class="button button--quiet" data-go="runtime">诊断</button>`,'globe'))}
    ${section('班级与终端',settingsRow('班级管理','班级资料、切换及班级数据范围',`<button class="button button--quiet" data-go="classes">管理</button>`,'users')+settingsRow('终端管理','设备绑定、状态、目标选择及终端详情',`<button class="button button--quiet" data-go="devices">管理</button>`,'device'))}
    ${section('系统与支持',settingsRow('帮助中心','查看使用说明与常见操作',`<button class="button button--quiet" data-go="help">打开</button>`,'bookOpen')+settingsRow('关于 ClassNote',`版本 ${version}`,`<button class="button button--quiet" data-go="about">查看</button>`,'info'))}`;
}

async function security() {
  let access;
  try { access=await api('/api/admin/security'); }
  catch(error) { return `${pageHeading('管理员访问','安全状态无法读取')}${errorState(error.message,'reload')}`; }
  const currentPassword=access.has_password?'密码已设置':'尚未设置密码';
  return `${pageHeading('管理员访问','公网管理端要求使用管理员密码登录')}
    ${section('访问保护',settingsRow('管理员登录','公网登录保护不可关闭',chip('已启用','green'),'settings')+settingsRow('密码状态',currentPassword,button('修改密码','change-admin-password','quiet','edit'),'lock'))}
    <p class="helper-text">密码只以哈希形式保存在服务端。修改密码前需验证当前密码；保存后现有登录会话会失效，需要使用新密码重新登录。</p>`;
}

async function runtime() {
  const d=await api('/api/admin/runtime/diagnostics');
  const statusCard=(name,item)=>`<div class="setting-row"><div><strong>${esc(name)}</strong><small>${esc(item?.detail||'没有诊断信息')}</small></div>${chip(statusLabel(item?.status),item?.status==='normal'?'green':item?.status==='error'?'red':'orange')}</div>`;
  const bytes=value=>{const size=Number(value);if(!Number.isFinite(size)||size<0)return '不可用';if(size<1024)return `${Math.round(size)} B`;if(size<1048576)return `${(size/1024).toFixed(1)} KB`;if(size<1073741824)return `${(size/1048576).toFixed(1)} MB`;return `${(size/1073741824).toFixed(2)} GB`;};
  const uptime=seconds=>{const total=Math.max(0,Math.round(Number(seconds)||0));const days=Math.floor(total/86400),hours=Math.floor(total%86400/3600),minutes=Math.floor(total%3600/60);return days?`${days} 天 ${hours} 小时 ${minutes} 分`:`${hours} 小时 ${minutes} 分`;};
  const cpu=d.runtime?.cpu,memory=d.runtime?.memory,storage=d.runtime?.storage;
  const resourceRows=[
    ['部署平台',d.application?.platform||'部署环境未提供'],
    ['服务运行时长',Number.isFinite(Number(d.application?.uptime_seconds))?uptime(d.application.uptime_seconds):'部署环境未提供'],
    ['逻辑 CPU 核心',cpu?.logical_cores?`${cpu.logical_cores} 核 · 负载 ${(cpu.load_average||[]).map(value=>Number(value).toFixed(2)).join(' / ')||'不可用'}`:'部署适配器未提供'],
    ['进程内存（RSS）',memory?.process_rss_bytes!=null?`${bytes(memory.process_rss_bytes)} · 堆 ${bytes(memory.process_heap_used_bytes)}`:'部署适配器未提供'],
    ['主机内存',memory?.system_total_bytes?`${bytes(memory.system_free_bytes)} 可用 / ${bytes(memory.system_total_bytes)} 总计`:'部署适配器未提供'],
    ['数据卷磁盘',storage?.total_bytes?`${bytes(storage.available_bytes)} 可用 / ${bytes(storage.total_bytes)} 总计`:'部署适配器未提供']
  ];
  const logRows=Array.isArray(d.logs)?d.logs:[];
  return `${pageHeading('运行环境','诊断仅显示服务端实际提供的信息',button('重新检测','reload','quiet','refresh'))}<div class="inline-meta"><span>检查时间 ${new Date(d.checked_at).toLocaleString('zh-CN')}</span><span>${d.application?.secure_transport?'HTTPS':'HTTP'}</span></div>${section('服务状态',statusCard('应用服务',d.application)+statusCard('数据库',d.database)+statusCard('媒体存储',d.media)+statusCard('实时通道',d.realtime)+statusCard('主机资源',d.runtime))}${section('主机与资源',`${d.runtime?.status==='normal'?'实际读取':'部署适配器未提供'}`,list(resourceRows.map(([label,value])=>listRow({title:label,meta:value}))))}${section('最近操作日志',`${logRows.length} 条`,logRows.length?list(logRows.map(row=>listRow({title:row.action||'未命名操作',detail:row.target?`目标 ${row.target}`:'无目标',meta:row.created_at?new Date(row.created_at).toLocaleString('zh-CN'):'时间未知'}))):emptyState('没有可显示的操作日志','系统日志只保留最近 20 条脱敏记录。'))}<div class="surface surface-pad"><div><strong>访问地址</strong><p class="code-text">${esc(d.application?.public_base_url||location.origin)}</p></div><p class="helper-text">CPU、内存与磁盘来自部署适配器（CVM 读取真实主机指标）；浏览器无法读取的数据不会估算。日志不包含密码、终端令牌或知识内容。</p></div>`;
}

async function help() { return `${pageHeading('帮助中心','ClassNote 操作指南')}${section('常见操作',`<details class="help-item"><summary>如何绑定教室大屏？</summary><p>在大屏打开配对页面，管理端进入终端管理并输入配对码。绑定后需要等待终端心跳确认在线。</p></details><details class="help-item"><summary>保存媒体会立即投放吗？</summary><p>不会。上传仅保存资源；需要通过预览或播放队列明确选择目标终端后才会投放。</p></details><details class="help-item"><summary>如何区分草稿和正式记录？</summary><p>草稿保存在草稿箱，不会出现在正式知识库；发布后可通过历史版本查看文本变更。</p></details>`)}${section('系统链接',`<button class="button" data-go="about">关于 ClassNote</button><a class="button" href="/display.html" target="_blank" rel="noreferrer">打开教室大屏</a>`)}`; }
function formatBuildDate(value, options = {}) {
  if (!value || !Number.isFinite(Date.parse(value))) return '未记录';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: options.time ? 'medium' : undefined }).format(new Date(value));
}
const aboutLinkRow = (route,label,iconName) => `<button class="list-row about-link" data-go="${attr(route)}"><span class="about-link__leading"><span class="row-icon">${icon(iconName)}</span><span class="list-row__title">${esc(label)}</span></span><span class="list-row__actions">${icon('chevron')}</span></button>`;
async function about() {
  const version=document.querySelector('meta[name="classnote-version"]')?.content||'未知';
  const built=document.querySelector('meta[name="classnote-build"]')?.content||'';
  const commit=document.querySelector('meta[name="classnote-commit"]')?.content||'';
  const buildId=document.querySelector('meta[name="classnote-build-id"]')?.content||'未记录';
  const shortSha=/^[a-f0-9]{40,64}$/i.test(commit)?commit.slice(0,12):commit||'未记录';
  const buildTime=formatBuildDate(built,{time:true});
  return `${pageHeading('关于 ClassNote')}
    <div class="about-brand"><strong class="brand-word">classnote</strong><span>版本 ${esc(version)}</span></div>
    ${section('构建信息',list([
      listRow({title:'当前版本',meta:esc(version)}),
      listRow({title:'构建日期',meta:esc(formatBuildDate(built))}),
      listRow({title:'构建时间',meta:esc(buildTime)}),
      listRow({title:'构建编号',meta:esc(buildId)}),
      listRow({title:'Git 提交',meta:shortSha==='未记录'||shortSha==='uncommitted'?esc(shortSha):`<button type="button" class="code-copy" data-action="copy-text" data-value="${attr(commit)}" title="复制完整 SHA">${esc(shortSha)} ${icon('copy')}</button>`})
    ]))}
    ${section('ClassNote',list([
      aboutLinkRow('release-history','版本更新记录','clock'),
      aboutLinkRow('product-info','产品信息','info'),
      aboutLinkRow('help','帮助中心','bookOpen'),
      aboutLinkRow('privacy-info','隐私说明','lock'),
      aboutLinkRow('licenses','开源组件','layers'),
      aboutLinkRow('runtime','服务器与运行环境','globe')
    ]))}`;
}

function productInfo() {
  return `${pageHeading('产品信息')}
    <section class="surface surface-pad product-info">
      <strong class="brand-word">classnote</strong>
      <p>ClassNote 是用于课堂知识管理与教室终端控制的教学工作台。</p>
      <p>教师可以按班级维护知识记录、课程安排、学习任务和公告，并将选定内容发送到教室终端展示。管理端与教室大屏共享同一业务数据和终端状态。</p>
    </section>
    ${section('产品能力',list([
      listRow({title:'内容管理',detail:'知识点、草稿、媒体资源与发布记录'}),
      listRow({title:'教学组织',detail:'班级课程表、临时调课、学习任务与公告'}),
      listRow({title:'教室终端',detail:'展示控制、展示队列、桌面时钟、综合信息布局与电子白板'})
    ]))}`;
}
function privacyInfo() {
  return `${pageHeading('隐私说明')}${section('当前仓库状态',emptyState('尚无已发布的隐私说明','当前仓库没有可核实的隐私政策文件。本页不推测或代替经审定的隐私条款。'))}${section('实施说明',list([
    listRow({title:'发布状态',detail:'尚未在当前代码库中记录正式隐私说明。'}),
    listRow({title:'下一步',detail:'由项目管理方提供经过审定的隐私说明后，再将其作为正式内容发布。'})
  ]))}`;
}

async function releaseHistory(params = {}) {
  let releases;
  try { const response=await fetch('/assets/releases.json',{cache:'no-cache'});if(!response.ok)throw new Error(`版本记录请求失败（HTTP ${response.status}）。`);releases=await response.json();if(!Array.isArray(releases))throw new Error('版本记录格式无效。'); }
  catch(error) { return `${pageHeading('版本更新记录')}${errorState(error.message,'reload')}`; }
  const query=(params.q||'').trim().toLocaleLowerCase(), current=document.querySelector('meta[name="classnote-version"]')?.content||'';
  const matches=releases.filter(item=>`${item.version} ${item.title} ${item.summary} ${item.channel||''} ${(item.sections||[]).flatMap(group=>group.items||[]).join(' ')}`.toLocaleLowerCase().includes(query));
  const channelLabel={stable:'正式发布',preview:'预览版',documented:'仓库文档记录',development:'开发记录'};
  const sorted=[...matches].sort((a,b)=>{
    const left=a.publishedAt?Date.parse(a.publishedAt):0,right=b.publishedAt?Date.parse(b.publishedAt):0;
    return right-left||String(b.version).localeCompare(String(a.version),undefined,{numeric:true});
  });
  const rows=sorted.map(item=>`<details class="release-record" ${item.version===current?'open':''}><summary><span class="release-record__version">${esc(item.version)}${item.version===current?chip('当前运行','blue'):''}</span><span class="release-record__title">${esc(item.title||'版本记录')}</span><span class="release-record__date">${esc(item.publishedAt?formatBuildDate(item.publishedAt):'发布日期未记录')} · ${esc(channelLabel[item.channel]||'类型未记录')}</span>${icon('chevron')}</summary><div class="release-record__body"><p>${esc(item.summary||'')}</p>${(item.sections||[]).map(group=>`<section><h3>${esc(group.title)}</h3><ul>${(group.items||[]).map(line=>`<li>${esc(line)}</li>`).join('')}</ul></section>`).join('')}<small>来源：${esc(item.sourceRef||'仓库版本记录')}${item.channel==='documented'?' · 仓库文档记录，发布日期未核实':''}</small></div></details>`).join('');
  return `${pageHeading('版本更新记录',`${releases.length} 条有仓库依据的版本记录`)}<label class="search-field release-search">${icon('search')}<input id="release-query" data-release-query type="search" value="${attr(params.q||'')}" placeholder="按版本或内容搜索" autocomplete="off"></label><div class="release-results" data-release-results>${rows}</div><div class="release-empty" data-release-empty ${rows?'hidden':''}>${emptyState('没有匹配的版本','尝试其他版本号或关键词。')}</div><p class="helper-text">发布日期仅在仓库记录明确提供时显示；构建时间与发布日期分别记录。</p>`;
}

async function openSourceLicenses() {
  let packages;
  try { const response=await fetch('/assets/open-source-components.json',{cache:'no-cache'});if(!response.ok)throw new Error(`组件清单请求失败（HTTP ${response.status}）。`);packages=await response.json();if(!Array.isArray(packages))throw new Error('组件清单格式无效。'); }
  catch(error) { return `${pageHeading('开源组件')}${errorState(error.message,'reload')}`; }
  return `${pageHeading('开源组件',`${packages.length} 个直接依赖 · 清单来自当前构建依赖元数据`)}${packages.length?list(packages.map(item=>listRow({title:item.name,detail:`版本 ${item.version}`,meta:item.license||'许可证信息未声明'}))):emptyState('没有直接依赖记录')}`;
}

const motionCatalogFallback = [
  ['spatial-reflow','空间重构','同一内容连续移动并落入新的布局位置。'],['glass-focus','玻璃聚焦','内容分层失焦、轻退，再恢复清晰。'],['layered-reveal','层叠展开','主内容与侧区依次展开，形成清楚层级。'],['light-curtain','流光揭幕','低亮度光幕扫过并揭示新布局。'],['spatial-travel','空间穿梭','有限纵深与轻微位移连接前后场景。'],['module-recompose','模块重组','按模块分组错峰移动至新的位置。']
];
async function motionLab() {
  const [saved,devices]=await Promise.all([api('/api/admin/display/settings'),state.devices.length?Promise.resolve(state.devices):api('/api/admin/devices')]);
  state.devices=devices;const settings=saved.settings||{};state.data.set('display-settings',settings);
  const catalog=window.ClassNoteDisplayMotion?.definitions||motionCatalogFallback;
  const storedEffect=settings.display_transition_effect||'spatial-reflow';
  const current=catalog.some(item=>item.id===storedEffect)?storedEffect:'';
  const stageUrl=`/display.html?${queryParams({preview:'1',class_id:state.classId||'default',terminal_id:state.targetId||''})}`;
  const cards=catalog.map(item=>{
    const id=item.id,selected=id===current;
    return `<button type="button" class="motion-effect-card ${selected?'is-selected':''}" data-action="motion-effect-select" data-value="${attr(id)}" aria-pressed="${selected}" data-motion-effect-card="${attr(id)}"><span class="motion-effect-card__head"><strong>${esc(item.name)}</strong><span class="motion-effect-check">${selected?icon('check'):''}</span></span><span class="motion-effect-card__sample motion-thumbnail" data-motion-thumbnail="${attr(id)}" data-layout="classic"><i data-motion-key="sample-main"></i><b data-motion-key="sample-title"></b><em data-motion-key="sample-side"></em></span><small>${esc(item.description)}</small></button>`;
  }).join('');
  return `${pageHeading('大屏转场动效','动效预览只在当前预览画面执行，不会发送终端命令')}
    <section class="motion-workspace">
      <div class="motion-preview-panel surface">
        <div class="motion-preview-panel__head"><div><strong>真实大屏预览</strong><small>${esc(targetLabelForMotion(state.targetId,devices))} · 使用大屏实际渲染页面</small></div><button type="button" class="button button--quiet" data-action="motion-fullscreen">${icon('fullscreen')}<span>全屏</span></button></div>
        <div class="motion-preview-frame-wrap"><iframe id="motion-preview-frame" title="ClassNote 大屏实际渲染预览" src="${attr(stageUrl)}" loading="eager" allowfullscreen></iframe></div>
        <div class="motion-preview-actions"><button class="button" type="button" data-action="motion-play">${icon('play')}<span>播放预览</span></button><label class="motion-direction"><span>切换方向</span><select id="motion-direction"><option value="toggle">来回切换</option><option value="classic-to-apple">经典 → Apple</option><option value="apple-to-classic">Apple → 经典</option></select></label><span id="motion-preview-status" role="status" aria-live="polite">预览不会改变已保存配置。</span></div>
      </div>
      <form id="motion-settings-form" class="motion-settings-form" data-original-duration="${Number(settings.display_transition_duration||1.1)}">
        <input type="hidden" name="display_transition_effect" id="motion-effect-value" value="${attr(storedEffect)}">
        <div class="motion-section-heading"><div><h2>切换特效</h2><p>选择效果后可在真实大屏页面预览。</p></div></div>
        <div class="motion-effect-grid">${cards}</div>
        <section class="motion-options surface"><div class="motion-options__head"><strong>动效设置</strong><span>保存后写入当前班级/终端配置</span></div><div class="motion-options__grid">
          <label class="field"><span>动效级别</span><select name="display_motion_profile">${[['adaptive','自适应'],['cinematic','增强'],['balanced','均衡'],['performance','性能优先'],['off','关闭动效']].map(([v,l])=>option(v,l,settings.display_motion_profile||'adaptive')).join('')}</select></label>
          <label class="field motion-duration-field"><span>过渡时长 <output id="motion-duration-value">${Number(settings.display_transition_duration||1.1).toFixed(2)} 秒</output></span><input type="range" name="display_transition_duration" data-motion-duration min="0.5" max="1.8" step="0.05" value="${Math.max(.5,Number(settings.display_transition_duration||1.1))}" aria-label="转场时长"></label>
        </div><div class="form-actions"><button class="button" type="button" data-action="motion-reset">恢复推荐默认</button><button class="button button--primary" type="submit">保存动效设置</button></div><p class="helper-text">旧版设置兼容映射：叠化→基础叠化回退，轻推→空间穿梭，缩放→空间重构，柔焦→玻璃聚焦，遮罩→层叠展开，溶解→模块重组。选择并保存新效果后将使用新 ID。</p></section>
      </form>
    </section>`;
}

function componentStudio() {
  const icons=availableIcons.map(name=>`<span class="component-icon-sample" title="${attr(name)}">${icon(name)}<small>${esc(name)}</small></span>`).join('');
  return `<section class="component-studio">
    ${pageHeading('组件实验室','仅供验收；此页面使用管理端正式组件，不写入业务数据。')}
    <div class="component-studio__group"><h2>图标系统 <small>${availableIcons.length} 个本地 Lucide 图标</small></h2><div class="component-icon-grid">${icons}</div></div>
    <div class="component-studio__group"><h2>固态玻璃与操作反馈</h2><div class="component-studio__samples"><div class="glass component-glass-sample"><span class="row-icon">${icon('settings')}</span><strong>共享 Glass 表面</strong><small>复用正式导航与悬浮层的材质令牌</small></div><button class="button button--primary" data-action="studio-toast">显示正式 Toast</button><button class="button" data-action="studio-dialog">打开正式 Dialog</button><button class="button" data-action="studio-motion">进入动效实验室</button></div></div>
    <div class="component-studio__group"><h2>站内控件</h2><div class="component-studio__controls">${field('单选选择器','studio_choice','a',{type:'select',choices:[{value:'a',label:'选项 A'},{value:'b',label:'选项 B'}]})}${field('日期选择器','studio_date',dateToday(),{type:'date'})}${field('颜色选择器','studio_color','#007AFF',{type:'color'})}${field('数量步进器','studio_step',2,{type:'number',min:0,max:10})}<label class="field"><span>范围滑块 <output data-studio-range-value>50</output></span><input type="range" min="0" max="100" value="50" data-studio-range></label><label class="field field--check"><input type="checkbox"><span>复选状态</span></label><label class="field field--check"><input type="radio" name="studio-radio" checked><span>单选状态 A</span></label><label class="field field--check"><input type="radio" name="studio-radio"><span>单选状态 B</span></label><label class="field"><span>保护样例：现有时间选择器（不由本控件套件增强）</span><input type="time" value="08:30" data-time-picker></label><label class="field"><span>长列表搜索</span><select name="studio-long-select">${Array.from({length:12},(_,index)=>option(`sample-${index+1}`,`示例选项 ${index+1}`,index===0?'sample-1':'' )).join('')}</select></label></div></div>
    <div class="component-studio__group"><h2>减少动态效果</h2><p>当前系统偏好：<strong>${localStorage.getItem('classnote.admin-v2.reduce-motion')==='true'?'已减少':'标准动画'}</strong></p><small>该设置保存在当前浏览器，不会修改终端偏好。</small></div>
  </section>`;
}

function targetLabelForMotion(targetId,devices){return devices.find(item=>item.terminal_id===targetId)?.terminal_name||'班级预览';}

export async function renderRoute(route, params={}) {
  switch (route) {
    case 'overview': return overview();
    case 'knowledge': return knowledge(params);
    case 'editor': return editor(params);
    case 'drafts': case 'scheduled': case 'trash': return contentBucket(route);
    case 'classes': return classes();
    case 'devices': return devices();
    case 'display': return display();
    case 'clock': return desktopClock(params);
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
    case 'layout-editor': return layoutEditor(params);
    case 'queue': return queue();
    case 'search': return search(params);
    case 'settings': return settings();
    case 'security': return security();
    case 'runtime': return runtime();
    case 'help': return help();
    case 'about': return about();
    case 'product-info': return productInfo();
    case 'privacy-info': return privacyInfo();
    case 'release-history': return releaseHistory(params);
    case 'licenses': return openSourceLicenses();
    case 'motion': return motionLab();
    case 'component-studio': return params.studio==='1' ? componentStudio() : `${pageHeading('组件实验室')}${emptyState('此页面仅供开发验收','打开 #/component-studio?studio=1 可查看共享控件样例。')}`;
    case 'features': return `${pageHeading('功能中心','按内容、教学和设备展示管理功能')}<label class="search-field feature-search">${icon('search')}<input id="feature-query" type="search" placeholder="搜索功能"></label>${featureTiles()}`;
    default: return `${pageHeading(routes[route]?.title||'ClassNote')}${errorState('该页面暂不可用。')}`;
  }
}

export { rowAction, option, dateToday, statusLabel, weekdays, errorPage, loadingState, emptyState, pageHeading, section, chip, list, stat, field, icon, $, esc, attr, button, iconButton, formatDate, shortText, primaryTabs };

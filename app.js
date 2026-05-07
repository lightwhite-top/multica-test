const STORE_KEY = "pomodoro-rpg-todo:v1";
const LEVEL_XP = 120;
const PRIORITY_LABELS = { low: "低优先级", medium: "中优先级", high: "高优先级" };
const PRIORITY_REWARDS = { low: 20, medium: 35, high: 50 };
const ACHIEVEMENTS = [
  { code: "first_focus", icon: "🌱", name: "初次启程", description: "完成第 1 个番茄专注", test: (user) => focusDone(user).length >= 1 },
  { code: "focus_10", icon: "🍅", name: "番茄收割者", description: "累计完成 10 个番茄", test: (user) => focusDone(user).length >= 10 },
  { code: "task_10", icon: "⚔️", name: "任务猎手", description: "累计完成 10 个任务", test: (user) => user.tasks.filter((task) => task.status === "done").length >= 10 },
  { code: "streak_3", icon: "🔥", name: "三日连击", description: "连续 3 天完成专注", test: (user) => user.currentStreak >= 3 },
  { code: "level_5", icon: "👑", name: "成长达人", description: "达到等级 5", test: (user) => levelInfo(user.xp).level >= 5 },
  { code: "perfect_plan", icon: "🏆", name: "计划大师", description: "任意任务完成番茄数达到预计数", test: (user) => user.tasks.some((task) => task.estimatedPomodoros > 0 && task.completedPomodoros >= task.estimatedPomodoros) },
];

let state = loadState();
let activeView = "dashboard";
let authMode = "login";
let taskFilter = "all";
let modal = null;
let toasts = [];
let burstVisible = false;

document.addEventListener("click", onClick);
document.addEventListener("submit", onSubmit);
setInterval(tick, 1000);
render();

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && Array.isArray(saved.users)) return saved;
  } catch (error) {
    console.warn(error);
  }
  return { users: [], activeUserId: null };
}

function saveState() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

function settings() {
  return { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, longBreakInterval: 4 };
}

function timerDefaults(user, taskId = null) {
  const seconds = Number(user.settings.focusMinutes) * 60;
  return { mode: "focus", status: "idle", taskId, plannedSeconds: seconds, remainingSeconds: seconds, startedAt: null, endAt: null };
}

function currentUser() {
  const user = state.users.find((item) => item.id === state.activeUserId) || null;
  if (!user) return null;
  user.tasks ||= [];
  user.sessions ||= [];
  user.achievements ||= [];
  user.settings ||= settings();
  user.xp ||= 0;
  user.currentStreak ||= 0;
  user.longestStreak ||= 0;
  user.focusCycleCount ||= 0;
  user.currentTimer ||= timerDefaults(user);
  return user;
}

function render() {
  const user = currentUser();
  document.title = user ? `番茄勇者 Todo · ${titleTimer(user)}` : "番茄勇者 Todo";
  document.getElementById("app").innerHTML = user ? renderApp(user) : renderAuth();
}

function renderAuth() {
  const isLogin = authMode === "login";
  return `<main class="auth-screen"><section class="auth-card">
    <div class="auth-hero"><div class="brand-badge">🍅</div><h1>番茄勇者 Todo</h1><p>登录后管理任务、启动番茄专注、获得 XP、升级、解锁徽章。MVP 使用浏览器本地存储保存账号和数据，刷新后不会丢失。</p><div class="badges"><span class="badge">🎮 游戏化成长</span><span class="badge">✅ Todo 管理</span><span class="badge">⏱️ 番茄钟</span></div></div>
    <div class="auth-form"><div class="auth-tabs"><button class="auth-tab ${isLogin ? "active" : ""}" type="button" data-action="set-auth" data-mode="login">登录</button><button class="auth-tab ${!isLogin ? "active" : ""}" type="button" data-action="set-auth" data-mode="register">注册</button></div>
    <form data-auth-form>${!isLogin ? field("username", "勇者昵称", "text", "例如：番茄骑士", "", "required maxlength='18'") : ""}${field("email", "邮箱", "email", "you@example.com", "", "required")}${field("password", "密码", "password", "至少 6 位", "", "required minlength='6'")}<button class="button primary block" type="submit">${isLogin ? "进入专注世界" : "创建账号"}</button><p class="form-hint">纯前端 MVP：账号仅保存在当前浏览器，未连接云端服务。</p><div id="auth-message"></div></form></div>
  </section></main>`;
}

function renderApp(user) {
  return `<div class="app-shell"><header class="topbar"><div class="brand"><div class="brand-badge">🍅</div><div><h1>番茄勇者 Todo</h1><p>用番茄钟刷任务、攒经验、解锁成就</p></div></div><div class="user-pill"><span class="avatar">${esc(user.username[0] || "U")}</span><span>${esc(user.username)}</span><button class="button small ghost" type="button" data-action="logout">退出</button></div></header><div class="layout">${sidebar(user)}<main class="main-panel">${mainView(user)}</main></div></div>${modal ? taskModal(user) : ""}${toastHtml()}${burstVisible ? `<div class="pomodoro-burst"><span>🍅</span></div>` : ""}`;
}

function sidebar(user) {
  const info = levelInfo(user.xp);
  const today = statsForDate(user, localDate(new Date()));
  const nav = [["dashboard", "🏠", "首页"], ["tasks", "✅", "任务"], ["focus", "⏱️", "专注"], ["achievements", "🏅", "成就"], ["stats", "📊", "统计"], ["settings", "⚙️", "设置"]];
  return `<aside class="sidebar"><div class="profile-card"><div class="level-row"><div><strong>${esc(user.username)}</strong><div class="muted">${esc(user.email)}</div></div><span class="level-badge">Lv.${info.level}</span></div><div class="xp-bar"><div class="xp-fill" style="width:${info.progress}%"></div></div><div class="muted">${info.current} / ${LEVEL_XP} XP 升到下一等级</div></div><nav class="nav-list">${nav.map(([view, icon, label]) => `<button class="nav-button ${activeView === view ? "active" : ""}" type="button" data-view="${view}"><span>${icon}</span><span>${label}</span></button>`).join("")}</nav><div class="quick-stats"><div class="quick-stat"><div class="stat-value">${today.pomodoros}</div><div class="stat-label">今日番茄</div></div><div class="quick-stat"><div class="stat-value">${user.currentStreak}</div><div class="stat-label">连续天数</div></div><div class="quick-stat"><div class="stat-value">${today.doneTasks}</div><div class="stat-label">今日完成</div></div><div class="quick-stat"><div class="stat-value">${user.achievements.length}</div><div class="stat-label">徽章</div></div></div></aside>`;
}

function mainView(user) {
  if (activeView === "tasks") return tasksView(user);
  if (activeView === "focus") return focusView(user);
  if (activeView === "achievements") return achievementsView(user);
  if (activeView === "stats") return statsView(user);
  if (activeView === "settings") return settingsView(user);
  return dashboard(user);
}

function dashboard(user) {
  const today = statsForDate(user, localDate(new Date()));
  const nextTasks = sortedTasks(user.tasks).filter((task) => task.status !== "done").slice(0, 4);
  const info = levelInfo(user.xp);
  return `<section class="hero-card"><div class="hero-copy"><h2>今天也来刷一轮番茄副本吧</h2><p>选择一个任务，启动 ${user.settings.focusMinutes} 分钟专注。完成番茄可获得 XP，完成任务还能得到额外奖励。</p><div class="hero-actions"><button class="button primary" type="button" data-view="tasks">开始任务</button><button class="button" type="button" data-action="open-task-modal">新建任务</button></div></div><div class="hero-tomato">🍅</div></section><section class="dashboard-grid grid">${statCard("今日番茄", today.pomodoros, "已完成专注轮数")}${statCard("今日专注", `${today.focusMinutes}m`, "累计专注时长")}${statCard("今日完成", today.doneTasks, "完成任务数量")}${statCard("等级", `Lv.${info.level}`, `${info.current} XP / 下一级`)}</section><section class="two-col grid"><div class="card"><div class="section-title"><div><h2>待攻克任务</h2><p class="muted">优先选择一个任务开始番茄</p></div><button class="button small" type="button" data-view="tasks">查看全部</button></div>${nextTasks.length ? `<div class="task-list">${nextTasks.map((task) => taskCard(task, true)).join("")}</div>` : empty("还没有任务", "创建第一个任务，开始获得 XP。")}</div><div class="grid">${timerCard(user)}<div class="card"><div class="section-title"><div><h2>最近徽章</h2><p class="muted">解锁条件会自动判定</p></div><button class="button small" type="button" data-view="achievements">成就页</button></div><div class="achievement-list">${ACHIEVEMENTS.slice(0, 3).map((item) => achievement(item, user)).join("")}</div></div></div></section>`;
}

function tasksView(user) {
  const tasks = sortedTasks(user.tasks).filter((task) => taskFilter === "all" || (taskFilter === "done" ? task.status === "done" : task.status !== "done"));
  return `<section><div class="section-title"><div><h2>任务列表</h2><p class="muted">管理 Todo，并从任务直接启动番茄钟。</p></div><button class="button primary" type="button" data-action="open-task-modal">+ 新建任务</button></div><div class="filter-row"><button class="button small ${taskFilter === "all" ? "primary" : ""}" type="button" data-action="filter" data-filter="all">全部</button><button class="button small ${taskFilter === "todo" ? "primary" : ""}" type="button" data-action="filter" data-filter="todo">未完成</button><button class="button small ${taskFilter === "done" ? "primary" : ""}" type="button" data-action="filter" data-filter="done">已完成</button></div><div class="card" style="margin-top:16px">${tasks.length ? `<div class="task-list">${tasks.map((task) => taskCard(task)).join("")}</div>` : empty("没有匹配任务", "换个筛选条件，或新建一个任务。")}</div></section>`;
}

function taskCard(task, compact = false) {
  const progress = Math.min(100, Math.round((task.completedPomodoros / Math.max(task.estimatedPomodoros, 1)) * 100));
  const done = task.status === "done";
  const due = task.dueDate ? `<span class="badge blue">📅 ${esc(task.dueDate)}</span>` : "";
  return `<article class="task-card ${done ? "done" : ""}"><div class="task-head"><div><div class="task-title">${esc(task.title)}</div>${task.notes && !compact ? `<div class="muted">${esc(task.notes)}</div>` : ""}</div><div class="badges"><span class="badge ${task.priority === "high" ? "purple" : task.priority === "low" ? "gray" : ""}">${PRIORITY_LABELS[task.priority] || PRIORITY_LABELS.medium}</span><span class="badge green">🍅 ${task.completedPomodoros}/${task.estimatedPomodoros}</span>${due}</div></div><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div><div class="timer-controls"><button class="button small primary" type="button" data-action="start-focus" data-id="${task.id}" ${done ? "disabled" : ""}>开始番茄</button><button class="button small success" type="button" data-action="toggle-task" data-id="${task.id}">${done ? "设为未完成" : "完成任务"}</button><button class="button small" type="button" data-action="edit-task" data-id="${task.id}">编辑</button><button class="button small danger" type="button" data-action="delete-task" data-id="${task.id}">删除</button></div></article>`;
}

function focusView(user) {
  const tasks = sortedTasks(user.tasks).filter((task) => task.status !== "done");
  return `<section><div class="section-title"><div><h2>专注页</h2><p class="muted">不申请通知权限，也不播放声音；结束时只展示页面内反馈。</p></div></div><section class="two-col grid">${timerCard(user, true)}<div class="card"><div class="section-title"><div><h2>选择任务</h2><p class="muted">从未完成任务开始一轮番茄。</p></div><button class="button small" type="button" data-action="open-task-modal">新建</button></div>${tasks.length ? `<div class="task-list">${tasks.slice(0, 6).map((task) => taskCard(task, true)).join("")}</div>` : empty("暂无未完成任务", "先新建任务，再进入专注。")}</div></section></section>`;
}

function timerCard(user) {
  const timer = user.currentTimer;
  const remaining = remainingSeconds(timer);
  const task = user.tasks.find((item) => item.id === timer.taskId);
  const progress = timer.plannedSeconds ? Math.max(0, Math.min(100, Math.round(((timer.plannedSeconds - remaining) / timer.plannedSeconds) * 100))) : 0;
  return `<div class="card timer-card"><div class="timer-mode">${modeLabel(timer.mode)} · ${statusLabel(timer.status)}</div><div class="timer-display js-timer-display">${formatSeconds(remaining)}</div><div class="progress-track"><div class="progress-fill js-timer-progress" style="width:${progress}%"></div></div><div class="timer-task">${task ? `当前任务：${esc(task.title)}` : timer.mode === "focus" ? "请选择任务开始专注" : "休息时间，恢复能量"}</div><div class="timer-controls">${timerButtons(timer)}</div></div>`;
}

function timerButtons(timer) {
  if (timer.status === "running") return `<button class="button primary" type="button" data-action="pause-timer">暂停</button><button class="button success" type="button" data-action="complete-timer">完成</button><button class="button danger" type="button" data-action="abandon-timer">放弃</button>`;
  if (timer.status === "paused") return `<button class="button primary" type="button" data-action="resume-timer">继续</button><button class="button success" type="button" data-action="complete-timer">完成</button><button class="button danger" type="button" data-action="abandon-timer">放弃</button>`;
  if (timer.mode === "focus") return timer.taskId ? `<button class="button primary" type="button" data-action="start-idle-timer">开始专注</button>` : `<button class="button primary" type="button" data-view="tasks">选择任务</button>`;
  return `<button class="button primary" type="button" data-action="start-idle-timer">开始休息</button><button class="button" type="button" data-action="skip-break">跳过休息</button>`;
}

function achievementsView(user) {
  const info = levelInfo(user.xp);
  return `<section><div class="section-title"><div><h2>等级与成就</h2><p class="muted">完成番茄和任务会自动获得经验与徽章。</p></div></div><div class="card" style="margin-bottom:16px"><div class="level-row"><div><h3>Lv.${info.level} ${esc(user.username)}</h3><p class="muted">总 XP：${user.xp} · 最长连续：${user.longestStreak} 天</p></div><span class="level-badge">${info.current}/${LEVEL_XP} XP</span></div><div class="xp-bar"><div class="xp-fill" style="width:${info.progress}%"></div></div></div><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">${ACHIEVEMENTS.map((item) => achievement(item, user)).join("")}</div></section>`;
}

function achievement(item, user) {
  const unlocked = user.achievements.includes(item.code);
  return `<div class="achievement-card ${unlocked ? "" : "locked"}"><div class="achievement-icon">${item.icon}</div><div style="flex:1"><strong>${esc(item.name)}</strong><div class="muted">${esc(item.description)}</div></div><span class="badge ${unlocked ? "green" : "gray"}">${unlocked ? "已解锁" : "未解锁"}</span></div>`;
}

function statsView(user) {
  const daily = recentDays(7).map((day) => ({ day, ...statsForDate(user, day) }));
  const history = [...user.sessions].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt)).slice(0, 20);
  return `<section><div class="section-title"><div><h2>专注统计</h2><p class="muted">查看最近 7 天与历史记录。</p></div></div><div class="dashboard-grid grid">${daily.map((item) => statCard(item.day.slice(5), `${item.pomodoros}🍅`, `${item.focusMinutes} 分钟 · ${item.doneTasks} 任务`)).join("")}</div><div class="card"><h3>历史记录</h3>${history.length ? `<div class="history-list">${history.map((session) => historyRow(session, user)).join("")}</div>` : empty("暂无历史", "完成一轮番茄后会出现在这里。")}</div></section>`;
}

function historyRow(session, user) {
  const task = user.tasks.find((item) => item.id === session.taskId);
  return `<div class="history-row"><div><strong>${modeLabel(session.type)}</strong><div class="muted">${task ? esc(task.title) : "休息"} · ${dateTime(session.startedAt)}</div></div><div class="badges"><span class="badge ${session.status === "completed" ? "green" : "gray"}">${session.status === "completed" ? "完成" : "放弃"}</span><span class="badge">${Math.round(session.actualDuration / 60)} 分钟</span></div></div>`;
}

function settingsView(user) {
  return `<section><div class="section-title"><div><h2>设置</h2><p class="muted">修改后的时长会应用到下一轮新启动的番茄或休息。</p></div></div><div class="card"><form data-settings-form><div class="settings-grid">${numberField("focusMinutes", "专注时长（分钟）", user.settings.focusMinutes, 1, 180)}${numberField("shortBreakMinutes", "短休息（分钟）", user.settings.shortBreakMinutes, 1, 90)}${numberField("longBreakMinutes", "长休息（分钟）", user.settings.longBreakMinutes, 1, 180)}${numberField("longBreakInterval", "长休息间隔（轮）", user.settings.longBreakInterval, 2, 12)}</div><button class="button primary" type="submit">保存设置</button></form></div><div class="card" style="margin-top:16px"><h3>账号信息</h3><p class="muted">当前账号：${esc(user.email)}</p><p class="form-hint">MVP 不包含通知权限和声音提醒，也未接入后端云同步。</p></div></section>`;
}

function taskModal(user) {
  const task = modal.taskId ? user.tasks.find((item) => item.id === modal.taskId) : null;
  return `<div class="modal-backdrop" data-action="close-modal"><div class="modal-card" role="dialog" aria-modal="true" data-modal-card><div class="section-title"><h3>${task ? "编辑任务" : "新建任务"}</h3><button class="button small ghost" type="button" data-action="close-modal">关闭</button></div><form data-task-form data-id="${task ? task.id : ""}">${field("title", "任务标题", "text", "例如：写周报", task?.title || "", "required maxlength='60'")}<div class="field"><label for="notes">备注</label><textarea id="notes" name="notes" maxlength="280" placeholder="补充说明、目标或拆解步骤">${esc(task?.notes || "")}</textarea></div><div class="settings-grid"><div class="field"><label for="priority">优先级</label><select id="priority" name="priority">${["low", "medium", "high"].map((value) => `<option value="${value}" ${task?.priority === value || (!task && value === "medium") ? "selected" : ""}>${PRIORITY_LABELS[value]}</option>`).join("")}</select></div>${numberField("estimatedPomodoros", "预计番茄数", task?.estimatedPomodoros || 1, 1, 99)}</div>${field("dueDate", "截止日期", "date", "", task?.dueDate || "", "")}<div class="modal-actions"><button class="button primary" type="submit">${task ? "保存修改" : "创建任务"}</button><button class="button" type="button" data-action="close-modal">取消</button></div></form></div></div>`;
}

function onClick(event) {
  const view = event.target.closest("[data-view]");
  if (view) {
    activeView = view.dataset.view;
    render();
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "close-modal" && event.target.closest("[data-modal-card]") && !event.target.matches("button")) return;
  const user = currentUser();
  if (action === "set-auth") {
    authMode = button.dataset.mode;
    render();
    return;
  }
  if (action === "logout") {
    state.activeUserId = null;
    saveState();
    render();
    return;
  }
  if (!user) return;
  if (action === "open-task-modal") modal = { type: "task" };
  if (action === "close-modal") modal = null;
  if (action === "edit-task") modal = { type: "task", taskId: button.dataset.id };
  if (action === "delete-task") deleteTask(user, button.dataset.id);
  if (action === "toggle-task") toggleTask(user, button.dataset.id);
  if (action === "start-focus") startFocus(user, button.dataset.id);
  if (action === "pause-timer") pauseTimer(user);
  if (action === "resume-timer") resumeTimer(user);
  if (action === "complete-timer") completeTimer(user, true);
  if (action === "abandon-timer") abandonTimer(user);
  if (action === "start-idle-timer") startIdleTimer(user);
  if (action === "skip-break") resetFocus(user);
  if (action === "filter") taskFilter = button.dataset.filter;
  saveState();
  render();
}

function onSubmit(event) {
  if (event.target.matches("[data-auth-form]")) {
    event.preventDefault();
    submitAuth(event.target);
  }
  if (event.target.matches("[data-task-form]")) {
    event.preventDefault();
    saveTask(currentUser(), event.target);
  }
  if (event.target.matches("[data-settings-form]")) {
    event.preventDefault();
    saveSettings(currentUser(), event.target);
  }
}

function submitAuth(form) {
  const data = new FormData(form);
  const email = String(data.get("email") || "").trim().toLowerCase();
  const password = String(data.get("password") || "");
  const message = document.getElementById("auth-message");
  if (!email || password.length < 6) return showMessage(message, "请输入有效邮箱和至少 6 位密码。", true);
  if (authMode === "register") {
    if (state.users.some((user) => user.email === email)) return showMessage(message, "该邮箱已注册，请直接登录。", true);
    const user = { id: id("user"), username: String(data.get("username") || "").trim() || email.split("@")[0], email, passwordHash: hash(email, password), xp: 0, currentStreak: 0, longestStreak: 0, lastFocusDate: null, focusCycleCount: 0, settings: settings(), tasks: [], sessions: [], achievements: [], createdAt: new Date().toISOString() };
    user.currentTimer = timerDefaults(user);
    state.users.push(user);
    state.activeUserId = user.id;
    saveState();
    activeView = "dashboard";
    notify("注册成功，欢迎进入番茄世界！");
    render();
    return;
  }
  const user = state.users.find((item) => item.email === email);
  if (!user || user.passwordHash !== hash(email, password)) return showMessage(message, "邮箱或密码不正确。", true);
  state.activeUserId = user.id;
  saveState();
  activeView = "dashboard";
  notify("登录成功，继续你的专注冒险。");
  render();
}

function saveTask(user, form) {
  if (!user) return;
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  if (!title) return notify("任务标题不能为空。");
  const now = new Date().toISOString();
  const values = { title, notes: String(data.get("notes") || "").trim(), priority: String(data.get("priority") || "medium"), estimatedPomodoros: clamp(data.get("estimatedPomodoros"), 1, 99), dueDate: String(data.get("dueDate") || ""), updatedAt: now };
  const task = user.tasks.find((item) => item.id === form.dataset.id);
  if (task) {
    Object.assign(task, values);
    notify("任务已更新。");
  } else {
    user.tasks.unshift({ id: id("task"), ...values, status: "todo", completedPomodoros: 0, createdAt: now, completedAt: null, rewardedAt: null });
    notify("任务已创建，可以开始番茄了。");
  }
  modal = null;
  saveState();
  render();
}

function deleteTask(user, taskId) {
  const task = user.tasks.find((item) => item.id === taskId);
  if (!task || !confirm(`确定删除「${task.title}」吗？相关番茄历史会保留。`)) return;
  user.tasks = user.tasks.filter((item) => item.id !== taskId);
  if (user.currentTimer.taskId === taskId) user.currentTimer = timerDefaults(user);
  notify("任务已删除。");
}

function toggleTask(user, taskId) {
  const task = user.tasks.find((item) => item.id === taskId);
  if (!task) return;
  const done = task.status !== "done";
  task.status = done ? "done" : "todo";
  task.completedAt = done ? new Date().toISOString() : null;
  task.updatedAt = new Date().toISOString();
  if (done && !task.rewardedAt) {
    const reward = PRIORITY_REWARDS[task.priority] || PRIORITY_REWARDS.medium;
    user.xp += reward;
    task.rewardedAt = task.completedAt;
    notify(`任务完成！获得 ${reward} XP。`);
  } else notify(done ? "任务已完成。" : "任务已恢复为未完成。");
  checkAchievements(user);
}

function startFocus(user, taskId) {
  const task = user.tasks.find((item) => item.id === taskId);
  if (!task || task.status === "done") return;
  if (["running", "paused"].includes(user.currentTimer.status) && !confirm("当前有正在进行的计时，是否放弃并开始新的番茄？")) return;
  const seconds = Number(user.settings.focusMinutes) * 60;
  const now = Date.now();
  user.currentTimer = { mode: "focus", status: "running", taskId, plannedSeconds: seconds, remainingSeconds: seconds, startedAt: new Date(now).toISOString(), endAt: new Date(now + seconds * 1000).toISOString() };
  activeView = "focus";
  notify(`开始专注「${task.title}」。`);
}

function pauseTimer(user) {
  const timer = user.currentTimer;
  if (timer.status !== "running") return;
  timer.remainingSeconds = remainingSeconds(timer);
  timer.status = "paused";
  timer.endAt = null;
  notify("计时已暂停。");
}

function resumeTimer(user) {
  const timer = user.currentTimer;
  if (timer.status !== "paused") return;
  const now = Date.now();
  timer.status = "running";
  timer.endAt = new Date(now + timer.remainingSeconds * 1000).toISOString();
  notify("继续计时。");
}

function startIdleTimer(user) {
  const timer = user.currentTimer;
  if (timer.status !== "idle" || (timer.mode === "focus" && !timer.taskId)) return;
  const now = Date.now();
  timer.status = "running";
  timer.startedAt = new Date(now).toISOString();
  timer.endAt = new Date(now + remainingSeconds(timer) * 1000).toISOString();
  notify(timer.mode === "focus" ? "开始专注。" : "开始休息。");
}

function completeTimer(user, manual = false) {
  const timer = user.currentTimer;
  if (!["running", "paused"].includes(timer.status)) return;
  const now = new Date();
  const left = manual ? remainingSeconds(timer) : 0;
  const actual = Math.max(1, timer.plannedSeconds - left);
  user.sessions.push({ id: id("session"), taskId: timer.taskId, type: timer.mode, status: "completed", plannedDuration: timer.plannedSeconds, actualDuration: manual && timer.mode === "focus" ? timer.plannedSeconds : actual, startedAt: timer.startedAt || new Date(now.getTime() - actual * 1000).toISOString(), endedAt: now.toISOString() });
  if (timer.mode === "focus") finishFocus(user, timer.taskId);
  else {
    resetFocus(user);
    notify("休息结束，准备下一轮番茄。");
  }
}

function finishFocus(user, taskId) {
  const task = user.tasks.find((item) => item.id === taskId);
  if (task) {
    task.completedPomodoros += 1;
    task.updatedAt = new Date().toISOString();
  }
  user.xp += 25;
  user.focusCycleCount += 1;
  updateStreak(user);
  checkAchievements(user);
  const mode = user.focusCycleCount % Number(user.settings.longBreakInterval) === 0 ? "long_break" : "short_break";
  const minutes = mode === "long_break" ? user.settings.longBreakMinutes : user.settings.shortBreakMinutes;
  user.currentTimer = { mode, status: "idle", taskId: null, plannedSeconds: Number(minutes) * 60, remainingSeconds: Number(minutes) * 60, startedAt: null, endAt: null };
  burst();
  notify(`番茄完成！获得 25 XP，接下来是${mode === "long_break" ? "长休息" : "短休息"}。`);
}

function abandonTimer(user) {
  const timer = user.currentTimer;
  if (!["running", "paused"].includes(timer.status)) return;
  const actual = Math.max(0, timer.plannedSeconds - remainingSeconds(timer));
  if (actual > 0) user.sessions.push({ id: id("session"), taskId: timer.taskId, type: timer.mode, status: "abandoned", plannedDuration: timer.plannedSeconds, actualDuration: actual, startedAt: timer.startedAt || new Date().toISOString(), endedAt: new Date().toISOString() });
  resetFocus(user);
  notify("本轮计时已放弃。");
}

function resetFocus(user) {
  user.currentTimer = timerDefaults(user);
}

function saveSettings(user, form) {
  const data = new FormData(form);
  user.settings = { focusMinutes: clamp(data.get("focusMinutes"), 1, 180), shortBreakMinutes: clamp(data.get("shortBreakMinutes"), 1, 90), longBreakMinutes: clamp(data.get("longBreakMinutes"), 1, 180), longBreakInterval: clamp(data.get("longBreakInterval"), 2, 12) };
  if (user.currentTimer.status === "idle") user.currentTimer = timerDefaults(user, user.currentTimer.taskId);
  saveState();
  notify("设置已保存。");
  render();
}

function tick() {
  const user = currentUser();
  if (!user || user.currentTimer.status !== "running") return;
  if (remainingSeconds(user.currentTimer) <= 0) {
    completeTimer(user, false);
    saveState();
    render();
    return;
  }
  updateTimerDom(user);
}

function updateTimerDom(user) {
  const timer = user.currentTimer;
  const left = remainingSeconds(timer);
  document.querySelectorAll(".js-timer-display").forEach((node) => (node.textContent = formatSeconds(left)));
  const progress = timer.plannedSeconds ? Math.max(0, Math.min(100, Math.round(((timer.plannedSeconds - left) / timer.plannedSeconds) * 100))) : 0;
  document.querySelectorAll(".js-timer-progress").forEach((node) => (node.style.width = `${progress}%`));
  document.title = `番茄勇者 Todo · ${formatSeconds(left)}`;
}

function remainingSeconds(timer) {
  if (timer.status === "running" && timer.endAt) return Math.max(0, Math.ceil((new Date(timer.endAt).getTime() - Date.now()) / 1000));
  return Math.max(0, Math.ceil(Number(timer.remainingSeconds) || 0));
}

function updateStreak(user) {
  const today = localDate(new Date());
  if (user.lastFocusDate === today) return;
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  user.currentStreak = user.lastFocusDate === localDate(yesterdayDate) ? user.currentStreak + 1 : 1;
  user.longestStreak = Math.max(user.longestStreak, user.currentStreak);
  user.lastFocusDate = today;
}

function checkAchievements(user) {
  ACHIEVEMENTS.forEach((item) => {
    if (!user.achievements.includes(item.code) && item.test(user)) {
      user.achievements.push(item.code);
      notify(`解锁徽章：${item.name}`);
    }
  });
}

function focusDone(user) {
  return user.sessions.filter((session) => session.type === "focus" && session.status === "completed");
}

function statsForDate(user, day) {
  const sessions = focusDone(user).filter((session) => localDate(new Date(session.endedAt)) === day);
  return { pomodoros: sessions.length, focusMinutes: Math.round(sessions.reduce((sum, session) => sum + session.actualDuration, 0) / 60), doneTasks: user.tasks.filter((task) => task.completedAt && localDate(new Date(task.completedAt)) === day).length };
}

function recentDays(count) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (count - index - 1));
    return localDate(date);
  });
}

function sortedTasks(tasks) {
  const rank = { high: 0, medium: 1, low: 2 };
  return [...tasks].sort((a, b) => {
    if (a.status !== b.status) return a.status === "done" ? 1 : -1;
    if ((rank[a.priority] ?? 1) !== (rank[b.priority] ?? 1)) return (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate !== b.dueDate) return a.dueDate ? -1 : 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
}

function levelInfo(xp) {
  const level = Math.floor(xp / LEVEL_XP) + 1;
  const current = xp % LEVEL_XP;
  return { level, current, progress: Math.round((current / LEVEL_XP) * 100) };
}

function statCard(label, value, hint) {
  return `<div class="stat-card"><div class="stat-value">${esc(value)}</div><div class="stat-label">${esc(label)}</div><div class="muted">${esc(hint)}</div></div>`;
}

function field(name, label, type, placeholder, value = "", attrs = "") {
  return `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" placeholder="${esc(placeholder)}" value="${esc(value)}" ${attrs} /></div>`;
}

function numberField(name, label, value, min, max) {
  return `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="number" min="${min}" max="${max}" value="${esc(value)}" required /></div>`;
}

function empty(title, desc) {
  return `<div class="empty-state"><div><strong>${esc(title)}</strong><span>${esc(desc)}</span></div></div>`;
}

function showMessage(container, text, error = false) {
  if (container) container.innerHTML = `<div class="message ${error ? "error" : ""}">${esc(text)}</div>`;
}

function notify(message) {
  toasts.push(message);
  toasts = toasts.slice(-3);
  setTimeout(() => {
    toasts.shift();
    render();
  }, 3200);
}

function toastHtml() {
  return toasts.length ? `<div class="toast-wrap">${toasts.map((message) => `<div class="toast">${esc(message)}</div>`).join("")}</div>` : "";
}

function burst() {
  burstVisible = true;
  setTimeout(() => {
    burstVisible = false;
    render();
  }, 1600);
}

function modeLabel(mode) {
  if (mode === "short_break") return "短休息";
  if (mode === "long_break") return "长休息";
  return "专注番茄";
}

function statusLabel(status) {
  if (status === "running") return "进行中";
  if (status === "paused") return "已暂停";
  return "待开始";
}

function titleTimer(user) {
  return user.currentTimer.status === "running" ? formatSeconds(remainingSeconds(user.currentTimer)) : `Lv.${levelInfo(user.xp).level}`;
}

function formatSeconds(total) {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(Math.floor(total % 60)).padStart(2, "0")}`;
}

function dateTime(value) {
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function clamp(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function id(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function hash(email, password) {
  let value = 5381;
  for (const char of `${email.trim().toLowerCase()}::${password}`) value = (value * 33) ^ char.charCodeAt(0);
  return (value >>> 0).toString(16);
}

function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

/**
 * Demandas Equipes Solano — Apps Script da planilha.
 *
 * Cole este arquivo em Extensões → Apps Script da planilha "Demandas Equipes Solano"
 * e implante como App da Web (Executar como: Eu · Quem pode acessar: Qualquer pessoa).
 *
 * O app (GitHub Pages) lê e grava tudo por aqui: a planilha NÃO precisa ser pública.
 * Cada chamada leva o nome e o PIN da pessoa (aba Usuários).
 *
 * Papéis:
 *   aprovador   → Solano/administração: vê todas as equipes, aprova ou recusa pedidos,
 *                 cria demandas direto no painel, conclui e gerencia equipes e usuários.
 *   colaborador → vê a própria equipe, envia pedidos (vão para a aprovação do Solano)
 *                 e conclui as demandas da própria equipe.
 *   leitura     → só acompanha a própria equipe.
 */
var SHEET_ID = "1Sv4mUWemIaooCxCWAssrKl8nqnnZCRV4m-PcA_LmFeQ";
var SCRIPT_VERSION = "2026-12-28-equipes-v1";
var TZ = "America/Sao_Paulo";
var PUSH_API_DEFAULT = "https://ijjhtfryawtjoxvprjix.supabase.co/functions/v1/solano-push";

var TEAMS_SHEET = "Equipes";
var USERS_SHEET = "Usuários";
var REQUEST_SHEET = "Solicitações";
var TRACKING_SHEET = "Acompanhamento";
var DONE_SHEET = "Realizadas";
var NOT_DONE_SHEET = "Não realizadas";
var LOG_SHEET = "Log";
var SUMMARY_SHEET = "Resumo";

var STATUS_PENDING = "Aguardando aprovação";
var STATUS_APPROVED = "Aprovada";
var STATUS_REJECTED = "Recusada";
var STATUS_TODO = "A fazer";
var STATUS_DONE = "Concluído";
var STATUS_NOT_DONE = "Não realizada";
var ROLE_APPROVER = "aprovador";
var ROLE_MEMBER = "colaborador";
var ROLE_READER = "leitura";
var PRIORITIES = ["Baixa", "Média", "Alta", "Urgente"];

var HEADERS = {};
HEADERS[TRACKING_SHEET] = ["ID", "Demanda", "Situação", "Data de conclusão", "Próximo passo", "Registro", "Equipe", "Solicitante", "Responsável", "Prioridade", "Anexo"];
HEADERS[REQUEST_SHEET] = ["ID", "Data do pedido", "Solicitante", "Equipe", "Demanda", "Descrição", "Prioridade", "Prazo desejado", "Status", "Aprovado por", "Data da decisão", "Observação", "Item criado"];
HEADERS[DONE_SHEET] = ["ID", "Atualização", "Descrição", "Equipe", "Solicitante", "Data do registro", "Situação", "Observação", "Concluído por", "Anexo"];
HEADERS[NOT_DONE_SHEET] = ["ID", "Demanda", "Equipe", "Data", "Quem", "Observação"];
HEADERS[TEAMS_SHEET] = ["ID", "Equipe", "Responsável", "Descrição", "Ativa", "Criada em"];
HEADERS[USERS_SHEET] = ["Nome", "PIN", "Papel", "Equipe", "Ativo", "Criado em"];
HEADERS[LOG_SHEET] = ["Data/hora", "Usuário", "Ação", "ID", "Detalhe", "Equipe"];

var ACTIONS = ["health", "login", "verify", "data", "request", "approve", "reject", "complete", "team_save", "user_save"];

/* ───────────── Entrada do app da web ───────────── */

function doGet(e) {
  return handle_((e && e.parameter) || {}, e && e.parameter && e.parameter.callback);
}

function doPost(e) {
  var data = {};
  try {
    data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    data = {};
  }
  var params = (e && e.parameter) || {};
  Object.keys(params).forEach(function (key) {
    if (data[key] == null || data[key] === "") data[key] = params[key];
  });
  return handle_(data, data.callback || params.callback);
}

function handle_(data, callback) {
  var action = String((data && data.action) || "health");
  try {
    if (action === "health") {
      return respond_({ ok: true, ready: true, actions: ACTIONS, version: SCRIPT_VERSION, sheetId: ss_().getId() }, callback);
    }
    if (ACTIONS.indexOf(action) === -1) {
      return respond_({ ok: false, error: "Ação desconhecida.", code: "unknown", actions: ACTIONS }, callback);
    }
    if (action === "login" || action === "verify") {
      var signed = login_(data);
      if (action === "login") logAction_(signed.name, "login", "", signed.role, signed.team);
      return respond_({ ok: true, name: signed.name, role: signed.role, team: signed.team }, callback);
    }
    var allowed = {
      data: [ROLE_APPROVER, ROLE_MEMBER, ROLE_READER],
      request: [ROLE_APPROVER, ROLE_MEMBER],
      complete: [ROLE_APPROVER, ROLE_MEMBER],
      approve: [ROLE_APPROVER],
      reject: [ROLE_APPROVER],
      team_save: [ROLE_APPROVER],
      user_save: [ROLE_APPROVER],
    }[action];
    var user = actor_(data, allowed);
    var result;
    if (action === "data") result = data_(user);
    else if (action === "request") result = createRequest_(user, data);
    else if (action === "approve") result = approve_(user, data);
    else if (action === "reject") result = reject_(user, data);
    else if (action === "complete") result = complete_(user, data);
    else if (action === "team_save") result = saveTeam_(user, data);
    else result = saveUser_(user, data);
    return respond_(result, callback);
  } catch (err) {
    return respond_({ ok: false, error: String((err && err.message) || err), code: (err && err.code) || "error" }, callback);
  }
}

/* ───────────── Configuração (rode uma vez no editor) ───────────── */

/** Cria ou repara todas as abas, cabeçalhos, formatos e listas. Pode rodar quantas vezes quiser. */
function setup() {
  var ss = ss_();
  ss.setSpreadsheetTimeZone(TZ);
  Object.keys(HEADERS).forEach(function (name) {
    var sheet = sheet_(name);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS[name].length).setFontWeight("bold").setFontColor("#ffffff").setBackground("#1c1c1e");
  });
  sheet_(USERS_SHEET).getRange("B2:B").setNumberFormat("@");
  var teams = readTeams_();
  if (!teams.length) {
    sheet_(TEAMS_SHEET).appendRow(["E-01", "Diretoria", "Solano", "Equipe de exemplo", "Sim", today_()]);
  }
  if (!readUsers_().length) {
    sheet_(USERS_SHEET).appendRow(["Solano", uniquePin_(), ROLE_APPROVER, "Diretoria", "Sim", today_()]);
  }
  SpreadsheetApp.flush();
  return "Planilha pronta. Versão " + SCRIPT_VERSION;
}

/**
 * Liga as notificações: gera o segredo de envio (se ainda não existir), registra este
 * script no serviço de avisos e cria o gatilho diário de prazos (8h).
 * Rode DEPOIS de implantar o app da web.
 */
function configurarAvisos() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty("PUSH_SEND_SECRET");
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty("PUSH_SEND_SECRET", secret);
  }
  if (!props.getProperty("PUSH_API_URL")) props.setProperty("PUSH_API_URL", PUSH_API_DEFAULT);
  var url = "";
  try { url = ScriptApp.getService().getUrl() || ""; } catch (e) { url = ""; }
  var payload = { action: "claim", secret: secret };
  if (/\/exec$/.test(url)) payload.scriptUrl = url;
  var res = UrlFetchApp.fetch(props.getProperty("PUSH_API_URL"), {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  instalarGatilhos();
  Logger.log("Serviço de avisos: " + res.getResponseCode() + " " + res.getContentText());
  Logger.log("URL do app da web: " + (url || "(implante o app da web primeiro)"));
  return res.getContentText();
}

function instalarGatilhos() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "avisarPrazos") ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger("avisarPrazos").timeBased().everyDays(1).atHour(8).inTimezone(TZ).create();
  return "Gatilho diário de prazos criado (8h).";
}

/** Gatilho diário: avisa cada equipe das demandas atrasadas e que vencem hoje. */
function avisarPrazos() {
  var rows = readObjects_(TRACKING_SHEET);
  var today = today_();
  var byTeam = {};
  rows.forEach(function (row) {
    if (!row["Demanda"] || isClosed_(row["Situação"])) return;
    var due = parseDate_(row["Data de conclusão"]);
    if (!due) return;
    var diff = Math.round((due.getTime() - today.getTime()) / 86400000);
    if (diff > 0) return;
    var team = String(row["Equipe"] || "");
    byTeam[team] = byTeam[team] || { overdue: 0, today: 0 };
    if (diff < 0) byTeam[team].overdue += 1;
    else byTeam[team].today += 1;
  });
  Object.keys(byTeam).forEach(function (team) {
    var c = byTeam[team];
    var parts = [];
    if (c.overdue) parts.push(c.overdue + (c.overdue === 1 ? " atrasada" : " atrasadas"));
    if (c.today) parts.push(c.today + " para hoje");
    notify_("Prazos" + (team ? " · " + team : ""), parts.join(" · "), "?tab=ativas", audience_({ team: team, approvers: true }));
  });
}

/** Ao lançar uma linha direto na aba Solicitações, completa ID, data e status. */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== REQUEST_SHEET) return;
  var start = e.range.getRow();
  for (var row = Math.max(start, 2); row < start + e.range.getNumRows(); row++) {
    var map = headerMap_(sheet);
    var values = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
    var title = values[map["demanda"] - 1];
    if (!title) continue;
    if (!values[map["id"] - 1]) sheet.getRange(row, map["id"]).setValue(nextId_(sheet, map["id"], "S-"));
    if (!values[map["data do pedido"] - 1]) sheet.getRange(row, map["data do pedido"]).setValue(today_()).setNumberFormat("dd/MM/yyyy");
    if (!values[map["status"] - 1]) sheet.getRange(row, map["status"]).setValue(STATUS_PENDING);
  }
}

/* ───────────── Autenticação ───────────── */

function login_(data) {
  var pin = String(data.pin || "").trim();
  if (!pin) fail_("Informe o PIN.", "pin");
  assertNotLocked_();
  var name = String(data.name || "").trim();
  var found = readUsers_().filter(function (u) {
    return u.active && u.pin === pin && (!name || fold_(u.name) === fold_(name));
  });
  if (!found.length) {
    noteFail_();
    fail_("PIN incorreto.", "pin");
  }
  if (found.length > 1) fail_("Este PIN está repetido na aba Usuários. Peça ao Solano para trocar.", "pin_dup");
  return found[0];
}

function actor_(data, roles) {
  var user = login_(data);
  if (roles && roles.indexOf(user.role) === -1) fail_("Seu papel (" + user.role + ") não permite esta ação.", "role");
  return user;
}

function assertNotLocked_() {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get("login-fails") || 0);
  if (fails >= 20) fail_("Muitas tentativas. Espere 10 minutos.", "lockout");
}

function noteFail_() {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get("login-fails") || 0) + 1;
  cache.put("login-fails", String(fails), 600);
}

/* ───────────── Leitura para o app ───────────── */

function data_(user) {
  var approver = user.role === ROLE_APPROVER;
  var team = fold_(user.team);
  function mine(row, label) {
    return approver || fold_(row[label]) === team;
  }
  var tracking = tableOf_(TRACKING_SHEET, function (r) { return mine(r, "Equipe"); });
  var requests = tableOf_(REQUEST_SHEET, function (r) {
    return approver || fold_(r["Equipe"]) === team || fold_(r["Solicitante"]) === fold_(user.name);
  });
  var done = tableOf_(DONE_SHEET, function (r) { return mine(r, "Equipe"); });
  var notDone = tableOf_(NOT_DONE_SHEET, function (r) { return mine(r, "Equipe"); });
  var teams = tableOf_(TEAMS_SHEET, function (r) { return approver || isYes_(r["Ativa"]); });
  var log = tableOf_(LOG_SHEET, function (r) {
    if (approver) return true;
    return fold_(r["Equipe"]) === team || fold_(r["Usuário"]) === fold_(user.name);
  }, 400);
  var users = readUsers_().filter(function (u) {
    return approver || fold_(u.team) === team;
  }).map(function (u) {
    return { name: u.name, role: u.role, team: u.team, active: u.active, created: u.created };
  });
  return {
    ok: true,
    version: SCRIPT_VERSION,
    me: { name: user.name, role: user.role, team: user.team },
    updated: Utilities.formatDate(new Date(), TZ, "dd/MM/yyyy HH:mm"),
    users: users,
    tables: {
      "Acompanhamento": tracking,
      "Solicitações": requests,
      "Realizadas": done,
      "Não realizadas": notDone,
      "Equipes": teams,
      "Log": log,
    },
  };
}

/** Uma aba no formato da Google Visualization (cols/rows), que o app já sabe ler. */
function tableOf_(name, keep, maxRows) {
  var sheet = sheet_(name);
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(sheet.getLastColumn(), HEADERS[name] ? HEADERS[name].length : 1);
  if (lastRow < 1) return { cols: [], rows: [] };
  var values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var header = values[0].map(function (h) { return String(h || "").trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var line = values[i];
    if (!line.join("").trim()) continue;
    var obj = {};
    header.forEach(function (h, c) { obj[h] = line[c]; });
    if (keep && !keep(obj)) continue;
    rows.push({ c: line.map(function (v) { return { v: v }; }) });
  }
  if (maxRows && rows.length > maxRows) rows = rows.slice(rows.length - maxRows);
  return { cols: header.map(function (h) { return { label: h }; }), rows: rows };
}

/* ───────────── Pedidos e aprovação do Solano ───────────── */

function createRequest_(user, data) {
  return withLock_(function () {
    var title = cleanText_(data.title || data.demand, 300);
    var detail = cleanText_(data.detail || data.description, 2000);
    var priority = canonicalPriority_(data.priority);
    var wanted = parseDate_(data.wanted);
    if (!title) fail_("Informe a demanda.", "title");
    var team = user.role === ROLE_APPROVER ? canonicalTeam_(data.system || data.team) : canonicalTeam_(user.team);
    if (!team) fail_(user.role === ROLE_APPROVER ? "Escolha a equipe." : "Seu usuário ainda não tem equipe. Peça ao Solano.", "system");
    var sheet = sheet_(REQUEST_SHEET);
    var map = headerMap_(sheet);
    var id = nextId_(sheet, map["id"], "S-");
    var row = new Array(sheet.getLastColumn()).join(".").split(".").map(function () { return ""; });
    function put(label, value) { if (map[label]) row[map[label] - 1] = value; }
    put("id", id);
    put("data do pedido", today_());
    put("solicitante", user.name);
    put("equipe", team);
    put("demanda", title);
    put("descricao", detail);
    put("prioridade", priority);
    put("prazo desejado", wanted || "");
    put("status", STATUS_PENDING);
    sheet.appendRow(row);
    var last = sheet.getLastRow();
    [map["data do pedido"], map["prazo desejado"]].forEach(function (col) {
      if (col) sheet.getRange(last, col).setNumberFormat("dd/MM/yyyy");
    });
    logAction_(user.name, "request", id, title, team);
    var direct = user.role === ROLE_APPROVER && isTrue_(data.direct);
    if (direct) {
      var approved = approveRow_(user, sheet, last, "Criada direto no painel por " + user.name + ".");
      return { ok: true, id: id, system: team, itemId: approved.itemId, direct: true };
    }
    notify_("Nova solicitação · " + team, id + " · " + title + " (" + user.name + ")", "?tab=aprovar", audience_({ approvers: true }));
    return { ok: true, id: id, system: team };
  });
}

function approve_(user, data) {
  return withLock_(function () {
    var sheet = sheet_(REQUEST_SHEET);
    var row = findRow_(sheet, "id", data.id);
    if (!row) fail_("Pedido " + data.id + " não encontrado.", "not_found");
    return approveRow_(user, sheet, row, cleanText_(data.comment, 2000));
  });
}

function approveRow_(user, sheet, row, comment) {
  var map = headerMap_(sheet);
  var get = rowGetter_(sheet, row, map);
  var status = String(get("status") || "");
  if (fold_(status) === fold_(STATUS_APPROVED)) fail_("Este pedido já foi aprovado (" + get("item criado") + ").", "done");
  if (fold_(status) === fold_(STATUS_REJECTED)) fail_("Este pedido já foi recusado.", "done");
  var tracking = sheet_(TRACKING_SHEET);
  var tmap = headerMap_(tracking);
  var itemId = nextId_(tracking, tmap["id"], "P-");
  var reqId = String(get("id"));
  var person = String(get("solicitante") || "");
  var detail = String(get("descricao") || "");
  var next = (person ? "Pedido de " + person + " (" + reqId + ")." : "Pedido " + reqId + ".") + (detail ? "\n" + detail : "") + (comment ? "\nSolano: " + comment : "");
  var wanted = get("prazo desejado");
  tracking.insertRowBefore(2);
  var width = tracking.getLastColumn();
  var line = new Array(width).join(".").split(".").map(function () { return ""; });
  function put(label, value) { if (tmap[label]) line[tmap[label] - 1] = value; }
  put("id", itemId);
  put("demanda", String(get("demanda") || ""));
  put("situacao", STATUS_TODO);
  put("data de conclusao", wanted instanceof Date ? wanted : (parseDate_(wanted) || ""));
  put("proximo passo", next);
  put("registro", today_());
  put("equipe", String(get("equipe") || ""));
  put("solicitante", person);
  put("prioridade", String(get("prioridade") || ""));
  tracking.getRange(2, 1, 1, width).setValues([line]).setFontWeight("normal").setFontColor("#000000").setBackground(null);
  [tmap["data de conclusao"], tmap["registro"]].forEach(function (col) {
    if (col) tracking.getRange(2, col).setNumberFormat("dd/MM/yyyy");
  });
  setCell_(sheet, row, map, "status", STATUS_APPROVED);
  setCell_(sheet, row, map, "aprovado por", user.name);
  setCell_(sheet, row, map, "data da decisao", today_(), "dd/MM/yyyy");
  if (comment) setCell_(sheet, row, map, "observacao", comment);
  setCell_(sheet, row, map, "item criado", itemId);
  logAction_(user.name, "approve", reqId, itemId + " · " + get("demanda"), String(get("equipe") || ""));
  notify_("Aprovada · " + itemId, String(get("demanda") || ""), "?tab=ativas&id=" + itemId, audience_({ team: String(get("equipe") || ""), names: [person] }));
  return { ok: true, id: reqId, itemId: itemId };
}

function reject_(user, data) {
  return withLock_(function () {
    var sheet = sheet_(REQUEST_SHEET);
    var row = findRow_(sheet, "id", data.id);
    if (!row) fail_("Pedido " + data.id + " não encontrado.", "not_found");
    var map = headerMap_(sheet);
    var get = rowGetter_(sheet, row, map);
    if (fold_(get("status")) !== fold_(STATUS_PENDING) && String(get("status") || "")) fail_("Este pedido já tem decisão.", "done");
    var comment = cleanText_(data.comment, 2000);
    setCell_(sheet, row, map, "status", STATUS_REJECTED);
    setCell_(sheet, row, map, "aprovado por", user.name);
    setCell_(sheet, row, map, "data da decisao", today_(), "dd/MM/yyyy");
    if (comment) setCell_(sheet, row, map, "observacao", comment);
    logAction_(user.name, "reject", String(get("id")), comment || String(get("demanda") || ""), String(get("equipe") || ""));
    notify_("Pedido recusado · " + get("id"), String(get("demanda") || "") + (comment ? " — " + comment : ""), "?tab=aprovar", audience_({ names: [String(get("solicitante") || "")] }));
    return { ok: true, id: String(get("id")) };
  });
}

function complete_(user, data) {
  return withLock_(function () {
    var sheet = sheet_(TRACKING_SHEET);
    var row = findRow_(sheet, "id", data.id);
    if (!row) fail_("Demanda " + data.id + " não encontrada.", "not_found");
    var map = headerMap_(sheet);
    var get = rowGetter_(sheet, row, map);
    var team = String(get("equipe") || "");
    if (user.role !== ROLE_APPROVER && fold_(team) !== fold_(user.team)) fail_("Esta demanda é de outra equipe.", "role");
    var done = !(String(data.done) === "false" || data.done === false);
    var obs = cleanText_(data.obs || data.comment, 2000);
    var attachment = cleanText_(data.attachment, 1200);
    if (attachment && !/^https:\/\/[^\s]+\/storage\/v1\/object\/public\/solano-anexos\//.test(attachment)) attachment = "";
    if (attachment && map["anexo"]) {
      var current = String(get("anexo") || "").trim();
      setCell_(sheet, row, map, "anexo", current ? current + "\n" + attachment : attachment);
    }
    var id = String(get("id"));
    var title = String(get("demanda") || "");
    if (done) {
      setCell_(sheet, row, map, "situacao", STATUS_DONE);
      setCell_(sheet, row, map, "data de conclusao", today_(), "dd/MM/yyyy");
      var dsheet = sheet_(DONE_SHEET);
      var dmap = headerMap_(dsheet);
      var width = dsheet.getLastColumn();
      var line = new Array(width).join(".").split(".").map(function () { return ""; });
      var put = function (label, value) { if (dmap[label]) line[dmap[label] - 1] = value; };
      put("id", id);
      put("atualizacao", title);
      put("descricao", String(get("proximo passo") || ""));
      put("equipe", team);
      put("solicitante", String(get("solicitante") || ""));
      put("data do registro", today_());
      put("situacao", STATUS_DONE);
      put("observacao", obs);
      put("concluido por", user.name);
      put("anexo", attachment);
      dsheet.appendRow(line);
      if (dmap["data do registro"]) dsheet.getRange(dsheet.getLastRow(), dmap["data do registro"]).setNumberFormat("dd/MM/yyyy");
    } else {
      setCell_(sheet, row, map, "situacao", STATUS_NOT_DONE);
      var nsheet = sheet_(NOT_DONE_SHEET);
      nsheet.appendRow([id, title, team, today_(), user.name, obs]);
      nsheet.getRange(nsheet.getLastRow(), 4).setNumberFormat("dd/MM/yyyy");
    }
    logAction_(user.name, done ? "complete" : "not_done", id, title + (obs ? " · " + obs : ""), team);
    notify_((done ? "Concluída · " : "Não realizada · ") + id, title + " (" + user.name + ")", "?tab=concluidas&id=" + id, audience_({ team: team, approvers: true, names: [String(get("solicitante") || "")] }));
    return { ok: true, id: id, done: done, attachment: attachment };
  });
}

/* ───────────── Equipes e usuários ───────────── */

function saveTeam_(user, data) {
  return withLock_(function () {
    var sheet = sheet_(TEAMS_SHEET);
    var map = headerMap_(sheet);
    var name = cleanText_(data.teamName, 80);
    if (!name) fail_("Informe o nome da equipe.", "team");
    var teamId = cleanText_(data.teamId, 20);
    var teams = readTeams_();
    var clash = teams.filter(function (t) { return fold_(t.name) === fold_(name) && t.id !== teamId; });
    if (clash.length) fail_("Já existe uma equipe com esse nome.", "team");
    var active = data.teamActive == null || data.teamActive === "" ? true : isTrue_(data.teamActive);
    var row = teamId ? findRow_(sheet, "id", teamId) : 0;
    var previous = "";
    if (row) {
      previous = String(rowGetter_(sheet, row, map)("equipe") || "");
    } else {
      teamId = nextId_(sheet, map["id"], "E-");
      sheet.appendRow([teamId, "", "", "", "", today_()]);
      row = sheet.getLastRow();
      sheet.getRange(row, map["criada em"]).setNumberFormat("dd/MM/yyyy");
      setCell_(sheet, row, map, "id", teamId);
    }
    setCell_(sheet, row, map, "equipe", name);
    setCell_(sheet, row, map, "responsavel", cleanText_(data.teamLead, 80));
    setCell_(sheet, row, map, "descricao", cleanText_(data.teamDetail, 500));
    setCell_(sheet, row, map, "ativa", active ? "Sim" : "Não");
    if (previous && previous !== name) renameTeamEverywhere_(previous, name);
    logAction_(user.name, "team_save", teamId, name + (active ? "" : " (inativa)"), name);
    return { ok: true, id: teamId, team: name };
  });
}

function renameTeamEverywhere_(from, to) {
  [USERS_SHEET, TRACKING_SHEET, REQUEST_SHEET, DONE_SHEET, NOT_DONE_SHEET].forEach(function (name) {
    var sheet = sheet_(name);
    var col = headerMap_(sheet)["equipe"];
    var last = sheet.getLastRow();
    if (!col || last < 2) return;
    var range = sheet.getRange(2, col, last - 1, 1);
    var values = range.getValues();
    var changed = false;
    for (var i = 0; i < values.length; i++) {
      if (fold_(values[i][0]) === fold_(from)) {
        values[i][0] = to;
        changed = true;
      }
    }
    if (changed) range.setValues(values);
  });
}

function saveUser_(user, data) {
  return withLock_(function () {
    var sheet = sheet_(USERS_SHEET);
    var map = headerMap_(sheet);
    var name = cleanText_(data.userName, 80);
    var original = cleanText_(data.userOriginal, 80);
    if (!name) fail_("Informe o nome.", "user");
    var role = String(data.userRole || ROLE_MEMBER).toLowerCase();
    if (role === "executor") role = ROLE_MEMBER;
    if ([ROLE_APPROVER, ROLE_MEMBER, ROLE_READER].indexOf(role) === -1) fail_("Papel inválido.", "user");
    var team = canonicalTeam_(data.userTeam);
    if (!team && role !== ROLE_APPROVER) fail_("Escolha a equipe.", "user");
    var active = data.userActive == null || data.userActive === "" ? true : isTrue_(data.userActive);
    var users = readUsers_();
    var clash = users.filter(function (u) { return fold_(u.name) === fold_(name) && fold_(u.name) !== fold_(original); });
    if (clash.length) fail_("Já existe um usuário com esse nome.", "user");
    var pin = String(data.userPin || "").trim();
    if (pin && !/^\d{4}$/.test(pin)) fail_("O PIN precisa ter 4 números.", "user");
    var row = original ? findRow_(sheet, "nome", original) : 0;
    if (!row && !pin) pin = uniquePin_();
    if (pin) {
      var dup = users.filter(function (u) { return u.pin === pin && fold_(u.name) !== fold_(original || name); });
      if (dup.length) fail_("Esse PIN já é usado por outra pessoa. Escolha outro.", "user");
    }
    if (row && fold_(original) === fold_(user.name) && (!active || role !== ROLE_APPROVER)) {
      fail_("Você não pode tirar o seu próprio acesso de aprovador.", "user");
    }
    if (!row) {
      sheet.appendRow(["", "", "", "", "", today_()]);
      row = sheet.getLastRow();
      sheet.getRange(row, map["pin"]).setNumberFormat("@");
      if (map["criado em"]) sheet.getRange(row, map["criado em"]).setNumberFormat("dd/MM/yyyy");
    }
    setCell_(sheet, row, map, "nome", name);
    if (pin) setCell_(sheet, row, map, "pin", pin);
    setCell_(sheet, row, map, "papel", role);
    setCell_(sheet, row, map, "equipe", team);
    setCell_(sheet, row, map, "ativo", active ? "Sim" : "Não");
    if (original && original !== name) renameUserInTeams_(original, name);
    logAction_(user.name, "user_save", "", name + " · " + role + (team ? " · " + team : "") + (active ? "" : " (inativo)"), team);
    return { ok: true, name: name, pin: pin || "" };
  });
}

function renameUserInTeams_(from, to) {
  var sheet = sheet_(TEAMS_SHEET);
  var col = headerMap_(sheet)["responsavel"];
  var last = sheet.getLastRow();
  if (!col || last < 2) return;
  var range = sheet.getRange(2, col, last - 1, 1);
  var values = range.getValues();
  for (var i = 0; i < values.length; i++) if (fold_(values[i][0]) === fold_(from)) values[i][0] = to;
  range.setValues(values);
}

/* ───────────── Avisos (Web Push via Supabase) ───────────── */

function audience_(opts) {
  var names = {};
  (opts.names || []).forEach(function (n) { if (n) names[String(n)] = true; });
  readUsers_().forEach(function (u) {
    if (!u.active) return;
    if (opts.approvers && u.role === ROLE_APPROVER) names[u.name] = true;
    if (opts.team && fold_(u.team) === fold_(opts.team)) names[u.name] = true;
  });
  return Object.keys(names);
}

function notify_(title, body, url, names) {
  try {
    var props = PropertiesService.getScriptProperties();
    var api = props.getProperty("PUSH_API_URL") || PUSH_API_DEFAULT;
    var secret = props.getProperty("PUSH_SEND_SECRET");
    if (!api || !secret || !names || !names.length) return;
    UrlFetchApp.fetch(api, {
      method: "post",
      contentType: "application/json",
      headers: { "x-push-secret": secret },
      payload: JSON.stringify({ action: "send", title: String(title).slice(0, 80), body: String(body).slice(0, 180), url: url, names: names }),
      muteHttpExceptions: true,
    });
  } catch (err) {
    console.log("notify_: " + err);
  }
}

/* ───────────── Planilha: utilitários ───────────── */

function ss_() {
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) { /* app da web sem planilha ativa */ }
  return SpreadsheetApp.openById(SHEET_ID);
}

function sheet_(name) {
  var ss = ss_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  var headers = HEADERS[name];
  if (headers) {
    var width = Math.max(sheet.getLastColumn(), 1);
    var current = sheet.getRange(1, 1, 1, width).getDisplayValues()[0].map(fold_);
    var missing = headers.filter(function (h) { return current.indexOf(fold_(h)) === -1; });
    if (sheet.getLastRow() === 0 || !current.join("")) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else if (missing.length) {
      sheet.getRange(1, sheet.getLastColumn() + 1, 1, missing.length).setValues([missing]);
    }
  }
  return sheet;
}

function headerMap_(sheet) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var labels = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  var map = {};
  labels.forEach(function (label, i) {
    var key = fold_(label);
    if (key && !map[key]) map[key] = i + 1;
  });
  return map;
}

function readObjects_(name) {
  var sheet = sheet_(name);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var values = sheet.getRange(1, 1, last, sheet.getLastColumn()).getValues();
  var header = values[0].map(function (h) { return String(h || "").trim(); });
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var obj = {};
    header.forEach(function (h, c) { obj[h] = values[i][c]; });
    out.push(obj);
  }
  return out;
}

function readUsers_() {
  return readObjects_(USERS_SHEET).filter(function (r) { return String(r["Nome"] || "").trim(); }).map(function (r) {
    var role = String(r["Papel"] || ROLE_MEMBER).trim().toLowerCase();
    if (role === "executor") role = ROLE_MEMBER;
    return {
      name: String(r["Nome"]).trim(),
      pin: String(r["PIN"] == null ? "" : r["PIN"]).trim(),
      role: role,
      team: String(r["Equipe"] || "").trim(),
      active: isYes_(r["Ativo"]),
      created: r["Criado em"] instanceof Date ? Utilities.formatDate(r["Criado em"], TZ, "dd/MM/yyyy") : String(r["Criado em"] || ""),
    };
  });
}

function readTeams_() {
  return readObjects_(TEAMS_SHEET).filter(function (r) { return String(r["Equipe"] || "").trim(); }).map(function (r) {
    return { id: String(r["ID"] || "").trim(), name: String(r["Equipe"]).trim(), active: isYes_(r["Ativa"]) };
  });
}

function canonicalTeam_(value) {
  var wanted = fold_(value);
  if (!wanted) return "";
  var teams = readTeams_();
  for (var i = 0; i < teams.length; i++) {
    if (fold_(teams[i].name) === wanted) return teams[i].name;
  }
  return "";
}

function canonicalPriority_(value) {
  var wanted = fold_(value);
  for (var i = 0; i < PRIORITIES.length; i++) if (fold_(PRIORITIES[i]) === wanted) return PRIORITIES[i];
  return "";
}

function findRow_(sheet, label, value) {
  var col = headerMap_(sheet)[label];
  var last = sheet.getLastRow();
  var wanted = fold_(value);
  if (!col || last < 2 || !wanted) return 0;
  var values = sheet.getRange(2, col, last - 1, 1).getDisplayValues();
  for (var i = 0; i < values.length; i++) {
    if (fold_(values[i][0]) === wanted) return i + 2;
  }
  return 0;
}

function rowGetter_(sheet, row, map) {
  var values = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
  return function (label) {
    var col = map[label];
    return col ? values[col - 1] : "";
  };
}

function setCell_(sheet, row, map, label, value, format) {
  var col = map[label];
  if (!col) return;
  var cell = sheet.getRange(row, col);
  cell.setValue(value);
  if (format) cell.setNumberFormat(format);
}

function nextId_(sheet, col, prefix) {
  var last = sheet.getLastRow();
  var max = 0;
  if (col && last >= 2) {
    sheet.getRange(2, col, last - 1, 1).getDisplayValues().forEach(function (r) {
      var m = new RegExp("^" + prefix.replace("-", "\\-") + "(\\d+)$", "i").exec(String(r[0] || "").trim());
      if (m) max = Math.max(max, Number(m[1]));
    });
  }
  var n = max + 1;
  return prefix + (n < 10 ? "0" + n : String(n));
}

function uniquePin_() {
  var used = {};
  readUsers_().forEach(function (u) { used[u.pin] = true; });
  for (var i = 0; i < 200; i++) {
    var pin = String(1000 + Math.floor(Math.random() * 9000));
    if (!used[pin] && !/^(\d)\1{3}$/.test(pin) && pin !== "1234") return pin;
  }
  fail_("Não consegui gerar um PIN livre.", "user");
}

function logAction_(name, action, id, detail, team) {
  try {
    var sheet = sheet_(LOG_SHEET);
    sheet.appendRow([Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"), name || "", action, id || "", String(detail || "").slice(0, 300), team || ""]);
  } catch (err) {
    console.log("log: " + err);
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function today_() {
  var text = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd").split("-");
  return new Date(Number(text[0]), Number(text[1]) - 1, Number(text[2]));
}

function parseDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  var text = String(value || "").trim();
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return null;
}

function isClosed_(status) {
  var s = fold_(status);
  return s.indexOf("conclu") === 0 || s.indexOf("nao realiz") === 0;
}

function isYes_(value) {
  var s = fold_(value);
  return s === "sim" || s === "s" || s === "true" || s === "ativo" || s === "ativa" || s === "1" || value === true;
}

function isTrue_(value) {
  return value === true || /^(true|1|sim|s)$/i.test(String(value || "").trim());
}

function cleanText_(value, max) {
  return String(value == null ? "" : value).replace(/\u0000/g, "").trim().slice(0, max || 500);
}

function fold_(value) {
  return String(value == null ? "" : value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function fail_(message, code) {
  var error = new Error(message);
  error.code = code || "error";
  throw error;
}

function respond_(payload, callback) {
  var json = JSON.stringify(payload);
  if (callback && /^[A-Za-z_$][\w$.]{0,80}$/.test(String(callback))) {
    return ContentService.createTextOutput(callback + "(" + json + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

const assert = require("assert");
const L = require("../logic.js");

const TODAY = new Date(2026, 10, 26);

function row(values) {
  return { c: values.map(function (value) { return value == null || value === "" ? null : { v: value }; }) };
}

function testClassify() {
  assert.strictEqual(L.classifyDue("A confirmar", TODAY).kind, "confirm");
  assert.strictEqual(L.classifyDue("Não informada", TODAY).kind, "missing");
  assert.strictEqual(L.classifyDue("", TODAY).kind, "empty");
  const overdue = L.classifyDue("23/11/2026", TODAY);
  assert.strictEqual(overdue.kind, "overdue");
  assert.strictEqual(overdue.hint, "Atrasada há 3 dias");
  assert.strictEqual(L.classifyDue("26/11/2026", TODAY).kind, "today");
  assert.strictEqual(L.classifyDue("27/11/2026", TODAY).hint, "Vence amanhã");
  assert.strictEqual(L.classifyDue("27/11/2026", TODAY).kind, "tomorrow");
  assert.strictEqual(L.classifyDue("27/11/2026", TODAY).label, "27/11");
  assert.strictEqual(L.classifyDue("26/11/2026", TODAY).label, "26/11");
  assert.strictEqual(L.classifyDue("30/11/2026", TODAY).label, "30/11");
  assert.strictEqual(L.classifyDue("30/11/2026", TODAY).hint, "Vence em 4 dias");
  assert.strictEqual(L.classifyDue("02/12/2026", TODAY).kind, "soon");
  assert.strictEqual(L.classifyDue("20/12/2026", TODAY).kind, "later");
  assert.strictEqual(L.classifyDue("20/12/2026", TODAY).label, "20/12");
  assert.strictEqual(L.dueForItem("", true, TODAY).label, "Não informada");
  assert.strictEqual(L.dueForItem("", false, TODAY).label, "A confirmar");
  const serial = Math.round((Date.UTC(2026, 10, 30) - Date.UTC(1899, 11, 30)) / 86400000);
  assert.strictEqual(L.cellText({ v: serial }), "30/11/2026");
  assert.strictEqual(L.cellText({ v: "Date(2026,10,26)" }), "26/11/2026");
  const reclassified = L.reclassify([{ id: "P-01", status: "Concluído", dueRaw: "", title: "Feito", order: 0 }], TODAY);
  assert.strictEqual(reclassified[0].due.label, "Não informada");
  assert.strictEqual(L.isClosed("Concluído"), true);
  assert.strictEqual(L.isClosed("A fazer"), false);
  assert.strictEqual(L.isClosed("Não concluído"), false);
  assert.strictEqual(L.isNotDone("Não realizada"), true);
  assert.strictEqual(L.isClosed("Não realizada"), false);
  const mixed = L.reclassify([
    { id: "P-1", status: "A fazer", dueRaw: "", title: "Aberta", order: 0 },
    { id: "P-2", status: "Não realizada", dueRaw: "28/11/2026", title: "Pulada", order: 1 },
    { id: "P-3", status: "Concluído", dueRaw: "28/11/2026", title: "Feita", order: 2 },
  ], TODAY);
  assert.strictEqual(mixed[1].notDone, true);
  assert.strictEqual(L.counts(mixed).all, 2);
  assert.strictEqual(L.counts(mixed).closed, 1);
  assert.strictEqual(L.filterItems(mixed, "ativas", "").length, 1);
  assert.strictEqual(L.filterItems(mixed, "concluidas", "").length, 1);
  assert.strictEqual(L.isClosed("Em andamento"), false);
  assert.strictEqual(L.cellText({ v: "Date(2026,10,26)", f: "26/11/2026" }), "26/11/2026");
}

function testHeaderAndBlanks() {
  const table = {
    cols: [
      { label: "" },
      { label: "Acompanhamento de demandas | Eventos UJUMP Atualizado em 26/11/2026 • As datas de conclusão ficam a confirmar. ID" },
      { label: "Demanda" },
      { label: "Situação" },
      { label: "Data de conclusão" },
      { label: "Próximo passo" },
      { label: "Registro" },
    ],
    rows: [
      row(["", "P-10", "Demanda atrasada", "A fazer", "20/11/2026", "Ligar", "26/11/2026"]),
      row(["", "", "", "", "", "", ""]),
      row(["", "P-11", "Demanda a confirmar", "Em andamento", "A confirmar", "Esperar", "26/11/2026"]),
      row(["", "ID", "Demanda", "Situação", "Data de conclusão", "Próximo passo", "Registro"]),
      row(["", "P-01", "Já feita", "Concluído", "Não informada", "", "25/11/2026"]),
    ],
  };
  const parsed = L.parseDemands(table, { today: TODAY });
  assert.strictEqual(parsed.headerFound, true);
  assert.strictEqual(parsed.updated, "26/11/2026");
  assert.strictEqual(parsed.items.length, 3);
  assert.strictEqual(parsed.items[0].id, "P-10");
  assert.strictEqual(parsed.items[0].due.kind, "overdue");
  assert.strictEqual(parsed.items[1].status, "Em andamento");
  assert.strictEqual(parsed.items[2].closed, true);
  const active = L.filterItems(parsed.items, "ativas", "");
  assert.deepStrictEqual(active.map(function (item) { return item.id; }), ["P-10", "P-11"]);
  const done = L.filterItems(parsed.items, "concluidas", "");
  assert.deepStrictEqual(done.map(function (item) { return item.id; }), ["P-01"]);
  const found = L.filterItems(parsed.items, "todas", "ligar");
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].id, "P-10");
}

function testTitleRowBeforeHeaders() {
  const table = {
    cols: [{ label: "" }, { label: "" }, { label: "" }, { label: "" }, { label: "" }, { label: "" }, { label: "" }],
    rows: [
      row(["", "Controle geral sem colunas", "", "", "", "", ""]),
      row(["", "ID", "Demanda", "Situação", "Data de conclusão", "Próximo passo", "Registro"]),
      row(["", "P-09", "Demanda real", "A fazer", "28/11/2026", "Fazer X", "26/11/2026"]),
    ],
  };
  const parsed = L.parseDemands(table, { today: TODAY });
  assert.strictEqual(parsed.items.length, 1);
  assert.strictEqual(parsed.items[0].id, "P-09");
  assert.strictEqual(parsed.items[0].due.kind, "soon");
  assert.strictEqual(parsed.items[0].due.hint, "Vence em 2 dias");
}

function testSummary() {
  const table = {
    cols: [{ label: "" }, { label: "" }, { label: "" }, { label: "" }, { label: "" }, { label: "" }, { label: "" }],
    rows: [
      row(["", "Controle de créditos UJUMP", "", "", "", "", ""]),
      row(["", "Grupo Zetta | Eventos UJUMP", "", "", "Atualizado em", "26/11/2026", ""]),
      row(["", "Créditos estimados por complexidade", "11", "", "Pequeno", "1", ""]),
      row(["", "Franquia por ciclo (referência)", "30", "", "", "", ""]),
      row(["", "", "", "", "Alterações consolidadas", "9", ""]),
      row(["", "", "", "", "Pendências em acompanhamento", "29", ""]),
      row(["", "", "", "", "Correções entre as realizadas", "3", ""]),
    ],
  };
  const summary = L.parseSummary(table);
  assert.strictEqual(summary.updated, "26/11/2026");
  assert.strictEqual(summary.credits, "11");
  assert.strictEqual(summary.franchise, "30");
  assert.strictEqual(summary.changes, "9");
  assert.strictEqual(summary.pending, "29");
  assert.strictEqual(summary.fixes, "3");
}

function realizadasTable() {
  return {
    cols: ["", "", "", "", "", "", "", "", "", ""].map(function () { return { label: "" }; }),
    rows: [
      row(["", "Atualizações", "", "", "", "", "", "", "", ""]),
      row(["", "ID", "Atualização", "Explicação", "Nível sugerido", "Créditos estimados", "Sistema", "Data do registro", "Situação", "Observação"]),
      row(["", "NOV-001", "Chat interno", "Conversas", "Grande", "3", "Eventos UJUMP", "25/11/2026", "Concluído", ""]),
      row(["", "NOV-005", "Respostas rápidas", "Atalho", "Correção", "0", "Eventos UJUMP", "25/11/2026", "Concluído", ""]),
      row(["", "P-07", "Tempo de inatividade", "Três minutos", "", "", "Eventos UJUMP", "26/11/2026", "Concluído", "Concluído no aplicativo."]),
    ],
  };
}

function testLog() {
  const parsed = L.parseLog({
    cols: ["Data/hora", "Usuário", "Ação", "ID", "Detalhe", "Valor"].map(function (label) { return { label: label }; }),
    rows: [
      row(["2026-11-28T10:00:00", "Solano", "complete", "P-18", "Filtro", ""]),
      row(["2026-11-28T11:00:00", "Adilson", "payment", "PG-01", "Pix", "R$ 30,00"]),
    ],
  });
  assert.strictEqual(parsed.headerFound, true);
  assert.strictEqual(parsed.items[0].action, "payment");
  assert.strictEqual(parsed.items[0].amount, 30);
  assert.strictEqual(parsed.items[1].id, "P-18");
  assert.strictEqual(L.parseLog({ cols: [{ label: "Resumo" }], rows: [] }).headerFound, false);
  const wipedLog = L.parseLog({
    cols: ["", "", "", "", "", ""].map(function () { return { label: "" }; }),
    rows: [
      row(["Data/hora", "Usuário", "Ação", "ID", "Detalhe", null]),
      row(["2026-11-29T11:42:02", "Adilson", "payment", "PG-01", "", 1500]),
    ],
  });
  assert.strictEqual(wipedLog.headerFound, true);
  assert.strictEqual(wipedLog.items[0].amount, 1500);
  assert.strictEqual(wipedLog.items[0].id, "PG-01");
}

function testAttachments() {
  const base = "https://ijjhtfryawtjoxvprjix.supabase.co/storage/v1/object/public/solano-anexos/P-50/20261129-11111111-1111-1111-1111-111111111111/foto.jpg";
  const one = L.parseAttachments(base + "?download=foto.jpg");
  assert.strictEqual(one.length, 1);
  assert.strictEqual(one[0].name, "foto.jpg");
  assert.strictEqual(one[0].kind, "image");
  assert.strictEqual(one[0].url, base);
  const named = base.replace("foto.jpg", "video-final.mp4") + "?download=" + encodeURIComponent("Relatório final.mp4");
  const pdf = "https://ijjhtfryawtjoxvprjix.supabase.co/storage/v1/object/public/solano-anexos/P-50/20261129-22222222-2222-2222-2222-222222222222/nota.pdf?download=nota.pdf";
  const two = L.parseAttachments(named + "\n" + pdf);
  assert.strictEqual(two.length, 2);
  assert.strictEqual(two[0].name, "Relatório final.mp4");
  assert.strictEqual(two[0].kind, "video");
  assert.strictEqual(two[1].kind, "pdf");
  const plain = L.parseAttachments(base);
  assert.strictEqual(plain[0].name, "foto.jpg");
  assert.strictEqual(plain[0].downloadUrl, base + "?download=" + encodeURIComponent("foto.jpg"));
  assert.deepStrictEqual(L.parseAttachments("https://example.com/foto.jpg"), []);
  assert.deepStrictEqual(L.parseAttachments(""), []);
  const withCol = L.parseDemands({
    cols: ["ID", "Demanda", "Situação", "Data de conclusão", "Próximo passo", "Registro", "Anexo"].map(function (label) { return { label: label }; }),
    rows: [row(["P-50", "Foto do evento", "A fazer", "30/11/2026", "Publicar", "26/11/2026", base + "?download=foto.jpg"])],
  }, { today: TODAY });
  assert.strictEqual(withCol.items[0].attachments.length, 1);
  assert.strictEqual(withCol.items[0].attachments[0].kind, "image");
  const withoutCol = L.parseDemands({
    cols: ["ID", "Demanda", "Situação", "Data de conclusão", "Próximo passo", "Registro"].map(function (label) { return { label: label }; }),
    rows: [row(["P-51", "Sem arquivo", "A fazer", "30/11/2026", "", "26/11/2026"])],
  }, { today: TODAY });
  assert.deepStrictEqual(withoutCol.items[0].attachments, []);
  const headers = ["ID", "Atualização", "Descrição", "Equipe", "Solicitante", "Data do registro", "Situação", "Observação", "Concluído por", "Anexo"];
  const done = L.parseRealizadas({
    cols: headers.map(function (label) { return { label: label }; }),
    rows: [
      row(["P-50", "Foto", "Texto", "Comercial", "Ana", "29/11/2026", "Concluído", "ok", "Bruno", pdf]),
    ],
  });
  assert.strictEqual(done.headerFound, true);
  assert.strictEqual(done.items[0].system, "Comercial");
  assert.strictEqual(done.items[0].person, "Ana");
  assert.strictEqual(done.items[0].by, "Bruno");
  assert.strictEqual(done.items[0].attachments.length, 1);
  assert.strictEqual(done.items[0].attachments[0].kind, "pdf");
}

function testListFilters() {
  const today = new Date(2026, 11, 10);
  const open = { id: "P-1", closed: false, status: "A fazer", dueRaw: "20/11/2026", registered: "01/12/2026", due: { kind: "overdue" } };
  assert.strictEqual(L.listMonth(open), "11/2026");
  assert.strictEqual(L.listMonth({ dueRaw: "", registered: "02/12/2026" }), "12/2026");
  assert.strictEqual(L.listMonth({ dueRaw: "", registered: "", askedOn: "07/12/2026" }), "12/2026");
  assert.strictEqual(L.listMonth({ dueRaw: "", registered: "" }), "");
  assert.strictEqual(L.inListMonth(open, "12/2026", today), true);
  assert.strictEqual(L.inListMonth(open, "11/2026", today), true);
  assert.strictEqual(L.inListMonth({ closed: false, dueRaw: "", registered: "", due: { kind: "confirm" } }, "12/2026", today), false);
  assert.strictEqual(L.inListMonth({ closed: true, dueRaw: "20/11/2026", due: { kind: "overdue" } }, "12/2026", today), false);
  const teams = L.parseTeams({
    cols: ["ID", "Equipe", "Responsável", "Descrição", "Ativa", "Criada em"].map(function (label) { return { label: label }; }),
    rows: [
      row(["E-01", "Diretoria", "Solano", "Gestão", "Sim", "28/12/2026"]),
      row(["E-02", "Comercial", "Ana", "", "Sim", "28/12/2026"]),
      row(["E-03", "Arquivo", "", "", "Não", "28/12/2026"]),
      row(["", "", "", "", "", ""]),
    ],
  });
  assert.strictEqual(teams.length, 3);
  assert.deepStrictEqual(teams[0], { id: "E-01", name: "Diretoria", lead: "Solano", detail: "Gestão", active: true, created: "28/12/2026" });
  assert.strictEqual(teams[2].active, false);
  assert.deepStrictEqual(L.parseTeams(null), []);
  L.setSystems(teams.filter(function (team) { return team.active; }).map(function (team) { return team.name; }).concat(["comercial", ""]));
  assert.deepStrictEqual(L.SYSTEMS, ["Diretoria", "Comercial"]);
  assert.strictEqual(L.canonicalSystem("comercial"), "Comercial");
  assert.strictEqual(L.canonicalSystem("Arquivo"), "");
  assert.strictEqual(L.systemLabel({ system: "" }), "Sem equipe");
  assert.strictEqual(L.matchesSystem({ system: "Comercial" }, "Comercial"), true);
  assert.strictEqual(L.matchesSystem({ system: "" }, "Sem equipe"), true);
  assert.strictEqual(L.matchesSystem({ system: "Diretoria" }, "todos"), true);
  const demands = L.parseDemands({
    cols: ["ID", "Demanda", "Situação", "Data de conclusão", "Próximo passo", "Registro", "Equipe", "Solicitante", "Responsável", "Prioridade", "Anexo"].map(function (label) {
      return { label: label };
    }),
    rows: [row(["P-70", "Proposta", "A fazer", "15/12/2026", "Enviar", "01/12/2026", "comercial", "Ana", "Bruno", "Alta", ""])],
  }, { today: today });
  assert.strictEqual(demands.items[0].system, "Comercial");
  assert.strictEqual(L.listMonth(demands.items[0]), "12/2026");
  const missingSystem = L.parseDemands({
    cols: ["ID", "Demanda", "Situação", "Data de conclusão"].map(function (label) { return { label: label }; }),
    rows: [row(["P-71", "Sem coluna", "A fazer", ""])],
  }, { today: today });
  assert.strictEqual(missingSystem.items[0].system, "");
  const requests = L.parseRequests({
    cols: ["ID", "Data do pedido", "Solicitante", "Equipe", "Demanda", "Descrição", "Prioridade", "Prazo desejado", "Status", "Aprovado por", "Data da decisão", "Observação", "Item criado"].map(function (label) {
      return { label: label };
    }),
    rows: [row(["S-09", "07/12/2026", "Ana", "Comercial", "Nova proposta", "Detalhe", "Urgente", "20/12/2026", "Aguardando aprovação", "", "", "", ""])],
  });
  assert.strictEqual(requests.items[0].system, "Comercial");
  assert.strictEqual(requests.items[0].person, "Ana");
  assert.strictEqual(requests.items[0].priority, "Urgente");
  assert.strictEqual(requests.items[0].wanted, "20/12/2026");
  assert.strictEqual(requests.items[0].state, "pending");
  assert.strictEqual(L.listMonth(requests.items[0]), "12/2026");
  assert.strictEqual(L.requestCounts(requests.items).pending, 1);
}

function testCalendar() {
  const entries = L.calendarEntries([
    { id: "P-1", title: "Feita", status: "Concluído", closed: true, dueRaw: "10/12/2026", registered: "01/12/2026", system: "Ubox" },
    { id: "P-2", title: "Sem conclusão", status: "Concluído", closed: true, dueRaw: "", registered: "08/12/2026", system: "Uixi" },
    { id: "P-3", title: "Aberta", status: "A fazer", closed: false, dueRaw: "12/12/2026", registered: "02/12/2026", system: "Ujump Evento" },
    { id: "P-4", title: "Confirmar", status: "Em andamento", closed: false, dueRaw: "A confirmar", registered: "05/12/2026", system: "" },
    { id: "P-5", title: "Solta", status: "A fazer", closed: false, dueRaw: "", registered: "", system: "" },
  ], [
    { id: "P-1", title: "Feita de novo", date: "11/12/2026" },
    { id: "NOV-9", title: "Só no log", date: "03/12/2026", system: "Ujump Ingresso" },
  ]);
  function byId(id) {
    return entries.filter(function (entry) { return entry.id === id; })[0];
  }
  assert.strictEqual(entries.length, 6);
  assert.strictEqual(byId("P-1").dayKey, "2026-12-10");
  assert.strictEqual(byId("P-2").dayKey, "2026-12-08");
  assert.strictEqual(byId("P-2").source, "registro");
  assert.strictEqual(byId("P-3").dayKey, "2026-12-12");
  assert.strictEqual(byId("P-3").closed, false);
  assert.strictEqual(byId("P-4").dayKey, "2026-12-05");
  assert.strictEqual(byId("P-5").dayKey, "");
  assert.strictEqual(byId("NOV-9").closed, true);
  assert.strictEqual(byId("NOV-9").dayKey, "2026-12-03");
}

(async function main() {
  testClassify();
  testHeaderAndBlanks();
  testAttachments();
  testListFilters();
  testCalendar();
  testTitleRowBeforeHeaders();
  testSummary();
  testLog();
  console.log("logic tests ok");
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});

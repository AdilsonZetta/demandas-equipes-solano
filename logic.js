(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.UjumpLogic = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function fold(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function formatBR(date) {
    return pad(date.getDate()) + "/" + pad(date.getMonth() + 1) + "/" + date.getFullYear();
  }

  function formatShort(date, today) {
    var base = today || saoPauloToday();
    var text = pad(date.getDate()) + "/" + pad(date.getMonth() + 1);
    if (date.getFullYear() !== base.getFullYear()) text += "/" + date.getFullYear();
    return text;
  }

  function saoPauloToday(now) {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now || new Date());
    function pick(type) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === type) return Number(parts[i].value);
      }
      return 0;
    }
    return new Date(pick("year"), pick("month") - 1, pick("day"));
  }

  function cellText(cell) {
    if (cell == null) return "";
    if (typeof cell === "string" || typeof cell === "number") return String(cell).trim();
    if (typeof cell !== "object") return "";
    if (cell.f != null && String(cell.f).trim() !== "") return String(cell.f).trim();
    var value = cell.v;
    if (value == null) return "";
    if (typeof value === "number") {
      if (value > 20000 && value < 80000) {
        var utc = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
        return formatBR(new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()));
      }
      return String(value);
    }
    var match = /^Date\((-?\d+),(\d+),(\d+)/.exec(String(value));
    if (match) {
      return formatBR(new Date(Number(match[1]), Number(match[2]), Number(match[3])));
    }
    return String(value).trim();
  }

  function tableMatrix(table) {
    var cols = (table && table.cols) || [];
    var header = cols.map(function (col) {
      return col && col.label ? String(col.label).trim() : "";
    });
    var body = ((table && table.rows) || []).map(function (row) {
      var cells = (row && row.c) || [];
      return header.map(function (_, index) {
        return cellText(cells[index]);
      });
    });
    return [header].concat(body);
  }

  function isIdHeader(label) {
    return /(^|\s)id$/.test(fold(label));
  }

  function findHeaderIndex(matrix) {
    for (var i = 0; i < matrix.length; i++) {
      var labels = matrix[i].map(fold);
      var hasDemanda = labels.some(function (label) {
        return label === "demanda" || label.endsWith(" demanda");
      });
      var hasStatus = labels.some(function (label) {
        return label === "situacao" || label.indexOf("situacao") !== -1;
      });
      var hasDue = labels.some(function (label) {
        return label.indexOf("conclus") !== -1;
      });
      if (hasDemanda && (hasStatus || hasDue)) return i;
    }
    return -1;
  }

  function columnIndex(headers, test, options) {
    var allowLong = options && options.allowLong;
    var labels = headers.map(fold);
    var found = -1;
    for (var i = 0; i < labels.length; i++) {
      var label = labels[i];
      if (!label || !test(label, headers[i])) continue;
      // The merged title sits in the ID header and can mention other column names.
      if (!allowLong && (isIdHeader(label) || label.length > 48)) continue;
      if (found < 0 || label.length < labels[found].length) found = i;
    }
    return found;
  }

  function isNotDone(status) {
    var text = fold(status);
    return text.indexOf("nao realiz") !== -1 || text.indexOf("nao feita") !== -1;
  }

  function isClosed(status) {
    if (isNotDone(status)) return false;
    var text = fold(status);
    if (!text) return false;
    if (text.indexOf("parcial") !== -1) return false;
    if (text.indexOf("nao ") !== -1) return false;
    return (
      text.indexOf("conclu") !== -1 ||
      text.indexOf("finaliz") !== -1 ||
      text.indexOf("entreg") !== -1 ||
      text.indexOf("resolvid") !== -1 ||
      text.indexOf("encerrad") !== -1 ||
      text.indexOf("cancel") !== -1 ||
      text === "feito" ||
      text === "feita" ||
      text === "ok" ||
      text === "done"
    );
  }

  function validDate(year, month, day) {
    var date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  function parseBRDate(text, today) {
    var raw = String(text || "").trim();
    var iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    var match = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(raw);
    if (match) {
      var year = Number(match[3]);
      if (year < 100) year += 2000;
      return validDate(year, Number(match[2]), Number(match[1]));
    }
    var dayMonth = /^(\d{1,2})[\/\-.](\d{1,2})$/.exec(raw);
    if (dayMonth) {
      var base = today || saoPauloToday();
      return validDate(base.getFullYear(), Number(dayMonth[2]), Number(dayMonth[1]));
    }
    return null;
  }

  function classifyDue(text, today) {
    var raw = String(text || "").trim();
    var folded = fold(raw);
    if (!raw) return { kind: "empty", label: "Sem data", hint: "" };
    if (
      folded.indexOf("confirmar") !== -1 ||
      folded.indexOf("a combinar") !== -1 ||
      folded === "definir" ||
      folded === "tbd"
    ) {
      return { kind: "confirm", label: raw, hint: "" };
    }
    if (
      folded.indexOf("nao inform") !== -1 ||
      folded.indexOf("sem data") !== -1 ||
      folded.indexOf("indefin") !== -1
    ) {
      return { kind: "missing", label: raw, hint: "" };
    }
    var base = today || saoPauloToday();
    var date = parseBRDate(raw, base);
    if (!date) return { kind: "text", label: raw, hint: "" };
    var diff = Math.round((date.getTime() - base.getTime()) / 86400000);
    var label = formatShort(date, base);
    if (diff < 0) {
      return {
        kind: "overdue",
        label: label,
        hint: diff === -1 ? "Atrasada há 1 dia" : "Atrasada há " + -diff + " dias",
        diff: diff,
      };
    }
    if (diff === 0) return { kind: "today", label: label, hint: "Vence hoje", diff: diff };
    if (diff === 1) return { kind: "tomorrow", label: label, hint: "Vence amanhã", diff: diff };
    if (diff <= 7) return { kind: "soon", label: label, hint: "Vence em " + diff + " dias", diff: diff };
    return { kind: "later", label: label, hint: "", diff: diff };
  }

  function dueForItem(dueRaw, closed, today) {
    var due = classifyDue(dueRaw, today);
    if (String(dueRaw || "").trim() && due.kind !== "empty") return due;
    if (closed) return { kind: "missing", label: "Não informada", hint: "" };
    return { kind: "confirm", label: "A confirmar", hint: "" };
  }

  function extractUpdated(texts) {
    for (var i = 0; i < texts.length; i++) {
      var match = /atualizado em\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(String(texts[i] || ""));
      if (match) return match[1];
    }
    return "";
  }

  function parseDemands(table, options) {
    var matrix = tableMatrix(table);
    var headerIndex = findHeaderIndex(matrix);
    if (headerIndex < 0) {
      return { items: [], headerFound: false, updated: extractUpdated(matrix.flat ? matrix.flat() : flatten(matrix)) };
    }
    var headers = matrix[headerIndex];
    var demandaCol = columnIndex(headers, function (label) {
      return label === "demanda" || label.endsWith(" demanda");
    });
    var statusCol = columnIndex(headers, function (label) {
      return label === "situacao" || label.indexOf("situacao") !== -1;
    });
    var dueCol = columnIndex(headers, function (label) {
      return label.indexOf("conclus") !== -1;
    });
    var nextCol = columnIndex(headers, function (label) {
      return label.indexOf("proximo") !== -1;
    });
    var registeredCol = columnIndex(headers, function (label) {
      return label === "registro" || label.indexOf("registro") === 0;
    });
    if (dueCol < 0 && statusCol >= 0) dueCol = statusCol + 1;
    if (registeredCol < 0 && nextCol >= 0) registeredCol = nextCol + 1;
    var attachCol = columnIndex(headers, function (label) {
      return label === "anexo" || label === "anexos";
    });
    var systemCol = columnIndex(headers, function (label) { return (label === "sistema" || label === "equipe"); });
    var idCol = columnIndex(headers, function (label) {
      return isIdHeader(label);
    }, { allowLong: true });
    if (idCol < 0 && demandaCol > 0) idCol = demandaCol - 1;
    var personCol = columnIndex(headers, function (label) { return label.indexOf("solicitante") !== -1; });
    var ownerCol = columnIndex(headers, function (label) { return label.indexOf("responsavel") !== -1; });
    var priorityCol = columnIndex(headers, function (label) { return label.indexOf("prioridade") !== -1; });
    var today = options && options.today;
    var items = [];
    for (var r = headerIndex + 1; r < matrix.length; r++) {
      var row = matrix[r];
      if (!row || row.every(function (cell) { return !String(cell || "").trim(); })) continue;
      var id = idCol >= 0 ? String(row[idCol] || "").trim() : "";
      var title = demandaCol >= 0 ? String(row[demandaCol] || "").trim() : "";
      var status = statusCol >= 0 ? String(row[statusCol] || "").trim() : "";
      if (!id && !title) continue;
      if (fold(title) === "demanda" || fold(id) === "id") continue;
      if (id.length > 40) continue;
      if (!title) continue;
      var dueRaw = dueCol >= 0 ? String(row[dueCol] || "").trim() : "";
      items.push({
        id: id,
        title: title,
        status: status || "Sem situação",
        dueRaw: dueRaw,
        due: dueForItem(dueRaw, isClosed(status), today),
        next: nextCol >= 0 ? String(row[nextCol] || "").trim() : "",
        registered: registeredCol >= 0 ? String(row[registeredCol] || "").trim() : "",
        closed: isClosed(status),
        notDone: isNotDone(status),
        attachments: attachCol >= 0 ? parseAttachments(row[attachCol]) : [],
        system: systemCol >= 0 ? readSystem(row[systemCol]) : "",
        person: personCol >= 0 ? String(row[personCol] || "").trim() : "",
        owner: ownerCol >= 0 ? String(row[ownerCol] || "").trim() : "",
        priority: priorityCol >= 0 ? String(row[priorityCol] || "").trim() : "",
        order: items.length,
      });
    }
    return {
      items: items,
      headerFound: true,
      updated: extractUpdated(headers),
    };
  }

  function flatten(matrix) {
    var out = [];
    for (var i = 0; i < matrix.length; i++) out = out.concat(matrix[i]);
    return out;
  }

  function valueAfter(row, index) {
    for (var i = index + 1; i < row.length; i++) {
      if (String(row[i] || "").trim()) return String(row[i]).trim();
    }
    return "";
  }

  function parseSummary(table) {
    var matrix = tableMatrix(table);
    var specs = [
      ["updated", function (label) { return label === "atualizado em"; }],
      ["credits", function (label) { return label.indexOf("creditos estimados") !== -1; }],
      ["franchise", function (label) { return label.indexOf("franquia") !== -1; }],
      ["changes", function (label) { return label.indexOf("alteracoes consolidadas") !== -1; }],
      ["pending", function (label) { return label.indexOf("pendencias") !== -1; }],
      ["fixes", function (label) { return label.indexOf("correcoes") !== -1; }],
    ];
    var summary = {};
    for (var r = 0; r < matrix.length; r++) {
      var row = matrix[r];
      for (var c = 0; c < row.length; c++) {
        var label = fold(row[c]);
        if (!label) continue;
        for (var s = 0; s < specs.length; s++) {
          var key = specs[s][0];
          if (summary[key] || !specs[s][1](label)) continue;
          var value = valueAfter(row, c);
          if (value) summary[key] = value;
        }
      }
    }
    if (!summary.updated) summary.updated = extractUpdated(flatten(matrix));
    var rate = findCreditRate(matrix);
    if (rate != null) summary.creditRate = rate;
    return summary;
  }

  function urgency(item) {
    var due = item.due || { kind: "empty" };
    if (due.kind === "overdue") return [0, due.diff || 0];
    if (due.kind === "today") return [1, 0];
    if (due.kind === "tomorrow") return [2, 0];
    if (due.kind === "soon") return [3, due.diff || 0];
    if (due.kind === "later") return [4, due.diff || 0];
    if (due.kind === "confirm") return [5, 0];
    if (due.kind === "missing") return [6, 0];
    return [7, 0];
  }

  function sortActive(items) {
    return items
      .map(function (item, index) { return { item: item, index: index }; })
      .sort(function (a, b) {
        var ua = urgency(a.item);
        var ub = urgency(b.item);
        if (ua[0] !== ub[0]) return ua[0] - ub[0];
        if (ua[1] !== ub[1]) return ua[1] - ub[1];
        return a.item.order - b.item.order || a.index - b.index;
      })
      .map(function (entry) { return entry.item; });
  }

  function matchesQuery(item, query) {
    if (!query) return true;
    var haystack = fold([
      item.id,
      item.title,
      item.status,
      item.next,
      item.dueRaw,
      item.due && item.due.label,
      item.due && item.due.hint,
      item.registered,
    ].join(" "));
    return haystack.indexOf(query) !== -1;
  }

  function filterItems(items, filter, query) {
    var foldedQuery = fold(query || "");
    var list = items.filter(function (item) {
      if (item.notDone || isNotDone(item.status)) return false;
      if (filter === "ativas" && item.closed) return false;
      if (filter === "concluidas" && !item.closed) return false;
      return matchesQuery(item, foldedQuery);
    });
    if (filter === "concluidas") return list.slice();
    var open = [];
    var closed = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].closed) closed.push(list[i]);
      else open.push(list[i]);
    }
    return sortActive(open).concat(closed);
  }

  function counts(items) {
    var closed = 0;
    var counted = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].notDone || isNotDone(items[i].status)) continue;
      counted += 1;
      if (items[i].closed) closed += 1;
    }
    return { active: counted - closed, closed: closed, all: counted };
  }

  function requestState(status) {
    var text = fold(status);
    if (!text || text.indexOf("aguard") !== -1 || text.indexOf("analise") !== -1 || text.indexOf("pendente") !== -1) {
      return "pending";
    }
    if (text.indexOf("recus") !== -1 || text.indexOf("rejeit") !== -1 || text.indexOf("negad") !== -1) {
      return "rejected";
    }
    if (text.indexOf("aprov") !== -1) return "approved";
    return "pending";
  }

  function parseRequests(table) {
    var matrix = tableMatrix(table || { cols: [], rows: [] });
    var headerIndex = -1;
    for (var i = 0; i < matrix.length; i++) {
      var labels = matrix[i].map(fold);
      var hasDemanda = labels.some(function (label) { return label === "demanda"; });
      var hasPerson = labels.some(function (label) { return label.indexOf("solicitante") !== -1; });
      var hasStatus = labels.some(function (label) { return label === "status" || label.indexOf("status ") === 0; });
      if (hasDemanda && (hasPerson || hasStatus)) {
        headerIndex = i;
        break;
      }
    }
    if (headerIndex < 0) return { items: [], headerFound: false };
    var headers = matrix[headerIndex];
    function col(test) {
      return columnIndex(headers, test);
    }
    var idCol = columnIndex(headers, function (label) { return label === "id" || /(^|\s)id$/.test(label); }, { allowLong: true });
    var askedCol = col(function (label) { return label.indexOf("data do pedido") !== -1 || label === "data"; });
    var personCol = col(function (label) { return label.indexOf("solicitante") !== -1; });
    var titleCol = col(function (label) { return label === "demanda"; });
    var detailCol = col(function (label) { return label.indexOf("descricao") !== -1; });
    var statusCol = col(function (label) { return label === "status" || label.indexOf("status ") === 0; });
    var byCol = col(function (label) { return label.indexOf("aprovado por") !== -1; });
    var decisionCol = col(function (label) { return label.indexOf("data da decisao") !== -1; });
    if (askedCol < 0 && idCol >= 0) askedCol = idCol + 1;
    if (decisionCol < 0 && byCol >= 0) decisionCol = byCol + 1;
    var noteCol = col(function (label) { return label.indexOf("observacao") !== -1; });
    var createdCol = col(function (label) { return label.indexOf("item criado") !== -1; });
    var priorityCol = col(function (label) { return label.indexOf("prioridade") !== -1; });
    var wantedCol = col(function (label) { return label.indexOf("prazo") !== -1; });
    var systemCol = col(function (label) { return (label === "sistema" || label === "equipe"); });
    var items = [];
    for (var r = headerIndex + 1; r < matrix.length; r++) {
      var row = matrix[r];
      if (!row || row.every(function (cell) { return !String(cell || "").trim(); })) continue;
      var pick = function (index) { return index >= 0 ? String(row[index] || "").trim() : ""; };
      var title = pick(titleCol);
      var person = pick(personCol);
      var id = pick(idCol);
      if (!title && !person && !id) continue;
      if (fold(title) === "demanda" || fold(id) === "id") continue;
      var status = pick(statusCol);
      items.push({
        id: id,
        askedOn: pick(askedCol),
        person: person,
        title: title || "Pedido sem título",
        detail: pick(detailCol),
        status: status || "Aguardando aprovação",
        state: requestState(status),
        decidedBy: pick(byCol),
        decidedOn: pick(decisionCol),
        note: pick(noteCol),
        createdId: pick(createdCol),
        system: systemCol >= 0 ? readSystem(pick(systemCol)) : "",
        priority: priorityCol >= 0 ? pick(priorityCol) : "",
        wanted: wantedCol >= 0 ? pick(wantedCol) : "",
        order: items.length,
      });
    }
    return { items: items, headerFound: true };
  }

  function requestCounts(items) {
    var pending = 0;
    var approved = 0;
    var rejected = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].state === "approved") approved += 1;
      else if (items[i].state === "rejected") rejected += 1;
      else pending += 1;
    }
    return { pending: pending, approved: approved, rejected: rejected, all: items.length };
  }

  function filterRequests(items, query) {
    var folded = fold(query || "");
    if (!folded) return items.slice();
    return items.filter(function (item) {
      return fold([
        item.id, item.person, item.title, item.detail, item.status, item.note, item.createdId, item.askedOn, item.system, item.priority,
      ].join(" ")).indexOf(folded) !== -1;
    });
  }

  function reclassify(items, today) {
    return items.map(function (item) {
      var copy = {};
      for (var key in item) copy[key] = item[key];
      copy.notDone = isNotDone(item.status);
      copy.closed = isClosed(item.status);
      copy.due = dueForItem(item.dueRaw, copy.closed, today);
      return copy;
    });
  }

  function parseMoney(value) {
    if (value == null || value === "") return null;
    if (typeof value === "number" && isFinite(value)) return Math.round(value * 100) / 100;
    var cleaned = String(value).trim().replace(/r\$/ig, "").replace(/\s/g, "");
    if (!cleaned) return null;
    if (cleaned.indexOf(",") !== -1) cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
    var number = Number(cleaned);
    if (!isFinite(number)) return null;
    return Math.round(number * 100) / 100;
  }

  function formatBRL(value) {
    var cents = Math.round(Number(value) * 100);
    var negative = cents < 0;
    cents = Math.abs(cents);
    var whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    var frac = String(cents % 100).padStart(2, "0");
    return (negative ? "-" : "") + "R$ " + whole + "," + frac;
  }

  function isCreditRateLabel(label) {
    return label.indexOf("valor por credito") !== -1 || label.indexOf("valor do credito") !== -1 || label.indexOf("valor unitario") !== -1;
  }

  function findCreditRate(matrix) {
    if (!matrix) return null;
    for (var r = 0; r < matrix.length; r++) {
      var row = matrix[r];
      for (var c = 0; c < row.length; c++) {
        if (!isCreditRateLabel(fold(row[c]))) continue;
        for (var i = c + 1; i < row.length; i++) {
          if (!String(row[i] || "").trim()) continue;
          var parsed = parseMoney(row[i]);
          if (parsed != null && parsed >= 0) return parsed;
          break;
        }
      }
    }
    return null;
  }

  function safeDecode(text) {
    try { return decodeURIComponent(text); } catch (e) { return text; }
  }

  function parseAttachments(text) {
    return String(text || "").split(/\s+/).filter(function (part) {
      return /^https:\/\/[^\s]+\/storage\/v1\/object\/public\/solano-anexos\//.test(part);
    }).map(function (part) {
      var base = part.split("?")[0];
      var match = /[?&]download=([^&]+)/.exec(part);
      var name = match ? safeDecode(match[1].replace(/\+/g, " ")) : safeDecode(base.split("/").pop());
      var ext = (name.split(".").pop() || "").toLowerCase();
      var kind = /^(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/.test(ext) ? "image"
        : ext === "pdf" ? "pdf"
        : /^(mp4|mov|webm|m4v|3gp|mkv|avi)$/.test(ext) ? "video" : "file";
      return {
        url: base,
        downloadUrl: part.indexOf("download=") === -1 ? base + "?download=" + encodeURIComponent(name) : part,
        name: name,
        kind: kind,
      };
    });
  }

  function parseRealizadas(table) {
    var matrix = tableMatrix(table || { cols: [], rows: [] });
    var headerIndex = -1;
    for (var i = 0; i < matrix.length; i++) {
      var labels = matrix[i].map(fold);
      if (labels.indexOf("id") !== -1 && (labels.indexOf("atualizacao") !== -1 || labels.indexOf("demanda") !== -1)) {
        headerIndex = i;
        break;
      }
    }
    if (headerIndex < 0) return { items: [], headerFound: false };
    var headers = matrix[headerIndex];
    function col(test) {
      return columnIndex(headers, test, { allowLong: true });
    }
    var idCol = col(function (label) { return label === "id"; });
    if (idCol < 0) return { items: [], headerFound: false };
    var titleCol = col(function (label) { return label === "atualizacao" || label === "demanda"; });
    var detailCol = col(function (label) { return label.indexOf("descricao") !== -1 || label.indexOf("explicacao") !== -1; });
    var systemCol = col(function (label) { return label === "equipe" || label === "sistema"; });
    var personCol = col(function (label) { return label.indexOf("solicitante") !== -1; });
    var dateCol = col(function (label) { return label.indexOf("data") === 0; });
    var statusCol = col(function (label) { return label.indexOf("situacao") !== -1; });
    var noteCol = col(function (label) { return label.indexOf("observacao") !== -1; });
    var byCol = col(function (label) { return label.indexOf("concluido por") !== -1; });
    var attachCol = col(function (label) { return label === "anexo" || label === "anexos"; });
    function pick(row, index) {
      return index >= 0 ? String(row[index] || "").trim() : "";
    }
    var items = [];
    for (var r = headerIndex + 1; r < matrix.length; r++) {
      var row = matrix[r];
      var id = String(row[idCol] || "").trim();
      if (!id || fold(id) === "id") continue;
      items.push({
        id: id,
        title: pick(row, titleCol),
        detail: pick(row, detailCol),
        system: readSystem(pick(row, systemCol)),
        person: pick(row, personCol),
        date: pick(row, dateCol),
        status: pick(row, statusCol),
        note: pick(row, noteCol),
        by: pick(row, byCol),
        attachments: attachCol >= 0 ? parseAttachments(row[attachCol]) : [],
      });
    }
    return { items: items, headerFound: true };
  }

  function parseLog(table) {
    var matrix = tableMatrix(table || { cols: [], rows: [] });
    var headerIndex = -1;
    for (var i = 0; i < matrix.length; i++) {
      var labels = matrix[i].map(fold);
      var hasUser = labels.some(function (label) { return label.indexOf("usuario") !== -1; });
      var hasAction = labels.some(function (label) { return label === "acao" || label.indexOf("acao") === 0; });
      if (hasUser && hasAction) {
        headerIndex = i;
        break;
      }
    }
    if (headerIndex < 0) return { items: [], headerFound: false };
    var headers = matrix[headerIndex];
    var whenCol = columnIndex(headers, function (label) { return label.indexOf("data") !== -1; });
    var userCol = columnIndex(headers, function (label) { return label.indexOf("usuario") !== -1; });
    var actionCol = columnIndex(headers, function (label) { return label === "acao" || label.indexOf("acao") === 0; });
    var idCol = columnIndex(headers, function (label) { return label === "id"; }, { allowLong: true });
    var detailCol = columnIndex(headers, function (label) { return label.indexOf("detalhe") !== -1; });
    var amountCol = columnIndex(headers, function (label) { return label === "valor"; });
    if (whenCol < 0) whenCol = 0;
    if (amountCol < 0) amountCol = detailCol >= 0 ? detailCol + 1 : 5;
    var items = [];
    for (var r = headerIndex + 1; r < matrix.length; r++) {
      var row = matrix[r];
      var pick = function (index) { return index >= 0 ? String(row[index] || "").trim() : ""; };
      var action = pick(actionCol);
      var user = pick(userCol);
      if (!action && !user) continue;
      items.push({
        at: pick(whenCol),
        user: user,
        action: fold(action).replace(/\s+/g, "_"),
        id: pick(idCol),
        detail: pick(detailCol),
        amount: parseMoney(pick(amountCol)),
      });
    }
    items.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return { items: items, headerFound: true };
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function parseCompetence(text) {
    var raw = String(text || "").trim();
    var monthYear = /^(\d{1,2})\s*[\/\-]\s*(\d{2,4})$/.exec(raw);
    if (monthYear) {
      var month = Number(monthYear[1]);
      var year = Number(monthYear[2]);
      if (year < 100) year += 2000;
      if (month >= 1 && month <= 12 && year >= 2000) return pad2(month) + "/" + year;
    }
    var yearMonth = /^(\d{4})\s*[\/\-]\s*(\d{1,2})$/.exec(raw);
    if (yearMonth) {
      var month2 = Number(yearMonth[2]);
      var year2 = Number(yearMonth[1]);
      if (month2 >= 1 && month2 <= 12) return pad2(month2) + "/" + year2;
    }
    return "";
  }

  function monthOfDate(text) {
    var date = parseBRDate(text);
    if (!date) return "";
    return pad2(date.getMonth() + 1) + "/" + date.getFullYear();
  }

  function demandMonth(item) {
    return monthOfDate(item && item.date) || "";
  }

  function listMonth(item) {
    if (!item) return "";
    return monthOfDate(item.dueRaw) || monthOfDate(item.registered) || monthOfDate(item.askedOn) || "";
  }

  function currentMonthLabel(today) {
    var now = today || saoPauloToday();
    return pad2(now.getMonth() + 1) + "/" + now.getFullYear();
  }

  function inListMonth(item, month, today) {
    if (!month || month === "todos") return true;
    if (listMonth(item) === month) return true;
    var current = currentMonthLabel(today);
    return month === current && !!(item && !item.closed && !isNotDone(item.status) && item.due && item.due.kind === "overdue");
  }

  /* Aba Equipes: ID, Equipe, Responsável, Descrição, Ativa, Criada em. */
  function parseTeams(table) {
    var matrix = tableMatrix(table || { cols: [], rows: [] });
    if (!matrix.length) return [];
    var headers = matrix[0];
    function col(test) {
      for (var i = 0; i < headers.length; i++) {
        if (test(fold(headers[i]))) return i;
      }
      return -1;
    }
    var idCol = col(function (label) { return label === "id"; });
    var nameCol = col(function (label) { return label === "equipe" || label === "nome"; });
    var leadCol = col(function (label) { return label.indexOf("responsavel") !== -1; });
    var detailCol = col(function (label) { return label.indexOf("descricao") !== -1; });
    var activeCol = col(function (label) { return label === "ativa" || label === "ativo"; });
    var createdCol = col(function (label) { return label.indexOf("criada") !== -1 || label.indexOf("criado") !== -1; });
    if (nameCol < 0) return [];
    var list = [];
    for (var r = 1; r < matrix.length; r++) {
      var row = matrix[r] || [];
      var pick = function (index) { return index >= 0 ? String(row[index] || "").trim() : ""; };
      var name = pick(nameCol);
      if (!name) continue;
      var flag = fold(pick(activeCol));
      list.push({
        id: pick(idCol),
        name: name,
        lead: pick(leadCol),
        detail: pick(detailCol),
        active: !(flag === "nao" || flag === "false" || flag === "0" || flag === "inativa"),
        created: pick(createdCol),
      });
    }
    return list;
  }

  /* Equipes vêm da aba Equipes da planilha. A lista é preenchida por setSystems. */
  var SYSTEMS = [];

  function setSystems(list) {
    var seen = {};
    SYSTEMS.length = 0;
    (list || []).forEach(function (name) {
      var clean = String(name || "").trim();
      if (!clean || seen[fold(clean)]) return;
      seen[fold(clean)] = true;
      SYSTEMS.push(clean);
    });
    return SYSTEMS;
  }

  function canonicalSystem(text) {
    var folded = fold(text);
    if (!folded) return "";
    for (var i = 0; i < SYSTEMS.length; i++) {
      if (fold(SYSTEMS[i]) === folded) return SYSTEMS[i];
    }
    return "";
  }

  function readSystem(text) {
    var canon = canonicalSystem(text);
    if (canon) return canon;
    return String(text || "").trim();
  }

  function systemLabel(item) {
    var canon = canonicalSystem(item && item.system);
    if (canon) return canon;
    var raw = String(item && item.system || "").trim();
    return raw || "Sem equipe";
  }

  function matchesSystem(item, filter) {
    if (!filter || filter === "todos") return true;
    return systemLabel(item) === filter;
  }

  function monthSortKey(label) {
    var match = /^(\d{2})\/(\d{4})$/.exec(label || "");
    return match ? match[2] + match[1] : "";
  }

  function financeMonths(demands, unused, today) {
    var found = {};
    function add(label) {
      if (monthSortKey(label) >= "202611") found[label] = true;
    }
    (demands || []).forEach(function (item) { add(demandMonth(item)); });
    var now = today || saoPauloToday();
    add(pad2(now.getMonth() + 1) + "/" + now.getFullYear());
    return Object.keys(found).sort(function (a, b) { return monthSortKey(a) < monthSortKey(b) ? -1 : 1; });
  }

  function isoDate(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
  }

  function calendarWhen(item) {
    var closed = !!(item && (item.closed || isClosed(item.status)));
    var due = parseBRDate(item && item.dueRaw);
    var registered = parseBRDate(item && (item.registered || item.date));
    if (closed) {
      if (due) return { date: due, source: "conclusao" };
      if (registered) return { date: registered, source: "registro" };
      return { date: null, source: "" };
    }
    if (due) return { date: due, source: "conclusao" };
    if (registered) return { date: registered, source: "registro" };
    return { date: null, source: "" };
  }

  function calendarEntries(items, doneLog) {
    var seen = {};
    var list = [];
    (items || []).forEach(function (item) {
      var id = String(item && item.id || "").trim();
      if (id) seen[id.toUpperCase()] = true;
      var when = calendarWhen(item);
      var closed = !!(item.closed || isClosed(item.status));
      list.push({
        id: id,
        title: item.title || "Sem título",
        status: item.status || (closed ? "Concluído" : "A fazer"),
        system: item.system || "",
        closed: closed,
        next: item.next || "",
        dueRaw: item.dueRaw || "",
        registered: item.registered || "",
        date: when.date ? formatBR(when.date) : "",
        dayKey: when.date ? isoDate(when.date) : "",
        source: when.source,
      });
    });
    (doneLog || []).forEach(function (done) {
      var id = String(done && done.id || "").trim();
      if (!id || seen[id.toUpperCase()]) return;
      var date = parseBRDate(done.date);
      list.push({
        id: id,
        title: done.title || "Sem título",
        status: done.status || "Concluído",
        system: done.system || "",
        closed: true,
        next: "",
        dueRaw: done.date || "",
        registered: "",
        date: date ? formatBR(date) : "",
        dayKey: date ? isoDate(date) : "",
        source: date ? "conclusao" : "",
      });
    });
    return list;
  }

  function formatRatio(value) {
    var number = Number(value);
    if (!isFinite(number) || number <= 0) return "—";
    return (Math.round(number * 10) / 10).toFixed(1).replace(".", ",") + "x";
  }

  return {
    fold: fold,
    cellText: cellText,
    parseDemands: parseDemands,
    parseSummary: parseSummary,
    parseRequests: parseRequests,
    parseRealizadas: parseRealizadas,
    parseAttachments: parseAttachments,
    parseCompetence: parseCompetence,
    monthOfDate: monthOfDate,
    demandMonth: demandMonth,
    listMonth: listMonth,
    currentMonthLabel: currentMonthLabel,
    inListMonth: inListMonth,
    SYSTEMS: SYSTEMS,
    setSystems: setSystems,
    parseTeams: parseTeams,
    canonicalSystem: canonicalSystem,
    systemLabel: systemLabel,
    matchesSystem: matchesSystem,
    financeMonths: financeMonths,
    parseLog: parseLog,
    parseMoney: parseMoney,
    formatBRL: formatBRL,
    formatRatio: formatRatio,
    calendarEntries: calendarEntries,
    classifyDue: classifyDue,
    dueForItem: dueForItem,
    isClosed: isClosed,
    isNotDone: isNotDone,
    filterItems: filterItems,
    filterRequests: filterRequests,
    requestCounts: requestCounts,
    counts: counts,
    reclassify: reclassify,
    saoPauloToday: saoPauloToday,
  };
});

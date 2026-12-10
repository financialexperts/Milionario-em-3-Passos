(function (global) {
  "use strict";

  var Etapas = global.Etapas;
  var Sheet = global.Sheet;
  var Format = global.Format;
  var Parse = global.Parse;
  var Mask = global.Mask;
  var Icons = global.Icons;
  var Juros = global.Juros;

  // A folha "Se torne um milionário em 3 passos" na tela: a idade, a idade
  // em que o aluno pretende se aposentar e a taxa de juros (e quanto tempo
  // falta até lá), as 3 etapas, cada uma com os campos da folha, e o valor
  // total economizado no fim. Cada campo ganha a marca de preenchido, e os
  // medidores do alto contam as etapas completas e os campos preenchidos. As
  // contas são todas automáticas, a cada tecla: a economia mensal de cada
  // etapa (etapas.js) vira um aporte, investido à taxa da folha até a
  // aposentadoria (juros.js), e o total soma as 3.
  //
  // Os campos são montados uma vez (e de novo só quando a folha inteira
  // muda: apagar, ou a versão do banco entrando); o resto só é atualizado,
  // pra não tirar o foco de quem está digitando. Os textos que mostram a
  // taxa ou a idade de se aposentar acompanham sozinhos (syncTextos()).

  var prazoBox = null;  // o container do prazo até a aposentadoria
  var root = null;      // o container das 3 etapas
  var totalBox = null;  // o container do valor total
  var getName = null;   // o nome de quem entrou (vai na folha impressa)

  function el(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* ============ montagem ============ */
  // Um campo da folha: o rótulo em cima e a caixa embaixo, com o "R$" antes
  // (dinheiro), a unidade depois ("vezes") e a marca de preenchido no fim.
  // Os campos de texto são textarea, pra crescer pra baixo quando a resposta
  // não cabe numa linha (crescer()); os de número são uma linha só. Os
  // ajustes (a idade de se aposentar, a taxa) já vêm com o padrão escrito.
  function fieldHTML(f) {
    var id = "f-" + f.id;
    var common = 'class="fbox__input" id="' + id + '" data-f="' + f.id + '" maxlength="' + f.max + '" autocomplete="off" ';
    var value = Format.esc(Sheet.get(f.id) || f.padrao || "");
    var input = f.type === "text"
      ? "<textarea " + common + 'rows="1" placeholder="' + Format.esc(f.placeholder || "") + '">' + value + "</textarea>"
      : "<input " + common + 'type="text" inputmode="' + (f.type === "count" ? "numeric" : "decimal") + '" autocorrect="off" spellcheck="false" ' +
        'placeholder="' + Format.esc(f.padrao || (f.type === "money" ? "0,00" : "0")) + '" value="' + value + '">';
    return '<div class="ffield ffield--' + f.type + (f.result ? " ffield--result" : "") + '" data-field="' + f.id + '">' +
      '<label class="ffield__label" for="' + id + '">' +
        (f.icon ? Icons.svg(f.icon) : "") +
        "<span>" + Format.esc(f.label) +
          (f.hint ? ' <span class="ffield__hint">' + Format.esc(f.hint) + "</span>" : "") +
          (f.sr ? '<span class="sr-only"> ' + Format.esc(f.sr) + "</span>" : "") +
        "</span></label>" +
      '<div class="fbox">' +
        (f.type === "money" ? '<span class="fbox__pre" aria-hidden="true">R$</span>' : "") +
        input +
        (f.unit ? '<span class="fbox__suf" aria-hidden="true">' + Format.esc(f.unit) + "</span>" : "") +
        '<span class="fbox__mark" aria-hidden="true"></span>' +
      "</div>" +
      "</div>";
  }

  // Um rótulo das contas, com o {limite} (etapas.js) trocado pela idade de
  // se aposentar: na tela, numa marca que o syncTextos() acompanha; na folha
  // impressa (rotuloTexto()), o número.
  function rotulo(s) {
    return Format.esc(s).replace(/\{limite\}/g, "<span data-limite>" + Etapas.limite + "</span>");
  }
  function rotuloTexto(s, p) {
    return s.replace(/\{limite\}/g, String(p.limite));
  }

  // O que a folha calcula (a economia mensal, o valor até a aposentadoria,
  // o prazo, a taxa ao mês): a caixa do jeito das outras, mas sem campo e
  // sem a marca de preenchido. Os valores são escritos pelo syncContas().
  function calcHTML(c) {
    return '<div class="ffield ffield--calc"' + (c.id ? ' data-calc="' + c.id + '"' : "") + ' aria-live="polite">' +
      '<p class="ffield__label">' + (c.icon ? Icons.svg(c.icon) : "") + "<span>" + rotulo(c.label) +
        (c.hint ? ' <span class="ffield__hint">' + Format.esc(c.hint) + "</span>" : "") + "</span></p>" +
      '<div class="fbox"><span class="fbox__out">' + Format.esc(c.value || "") + "</span></div>" +
      "</div>";
  }

  // Uma linha da folha. Nos produtos, a seta fica entre o preço atual e o
  // novo, e embaixo a conta da economia daquele produto; nos resultados, o
  // aviso de que a economia mensal vira o aporte, as duas caixas calculadas
  // e a conta por extenso (syncContas()).
  function rowHTML(row, e) {
    return '<div class="frow frow--' + row.kind + (row.kind === "linha" ? " frow--" + row.fields.length : "") + '">' +
      (row.kind === "resultado"
        ? '<p class="frow__kicker">' + Icons.svg("calculadora") + "<span>Calculado sozinho: a economia mensal vira um aporte, investido a <span data-taxa>" +
          pct(Etapas.taxa) + "</span> ao ano</span></p>"
        : "") +
      row.fields.map(function (f) {
        return (f.arrow ? '<span class="farrow" aria-hidden="true">→</span>' : "") + fieldHTML(f);
      }).join("") +
      (row.calcs ? row.calcs.map(calcHTML).join("") : "") +
      (row.produto ? '<p class="frow__nota" data-produto="' + row.produto + '" hidden></p>' : "") +
      (row.kind === "resultado" ? '<p class="frow__nota" data-conta="' + e.key + '" hidden></p>' : "") +
      "</div>";
  }

  // o prazo, antes das etapas: a idade, a idade em que o aluno pretende se
  // aposentar e a taxa ao ano (as duas já preenchidas, e ele pode mudar); e,
  // calculados, o tempo até lá (em anos e em meses, os períodos da conta) e
  // a taxa ao mês (a do período)
  function prazoHTML() {
    return '<div class="pprazo__head head">' +
        Icons.tile("relogio", "amber") +
        "<div>" +
          '<h3 class="pprazo__title" id="pprazo-title">Quando você pretende se aposentar?</h3>' +
          '<p class="pprazo__lead">A economia mensal de cada etapa vira um aporte mensal: o dinheiro que você investe todo mês, até se aposentar. ' +
            "Escreva a sua idade. A idade para se aposentar e a taxa de juros já vêm preenchidas (" + Etapas.limite + " anos e " + pct(Etapas.taxa) +
            " ao ano), e você pode mudar as duas.</p>" +
        "</div>" +
      "</div>" +
      '<div class="frow frow--3">' +
        fieldHTML(Etapas.idade) +
        fieldHTML(Etapas.aposentadoria) +
        fieldHTML(Etapas.taxaAnual) +
      "</div>" +
      '<div class="frow frow--2">' +
        calcHTML({ id: "prazo", label: "Tempo investido" }) +
        calcHTML({ id: "taxa_mes", label: "Taxa ao mês", hint: "(a equivalente em juros compostos)" }) +
      "</div>";
  }

  function etapaHTML(e) {
    var p = "et-" + e.key;
    return '<section class="card etapa etapa--' + e.num + '" id="etapa-' + e.key + '" data-etapa="' + e.key + '" aria-labelledby="' + p + '-kicker ' + p + '-title">' +
      '<div class="etapa__side fx">' +
        '<p class="etapa__kicker" id="' + p + '-kicker">Etapa ' + e.num + "</p>" +
        '<p class="etapa__num" aria-hidden="true">' + pad(e.num) + "</p>" +
        '<span class="etapa__art">' + Icons.svg(e.icon) + "</span>" +
      "</div>" +
      '<div class="etapa__main">' +
        '<div class="etapa__head">' +
          "<div>" +
            '<h3 class="etapa__title" id="' + p + '-title">' + Format.esc(e.title) + "</h3>" +
            '<p class="etapa__lead">' + Format.esc(e.lead) + "</p>" +
          "</div>" +
          '<p class="etapa__count" data-count></p>' +
        "</div>" +
        '<div class="frows">' + e.rows.map(function (row) { return rowHTML(row, e); }).join("") + "</div>" +
      "</div>" +
      "</section>";
  }

  // o valor total: a soma do que as 3 etapas viram até a aposentadoria
  // (syncContas())
  function totalHTML() {
    return '<p class="ptotal__bar">' + Icons.svg("trofeu") + Format.esc(Etapas.total.label) + "</p>" +
      '<div class="ptotal__body">' +
        '<div class="ffield ffield--calc ffield--total" data-calc="total"><div class="fbox"><span class="fbox__out"></span></div></div>' +
        '<p class="ptotal__sub" data-calc-sub></p>' +
      "</div>";
  }

  // a legenda da abertura: as 3 etapas, cada uma levando até o cartão dela
  function keysHTML() {
    return Etapas.list.map(function (e) {
      return '<li><a class="ekey ekey--' + e.num + ' fx" href="#etapa-' + e.key + '" data-key="' + e.key + '">' +
        '<span class="ekey__tile">' + Icons.svg(e.icon) + "</span>" +
        '<span class="ekey__text"><span class="ekey__num">Etapa ' + e.num + "</span>" +
        '<span class="ekey__name">' + Format.esc(e.title) + "</span></span>" +
        "</a></li>";
    }).join("");
  }

  /* ============ a tela acompanha o estado ============ */
  // (os ajustes sempre têm valor: vazios, vale o padrão)
  function syncField(id) {
    var box = document.querySelector('[data-field="' + id + '"]');
    if (box) box.classList.toggle("is-filled", Sheet.filled(id) || Etapas.field(id).padrao !== undefined);
  }

  function syncEtapa(e) {
    var card = root.querySelector('[data-etapa="' + e.key + '"]');
    var p = Sheet.progressOf(e.key);
    card.classList.toggle("is-done", p.done);
    card.querySelector("[data-count]").innerHTML = p.done
      ? "Etapa completa"
      : '<span class="nw">' + p.filled + " de " + p.total + "</span> campos";
    var key = el("p-keys").querySelector('[data-key="' + e.key + '"]');
    if (key) key.classList.toggle("is-done", p.done);
  }

  // Os medidores do alto: quantas etapas estão completas e quantos campos já
  // foram preenchidos (contar o que foi escrito: conta de dinheiro nenhuma).
  function syncMeters() {
    var p = Sheet.progress();
    el("meter-etapas-used").textContent = String(p.done);
    el("meter-etapas-fill").style.width = (p.done / Etapas.list.length * 100) + "%";
    el("meter-campos-used").textContent = String(p.filled);
    el("meter-campos-fill").style.width = (p.filled / p.total * 100) + "%";
  }

  /* ============ as contas ============ */
  // a taxa ao ano, pros textos: "10%"; e a do período (o mês), do jeito que
  // se digita na Calculadora Financeira: "0,7974%"
  function pct(anual) { return Format.percent(anual); }
  function taxaMes(anual) { return Format.rate(Juros.aoMes(anual)); }

  function anos(n) { return n + (n === 1 ? " ano" : " anos"); }
  function meses(n) { return Format.plain(n).replace(/,00$/, "") + (n === 1 ? " mês" : " meses"); }

  // o número escrito num campo, ou null quando não tem: dinheiro e taxa com
  // o Parse, os de contar ("vezes", "un.", as idades) com algarismos só
  function ler(f, v) {
    v = (v || "").trim();
    if (!/\d/.test(v)) return null;
    if (f.type === "money" || f.type === "rate") return Parse.money(v);
    var n = parseInt(v, 10);
    return isNaN(n) ? null : n;
  }

  // o número de um campo, ou null enquanto ele está vazio
  function num(id) {
    var f = Etapas.field(id);
    return f ? ler(f, Sheet.get(id)) : null;
  }

  // um ajuste (a idade de se aposentar, a taxa): o que o aluno escreveu, ou
  // o padrão enquanto o campo está vazio
  function ajuste(f) {
    var n = num(f.id);
    return n === null ? ler(f, f.padrao) : n;
  }

  // a maior taxa que a folha aceita, em % ao ano
  var TAXA_MAX = 100;

  // A base das contas: a idade em que o aluno pretende se aposentar
  // (limite), o tempo investido até lá (anos) e a taxa ao ano (taxa: 0.1 é
  // 10%). anos e taxa ficam null enquanto falta alguma coisa (faltaPrazo e
  // faltaTaxa dizem o quê; falta, o primeiro dos dois), e pronto diz se dá
  // pra fazer a conta. taxaAno é a taxa escrita, pros textos da página.
  function params() {
    var idade = num(Etapas.idade.id);
    var limite = ajuste(Etapas.aposentadoria);
    var anual = ajuste(Etapas.taxaAnual);
    var p = { limite: limite, anos: null, taxa: null, taxaAno: anual / 100 };
    if (idade === null) p.faltaPrazo = "Escreva a sua idade";
    else if (limite <= idade) p.faltaPrazo = "A idade para se aposentar precisa ser maior que a sua idade";
    else p.anos = limite - idade;
    if (anual > TAXA_MAX) p.faltaTaxa = "A taxa precisa ser de até " + TAXA_MAX + "% ao ano";
    else p.taxa = anual / 100;
    p.falta = p.faltaPrazo || p.faltaTaxa;
    p.pronto = !p.falta;
    return p;
  }

  // A conta de uma etapa: a economia mensal (o aporte, etapas.js) e quanto
  // ela vira até a aposentadoria. valor fica null enquanto falta alguma
  // coisa, e falta diz o quê.
  function contaDe(e, p) {
    var eco = e.economia(num);
    var out = { aporte: eco.valor, falta: eco.falta, conta: eco.conta || "", valor: null };
    if (eco.valor === null) out.faltaValor = eco.falta;
    else if (!p.pronto) out.faltaValor = p.falta;
    else out.valor = Juros.futuro(eco.valor, p.anos, p.taxa);
    return out;
  }

  // As contas da folha inteira: o prazo e a taxa (p), a de cada etapa (de) e
  // o total, que soma as etapas que já têm a economia (soma, até a
  // aposentadoria; aportes, por mês).
  function contas() {
    var p = params();
    var out = { p: p, de: {}, soma: 0, aportes: 0, pronto: false };
    Etapas.list.forEach(function (e) {
      var c = contaDe(e, p);
      out.de[e.key] = c;
      if (c.aporte !== null) out.aportes += c.aporte;
      if (c.valor !== null) { out.soma += c.valor; out.pronto = true; }
    });
    return out;
  }

  // escreve o valor na caixa, ou o que falta pra ele aparecer
  function setCalc(box, valor, falta) {
    if (!box) return;
    box.classList.toggle("is-empty", valor === null);
    box.querySelector(".fbox__out").innerHTML = Format.esc(valor === null ? falta : valor);
  }

  // a conta por extenso embaixo de uma linha (some quando não tem)
  function setNota(p, text) {
    if (!p) return;
    p.hidden = !text;
    p.innerHTML = Format.esc(text || "");
  }

  // os textos que acompanham os ajustes: a taxa ao ano ([data-taxa], também
  // nos textos fixos do index.html) e a idade de se aposentar
  // ([data-limite], nos rótulos)
  function each(sel, text) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (s) {
      if (s.textContent !== text) s.textContent = text;
    });
  }

  function syncTextos(p) {
    each("[data-taxa]", pct(p.taxaAno));
    each("[data-limite]", String(p.limite));
  }

  function syncContas() {
    var c = contas();
    var p = c.p;
    syncTextos(p);
    setCalc(prazoBox.querySelector('[data-calc="prazo"]'),
      p.anos === null ? null : anos(p.anos) + " · " + meses(Juros.meses(p.anos)), p.faltaPrazo);
    setCalc(prazoBox.querySelector('[data-calc="taxa_mes"]'), p.taxa === null ? null : taxaMes(p.taxa), p.faltaTaxa);
    Etapas.list.forEach(function (e) {
      var d = c.de[e.key];
      setCalc(root.querySelector('[data-calc="' + e.calc.mensal + '"]'), d.aporte === null ? null : Format.money(d.aporte), d.falta);
      setCalc(root.querySelector('[data-calc="' + e.calc.valor + '"]'), d.valor === null ? null : Format.money(d.valor), d.faltaValor);
      var nota = d.conta;
      if (d.valor !== null) {
        nota = (nota ? nota + ". " : "") + "Investido: " + Format.money(d.aporte) + " por mês, a " + taxaMes(p.taxa) +
          " ao mês, por " + meses(Juros.meses(p.anos)) + " = " + Format.money(d.valor) + ".";
      }
      setNota(root.querySelector('[data-conta="' + e.key + '"]'), nota);
    });
    [1, 2, 3].forEach(function (k) {
      var pr = Etapas.economiaProduto(num, k);
      setNota(root.querySelector('[data-produto="' + k + '"]'), pr.vazio ? "" : "Economia do produto " + k + ": " + (pr.valor === null ? pr.falta : pr.conta));
    });
    setCalc(totalBox.querySelector('[data-calc="total"]'), c.pronto ? Format.money(c.soma) : null,
      p.pronto ? "Preencha as etapas para ver o total" : p.falta);
    totalBox.querySelector("[data-calc-sub]").innerHTML = Format.esc(c.pronto
      ? "Aporte de " + Format.money(c.aportes) + " por mês (a soma das economias mensais), investido a " + pct(p.taxa) + " ao ano (" + taxaMes(p.taxa) +
        " ao mês) por " + anos(p.anos) + " (" + meses(Juros.meses(p.anos)) + "), até os " + p.limite + " anos. Sem juros, seriam " +
        Format.money(c.aportes * Juros.meses(p.anos)) + "."
      : "A soma do que as 3 etapas viram até os " + p.limite + " anos, com a economia mensal de cada uma investida a " + pct(p.taxaAno) + " ao ano.");
  }

  function sync() {
    Etapas.allIds().forEach(syncField);
    Etapas.ajustes.forEach(function (f) { syncField(f.id); });
    Etapas.list.forEach(syncEtapa);
    syncMeters();
    syncContas();
  }

  /* ============ guardado ============ */
  // O aviso do alto da folha: onde ela está guardada. reason (só quando ela
  // está só no navegador) vai no title, pra o professor descobrir o motivo.
  var STATUS = {
    loading: { icon: "relogio", text: "Abrindo a sua folha…" },
    saving: { icon: "relogio", text: "Salvando…" },
    cloud: { icon: "conferir", text: "Salvo na sua conta" },
    local: { icon: "alerta", text: "Salvo só neste navegador" }
  };

  function setStatus(state, reason) {
    var s = STATUS[state];
    var box = el("p-save");
    if (!s || !box) return;
    box.title = reason || "";
    if (box.getAttribute("data-state") === state) return;
    box.setAttribute("data-state", state);
    box.innerHTML = Icons.svg(s.icon) + "<span>" + s.text + "</span>";
  }

  /* ============ a folha impressa ============ */
  // A folha "Se torne um milionário em 3 passos", do jeito da original,
  // preenchida com o que o aluno escreveu e os valores até a aposentadoria.
  // Só aparece na impressão (passos.css).
  function shown(f) {
    var v = Sheet.get(f.id).trim();
    if (!v) return "";
    if (f.type === "money") return "R$ " + v;
    if (f.unit) return v + " " + f.unit;
    return v;
  }

  function sheetField(f) {
    return (f.arrow ? '<span class="psheet__arrow">→</span>' : "") +
      '<div class="psheet__field' + (f.result ? " psheet__field--result" : "") + '">' +
        '<p class="psheet__label">' + Format.esc(f.label) + (f.hint ? " <span>" + Format.esc(f.hint) + "</span>" : "") + ":</p>" +
        '<p class="psheet__fill">' + Format.esc(shown(f)) + "</p>" +
      "</div>";
  }

  // um valor que a folha calcula ou mostra (o valor até a aposentadoria, a
  // taxa)
  function sheetCalc(label, value) {
    return '<div class="psheet__field">' +
        '<p class="psheet__label">' + Format.esc(label) + ":</p>" +
        '<p class="psheet__fill">' + Format.esc(value) + "</p>" +
      "</div>";
  }

  function sheetHTML() {
    var name = getName ? getName() : "";
    var c = contas();
    return '<h1 class="psheet__title">Se torne um milionário<br>em 3 passos</h1>' +
      '<p class="psheet__who">' + (name ? "<strong>" + Format.esc(name) + "</strong> · " : "") +
        "Feito em " + Format.esc(Format.monthYear(Format.thisMonth())) + "</p>" +
      '<div class="psheet__row psheet__row--2 psheet__prazo">' +
        sheetField(Etapas.idade) +
        sheetCalc(Etapas.aposentadoria.label, c.p.limite + " anos") +
      "</div>" +
      '<div class="psheet__row psheet__row--2 psheet__prazo">' +
        sheetCalc("Tempo investido", c.p.anos === null ? "" : anos(c.p.anos) + " (" + meses(Juros.meses(c.p.anos)) + ")") +
        sheetCalc("Taxa de juros", c.p.taxa === null ? "" : pct(c.p.taxa) + " a.a. = " + taxaMes(c.p.taxa) + " a.m.") +
      "</div>" +
      Etapas.list.map(function (e) {
        var d = c.de[e.key];
        var calcs = [d.aporte === null ? "" : Format.money(d.aporte), d.valor === null ? "" : Format.money(d.valor)];
        return '<section class="psheet__etapa">' +
          '<div class="psheet__side">' +
            '<p class="psheet__kicker">Etapa ' + e.num + ":</p>" +
            '<p class="psheet__num">' + pad(e.num) + "</p>" +
            Icons.svg(e.icon) +
          "</div>" +
          '<div class="psheet__main">' +
            '<p class="psheet__name">' + Format.esc(e.title) + "</p>" +
            e.rows.map(function (row) {
              return '<div class="psheet__row psheet__row--' + row.kind + (row.kind === "linha" ? " psheet__row--" + row.fields.length : "") + '">' +
                row.fields.map(sheetField).join("") +
                (row.calcs ? row.calcs.map(function (k, i) { return sheetCalc(rotuloTexto(k.label, c.p), calcs[i]); }).join("") : "") +
                "</div>";
            }).join("") +
          "</div>" +
          "</section>";
      }).join("") +
      '<p class="psheet__bar">' + Format.esc(Etapas.total.label) + "</p>" +
      '<p class="psheet__total">' + Format.esc(c.pronto ? Format.money(c.soma) : "R$") + "</p>";
  }

  function buildSheet() {
    el("psheet").innerHTML = sheetHTML();
  }

  /* ============ eventos ============ */
  // A máscara das células de dinheiro (mask.js): só algarismos, o ponto e a
  // vírgula; os pontos de milhar entram sozinhos e o cursor fica no mesmo
  // lugar dos algarismos.
  function soNumero(s) {
    return s.replace(/[^\d.,]/g, "").replace(/,/g, function (c, i, all) {
      return all.indexOf(",") === i ? c : "";
    });
  }

  function mascarar(input, inputType) {
    var raw = input.value;
    var end = input.selectionEnd == null ? raw.length : input.selectionEnd;
    var limpo = soNumero(raw);
    var masked = Mask.live(limpo, /^delete/.test(inputType));
    if (masked === null) masked = limpo;
    if (masked === raw) return;
    var after = Mask.significant(soNumero(raw.slice(end)));
    input.value = masked;
    var p = Mask.caret(masked, after, /Backward$/.test(inputType));
    input.setSelectionRange(p, p);
  }

  // as células de quantas vezes: só algarismos
  function contar(input) {
    var v = input.value.replace(/\D/g, "");
    if (v !== input.value) input.value = v;
  }

  // a taxa de juros: só algarismos e uma vírgula (o ponto vira vírgula)
  function soTaxa(input) {
    var v = input.value.replace(/\./g, ",").replace(/[^\d,]/g, "").replace(/,/g, function (c, i, all) {
      return all.indexOf(",") === i ? c : "";
    });
    if (v !== input.value) input.value = v;
  }

  // o que fica guardado de um campo: num ajuste, o que é igual ao padrão
  // não fica (vazio, a folha segue o padrão)
  function guardado(f, v) {
    return f.padrao !== undefined && v === f.padrao ? "" : v;
  }

  // ao sair da célula de dinheiro, o número se completa: "1.200" vira
  // "1.200,00"
  function completar(input) {
    var n = Parse.money(input.value);
    if (n === null) return;
    input.value = Format.plain(n);
  }

  // Os campos de texto crescem pra baixo quando a resposta não cabe numa
  // linha (no celular, quase sempre) e voltam a uma linha quando cabe.
  function crescer(t) {
    t.style.height = "auto";
    t.style.height = t.scrollHeight + "px";
  }

  function crescerTodos() {
    Array.prototype.forEach.call(root.querySelectorAll("textarea[data-f]"), crescer);
  }

  // a resposta é uma linha só, como na folha: o Enter não quebra a linha
  // (e uma quebra colada vira espaço)
  function semQuebra(e) {
    if (e.key === "Enter" && e.target.tagName === "TEXTAREA") e.preventDefault();
  }

  function handleInput(e) {
    var t = e.target;
    var id = t.getAttribute && t.getAttribute("data-f");
    var f = id && Etapas.field(id);
    if (!f) return;
    if (f.type === "money" && !e.isComposing) mascarar(t, e.inputType || "");
    if (f.type === "count") contar(t);
    if (f.type === "rate") soTaxa(t);
    if (f.type === "text") {
      if (/[\r\n]/.test(t.value)) t.value = t.value.replace(/\s*[\r\n]+\s*/g, " ");
      crescer(t);
    }
    Sheet.set(id, guardado(f, t.value));
    syncField(id);
    if (f.etapa) syncEtapa(Etapas.byKey(f.etapa));
    syncMeters();
    syncContas();
  }

  function handleBlur(e) {
    var t = e.target;
    var id = t.getAttribute && t.getAttribute("data-f");
    var f = id && Etapas.field(id);
    if (!f) return;
    if (f.type === "money") {
      completar(t);
      Sheet.set(id, t.value);
      return;
    }
    if (f.padrao === undefined) return;
    // um ajuste: vazio, volta pro padrão; a taxa fica do jeito brasileiro
    // ("8.50" vira "8,5")
    var n = ler(f, t.value);
    t.value = n === null ? f.padrao : f.type === "rate" ? Format.decimal(n) : String(n);
    Sheet.set(id, guardado(f, t.value));
    syncContas();
  }

  // a legenda leva até a etapa e põe o cursor no primeiro campo dela
  function irParaEtapa(e) {
    var a = e.target.closest("[data-key]");
    if (!a) return;
    e.preventDefault();
    var card = el("etapa-" + a.getAttribute("data-key"));
    var semAnimacao = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: semAnimacao ? "auto" : "smooth", block: "start" });
    var first = card.querySelector("[data-f]");
    if (first) first.focus({ preventScroll: true });
  }

  /* ============ API ============ */
  function render() {
    prazoBox.innerHTML = prazoHTML();
    root.innerHTML = Etapas.list.map(etapaHTML).join("");
    totalBox.innerHTML = totalHTML();
    Icons.mount(root);
    Icons.mount(totalBox);
    crescerTodos();
    sync();
  }

  function mount(prazoEl, container, total, nameFn) {
    prazoBox = prazoEl;
    root = container;
    totalBox = total;
    getName = nameFn || null;
    el("p-keys").innerHTML = keysHTML();
    el("p-keys").addEventListener("click", irParaEtapa);
    el("meter-etapas-max").textContent = String(Etapas.list.length);
    el("meter-campos-max").textContent = String(Etapas.allIds().length);
    render();
    [prazoBox, root].forEach(function (box) {
      box.addEventListener("input", handleInput);
      box.addEventListener("focusout", handleBlur);
    });
    root.addEventListener("keydown", semQuebra);
    // a largura dos campos muda ao virar o celular, mudar o tamanho da
    // janela ou quando a fonte termina de carregar: as alturas acompanham
    var quadroPedido = false;
    global.addEventListener("resize", function () {
      if (quadroPedido) return;
      quadroPedido = true;
      requestAnimationFrame(function () { quadroPedido = false; crescerTodos(); });
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(crescerTodos);
    global.addEventListener("beforeprint", buildSheet);
  }

  global.SheetView = {
    mount: mount,
    render: render,
    setStatus: setStatus,
    buildSheet: buildSheet
  };
})(window);

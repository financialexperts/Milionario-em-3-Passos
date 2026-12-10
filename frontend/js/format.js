(function (global) {
  "use strict";

  // Formatação dos números e das datas, do jeito brasileiro (a mesma da
  // Teoria das caixas, só com o que esta folha usa).

  var fmtCents = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // o número de uma célula de dinheiro, sem o "R$" (que já está desenhado
  // do lado dela): "1.200,00"
  function plain(v) {
    return fmtCents.format(v || 0);
  }

  // um valor calculado pela folha, com o "R$": "R$ 1.200,00"
  function money(v) {
    return "R$ " + plain(v);
  }

  // a taxa de juros: 0.1 vira "10%" e 0.085, "8,5%"
  var fmtPct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
  function percent(v) {
    return fmtPct.format(v || 0);
  }

  // a taxa do período, com as 4 casas que a Calculadora Financeira aceita:
  // 0.007974 vira "0,7974%"
  var fmtRate = new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 4 });
  function rate(v) {
    return fmtRate.format(v || 0);
  }

  // um número com até 2 casas, sem o "%" (o que o aluno digita na taxa):
  // 8.5 vira "8,5" e 10, "10"
  var fmtDec = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, useGrouping: false });
  function decimal(v) {
    return fmtDec.format(v || 0);
  }

  /* ============ meses ============ */
  var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
    "agosto", "setembro", "outubro", "novembro", "dezembro"];

  // um mês do ano, { y: 2027, m: 4 }: "abril de 2027"
  function monthYear(d) {
    return MESES[d.m - 1] + " de " + d.y;
  }

  // o mês de hoje, do relógio do computador
  function thisMonth() {
    var now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1 };
  }

  // escapa o texto pro HTML e prende o "R$" ao número (espaço inquebrável),
  // pra "R$" nunca ficar no fim de uma linha e o valor na outra
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;").replace(/R\$ /g, "R$ ");
  }

  global.Format = {
    plain: plain,
    money: money,
    percent: percent,
    rate: rate,
    decimal: decimal,
    monthYear: monthYear,
    thisMonth: thisMonth,
    esc: esc
  };
})(window);

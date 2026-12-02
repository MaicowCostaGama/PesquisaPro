'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=__dirname;
const source=fs.readFileSync(path.join(root,'recruitment.js'),'utf8');
const appHtml=fs.readFileSync(path.join(root,'app.html'),'utf8');
const css=fs.readFileSync(path.join(root,'style.css'),'utf8');

for(const token of [
  'function recruiterFinanceReportSection()',
  'function recruiterFinanceReportRows(recruiters,captures,receipts)',
  'function recruiterFinanceReportTotals(rows)',
  'function recruiterFinanceReportMarkup(rows,totals,generatedAt)',
  'async function recruiterFinanceReportFetchAll(',
  'async function recruiterGenerateFinanceReport()',
  "recruiterFinanceReportFetchAll('recruiter_payment_receipts'",
  "XLSXLib.utils.book_append_sheet(workbook,reportSheet,'Por recrutador')",
  "XLSXLib.utils.book_append_sheet(workbook,summary,'Resumo')",
  'Gerar relatório Excel',
  'paymentSchemaMissing=true',
  'window.recruitmentGenerateFinanceReport=recruiterGenerateFinanceReport',
  'recruiterFinanceReportSection()'
])assert(source.includes(token),`recurso do relatório ausente: ${token}`);
assert.match(source,/return \{\.\.\.totals,total:signups\.length,approved,pending,rejected/,'contagem de aprovados do cadastro deve prevalecer sobre o array de captações');
assert.match(source,/query\.range\(offset,offset\+pageSize-1\)/,'relatório precisa paginar todos os registros');
assert.match(source,/A quantidade e os valores usam captações registradas/,'critério financeiro deve ser declarado no arquivo');
assert.match(source,/Captações que aguardam aprovação/,'pendentes precisam ficar separadas do saldo a pagar');
assert.match(source,/recruiter_payment_receipts\|schema cache\|does not exist/,'ausência do livro de pagamentos não pode ser apresentada como quitado zero');
assert.match(css,/\.recruiter-finance-report-table/,'estilos da tabela do relatório ausentes');
assert.match(css,/\.recruiter-finance-report-scroll\{overflow-x:auto/,'tabela deve ser rolável em telas estreitas');
assert.match(appHtml,/meta name="pesquisapro-app-version" content="20261202154000"/,'app build version não está atualizada');

const start=source.indexOf('  function recruiterFinanceReportRows(');
const end=source.indexOf('\n\n  function recruiterFinanceReportTotals',start);
assert(start>=0&&end>start,'função de consolidação não delimitada');
const functionSource=source.slice(start,end).trim().replace(/^function recruiterFinanceReportRows/,'globalThis.runReport = function recruiterFinanceReportRows');
const context={captureApproved:c=>['a_receber','paga'].includes(c.status)};
vm.createContext(context);vm.runInContext(functionSource,context);
const recruiters=[{id:'r1',name:'Recrutador Alfa'},{id:'r2',name:'Recrutador Beta'}];
const captures=[
  {id:'c1',recruiter_id:'r1',capture_value:9.9,status:'a_receber'},
  {id:'c2',recruiter_id:'r1',capture_value:12,status:'paga'},
  {id:'c3',recruiter_id:'r1',capture_value:8,status:'pendente'},
  {id:'c4',recruiter_id:'r1',capture_value:9,status:'cancelada'},
  {id:'c5',recruiter_id:'r2',capture_value:7.5,status:'a_receber'}
];
const receipts=[
  {id:'p1',recruiter_capture_id:'c1',amount:2.25},
  {id:'p2',recruiter_capture_id:'c1',amount:1.25},
  {id:'p3',recruiter_capture_id:'c2',amount:12},
  {id:'p4',recruiter_capture_id:'c5',amount:2}
];
const rows=context.runReport(recruiters,captures,receipts);
assert.equal(rows.length,2);
assert.deepEqual(JSON.parse(JSON.stringify(rows[0])),{
  id:'r1',name:'Recrutador Alfa',captureCount:4,approvedCount:2,pendingCount:1,canceledCount:1,toPayCount:1,partialCount:1,paidCount:1,approvedCents:2190,paidCents:1550,dueCents:640,pendingCents:800
});
assert.equal(rows[1].approvedCount,1);
assert.equal(rows[1].paidCents,200);
assert.equal(rows[1].dueCents,550);
const totalsStart=source.indexOf('  function recruiterFinanceReportTotals(');
const totalsEnd=source.indexOf('\n\n  function recruiterFinanceReportMarkup',totalsStart);
const totalsSource=source.slice(totalsStart,totalsEnd).trim().replace(/^function recruiterFinanceReportTotals/,'globalThis.sumReport = function recruiterFinanceReportTotals');
vm.runInContext(totalsSource,context);
const totals=context.sumReport(rows);
assert.equal(totals.captureCount,5);
assert.equal(totals.approvedCount,3);
assert.equal(totals.pendingCents,800);
assert.equal(totals.paidCents,1750);
assert.equal(totals.dueCents,1190);

const tableStart=source.indexOf('  function recruiterFinanceReportMarkup(');
const tableEnd=source.indexOf('\n\n  async function recruiterFinanceReportFetchAll',tableStart);
const tableSource=source.slice(tableStart,tableEnd).trim().replace(/^function recruiterFinanceReportMarkup/,'globalThis.renderReport = function recruiterFinanceReportMarkup');
context.esc=value=>String(value??'');context.money=value=>'R$ '+Number(value||0).toFixed(2);vm.runInContext(tableSource,context);
const tableHtml=context.renderReport(rows,totals,new Date('2026-12-02T12:00:00Z'));
assert.match(tableHtml,/Quitadas \(qtd\.\)/);
assert.match(tableHtml,/Saldo a pagar/);
assert.match(tableHtml,/Cadastros pendentes de aprovação e captações canceladas não entram no saldo/);

const excelStart=source.indexOf('  function recruiterFinanceExcelSheet(');
const excelEnd=source.indexOf('\n\n  async function recruiterGenerateFinanceReport',excelStart);
const excelSource=source.slice(excelStart,excelEnd).trim().replace(/^function recruiterFinanceExcelSheet/,'globalThis.buildSheet = function recruiterFinanceExcelSheet');
vm.runInContext(excelSource,context);
const mockXlsx={utils:{aoa_to_sheet:rows=>({rows}),sheet_add_aoa:(sheet,rows,options)=>{sheet.footer={rows,options};}}};
const sheet=context.buildSheet(mockXlsx,[{...rows[0],name:'=HYPERLINK("https://bad.example","x")'}],totals);
assert.equal(sheet.rows[1][0],"'=HYPERLINK(\"https://bad.example\",\"x\")",'nomes devem ser exportados como texto, não fórmula');
assert.equal(sheet.rows[1][10],6.4);
assert.equal(sheet.footer.options.origin,'A3');
console.log('recruitment-finance-report-smoke-test: PASS — contagens, valores aprovados/quitados, repasse parcial, pendências, cancelamentos e paginação verificados.');

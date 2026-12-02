// Ndola Land Management System — Finance department: shared by its pages.
// Finance checks the bank transaction IDs that Legal enters for both fees.

const FINANCE_NAV = [
  { view:'finance', label:'Dashboard', icon:'dash', href:'financeDashboard.html', badge: () => awaitingPayments().length },
  { view:'settings', label:'Settings', icon:'settings', href:'financeSettings.html' }
];

const FEE_TYPES = {
  appFee: { label:'Application fee',        checkStage:'fee_check',    next:'interview', rejected:'fee_rejected' },
  notice: { label:'Demand notice payment',  checkStage:'notice_check', next:'ready',     rejected:'notice_rejected' }
};

// Every payment (one per fee per application) that has a transaction ID
function allPayments(){
  const out = [];
  state.applications.forEach(a => {
    Object.keys(FEE_TYPES).forEach(field => {
      const f = a[field];
      if(f && f.txId) out.push({ app:a, field, ...f });
    });
  });
  return out;
}
const awaitingPayments = () => allPayments().filter(p => p.status === 'pending' && p.app.stage === FEE_TYPES[p.field].checkStage)
  .sort((a,b) => new Date(a.enteredAt) - new Date(b.enteredAt));

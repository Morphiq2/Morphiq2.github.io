// Ndola Land Management System — Finance department: Dashboard page.

const checkedPayments = () => allPayments().filter(p => p.status === 'verified' || p.status === 'rejected')
  .sort((a,b) => new Date(b.checkedAt) - new Date(a.checkedAt));

function paymentsTableHtml(list, withActions){
  if(list.length === 0) return `<div class="empty-note">${withActions ? 'No transaction IDs waiting to be checked.' : 'Nothing checked yet.'}</div>`;
  return `
    <div class="table-wrap"><table>
      <thead><tr><th>Fee</th><th>Form no.</th><th>Applicant</th><th>Plot</th><th>Amount</th><th>Transaction ID</th><th>${withActions ? 'Entered' : 'Result'}</th>${withActions ? '<th></th>' : ''}</tr></thead>
      <tbody>
        ${list.map(p => `
          <tr>
            <td style="font-weight:500;">${FEE_TYPES[p.field].label}${p.field === 'notice' ? `<div class="muted-sm">${esc(p.number)}</div>` : ''}</td>
            <td><span class="code" style="cursor:pointer;" onclick="openApplication('${p.app.id}')">${esc(p.app.serialNumber)}</span></td>
            <td>${esc(applicantName(p.app))}<div class="muted-sm">${esc(p.app.applicant && p.app.applicant.nrc)}</div></td>
            <td><span class="code">${esc(p.app.plotNumber)}</span></td>
            <td>${fmtK(p.amount)}</td>
            <td class="txid">${esc(p.txId)}</td>
            ${withActions
              ? `<td><div>${fmtDay(p.enteredAt)}</div><div class="muted-sm">by ${esc(p.enteredBy)}</div></td>
                 <td><div style="display:flex; gap:6px;">
                   <button class="btn btn-approve btn-sm" onclick="checkPayment('${p.app.id}','${p.field}','verified')">Verify</button>
                   <button class="btn btn-reject btn-sm" onclick="checkPayment('${p.app.id}','${p.field}','rejected')">Reject</button>
                 </div></td>`
              : `<td><span class="pill ${p.status === 'verified' ? 'available' : 'rejected'}">${p.status === 'verified' ? 'Verified' : 'Rejected'}</span>
                 <div class="muted-sm">${fmtDay(p.checkedAt)} · ${esc(p.checkedBy)}${p.reason ? ` · ${esc(p.reason)}` : ''}</div></td>`}
          </tr>`).join('')}
      </tbody>
    </table></div>`;
}

function renderFinance(){
  const checked = checkedPayments();
  const verified = checked.filter(p => p.status === 'verified');
  shell(`
    ${topbar('Finance Dashboard', 'Check each bank transaction ID against the bank statement.')}
    <div class="stats-row">
      ${statCard(awaitingPayments().length, 'Waiting to be checked', 'pending')}
      ${statCard(verified.length, 'Verified', 'available')}
      ${statCard(checked.length - verified.length, 'Rejected', 'rejected')}
      ${statCard(fmtK(verified.reduce((s,p) => s + Number(p.amount || 0), 0)), 'Total verified')}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Transaction IDs to check</h2><span class="hint">Oldest first</span></div>
      ${paymentsTableHtml(awaitingPayments(), true)}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Checked</h2></div>
      ${paymentsTableHtml(checked, false)}
    </div>
  `);
}

function checkPayment(appId, field, result){
  const a = state.applications.find(x => x.id === appId);
  const t = FEE_TYPES[field];
  const fee = a[field];
  let reason = '';
  if(result === 'verified'){
    if(!confirm(`Verify ${t.label.toLowerCase()} of ${fmtK(fee.amount)} for ${applicantName(a)}?\nTransaction ID: ${fee.txId}`)) return;
  } else {
    reason = prompt(`Reason for rejecting transaction ID ${fee.txId}:`, 'Not found on bank statement');
    if(reason === null) return;
    reason = reason.trim();
  }
  withBusy(async () => {
    const now = new Date().toISOString();
    const ref = db.collection('applications').doc(appId);
    await db.runTransaction(async tx => {
      const s = await tx.get(ref);
      const d = s.data();
      if(!s.exists || d.stage !== t.checkStage) throw new Error('This payment has already been checked.');
      tx.update(ref, {
        [field]: { ...d[field], status: result, checkedAt: now, checkedBy: currentUser.username, reason: reason || null },
        stage: result === 'verified' ? t.next : t.rejected,
        updatedAt: now
      });
    });
    await log(`${t.label} ${result}`, `${a.serialNumber} · ${applicantName(a)} · ${fee.txId} · ${fmtK(fee.amount)}${reason ? ' · ' + reason : ''}`);
    closeModal();
  });
}

// Details of one application (view only, plus Verify/Reject when it is waiting on Finance)
function openApplication(id){
  const a = state.applications.find(x => x.id === id);
  if(!a){ closeModal(); return; }
  const field = Object.keys(FEE_TYPES).find(f => FEE_TYPES[f].checkStage === a.stage);
  const actions = field ? `
    <div class="action-box">
      <h3>Check ${FEE_TYPES[field].label.toLowerCase()}</h3>
      <div class="fee-line"><span>Amount</span><strong>${fmtK(a[field].amount)}</strong></div>
      <div class="fee-line"><span>Transaction ID</span><strong class="txid">${esc(a[field].txId)}</strong></div>
      <div class="btn-row">
        <button class="btn btn-approve" onclick="checkPayment('${a.id}','${field}','verified')">Verify</button>
        <button class="btn btn-reject" onclick="checkPayment('${a.id}','${field}','rejected')">Reject</button>
      </div>
    </div>` : '';
  openModal(applicationDetailsHtml(a) + actions, true);
  modalRefresher = () => openApplication(id);
}

// Sidebar links
initPage({ role:'finance', page:'finance', nav:FINANCE_NAV, render:renderFinance });

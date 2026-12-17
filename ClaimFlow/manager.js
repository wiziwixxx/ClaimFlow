// =====================================================================
// فایل manager.js — پیشخوان مدیر (manager-home.html)
// ---------------------------------------------------------------------
// فهرست پرونده‌هایی که مدارکشان فرستاده شده را از سرور می‌گیرد
// و در یک جدول نشان می‌دهد. با دکمه «بررسی» صفحه review.html باز می‌شود.
// =====================================================================


// متن فارسی وضعیت هر پرونده
const CASE_STATUS_FA = {
  wait: 'منتظر بررسی',
  ok: 'تأیید شد',
  no: 'نیاز به اصلاح',
  none: 'ناقص',
  draft: 'در حال اصلاح'
};


async function loadManagerPage() {
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  let answer;
  try {
    answer = await sendToServer('/api/manager/cases');
  } catch (error) {
    showPageError(error.message);
    return;
  }

  // سه کارت آمار بالای صفحه
  document.getElementById('statWait').textContent = toPersianDigits(answer.stats.wait);
  document.getElementById('statDone').textContent = toPersianDigits(answer.stats.done);
  document.getElementById('statAll').textContent = toPersianDigits(answer.stats.all);

  showCasesTable(answer.cases);
}


function showCasesTable(cases) {
  const tableBody = document.getElementById('caseRows');
  tableBody.textContent = '';

  // اگر هنوز پرونده‌ای نیامده
  if (cases.length === 0) {
    const row = makeElement('tr');
    const cell = makeElement('td', 'empty', 'هنوز پرونده‌ای با مدارک ارسال‌شده نیست.');
    cell.colSpan = 6;   // این خانه کل عرض جدول را بگیرد
    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  // برای هر پرونده یک ردیف
  for (const item of cases) {
    const row = makeElement('tr');
    row.appendChild(makeElement('td', 'ltr', item.tracking));
    row.appendChild(makeElement('td', '', item.owner.name));
    row.appendChild(makeElement('td', 'ltr', item.owner.mobile));
    row.appendChild(makeElement('td', '', toPersianDate(item.lastUpload)));

    const statusCell = makeElement('td');
    statusCell.appendChild(makeElement('span', 'badge ' + item.status, CASE_STATUS_FA[item.status]));
    row.appendChild(statusCell);

    // دکمه: اگر منتظر بررسی است «بررسی»، وگرنه «مشاهده»
    const buttonCell = makeElement('td');
    const link = makeElement('a');
    if (item.status === 'wait') {
      link.className = 'btn small';
      link.textContent = 'بررسی';
    } else {
      link.className = 'btn small ghost';
      link.textContent = 'مشاهده';
    }
    link.href = 'review.html?id=' + item.id;   // شماره پرونده در آدرس صفحه
    buttonCell.appendChild(link);
    row.appendChild(buttonCell);

    tableBody.appendChild(row);
  }
}


loadManagerPage();

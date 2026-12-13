// =====================================================================
// فایل insured.js — پیشخوان بیمه‌گذار (insured-home.html)
// ---------------------------------------------------------------------
// پرونده کاربر را از سرور می‌گیرد و نشان می‌دهد:
//   اطلاعات پرونده، نوار مراحل، و جدول شش مدرک با وضعیت هر کدام.
// اگر مدرکی رد شده باشد، دلیل ردش در جدول می‌آید.
// =====================================================================


async function loadInsuredPage() {
  // اول ببینیم چه کسی وارد شده (فایل common.js)
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  // گرفتن پرونده از سرور
  let caseData;
  try {
    const answer = await sendToServer('/api/my-case');
    caseData = answer.case;
  } catch (error) {
    showPageError(error.message);
    return;
  }

  showCaseInfo(caseData);
  showSteps(caseData.status);
  showDocumentsTable(caseData.documents);
  showUploadButton(caseData);
}


// اطلاعات بالای صفحه: کد رهگیری، تاریخ، خودرو، وضعیت
function showCaseInfo(caseData) {
  document.getElementById('tracking').textContent = caseData.tracking;
  document.getElementById('created').textContent = toPersianDate(caseData.createdAt);
  document.getElementById('car').textContent = caseData.car;

  const statusBadge = document.getElementById('caseStatus');
  statusBadge.className = 'badge ' + caseData.status;   // رنگ برچسب از روی وضعیت
  statusBadge.textContent = caseData.statusLabel;

  // جمله زیر عنوان
  const subtitle = document.getElementById('pageSub');
  if (caseData.status === 'ok') {
    subtitle.textContent = 'همه مدارک شما تأیید شد. پرونده برای پرداخت خسارت آماده است.';
  } else if (caseData.status === 'wait') {
    subtitle.textContent = 'مدارک شما رسیده و منتظر بررسی مدیر است. نتیجه همین‌جا نشان داده می‌شود.';
  } else if (caseData.status === 'no') {
    subtitle.textContent = 'بعضی مدارک رد شده‌اند. دلیل هر کدام در جدول آمده است؛ آن‌ها را دوباره بارگذاری کنید.';
  }
}


// نوار مراحل: اعلام خسارت ← بارگذاری مدارک ← بررسی مدیر ← اعلام نتیجه
// مرحله‌های تمام‌شده تیک می‌خورند و مرحله فعلی آبی می‌شود.
function showSteps(status) {
  // شماره مرحله فعلی (از صفر شروع می‌شود)
  let currentStep = 1;                 // بارگذاری مدارک
  if (status === 'wait') {
    currentStep = 2;                   // بررسی مدیر
  }
  if (status === 'ok') {
    currentStep = 4;                   // همه مراحل تمام شده
  }

  const steps = document.querySelectorAll('.steps li');
  for (let i = 0; i < steps.length; i++) {
    if (i < currentStep) {
      steps[i].className = 'step-done';
    } else if (i === currentStep) {
      steps[i].className = 'step-now';
    } else {
      steps[i].className = '';
    }
  }
}


// جدول مدارک: برای هر مدرک یک ردیف می‌سازیم
function showDocumentsTable(documents) {
  const tableBody = document.getElementById('docRows');
  tableBody.textContent = '';   // ردیف «در حال بارگذاری...» پاک شود

  for (let i = 0; i < documents.length; i++) {
    const doc = documents[i];
    const row = makeElement('tr');

    // ستون ۱: شماره ردیف
    row.appendChild(makeElement('td', '', toPersianDigits(i + 1)));

    // ستون ۲: آیکن و نام مدرک
    const nameCell = makeElement('td');
    const nameBox = makeElement('span', 'doc-name');
    nameBox.appendChild(makeElement('span', 'doc-ico', DOCUMENT_ICON[doc.type]));
    nameBox.appendChild(document.createTextNode(doc.title));
    nameCell.appendChild(nameBox);
    row.appendChild(nameCell);

    // ستون ۳: وضعیت (برچسب رنگی)
    const statusCell = makeElement('td');
    statusCell.appendChild(makeElement('span', 'badge ' + doc.status, DOCUMENT_STATUS_FA[doc.status]));
    row.appendChild(statusCell);

    // ستون ۴: توضیح — دلیل رد، یا لینک دیدن فایل، یا خط تیره
    const noteCell = makeElement('td');
    if (doc.status === 'no') {
      noteCell.className = 'reason';
      noteCell.textContent = doc.reason;
    } else if (doc.url) {
      const link = makeElement('a', 'file-link', 'دیدن فایل');
      link.href = doc.url;
      link.target = '_blank';   // در تب جدید باز شود
      link.rel = 'noopener';
      noteCell.appendChild(link);
    } else {
      noteCell.textContent = '—';
    }
    row.appendChild(noteCell);

    tableBody.appendChild(row);
  }
}


// دکمه «بارگذاری مدارک» فقط وقتی نشان داده می‌شود که مدرکی برای فرستادن مانده باشد
function showUploadButton(caseData) {
  let somethingToUpload = false;
  let somethingRejected = false;

  for (const doc of caseData.documents) {
    if (doc.status === 'none' || doc.status === 'no') {
      somethingToUpload = true;
    }
    if (doc.status === 'no') {
      somethingRejected = true;
    }
  }

  const button = document.getElementById('uploadAction');
  if (somethingToUpload) {
    button.hidden = false;
    if (somethingRejected) {
      button.textContent = 'بارگذاری دوباره مدارک ردشده ←';
    } else {
      button.textContent = 'بارگذاری مدارک ←';
    }
  }
}


// شروع کار صفحه
loadInsuredPage();

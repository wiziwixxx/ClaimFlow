// =====================================================================
// فایل insured.js — پیشخوان بیمه‌گذار (insured-home.html)
// ---------------------------------------------------------------------
// پرونده کاربر را از سرور می‌گیرد و نشان می‌دهد:
//   اطلاعات پرونده، نوار مراحل، و جدول هشت مدرک با وضعیت هر کدام.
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
  } else if (caseData.status === 'draft') {
    subtitle.textContent = 'بارگذاری مدارک را شروع کرده‌اید. ادامه دهید و در آخر «ارسال برای بررسی» را بزنید.';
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
    const shownStatus = doc.draft ? 'draft' : doc.status;   // بارگذاری‌شده ولی هنوز ارسال‌نشده
    statusCell.appendChild(makeElement('span', 'badge ' + shownStatus, DOCUMENT_STATUS_FA[shownStatus]));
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
      noteCell.className = 'note-empty';   // روی موبایل این خانه خالی پنهان می‌شود
    }
    row.appendChild(noteCell);

    tableBody.appendChild(row);
  }

  showDocumentsCount(documents);
}


// شمارنده بالای جدول و جمله پایین جدول
// مثلاً: «۲ از ۸ مدرک تأیید شده» یا «۸ از ۸ مدرک فرستاده شده»
function showDocumentsCount(documents) {
  let sent = 0;        // مدرک‌هایی که فرستاده شده‌اند (هر وضعیتی جز «بارگذاری نشده»)
  let approved = 0;    // مدرک‌هایی که مدیر تأیید کرده
  let rejected = 0;    // مدرک‌هایی که مدیر رد کرده

  for (const doc of documents) {
    if (doc.status !== 'none') sent++;
    if (doc.status === 'ok') approved++;
    if (doc.status === 'no') rejected++;
  }

  const total = toPersianDigits(documents.length);
  const pill = document.getElementById('docCount');
  const hint = document.getElementById('docHint');

  if (approved > 0) {
    pill.textContent = toPersianDigits(approved) + ' از ' + total + ' مدرک تأیید شده';
    pill.className = 'count-pill ok';
  } else {
    pill.textContent = toPersianDigits(sent) + ' از ' + total + ' مدرک فرستاده شده';
    pill.className = 'count-pill';
  }
  pill.hidden = false;

  if (rejected > 0) {
    hint.textContent = 'دلیل رد هر مدرک در جدول آمده است. فقط همان مدرک‌ها را دوباره بفرستید.';
  } else if (sent < documents.length) {
    hint.textContent = 'برای تکمیل پرونده، همه مدارک بالا را بارگذاری کنید.';
  } else if (approved === documents.length) {
    hint.textContent = 'همه مدارک تأیید شده است.';
  } else {
    hint.textContent = 'همه مدارک فرستاده شده و منتظر بررسی مدیر است.';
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
    if (caseData.status === 'draft') {
      button.textContent = 'ادامه بارگذاری مدارک ←';
    } else if (somethingRejected) {
      button.textContent = 'بارگذاری دوباره مدارک ردشده ←';
    } else {
      button.textContent = 'بارگذاری مدارک ←';
    }
  }
}


// شروع کار صفحه
loadInsuredPage();

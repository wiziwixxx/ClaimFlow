// =====================================================================
// فایل insured.js — پیشخوان بیمه‌گذار (insured-home.html)
// ---------------------------------------------------------------------
// پرونده کاربر را از سرور می‌گیرد و نشان می‌دهد. همه تصمیم‌ها در سرور گرفته می‌شود
// (بخش view در جواب /api/my-case):
//   view.stage      کدام مرحله نوار مراحل الان است
//   view.message    جمله زیر عنوان
//   view.action     دکمه اصلی (متن و آدرس)، یا null
//   view.countText  شمارنده بالای جدول، و view.hint جمله پایین جدول
// این فایل فقط همان‌ها را در صفحه می‌گذارد.
// =====================================================================


async function loadInsuredPage() {
  // اول ببینیم چه کسی وارد شده (فایل common.js)
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  // گرفتن پرونده از سرور
  let answer;
  let caseData;
  try {
    answer = await sendToServer('/api/my-case');
    caseData = answer.case;
  } catch (error) {
    showPageError(error.message);
    return;
  }

  showCaseInfo(caseData);
  showSteps(caseData.view);
  showDocumentsTable(caseData.documents);
  showProfile(answer.profile);
  showNotifications(answer.notifications);
}


// کارت «مشخصات من و بیمه‌نامه»: متن‌ها آماده از سرور می‌آید
function showProfile(profile) {
  document.getElementById('profileName').textContent = profile.name;
  document.getElementById('profileNationalId').textContent = profile.nationalId;
  document.getElementById('profileMobile').textContent = profile.mobile;
  document.getElementById('profileStatus').textContent = profile.accountStatus;
  document.getElementById('profilePolicy').textContent = profile.policyNumber;
  document.getElementById('profileInsurance').textContent = profile.insuranceType;
  document.getElementById('profileSince').textContent = profile.memberSince;
}


// اعلان‌ها: تازه‌ترین اول؛ رنگ هر اعلان از kind می‌آید (info، ok، no)
function showNotifications(notifications) {
  const list = document.getElementById('notices');
  list.textContent = '';
  for (const notice of notifications) {
    const item = makeElement('li', 'notice ' + notice.kind);
    item.appendChild(makeElement('p', '', notice.text));
    item.appendChild(makeElement('time', '', notice.timeText));
    list.appendChild(item);
  }
}


// اطلاعات پرونده و حادثه
function showCaseInfo(caseData) {
  document.getElementById('pageSub').textContent = caseData.view.message;
  document.getElementById('tracking').textContent = caseData.tracking;
  document.getElementById('car').textContent = caseData.car;

  const statusBadge = document.getElementById('caseStatus');
  statusBadge.className = 'badge ' + caseData.status;   // رنگ برچسب از روی وضعیت
  statusBadge.textContent = caseData.statusLabel;

  // اطلاعات اعلام خسارت (اگر اعلام شده باشد)
  if (caseData.claim) {
    document.getElementById('plate').textContent = caseData.claim.plate;
    document.getElementById('car').textContent = caseData.claim.car;
    document.getElementById('carKind').textContent =
      [caseData.claim.carType, caseData.claim.carColor].filter(Boolean).join('، ') || '—';
    document.getElementById('accidentDate').textContent = caseData.claim.accidentDate;

    const story = document.getElementById('claimStory');
    story.textContent = '';
    story.appendChild(makeElement('b', '', 'محل و شرح حادثه'));
    story.appendChild(document.createTextNode(caseData.claim.place + ' — ' + caseData.claim.story));
    story.hidden = false;

    // تا پیش از فرستادن مدارک، اطلاعات خسارت قابل اصلاح است
    document.getElementById('editClaim').hidden = !caseData.claimEditable;
  }
}


// نوار مراحل: مرحله‌های قبل از view.stage تیک می‌خورند و خود view.stage آبی می‌شود
function showSteps(view) {
  const steps = document.querySelectorAll('.steps li');
  for (let i = 0; i < steps.length; i++) {
    if (i < view.stage) {
      steps[i].className = 'step-done';
    } else if (i === view.stage) {
      steps[i].className = 'step-now';
    } else {
      steps[i].className = '';
    }
  }

  // دکمه اصلی صفحه
  const button = document.getElementById('mainAction');
  if (view.action) {
    button.textContent = view.action.text;
    button.href = view.action.href;
    button.hidden = false;
  }

  // شمارنده بالای جدول و جمله پایین جدول
  const pill = document.getElementById('docCount');
  pill.textContent = view.countText;
  pill.className = view.countOk ? 'count-pill ok' : 'count-pill';
  pill.hidden = false;
  document.getElementById('docHint').textContent = view.hint;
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
}


// شروع کار صفحه
loadInsuredPage();

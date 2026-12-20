// =====================================================================
// فایل review.js — صفحه بررسی مدارک یک پرونده توسط مدیر (review.html)
// ---------------------------------------------------------------------
// شماره پرونده در آدرس صفحه است، مثلاً review.html?id=2
// برای هر مدرک: عکس یا PDF نشان داده می‌شود و مدیر «تأیید» یا «رد» را می‌زند.
// اگر رد کرد، باید دلیل بنویسد. در آخر با دکمه «ثبت نتیجه» همه برای سرور فرستاده می‌شود.
// =====================================================================


// شماره پرونده را از آدرس صفحه می‌خوانیم (بخش بعد از ?id=)
const caseId = new URLSearchParams(window.location.search).get('id');

const reviewForm = document.getElementById('reviewForm');
const documentsList = document.getElementById('reviewList');
const errorBox = document.getElementById('reviewError');
const saveButton = document.getElementById('reviewSubmit');
const doneMessage = document.getElementById('reviewDone');


async function loadReviewPage() {
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  if (!caseId) {
    showPageError('پرونده مشخص نشده است.');
    return;
  }

  try {
    const answer = await sendToServer('/api/manager/cases/' + encodeURIComponent(caseId));
    showCase(answer.case);
  } catch (error) {
    showPageError(error.message);
  }
}


// نمایش اطلاعات پرونده و کارت هر مدرک
function showCase(caseData) {
  document.getElementById('tracking').textContent = caseData.tracking;
  document.getElementById('owner').textContent = caseData.owner.name;
  document.getElementById('mobile').textContent = caseData.owner.mobile;
  document.getElementById('policyNumber').textContent = caseData.owner.policyNumber;
  document.getElementById('sent').textContent = toPersianDate(caseData.lastUpload);

  // اطلاعات حادثه (از فرم اعلام خسارت بیمه‌گذار)
  if (caseData.claim) {
    document.getElementById('car').textContent = caseData.claim.carText;   // نام، نوع و رنگ خودرو
    document.getElementById('plate').textContent = caseData.claim.plate;
    document.getElementById('accidentDate').textContent = caseData.claim.accidentDate;
    document.getElementById('place').textContent = caseData.claim.place;
    const story = document.getElementById('claimStory');
    story.appendChild(makeElement('b', '', 'شرح حادثه'));
    story.appendChild(document.createTextNode(caseData.claim.story));
  }

  const statusBadge = document.getElementById('caseStatus');
  statusBadge.className = 'badge ' + caseData.status;
  statusBadge.textContent = caseData.statusLabel;

  documentsList.textContent = '';
  let waitingCount = 0;   // چند مدرک منتظر تصمیم مدیر است

  for (const doc of caseData.documents) {
    documentsList.appendChild(makeDocumentCard(doc));
    if (doc.status === 'wait') {
      waitingCount++;
    }
  }

  // اگر مدرکی منتظر بررسی نیست، دکمه ثبت لازم نیست
  saveButton.hidden = (waitingCount === 0);
  doneMessage.hidden = (waitingCount !== 0);
}


// ساخت کارت یک مدرک
function makeDocumentCard(doc) {
  const card = makeElement('div', 'review-box');

  // سمت راست: پیش‌نمایش فایل (با کلیک در تب جدید باز می‌شود)
  const preview = makeElement('a', 'review-view');
  if (doc.url) {
    preview.href = doc.url;
    preview.target = '_blank';
    preview.rel = 'noopener';
    if (doc.mime === 'application/pdf') {
      preview.appendChild(makeElement('span', 'pdf', '📄 PDF'));
    } else {
      const image = makeElement('img');
      image.src = doc.url;
      image.alt = doc.title;
      preview.appendChild(image);
    }
  } else {
    preview.appendChild(makeElement('span', 'pdf', DOCUMENT_ICON[doc.type]));
  }
  card.appendChild(preview);

  // سمت چپ: نام، وضعیت و دکمه‌های تصمیم
  const info = makeElement('div', 'review-info');
  const title = makeElement('h3', '', doc.title + ' ');
  title.appendChild(makeElement('span', 'badge ' + doc.status, DOCUMENT_STATUS_FA[doc.status]));
  info.appendChild(title);

  if (doc.fileName) {
    info.appendChild(makeElement('p', 'muted ltr', doc.fileName));
  }
  if (doc.draft) {
    info.appendChild(makeElement('p', 'muted', 'بیمه‌گذار فایل تازه‌ای گذاشته ولی هنوز برای بررسی نفرستاده است.'));
  }

  if (doc.status === 'wait') {
    // این مدرک منتظر تصمیم است: دکمه‌های تأیید و رد و کادر دلیل
    card.dataset.docId = doc.id;
    addDecisionButtons(card, info, doc.id);
  } else if (doc.status === 'no') {
    info.appendChild(makeElement('p', 'reason', 'دلیل رد: ' + doc.reason));
  }

  card.appendChild(info);
  return card;
}


// دو گزینه «تأیید» و «رد» و کادر نوشتن دلیل
function addDecisionButtons(card, info, docId) {
  const choices = makeElement('div', 'decide');
  const okOption = makeRadio('ok', 'تأیید', docId);
  const noOption = makeRadio('no', 'رد', docId);
  choices.appendChild(okOption);
  choices.appendChild(noOption);
  info.appendChild(choices);

  const reasonBox = makeElement('textarea', 'reason-input');
  reasonBox.placeholder = 'دلیل رد (مثلاً: عکس تار است و شماره پلاک خوانده نمی‌شود)';
  reasonBox.maxLength = 300;
  reasonBox.hidden = true;   // اول پنهان است؛ با زدن «رد» نشان داده می‌شود
  info.appendChild(reasonBox);

  // وقتی مدیر یکی را انتخاب کند
  choices.addEventListener('change', function () {
    const chosen = choices.querySelector('input:checked').value;   // 'ok' یا 'no'
    card.dataset.decision = chosen;     // رنگ دور کارت از روی همین عوض می‌شود (CSS)
    card.classList.remove('missing');
    if (chosen === 'no') {
      reasonBox.hidden = false;
      reasonBox.focus();
    } else {
      reasonBox.hidden = true;
    }
  });
}


// یک گزینه رادیویی با برچسب
function makeRadio(value, text, docId) {
  const label = makeElement('label', value);
  const radio = makeElement('input');
  radio.type = 'radio';
  radio.name = 'decision-' + docId;   // گزینه‌های یک مدرک هم‌نام‌اند تا فقط یکی انتخاب شود
  radio.value = value;
  label.appendChild(radio);
  label.appendChild(document.createTextNode(' ' + text));
  return label;
}


// وقتی «ثبت نتیجه بررسی» زده شود
reviewForm.addEventListener('submit', async function (event) {
  event.preventDefault();
  errorBox.classList.remove('show');

  const cards = documentsList.querySelectorAll('.review-box[data-doc-id]');
  const decisions = {};      // تصمیم هر مدرک: { شماره مدرک: { status, reason } }
  let firstProblem = null;   // اولین کارتی که کامل نشده

  for (const card of cards) {
    const decision = card.dataset.decision;   // 'ok' یا 'no' یا خالی
    const reason = card.querySelector('.reason-input').value.trim();

    // کارت کامل نیست اگر: تصمیمی گرفته نشده، یا رد شده ولی دلیل ندارد
    const incomplete = !decision || (decision === 'no' && reason.length < 3);
    if (incomplete) {
      card.classList.add('missing');   // قرمز شود
      if (!firstProblem) {
        firstProblem = card;
      }
    } else {
      decisions[card.dataset.docId] = { status: decision, reason: reason };
    }
  }

  if (firstProblem) {
    errorBox.textContent = 'برای همه مدارک «تأیید» یا «رد» را بزنید و برای هر مدرک ردشده دلیل بنویسید.';
    errorBox.classList.add('show');
    firstProblem.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // فرستادن تصمیم‌ها به سرور
  saveButton.disabled = true;
  try {
    const answer = await sendToServer('/api/manager/cases/' + encodeURIComponent(caseId) + '/review', {
      decisions: decisions
    });
    showCase(answer.case);   // صفحه با وضعیت تازه دوباره ساخته شود
    doneMessage.textContent = 'نتیجه ثبت شد و بیمه‌گذار آن را در پیشخوان خودش می‌بیند.';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.add('show');
  }
  saveButton.disabled = false;
});


loadReviewPage();

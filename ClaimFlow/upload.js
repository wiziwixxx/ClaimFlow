// =====================================================================
// فایل upload.js — بارگذاری مرحله‌به‌مرحله مدارک (upload.html)
// ---------------------------------------------------------------------
// هر مدرک یک مرحله است:
//   ۱) اول یک عکس نمونه و چند نکته نشان داده می‌شود
//   ۲) کاربر «متوجه شدم» را می‌زند و عکس یا فایل خودش را انتخاب می‌کند
//   ۳) عکس روی همین دستگاه کوچک می‌شود و همان لحظه، تنها، برای سرور فرستاده می‌شود
//      (نوار پیشرفت درصد فرستادن را نشان می‌دهد)
// بعد از آخرین مدرک، خلاصه همه نشان داده می‌شود و با «ارسال برای بررسی»
// پرونده برای مدیر فرستاده می‌شود. اگر کاربر وسط کار برود، مدارک بارگذاری‌شده می‌مانند.
// =====================================================================


const stepsBar = document.getElementById('wizardSteps');
const stepCard = document.getElementById('wizardCard');
const errorBox = document.getElementById('uploadError');

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_SIZE = 10 * 1024 * 1024;   // ۱۰ مگابایت
const MAX_PHOTO_SIDE = 1800;         // عکس‌ها حداکثر ۱۸۰۰ پیکسل می‌شوند (برای خواندن مدرک کافی است)

// نکته‌های هر مدرک که کنار عکس نمونه نشان داده می‌شود
const DOCUMENT_TIPS = {
  nationalCard: ['روی کارت ملی، کامل و داخل کادر', 'شماره ملی و نام کاملاً خوانا باشد', 'بدون نور شدید و انعکاس روی کارت'],
  license: ['روی گواهینامه راننده‌ای که هنگام حادثه پشت فرمان بود', 'تاریخ اعتبار خوانا باشد', 'عکس صاف و از روبه‌رو گرفته شود'],
  carCard: ['پشت و روی کارت خودرو کنار هم در یک عکس', 'یا یک فایل PDF که هر دو طرف را دارد', 'شماره پلاک و شماره شاسی خوانا باشد'],
  policy: ['صفحه اول بیمه‌نامه بدنه', 'شماره بیمه‌نامه و مدت اعتبار دیده شود', 'اگر فایل PDF بیمه‌نامه را دارید، همان را بفرستید'],
  carFront: ['از روبه‌روی خودرو و در نور روز', 'پلاک کامل و خوانا باشد', 'کل جلوی خودرو در عکس باشد'],
  damage: ['از فاصله یک تا دو متری', 'کل محل آسیب داخل عکس باشد', 'اگر چند آسیب هست، عکسی که همه را نشان دهد'],
  sketch: ['کروکی کامل، بدون بریدگی لبه‌ها', 'محل تصادف و مسیر خودروها خوانا باشد', 'امضای طرفین دیده شود'],
  policeReport: ['همه صفحه‌های گزارش (اگر چند صفحه است، PDF بهتر است)', 'مشخصات طرفین خوانا باشد', 'مهر و امضای مأمور دیده شود']
};

let caseData = null;     // پرونده‌ای که از سرور گرفته شده
let wizardDocs = [];     // مدارکی که در این بارگذاری باید فرستاده شوند (به ترتیب)
let currentIndex = 0;    // مرحله فعلی؛ برابر wizardDocs.length یعنی «خلاصه و ارسال»
let sampleSeen = {};     // برای هر مدرک: کاربر «متوجه شدم» را زده؟
let busy = false;        // در حال فرستادن فایل


// ---------------------------------------------------------------------
// کمک‌ها
// ---------------------------------------------------------------------

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.add('show');
}

function hideError() {
  errorBox.classList.remove('show');
}

// مدرک بارگذاری‌شده‌ای که هنوز برای بررسی نرفته
function isUploaded(doc) {
  return doc.draft === true;
}

function sizeText(bytes) {
  if (bytes >= 1024 * 1024) {
    return toPersianDigits((bytes / 1024 / 1024).toFixed(1)) + ' مگابایت';
  }
  return toPersianDigits(Math.max(1, Math.round(bytes / 1024))) + ' کیلوبایت';
}


// ---------------------------------------------------------------------
// کوچک کردن عکس روی دستگاه کاربر، پیش از فرستادن
// عکس گوشی معمولاً ۳ تا ۸ مگابایت است؛ بعد از این کار حدود ۳۰۰ تا ۶۰۰ کیلوبایت می‌شود.
// PDF دست نمی‌خورد.
// ---------------------------------------------------------------------
async function shrinkPhoto(file) {
  if (file.type === 'application/pdf') {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';                 // برای PNG شفاف، پس‌زمینه سفید
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(function (resolve) {
      canvas.toBlob(resolve, 'image/jpeg', 0.82);
    });
    if (!blob || blob.size >= file.size) {
      return file;                              // کوچک‌تر نشد؛ همان فایل اصلی
    }
    const newName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], newName, { type: 'image/jpeg' });
  } catch (error) {
    return file;                                // مرورگر نتوانست باز کند؛ فایل اصلی فرستاده شود
  }
}


// ---------------------------------------------------------------------
// فرستادن یک فایل با نوار پیشرفت (XMLHttpRequest درصد فرستادن را می‌دهد)
// ---------------------------------------------------------------------
function sendOneFile(docType, file, onProgress) {
  return new Promise(function (resolve, reject) {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/my-case/documents/' + docType);
    request.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    request.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    request.timeout = 180000;   // سه دقیقه

    request.upload.onprogress = function (event) {
      if (event.lengthComputable) {
        onProgress(event.loaded / event.total);
      }
    };
    request.onload = function () {
      let answer = {};
      try {
        answer = JSON.parse(request.responseText);
      } catch (notJson) {
        answer = {};
      }
      if (request.status === 401) {
        window.location.replace('login.html');
        return;
      }
      if (request.status >= 200 && request.status < 300 && answer.ok !== false) {
        resolve(answer);
      } else {
        reject(new Error(answer.error || 'فرستادن فایل انجام نشد. دوباره امتحان کنید.'));
      }
    };
    request.onerror = function () {
      reject(new Error('اتصال اینترنت قطع شد. دوباره امتحان کنید؛ مدارک قبلی سر جایشان هستند.'));
    };
    request.ontimeout = function () {
      reject(new Error('فرستادن بیش از حد طول کشید. اینترنت را بررسی کنید و دوباره امتحان کنید.'));
    };
    request.send(file);
  });
}


// ---------------------------------------------------------------------
// نوار مرحله‌ها
// ---------------------------------------------------------------------
function drawStepsBar() {
  stepsBar.textContent = '';
  wizardDocs.forEach(function (doc, index) {
    const button = makeElement('button', 'wstep');
    button.type = 'button';
    if (isUploaded(doc)) button.classList.add('is-done');
    if (index === currentIndex) button.classList.add('now');
    if (doc.status === 'no' && !isUploaded(doc)) button.classList.add('rejected');
    button.title = doc.title;
    button.appendChild(makeElement('span', 'wstep-dot', isUploaded(doc) ? '✓' : toPersianDigits(index + 1)));
    button.appendChild(makeElement('span', 'wstep-name', doc.title));
    button.addEventListener('click', function () {
      if (!busy) goTo(index);
    });
    stepsBar.appendChild(button);
  });

  const finish = makeElement('button', 'wstep finish');
  finish.type = 'button';
  if (currentIndex === wizardDocs.length) finish.classList.add('now');
  finish.appendChild(makeElement('span', 'wstep-dot', '✉'));
  finish.appendChild(makeElement('span', 'wstep-name', 'ارسال'));
  finish.addEventListener('click', function () {
    if (!busy) goTo(wizardDocs.length);
  });
  stepsBar.appendChild(finish);

  const now = stepsBar.querySelector('.now');
  if (now) now.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

function goTo(index) {
  hideError();
  currentIndex = index;
  drawStepsBar();
  if (index >= wizardDocs.length) {
    drawSummary();
  } else {
    drawDocumentStep(wizardDocs[index]);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// اولین مدرکی که هنوز بارگذاری نشده؛ اگر همه شده‌اند، صفحه خلاصه
function firstUnfinished() {
  const index = wizardDocs.findIndex(function (doc) { return !isUploaded(doc); });
  return index === -1 ? wizardDocs.length : index;
}


// ---------------------------------------------------------------------
// یک مرحله (یک مدرک)
// ---------------------------------------------------------------------
async function loadSample(docType, holder) {
  try {
    const response = await fetch('assets/samples/' + docType + '.svg?v=2');
    holder.innerHTML = await response.text();   // فایل خود سایت است، نه ورودی کاربر
  } catch (error) {
    holder.textContent = DOCUMENT_ICON[docType] || '📄';
  }
}

function drawDocumentStep(doc) {
  stepCard.textContent = '';

  const head = makeElement('div', 'wizard-head');
  head.appendChild(makeElement('span', 'wizard-count',
    'مرحله ' + toPersianDigits(currentIndex + 1) + ' از ' + toPersianDigits(wizardDocs.length)));
  head.appendChild(makeElement('h2', '', (DOCUMENT_ICON[doc.type] || '') + ' ' + doc.title));
  stepCard.appendChild(head);

  if (doc.status === 'no') {
    stepCard.appendChild(makeElement('p', 'reason', 'این مدرک رد شده است. دلیل: ' + doc.reason));
  }

  const body = makeElement('div', 'wizard-body');
  stepCard.appendChild(body);

  // مرحله «نمونه»: اگر کاربر هنوز «متوجه شدم» را نزده و چیزی هم بارگذاری نکرده
  if (!sampleSeen[doc.type] && !isUploaded(doc)) {
    drawSamplePart(body, doc);
  } else {
    drawUploadPart(body, doc);
  }
}

function drawSamplePart(body, doc) {
  const sample = makeElement('div', 'sample-frame');
  loadSample(doc.type, sample);
  body.appendChild(sample);

  const side = makeElement('div', 'sample-side');
  side.appendChild(makeElement('h3', '', 'تصویر مدرک باید دارای ویژگی‌های زیر باشد:'));
  const list = makeElement('ul', 'tips');
  for (const tip of DOCUMENT_TIPS[doc.type] || []) {
    list.appendChild(makeElement('li', '', tip));
  }
  side.appendChild(list);

  const understood = makeElement('button', 'btn', 'متوجه شدم، تصویر مدرک را بارگذاری می‌کنم ←');
  understood.type = 'button';
  understood.addEventListener('click', function () {
    sampleSeen[doc.type] = true;
    drawDocumentStep(doc);
  });
  side.appendChild(understood);
  body.appendChild(side);
  body.classList.add('two-col');
}

function drawUploadPart(body, doc) {
  // دو ورودی پنهان: یکی دوربین گوشی، یکی انتخاب فایل
  const cameraInput = makeElement('input');
  cameraInput.type = 'file';
  cameraInput.accept = 'image/*';
  cameraInput.setAttribute('capture', 'environment');
  cameraInput.hidden = true;

  const fileInput = makeElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/jpeg,image/png,image/webp,application/pdf';
  fileInput.hidden = true;

  const preview = makeElement('div', 'upload-preview');
  const status = makeElement('div', 'upload-status');

  if (isUploaded(doc)) {
    showUploadedPreview(preview, doc);
    status.appendChild(makeElement('p', 'ok-line', '✓ «' + doc.title + '» بارگذاری شد.'));
  } else {
    preview.appendChild(makeElement('div', 'upload-empty', (DOCUMENT_ICON[doc.type] || '📄')));
    status.appendChild(makeElement('p', 'muted', 'از دوربین عکس بگیرید یا فایل را از گوشی یا کامپیوتر انتخاب کنید.'));
  }

  const pickers = makeElement('div', 'pickers');
  const cameraButton = makeElement('button', 'btn', '📷 گرفتن عکس');
  cameraButton.type = 'button';
  cameraButton.addEventListener('click', function () { cameraInput.click(); });
  const fileButton = makeElement('button', 'btn ghost', '📁 انتخاب فایل');
  fileButton.type = 'button';
  fileButton.addEventListener('click', function () { fileInput.click(); });
  if (isUploaded(doc)) {
    cameraButton.textContent = '📷 عکس دوباره';
    fileButton.textContent = '📁 عوض کردن فایل';
  }
  pickers.append(cameraButton, fileButton);

  const sampleLink = makeElement('button', 'link-btn', 'دیدن دوباره عکس نمونه');
  sampleLink.type = 'button';
  sampleLink.addEventListener('click', function () {
    sampleSeen[doc.type] = false;
    if (isUploaded(doc)) {
      // برای مدرک بارگذاری‌شده، نمونه را در همین کارت نشان می‌دهیم
      const frame = makeElement('div', 'sample-frame small');
      loadSample(doc.type, frame);
      sampleLink.replaceWith(frame);
    } else {
      drawDocumentStep(doc);
    }
  });

  const side = makeElement('div', 'upload-side');
  side.append(status, pickers, sampleLink, cameraInput, fileInput);
  body.append(preview, side);
  body.classList.add('two-col');

  async function handleFile(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    hideError();

    const type = file.type || '';
    if (!ALLOWED_TYPES.includes(type) && !type.startsWith('image/')) {
      showError('این نوع فایل پذیرفته نمی‌شود؛ فقط عکس (JPG، PNG، WEBP) یا PDF.');
      return;
    }

    busy = true;
    cameraButton.disabled = true;
    fileButton.disabled = true;
    status.textContent = '';
    const line = makeElement('p', 'muted', 'در حال آماده کردن عکس...');
    const bar = makeElement('div', 'progress-bar');
    const fill = makeElement('i');
    bar.appendChild(fill);
    status.append(line, bar);

    // پیش‌نمایش فوری
    preview.textContent = '';
    if (type === 'application/pdf') {
      preview.appendChild(makeElement('div', 'upload-empty', '📄'));
    } else {
      const image = makeElement('img');
      image.alt = 'پیش‌نمایش ' + doc.title;
      image.src = URL.createObjectURL(file);
      preview.appendChild(image);
    }

    const small = await shrinkPhoto(file);
    if (!ALLOWED_TYPES.includes(small.type)) {
      busy = false;
      cameraButton.disabled = false;
      fileButton.disabled = false;
      status.textContent = '';
      showError('این عکس در مرورگر شما باز نشد. لطفاً عکس را با فرمت JPG بفرستید.');
      return;
    }
    if (small.size > MAX_SIZE) {
      busy = false;
      cameraButton.disabled = false;
      fileButton.disabled = false;
      status.textContent = '';
      showError('حجم فایل بیشتر از ۱۰ مگابایت است.');
      return;
    }

    const savedNote = small.size < file.size
      ? ' (از ' + sizeText(file.size) + ' به ' + sizeText(small.size) + ' کوچک شد)'
      : ' (' + sizeText(small.size) + ')';
    line.textContent = 'در حال فرستادن' + savedNote + '... ۰٪';

    try {
      const answer = await sendOneFile(doc.type, small, function (part) {
        const percent = Math.round(part * 100);
        fill.style.width = percent + '%';
        line.textContent = 'در حال فرستادن' + savedNote + '... ' + toPersianDigits(percent) + '٪';
      });
      updateCase(answer.case);
      busy = false;
      // مرحله بعدی؛ کمی مکث تا کاربر تیک سبز را ببیند
      const nextIndex = currentIndex + 1;
      drawStepsBar();
      drawDocumentStep(wizardDocs[currentIndex]);
      setTimeout(function () {
        if (!busy && currentIndex === nextIndex - 1) goTo(nextIndex);
      }, 900);
    } catch (error) {
      busy = false;
      cameraButton.disabled = false;
      fileButton.disabled = false;
      line.textContent = '';
      showError(error.message);
    }
  }

  cameraInput.addEventListener('change', function () { handleFile(cameraInput); });
  fileInput.addEventListener('change', function () { handleFile(fileInput); });

  // دکمه‌های قبلی / بعدی
  const nav = makeElement('div', 'wizard-nav');
  const back = makeElement('button', 'btn ghost', '→ قبلی');
  back.type = 'button';
  back.disabled = currentIndex === 0;
  back.addEventListener('click', function () { if (!busy) goTo(currentIndex - 1); });
  const next = makeElement('button', 'btn', currentIndex === wizardDocs.length - 1 ? 'مرور و ارسال ←' : 'مدرک بعدی ←');
  next.type = 'button';
  next.disabled = !isUploaded(doc);
  next.addEventListener('click', function () { if (!busy) goTo(currentIndex + 1); });
  nav.append(back, next);
  stepCard.appendChild(nav);
}

function showUploadedPreview(preview, doc) {
  preview.textContent = '';
  if (doc.mime === 'application/pdf') {
    const link = makeElement('a', 'upload-empty', '📄');
    link.href = doc.url;
    link.target = '_blank';
    link.rel = 'noopener';
    preview.appendChild(link);
  } else {
    const image = makeElement('img');
    image.alt = doc.title;
    image.src = doc.url + '?t=' + (doc.uploadedAt || '');
    preview.appendChild(image);
  }
  preview.appendChild(makeElement('span', 'upload-file ltr', doc.fileName || ''));
}


// ---------------------------------------------------------------------
// صفحه آخر: خلاصه و «ارسال برای بررسی»
// ---------------------------------------------------------------------
function drawSummary() {
  stepCard.textContent = '';
  const head = makeElement('div', 'wizard-head');
  head.appendChild(makeElement('span', 'wizard-count', 'مرحله آخر'));
  head.appendChild(makeElement('h2', '', 'مرور مدارک و ارسال برای بررسی'));
  stepCard.appendChild(head);

  const missing = wizardDocs.filter(function (doc) { return !isUploaded(doc); });
  const grid = makeElement('div', 'summary-grid');
  wizardDocs.forEach(function (doc, index) {
    const item = makeElement('button', 'summary-item' + (isUploaded(doc) ? ' is-done' : ' missing'));
    item.type = 'button';
    const thumb = makeElement('div', 'summary-thumb');
    if (isUploaded(doc) && doc.mime !== 'application/pdf') {
      const image = makeElement('img');
      image.alt = doc.title;
      image.src = doc.url + '?t=' + (doc.uploadedAt || '');
      thumb.appendChild(image);
    } else {
      thumb.textContent = isUploaded(doc) ? '📄' : (DOCUMENT_ICON[doc.type] || '📄');
    }
    item.appendChild(thumb);
    item.appendChild(makeElement('b', '', doc.title));
    item.appendChild(makeElement('span', '', isUploaded(doc) ? '✓ بارگذاری شد' : 'هنوز بارگذاری نشده'));
    item.addEventListener('click', function () { goTo(index); });
    grid.appendChild(item);
  });
  stepCard.appendChild(grid);

  const confirmLine = makeElement('label', 'check-line');
  const checkbox = makeElement('input');
  checkbox.type = 'checkbox';
  confirmLine.append(checkbox, makeElement('span', '', 'تأیید می‌کنم مدارک بارگذاری‌شده درست و مربوط به همین پرونده است.'));
  stepCard.appendChild(confirmLine);

  const nav = makeElement('div', 'wizard-nav');
  const back = makeElement('button', 'btn ghost', '→ قبلی');
  back.type = 'button';
  back.disabled = wizardDocs.length === 0;
  back.addEventListener('click', function () { goTo(wizardDocs.length - 1); });
  const send = makeElement('button', 'btn', 'ارسال برای بررسی');
  send.type = 'button';
  nav.append(back, send);
  stepCard.appendChild(nav);

  if (missing.length > 0) {
    stepCard.insertBefore(makeElement('p', 'reason',
      toPersianDigits(missing.length) + ' مدرک هنوز بارگذاری نشده است. روی هر کدام بزنید تا بارگذاری‌اش کنید.'), grid);
  }

  send.addEventListener('click', async function () {
    hideError();
    if (missing.length > 0) {
      showError('اول همه مدارک را بارگذاری کنید.');
      return;
    }
    if (!checkbox.checked) {
      showError('لطفاً تیک تأیید درستی مدارک را بزنید.');
      return;
    }
    send.disabled = true;
    send.textContent = 'در حال ارسال...';
    try {
      const answer = await sendToServer('/api/my-case/submit', {});
      window.location.href = 'upload-done.html?t=' + encodeURIComponent(answer.case.tracking);
    } catch (error) {
      send.disabled = false;
      send.textContent = 'ارسال برای بررسی';
      showError(error.message);
    }
  });
}


// ---------------------------------------------------------------------
// گرفتن پرونده از سرور و ساختن فهرست مرحله‌ها
// ---------------------------------------------------------------------
function updateCase(newCase) {
  caseData = newCase;
  const byType = {};
  for (const doc of newCase.documents) byType[doc.type] = doc;
  wizardDocs = wizardDocs.map(function (doc) { return byType[doc.type] || doc; });
}

async function loadUploadPage() {
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  try {
    const answer = await sendToServer('/api/my-case');
    caseData = answer.case;
  } catch (error) {
    showPageError(error.message);
    return;
  }

  // هنوز خسارت اعلام نشده: اول فرم اعلام خسارت
  if (!caseData.declared) {
    window.location.replace('claim.html');
    return;
  }

  document.getElementById('tracking').textContent = caseData.tracking;

  // فقط مدارکی که باید فرستاده شوند: بارگذاری نشده، رد شده، یا پیش‌نویس
  wizardDocs = caseData.documents.filter(function (doc) {
    return doc.status === 'none' || doc.status === 'no' || doc.draft;
  });

  if (wizardDocs.length === 0) {
    window.location.replace('insured-home.html');
    return;
  }

  goTo(firstUnfinished());
}

// اگر کاربر وسط فرستادن بخواهد صفحه را ببندد، هشدار بده
window.addEventListener('beforeunload', function (event) {
  if (busy) {
    event.preventDefault();
    event.returnValue = '';
  }
});

loadUploadPage();

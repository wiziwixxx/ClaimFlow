// =====================================================================
// فایل upload.js — صفحه بارگذاری مدارک (upload.html)
// ---------------------------------------------------------------------
// برای هر مدرک یک کادر هست. وقتی کاربر فایل انتخاب می‌کند:
//   - نوع و حجم فایل چک می‌شود (فقط JPG، PNG، WEBP یا PDF تا ۱۰ مگابایت)
//   - نام فایل و پیش‌نمایش عکس نشان داده می‌شود
//   - شمارنده «چند از چند مدرک» به‌روز می‌شود
// با زدن «ارسال مدارک» همه فایل‌ها با هم برای سرور فرستاده می‌شوند.
// اگر قبلاً مدارک فرستاده شده و فقط بعضی رد شده‌اند، فقط کادر همان‌ها نشان داده می‌شود.
// =====================================================================


const uploadForm = document.getElementById('uploadForm');
const countText = document.getElementById('uploadCount');
const totalText = document.getElementById('uploadTotal');
const progressBar = document.getElementById('uploadBar');
const errorBox = document.getElementById('uploadError');

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_SIZE = 10 * 1024 * 1024;   // ۱۰ مگابایت به بایت


// همه کادرهای بارگذاری که الان در صفحه هستند
function getUploadBoxes() {
  return document.querySelectorAll('.upload-box');
}


// به‌روز کردن شمارنده و نوار پیشرفت
function updateProgress() {
  const allBoxes = getUploadBoxes().length;
  const filledBoxes = document.querySelectorAll('.upload-box.filled').length;

  countText.textContent = toPersianDigits(filledBoxes);
  totalText.textContent = toPersianDigits(allBoxes);

  let percent = 0;
  if (allBoxes > 0) {
    percent = (filledBoxes / allBoxes) * 100;
  }
  progressBar.style.width = percent + '%';
}


// کار کردن هر کادر بارگذاری
function setUpBox(box) {
  const fileInput = box.querySelector('input[type="file"]');
  const fileNameText = box.querySelector('.file-name');
  const previewArea = box.querySelector('.thumb');
  const firstIcon = previewArea.innerHTML;   // آیکن اولیه، برای وقتی که فایل برداشته شود

  // کادر را به حالت اول (بدون فایل) برمی‌گرداند و پیام خطا را نشان می‌دهد
  function rejectFile(message) {
    fileInput.value = '';
    box.classList.remove('filled');
    box.classList.add('missing');     // قرمز
    fileNameText.textContent = message;
    previewArea.innerHTML = firstIcon;
    updateProgress();
  }

  // وقتی کاربر فایلی انتخاب کند
  fileInput.addEventListener('change', function () {
    const file = fileInput.files[0];
    box.classList.remove('missing');

    // کاربر پنجره انتخاب را بسته و فایلی برنداشته
    if (!file) {
      box.classList.remove('filled');
      fileNameText.textContent = 'فایلی انتخاب نشده';
      previewArea.innerHTML = firstIcon;
      updateProgress();
      return;
    }

    // چک نوع فایل
    if (!ALLOWED_TYPES.includes(file.type)) {
      rejectFile('این نوع فایل پذیرفته نمی‌شود؛ فقط JPG، PNG، WEBP یا PDF');
      return;
    }

    // چک حجم فایل
    if (file.size > MAX_SIZE) {
      rejectFile('حجم فایل بیشتر از ۱۰ مگابایت است');
      return;
    }

    // فایل درست است
    box.classList.add('filled');       // سبز
    fileNameText.textContent = file.name;

    // پیش‌نمایش: برای عکس خود عکس، برای PDF یک آیکن
    if (file.type === 'application/pdf') {
      previewArea.innerHTML = '📄';
    } else {
      const image = document.createElement('img');
      image.alt = 'پیش‌نمایش';
      image.src = URL.createObjectURL(file);   // یک آدرس موقت برای نشان دادن فایل انتخاب‌شده
      previewArea.innerHTML = '';
      previewArea.appendChild(image);
    }

    errorBox.classList.remove('show');
    updateProgress();
  });
}


// وقتی دکمه «ارسال مدارک» زده شود
uploadForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  // ۱) کادرهای خالی را پیدا و قرمز می‌کنیم
  const emptyBoxes = [];
  for (const box of getUploadBoxes()) {
    if (box.classList.contains('filled')) {
      box.classList.remove('missing');
    } else {
      box.classList.add('missing');
      emptyBoxes.push(box);
    }
  }

  if (emptyBoxes.length > 0) {
    errorBox.textContent = toPersianDigits(emptyBoxes.length) + ' مدرک هنوز بارگذاری نشده است. کادرهای قرمز را کامل کنید.';
    errorBox.classList.add('show');
    emptyBoxes[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // ۲) تیک «مدارک درست است» باید زده شده باشد
  const confirmCheckbox = uploadForm.querySelector('input[name="confirm"]');
  if (!confirmCheckbox.checked) {
    errorBox.textContent = 'لطفاً تیک تأیید درستی مدارک را بزنید.';
    errorBox.classList.add('show');
    return;
  }

  // ۳) همه فایل‌ها را در یک FormData می‌گذاریم. FormData بسته‌ای است برای فرستادن فایل.
  const filesPackage = new FormData();
  for (const box of getUploadBoxes()) {
    const fileInput = box.querySelector('input[type="file"]');
    filesPackage.append(fileInput.name, fileInput.files[0]);   // مثلاً ('nationalCard', فایل)
  }

  // ۴) فرستادن به سرور
  const sendButton = uploadForm.querySelector('button[type="submit"]');
  sendButton.disabled = true;
  sendButton.textContent = 'در حال ارسال...';
  errorBox.classList.remove('show');

  try {
    const answer = await sendToServer('/api/my-case/documents', filesPackage);
    // موفق بود؛ به صفحه «ارسال شد» با کد رهگیری می‌رویم
    window.location.href = 'upload-done.html?t=' + encodeURIComponent(answer.case.tracking);
  } catch (error) {
    sendButton.disabled = false;
    sendButton.textContent = 'ارسال مدارک';
    errorBox.textContent = error.message;
    errorBox.classList.add('show');
  }
});


// شروع صفحه: پرونده را می‌گیریم تا بدانیم کدام مدارک باید بارگذاری شوند
async function loadUploadPage() {
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  let caseData;
  try {
    const answer = await sendToServer('/api/my-case');
    caseData = answer.case;
  } catch (error) {
    showPageError(error.message);
    return;
  }

  document.getElementById('tracking').textContent = caseData.tracking;

  let somethingRejected = false;

  for (const doc of caseData.documents) {
    // کادر این مدرک در صفحه (input با name برابر نوع مدرک)
    const fileInput = document.querySelector('input[type="file"][name="' + doc.type + '"]');
    if (!fileInput) {
      continue;
    }
    const box = fileInput.closest('.upload-box');

    if (doc.status === 'none') {
      // هنوز فرستاده نشده؛ کادر بماند
    } else if (doc.status === 'no') {
      // رد شده؛ کادر بماند و دلیل رد زیرش نوشته شود
      somethingRejected = true;
      box.querySelector('.text').appendChild(makeElement('p', 'reason', 'رد شده: ' + doc.reason));
    } else {
      // منتظر بررسی یا تأییدشده؛ دوباره لازم نیست
      box.remove();
    }
  }

  // اگر هیچ مدرکی برای فرستادن نمانده، به پیشخوان برگرد
  if (getUploadBoxes().length === 0) {
    window.location.replace('insured-home.html');
    return;
  }

  if (somethingRejected) {
    document.getElementById('pageNote').textContent =
      'فقط مدارکی که رد شده‌اند را دوباره بارگذاری کنید. دلیل رد زیر نام هر مدرک آمده است.';
  }
  updateProgress();
}


// راه‌اندازی همه کادرها و شروع
for (const box of getUploadBoxes()) {
  setUpBox(box);
}
updateProgress();
loadUploadPage();

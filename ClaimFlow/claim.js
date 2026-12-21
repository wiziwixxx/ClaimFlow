// =====================================================================
// فایل claim.js — صفحه اعلام خسارت (claim.html)
// ---------------------------------------------------------------------
// کار این فایل ساده است:
//   ۱) فهرست‌های کشویی (روز، ماه، سال، حرف پلاک، نوع و رنگ خودرو) را با گزینه‌هایی که سرور می‌دهد پر می‌کند
//   ۲) اگر قبلاً خسارت اعلام شده، اطلاعاتش را در فرم می‌گذارد (برای اصلاح)
//   ۳) با زدن دکمه، فرم را برای سرور می‌فرستد و اگر خطا بود، پیام سرور را نشان می‌دهد
// همه چک‌ها (پلاک، تاریخ، طول متن‌ها) در سرور (app.py) انجام می‌شود.
// =====================================================================

const claimForm = document.getElementById('claimForm');
const claimError = document.getElementById('claimError');
const claimButton = document.getElementById('claimSubmit');

// گرفتن یک خانه فرم با شناسه‌اش
function field(id) {
  return document.getElementById(id);
}


// یک فهرست کشویی را با گزینه‌ها پر می‌کند. هر گزینه: { value, text }
function fillSelect(select, options, chosenValue) {
  select.textContent = '';
  for (const option of options) {
    const item = makeElement('option', '', option.text);
    item.value = option.value;
    select.appendChild(item);
  }
  select.value = String(chosenValue);
}


async function loadClaimPage() {
  const user = await getLoggedInUser();
  if (!user) {
    return;
  }

  // پرونده کاربر و گزینه‌های فرم، هر دو از سرور
  let caseData;
  let profile;
  let options;
  try {
    const answer = await sendToServer('/api/my-case');
    caseData = answer.case;
    profile = answer.profile;
    options = (await sendToServer('/api/claim-form')).options;
  } catch (error) {
    showPageError(error.message);
    return;
  }

  field('tracking').textContent = caseData.tracking;

  // اگر مدارک برای بررسی رفته باشد، اطلاعات خسارت دیگر عوض نمی‌شود
  if (!caseData.claimEditable) {
    window.location.href = 'insured-home.html';
    return;
  }

  // اطلاعات زیان‌دیده (خود بیمه‌گذار) از حساب کاربری
  field('victimName').textContent = profile.name;
  field('victimNationalId').textContent = profile.nationalId;
  field('victimMobile').textContent = profile.mobile;

  // تاریخ: اگر قبلاً ثبت شده همان، وگرنه امروز
  const date = caseData.claim ? caseData.claim.dateParts : options.today;

  fillSelect(field('accidentDay'), options.days.map(function (day) {
    return { value: day, text: toPersianDigits(day) };
  }), date.day);
  fillSelect(field('accidentMonth'), options.months.map(function (month) {
    return { value: month.value, text: month.name };
  }), date.month);
  fillSelect(field('accidentYear'), options.years.map(function (year) {
    return { value: year, text: toPersianDigits(year) };
  }), date.year);

  // حرف پلاک
  const letters = [{ value: '', text: 'حرف' }].concat(options.plateLetters.map(function (letter) {
    return { value: letter, text: letter };
  }));
  fillSelect(field('plateLetter'), letters, '');

  // نوع و رنگ خودرو
  const choose = [{ value: '', text: 'انتخاب کنید' }];
  fillSelect(field('carType'), choose.concat(options.carTypes.map(function (type) {
    return { value: type, text: type };
  })), '');
  fillSelect(field('carColor'), choose.concat(options.carColors.map(function (color) {
    return { value: color, text: color };
  })), '');

  // خسارت قبلاً اعلام شده: فرم را پر می‌کنیم تا کاربر اصلاحش کند
  if (caseData.claim) {
    field('car').value = caseData.claim.car;
    field('carType').value = caseData.claim.carType || '';
    field('carColor').value = caseData.claim.carColor || '';
    field('place').value = caseData.claim.place;
    field('story').value = caseData.claim.story;
    const plate = caseData.claim.plateParts;
    if (plate) {
      field('plateFirst').value = toPersianDigits(plate.first);
      field('plateLetter').value = plate.letter;
      field('plateMiddle').value = toPersianDigits(plate.middle);
      field('plateCity').value = toPersianDigits(plate.city);
    }
    field('claimSub').textContent = 'اطلاعات خسارت را می‌توانید تا پیش از فرستادن مدارک اصلاح کنید.';
    claimButton.textContent = 'ذخیره تغییرات ←';
  }
}


// پلاک: وقتی یک بخش پر شد، مکان‌نما خودش به بخش بعدی برود
const plateOrder = ['plateFirst', 'plateLetter', 'plateMiddle', 'plateCity'];
for (const id of ['plateFirst', 'plateMiddle']) {
  field(id).addEventListener('input', function () {
    if (this.value.length >= this.maxLength) {
      field(plateOrder[plateOrder.indexOf(id) + 1]).focus();
    }
  });
}
field('plateLetter').addEventListener('change', function () {
  field('plateMiddle').focus();
});


claimForm.addEventListener('submit', async function (event) {
  event.preventDefault();   // صفحه دوباره بارگذاری نشود
  claimError.classList.remove('show');
  claimButton.disabled = true;

  const data = {
    car: field('car').value,
    carType: field('carType').value,
    carColor: field('carColor').value,
    place: field('place').value,
    story: field('story').value,
    accidentYear: field('accidentYear').value,
    accidentMonth: field('accidentMonth').value,
    accidentDay: field('accidentDay').value,
    plateFirst: field('plateFirst').value,
    plateLetter: field('plateLetter').value,
    plateMiddle: field('plateMiddle').value,
    plateCity: field('plateCity').value
  };

  try {
    await sendToServer('/api/my-case/claim', data);
    window.location.href = 'upload.html';
  } catch (error) {
    claimError.textContent = error.message;   // پیام فارسی سرور
    claimError.classList.add('show');
    claimButton.disabled = false;
  }
});


loadClaimPage();

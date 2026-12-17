// =====================================================================
// فایل claim.js — صفحه اعلام خسارت (claim.html)
// ---------------------------------------------------------------------
// کار این فایل ساده است:
//   ۱) اگر قبلاً خسارت اعلام شده، اطلاعاتش را در فرم می‌گذارد (برای اصلاح)
//   ۲) با زدن دکمه، فرم را برای سرور می‌فرستد
//   ۳) اگر سرور خطا داد، همان پیام را نشان می‌دهد؛ اگر نه، به بارگذاری مدارک می‌رود
// همه چک‌ها (پلاک، تاریخ، طول متن‌ها) در سرور (app.py) انجام می‌شود.
// =====================================================================

const claimForm = document.getElementById('claimForm');
const claimError = document.getElementById('claimError');
const claimButton = document.getElementById('claimSubmit');


async function loadClaimPage() {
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

  // اگر مدارک برای بررسی رفته باشد، اطلاعات خسارت دیگر عوض نمی‌شود؛ برمی‌گردیم به پیشخوان
  if (!caseData.claimEditable) {
    window.location.href = 'insured-home.html';
    return;
  }

  // خسارت قبلاً اعلام شده: فرم را پر می‌کنیم تا کاربر اصلاحش کند
  if (caseData.claim) {
    document.getElementById('car').value = caseData.claim.car;
    document.getElementById('plate').value = caseData.claim.plate;
    document.getElementById('accidentDate').value = caseData.claim.accidentDate;
    document.getElementById('place').value = caseData.claim.place;
    document.getElementById('story').value = caseData.claim.story;
    document.getElementById('claimSub').textContent = 'اطلاعات خسارت را می‌توانید تا پیش از فرستادن مدارک اصلاح کنید.';
    claimButton.textContent = 'ذخیره تغییرات ←';
  }
}


claimForm.addEventListener('submit', async function (event) {
  event.preventDefault();   // صفحه دوباره بارگذاری نشود
  claimError.classList.remove('show');
  claimButton.disabled = true;

  const data = {
    car: document.getElementById('car').value,
    plate: document.getElementById('plate').value,
    accidentDate: document.getElementById('accidentDate').value,
    place: document.getElementById('place').value,
    story: document.getElementById('story').value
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

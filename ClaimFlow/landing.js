// =====================================================================
// فایل landing.js — صفحه اصلی (index.html)
// اگر کاربر قبلاً وارد شده باشد، دکمه‌های «ورود» به «پیشخوان من» تبدیل می‌شوند.
// =====================================================================

async function checkLoggedIn() {
  try {
    const answer = await sendToServer('/api/me');
    const home = HOME_PAGE_OF_ROLE[answer.user.role];
    for (const id of ['navLogin', 'heroMain', 'ctaMain']) {
      const link = document.getElementById(id);
      link.href = home;
      link.textContent = id === 'navLogin' ? 'پیشخوان من' : 'رفتن به پیشخوان ←';
    }
    document.getElementById('navRegister').hidden = true;
    document.getElementById('heroSecond').hidden = true;
  } catch (notLoggedIn) {
    // وارد نشده؛ دکمه‌ها همان «ورود» و «ثبت‌نام» می‌مانند
  }
}

checkLoggedIn();

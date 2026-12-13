// =====================================================================
// فایل theme.js — تم روشن و تیره
// ---------------------------------------------------------------------
// پیش‌فرض سایت تم روشن است. اگر کاربر با دکمه ماه/خورشید تم را عوض کند،
// انتخابش در localStorage (حافظه ماندگار مرورگر) ذخیره می‌شود تا دفعه بعد هم همان بماند.
// تم با ویژگی data-theme روی تگ <html> مشخص می‌شود و رنگ‌ها در فایل‌های CSS
// برای [data-theme="light"] و [data-theme="dark"] تعریف شده‌اند.
// این فایل در <head> بارگذاری می‌شود تا صفحه از همان اول با تم درست نشان داده شود.
// =====================================================================

const savedTheme = localStorage.getItem('cf-theme');   // 'light' یا 'dark' یا null (هنوز انتخاب نشده)

if (savedTheme === 'dark') {
  document.documentElement.dataset.theme = 'dark';
} else {
  document.documentElement.dataset.theme = 'light';
}

// وقتی صفحه کامل بارگذاری شد، دکمه تم را کار می‌اندازیم
document.addEventListener('DOMContentLoaded', function () {
  const themeButton = document.querySelector('.theme-toggle');
  if (!themeButton) {
    return;
  }
  themeButton.addEventListener('click', function () {
    let newTheme = 'light';
    if (document.documentElement.dataset.theme === 'light') {
      newTheme = 'dark';
    }
    document.documentElement.dataset.theme = newTheme;
    localStorage.setItem('cf-theme', newTheme);
  });
});

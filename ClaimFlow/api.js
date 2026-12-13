// =====================================================================
// فایل api.js — ارتباط سایت با سرور (بک‌اند)
// ---------------------------------------------------------------------
// سایت دو بخش دارد:
//   ۱) صفحه‌هایی که در مرورگر می‌بینیم (HTML، CSS و جاوااسکریپت)
//   ۲) سرور (فایل app.py) که اطلاعات را در پایگاه داده نگه می‌دارد
// هر وقت صفحه‌ای چیزی از سرور بخواهد (مثلاً ورود یا گرفتن پرونده)
// از تابع sendToServer در همین فایل استفاده می‌کند.
// این فایل در همه صفحه‌ها اول از بقیه فایل‌های جاوااسکریپت بارگذاری می‌شود.
// =====================================================================


// صفحه اول هر نقش بعد از ورود
const HOME_PAGE_OF_ROLE = {
  insured: 'insured-home.html',  // بیمه‌گذار
  manager: 'manager-home.html'   // مدیر
};

// نام فارسی هر نقش برای نمایش به کاربر
const ROLE_NAME_FA = {
  insured: 'بیمه‌گذار',
  manager: 'مدیر'
};


// ---------------------------------------------------------------------
// sendToServer: یک درخواست به سرور می‌فرستد و جواب را برمی‌گرداند.
//   address : آدرس روی سرور، مثلاً '/api/login'
//   data    : اطلاعاتی که باید فرستاده شود (اختیاری)
//             - اگر یک شیء معمولی باشد به شکل JSON فرستاده می‌شود
//             - اگر FormData باشد (برای فرستادن فایل) همان‌طور فرستاده می‌شود
// اگر سرور خطا بدهد، همان پیام فارسی سرور به‌صورت خطا (Error) برگردانده می‌شود.
// کلمه async یعنی این تابع منتظر جواب سرور می‌ماند (کمی طول می‌کشد).
// ---------------------------------------------------------------------
async function sendToServer(address, data) {
  // تنظیمات درخواست
  const request = {};

  if (data === undefined) {
    // بدون اطلاعات: فقط چیزی از سرور می‌خواهیم (GET)
    request.method = 'GET';
  } else if (data instanceof FormData) {
    // فرستادن فایل
    request.method = 'POST';
    request.body = data;
  } else {
    // فرستادن اطلاعات معمولی به شکل JSON
    request.method = 'POST';
    request.headers = { 'Content-Type': 'application/json' };
    request.body = JSON.stringify(data);
  }

  // fetch درخواست را به سرور می‌فرستد. اگر اینترنت قطع باشد خطا می‌دهد.
  let response;
  try {
    response = await fetch(address, request);
  } catch (networkError) {
    throw new Error('اتصال به سرور برقرار نشد. اینترنت را بررسی کنید و دوباره امتحان کنید.');
  }

  // جواب سرور را از JSON به شیء جاوااسکریپت تبدیل می‌کنیم
  let answer = {};
  try {
    answer = await response.json();
  } catch (notJson) {
    answer = {};
  }

  // اگر سرور گفته کار انجام نشد، پیام خطای او را برمی‌گردانیم
  if (!response.ok || answer.ok === false) {
    const error = new Error(answer.error || 'خطای سرور. دوباره امتحان کنید.');
    error.status = response.status;   // کد وضعیت، مثلاً 401 یعنی «وارد نشده‌اید»
    throw error;
  }

  return answer;
}


// بعد از ورود یا ثبت‌نام این را صدا می‌زنیم تا صفحه بعد یک بار «خوش آمدید» نشان دهد.
// sessionStorage حافظه کوچک مرورگر است که با بستن تب پاک می‌شود.
function rememberToSayWelcome() {
  sessionStorage.setItem('cf-welcome', 'yes');
}


// عدد انگلیسی را به عدد فارسی تبدیل می‌کند: 12 ← ۱۲
function toPersianDigits(number) {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  let result = '';
  for (const character of String(number)) {
    if (character >= '0' && character <= '9') {
      result += persianDigits[Number(character)];
    } else {
      result += character;
    }
  }
  return result;
}


// تاریخی که سرور می‌دهد (تعداد ثانیه‌ها) را به تاریخ شمسی تبدیل می‌کند: ۲۲ آذر ۱۴۰۵
function toPersianDate(seconds) {
  if (!seconds) {
    return '—';
  }
  const date = new Date(seconds * 1000);
  return date.toLocaleDateString('fa-IR', { day: 'numeric', month: 'long', year: 'numeric' });
}

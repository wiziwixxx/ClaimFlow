// =====================================================================
// فایل common.js — کارهای مشترک همه صفحه‌های داخلی
// (پیشخوان بیمه‌گذار، بارگذاری، پیشخوان مدیر، بررسی مدارک)
// ---------------------------------------------------------------------
// ۱) از سرور می‌پرسد «چه کسی وارد شده؟». اگر کسی وارد نشده باشد، به صفحه ورود برمی‌گردد.
// ۲) اگر نقش کاربر به این صفحه نمی‌خورد (مثلاً بیمه‌گذار صفحه مدیر را باز کند)
//    او را به صفحه خودش می‌فرستد. نقش لازم هر صفحه در <body data-role="..."> نوشته شده.
// ۳) نام کاربر را بالای صفحه می‌گذارد و بار اول پیام «خوش آمدید» نشان می‌دهد.
// ۴) دکمه «خروج» را کار می‌اندازد.
// چند تابع کمکی هم دارد که بقیه فایل‌ها استفاده می‌کنند.
// =====================================================================


// متن فارسی وضعیت هر مدرک
const DOCUMENT_STATUS_FA = {
  none: 'بارگذاری نشده است',
  wait: 'منتظر بررسی',
  ok: 'تأیید شد',
  no: 'رد شد',
  draft: 'بارگذاری شد، ارسال نشده'
};

// آیکن هر مدرک
const DOCUMENT_ICON = {
  nationalCard: '🪪',
  license: '🚗',
  carCard: '📇',
  policy: '📑',
  carFront: '📷',
  damage: '🔍',
  sketch: '🗺️',
  policeReport: '👮'
};


// ---------------------------------------------------------------------
// getLoggedInUser: کاربر واردشده را از سرور می‌گیرد و کارهای ۱ تا ۳ را انجام می‌دهد.
// هر صفحه داخلی اول این تابع را صدا می‌زند و بعد کار خودش را می‌کند.
// اگر کاربر باید به صفحه دیگری برود، null برمی‌گرداند (یعنی «ادامه نده»).
// ---------------------------------------------------------------------
async function getLoggedInUser() {
  let user;
  try {
    const answer = await sendToServer('/api/me');
    user = answer.user;
  } catch (error) {
    // 401 یعنی کسی وارد نشده یا زمان نشستش تمام شده
    window.location.replace('login.html');
    return null;
  }

  // آیا نقش کاربر با این صفحه جور است؟
  const roleNeeded = document.body.dataset.role;
  if (roleNeeded && user.role !== roleNeeded) {
    window.location.replace(HOME_PAGE_OF_ROLE[user.role]);
    return null;
  }

  // نام کاربر در سربرگ
  for (const place of document.querySelectorAll('[data-user-name]')) {
    place.textContent = user.name;
  }

  // جمله «سلام، فلانی» بالای صفحه (اگر صفحه آن را داشته باشد)
  const helloTitle = document.querySelector('[data-hello]');
  if (helloTitle) {
    helloTitle.textContent = 'سلام، ' + user.name;
  }

  // پیام «خوش آمدید» فقط بار اول بعد از ورود یا ثبت‌نام
  if (sessionStorage.getItem('cf-welcome')) {
    sessionStorage.removeItem('cf-welcome');
    showWelcomeBox(user);
  }

  return user;
}


// کادر سبز «فلانی، خوش آمدید!» را بالای صفحه می‌سازد
function showWelcomeBox(user) {
  const box = makeElement('div', 'welcome');
  box.appendChild(makeElement('span', 'welcome-ico', '👋'));

  const texts = makeElement('div');
  texts.appendChild(makeElement('b', '', user.name + '، خوش آمدید!'));
  texts.appendChild(makeElement('span', '', 'شما به‌عنوان ' + ROLE_NAME_FA[user.role] + ' وارد شده‌اید.'));
  box.appendChild(texts);

  const closeButton = makeElement('button', '', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'بستن');
  closeButton.addEventListener('click', function () {
    box.remove();
  });
  box.appendChild(closeButton);

  // اضافه کردن به اول بخش اصلی صفحه
  const main = document.querySelector('.container');
  main.insertBefore(box, main.firstChild);
}


// دکمه «خروج»: به سرور می‌گوید نشست را ببندد، بعد به صفحه ورود می‌رود
const logoutButton = document.querySelector('[data-logout]');
if (logoutButton) {
  logoutButton.addEventListener('click', async function (event) {
    event.preventDefault();
    try {
      await sendToServer('/api/logout', {});
    } catch (error) {
      // اگر نشد هم مهم نیست؛ به هر حال به صفحه ورود می‌رویم
    }
    window.location.href = 'login.html';
  });
}


// ---------------------------------------------------------------------
// makeElement: یک تکه HTML جدید می‌سازد.
//   tag       : نوع تکه، مثلاً 'div' یا 'td'
//   className : کلاس CSS (اختیاری)
//   text      : متن داخلش (اختیاری)
// متن با textContent گذاشته می‌شود، نه innerHTML؛ این‌طوری اگر کسی در نامش
// کد خرابکارانه بنویسد، فقط به‌صورت متن نشان داده می‌شود و اجرا نمی‌شود.
// ---------------------------------------------------------------------
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined && text !== null) {
    element.textContent = text;
  }
  return element;
}


// نمایش یک پیام خطا پایین صفحه (مثلاً وقتی سرور جواب نمی‌دهد)
function showPageError(text) {
  const box = makeElement('p', 'form-error show', text);
  document.querySelector('.container').appendChild(box);
}

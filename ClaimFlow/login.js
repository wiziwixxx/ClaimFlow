// =====================================================================
// فایل login.js — صفحه ورود (login.html)
// ---------------------------------------------------------------------
// کاربر نقش، کد ملی یا شماره موبایل، و رمز را وارد می‌کند.
// اول خودمان درست بودن شکل آن‌ها را چک می‌کنیم،
// بعد آن‌ها را برای سرور می‌فرستیم. اگر درست بود، کاربر به صفحه نقش خودش می‌رود.
// =====================================================================


// پیدا کردن اجزای صفحه با id آن‌ها (id در فایل login.html نوشته شده)
const loginForm = document.getElementById('loginForm');
const usernameInput = document.getElementById('username');   // کادر «کد ملی یا شماره موبایل»
const passwordInput = document.getElementById('password');
const messageBox = document.getElementById('formMessage');
const showPasswordButton = document.getElementById('togglePassword');
const submitButton = document.getElementById('submitButton');


// نمایش پیام زیر فرم. type یکی از این‌هاست: 'error' (قرمز)، 'success' (سبز)، 'info' (آبی)
function showMessage(text, type) {
  messageBox.textContent = text;
  messageBox.className = 'form-message show ' + type;
}

// پاک کردن پیام
function clearMessage() {
  messageBox.textContent = '';
  messageBox.className = 'form-message';
}

// آنچه کاربر زده درست است؟ یکی از این دو قبول است:
//   کد ملی: دقیقاً ۱۰ رقم        ← الگوی /^\d{10}$/
//   موبایل: 09 و بعد ۹ رقم دیگر  ← الگوی /^09\d{9}$/
// (\d یعنی «یک رقم» و {10} یعنی «ده بار»)
function isUsernameValid(username) {
  const isNationalId = /^\d{10}$/.test(username);
  const isMobile = /^09\d{9}$/.test(username);
  return isNationalId || isMobile;
}


// هر بار که کاربر در کادر کد ملی/موبایل چیزی تایپ کند:
// هر چیزی غیر از عدد پاک می‌شود و بیشتر از ۱۱ رقم نگه داشته نمی‌شود.
usernameInput.addEventListener('input', function () {
  const onlyDigits = usernameInput.value.replace(/\D/g, '');   // \D یعنی «هر چیزی غیر از عدد»
  usernameInput.value = onlyDigits.slice(0, 11);
  usernameInput.removeAttribute('aria-invalid');               // قرمزی کادر برداشته شود
  clearMessage();
});

passwordInput.addEventListener('input', function () {
  passwordInput.removeAttribute('aria-invalid');
  clearMessage();
});


// دکمه چشم: رمز را نشان می‌دهد یا مخفی می‌کند
showPasswordButton.addEventListener('click', function () {
  if (passwordInput.type === 'password') {
    passwordInput.type = 'text';          // رمز دیده می‌شود
    showPasswordButton.setAttribute('aria-label', 'مخفی کردن رمز عبور');
  } else {
    passwordInput.type = 'password';      // رمز به شکل نقطه
    showPasswordButton.setAttribute('aria-label', 'نمایش رمز عبور');
  }
});


// وقتی کاربر دکمه «ورود» را بزند
loginForm.addEventListener('submit', async function (event) {
  // جلوی رفتار پیش‌فرض فرم (بارگذاری دوباره صفحه) را می‌گیریم
  event.preventDefault();
  clearMessage();

  // خواندن مقدارهای فرم
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  const role = loginForm.querySelector('input[name="role"]:checked').value;   // insured یا manager

  // ۱) چک کد ملی یا شماره موبایل
  if (!isUsernameValid(username)) {
    usernameInput.setAttribute('aria-invalid', 'true');
    showMessage('کد ملی ۱۰ رقمی یا شماره موبایل ۱۱ رقمی (شروع با 09) را وارد کنید.', 'error');
    usernameInput.focus();
    return;   // ادامه نده
  }

  // ۲) چک طول رمز
  if (password.length < 6) {
    passwordInput.setAttribute('aria-invalid', 'true');
    showMessage('رمز عبور باید حداقل ۶ حرف باشد.', 'error');
    passwordInput.focus();
    return;
  }

  // ۳) فرستادن به سرور
  submitButton.disabled = true;   // تا جواب نیامده دوباره زده نشود
  showMessage('در حال بررسی...', 'info');

  try {
    const answer = await sendToServer('/api/login', {
      username: username,
      password: password,
      role: role
    });

    // ورود موفق بود
    const user = answer.user;
    rememberToSayWelcome();
    showMessage(user.name + '، خوش آمدید. در حال ورود...', 'success');

    // بعد از کمی مکث به صفحه نقش کاربر می‌رویم
    setTimeout(function () {
      window.location.href = HOME_PAGE_OF_ROLE[user.role];
    }, 600);
  } catch (error) {
    // سرور گفت اشتباه است (مثلاً رمز غلط). پیامش را نشان می‌دهیم.
    submitButton.disabled = false;
    showMessage(error.message, 'error');
  }
});


// لینک «رمز عبور را فراموش کرده‌اید؟» — هنوز ساخته نشده
document.getElementById('forgotLink').addEventListener('click', function (event) {
  event.preventDefault();
  showMessage('بازیابی رمز عبور در نسخه بعدی اضافه می‌شود.', 'info');
});

// =====================================================================
// فایل register.js — صفحه ثبت‌نام (register.html)
// ---------------------------------------------------------------------
// کاربر نقش، نام، کد ملی، موبایل و رمز را وارد می‌کند. بیمه‌گذار شماره بیمه‌نامه بدنه را هم می‌دهد
// و مدیرها باید «کد مدیر» بدهند
// تا هر کسی نتواند خودش را مدیر ثبت کند.
// اول شکل اطلاعات را چک می‌کنیم، بعد آن را برای سرور می‌فرستیم.
// =====================================================================


// اجزای صفحه
const registerForm = document.getElementById('registerForm');
const messageBox = document.getElementById('formMessage');
const submitButton = document.getElementById('submitButton');
const nameInput = document.getElementById('fullName');
const nationalIdInput = document.getElementById('nationalId');
const mobileInput = document.getElementById('mobile');
const passwordInput = document.getElementById('password');
const password2Input = document.getElementById('password2');
const termsCheckbox = document.getElementById('terms');
const managerCodeInput = document.getElementById('managerCode');
const managerCodeField = document.getElementById('managerField');
const policyInput = document.getElementById('policyNumber');
const policyField = document.getElementById('policyField');


function showMessage(text, type) {
  messageBox.textContent = text;
  messageBox.className = 'form-message show ' + type;
}

// یک کادر را قرمز می‌کند، پیام خطا را نشان می‌دهد و نشانگر را داخل همان کادر می‌برد
function showFieldError(input, text) {
  input.setAttribute('aria-invalid', 'true');
  showMessage(text, 'error');
  input.focus();
}

// نقشی که کاربر انتخاب کرده: 'insured' یا 'manager'
function getSelectedRole() {
  return registerForm.querySelector('input[name="role"]:checked').value;
}


// وقتی نقش عوض شود: «کد مدیر» فقط برای مدیر و «شماره بیمه‌نامه» فقط برای بیمه‌گذار نشان داده شود
const roleButtons = registerForm.querySelectorAll('input[name="role"]');
for (const roleButton of roleButtons) {
  roleButton.addEventListener('change', function () {
    managerCodeField.hidden = (getSelectedRole() !== 'manager');
    policyField.hidden = (getSelectedRole() !== 'insured');
  });
}

// در کادر کد ملی فقط عدد بماند (حداکثر ۱۰ رقم)
nationalIdInput.addEventListener('input', function () {
  nationalIdInput.value = nationalIdInput.value.replace(/\D/g, '').slice(0, 10);
});

// در کادر موبایل فقط عدد بماند (حداکثر ۱۱ رقم)
mobileInput.addEventListener('input', function () {
  mobileInput.value = mobileInput.value.replace(/\D/g, '').slice(0, 11);
});

// با تایپ دوباره در هر کادر، قرمزی آن برداشته شود
for (const input of [nameInput, nationalIdInput, mobileInput, policyInput, passwordInput, password2Input, managerCodeInput]) {
  input.addEventListener('input', function () {
    input.removeAttribute('aria-invalid');
  });
}


// وقتی دکمه «ثبت‌نام» زده شود
registerForm.addEventListener('submit', async function (event) {
  event.preventDefault();   // صفحه دوباره بارگذاری نشود

  const name = nameInput.value.trim();
  const nationalId = nationalIdInput.value.trim();
  const mobile = mobileInput.value.trim();
  const password = passwordInput.value;
  const role = getSelectedRole();
  const managerCode = managerCodeInput.value.trim();

  // چک‌ها به ترتیب؛ با اولین مشکل، پیام می‌دهیم و متوقف می‌شویم (return)
  if (name.length < 3) {
    showFieldError(nameInput, 'نام و نام خانوادگی را کامل وارد کنید.');
    return;
  }
  if (!/^\d{10}$/.test(nationalId)) {
    showFieldError(nationalIdInput, 'کد ملی باید ۱۰ رقم باشد.');
    return;
  }
  if (!/^09\d{9}$/.test(mobile)) {
    showFieldError(mobileInput, 'شماره موبایل باید ۱۱ رقم باشد و با 09 شروع شود.');
    return;
  }
  // شکل دقیق شماره بیمه‌نامه را سرور چک می‌کند؛ اینجا فقط خالی نبودنش
  if (role === 'insured' && policyInput.value.trim() === '') {
    showFieldError(policyInput, 'شماره بیمه‌نامه بدنه خودرو را وارد کنید.');
    return;
  }
  if (password.length < 6) {
    showFieldError(passwordInput, 'رمز عبور باید حداقل ۶ حرف باشد.');
    return;
  }
  if (password !== password2Input.value) {
    showFieldError(password2Input, 'تکرار رمز با رمز عبور یکی نیست.');
    return;
  }
  if (role === 'manager' && managerCode === '') {
    showFieldError(managerCodeInput, 'کد مدیر را وارد کنید.');
    return;
  }
  if (!termsCheckbox.checked) {
    showFieldError(termsCheckbox, 'برای ثبت‌نام باید قوانین را قبول کنید.');
    return;
  }

  // همه چیز درست است؛ می‌فرستیم برای سرور
  submitButton.disabled = true;
  showMessage('در حال ثبت‌نام...', 'info');

  try {
    const answer = await sendToServer('/api/register', {
      name: name,
      nationalId: nationalId,
      mobile: mobile,
      password: password,
      role: role,
      policyNumber: policyInput.value.trim(),
      managerCode: managerCode
    });

    // ثبت‌نام انجام شد و کاربر همان لحظه وارد هم شده است
    rememberToSayWelcome();
    showMessage('ثبت‌نام انجام شد. ' + answer.user.name + '، خوش آمدید!', 'success');
    setTimeout(function () {
      window.location.href = HOME_PAGE_OF_ROLE[answer.user.role];
    }, 800);
  } catch (error) {
    // مثلاً «با این شماره قبلاً ثبت‌نام شده است»
    submitButton.disabled = false;
    showMessage(error.message, 'error');
  }
});

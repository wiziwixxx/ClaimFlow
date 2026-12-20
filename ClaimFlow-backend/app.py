#!/usr/bin/env python3
# =====================================================================
# فایل app.py — بک‌اند (سرور) سامانه ClaimFlow
# ---------------------------------------------------------------------
# بک‌اند چیست؟ برنامه‌ای که روی سرور اجرا می‌شود، اطلاعات را در پایگاه داده
# نگه می‌دارد و به درخواست‌های صفحه‌های سایت جواب می‌دهد.
#
# این فایل فقط از کتابخانه‌های خود پایتون استفاده می‌کند (نصب چیزی لازم نیست).
# پایگاه داده SQLite است: کل اطلاعات در یک فایل به نام claimflow.db ذخیره می‌شود.
#
# کارهایی که این سرور انجام می‌دهد:
#   ۱) ثبت‌نام و ورود کاربر (بیمه‌گذار یا مدیر) با کد ملی یا شماره موبایل
#   ۲) اعلام خسارت بیمه‌گذار، دادن پرونده او و گرفتن هشت مدرکش
#   ۳) نشان دادن پرونده‌ها به مدیر و ثبت تأیید یا رد هر مدرک
#
# فهرست آدرس‌ها (API):
#   POST /api/register                       ثبت‌نام
#   POST /api/login                          ورود
#   POST /api/logout                         خروج
#   GET  /api/me                             «چه کسی وارد شده؟»
#   GET  /api/my-case                        پرونده بیمه‌گذار (با مرحله، دکمه اصلی، مشخصات من و اعلان‌ها)
#   GET  /api/claim-form                     فهرست‌های فرم اعلام خسارت (حروف پلاک، ماه‌ها، سال‌ها، تاریخ امروز)
#   POST /api/my-case/claim                  اعلام خسارت (خودرو، پلاک، تاریخ و محل حادثه، شرح)
#   POST /api/my-case/documents/<نوع مدرک>     بارگذاری یک مدرک (پیش‌نویس)
#   POST /api/my-case/submit                 ارسال مدارک بارگذاری‌شده برای بررسی
#   POST /api/my-case/documents              فرستادن چند مدرک با هم (روش قدیمی)
#   GET  /api/files/<شماره>                   دیدن فایل یک مدرک
#   GET  /api/manager/cases                  فهرست پرونده‌ها برای مدیر
#   GET  /api/manager/cases/<شماره>           جزئیات یک پرونده
#   POST /api/manager/cases/<شماره>/review    ثبت نتیجه بررسی مدیر
#
# اجرا روی کامپیوتر خودتان:   python3 app.py
# =====================================================================

import hashlib          # ساختن «هش» (رمزنگاری یک‌طرفه) برای رمز عبور
import hmac             # مقایسه امن دو رمز
import json             # تبدیل اطلاعات به JSON و برعکس
import os               # کار با پوشه‌ها و فایل‌ها
import re               # الگوها (مثلاً چک شماره موبایل)
import secrets          # ساختن عددهای تصادفی امن
import sqlite3          # پایگاه داده
import threading        # قفل، برای اینکه دو درخواست هم‌زمان اطلاعات را خراب نکنند
import time             # زمان فعلی
from email.parser import BytesParser                 # خواندن فایل‌های فرستاده‌شده
from email.policy import default as email_policy
from http.cookies import SimpleCookie                # خواندن کوکی
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer   # خود سرور وب
from urllib.parse import urlparse, unquote           # جدا کردن بخش‌های آدرس، و خواندن نام فایل


# =====================================================================
# بخش ۱: تنظیمات
# این مقدارها را می‌شود بدون تغییر کد، با «متغیر محیطی» عوض کرد.
# =====================================================================

HOST = os.environ.get('CF_HOST', '127.0.0.1')     # سرور روی کدام آدرس گوش بدهد
PORT = int(os.environ.get('CF_PORT', '8791'))     # و روی کدام پورت
DATA_FOLDER = os.environ.get('CF_DATA', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data'))
MANAGER_CODE = os.environ.get('CF_MANAGER_CODE', 'CF-1405')   # کدی که مدیر برای ثبت‌نام لازم دارد

DATABASE_FILE = os.path.join(DATA_FOLDER, 'claimflow.db')     # فایل پایگاه داده
UPLOAD_FOLDER = os.path.join(DATA_FOLDER, 'uploads')          # پوشه فایل‌های مدارک

MAX_FILE_SIZE = 10 * 1024 * 1024                    # هر فایل حداکثر ۱۰ مگابایت
MAX_REQUEST_SIZE = 8 * MAX_FILE_SIZE + 512 * 1024   # کل هشت فایل با هم
MAX_TOTAL_STORAGE = 400 * 1024 * 1024               # روی هم حداکثر ۴۰۰ مگابایت فایل روی سرور
LOGIN_DAYS = 7                                      # کاربر تا ۷ روز وارد می‌ماند

# هشت مدرک هر پرونده: نام انگلیسی (در کد) و نام فارسی (برای نمایش)
DOCUMENT_TYPES = {
    'nationalCard': 'کارت ملی',
    'license': 'گواهینامه رانندگی',
    'carCard': 'کارت خودرو',
    'policy': 'بیمه‌نامه',
    'carFront': 'عکس جلوی خودرو',
    'damage': 'عکس محل آسیب',
    'sketch': 'کروکی تصادف',
    'policeReport': 'گزارش پلیس',
}

# وضعیت‌های هر مدرک:
#   none = بارگذاری نشده   wait = منتظر بررسی   ok = تأیید شد   no = رد شد

# فقط چهار نوع فایل قبول می‌کنیم. نوع فایل را از چند بایت اول خود فایل تشخیص می‌دهیم،
# نه از اسمش؛ چون اسم فایل را هر کسی می‌تواند عوض کند.
#   (شروع فایل، نوع فایل، پسوندی که با آن ذخیره می‌کنیم)
ALLOWED_FILE_TYPES = [
    (b'\xff\xd8\xff', 'image/jpeg', '.jpg'),
    (b'\x89PNG\r\n\x1a\n', 'image/png', '.png'),
    (b'%PDF-', 'application/pdf', '.pdf'),
    (b'RIFF', 'image/webp', '.webp'),          # فایل WEBP با RIFF شروع می‌شود و در بایت ۸ تا ۱۲ کلمه WEBP دارد
]

# قفل پایگاه داده: هر بار فقط یک درخواست بتواند چیزی بنویسد
database_lock = threading.Lock()


# =====================================================================
# بخش ۲: پایگاه داده
# =====================================================================

def open_database():
    """اتصال به فایل پایگاه داده را باز می‌کند."""
    connection = sqlite3.connect(DATABASE_FILE, timeout=10)
    connection.row_factory = sqlite3.Row          # تا بشود ستون‌ها را با نام خواند: row['name']
    connection.execute('PRAGMA foreign_keys = ON')
    return connection


def create_tables():
    """
    اگر جدول‌ها وجود نداشته باشند، آن‌ها را می‌سازد.
    چهار جدول داریم:
      users      کاربرها (نام، موبایل، نقش، هش رمز)
      sessions   نشست‌های ورود (هر بار که کسی وارد می‌شود یک ردیف)
      cases      پرونده‌ها (هر بیمه‌گذار یک پرونده)
      documents  مدارک (هر پرونده هشت مدرک)
    """
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    with open_database() as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id          INTEGER PRIMARY KEY,
            name        TEXT NOT NULL,
            national_id TEXT UNIQUE,
            mobile      TEXT NOT NULL UNIQUE,
            role        TEXT NOT NULL CHECK (role IN ('insured', 'manager')),
            pw_hash     TEXT NOT NULL,
            created_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash  TEXT PRIMARY KEY,
            user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cases (
            id          INTEGER PRIMARY KEY,
            tracking    TEXT NOT NULL UNIQUE,
            user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            car         TEXT NOT NULL DEFAULT '',
            created_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS documents (
            id           INTEGER PRIMARY KEY,
            case_id      INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
            type         TEXT NOT NULL,
            status       TEXT NOT NULL DEFAULT 'none' CHECK (status IN ('none', 'wait', 'ok', 'no')),
            file_name    TEXT,
            stored       TEXT,
            mime         TEXT,
            size         INTEGER,
            reason       TEXT,
            uploaded_at  INTEGER,
            reviewed_at  INTEGER,
            reviewed_by  INTEGER REFERENCES users(id),
            UNIQUE (case_id, type)
        );
        ''')

        # پایگاه داده‌ای که قبل از اضافه شدن کد ملی ساخته شده، ستون national_id را ندارد؛
        # اینجا آن ستون اضافه می‌شود تا اطلاعات قبلی پاک نشود.
        columns = [row['name'] for row in db.execute('PRAGMA table_info(users)')]
        if 'national_id' not in columns:
            db.execute('ALTER TABLE users ADD COLUMN national_id TEXT')
        db.execute('CREATE UNIQUE INDEX IF NOT EXISTS users_national_id ON users(national_id)')

        # ستون draft: مدرکی که بیمه‌گذار بارگذاری کرده ولی هنوز «ارسال برای بررسی» را نزده (۱ یعنی پیش‌نویس)
        document_columns = [row['name'] for row in db.execute('PRAGMA table_info(documents)')]
        if 'draft' not in document_columns:
            db.execute('ALTER TABLE documents ADD COLUMN draft INTEGER NOT NULL DEFAULT 0')

        # ستون‌های اعلام خسارت: تا وقتی declared_at خالی است، بیمه‌گذار هنوز خسارت را اعلام نکرده
        case_columns = [row['name'] for row in db.execute('PRAGMA table_info(cases)')]
        for column in ('declared_at INTEGER', 'plate TEXT', 'accident_date TEXT',
                       'accident_place TEXT', 'accident_story TEXT'):
            if column.split()[0] not in case_columns:
                db.execute('ALTER TABLE cases ADD COLUMN ' + column)
        # قبلاً همه پرونده‌ها خودبه‌خود «پژو ۲۰۶» می‌گرفتند؛ آن مقدار ساختگی پاک شود
        db.execute("UPDATE cases SET car = '' WHERE declared_at IS NULL AND car = 'پژو ۲۰۶'")

        # شماره بیمه‌نامه بدنه (در ثبت‌نام بیمه‌گذار گرفته می‌شود) و نوع و رنگ خودرو (در اعلام خسارت)
        if 'policy_number' not in columns:
            db.execute('ALTER TABLE users ADD COLUMN policy_number TEXT')
        case_columns = [row['name'] for row in db.execute('PRAGMA table_info(cases)')]
        for column in ('car_type TEXT', 'car_color TEXT'):
            if column.split()[0] not in case_columns:
                db.execute('ALTER TABLE cases ADD COLUMN ' + column)

        # دو حساب نمونه برای نمایش در جلسه (اگر قبلاً ساخته نشده باشند)
        if find_user_by_mobile(db, '09120000001') is None:
            create_user(db, 'آقای نمونه', '1234567890', '09120000001', 'insured', '123456')
        if find_user_by_mobile(db, '09120000002') is None:
            create_user(db, 'خانم مدیر', '0987654321', '09120000002', 'manager', '123456')

        # اگر حساب‌های نمونه قبلاً بدون کد ملی ساخته شده‌اند، کد ملی‌شان گذاشته شود
        db.execute("UPDATE users SET national_id = '1234567890' WHERE mobile = '09120000001' AND national_id IS NULL")
        db.execute("UPDATE users SET national_id = '0987654321' WHERE mobile = '09120000002' AND national_id IS NULL")

        # حساب نمونه بیمه‌گذار از قبل خسارتش را اعلام کرده تا در جلسه مستقیم سراغ مدارک برویم
        db.execute("""UPDATE cases SET car = 'پژو ۲۰۶ تیپ ۵', plate = '۱۲ ب ۳۴۵ ایران ۶۷',
                      accident_date = '۱۴۰۵/۰۹/۲۰', accident_place = 'تهران، بزرگراه همت، نرسیده به پل مدرس',
                      accident_story = 'در ترافیک، خودروی پشتی ترمز نکرد و به سپر عقب خودروی من برخورد کرد.',
                      declared_at = created_at
                      WHERE declared_at IS NULL AND user_id = (SELECT id FROM users WHERE mobile = '09120000001')""")
        # حساب نمونه: شماره بیمه‌نامه، نوع و رنگ خودرو (اگر هنوز خالی است)
        db.execute("UPDATE users SET policy_number = '1405-12-345678' WHERE mobile = '09120000001' AND policy_number IS NULL")
        db.execute("""UPDATE cases SET car_type = 'سواری', car_color = 'سفید'
                      WHERE car_type IS NULL AND user_id = (SELECT id FROM users WHERE mobile = '09120000001')""")

        # پرونده‌هایی که وقتی شش مدرک داشتیم ساخته شده‌اند، دو مدرک تازه (کروکی و گزارش پلیس) را هم بگیرند
        for document_type in DOCUMENT_TYPES:
            db.execute('INSERT OR IGNORE INTO documents (case_id, type) SELECT id, ? FROM cases', (document_type,))


def find_user_by_mobile(db, mobile):
    """کاربری با این شماره را پیدا می‌کند؛ اگر نبود None برمی‌گرداند."""
    return db.execute('SELECT * FROM users WHERE mobile = ?', (mobile,)).fetchone()


def find_user_by_national_id(db, national_id):
    """کاربری با این کد ملی را پیدا می‌کند؛ اگر نبود None برمی‌گرداند."""
    return db.execute('SELECT * FROM users WHERE national_id = ?', (national_id,)).fetchone()


def make_password_hash(password):
    """
    رمز را هیچ‌وقت خودش ذخیره نمی‌کنیم. به جایش «هش» آن را ذخیره می‌کنیم:
    یک رشته که از رمز ساخته می‌شود ولی نمی‌شود از آن به رمز رسید.
    salt یک عدد تصادفی است تا هش دو رمز یکسان هم با هم فرق کند.
    """
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 200_000)
    return salt.hex() + '$' + digest.hex()


def is_password_correct(password, saved_hash):
    """رمز واردشده را با همان salt دوباره هش می‌کند و با هش ذخیره‌شده مقایسه می‌کند."""
    salt_hex, digest_hex = saved_hash.split('$')
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt_hex), 200_000)
    return hmac.compare_digest(digest.hex(), digest_hex)


def create_user(db, name, national_id, mobile, role, password, policy_number=None):
    """
    کاربر جدید می‌سازد. اگر بیمه‌گذار باشد، برایش یک پرونده با هشت مدرک خالی هم می‌سازد.
    شماره (id) کاربر جدید را برمی‌گرداند.
    """
    now = int(time.time())
    cursor = db.execute(
        'INSERT INTO users (name, national_id, mobile, role, pw_hash, created_at, policy_number) '
        'VALUES (?, ?, ?, ?, ?, ?, ?)',
        (name, national_id, mobile, role, make_password_hash(password), now, policy_number))
    user_id = cursor.lastrowid

    if role == 'insured':
        # اول پرونده را با یک کد موقت می‌سازیم تا شماره‌اش معلوم شود
        # خودرو خالی می‌ماند تا خود بیمه‌گذار در فرم «اعلام خسارت» واردش کند
        cursor = db.execute("INSERT INTO cases (tracking, user_id, car, created_at) VALUES (?, ?, '', ?)",
                            ('temp-' + secrets.token_hex(4), user_id, now))
        case_id = cursor.lastrowid

        # کد رهگیری واقعی از روی شماره پرونده: 1405-00007
        tracking_code = '1405-' + str(case_id).zfill(5)
        db.execute('UPDATE cases SET tracking = ? WHERE id = ?', (tracking_code, case_id))

        # هشت مدرک خالی
        for document_type in DOCUMENT_TYPES:
            db.execute('INSERT INTO documents (case_id, type) VALUES (?, ?)', (case_id, document_type))

    return user_id


def get_case_status(documents):
    """
    وضعیت کلی پرونده را از وضعیت مدارکش حساب می‌کند.
    خروجی: (کد وضعیت، متن فارسی)
    """
    statuses = [doc['status'] for doc in documents]

    if any(doc['draft'] for doc in documents):
        return 'draft', 'در حال بارگذاری مدارک'   # بیمه‌گذار وسط بارگذاری است و هنوز نفرستاده
    if 'no' in statuses:
        return 'no', 'نیاز به اصلاح مدارک'       # حداقل یک مدرک رد شده
    if 'none' in statuses:
        return 'none', 'در انتظار بارگذاری مدارک'    # هنوز همه فرستاده نشده
    if 'wait' in statuses:
        return 'wait', 'منتظر بررسی مدیر'        # فرستاده شده، مدیر هنوز بررسی نکرده
    return 'ok', 'تأیید شد'                      # همه تأیید شده‌اند


def document_to_dict(doc):
    """یک ردیف مدرک از پایگاه داده را به شکلی که برای سایت فرستاده می‌شود درمی‌آورد."""
    file_address = None
    if doc['stored']:
        file_address = '/api/files/' + str(doc['id'])
    return {
        'id': doc['id'],
        'type': doc['type'],
        'title': DOCUMENT_TYPES.get(doc['type'], doc['type']),
        'status': doc['status'],
        'fileName': doc['file_name'],
        'mime': doc['mime'],
        'reason': doc['reason'],
        'uploadedAt': doc['uploaded_at'],
        'reviewedAt': doc['reviewed_at'],
        'url': file_address,
        'draft': bool(doc['draft']),   # بارگذاری شده ولی هنوز برای بررسی فرستاده نشده
    }


# ---------------- اعلام خسارت ----------------

PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'


def to_english_digits(text):
    """رقم‌های فارسی و عربی را به رقم انگلیسی تبدیل می‌کند تا بشود با آن‌ها حساب کرد."""
    for i in range(10):
        text = text.replace(PERSIAN_DIGITS[i], str(i)).replace(ARABIC_DIGITS[i], str(i))
    return text


def to_persian_digits(text):
    """برای نمایش: رقم‌های انگلیسی را فارسی می‌کند."""
    text = str(text)
    for i in range(10):
        text = text.replace(str(i), PERSIAN_DIGITS[i])
    return text


def clean_text(value):
    """فاصله‌های اضافه را برمی‌دارد و «ي» و «ك» عربی را فارسی می‌کند."""
    text = ' '.join(str(value or '').split())
    return text.replace('ي', 'ی').replace('ك', 'ک')


# حروفی که روی پلاک خودروهای شخصی و عمومی ایران می‌آید
PLATE_LETTERS = ['الف', 'ب', 'پ', 'ت', 'ث', 'ج', 'د', 'ز', 'س', 'ش', 'ص', 'ط',
                 'ع', 'ف', 'ق', 'ک', 'گ', 'ل', 'م', 'ن', 'و', 'ه', 'ی', 'ژ']

MONTH_NAMES = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
               'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']

# گزینه‌های فرم اعلام خسارت برای نوع و رنگ خودرو
CAR_TYPES = ['سواری', 'شاسی‌بلند', 'وانت', 'ون']
CAR_COLORS = ['سفید', 'مشکی', 'نقره‌ای', 'خاکستری', 'نوک‌مدادی', 'آبی', 'سرمه‌ای',
              'قرمز', 'زرشکی', 'سبز', 'قهوه‌ای', 'بژ', 'زرد', 'نارنجی']

# این سامانه فقط برای بیمه بدنه است (تصمیم تیم در ۲۵ آذر)
INSURANCE_TYPE = 'بیمه بدنه خودرو'


def check_policy_number(text):
    """
    شماره بیمه‌نامه بدنه را چک می‌کند: ۶ تا ۲۵ نویسه از رقم، حرف انگلیسی، «/» یا «-».
    خروجی: شماره با رقم انگلیسی و بدون فاصله.
    """
    number = to_english_digits(clean_text(text)).replace(' ', '').upper()
    if not re.fullmatch(r'[0-9A-Z/\-]{6,25}', number) or not re.search(r'\d', number):
        raise UserError(400, 'شماره بیمه‌نامه بدنه را همان‌طور که روی بیمه‌نامه نوشته شده وارد کنید (۶ تا ۲۵ رقم).')
    return number


def timestamp_to_date(timestamp):
    """روز ثبت یک زمان به شکل «۲۹ آذر ۱۴۰۵» به وقت تهران."""
    moment = time.gmtime(timestamp + 3.5 * 3600)
    year, month, day = gregorian_to_jalali(moment.tm_year, moment.tm_mon, moment.tm_mday)
    return to_persian_digits('%d %s %d' % (day, MONTH_NAMES[month - 1], year))


def timestamp_to_text(timestamp):
    """زمان ذخیره‌شده را برای نمایش به شکل «۲۹ آذر، ۲۱:۴۰» به وقت تهران درمی‌آورد."""
    moment = time.gmtime(timestamp + 3.5 * 3600)
    year, month, day = gregorian_to_jalali(moment.tm_year, moment.tm_mon, moment.tm_mday)
    return to_persian_digits('%d %s، %02d:%02d' % (day, MONTH_NAMES[month - 1], moment.tm_hour, moment.tm_min))


def make_profile(user):
    """کارت «مشخصات من» در پیشخوان بیمه‌گذار: اطلاعات شخص، حساب و بیمه‌نامه."""
    return {
        'name': user['name'],
        'nationalId': to_persian_digits(user['national_id'] or '—'),
        'mobile': to_persian_digits(user['mobile']),
        'accountStatus': 'فعال',
        'memberSince': timestamp_to_date(user['created_at']),
        'policyNumber': to_persian_digits(user['policy_number']) if user['policy_number'] else 'ثبت نشده',
        'insuranceType': INSURANCE_TYPE,
    }


def make_notifications(user, case_row, documents):
    """
    اعلان‌های پیشخوان بیمه‌گذار، از روی زمان‌هایی که در پرونده ثبت شده (جدول جدا لازم نیست).
    هر اعلان: text (متن)، time (زمان)، timeText (زمان برای نمایش)، kind (رنگ: info، ok، no)
    تازه‌ترین اعلان اول می‌آید و حداکثر پنج اعلان فرستاده می‌شود.
    """
    items = [{'time': user['created_at'], 'kind': 'info',
              'text': 'حساب شما ساخته شد و پرونده ' + to_persian_digits(case_row['tracking']) + ' برایتان باز شد.'}]

    if case_row['declared_at']:
        items.append({'time': case_row['declared_at'], 'kind': 'info',
                      'text': 'خسارت شما ثبت شد. حالا مدارک را بارگذاری کنید.'})

    sent_times = [doc['uploaded_at'] for doc in documents if doc['uploaded_at'] and not doc['draft']]
    if sent_times:
        items.append({'time': max(sent_times), 'kind': 'info',
                      'text': 'مدارک شما برای بررسی مدیر فرستاده شد.'})

    # هر بار که مدیر بررسی را ثبت می‌کند، همه مدارک آن نوبت یک زمان دارند؛ برای هر نوبت یک اعلان
    review_times = sorted(set(doc['reviewed_at'] for doc in documents if doc['reviewed_at']))
    for review_time in review_times:
        reviewed = [doc for doc in documents if doc['reviewed_at'] == review_time]
        rejected = [DOCUMENT_TYPES[doc['type']] for doc in reviewed if doc['status'] == 'no']
        if rejected:
            items.append({'time': review_time, 'kind': 'no',
                          'text': 'مدیر ' + to_persian_digits(len(rejected)) + ' مدرک را رد کرد: ' +
                                  '، '.join(rejected) + '. دلیل هر کدام در جدول مدارک آمده است.'})
        elif all(doc['status'] == 'ok' for doc in documents):
            items.append({'time': review_time, 'kind': 'ok',
                          'text': 'همه مدارک شما تأیید شد. پرونده برای پرداخت خسارت آماده است.'})
        else:
            items.append({'time': review_time, 'kind': 'ok',
                          'text': 'مدیر ' + to_persian_digits(len(reviewed)) + ' مدرک شما را تأیید کرد.'})

    # تازه‌ترین اول؛ اگر دو اعلان یک زمان دارند، آنکه بعداً اضافه شده (یعنی قدم بعدی) بالاتر می‌آید
    numbered = list(enumerate(items))                                  # (ترتیب اضافه شدن، اعلان)
    numbered.sort(key=lambda pair: (pair[1]['time'], pair[0]), reverse=True)
    items = [item for order, item in numbered]
    for item in items:
        item['timeText'] = timestamp_to_text(item['time'])
    return items[:5]


def gregorian_to_jalali(g_year, g_month, g_day):
    """تاریخ میلادی را به شمسی تبدیل می‌کند (روش استاندارد). خروجی: (سال، ماه، روز)"""
    days_before_month = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    year2 = g_year + 1 if g_month > 2 else g_year
    days = (355666 + 365 * g_year + (year2 + 3) // 4 - (year2 + 99) // 100 + (year2 + 399) // 400
            + g_day + days_before_month[g_month - 1])
    j_year = -1595 + 33 * (days // 12053)
    days %= 12053
    j_year += 4 * (days // 1461)
    days %= 1461
    if days > 365:
        j_year += (days - 1) // 365
        days = (days - 1) % 365
    if days < 186:
        return j_year, 1 + days // 31, 1 + days % 31
    return j_year, 7 + (days - 186) // 30, 1 + (days - 186) % 30


def today_jalali():
    """تاریخ امروز به شمسی، به وقت تهران (ساعت سرور هر چه باشد، ۳:۳۰ جلوتر از گرینویچ)."""
    now = time.gmtime(time.time() + 3.5 * 3600)
    return gregorian_to_jalali(now.tm_year, now.tm_mon, now.tm_mday)


def claim_form_options():
    """
    هرچه فرم اعلام خسارت برای ساختن فهرست‌های کشویی لازم دارد. صفحه خودش چیزی حساب نمی‌کند.
      plateLetters : حروف پلاک
      months       : نام ماه‌ها با شماره‌شان
      years        : سال امسال و پارسال (حادثه نباید بیشتر از یک سال پیش باشد)
      today        : امروز، برای اینکه فرم از اول روی امروز باشد
      carTypes، carColors : گزینه‌های نوع و رنگ خودرو
    """
    year, month, day = today_jalali()
    return {
        'plateLetters': PLATE_LETTERS,
        'carTypes': CAR_TYPES,
        'carColors': CAR_COLORS,
        'months': [{'value': i + 1, 'name': MONTH_NAMES[i]} for i in range(12)],
        'years': [year, year - 1],
        'days': list(range(1, 32)),
        'today': {'year': year, 'month': month, 'day': day},
    }


def jalali_to_gregorian(year, month, day):
    """تاریخ شمسی را به میلادی تبدیل می‌کند (روش استاندارد). خروجی: (سال، ماه، روز)"""
    year += 1595
    days = -355668 + 365 * year + (year // 33) * 8 + ((year % 33) + 3) // 4 + day
    days += (month - 1) * 31 if month < 7 else (month - 7) * 30 + 186
    g_year = 400 * (days // 146097)
    days %= 146097
    if days > 36524:
        days -= 1
        g_year += 100 * (days // 36524)
        days %= 36524
        if days >= 365:
            days += 1
    g_year += 4 * (days // 1461)
    days %= 1461
    if days > 365:
        g_year += (days - 1) // 365
        days = (days - 1) % 365
    g_day = days + 1
    leap = (g_year % 4 == 0 and g_year % 100 != 0) or g_year % 400 == 0
    month_days = [0, 31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    g_month = 1
    while g_month <= 12 and g_day > month_days[g_month]:
        g_day -= month_days[g_month]
        g_month += 1
    return g_year, g_month, g_day


def check_accident_date(text):
    """
    تاریخ حادثه را به شکل ۱۴۰۵/۰۹/۲۰ می‌گیرد و چک می‌کند:
    درست باشد، در آینده نباشد و بیشتر از یک سال پیش نباشد.
    خروجی: تاریخ مرتب‌شده با رقم فارسی. اگر اشکال داشته باشد خطا می‌دهد.
    """
    parts = re.split(r'[/\-.\s]+', to_english_digits(clean_text(text)))
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        raise UserError(400, 'تاریخ حادثه را به شکل ۱۴۰۵/۰۹/۲۰ بنویسید.')
    year, month, day = (int(part) for part in parts)
    if year < 100:
        year += 1400                      # «۰۵/۰۹/۲۰» یعنی ۱۴۰۵
    if not (1300 <= year <= 1500 and 1 <= month <= 12 and day >= 1):
        raise UserError(400, 'تاریخ حادثه درست نیست. مثال درست: ۱۴۰۵/۰۹/۲۰')
    month_length = 31 if month <= 6 else 30
    if day > month_length:
        raise UserError(400, MONTH_NAMES[month - 1] + ' ' + to_persian_digits(month_length) +
                        ' روز دارد؛ روز حادثه را درست انتخاب کنید.')

    # مقایسه با امروزِ تهران: تاریخ‌های شمسی را می‌شود مثل عدد (سال، ماه، روز) مقایسه کرد
    today = today_jalali()
    if (year, month, day) > today:
        raise UserError(400, 'تاریخ حادثه نمی‌تواند در آینده باشد.')
    if (year, month, day) < (today[0] - 1, today[1], today[2]):
        raise UserError(400, 'حادثه بیشتر از یک سال پیش بوده است؛ برای این پرونده به شعبه بیمه مراجعه کنید.')
    return to_persian_digits('%04d/%02d/%02d' % (year, month, day))


def check_plate_parts(first, letter, middle, city):
    """
    پلاک ایرانی چهار بخش دارد: دو رقم، یک حرف، سه رقم، و دو رقم کد شهر (کنار کلمه «ایران»).
    هر بخش جدا چک می‌شود تا پیام خطا دقیق بگوید کدام بخش اشکال دارد.
    خروجی: پلاک به شکل «۱۲ ب ۳۴۵ ایران ۶۷».
    """
    first = to_english_digits(clean_text(first))
    middle = to_english_digits(clean_text(middle))
    city = to_english_digits(clean_text(city))
    letter = clean_text(letter)

    if not re.fullmatch(r'[1-9]\d', first):
        raise UserError(400, 'دو رقم اول پلاک را کامل وارد کنید (مثلاً ۱۲).')
    if letter not in PLATE_LETTERS:
        raise UserError(400, 'حرف پلاک را از فهرست انتخاب کنید.')
    if not re.fullmatch(r'[1-9]\d\d', middle):
        raise UserError(400, 'سه رقم وسط پلاک را کامل وارد کنید (مثلاً ۳۴۵).')
    if not re.fullmatch(r'[1-9]\d', city):
        raise UserError(400, 'کد شهر پلاک (دو رقم کنار «ایران») را وارد کنید (مثلاً ۶۷).')
    return to_persian_digits(first + ' ' + letter + ' ' + middle + ' ایران ' + city)


def check_plate(text):
    """پلاک نوشته‌شده در یک خط، مثل «۱۲ ب ۳۴۵ ایران ۶۷» یا «12ب345-67»؛ بخش‌هایش جدا و چک می‌شود."""
    text = to_english_digits(clean_text(text)).replace('ایران', ' ').replace('-', ' ')
    found = re.fullmatch(r'(\d{2})\s*(الف|[آ-ی])\s*(\d{3})\s*(\d{2})', ' '.join(text.split()))
    if not found:
        raise UserError(400, 'پلاک را کامل وارد کنید: دو رقم، حرف، سه رقم و کد شهر.')
    return check_plate_parts(*found.groups())


def split_plate(plate):
    """پلاک ذخیره‌شده را برای پر کردن دوباره فرم به چهار بخش برمی‌گرداند."""
    if not plate:
        return None
    parts = to_english_digits(plate).replace('ایران', ' ').split()
    if len(parts) != 4:
        return None
    return {'first': parts[0], 'letter': parts[1], 'middle': parts[2], 'city': parts[3]}


def split_date(text):
    """تاریخ ذخیره‌شده (۱۴۰۵/۰۹/۲۰) را برای پر کردن دوباره فرم به سال و ماه و روز عددی برمی‌گرداند."""
    if not text:
        return None
    parts = to_english_digits(text).split('/')
    return {'year': int(parts[0]), 'month': int(parts[1]), 'day': int(parts[2])}


def claim_is_editable(documents):
    """تا وقتی هیچ مدرکی برای بررسی فرستاده نشده، اطلاعات اعلام خسارت را می‌شود اصلاح کرد."""
    return all(doc['status'] == 'none' for doc in documents)


def make_insured_view(case_row, documents, status_code):
    """
    هرچه داشبورد بیمه‌گذار باید نشان بدهد، اینجا حساب می‌شود تا کد صفحه ساده بماند:
      stage    : شماره مرحله فعلی در نوار مراحل (۰ اعلام خسارت، ۱ بارگذاری، ۲ بررسی، ۳ نتیجه، ۴ همه تمام)
      message  : جمله زیر عنوان صفحه
      action   : دکمه اصلی صفحه (متن و آدرس)، یا None اگر کاری با کاربر نیست
      countText، countOk، hint : شمارنده بالای جدول مدارک و جمله پایین آن
    """
    total = len(documents)
    sent = sum(1 for doc in documents if doc['status'] != 'none')
    approved = sum(1 for doc in documents if doc['status'] == 'ok')
    rejected = sum(1 for doc in documents if doc['status'] == 'no')

    if status_code == 'claim':
        stage, message = 0, 'برای شروع رسیدگی، اول خسارت را اعلام کنید: خودرو، پلاک، تاریخ و محل حادثه.'
        action = {'text': 'اعلام خسارت ←', 'href': 'claim.html'}
    elif status_code == 'draft':
        stage, message = 1, 'بارگذاری مدارک را شروع کرده‌اید. ادامه دهید و در آخر «ارسال برای بررسی» را بزنید.'
        action = {'text': 'ادامه بارگذاری مدارک ←', 'href': 'upload.html'}
    elif status_code == 'none':
        stage, message = 1, 'خسارت شما ثبت شد. حالا هشت مدرک زیر را یکی‌یکی بارگذاری کنید.'
        action = {'text': 'بارگذاری مدارک ←', 'href': 'upload.html'}
    elif status_code == 'no':
        stage, message = 1, 'بعضی مدارک رد شده‌اند. دلیل هر کدام در جدول آمده است؛ آن‌ها را دوباره بارگذاری کنید.'
        action = {'text': 'بارگذاری دوباره مدارک ردشده ←', 'href': 'upload.html'}
    elif status_code == 'wait':
        stage, message = 2, 'مدارک شما رسیده و منتظر بررسی مدیر است. نتیجه همین‌جا نشان داده می‌شود.'
        action = None
    else:
        stage, message = 4, 'همه مدارک شما تأیید شد. پرونده برای پرداخت خسارت آماده است.'
        action = None

    if approved:
        count_text, count_ok = to_persian_digits(approved) + ' از ' + to_persian_digits(total) + ' مدرک تأیید شده', True
    else:
        count_text, count_ok = to_persian_digits(sent) + ' از ' + to_persian_digits(total) + ' مدرک فرستاده شده', False

    if status_code == 'claim':
        hint = 'بعد از اعلام خسارت، بارگذاری مدارک باز می‌شود.'
    elif rejected:
        hint = 'دلیل رد هر مدرک در جدول آمده است. فقط همان مدرک‌ها را دوباره بفرستید.'
    elif sent < total:
        hint = 'برای تکمیل پرونده، لطفاً تمام مدارک موردنیاز را بارگذاری کنید.'
    elif approved == total:
        hint = 'همه مدارک تأیید شده است.'
    else:
        hint = 'همه مدارک فرستاده شده و منتظر بررسی مدیر است.'

    return {'stage': stage, 'message': message, 'action': action,
            'countText': count_text, 'countOk': count_ok, 'hint': hint}


def case_to_dict(db, case_row, include_owner=False):
    """یک پرونده و همه مدارکش را به شکل قابل فرستادن درمی‌آورد."""
    documents = db.execute('SELECT * FROM documents WHERE case_id = ? ORDER BY id',
                           (case_row['id'],)).fetchall()
    if case_row['declared_at']:
        status_code, status_text = get_case_status(documents)
    else:
        status_code, status_text = 'claim', 'منتظر اعلام خسارت'

    # آخرین زمانی که فایلی فرستاده شده
    upload_times = [doc['uploaded_at'] for doc in documents if doc['uploaded_at'] and not doc['draft']]
    last_upload = max(upload_times) if upload_times else None

    result = {
        'id': case_row['id'],
        'tracking': case_row['tracking'],
        'car': case_row['car'] or 'هنوز ثبت نشده',
        'createdAt': case_row['created_at'],
        'declared': bool(case_row['declared_at']),
        # اطلاعات اعلام خسارت (اگر هنوز اعلام نشده، None)
        'claim': {
            'car': case_row['car'],
            'carType': case_row['car_type'],
            'carColor': case_row['car_color'],
            # برای نمایش در یک خط: «پژو ۲۰۶ تیپ ۵، سواری، سفید»
            'carText': '، '.join(part for part in (case_row['car'], case_row['car_type'], case_row['car_color']) if part),
            'plate': case_row['plate'],
            'plateParts': split_plate(case_row['plate']),         # برای پر کردن دوباره فرم
            'accidentDate': case_row['accident_date'],
            'dateParts': split_date(case_row['accident_date']),   # برای پر کردن دوباره فرم
            'place': case_row['accident_place'],
            'story': case_row['accident_story'],
            'declaredAt': case_row['declared_at'],
        } if case_row['declared_at'] else None,
        'claimEditable': claim_is_editable(documents),
        'lastUpload': last_upload,
        'status': status_code,
        'statusLabel': status_text,
        'documents': [document_to_dict(doc) for doc in documents],
        'view': make_insured_view(case_row, documents, status_code),   # آماده برای داشبورد بیمه‌گذار
    }

    # مدیر باید بداند پرونده مال کیست
    if include_owner:
        owner = db.execute('SELECT name, mobile, policy_number FROM users WHERE id = ?',
                           (case_row['user_id'],)).fetchone()
        result['owner'] = {'name': owner['name'], 'mobile': owner['mobile'],
                           'policyNumber': owner['policy_number'] or 'ثبت نشده'}

    return result


def detect_file_type(content):
    """نوع فایل را از چند بایت اولش تشخیص می‌دهد. خروجی: (نوع، پسوند) یا None"""
    for start_bytes, mime, extension in ALLOWED_FILE_TYPES:
        if content.startswith(start_bytes):
            if mime == 'image/webp' and content[8:12] != b'WEBP':
                continue
            return (mime, extension)
    return None


def used_storage():
    """جمع حجم همه فایل‌های ذخیره‌شده (به بایت)."""
    total = 0
    for file_name in os.listdir(UPLOAD_FOLDER):
        total += os.path.getsize(os.path.join(UPLOAD_FOLDER, file_name))
    return total


def hash_token(token):
    """کلید نشست را هم مثل رمز، هش‌شده ذخیره می‌کنیم."""
    return hashlib.sha256(token.encode()).hexdigest()


# =====================================================================
# بخش ۳: خطا
# هر جا مشکلی پیش بیاید (مثلاً رمز غلط) یک UserError می‌سازیم.
# کد وضعیت HTTP و پیام فارسی را با خودش دارد و همان برای سایت فرستاده می‌شود.
#   400 = درخواست اشتباه   401 = وارد نشده   403 = اجازه ندارد   404 = پیدا نشد
# =====================================================================

class UserError(Exception):
    def __init__(self, status_code, message):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


# =====================================================================
# بخش ۴: سرور وب
# هر درخواستی که از مرورگر می‌رسد، یک نمونه از کلاس RequestHandler جوابش را می‌دهد.
# =====================================================================

class RequestHandler(BaseHTTPRequestHandler):

    # ---------------- ابزارهای کمکی ----------------

    def log_message(self, text_format, *args):
        """ثبت هر درخواست در لاگ (بدون آدرس IP کاربر)."""
        print(time.strftime('%Y-%m-%d %H:%M:%S'), text_format % args, flush=True)

    def send_json(self, status_code, data, cookie=None):
        """جواب را به شکل JSON برای مرورگر می‌فرستد. اگر cookie داده شود، آن را هم می‌فرستد."""
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        if cookie:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def read_body(self, max_size):
        """بدنه درخواست (اطلاعاتی که مرورگر فرستاده) را می‌خواند."""
        size = int(self.headers.get('Content-Length') or 0)
        if size > max_size:
            raise UserError(413, 'حجم فایل بیشتر از حد مجاز است (هر فایل حداکثر ۱۰ مگابایت).')
        if size == 0:
            return b''
        return self.rfile.read(size)

    def read_json(self):
        """بدنه درخواست را از JSON به دیکشنری پایتون تبدیل می‌کند."""
        body = self.read_body(64 * 1024)
        if not body:
            return {}
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            raise UserError(400, 'درخواست نامعتبر است.')

    def check_request_comes_from_our_site(self):
        """
        امنیت (CSRF): درخواست‌هایی که چیزی را تغییر می‌دهند فقط از خود سایت ما پذیرفته می‌شوند،
        تا سایت دیگری نتواند به جای کاربر کاری انجام دهد.
        """
        origin = self.headers.get('Origin')
        host = self.headers.get('Host')
        if origin and urlparse(origin).netloc != host:
            raise UserError(403, 'درخواست از منبع نامعتبر.')

    def make_login_cookie(self, token, seconds):
        """
        کوکی ورود: یک رشته تصادفی که مرورگر نگه می‌دارد و با هر درخواست برمی‌گرداند.
        HttpOnly یعنی جاوااسکریپت صفحه نمی‌تواند آن را بخواند (امن‌تر).
        Secure یعنی فقط روی https فرستاده شود.
        """
        cookie = 'cf_session=' + token + '; Path=/; Max-Age=' + str(seconds) + '; HttpOnly; SameSite=Lax'
        if self.headers.get('X-Forwarded-Proto') == 'https':
            cookie += '; Secure'
        return cookie

    def start_login(self, db, user_id):
        """یک نشست ورود تازه می‌سازد و کوکی آن را برمی‌گرداند."""
        token = secrets.token_urlsafe(32)
        expires = int(time.time()) + LOGIN_DAYS * 24 * 3600
        db.execute('DELETE FROM sessions WHERE expires_at < ?', (int(time.time()),))   # پاک کردن نشست‌های کهنه
        db.execute('INSERT INTO sessions VALUES (?, ?, ?)', (hash_token(token), user_id, expires))
        return self.make_login_cookie(token, LOGIN_DAYS * 24 * 3600)

    def get_logged_in_user(self, db, required_role=None):
        """
        از روی کوکی می‌فهمد چه کسی وارد شده. اگر کسی وارد نشده باشد خطای 401 می‌دهد.
        اگر required_role داده شود و نقش کاربر فرق کند، خطای 403 می‌دهد.
        """
        cookies = SimpleCookie(self.headers.get('Cookie') or '')
        if 'cf_session' not in cookies:
            raise UserError(401, 'لطفاً دوباره وارد شوید.')
        token = cookies['cf_session'].value

        user = db.execute(
            'SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id '
            'WHERE sessions.token_hash = ? AND sessions.expires_at > ?',
            (hash_token(token), int(time.time()))).fetchone()

        if user is None:
            raise UserError(401, 'نشست شما تمام شده است. لطفاً دوباره وارد شوید.')
        if required_role and user['role'] != required_role:
            raise UserError(403, 'به این بخش دسترسی ندارید.')
        return user

    def user_to_dict(self, user):
        """اطلاعات کاربر برای فرستادن به سایت (بدون هش رمز!)."""
        return {'id': user['id'], 'name': user['name'], 'nationalId': user['national_id'],
                'mobile': user['mobile'], 'role': user['role']}

    # ---------------- مسیریابی: هر آدرس به کدام تابع برود ----------------

    def do_GET(self):
        self.handle_request('GET')

    def do_POST(self):
        self.handle_request('POST')

    def handle_request(self, method):
        path = urlparse(self.path).path.rstrip('/')   # آدرس بدون ?... و بدون / آخر
        parts = path.split('/')                       # مثلاً ['', 'api', 'manager', 'cases', '2', 'review']

        try:
            if method == 'POST':
                self.check_request_comes_from_our_site()

            if method == 'POST' and path == '/api/register':
                self.register()
            elif method == 'POST' and path == '/api/login':
                self.login()
            elif method == 'POST' and path == '/api/logout':
                self.logout()
            elif method == 'GET' and path == '/api/me':
                self.who_am_i()
            elif method == 'GET' and path == '/api/my-case':
                self.my_case()
            elif method == 'GET' and path == '/api/claim-form':
                self.send_json(200, {'ok': True, 'options': claim_form_options()})
            elif method == 'POST' and path == '/api/my-case/claim':
                self.save_claim()
            elif method == 'POST' and path == '/api/my-case/documents':
                self.upload_documents()
            elif method == 'POST' and len(parts) == 5 and parts[2:4] == ['my-case', 'documents'] and parts[4] in DOCUMENT_TYPES:
                self.upload_one_document(parts[4])
            elif method == 'POST' and path == '/api/my-case/submit':
                self.submit_case()
            elif method == 'GET' and path == '/api/manager/cases':
                self.manager_case_list()
            # آدرس‌هایی که شماره دارند: /api/files/5 و /api/manager/cases/2 و .../2/review
            elif method == 'GET' and len(parts) == 4 and parts[2] == 'files' and parts[3].isdigit():
                self.send_file(int(parts[3]))
            elif method == 'GET' and len(parts) == 5 and parts[2:4] == ['manager', 'cases'] and parts[4].isdigit():
                self.manager_case_detail(int(parts[4]))
            elif (method == 'POST' and len(parts) == 6 and parts[2:4] == ['manager', 'cases']
                  and parts[4].isdigit() and parts[5] == 'review'):
                self.save_review(int(parts[4]))
            else:
                raise UserError(404, 'پیدا نشد.')

        except UserError as error:
            # خطاهایی که خودمان پیش‌بینی کرده‌ایم: پیامشان برای کاربر فرستاده می‌شود
            self.send_json(error.status_code, {'ok': False, 'error': error.message})
        except Exception as error:
            # خطای پیش‌بینی‌نشده: جزئیات فقط در لاگ سرور، به کاربر یک پیام کلی
            print('ERROR', repr(error), flush=True)
            self.send_json(500, {'ok': False, 'error': 'خطای سرور. دوباره امتحان کنید.'})

    # ---------------- ثبت‌نام، ورود، خروج ----------------

    def register(self):
        data = self.read_json()
        name = str(data.get('name', '')).strip()
        national_id = str(data.get('nationalId', '')).strip()
        mobile = str(data.get('mobile', '')).strip()
        password = str(data.get('password', ''))
        role = data.get('role')
        manager_code = str(data.get('managerCode', '')).strip()
        policy_number = None

        # چک اطلاعات (سایت هم چک می‌کند، ولی سرور نباید به سایت اعتماد کند)
        if len(name) < 3 or len(name) > 60:
            raise UserError(400, 'نام و نام خانوادگی را کامل وارد کنید.')
        if not re.fullmatch(r'\d{10}', national_id):
            raise UserError(400, 'کد ملی باید ۱۰ رقم باشد.')
        if not re.fullmatch(r'09\d{9}', mobile):
            raise UserError(400, 'شماره موبایل باید ۱۱ رقم باشد و با 09 شروع شود.')
        if len(password) < 6 or len(password) > 100:
            raise UserError(400, 'رمز عبور باید حداقل ۶ حرف باشد.')
        if role not in ('insured', 'manager'):
            raise UserError(400, 'نقش را انتخاب کنید.')
        if role == 'manager' and not hmac.compare_digest(manager_code, MANAGER_CODE):
            raise UserError(403, 'کد مدیر درست نیست. این کد را از مسئول سامانه بگیرید.')
        if role == 'insured':
            # بیمه‌گذار باید شماره بیمه‌نامه بدنه خودرو را بدهد
            policy_number = check_policy_number(data.get('policyNumber'))

        with database_lock, open_database() as db:
            if find_user_by_national_id(db, national_id) is not None:
                raise UserError(409, 'با این کد ملی قبلاً ثبت‌نام شده است. از صفحه ورود وارد شوید.')
            if find_user_by_mobile(db, mobile) is not None:
                raise UserError(409, 'با این شماره قبلاً ثبت‌نام شده است. از صفحه ورود وارد شوید.')
            user_id = create_user(db, name, national_id, mobile, role, password, policy_number)
            user = db.execute('SELECT * FROM users WHERE id = ?', (user_id,)).fetchone()
            cookie = self.start_login(db, user_id)   # بعد از ثبت‌نام، کاربر خودکار وارد می‌شود

        self.send_json(200, {'ok': True, 'user': self.user_to_dict(user)}, cookie)

    def login(self):
        data = self.read_json()
        # کاربر می‌تواند کد ملی (۱۰ رقم) یا شماره موبایل (۱۱ رقم، شروع با 09) بزند
        username = str(data.get('username', '')).strip()
        password = str(data.get('password', ''))
        role = data.get('role')

        with database_lock, open_database() as db:
            if re.fullmatch(r'\d{10}', username):
                user = find_user_by_national_id(db, username)
            elif re.fullmatch(r'09\d{9}', username):
                user = find_user_by_mobile(db, username)
            else:
                raise UserError(400, 'کد ملی (۱۰ رقم) یا شماره موبایل (۱۱ رقم) را درست وارد کنید.')

            if user is None:
                raise UserError(404, 'با این کد ملی یا شماره هنوز ثبت‌نام نشده است. از لینک «ثبت‌نام» حساب بسازید.')
            if not is_password_correct(password, user['pw_hash']):
                time.sleep(0.5)   # کمی مکث تا امتحان کردن رمزهای زیاد کند شود
                raise UserError(401, 'رمز عبور درست نیست.')
            if role and user['role'] != role:
                role_fa = 'مدیر' if user['role'] == 'manager' else 'بیمه‌گذار'
                raise UserError(400, 'این شماره به‌عنوان «' + role_fa + '» ثبت‌نام کرده است. نقش درست را انتخاب کنید.')
            cookie = self.start_login(db, user['id'])

        self.send_json(200, {'ok': True, 'user': self.user_to_dict(user)}, cookie)

    def logout(self):
        cookies = SimpleCookie(self.headers.get('Cookie') or '')
        if 'cf_session' in cookies:
            with database_lock, open_database() as db:
                db.execute('DELETE FROM sessions WHERE token_hash = ?', (hash_token(cookies['cf_session'].value),))
        # کوکی با عمر صفر = پاک شدن کوکی در مرورگر
        self.send_json(200, {'ok': True}, self.make_login_cookie('', 0))

    def who_am_i(self):
        with open_database() as db:
            user = self.get_logged_in_user(db)
        self.send_json(200, {'ok': True, 'user': self.user_to_dict(user)})

    # ---------------- بیمه‌گذار ----------------

    def my_case(self):
        with open_database() as db:
            user = self.get_logged_in_user(db, 'insured')
            case_row = db.execute('SELECT * FROM cases WHERE user_id = ?', (user['id'],)).fetchone()
            documents = db.execute('SELECT * FROM documents WHERE case_id = ? ORDER BY id',
                                   (case_row['id'],)).fetchall()
            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row),
                                 'profile': make_profile(user),                                   # مشخصات من
                                 'notifications': make_notifications(user, case_row, documents)})  # اعلان‌ها

    def read_uploaded_files(self):
        """
        فایل‌هایی که مرورگر فرستاده را می‌خواند و چک می‌کند.
        خروجی: دیکشنری {نوع مدرک: (نام فایل، محتوا، نوع فایل، پسوند)}
        """
        content_type = self.headers.get('Content-Type', '')
        if not content_type.startswith('multipart/form-data'):
            raise UserError(400, 'فرم بارگذاری نامعتبر است.')

        body = self.read_body(MAX_REQUEST_SIZE)
        # فرمت multipart مثل ایمیل است؛ با کتابخانه email خوانده می‌شود
        message = BytesParser(policy=email_policy).parsebytes(
            b'Content-Type: ' + content_type.encode() + b'\r\nMIME-Version: 1.0\r\n\r\n' + body)

        files = {}
        for part in message.iter_parts():
            field_name = part.get_param('name', header='content-disposition')   # مثلاً nationalCard
            file_name = part.get_filename()
            if field_name not in DOCUMENT_TYPES or not file_name:
                continue

            content = part.get_payload(decode=True) or b''
            if not content:
                continue
            title = DOCUMENT_TYPES[field_name]

            if len(content) > MAX_FILE_SIZE:
                raise UserError(413, 'فایل «' + title + '» بیشتر از ۱۰ مگابایت است.')

            found_type = detect_file_type(content)
            if found_type is None:
                raise UserError(400, 'فایل «' + title + '» باید عکس JPG، PNG یا WEBP یا فایل PDF باشد.')

            safe_name = os.path.basename(file_name)[:120]   # فقط اسم فایل، بدون مسیر
            files[field_name] = (safe_name, content, found_type[0], found_type[1])

        if not files:
            raise UserError(400, 'هیچ فایلی انتخاب نشده است.')
        return files

    def upload_documents(self):
        """
        مدارک فرستاده‌شده را ذخیره می‌کند. فقط مدارکی که «بارگذاری نشده» یا «رد شده» هستند
        قبول می‌شوند، و همه آن‌ها باید با هم فرستاده شوند.
        """
        with open_database() as db:
            user = self.get_logged_in_user(db, 'insured')
            self.get_declared_case(db, user)

        files = self.read_uploaded_files()

        total_new_size = sum(len(item[1]) for item in files.values())
        if used_storage() + total_new_size > MAX_TOTAL_STORAGE:
            raise UserError(507, 'فضای ذخیره سرور پر است. به مسئول سامانه خبر دهید.')

        with database_lock, open_database() as db:
            case_row = db.execute('SELECT * FROM cases WHERE user_id = ?', (user['id'],)).fetchone()
            documents = db.execute('SELECT * FROM documents WHERE case_id = ? ORDER BY id', (case_row['id'],)).fetchall()

            # مدارکی که الان باید فرستاده شوند
            needed = [doc for doc in documents if doc['status'] in ('none', 'no')]

            # همه آن‌ها فرستاده شده‌اند؟
            missing_titles = [DOCUMENT_TYPES[doc['type']] for doc in needed if doc['type'] not in files]
            if missing_titles:
                raise UserError(400, 'این مدارک هنوز انتخاب نشده‌اند: ' + '، '.join(missing_titles))

            now = int(time.time())
            for doc in needed:
                file_name, content, mime, extension = files[doc['type']]

                # ذخیره فایل با یک نام تصادفی (نه نامی که کاربر داده)
                stored_name = str(case_row['id']) + '-' + doc['type'] + '-' + secrets.token_hex(8) + extension
                with open(os.path.join(UPLOAD_FOLDER, stored_name), 'wb') as output:
                    output.write(content)

                # وضعیت مدرک می‌شود «منتظر بررسی»
                db.execute(
                    "UPDATE documents SET status = 'wait', draft = 0, file_name = ?, stored = ?, mime = ?, size = ?, "
                    "reason = NULL, uploaded_at = ?, reviewed_at = NULL, reviewed_by = NULL WHERE id = ?",
                    (file_name, stored_name, mime, len(content), now, doc['id']))

                # اگر قبلاً فایلی داشت (مدرک ردشده)، فایل قدیمی پاک شود
                if doc['stored']:
                    old_file = os.path.join(UPLOAD_FOLDER, doc['stored'])
                    if os.path.exists(old_file):
                        os.remove(old_file)

            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row)})

    def save_claim(self):
        """
        فرم «اعلام خسارت» را ذخیره می‌کند. همه چک‌ها اینجاست، نه در صفحه:
        خودرو (نام، نوع و رنگ)، پلاک، تاریخ حادثه، محل حادثه و شرح کوتاه.
        تا وقتی مدرکی برای بررسی فرستاده نشده، دوباره فرستادن فرم یعنی اصلاح اطلاعات.
        """
        data = self.read_json()
        car = clean_text(data.get('car'))
        place = clean_text(data.get('place'))
        story = clean_text(data.get('story'))

        car_type = clean_text(data.get('carType'))
        car_color = clean_text(data.get('carColor'))

        if not 2 <= len(car) <= 40:
            raise UserError(400, 'نام و مدل خودرو را بنویسید (مثلاً پژو ۲۰۶ تیپ ۵).')
        if car_type not in CAR_TYPES:
            raise UserError(400, 'نوع خودرو را از فهرست انتخاب کنید.')
        if car_color not in CAR_COLORS:
            raise UserError(400, 'رنگ خودرو را از فهرست انتخاب کنید.')
        # پلاک: یا چهار بخش جدا (فرم سایت)، یا یک خط متن
        if 'plateFirst' in data:
            plate = check_plate_parts(data.get('plateFirst'), data.get('plateLetter'),
                                      data.get('plateMiddle'), data.get('plateCity'))
        else:
            plate = check_plate(data.get('plate'))

        # تاریخ: یا سال و ماه و روز جدا (فهرست‌های کشویی سایت)، یا یک خط متن
        if 'accidentYear' in data:
            accident_date = check_accident_date('%s/%s/%s' % (data.get('accidentYear'), data.get('accidentMonth'),
                                                              data.get('accidentDay')))
        else:
            accident_date = check_accident_date(data.get('accidentDate'))
        if not 5 <= len(place) <= 120:
            raise UserError(400, 'محل حادثه را بنویسید (شهر و خیابان).')
        if not 10 <= len(story) <= 600:
            raise UserError(400, 'در یکی دو جمله بنویسید حادثه چطور اتفاق افتاد (حداقل ۱۰ حرف).')

        with database_lock, open_database() as db:
            user = self.get_logged_in_user(db, 'insured')
            case_row = db.execute('SELECT * FROM cases WHERE user_id = ?', (user['id'],)).fetchone()
            documents = db.execute('SELECT * FROM documents WHERE case_id = ?', (case_row['id'],)).fetchall()
            if case_row['declared_at'] and not claim_is_editable(documents):
                raise UserError(400, 'مدارک این پرونده برای بررسی فرستاده شده و اطلاعات خسارت دیگر قابل تغییر نیست.')

            declared_at = case_row['declared_at'] or int(time.time())
            db.execute('UPDATE cases SET car = ?, car_type = ?, car_color = ?, plate = ?, accident_date = ?, '
                       'accident_place = ?, accident_story = ?, declared_at = ? WHERE id = ?',
                       (car, car_type, car_color, plate, accident_date, place, story, declared_at, case_row['id']))
            case_row = db.execute('SELECT * FROM cases WHERE id = ?', (case_row['id'],)).fetchone()
            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row)})

    def get_declared_case(self, db, user):
        """پرونده بیمه‌گذار را برمی‌گرداند؛ اگر هنوز خسارت را اعلام نکرده، اجازه بارگذاری مدرک نمی‌دهد."""
        case_row = db.execute('SELECT * FROM cases WHERE user_id = ?', (user['id'],)).fetchone()
        if not case_row['declared_at']:
            raise UserError(409, 'اول خسارت را اعلام کنید، بعد مدارک را بفرستید.')
        return case_row

    def upload_one_document(self, document_type):
        """
        بارگذاری یک مدرک به‌تنهایی (مرحله‌به‌مرحله). فایل خام در بدنه درخواست می‌آید
        و نامش در سربرگ X-File-Name. مدرک «پیش‌نویس» می‌شود تا وقتی کاربر «ارسال برای بررسی» را بزند.
        """
        with open_database() as db:
            user = self.get_logged_in_user(db, 'insured')
            self.get_declared_case(db, user)

        title = DOCUMENT_TYPES[document_type]
        content = self.read_body(MAX_FILE_SIZE)
        if not content:
            raise UserError(400, 'فایلی برای «' + title + '» انتخاب نشده است.')
        found_type = detect_file_type(content)
        if found_type is None:
            raise UserError(400, 'فایل «' + title + '» باید عکس JPG، PNG یا WEBP یا فایل PDF باشد.')
        if used_storage() + len(content) > MAX_TOTAL_STORAGE:
            raise UserError(507, 'فضای ذخیره سرور پر است. به مسئول سامانه خبر دهید.')

        file_name = unquote(self.headers.get('X-File-Name') or '') or (document_type + found_type[1])
        file_name = os.path.basename(file_name.replace('\\', '/'))[:120]

        with database_lock, open_database() as db:
            case_row = db.execute('SELECT * FROM cases WHERE user_id = ?', (user['id'],)).fetchone()
            doc = db.execute('SELECT * FROM documents WHERE case_id = ? AND type = ?',
                             (case_row['id'], document_type)).fetchone()
            if doc['status'] in ('wait', 'ok'):
                raise UserError(400, '«' + title + '» قبلاً فرستاده شده و لازم نیست دوباره بارگذاری شود.')

            stored_name = str(case_row['id']) + '-' + document_type + '-' + secrets.token_hex(8) + found_type[1]
            with open(os.path.join(UPLOAD_FOLDER, stored_name), 'wb') as output:
                output.write(content)

            # وضعیت (بارگذاری نشده یا رد شده) و دلیل رد می‌ماند تا وقت «ارسال برای بررسی»
            db.execute('UPDATE documents SET draft = 1, file_name = ?, stored = ?, mime = ?, size = ?, uploaded_at = ? '
                       'WHERE id = ?', (file_name, stored_name, found_type[0], len(content), int(time.time()), doc['id']))

            if doc['stored']:   # فایل قبلی (پیش‌نویس قبلی یا مدرک ردشده) پاک شود
                old_file = os.path.join(UPLOAD_FOLDER, doc['stored'])
                if os.path.exists(old_file):
                    os.remove(old_file)

            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row)})

    def submit_case(self):
        """همه مدارک پیش‌نویس را برای بررسی مدیر می‌فرستد؛ فقط وقتی هیچ مدرکی جا نمانده باشد."""
        with database_lock, open_database() as db:
            user = self.get_logged_in_user(db, 'insured')
            case_row = self.get_declared_case(db, user)
            documents = db.execute('SELECT * FROM documents WHERE case_id = ? ORDER BY id', (case_row['id'],)).fetchall()

            missing = [DOCUMENT_TYPES[doc['type']] for doc in documents
                       if doc['status'] in ('none', 'no') and not doc['draft']]
            if missing:
                raise UserError(400, 'این مدارک هنوز بارگذاری نشده‌اند: ' + '، '.join(missing))
            if not any(doc['draft'] for doc in documents):
                raise UserError(400, 'مدرک تازه‌ای برای فرستادن نیست.')

            now = int(time.time())
            db.execute("UPDATE documents SET status = 'wait', draft = 0, reason = NULL, uploaded_at = ?, "
                       "reviewed_at = NULL, reviewed_by = NULL WHERE case_id = ? AND draft = 1", (now, case_row['id']))
            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row)})

    def send_file(self, document_id):
        """فایل یک مدرک را نشان می‌دهد؛ فقط به صاحب پرونده یا مدیر."""
        with open_database() as db:
            user = self.get_logged_in_user(db)
            doc = db.execute(
                'SELECT documents.*, cases.user_id FROM documents JOIN cases ON cases.id = documents.case_id '
                'WHERE documents.id = ?', (document_id,)).fetchone()

        if doc is None or not doc['stored']:
            raise UserError(404, 'فایل پیدا نشد.')
        if user['role'] != 'manager' and doc['user_id'] != user['id']:
            raise UserError(403, 'به این فایل دسترسی ندارید.')

        with open(os.path.join(UPLOAD_FOLDER, doc['stored']), 'rb') as input_file:
            content = input_file.read()

        self.send_response(200)
        self.send_header('Content-Type', doc['mime'])
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Content-Disposition', 'inline')        # در مرورگر باز شود، دانلود نشود
        self.send_header('X-Content-Type-Options', 'nosniff')    # مرورگر نوع فایل را حدس نزند
        self.send_header('Cache-Control', 'private, max-age=300')
        self.end_headers()
        self.wfile.write(content)

    # ---------------- مدیر ----------------

    def manager_case_list(self):
        """فهرست پرونده‌هایی که حداقل یک بار مدرک فرستاده‌اند، جدیدترین اول."""
        with open_database() as db:
            self.get_logged_in_user(db, 'manager')
            all_cases = db.execute('SELECT * FROM cases').fetchall()
            case_list = [case_to_dict(db, row, include_owner=True) for row in all_cases]

        sent_cases = [item for item in case_list if item['lastUpload']]
        sent_cases.sort(key=lambda item: item['lastUpload'], reverse=True)

        stats = {'wait': 0, 'done': 0, 'all': len(sent_cases)}
        for item in sent_cases:
            if item['status'] == 'wait':
                stats['wait'] += 1
            elif item['status'] in ('ok', 'no'):
                stats['done'] += 1
            del item['documents']   # در فهرست، جزئیات مدارک لازم نیست

        self.send_json(200, {'ok': True, 'stats': stats, 'cases': sent_cases})

    def manager_case_detail(self, case_id):
        with open_database() as db:
            self.get_logged_in_user(db, 'manager')
            case_row = db.execute('SELECT * FROM cases WHERE id = ?', (case_id,)).fetchone()
            if case_row is None:
                raise UserError(404, 'پرونده پیدا نشد.')
            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row, include_owner=True)})

    def save_review(self, case_id):
        """
        نتیجه بررسی مدیر را ثبت می‌کند.
        مرورگر این را می‌فرستد: {"decisions": {"شماره مدرک": {"status": "ok" یا "no", "reason": "..."}}}
        برای همه مدارک «منتظر بررسی» باید تصمیم آمده باشد، و هر رد باید دلیل داشته باشد.
        """
        data = self.read_json()
        decisions = data.get('decisions')
        if not isinstance(decisions, dict) or not decisions:
            raise UserError(400, 'برای هر مدرک «تأیید» یا «رد» را انتخاب کنید.')

        with database_lock, open_database() as db:
            manager = self.get_logged_in_user(db, 'manager')
            waiting_documents = db.execute(
                "SELECT * FROM documents WHERE case_id = ? AND status = 'wait'", (case_id,)).fetchall()
            if not waiting_documents:
                raise UserError(400, 'این پرونده مدرکی منتظر بررسی ندارد.')

            # اول همه را چک می‌کنیم، بعد ذخیره؛ تا اگر یکی اشکال داشت، هیچ‌کدام نصفه ذخیره نشود
            checked = []
            for doc in waiting_documents:
                decision = decisions.get(str(doc['id'])) or {}
                status = decision.get('status')
                reason = str(decision.get('reason') or '').strip()[:300]
                title = DOCUMENT_TYPES[doc['type']]

                if status not in ('ok', 'no'):
                    raise UserError(400, 'برای «' + title + '» تأیید یا رد را انتخاب کنید.')
                if status == 'no' and len(reason) < 3:
                    raise UserError(400, 'دلیل رد «' + title + '» را بنویسید.')
                if status == 'ok':
                    reason = None
                checked.append((status, reason, doc['id']))

            now = int(time.time())
            for status, reason, document_id in checked:
                db.execute('UPDATE documents SET status = ?, reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?',
                           (status, reason, now, manager['id'], document_id))

            case_row = db.execute('SELECT * FROM cases WHERE id = ?', (case_id,)).fetchone()
            self.send_json(200, {'ok': True, 'case': case_to_dict(db, case_row, include_owner=True)})


# =====================================================================
# بخش ۵: شروع برنامه
# =====================================================================

def main():
    create_tables()
    server = ThreadingHTTPServer((HOST, PORT), RequestHandler)   # چند درخواست هم‌زمان
    server.daemon_threads = True
    print('ClaimFlow API on http://' + HOST + ':' + str(PORT) + '  data=' + DATA_FOLDER, flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()

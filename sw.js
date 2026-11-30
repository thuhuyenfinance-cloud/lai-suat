/* Service worker bản điện thoại (MO_TA 3, 5.7 – phiên 12). Đặt NGAY GỐC kho Pages, cùng chỗ index.html:
   phạm vi service worker = thư mục chứa sw.js (Pages không cho đặt header Service-Worker-Allowed).

   - Vỏ index.html: LẤY MẠNG TRƯỚC (cache 'no-cache' → luôn hỏi lại GitHub), chờ tối đa CHO_MANG ms;
     tải được → ghi đè bản lưu; mất mạng / mạng chập chờn quá lâu / lỗi máy chủ → dùng bản lưu.
     Nhờ vậy đăng index.html mới là điện thoại nhận ngay lần mở có mạng, không cần đổi sw.js.
   - manifest + biểu tượng: trả bản lưu, tải lại ngầm.
   - du_lieu.mahoa (và mọi thứ khác): KHÔNG chặn, KHÔNG lưu – đi thẳng ra mạng; app đã lưu bản mã hóa ở IndexedDB
     và tự quyết bản nào mới hơn (dien_thoai.js). Lưu ở đây sẽ làm app tưởng "có mạng" mà nhận bản cũ.

   Đổi PHIEN_BAN khi sửa file này hoặc manifest / biểu tượng (build.py đọc số này, trang xuất nhắc tải lại các file PWA).
   Không có địa chỉ mạng tuyệt đối: mọi đường dẫn tương đối theo vị trí sw.js. */
'use strict';

var PHIEN_BAN = 'pwa-1';
var TIEN_TO = 'tracuu-ls-';
var TEN_KHO = TIEN_TO + PHIEN_BAN;
var CHO_MANG = 5000;

// Khóa lưu vỏ: một khóa duy nhất cho cả "./" và "index.html" (cùng một trang)
var KHOA_VO = new URL('index.html', self.registration.scope).href;
var TINH = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']
  .map(function (f) { return new URL(f, self.registration.scope).href; });

function tai_vo() {
  // URL không kèm ?…: tải đúng vỏ, không qua bộ nhớ đệm HTTP cũ
  return fetch(KHOA_VO, { cache: 'no-cache', credentials: 'same-origin' });
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(TEN_KHO).then(function (kho) {
    return tai_vo().then(function (r) {
      if (!r.ok) throw new Error('không tải được index.html (' + r.status + ')');
      return kho.put(KHOA_VO, r);
    }).then(function () {
      // Biểu tượng thiếu không chặn cài đặt – chỉ vỏ là bắt buộc để mở offline
      return Promise.all(TINH.map(function (u) {
        return fetch(u, { cache: 'no-cache' }).then(function (r) { if (r.ok) return kho.put(u, r); }, function () {});
      }));
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  // Xóa kho của phiên bản cũ (chỉ kho mang tiền tố của app này)
  e.waitUntil(caches.keys().then(function (ds) {
    return Promise.all(ds.filter(function (k) { return k.indexOf(TIEN_TO) === 0 && k !== TEN_KHO; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Vỏ = "./" hoặc "index.html" (bỏ qua ?…); trang khác trong kho không chặn
function la_vo(url) {
  var goc = url.origin + url.pathname;
  return goc === KHOA_VO || goc === self.registration.scope;
}

function tra_vo(e) {
  var mang = tai_vo().then(function (r) {
    if (r.ok) {
      var ban = r.clone();
      return caches.open(TEN_KHO).then(function (kho) { return kho.put(KHOA_VO, ban); }).then(function () { return r; });
    }
    return r;
  });
  e.waitUntil(mang.catch(function () {}));
  return new Promise(function (xong) {
    var da_tra = false;
    var tra = function (r) { if (!da_tra && r) { da_tra = true; clearTimeout(gio); xong(r); } };
    var ban_luu = function () { return caches.match(KHOA_VO, { cacheName: TEN_KHO }); };
    // Mạng chậm quá CHO_MANG → dùng bản lưu nếu có; chưa có bản lưu thì cứ chờ mạng
    var gio = setTimeout(function () { ban_luu().then(tra); }, CHO_MANG);
    mang.then(function (r) {
      if (r.ok) return tra(r);
      // Lỗi máy chủ (404, 5xx): có bản lưu thì dùng, không thì trả nguyên lỗi
      return ban_luu().then(function (c) { tra(c || r); });
    }, function () {
      return ban_luu().then(function (c) { tra(c || Response.error()); });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || url.href.indexOf(self.registration.scope) !== 0) return;
  if (la_vo(url)) { e.respondWith(tra_vo(e)); return; }
  var goc = url.origin + url.pathname;
  if (TINH.indexOf(goc) >= 0) {
    // Bản lưu trước, tải lại ngầm
    var moi = fetch(goc, { cache: 'no-cache' }).then(function (r) {
      if (r.ok) { var b = r.clone(); caches.open(TEN_KHO).then(function (k) { k.put(goc, b); }); }
      return r;
    });
    e.waitUntil(moi.catch(function () {}));
    e.respondWith(caches.match(goc, { cacheName: TEN_KHO }).then(function (c) { return c || moi; }));
  }
  // Còn lại (du_lieu.mahoa…): không gọi respondWith → trình duyệt tải bình thường, không lưu
});

# İlmek

Örgü ve tığ işi için ücretsiz, reklamsız, kayıtsız ve internetsiz çalışan araç kutusu.
A free, ad-free, account-free and offline toolkit for knitting and crochet.

[Türkçe](#türkçe) · [English](#english)

## English

### What it is

İlmek is a progressive web app (PWA) that runs entirely in the browser, on a phone or a
computer. It needs no server, no account, no network and no artificial intelligence. Every
calculation is plain JavaScript running on the device, and the whole application is cached
by a service worker so it opens again offline, without internet.

### Tools

Nine calculators and five workshop tools, each on its own route:

- `#/increase` — even increases: spread K increases over N stitches and get the row text.
- `#/decrease` — even decreases: the same idea in reverse.
- `#/gauge` — from a 10 cm swatch to the stitches and rows a size needs.
- `#/scale` — rescale a pattern's stitch counts for a different gauge.
- `#/yarn` — how many balls of yarn a project needs, and what is left over.
- `#/motifs` — how many blanket motifs fit, with and without gaps.
- `#/needles` — needle and hook size converter (mm, US, old UK, Japanese).
- `#/yarn-weights` — yarn weight classes, from lace to jumbo, with suggested needle sizes.
- `#/duration` — how long a piece takes from its stitches, rows, your pace and sitting length.
- `#/counter` — several row counters with names, saved on the device.
- `#/amigurumi` — round-by-round instructions for a sphere, an ellipse or a cylinder.
- `#/converter` — pattern term translator between thirteen dictionaries.
- `#/checker` — stitch count checker: paste a row, see what it adds up to.
- `#/chart` — pattern chart editor with a colour palette, symbols, PNG export and printing.
- `#/about` — what the project is and which data still awaits human review.
- `#/privacy` — what is stored, and what is not.

### Run it

Only a browser is needed to use the app, and Node.js 18 or newer to run the checks.
There is no build step and no external dependencies: the files are served as they are.

ES modules and `fetch` do not work from `file://`, so serve the project root over HTTP.
Python's built-in server is enough:

```sh
python -m http.server 8000
```

On Windows the launcher is usually `py -m http.server 8000`. Then open
<http://localhost:8000>. The service worker also needs `localhost` or HTTPS; opening
`index.html` directly will show a page without data files.

### Tests and integrity check

```sh
node --test tests/
node scripts/kontrol.js
```

The first command runs the whole Node test suite; the second checks that every JSON file
parses, that all interface languages share the same keys and placeholders, that every file
named in `index.html` and `sw.js` exists, and that every term record has its mandatory
fields. The check exits with code 0 when the project is clean and 1 otherwise.

### Layout

- `index.html` — the application shell.
- `manifest.webmanifest` — PWA definition.
- `sw.js` — service worker that keeps the app on the device.
- `css/` — styles, light and dark through `prefers-color-scheme`.
- `js/core/` — pure calculation functions. No DOM, no browser, no network; this is what
  the tests target.
- `js/ui/` — screens; they only read the DOM and call the core.
- `js/i18n.js` — interface language selection and message lookup.
- `data/i18n/` — interface texts, one JSON file per language.
- `data/terimler/` — the knitting term dictionary: concepts plus one file per language.
- `data/tablolar/` — needle, hook and yarn weight tables.
- `tests/` — `node --test` files.
- `scripts/kontrol.js` — the integrity check described above.

### Contributing

The project has a few hard rules; a change that breaks them will not be merged.

- Put every calculation in `js/core/` as a pure function. The UI calls it; it never
  contains DOM code. That is what makes everything testable in Node.
- Write the test first, then the code. Every new core function needs at least five tests,
  including edge cases (zero, negative, very large numbers, empty input).
- Do not add packages, CDNs or downloaded libraries. No build step either — plain ES
  modules only.
- All user-visible text lives in `data/i18n/`; never hard-code a sentence in the code.
  Add a new key to every supported language, not just to English.
- Run `node --test tests/` and `node scripts/kontrol.js` before committing. Do not weaken
  or delete an existing test to make it pass; if a test is wrong, explain why in the commit
  message.
- Term records carry a `dogrulama` field. An agent must never set `dogrulama` to `"insan"`:
  only a person may mark a term as human-reviewed. If you are unsure about a term, say so
  in its `not` field instead of guessing.
- Do not delete files. Move anything you need to retire into `ajan/cop/`.

### Languages and data

The interface speaks twelve languages: tr, en, es, pt-BR, ru, de, fr, it, pl, nl, uk, ja.
The term translator knows thirteen dictionaries, because American and British English are
kept apart as `en-US` and `en-GB` — US `sc` is British `dc`, and the app resolves that
through a shared concept id, never through a hand-written mapping.

Term tables and needle size tables are data files, not code. Every record carries
`dogrulama: "ajan"` until a human has checked it; the About page says so.

### Privacy

No data is collected, sent or shared. There are no accounts, no ads and no analytics.
Only `localStorage` is used: the chosen language, the counters and a saved chart, all on
the device and all read inside `try`/`catch` so a blocked storage does not break the app.

### License

MIT — Copyright (c) 2026 Alperen Yapıcı. The full text is in [LICENSE](LICENSE).

## Türkçe

### Nedir?

İlmek, tarayıcıda çalışan bir ilerici web uygulamasıdır (PWA). Telefonda da bilgisayarda da
açılır; sunucu, hesap, internet ve yapay zekâ gerektirmez. Bütün hesaplar cihazın içinde düz
JavaScript ile yapılır, uygulama service worker ile önbelleğe alınır ve internetsiz açılır.

### Araçlar

Dokuz hesaplayıcı ve beş atölye aracı; her biri kendi rotasında:

- `#/increase` — eşit artırma: N ilmeğe K artırmayı dağıtır, sıra talimatını yazar.
- `#/decrease` — eşit eksiltme: aynı mantığın tersi.
- `#/gauge` — 10 cm'lik numuneden istenen ölçüye kaç ilmek ve sıra gerektiğini bulur.
- `#/scale` — tarifteki ilmek sayılarını yeni numuneye göre yeniden hesaplar.
- `#/yarn` — proje için kaç yumak ip gerektiğini ve son yumaktan neyin arttığını söyler.
- `#/motifs` — battaniyeye kaç motif sığdığını, boşluklu ve boşluksuz hesaplar.
- `#/needles` — şiş ve tığ numarası dönüştürücü (mm, ABD, eski İngiliz, Japon).
- `#/yarn-weights` — ip kalınlık sınıfları, lace'ten jumbo'ya, önerilen şiş/tığ aralığıyla.
- `#/duration` — bir parçanın ilmek, sıra, hız ve oturum uzunluğuna göre ne kadar süreceğini tahmin eder.
- `#/counter` — adlandırılabilen, cihazda saklanan birden fazla sıra sayacı.
- `#/amigurumi` — küre, elips ve silindir için tur tur tarif.
- `#/converter` — tarif terimlerini on üç sözlük arasında çevirir.
- `#/checker` — ilmek sayısı denetleyici: bir sırayı yapıştır, sonunda kaç ilmek çıktığını gör.
- `#/chart` — desen şeması editörü: renk paleti, semboller, PNG dışa aktarma ve yazdırma.
- `#/about` — projenin ne olduğu ve hangi verinin hâlâ insan doğrulaması beklediği.
- `#/privacy` — neyin saklandığı ve neyin saklanmadığı.

### Nasıl çalıştırılır?

Uygulamayı kullanmak için yalnızca tarayıcı, denetimleri koşmak için Node.js 18 ya da üstü
yeter. Derleme adımı yok, dış bağımlılık yok: dosyalar olduğu gibi sunulur.

ES modülleri ve `fetch` `file://` üzerinden çalışmaz; proje kökünü HTTP ile sunun.
Python'un yerleşik sunucusu yeter:

```sh
python -m http.server 8000
```

Windows'ta başlatıcı genellikle `py -m http.server 8000` olur. Sonra
<http://localhost:8000> adresini açın. Service worker da `localhost` ya da HTTPS ister;
`index.html` dosyasını doğrudan açmak veri dosyaları olmayan bir sayfa gösterir.

### Testler ve bütünlük denetimi

```sh
node --test tests/
node scripts/kontrol.js
```

Birinci komut bütün Node testlerini koşar; ikincisi her JSON dosyasının ayrıştığını, bütün
arayüz dillerinin aynı anahtarları ve yer tutucuları taşıdığını, `index.html` ile `sw.js`
içinde adı geçen her dosyanın var olduğunu ve her terim kaydının zorunlu alanlarını
denetler. Proje temizse çıkış kodu 0, değilse 1 olur.

### Klasör yapısı

- `index.html` — uygulama kabuğu.
- `manifest.webmanifest` — PWA tanımı.
- `sw.js` — uygulamayı cihazda tutan service worker.
- `css/` — stiller; açık ve koyu tema `prefers-color-scheme` ile.
- `js/core/` — saf hesap fonksiyonları. DOM, tarayıcı ve ağ yok; testlerin hedefi burası.
- `js/ui/` — ekranlar; yalnızca DOM okur ve çekirdeği çağırır.
- `js/i18n.js` — arayüz dili seçimi ve metin bulma.
- `data/i18n/` — arayüz metinleri, her dil için bir JSON dosyası.
- `data/terimler/` — örgü terim sözlüğü: kavramlar ve her dil için bir dosya.
- `data/tablolar/` — şiş, tığ ve ip kalınlığı tabloları.
- `tests/` — `node --test` dosyaları.
- `scripts/kontrol.js` — yukarıdaki bütünlük denetimi.

### Katkı

Projenin birkaç kesin kuralı var; bunları bozan bir değişiklik kabul edilmez.

- Her hesap `js/core/` içinde saf fonksiyon olarak durur. Arayüz onu çağırır; çekirdekte
  DOM kodu olmaz. Her şeyin Node ile test edilebilmesi buna bağlıdır.
- Önce testi yaz, sonra kodu. Her yeni çekirdek fonksiyon için en az beş test gerekir;
  kenar durumlar da dahil (sıfır, negatif, çok büyük sayı, boş metin).
- Paket, CDN ya da indirilmiş kütüphane eklenmez. Derleme adımı da yoktur — yalnızca düz
  ES modülleri kullanılır.
- Kullanıcıya görünen bütün metinler `data/i18n/` içinde durur; koda gömülü cümle yazılmaz.
  Yeni anahtar yalnızca İngilizceye değil, desteklenen her dile eklenir.
- Kaydetmeden önce `node --test tests/` ve `node scripts/kontrol.js` koşulur. Var olan bir
  testi geçsin diye zayıflatmak ya da silmek yasaktır; test yanlışsa nedeni commit mesajına
  yazılır.
- Terim kayıtlarında `dogrulama` alanı vardır. Bir ajan bu alanı asla `"insan"` yapmaz; bir
  terimi yalnızca insan doğrulanmış sayabilir. Emin olunmayan terimde tahmin yürütmek yerine
  `not` alanına "emin değilim" yazılır.
- Dosya silinmez. Kaldırılması gereken dosya `ajan/cop/` klasörüne taşınır.

### Diller ve veriler

Arayüz on iki dil konuşur: tr, en, es, pt-BR, ru, de, fr, it, pl, nl, uk, ja. Terim çevirici
on üç sözlük bilir, çünkü Amerikan ve İngiliz İngilizcesi `en-US` ve `en-GB` olarak ayrı
tutulur — ABD'de `sc` olan ilmek İngiltere'de `dc`'dir ve uygulama bunu elle yazılmış bir
eşleme tablosuyla değil, ortak kavram kimliğiyle çözer.

Terim ve numara tabloları kod değil veridir. Her kayıt, bir insan kontrol edene kadar
`dogrulama: "ajan"` taşır; Hakkında sayfası bunu açıkça söyler.

### Gizlilik

Hiçbir veri toplanmaz, gönderilmez ya da paylaşılmaz. Hesap, reklam ve çözümleme yoktur.
Yalnızca `localStorage` kullanılır: seçilen dil, sayaçlar ve kaydedilen şema. Hepsi cihazda
kalır ve hepsi `try`/`catch` içinde okunur; depolama engelliyse uygulama yine çalışır.

### Lisans

MIT — Copyright (c) 2026 Alperen Yapıcı. Tam metin [LICENSE](LICENSE) dosyasındadır.

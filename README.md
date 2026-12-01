# Yankı

Arkadaşlarınla davet bağlantısı üzerinden grup sohbeti. Sunucu Python standart kütüphanesini kullanır; ek Python paketi gerekmez.

## VS Code'da çalıştırma

1. `MİKO\Yankı.code-workspace` dosyasını VS Code ile aç.
2. VS Code ilk açılışta Python uzantılarını önerirse kur.
3. F5'e basıp **Yankı sunucusunu başlat** seçeneğini seç.
4. Tarayıcıda `http://localhost:3000` adresini aç.

Windows'taki Python 3.13 doğrudan VS Code'a tanıtıldı; `py` başlatıcısına gerek yok.

## Aynı Wi-Fi'daki telefonda deneme

Bilgisayarın Wi-Fi IPv4 adresi `192.168.1.110` olarak görünüyor. Sunucu açıkken telefonda `http://192.168.1.110:3000` adresini aç. Telefon ve bilgisayar aynı Wi-Fi ağında olmalı. Windows güvenlik duvarı sorarsa özel ağda Python'a izin ver.

Mesajlar `data/rooms.json` içinde saklanır. Bu prototipte kullanıcı hesabı ve uçtan uca şifreleme bulunmuyor; davet bağlantısına sahip kişiler sohbeti görebilir.

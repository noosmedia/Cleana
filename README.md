<img src="assets/cleana.svg" width="64" height="64" alt="">

# Cleana

PC-Gesundheit für Linux Mint / Ubuntu: überwachen, bereinigen, reparieren, Netzwerk messen und Programme **restlos** deinstallieren – mit animierter Oberfläche in einem eigenen Fenster.

## Starten

```bash
./install.sh        # einmalig: Eintrag im Programmmenü anlegen
./cleana.py         # oder direkt starten
./cleana.py --tray      # nur im Hintergrund (Symbol neben der Uhr)
./cleana.py --browser   # im Chrome-App-Fenster statt GTK
```

Voraussetzungen (bei Linux Mint 22 vorhanden): `python3-psutil`, `gir1.2-webkit2-4.1`, `policykit-1` (pkexec). Optional: `smartmontools` (SMART), `zenity` (Dateiauswahl).

## Funktionen

| Bereich | Inhalt |
|---|---|
| Übersicht | Gesundheitswert 0–100 mit Begründung, Live-Anzeigen für CPU, RAM, GPU, Temperatur, Netzwerk, Tipps |
| Leistung | Live-Verläufe (10 Min) für CPU/Kerne, RAM/Swap, Laufwerke, GPU, Netzwerk |
| Hardware & Sensoren | System, CPU, Mainboard/BIOS, Grafik, Bildschirme, alle Temperatur- und Lüftersensoren, Akku |
| Prozesse | Suchen, sortieren, beenden |
| Speicher | Partitionen, physische Laufwerke, SMART (Betriebsstunden, Abnutzung, defekte Sektoren) |
| Autostart & Dienste | Autostart ein/aus, Startzeit-Analyse, fehlgeschlagene Dienste neu starten |
| Protokolle | Fehler/Warnungen des Journals seit dem Start |
| Netzwerk | Öffentliche/lokale IP, Adapter, WLAN, Verbindungen pro Programm, offene Ports, Geräte im LAN, Ping/DNS-Test, Datenverbrauch pro Tag |
| Speedtest | Ping, Jitter, Download, Upload (speed.cloudflare.com) mit Verlauf |
| Bereinigung | Scan → Auswahl → Löschen: Caches, Vorschaubilder, Papierkorb, Browser-/Entwickler-Caches, APT-Cache, Journal, alte Logs, alte Kernel, Paket-Reste, Core-Dumps |
| Reparatur & Updates | Selbstdiagnose mit Empfehlungen, Updates (APT/Flatpak), dpkg/apt reparieren, Netzwerk/DNS, TRIM, Zeit, Rechte, Firewall, GRUB/initramfs |
| Programme | Programmliste (APT, Flatpak, AppImage, manuell), restlose Deinstallation mit Restesuche, **Installationsüberwachung** (Schnappschuss vorher/nachher), Installieren & Aufzeichnen, Rückstände-Finder |

### Seit Version 1.1

| Bereich | Inhalt |
|---|---|
| Wächter | Läuft im Hintergrund mit Symbol neben der Uhr, Benachrichtigungen bei Grenzwerten (Platte, Temperatur, RAM, SMART, Dienste, Updates, Prognose, neue Geräte), Meldungsprotokoll |
| Verlauf | Langzeitverlauf (SQLite, 30 Tage Minutenwerte, 1 Jahr Laufwerksbelegung) mit Prognose „voll am …“ |
| Speicherplatz-Karte | Kachelgrafik der Ordnergrößen zum Hineinklicken |
| Duplikate & große Dateien | Inhaltsvergleich, Vorschaubilder, Löschen nur in den Papierkorb |
| Netzwerk | Live-Verkehr pro Programm (TCP, ohne Admin-Rechte), Geräte benennen, Meldung bei neuen Geräten |
| Speedtest | Zeitplan, Vergleich mit Vertragswerten |
| Sicherheit | Ampel: Firewall, automatische Updates, Sicherheitsupdates, offene Ports, SSH, Bildschirmsperre, Auto-Login, Verschlüsselung, Secure Boot, Timeshift |
| Start beschleunigen | Vorschläge mit Begründung, Abschalten/Wieder einschalten |
| Timeshift | Optional Wiederherstellungspunkt vor riskanten Aktionen |
| Hardware | Eigene Lüfternamen, Programme auf der Grafikkarte |
| Bericht | Gesundheitsbericht als PDF im Ordner „Dokumente“ |
| Bedienung | Helles/dunkles Design, einklappbare Seitenleiste (Strg+B), Vollbild (F11), Tooltips im App-Design |

## Sicherheit

* Die Oberfläche läuft nur lokal (`127.0.0.1`, zufälliger Port, Zugangsschlüssel).
* Admin-Aktionen laufen über `pkexec` (Passwortabfrage von Linux Mint) und den Helfer `cleana_app/root_helper.py`, der nur fest hinterlegte Aktionen ausführt und Systemordner sowie persönliche Ordner (Dokumente, Bilder …) nie löscht.
* Vor dem Löschen bei Deinstallationen wird standardmäßig eine Sicherung angelegt: `~/.local/share/cleana/backups/`.
* Daten von Cleana: `~/.local/share/cleana/` (Aufzeichnungen, Speedtest-Verlauf, Datenverbrauch, SMART-Ergebnisse).
